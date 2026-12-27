import { canProxyAsset } from './asset-proxy.js';

export function validateAssets(rows) {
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

  return next;
}

export async function applyAssets(current, rows, registerFile, signal) {
  const next = validateAssets(rows);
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
          { cause: error },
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

// Example files temporarily shadow user files. Keep the original bytes so
// switching back never depends on a second download.
export function createAssetStore(registerFile, sharedFiles) {
  let reviewing = Boolean(sharedFiles);
  let user = new Map(sharedFiles);
  let bundled = new Map();
  const bytes = new Map();

  return {
    get files() {
      return new Map([...user, ...bundled]);
    },
    // Only share visible mappings. The example id supplies bundled URLs.
    snapshot() {
      return Array.from(user, ([path, url]) => ({ path, url })).filter(
        ({ path }) => !bundled.has(path),
      );
    },
    async activate(signal) {
      if (!reviewing) return;
      const rows = Array.from(this.files, ([path, url]) => ({ path, url }));
      await applyAssets(
        new Map(),
        rows,
        (path, data) => {
          if (!bundled.has(path)) bytes.set(path, data);
          registerFile(path, data);
        },
        signal,
      );
      reviewing = false;
    },
    isBundled(path) {
      return bundled.has(path);
    },
    async setExample(rows, signal) {
      if (reviewing) {
        // Never hide an unreviewed URL behind a bundled file.
        const conflict = rows.find(({ path }) => user.has(path));
        if (conflict) {
          throw new Error(
            `Rename "${conflict.path}" in Assets before loading this example.`,
          );
        }
        bundled = validateAssets(rows);
        return;
      }
      bundled = await applyAssets(
        bundled,
        rows,
        (path, data) => {
          registerFile(path, data ?? bytes.get(path));
        },
        signal,
      );
    },
    async setUser(rows, signal) {
      const draft = [...rows];
      for (const path of bundled.keys()) {
        if (rows.some((row) => row.path.trim() === path)) {
          throw new Error(`"${path}" is provided by the current example.`);
        }
        if (user.has(path)) draft.push({ path, url: user.get(path) });
      }
      if (reviewing) {
        user = validateAssets(draft);
        return;
      }
      user = await applyAssets(
        user,
        draft,
        (path, data) => {
          if (data) bytes.set(path, data);
          else bytes.delete(path);
          registerFile(path, data);
        },
        signal,
      );
    },
  };
}

export function setupAssets(
  registerFile,
  regenerate,
  sharedFiles,
  onFilesChange,
) {
  const button = document.querySelector('#assets-button');
  const dialog = document.querySelector('#assets-dialog');
  const form = document.querySelector('#assets-form');
  const fields = document.querySelector('#asset-fields');
  const rows = document.querySelector('#asset-rows');
  const template = document.querySelector('#asset-row');
  const error = document.querySelector('#asset-error');
  const apply = document.querySelector('#apply-assets');
  const store = createAssetStore(registerFile, sharedFiles);
  function updateFiles() {
    const files = store.files;
    button.textContent = `Assets (${files.size})`;
    onFilesChange?.(files);
  }
  let pending;

  function addRow(path = '', url = '') {
    const row = template.content.firstElementChild.cloneNode(true);
    const pathInput = row.querySelector('[name=path]');
    pathInput.value = path;
    row.querySelector('[name=url]').value = url;
    if (store.isBundled(path)) {
      row.classList.add('bundled');
      for (const input of row.querySelectorAll('input')) input.readOnly = true;
      row.querySelector('button').replaceWith('Example');
    } else {
      row.querySelector('button').onclick = () => row.remove();
    }
    rows.append(row);
    return pathInput;
  }

  button.onclick = () => {
    rows.replaceChildren();
    const current = store.files;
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
    const draft = Array.from(
      rows.querySelectorAll('.asset-row:not(.bundled)'),
      (row) => ({
        path: row.querySelector('[name=path]').value,
        url: row.querySelector('[name=url]').value,
      }),
    );
    pending = new AbortController();
    error.hidden = true;
    fields.disabled = apply.disabled = true;
    apply.textContent = 'Loading…';
    try {
      await store.setUser(draft, pending.signal);
      updateFiles();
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

  async function setExample(assets = [], signal) {
    button.disabled = true;
    try {
      await store.setExample(
        assets.map(({ path, url }) => ({
          path,
          url: new URL(url, document.baseURI).href,
        })),
        signal,
      );
      updateFiles();
    } finally {
      if (!signal.aborted) button.disabled = false;
    }
  }

  return {
    setExample,
    snapshot: () => store.snapshot(),
    activate: (signal) => store.activate(signal),
  };
}
