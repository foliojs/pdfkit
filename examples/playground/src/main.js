import { basicSetup, EditorView } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { PDFDocument, registerFile, registerStdFonts } from 'pdfkit';
import { toBlob } from 'pdfkit/output';
import Courier from 'pdfkit/standard-fonts/Courier';
import CourierBold from 'pdfkit/standard-fonts/CourierBold';
import CourierBoldOblique from 'pdfkit/standard-fonts/CourierBoldOblique';
import CourierOblique from 'pdfkit/standard-fonts/CourierOblique';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';
import HelveticaBoldOblique from 'pdfkit/standard-fonts/HelveticaBoldOblique';
import HelveticaOblique from 'pdfkit/standard-fonts/HelveticaOblique';
import Symbol from 'pdfkit/standard-fonts/Symbol';
import TimesBold from 'pdfkit/standard-fonts/TimesBold';
import TimesBoldItalic from 'pdfkit/standard-fonts/TimesBoldItalic';
import TimesItalic from 'pdfkit/standard-fonts/TimesItalic';
import TimesRoman from 'pdfkit/standard-fonts/TimesRoman';
import ZapfDingbats from 'pdfkit/standard-fonts/ZapfDingbats';
import { readShare, setupShare } from './share.js';
import { setupAssets } from './assets.js';
import { lorem } from './example.js';
import { examples } from './examples.js';

import './style.css';

const DEBOUNCE_DELAY = 300;
const STORAGE_KEY = 'editorTextV2';
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const editorContainer = document.querySelector('#editor');
const preview = document.querySelector('#preview');
const errorPanel = document.querySelector('#error-panel');
const errorTitle = document.querySelector('#error-title');
const errorMessage = document.querySelector('#error-message');
const errorDetails = document.querySelector('#error-details');
const errorStack = document.querySelector('#error-stack');

let generation = 0;
let debounceTimer;
let previewUrl;

registerStdFonts(
  Courier,
  CourierBold,
  CourierBoldOblique,
  CourierOblique,
  Helvetica,
  HelveticaBold,
  HelveticaBoldOblique,
  HelveticaOblique,
  Symbol,
  TimesBold,
  TimesBoldItalic,
  TimesItalic,
  TimesRoman,
  ZapfDingbats,
);

function clearError() {
  errorPanel.hidden = true;
  errorTitle.textContent = '';
  errorMessage.textContent = '';
  errorStack.textContent = '';
  errorDetails.open = false;
  errorDetails.hidden = true;
}

function displayError(error) {
  const name = error && typeof error.name === 'string' ? error.name : 'Error';
  const message =
    error && typeof error.message === 'string' ? error.message : String(error);
  const stack = error && typeof error.stack === 'string' ? error.stack : '';

  errorTitle.textContent = name;
  errorMessage.textContent = message;
  errorStack.textContent = stack;
  errorDetails.hidden = stack.length === 0;
  errorDetails.open = false;
  errorPanel.hidden = false;
}

function replacePreview(blob) {
  const nextUrl = URL.createObjectURL(blob);
  const previousUrl = previewUrl;

  preview.src = nextUrl;
  previewUrl = nextUrl;

  if (previousUrl) {
    URL.revokeObjectURL(previousUrl);
  }
}

async function generatePdf(source, requestedGeneration) {
  try {
    const execute = new AsyncFunction('PDFDocument', 'toBlob', 'lorem', source);
    const blob = await execute(PDFDocument, toBlob, lorem);

    if (!(blob instanceof Blob)) {
      throw new TypeError('The editor code must return a PDF Blob.');
    }

    if (requestedGeneration !== generation) {
      return;
    }

    replacePreview(blob);
    clearError();
  } catch (error) {
    if (requestedGeneration === generation) {
      displayError(error);
    }
  }
}

function requestGeneration(source, delay = DEBOUNCE_DELAY) {
  if (reviewing) return;
  const requestedGeneration = ++generation;

  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = undefined;
    generatePdf(source, requestedGeneration);
  }, delay);
}

const EXAMPLE_KEY = 'playgroundExample';
const selector = document.querySelector('#examples');
for (const { title, id } of examples) {
  selector.add(new Option(title, id));
}
const share = document.querySelector('#share-button');
const run = document.querySelector('#run-shared');
const notice = document.querySelector('#share-notice');
const message = document.querySelector('#share-message');
const assetsButton = document.querySelector('#assets-button');
const local = document.querySelector('#local-playground');
local.href = location.href.split('#')[0];

