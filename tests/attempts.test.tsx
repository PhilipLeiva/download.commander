// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { attemptsFor, linkState } from '../lib/attempts';
import type { HistoryEntry } from '../lib/history';
import type { JobSummary } from '../lib/runner';

const LINK = 'https://example.com/watch?v=abc';
const job = (startedAt: number, status: JobSummary['status'], extra: Partial<JobSummary> = {}): JobSummary => ({
  id: String(startedAt),
  url: LINK,
  status,
  startedAt,
  exitCode: null,
  ...extra,
});
const saved = (at: number, via: HistoryEntry['via'], url = LINK): HistoryEntry => ({ at, url, via, command: 'yt-dlp' });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('attempts for a saved link', () => {
  it('merges runs and copies, newest first, ignoring tracking parameters and other links', () => {
    const list = attemptsFor(
      LINK,
      [job(1, 'failed', { error: 'ERROR: gone' }), job(9, 'cancelled', { url: 'https://example.com/other' })],
      [saved(3, 'copy', `${LINK}&utm_source=x`), saved(2, 'run')],
    );
    expect(list.map((a) => [a.at, a.via, a.status])).toEqual([
      [3, 'copy', undefined],
      [1, 'run', 'failed'],
    ]);
    expect(linkState(list)).toBe('unknown');
  });

  it('counts a link as downloaded even if a later run failed, and keeps a run whose job is gone', () => {
    expect(linkState(attemptsFor(LINK, [job(2, 'failed'), job(1, 'done')], []))).toBe('done');
    expect(attemptsFor(LINK, [], [saved(1, 'run')])).toEqual([{ at: 1, via: 'run' }]);
    expect(linkState([])).toBe('untried');
  });

  it('shows the state and the reason in Notes', async () => {
    const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/health') return reply({ ok: true, loggedIn: true, authRequired: false });
        if (url === '/api/notes') return reply({ text: `${LINK} https://example.com/new`, rev: 1 });
        if (url === '/api/jobs') return reply([job(1, 'failed', { error: 'ERROR: Video unavailable' })]);
        if (url === '/api/history') return reply({ entries: [] });
        return new Response('{}', { status: 404 });
      }),
    );
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /notes/i }));
    expect(await screen.findByText('Failed')).toBeTruthy();
    expect(screen.getByText('ERROR: Video unavailable')).toBeTruthy();
    expect(screen.getByText('Not tried yet')).toBeTruthy();
  });
});
