// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FileList from '../components/FileList';
import type { Player } from '../hooks/usePlayer';

afterEach(cleanup);

const player = { current: undefined, play: vi.fn(), enqueue: vi.fn() } as unknown as Player;
const files = [
  { path: 'a/one.mp3', size: 1_048_576, modified: 2 },
  { path: 'two.mp3', size: 2_097_152, modified: 1 },
];

describe('deleting a downloaded file', () => {
  it('asks first, says where it goes, and only then moves it', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn(async () => null);
    render(<FileList files={files} player={player} onDelete={onDelete} />);
    await user.click(screen.getByRole('button', { name: 'Delete a/one.mp3' }));
    expect(onDelete).not.toHaveBeenCalled();
    const confirm = screen.getByRole('group', { name: /Confirm deleting one\.mp3/ });
    expect(confirm.textContent).toMatch(/\.trash/);
    await user.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('group', { name: /Confirm deleting/ })).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete a/one.mp3' }));
    await user.click(screen.getByRole('button', { name: 'Move to trash' }));
    expect(onDelete).toHaveBeenCalledWith('a/one.mp3');
    expect(screen.queryByRole('group', { name: /Confirm deleting/ })).toBeNull();
  });

  it('shows why a file could not be moved, and has no delete button without the handler', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <FileList files={files} player={player} onDelete={async () => 'This file is being saved. Try again in a moment.'} />,
    );
    await user.click(screen.getByRole('button', { name: 'Delete two.mp3' }));
    await user.click(screen.getByRole('button', { name: 'Move to trash' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/being saved/);
    rerender(<FileList files={files} player={player} />);
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });
});