let shared;
let invalid = false;
try {
  shared = readShare(location.hash, examples);
} catch (error) {
  invalid = true;
  document.querySelector('#share-title').textContent =
    'Cannot open shared playground';
  message.textContent = error.message;
  run.hidden = true;
  share.disabled = selector.disabled = assetsButton.disabled = true;
  editorContainer.inert = true;
}
let reviewing = Boolean(shared) || invalid;
notice.hidden = !reviewing;
const savedId =
  shared?.example ?? (invalid ? null : localStorage.getItem(EXAMPLE_KEY));
let active = examples.find((item) => item.id === savedId) ?? examples[0];
selector.value = active.id;
const initialSource = invalid
  ? ''
  : (shared?.source ?? localStorage.getItem(STORAGE_KEY) ?? active.source);

function createEditor(source) {
  return new EditorView({
    parent: editorContainer,
    doc: source,
    extensions: [
      basicSetup,
      javascript(),
      oneDark,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) {
          return;
        }

        const source = update.state.doc.toString();
        if (!shared) localStorage.setItem(STORAGE_KEY, source);
        requestGeneration(source);
      }),
      EditorView.theme({
        '&': {
          height: '100%',
        },
        '.cm-scroller': {
          overflow: 'auto',
        },
      }),
    ],
  });
}

function showSharedFiles(files) {
  const list = document.querySelector('#shared-files');
  list.hidden = files.size === 0;
  list.replaceChildren();
  for (const [path, url] of files) {
    const item = document.createElement('li');
    const name = document.createElement('code');
    name.textContent = path;
    item.append(name, ' → ', url);
    list.append(item);
  }
  if (reviewing) {
    message.textContent = files.size
      ? 'Only run code you trust. Running downloads these files and executes JavaScript without a sandbox.'
      : 'Only run code you trust. JavaScript runs without a sandbox.';
  }
}

let editor = createEditor(initialSource);
const assets = setupAssets(
  registerFile,
  () => requestGeneration(editor.state.doc.toString(), 0),
  shared?.assets,
  shared ? showSharedFiles : undefined,
);

setupShare(
  share,
  () => ({
    example: active.id,
    source: editor.state.doc.toString(),
    assets: assets.snapshot(),
  }),
  displayError,
);

run.onclick = async () => {
  const controller = new AbortController();
  selector.disabled = assetsButton.disabled = run.disabled = true;
  run.textContent = 'Loading…';
  try {
    await assets.activate(controller.signal);
    reviewing = false;
    run.hidden = true;
    message.textContent =
      'Live preview is on. Edits stay in this tab. Share again to copy your changes.';
    requestGeneration(editor.state.doc.toString(), 0);
  } catch (error) {
    controller.abort();
    displayError(error);
  } finally {
    selector.disabled = assetsButton.disabled = run.disabled = false;
    run.textContent = 'Run shared code';
  }
};
let loading;

async function loadExample(next, restore = false) {
  if (
    !restore &&
    editor.state.doc.toString() !== active.source &&
    !window.confirm('Discard your edits and load ' + next.title + '?')
  ) {
    selector.value = (loading?.example ?? active).id;
    return;
  }

  loading?.controller.abort();
  const controller = new AbortController();
  loading = { example: next, controller };
  editorContainer.inert = true;
  try {
    share.disabled = run.disabled = true;
    await assets.setExample(next.assets, controller.signal);
    if (controller.signal.aborted) return;
    if (!restore) {
      // Give each example its own undo history and start at the top.
      editor.destroy();
      editor = createEditor(next.source);
      active = next;
      if (!shared) {
        localStorage.setItem(EXAMPLE_KEY, active.id);
        localStorage.setItem(STORAGE_KEY, active.source);
      }
    }
    requestGeneration(editor.state.doc.toString(), 0);
  } catch (error) {
    if (!controller.signal.aborted) {
      controller.abort();
      selector.value = active.id;
      displayError(error);
    }
  } finally {
    if (loading?.controller === controller) {
      loading = undefined;
      share.disabled = run.disabled = false;
      editorContainer.inert = false;
    }
  }
}

selector.onchange = () => loadExample(examples[selector.selectedIndex]);
editorContainer.setAttribute('aria-describedby', 'error-panel');
if (!invalid) loadExample(active, true);

// A fragment navigation can open another share in the same tab.
window.addEventListener('hashchange', (event) => {
  if (
    [event.oldURL, event.newURL].some((url) =>
      new URL(url).hash.startsWith('#share/'),
    )
  ) {
    location.reload();
  }
});

window.addEventListener('beforeunload', () => {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
  }
});
