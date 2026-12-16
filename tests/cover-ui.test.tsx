// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CoverPicker from '../components/CoverPicker';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const picture = (type = 'image/png', size = 10) => new File([new Uint8Array(size)], 'cover.png', { type });

describe('change cover', () => {
  it('is offered for audio files only', () => {
    const { container, rerender } = render(<CoverPicker file="a/song.mp3" onSaved={() => undefined} />);
    expect(screen.getByRole('button', { name: /Change cover/ })).toBeTruthy();
    rerender(<CoverPicker file="a/clip.mp4" onSaved={() => undefined} />);
    expect(container.textContent).toBe('');
  });

  it('sends the picture as it is and hands the new tags on', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ tags: { title: 'T' }, hasArtwork: true })),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<CoverPicker file="a/song.mp3" onSaved={onSaved} />);
    await user.upload(screen.getByLabelText('Cover picture'), picture());
    expect(fetchMock.mock.calls[0][0]).toBe('/api/artwork?path=a%2Fsong.mp3');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'image/png' } });
    expect(onSaved).toHaveBeenCalledWith({ tags: { title: 'T' }, hasArtwork: true });
    expect((await screen.findByRole('status')).textContent).toMatch(/Cover saved/);
  });

  it('refuses the wrong kind or size before sending, and shows what the container says', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ error: 'That picture could not be read. Try another JPEG or PNG.' }), { status: 422 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<CoverPicker file="a/song.mp3" onSaved={() => undefined} />);
    await user.upload(screen.getByLabelText('Cover picture'), picture('image/gif'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/JPEG or PNG/);
    await user.upload(screen.getByLabelText('Cover picture'), picture('image/png', 9 * 1024 * 1024));
    expect((await screen.findByRole('alert')).textContent).toMatch(/larger than 8 MB/);
    expect(fetchMock).not.toHaveBeenCalled();
    await user.upload(screen.getByLabelText('Cover picture'), picture());
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be read/);
  });
});
