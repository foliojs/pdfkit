/**
 * @import PDFDocument from '../../lib/document';
 */

/**
 * @typedef {object} TextStream
 * @property {string} text
 * @property {string} font
 * @property {number} fontSize
 * @property {number} x
 * @property {number} y
 *
 * @typedef {string | Buffer} PDFDataItem
 * @typedef {Array<PDFDataItem>} PDFData
 *
 * @typedef {object} PDFDataObject
 * @property {PDFDataItem[]} items
 */

/**
 * @param {PDFDocument} doc
 * @return {PDFData}
 */
function logData(doc) {
  const loggedData = [];
  const originalMethod = doc._write;
  doc._write = function (data) {
    loggedData.push(data instanceof Uint8Array ? Buffer.from(data) : data);
    originalMethod.call(this, data);
  };
  return loggedData;
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
}

function joinTokens(...args) {
  let a = args.map((i) => escapeRegExp(i));
  let r = new RegExp('^' + a.join('\\s*') + '$');
  return r;
}

/**
 * @description
 * Returns an array of objects from the PDF data. Object items are surrounded by /\d 0 obj/ and 'endobj'.
 * @param {PDFData} data
 * @return {Array<PDFDataObject>}
 */
function getObjects(data) {
  const objects = [];
  let currentObject = null;
  for (const item of data) {
    if (item instanceof Buffer) {
      if (currentObject) {
        currentObject.items.push(item);
      }
    } else if (typeof item === 'string') {
      if (/^\d+\s0\sobj/.test(item)) {
        currentObject = { items: [] };
        objects.push(currentObject);
      } else if (item === 'endobj') {
        currentObject = null;
      } else if (currentObject) {
        currentObject.items.push(item);
      }
    }
  }
  return objects;
}

/**
 * Parse all text objects (multiple TJ) in a decoded stream.
 * @param {string} decodedStream
 * @return {TextStream[]}
 */
function parseTextStreams(decodedStream) {
  const tjRegex = /\[([^\]]+)\]\s+TJ/g;
  const fontRegex = /\/([A-Za-z0-9]+)\s+(\d+(?:\.\d+)?)\s+Tf/g;
  const tmRegex =
    /([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+Tm/g;
  const cmRegex =
    /([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+cm/g;
  /** @type {TextStream[]} */
  const results = [];
  let tjMatch;

  while ((tjMatch = tjRegex.exec(decodedStream)) !== null) {
    const tjIndex = tjMatch.index;
    let fMatch;
    let lastFontName;
    let lastFontSize;
    fontRegex.lastIndex = 0;
    while (
      (fMatch = fontRegex.exec(decodedStream)) !== null &&
      fMatch.index < tjIndex
    ) {
      lastFontName = fMatch[1];
      lastFontSize = parseFloat(fMatch[2]);
    }
    if (!lastFontName || !lastFontSize) continue;

    // Find the nearest preceding text matrix (Tm) and current transformation (cm)
    let tmMatch;
    let lastTm = undefined;
    tmRegex.lastIndex = 0;
    while (
      (tmMatch = tmRegex.exec(decodedStream)) !== null &&
      tmMatch.index < tjIndex
    ) {
      lastTm = tmMatch;
    }
    // Default to origin if no Tm found
    let tx = 0;
    let ty = 0;
    if (lastTm) {
      tx = parseFloat(lastTm[5]);
      ty = parseFloat(lastTm[6]);
    }

    // Find the nearest preceding cm (CTM)
    let cmMatch;
    let lastCm = undefined;
    cmRegex.lastIndex = 0;
    while (
      (cmMatch = cmRegex.exec(decodedStream)) !== null &&
      cmMatch.index < tjIndex
    ) {
      lastCm = cmMatch;
    }
    // Apply transform: [a b c d e f] to point (tx, ty)
    let x = tx;
    let y = ty;
    if (lastCm) {
      const a = parseFloat(lastCm[1]);
      const b = parseFloat(lastCm[2]);
      const c = parseFloat(lastCm[3]);
      const d = parseFloat(lastCm[4]);
      const e = parseFloat(lastCm[5]);
      const f = parseFloat(lastCm[6]);
      x = a * tx + c * ty + e;
      y = b * tx + d * ty + f;
    }

    const arrayContent = tjMatch[1];
    let text = '';
    const hexMatches = [...arrayContent.matchAll(/<([0-9a-fA-F]+)>/g)];
    for (const m of hexMatches) {
      const hex = m[1];
      for (let i = 0; i < hex.length; i += 2) {
        // this is a simplified version
        // the correct way is to retrieve the encoding from /Resources /Font dictionary and decode using it
        // https://stackoverflow.com/a/29468049/5724645
        const code = parseInt(hex.substring(i, i + 2), 16);
        let char = String.fromCharCode(code);
        if (code === 0x0a) char = '\n';
        else if (code === 0x0d) char = '\r';
        else if (code === 0x85) char = '...';
        text += char;
      }
    }
    results.push({ text, font: lastFontName, fontSize: lastFontSize, x, y });
  }

  return results;
}

/**
 * Collect all PDF output from a document into a single binary string.
 * @param {PDFDocument} doc
 * @return {string}
 */
function collectPdf(doc) {
  const data = logData(doc);
  doc.end();
  return data.map((d) => d.toString('binary')).join('');
}

/**
 * End the document and resolve with every byte it wrote, including the header
 * that logData and collectPdf miss as it is written in the constructor.
 * @param {PDFDocument} doc
 * @return {Promise<Buffer>}
 */
function renderPdf(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

/**
 * Return object ids that are referenced but never defined in a PDF string.
 * An empty result means no dangling references.
 * @param {string} pdf
 * @return {string[]}
 */
function missingObjects(pdf) {
  const defined = [...pdf.matchAll(/(\d+) 0 obj/g)].map((m) => m[1]);
  const refs = [...new Set([...pdf.matchAll(/(\d+) 0 R/g)].map((m) => m[1]))];
  return refs.filter((r) => !defined.includes(r));
}

export {
  logData,
  joinTokens,
  parseTextStreams,
  getObjects,
  collectPdf,
  renderPdf,
  missingObjects,
};
