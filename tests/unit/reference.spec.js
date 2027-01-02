import PDFReference from '../../lib/reference';
import PDFDocument from '../../lib/document';
import zlib from 'zlib';
import { logData } from './helpers';

describe('PDFReference', () => {
  let document;
  beforeEach(() => {
    document = new PDFDocument();
  });

  test('instantiated without data', () => {
    const ref = new PDFReference(document, 1);

    expect(ref.id).toBeDefined();
    expect(ref.data).toBeDefined();
    expect(ref.data).toBeInstanceOf(Object);
  });

  test('instantiated with data', () => {
    const refData = { Pages: 0 };
    const ref = new PDFReference(document, 1, refData);

    expect(ref.id).toBe(1);
    expect(ref.data).toBe(refData);
  });

  test('written data of empty reference', () => {
    const ref = new PDFReference(document, 1);

    const docData = logData(document);
    ref.finalize();

    expect(docData).toContainChunk(['1 0 obj', '<<\n>>', 'endobj']);
  });

  test('ending a reference twice writes it once', () => {
    const docData = logData(document);
    const ref = new PDFReference(document, 1, { Twice: true });

    ref.end();
    ref.end();

    expect(docData).toContainChunk([
      '1 0 obj',
      '<<\n/Twice true\n>>',
      'endobj',
    ]);
    expect(docData.filter((chunk) => chunk === '1 0 obj')).toHaveLength(1);
  });

  test('a failed object-stream conversion can be retried', async () => {
    const doc = new PDFDocument({
      pdfVersion: '1.5',
      objectStreams: true,
      compress: false,
    });
    const data = { Count: NaN };
    const ref = doc.ref(data);
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

    expect(() => ref.end()).toThrow(/unsupported number: NaN/);
    data.Count = 0;
    const ended = new Promise((resolve) => doc.on('end', resolve));
    doc.end();
    ref.end();
    await ended;

    const pdf = Buffer.concat(chunks).toString('latin1');
    expect(pdf).toContain('/Count 0');
    expect(pdf).toContain('%%EOF');
  });

  test('written data of reference with uncompressed data', () => {
    const docData = logData(document);
    const chunk = Buffer.from('test');
    const ref = new PDFReference(document, 1);
    ref.compress = false;
    ref.write(chunk);
    ref.finalize();
    expect(docData).toContainChunk([
      '1 0 obj',
      `<<
/Length ${chunk.length}
>>`,
      'stream',
      chunk,
      '\nendstream',
      'endobj',
    ]);
  });

  test('written data of reference with compressed data', () => {
    const docData = logData(document);
    const chunk = Buffer.from('test');
    const compressed = zlib.deflateSync(chunk);
    const ref = new PDFReference(document, 1);
    ref.write(chunk);

    ref.finalize();
    expect(docData).toContainChunk([
      '1 0 obj',
      `<<
/Length ${compressed.length}
/Filter /FlateDecode
>>`,
      'stream',
      compressed,
      '\nendstream',
      'endobj',
    ]);
  });

  test('written data of reference with empty uncompressed data', () => {
    const docData = logData(document);
    const ref = new PDFReference(document, 1);
    ref.compress = false;
    ref.end(new Uint8Array(0));

    expect(docData).toContainChunk([
      '1 0 obj',
      `<<
/Length 0
>>`,
      'stream',
      '\nendstream',
      'endobj',
    ]);
  });

  test('written data of reference ended with an empty string', () => {
    const docData = logData(document);
    const ref = new PDFReference(document, 1);
    ref.compress = false;
    ref.end('');

    expect(docData).toContainChunk([
      '1 0 obj',
      `<<
/Length 1
>>`,
      'stream',
      Buffer.from('\n'),
      '\nendstream',
      'endobj',
    ]);
  });
});
