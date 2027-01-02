import PDFDocument from '../../lib/document';
import { logData, getObjects } from './helpers';

describe('Vector Graphics', () => {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
      compress: false,
    });
  });

  describe('dash', () => {
    test('with numeric length argument', () => {
      const docData = logData(document);
      const vectorStream = Buffer.from(
        '1 0 0 -1 0 792 cm\n50 20 m\n[2 2] 0 d\nS\n',
        'binary',
      );

      document.moveTo(50, 20).dash(2).stroke();
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 38
>>`,
        `stream`,
        vectorStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    test('with array length argument', () => {
      const docData = logData(document);
      const vectorStream = Buffer.from(
        '1 0 0 -1 0 792 cm\n50 20 m\n[1 2] 0 d\nS\n',
        'binary',
      );

      document.moveTo(50, 20).dash([1, 2]).stroke();
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 38
>>`,
        `stream`,
        vectorStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    test('with space option', () => {
      const docData = logData(document);
      const vectorStream = Buffer.from(
        '1 0 0 -1 0 792 cm\n50 20 m\n[2 10] 0 d\nS\n',
        'binary',
      );

      document.moveTo(50, 20).dash(2, { space: 10 }).stroke();
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 39
>>`,
        `stream`,
        vectorStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    test('with phase option', () => {
      const docData = logData(document);
      const vectorStream = Buffer.from(
        '1 0 0 -1 0 792 cm\n50 20 m\n[2 2] 8 d\nS\n',
        'binary',
      );

      document.moveTo(50, 20).dash(2, { phase: 8 }).stroke();
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 38
>>`,
        `stream`,
        vectorStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    describe('validation', () => {
      test('length 1', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash(1)).not.toThrow();
      });

      test('length 1.5', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash(1.5)).not.toThrow();
      });

      test('length 0 throws', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash(0)).toThrow(
          'dash(0, {}) invalid, lengths must be numeric and greater than zero',
        );
      });

      test('length -1 throws', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash(-1)).toThrow(
          'dash(-1, {}) invalid, lengths must be numeric and greater than zero',
        );
      });

      test('length null throws', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash(null)).toThrow(
          'dash(null, {}) invalid, lengths must be numeric and greater than zero',
        );
      });

      test('length array', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash([2, 3])).not.toThrow();
      });

      test('length array containing zeros throws', () => {
        const doc = new PDFDocument();

        expect(() => doc.dash([2, 0, 3])).toThrow(
          'dash([2,0,3], {}) invalid, lengths must be numeric and greater than zero',
        );
      });
    });
  });

  describe('translate', () => {
    test('identity transform is ignored', () => {
      const docData = logData(document);
      const vectorStream = Buffer.from(
        `1 0 0 -1 0 792 cm\n1 0 0 1 0 0 cm\n`,
        'binary',
      );

      document.translate(0, 0);
      document.end();

      expect(docData).not.toContainChunk([
        `5 0 obj`,
        `<<
/Length 33
>>`,
        `stream`,
        vectorStream,
        `\nendstream`,
        `endobj`,
      ]);
    });
  });

  describe('quadraticCurveTo', () => {
    test.each([
      [
        'after moveTo',
        (doc) => doc.moveTo(60, 540).quadraticCurveTo(60, 60, 540, 60),
        '60 220 220 60 540 60 c',
      ],
      [
        'drawn in reverse',
        (doc) => doc.moveTo(540, 60).quadraticCurveTo(60, 60, 60, 540),
        '220 60 60 220 60 540 c',
      ],
      [
        'after lineTo',
        (doc) =>
          doc.moveTo(0, 0).lineTo(0, 30).quadraticCurveTo(30, 90, 60, 30),
        '0 30 l\n20 70 40 70 60 30 c',
      ],
      [
        'after bezierCurveTo',
        (doc) =>
          doc
            .moveTo(0, 0)
            .bezierCurveTo(0, 20, 20, 20, 20, 0)
            .quadraticCurveTo(40, 40, 60, 0),
        '33.333333 26.666667 46.666667 26.666667 60 0 c',
      ],
      [
        'after closePath',
        (doc) =>
          doc
            .moveTo(10, 10)
            .lineTo(40, 10)
            .closePath()
            .quadraticCurveTo(40, 70, 70, 10),
        'h\n10 10 m\n30 50 50 50 70 10 c',
      ],
      [
        'after each of several closed subpaths',
        (doc) =>
          doc
            .moveTo(10, 10)
            .lineTo(40, 10)
            .closePath()
            .quadraticCurveTo(40, 70, 70, 10)
            .closePath()
            .quadraticCurveTo(10, 40, 40, 40),
        'h\n10 10 m\n10 30 20 40 40 40 c',
      ],
      [
        'after rect',
        (doc) => doc.rect(10, 20, 30, 40).quadraticCurveTo(40, 70, 70, 10),
        '30 53.333333 50 50 70 10 c',
      ],
      [
        'after another quadraticCurveTo',
        (doc) =>
          doc
            .moveTo(0, 0)
            .quadraticCurveTo(30, 60, 60, 0)
            .quadraticCurveTo(90, 60, 120, 0),
        '80 40 100 40 120 0 c',
      ],
      [
        'after an SVG path',
        (doc) => doc.path('M0 0 Q30 60 60 0').quadraticCurveTo(90, 60, 120, 0),
        '80 40 100 40 120 0 c',
      ],
      [
        'after graphics state changes',
        (doc) =>
          doc
            .moveTo(60, 540)
            .lineWidth(2)
            .dash(5)
            .strokeColor('red')
            .strokeOpacity(0.5)
            .quadraticCurveTo(60, 60, 540, 60),
        '60 220 220 60 540 60 c',
      ],
      [
        'with controls rounded only once',
        (doc) =>
          doc.moveTo(0, 0).quadraticCurveTo(0.00000074, 0, 0.000003, 0.000001),
        '0 0 0.000001 0 0.000003 0.000001 c',
      ],
      [
        'from a tiny start point',
        (doc) =>
          doc
            .moveTo(0.00000049, 0.0000004165)
            .quadraticCurveTo(-0.0000008, -0.00000068, -0.000002, -0.0000017),
        '0 0 -0.000001 -0.000001 -0.000002 -0.000002 c',
      ],
      [
        'from a tiny start point after repeated closePath',
        (doc) =>
          doc
            .moveTo(0.00000049, 0.0000004165)
            .lineTo(0.0000008, 0.00000068)
            .closePath()
            .quadraticCurveTo(0, 0, 0.000001, 0.00000085)
            .closePath()
            .quadraticCurveTo(-0.0000008, -0.00000068, -0.000002, -0.0000017),
        'h\n0 0 m\n0 0 -0.000001 -0.000001 -0.000002 -0.000002 c',
      ],
      [
        'from numeric strings',
        (doc) => doc.moveTo(60, 540).quadraticCurveTo('60', '60', '540', '60'),
        '60 220 220 60 540 60 c',
      ],
    ])('draws the equivalent cubic %s', (name, draw, curve) => {
      const docData = logData(document);

      draw(document).stroke();
      document.end();

      expect(docData.join('')).toContain(curve);
    });

    test('draws the same cubic as the equivalent SVG Q path', () => {
      const docData = logData(document);

      document.moveTo(60, 540).quadraticCurveTo(60, 60, 540, 60).stroke();
      document.path('M60 540 Q60 60 540 60').stroke();
      document.end();

      expect(docData.join('').match(/60 220 220 60 540 60 c/g)).toHaveLength(2);
    });

    test('keeps the v operator when there is no current point', () => {
      const docData = logData(document);

      document.quadraticCurveTo(60, 60, 540, 60).stroke();
      document.end();

      expect(docData.join('')).toContain('60 60 540 60 v');
    });

    test.each(['stroke', 'fill', 'fillAndStroke', 'clip'])(
      'does not reuse the current point after %s() ends the path',
      (paint) => {
        const docData = logData(document);

        document.moveTo(60, 540).lineTo(540, 60)[paint]();
        document.quadraticCurveTo(60, 60, 540, 60)[paint]();
        document.end();

        expect(docData.join('')).toContain('60 60 540 60 v');
      },
    );

    test.each([
      ['a transform', (doc) => doc.translate(10, 10)],
      ['a transform and closePath', (doc) => doc.translate(10, 10).closePath()],
      ['restore', (doc) => doc.save().scale(2).lineTo(9, 9).restore()],
    ])('keeps the v operator after %s inside the path', (name, change) => {
      const docData = logData(document);

      change(document.moveTo(60, 540).lineTo(540, 60));
      document.quadraticCurveTo(60, 60, 540, 60).stroke();
      document.end();

      expect(docData.join('')).toContain('60 60 540 60 v');
    });

    const bytes = (text) => new TextEncoder().encode(text);

    test.each([
      ['a segment', '60 210 90 90 y'],
      ['a segment from the current point', '60 210 90 90 v'],
      ['a new subpath', '5 5 m', '90 90 l'],
      ['a closed subpath', '90 90 m', '5 5 l', 'h'],
      ['a rectangle', '90 90 20 20 re'],
      ['bytes', bytes('90 90 l\n')],
    ])('continues after addContent() writes %s', (name, ...writes) => {
      const docData = logData(document);

      document.moveTo(30, 210);
      writes.forEach((data) => document.addContent(data));
      document.quadraticCurveTo(150, 90, 210, 90).stroke();
      document.end();

      expect(docData.join('')).toContain('130 90 170 90 210 90 c');
    });

    test.each([
      ['a painted path', 'f*'],
      ['a clipped path', 'W n'],
      ['a missing operand', '90 l'],
      ['several operators at once', '5 5 m 90 90 l'],
      ['a comment', '% 5 5 m'],
      ['an operator in two parts', bytes('90 90 20 20 r'), bytes('e\n')],
      ['a number in two parts', bytes('9'), bytes('0 90 l\n')],
      ['no final line feed', bytes('90 90 l ')],
      ['a string over several lines', 'S BT (a', '5 5 m', '1%) Tj ET 9 9 m'],
      ['an image', 'S BI /W 1 /H 6 /BPC 8 /CS /G ID', '5 5 m', 'EI 9 9 m'],
      ['a curve and closePath', '60 210 90 90 v', 'h'],
    ])(
      'keeps the v operator after addContent() writes %s',
      (name, ...writes) => {
        const docData = logData(document);

        document.moveTo(30, 210);
        writes.forEach((data) => document.addContent(data));
        document.quadraticCurveTo(150, 90, 210, 90).stroke();
        document.end();

        expect(docData.join('')).toContain('150 90 210 90 v');
      },
    );

    test('writes nothing when a number is rejected', () => {
      const docData = logData(document);

      document.moveTo(10, 10).lineTo(40, 10).closePath();
      expect(() => document.quadraticCurveTo(NaN, 0, 5, 5)).toThrow(
        'unsupported number: NaN',
      );
      document.end();

      const vectorObject = getObjects(docData).find((obj) =>
        obj.items.some((item) => item instanceof Buffer),
      );
      const stream = vectorObject.items.find((item) => item instanceof Buffer);
      expect(stream.toString()).toBe(
        '1 0 0 -1 0 792 cm\n10 10 m\n40 10 l\nh\n',
      );
    });

    test('keeps the current point per page', () => {
      const doc = new PDFDocument({
        bufferPages: true,
        compress: false,
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
      });
      const docData = logData(doc);

      doc.moveTo(60, 540);
      doc.addPage();
      doc.quadraticCurveTo(60, 60, 540, 60).stroke();
      doc.switchToPage(0);
      doc.quadraticCurveTo(60, 60, 540, 60).stroke();
      doc.end();

      const data = docData.join('');
      expect(data).toContain('60 60 540 60 v');
      expect(data).toContain('60 220 220 60 540 60 c');
    });
  });

  describe('roundedRect', () => {
    test('uses borderRadius to draw rounded corners by default', () => {
      const docData = logData(document);

      document.roundedRect(50, 50, 100, 80, 20).stroke();
      document.end();

      const objects = getObjects(docData);
      const vectorObject = objects.find((obj) =>
        obj.items.some((item) => item instanceof Buffer),
      );
      const streamBuffer =
        vectorObject &&
        vectorObject.items.find((item) => item instanceof Buffer);
      const streamString = streamBuffer?.toString('ascii') || '';

      // Expect at least one Bezier curve command (`c`) in the vector stream
      expect(streamString).toMatch(/\sc[\s\n]/);
    });

    test('borderRadius array can disable rounded corners', () => {
      const docData = logData(document);

      document.roundedRect(50, 50, 100, 80, [0, 0, 0, 0]).stroke();
      document.end();

      const objects = getObjects(docData);
      const vectorObject = objects.find((obj) =>
        obj.items.some((item) => item instanceof Buffer),
      );
      const streamBuffer =
        vectorObject &&
        vectorObject.items.find((item) => item instanceof Buffer);
      const streamString = streamBuffer?.toString('ascii') || '';

      // No Bezier curve command (`c`) should be present when all corners are disabled
      expect(streamString).not.toMatch(/\sc[\s\n]/);
    });

    test('top-right corner ends at expected point', () => {
      const docData = logData(document);

      const x = 10;
      const y = 20;
      const w = 30;
      const r = 5;

      // Only the top-right corner is rounded (CSS order: TL, TR, BR, BL)
      document.roundedRect(x, y, w, 40, [0, r, 0, 0]).stroke();
      document.end();

      const objects = getObjects(docData);
      const vectorObject = objects.find((obj) =>
        obj.items.some((item) => item instanceof Buffer),
      );
      const streamBuffer =
        vectorObject &&
        vectorObject.items.find((item) => item instanceof Buffer);
      const streamString = streamBuffer?.toString('ascii') || '';

      const expectedX = x + w; // 40
      const expectedY = y + r; // 25

      // Look for a cubic Bezier segment whose end point is (expectedX, expectedY)
      // Numbers are written using PDFObject.number, but these coordinates are integers.
      const endPointPattern = new RegExp(
        `\\b${expectedX}(?:\\.0+)?\\s+${expectedY}(?:\\.0+)?\\s+c\\b`,
      );

      expect(streamString).toMatch(endPointPattern);
    });
  });
});
