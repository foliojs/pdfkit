import PDFMetadata from '../metadata';

function escapeXML(value) {
  return (
    String(value)
      // XML 1.0 cannot represent these characters, even as character references.
      .replace(
        // eslint-disable-next-line no-control-regex
        /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
        '',
      )
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      .replace(/\r/g, '&#xD;')
  );
}

// An XMP Date (XMP Specification Part 1, 8.2.1.2) in UTC to the second, the
// same instant that a Date is written as in the document information dictionary
function formatXMPDate(date) {
  return date.toISOString().split('.')[0] + 'Z';
}

export default {
  initMetadata() {
    this.metadata = new PDFMetadata();
  },

  appendXML(xml, newline = true) {
    this.metadata.append(xml, newline);
  },

  _addInfo() {
    // PDF/A-1 requires ModDate and xmp:ModifyDate to be equivalent (ISO
    // 19005-1, 6.7.3). Only a valid Date is mirrored. Any other value, such
    // as a string, is left out of the XMP rather than parsed.
    const { ModDate } = this.info;
    const modifyDateXML =
      ModDate instanceof Date && !Number.isNaN(ModDate.getTime())
        ? `
            <xmp:ModifyDate>${formatXMPDate(ModDate)}</xmp:ModifyDate>`
        : '';

    this.appendXML(`
        <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
            <xmp:CreateDate>${formatXMPDate(this.info.CreationDate)}</xmp:CreateDate>${modifyDateXML}
            <xmp:CreatorTool>${escapeXML(this.info.Creator)}</xmp:CreatorTool>
        </rdf:Description>
        `);

    // PDF/A-1 also requires Title, Author, Subject and Keywords to be
    // equivalent to their XMP properties (ISO 19005-1, 6.7.3), so each one in
    // the document information dictionary is mirrored, even an empty string.
    if (
      this.info.Title != null ||
      this.info.Author != null ||
      this.info.Subject != null
    ) {
      this.appendXML(`
            <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
            `);

      if (this.info.Title != null) {
        this.appendXML(`
                <dc:title>
                    <rdf:Alt>
                        <rdf:li xml:lang="x-default">${escapeXML(this.info.Title)}</rdf:li>
                    </rdf:Alt>
                </dc:title>
                `);
      }

      if (this.info.Author != null) {
        this.appendXML(`
                <dc:creator>
                    <rdf:Seq>
                        <rdf:li>${escapeXML(this.info.Author)}</rdf:li>
                    </rdf:Seq>
                </dc:creator>
                `);
      }

      if (this.info.Subject != null) {
        this.appendXML(`
                <dc:description>
                    <rdf:Alt>
                        <rdf:li xml:lang="x-default">${escapeXML(this.info.Subject)}</rdf:li>
                    </rdf:Alt>
                </dc:description>
                `);
      }

      this.appendXML(`
            </rdf:Description>
            `);
    }

    this.appendXML(
      `
        <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
            <pdf:Producer>${escapeXML(this.info.Producer)}</pdf:Producer>`,
      false,
    );

    if (this.info.Keywords != null) {
      this.appendXML(
        `
            <pdf:Keywords>${escapeXML(this.info.Keywords)}</pdf:Keywords>`,
        false,
      );
    }

    this.appendXML(`
        </rdf:Description>
        `);
  },

  endMetadata() {
    this._addInfo();

    this.metadata.end();

    /*
        Metadata was introduced in PDF 1.4, so adding it to 1.3 
        will likely only take up more space.
        */
    if (this.version != 1.3) {
      this.metadataRef = this.ref({
        length: this.metadata.getLength(),
        Type: 'Metadata',
        Subtype: 'XML',
      });
      this.metadataRef.compress = false;
      this.metadataRef.write(new TextEncoder().encode(this.metadata.getXML()));
      this.metadataRef.end();
      this._root.data.Metadata = this.metadataRef;
    }
  },
};
