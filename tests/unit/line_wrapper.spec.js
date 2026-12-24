import PDFDocument from '../../lib/document';
import { vi } from 'vitest';
import LineWrapper from '../../lib/line_wrapper';

describe('LineWrapper', () => {
  let document;

  beforeEach(() => {
    document = new PDFDocument({
      compress: false,
      margin: 0,
    });
  });

  test.each([
    ['Roboto-Regular.ttf', 'Jane ', 'Taylor', { features: ['kern'] }, 56.294],
    ['Montserrat-Bold.otf', 'North-', 'America', {}, 85.773],
  ])(
    'checks the joined width before wrapping %s',
    (font, first, second, options, width) => {
      document.font('tests/fonts/' + font, 11);
      const text = first + second;
      for (const [available, expected] of [
        [width, [text]],
        [document.widthOfString(text, options) - 0.1, [first, second]],
      ]) {
        const wrapper = new LineWrapper(document, {
          ...options,
          width: available,
        });
        const lines = [];
        wrapper.on('line', (line) => lines.push(line));
        wrapper.wrap(text, options);
        expect(lines).toEqual(expected);
      }
    },
  );

  test('a wide embedded-font line only measures individual words', () => {
    document.font('tests/fonts/Roboto-Regular.ttf', 11);
    const options = { width: 200, features: ['kern'] };
    const wrapper = new LineWrapper(document, options);
    const widths = vi.spyOn(wrapper, 'wordWidth');
    wrapper.wrap('Jane Taylor', options);
    expect(widths.mock.calls).toEqual([['Jane '], ['Taylor']]);
  });

  describe('negative line width', () => {
    // without a guard the failure is a loop that never returns to the test runner
    const countPages = (options) => {
      let pages = 1;
      document.on('pageAdded', () => {
        if (++pages > 20) throw new Error('text keeps adding pages');
      });
      document.text('hello world', options);
      return pages;
    };

    test.each([
      ['columns', { columns: 50 }],
      ['columnGap', { columns: 3, columnGap: 400 }],
      ['indentAllLines', { width: 100, indent: 500, indentAllLines: true }],
      ['characterSpacing', { columns: 50, characterSpacing: 2 }],
    ])('with %s draws the text and returns', (_, options) => {
      expect(countPages(options)).toBeLessThanOrEqual(20);
    });

    test('draws every character', () => {
      const lines = [];
      document.on('pageAdded', () => {});
      const wrapper = new LineWrapper(document, {
        width: 100,
        columns: 50,
      });
      wrapper.on('line', (line) => {
        lines.push(line);
        document.y += 10;
      });
      wrapper.wrap('abc', { width: 100, columns: 50 });
      expect(lines.join('')).toBe('abc');
    });
  });

  test('ellipsis is present only on last line of multiline text', () => {
    // There is a weird edge case where ellipsis occurs on lines
    // in the middle of text due to number rounding errors
    //
    // There is probably a simpler combination of values but this is one I found in the wild
    document.y = 402.1999999999999;
    document.fontSize(7.26643598615917);
    const wrapper = new LineWrapper(document, {
      width: 300,
      height: 50.399999999999864,
      ellipsis: true,
    });
    let wrapperOutput = '';
    wrapper.on('line', (buffer) => {
      wrapperOutput += buffer;
      document.y += document.currentLineHeight(true);
    });
    wrapper.wrap('- A\n- B\n- C\n- D\n- E\n- F', {});
    expect(wrapperOutput).toBe('- A\n- B\n- C\n- D\n- E\n- F');
  });

  test('line break is handled correctly when at weird heights', () => {
    // There is probably a simpler combination of values but this is one I found in the wild
    document.y = 1 / 3;
    document.fontSize(Math.fround(42.3 / 3));
    let lineHeight = document.currentLineHeight(true);
    const wrapper = new LineWrapper(document, {
      width: 300,
      height: lineHeight * 3,
    });
    let wrapperOutput = '';
    wrapper.on('line', (buffer) => {
      wrapperOutput += buffer;
      document.y += lineHeight;
    });
    // Limit to 3/4 lines
    wrapper.wrap('A\nB\nC\nD', {});
    expect(wrapperOutput).toBe('A\nB\nC\n');
  });

  test('line break is handled correctly with ellipsis', () => {
    // There is probably a simpler combination of values but this is one I found in the wild
    document.y = 1 / 3;
    document.fontSize(Math.fround(42.3 / 3));
    let lineHeight = document.currentLineHeight(true);
    const wrapper = new LineWrapper(document, {
      width: 300,
      height: lineHeight * 3,
      ellipsis: true,
    });
    let wrapperOutput = '';
    wrapper.on('line', (buffer) => {
      wrapperOutput += buffer;
      document.y += lineHeight;
    });
    // Limit to 3/4 lines
    wrapper.wrap('A\nB\nC\nD', {});
    expect(wrapperOutput).toBe('A\nB\nC…');
  });

  test('emits events in order for a single-line text', () => {
    const wrapper = new LineWrapper(document, { width: 300 });
    const events = [];

    wrapper.on('sectionStart', () => events.push('sectionStart'));
    wrapper.on('firstLine', () => events.push('firstLine'));
    wrapper.on('lastLine', () => events.push('lastLine'));
    wrapper.on('line', () => events.push('line'));
    wrapper.on('sectionEnd', () => events.push('sectionEnd'));

    wrapper.wrap('Hello', {});

    expect(events).toEqual([
      'sectionStart',
      'firstLine',
      'lastLine',
      'line',
      'sectionEnd',
    ]);
  });

  test('emits events in order for a single-line text that triggers a page break', () => {
    const wrapper = new LineWrapper(document, { width: 300 });
    const events = [];

    document.text('at the bottom of the page', 0, 770);

    wrapper.on('sectionStart', () => events.push('sectionStart'));
    wrapper.on('firstLine', () => events.push('firstLine'));
    wrapper.on('lastLine', () => events.push('lastLine'));
    wrapper.on('line', () => {
      events.push('line');
      // mimic line height adjustment
      document.y += document.currentLineHeight(true);
    });
    wrapper.on('sectionEnd', () => events.push('sectionEnd'));

    wrapper.wrap('Hello', {});

    expect(events).toEqual([
      'sectionStart',
      'firstLine',
      'lastLine',
      'line',
      'sectionEnd',
    ]);
  });

  test('emits nested events when content spans in multiple pages', () => {
    const wrapper = new LineWrapper(document, { width: 300 });

    const events = [];

    document.text('near the bottom of the page', 0, 740);

    wrapper.on('sectionStart', () => events.push('sectionStart'));
    wrapper.on('firstLine', () => events.push('firstLine'));
    wrapper.on('lastLine', () => events.push('lastLine'));
    wrapper.on('line', () => {
      events.push('line');
      // mimic line height adjustment
      document.y += document.currentLineHeight(true);
    });
    wrapper.on('sectionEnd', () => events.push('sectionEnd'));

    wrapper.wrap(
      `multiple lines of text that should span across pages`.repeat(4),
      {},
    );

    expect(events).toEqual([
      'sectionStart',
      'firstLine',
      'line',
      'line',
      'sectionEnd',
      'sectionStart',
      'line',
      'line',
      'lastLine',
      'line',
      'sectionEnd',
    ]);
  });

  test('emits columnBreak then pageBreak on overflow', () => {
    // the columns start at the top of the page
    const wrapper = new LineWrapper(document, { width: 300, columns: 2 });

    // Set near bottom so first line triggers a section change immediately
    const lh = document.currentLineHeight(true);
    document.y = document.page.maxY() - lh + 0.5;

    let columnBreaks = 0;
    let pageBreaks = 0;
    wrapper.on('columnBreak', () => columnBreaks++);
    wrapper.on('pageBreak', () => pageBreaks++);

    // First wrap should overflow to the next column
    wrapper.wrap('A', {});
    expect(columnBreaks).toBeGreaterThanOrEqual(1);

    // Move near bottom again; second overflow should create a new page
    document.y = document.page.maxY() - lh + 0.5;
    wrapper.wrap('B', {});
    expect(pageBreaks).toBeGreaterThanOrEqual(1);
  });

  test('leaves the text below the tallest column, whichever it is', () => {
    const lh = document.currentLineHeight(true);
    const options = { width: 300, columns: 3, height: 4 * lh };
    const wrapper = new LineWrapper(document, options);
    // the lines get taller from the fifth on, as with a larger font, so the
    // second column is left with less in it than the first
    let lines = 0;
    wrapper.on('line', () => {
      document.y += ++lines > 4 ? 1.6 * lh : lh;
    });

    wrapper.wrap('1\n2\n3\n4\n5\n6\n7', options);

    expect(document.y).toBeCloseTo(4 * lh);
  });

  test('indentAllLines indents every paragraph by the same amount', () => {
    const options = { width: 300, indent: 50, indentAllLines: true };
    const wrapper = new LineWrapper(document, options);

    const geometry = [];
    wrapper.on('line', () => {
      geometry.push({ x: document.x, lineWidth: wrapper.lineWidth });
      document.y += document.currentLineHeight(true);
    });

    wrapper.wrap('alpha\nbravo\ncharlie', options);

    // the indent is only taken back off after the first line when
    // indentAllLines is false, so each paragraph used to add another indent
    // on top of the previous one
    expect(geometry).toEqual([
      { x: 50, lineWidth: 250 },
      { x: 50, lineWidth: 250 },
      { x: 50, lineWidth: 250 },
    ]);
  });

  test('indentAllLines keeps the same line width across page breaks', () => {
    const options = { width: 300, indent: 50, indentAllLines: true };
    const wrapper = new LineWrapper(document, options);

    const breaks = [];
    wrapper.on('pageBreak', () => {
      breaks.push({ x: document.x, lineWidth: wrapper.lineWidth });
    });
    wrapper.on('line', () => {
      document.y += document.currentLineHeight(true);
    });

    wrapper.wrap('word '.repeat(1200), options);

    // lineWidth carries over between pages, so subtracting the indent again
    // on every page break narrowed the text column further and further
    expect(breaks.length).toBeGreaterThan(1);
    breaks.forEach((geometry) => {
      expect(geometry).toEqual({ x: 50, lineWidth: 250 });
    });
  });

  test('indentAllLines does not double the indent when a page break comes first', () => {
    const options = { width: 300, indent: 50, indentAllLines: true };
    // start near the bottom so the orphan check starts a new page before the
    // first line is emitted, running the page break before firstLine
    document.y = document.page.maxY() - 2;
    const wrapper = new LineWrapper(document, options);

    let firstLineGeometry = null;
    wrapper.on('line', () => {
      if (firstLineGeometry === null) {
        firstLineGeometry = { x: document.x, lineWidth: wrapper.lineWidth };
      }
      document.y += document.currentLineHeight(true);
    });

    wrapper.wrap('word '.repeat(20), options);

    expect(firstLineGeometry).toEqual({ x: 50, lineWidth: 250 });
  });

  test.each([
    ['123456789012', {}, ['abc', '1234567', '89012']],
    ['x 1234567890', {}, ['abc', 'x ', '1234567890']],
    [
      '1234567890',
      { indent: 6, indentAllLines: true },
      ['abc', '123456', '7890'],
    ],
  ])(
    'wraps continued text "%s" at the full column width',
    (text, options, expected) => {
      document.font('Courier', 10); // ten characters per line before indentation
      const wrapper = new LineWrapper(document, { width: 60, ...options });
      const lines = [];
      wrapper.on('line', (line) => lines.push(line));
      wrapper.wrap('abc', { ...options, continued: true });
      wrapper.wrap(text, options);
      expect(lines).toEqual(expected);
    },
  );

  test('indentAllLines keeps the indent when the text is continued', () => {
    const geometry = [];
    const line = document._line;
    document._line = function (text, options, wrapper) {
      geometry.push({ x: document.x, lineWidth: wrapper && wrapper.lineWidth });
      return line.call(this, text, options, wrapper);
    };

    const sentence = 'lorem ipsum dolor sit amet consectetur adipiscing ';
    const paragraph = sentence.repeat(4);
    document.text(paragraph, {
      width: 300,
      indent: 15,
      indentAllLines: true,
      continued: true,
    });
    const continuedFrom = geometry.length;
    document.text(paragraph, { width: 300 });

    // continued options are inherited, so the second call is also
    // indentAllLines: its first line carries on from where the previous
    // segment ended, and every line after that keeps the paragraph indent
    geometry.slice(0, continuedFrom).forEach((line) => {
      expect(line).toEqual({ x: 15, lineWidth: 285 });
    });

    const continued = geometry.slice(continuedFrom);
    expect(continued.length).toBeGreaterThan(1);
    expect(continued[0].x).toBeGreaterThan(15);
    continued.slice(1).forEach((line) => {
      expect(line).toEqual({ x: 15, lineWidth: 285 });
    });
  });

  describe('lineBreak whitespace', () => {
    // each line arrives with its trailing space or newline, which these
    // tests are not about
    const wrapLines = (text, options) => {
      const wrapper = new LineWrapper(document, options);
      const lines = [];
      wrapper.on('line', (buffer) => {
        lines.push(buffer.trimEnd());
        document.y += document.currentLineHeight(true);
      });
      wrapper.wrap(text, options);
      return lines;
    };
    // one point too narrow for the text to fit on one line
    const widthJustUnder = (text) => document.widthOfString(text) - 1;

    test('by default the Unicode rules break after a hyphen and after a slash', () => {
      expect(
        wrapLines('a design-system', {
          width: widthJustUnder('a design-system'),
        }),
      ).toEqual(['a design-', 'system']);
      expect(
        wrapLines('see https://github.com/foliojs/pdfkit', {
          width: widthJustUnder('see https://github.com/foliojs/pdfkit'),
        }),
      ).toEqual(['see https://github.com/foliojs/', 'pdfkit']);
    });

    test('moves a hyphenated word to the next line whole', () => {
      expect(
        wrapLines('a design-system', {
          width: widthJustUnder('a design-system'),
          lineBreak: 'whitespace',
        }),
      ).toEqual(['a', 'design-system']);
    });

    test('moves a URL to the next line whole', () => {
      expect(
        wrapLines('see https://github.com/foliojs/pdfkit', {
          width: widthJustUnder('see https://github.com/foliojs/pdfkit'),
          lineBreak: 'whitespace',
        }),
      ).toEqual(['see', 'https://github.com/foliojs/pdfkit']);
    });

    test('still breaks at a soft hyphen and shows the hyphen', () => {
      expect(
        wrapLines('a computer\u00ADscreen', {
          width: widthJustUnder('a computerscreen'),
          lineBreak: 'whitespace',
        }),
      ).toEqual(['a computer-', 'screen']);
    });

    test('still breaks at a zero-width space', () => {
      expect(
        wrapLines('a computer\u200Bscreen', {
          width: widthJustUnder('a computerscreen'),
          lineBreak: 'whitespace',
        }),
        // the zero-width space stays at the end of the line, as a space does
      ).toEqual(['a computer\u200B', 'screen']);
    });

    test('still breaks a paragraph at a newline', () => {
      expect(
        wrapLines('design-system\nnext', {
          width: 300,
          lineBreak: 'whitespace',
        }),
      ).toEqual(['design-system', 'next']);
    });

    test('still splits a word wider than the line where the line ends', () => {
      const url = `https://example.com/${'x'.repeat(40)}`;
      const lines = wrapLines(`see ${url}`, {
        width: 120,
        lineBreak: 'whitespace',
      });

      expect(lines.length).toBeGreaterThan(2);
      expect(lines.join('')).toBe(`see ${url}`);
      lines.forEach((line) => {
        expect(document.widthOfString(line)).toBeLessThanOrEqual(120);
      });
    });
  });

  describe('characters above U+FFFF #1880', () => {
    const word = '\u{24256}'.repeat(20);
    const halfCharacter =
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

    // Roboto draws each of these characters, and each half of one, as the
    // same missing glyph, and the character spacing, which counts string
    // indexes, makes half a character fit where a whole one does not
    const wrapAtEachWidth = (text, options) => {
      const results = [];
      for (let width = 20; width <= 120; width++) {
        const doc = new PDFDocument({ compress: false, margin: 0 });
        doc.font('tests/fonts/Roboto-Regular.ttf');
        const wrapper = new LineWrapper(doc, { width, ...options });
        const lines = [];
        wrapper.on('line', (line) => {
          lines.push(line);
          doc.y += doc.currentLineHeight(true);
        });
        wrapper.wrap(text, { width, ...options });
        results.push(lines);
      }
      return results;
    };

    test('splits a word wider than the line between two characters', () => {
      const results = wrapAtEachWidth(word, {
        characterSpacing: 2,
        lineBreak: 'whitespace',
      });

      results.forEach((lines) => {
        expect(lines.join('')).toBe(word);
        lines.forEach((line) => expect(line).not.toMatch(halfCharacter));
      });
    });

    test('removes whole characters to make room for the ellipsis', () => {
      const results = wrapAtEachWidth(word + word, {
        characterSpacing: 2,
        height: 20,
        ellipsis: true,
      });

      results.forEach((lines) => {
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/…$/);
        expect(lines[0]).not.toMatch(halfCharacter);
      });
    });
  });

  describe('characters outside the BMP #1872', () => {
    // 𝕆 and the other double-struck letters are surrogate pairs in a JS string
    const word = '𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ'.repeat(3);
    const splitsPair = (line) =>
      /^[\uDC00-\uDFFF]/.test(line) || /[\uD800-\uDBFF]$/.test(line);

    const wrapLines = (text, options) => {
      // needs real glyphs: the standard fonts give these no width, and with
      // .notdef half a pair is as wide as the whole one
      document.font('examples/fonts/DejaVuSans.ttf');
      const lines = [];
      const wrapper = new LineWrapper(document, options);
      wrapper.on('line', (line) => {
        lines.push(line);
        document.y += 10;
      });
      wrapper.wrap(text, options);
      return lines;
    };

    test.each([17, 23, 31, 47, 60, 75])(
      'does not split a surrogate pair when it breaks a long word (width %i)',
      (width) => {
        const lines = wrapLines(word, { width });
        expect(lines.length).toBeGreaterThan(1);
        expect(lines.filter(splitsPair)).toEqual([]);
        expect(lines.join('')).toBe(word);
      },
    );

    test.each([20, 37, 55])(
      'does not leave half a surrogate pair before the ellipsis (width %i)',
      (width) => {
        const lines = wrapLines(`${word} ${word}`, {
          width,
          height: 10,
          ellipsis: true,
        });
        expect(lines).toHaveLength(1);
        expect(lines[0].endsWith('…')).toBe(true);
        expect(splitsPair(lines[0].slice(0, -1))).toBe(false);
      },
    );
  });

  describe('last word of a paragraph on a line of its own', () => {
    // two full lines of 100 points, then a last word that does not fit on
    // the second one, so it goes alone on a third line
    const paragraph = () => {
      const lh = document.currentLineHeight(true);
      let text = 'word';
      while (
        document.heightOfString(`${text} word`, { width: 100 }) <=
        2 * lh
      ) {
        text += ' word';
      }
      return `${text} lastword`;
    };

    const wrapLines = (text, options) => {
      const wrapper = new LineWrapper(document, options);
      const lines = [];
      wrapper.on('line', (buffer) => {
        lines.push({
          text: buffer.trim(),
          x: document.x,
          y: document.y,
          page: document.page,
        });
        document.y += document.currentLineHeight(true);
      });
      wrapper.wrap(text, options);
      return lines;
    };

    test('moves to the next column when the column is full', () => {
      const lh = document.currentLineHeight(true);
      const options = { width: 210, columns: 2, columnGap: 10, height: 2 * lh };
      const lines = wrapLines(`${paragraph()}\nnext`, options);

      expect(lines.map((line) => line.text.split(' ').pop())).toEqual([
        'word',
        'word',
        'lastword',
        'next',
      ]);
      // nothing below the height of the columns
      lines.forEach((line) => {
        expect(line.y + lh).toBeLessThanOrEqual(2 * lh);
      });
      expect(lines[2]).toMatchObject({ x: 110, y: 0 });
      expect(lines[3]).toMatchObject({ x: 110, y: lh });
    });

    test('moves to a new page when the page is full', () => {
      document.on('pageAdded', () => {});
      const lh = document.currentLineHeight(true);
      const first = document.page;
      document.y = document.page.maxY() - 2 * lh;
      const lines = wrapLines(`${paragraph()}\nnext`, { width: 100 });

      expect(lines.map((line) => line.page === first)).toEqual([
        true,
        true,
        false,
        false,
      ]);
      expect(lines[2].text).toBe('lastword');
      expect(lines[1].y + lh).toBeLessThanOrEqual(first.maxY());
    });
  });

  describe('a word that ends in a soft hyphen', () => {
    const wrapLines = (text, options) => {
      const wrapper = new LineWrapper(document, options);
      const lines = [];
      wrapper.on('line', (buffer) => {
        lines.push(buffer.trimEnd());
        document.y += document.currentLineHeight(true);
      });
      wrapper.wrap(text, options);
      return lines;
    };

    // the standard fonts draw a soft hyphen with the hyphen glyph, so its
    // width already pays for the hyphen shown at the end of the line
    test('starts a paragraph when it fits with its hyphen', () => {
      const width = document.widthOfString('Kranken-');
      expect(wrapLines('Kranken\u00ADhaus', { width })).toEqual([
        'Kranken-',
        'haus',
      ]);
    });

    test('stays on the line when it fits with its hyphen', () => {
      const width = document.widthOfString('a computer-');
      expect(wrapLines('a computer\u00ADscreen', { width })).toEqual([
        'a computer-',
        'screen',
      ]);
    });

    test('moves to the next line when its hyphen does not fit', () => {
      const width = document.widthOfString('a computer-') - 0.1;
      expect(wrapLines('a computer\u00ADscreen', { width })).toEqual([
        'a',
        'computer-',
        'screen',
      ]);
    });

    test('leaves room for the hyphen in an embedded font', () => {
      // embedded fonts give the soft hyphen no width
      document.font('tests/fonts/Roboto-Regular.ttf');
      const width = document.widthOfString('a computer-');
      expect(wrapLines('a computer\u00ADscreen', { width })).toEqual([
        'a computer-',
        'screen',
      ]);
      expect(
        wrapLines('a computer\u00ADscreen', { width: width - 0.1 }),
      ).toEqual(['a', 'computer-', 'screen']);
    });
  });

  describe('a height or page the lines fit exactly - #1208', () => {
    const drawLines = (text, options) => {
      const wrapper = new LineWrapper(document, options);
      const lines = [];
      wrapper.on('line', (buffer) => {
        lines.push({
          text: buffer.trim(),
          x: document.x,
          page: document.page,
        });
        document.y += document.currentLineHeight(true);
      });
      wrapper.wrap(text, options);
      return lines;
    };

    describe('height measured at another position', () => {
      const words = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const text = words.join('\n');
      let height;

      beforeEach(() => {
        document.font('Courier', 5.5);
        document.y = 72;
        height = document.heightOfString(text, { width: 200 });
        // the last line ends at 379.75, which is exactly a 32-bit float
        document.y = 333.33;
      });

      test('draws every line', () => {
        const lines = drawLines(text, { width: 200, height });
        expect(lines.map((line) => line.text)).toEqual(words);
      });

      test('adds no ellipsis', () => {
        const lines = drawLines(text, { width: 200, height, ellipsis: true });
        expect(lines.map((line) => line.text)).toEqual(words);
      });

      test('still leaves out a line that is 0.01 too tall', () => {
        const lines = drawLines(text, { width: 200, height: height - 0.01 });
        expect(lines.map((line) => line.text)).toEqual(words.slice(0, -1));
      });
    });

    test('draws every line of a text that ends at 0', () => {
      document.font('Helvetica', 5);
      document.y = 0;
      const height = document.heightOfString('a\nb\nc', { width: 100 });
      document.y = -height;
      const lines = drawLines('a\nb\nc', { width: 100, height });
      expect(lines.map((line) => line.text)).toEqual(['a', 'b', 'c']);
    });

    test('starts in the first column', () => {
      document.font('Courier', 6.5);
      document.y = 72;
      const height = document.currentLineHeight(true);
      const options = { width: 210, columns: 2, columnGap: 10 };
      const lines = drawLines('a\nb', { ...options, height });
      expect(lines.map((line) => line.x)).toEqual([0, 110]);
    });

    test('goes on in the next column', () => {
      // one line fits below y 72
      document = new PDFDocument({ size: [300, 78.8575], margin: 0 });
      document.font('Courier', 6.5);
      document.y = 72;
      const first = document.page;
      const options = { width: 210, columns: 2, columnGap: 10 };
      const wrapper = new LineWrapper(document, options);
      document.y += 1;
      wrapper.wrap('a', options);
      expect(wrapper.column).toBe(2);
      expect(document.page).toBe(first);
    });

    test('fills every page', () => {
      document = new PDFDocument({
        size: [300, 20.65],
        margins: { top: 0.2, bottom: 9.9, left: 0, right: 0 },
        font: 'Courier',
      });
      document.fontSize(5); // two lines on a page
      const lines = drawLines('a\nb\nc\nd', { width: 200 });
      const pages = lines.map((line) => line.page);
      expect(pages[1]).toBe(pages[0]);
      expect(pages[2]).not.toBe(pages[0]);
      expect(pages[3]).toBe(pages[2]);
    });
  });
});
