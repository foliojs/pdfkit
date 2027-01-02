/*
PDFReference - represents a reference to another object in the PDF object heirarchy
By Devon Govett
*/

import zlib from '#zlib';
import PDFAbstractReference from './abstract_reference';
import PDFObject from './object';
import { concat, fromBinaryString } from './binary';

class PDFReference extends PDFAbstractReference {
  constructor(document, id, data = {}) {
    super();
    this.document = document;
    this.id = id;
    this.data = data;
    this.gen = 0;
    this.compress = this.document.compress && !this.data.Filter;
    this.uncompressedLength = 0;
    this.buffer = [];
    this.finalized = false;
  }

  write(chunk) {
    if (!(chunk instanceof Uint8Array)) {
      chunk = fromBinaryString(chunk + '\n');
    }

    this.uncompressedLength += chunk.length;
    if (this.data.Length == null) {
      this.data.Length = 0;
    }
    this.buffer.push(chunk);
    this.data.Length += chunk.length;
    if (this.compress) {
      this.data.Filter = 'FlateDecode';
    }
  }

  end(chunk) {
    if (this.finalized) {
      return;
    }
    if (chunk != null) {
      this.write(chunk);
    }
    this.finalize();
  }

  finalize() {
    if (this.finalized) {
      return;
    }
    const hasStream = this.buffer.length > 0;
    const objectStreams = this.document._objectStreams;
    if (objectStreams && !hasStream) {
      // written later as part of an object stream
      objectStreams.add(this);
      this.finalized = true;
      this.document._refEnd(this);
      return;
    }

    this.offset = this.document._offset;

    const encryptFn = this.document._security
      ? this.document._security.getEncryptFn(this.id, this.gen)
      : null;

    if (hasStream) {
      this.buffer = concat(this.buffer);
      if (this.compress) {
        this.buffer = zlib.deflateSync(this.buffer);
      }

      if (encryptFn) {
        this.buffer = encryptFn(this.buffer);
      }

      this.data.Length = this.buffer.length;
    }

    this.document._write(`${this.id} ${this.gen} obj`);
    this.document._write(PDFObject.convert(this.data, encryptFn));

    if (hasStream) {
      this.document._write('stream');
      if (this.buffer.length) {
        this.document._write(this.buffer);
      }

      this.buffer = []; // free up memory
      this.document._write('\nendstream');
    }

    this.document._write('endobj');
    this.finalized = true;
    this.document._refEnd(this);
  }
  toString() {
    return `${this.id} ${this.gen} R`;
  }
}

export default PDFReference;
