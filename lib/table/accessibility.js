import PDFStructureElement from '../structure_element';
import PDFDocument from '../document';

/**
 * Add accessibility to a table
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @private
 */
export function accommodateTable() {
  const structParent = this.opts.structParent;
  if (structParent) {
    this._tableStruct = this.document.struct('Table');
    this._tableStruct.dictionary.data.ID = this._id;
    if (structParent instanceof PDFStructureElement) {
      structParent.add(this._tableStruct);
    } else if (structParent instanceof PDFDocument) {
      structParent.addStructure(this._tableStruct);
    }
    this._headerRowLookup = {};
    this._headerColumnLookup = {};
    this._rowStructs = {};
  }
}

/**
 * Cleanup accessibility on a table
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @private
 */
export function accommodateCleanup() {
  if (this._tableStruct) this._tableStruct.end();
}

/**
 * Create the structure of a row with the cells that start on it
 *
 * A cell is only drawn on the last row it spans, when its height is known, but
 * it belongs to the row it starts on. That row stays open until then.
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @param {NormalizedTableCellStyle[]} row
 * @param {number} rowIndex
 * @private
 */
export function accommodateRow(row, rowIndex) {
  if (!this._tableStruct) return;

  const struct = this.document.struct('TR');
  struct.dictionary.data.ID = new String(`${this._id}-${rowIndex}`);
  this._tableStruct.add(struct);

  // every cell of this row spans down from a row above
  if (row.length === 0) {
    struct.end();
    return;
  }

  const cells = new Map();
  for (const cell of row) {
    const cellStruct = this.document.struct(cell.type, { title: cell.title });
    cellStruct.dictionary.data.ID = cell.id;
    struct.add(cellStruct);
    cells.set(cell.colIndex, cellStruct);
    // The rows it spans are drawn before the cell itself
    if (cell.rowSpan > 1) claimHeaders.call(this, cell);
  }

  this._rowStructs[rowIndex] = { struct, cells };
}

/**
 * Render a row with all its accessibility features
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @param {SizedNormalizedTableCellStyle[]} row
 * @param {Function} renderCell
 * @private
 */
export function accessibleRow(row, renderCell) {
  row.forEach((cell) => {
    const { struct, cells } = this._rowStructs[cell.rowIndex];
    renderCell(cell, cells.get(cell.colIndex));
    cells.delete(cell.colIndex);
    if (cells.size === 0) {
      struct.end();
      delete this._rowStructs[cell.rowIndex];
    }
  });
}

/**
 * Make a header cell known to the cells of the rows and columns it heads
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @param {NormalizedTableCellStyle} cell
 * @private
 */
function claimHeaders(cell) {
  if (cell.type !== 'TH') return;

  if (cell.scope === 'Row' || cell.scope === 'Both') {
    for (let i = 0; i < cell.rowSpan; i++) {
      if (!this._headerRowLookup[cell.rowIndex + i]) {
        this._headerRowLookup[cell.rowIndex + i] = [];
      }
      this._headerRowLookup[cell.rowIndex + i].push(cell.id);
    }
  }
  if (cell.scope === 'Column' || cell.scope === 'Both') {
    for (let i = 0; i < cell.colSpan; i++) {
      if (!this._headerColumnLookup[cell.colIndex + i]) {
        this._headerColumnLookup[cell.colIndex + i] = [];
      }
      this._headerColumnLookup[cell.colIndex + i].push(cell.id);
    }
  }
}

/**
 * Render a cell with all its accessibility features
 *
 * @this PDFTable
 * @memberOf PDFTable
 * @param {SizedNormalizedTableCellStyle} cell
 * @param {PDFStructureElement} cellStruct
 * @param {Function} callback
 * @private
 */
export function accessibleCell(cell, cellStruct, callback) {
  const doc = this.document;

  const padding = cell.padding;
  const border = cell.border;
  const attributes = {
    O: 'Table',
    Width: cell.width,
    Height: cell.height,
    Padding: [padding.top, padding.bottom, padding.left, padding.right],
    RowSpan: cell.rowSpan > 1 ? cell.rowSpan : undefined,
    ColSpan: cell.colSpan > 1 ? cell.colSpan : undefined,
    BorderThickness: [border.top, border.bottom, border.left, border.right],
  };

  // A spanning cell was claimed when its first row was created
  if (cell.rowSpan === 1) claimHeaders.call(this, cell);
  if (
    cell.type === 'TH' &&
    (cell.scope === 'Row' || cell.scope === 'Column' || cell.scope === 'Both')
  ) {
    attributes.Scope = cell.scope;
  }

  // Find any cells which are marked as headers for this cell
  const Headers = new Set(
    [
      ...Array.from(
        { length: cell.colSpan },
        (_, i) => this._headerColumnLookup[cell.colIndex + i],
      ).flat(),
      ...Array.from(
        { length: cell.rowSpan },
        (_, i) => this._headerRowLookup[cell.rowIndex + i],
      ).flat(),
    ].filter(Boolean),
  );
  if (Headers.size) attributes.Headers = Array.from(Headers);

  const normalizeColor = doc._normalizeColor;
  if (cell.backgroundColor != null) {
    attributes.BackgroundColor = normalizeColor(cell.backgroundColor);
  }
  const hasBorder = [border.top, border.bottom, border.left, border.right];
  if (hasBorder.some((x) => x)) {
    const borderColor = cell.borderColor;
    attributes.BorderColor = [
      hasBorder[0] ? normalizeColor(borderColor.top) : null,
      hasBorder[1] ? normalizeColor(borderColor.bottom) : null,
      hasBorder[2] ? normalizeColor(borderColor.left) : null,
      hasBorder[3] ? normalizeColor(borderColor.right) : null,
    ];
  }

  // Remove any undefined attributes
  Object.keys(attributes).forEach(
    (key) => attributes[key] === undefined && delete attributes[key],
  );
  cellStruct.dictionary.data.A = doc.ref(attributes);
  cellStruct.add(callback);
  cellStruct.end();
  cellStruct.dictionary.data.A.end();
}
