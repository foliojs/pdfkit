import { canProxyAsset } from './asset-proxy.js';

export async function applyAssets(current, rows, registerFile, signal) {
  const next = new Map();
  for (const [index, row] of rows.entries()) {
    const path = row.path.trim();
    const url = row.url.trim();
    if (!path || !url) {
      throw new Error(`Asset ${index + 1} needs both a path and a URL.`);
    }
    if (path === 'sRGB_IEC61966_2_1.icc') {
      throw new Error(`"${path}" is reserved for PDFKit's color profile.`);
    }
    if (next.has(path)) {
      throw new Error(
        `Duplicate path "${path}". Use a unique path for each asset.`,
      );
    }
    if (!URL.canParse(url)) {
      throw new Error(`Enter a valid absolute URL for "${path}".`);
    }
    next.set(path, url);
  }

  const changes = [...next].filter(([path, url]) => current.get(path) !== url);
  const files = await Promise.all(
    changes.map(async ([path, url]) => {
      try {
        const requestUrl =
          import.meta.env.DEV && canProxyAsset(url)
            ? `/__assets?url=${encodeURIComponent(url)}`
            : url;
        const response = await fetch(requestUrl, { signal });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return new Uint8Array(await response.arrayBuffer());
      } catch (error) {
        throw new Error(
          `Could not load "${path}" (${error.message}). Check the URL and the server's CORS settings.`,
        );
      }
    }),
  );

  signal.throwIfAborted();
  for (const path of current.keys()) {
    if (!next.has(path)) registerFile(path, undefined);
  }
  changes.forEach(([path], index) => registerFile(path, files[index]));
  return next;
}

export function setupAssets(registerFile, regenerate) {
  const button = document.querySelector('#assets-button');
  const dialog = document.querySelector('#assets-dialog');
  const form = document.querySelector('#assets-form');
  const fields = document.querySelector('#asset-fields');
  const rows = document.querySelector('#asset-rows');
  const template = document.querySelector('#asset-row');
  const error = document.querySelector('#asset-error');
  const apply = document.querySelector('#apply-assets');
  let current = new Map();
  let pending;

  function addRow(path = '', url = '') {
    const row = template.content.firstElementChild.cloneNode(true);
    const pathInput = row.querySelector('[name=path]');
    pathInput.value = path;
    row.querySelector('[name=url]').value = url;
    row.querySelector('button').onclick = () => row.remove();
    rows.append(row);
    return pathInput;
  }

  button.onclick = () => {
    rows.replaceChildren();
    current.forEach((url, path) => addRow(path, url));
    if (!current.size) addRow();
    error.hidden = true;
    dialog.showModal();
  };
  document.querySelector('#add-asset').onclick = () => addRow().focus();
  document.querySelector('#cancel-assets').onclick = () => {
    pending?.abort();
    dialog.close();
  };
  dialog.oncancel = () => pending?.abort();

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (pending) return;
    const draft = Array.from(rows.children, (row) => ({
      path: row.querySelector('[name=path]').value,
      url: row.querySelector('[name=url]').value,
    }));
    pending = new AbortController();
    error.hidden = true;
    fields.disabled = apply.disabled = true;
    apply.textContent = 'Loading…';
    try {
      current = await applyAssets(current, draft, registerFile, pending.signal);
      button.textContent = `Assets (${current.size})`;
      dialog.close();
      regenerate();
    } catch (err) {
      if (!pending.signal.aborted) {
        error.textContent = err.message;
        error.hidden = false;
        pending.abort();
      }
    } finally {
      pending = undefined;
      fields.disabled = apply.disabled = false;
      apply.textContent = 'Apply';
    }
  };
}
