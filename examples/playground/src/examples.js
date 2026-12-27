import { example } from './example.js';
import fish from '../../images/fish.png?url';
import bee from '../../../tests/images/bee.png?url';
import photo from '../../images/test.jpeg?url';

// Keep the full runnable script visible in the editor for every example.
function script(body, options = '') {
  return `const doc = new PDFDocument(${options});
const output = toBlob(doc);

${body}

doc.end();
return await output;`;
}

export const examples = [
  { id: 'overview', title: 'Overview', source: example },
  {
    id: 'hello',
    title: 'Hello World',
    source: script(`// Coordinates are measured in points from the top left.
doc.fontSize(32).text('Hello, world!', 72, 100);

// Omit coordinates to continue below the previous line.
doc.moveDown().fontSize(14).text('My first PDF with PDFKit.');`),
  },
  {
    id: 'text',
    title: 'Text Styling',
    source: script(`doc.font('Helvetica-Bold').fontSize(26).fillColor('#183153')
  .text('A guide to typography').moveDown();

doc.font('Times-Roman').fontSize(16).fillColor('#333333')
  .text('A serif font works well for longer passages.').moveDown();

// Keep differently styled words on the same line.
doc.font('Helvetica').fontSize(13)
  .text('Use ', { continued: true })
  .font('Helvetica-Bold').fillColor('#00766c')
  .text('color and weight', { continued: true })
  .font('Helvetica').fillColor('#333333')
  .text(' to emphasize a phrase.').moveDown();

doc.font('Courier').text('A monospaced label', { underline: true });`),
  },
  {
    id: 'layout',
    title: 'Text Layout',
    source: script(`doc.font('Times-Bold').fontSize(28)
  .text('The Daily Reader', { align: 'center' }).moveDown();

// Text flows to the next column when it reaches the specified height.
doc.font('Times-Roman').fontSize(12).text(lorem, {
  columns: 2,
  columnGap: 24,
  height: 380,
  align: 'justify',
  indent: 18,
  lineGap: 3,
  ellipsis: true
});`),
  },
  {
    id: 'images',
    title: 'Images',
    assets: [
      { path: 'fish.png', url: fish },
      { path: 'bee.png', url: bee },
      { path: 'test.jpeg', url: photo },
    ],
    source: script(`// Open Assets to see the registered paths.
doc.fontSize(22).text('PNG transparency');
doc.rect(72, 115, 468, 150).fill('#d8eff7');
doc.image('fish.png', 100, 140, { width: 100 });
doc.image('bee.png', 255, 140, { width: 100 });
doc.image('bee.png', 410, 140, { width: 100, opacity: 0.4 });

// Fit the whole photo inside a box without stretching it.
doc.fillColor('black').text('JPEG sizing', 72, 300);
doc.fontSize(12).text('Fixed width', 72, 345).text('Fit and center', 310, 345);
doc.image('test.jpeg', 72, 370, { width: 175 });
doc.rect(310, 370, 220, 180).stroke();
doc.image('test.jpeg', 310, 370, {
  fit: [220, 180], align: 'center', valign: 'center'
});`),
  },
  {
    id: 'vectors',
    title: 'Vector Graphics',
    source: script(`doc.fontSize(24).text('Drawing with paths');

// Draw a simple landscape using shapes and a closed path.
doc.roundedRect(72, 130, 468, 260, 12).fill('#e0f2fe');
doc.circle(430, 195, 36).fill('#f6b945');
doc.moveTo(90, 370).lineTo(240, 175).lineTo(350, 300)
  .lineTo(415, 250).lineTo(520, 370).closePath()
  .lineWidth(3).fillAndStroke('#5ba991', '#20564a');

// A cubic curve uses two control points and an endpoint.
doc.moveTo(105, 355).bezierCurveTo(200, 270, 350, 395, 500, 350)
  .lineWidth(6).stroke('#ffffff');`),
  },
  {
    id: 'transforms',
    title: 'Gradients and Transformations',
    source: script(`doc.fontSize(24).text('Rotating a gradient');

// Move the origin to the center of the design.
doc.save().translate(306, 370);
for (let i = 0; i < 12; i++) {
  doc.save().rotate(i * 30).scale(1 - i * 0.035);
  const gradient = doc.linearGradient(0, 0, 190, 0)
    .stop(0, '#183153').stop(1, '#19bda5');
  doc.roundedRect(38, -10, 150, 20, 10).fill(gradient);
  doc.restore();
}
doc.restore();

// The original coordinate system is active again.
doc.fontSize(12).text('Twelve rotations, each 30 degrees apart.', 72, 610);`),
  },
  {
    id: 'tables',
    title: 'Tables',
    source: script(`doc.fontSize(24).text('Order summary').moveDown();
doc.fontSize(12);

// Let the first column fill the remaining space.
doc.table({
  columnStyles: ['*', 80, 100],
  rowStyles: (row) => row === 0
    ? { backgroundColor: '#183153', textColor: 'white' }
    : { backgroundColor: row % 2 ? '#edf5fa' : 'white' },
  data: [
    ['Item', 'Quantity', 'Amount'],
    ['Notebook', '2', '$16.00'],
    ['Pencil set', '1', '$5.00'],
    ['Sketchbook', '3', '$36.00'],
    [{ text: 'Total', colSpan: 2 }, '$57.00']
  ]
});`),
  },
  {
    id: 'pages',
    title: 'Multiple Pages',
    source: script(
      `// Buffer pages so we can add the total page count at the end.
const chapters = ['Introduction', 'Findings', 'Conclusion'];
chapters.forEach((chapter, index) => {
  if (index > 0) doc.addPage();
  doc.fontSize(10).fillColor('#00766c').text('FIELD REPORT');
  doc.moveDown().fontSize(26).fillColor('black').text(chapter);
  doc.moveDown().fontSize(12).text(lorem, { lineGap: 3 });
});

const { start, count } = doc.bufferedPageRange();
for (let i = 0; i < count; i++) {
  doc.switchToPage(start + i);
  doc.fontSize(10).text('Page ' + (i + 1) + ' of ' + count,
    72, doc.page.height - 90, { align: 'right' });
}`,
      '{ bufferPages: true }',
    ),
  },
  {
    id: 'links',
    title: 'Links and Bookmarks',
    source: script(`// Bookmarks appear in the PDF viewer's outline panel.
doc.outline.addItem('Contents');
doc.fontSize(24).text('Contents', { destination: 'contents' });
doc.moveDown().fontSize(14).fillColor('#135caa')
  .text('Jump to resources', { goTo: 'resources', underline: true });

doc.addPage();
doc.outline.addItem('Resources');
doc.fillColor('black').fontSize(24)
  .text('Resources', { destination: 'resources' });
doc.moveDown().fontSize(14).fillColor('#135caa')
  .text('Visit PDFKit', { link: 'https://pdfkit.org/', underline: true })
  .moveDown().text('Back to contents', { goTo: 'contents', underline: true });`),
  },
  {
    id: 'forms',
    title: 'Interactive Forms',
    source: script(`// Set the default field font before initializing the form.
doc.font('Helvetica').fontSize(12);
doc.initForm();
doc.fontSize(24).text('Registration');
doc.fontSize(12);

const field = { borderColor: '#526478', backgroundColor: '#f2f7fb' };
doc.text('Full name', 72, 140);
doc.formText('name', 72, 160, 320, 28, field);
doc.text('Email address', 72, 210);
doc.formText('email', 72, 230, 320, 28, field);

doc.text('Country', 72, 280);
doc.formCombo('country', 72, 300, 320, 28, {
  ...field,
  select: ['Select a country', 'Brazil', 'Canada', 'Japan'],
  value: 'Select a country'
});

doc.formCheckbox('accept', 72, 355, 16, 16, field);
doc.text('I accept the terms of registration.', 98, 357);`),
  },
];
