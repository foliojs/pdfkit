import { vi } from 'vitest';
import PDFDocument from '../../lib/document';
import { logData } from './helpers';
import Helvetica from '../../lib/font/generated/Helvetica';

describe('PDFDocument', () => {
  describe('font option', () => {
    let fontSpy;

    beforeEach(() => {
      fontSpy = vi.spyOn(PDFDocument.prototype, 'font').mockReturnThis();
    });

    afterEach(() => {
      fontSpy.mockRestore();
    });

    test('not defined', () => {
      new PDFDocument();

      expect(fontSpy).toBeCalledWith('Helvetica', null);
    });

    test('a string value', () => {
      new PDFDocument({ font: 'Roboto' });

      expect(fontSpy).toBeCalledWith('Roboto', null);
    });

    test('a falsy value', () => {
      new PDFDocument({ font: null });
      new PDFDocument({ font: false });
      new PDFDocument({ font: '' });

      expect(fontSpy).not.toBeCalled();
    });
  });

  describe('document info', () => {
    test.each([undefined, null])('leaves out properties set to %s', (value) => {
      const document = new PDFDocument({
        info: { Title: value, Producer: value, CreationDate: value },
      });
      const docData = logData(document);
      document.info.Author = value;
      document.end();

      const data = docData.join('\n');
      expect(data).not.toContain('/Title');
      expect(data).not.toContain('/Author');
      expect(data).toContain('/Producer');
      expect(data).toContain('(PDFKit)');
      expect(data).toContain('/CreationDate');
    });
  });

  test('metadata is present for PDF 1.4', () => {
    let doc = new PDFDocument({ pdfVersion: '1.4' });
    const data = logData(doc);
    doc.end();

    let catalog = data[data.length - 28];

    expect(catalog).toContain('/Metadata');
  });

  test('metadata is NOT present for PDF 1.3', () => {
    let doc = new PDFDocument({ pdfVersion: '1.3' });
    const data = logData(doc);
    doc.end();

    let catalog = data[data.length - 27];

    expect(catalog).not.toContain('/Metadata');
  });

  describe('pageLayout', () => {
    test('sets PageLayout in catalog when provided', () => {
      const doc = new PDFDocument({ pageLayout: 'twoColumnLeft' });
      expect(doc._root.data.PageLayout).toBe('TwoColumnLeft');
    });

    test('does not set PageLayout when not provided', () => {
      const doc = new PDFDocument();
      expect(doc._root.data.PageLayout).toBeUndefined();
    });

    test.each([
      ['singlePage', 'SinglePage'],
      ['oneColumn', 'OneColumn'],
      ['twoColumnLeft', 'TwoColumnLeft'],
      ['twoColumnRight', 'TwoColumnRight'],
      ['twoPageLeft', 'TwoPageLeft'],
      ['twoPageRight', 'TwoPageRight'],
    ])('converts %s to %s', (input, expected) => {
      const doc = new PDFDocument({ pageLayout: input });
      expect(doc._root.data.PageLayout).toBe(expected);
    });
  });

  describe('pdfVersion', () => {
    test.each([
      ['1.7ext3', 3],
      ['1.7ext8', 8],
    ])(
      '%s is PDF 1.7 with Adobe extension level %i',
      (pdfVersion, ExtensionLevel) => {
        const doc = new PDFDocument({ pdfVersion });
        expect(doc.version).toBe(1.7);
        expect(doc._root.data.Extensions).toEqual({
          ADBE: { BaseVersion: '1.7', ExtensionLevel },
        });
      },
    );

    test('1.7 declares no extension level', () => {
      const doc = new PDFDocument({ pdfVersion: '1.7' });
      expect(doc._root.data.Extensions).toBeUndefined();
    });
  });

  describe('onPageAdded option', () => {
    test.each([{}, { autoFirstPage: true }])(
      'runs once during construction and once per addPage, options %j',
      (options) => {
        let pageNumber = 0;
        const onPageAdded = vi.fn((d) => {
          pageNumber += 1;
          d.text(`page ${pageNumber} text`);
        });
        const doc = new PDFDocument({
          bufferPages: true,
          compress: false,
          ...options,
          onPageAdded,
        });
        const data = logData(doc);

        expect(onPageAdded).toHaveBeenCalledTimes(1);
        expect(onPageAdded).toHaveBeenLastCalledWith(doc);

        doc.addPage();
        expect(onPageAdded).toHaveBeenCalledTimes(2);
        expect(onPageAdded).toHaveBeenLastCalledWith(doc);

        doc.end();
        expect(data).toContainText({ text: 'page 1 text' });
        expect(data).toContainText({ text: 'page 2 text' });
      },
    );

    test('runs on the first manual addPage with autoFirstPage: false', () => {
      const onPageAdded = vi.fn();
      const doc = new PDFDocument({ autoFirstPage: false, onPageAdded });

      expect(onPageAdded).not.toHaveBeenCalled();

      doc.addPage();
      expect(onPageAdded).toHaveBeenCalledTimes(1);
      expect(onPageAdded).toHaveBeenLastCalledWith(doc);
      doc.end();
    });

    test('receives the document on the browser stream', async () => {
      vi.resetModules();
      vi.doMock('#stream', () => import('../../lib/stream/browser.js'));
      try {
        const standardFonts = await import('../../lib/font/standard_fonts');
        standardFonts.registerStdFonts(Helvetica);
        const { default: BrowserPDFDocument } =
          await import('../../lib/document');

        const onPageAdded = vi.fn((d) => d.text('browser first page'));
        const doc = new BrowserPDFDocument({ compress: false, onPageAdded });
        const data = logData(doc);

        expect(onPageAdded).toHaveBeenCalledTimes(1);
        expect(onPageAdded).toHaveBeenLastCalledWith(doc);

        doc.end();
        expect(data).toContainText({ text: 'browser first page' });
      } finally {
        vi.doUnmock('#stream');
        vi.resetModules();
      }
    });

    test('does not change listeners attached after construction', () => {
      const doc = new PDFDocument();
      const trace = [];
      doc.on('pageAdded', () => trace.push('on'));
      doc.once('pageAdded', () => trace.push('once'));

      expect(trace).toEqual([]);

      doc.addPage();
      expect(trace).toEqual(['on', 'once']);

      doc.addPage();
      expect(trace).toEqual(['on', 'once', 'on']);
      doc.end();
    });
  });

  describe('switchToPage', () => {
    let doc;

    beforeEach(() => {
      doc = new PDFDocument({
        bufferPages: true,
        compress: false,
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
      });
    });

    test('maps annotations with the transformation of that page', () => {
      const docData = logData(doc);
      doc.addPage({ size: [612, 600] });
      doc.translate(30, 30);
      doc.switchToPage(0);
      doc.link(10, 10, 100, 20, 'http://example.com');
      doc.end();

      expect(docData.join('\n')).toContain('/Rect [10 762 110 782]');
    });

    test('restores the transformations saved on that page', () => {
      const docData = logData(doc);
      doc.save().translate(50, 50);
      doc.addPage({ size: [612, 600] });
      doc.save().translate(30, 30);
      doc.switchToPage(0);
      doc.link(10, 10, 100, 20, 'http://example.com/a');
      doc.restore();
      doc.link(10, 10, 100, 20, 'http://example.com/b');
      doc.end();

      expect(docData.join('\n')).toContain('/Rect [60 712 160 732]');
      expect(docData.join('\n')).toContain('/Rect [10 762 110 782]');
    });

    test('keeps the transformations of the page it leaves', () => {
      const docData = logData(doc);
      doc.addPage({ size: [612, 600] });
      doc.save().translate(30, 30);
      doc.switchToPage(0);
      doc.switchToPage(1);
      doc.link(10, 10, 100, 20, 'http://example.com/a');
      doc.restore();
      doc.link(10, 10, 100, 20, 'http://example.com/b');
      doc.end();

      expect(docData.join('\n')).toContain('/Rect [40 540 140 560]');
      expect(docData.join('\n')).toContain('/Rect [10 570 110 590]');
    });

    test('keeps the transformations saved on a page restored on the next', () => {
      const docData = logData(doc);
      doc.save().translate(50, 50);
      doc.addPage();
      doc.restore().translate(100, 100);
      doc.switchToPage(0);
      doc.restore();
      doc.link(10, 10, 100, 20, 'http://example.com');
      doc.end();

      expect(docData.join('\n')).toContain('/Rect [10 762 110 782]');
    });

    test('paints a gradient with the transformation of that page', () => {
      const docData = logData(doc);
      const gradient = doc.linearGradient(0, 0, 0, 100);
      gradient.stop(0, 'red').stop(1, 'blue');
      doc.rect(0, 0, 100, 100).fill(gradient);
      doc.addPage({ size: [612, 600] });
      doc.translate(30, 30);
      doc.switchToPage(0);
      doc.rect(200, 0, 100, 100).fill(gradient);
      doc.end();

      // the gradient is used again on the first page
      expect(docData).toContainChunk([
        '6 0 obj',
        `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh1 11 0 R
>>
/ColorSpace <<
>>
>>`,
      ]);
    });
  });
});
