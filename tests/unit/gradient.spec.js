import PDFDocument from '../../lib/document';
import { logData } from './helpers';

describe('Gradient', function () {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
    });
  });

  test('Multiple stops', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green').stop(0.5, 'red').stop(1, 'green');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0 0.501961 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [1 0 0]
/C1 [0 0.501961 0]
/N 1
>>`,
    ]);

    expect(docData).toContainChunk([
      '10 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [8 0 R 9 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);

    expect(docData).toContainChunk([
      '11 0 obj',
      `<<
/ShadingType 2
/ColorSpace /DeviceRGB
/Coords [0 0 300 0]
/Function 10 0 R
/Extend [true true]
>>`,
    ]);

    expect(docData).toContainChunk([
      '12 0 obj',
      `<<
/Type /Pattern
/PatternType 2
/Shading 11 0 R
/Matrix [1 0 0 -1 0 792]
>>`,
    ]);
  });

  test('Last stop before the end', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green').stop(0.5, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0 0.501961 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [1 0 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '10 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [8 0 R 9 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);
  });

  test('First stop after the start', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0.5, 'green').stop(1, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0 0.501961 0]
/C1 [0 0.501961 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0 0.501961 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '10 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [8 0 R 9 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);
  });

  test('First stop after the start, embedded again', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0.5, 'green').stop(1, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.translate(10, 10);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '15 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [13 0 R 14 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);
  });

  test('Single stop', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(1, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [1 0 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/ShadingType 2
/ColorSpace /DeviceRGB
/Coords [0 0 300 0]
/Function 8 0 R
/Extend [true true]
>>`,
    ]);
  });

  test('Stops added out of order', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0.5, 'red').stop(0, 'green').stop(1, 'blue');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0 0.501961 0]
/C1 [1 0 0]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [1 0 0]
/C1 [0 0 1]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '10 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [8 0 R 9 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);
  });

  test('All stops at the end', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(1, 'red').stop(1, 'blue');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '8 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [1 0 0]
/C1 [0 0 1]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '9 0 obj',
      `<<
/ShadingType 2
/ColorSpace /DeviceRGB
/Coords [0 0 300 0]
/Function 8 0 R
/Extend [true true]
>>`,
    ]);
  });

  test('First stop after the start with opacity', () => {
    const docData = logData(document);
    const gradient = document.radialGradient(150, 150, 0, 150, 150, 100);
    gradient.stop(0.5, 'green', 0.5).stop(1, 'red', 1);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '13 0 obj',
      `<<
/FunctionType 2
/Domain [0 1]
/C0 [0.5]
/C1 [0.5]
/N 1
>>`,
    ]);
    expect(docData).toContainChunk([
      '15 0 obj',
      `<<
/FunctionType 3
/Domain [0 1]
/Functions [13 0 R 14 0 R]
/Bounds [0.5]
/Encode [0 1 0 1]
>>`,
    ]);
  });

  test('Linear gradient used again on a new page', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green').stop(1, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.addPage();
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    // the resources of the second page
    expect(docData).toContainChunk([
      '12 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh1 10 0 R
>>
/ColorSpace <<
>>
>>`,
    ]);
  });

  test('Radial gradient used again on a new page', () => {
    const docData = logData(document);
    const gradient = document.radialGradient(150, 150, 0, 150, 150, 100);
    gradient.stop(0, 'green').stop(1, 'red');
    document.rect(0, 0, 300, 300).stroke(gradient);
    document.addPage();
    document.rect(0, 0, 300, 300).stroke(gradient);
    document.end();

    expect(docData).toContainChunk([
      '12 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh1 10 0 R
>>
/ColorSpace <<
>>
>>`,
    ]);
  });

  test('Gradient with opacity used again on a new page', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green', 0.5).stop(1, 'red', 1);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.addPage();
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '18 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh1 16 0 R
>>
/ColorSpace <<
>>
>>`,
    ]);
  });

  test('Gradient with opacity used again on a wider page', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green', 0.5).stop(1, 'red', 1);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.addPage({ size: [700, 792] });
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    // the opacity pattern covers the second page
    expect(docData).toContainChunk([
      '28 0 obj',
      /\/BBox \[0 0 700 792\]\n\/XStep 700\n\/YStep 792\n/,
    ]);
    expect(docData).toContainChunk([
      '18 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh4 25 0 R
/Sh3 28 0 R
>>
/ColorSpace <<
>>
>>`,
    ]);
  });

  test('Gradient with opacity used again on a taller page', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green', 0.5).stop(1, 'red', 1);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.addPage({ size: [612, 892] });
    // keep the matrix of the gradient the same as on the first page
    document.translate(0, 100);
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    expect(docData).toContainChunk([
      '28 0 obj',
      /\/BBox \[0 0 612 892\]\n\/XStep 612\n\/YStep 892\n/,
    ]);
  });

  test('Gradient without opacity used again on a wider page', () => {
    const docData = logData(document);
    const gradient = document.linearGradient(0, 0, 300, 0);
    gradient.stop(0, 'green').stop(1, 'red');
    document.rect(0, 0, 300, 300).fill(gradient);
    document.addPage({ size: [700, 792] });
    document.rect(0, 0, 300, 300).fill(gradient);
    document.end();

    // the second page uses the same pattern
    expect(docData).toContainChunk([
      '12 0 obj',
      `<<
/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]
/Pattern <<
/Sh1 10 0 R
>>
/ColorSpace <<
>>
>>`,
    ]);
  });
});
