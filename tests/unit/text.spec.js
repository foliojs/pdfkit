import PDFDocument from '../../lib/document';
import { vi } from 'vitest';
import {
  collectPdf,
  logData,
  missingObjects,
  parseTextStreams,
  renderPdf,
} from './helpers';

describe('Text', () => {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
      compress: false,
    });
  });

  test.each([2, -2])(
    'empty text has zero width with character spacing %s',
    (characterSpacing) => {
      expect(document.widthOfString('', { characterSpacing })).toBe(0);
    },
  );

  describe('text', () => {
    test.each([
      ['Jane Walker', 59.807, {}, ['Jane Walker']],
      ['Jane Walker', 60, { wordSpacing: 0, align: 'center' }, ['Jane Walker']],
      ['Jane Walker', 59.7, {}, ['Jane', 'Walker']],
      ['Jane Walker', 42, { lineBreak: false }, ['Jane Walker']],
      ['JaneWalker', 42, { lineBreak: false }, ['JaneWalker']],
      ['Jane Walker', 42, { lineBreak: false, ellipsis: true }, ['Jane...']],
      [
        'Jane Walker',
        42,
        { lineBreak: false, ellipsis: true, indent: 20 },
        ['...'],
      ],
      [
        'Jane Walker',
        60,
        { lineBreak: false, ellipsis: true },
        ['Jane Walker'],
      ],
      [
        'Jane Walker',
        59.807,
        { horizontalScaling: 75, align: 'right' },
        ['Jane Walker'],
      ],
      ['Jane Smith', 54.7, {}, ['Jane', 'Smith']],
      ['Jane Walker', 60, { align: 'justify' }, ['Jane Walker']],
      ['Jane Walker', 59.7, { align: 'justify' }, ['Jane', 'Walker']],
      ['Jane Walker', 60, { wordSpacing: 1 }, ['Jane', 'Walker']],
    ])('wraps %s at %s pt with %j', (text, width, options, expected) => {
      document.font('Helvetica', 11).text(text, { width, ...options });
      expect(
        parseTextStreams(collectPdf(document)).map((line) => line.text),
      ).toEqual(expected);
    });

    test('a wrapped word starts its next line without the preceding kern pair', () => {
      document.font('Helvetica', 11);
      const width = document.widthOfString('Walker Hill') - 0.2;
      document.text('Longer Walker Hill', { width });
      expect(
        parseTextStreams(collectPdf(document)).map((line) => line.text),
      ).toEqual(['Longer', 'Walker', 'Hill']);
    });

    test.each([
      [null, {}],
      [60, {}],
      [100, {}],
      [null, { width: 100 }],
    ])('mirrored page margins with x=%s and %j - #1057', (x, options) => {
      const doc = new PDFDocument({
        size: [300, 200],
        margins: { top: 20, bottom: 20, left: 60, right: 20 },
        compress: false,
        bufferPages: true,
      });
      let pageNumber = 1;
      doc.on('pageAdded', () => {
        const even = ++pageNumber % 2 === 0;
        doc.page.margins.left = even ? 20 : 60;
        doc.page.margins.right = even ? 60 : 20;
        doc.x = doc.page.margins.left;
      });
      const data = logData(doc);

      doc.text('word '.repeat(240), x, 20, options);
      const finalX = doc.x;
      doc.end();

      const pages = data
        .filter((chunk) => Buffer.isBuffer(chunk))
        .map((chunk) => parseTextStreams(chunk.toString('binary')))
        .filter((lines) => lines.length);
      expect(pages.length).toBeGreaterThanOrEqual(3);
      pages.forEach((lines, index) => {
        const left = index % 2 === 0 ? 60 : 20;
        expect(new Set(lines.map((line) => line.x))).toEqual(
          new Set([x === 100 ? x : left]),
        );
        const width = options.width ?? 300 - (x ?? 60) - 20;
        lines.forEach((line) => {
          expect(doc.widthOfString(line.text)).toBeLessThanOrEqual(width);
        });
      });
      expect(finalX).toBe(x === 100 ? x : doc.page.margins.left);
      expect(
        pages
          .flat()
          .map((line) => line.text)
          .join(' ')
          .trim()
          .split(/\s+/),
      ).toEqual(Array(240).fill('word'));
    });

    test('with simple content', () => {
      const docData = logData(document);

      document.text('simple text');
      document.end();

      expect(docData).toContainText({ text: 'simple text' });
    });

    test('with wordSpacing keeps consecutive line breaks - #1034', () => {
      const lineYs = (options) => {
        const doc = new PDFDocument({ compress: false });
        const docData = logData(doc);
        doc.text('Test\n\nText', 100, 300, options);
        doc.end();
        return [...docData.join('\n').matchAll(/1 0 0 1 100 (\S+) Tm/g)].map(
          (match) => match[1],
        );
      };

      expect(lineYs({ wordSpacing: 5 })).toEqual(lineYs({}));
      expect(lineYs({ wordSpacing: 5 })).toHaveLength(2);
    });

    test('with wordSpacing still collapses spaces within a line', () => {
      const docData = logData(document);

      document.text('one   two', { wordSpacing: 5 });
      document.end();

      expect(docData.join('\n')).toContain(
        '[<6f6e65> -694.666667 <7477> 10 <6f> -694.666667] TJ',
      );
    });

    test('justified with negative wordSpacing squeezes a line into the width - #1458', () => {
      const docData = logData(document);

      // three words only fit on the first line because of the negative spacing
      document.text('aaaa aaaa aaaa aaaa', 50, 50, {
        width: 85,
        align: 'justify',
        wordSpacing: -2,
      });
      document.end();

      // gaps of (85 - 80.064) / 2 = 2.468, which is about 205.67 units at 12pt
      expect(docData.join('\n')).toContain(
        '[<61616161> -205.666667 <61616161> -205.666667 <61616161> -205.666667] TJ',
      );
    });

    test('with a tab or carriage return keeps the following characters', () => {
      const docData = logData(document);

      document.text('a\tb\rc', { lineBreak: false });
      document.end();

      expect(docData).toContainText({ text: 'a\tb\rc' });
    });

    test('a destination stays on the first line when text wraps to another page', () => {
      const firstPage = document.page;
      const options = { width: 50, destination: 'section' };
      document.text('First Second', 72, 700, options);

      expect(document.page).not.toBe(firstPage);
      expect(collectPdf(document)).toContain(
        `(section) [${firstPage.dictionary} /XYZ 72 92 null]`,
      );
      expect(options.destination).toBe('section');
    });

    test('continued text does not move the destination of the first fragment', () => {
      document.text('First ', { destination: 'section', continued: true });
      document.text('Second');

      expect(collectPdf(document)).toContain(
        `(section) [${document.page.dictionary} /XYZ 72 720 null]`,
      );
    });

    test('with content ending after page right margin', () => {
      const docData = logData(document);

      const textStream = Buffer.from(
        `1 0 0 -1 0 792 cm
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 600 763.384 Tm
/F1 12 Tf
[<73696d706c65207465> 30 <7874> 0] TJ
ET
Q
`,
        'binary',
      );

      document.text('simple text', 600, 20);
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 117
>>`,
        `stream`,
        textStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    test('with line too thin to contain a single character', () => {
      const docData = logData(document);

      const text = 'simple text';
      const textStream = Buffer.from(
        `1 0 0 -1 0 792 cm
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 773.384 Tm
/F1 12 Tf
[<73> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 759.512 Tm
/F1 12 Tf
[<69> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 745.64 Tm
/F1 12 Tf
[<6d> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 731.768 Tm
/F1 12 Tf
[<70> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 717.896 Tm
/F1 12 Tf
[<6c> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 704.024 Tm
/F1 12 Tf
[<65> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 690.152 Tm
/F1 12 Tf
[<2074> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 676.28 Tm
/F1 12 Tf
[<65> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 662.408 Tm
/F1 12 Tf
[<78> 0] TJ
ET
Q
q
1 0 0 -1 0 792 cm
BT
1 0 0 1 10 648.536 Tm
/F1 12 Tf
[<74> 0] TJ
ET
Q
`,
        'binary',
      );

      // before this test, this case used to make the code run into an infinite loop.
      // To handle regression gracefully and avoid sticking this test into an infinite loop,
      // we look out for a side effect of this infinite loop, witch is adding an infinite number of pages.
      // Normally, there should not be any page added to the document.

      document.on('pageAdded', () => {
        const pageRange = document.bufferedPageRange();
        const newPageIndex = pageRange.start + pageRange.count;
        // We try restrict the fail condition to only infinite loop, so we wait for several pages to be added.
        if (newPageIndex > 10) {
          throw new Error('Infinite loop detected');
        }
      });

      document.text(text, 10, 10, { width: 2 });
      document.end();

      expect(docData).toContainChunk([
        `5 0 obj`,
        `<<
/Length 738
>>`,
        `stream`,
        textStream,
        `\nendstream`,
        `endobj`,
      ]);
    });

    test('bounded text precision - issue #1611', () => {
      const docData = logData(document);
      const text = 'New york';
      const bounds = document.boundsOfString(text);
      // Draw text which is constrained to the bounds
      document.text(text, {
        ellipsis: true,
        width: bounds.width,
        height: bounds.height,
      });

      document.end();

      expect(docData).toContainText({ text });
    });

    test('with null x coordinate', () => {
      const docData = logData(document);

      document.text('text with null x', null, 50);
      document.end();

      expect(docData).toContainText({ text: 'text with null x' });
    });

    test.each([
      ['underline', { underline: true }],
      ['strike', { strike: true }],
      ['link', { link: 'http://example.com/' }],
      ['goTo', { goTo: 'anchor' }],
    ])('with lineBreak false and %s', (_name, extraOptions) => {
      const docData = logData(document);

      document.text('no line break', 50, 50, {
        lineBreak: false,
        ...extraOptions,
      });
      document.end();

      expect(docData).toContainText({ text: 'no line break' });
    });

    test.each(['underline', 'strike'])(
      '%s follows the baseline option',
      (decoration) => {
        // y is the top of the text with the default baseline and the baseline
        // itself with 'alphabetic', so the line has to move up by the ascent
        const lineY = (doc, baseline) => {
          const moveTo = vi.spyOn(doc, 'moveTo');
          doc.text('baseline', 50, 50, {
            lineBreak: false,
            [decoration]: true,
            baseline,
          });
          return moveTo.mock.calls.at(-1)[1];
        };
        const other = new PDFDocument({ compress: false });
        const ascent = (document._font.ascender / 1000) * document._fontSize;

        expect(lineY(other, 'alphabetic')).toBeCloseTo(
          lineY(document, 'top') - ascent,
          5,
        );
      },
    );

    test.each([
      ['characterSpacing', { characterSpacing: 4 }, '184.74'],
      ['wordSpacing', { wordSpacing: 5 }, '138.74'],
    ])('underline of wrapped text with %s', (_name, spacing, end) => {
      const docData = logData(document);
      const options = { width: 400, underline: true, ...spacing };
      const bounds = document.boundsOfString(
        'Hello big world',
        50,
        50,
        options,
      );

      document.text('Hello big world', 50, 50, options);
      document.end();

      // the same width as with lineBreak false, with each spacing counted once
      expect(bounds.width.toFixed(2)).toBe((end - 50).toFixed(2));
      expect(docData).toContainChunk([
        'stream',
        new RegExp(`50 [\\d.]+ m\n${end.replace('.', '\\.')}\\d* [\\d.]+ l`),
      ]);
    });

    test('bounds of text with wordSpacing keep consecutive line breaks - #1034', () => {
      const text = 'Test\n\nText';

      expect(document.boundsOfString(text, { wordSpacing: 5 }).height).toBe(
        document.boundsOfString(text).height,
      );
    });

    test('bounds of text with lineBreak false and wordSpacing', () => {
      const docData = logData(document);
      const options = { lineBreak: false, underline: true, wordSpacing: 5 };
      const bounds = document.boundsOfString(
        'Hello big world',
        50,
        50,
        options,
      );

      document.text('Hello big world', 50, 50, options);
      document.end();

      // as wide as the underline, which includes the word spacing
      expect(bounds.width.toFixed(2)).toBe('88.74');
      expect(docData).toContainChunk([
        'stream',
        /50 [\d.]+ m\n138\.74\d* [\d.]+ l/,
      ]);
    });

    test.each([
      ['center', { characterSpacing: 4 }, '182.628', '317.372'],
      ['center', { wordSpacing: 5 }, '205.628', '294.372'],
      ['right', { wordSpacing: 5 }, '361.256', '450'],
      ['right', { horizontalScaling: 80 }, '387.00', '450'],
      ['center', { horizontalScaling: 120 }, '202.75', '297.24'],
      ['right', { horizontalScaling: 120, wordSpacing: 5 }, '343.50', '450'],
    ])('%s aligned text with %o', (align, spacing, start, end) => {
      const docData = logData(document);

      document.text('Hello big world', 50, 50, {
        width: 400,
        align,
        underline: true,
        ...spacing,
      });
      document.end();

      // the underline spans the drawn text, so it sits in the middle of the
      // line or ends at its right edge
      const escape = (n) => n.replace('.', '\\.');
      expect(docData).toContainChunk([
        'stream',
        new RegExp(
          `${escape(start)}\\d* [\\d.]+ m\n${escape(end)}\\d* [\\d.]+ l`,
        ),
      ]);
    });

    test.each([
      ['wrapped', { width: 400 }],
      ['lineBreak false', { lineBreak: false }],
    ])(
      'bounds of %s text with horizontalScaling and wordSpacing',
      (_name, options) => {
        const bounds = document.boundsOfString('Hello big world', 50, 50, {
          ...options,
          horizontalScaling: 80,
          wordSpacing: 6,
        });

        // the glyphs and both word gaps are scaled to 80%
        expect(bounds.width.toFixed(2)).toBe('72.60');
      },
    );

    test.each([
      { horizontalScaling: 50 },
      { horizontalScaling: 150 },
      { horizontalScaling: 50, characterSpacing: 4 },
    ])('wraps text with %o at the given width', (options) => {
      const bounds = document.boundsOfString(
        'The quick brown fox jumps over the lazy dog while the five boxing wizards jump quickly',
        50,
        50,
        { width: 200, ...options },
      );

      expect(bounds.width).toBeLessThanOrEqual(200);
      expect(bounds.width).toBeGreaterThan(180);
    });

    test('horizontalScaling leaves the indent and the columns alone', () => {
      const fragment = vi.spyOn(document, '_fragment');

      document.text('aaa bbb', 50, 50, {
        width: 120,
        height: 14,
        columns: 2,
        columnGap: 20,
        indent: 10,
        horizontalScaling: 150,
      });

      // two 50pt columns with one line each
      expect(fragment.mock.calls.map(([text, x]) => [text, x])).toEqual([
        ['aaa', 60],
        ['bbb', 120],
      ]);
    });

    test('justified text with horizontalScaling fills the line', () => {
      const docData = logData(document);
      const text =
        'The quick brown fox jumps over the lazy dog while the five boxing wizards jump quickly';
      const options = {
        width: 200,
        align: 'justify',
        underline: true,
        horizontalScaling: 120,
      };
      const bounds = document.boundsOfString(text, 50, 50, options);

      document.text(text, 50, 50, options);
      document.end();

      // the bounds also count the trailing space of the first line
      expect(bounds.width.toFixed(2)).toBe('204.00');
      expect(docData).toContainChunk([
        'stream',
        /50 [\d.]+ m\n250(\.00\d*)? [\d.]+ l/,
      ]);
    });

    test('with lineBreak whitespace a hyphenated word moves to the next line whole', () => {
      const lines = [];
      const line = document._line;
      document._line = function (text, options, wrapper) {
        lines.push(text);
        return line.call(this, text, options, wrapper);
      };
      const width = document.widthOfString('a design-system') - 1;

      document.text('a design-system', { width, lineBreak: 'whitespace' });

      expect(lines).toEqual(['a ', 'design-system']);
    });

    test('a continued segment can turn line wrapping back on', () => {
      document.font('Helvetica', 11);
      document.text('A ', { width: 42, lineBreak: false, continued: true });
      document.text('JaneWalker', { lineBreak: true });
      expect(
        parseTextStreams(collectPdf(document)).map((line) => line.text),
      ).toEqual(['A ', 'Jane', 'Walker']);
    });

    test('a continued segment can switch to lineBreak whitespace', () => {
      const lines = [];
      const line = document._line;
      document._line = function (text, options, wrapper) {
        lines.push(text);
        return line.call(this, text, options, wrapper);
      };
      const width = document.widthOfString('a design-system') - 1;

      document.text('a ', { width, continued: true });
      document.text('design-system', { lineBreak: 'whitespace' });

      // a continued segment whose first word does not fit emits an empty
      // line to move down before the word
      expect(lines.filter(Boolean)).toEqual(['a ', 'design-system']);
    });

    test('a wrapped Arabic line starts with its first visible glyph - #1422', () => {
      document.font('tests/fonts/NotoKufiArabic-Subset.ttf', 12);
      const features = ['rtla'];
      const [[space]] = document._font.encode(' ', features);
      const content = vi.spyOn(document, 'addContent');

      document.text('هذا نص عربي', { width: 60, align: 'right', features });

      const lines = content.mock.calls
        .map(([operator]) => operator)
        .filter((operator) => operator.endsWith(' TJ'));
      expect(lines).toHaveLength(2);
      const glyphs = [...lines[0].matchAll(/<([0-9a-f]+)>/g)].flatMap(
        ([, hex]) => hex.match(/.{4}/g),
      );
      expect(glyphs).toHaveLength(6);
      expect(glyphs[0]).not.toBe(space);
      expect(glyphs).toContain(space);
    });

    test('a continued call draws the separator before its next fragment', () => {
      document.text('Here is some longer text ', {
        width: 120,
        continued: true,
      });
      document.text('continued');

      expect(
        parseTextStreams(collectPdf(document)).map((line) => line.text),
      ).toEqual(['Here is some longer', 'text ', 'continued']);
    });
  });

  describe('text after columns - #266', () => {
    const lines = (count) =>
      Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\n');
    let lh;
    let top;
    // four lines fit in each column
    let twoColumns;

    beforeEach(() => {
      lh = document.currentLineHeight(true);
      top = document.y;
      twoColumns = { width: 300, columns: 2, height: 4 * lh };
    });

    test('starts below the tallest column', () => {
      // four lines in the first column and two in the second
      document.text(lines(6), twoColumns);

      expect(document.y).toBeCloseTo(top + 4 * lh);
      expect(document.x).toBe(document.page.margins.left);
    });

    test('starts where the text ends when it stays in the first column', () => {
      document.text(lines(3), twoColumns);

      expect(document.y).toBeCloseTo(top + 3 * lh);
    });

    test('starts below the last column when every column is full', () => {
      document.text(lines(10), twoColumns);

      expect(document.y).toBeCloseTo(top + 4 * lh);
    });

    test('boundsOfString measures the tallest column', () => {
      const { height } = document.boundsOfString(lines(6), twoColumns);

      expect(height).toBeCloseTo(4 * lh);
    });

    test('stays in the last column while the text is continued', () => {
      document.text(lines(6), { ...twoColumns, continued: true });
      // on the second line of the second column
      expect(document.y).toBeCloseTo(top + lh);

      document.text(' and the end');
      expect(document.y).toBeCloseTo(top + 4 * lh);
    });

    test('ignores the columns left on the previous page', () => {
      // two lines fit in each column of the first page
      document.y = document.page.maxY() - 2 * lh;
      document.text(lines(5), { width: 300, columns: 2 });

      expect(document.y).toBeCloseTo(document.page.margins.top + lh);
    });

    test('goes to the next page when the first column ends the page', () => {
      const first = document.page;
      // three lines fit in each column
      document.y = first.maxY() - 3 * lh;
      document.text(lines(5), { width: 300, columns: 2 });
      expect(document.page).toBe(first);
      expect(document.y).toBeCloseTo(first.maxY());

      document.text('next', { width: 300, columns: 2 });
      expect(document.page).not.toBe(first);
      expect(document.x).toBe(document.page.margins.left);
      expect(document.y).toBeCloseTo(document.page.margins.top + lh);
    });

    test.each([2, 3])(
      'a text with %i columns that starts at the end of the page goes to the next page',
      (columns) => {
        const first = document.page;
        document.y = first.maxY() - lh / 2;
        document.text('text', { width: 300, columns });

        expect(document.page).not.toBe(first);
        expect(document.x).toBe(document.page.margins.left);
        expect(document.y).toBeCloseTo(document.page.margins.top + lh);
      },
    );
  });

  describe('lineGap option', () => {
    test.each([0, 5])(
      '%s overrides the document line gap in text and measurements',
      (lineGap) => {
        const text = 'first\nsecond';
        const height = 2 * (document.currentLineHeight(true) + lineGap);

        document.lineGap(10);

        expect(document.heightOfString(text, { lineGap })).toBeCloseTo(height);
        expect(document.boundsOfString(text, { lineGap }).height).toBeCloseTo(
          height,
        );

        document.text(text, 0, 0, { lineGap });
        expect(document.y).toBeCloseTo(height);
      },
    );

    test('defaults to the document line gap', () => {
      const height = document.currentLineHeight(true) + 10;

      document.lineGap(10);

      expect(document.heightOfString('text')).toBeCloseTo(height);
      document.text('text', 0, 0);
      expect(document.y).toBeCloseTo(height);
    });
  });

  describe('heightOfString', () => {
    // Every string drawn by a TJ operator in the captured output, decoded with
    // the shared test helper, so a measured string merged into another line is
    // caught.
    const drawnTexts = (data) =>
      data
        .filter((item) => Buffer.isBuffer(item))
        .flatMap((item) => parseTextStreams(item.toString('utf8')))
        .map((stream) => stream.text);

    test('after a continued text call does not draw the measured string - issue #1284', () => {
      const docData = logData(document);

      document.text('abc', 0, 0, { continued: true });
      document.heightOfString('X');
      document.end();

      expect(docData).toContainText({ text: 'abc' });
      expect(docData).not.toContainText({ text: 'X' });
      expect(drawnTexts(docData).join('')).not.toContain('X');
    });

    test('after a finished text call does not draw the measured string', () => {
      const docData = logData(document);

      document.text('abc', 0, 0);
      document.heightOfString('X');
      document.end();

      expect(docData).toContainText({ text: 'abc' });
      expect(docData).not.toContainText({ text: 'X' });
      expect(drawnTexts(docData).join('')).not.toContain('X');
    });

    test('with the continued option still draws the next text call', () => {
      const docData = logData(document);

      // a measurement with continued: true must not leave a wrapper behind
      // that stops the next text call from being drawn
      document.text('abc', 0, 0, { continued: true });
      document.heightOfString('X', { continued: true });
      document.text('def');
      document.end();

      expect(docData).toContainText({ text: 'abc' });
      expect(docData).toContainText({ text: 'def' });
    });

    test('without line wrapping preserves the next text position', () => {
      const docData = logData(document);
      const nextX = document.widthOfString('abc');

      document.text('abc', 0, 0, { continued: true });
      document.heightOfString('X', { lineBreak: false, width: null });
      document.text('def');
      document.end();

      expect(docData).toContainText({ text: 'abc', x: 0 });
      expect(docData).toContainText({ text: 'def', x: nextX });
      expect(drawnTexts(docData).join('')).not.toContain('X');
    });
  });

  describe('measuring text that runs past the end of the page - #1625', () => {
    const lines = (count) =>
      Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\n');
    const measures = {
      boundsOfString: (doc, text, options) =>
        doc.boundsOfString(text, options).height,
      heightOfString: (doc, text, options) => doc.heightOfString(text, options),
    };
    let lh;

    beforeEach(() => {
      lh = document.currentLineHeight(true);
    });

    describe.each(Object.keys(measures))('%s', (name) => {
      const measure = measures[name];

      test.each([
        [false, 1],
        [true, 1],
        [false, 2],
        [true, 2],
      ])(
        'with bufferPages %s and %i column(s) keeps the page and the cursor',
        (bufferPages, columns) => {
          const doc = new PDFDocument({ bufferPages, compress: false });
          const page = doc.page;
          const pageAdded = vi.fn();
          doc.on('pageAdded', pageAdded);
          // two lines fit in each column
          doc.y = page.maxY() - 2 * lh;
          const { x, y } = doc;
          const pages = doc.bufferedPageRange();

          measure(doc, lines(8), { width: 300, columns });

          expect(pageAdded).not.toHaveBeenCalled();
          expect(doc.page).toBe(page);
          expect(doc.bufferedPageRange()).toEqual(pages);
          expect([doc.x, doc.y]).toEqual([x, y]);
        },
      );

      test.each([2, 0.5])(
        'measures the whole text with room for %s lines',
        (fit) => {
          const atTop = measure(document, lines(5), { width: 300 });
          document.y = document.page.maxY() - fit * lh;

          expect(measure(document, lines(5), { width: 300 })).toBeCloseTo(
            atTop,
          );
          expect(atTop).toBeCloseTo(5 * lh);
        },
      );
    });

    test('boundsOfString with a position keeps the cursor, pages and font subset', () => {
      const doc = new PDFDocument({ bufferPages: true }).font(
        'tests/fonts/Roboto-Regular.ttf',
        11,
      );
      const { x, y } = doc;
      const pages = doc.bufferedPageRange();

      doc.boundsOfString('Jane Walker '.repeat(20), 40, doc.page.maxY() - 1, {
        width: 60,
        wordSpacing: 2,
      });

      expect([doc.x, doc.y]).toEqual([x, y]);
      expect(doc.bufferedPageRange()).toEqual(pages);
      expect(doc._font.unicode).toEqual([[0]]);
    });

    test('boundsOfString with a position where the text fits keeps the cursor', () => {
      const { x, y } = document;

      const bounds = document.boundsOfString(lines(2), 40, 100, {
        width: 300,
      });

      expect([bounds.x, bounds.y]).toEqual([40, 100]);
      expect([document.x, document.y]).toEqual([x, y]);
    });

    test('boundsOfString fills the columns of the page, then the last one goes on', () => {
      // three lines fit in each column
      document.y = document.page.maxY() - 3 * lh;

      const { height } = document.boundsOfString(lines(8), {
        width: 300,
        columns: 2,
      });

      // three lines in the first column and five in the second
      expect(height).toBeCloseTo(5 * lh);
    });

    test('boundsOfString measures a single column when no line fits in the columns', () => {
      document.y = document.page.maxY() - lh / 2;

      const { height } = document.boundsOfString(lines(3), {
        width: 300,
        columns: 2,
      });

      expect(height).toBeCloseTo(3 * lh);
    });

    test.each([
      [1, 3],
      [2, 5],
    ])(
      'boundsOfString with %i column(s) and %i lines that fit measures what text() takes',
      (columns, count) => {
        // three lines fit in each column
        document.y = document.page.maxY() - 3 * lh;
        const page = document.page;
        const options = { width: 300, columns };

        const { height } = document.boundsOfString(lines(count), options);
        const top = document.y;
        document.text(lines(count), options);

        expect(document.page).toBe(page);
        expect(height).toBe(document.y - top);
      },
    );

    test('text drawn after a measurement starts where it was measured', () => {
      const pageAdded = vi.fn();
      document.on('pageAdded', pageAdded);
      // two lines fit on this page
      document.y = document.page.maxY() - 2 * lh;
      const { y } = document;
      const fragment = vi.spyOn(document, '_fragment');

      document.boundsOfString(lines(4), { width: 300 });
      document.text(lines(4), { width: 300 });

      // two lines on this page, then a new page for the other two
      expect(fragment.mock.calls[0][2]).toBe(y);
      expect(pageAdded).toHaveBeenCalledTimes(1);
      expect(pageAdded.mock.invocationCallOrder[0]).toBeGreaterThan(
        fragment.mock.invocationCallOrder[1],
      );
    });
  });

  describe('text with structure parent links', () => {
    beforeEach(() => {
      document = new PDFDocument({
        info: { CreationDate: new Date(Date.UTC(2018, 1, 1)) },
        compress: false,
        tagged: true,
      });
    });

    test('should auto-link text inside Link structure element', () => {
      const docData = logData(document);

      const linkElement = document.struct('Link', () => {
        document.text('Click here', 100, 100, {
          link: 'http://example.com',
        });
      });

      document.addStructure(linkElement);
      linkElement.end();
      document.end();

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/S /Link');
      expect(dataStr).toContain('/StructParent');
    });

    test('should not add StructParent outside Link structure', () => {
      const docData = logData(document);

      document.text('Click here', 100, 100, {
        link: 'http://example.com',
      });

      document.end();

      const dataStr = docData.join('\n');
      expect(dataStr).toContain('/Subtype /Link');
      expect(dataStr).not.toContain('/StructParent');
    });

    test('should not leak link options to subsequent structure elements with continued text', () => {
      const docData = logData(document);

      const paragraph = document.struct('P');
      document.addStructure(paragraph);

      paragraph.add(
        document.struct('Span', () => {
          document.text('This is some text before ', 100, 100, {
            continued: true,
          });
        }),
      );

      paragraph.add(
        document.struct('Link', () => {
          document.text('Here is a link!', {
            link: 'http://google.com/',
            underline: true,
            continued: true,
          });
        }),
      );

      paragraph.add(
        document.struct('Span', () => {
          document.text(' and this is text after the link.');
        }),
      );

      paragraph.end();
      document.end();

      const dataStr = docData.join('\n');

      // Count how many link annotations exist - should be exactly 1
      const linkMatches = dataStr.match(/\/Subtype \/Link/g);
      expect(linkMatches).toBeTruthy();
      expect(linkMatches.length).toBe(1);

      expect(dataStr).toContain('/S /Span');
      expect(dataStr).toContain('/S /Link');
    });
  });
});

describe('decoration options - #993', () => {
  const underline = (options) => {
    const doc = new PDFDocument({ compress: false });
    const calls = [];
    const addContent = doc.addContent;
    doc.addContent = function (data) {
      calls.push(data);
      return addContent.call(this, data);
    };
    doc.text('hello', 72, 72, { underline: true, ...options });
    const width = calls.find((data) => / w$/.test(data));
    const move = calls.find((data) => / m$/.test(data));
    return {
      thickness: Number(width.split(' ')[0]),
      y: Number(move.split(' ')[1]),
    };
  };

  test('keeps the defaults', () => {
    expect(underline({}).thickness).toBe(1);
  });

  test('decorationThickness sets the line width and stays inside the line', () => {
    const base = underline({});
    const thick = underline({ decorationThickness: 3 });
    expect(thick.thickness).toBe(3);
    expect(thick.y).toBeCloseTo(base.y - 2, 5);
  });

  test('underlineOffset moves the line down or up', () => {
    const base = underline({});
    expect(underline({ underlineOffset: 2 }).y).toBeCloseTo(base.y + 2, 5);
    expect(underline({ underlineOffset: -2 }).y).toBeCloseTo(base.y - 2, 5);
  });

  test('decorationThickness also sets the strikethrough, underlineOffset does not move it', () => {
    const doc = new PDFDocument({ compress: false });
    const widths = [];
    const moves = [];
    const addContent = doc.addContent;
    doc.addContent = function (data) {
      if (/ w$/.test(data)) widths.push(data);
      if (/ m$/.test(data)) moves.push(Number(data.split(' ')[1]));
      return addContent.call(this, data);
    };
    doc.text('hello', 72, 72, {
      underline: true,
      strike: true,
      decorationThickness: 3,
      underlineOffset: 2,
    });
    expect(widths).toEqual(['3 w', '3 w']);
    const lineTop = 72;
    const strikeY = moves[1];
    expect(strikeY).toBeCloseTo(lineTop + doc.currentLineHeight() / 2, 5);
  });
});

describe('width of drawn lines - #1174', () => {
  const X = 72;

  const draw = (doc, text, options, next) => {
    const lines = [];
    const fragment = doc._fragment;
    doc._fragment = function (line, x, y, opts) {
      lines.push({ text: line });
      return fragment.call(this, line, x, y, opts);
    };
    const addContent = doc.addContent;
    doc.addContent = function (data) {
      const line = lines[lines.length - 1];
      const start = /^1 0 0 1 ([\d.-]+) [\d.-]+ Tm$/.exec(data);
      if (start) line.x = Number(start[1]);
      const from = /^([\d.-]+) [\d.-]+ m$/.exec(data);
      if (from) line.underlineFrom = Number(from[1]);
      const to = /^([\d.-]+) [\d.-]+ l$/.exec(data);
      if (to) line.underlineTo = Number(to[1]);
      return addContent.call(this, data);
    };
    doc.text(text, X, 72, options);
    if (next) doc.text(next, options.next);
    return lines;
  };
  const newDoc = () => new PDFDocument({ compress: false });
  const wrapped = 'hello world this is a long line of text that wraps here';

  test('center ignores the space at the end of a wrapped line', () => {
    const doc = newDoc();
    const width = 30;
    const lines = draw(doc, 'aaa bbb', { width, align: 'center' });
    const center = (text) => X + (width - doc.widthOfString(text)) / 2;
    expect(lines).toHaveLength(2);
    expect(lines[0].x).toBeCloseTo(center('aaa'), 2);
    expect(lines[1].x).toBeCloseTo(center('bbb'), 2);
  });

  test('center ignores it with characterSpacing', () => {
    const doc = newDoc();
    const options = { width: 200, align: 'center', characterSpacing: 4 };
    const [first] = draw(doc, wrapped, options);
    const width = doc.widthOfString(first.text.trimEnd(), options);
    expect(first.x).toBeCloseTo(X + (200 - width) / 2, 2);
  });

  test.each([
    ['center', (width) => X + (300 - width) / 2],
    ['right', (width) => X + 300 - width],
  ])('%s counts one gap for a hyphenated word', (align, expected) => {
    const doc = newDoc();
    const [line] = draw(doc, 'a well-known fact', {
      width: 300,
      align,
      wordSpacing: 5,
      underline: true,
    });
    const width = doc.widthOfString('a well-known fact') + 2 * 5;
    expect(line.x).toBeCloseTo(expected(width), 2);
    expect(line.underlineFrom).toBeCloseTo(line.x, 2);
    expect(line.underlineTo).toBeCloseTo(line.x + width, 2);
  });

  test('center counts the hyphen that replaces a soft hyphen', () => {
    const doc = newDoc().font('tests/fonts/Roboto-Regular.ttf');
    const part = 'a'.repeat(30);
    const [line] = draw(doc, `${part}­${part}`, {
      width: 200,
      align: 'center',
    });
    expect(line.text.endsWith('-')).toBe(true);
    expect(line.x).toBeCloseTo(X + (200 - doc.widthOfString(line.text)) / 2, 2);
  });

  test('a justified underline stays inside the line', () => {
    const doc = newDoc();
    const [line] = draw(
      doc,
      'a well-known and well-known fact about well-known things',
      { width: 200, align: 'justify', underline: true },
    );
    expect(line.underlineTo).toBeCloseTo(X + 200, 0);
  });

  test.each([[0], [5]])(
    'an underline stops at the last glyph with wordSpacing %d',
    (wordSpacing) => {
      const doc = newDoc();
      const [line] = draw(doc, wrapped, {
        width: 150,
        underline: true,
        wordSpacing,
      });
      const visible = line.text.trim();
      const gaps = visible.split(/\s+/).length - 1;
      expect(line.underlineTo).toBeCloseTo(
        X + doc.widthOfString(visible) + gaps * wordSpacing,
        2,
      );
    },
  );

  test('an underline runs on into a continued segment', () => {
    const doc = newDoc();
    const [first, second] = draw(
      doc,
      'hello ',
      {
        width: 300,
        underline: true,
        continued: true,
        next: { underline: true },
      },
      'world',
    );
    expect(first.underlineTo).toBeCloseTo(second.underlineFrom, 2);
  });

  test('an underline keeps the trailing space with lineBreak false', () => {
    const doc = newDoc();
    const [line] = draw(doc, 'hello ', { lineBreak: false, underline: true });
    expect(line.underlineTo).toBeCloseTo(X + doc.widthOfString('hello '), 2);
  });

  test('a continued segment counts each gap once with wordSpacing', () => {
    const doc = newDoc();
    const options = {
      width: 300,
      wordSpacing: 5,
      continued: true,
      next: { wordSpacing: 5 },
    };
    const [first, second] = draw(doc, 'a b ', options, 'c');
    expect(second.x - first.x).toBeCloseTo(
      doc.widthOfString('a b ') + 2 * 5,
      2,
    );
  });

  test('a line of only whitespace has no width', () => {
    const doc = newDoc();
    expect(doc._drawnWidth('   ', 0, {})).toBe(0);
    expect(doc._drawnWidth('   ', 5, {})).toBe(0);
  });
});

describe('Symbol and ZapfDingbats vertical metrics - #333', () => {
  test.each([
    ['Symbol', 1010, -293],
    ['ZapfDingbats', 820, -143],
  ])(
    '%s uses FontBBox ascent/descent for baseline placement and lineHeight',
    (fontName, ascender, descender) => {
      const doc = new PDFDocument({ compress: false });
      const tmYs = [];
      const addContent = doc.addContent;
      doc.addContent = function (data) {
        const match = /^1 0 0 1 [\d.-]+ ([\d.-]+) Tm$/.exec(data);
        if (match) tmYs.push(Number(match[1]));
        return addContent.call(this, data);
      };

      const moveTo = vi.spyOn(doc, 'moveTo');
      doc.font(fontName).fontSize(30);

      const expectedLineHeight = ((ascender - descender) / 1000) * 30;
      expect(doc.currentLineHeight()).toBeCloseTo(expectedLineHeight, 5);
      expect(doc.currentLineHeight(true)).toBeCloseTo(expectedLineHeight, 5);

      doc.text('\u0068', 50, 100, { lineBreak: false, underline: true });
      doc.end();

      const expectedAscent = (ascender / 1000) * 30;
      expect(tmYs).toHaveLength(1);
      expect(tmYs[0]).toBeCloseTo(doc.page.height - (100 + expectedAscent), 5);
      // lineWidth at fontSize 30 is floor(30 / 10) = 3
      expect(moveTo.mock.calls.at(-1)[1]).toBeCloseTo(
        100 + expectedLineHeight - 3,
        5,
      );
    },
  );
});

describe('centered and right-aligned continued text - #240', () => {
  const width = 300;
  const sentence = 'The quick brown fox jumps over the lazy dog and runs';

  const newDocument = () =>
    new PDFDocument({ compress: false }).font('Helvetica', 12);

  // the points, in page space, that text objects and path lines start at
  const points = (doc, operator = 'Tm') => {
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const found = [];
    const lines = doc.page.content.buffer
      .map((chunk) => Buffer.from(chunk).toString('binary'))
      .join('')
      .split('\n');
    for (const line of lines) {
      const tokens = line.split(' ');
      const op = tokens.pop();
      const values = tokens.map(Number);
      const [a, b, c, d, e, f] = ctm;
      if (op === 'q') stack.push(ctm);
      else if (op === 'Q') ctm = stack.pop();
      else if (op === 'cm') {
        const [g, h, i, j, k, l] = values;
        ctm = [
          a * g + c * h,
          b * g + d * h,
          a * i + c * j,
          b * i + d * j,
          a * k + c * l + e,
          b * k + d * l + f,
        ];
      } else if (op === operator) {
        const [x, y] = values.slice(-2);
        found.push({ x: a * x + c * y + e, y: b * x + d * y + f });
      }
    }
    return found;
  };

  const lineStarts = (doc) => {
    const starts = new Map();
    for (const { x, y } of points(doc)) {
      const key = y.toFixed(2);
      starts.set(key, Math.min(x, starts.get(key) ?? Infinity));
    }
    return [...starts.values()];
  };

  const write = (doc, pieces, options) => {
    pieces.forEach((piece, i) => {
      const continued = i < pieces.length - 1;
      doc.text(piece, { width, ...options, continued });
    });
    return doc;
  };

  const expectClose = (actual, expected) => {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 2));
  };

  describe.each(['center', 'right'])('align %s', (align) => {
    test.each([
      ['two pieces', ['Normal ', 'Overlapping'], {}],
      ['three pieces', ['One ', 'two ', 'three'], {}],
      ['a piece of only a space', ['One', ' ', 'two'], {}],
      ['a first piece that wraps', [`${sentence} and `, 'some more'], {}],
      [
        'a second piece that wraps',
        ['Start of it, ', `and then ${sentence} ${sentence}`],
        {},
      ],
      ['an indent', ['Normal ', 'Overlapping'], { indent: 30 }],
      [
        'character spacing',
        ['Normal ', 'Overlapping'],
        { characterSpacing: 2 },
      ],
      ['word spacing', ['One two ', 'three four'], { wordSpacing: 4 }],
      [
        'horizontal scaling',
        ['Normal ', 'Overlapping'],
        { horizontalScaling: 70 },
      ],
      [
        'horizontal scaling with spacing',
        ['One two ', 'three four'],
        { horizontalScaling: 50, characterSpacing: 2, wordSpacing: 4 },
      ],
      [
        'horizontal scaling on lines that wrap',
        ['Start of it, ', `and then ${sentence}`],
        { horizontalScaling: 150, characterSpacing: 2 },
      ],
    ])('places %s like one call', (_, pieces, options) => {
      const whole = write(newDocument(), [pieces.join('')], {
        align,
        ...options,
      });
      const split = write(newDocument(), pieces, { align, ...options });

      expectClose(lineStarts(split), lineStarts(whole));
    });

    test('puts pieces of different fonts and sizes next to each other', () => {
      const doc = newDocument();
      const first = doc.widthOfString('Big ');
      doc.text('Big ', { width, align, continued: true });
      doc.font('Helvetica-Bold', 20);
      const second = doc.widthOfString('bold');
      doc.text('bold');

      const rest = width - first - second;
      const start = 72 + (align === 'right' ? rest : rest / 2);
      expectClose(
        points(doc).map(({ x }) => x),
        [start, start + first],
      );
    });

    test('puts pieces of different scaling next to each other', () => {
      const doc = newDocument();
      const wide = { horizontalScaling: 150 };
      const narrow = { horizontalScaling: 50 };
      const first = doc.widthOfString('Wide ', wide);
      const second = doc.widthOfString('narrow', narrow);
      doc.text('Wide ', { width, align, continued: true, ...wide });
      doc.text('narrow', narrow);

      const rest = width - first - second;
      const start = 72 + (align === 'right' ? rest : rest / 2);
      expectClose(
        points(doc).map(({ x }) => x),
        [start, start + first],
      );
    });

    test('leaves a line alone when the next piece does not fit on it', () => {
      const alone = write(newDocument(), ['A line of text '], { align });
      const split = write(
        newDocument(),
        ['A line of text ', 'Pneumonoultramicroscopicsilicovolcanoconiosis'],
        { align },
      );

      expect(points(split)[0].x).toBeCloseTo(points(alone)[0].x, 2);
    });

    test('moves underlines with the text', () => {
      const doc = write(newDocument(), ['Normal ', 'Overlapping'], {
        align,
        underline: true,
      });

      expectClose(
        points(doc, 'm').map(({ x }) => x),
        points(doc).map(({ x }) => x),
      );
    });

    test.each([
      ['no transformation', (doc) => doc, {}],
      ['a scaled document', (doc) => doc.scale(0.8), {}],
      ['a rotated document', (doc) => doc.rotate(10), {}],
      ['the rotation option', (doc) => doc, { rotation: 30 }],
      ['rotation and indent', (doc) => doc, { rotation: 90, indent: 17.3 }],
    ])('moves link boxes with %s', (_, transform, options) => {
      const rects = (pieces) => {
        const doc = transform(newDocument());
        write(doc, pieces, {
          align,
          link: 'https://example.com',
          ...options,
        });
        return doc.page.annotations.map((ref) => ref.data.Rect);
      };
      const [whole] = rects(['Normal is Overlapping']);
      const parts = rects(['Normal ', 'is ', 'Overlapping']);

      expectClose(
        [0, 1].map((i) => Math.min(...parts.map((rect) => rect[i]))),
        whole.slice(0, 2),
      );
      expectClose(
        [2, 3].map((i) => Math.max(...parts.map((rect) => rect[i]))),
        whole.slice(2),
      );
    });

    test('moves goTo boxes and named destinations', () => {
      const doc = newDocument();
      doc.text('Normal ', {
        width,
        align,
        continued: true,
        goTo: 'there',
        destination: 'here',
      });
      doc.text('Overlapping', { goTo: null });

      const [{ x }] = points(doc);
      const whole = write(newDocument(), ['Normal Overlapping'], { align });
      expect(x).toBeCloseTo(points(whole)[0].x, 2);
      const [annotation] = doc.page.annotations;
      expect(annotation.data.Rect[0]).toBeCloseTo(x, 2);
      expect(doc._root.data.Names.data.Dests.get('here')[2]).toBeCloseTo(x, 2);
    });

    test.each([false, true])(
      'finishes a document with an unfinished chain, compress %s',
      async (compress) => {
        const doc = new PDFDocument({ compress });
        doc.text('Never ', {
          align,
          continued: true,
          link: 'https://example.com',
        });
        doc.text('finished ', { continued: true });
        const pdf = (await renderPdf(doc)).toString('binary');

        expect(missingObjects(pdf)).toEqual([]);
      },
    );

    test('finishes a document with a link on a page that has ended', async () => {
      const doc = new PDFDocument({ bufferPages: true });
      doc.flushPages();
      doc.text('Late ', {
        align,
        continued: true,
        link: 'https://example.com',
      });

      await expect(renderPdf(doc)).resolves.toBeDefined();
    });

    test('closes the graphics state of a piece that throws', () => {
      const doc = newDocument();
      const draw = () =>
        doc.text('Broken ', { width, align, continued: true, link: 99 });

      expect(draw).toThrow();
      const operators = Buffer.concat(doc.page.content.buffer)
        .toString('binary')
        .split('\n');
      expect(operators.filter((operator) => operator === 'Q').length).toBe(
        operators.filter((operator) => operator === 'q').length,
      );
      doc.link(0, 0, 10, 10, 'https://example.com');
      expect(doc.page.openAnnotations).toEqual([]);
    });

    test('does not move a line left on the page before', () => {
      const doc = new PDFDocument({ compress: false, bufferPages: true });
      doc.text('Before the break ', { width, align, continued: true });
      const before = points(doc);
      const firstPage = doc.page;
      doc.addPage();
      doc.text('after it', 72, 72);

      const secondPage = doc.page;
      doc.page = firstPage;
      expect(points(doc)).toEqual(before);
      doc.page = secondPage;
    });

    test('does not move a line for text placed on another', () => {
      const doc = newDocument();
      doc.text('First ', { width, align, continued: true });
      const [before] = points(doc);
      doc.text('second', 72, 200, { continued: true });
      doc.text('third', 200, 200);

      expect(points(doc)[0]).toEqual(before);
    });
  });

  test.each([
    [['left', 'right']],
    [['left', 'center', 'right']],
    [['center', 'left', 'center']],
  ])('spreads pieces aligned %j over one line', (aligns) => {
    const doc = newDocument();
    const expected = [];
    let used = 0;
    aligns.forEach((align, i) => {
      const piece = `piece${i} `;
      const rest = width - used - doc.widthOfString(piece.trim());
      const share = { left: 0, center: rest / 2, right: rest };
      expected.push(72 + used + share[align]);
      used += doc.widthOfString(piece);
      doc.text(piece, { width, align, continued: i < aligns.length - 1 });
    });

    expectClose(
      points(doc).map(({ x }) => x),
      expected,
    );
  });
});
