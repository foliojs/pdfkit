// Preserve explicit line breaks when collapsing whitespace for word spacing.
export function normalizeText(text, options) {
  return options.wordSpacing ? text.replace(/[^\S\n]{2,}|\t/g, ' ') : text;
}

export function isWordSeparator(code) {
  return code === 0x20 || code === 0xa0 || code === 0x202f || code === 0x09;
}

// Glyph positions are in thousandths of an em. Width and lineWidth are in
// page points. The font run is read-only and may be shared by other layouts.
export function layoutLine(
  document,
  text,
  options,
  justifyWidth,
  run = document._font.layout(text, options.features),
) {
  const positions = run.positions;
  const scale = document._fontSize / 1000;
  const horizontal = (options.horizontalScaling || 100) / 100;
  const characterSpacing = options.characterSpacing || 0;
  let wordSpacing = options.wordSpacing || 0;
  const gaps = run.spaceIndices.length;
  let width =
    (run.advanceWidth * scale +
      characterSpacing * Math.max(0, positions.length - 1) +
      wordSpacing * gaps) *
    horizontal;

  if (gaps && justifyWidth > width) {
    wordSpacing += (justifyWidth - width) / (horizontal * gaps);
    width = justifyWidth;
  }

  if (!wordSpacing || !gaps) return { text, run, positions, width };
  const spaced = positions.slice();
  for (const i of run.spaceIndices) {
    const pos = spaced[i];
    spaced[i] = { ...pos, xAdvance: pos.xAdvance + wordSpacing / scale };
  }
  return { text, run, positions: spaced, width };
}
