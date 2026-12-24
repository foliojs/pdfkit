import PDFAnnotationReference from '../structure_annotation';

export default {
  annotate(x, y, w, h, options) {
    const { structParent, color, ...annotations } = options;
    annotations.Type = 'Annot';
    annotations.Rect = this._convertRect(x, y, w, h);
    annotations.Border = [0, 0, 0];

    if (
      annotations.Subtype === 'Link' &&
      typeof annotations.F === 'undefined'
    ) {
      annotations.F = 1 << 2; // Print Annotation Flag
    }

    if (annotations.Subtype !== 'Link') {
      if (annotations.C == null) {
        annotations.C = this._normalizeColor(color || [0, 0, 0]);
      }
    }

    if (typeof annotations.Dest === 'string') {
      annotations.Dest = new String(annotations.Dest);
    }

    const ref = this.ref(annotations);
    this.page.annotations.push(ref);

    if (typeof structParent?.add === 'function') {
      const annotRef = new PDFAnnotationReference(ref, this.page.dictionary);
      structParent.add(annotRef);
    }

    ref.end();
    return this;
  },

  note(x, y, w, h, contents, options) {
    const annotationOptions = {
      ...options,
      Subtype: 'Text',
      Contents: new String(contents),
    };
    if (annotationOptions.Name == null) {
      annotationOptions.Name = 'Comment';
    }
    if (annotationOptions.color == null) {
      annotationOptions.color = [243, 223, 92];
    }

    return this.annotate(x, y, w, h, annotationOptions);
  },

  goTo(x, y, w, h, name, options) {
    const annotateOptions = {
      ...options,
      Subtype: 'Link',
      A: this.ref({ S: 'GoTo', D: new String(name) }),
    };
    annotateOptions.A.end();
    return this.annotate(x, y, w, h, annotateOptions);
  },

  link(x, y, w, h, url, options) {
    const annotateOptions = { ...options, Subtype: 'Link' };

    if (typeof url === 'number') {
      // Link to a page in the document (the page must already exist)
      const pages = this._root.data.Pages.data;
      if (url >= 0 && url < pages.Kids.length) {
        annotateOptions.A = this.ref({
          S: 'GoTo',
          D: [pages.Kids[url], 'XYZ', null, null, null],
        });
        annotateOptions.A.end();
      } else {
        throw new Error(`The document has no page ${url}`);
      }
    } else {
      // Link to an external url
      annotateOptions.A = this.ref({
        S: 'URI',
        URI: new String(url),
      });
      annotateOptions.A.end();
    }

    // PDF/UA-1 (ISO 14289-1, 7.18.5) requires a link's alternate description
    // in its Contents, and an empty string is not one. Use the Alt of the
    // Link element, or else describe the link by its target.
    if (annotateOptions.structParent && !annotateOptions.Contents) {
      const alt = annotateOptions.structParent.dictionary?.data?.Alt;
      const target = typeof url === 'number' ? `Page ${url + 1}` : url;
      annotateOptions.Contents = new String(alt || target);
    }

    return this.annotate(x, y, w, h, annotateOptions);
  },

  _markup(x, y, w, h, options) {
    // Normalize the input before mapping the corners into page space.
    if (w < 0) {
      x += w;
      w = -w;
    }
    if (h < 0) {
      y += h;
      h = -h;
    }
    const annotationOptions = {
      ...options,
      QuadPoints: this._convertRect(x, y, w, h, true),
    };
    annotationOptions.Contents = new String(annotationOptions.Contents ?? '');
    return this.annotate(x, y, w, h, annotationOptions);
  },

  highlight(x, y, w, h, options) {
    const annotationOptions = { ...options, Subtype: 'Highlight' };
    if (annotationOptions.color == null) {
      annotationOptions.color = [241, 238, 148];
    }
    return this._markup(x, y, w, h, annotationOptions);
  },

  underline(x, y, w, h, options) {
    const annotationOptions = { ...options, Subtype: 'Underline' };
    return this._markup(x, y, w, h, annotationOptions);
  },

  strike(x, y, w, h, options) {
    const annotationOptions = { ...options, Subtype: 'StrikeOut' };
    return this._markup(x, y, w, h, annotationOptions);
  },

  lineAnnotation(x1, y1, x2, y2, options) {
    // L is in default user space, like Rect, so map both end points through
    // the current transformation matrix
    const [m0, m1, m2, m3, m4, m5] = this._ctm;
    const annotationOptions = { ...options, Subtype: 'Line' };
    annotationOptions.Contents = new String(annotationOptions.Contents ?? '');
    annotationOptions.L = [
      m0 * x1 + m2 * y1 + m4,
      m1 * x1 + m3 * y1 + m5,
      m0 * x2 + m2 * y2 + m4,
      m1 * x2 + m3 * y2 + m5,
    ];
    return this.annotate(
      Math.min(x1, x2),
      Math.min(y1, y2),
      Math.abs(x2 - x1),
      Math.abs(y2 - y1),
      annotationOptions,
    );
  },

  rectAnnotation(x, y, w, h, options) {
    const annotationOptions = { ...options, Subtype: 'Square' };
    annotationOptions.Contents = new String(annotationOptions.Contents ?? '');
    return this.annotate(x, y, w, h, annotationOptions);
  },

  ellipseAnnotation(x, y, w, h, options) {
    const annotationOptions = { ...options, Subtype: 'Circle' };
    annotationOptions.Contents = new String(annotationOptions.Contents ?? '');
    return this.annotate(x, y, w, h, annotationOptions);
  },

  textAnnotation(x, y, w, h, text, options) {
    const { textColor, ...otherOptions } = options ?? {};
    // Use the spot color's CMYK alternate without a named color space in DA.
    const color = this._normalizeColor(textColor, false);
    let appearance = '';
    if (Array.isArray(color) && (color.length === 3 || color.length === 4)) {
      appearance = `${color.join(' ')} ${color.length === 4 ? 'k' : 'rg'}`;
    }
    const annotationOptions = {
      ...otherOptions,
      Subtype: 'FreeText',
      Contents: new String(text),
      DA: new String(appearance),
    };
    return this.annotate(x, y, w, h, annotationOptions);
  },

  fileAnnotation(x, y, w, h, file = {}, options) {
    // create hidden file
    const filespec = this.file(file.src, Object.assign({ hidden: true }, file));

    const annotationOptions = {
      ...options,
      Subtype: 'FileAttachment',
      FS: filespec,
    };

    // add description from filespec unless description (Contents) has already been set
    if (annotationOptions.Contents) {
      annotationOptions.Contents = new String(annotationOptions.Contents);
    } else if (filespec.data.Desc) {
      annotationOptions.Contents = new String(filespec.data.Desc);
    }

    return this.annotate(x, y, w, h, annotationOptions);
  },

  _convertRect(x, y, w, h, asQuadPoints = false) {
    // apply the current transformation matrix to the corner at (x, y) and to
    // the two edge vectors that reach the other three corners from it
    const [m0, m1, m2, m3, m4, m5] = this._ctm;
    const ox = m0 * x + m2 * y + m4;
    const oy = m1 * x + m3 * y + m5;
    const wx = m0 * w;
    const wy = m1 * w;
    const hx = m2 * h;
    const hy = m3 * h;

    // Keep the top and bottom edges in text order. The bounding box below
    // loses their direction under rotation and includes extra area under skew.
    if (asQuadPoints) {
      return [
        ox,
        oy,
        ox + wx,
        oy + wy,
        ox + hx,
        oy + hy,
        ox + wx + hx,
        oy + wy + hy,
      ];
    }

    // ISO 32000-1 12.5.2 defines Rect as an axis aligned rectangle in default
    // user space, so under a rotated or skewed matrix it is the bounding box of
    // all four corners rather than one opposing pair. Each corner is (ox, oy)
    // plus either edge or both, so the low bound adds the negative part of each
    // edge and the high bound the positive part. That also returns the
    // normalized [llx lly urx ury] ISO 32000-1 7.9.5 asks for when the matrix
    // mirrors an axis.
    return [
      ox + (wx < 0 ? wx : 0) + (hx < 0 ? hx : 0),
      oy + (wy < 0 ? wy : 0) + (hy < 0 ? hy : 0),
      ox + (wx > 0 ? wx : 0) + (hx > 0 ? hx : 0),
      oy + (wy > 0 ? wy : 0) + (hy > 0 ? hy : 0),
    ];
  },
};
