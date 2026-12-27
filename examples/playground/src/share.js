import { deflateSync, inflateSync } from 'fflate';
import { validateAssets } from './assets.js';

const PREFIX = '#share/v1/';
const MAX_PAYLOAD = 64 * 1024;
const MAX_BYTES = 256 * 1024;

function checkSize(size, limit) {
  if (size > limit) {
    throw new Error(
      'Share link too large. Shorten the code or reduce the asset URLs.',
    );
  }
}

export function shareUrl(address, snapshot) {
  const data = new TextEncoder().encode(JSON.stringify(snapshot));
  checkSize(data.length, MAX_BYTES);
  const compressed = deflateSync(data);
  checkSize(Math.ceil((compressed.length * 4) / 3), MAX_PAYLOAD);
  const payload = btoa(String.fromCharCode(...compressed))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const url = new URL(address);
  url.hash = PREFIX + payload;
  return url.href;
}

export function readShare(hash, examples) {
  if (!hash.startsWith('#share/')) return null;
  if (!hash.startsWith(PREFIX))
    throw new Error('Unsupported share link version.');
  const payload = hash.slice(PREFIX.length);
  checkSize(payload.length, MAX_PAYLOAD);
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error('Invalid encoding');
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const compressed = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    // One extra byte detects truncation without allocating unbounded output.
    const data = inflateSync(compressed, {
      out: new Uint8Array(MAX_BYTES + 1),
    });
    checkSize(data.length, MAX_BYTES);
    const { source, example, assets } = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(data),
    );
    const selected = examples.find((item) => item.id === example);
    if (!selected || typeof source !== 'string' || !Array.isArray(assets)) {
      throw new Error('Invalid snapshot');
    }
    const files = validateAssets(assets);
    if (selected.assets?.some(({ path }) => files.has(path))) {
      throw new Error('Duplicate bundled asset');
    }
    return { source, example, assets: files };
  } catch (cause) {
    throw new Error('Invalid or oversized playground share link.', { cause });
  }
}

export function setupShare(button, snapshot, showError) {
  const dialog = document.querySelector('#copy-dialog');
  const input = dialog.querySelector('input');
  let timer;
  button.onclick = async () => {
    clearTimeout(timer);
    button.textContent = 'Share';
    let url;
    try {
      url = shareUrl(location.href, snapshot());
    } catch (error) {
      showError(error);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = 'Copied!';
      timer = setTimeout(() => {
        button.textContent = 'Share';
      }, 2000);
    } catch {
      input.value = url;
      dialog.showModal();
      input.select();
    }
  };
}
