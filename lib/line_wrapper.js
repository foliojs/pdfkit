import { LineBreaker } from 'linebreak';
import EventEmitter from './event_emitter';
import { PDFNumber } from './utils';

const SOFT_HYPHEN = '\u00AD';
const HYPHEN = '-';
// lineBreak 'whitespace' keeps the breaks after whitespace and after the two
// characters whose only purpose is to allow a break: a soft hyphen and a
// zero-width space.
const WHITESPACE_BREAK = /[\s\u00AD\u200B]/;

const isWhitespaceBreak = (text, bk) =>
  bk.required ||
  bk.position >= text.length ||
  WHITESPACE_BREAK.test(text[bk.position - 1]);

// a character above U+FFFF, such as an emoji, takes two string indexes, and
// cutting between them leaves two halves that no font can draw
const startsSurrogatePair = (text, index) => text.codePointAt(index) > 0xffff;

class LineWrapper extends EventEmitter {
  constructor(document, options) {
    super();
    this.document = document;
    this.horizontalScaling = options.horizontalScaling || 100;
    this.indent = options.indent || 0;
    this.indentAllLines = options.indentAllLines || false;
    this.characterSpacing = options.characterSpacing || 0;
    this.wordSpacing =
      ((options.wordSpacing === 0) * this.horizontalScaling) / 100;
    this.columns = options.columns || 1;
    this.columnGap = options.columnGap != null ? options.columnGap : 18; // 1/4 inch
    this.lineWidth =
      (options.width - this.columnGap * (this.columns - 1)) / this.columns;
    this.spaceLeft = this.lineWidth;
    this.startX = this.document.x;
    this.startY = this.document.y;
    this.column = 1;
    // the bottom of the tallest column left behind on the current page
    this.columnBottom = -Infinity;
    this.ellipsis = options.ellipsis;
    this.lineBreak = options.lineBreak;
    this.continuedX = 0;
    this.indentApplied = false;
    this.features = options.features;
    // set by boundsOfString(), which measures without adding a page
    this.measuring = false;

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

  get allowOverflow() {
    return this.lineBreak === false && !this.ellipsis;
  }

  wordWidth(word) {
    return PDFNumber(
      this.document.widthOfString(word, this) +
        (this.characterSpacing * this.horizontalScaling) / 100 +
        this.wordSpacing,
    );
  }

  canFit(word, w) {
    if (word[word.length - 1] != SOFT_HYPHEN) {
      return w <= this.spaceLeft;
    }
    // the soft hyphen has no width, unlike the hyphen that replaces it at the
    // end of the line
    const hyphenated = word.slice(0, -1) + HYPHEN;
    return (
      w - this.wordWidth(word) + this.wordWidth(hyphenated) <= this.spaceLeft
    );
  }

  eachWord(text, fn) {
    // setup a unicode line breaker
    let bk;
    const breaker = new LineBreaker(text);
    let last = null;
    const wordWidths = Object.create(null);
    // A continuation starts with the full line width. Its firstLine handler
    // subtracts continuedX only after we have measured the first word.
    const continuedLineWidth = this.continuedX ? this.lineWidth : null;

    while ((bk = breaker.nextBreak())) {
      // The Unicode rules also allow a break after a hyphen or a slash, which
      // cuts "design-system" or "https://github.com/x" at a line end; a text
      // extractor that joins the lines then reads two words.
      if (this.lineBreak === 'whitespace' && !isWhitespaceBreak(text, bk)) {
        continue;
      }
      var shouldContinue;
      let word = text.slice(
        (last != null ? last.position : undefined) || 0,
        bk.position,
      );
      let w =
        wordWidths[word] != null
          ? wordWidths[word]
          : (wordWidths[word] = this.wordWidth(word));

      // if the word is longer than the whole line, chop it up
      // TODO: break by grapheme clusters, not code points
      if (!this.allowOverflow && w > (continuedLineWidth ?? this.lineWidth)) {
        // make some fake break objects
        let lbk = last;
        const fbk = {};

        while (word.length) {
          // fit as much of the word as possible into the space we have
          var l, mightGrow;
          if (w > this.spaceLeft) {
            // start our check at the end of our available space - this method is faster than a loop of each character and it resolves
            // an issue with long loops when processing massive words, such as a huge number of spaces
            // the space left is negative when the indent or the column gaps
            // take up more than the available width, and a negative length
            // would never use up the word
            l = Math.max(0, Math.ceil(this.spaceLeft / (w / word.length)));
            if (startsSurrogatePair(word, l - 1)) l++;
            w = this.wordWidth(word.slice(0, l));
            mightGrow = w <= this.spaceLeft && l < word.length;
          } else {
            l = word.length;
          }
          let mustShrink = w > this.spaceLeft && l > 0;
          // shrink or grow word as necessary after our near-guess above
          while (mustShrink || mightGrow) {
            if (mustShrink) {
              l -= startsSurrogatePair(word, l - 2) ? 2 : 1;
              w = this.wordWidth(word.slice(0, l));
              mustShrink = w > this.spaceLeft && l > 0;
            } else {
              l += startsSurrogatePair(word, l) ? 2 : 1;
              w = this.wordWidth(word.slice(0, l));
              mustShrink = w > this.spaceLeft && l > 0;
              mightGrow = w <= this.spaceLeft && l < word.length;
            }
          }

          // check for the edge case where a single character cannot fit into a line.
          if (l === 0 && this.spaceLeft === this.lineWidth) {
            l = startsSurrogatePair(word, 0) ? 2 : 1;
          }

          // send a required break unless this is the last piece and a linebreak is not specified
          fbk.required = bk.required || l < word.length;
          shouldContinue = fn(word.slice(0, l), w, fbk, lbk);
          lbk = { required: false };

          // get the remaining piece of the word
          word = word.slice(l);
          w = this.wordWidth(word);

          if (shouldContinue === false) {
            break;
          }
        }
      } else {
        // otherwise just emit the break as it was given to us
        shouldContinue = fn(word, w, bk, last);
      }

      if (shouldContinue === false) {
        break;
      }
      last = bk;
    }
  }

  wrap(text, options) {
    const { document } = this;
    // override options from previous continued fragments
    this.horizontalScaling = options.horizontalScaling || 100;
    if (options.indent != null) {
      this.indent = options.indent;
    }
    if (options.characterSpacing != null) {
      this.characterSpacing = options.characterSpacing;
    }
    if (options.wordSpacing != null) {
      this.wordSpacing = (options.wordSpacing * this.horizontalScaling) / 100;
    }
    if (options.ellipsis != null) {
      this.ellipsis = options.ellipsis;
    }
    if (options.lineBreak != null) {
      this.lineBreak = options.lineBreak;
    }

    // make sure we're actually on the page
    // and that the first line of is never by
    // itself at the bottom of a page (orphans)
    const lineHeight = document.currentLineHeight(true);
    if (document.y > this.maxY || document.y + lineHeight > this.maxY) {
      // the columns of a page start at the same height: when no line fits at
      // their top either, the text goes on to the next page
      if (this.height == null && this.startY + lineHeight > this.maxY) {
        this.column = this.columns;
      }
      this.nextSection();
    }

    let buffer = '';
    let textWidth = 0;
    let wc = 0;
    let lc = 0;

    let continueY = document.y; // used to reset Y pos if options.continued (below)
    const emitLine = (continues = false) => {
      options.textWidth = textWidth;
      options.wordCount = wc;
      options.lineWidth = this.lineWidth;
      continueY = document.y;
      this.emit('line', buffer, options, this, continues);
      return lc++;
    };

    // if we've reached the edge of the page,
    // continue on a new page or column;
    // false when the maximum height is reached
    const continueIfFull = (lh) => {
      if (PDFNumber(document.y + lh) <= this.maxY) {
        return true;
      }
      this.emit('sectionEnd', options, this);
      if (!this.nextSection()) {
        return false;
      }
      this.emit('sectionStart', options, this);
      return true;
    };

    this.emit('sectionStart', options, this);

    const kernBoundaries =
      !this.wordSpacing &&
      options.align !== 'justify' &&
      document._font.boundaryKerning;
    const kernScale = (document._fontSize * this.horizontalScaling) / 100000;
    let previousWord;
    this.eachWord(text, (word, w, bk, last) => {
      if (last == null || last.required) {
        this.emit('firstLine', options, this);
        this.spaceLeft = this.lineWidth;
      }

      // Keep w independent of its neighbor: a word that wraps starts
      // the next line at its original width.
      let joinedWidth = w;
      if (kernBoundaries && buffer && previousWord && word) {
        const kern = document._font.boundaryKerning(previousWord, word);
        if (kern) joinedWidth = PDFNumber(w + kern * kernScale);
      }
      // a soft hyphen inside the line is not drawn, so the characters around it
      // are kerned
      previousWord = word.replace(/\u00AD+$/, '') || previousWord;
      let fits = this.allowOverflow || this.canFit(word, joinedWidth);
      // at the start of a line only the hyphen is in the way: the next line would
      // have no more room for it
      if (!fits && !buffer && (lc > 0 || !this.continuedX)) {
        fits = joinedWidth <= this.spaceLeft;
      }
      if (!fits && !kernBoundaries && !this.wordSpacing && buffer && word) {
        // Shaping the joined text can make it narrower than the sum of its parts.
        const measured = this.wordWidth(buffer + word) - textWidth;
        if (this.canFit(word, measured)) {
          joinedWidth = measured;
          fits = true;
        }
      }
      if (fits) {
        buffer += word;
        textWidth += joinedWidth;
        wc++;
      }

      if (bk.required || !fits) {
        const lh = document.currentLineHeight(true);
        if (
          this.ellipsis &&
          (this.lineBreak === false ||
            (this.height != null &&
              PDFNumber(document.y + lh * 2) > this.maxY &&
              this.column >= this.columns))
        ) {
          if (this.ellipsis === true) {
            this.ellipsis = '…';
          } // map default ellipsis character
          buffer = buffer.replace(/\s+$/, '');
          textWidth = this.wordWidth(buffer + this.ellipsis);

          // remove characters from the buffer until the ellipsis fits
          // to avoid infinite loop need to stop while-loop if buffer is empty string
          while (buffer && textWidth > this.lineWidth) {
            const cut = startsSurrogatePair(buffer, buffer.length - 2) ? 2 : 1;
            buffer = buffer.slice(0, -cut).replace(/\s+$/, '');
            textWidth = this.wordWidth(buffer + this.ellipsis);
          }
          // need to add ellipsis only if there is enough space for it
          if (textWidth <= this.lineWidth) {
            buffer = buffer + this.ellipsis;
          }

          textWidth = this.wordWidth(buffer);
          if (this.lineBreak === false) {
            // An indent can leave room for just the ellipsis.
            if (buffer && !wc) wc = 1;
            return false;
          }
        }

        if (bk.required) {
          if (!this.allowOverflow && joinedWidth > this.spaceLeft) {
            emitLine();
            // the last word goes on a line of its own, which must fit too
            if (!continueIfFull(lh)) {
              wc = 0;
              buffer = '';
              return false;
            }
            buffer = word;
            textWidth = w;
            wc = 1;
          }

          this.emit('lastLine', options, this);
        }

        // Previous entry is a soft hyphen - add visible hyphen if there is room.
        if (buffer[buffer.length - 1] == SOFT_HYPHEN) {
          const unhyphenated = buffer.slice(0, -1);
          const hyphenated = unhyphenated + HYPHEN;
          const hyphenWidth =
            this.wordWidth(hyphenated) - this.wordWidth(unhyphenated);
          buffer =
            PDFNumber(textWidth + hyphenWidth) <= this.lineWidth
              ? hyphenated
              : unhyphenated;
        }

        emitLine();

        // stop if we reached the maximum height
        if (!continueIfFull(lh)) {
          wc = 0;
          buffer = '';
          return false;
        }

        // reset the space left and buffer
        if (bk.required) {
          this.spaceLeft = this.lineWidth;
          buffer = '';
          textWidth = 0;
          return (wc = 0);
        } else {
          // reset the space left and buffer
          this.spaceLeft = this.lineWidth - w;
          buffer = word;
          textWidth = w;
          return (wc = 1);
        }
      } else {
        return (this.spaceLeft -= joinedWidth);
      }
    });

    if (wc > 0) {
      this.emit('lastLine', options, this);
      emitLine(options.continued === true);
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
      // what comes next goes below every column, not only the last one
      document.y = Math.max(document.y, this.columnBottom);
    }
  }

  nextSection(options) {
    if (++this.column > this.columns) {
      // if a max height was specified by the user, we're done.
      // otherwise, the default is to make a new page at the bottom.
      if (this.height != null) {
        return false;
      }

      // a measurement such as boundsOfString() never adds a page: its last
      // column goes on past the bottom of the page instead
      if (this.measuring) {
        this.maxY = Infinity;
        return true;
      }

      const oldMargin = this.document.page.margins.left;
      this.document.continueOnNewPage();
      if (this.startX === oldMargin) {
        this.startX = this.document.page.margins.left;
      }
      this.column = 1;
      this.columnBottom = -Infinity;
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
      this.columnBottom = Math.max(this.columnBottom, this.document.y);
      this.document.x += this.lineWidth + this.columnGap;
      this.document.y = this.startY;
      this.emit('columnBreak', options, this);
    }

    return true;
  }
}

export default LineWrapper;
