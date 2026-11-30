import LineFitter, { breakOpportunities, fittingPrefix } from './line_fitter';
import EventEmitter from './event_emitter';
import { layoutLine } from './text_layout';
import { PDFNumber } from './utils';

class LineWrapper extends EventEmitter {
  constructor(document, options) {
    super();
    this.document = document;
    this.indent = options.indent || 0;
    this.indentAllLines = options.indentAllLines || false;
    this.columns = options.columns || 1;
    this.columnGap = options.columnGap ?? 18;
    this.lineWidth =
      (options.width - this.columnGap * (this.columns - 1)) / this.columns;
    this.startX = this.document.x;
    this.startY = this.document.y;
    this.column = 1;
    this.ellipsis = options.ellipsis;
    this.breakAtWhitespaceOnly = options.lineBreak === 'whitespace';
    this.continuedX = 0;
    this.indentApplied = false;
    this.features = options.features;
    this.horizontalScaling = options.horizontalScaling || 100;
    this.wordSpacing = options.wordSpacing || 0;
    this.characterSpacing = options.characterSpacing || 0;
    this.spaceLeft = this.lineWidth;

    // calculate the maximum Y position the text can appear at
    if (options.height != null) {
      this.height = options.height;
      this.maxY = PDFNumber(this.startY + options.height);
    } else {
      this.maxY = PDFNumber(this.document.page.maxY());
    }

    // handle paragraph indents
    this.on('firstLine', (options) => {
      // if this is the first line of the text segment, and
      // we're continuing where we left off, indent that much
      // otherwise use the user specified indent option
      // a continued segment carries on from where the previous one ended, and
      // that offset belongs to its first line only
      const continuation = this.continuedX;
      const indent = continuation || this.indent;

      // With indentAllLines the indent is never taken back off after the first
      // line, so it may already be in effect: applied by an earlier paragraph in
      // this same wrap, or restored by nextSection() after a page break.
      // Applying it a second time would push x further right and shrink
      // lineWidth again on every paragraph and every page.
      if (continuation || !this.indentApplied) {
        this.document.x += indent;
        this.lineWidth -= indent;
        this.indentApplied = true;
      }

      // if indentAllLines is set to true
      // we're not resetting the indentation for this paragraph after the first line
      if (options.indentAllLines) {
        // the paragraph indent stays on, but the continuation offset is only
        // for the first line of this segment
        if (continuation) {
          this.once('line', () => {
            this.document.x -= continuation;
            this.lineWidth += continuation;
          });
        }
        return;
      }

      // otherwise we start the next line without indent
      this.once('line', () => {
        this.document.x -= indent;
        this.lineWidth += indent;
        this.indentApplied = false;
        if (options.continued && !this.continuedX) {
          this.continuedX = this.indent;
        }
        if (!options.continued) {
          this.continuedX = 0;
        }
      });
    });

    // handle left aligning last lines of paragraphs
    this.on('lastLine', (options) => {
      const { align } = options;
      if (align === 'justify') {
        options.align = 'left';
      }
      this.lastLine = true;

      this.once('line', () => {
        this.document.y += options.paragraphGap || 0;
        options.align = align;
        return (this.lastLine = false);
      });
    });
  }

  wordWidth(word) {
    return this.document.widthOfString(word, this);
  }

  canFit(word, width) {
    if (word.endsWith('\u00ad'))
      width = this.wordWidth(word.slice(0, -1) + '-');
    return PDFNumber(width) <= PDFNumber(this.spaceLeft);
  }

  eachWord(text, fn) {
    let last = null;
    let start = 0;
    for (const bk of breakOpportunities(text, this.breakAtWhitespaceOnly)) {
      let word = text.slice(start, bk.position);
      let width = this.wordWidth(word);
      if (width > this.lineWidth + this.continuedX) {
        while (start < bk.position) {
          let end = fittingPrefix(
            text,
            start,
            bk.position,
            (pos) => this.wordWidth(text.slice(start, pos)) <= this.spaceLeft,
          );
          if (end === start) end += text.codePointAt(start) > 0xffff ? 2 : 1;
          word = text.slice(start, end);
          width = this.wordWidth(word);
          if (
            fn(
              word,
              width,
              { required: bk.required || end < bk.position },
              last,
            ) === false
          )
            return;
          start = end;
          last = { required: false };
        }
      } else if (fn(word, width, bk, last) === false) return;
      last = bk;
      start = bk.position;
    }
  }

