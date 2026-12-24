import fs from 'fs';
import { vi } from 'vitest';
import PDFDocument from '../../lib/document';
import PDFTable from '../../lib/table';
import { deepMerge } from '../../lib/table/utils';
import { collectPdf, parseTextStreams } from './helpers';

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

  describe('vertical alignment with a line gap - #1620', () => {
    const drawTable = (rowHeight, cells, lineGap = 0) => {
      const document = new PDFDocument({ margin: 0 }).lineGap(lineGap);
      const fragment = vi.spyOn(document, '_fragment');
      const table = document.table({
        defaultStyle: { padding: 0 },
        rowStyles: { height: rowHeight },
      });
      table.row(cells);
      return {
        lineHeight: document.currentLineHeight(true),
        rowHeight: table._rowHeights[0],
        lines: fragment.mock.calls.map(([, x, y]) => ({ x, y })),
      };
    };
    const cell = (text, y, textOptions) => ({
      text,
      align: { y },
      textOptions,
    });

    test.each(['top', 'center', 'bottom'])('%s', (y) => {
      const { lines } = drawTable(60, [
        cell('plain', y),
        cell('gap', y, { lineGap: 10 }),
      ]);
      expect(lines[1].y).toBeCloseTo(lines[0].y, 5);
    });

    test.each([90, 180, 270])('rotated by %i degrees', (rotation) => {
      const align = { x: 'center', y: 'center' };
      const { lines } = drawTable(60, [
        { text: 'same', align, textOptions: { rotation } },
        { text: 'same', align, textOptions: { rotation, lineGap: 10 } },
      ]);
      const cellWidth = 612 / 2;
      expect(lines[1].x - cellWidth).toBeCloseTo(lines[0].x, 5);
      expect(lines[1].y).toBeCloseTo(lines[0].y, 5);
    });

    test('several lines are centered as a block', () => {
      const { lines, lineHeight } = drawTable(60, [
        cell('one\ntwo', 'center', { lineGap: 10 }),
      ]);
      const [first, last] = lines;
      expect(last.y - first.y).toBeCloseTo(lineHeight + 10, 5);
      expect(first.y).toBeCloseTo(60 - (last.y + lineHeight), 5);
    });

    test('a line gap set on the document', () => {
      const { lines, lineHeight } = drawTable(60, [cell('a', 'bottom')], 10);
      expect(lines[0].y).toBeCloseTo(60 - lineHeight, 5);
    });

    test('the gap still adds to an automatic row height', () => {
      const { lines, lineHeight, rowHeight } = drawTable('auto', [
        cell('plain', 'center'),
        cell('gap', 'center', { lineGap: 10 }),
      ]);
      expect(rowHeight).toBeCloseTo(lineHeight + 10, 5);
      expect(lines[0].y).toBeCloseTo(5, 5);
      expect(lines[1].y).toBeCloseTo(5, 5);
    });

    test('text cut off by the row height is centered too', () => {
      const { lines, lineHeight } = drawTable(40, [
        cell('one\ntwo\nthree', 'center', { lineGap: 10 }),
      ]);
      expect(lines).toHaveLength(2);
      const spaceBelow = 40 - (lines[1].y + lineHeight);
      expect(lines[0].y).toBeCloseTo(spaceBelow, 5);
    });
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
