import { vi } from 'vitest';
import { readFileSync } from 'fs';
import { create } from 'fontkit';
import PDFDocument from '../../lib/document';
import PDFFontFactory from '../../lib/font_factory';
import StandardFont from '../../lib/font/standard';
import { STANDARD_FONT_NAMES } from '../../lib/font/standard_fonts';
import { logData, collectPdf, missingObjects, renderPdf } from './helpers';

describe('PDFFontFactory', () => {
  test.each(STANDARD_FONT_NAMES)('opens generated metrics for %s', (name) => {
    const font = PDFFontFactory.open({}, name, undefined, 'F1');

    expect(font).toBeInstanceOf(StandardFont);
    expect(font.name).toBe(name);
    expect(font.id).toBe('F1');
  });

  test.each(['Symbol', 'ZapfDingbats'])(
    'measures text in %s with its built-in encoding',
    (name) => {
      const document = new PDFDocument();

      expect(document.font(name).widthOfString('ABG')).toBeGreaterThan(0);
    },
  );

  test('rejects unsupported input', () => {
    expect(() => PDFFontFactory.open({}, {})).toThrow(
      'Not a supported font format or standard PDF font.',
    );
  });
});

describe('fontkit font instance sources', () => {
  const parseFont = (file = 'tests/fonts/Roboto-Regular.ttf') =>
    create(readFileSync(file));

  test('doc.font() embeds a parsed font instance and renders text', () => {
    const doc = new PDFDocument({ compress: false });
    doc.font(parseFont()).text('parsed roboto');

    const pdf = collectPdf(doc);

    expect(pdf).toContain('Roboto-Regular');
    expect(pdf).toContain('startxref');
    expect(missingObjects(pdf)).toHaveLength(0);
  });

  test('the same instance passed twice reuses the embedded font', () => {
    const doc = new PDFDocument({ font: null });
    const font = parseFont();

    doc.font(font);
    const first = doc._font;
    const familyCount = Object.keys(doc._fontFamilies).length;

    doc.font(font);

    expect(doc._font).toBe(first);
    expect(Object.keys(doc._fontFamilies)).toHaveLength(familyCount);
  });

  test('different instances do not collide', () => {
    const doc = new PDFDocument({ font: null });

    doc.font(parseFont('tests/fonts/Roboto-Regular.ttf'));
    const regular = doc._font;
    doc.font(parseFont('tests/fonts/Roboto-Italic.ttf'));
    const italic = doc._font;

    expect(italic).not.toBe(regular);
    expect(doc._fontFamilies['Roboto-Regular']).toBe(regular);
    expect(doc._fontFamilies['Roboto-Italic']).toBe(italic);
  });

  test('registerFont accepts a parsed font instance', () => {
    const doc = new PDFDocument({ compress: false });
    doc.registerFont('MyFont', parseFont());
    doc.font('MyFont').text('registered parsed font');

    expect(doc._fontFamilies['MyFont']).toBe(doc._font);

    const pdf = collectPdf(doc);
    expect(missingObjects(pdf)).toHaveLength(0);
  });
});

