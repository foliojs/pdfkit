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

    test('should escape every delimiter', () => {
      expect(escapeName('#%()/<>[]{}')).toEqual(
        '#23#25#28#29#2F#3C#3E#5B#5D#7B#7D',
      );
    });

    test('should write non-ASCII characters as escaped UTF-8', () => {
      expect(escapeName('Färbe')).toEqual('F#C3#A4rbe');
      expect(escapeName('Золото')).toEqual(
        '#D0#97#D0#BE#D0#BB#D0#BE#D1#82#D0#BE',
      );
      expect(escapeName('白 1')).toEqual('#E7#99#BD#201');
      expect(escapeName('😀')).toEqual('#F0#9F#98#80');
    });

    test('should not escape safe characters', () => {
      expect(escapeName('PANTONE-295_C')).toEqual('PANTONE-295_C');
    });
  });
});
