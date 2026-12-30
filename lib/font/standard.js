import AFMFont from './afm';
import PDFFont from '../font';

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
      Encoding: this.font.builtInEncoding ? undefined : 'WinAnsiEncoding',
    };

    return this.dictionary.end();
  }

  encode(text) {
    const encoded = this.font.encodeText(text);
    const glyphs = this.font.glyphsForString(`${text}`);
    const advances = this.font.advancesForGlyphs(glyphs);
    const positions = [];
    for (let i = 0; i < glyphs.length; i++) {
      const glyph = glyphs[i];
      positions.push({
        xAdvance: advances[i],
        yAdvance: 0,
        xOffset: 0,
        yOffset: 0,
        advanceWidth: this.font.widthOfGlyph(glyph),
      });
    }

    return [encoded, positions];
  }

  // AFM kerning is pairwise. Joining two measured fragments adds just
  // the adjustment between their last and first glyphs.
  boundaryKerning(left, right) {
    let i = left.length - 1;
    const last = left.charCodeAt(i);
    if (last >= 0xdc00 && last <= 0xdfff && i > 0) {
      const prev = left.charCodeAt(i - 1);
      if (prev >= 0xd800 && prev <= 0xdbff) i--;
    }
    return this.font.getKernPair(
      this.font.characterToGlyph(left.codePointAt(i)),
      this.font.characterToGlyph(right.codePointAt(0)),
    );
  }

  widthOfString(string, size) {
    const glyphs = this.font.glyphsForString(`${string}`);
    const advances = this.font.advancesForGlyphs(glyphs);

    let width = 0;
    for (let advance of advances) {
      width += advance;
    }

    const scale = size / 1000;
    return width * scale;
  }
}

export default StandardFont;
