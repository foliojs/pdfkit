import fs from 'fs';
import { vi } from 'vitest';
import PDFDocument from '../../lib/document';
import PDFTable from '../../lib/table';
import { deepMerge } from '../../lib/table/utils';
import { collectPdf, logData, parseTextStreams } from './helpers';

describe('table', () => {
  test('created', () => {
    const document = new PDFDocument();
    expect(document.table()).toBeInstanceOf(PDFTable);
    expect(document.table({ data: [] })).toBe(document);
  });
  test('row', () => {
    const document = new PDFDocument();
    const table = document.table();
    table.row(['A', 'B', 'C']);
    expect(table._columnWidths.length).toBe(3);
  });

  test('kerned names fit their measured cell bounds - #1882', () => {
    const document = new PDFDocument({ compress: false }).font('Helvetica', 11);
    const names = [
      'Jane Walker',
      'Jane Taylor',
      'Jane Young',
      'Jane Vaughan',
      'Jane Smith',
    ];
    document.table({ columnStyles: [160], data: names.map((name) => [name]) });
    document.table({
      columnStyles: [40],
      defaultStyle: { padding: 0 },
      rowStyles: [{ height: 14 }],
      data: [['Jane Walker']],
    });
    expect(
      parseTextStreams(collectPdf(document)).map((line) => line.text),
    ).toEqual([...names, 'Jane...']);
  });

  test('a narrow cell draws both measured lines in full', () => {
    const document = new PDFDocument({ compress: false });
    document.table({
      columnStyles: [24],
      defaultStyle: { padding: 0, border: 0 },
      data: [['aaa bbb']],
    });
    const lines = parseTextStreams(collectPdf(document));
    expect(lines.map((line) => line.text)).toEqual(['aaa', 'bbb']);
  });

  test('a cell destination stays on the first line of wrapped text', () => {
    const document = new PDFDocument();
    const add = vi.spyOn(document, 'addNamedDestination');
    document.table({
      columnStyles: [24],
      defaultStyle: { padding: 0, border: 0 },
      data: [[{ text: 'aaa bbb', textOptions: { destination: 'cell' } }]],
    });
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith('cell', 'XYZ', 72, 72, null);
  });

  describe('font resolution across style levels', () => {
    const REGULAR = 'tests/fonts/Roboto-Regular.ttf';
    const MEDIUM = 'tests/fonts/Roboto-Medium.ttf';

    test('a cell overriding only src does not inherit the row family', () => {
      // `family` names a subfamily/variation inside the src, so carrying the
      // row's family over to a different src produced a pair that was never
      // configured. With a real font that threw "Variations require a font with
      // the fvar, gvar and glyf, or CFF2 tables".
      const document = new PDFDocument({ font: REGULAR });
      const spy = vi.spyOn(document, 'font');

      expect(() =>
        document
          .table({ rowStyles: [{ font: { src: REGULAR, family: 'Roboto' } }] })
          .row([{ text: 'x', font: { src: MEDIUM } }]),
      ).not.toThrow();

      expect(spy).toHaveBeenCalledWith(MEDIUM, undefined);
      expect(spy).not.toHaveBeenCalledWith(MEDIUM, 'Roboto');
    });

    test('a binary font src is passed through untouched', () => {
      // deepMerge deep-cloned the src, turning a Buffer/Uint8Array into a plain
      // object of numeric keys, so the font no longer looked like a font:
      // "Not a supported font format or standard PDF font." It also made that
      // merge walk every byte of the file.
      const document = new PDFDocument({ font: REGULAR });
      const spy = vi.spyOn(document, 'font');
      const buffer = fs.readFileSync(REGULAR);

      expect(() =>
        document.table().row([{ text: 'x', font: { src: buffer } }]),
      ).not.toThrow();

      // the very same object, not a copy of it
      expect(spy.mock.calls.some(([src]) => src === buffer)).toBe(true);
    });

    test('a cell overriding only family still refines the inherited src', () => {
      const document = new PDFDocument({ font: REGULAR });
      // Resolution only - the font is stubbed so that an arbitrary family name
      // does not have to exist inside the file.
      const spy = vi.spyOn(document, 'font').mockReturnThis();

      document
        .table({ rowStyles: [{ font: { src: REGULAR } }] })
        .row([{ text: 'x', font: { family: 'Condensed' } }]);

      expect(spy).toHaveBeenCalledWith(REGULAR, 'Condensed');
    });
  });
});

