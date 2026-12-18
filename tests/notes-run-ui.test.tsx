// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';

const LINK = 'https://example.com/watch?v=abc';
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

const server = (health: Record<string, unknown>) =>
  vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/health') return reply(health);
    if (url === '/api/notes') return reply({ text: `try ${LINK}`, rev: 1 });
    if (url === '/api/jobs' && init?.method === 'POST') return reply({ id: 'job1' });
    return new Response('{}', { status: 404 });
  });
const posts = (mock: ReturnType<typeof server>) => mock.mock.calls.filter((c) => c[0] === '/api/jobs' && c[1]?.method === 'POST');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'EventSource',
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('running a note link', () => {
  it('offers Run here in the container and starts the download once', async () => {
    const fetchMock = server({ ok: true, loggedIn: true, authRequired: false });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /notes/i }));
    await userEvent.click(await screen.findByRole('button', { name: `Run ${LINK} here` }));
    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(String(posts(fetchMock)[0][1]!.body)).toContain(LINK);
    expect((screen.getByRole('textbox', { name: 'Media URL' }) as HTMLInputElement).value).toBe(LINK);

    // Leaving the tab and coming back must not run it again.
    await userEvent.click(screen.getByRole('button', { name: /notes/i }));
    await userEvent.click(screen.getByRole('button', { name: `Use ${LINK}` }));
    await screen.findByRole('button', { name: /^Run here$/ });
    expect(posts(fetchMock)).toHaveLength(1);
  });

  it('has no Run here without a container', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    localStorage.setItem('dl-commander-notes', LINK);
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /notes/i }));
    expect(screen.queryByRole('button', { name: /here$/ })).toBeNull();
  });
});
