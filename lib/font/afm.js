// Maps Unicode code points to their WinAnsiEncoding code, for the block of
// codes (0x80-0x9F) where WinAnsiEncoding diverges from Latin-1/Unicode.
// Exported so other font embedders can build the inverse (code -> code point)
// mapping needed to describe a font with a standard /Encoding entry.
export const WIN_ANSI_MAP = {
  402: 131,
  8211: 150,
  8212: 151,
  8216: 145,
  8217: 146,
  8218: 130,
  8220: 147,
  8221: 148,
  8222: 132,
  8224: 134,
  8225: 135,
  8226: 149,
  8230: 133,
  8364: 128,
  8240: 137,
  8249: 139,
  8250: 155,
  710: 136,
  8482: 153,
  338: 140,
  339: 156,
  732: 152,
  352: 138,
  353: 154,
  376: 159,
  381: 142,
  382: 158,
  // no glyph of their own in WinAnsi, the closest one reads the same
  8208: 45, // hyphen
  8209: 45, // non-breaking hyphen
  8239: 160, // narrow no-break space
};

// The code written to the PDF for a character; encodeText() and the glyph
// lookup both use it, so one output byte always has one glyph and one width.
const outputCode = (charCode) => WIN_ANSI_MAP[charCode] || charCode;

// The byte written for a character. A code above 0xFF has none, and
// characterToGlyph() gives it .notdef: use the .notdef code 0.
const outputByte = (charCode) => {
  if (charCode <= 0xff) return charCode;
  const code = outputCode(charCode);
  return code > 0xff ? 0 : code;
};

// Marks the pairs of characters in pairAdvances that were not measured yet
const NOT_MEASURED = -0x8000;

const characters = `\
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
.notdef       .notdef        .notdef        .notdef
  
space         exclam         quotedbl       numbersign
dollar        percent        ampersand      quotesingle
parenleft     parenright     asterisk       plus
comma         hyphen         period         slash
zero          one            two            three
four          five           six            seven
eight         nine           colon          semicolon
less          equal          greater        question
  
at            A              B              C
D             E              F              G
H             I              J              K
L             M              N              O
P             Q              R              S
T             U              V              W
X             Y              Z              bracketleft
backslash     bracketright   asciicircum    underscore
  
grave         a              b              c
d             e              f              g
h             i              j              k
l             m              n              o
p             q              r              s
t             u              v              w
x             y              z              braceleft
bar           braceright     asciitilde     .notdef
  
Euro          .notdef        quotesinglbase florin
quotedblbase  ellipsis       dagger         daggerdbl
circumflex    perthousand    Scaron         guilsinglleft
OE            .notdef        Zcaron         .notdef
.notdef       quoteleft      quoteright     quotedblleft
quotedblright bullet         endash         emdash
tilde         trademark      scaron         guilsinglright
oe            .notdef        zcaron         ydieresis
  
space         exclamdown     cent           sterling
currency      yen            brokenbar      section
dieresis      copyright      ordfeminine    guillemotleft
logicalnot    hyphen         registered     macron
degree        plusminus      twosuperior    threesuperior
acute         mu             paragraph      periodcentered
cedilla       onesuperior    ordmasculine   guillemotright
onequarter    onehalf        threequarters  questiondown
  
Agrave        Aacute         Acircumflex    Atilde
Adieresis     Aring          AE             Ccedilla
Egrave        Eacute         Ecircumflex    Edieresis
Igrave        Iacute         Icircumflex    Idieresis
Eth           Ntilde         Ograve         Oacute
Ocircumflex   Otilde         Odieresis      multiply
Oslash        Ugrave         Uacute         Ucircumflex
Udieresis     Yacute         Thorn          germandbls
  
agrave        aacute         acircumflex    atilde
adieresis     aring          ae             ccedilla
egrave        eacute         ecircumflex    edieresis
igrave        iacute         icircumflex    idieresis
eth           ntilde         ograve         oacute
ocircumflex   otilde         odieresis      divide
oslash        ugrave         uacute         ucircumflex
udieresis     yacute         thorn          ydieresis\
`.split(/\s+/);

