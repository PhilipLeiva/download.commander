import { readFileSync, existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { urlFromHash } from '../lib/incoming';
import { DEFAULT_SERVER, buildTarget, normalizeServer } from '../extension/target.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** Loads the background script against a fake WebExtension API and returns its listeners. */
const loadBackground = async (stored: Record<string, string> = {}) => {
  const on: Record<string, (...args: unknown[]) => unknown> = {};
  const listen = (name: string) => ({ addListener: (fn: (...args: unknown[]) => unknown) => void (on[name] = fn) });
  const api = {
    runtime: { onInstalled: listen('installed') },
    contextMenus: { onClicked: listen('menu'), create: vi.fn(), removeAll: vi.fn() },
    action: { onClicked: listen('button'), setBadgeText: vi.fn(), setTitle: vi.fn() },
    storage: { local: { get: vi.fn(async () => stored) } },
    tabs: { create: vi.fn() },
  };
  vi.stubGlobal('browser', api);
  // @ts-expect-error plain script without types
  await import('../extension/background.js');
  return { api, on };
};

describe('Firefox extension', () => {
  it('builds an address the app can read back', () => {
    const link = 'https://example.com/watch?v=a&list=b#c';
    const target = buildTarget(DEFAULT_SERVER, link)!;
    expect(urlFromHash(new URL(target).hash)).toBe(link);
    expect(buildTarget(DEFAULT_SERVER, 'about:config')).toBeNull();
  });

  it('tidies the server address', () => {
    expect(normalizeServer(' https://dl.example.com/app/ ')).toBe('https://dl.example.com/app');
    expect(normalizeServer('localhost:8080')).toBeNull();
    expect(normalizeServer('ftp://example.com')).toBeNull();
  });

  it('toolbar button sends the page; the menu prefers a link over the page', async () => {
    const { api, on } = await loadBackground({ server: 'https://dl.example.com' });
    await on.button({ url: 'https://example.com/page', index: 2 });
    on.menu({ menuItemId: 'send-to-download-commander', linkUrl: 'https://example.com/link', pageUrl: 'https://example.com/page' });
    await vi.waitFor(() => expect(api.tabs.create).toHaveBeenCalledTimes(2));
    expect(api.tabs.create.mock.calls[0][0]).toEqual({ url: buildTarget('https://dl.example.com', 'https://example.com/page'), index: 3 });
    expect(api.tabs.create.mock.calls[1][0]).toEqual({ url: buildTarget('https://dl.example.com', 'https://example.com/link') });
  });

  it('flags a page that cannot be sent instead of opening a tab', async () => {
    const { api, on } = await loadBackground();
    await on.button({ url: 'about:addons', index: 0 });
    await vi.waitFor(() => expect(api.action.setBadgeText).toHaveBeenCalledWith({ text: '!' }));
    expect(api.tabs.create).not.toHaveBeenCalled();
  });

  it('manifest only names files that exist', () => {
    const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
    for (const file of [...manifest.background.scripts, manifest.options_ui.page, manifest.action.default_icon])
      expect(existsSync(`extension/${file}`)).toBe(true);
  });
});
