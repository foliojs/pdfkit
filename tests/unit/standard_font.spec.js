import PDFDocument from '../../lib/document';
import { STANDARD_FONT_NAMES } from '../../lib/font/standard_fonts';
import { WIN_ANSI_MAP } from '../../lib/font/afm';
import { collectPdf } from './helpers';

describe('standard fonts - hyphens and spaces outside WinAnsi', () => {
  const encode = (text) => {
    const doc = new PDFDocument();
    const [encoded, positions] = doc._font.encode(text);
    return { doc, encoded, positions };
  };

  test('narrow no-break space becomes a no-break space - #1071', () => {
    const { encoded, positions } = encode('1\u202f0');
    expect(encoded).toEqual(['31', 'a0', '30']);
    expect(positions[1].advanceWidth).toBe(278);
  });

  test('non-breaking hyphen becomes a hyphen - #1040', () => {
    const { encoded, positions } = encode('a\u2011b');
    expect(encoded).toEqual(['61', '2d', '62']);
    expect(positions[1].advanceWidth).toBe(333);
  });

  test('characters WinAnsi can encode stay the same', () => {
    expect(encode('a\u20ac\u2014\u00e9').encoded).toEqual([
      '61',
      '80',
      '97',
      'e9',
    ]);
  });
});

describe('standard fonts - characters WinAnsi cannot encode', () => {
  const encode = (text) => new PDFDocument()._font.encode(text);

  // The hex strings of the TJ operators written for the text
  const textHex = (text) => {
    const doc = new PDFDocument({ compress: false });
    doc.font('Helvetica').text(text);
    const data = collectPdf(doc);
    return [...data.matchAll(/<([0-9a-f]*)> -?\d/g)].map((m) => m[1]);
  };

  test('a character outside WinAnsi is written as one byte', () => {
    expect(encode('a\u0416b')[0]).toEqual(['61', '00', '62']);
    expect(encode('a\u6211b')[0]).toEqual(['61', '00', '62']);
    expect(encode('a\u{1F600}b')[0]).toEqual(['61', '00', '62']);
  });

  test('the text after such a character keeps its bytes - #1251', () => {
    expect(textHex('\u03b1\u03b3\u03a9\u042d end').join('')).toBe(
      '0000000020656e64',
    );
    expect(textHex('a\u0416b\u{1F600}c').join('')).toBe('6100620063');
  });
});

describe('standard fonts - measuring text', () => {
  // The sum of the glyph widths and the kerning, looked up one by one
  const expectedAdvances = ({ font }, text) =>
    font.advancesForGlyphs(font.glyphsForString(text));
  const sum = (advances) => advances.reduce((a, b) => a + b, 0);

  const characters = [
    ...Array.from({ length: 0x120 }, (_, code) => String.fromCharCode(code)),
    ...Object.keys(WIN_ANSI_MAP).map((code) => String.fromCharCode(code)),
    '\u0416',
    '\u{1F600}',
    '\ud83d',
    '\ude00',
  ];

  test.each(STANDARD_FONT_NAMES)(
    'every pair of characters has its width and kerning in %s',
    (name) => {
      const font = new PDFDocument().font(name)._font;
      const different = [];
      for (const left of characters) {
        for (const right of characters) {
          const text = left + right;
          const expected = sum(expectedAdvances(font, text));
          // the second call reads the stored advances
          if (
            font.widthOfString(text, 1000) !== expected ||
            font.widthOfString(text, 1000) !== expected
          ) {
            different.push(text);
          }
        }
      }
      expect(different).toEqual([]);
    },
  );

  test('kerns within the text but not after its last character', () => {
    const font = new PDFDocument()._font;
    expect(font.widthOfString('A', 1000)).toBe(667);
    expect(font.widthOfString('AV', 1000)).toBe(667 - 70 + 667);
    expect(font.widthOfString('A', 1000)).toBe(667);
    expect(font.widthOfString('A\u0000V', 1000)).toBe(667 + 667);
  });

  test('empty text and values that are not strings', () => {
    const font = new PDFDocument()._font;
    expect(font.widthOfString('', 1000)).toBe(0);
    expect(font.widthOfString(10, 1000)).toBe(556 * 2);
  });

  test('encode() positions add up to the measured width', () => {
    const font = new PDFDocument()._font;
    const text = 'AV To\u{1F600}\u20acW.';
    const [encoded, positions] = font.encode(text);
    const advances = positions.map(({ xAdvance }) => xAdvance);
    expect(encoded).toHaveLength(positions.length);
    expect(advances).toEqual(expectedAdvances(font, text));
    expect(font.widthOfString(text, 1000)).toBe(sum(advances));
    expect(positions[0]).toEqual({
      xAdvance: 667 - 70,
      yAdvance: 0,
      xOffset: 0,
      yOffset: 0,
      advanceWidth: 667,
    });
  });
});