class AFMFont {
  /**
   * @param {object} data
   */
  constructor(data) {
    this.name = data.name;
    this.bbox = data.bbox.slice();
    this.ascender = data.ascender ?? this.bbox[3];
    this.descender = data.descender ?? this.bbox[1];
    this.xHeight = data.xHeight ?? 0;
    this.capHeight = data.capHeight ?? 0;
    this.lineGap =
      this.bbox[3] - this.bbox[1] - (this.ascender - this.descender);

    const glyphNames = data.glyphNames.split(' ');
    this.glyphWidths = Object.fromEntries(
      glyphNames.map((name, index) => [name, data.glyphWidths[index]]),
    );
    // Symbol and ZapfDingbats declare `EncodingScheme FontSpecific`, so they map
    // character codes through their own built-in encoding (lib/font/data/Symbol.afm:18).
    this.builtInEncoding = data.glyphCodes
      ? Object.fromEntries(
          data.glyphCodes.map((code, index) => [code, glyphNames[index]]),
        )
      : null;
    // Kerning amounts indexed by left glyph, then right glyph, so a lookup
    // does not have to build a combined string key for every glyph pair.
    this.kernPairsByLeft = new Map();
    // Filled by advanceOfPair(), for every pair of output bytes. The metrics
    // of the standard fonts are integers of at most four digits.
    this.pairAdvances = new Int16Array(0x10000).fill(NOT_MEASURED);

    for (let index = 0; index < data.kernPairs.length; index += 2) {
      const amount = data.kernPairs[index];
      let pairId = 0;

      for (const delta of data.kernPairs[index + 1]) {
        pairId += delta;
        const left = Math.floor(pairId / glyphNames.length);
        const right = pairId % glyphNames.length;
        let rights = this.kernPairsByLeft.get(glyphNames[left]);
        if (!rights) {
          rights = new Map();
          this.kernPairsByLeft.set(glyphNames[left], rights);
        }
        rights.set(glyphNames[right], amount);
      }
    }
  }

  /**
   * @param {string} text
   * @returns
   */
  encodeText(text) {
    const res = [];
    // Walk by code point so UTF-16 surrogate pairs stay one character.
    let i = 0;
    while (i < text.length) {
      const codePoint = text.codePointAt(i);
      res.push(outputByte(codePoint).toString(16).padStart(2, '0'));
      i += codePoint > 0xffff ? 2 : 1;
    }

    return res;
  }

  glyphsForString(string) {
    const glyphs = [];

    let i = 0;
    while (i < string.length) {
      const codePoint = string.codePointAt(i);
      glyphs.push(this.characterToGlyph(codePoint));
      i += codePoint > 0xffff ? 2 : 1;
    }

    return glyphs;
  }

  characterToGlyph(character) {
    const code = outputCode(character);

    if (this.builtInEncoding) {
      return this.builtInEncoding[code] || '.notdef';
    }

    return characters[code] || '.notdef';
  }

  widthOfGlyph(glyph) {
    return this.glyphWidths[glyph] || 0;
  }

  getKernPair(left, right) {
    const rights = this.kernPairsByLeft.get(left);
    return (rights && rights.get(right)) || 0;
  }

  advancesForGlyphs(glyphs) {
    const advances = [];

    for (let index = 0; index < glyphs.length; index++) {
      const left = glyphs[index];
      const right = glyphs[index + 1];
      advances.push(this.widthOfGlyph(left) + this.getKernPair(left, right));
    }

    return advances;
  }

  // Width of the character `left` followed by `right`, both as output bytes
  advanceOfPair(left, right) {
    const pair = left * 0x100 + right;
    let advance = this.pairAdvances[pair];
    if (advance === NOT_MEASURED) {
      const glyph = this.characterToGlyph(left);
      advance =
        this.widthOfGlyph(glyph) +
        this.getKernPair(glyph, this.characterToGlyph(right));
      this.pairAdvances[pair] = advance;
    }
    return advance;
  }

  // The sum of advancesForGlyphs() for the text, without the arrays. It starts
  // and ends with .notdef (0), which has no width and no kerning.
  widthOfText(text) {
    let width = 0;
    let left = 0;

    let i = 0;
    while (i < text.length) {
      const codePoint = text.codePointAt(i);
      const right = outputByte(codePoint);
      width += this.advanceOfPair(left, right);
      left = right;
      i += codePoint > 0xffff ? 2 : 1;
    }

    return width + this.advanceOfPair(left, 0);
  }
}

export default AFMFont;
