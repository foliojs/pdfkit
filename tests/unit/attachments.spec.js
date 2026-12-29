import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PDFDocument from '../../lib/document';
import PDFSecurity from '../../lib/security';
import { collectPdf, logData, renderPdf } from './helpers';
import { createHash } from 'crypto';

// manual mock for PDFSecurity to ensure stored id will be the same across different systems
PDFSecurity.generateFileID = () => {
  return Buffer.from('mocked-pdf-id');
};

const date = new Date(Date.UTC(2018, 1, 1));

describe('file', () => {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: date },
    });
  });

  test('uses the last modification time of a file on disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pdfkit-attachment-'));
    try {
      const path = join(dir, 'report.txt');
      writeFileSync(path, 'report');
      utimesSync(path, date, date);

      const docData = logData(document);
      document.file(path);
      document.end();

      expect(docData.join('')).toContain('/ModDate (D:20180201000000Z)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('with name and type', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file.txt',
      type: 'text/plain',
      creationDate: date,
      modifiedDate: date,
    });
    document.end();

    const md5 = createHash('md5').update('example text').digest('hex');

    expect(docData).toContainChunk([
      `8 0 obj`,
      `<<
/Type /EmbeddedFile
/Params <<
/CreationDate (D:20180201000000Z)
/ModDate (D:20180201000000Z)
/CheckSum <${md5}>
/Size 12
>>
/Subtype /text#2Fplain
/Length 20
/Filter /FlateDecode
>>`,
    ]);

    expect(docData).toContainChunk([
      `9 0 obj`,
      `<<
/Type /Filespec
/AFRelationship /Unspecified
/F (file.txt)
/EF <<
/F 8 0 R
>>
/UF (file.txt)
>>`,
    ]);

    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
/EmbeddedFiles <<
  /Names [
    (file.txt) 9 0 R
]
>>
>>`,
    ]);
  });

  test.each([
    { name: 'constructor' },
    { name: '__proto__', type: 'text/plain' },
  ])('lists an attachment named $name in EmbeddedFiles', (options) => {
    const ref = document.file(Buffer.from('example text'), options);

    expect(collectPdf(document)).toContain(`(${options.name}) ${ref}`);
  });

  test('with description', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file.txt',
      creationDate: date,
      modifiedDate: date,
      description: 'file description',
    });
    document.end();

    const md5 = createHash('md5').update('example text').digest('hex');

    expect(docData).toContainChunk([
      `8 0 obj`,
      `<<
/Type /EmbeddedFile
/Params <<
/CreationDate (D:20180201000000Z)
/ModDate (D:20180201000000Z)
/CheckSum <${md5}>
/Size 12
>>
/Length 20
/Filter /FlateDecode
>>`,
    ]);

    expect(docData).toContainChunk([
      `9 0 obj`,
      `<<
/Type /Filespec
/AFRelationship /Unspecified
/F (file.txt)
/EF <<
/F 8 0 R
>>
/UF (file.txt)
/Desc (file description)
>>`,
    ]);
  });

  test('uses data URI MIME type as escaped subtype', () => {
    const docData = logData(document);
    document.file('data:text/plain;base64,ZXhhbXBsZSB0ZXh0', {
      name: 'file.txt',
      creationDate: date,
      modifiedDate: date,
    });
    document.end();

    const dataStr = docData.map((item) => item.toString()).join('\n');
    expect(dataStr).toContain('/Subtype /text#2Fplain');
    expect(dataStr).not.toContain('/Subtype /text/plain');
    expect(dataStr).not.toContain('/Subtype /text#232Fplain'); // double escaped
  });

  test('with hidden option', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file.txt',
      creationDate: date,
      modifiedDate: date,
      hidden: true,
    });
    document.end();

    const md5 = createHash('md5').update('example text').digest('hex');

    expect(docData).toContainChunk([
      `8 0 obj`,
      `<<
/Type /EmbeddedFile
/Params <<
/CreationDate (D:20180201000000Z)
/ModDate (D:20180201000000Z)
/CheckSum <${md5}>
/Size 12
>>
/Length 20
/Filter /FlateDecode
>>`,
    ]);

    // hidden: do not add to /EmbeddedFiles
    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
>>`,
    ]);
  });

  test('attach multiple files', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: date,
      modifiedDate: date,
    });
    document.file(Buffer.from('example text'), {
      name: 'file2.txt',
      creationDate: date,
      modifiedDate: date,
    });
    document.end();

    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
