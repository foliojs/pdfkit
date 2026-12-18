import PDFDocument from '../../lib/document';
import PDFSecurity from '../../lib/security';
import { logData } from './helpers';

// manual mock for PDFSecurity to ensure stored id will be the same accross different systems
PDFSecurity.generateFileID = () => {
  return Buffer.from('mocked-pdf-id');
};

describe('Annotations', () => {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
    });
  });

  describe('link', () => {
    test('using page index', () => {
      document.addPage();

      const docData = logData(document);

      document.text('Go To First Page', { link: 0 });

      expect(docData).toContainChunk([
        `11 0 obj`,
        `<<
/S /GoTo
/D [7 0 R /XYZ null null null]
>>`,
      ]);
    });

    test('using url', () => {
      document.addPage();

      const docData = logData(document);

      document.text('Go to url', { link: 'http://www.example.com' });

      expect(docData).toContainChunk([
        `11 0 obj`,
        `<<
/S /URI
/URI (http://www.example.com)
>>`,
      ]);
    });

    test('using url on continue', () => {
      document.addPage();

      const docData = logData(document);

      document.text('Go to url', {
        link: 'http://www.example.com',
        continued: true,
      });
      document.text('continued link');

      expect(docData).toContainChunk([
        `11 0 obj`,
        `<<
/S /URI
/URI (http://www.example.com)
>>`,
      ]);

      expect(docData).toContainChunk([
        `14 0 obj`,
        `<<
/S /URI
/URI (http://www.example.com)
>>`,
      ]);
    });

    test('using url on continue', () => {
      document.addPage();

      const docData = logData(document);

      document.text('Go to url', {
        link: 'http://www.example.com',
        continued: true,
      });
      document.text('no continued link', { link: null });

      // console.log(docData);
      expect(docData).toContainChunk([
        `11 0 obj`,
        `<<
/S /URI
/URI (http://www.example.com)
>>`,
      ]);

      expect(docData).not.toContainChunk([`14 0 obj`]);
    });
  });

  describe('rectangle under a transformation matrix', () => {
    test('covers the whole rotated area', () => {
      const docData = logData(document);

      // Turning a 100x100 box a quarter turn about its own top left corner
      // swings it from x 100..200 across to x 0..100 and leaves it spanning
      // y 672..772 in default user space.
      document.rotate(90, { origin: [100, 20] });
      document.link(100, 20, 100, 100, 'http://www.example.com');

      expect(docData.join('\n')).toContain('/Rect [0 672 100 772]');
    });

    test('leaves an untransformed rectangle alone', () => {
      const docData = logData(document);

      document.link(100, 20, 100, 100, 'http://www.example.com');

      expect(docData.join('\n')).toContain('/Rect [100 672 200 772]');
    });
  });

  describe('lineAnnotation', () => {
    test.each([
      [
        'down and to the right',
        [100, 100, 200, 200],
        '/Rect [100 592 200 692]',
      ],
      ['up and to the left', [200, 200, 100, 100], '/Rect [100 592 200 692]'],
      ['down and to the left', [200, 100, 100, 200], '/Rect [100 592 200 692]'],
    ])('rectangle covers a line going %s', (_label, points, rect) => {
      const docData = logData(document);

      document.lineAnnotation(...points, { color: 'red' });

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Subtype /Line');
      expect(dataStr).toContain(rect);
    });

    test('line follows the untransformed end points', () => {
      const docData = logData(document);

      document.lineAnnotation(100, 100, 200, 200);

      expect(docData.join('\n')).toContain('/L [100 692 200 592]');
    });

    test.each([
      [
        'translate',
        (doc) => doc.translate(50, 50),
        '/L [150 642 250 542]',
        '/Rect [150 542 250 642]',
      ],
      [
        'scale',
        (doc) => doc.scale(2),
        '/L [200 592 400 392]',
        '/Rect [200 392 400 592]',
      ],
      [
        'rotate',
        (doc) => doc.rotate(90, { origin: [100, 100] }),
        '/L [100 692 0 592]',
        '/Rect [0 592 100 692]',
      ],
    ])('line follows the end points after %s', (_label, transform, l, rect) => {
      const docData = logData(document);

      transform(document);
      document.lineAnnotation(100, 100, 200, 200);

      const dataStr = docData.join('\n');
      expect(dataStr).toContain(l);
      expect(dataStr).toContain(rect);
    });
  });

  describe('markup annotation Contents', () => {
    // ISO 32000-1, 12.5.6.2: the Contents entry of a markup annotation is the
    // text displayed when its pop-up window is opened
    const markups = [
      ['highlight', 'Highlight', (doc, o) => doc.highlight(10, 30, 30, 30, o)],
      ['underline', 'Underline', (doc, o) => doc.underline(10, 30, 30, 30, o)],
      ['strike', 'StrikeOut', (doc, o) => doc.strike(10, 30, 30, 30, o)],
      [
        'lineAnnotation',
        'Line',
        (doc, o) => doc.lineAnnotation(10, 30, 40, 60, o),
      ],
      [
        'rectAnnotation',
        'Square',
        (doc, o) => doc.rectAnnotation(10, 30, 30, 30, o),
      ],
      [
        'ellipseAnnotation',
        'Circle',
        (doc, o) => doc.ellipseAnnotation(10, 30, 30, 30, o),
      ],
    ];

    test.each(markups)(
      '%s keeps a Contents the caller passed',
      (_n, subtype, add) => {
        const docData = logData(document);

        add(document, { Contents: new String('Check this figure') });

        const dataStr = docData.join('\n');
        expect(dataStr).toContain(`/Subtype /${subtype}`);
        expect(dataStr).toContain('/Contents (Check this figure)');
        expect(dataStr).not.toContain('/Contents ()');
      },
    );

    test.each(markups)(
      '%s writes a plain string Contents as a text string',
      (_n, _subtype, add) => {
        const docData = logData(document);

        add(document, { Contents: 'Check this figure' });

        const dataStr = docData.join('\n');
        expect(dataStr).toContain('/Contents (Check this figure)');
        expect(dataStr).not.toContain('/Contents /');
      },
    );

    test.each(markups)(
      '%s writes an empty Contents without one',
      (_n, _subtype, add) => {
        const docData = logData(document);

        add(document);

        expect(docData.join('\n')).toContain('/Contents ()');
      },
    );

    test.each(markups)('%s keeps a Contents of 0', (_n, _subtype, add) => {
      const docData = logData(document);

      add(document, { Contents: 0 });

      expect(docData.join('\n')).toContain('/Contents (0)');
    });
  });

  describe('textAnnotation', () => {
    test.each([
      ['red', '1 0 0 rg'],
      ['#00f', '0 0 1 rg'],
      ['#00ff00', '0 1 0 rg'],
      [[255, 0, 255], '1 0 1 rg'],
      [[0, 100, 100, 0], '0 1 1 0 k'],
      ['PANTONE185C', '0 1 0.78 0.09 k'],
    ])('writes textColor %j in the default appearance', (textColor, da) => {
      document.addSpotColor('PANTONE185C', 0, 100, 78, 9);
      const docData = logData(document);
      const options = Object.freeze({ textColor, color: 'white' });

      expect(document.textAnnotation(10, 30, 100, 30, 'Read me', options)).toBe(
        document,
      );

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Subtype /FreeText');
      expect(dataStr).toContain('/Contents (Read me)');
      expect(dataStr).toContain(`/DA (${da})`);
      expect(dataStr).toContain('/C [1 1 1]');
      expect(dataStr).not.toContain('/textColor');
      expect(options).toEqual({ textColor, color: 'white' });
      expect(document._root.data).not.toHaveProperty('AcroForm');
    });

    test.each([[undefined], [null], ['not-a-color'], [[1, 2]]])(
      'keeps an empty appearance for textColor %j',
      (textColor) => {
        const docData = logData(document);

        document.textAnnotation(10, 30, 100, 30, 'Read me', { textColor });

        expect(docData.join('\n')).toContain('/DA ()');
        expect(docData.join('\n')).not.toContain('/textColor');
      },
    );

    test('keeps the default appearance and background without options', () => {
      const docData = logData(document);

      document.textAnnotation(10, 30, 100, 30, 'Read me');

      expect(docData.join('\n')).toContain('/DA ()');
      expect(docData.join('\n')).toContain('/C [0 0 0]');
    });

    test('keeps spot colors available for page drawing after using their alternate', () => {
      document.addSpotColor('PANTONE185C', 0, 100, 78, 9);
      const spotColor = document.spotColors.PANTONE185C;
      const content = [...document.page.content.buffer];
      const docData = logData(document);

      document.textAnnotation(10, 30, 100, 30, 'Read me', {
        textColor: 'PANTONE185C',
      });

      expect(docData.join('\n')).toContain('/DA (0 1 0.78 0.09 k)');
      expect(document.page.content.buffer).toEqual(content);
      expect(document.page.colorSpaces).not.toHaveProperty(spotColor.id);

      document.fillColor('PANTONE185C').strokeColor('PANTONE185C');

      expect(document.page.colorSpaces[spotColor.id]).toBe(spotColor.ref);
      const drawing = Buffer.concat(document.page.content.buffer).toString();
      expect(drawing).toContain('/CS0 cs\n1 scn');
      expect(drawing).toContain('/CS0 CS\n1 SCN');
      expect(spotColor.values).toEqual([0, 100, 78, 9]);
    });

    test('does not change page drawing color or existing form resources', () => {
      document.fillColor('blue').initForm();
      document.formText('name', 10, 100, 100, 30);
      const form = document._root.data.AcroForm;
      const fields = [...form.data.Fields];
      const fonts = { ...document._acroform.fonts };
      const content = [...document.page.content.buffer];
      const docData = logData(document);

      document.textAnnotation(10, 30, 100, 30, 'Read me', { textColor: 'red' });

      expect(docData.join('\n')).toContain('/DA (1 0 0 rg)');
      expect(document._fillColor).toEqual(['blue', undefined]);
      expect(document.page.content.buffer).toEqual(content);
      expect(document._root.data.AcroForm).toBe(form);
      expect(form.data.Fields).toEqual(fields);
      expect(document._acroform.fonts).toEqual(fonts);
    });
  });

  describe('text markup QuadPoints', () => {
    test.each([
      ['highlight', (doc) => doc.highlight(10, 30, 30, 30)],
      ['underline', (doc) => doc.underline(10, 30, 30, 30)],
      ['strike', (doc) => doc.strike(10, 30, 30, 30)],
    ])('%s covers its rectangle with QuadPoints', (_n, add) => {
      const docData = logData(document);

      add(document);

      expect(docData.join('\n')).toContain(
        '/QuadPoints [10 762 40 762 10 732 40 732]',
      );
    });
  });

  describe('undefined option values', () => {
    // `doc.annotate()` passes arbitrary dictionary keys straight through by
    // design, so unlike the acroform options there is no call site at which an
    // absent value could be normalised first.
    test('drops the key but keeps every other entry', () => {
      const docData = logData(document);

      document.annotate(10, 30, 30, 30, { Subtype: 'Text', CA: undefined });

      const dataStr = docData.join('\n');
      // the defect
      expect(dataStr).not.toContain('/CA');
      expect(dataStr).not.toContain('undefined');
      // ...and the rest of the dictionary must survive, which a guard that
      // dropped every key would also satisfy the negative assertions above
      expect(dataStr).toContain('/Subtype /Text');
      expect(dataStr).toContain('/Type /Annot');
      expect(dataStr).toContain('/Rect [10 732 40 762]');
      expect(dataStr).toContain('/Border [0 0 0]');
    });

    test('keeps array positions when an entry is absent', () => {
      // A destination array is [page /XYZ left top zoom], and ISO 32000-1
      // Table 151 explicitly allows null for left, top and zoom - it means
      // "retain the current value". So this is a place where the stand-in is
      // legal, and the point of the test is positional: skipping the hole
      // instead would slide `3` from the zoom slot into the top slot.
      const docData = logData(document);

      document.annotate(10, 30, 30, 30, {
        Subtype: 'Link',
        // eslint-disable-next-line no-sparse-arrays
        Dest: [document.page.dictionary, 'XYZ', 1, , 3],
      });

      const dataStr = docData.join('\n');
      // asserted on the tail so the page object number stays incidental
      expect(dataStr).toContain('/XYZ 1 null 3]');
      expect(dataStr).not.toContain('/XYZ 1  3]');
    });
  });

  describe('Border', () => {
    test.each([
      [
        'link',
        (doc, options) =>
          doc.link(10, 30, 30, 30, 'http://example.com', options),
      ],
      [
        'rectAnnotation',
        (doc, options) => doc.rectAnnotation(10, 30, 30, 30, options),
      ],
      [
        'annotate',
        (doc, options) =>
          doc.annotate(10, 30, 30, 30, { Subtype: 'Text', ...options }),
      ],
    ])('%s keeps a Border passed by the caller', (_n, add) => {
      const docData = logData(document);

      add(document, { Border: [0, 0, 2] });

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Border [0 0 2]');
      expect(dataStr).not.toContain('/Border [0 0 0]');
    });

    test('keeps the dash array of a Border', () => {
      const docData = logData(document);

      document.rectAnnotation(10, 30, 30, 30, { Border: [0, 0, 1, [3, 2]] });

      expect(docData.join('\n')).toContain('/Border [0 0 1 [3 2]]');
    });

    test.each([
      ['absent', {}],
      ['null', { Border: null }],
      ['undefined', { Border: undefined }],
    ])('draws no border when Border is %s', (_n, options) => {
      const docData = logData(document);

      document.rectAnnotation(10, 30, 30, 30, options);

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Border [0 0 0]');
      expect(dataStr).not.toContain('/Border null');
    });
  });

  describe('note', () => {
    test.each([
      ['null', null],
      ['undefined', undefined],
    ])('uses the default icon when Name is %s', (_label, Name) => {
      const docData = logData(document);

      document.note(10, 30, 30, 30, 'Text of note', { Name });

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Subtype /Text');
      expect(dataStr).toContain('/Name /Comment');
      expect(dataStr).not.toContain(`/Name ${Name}`);
    });

    test('does not mutate caller options', () => {
      const options = {};

      document.note(10, 30, 30, 30, 'Text of note', options);

      expect(options).toEqual({});
    });
  });

  describe('fileAnnotation', () => {
    test('creating a fileAnnotation', () => {
      const docData = logData(document);

      document.fileAnnotation(100, 100, 20, 20, {
        src: Buffer.from('example text'),
        name: 'file.txt',
      });

      expect(docData).toContainChunk([
        `10 0 obj`,
        `<<
/Subtype /FileAttachment
/FS 9 0 R
/Type /Annot
/Rect [100 672 120 692]
/Border [0 0 0]
/C [0 0 0]
>>`,
      ]);
    });

    test("using the file's description", () => {
      const docData = logData(document);

      document.fileAnnotation(100, 100, 20, 20, {
        src: Buffer.from('example text'),
        name: 'file.txt',
        description: 'file description',
      });

      expect(docData).toContainChunk([
        `10 0 obj`,
        `<<
/Subtype /FileAttachment
/FS 9 0 R
/Contents (file description)
/Type /Annot
/Rect [100 672 120 692]
/Border [0 0 0]
/C [0 0 0]
>>`,
      ]);
    });

    test("overriding the file's description", () => {
      const docData = logData(document);

      document.fileAnnotation(
        100,
        100,
        20,
        20,
        {
          src: Buffer.from('example text'),
          name: 'file.txt',
          description: 'file description',
        },
        {
          Contents: 'other description',
        },
      );

      expect(docData).toContainChunk([
        `10 0 obj`,
        `<<
/Contents (other description)
/Subtype /FileAttachment
/FS 9 0 R
/Type /Annot
/Rect [100 672 120 692]
/Border [0 0 0]
/C [0 0 0]
>>`,
      ]);
    });
  });

  describe('annotations with structure parent', () => {
    test('should add structParent to link annotations', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct('Link');
      document.addStructure(linkElement);

      document.link(100, 100, 100, 20, 'http://example.com', {
        structParent: linkElement,
      });

      linkElement.end();
      document.end();

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/StructParent 0');
      // PDF/UA-1 7.18.5: a link's Contents is its alternate description, so
      // it must not be empty. Without anything better, the target describes it.
      expect(dataStr).toContain('/Contents (http://example.com)');
    });

    test('should describe a tagged link with the Alt of its Link element', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct('Link', { alt: 'Example home page' });
      document.addStructure(linkElement);

      document.link(100, 100, 100, 20, 'http://example.com', {
        structParent: linkElement,
      });

      linkElement.end();
      document.end();

      expect(docData.join('\n')).toContain('/Contents (Example home page)');
    });

    test('should describe a tagged page link by its page number', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct('Link');
      document.addStructure(linkElement);

      document.link(100, 100, 100, 20, 0, { structParent: linkElement });

      linkElement.end();
      document.end();

      expect(docData.join('\n')).toContain('/Contents (Page 1)');
    });

    test('should keep a Contents the caller passed', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct('Link', { alt: 'Ignored alt' });
      document.addStructure(linkElement);

      document.link(100, 100, 100, 20, 'http://example.com', {
        structParent: linkElement,
        Contents: new String('Caller description'),
      });

      linkElement.end();
      document.end();

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Contents (Caller description)');
      expect(dataStr).not.toContain('/Contents (Ignored alt)');
    });

    test('should describe a text link inside a Link element with its text', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct('Link', () => {
        document.text('Read the guide', { link: 'http://example.com' });
      });
      document.addStructure(linkElement);
      linkElement.end();
      document.end();

      expect(docData.join('\n')).toContain('/Contents (Read the guide)');
    });

    test('should prefer the Link element Alt over the text of a text link', () => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });

      const docData = logData(document);

      const linkElement = document.struct(
        'Link',
        { alt: 'The installation guide' },
        () => {
          document.text('here', { link: 'http://example.com' });
        },
      );
      document.addStructure(linkElement);
      linkElement.end();
      document.end();

      expect(docData.join('\n')).toContain(
        '/Contents (The installation guide)',
      );
    });

    test('should work without structParent (backwards compatibility)', () => {
      const docData = logData(document);

      document.link(100, 100, 100, 20, 'http://example.com');
      document.end();

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Subtype /Link');
      expect(dataStr).not.toContain('/StructParent');
    });
  });
});
