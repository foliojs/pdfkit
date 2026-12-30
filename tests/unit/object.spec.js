import PDFObject, { escapeName } from '../../lib/object';

describe('PDFObject', () => {
  describe('convert', () => {
    test('string literal', () => {
      expect(PDFObject.convert('test')).toEqual('/test');
    });

    test('string literal with unicode', () => {
      expect(PDFObject.convert('αβγδ')).toEqual('/αβγδ');
    });

    test('String object', () => {
      expect(PDFObject.convert(new String('test'))).toEqual('(test)');
    });

    test('String object with unicode', () => {
      const result = PDFObject.convert(new String('αβγδ'));
      expect(result.length).toEqual(12);
      expect(result).toMatchInlineSnapshot(`"(þÿ±²³´)"`);
    });

    test('byte array', () => {
      const bytes = new Uint8Array([0x00, 0x7f, 0xff]);
      expect(PDFObject.convert(bytes)).toEqual('<007fff>');
    });

    test('byte array is encrypted like any other string', () => {
      const invert = (bytes) => bytes.map((byte) => byte ^ 0xff);
      const bytes = new Uint8Array([0x00, 0x7f, 0xff]);
      expect(PDFObject.convert({ a: bytes }, invert)).toEqual(
        '<<\n/a <ff8000>\n>>',
      );
    });

    test('dictionary omits keys whose value is undefined', () => {
      expect(PDFObject.convert({ a: 1, b: undefined, c: 2 })).toEqual(
        '<<\n/a 1\n/c 2\n>>',
      );
    });

    test('dictionary keeps an explicit null', () => {
      expect(PDFObject.convert({ a: null })).toEqual('<<\n/a null\n>>');
    });

    test('array converts an undefined entry to null to keep positions', () => {
      expect(PDFObject.convert([1, undefined, 2])).toEqual('[1 null 2]');
    });

    test('an array hole keeps its position', () => {
      // `.map` skipped holes, so the entry vanished and every later index
      // shifted down: `[1, , 2]` serialised as a two-element array.
      // eslint-disable-next-line no-sparse-arrays
      expect(PDFObject.convert([1, , 2])).toEqual('[1 null 2]');
    });
  });

  describe('escapeName', () => {
    test('should escape unsafe characters', () => {
      expect(escapeName('PANTONE 295 C')).toEqual('PANTONE#20295#20C');
    });

    test('should not escape safe characters', () => {
      expect(escapeName('PANTONE-295_C')).toEqual('PANTONE-295_C');
    });
  });
});