/EmbeddedFiles <<
  /Names [
    (file1.txt) 9 0 R
    (file2.txt) 11 0 R
]
>>
>>`,
    ]);
  });

  test('attach the same file multiple times', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: date,
      modifiedDate: date,
    });
    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: new Date(date),
      modifiedDate: new Date(date),
    });
    document.end();

    const numFiles = docData.filter(
      (str) =>
        typeof str === 'string' && str.startsWith('<<\n/Type /EmbeddedFile\n'),
    );

    expect(numFiles.length).toEqual(1);

    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
/EmbeddedFiles <<
  /Names [
    (file1.txt) 10 0 R
]
>>
>>`,
    ]);
  });

  test('attach the same file multiple times without dates', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), { name: 'file1.txt' });
    document.file(Buffer.from('example text'), { name: 'file1.txt' });
    document.end();

    const numFiles = docData.filter(
      (str) =>
        typeof str === 'string' && str.startsWith('<<\n/Type /EmbeddedFile\n'),
    );

    expect(numFiles.length).toEqual(1);

    // both filespecs point at the single embedded file
    expect(docData).toContainChunk([
      `9 0 obj`,
      `<<
/Type /Filespec
/AFRelationship /Unspecified
/F (file1.txt)
/EF <<
/F 8 0 R
>>
/UF (file1.txt)
>>`,
    ]);

    expect(docData).toContainChunk([
      `10 0 obj`,
      `<<
/Type /Filespec
/AFRelationship /Unspecified
/F (file1.txt)
/EF <<
/F 8 0 R
>>
/UF (file1.txt)
>>`,
    ]);
  });

  test('attach the same file twice, only one with a creation date', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), { name: 'file1.txt' });
    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: date,
    });
    document.end();

    const numFiles = docData.filter(
      (str) =>
        typeof str === 'string' && str.startsWith('<<\n/Type /EmbeddedFile\n'),
    );

    // the metadata differs, so the reference is not reused
    expect(numFiles.length).toEqual(2);
  });

  test('attach the same file twice, only one with a modified date', () => {
    const docData = logData(document);

    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: date,
    });
    document.file(Buffer.from('example text'), {
      name: 'file1.txt',
      creationDate: date,
      modifiedDate: date,
    });
    document.end();

    const numFiles = docData.filter(
      (str) =>
        typeof str === 'string' && str.startsWith('<<\n/Type /EmbeddedFile\n'),
    );

    // the metadata differs, so the reference is not reused
    expect(numFiles.length).toEqual(2);
  });

  test('throws when the ref is missing', () => {
    expect(() =>
      document.addNamedEmbeddedFile('phantom.txt', undefined),
    ).toThrow('No ref specified for embedded file phantom.txt');

    expect(() => document.addNamedEmbeddedFile('phantom.txt', null)).toThrow(
      'No ref specified for embedded file phantom.txt',
    );
  });

  test('with the same options object for several files without a name', () => {
    const docData = logData(document);
    const options = { type: 'text/plain', creationDate: date };

    document.file('data:text/plain;base64,b25l', options);
    document.file('data:text/plain;base64,dHdv', options);
    document.end();

    expect(options).toEqual({ type: 'text/plain', creationDate: date });
    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
/EmbeddedFiles <<
  /Names [
    (data:text/plain;base64,b25l) 9 0 R
    (data:text/plain;base64,dHdv) 11 0 R
]
>>
>>`,
    ]);
  });

  test('registers a filespec created with the hidden option', () => {
    const docData = logData(document);

    const filespec = document.file(Buffer.from('example text'), {
      name: 'file.txt',
      creationDate: date,
      modifiedDate: date,
      hidden: true,
    });
    document.addNamedEmbeddedFile('file.txt', filespec);
    document.end();

    expect(docData).toContainChunk([
      `2 0 obj`,
      `<<
/Dests <<
  /Names [
]
>>
/EmbeddedFiles <<
  /Names [
    (file.txt) 9 0 R
]
>>
>>`,
    ]);
  });

  test.each([
    { label: 'uncompressed', options: { compress: false } },
    {
      label: 'uncompressed with object streams',
      options: { compress: false, pdfVersion: '1.5', objectStreams: true },
    },
    {
      label: 'uncompressed with RC4 encryption',
      options: { compress: false, pdfVersion: '1.4', userPassword: 'secret' },
    },
  ])('attach an empty file ($label) as a valid stream', async ({ options }) => {
    const doc = new PDFDocument({
      info: { CreationDate: date },
      ...options,
    });
    doc.file(new Uint8Array(0), { name: 'empty.txt' });
    const data = await renderPdf(doc);

    const pdf = await getDocument({
      data: new Uint8Array(data),
      password: options.userPassword,
    }).promise;
    try {
      const attachments = await pdf.getAttachments();
      expect(attachments['empty.txt'].content).toEqual(new Uint8Array(0));
    } finally {
      await pdf.destroy();
    }
  });
});
