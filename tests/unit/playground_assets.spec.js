import { vi } from 'vitest';
import {
  applyAssets,
  createAssetStore,
} from '../../examples/playground/src/assets';

const font = { path: 'font.ttf', url: 'https://example.org/font.ttf' };
const image = { path: 'logo.png', url: 'https://example.org/logo.png' };

describe('playground assets', () => {
  const register = vi.fn();
  const download = vi.fn();
  let controller;

  beforeEach(() => {
    controller = new AbortController();
    register.mockClear();
    download
      .mockReset()
      .mockImplementation(async () => new Response(new Uint8Array([1, 2])));
    vi.stubGlobal('fetch', download);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function apply(rows, current = new Map()) {
    return applyAssets(current, rows, register, controller.signal);
  }

  const github = {
    path: 'logo.png',
    url: 'https://cloud.githubusercontent.com/assets/logo.png?v=1&size=2',
  };

  test('proxies approved URLs in development and retains the original URL', async () => {
    vi.stubEnv('DEV', true);
    const current = await apply([github]);
    expect(download).toHaveBeenCalledWith(
      '/__assets?url=' + encodeURIComponent(github.url),
      { signal: controller.signal },
    );
    expect(current.get(github.path)).toBe(github.url);
  });

  test('fetches directly in production', async () => {
    vi.stubEnv('DEV', false);
    await apply([github]);
    expect(download).toHaveBeenCalledWith(github.url, {
      signal: controller.signal,
    });
  });

  test.each([
    image.url,
    'https://cloud.githubusercontent.com.example.org/logo.png',
    'https://cloud.githubusercontent.com:8080/logo.png',
    'http://cloud.githubusercontent.com/logo.png',
    'https://user@cloud.githubusercontent.com/logo.png',
  ])('keeps %s outside the proxy', async (url) => {
    vi.stubEnv('DEV', true);
    await apply([{ path: image.path, url }]);
    expect(download).toHaveBeenCalledWith(url, { signal: controller.signal });
  });

  test('registers binary files and only fetches changed mappings', async () => {
    const current = await apply([font, image]);
    expect(register).toHaveBeenCalledWith(font.path, new Uint8Array([1, 2]));
    expect(register).toHaveBeenCalledWith(image.path, new Uint8Array([1, 2]));
    const updated = await apply(
      [font, { ...image, url: image.url + '?v=2' }],
      current,
    );
    expect(download).toHaveBeenCalledTimes(3);
    expect(register).toHaveBeenCalledTimes(3);
    expect(updated.get(image.path)).toBe(image.url + '?v=2');
  });

  test('unregisters renamed and removed paths', async () => {
    const current = await apply([font, image]);
    const updated = await apply([{ ...font, path: 'new.ttf' }], current);
    expect(register).toHaveBeenCalledWith(font.path, undefined);
    expect(register).toHaveBeenCalledWith(image.path, undefined);
    expect(await apply([], updated)).toEqual(new Map());
    expect(register).toHaveBeenCalledWith('new.ttf', undefined);
  });

  test.each([
    [{ ...font, path: ' ' }, /both/],
    [{ ...font, path: ' font.ttf ' }, /Duplicate/],
    [{ ...image, url: 'invalid' }, /URL/],
    [{ ...image, path: 'sRGB_IEC61966_2_1.icc' }, /reserved/],
  ])('validates %o before fetching', async (row, message) => {
    await expect(apply([font, row])).rejects.toThrow(message);
    expect(download).not.toHaveBeenCalled();
  });

  test('keeps existing registrations if a download fails', async () => {
    download.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(
      apply([font, image], new Map([['old', font.url]])),
    ).rejects.toThrow(/font.ttf.*404/);
    expect(register).not.toHaveBeenCalled();
    download.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(apply([font])).rejects.toThrow(/CORS/);
    expect(register).not.toHaveBeenCalled();
  });

  test('cancel prevents late responses from changing registrations', async () => {
    const pending = apply([font]);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(register).not.toHaveBeenCalled();
  });
});

describe('playground example assets', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('shadows a user file and restores its bytes without downloading it again', async () => {
    const files = new Map();
    const store = createAssetStore((path, data) => {
      if (data) files.set(path, data);
      else files.delete(path);
    });
    const { signal } = new AbortController();
    const fetchFile = vi
      .fn()
      .mockImplementation(async (url) => new Response(url));
    vi.stubGlobal('fetch', fetchFile);
    const user = { path: 'fish.png', url: 'https://example.org/custom.png' };
    const fish = { path: 'fish.png', url: 'https://example.org/fish.png' };
    await store.setUser([user], signal);
    const original = files.get(user.path);
    await store.setExample([fish, image], signal);
    expect(files.get(user.path)).not.toBe(original);
    expect(store.files.get(user.path)).toBe(fish.url);
    await expect(store.setUser([user], signal)).rejects.toThrow(/provided/);
    await store.setUser([font], signal);
    await store.setExample([], signal);
    expect(files.get(user.path)).toBe(original);
    expect(files.has(image.path)).toBe(false);
    expect(files.has(font.path)).toBe(true);
    expect(fetchFile).toHaveBeenCalledTimes(4);
  });

  test('failed or superseded example loads leave the registry untouched', async () => {
    const register = vi.fn();
    const store = createAssetStore(register);
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(new Response('file')),
    );
    await expect(store.setExample([image], controller.signal)).rejects.toThrow(
      /offline/,
    );
    const pending = store.setExample([image], controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(store.files.size).toBe(0);
    expect(register).not.toHaveBeenCalled();
  });
});
