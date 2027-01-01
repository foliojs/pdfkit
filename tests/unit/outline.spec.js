import PDFDocument from '../../lib/document';

describe('PDFOutline', () => {
  describe('PageMode', () => {
    test('sets PageMode to UseOutlines when not already set', () => {
      const doc = new PDFDocument();

      doc.outline.addItem('Test');
      doc.end();

      expect(doc._root.data.PageMode).toBe('UseOutlines');
    });

    test('preserves existing PageMode when already set', () => {
      const doc = new PDFDocument();
      doc._root.data.PageMode = 'FullScreen';

      doc.outline.addItem('Test');
      doc.end();

      expect(doc._root.data.PageMode).toBe('FullScreen');
    });
  });

  describe('addItem', () => {
    test('creates outline item for current page by default', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      // Add first page content
      doc.text('Page 1');

      // Add outline item (should point to page 1)
      const item = outline.addItem('Chapter 1');

      expect(item.outlineData.Dest[0]).toBe(doc.page.dictionary);
    });

    test('creates outline item for specific page when pageNumber is provided', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      // Create multiple pages
      doc.text('Page 1');
      doc.addPage();
      doc.text('Page 2');
      doc.addPage();
      doc.text('Page 3');

      // Add outline item pointing to page 1 (index 0)
      const item1 = outline.addItem('Chapter 1', { pageNumber: 0 });
      // Add outline item pointing to page 2 (index 1)
      const item2 = outline.addItem('Chapter 2', { pageNumber: 1 });

      // Get page references
      const pages = doc._root.data.Pages.data.Kids;

      expect(item1.outlineData.Dest[0]).toBe(pages[0]);
      expect(item2.outlineData.Dest[0]).toBe(pages[1]);
    });

    test('falls back to current page when pageNumber is null', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      doc.text('Page 1');
      doc.addPage();
      doc.text('Page 2');

      // pageNumber: null should use current page (page 2)
      const item = outline.addItem('Current Page', { pageNumber: null });

      expect(item.outlineData.Dest[0]).toBe(doc.page.dictionary);
    });

    test('supports nested outline items with page numbers', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      doc.text('Page 1');
      doc.addPage();
      doc.text('Page 2');
      doc.addPage();
      doc.text('Page 3');

      const pages = doc._root.data.Pages.data.Kids;

      // Create parent pointing to page 1
      const parent = outline.addItem('Part 1', { pageNumber: 0 });
      // Create child pointing to page 2
      const child = parent.addItem('Chapter 1', { pageNumber: 1 });

      expect(parent.outlineData.Dest[0]).toBe(pages[0]);
      expect(child.outlineData.Dest[0]).toBe(pages[1]);
    });
  });

  describe('destination type', () => {
    test('uses Fit destination by default', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      doc.text('Page 1');
      const item = outline.addItem('Chapter 1');

      expect(item.outlineData.Dest[1]).toBe('Fit');
    });

    test('uses XYZ destination with position and zoom options', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      doc.text('Page 1');
      const item = outline.addItem('Chapter 1', {
        fit: false,
        top: 100,
        left: 50,
        zoom: 1.5,
      });

      expect(item.outlineData.Dest[1]).toBe('XYZ');
      // XYZ format: [page, 'XYZ', left, top, zoom]
      expect(item.outlineData.Dest[4]).toBe(1.5); // zoom
    });

    test('uses Fit destination when fit option is true', () => {
      const doc = new PDFDocument();
      const outline = doc.outline;

      doc.text('Page 1');
      const item = outline.addItem('Chapter 1', {
        fit: true,
        top: 100, // should be ignored when fit is true
      });

      expect(item.outlineData.Dest[1]).toBe('Fit');
      expect(item.outlineData.Dest.length).toBe(2);
    });

    test('calculates XYZ coordinates correctly', () => {
      const doc = new PDFDocument({ size: [612, 792] }); // Letter size
      const outline = doc.outline;

      doc.text('Page 1');
      const item = outline.addItem('Chapter 1', {
        fit: false,
        top: 100,
        left: 50,
        zoom: 0,
      });

      // XYZ format: [page, 'XYZ', left, top, zoom]
      // left = options.left = 50
      // top = pageHeight - options.top = 792 - 100 = 692
      expect(item.outlineData.Dest[2]).toBe(50); // left
      expect(item.outlineData.Dest[3]).toBe(692); // top
      expect(item.outlineData.Dest[4]).toBe(0); // zoom
    });

    test('goes to the top-left corner when top and left are 0', () => {
      const doc = new PDFDocument({ size: [612, 792] });

      const item = doc.outline.addItem('Chapter 1', {
        fit: false,
        top: 0,
        left: 0,
        zoom: 1.5,
      });

      expect(item.outlineData.Dest.slice(1)).toEqual(['XYZ', 0, 792, 1.5]);
    });

    test('defaults top, left and zoom to 0 for XYZ destination', () => {
      const doc = new PDFDocument({ size: [612, 792] });

      const item = doc.outline.addItem('Chapter 1', { fit: false });

      expect(item.outlineData.Dest.slice(1)).toEqual(['XYZ', 0, 792, 0]);
    });

    test.each([
      ['expanded', { expanded: true }],
      ['pageNumber', { pageNumber: 0 }],
      ['top without fit', { top: 100 }],
      ['fit undefined', { fit: undefined }],
      ['fit null', { fit: null }],
    ])('uses Fit destination when options only set %s', (_, options) => {
      const doc = new PDFDocument();

      const item = doc.outline.addItem('Chapter 1', options);

      expect(item.outlineData.Dest.slice(1)).toEqual(['Fit']);
    });
  });

  describe('Count', () => {
    test('counts the visible descendants of an expanded item at all levels', () => {
      const doc = new PDFDocument();

      const parent = doc.outline.addItem('Parent', { expanded: true });
      const open = parent.addItem('Open', { expanded: true });
      open.addItem('Open child 1');
      open.addItem('Open child 2');
      const closed = parent.addItem('Closed');
      closed.addItem('Hidden child');
      doc.end();

      // Open, Open child 1, Open child 2, Closed
      expect(parent.outlineData.Count).toBe(4);
      expect(open.outlineData.Count).toBe(2);
      // closed: minus the descendants that would be visible if it were opened
      expect(closed.outlineData.Count).toBe(-1);
      // the outline dictionary: Parent and its 4 visible descendants
      expect(doc.outline.outlineData.Count).toBe(5);
    });

    test('writes no Count to the outline dictionary when no item is open', () => {
      const doc = new PDFDocument();

      const closed = doc.outline.addItem('Closed');
      closed.addItem('Hidden child');
      doc.outline.addItem('Leaf');
      doc.end();

      expect(closed.outlineData.Count).toBe(-1);
      expect(doc.outline.outlineData.Count).toBeUndefined();
    });

    test('writes no Count to the outline dictionary when the open item is hidden', () => {
      const doc = new PDFDocument();

      const closed = doc.outline.addItem('Closed');
      const open = closed.addItem('Open', { expanded: true });
      open.addItem('Hidden child');
      doc.end();

      expect(closed.outlineData.Count).toBe(-2);
      expect(open.outlineData.Count).toBe(1);
      expect(doc.outline.outlineData.Count).toBeUndefined();
    });
  });
});
