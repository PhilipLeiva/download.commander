import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSchedule } from '../server/schedule';

let dir = '';
let file = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dlc-plan-'));
  file = join(dir, 'schedule.json');
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});
const MIN = 60_000;

it('fires once at the time, survives a restart, and can be cancelled', () => {
  const fire = vi.fn();
  const planned = { at: Date.now() + 90 * MIN, playlistId: 'p' };
  const first = createSchedule(file, fire);
  first.set(planned);
  first.close();

  const again = createSchedule(file, fire);
  expect(again.get()).toEqual(planned);
  vi.advanceTimersByTime(89 * MIN);
  expect(fire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2 * MIN);
  expect(fire.mock.calls).toEqual([[planned]]);
  expect([again.get(), readFileSync(file, 'utf8')]).toEqual([undefined, 'null']);

  again.set({ at: Date.now() + MIN, playlistId: 'p' });
  again.set(undefined);
  vi.advanceTimersByTime(5 * MIN);
  expect(fire).toHaveBeenCalledTimes(1);
});

it('starts a little late after a restart, but drops a plan that is long past or unreadable', () => {
  const fire = vi.fn();
  const save = (text: string) => writeFileSync(file, text);
  save(JSON.stringify({ at: Date.now() - 5 * MIN, playlistId: 'p' }));
  createSchedule(file, fire);
  vi.advanceTimersByTime(4000);
  expect(fire).not.toHaveBeenCalled(); // the streaming server gets a moment to come up
  vi.advanceTimersByTime(2000);
  expect(fire).toHaveBeenCalledTimes(1);
  for (const bad of [JSON.stringify({ at: Date.now() - 11 * MIN, playlistId: 'p' }), '{', 'null', '{"at":"x"}']) {
    save(bad);
    expect(createSchedule(file, fire).get()).toBeUndefined();
  }
});