describe('utils', () => {
  describe('deepMerge', () => {
    test.each([
      [{ a: 'hello' }, { b: 'world' }, { a: 'hello', b: 'world' }],
      [{ a: 'hello' }, { a: 'world' }, { a: 'world' }],
      [{}, { a: 'hello' }, { a: 'hello' }],
      [{ a: 'hello' }, undefined, { a: 'hello' }],
      [undefined, null, undefined],
      [1, 2, 1],
      [1, {}, 1],
      [{ a: 'hello' }, { a: {} }, { a: 'hello' }],
      [{ a: { b: 'hello' } }, { a: { b: 'world' } }, { a: { b: 'world' } }],
    ])('%o -> %o', function () {
      const opts = Array.from(arguments);
      const expected = opts.splice(-1, 1)[0];
      expect(deepMerge(...opts)).toEqual(expected);
    });
  });
});

describe('headerRows - #1657', () => {
  const rows = (count) =>
    Array.from({ length: count }, (_, i) => [`row ${i}`, `value ${i}`]);

  const draw = (table, options) => {
    const doc = new PDFDocument({ bufferPages: true, ...options });
    const drawn = [];
    const text = doc.text;
    doc.text = function (value, x, y, opts) {
      drawn.push({ value, y, page: this.page });
      return text.call(this, value, x, y, opts);
    };
    doc.table(table);
    return { doc, drawn, pages: doc.bufferedPageRange().count };
  };

  test('repeats one row at the top of each new page', () => {
    const { doc, drawn, pages } = draw({
      headerRows: 1,
      data: [['Name', 'Value'], ...rows(120)],
    });
    expect(pages).toBeGreaterThan(1);

    const headers = drawn.filter(({ value }) => value === 'Name');
    expect(headers).toHaveLength(pages);
    expect(new Set(headers.map(({ page }) => page)).size).toBe(pages);
    headers.forEach(({ y }) =>
      expect(y).toBeLessThan(doc.page.margins.top + 20),
    );
  });

  test('places the next row below the repeated row', () => {
    const { drawn, pages } = draw({
      headerRows: 1,
      data: [['Name', 'Value'], ...rows(120)],
    });
    expect(pages).toBeGreaterThan(1);

    const secondPage = drawn.find(
      ({ value, page }) => value === 'Name' && page !== drawn[0].page,
    ).page;
    const onPage = drawn.filter(({ page }) => page === secondPage);
    expect(onPage[0].value).toBe('Name');
    expect(onPage[1].value).toBe('Value');
    expect(onPage[2].y).toBeGreaterThan(onPage[0].y);
  });

  test('repeats several rows in order', () => {
    const { drawn, pages } = draw({
      headerRows: 2,
      data: [['A', 'B'], ['C', 'D'], ...rows(120)],
    });
    expect(pages).toBeGreaterThan(1);

    const firstNew = drawn.findIndex(({ page }) => page !== drawn[0].page);
    expect(
      drawn.slice(firstNew, firstNew + 4).map(({ value }) => value),
    ).toEqual(['A', 'B', 'C', 'D']);
    expect(drawn[firstNew + 2].y).toBeGreaterThan(drawn[firstNew].y);
  });

  test('repeats nothing by default', () => {
    const { drawn, pages } = draw({ data: [['Name', 'Value'], ...rows(120)] });
    expect(pages).toBeGreaterThan(1);
    expect(drawn.filter(({ value }) => value === 'Name')).toHaveLength(1);
  });

  test('skips the header when the next row would not fit below it', () => {
    const { doc, drawn, pages } = draw({
      headerRows: 1,
      rowStyles: (i) => (i === 2 ? { height: 640 } : {}),
      data: [
        ['Name', 'Value'],
        ['first', '1'],
        ['tall', '2'],
      ],
    });
    expect(pages).toBe(2);
    expect(doc.page.contentHeight).toBeLessThan(660);
    expect(drawn.filter(({ value }) => value === 'Name')).toHaveLength(1);
  });

  test('keeps a structured table to one row per data row', () => {
    const doc = new PDFDocument({ tagged: true, pdfVersion: '1.7' });
    const markContent = vi.spyOn(doc, 'markContent');
    const struct = vi.spyOn(doc, 'struct');
    doc.table({
      structParent: doc,
      headerRows: 1,
      data: [['Name', 'Value'], ...rows(120)],
    });
    expect(struct.mock.calls.filter(([type]) => type === 'TR')).toHaveLength(
      121,
    );
    expect(
      markContent.mock.calls.filter(([type]) => type === 'Artifact').length,
    ).toBeGreaterThan(0);
    doc.end();
  });
});

