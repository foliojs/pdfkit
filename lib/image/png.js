import zlib from '#zlib';
import PNG from 'png-js';

class PNGImage {
  constructor(data, label) {
    this.label = label;
    this.image = new PNG(data);
    this.width = this.image.width;
    this.height = this.image.height;
    this.imgData = this.image.imgData;
    this.obj = null;
  }

  embed(document) {
    let dataDecoded = false;

    this.document = document;
    if (this.obj) {
      return;
    }

    const { image, height, width } = this;

    const hasAlphaChannel = image.hasAlphaChannel;
    const isInterlaced = image.interlaceMethod === 1;

    const obj = (this.obj = document.ref({
      Type: 'XObject',
      Subtype: 'Image',
      BitsPerComponent: hasAlphaChannel ? 8 : image.bits,
      Width: width,
      Height: height,
      Filter: 'FlateDecode',
    }));

    if (!hasAlphaChannel) {
      const params = document.ref({
        Predictor: isInterlaced ? 1 : 15,
        Colors: image.colors,
        BitsPerComponent: image.bits,
        Columns: width,
      });

      obj.data['DecodeParms'] = params;
      params.end();
    }

    if (image.palette.length === 0) {
      obj.data['ColorSpace'] = image.colorSpace;
    } else {
      // embed the color palette in the PDF as an object stream
      const palette = document.ref();
      palette.end(new Uint8Array(image.palette));

      // build the color space array for the image
      obj.data['ColorSpace'] = [
        'Indexed',
        'DeviceRGB',
        image.palette.length / 3 - 1,
        palette,
      ];
    }

    // For PNG color types 0, 2 and 3, the transparency data is stored in
    // a dedicated PNG chunk.
    if (image.transparency.grayscale != null) {
      // Use Color Key Masking (spec section 4.8.5)
      // An array with N elements, where N is two times the number of color components.
      const val = image.transparency.grayscale;
      obj.data['Mask'] = [val, val];
    } else if (image.transparency.rgb) {
      // Use Color Key Masking (spec section 4.8.5)
      // An array with N elements, where N is two times the number of color components.
      const { rgb } = image.transparency;
      const mask = [];
      for (let x of rgb) {
        mask.push(x, x);
      }

      obj.data['Mask'] = mask;
    } else if (image.transparency.indexed) {
      // Create a transparency SMask for the image based on the data
      // in the PLTE and tRNS sections. See below for details on SMasks.
      this.loadIndexedAlphaChannel();
      dataDecoded = true;
    } else if (hasAlphaChannel) {
      // For PNG color types 4 and 6, the transparency data is stored as a alpha
      // channel mixed in with the main image data. Separate this data out into an
      // SMask object and store it separately in the PDF.
      this.splitAlphaChannel();
      dataDecoded = true;
    }

    // PDF has no interlacing, so store the pixels in order
    if (isInterlaced && !dataDecoded) {
      this.decodeData();
    }

    this.finalize();
  }

  finalize() {
    if (this.alphaChannel) {
      const sMask = this.document.ref({
        Type: 'XObject',
        Subtype: 'Image',
        Height: this.height,
        Width: this.width,
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
        ColorSpace: 'DeviceGray',
        Decode: [0, 1],
      });

      sMask.end(this.alphaChannel);
      this.alphaChannel = null;
      this.obj.data['SMask'] = sMask;
    }

    // add the actual image data
    this.obj.end(this.imgData);

    // free memory
    this.image = null;
    this.imgData = null;
  }

  splitAlphaChannel() {
    const pixels = this.image.decodePixelsSync();

    let a, p;
    const colorCount = this.image.colors;
    const pixelCount = this.width * this.height;
    // Compact the decoded colors in place. Skipping alpha (and low bytes
    // for 16-bit samples) keeps the write position behind the next read.
    const imgData = pixels.subarray(0, pixelCount * colorCount);
    const alphaChannel = new Uint8Array(pixelCount);

    let i = (p = a = 0);
    const len = pixels.length;
    // For 16bit images copy only most significant byte (MSB) - PNG data is always stored in network byte order (MSB first)
    const skipByteCount = this.image.bits === 16 ? 1 : 0;
    while (i < len) {
      for (let colorIndex = 0; colorIndex < colorCount; colorIndex++) {
        imgData[p++] = pixels[i++];
        i += skipByteCount;
      }
      alphaChannel[a++] = pixels[i++];
      i += skipByteCount;
    }

    this.imgData = zlib.deflateSync(imgData);
    this.alphaChannel = zlib.deflateSync(alphaChannel);
  }

  loadIndexedAlphaChannel() {
    const transparency = this.image.transparency.indexed;
    const isInterlaced = this.image.interlaceMethod === 1;
    const pixels = this.image.decodePixelsSync();

    // For 8-bit palettes unpackPaletteIndices returns pixels itself. Preserve
    // the deinterlaced indices before replacing them with alpha values.
    if (isInterlaced) {
      this.imgData = zlib.deflateSync(pixels);
    }

    const indices = this.image.unpackPaletteIndices(pixels);
    for (let i = 0; i < indices.length; i++) {
      indices[i] = transparency[indices[i]] ?? 255;
    }

    this.alphaChannel = zlib.deflateSync(indices);
  }

  decodeData() {
    const pixels = this.image.decodePixelsSync();
    this.imgData = zlib.deflateSync(pixels);
  }
}

export default PNGImage;
