import PDFDocument from '../../lib/document';
import { logData, renderPdf } from './helpers';

describe('Pattern', function () {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
      compress: false,
    });
  });

  test('Uncolored tiling pattern', () => {
    const docData = logData(document);
    const patternStream = '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s';
    const binaryStream = Buffer.from(`${patternStream}\n`, 'binary');
    const pattern = document.pattern([1, 1, 4, 4], 3, 3, patternStream);
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']).end();

    // empty resources
    expect(docData).toContainChunk(['10 0 obj', `<<\n>>`]);

    // pattern dictionary
    expect(docData).toContainChunk([
      '11 0 obj',
      `<<
/Type /Pattern
/PatternType 1
/PaintType 2
/TilingType 2
/BBox [1 1 4 4]
/XStep 3
/YStep 3
/Matrix [1 0 0 -1 0 792]
/Resources 10 0 R
/Length 32
>>`,
      'stream',
      binaryStream,
      '\nendstream',
    ]);

    // page resource dictionary with color space and pattern
    expect(docData).toContainChunk([
      '6 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 8 0 R
/CsPDeviceRGB 9 0 R
>>
/Pattern <<
/P1 11 0 R
>>
>>`,
    ]);
    // map to the underlying color space
    expect(docData).toContainChunk(['8 0 obj', `[/Pattern /DeviceCMYK]`]);
    expect(docData).toContainChunk(['9 0 obj', `[/Pattern /DeviceRGB]`]);
    // graphics
    const graphicsStream = Buffer.from(
      `1 0 0 -1 0 792 cm
0 0 100 100 re
/CsPDeviceRGB cs
0 0 1 /P1 scn
f\n`,
      'binary',
    );
    expect(docData).toContainChunk([
      '5 0 obj',
      `<<
/Length 66
>>`,
      'stream',
      graphicsStream,
      '\nendstream',
    ]);
  });

  test('Uncolored tiling pattern with a color component that is almost zero', async () => {
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern, [2.8e-14, 0, 255]]);
    const pdf = (await renderPdf(document)).toString('latin1');

    expect(pdf).toMatch(/\/CsPDeviceRGB cs\n0 0 1 \/P\d+ scn\n/);
  });

  test('Pattern naming', () => {
    const docData = logData(document);
    const pattern1 = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    const pattern2 = document.pattern(
      [1, 1, 7, 7],
      6,
      6,
      '1 w 0 1 m 7 8 l s 5 0 m 8 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern1, 'blue']);
    document.rect(0, 0, 100, 100).fill([pattern2, 'red']).end();

    // patterns P1 and P2
    expect(docData).toContainChunk([
      '6 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 8 0 R
/CsPDeviceRGB 9 0 R
>>
/Pattern <<
/P1 11 0 R
/P2 13 0 R
>>
>>`,
    ]);
  });

  test('Tiling pattern used again on a new page', () => {
    const docData = logData(document);
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']);
    document.addPage();
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']).end();

    // the resources of the second page
    expect(docData).toContainChunk([
      '13 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 15 0 R
/CsPDeviceRGB 16 0 R
>>
/Pattern <<
/P1 11 0 R
>>
>>`,
    ]);
  });

  test('Tiling pattern used again on a page of another height', () => {
    const docData = logData(document);
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']);
    document.addPage({ size: [612, 600] });
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']).end();

    // the pattern is placed from the top of the second page
    expect(docData).toContainChunk([
      '18 0 obj',
      /\/XStep 3\n\/YStep 3\n\/Matrix \[1 0 0 -1 0 600\]\n/,
    ]);
    expect(docData).toContainChunk([
      '13 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 15 0 R
/CsPDeviceRGB 16 0 R
>>
/Pattern <<
/P2 18 0 R
>>
>>`,
    ]);
  });

  test('Tiling pattern used again with another transformation', () => {
    const docData = logData(document);
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']);
    document.rotate(30);
    document.rect(0, 0, 100, 100).stroke([pattern, 'red']).end();

    expect(docData).toContainChunk([
      '13 0 obj',
      /\/XStep 3\n\/YStep 3\n\/Matrix \[0.86603 -0.5 -0.5 -0.86603 0 792\]\n/,
    ]);
    expect(docData).toContainChunk([
      '6 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 8 0 R
/CsPDeviceRGB 9 0 R
>>
/Pattern <<
/P1 11 0 R
/P2 13 0 R
>>
>>`,
    ]);
  });

  test('Tiling pattern used again after restore', () => {
    const docData = logData(document);
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.save().translate(50, 50);
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']);
    document.restore();
    document.rect(200, 0, 100, 100).fill([pattern, 'blue']).end();

    expect(docData).toContainChunk([
      '11 0 obj',
      /\/XStep 3\n\/YStep 3\n\/Matrix \[1 0 0 -1 50 742\]\n/,
    ]);
    expect(docData).toContainChunk([
      '13 0 obj',
      /\/XStep 3\n\/YStep 3\n\/Matrix \[1 0 0 -1 0 792\]\n/,
    ]);
  });

  test('Tiling pattern used again with the same transformation', () => {
    const docData = logData(document);
    const pattern = document.pattern(
      [1, 1, 4, 4],
      3,
      3,
      '1 w 0 1 m 4 5 l s 2 0 m 5 3 l s',
    );
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']);
    document.rect(200, 0, 100, 100).fill([pattern, 'red']).end();

    // the pattern is created once
    expect(docData).toContainChunk([
      '6 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/ColorSpace <<
/CsPDeviceCMYK 8 0 R
/CsPDeviceRGB 9 0 R
>>
/Pattern <<
/P1 11 0 R
>>
>>`,
    ]);
  });

  test('Empty tiling pattern stream is still written as a stream', () => {
    const docData = logData(document);
    const pattern = document.pattern([1, 1, 4, 4], 3, 3, '');
    document.rect(0, 0, 100, 100).fill([pattern, 'blue']).end();

    expect(docData).toContainChunk([
      '11 0 obj',
      `<<
/Type /Pattern
/PatternType 1
/PaintType 2
/TilingType 2
/BBox [1 1 4 4]
/XStep 3
/YStep 3
/Matrix [1 0 0 -1 0 792]
/Resources 10 0 R
/Length 1
>>`,
      'stream',
      Buffer.from('\n', 'binary'),
      '\nendstream',
    ]);
  });
});