describe('EmbeddedFont', () => {
  test('no fontLayoutCache option', () => {
    const document = new PDFDocument();
    const font = PDFFontFactory.open(
      document,
      'tests/fonts/Roboto-Regular.ttf',
    );
    const runSpy = vi.spyOn(font, 'layoutRun');

    font.layout('test');
    font.layout('test');
    font.layout('test');
    font.layout('test');

    expect(runSpy).toBeCalledTimes(1);
  });

  test('fontLayoutCache = false', () => {
    const document = new PDFDocument({ fontLayoutCache: false });
    const font = PDFFontFactory.open(
      document,
      'tests/fonts/Roboto-Regular.ttf',
    );
    const runSpy = vi.spyOn(font, 'layoutRun');

    font.layout('test');
    font.layout('test');
    font.layout('test');
    font.layout('test');

    expect(runSpy).toBeCalledTimes(4);
  });

  describe('emebed', () => {
    test('sets BaseName based on font id and postscript name', () => {
      const document = new PDFDocument();
      const font = PDFFontFactory.open(
        document,
        'tests/fonts/Roboto-Regular.ttf',
        undefined,
        'F1099',
      );
      const dictionary = {
        end: () => {},
      };
      font.dictionary = dictionary;
      font.embed();

      expect(dictionary.data.BaseFont).toBe('BAJJZZ+Roboto-Regular');
    });

    test.each([
      ['Roboto-Regular', 'Roboto-Regular'],
      ['Roboto Regular', 'Roboto_Regular'],
      ['A/B#%()<>[]{}\n\t', 'A#2FB#23#25#28#29#3C#3E#5B#5D#7B#7D#0A#09'],
      ['A\0B\u012fC\u010aD\u{1f600}', 'A_B_C_D_'],
    ])(
      'writes %j as one PDF name in subset and complete fonts',
      async (name, expected) => {
        const font = create(readFileSync('tests/fonts/Roboto-Regular.ttf'));
        Object.defineProperty(font, 'postscriptName', { value: name });
        const doc = new PDFDocument();
        doc.font(font).text('Hello');
        doc.initForm({ embedFonts: true });
        doc.formText('field', 10, 10, 100, 20);

        // Check the final bytes, since the writer truncates code units to bytes.
        const pdf = (await renderPdf(doc)).toString('latin1');
        const subset = 'CZZZZZ+' + expected;
        expect(pdf.match(/^\/(?:FontName|BaseFont) .+$/gm)).toEqual([
          '/FontName /' + subset,
          '/BaseFont /' + subset,
          '/BaseFont /' + subset,
          '/FontName /' + expected,
          '/BaseFont /' + expected,
          '/BaseFont /' + expected,
        ]);
      },
    );
  });

  describe('widths', () => {
    // the widths the /W array of the CIDFont gives, from CID 0 on
    const cidWidths = (pdf) =>
      pdf
        .match(/\/W \[0 \[([^\]]*)\]\]/)[1]
        .split(' ')
        .map(Number);

    test('writes the width of the .notdef glyph in thousandths of an em', () => {
      const doc = new PDFDocument({ compress: false });
      // Roboto has 2048 units per em, and its .notdef glyph is 908 units wide.
      // It has no U+4E2D, which is drawn with that glyph
      doc.font('tests/fonts/Roboto-Regular.ttf').text('A中B');

      expect(cidWidths(collectPdf(doc))[0]).toBe(443.359375);
    });

    test('writes the .notdef width when no character is drawn with it', () => {
      const doc = new PDFDocument({ compress: false });
      doc.font('tests/fonts/Roboto-Regular.ttf').text('AB');

      expect(cidWidths(collectPdf(doc))[0]).toBe(443.359375);
    });

    test('gives the .notdef glyph the width text is laid out with', () => {
      const doc = new PDFDocument({ compress: false });
      // this subset of Noto Kufi Arabic has no A, and 2048 units per em
      doc.font('tests/fonts/NotoKufiArabic-Subset.ttf').fontSize(10);
      const width = doc.widthOfString('A');
      doc.text('A');

      expect(cidWidths(collectPdf(doc))[0]).toBeCloseTo(width * 100, 4);
    });

    test('keeps the .notdef width of a font with 1000 units per em', () => {
      const doc = new PDFDocument({ compress: false });
      doc.font('tests/fonts/Montserrat-Bold.otf').text('A中B');

      expect(cidWidths(collectPdf(doc))[0]).toBe(587);
    });
  });

  describe('toUnicodeMap', () => {
    test('bfrange lines should not cross highcode boundary', () => {
      const doc = new PDFDocument({ compress: false });
      const font = PDFFontFactory.open(
        doc,
        'tests/fonts/Roboto-Regular.ttf',
        undefined,
        'F1099',
      );

      // 398 different glyphs
      font.encode('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
      font.encode('abcdefghijklmnopqrstuvwxyz');
      font.encode('ÁÀÂÄÅÃÆÇÐÉÈÊËÍÌÎÏÑÓÒÔÖÕØŒÞÚÙÛÜÝŸ');
      font.encode('áàâäãåæçðéèêëíìîïıñóòôöõøœßþúùûüýÿ');
      font.encode('ĀĂĄĆČĎĐĒĖĘĚĞĢĪĮİĶŁĹĻĽŃŅŇŌŐŔŖŘŠŚŞȘŢȚŤŪŮŰŲŽŹŻ');
      font.encode('āăąćčďđēėęěğģīįķłĺļľńņňōőŕŗřšśşșţțťūůűųžźż');
      font.encode('ΑΒΓ∆ΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΆΈΉΊΌΎΏΪΫ');
      font.encode('αβγδεζηθικλµνξοπρςστυφχψωάέήίόύώϊϋΐΰ');
      font.encode('АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ');
      font.encode('абвгдежзийклмнопрстуфхцчшщъыьэюя');
      font.encode('ЀЁЂЃЄЅІЇЈЉЊЋЌЍЎЏҐӁҒҖҚҢҮҰҲҶҺӘӢӨӮ');
      font.encode('ѐёђѓєѕіїјљњћќѝўџґӂғҗқңүұҳҷһәӣөӯ');

      const docData = logData(doc);
      font.toUnicodeCmap();
      const text = docData.map((d) => d.toString('utf8')).join('');

      let glyphs = 0;
      for (const block of text.matchAll(
        /beginbfrange\n((?:.|\n)*?)\nendbfrange/g,
      )) {
        for (const line of block[1].matchAll(
          /^<([0-9a-f]+)>\s+<([0-9a-f]+)>\s+\[/gim,
        )) {
          const low = parseInt(line[1], 16);
          const high = parseInt(line[2], 16);
          glyphs += high - low + 1;
          expect(high & 0xffffff00).toBe(low & 0xffffff00);
        }
      }

      expect(glyphs).toBe(398 + 1);
    });

    test('beginbfrange count should match actual number of ranges', () => {
      const doc = new PDFDocument({ compress: false });
      const font = PDFFontFactory.open(
        doc,
        'tests/fonts/Roboto-Regular.ttf',
        undefined,
        'F1099',
      );

      // Generate more than 256 unique characters to trigger multiple bfrange entries
      // Each chunk is 256 characters, so we need >256 to get multiple ranges
      const chars = [];

      // Add ASCII characters (0-127)
      for (let i = 32; i < 127; i++) {
        chars.push(String.fromCharCode(i));
      }

      // Add extended Latin characters (128-255)
      for (let i = 160; i < 256; i++) {
        chars.push(String.fromCharCode(i));
      }

      // Add additional Unicode characters to exceed 256
      const additionalChars =
        'ÁÀÂÄÅÃÆÇÐÉÈÊËÍÌÎÏÑÓÒÔÖÕØŒÞÚÙÛÜÝŸáàâäãåæçðéèêëíìîïıñóòôöõøœßþúùûüýÿĀĂĄĆČĎĐĒĖĘĚĞĢĪĮİĶŁĹĻĽŃŅŇŌŐŔŖŘŠŚŞȘŢȚŤŪŮŰŲŽŹŻāăąćčďđēėęěğģīįķłĺļľńņňōőŕŗřšśşșţțťūůűųžźż';

      const allChars = chars.join('') + additionalChars;
      font.encode(allChars);

      const docData = logData(doc);
      font.toUnicodeCmap();
      const text = docData.map((d) => d.toString('utf8')).join('');

      // Extract the count declaration from "N beginbfrange"
      const beginbfrangeMatch = text.match(/(\d+)\s+beginbfrange/);
      expect(beginbfrangeMatch).not.toBeNull();
      const declaredCount = parseInt(beginbfrangeMatch[1], 10);

      // Count actual bfrange entries
      let actualRangeCount = 0;
      const bfrangeBlockMatch = text.match(
        /beginbfrange\n((?:.|\n)*?)\nendbfrange/,
      );
      if (bfrangeBlockMatch) {
        const bfrangeContent = bfrangeBlockMatch[1];
        // Match each bfrange line: <start> <end> [entries]
        const rangeMatches = bfrangeContent.matchAll(
          /^<([0-9a-f]+)>\s+<([0-9a-f]+)>\s+\[/gm,
        );
        actualRangeCount = [...rangeMatches].length;
      }

      // The declared count must match the actual number of ranges
      expect(declaredCount).toBe(actualRangeCount);
      expect(actualRangeCount).toBeGreaterThan(1); // Should have multiple ranges when >256 chars
    });

    test('beginbfrange count should be 1 for fonts with <=256 characters', () => {
      const doc = new PDFDocument({ compress: false });
      const font = PDFFontFactory.open(
        doc,
        'tests/fonts/Roboto-Regular.ttf',
        undefined,
        'F1099',
      );

      // Generate exactly 256 characters
      const chars = [];
      for (let i = 0; i < 256; i++) {
        chars.push(String.fromCharCode(i + 32)); // Start from space (32) to avoid control chars
      }
      font.encode(chars.join(''));

      const docData = logData(doc);
      font.toUnicodeCmap();
      const text = docData.map((d) => d.toString('utf8')).join('');

      // Extract the count declaration
      const beginbfrangeMatch = text.match(/(\d+)\s+beginbfrange/);
      expect(beginbfrangeMatch).not.toBeNull();
      const declaredCount = parseInt(beginbfrangeMatch[1], 10);

      // Count actual bfrange entries
      let actualRangeCount = 0;
      const bfrangeBlockMatch = text.match(
        /beginbfrange\n((?:.|\n)*?)\nendbfrange/,
      );
      if (bfrangeBlockMatch) {
        const bfrangeContent = bfrangeBlockMatch[1];
        const rangeMatches = bfrangeContent.matchAll(
          /^<([0-9a-f]+)>\s+<([0-9a-f]+)>\s+\[/gm,
        );
        actualRangeCount = [...rangeMatches].length;
      }

      // For <=256 characters, should have exactly 1 range
      expect(declaredCount).toBe(1);
      expect(actualRangeCount).toBe(1);
      expect(declaredCount).toBe(actualRangeCount);
    });

    test('writes multi-character mappings as hex strings without whitespace', () => {
      const doc = new PDFDocument({ compress: false });
      const font = PDFFontFactory.open(
        doc,
        'tests/fonts/Roboto-Regular.ttf',
        undefined,
        'F1099',
      );

      // Roboto draws "fi" and "fl" with one ligature glyph each
      font.encode('fish flow');

      const docData = logData(doc);
      font.toUnicodeCmap();
      const text = docData.map((d) => d.toString('utf8')).join('');

      expect(text).toContain('<00660069>');
      expect(text).toContain('<0066006c>');
      expect(text).not.toMatch(/<[0-9a-f]+\s+[0-9a-f]+>/i);
    });
  });
});

describe('sizeToPoint', () => {
  let doc;
  beforeEach(() => {
    doc = new PDFDocument({
      font: 'Helvetica',
      fontSize: 12,
      size: [250, 500],
      margin: { top: 10, right: 5, bottom: 10, left: 5 },
    });
  });

  test.each([
    [1, 1],
    ['1', 1],
    [true, 1],
    [false, 0],
    ['1em', 12],
    ['1in', 72],
    ['1px', 0.75],
    ['1cm', 28.3465],
    ['1mm', 2.8346],
    ['1pc', 12],
    ['1ex', 11.1],
    ['1ch', 6.672],
    ['1vw', 2.5],
    ['1vh', 5],
    ['1vmin', 2.5],
    ['1vmax', 5],
    ['1%', 0.12],
    ['1pt', 1],
  ])('%o -> %s', (size, expected) => {
    expect(doc.sizeToPoint(size)).toBeCloseTo(expected, 4);
  });

  test('1rem -> 12', () => {
    doc.fontSize(15);
    expect(doc.sizeToPoint('1em')).toEqual(15);
    expect(doc.sizeToPoint('1rem')).toEqual(12);
  });
});

describe('font name collision', () => {
  // fake font with a bogus checksum so isEqualFont always returns false
  const makeCachedFont = (name, id) => ({
    name,
    id,
    font: { _tables: { head: { checkSumAdjustment: -1 } } },
    ref: vi.fn(),
    finalize: vi.fn(),
    embedded: false,
  });

  afterEach(() => vi.restoreAllMocks());

  describe('name-alias slot is not overwritten when already occupied', () => {
    test('does not overwrite existing font on postscript name collision', () => {
      const doc = new PDFDocument({ font: null, compress: false });
      const existingFont = makeCachedFont('Roboto-Regular', 'F0');
      doc._fontFamilies['Roboto-Regular'] = existingFont;

      doc.registerFont('Roboto', 'tests/fonts/Roboto-Regular.ttf');
      doc.font('Roboto');

      expect(doc._fontFamilies['Roboto-Regular']).toBe(existingFont);
      expect(doc._fontFamilies['Roboto']).toBeDefined();
      expect(doc._fontFamilies['Roboto']).not.toBe(existingFont);
    });
  });

  describe('buffer-loaded font with name collision is registered under its id', () => {
    test('registers under id when postscript name slot is taken', () => {
      const doc = new PDFDocument({ font: null, compress: false });
      const existingFont = makeCachedFont('Roboto-Regular', 'F0');
      doc._fontFamilies['Roboto-Regular'] = existingFont;

      const buf = readFileSync('tests/fonts/Roboto-Regular.ttf');
      doc.font(buf);

      const loaded = doc._font;
      expect(doc._fontFamilies[loaded.id]).toBe(loaded);
      expect(doc._fontFamilies['Roboto-Regular']).toBe(existingFont);
    });
  });

  describe('document completes without dangling references', () => {
    test('standard + registered embedded font', () => {
      const doc = new PDFDocument({ compress: false });

      doc.text('standard helvetica');
      doc.registerFont('Roboto', 'tests/fonts/Roboto-Regular.ttf');
      doc.font('Roboto').text('embedded roboto');

      const pdf = collectPdf(doc);

      expect(pdf).toContain('startxref');
      expect(pdf).toContain('%%EOF');
      expect(missingObjects(pdf)).toHaveLength(0);
    });

    test('buffer font with name collision', () => {
      const doc = new PDFDocument({ compress: false });
      doc._fontFamilies['Roboto-Regular'] = makeCachedFont(
        'Roboto-Regular',
        'F0',
      );

      const buf = readFileSync('tests/fonts/Roboto-Regular.ttf');
      doc.font(buf).text('buffer roboto');

      const pdf = collectPdf(doc);

      expect(pdf).toContain('startxref');
      expect(pdf).toContain('%%EOF');
      expect(missingObjects(pdf)).toHaveLength(0);
    });
  });
});

describe('registered font files', () => {
  test('a font file is not parsed for every cell when tables restore it', () => {
    const doc = new PDFDocument({ font: null });
    doc.registerFont('Body', 'tests/fonts/Roboto-Regular.ttf');
    doc.font('Body');
    const font = doc._font;
    const open = vi.spyOn(PDFFontFactory, 'open');

    doc.table({
      data: [
        ['a', 'b', 'c'],
        ['d', 'e', 'f'],
      ],
    });

    // tables restore the font by its path, which is not known yet
    expect(open).toHaveBeenCalledTimes(1);
    expect(doc._font).toBe(font);
    open.mockRestore();
  });

  test('names registered for the same file share one embedded font', () => {
    const doc = new PDFDocument({ font: null });
    doc.registerFont('Body', 'tests/fonts/Roboto-Regular.ttf');
    doc.registerFont('Note', 'tests/fonts/Roboto-Regular.ttf');
    const open = vi.spyOn(PDFFontFactory, 'open');

    doc.font('Body').text('Body');
    const font = doc._font;
    doc.font('Note').text('Note');
    doc.font('Body').font('Note');

    expect(open).toHaveBeenCalledTimes(2);
    expect(doc._font).toBe(font);
    open.mockRestore();

    expect(collectPdf(doc).match(/\/FontFile2 /g)).toHaveLength(1);
  });
});

describe('variable font families', () => {
  const OSWALD = 'tests/fonts/Oswald-Subset.ttf';
  const CAVEAT = 'tests/fonts/Caveat-Subset.ttf';
  const load = (doc, ...args) => doc.font(...args)._font;

  test.each([
    ['paths', (file) => file],
    ['binary data', (file) => readFileSync(file)],
  ])('two fonts can have a family of the same name, from %s', (_, source) => {
    const doc = new PDFDocument({ font: null });

    expect(load(doc, source(OSWALD), 'Bold').name).toBe('Oswald-Regular');
    expect(load(doc, source(CAVEAT), 'Bold').name).toBe('Caveat-Regular');
  });

  test('two families of one font are different fonts', () => {
    const doc = new PDFDocument({ font: null });
    const regular = load(doc, OSWALD, 'Regular');
    const regularWidth = doc.widthOfString('Bold');
    const bold = load(doc, OSWALD, 'Bold');

    expect(bold.id).not.toBe(regular.id);
    expect(doc.widthOfString('Bold')).toBeGreaterThan(regularWidth);
    expect(load(doc, OSWALD, 'Regular').id).toBe(regular.id);

    doc.text('Bold').font(OSWALD, 'Bold').text('Bold');
    const pdf = collectPdf(doc);
    expect(pdf.match(/\/FontFile2 /g)).toHaveLength(2);
    expect(missingObjects(pdf)).toHaveLength(0);
  });

  test('variations made with fontkit are different fonts', () => {
    const doc = new PDFDocument({ font: null });
    const font = create(readFileSync(OSWALD));
    const light = load(doc, font.getVariation({ wght: 200 }));
    const bold = load(doc, font.getVariation({ wght: 700 }));

    expect(bold.id).not.toBe(light.id);
    expect(load(doc, font.getVariation({ wght: 700 })).id).toBe(bold.id);
  });

  test('a family is parsed once for the same binary data', () => {
    const doc = new PDFDocument({ font: null });
    const data = readFileSync(OSWALD);
    const open = vi.spyOn(PDFFontFactory, 'open');
    const bold = load(doc, data, 'Bold');

    expect(load(doc, data, 'Bold').id).toBe(bold.id);
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  test('a loaded family is still found by its name alone', () => {
    const doc = new PDFDocument({ font: null });
    const bold = load(doc, OSWALD, 'Bold');
    load(doc, CAVEAT, 'Bold');

    expect(load(doc, 'Bold').id).toBe(bold.id);
  });

  test('a registered font can be named like a loaded family', () => {
    const doc = new PDFDocument({ font: null });
    doc.registerFont('Body', OSWALD, 'Bold');
    doc.registerFont('Bold', 'tests/fonts/Roboto-Medium.ttf');
    load(doc, 'Body');
    load(doc, CAVEAT, 'Bold');

    expect(load(doc, 'Bold').name).toBe('Roboto-Medium');
  });

  test('a registered family is embedded once when a table restores it', () => {
    const doc = new PDFDocument({ font: null });
    doc.registerFont('Body', OSWALD, 'Regular');
    doc.registerFont('Strong', OSWALD, 'Bold');
    doc.font('Body').text('Regular');
    const bold = load(doc, 'Strong');

    doc.table({ data: [['Bold']] });

    expect(doc._font.id).toBe(bold.id);
    expect(collectPdf(doc).match(/\/FontFile2 /g)).toHaveLength(2);
  });
});

describe('binary font sources', () => {
  const data = () =>
    new Uint8Array(readFileSync('tests/fonts/Roboto-Regular.ttf'));

  test('the same data passed twice is parsed once', () => {
    const doc = new PDFDocument({ font: null });
    const open = vi.spyOn(PDFFontFactory, 'open');
    const buf = data();

    doc.font(buf);
    const first = doc._font;
    doc.font(buf);

    expect(doc._font.id).toBe(first.id);
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  test('a registered binary font is parsed once when tables restore it', () => {
    const doc = new PDFDocument({ font: null });
    doc.registerFont('Body', data());
    doc.font('Body');
    const open = vi.spyOn(PDFFontFactory, 'open');

    doc.table({
      data: [
        ['a', 'b', 'c'],
        ['d', 'e', 'f'],
      ],
    });

    expect(open).not.toHaveBeenCalled();
    expect(doc._font.name).toBe('Roboto-Regular');
    open.mockRestore();
  });

  test('different data of the same font still embeds one font', () => {
    const doc = new PDFDocument({ font: null });

    doc.font(data());
    const first = doc._font;
    doc.font(data());

    expect(doc._font.id).toBe(first.id);
  });

  test('a duplicate buffer passed again reuses the embedded font', () => {
    const doc = new PDFDocument({ font: null });
    const buf = data();

    doc.font(data());
    const first = doc._font;
    doc.font(buf);
    doc.font(buf);

    expect(doc._font.id).toBe(first.id);
  });
});

describe('standard font metrics', () => {
  test('are shared across documents', () => {
    const first = new PDFDocument().font('Helvetica-Bold')._font;
    const second = new PDFDocument().font('Helvetica-Bold')._font;

    expect(second).not.toBe(first);
    expect(second.font).toBe(first.font);
  });
});
