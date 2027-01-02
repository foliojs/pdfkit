import PDFDocument from '../../lib/document';
import { logData, renderPdf } from './helpers';

describe('color', function () {
  test('normalize', function () {
    const doc = new PDFDocument();

    expect(doc._normalizeColor('#FFF')).toEqual([1, 1, 1]);
    expect(doc._normalizeColor('#FFFFFF')).toEqual([1, 1, 1]);
    expect(doc._normalizeColor('#000')).toEqual([0, 0, 0]);
    expect(doc._normalizeColor('#000000')).toEqual([0, 0, 0]);
    expect(doc._normalizeColor('#6F6FEF')).toEqual([
      0.43529411764705883, 0.43529411764705883, 0.9372549019607843,
    ]);

    expect(doc._normalizeColor([255, 255, 255])).toEqual([1, 1, 1]);
    expect(doc._normalizeColor([255, 255, 255, 255])).toEqual([
      2.55, 2.55, 2.55, 2.55,
    ]);
    expect(doc._normalizeColor([0, 0, 0])).toEqual([0, 0, 0]);
    expect(doc._normalizeColor([0, 0, 0, 0])).toEqual([0, 0, 0, 0]);
    expect(doc._normalizeColor([128, 10, 18])).toEqual([
      0.5019607843137255, 0.0392156862745098, 0.07058823529411765,
    ]);
    expect(doc._normalizeColor([128, 10, 18, 100])).toEqual([
      1.28, 0.1, 0.18, 1,
    ]);
  });

  test('normalize named color case-insensitively', function () {
    const doc = new PDFDocument();

    expect(doc._normalizeColor('red')).toEqual([1, 0, 0]);
    expect(doc._normalizeColor('Red')).toEqual([1, 0, 0]);
    expect(doc._normalizeColor('RED')).toEqual([1, 0, 0]);
  });

  test('normalize with spot color', function () {
    const doc = new PDFDocument();
    doc.addSpotColor('PANTONE 123 C', 0.1, 0.2, 0.3, 0.4);

    const color = doc._normalizeColor('PANTONE 123 C');
    expect(color.id).toEqual('CS0');
    expect(color.values).toEqual([0.1, 0.2, 0.3, 0.4]);
  });

  test('normalize a spot color to its alternate without changing the spot color', function () {
    const doc = new PDFDocument();
    doc.addSpotColor('PANTONE185C', 0, 100, 78, 9);
    const spotColor = doc.spotColors.PANTONE185C;
    Object.freeze(spotColor.values);

    const alternate = doc._normalizeColor('PANTONE185C', false);
    expect(Array.isArray(alternate)).toBe(true);
    expect(alternate).toEqual([0, 1, 0.78, 0.09]);
    expect(doc._normalizeColor('PANTONE185C')).toBe(spotColor);
    expect(spotColor.values).toEqual([0, 100, 78, 9]);
  });

  test.each([
    ['RED', [1, 0, 0]],
    ['#00f', [0, 0, 1]],
    ['#00ff00', [0, 1, 0]],
    [Object.freeze([255, 0, 255]), [1, 0, 1]],
    [Object.freeze([0, 100, 100, 0]), [0, 1, 1, 0]],
    [undefined, null],
    [null, null],
    ['not-a-color', null],
  ])('normalize %j with spot colors disabled', (color, expected) => {
    const doc = new PDFDocument();

    expect(doc._normalizeColor(color, false)).toEqual(expected);
  });

  test.each([
    [[2.8e-14, 0, 255], '/DeviceRGB', '0 0 1'],
    [[0, 70, 70, 1.1e-14], '/DeviceCMYK', '0 0.7 0.7 0'],
    [[100.49999, 0, 0], '/DeviceRGB', '0.39411760784313726 0 0'],
  ])(
    'write %j as decimal components',
    async function (color, space, components) {
      const doc = new PDFDocument({ compress: false });
      doc.fillColor(color).strokeColor(color);
      const pdf = (await renderPdf(doc)).toString('latin1');

      expect(pdf).toContain(`${space} cs\n${components} scn\n`);
      expect(pdf).toContain(`${space} CS\n${components} SCN\n`);
    },
  );

  test('spot color', function () {
    const doc = new PDFDocument();
    const data = logData(doc);
    doc.addSpotColor('PANTONE185C', 0, 100, 78, 9);
    doc.fillColor('PANTONE185C').text('This text uses spot color!');
    doc.end();

    expect(data).toContainChunk([
      `6 0 obj`,
      '<<\n' +
        '/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]\n' +
        '/ColorSpace <<\n' +
        '/CS0 8 0 R\n' +
        '>>\n' +
        '/Font <<\n' +
        '/F1 9 0 R\n' +
        '>>\n' +
        '>>',
    ]);
  });

  test('spot color escapes color name in Separation color space', function () {
    const doc = new PDFDocument();
    const data = logData(doc);
    doc.addSpotColor('PANTONE 295 C', 100, 53, 0, 67);
    doc.fillColor('PANTONE 295 C').text('This text uses spaced spot color!');
    doc.end();

    expect(data).toContainChunk([
      `8 0 obj`,
      '[/Separation /PANTONE#20295#20C /DeviceCMYK <<\n' +
        '/Range [0 1 0 1 0 1 0 1]\n' +
        '/C0 [0 0 0 0]\n' +
        '/C1 [1 0.53 0 0.67]\n' +
        '/FunctionType 2\n' +
        '/Domain [0 1]\n' +
        '/N 1\n' +
        '>>]',
    ]);
  });
});
