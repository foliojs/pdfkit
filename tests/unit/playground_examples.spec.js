import { readFileSync } from 'node:fs';
import PDFDocument from '../../lib/document';
import { registerFile } from '../../lib/fs/node';
import { toBlob } from '../../lib/output';
import { examples } from '../../examples/playground/src/examples';
import { example, lorem } from '../../examples/playground/src/example';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

describe('playground examples', () => {
  test('keeps Overview as the default and uses unique ids', () => {
    expect(examples[0]).toMatchObject({ id: 'overview', source: example });
    expect(new Set(examples.map((item) => item.id)).size).toBe(11);
    expect(examples).toHaveLength(11);
  });

  test.each(examples)(
    '$title produces a PDF',
    async ({ source, assets = [], id }) => {
      for (const { path } of assets) {
        const dir = path === 'bee.png' ? 'tests' : 'examples';
        registerFile(path, readFileSync(`${dir}/images/${path}`));
      }
      try {
        const run = new AsyncFunction('PDFDocument', 'toBlob', 'lorem', source);
        const blob = await run(PDFDocument, toBlob, lorem);
        expect(blob.type).toBe('application/pdf');
        const pdf = await blob.text();
        expect(pdf.startsWith('%PDF-')).toBe(true);
        expect(pdf.trim().endsWith('%%EOF')).toBe(true);
        if (id === 'forms') {
          expect(pdf.match(/\/FT \/Tx/g)).toHaveLength(2);
          expect(pdf).toContain('/FT /Ch');
          expect(pdf).toContain('/FT /Btn');
          expect(pdf).toContain('/V (Select a country)');
          for (const name of ['name', 'email', 'country', 'accept']) {
            expect(pdf).toContain(`/T (${name})`);
          }
        }
        if (id === 'pages') expect(pdf).toContain('/Count 3');
        if (id === 'links') expect(pdf).toContain('/Outlines');
      } finally {
        for (const { path } of assets) registerFile(path, undefined);
      }
    },
  );
});
