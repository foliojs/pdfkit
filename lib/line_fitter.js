import { LineBreaker } from 'linebreak';
import { layoutLine } from './text_layout';
import { PDFNumber } from './utils';

const SOFT_HYPHEN = '\u00ad';
const WHITESPACE_BREAK = /[\s\u00ad\u200b]/;

export function* breakOpportunities(text, whitespaceOnly) {
  const breaker = new LineBreaker(text);
  let bk;
  while ((bk = breaker.nextBreak())) {
    if (
      !whitespaceOnly ||
      bk.required ||
      bk.position === text.length ||
      WHITESPACE_BREAK.test(text[bk.position - 1])
    )
      yield bk;
  }
}

// Search locally even when an unbroken word spans thousands of lines.
// Never leave half of a surrogate pair on either side of a forced break.
export function fittingPrefix(text, start, limit, fits) {
  let lo = start;
  let step = 1;
  let hi = Math.min(start + step, limit);
  while (fits(hi)) {
    lo = hi;
    if (lo === limit) return lo;
    step *= 2;
    hi = Math.min(start + step, limit);
  }
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  if (
    lo > start &&
    /[\uD800-\uDBFF]/.test(text[lo - 1]) &&
    /[\uDC00-\uDFFF]/.test(text[lo])
  )
    lo--;
  return lo;
}

// Break offsets are logical string offsets. Only a complete candidate line
// determines the final width, since shaping can change across a word boundary.
export default class LineFitter {
  constructor(document, text, options, whitespaceOnly) {
    this.document = document;
    this.text = text;
    this.options = options;
    this.opportunities = breakOpportunities(text, whitespaceOnly);
    this.breaks = [];
    this.widths = new Map();
    this.start = 0;
    this.index = 0;
  }

  // Requests advance one opportunity at a time. Height-limited text stops
  // pulling breaks as soon as its last visible line has been laid out.
  breakAt(index) {
    if (index === this.breaks.length)
      this.breaks.push(this.opportunities.next().value);
    return this.breaks[index];
  }

  widthOf(piece) {
    let width = this.widths.get(piece);
    if (width === undefined) {
      width = this.document.widthOfString(piece, this.options);
      this.widths.set(piece, width);
    }
    return width;
  }

  continues(end) {
    return (
      end === this.text.length &&
      this.options.continued === true &&
      !this.text.endsWith('\n')
    );
  }

  buffer(end) {
    const text = this.text.slice(this.start, end);
    return end < this.text.length && text.endsWith(SOFT_HYPHEN)
      ? text.slice(0, -1) + '-'
      : text;
  }

  measure(end) {
    let text = this.buffer(end).replace(/[\n\u00ad]/g, '');
    if (!this.continues(end)) text = text.trimEnd();
    return layoutLine(this.document, text, this.options);
  }

  estimateBreak() {
    const { index, start, text, options, document } = this;
    let offset = start;
    let width = 0;
    const scale = (options.horizontalScaling || 100) / 100;
    for (let i = index; ; i++) {
      const { position, required } = this.breakAt(i);
      if (offset > start) {
        const kern = document._font.boundaryKerning?.(text, offset) || 0;
        width +=
          ((kern * document._fontSize) / 1000 +
            (options.characterSpacing || 0)) *
          scale;
      }
      const piece = text.slice(offset, position);
      const pieceWidth = this.widthOf(piece);
      width += pieceWidth;
      if (PDFNumber(width) > this.available) {
        // For AFM the sum is exact even across words. If the visible
        // candidate is already too wide, only shape the preceding line.
        const visible = this.continues(position) ? piece : piece.trimEnd();
        if (
          document._font.boundaryKerning &&
          i > index &&
          visible &&
          !/[\u00ad\u200b]/.test(text.slice(start, position)) &&
          PDFNumber(width - pieceWidth + this.widthOf(visible)) > this.available
        ) {
          return { candidate: i - 1, limit: i - 1 };
        }
        return { candidate: i, limit: Infinity };
      }
      if (required || position === text.length)
        return { candidate: i, limit: i };
      offset = position;
    }
  }

  splitWord(offset, limit) {
    const end = fittingPrefix(
      this.text,
      offset,
      limit,
      (stop) => PDFNumber(this.measure(stop).width) <= this.available,
    );
    // Even a single glyph may exceed the width of an empty line.
    let stop =
      end === this.start
        ? end + (this.text.codePointAt(end) > 0xffff ? 2 : 1)
        : end;
    // Whitespace at this break is consumed on the line that precedes it.
    if (
      stop < limit &&
      /\s/.test(this.text[stop]) &&
      !this.text.slice(stop, limit).trim() &&
      !this.continues(limit)
    )
      stop = limit;
    return stop;
  }

  nextLine(width, continuation) {
    const { breaks, index, start, text } = this;
    this.available = PDFNumber(width);

    // For the remainder of an oversized word, probe from the start of this
    // line instead of shaping the entire remaining suffix on every line.
    if (start > (breaks[index - 1]?.position ?? 0)) {
      const end = this.splitWord(start, this.breakAt(index).position);
      if (end < breaks[index].position) return this.finish(end, index);
    }
    const { candidate, limit } = this.estimateBreak();
    let next = candidate;
    let layout = this.measure(breaks[next].position);
    const estimatedFits = PDFNumber(layout.width) <= this.available;
    if (!estimatedFits) {
      while (next > index && PDFNumber(layout.width) > this.available) {
        layout = this.measure(breaks[--next].position);
      }
    }
    let end = start;
    if (PDFNumber(layout.width) <= this.available) {
      end = breaks[next++].position;
      while (
        estimatedFits &&
        end < text.length &&
        next <= limit &&
        !breaks[next - 1].required
      ) {
        const candidate = this.measure(this.breakAt(next).position);
        if (PDFNumber(candidate.width) > this.available) break;
        layout = candidate;
        end = breaks[next++].position;
      }
    }
    if (end < text.length && (end === start || !breaks[next - 1].required)) {
      const wordEnd = this.breakAt(next).position;
      const word = text.slice(end, wordEnd);
      if (
        PDFNumber(this.widthOf(word.trimEnd())) >
          PDFNumber(width + continuation) ||
        (end === start && !continuation)
      ) {
        end = this.splitWord(end, wordEnd);
        if (end === wordEnd) next++;
        layout = this.measure(end);
      } else if (end === start) {
        // Move to a fresh line after an earlier continued fragment.
        layout = this.measure(start);
      }
    }
    return this.finish(end, next, layout);
  }

  finish(end, next, layout = this.measure(end)) {
    const line = {
      buffer: this.buffer(end),
      layout,
      continues: this.continues(end),
      paragraphEnd:
        end === this.text.length ||
        (next > this.index &&
          this.breaks[next - 1].required &&
          end === this.breaks[next - 1].position),
      wordCount: next - this.index || 1,
    };
    this.start = end;
    this.index = next;
    return line;
  }
}
