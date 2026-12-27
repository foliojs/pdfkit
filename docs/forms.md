# Forms in PDFKit

Forms are an interactive feature of the PDF format. Forms make it possible to
add form annotations such as text fields, combo boxes, buttons and actions.
Before addings forms to a PDF you must call the document `initForm()` method.

- `initForm()` - Must be called before adding a form annotation to the document.

```javascript
doc.font('Helvetica'); // establishes the default form field font
doc.initForm();
```

## Form Annotation Methods

Form annotations are added using the following document methods.

- `formText( name, x, y, width, height, options)`
- `formPushButton( name, x, y, width, height, options)`
- `formCombo( name, x, y, width, height, options)`
- `formList( name, x, y, width, height, options)`
- `formRadioButton( name, x, y, width, height, options)`
- `formCheckbox( name, x, y, width, height, options)`

The above methods call the `formAnnotation` method with
type set to one of `text`, `pushButton`, `radioButton`, `checkbox`, `combo`
or `list`.

- `formAnnotation( name, type, x, y, width, height, options)`

### `name` Parameter

Form annotations are each given a `name` that is used for identification. Field
names are hierarchical using a period ('.') as a separaror (_e.g._
_shipping.address.street_). More than one form field can have the same name.
When this happens, the fields will have the same value. There is more
information on `name` in the **Field Names** section below.

### `options` Parameter

#### Common Annotation Options

The following `options` are accepted by all form annotation methods:

- `parent` [_PDFReference_] - Parent field returned by `formField`.
- `structParent` [_PDFStructureElement_] - Structure element returned by `doc.struct()`.
  Use a separate `Form` element for each widget in a tagged PDF. This is distinct
  from `parent`, which controls the form field hierarchy.
- `required` [_boolean_] - The field must have a value by the time the form is submitted.
- `noExport` [_boolean_] - The field will not be exported if a form is submitted.
- `readOnly` [_boolean_] - The user may not change the value of the field, and
  the field will not respond to mouse clicks. This is useful for fields that have
  computed values.
- `value` [_number|string|array_] - The field's value. A list field with
  `multiSelect` also takes an array of the selected choices.
- `defaultValue` [_number|string_] - The default value to which the field
  reverts if a reset-form action is executed. When `value` is not given, it
  is also the field's initial value.
- `alternateName` [_string_] - Alternate field name (`TU`), used as the field's
  accessible name or tooltip. Use a meaningful description, not just the
  internal field name.
- `backgroundColor` - Field background color.
- `borderColor` - Field border color.
- `fontSize` [_number_] - Sets the font size used in the field appearance string.
  The default, `0`, means auto sizing. An explicit size applies even when the
  field uses the default form font.
- `hidden` [_boolean_] - Builds the field starting hidden, instead of the
  usual default of visible and printable, for a field an interactive action
  (see `onClick` below) will reveal later.

Color options accept an array of RGB values, a hex color, or a named CSS color.
Method-specific options listed below are accepted in addition to these common
options.

#### Field Actions

These options are accepted by all form annotation methods. Each takes the
JavaScript to run when the event occurs, given as a string or as a function:

- `onClick` - The mouse button is released inside the field.
- `onMouseDown` - The mouse button is pressed inside the field.
- `onMouseEnter` - The cursor enters the field.
- `onMouseExit` - The cursor leaves the field.
- `onFocus` - The field receives the input focus.
- `onBlur` - The field loses the input focus.

```js
doc.formPushButton('btn1', 10, 200, 100, 30, {
  label: 'Test Button',
  onClick: 'app.alert("clicked");'
});
```

A function is written into the document as its source text and runs in the
viewer, not where the document was generated, so it cannot use variables or
functions from the surrounding program. `this` is the document, and the
viewer's own globals, such as `app`, are in scope:

```js
doc.formPushButton('btn1', 10, 200, 100, 30, {
  label: 'Test Button',
  onClick: function () {
    app.alert('clicked');
    this.getField('otherField').value = 'updated from btn1';
  }
});
```

Write the handler with `function` syntax; an arrow function cannot take the
`this` binding.

#### Text Field Options

These options are accepted by `formText`:

- `align` [_string_] - Sets the alignment to `left`, `center` or `right`.
- `multiline` [_boolean_] - Allows the field to have multiple lines of text.
- `password` [_boolean_] - The text will be masked (_e.g._ with asterisks).
- `noSpell` [_boolean_] - If set, text entered in the field is not spell-checked.
- `format` [_object_] - See the section on **Text Field Formatting** below.

```js
doc.formText('leaf2', 10, 60, 200, 40, {
  multiline: true,
  align: 'right',
  format: {
    type: 'date',
    params: 'm/d'
  }
});
```

#### Combo Field Options

These options are accepted by `formCombo`:

