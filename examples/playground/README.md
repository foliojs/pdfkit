# PDFKit Playground

A browser-based PDFKit playground with a CodeMirror 6 JavaScript editor and a
live PDF preview.

## Development

From the repository root:

```sh
yarn playground:dev
```

The command builds PDFKit before starting the Vite development server.

## Production build

```sh
yarn playground:build
```

Vite writes the production site to `examples/playground/dist/`. Build assets use
relative paths so the output can be hosted below a nested URL. To serve the
production build locally, run:

```sh
yarn playground:preview
```

## How it works

The editor supplies an asynchronous function with `PDFDocument`, `toBlob`, and
`lorem` bindings. The initial example demonstrates text, vector graphics, SVG
paths, gradients, patterns, and multicolumn text. The edited source is saved
under the `editorTextV2` local-storage key and runs after a short debounce.

Editable code must return a PDF `Blob`. A successful Blob is displayed in the
preview iframe; failures are shown in the page while the last successful PDF
remains visible.

The JavaScript executes directly in the browser page context. It is not
sandboxed, so this playground is intended for trusted, self-authored code.

## Examples

Use **Examples** to load a complete, editable script. Overview is the original
demo. The other ten examples cover Hello World, text styling, text layout,
images, vector graphics, gradients and transformations, tables, multiple pages,
links and bookmarks, and interactive forms. Form interaction depends on your
browser's PDF viewer.

The playground saves the active example and its code across reloads. If you edit
an example, the playground asks before discarding your changes when you switch.

The Images example registers `fish.png`, `bee.png` and `test.jpeg` from the
playground build. They appear as read-only rows in **Assets**. Switching away
removes them and restores any custom files with the same paths.

## File assets

Open **Assets**, enter a path and an absolute URL for each file, then select
**Apply**. For example, map `fonts/Roboto.ttf` to a TrueType font URL and
`images/logo.png` to a PNG URL. Use the paths directly in the editor.

```js
const doc = new PDFDocument();
const output = toBlob(doc);
doc.font('fonts/Roboto.ttf').text('Hello world');
doc.image('images/logo.png', { width: 150 });
doc.end();
return output;
```

The browser must be able to fetch each URL. Cross-origin servers must allow
the playground origin through CORS. The playground calls `registerFile` after
all downloads succeed and reuses the files as you edit. Remove rows and apply
to unregister files. **Cancel** discards pending changes.

Reloading clears custom assets, so you will need to add them again if your saved
code uses them.

During `yarn playground:dev`, the Vite server proxies HTTPS assets from
`cloud.githubusercontent.com`. Paste the original URL into the Assets dialog.
The proxy sends no browser credentials and rejects redirects. Other origins
and production builds use direct browser requests and require CORS permission
for cross-origin files.
