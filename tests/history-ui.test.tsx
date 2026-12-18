// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HistoryPanel from '../components/HistoryPanel';
import LinkCheck from '../components/LinkCheck';
import type { HistoryEntry } from '../lib/history';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const entry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: 1_700_000_000_000,
  url: 'https://example.com/a',
  command: 'c',
  via: 'run',
  ...over,
});
const noop = () => undefined;

describe('history panel', () => {
  it('shows the title, who and how long, puts pinned links first, and passes the entry on', async () => {
    const user = userEvent.setup();
    const onUse = vi.fn();
    const onPin = vi.fn();
    const onRemove = vi.fn();
    const plain = entry({ url: 'https://example.com/plain' });
    const titled = entry({ info: { title: 'A song', uploader: 'The Band', duration: 215 }, pinned: true, options: { isAudioOnly: false } });
    render(
      <HistoryPanel history={[plain, titled]} where="container" keep onUse={onUse} onPin={onPin} onRemove={onRemove} onClear={noop} />,
    );
    expect(screen.getByText(/History \(2, 1 pinned\)/)).toBeTruthy();
    expect(screen.getByText(/The Band · 3:35/)).toBeTruthy();
    expect(screen.getByText(/Kept on your container/)).toBeTruthy();
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('A song'); // pinned first
    expect(rows[1].textContent).toContain('https://example.com/plain');

    await user.click(screen.getAllByRole('button', { name: 'Use again' })[0]);
    expect(onUse).toHaveBeenCalledWith(titled);
    // one text color only: with two, the stylesheet's order decides and the grey one won
    const colors = (name: string) => screen.getByRole('button', { name }).className.match(/(?<!\S)text-\w+-\d+/g);
    expect(colors('Unpin A song')).toEqual(['text-amber-300']);
    expect(colors('Pin https://example.com/plain')).toEqual(['text-slate-400']);
    await user.click(screen.getByRole('button', { name: 'Unpin A song' }));
    expect(onPin).toHaveBeenCalledWith(titled, false);
    await user.click(screen.getByRole('button', { name: 'Pin https://example.com/plain' }));
    expect(onPin).toHaveBeenCalledWith(plain, true);
    await user.click(screen.getByRole('button', { name: 'Remove A song' }));
    expect(onRemove).toHaveBeenCalledWith(titled);
  });

  it('shows the pictures the container keeps, and loads nothing in a browser-only history', () => {
    const list = [entry({ info: { title: 'A song', thumb: 'a'.repeat(32) } }), entry({ url: 'https://example.com/plain' })];
    const panel = (where: 'container' | 'browser') => (
      <HistoryPanel history={list} where={where} keep onUse={noop} onPin={noop} onRemove={noop} onClear={noop} />
    );
    const { container, rerender } = render(panel('container'));
    expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual([`/api/thumb?id=${'a'.repeat(32)}`]);
    rerender(panel('browser'));
    expect(container.querySelector('img')).toBeNull();
  });

  it('says when history is off, and stays out of the way when there is nothing to show', () => {
    const { container, rerender } = render(
      <HistoryPanel history={[]} where="browser" keep onUse={noop} onPin={noop} onRemove={noop} onClear={noop} />,
    );
    expect(container.textContent).toBe('');
    rerender(<HistoryPanel history={[entry()]} where="browser" keep={false} onUse={noop} onPin={noop} onRemove={noop} onClear={noop} />);
    expect(screen.getByText(/History is off in Settings/)).toBeTruthy();
    expect(screen.getByText(/Stored only in this browser/)).toBeTruthy();
  });
});

describe('link check', () => {
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  it('asks the container and shows what the site says; only with a container and a link', async () => {
    const user = userEvent.setup();
    const onInfo = vi.fn();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => answer(200, { title: 'Mix', uploader: 'DJ', count: 3 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container, rerender } = render(<LinkCheck url="" enabled cookies={false} onInfo={onInfo} />);
    expect(container.textContent).toBe('');
    rerender(<LinkCheck url="https://example.com/p" enabled={false} cookies={false} onInfo={onInfo} />);
    expect(container.textContent).toBe('');
    rerender(<LinkCheck url=" https://example.com/p " enabled cookies={false} onInfo={onInfo} />);
    await user.click(screen.getByRole('button', { name: /Check link/ }));
    expect(onInfo).toHaveBeenCalledWith('https://example.com/p', { title: 'Mix', uploader: 'DJ', count: 3 });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ url: 'https://example.com/p', useCookiesFile: false });
    rerender(
      <LinkCheck url="https://example.com/p" enabled cookies={false} known={{ title: 'Mix', uploader: 'DJ', count: 3 }} onInfo={onInfo} />,
    );
    expect(screen.getByText('Mix')).toBeTruthy();
    expect(screen.getByText(/DJ · 3 items/)).toBeTruthy();
  });

  it('tries cookies.txt once when the site wants a sign-in, and shows an error for that link only', async () => {
    const user = userEvent.setup();
    const onInfo = vi.fn();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(502, { error: 'The site wants a sign-in. Try with cookies.txt.' }))
      .mockResolvedValueOnce(answer(200, { title: 'Private' }));
    vi.stubGlobal('fetch', fetchMock);
    const { rerender } = render(<LinkCheck url="https://example.com/s" enabled cookies onInfo={onInfo} />);
    await user.click(screen.getByRole('button', { name: /Check link/ }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).useCookiesFile).toBe(true);
    expect(onInfo).toHaveBeenCalledWith('https://example.com/s', { title: 'Private' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer(502, { error: 'Could not read that link.' })),
    );
    await user.click(screen.getByRole('button', { name: /Check link/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not read that link.');
    rerender(<LinkCheck url="https://example.com/other" enabled cookies onInfo={onInfo} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
