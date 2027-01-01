import { vi } from 'vitest';
import { createAssetStore } from '../../examples/playground/src/assets';
import { examples } from '../../examples/playground/src/examples';
import { readShare, shareUrl } from '../../examples/playground/src/share';

const base = 'https://pdfkit.org/examples/playground/dist/index.html';
const image = { path: 'logo.png', url: 'https://example.org/logo.png?a=1&b=2' };
const font = { path: '字体.ttf', url: 'https://example.org/custom.ttf' };
const snapshot = {
  example: 'hello',
  source: '第一行\nHello 🌍',
  assets: [image, font],
};

function restore(data) {
  return readShare(new URL(shareUrl(base, data)).hash, examples);
}

describe('playground share links', () => {
  afterEach(() => vi.unstubAllGlobals());

  test.each([base, 'http://localhost:5173/'])(
    'retains the address and replaces the old fragment at %s',
    (address) => {
      const url = shareUrl(address + '#old', snapshot);
      expect(url.split('#')[0]).toBe(address);
      expect(url).toMatch(/#share\/v1\/[A-Za-z0-9_-]+$/);
      expect(readShare(new URL(url).hash, examples)).toEqual({
        ...snapshot,
        assets: new Map([
          [image.path, image.url],
          [font.path, font.url],
        ]),
      });
    },
  );

  test.each(examples)('round trips $title', ({ id, source }) => {
    const restored = restore({ example: id, source, assets: [] });
    expect(restored.example).toBe(id);
    expect(restored.source).toBe(source);
    expect(restored.assets.size).toBe(0);
  });

  test('keeps empty scripts and ignores unrelated fragments', () => {
    expect(restore({ ...snapshot, source: '' }).source).toBe('');
    expect(readShare('#other', examples)).toBeNull();
  });

  test.each([
    '#share/v2/abc',
    '#share/v1/',
    '#share/v1/abc!',
    '#share/v1/abcd',
  ])('rejects %s', (hash) => {
    expect(() => readShare(hash, examples)).toThrow();
  });

  test('rejects oversized input on either side', () => {
    expect(() =>
      shareUrl(base, { ...snapshot, source: 'x'.repeat(262144) }),
    ).toThrow(/too large/);
    expect(() => readShare('#share/v1/' + 'a'.repeat(65537), examples)).toThrow(
      /too large/,
    );
  });

  test.each([
    { example: 'unknown' },
    { source: 1 },
    { assets: [image, image] },
    { assets: [{ path: 'file', url: 'invalid' }] },
    { example: 'images', assets: [{ ...image, path: 'fish.png' }] },
  ])('rejects invalid snapshot %o', (changes) => {
    expect(() => restore({ ...snapshot, ...changes })).toThrow(/Invalid/);
  });

  test('stages edits and bundled files without fetching until approved', async () => {
    const download = vi.fn(async () => new Response('data'));
    vi.stubGlobal('fetch', download);
    const register = vi.fn();
    const store = createAssetStore(register, restore(snapshot).assets);
    const { signal } = new AbortController();
    await expect(store.setExample([image], signal)).rejects.toThrow(/Rename/);
    await store.setUser([font], signal);
    await store.setExample([image], signal);
    expect(store.snapshot()).toEqual([font]);
    expect(download).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
    await store.activate(signal);
    expect(download).toHaveBeenCalledTimes(2);
    expect(register).toHaveBeenCalledTimes(2);
    await store.setExample([], signal);
    expect(register).toHaveBeenCalledWith(image.path, undefined);
  });

  test('keeps failed shares in review until a successful retry', async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('data'));
    vi.stubGlobal('fetch', download);
    const register = vi.fn();
    const store = createAssetStore(
      register,
      new Map([[image.path, image.url]]),
    );
    const { signal } = new AbortController();
    await expect(store.activate(signal)).rejects.toThrow(/offline/);
    await store.setUser([font], signal);
    expect(download).toHaveBeenCalledTimes(1);
    expect(register).not.toHaveBeenCalled();
    await store.activate(signal);
    expect(register).toHaveBeenCalledWith(font.path, expect.any(Uint8Array));
  });
});
