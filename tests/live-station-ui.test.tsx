// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY_FEEDBACK_MS } from '../components/CopyButton';
import LiveStation from '../components/LiveStation';
import type { Station } from '../hooks/useStation';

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