- `select` [_array_] - Array of choices to display in the combo field.
- `align` [_string_] - Sets the alignment to `left`, `center` or `right`.
- `edit` [_boolean_] - Allows the user to enter a value in the field.
- `sort` [_boolean_] - The field options will be sorted alphabetically.
- `multiSelect` [_boolean_] - Allows more than one choice to be selected.
- `noSpell` [_boolean_] - If set and `edit` is true, text entered in the field
  is not spell-checked.

```js
opts = {
  select: ['', 'github', 'bitbucket', 'gitlab'],
  value: '',
  defaultValue: '',
  align: 'left'
};
doc.formCombo('ch1', 10, y, 100, 20, opts);
```

#### List Field Options

These options are accepted by `formList`:

- `select` [_array_] - Array of choices to display in the list field.
- `align` [_string_] - Sets the alignment to `left`, `center` or `right`.
- `sort` [_boolean_] - The field options will be sorted alphabetically.
- `multiSelect` [_boolean_] - Allows more than one choice to be selected.

#### Push Button Field Options

These options are accepted by `formPushButton`:

- `label` [_string_] - Sets the label text. You can also set an icon, but for
  this you will need to 'expert-up' and dig deeper into the PDF Reference manual.
- `onClick` [_string | function_] - JavaScript to run when the button is
  clicked. See [Field Actions](#field-actions).

```js
var opts = {
  backgroundColor: 'yellow',
  label: 'Test Button'
};
doc.formPushButton('btn1', 10, 200, 100, 30, opts);
```

#### Radio Button Field Options

These options are accepted by `formRadioButton`:

- `toggleToOffButton` [_boolean_] - Keeps a selected radio button selected when
  it is clicked again, so it cannot be toggled off. This sets the
  `NoToggleToOff` field flag. Without it, viewers that honor the flag turn the
  selected button off when it is clicked again, leaving none selected.

#### Checkbox Field Options

`formCheckbox` accepts the common annotation options.

### Form Field Options

`formField( name, options )` creates an invisible field node and accepts these
options:

- `parent` [_PDFReference_] - Parent field returned by `formField`.
- `required` [_boolean_] - The field must have a value by the time the form is submitted.
- `noExport` [_boolean_] - The field will not be exported if a form is submitted.
- `readOnly` [_boolean_] - The user may not change the value of the field.
- `value` [_number|string|array_] - The field's value. A list field with
  `multiSelect` also takes an array of the selected choices.
- `defaultValue` [_number|string_] - The default value to which the field
  reverts if a reset-form action is executed. When `value` is not given, it
  is also the field's initial value.
- `backgroundColor` - Field background color.
- `borderColor` - Field border color.
- `fontSize` [_number_] - Sets the font size used in the field appearance string.

Numeric values and defaults in text and choice fields are stored as text. For example,
`value: 0` and `value: '0'` set the same field value.

### Text Field Formatting

When needing to format the text value of a Form Annotation, the following
`options` are available. This will cause predefined document JavaScript actions
to automatically format the text. Refer to the section _Formatting scripts_ in
[Acrobat Forms
Plugin](https://help.adobe.com/en_US/acrobat/acrobat_dc_sdk/2015/HTMLHelp/#t=Acro12_MasterBook%2FIAC_API_FormsIntro%2FMethods1.htm)
of the Acrobat SDK documentation for more information.

Add a format dictionary to `options`. The dictionary must contain a `type` attribute.

- `format` - generic object
- `format.type` - value must be one of `date`, `time`, `percent`, `number`, `zip`, `zipPlus4`, `phone` or `ssn`.

When `type` is `date`, `time`, `percent` or `number` the format dictionary must
contain additional parameters as described below.

#### Date format

- `format.param` (_string_) - specifies the value and display format and can include:
  - `d` - single digit day of month
  - `dd` - double digit day of month
  - `m` - month digit
  - `mm` - month double digit
  - `mmm` - abbreviated month name
  - `mmmm` - full month name
  - `yy` - two digit year
  - `yyyy` - four digit year
  - `hh` - hour for 12 hour clock
  - `HH` - hour for 24 hour clock
  - `MM` - two digit minute
  - `tt` - am or pm

```js
// Date text field formatting
doc.formText('field.date', 10, 60, 200, 40, {
  align: 'center',
  format: {
    type: 'date',
    param: 'mmmm d, yyyy'
  }
});
```

#### Time format

- `format.param` - value must be a number between 0 and 3, representing
  the formats "14:30", "2:30 PM", "14:30:15" and "2:30:15 PM".

```js
// Time text field formatting
doc.formText('field.time', 10, 60, 200, 40, {
  align: 'center',
  format: {
    type: 'time',
    param: 2
  }
});
```

#### Number and percent format

- `format.nDec` [_number_] - the number of places after the decimal point
- `format.sepComma` [_boolean_] - display a comma separator, otherwise do not display a separator.
- `format.negStyle` [_string_] (number only) - the value must be one of `MinusBlack` , `Red`, `ParensBlack`, `ParensRed`
- `format.currency` [_string_] (number only) - a currency symbol to display
- `format.currencyPrepend` [_boolean_] (number only) - set to true to prepend the currency symbol

```js
// Currency text field formatting
doc.formText('leaf2', 10, 60, 200, 40, {
  multiline: true,
  align: 'right',
  format: {
    type: 'number',
    nDec: 2,
    sepComma: true,
    negStyle: 'ParensRed',
    currency: '$',
    currencyPrepend: true
  }
});
```

## Field Names

Form Annotations are, by default, added to the root of the PDF document. A PDF
form is organized in a name heirarchy, for example _shipping.address.street_.
Capture this heirarchy either by setting the `name` of each _form annotation_ with
the full hierarchical name (e.g. _shipping.address.street_) or by creating a
hierarchy of _form fields_ and _form annotations_ and refering to a form field or form
annotations parent using `options.parent`.

A _form field_ is an invisible node in the PDF form and is created using the
document `formField` method. A form field must include the node's `name` (e.g.
_shipping_) and may include other information such as the default font that is
to be used by all child form annotations.

Using the `formField` method you might create a _shipping_ field that is added
to the root of the document, an _address_ field that refers to the _shipping_
field as it's parent, and a _street_ Form Annotation that would refer to the
_address_ field as it's parent.

Create form fields using the document method:

- `formField( name, options )` - returns a reference to the field

-- _Example PDF using field hierarchy, three text fields and a push
button_ --

```javascript
doc.font('Helvetica'); // establishes the default font
doc.initForm();

let rootField = doc.formField('rootField');
let child1Field = doc.formField('child1Field', { parent: rootField });
let child2Field = doc.formField('child2Field', { parent: rootField });

// Add text form annotation 'rootField.child1Field.leaf1'
doc.formText('leaf1', 10, 10, 200, 40, {
  parent: child1Field,
  multiline: true
});
// Add text form annotation 'rootField.child1Field.leaf2'
doc.formText('leaf2', 10, 60, 200, 40, {
  parent: child1Field,
  multiline: true
});
// Add text form annotation 'rootField.child2Field.leaf1'
doc.formText('leaf1', 10, 110, 200, 80, {
  parent: child2Field,
  multiline: true
});

// Add push button form annotation 'btn1'
var opts = {
  backgroundColor: 'yellow',
  label: 'Test Button'
};
doc.formPushButton('btn1', 10, 200, 100, 30, opts);
```

The output of this example looks like this.

![0](images/Forms.png)

### Advanced Form Field Use

Older implementations used to pass all unknown options to the internal PDF object structure. A small set of direct PDF dictionary escape hatches is still recognized: `Ff`, `MK.CA`, and `AA` when a `format` option is used but its use is discouraged and likely will be removed in future versions.

If an option is not supported, open an issue on Github and it will be considered for addition to the API.

## Font

The font used for a Form Annotation is set using the `document.font` method.
Yes that's the same method as is used when setting the text font.

The `font` method must be called before `initForm` and may be called before `formField` or any of the form annotation methods.

```js
doc.font('Courier');
doc.formText('myfield', 10, 10, 200, 20);
```

## Named JavaScript

In support of Form Annotations that execute JavaScript in PDF, you may use the
following document method:

- `addNamedJavaScript( name, string )`

## Limitations

It is recommended that you test your PDF form documents across all platforms and
viewers that you wish to support.

### Form Field Appearances

Form elements must each have an _appearance_ set using the `AP` attribute of the
annotation. If this attribute is not set, the form element's value _may_ not be
visible. Because appearances can be complex to generate, Adobe Acrobat has an
option to build these apperances from form values and Form Annotation
attributes when a PDF is first opened. To do this PDFKit always sets the Form dictionary's
`NeedAppearances` attribute to true. This could mean that the PDF will be
_dirty_ upon open, meaning it will need to be saved.

The `NeedAppearances` flag may not be honored by all PDF viewers.

Some form documents may not need to generate appearances. This may be the case
for text Form Annotations that initially have no value. This is not true for
push button widget annotations. Please test

With a custom font, a viewer building the appearance this way may show the
field in a substitute font: the font PDFKit embeds for page content is
subsetted and addressed by glyph id, which gives the viewer no way to resolve
the field's text itself. Passing `embedFonts` to `initForm` embeds a
complete, character-addressable copy of each font used in a field, which
viewers can resolve any text against:

```js
doc.font('fonts/MyFont.ttf');
doc.initForm({ embedFonts: true });
```

That copy holds the whole font rather than the glyphs used so far, so it adds
roughly the size of the font file to the document, per font. It is off by
default for that reason, and only affects custom fonts — the standard 14
fonts are not embedded at all.

### Document JavaScript

Many PDF Viewers, aside from Adobe Acrobat Reader, do not implement document
JavaScript. Even Adobe Readers may not implement document JavaScript where it is
not permitted by a device's app store terms of service (e.g. iOS devices).

### Radio and Checkboxes

Support for radio and checkboxes requires a more advanced attention to their
rendered appearances and are not supported in this initial forms release.

---