describe('structure of cells that span rows', () => {
  // the structure elements of a structured table by their ID, with their
  // children and headers as IDs
  const structureOf = (data) => {
    const doc = new PDFDocument({
      tagged: true,
      pdfVersion: '1.7',
      compress: false,
    });
    const docData = logData(doc);
    doc.table({ structParent: doc, data });
    doc.end();

    const objects = docData
      .join('\n')
      .matchAll(/^(\d+) 0 obj\n([^]*?)\nendobj$/gm);
    const byRef = Object.fromEntries(
      Array.from(objects, ([, id, body]) => [`${id} 0 R`, body]),
    );
    const idOf = (body) => body.match(/^\/ID \((.*)\)$/m)?.[1];

    return Object.fromEntries(
      Object.values(byRef)
        .filter((body) => /^\/S \/(TR|TH|TD)$/m.test(body))
        .map((body) => {
          const kids = body.match(/^\/K \[(.*)\]$/m)[1];
          const attributes = byRef[body.match(/^\/A (\d+ 0 R)$/m)?.[1]] ?? '';
          const headers = attributes.match(/^\/Headers \[(.*)\]$/m)?.[1] ?? '';
          return [
            idOf(body),
            {
              cells: (kids.match(/\d+ 0 R/g) ?? []).map((k) => idOf(byRef[k])),
              headers: Array.from(headers.matchAll(/\((.*?)\)/g), (m) => m[1]),
            },
          ];
        }),
    );
  };

  test('puts the cell in the row it starts on', () => {
    const elements = structureOf([
      ['a', { rowSpan: 3, text: 'b' }, 'c'],
      [{ rowSpan: 2, text: 'd' }, 'e'],
      ['f'],
      ['g', 'h', 'i'],
    ]);

    expect(elements['table-0-0'].cells).toEqual([
      'table-0-0-0',
      'table-0-0-1',
      'table-0-0-2',
    ]);
    expect(elements['table-0-1'].cells).toEqual(['table-0-1-0', 'table-0-1-2']);
    expect(elements['table-0-2'].cells).toEqual(['table-0-2-2']);
    expect(elements['table-0-3'].cells).toEqual([
      'table-0-3-0',
      'table-0-3-1',
      'table-0-3-2',
    ]);
  });

  test('keeps a row without cells of its own', () => {
    const elements = structureOf([
      [
        { rowSpan: 2, text: 'a' },
        { rowSpan: 2, text: 'b' },
      ],
    ]);

    expect(elements['table-0-0'].cells).toEqual(['table-0-0-0', 'table-0-0-1']);
    expect(elements['table-0-1'].cells).toEqual([]);
  });

  test('a row header heads every row it spans', () => {
    const elements = structureOf([
      [{ type: 'TH', scope: 'Row', rowSpan: 3, text: 'a' }, 'b'],
      ['c'],
      ['d'],
    ]);

    for (const id of ['table-0-0-1', 'table-0-1-1', 'table-0-2-1']) {
      expect(elements[id].headers).toEqual(['table-0-0-0']);
    }
  });
});
