import AFMFont from './afm';
import PDFFont from '../font';
import { isWordSeparator } from '../text_layout';

// AFMFont only reads its data, so every document can share the one built for
// a given font data instead of rebuilding its glyph width and kerning tables.
const afmFonts = new WeakMap();

class StandardFont extends PDFFont {
  constructor(document, fontData, id) {
    super();
    this.document = document;
    this.name = fontData.name;
    this.id = id;
    this.font = afmFonts.get(fontData);
    if (!this.font) {
      this.font = new AFMFont(fontData);
      afmFonts.set(fontData, this.font);
    }
    ({
      ascender: this.ascender,
      descender: this.descender,
      bbox: this.bbox,
      lineGap: this.lineGap,
      xHeight: this.xHeight,
      capHeight: this.capHeight,
    } = this.font);
  }

  embed() {
    this.dictionary.data = {
      Type: 'Font',
      BaseFont: this.name,
      Subtype: 'Type1',
      Encoding: 'WinAnsiEncoding',
    };

    return this.dictionary.end();
  }

  layout(text) {
    // WinAnsi has no glyph for this invisible break opportunity.
    text = text.replace(/\u200b/g, '');
    const glyphs = this.font.glyphsForString(text);
    const advances = this.font.advancesForGlyphs(glyphs);
    const positions = [];
    const spaceIndices = [];
    let advanceWidth = 0;
    let offset = 0;
    for (let i = 0; i < glyphs.length; i++) {
      const code = text.codePointAt(offset);
      offset += code > 0xffff ? 2 : 1;
      if (isWordSeparator(code)) spaceIndices.push(i);
      advanceWidth += advances[i];
      positions.push({
        xAdvance: advances[i],
        yAdvance: 0,
        xOffset: 0,
        yOffset: 0,
        advanceWidth: this.font.widthOfGlyph(glyphs[i]),
      });
    }
    return { positions, advanceWidth, spaceIndices };
  }

  // Standard fonts have pair kerning, so measured pieces can be joined
  // exactly by restoring the single pair that straddles their boundary.
  boundaryKerning(text, offset) {
    const prev = text.charCodeAt(offset - 1);
    const left =
      prev >= 0xdc00 && prev <= 0xdfff ? text.codePointAt(offset - 2) : prev;
    return this.font.getKernPair(
      this.font.characterToGlyph(left),
      this.font.characterToGlyph(text.codePointAt(offset)),
    );
  }

  encode(text, features, run = this.layout(text)) {
    return [this.font.encodeText(text.replace(/\u200b/g, '')), run.positions];
  }
}

export default StandardFont;
