// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY_FEEDBACK_MS } from '../components/CopyButton';
import LiveStation from '../components/LiveStation';
import type { Station } from '../hooks/useStation';
import type { StreamHealth } from '../lib/runner';

const station: Station = {
  status: {
    live: false,
    publicUrl: 'https://radio.example.com',
    port: 8002,
    pagePath: '/listen/abc/',
    path: '/abc/live.mp3',
    next: [],
  } as unknown as Station['status'],
  error: '',
  send: vi.fn(),
};

const stubClipboard = (writeText?: (text: string) => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText && { writeText } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  stubClipboard();
});

const click = async (name: RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const said = () =>
  screen
    .getAllByRole('status')
    .map((el) => el.textContent)
    .join('');

describe('stream health', () => {
  const show = (health: StreamHealth) => {
    const status = { ...station.status!, live: true, name: 'Mix', title: 'Song', health };
    render(<LiveStation station={{ ...station, status }} playlists={[]} />);
  };
  const levels = [
    { name: 'High', listeners: 2 },
    { name: 'Medium', listeners: 0 },
    { name: 'Low', listeners: 1 },
  ];

  it('says that all is well, and who listens on a lower quality', () => {
    show({ state: 'good', ahead: 7.6, problems: [], levels });
    expect(said()).toBe('Stream is healthy'); // without the seconds, which would be read out again and again
    expect(screen.getByText(/8 s in hand/)).toBeTruthy();
    expect(screen.getByText(/1 on Low/).textContent).not.toMatch(/High|Medium/);
    expect(screen.queryByText(/problem/i)).toBeNull();
  });

  it('warns while it reconnects and lists what went wrong', () => {
    const problems = [
      { text: 'Lost the connection to the streaming server', times: 2, ago: 20 },
      { text: 'Skipped a file that hung: a.mp3', times: 1, ago: 600 },
    ];
    show({ state: 'down', ahead: null, problems, levels: [] });
    expect(said()).toMatch(/^Reconnecting/);
    expect(screen.queryByText(/in hand/)).toBeNull();
    expect(screen.getByText(/Last problem: Lost the connection/).textContent).toMatch(/just now/);
    const items = screen.getByRole('list', { name: /problems/i, hidden: true }).textContent;
    expect(items).toMatch(/2 times/);
    expect(items).toMatch(/a\.mp3 · 10 min ago/);
  });
});

describe('listen link', () => {
  it('opens the listener page in a new tab', () => {
    render(<LiveStation station={station} playlists={[]} />);
    const link = screen.getByRole('link', { name: /open player/i });
    expect(link.getAttribute('href')).toBe('https://radio.example.com/listen/abc/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('confirms the copy on the button that was pressed, then goes back', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(<LiveStation station={station} playlists={[]} />);
    await click(/^copy link$/i);
    expect(writeText).toHaveBeenCalledWith('https://radio.example.com/listen/abc/');
    expect(said()).toBe('Listen link copied');
    expect(screen.getByRole('button', { name: /^copied$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /copy audio link/i })).toBeTruthy();
    act(() => vi.advanceTimersByTime(COPY_FEEDBACK_MS));
    expect(said()).toBe('');
    expect(screen.getByRole('button', { name: /^copy link$/i })).toBeTruthy();
  });

  it('says when nothing was copied, as on a plain http address with no clipboard', async () => {
    stubClipboard();
    render(<LiveStation station={station} playlists={[]} />);
    await click(/copy audio link/i);
    expect(said()).toMatch(/could not copy/i);
    expect(screen.getByRole('button', { name: /not copied/i })).toBeTruthy();
  });
});