  wrap(text, options) {
    const { document } = this;
    if (options.indent != null) this.indent = options.indent;
    if (options.ellipsis != null) this.ellipsis = options.ellipsis;
    if (options.lineBreak != null) {
      this.breakAtWhitespaceOnly = options.lineBreak === 'whitespace';
    }

    // make sure we're actually on the page
    // and that the first line of is never by
    // itself at the bottom of a page (orphans)
    const nextY = document.y + document.currentLineHeight(true);
    if (document.y > this.maxY || nextY > this.maxY) {
      this.nextSection();
    }

    this.features = options.features ?? this.features;
    this.characterSpacing = options.characterSpacing ?? this.characterSpacing;
    this.wordSpacing = options.wordSpacing ?? this.wordSpacing;
    this.horizontalScaling =
      options.horizontalScaling ?? this.horizontalScaling;
    this.continued = options.continued;
    const fitter = new LineFitter(
      document,
      text,
      this,
      this.breakAtWhitespaceOnly,
    );
    let firstLine = true;
    let lc = 0;
    let continueY = document.y;
    this.emit('sectionStart', options, this);
    while (fitter.start < text.length) {
      if (firstLine) this.emit('firstLine', options, this);
      const line = fitter.nextLine(
        this.lineWidth,
        firstLine ? this.continuedX : 0,
      );
      let { buffer, layout } = line;
      const lh = document.currentLineHeight(true);
      if (
        fitter.start < text.length &&
        this.height != null &&
        this.ellipsis &&
        this.column >= this.columns &&
        PDFNumber(document.y + lh * 2) > this.maxY
      ) {
        const suffix = this.ellipsis === true ? '…' : this.ellipsis;
        let prefix = layout.text.trimEnd();
        layout = layoutLine(document, prefix + suffix, options);
        while (prefix && PDFNumber(layout.width) > PDFNumber(this.lineWidth)) {
          const lastLength =
            prefix.codePointAt(prefix.length - 2) > 0xffff ? 2 : 1;
          prefix = prefix.slice(0, -lastLength).trimEnd();
          layout = layoutLine(document, prefix + suffix, options);
        }
        buffer =
          PDFNumber(layout.width) <= PDFNumber(this.lineWidth)
            ? layout.text
            : '';
        if (!buffer) layout = layoutLine(document, '', options);
      }
      if (line.paragraphEnd) this.emit('lastLine', options, this);
      if (options.align === 'justify') {
        layout = layoutLine(
          document,
          layout.text,
          options,
          this.lineWidth,
          layout.run,
        );
      }
      options.textWidth = layout.width;
      options.wordCount = line.wordCount;
      this.spaceLeft = this.lineWidth - layout.width;
      options.lineWidth = this.lineWidth;
      continueY = document.y;
      this.emit('line', buffer, options, this, line.continues, layout);
      lc++;
      firstLine = line.paragraphEnd;
      if (
        fitter.start < text.length &&
        PDFNumber(document.y + lh) > this.maxY
      ) {
        this.emit('sectionEnd', options, this);
        if (!this.nextSection()) break;
        this.emit('sectionStart', options, this);
      }
    }

    this.emit('sectionEnd', options, this);

    // if the wrap is set to be continued, save the X position
    // to start the first line of the next segment at, and reset
    // the y position
    if (options.continued === true) {
      if (lc > 1) {
        this.continuedX = 0;
      }
      this.continuedX += options.textWidth || 0;
      document.y = continueY;
    } else {
      document.x = this.startX;
    }
  }

  nextSection(options) {
    if (++this.column > this.columns) {
      // if a max height was specified by the user, we're done.
      // otherwise, the default is to make a new page at the bottom.
      if (this.height != null) {
        return false;
      }

      this.document.continueOnNewPage();
      this.column = 1;
      this.startY = this.document.page.margins.top;
      this.maxY = this.document.page.maxY();
      if (this.indentAllLines) {
        // addPage() has reset document.x to the page margin, but lineWidth is
        // carried over from the previous page and already accounts for the
        // indent, so only x needs restoring here. If the indent is not in
        // effect yet the firstLine handler will apply both.
        if (this.indentApplied) {
          this.document.x += this.continuedX || this.indent;
        }
      } else {
        this.document.x = this.startX;
      }
      if (this.document._fillColor) {
        this.document.fillColor(...this.document._fillColor);
      }
      this.emit('pageBreak', options, this);
    } else {
      this.document.x += this.lineWidth + this.columnGap;
      this.document.y = this.startY;
      this.emit('columnBreak', options, this);
    }

    return true;
  }
}

export default LineWrapper;
