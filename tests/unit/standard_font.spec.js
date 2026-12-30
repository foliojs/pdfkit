import PDFDocument from '../../lib/document';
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

describe('standard fonts - Encoding entry', () => {
  const fontDictionary = (name) => {
    const doc = new PDFDocument({ font: name });
    doc.text('abc');
    const [dictionary] = collectPdf(doc).match(/<<\n\/Type \/Font\n[^>]*>>/);
    return dictionary;
  };

  test.each(['Helvetica', 'Courier-Bold', 'Times-Roman'])(
    '%s uses WinAnsiEncoding',
    (name) => {
      expect(fontDictionary(name)).toContain('/Encoding /WinAnsiEncoding');
    },
  );

  test.each(['Symbol', 'ZapfDingbats'])(
    '%s uses its built-in encoding',
    (name) => {
      const dictionary = fontDictionary(name);
      expect(dictionary).toContain(`/BaseFont /${name}`);
      expect(dictionary).not.toContain('/Encoding');
    },
  );
});
