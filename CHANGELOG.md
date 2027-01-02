## pdfkit changelog

### Unreleased

- Keep the document as `this` in browser event listeners registered with `on()` or `once()`

### [v0.22.0] - 2027-01-01

- [BREAKING CHANGE] Standalone browser build is now an ES module (`.mjs`) instead of UMD
- Export the standalone browser build from 'pdfkit/standalone'
- Fix arrays in form fields being written as PDF names instead of text strings. This affected several selected values in `value` and `defaultValue` and `[export, display]` pairs in `select`; a value with a space such as `'New York'` corrupted the array
- Fix empty streams dropping `stream`/`endstream` and producing invalid PDF objects. An uncompressed 0-byte stream (such as an empty file attached with `compress: false`, including with RC4 encryption or `objectStreams: true`) wrote `/Length 0` with no `stream`/`endstream`, so viewers like pdf.js rejected the attachment, and `PDFReference.end('')` (such as an empty tiling pattern stream) skipped writing a stream altogether
- Fix wrapping, alignment and justification of text with `horizontalScaling`
- Fix `lineGap: 0` in the text options being ignored after `doc.lineGap()`. `text()` and `heightOfString()` used the document line gap instead, while `boundsOfString()` already returned the height without it
- Fix `boundsOfString()` adding a page and returning a negative height for text that runs past the bottom of the page. Fixes #1625
- Fix files attached with one shared options object all getting the name of the first one. `doc.file()` wrote the default `name` into the caller's object, so after `doc.file('a.txt', options)`, `doc.file('b.txt', options)` was embedded as `a.txt` and replaced it in the list of attachments
- Fix missing outline `/Count` entries
- Fix transparency masks for indexed PNGs with packed palette indices (#1638).
- Fix `destination` on wrapped or continued text pointing to the last fragment, sometimes on a different page. Links now go to the start of the text, including in lists and table cells
- Optimize `doc.table()` with fonts registered from a file
- Fix text that follows a text in columns being drawn over the columns. It now starts below the tallest column, or on the next page when the columns reach the bottom of the page. Fixes #266
- Fix `widthOfString('')` returning the negative of the character spacing. Empty text now measures zero with either positive or negative spacing.
- Honor `lineBreak: false` when a `width` is set. An `ellipsis` can now truncate a single line without a `height` (#1439)
- Fix gradients whose stops are added out of position order writing a `/Bounds` array that does not increase. Stops are now sorted by position
- Add a `textColor` option to `textAnnotation()` to set the text's default appearance independently of the `color` background. Fixes #1127
- Fix annotations ignoring a `Border` option. `doc.annotate()` always wrote `/Border [0 0 0]`, so `doc.link()`, `doc.rectAnnotation()` and the other annotation methods could not be given a border, and in pdf.js a `doc.rectAnnotation()` with `{ Border: [0, 0, 2] }` drew nothing. ISO 32000-1, Table 164 makes `Border` the width, corner radii and dash array of the border. A `Border` passed to these methods is now kept, as `C` and `F` already are, and `[0 0 0]` stays the default
- Prevent PDF syntax injection through the PostScript name of an untrusted font. PDFKit now escapes the name when writing `/BaseFont` and `/FontName` for both subset and fully embedded fonts
- Fix text in an embedded font whose units per em are not 1000, such as Roboto or DejaVu Sans, running past its measured width after a character the font lacks. The `.notdef` glyph such a character is drawn with had its width in `/W` written in font units instead of thousandths of an em, so in Roboto it took 908 instead of 443.36, and at 24 points the text after it moved 11 points to the right, past the margin of right-aligned text. ISO 32000-1, 9.7.4.3 requires the widths of a CIDFont to be consistent with its font program. It is now scaled like every other width
- Fix justified text with a negative `wordSpacing` running past the width. A line the negative spacing made room for now has its gaps shrunk to fit. Fixes #1458
- Fix `doc.switchToPage()` keeping the transformation of the page drawn on last. A link, note or other annotation added after switching back to a page of another height, or after a `translate()`, `scale()` or `rotate()` left on another page, got a `/Rect` mapped for that other page, a gradient painted there was embedded again with the matrix of that other page, and `restore()` went back to a transformation saved on the other page. Content added to a page continues its content stream, which ISO 32000-1, 8.4.1 starts with the default graphics state on every page. `switchToPage()` now goes back to the transformation and the `save()` stack that page was left with
- Fix a long word running past the right edge of a column when it starts a continued text fragment. Words that fit on a fresh line still move there intact. Fixes #1148
- Fix a tiling pattern used again with another transformation keeping the `/Matrix` of its first use. Used again on a page of another height, after `translate()`, `scale()` or `rotate()`, or after `restore()`, its tiles were placed and sized as where it was first used, so on a page of another height they no longer started at the top of the page. ISO 32000-1, 8.7.2 makes the pattern matrix map pattern space to the default coordinate space of the page, so changes of the transformation matrix do not move a pattern already created. A tiling pattern is now created again when it is used with another transformation, as gradients already are, and used again with the same transformation it is still created once
- Fix a gradient used again on another page, with the same transformation, being left out of the resources of that page. The page painted with a `/Sh1` pattern missing from its `/Pattern` resources, where ISO 32000-1, 7.8.3 requires every named resource of a content stream, so pdf.js stopped drawing the page there and left out the fill and everything after it. This also hit gradient text that wraps onto a new page. A gradient is now added to the resources of every page it is used on, as tiling patterns already are, and a gradient with opacity is embedded again on a page of another size
- Fix gradients whose first stop comes after 0 ignoring the position of that stop. It was drawn at 0, so stops at 0.5 and 1 blended over the whole gradient, and a single stop at 1 gave a shading without the `/Function` that ISO 32000-1 requires. The first color now stays solid from the start to that stop, unless two or more stops are all at 1
- Fix a character that WinAnsi cannot encode, such as a Greek or Cyrillic letter, a combining mark or an emoji, garbling the rest of the text in the standard fonts. Its code was written with three or more hex digits, which shifted every byte after it, so `αγΩЭ` drew as `;³:”-`. It is now written as the `.notdef` code, the glyph and width it was already measured with
- Fix `doc.highlight()`, `doc.underline()`, `doc.strike()`, `doc.lineAnnotation()`, `doc.rectAnnotation()` and `doc.ellipseAnnotation()` dropping a `Contents` option. They always wrote an empty `/Contents ()`, so the text of the pop-up note was lost, and viewers such as pdf.js showed no note. ISO 32000-1, 12.5.6.2 makes `Contents` the text a markup annotation shows when its pop-up is opened. A `Contents` passed to these methods is now kept, as `doc.link()` and `doc.fileAnnotation()` already keep theirs, and written as a text string like in `doc.fileAnnotation()`
- Fix outline items going to the wrong place. An item with options but no `fit`, such as `{ expanded: true }` or `{ pageNumber: 0 }`, got an `XYZ` destination instead of the documented default `Fit`, and an `XYZ` destination took its `left` from the right edge of the page, so `{ fit: false, left: 0, top: 0 }` on a Letter page wrote `/XYZ 612 792 0`. `left` is now measured from the left edge, as ISO 32000-1, Table 151 defines it and `addNamedDestination()` already does
- Fix a `ModDate` in the document information being left out of the XMP metadata. PDF/A-1 requires it to be equivalent to `xmp:ModifyDate` (ISO 19005-1, 6.7.3), so veraPDF failed every PDF/A-1 document with a `ModDate` (rule 6.7.3-8). A Date `ModDate` is now written as `xmp:ModifyDate`, in UTC to the second like `xmp:CreateDate`
- Fix `doc.lineAnnotation()` ignoring the current transformation for the line itself. The `/Rect` followed `translate()`, `scale()` and `rotate()`, but the `/L` end points were always taken as untransformed page coordinates, so viewers drew the line outside its annotation. After `doc.translate(50, 50)`, a line from (100, 100) to (200, 200) got `/L [100 692 200 592]` in a `/Rect [150 542 250 642]`, and now gets `/L [150 642 250 542]`
- Fix text fields with a `number` format showing negative numbers without their sign. `negStyle` was passed to `AFNumber_Format` by name, where it takes a number from 0 to 3, so in pdf.js -1234.5 with `negStyle: 'ParensRed'` and `currency: '$'` showed as `$1,234.50` in black instead of `($1,234.50)` in red. An unknown `negStyle` now throws
- Fix text in the standard fonts counting the hyphen twice for a word that ends in a soft hyphen, so a word that fit with its hyphen moved to the next line, and at the start of a paragraph left an empty line above it. The standard fonts already measure the soft hyphen as wide as the hyphen that replaces it at the end of a line
- Fix the last word of a paragraph being drawn below the bottom of its column or page when it wraps onto a line of its own there. It now moves to the next column or page, and is left out when the text has a `height` and no column remains
- Fix attachments named `constructor` or `toString` throwing an error and names such as `__proto__` being omitted from the PDF name tree
- Fix browser builds taking minutes to collect a large document in Chrome and other V8-based runtimes, whether with `toBlob()`, `pipe()`, `on('data')` or async iteration. The browser stream took each chunk off the front of its buffer with `Array#shift()`, which V8 makes linear in the length of a large array, so collecting a whole document was quadratic in its number of chunks. An 800-page document with 40 links per page took 83 seconds to collect after 0.4 seconds of generation, and now takes 0.3 seconds
- Fix the `/CheckSum` of an embedded file being written as a 32-character literal string of hex digits, instead of the 16 raw bytes of the MD5 digest the PDF specification requires, which validators such as veraPDF and pdfcpu reject. It is now written as a hex string of those bytes. Fixes #1531
- Fall back to `FontBBox` top and bottom (`ury` and `lly`) for `ascender` and `descender` when an AFM omits them (`Symbol` and `ZapfDingbats`), instead of defaulting both to `0`, so text draws inside its line box and `currentLineHeight()` matches the font height. Fixes #333
- Fix the `/Count` of an expanded outline item, which only counted its direct children. It now counts every visible descendant, as ISO 32000-1, 12.3.3 requires, so an expanded item with expanded sub-items is no longer under-counted
- Fix `doc.lineAnnotation()` passing the end point as the width and height of the annotation `/Rect`, so the rectangle was too large, or missed the line when it ran up or to the left. The `/Rect` is now the bounding box of the line
- Fix form fields sharing one `AA` option object overwriting each other's format: the keystroke and format actions were written into the caller's object, so every field ended up with the format of the last one
- Fix premature wrapping in embedded fonts and justified text when kerning or other shaping makes the full line fit.
- Fix text wrapping cutting a character above U+FFFF, such as an emoji or U+24256, in half when it splits a word wider than the line or shortens a line for the ellipsis. Both halves were drawn as missing glyphs
- Give tagged link annotations a non-empty `/Contents`, which PDF/UA-1 requires as their alternate description (veraPDF 7.18.5). It is the `alt` of the `Link` structure element, else the linked text for `text({ link })`, else the link's URL or page number. A `Contents` passed to `link()` is kept
- Add a `1.7ext8` value for `pdfVersion`, which encrypts with 256-bit AES and revision 6 of the standard security handler from ISO 32000-2. Revision 6 hashes passwords in at least 64 rounds of AES and SHA-2, where revision 5 (`1.7ext3`) hashes them once with SHA-256. Both values now declare their Adobe extension level in the document catalog
- Keep wrapped text at the new left margin when automatically added pages have mirrored margins. Only move text that started at the previous left margin; preserve other starting positions and the line width. Fixes #1057
- Write each ToUnicode CMap mapping as one hex string without spaces, as in the example in ISO 32000-1, 9.10.3. Viewers based on PDFium before June 2025, such as Chrome 138 and earlier, read only the first character of a spaced string, so copied ligatures such as "fi" and "fl" lost letters. Fixes #1887
- Account for standard-font kerning across word boundaries when wrapping text. This keeps names such as `Jane Walker` on one line at their measured width and prevents premature truncation in table cells. Fixes #1882
- Omit trailing whitespace when drawing completed wrapped lines. This centers visible text and keeps wrapped Arabic text shaped with OpenType features inside the right margin. Measure aligned lines and decorations from the drawn text, and count word spacing once when positioning continued segments. Fixes #1174 and #1422
- Fix the browser build throwing on import where `import.meta.url` is undefined, as in bundles for Cloudflare Workers. It now registers its embedded sRGB ICC profile under a fixed name instead of a URL. Fixes #1873
- Fix PDF/UA documents getting the PDF/A-1 `/CIDSet` in their subsetted fonts, which fails PDF/UA-1 validation (veraPDF 7.21.4.2)
- Speed up text in the standard fonts by looking up kerning pairs without building a string key for each pair of glyphs
- Write numeric form values and defaults as PDF text strings so viewers can display and reset them
- Add an `onPageAdded` document option, a function called with the document each time a page is added, including the automatic first page that a `pageAdded` listener attached after construction would miss. Fixes #1529
- Fix smooth curves (`S`, `T`) in SVG paths reflecting the control point of an arc or of a curve of the other kind. As the SVG spec says, they now start from the current point there. An arc with a zero radius is now drawn as a straight line instead of nothing
- Fix interlaced grayscale and RGB PNGs with a transparent color being drawn scrambled

### [v0.21.0] - 2026-11-19

- Fix gradients whose last stop comes before 1 stretching the stops over the whole gradient. The last color now stays solid from that stop to the end
- Add a `headerRows` table option, which repeats the first rows at the top of each new page. Fixes #1657
- Add a `scaleDown` option to `doc.image()`, which works like `fit` but keeps an image smaller than the rectangle at its own size instead of enlarging it. Fixes #1347
- Fix standard fonts drawing a narrow no-break space as ` /` and a non-breaking hyphen as a double space. They now use the no-break space and the hyphen. Fixes #1071, fixes #1040
- Add `decorationThickness` and `underlineOffset` text options. Fixes #993
- Add `doc.addPageLabel()`, which sets the page labels viewers show, such as roman numerals for a preface or numbering that starts at 49. Fixes #1269
- Add a `start` option to `doc.list()`, so a `numbered` or `lettered` list can carry on counting after other content. Fixes #1350
- Export the predefined page sizes as `PAGE_SIZES`. Fixes #1236
- Fix `doc.text()` adding pages until it runs out of memory when the line width is negative, which happens when `indent` with `indentAllLines` is larger than `width`, or the gaps take up more than the width shared by the `columns`. Such text is now drawn one character per line, as it already was for a line too narrow to hold a character
- Add `flipH` and `flipV` options to `doc.image()`, which mirror an image without embedding it a second time. Fixes #1309
- Fix `wordSpacing` removing consecutive line breaks: `text()` and `boundsOfString()` collapsed every run of whitespace to one space, so `Test\n\nText` was drawn as the single line `Test Text`. Only runs of whitespace within a line are collapsed now. Fixes #1034
- Fix `heightOfString` drawing the measured text into the page when it is called after a `text` call with `continued: true`, because it measured with the line wrapper that call had left behind, which draws its lines. A measurement that passes `continued: true` itself still uses that wrapper and draws as before. Fixes #1284
- Render SVG quadratic curves with equivalent cubic control points, so reversing a path preserves its shape. Fixes #550
- Fix the visual test renderer rejecting its standard-font directory on Windows because its path ends in a backslash.
- Fix the underline, strike-through, link and `goTo` rectangle of text drawn with a `baseline` other than the default sitting an ascent too low, because they were placed from the top of the line while the glyphs had moved up with the baseline. Fixes #994, #1245
- Fix links to a named destination going nowhere in readers that look the name up in sorted order, such as Chrome (PDFium) and qpdf, because name tree keys were sorted by locale with `localeCompare` instead of by their bytes: with destinations named `appendix` and `Chapter1`, `Chapter1` was written second and could not be found. The keys of the `EmbeddedFiles` and `JavaScript` name trees are sorted the same way
- Escape document information in XMP metadata and omit characters XML 1.0 cannot represent, without changing the PDF Info dictionary. Fixes #1817
- Fix `widthOfString()`, line wrapping and text positioning with the `Symbol` and `ZapfDingbats` standard fonts, which measured many characters as 0 wide (for example the `ZapfDingbats` euro sign, the `Symbol` letters and most of the `ZapfDingbats` ornaments) because the text was looked up in the Roman character table instead of the font's own built-in encoding, and the metrics of nearly all of their glyphs were not included. Fixes #580
- Fix text in a standard font garbling or dropping the characters after a tab, a carriage return or any other character code below `0x10`, which was written into the hex string of the text as a single digit, so the following digits paired up wrongly: a `\r` before a line break showed as `Ð`, and `Tab\there` was read back as `Tab–†W&P`. Fixes #1425, #606
- Reuse the glyph width and kerning tables of a standard font across documents instead of building them again for every document that uses it, which made a short document using two standard fonts more than twice as slow to create
- Fix `doc.table()` parsing a font passed as binary data (e.g. registered with `registerFont(name, uint8Array)`) again for every cell, when it restores the font after measuring and drawing the cell, which made tables with such fonts slower. A font loaded from the same `Uint8Array` is now reused without parsing it again
- Add `lineBreak: 'whitespace'` to `doc.text()`, which breaks a line only at whitespace, a soft hyphen or a zero-width space. The Unicode line breaking rules the wrapper follows also allow a break after a hyphen or a slash, so `design-system` or `https://github.com/foliojs/pdfkit` could be cut at a line end, and a text extractor that joins the lines, such as a résumé parser, reads two words
- Add an `objectStreams` option, which packs the objects that are not streams into compressed object streams and writes a cross-reference stream instead of the xref table, making documents with many such objects, e.g. tagged ones, much smaller. It requires a `pdfVersion` of `1.5` or higher, and cannot be used with encryption or PDF/A-1. Fixes #1810
- Fix wrapped text with `align: 'center'` sitting left of the middle of the line when `characterSpacing` or `wordSpacing` is set, and with `align: 'right'` running past the right edge by the `wordSpacing` of each gap between words
- Fix `boundsOfString()` with `lineBreak: false` leaving out `wordSpacing`, so its width now matches the rendered text and its underline
- Fix the underline, strike, link and goTo of wrapped text, and `boundsOfString()` with a `width`, counting `characterSpacing` and `wordSpacing` twice, so they no longer run past the text and match the same text drawn with `lineBreak: false`
- Fix the Node build throwing once a bundler inlines it into an application bundle, `Cannot find module '#standard-fonts/Helvetica'` on the first document from an ESM bundle and `Invalid URL` while importing a CommonJS one, because the standard font metrics and the PDF/A ICC profile were resolved relative to pdfkit's own package directory at import time. Both are now resolved on first use, a standard font that cannot be loaded names itself and the fix in its error, and `registerStdFonts` is exported from the Node build as it already was from the browser build, so a bundle can register the fonts it uses from `pdfkit/standard-fonts/<Name>`. The Node build now requires the standard fonts by a path relative to the built file, which replaces the `#standard-fonts/*` import mapping and lets an ESM bundle load them from a copy of `js/standard-fonts` next to it. Fixes #1801
- Fix `doc.list()` drawing the label of a `numbered` or `lettered` item with the line wrapper's own options object, which threw `unsupported number: NaN` for `align` `center` and `right`, applied a word spacing derived from the previous line to the label for `align` `justify`, and sized the underline, strike, link and goTo of every label after the first from the previous item's text
- Add a `hidden` option to form annotation methods, for a field that should start hidden (e.g. one an interactive action reveals later) instead of the usual default of visible and printable
- Fix annotations placed under `doc.rotate()` marking the wrong area, because `_convertRect` derived each corner's y from the already transformed x and mapped only two of the four corners, so the rectangle a viewer makes interactive did not follow the rotated content. Fixes #1153
- Add `onClick`, `onMouseDown`, `onMouseEnter`, `onMouseExit`, `onFocus` and `onBlur` options to form annotation methods, for the JavaScript a field runs on each of those events. Each accepts a string or a plain function, whose source text is written into the action
- Add an `embedFonts` option to `initForm`, embedding a complete, character-addressable copy of each custom font used in a form field. Viewers that regenerate a field's appearance from its value, such as Adobe Acrobat/Reader, need one to resolve field text; without it they fall back to a substitute font. It adds roughly the size of the font file per font, so it is off by default. Fixes #1096
- Add `alternateName` and `structParent` options to form annotations so tagged form widgets can have an accessible name and belong to a `Form` structure element. Retain the annotation's page when its structure is finalized after a page change. Honor an explicit `fontSize` when the field uses the default form font. Fixes #1803

### [v0.20.2] - 2026-08-29

- Fix bundlers and file tracers packing the ESM copies of the standard font metrics instead of the CommonJS ones the Node build actually loads, which left `Cannot find module` errors for every standard font at runtime, by resolving the internal `#standard-fonts/*` mapping to a single file under all conditions
- Fix `doc.file()` throwing when the same in-memory attachment is embedded twice under one name, because the creation and modified dates the deduplication check compares are absent for sources that are not read from disk
- Fix `doc.text()` throwing `unsupported number: NaN` when `lineBreak: false` is combined with `underline`, `strike`, `link` or `goTo`, because the rendered width was computed from the line wrapper's measurements, which are never produced when wrapping is disabled

### [v0.20.1] - 2026-08-23

- Add a Node ESM build so `import 'pdfkit'` in Node resolves to the Node build (real file system, native zlib, Node streams, self-registering standard fonts) instead of the browser bundle

### [v0.20.0] - 2026-08-23

- [BREAKING CHANGE] Remove the virtual file system (`pdfkit/virtual-fs`). Browser builds no longer depend on `fs`: use `registerFile` to register `Uint8Array` data under a path, pass a `Uint8Array` or `ArrayBuffer` directly to `registerFont`, `image` and `file`, or pass a data URL directly to `image` and `file`
- Add `registerFile(path, data, options)` to globally register in-memory files in Node and browsers, with optional `birthtime` and `ctime` metadata. Passing `undefined` as data unregisters the path
- [BREAKING CHANGE] Export `PDFDocument`, `LineWrapper` and `registerFile` as named exports from the main Node and browser entry points while preserving the default `PDFDocument` export
- Add experimental `toBlob(document)` and `toBytes(document)` output helpers under `pdfkit/output`
- Accept already-parsed fontkit `Font` instances in `doc.font()` and `registerFont`
- Load the PDF/A ICC profile from disk only when needed in Node, while continuing to bundle it in browser builds
- Add tools to convert raw AFM standard-font definitions into parsed or compact runtime JavaScript modules
- [BREAKING CHANGE] Use generated standard-font data instead of parsing raw AFM definitions at runtime. Node loads font metrics lazily; browser applications must import each font they use from `pdfkit/standard-fonts/*` and register it with `registerStdFonts()`
- [BREAKING CHANGE] Restrict AcroForm options to documented mappings and explicit escape hatches.
- [BREAKING CHANGE] Stop automatically uppercasing annotation option keys.
- [BREAKING CHANGE] Throw from `addNamedEmbeddedFile` when no ref is given, instead of writing an unparseable `undefined` token into the `/EmbeddedFiles` name tree
- Do not mutate options passed to `doc.annotate()` and its convenience methods (link, note, strike, lineAnnotation, rectAnnotation, ellipseAnnotation, textAnnotation, fileAnnotation)
- Persist font options when adding a new page. Fixes #1739
- Use `Uint8Array` instead of Node's `Buffer` internally
- Fix `date` text field formatting emitting invalid JavaScript, so the format was never applied. Fixes #1546
- Fix `indentAllLines` applying the indent again on every paragraph and every page break, and keep it applied across continued text. Fixes #1606
- Fix a hole in a sparse array being skipped entirely, which shifted every later entry down one
- Encrypt strings inside name trees. Fixes #1513

### [v0.19.1] - 2026-06-10

- Fix RGB JPEG embedded as DeviceGray (0.19.0 regression) (#1734)

### [v0.19.0] - 2026-06-07

- Bump node version requirement to 20+
- Bump minimum supported browsers to Firefox 115, iOS/Safari 16
- Fix text with input x as null
- Add opacity option to `doc.image()` to control image transparency
- Fix corrupted PDF when mixing standard and embedded fonts that share postscript name
- Fix PDF/UA compliance issues in kitchen-sink-accessible example
- Add bbox and placement options to PDFStructureElement for PDF/UA compliance
- Extend `roundedRect` with `borderRadius` as number for all corners or per-corner array (CSS order)
- Fix accessibility: scope in TH element
- Fix PDF Name escaping for spot colors with spaces ([#1644](https://github.com/foliojs/pdfkit/issues/1644))

### [v0.18.0] - 2026-03-14

- Fix garbled text copying in Chrome/Edge for PDFs with >256 unique characters (#1659)
- Fix Link accessibility issues
- Fix Table Accessibility Issue: Operator CS/cs not allowed in this current state
- Fix Interlaced PNG with indexed transparency rendered incorrectly
- Fix SVG path parser incorrectly handle arc flags without separators
- Add pageLayout option to control how pages are displayed in PDF viewers
- Preserve existing PageMode instead of overwriting when adding outlines
- Add userUnit option for custom page units (PDF 1.6)
- Support outlines that jump to specific page positions with custom zoom level
- Add robust handling of null byte padding in JPEG images
- Replace outdated jpeg-exif with minimal implementation
- Replace outdated crypto-js with maintained small alternatives
- Fix issue with indentation with `indentAllLines: true` when a new page is created

### [v0.17.2] - 2025-08-30

- Fix rendering lists that spans across pages

### [v0.17.1] - 2025-05-02

- Fix null values in table cells rendering as `[object Object]`
- Fix further LineWrapper precision issues
- Optmize standard font handling. Less code, less memory usage

### [v0.17.0] - 2025-04-12

- Fix precision rounding issues in LineWrapper
- Fix fonts without a postscriptName
- Add support for dynamic sizing
- Add support for rotatable text
- Fix page cascade options when text overflows
- Add table generation
- Fix y position when using `image()` without x and y coordinates
- Improve Prettier configuration

### [v0.16.0] - 2024-12-29

- Update fontkit to 2.0
- Update linebreak to 1.1
- Add support for spot colors
- Add support to scale text horizontally
- Add an option to keep the indentation after a new line starts and allow to indent a whole paragraph/text element
- Add `Name` property for set custom icon for `note()`
- Fix sets tab order to "Structure" when a document is tagged
- Fix font cache collision for fonts with missing postscript name or bad TTF metadata or identical metadata for different fonts
- Fix for embedding fonts into PDF (font name must not contain spaces)
- Fix measuring text when OpenType features are passed in to .text()

### [v0.15.2] - 2024-12-15

- Fix index not counting when rendering ordered lists (#1517)
- Fix PDF/A3 compliance of attachments
- Fix CIDSet generation only for PDF/A1 subset
- Fix missing acroform font dictionary
- Fix modify time comparison check equality embedded files

### [v0.15.1] - 2024-10-30

- Fix browserify transform sRGB_IEC61966_2_1.icc file
- Fix time comparison check equality embedded files

### [v0.15.0] - 2024-03-23

- Add subset for PDF/UA
- Fix for line breaks in list items (#1486)
- Fix for soft hyphen not being replaced by visible hyphen if necessary (#457)
- Optimize output files by ignoring identity transforms
- Fix for Acroforms - setting an option to false will still apply the flag (#1495)
- Fix for text extraction in PDFium-based viewers due to invalid ToUnicodeMap (#1498)
- Remove deprecated `write` method
- Drop support for Node.js < 18 and for browsers released before 2020

### [v0.14.0] - 2023-11-09

- Add support for PDF/A-1b, PDF/A-1a, PDF/A-2b, PDF/A-2a, PDF/A-3b, PDF/A-3a
- Update crypto-js to v4.2.0 (properly fix security issue)

- Add support for EXIF orientation on JPEG images (#626 and #1353)

### [v0.13.0] - 2021-10-24

- Add tiling pattern support

### [v0.12.3] - 2021-08-01

- Remove examples from published package

### [v0.12.2] - 2021-08-01

- Fix for PDF accessibility check. (#1265)
- Allow applying 'underline' and 'strike' text styling together on a text
- Allow to specify the AcroForm text fontSize
- Update crypto-js to v4.0 (properly fix security issue)

### [v0.12.1] - 2021-04-10

- Update crypto-js to v3.3 (fix security issue)
- Update fontkit to 1.8.1

### [v0.12.0] - 2021-04-04

- Add support for Embedded Files and File Attachment Annotations
- Accessibility support
- Replace integration tests by visual regression tests
- Fix access permissions in PDF version 1.7ext3
- Fix Buffer() is deprecation warning
- Add `forms.md` to generate documentation files
- Fix "@" in FontName

### [v0.11.0] - 2019-12-03

- Fix infinite loop when an individual character is bigger than the width of the text.
- Fix infinite loop when text is positioned after page right margin
- Allow links in continued text to be stopped by setting link to null
- Add support to interlaced PNG files
- Do not emit \_interopDefault helper in commonjs build
- Fix gradient with multiple stops (#1045)
- Set link annotation flag to print by default
- Add support for AcroForms
- Drop support for (uncommon) cid less fonts on standalone build (reduces bundle size)

### [v0.10.0] - 2019-06-06

- Fix links to pages within the document
- Add support for named destinations
- Throw errors when `dash(...)` is passed invalid lengths
- Remove PDFDocument#output method
- Add standalone build (js/pdfkit.standalone.js)

### [v0.9.1] - 2019-04-30

- Fix setting printing permission
- Fix corruption of string objects in browser
- Add option to set default font
- Remove call to fontkit.openSync
- Add standalone virtual file system implementation
- Add option (fontLayoutCache) to disable font layout cache

### [v0.9.0] - 2019-01-28

- Convert to code base from coffescript to ES6+
- Fix loading grayscale / transparent PNG files
- Reduce number of calls to async functions
- Implement encryption / access control
