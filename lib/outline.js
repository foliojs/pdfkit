const DEFAULT_OPTIONS = {
  top: 0,
  left: 0,
  zoom: 0,
  fit: true, // Default to Fit for backward compatibility
  pageNumber: null,
  expanded: false,
};

function countVisibleDescendants(outline) {
  let count = 0;
  for (const child of outline.children) {
    count += 1;
    if (child.options.expanded) count += countVisibleDescendants(child);
  }
  return count;
}

const hasOpenItem = (outline) =>
  outline.children.some(
    (child) =>
      (child.options.expanded && child.children.length > 0) ||
      hasOpenItem(child),
  );

class PDFOutline {
  constructor(document, parent, title, dest, options = DEFAULT_OPTIONS) {
    this.document = document;
    this.isRoot = parent === null;
    this.options = options;
    this.outlineData = {};

    if (dest !== null) {
      // XYZ takes left and top in default user space (ISO 32000-1, Table
      // 151), where y runs up from the bottom, so only top is converted
      const destHeight = dest.data.MediaBox[3];
      const top = destHeight - (options.top || 0);
      const left = options.left || 0;
      const zoom = options.zoom || 0;
      const fit = options.fit ?? DEFAULT_OPTIONS.fit;

      this.outlineData['Dest'] = fit
        ? [dest, 'Fit']
        : [dest, 'XYZ', left, top, zoom];
    }

    if (parent !== null) {
      this.outlineData['Parent'] = parent;
    }

    if (title !== null) {
      this.outlineData['Title'] = new String(title);
    }

    this.dictionary = this.document.ref(this.outlineData);
    this.children = [];
  }

  addItem(title, options = DEFAULT_OPTIONS) {
    const pages = this.document._root.data.Pages.data.Kids;
    const dest =
      options.pageNumber != null
        ? pages[options.pageNumber]
        : this.document.page.dictionary;

    const result = new PDFOutline(
      this.document,
      this.dictionary,
      title,
      dest,
      options,
    );
    this.children.push(result);

    return result;
  }

  endOutline() {
    if (this.children.length > 0) {
      // ISO 32000-1, Tables 152 and 153: the outline dictionary has a Count
      // once any item is open; an item with children always has one,
      // negative while it is closed
      if (this.isRoot) {
        if (hasOpenItem(this)) {
          this.outlineData.Count = countVisibleDescendants(this);
        }
      } else {
        const count = countVisibleDescendants(this);
        this.outlineData.Count = this.options.expanded ? count : -count;
      }

      const first = this.children[0],
        last = this.children[this.children.length - 1];
      this.outlineData.First = first.dictionary;
      this.outlineData.Last = last.dictionary;

      for (let i = 0, len = this.children.length; i < len; i++) {
        const child = this.children[i];
        if (i > 0) {
          child.outlineData.Prev = this.children[i - 1].dictionary;
        }
        if (i < this.children.length - 1) {
          child.outlineData.Next = this.children[i + 1].dictionary;
        }
        child.endOutline();
      }
    }

    return this.dictionary.end();
  }
}

export default PDFOutline;
