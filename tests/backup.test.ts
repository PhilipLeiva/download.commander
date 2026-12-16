import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runBackup } from '../server/backup';

let root: string;
const dir = (name: string) => join(root, name);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dlc-backup-'));
  mkdirSync(dir('data'));
  mkdirSync(dir('downloads/album'), { recursive: true });
  writeFileSync(dir('data/notes.json'), '{"text":"hi","rev":1}');
  writeFileSync(dir('downloads/album/song.mp3'), 'audio');
  writeFileSync(dir('downloads/half.mp3.part'), 'partial');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const run = (minute: number) =>
  runBackup({
    backupDir: dir('out'),
    dataDir: dir('data'),
    downloadDir: dir('downloads'),
    settings: '{"format":"dl-commander-settings"}',
    now: new Date(Date.UTC(2026, 0, 1, 0, minute)),
  });

describe('runBackup', () => {
  it('copies data, downloads and settings with checksums, skipping partial files', async () => {
    const { name, files } = await run(1);
    expect(files).toBe(3);
    const at = (p: string) => dir(`out/${name}/${p}`);
    expect(readFileSync(at('downloads/album/song.mp3'), 'utf8')).toBe('audio');
    expect(existsSync(at('downloads/half.mp3.part'))).toBe(false);
    expect(readFileSync(at('manifest.sha256'), 'utf8')).toContain('  data/notes.json\n');
  });

  it('keeps only the two newest and leaves other folders alone', async () => {
    mkdirSync(dir('out/mine'), { recursive: true });
    const names = [await run(1), await run(2), await run(3)].map((r) => r.name);
    expect(readdirSync(dir('out')).sort()).toEqual([names[1], names[2], 'mine']);
  });

  it('counts backups made under the old app name, oldest first by date', async () => {
    const old = ['dl-commander-app-20260101-000000000', 'dl-commander-app-20270101-000000000'];
    for (const n of old) mkdirSync(dir(`out/${n}`), { recursive: true });
    const { name } = await run(1);
    expect(name).toMatch(/^housecast-app-/);
    expect(readdirSync(dir('out')).sort()).toEqual([old[1], name]);
  });

  it('keeps nothing from a run that fails verification, and does not prune', async () => {
    const good = [await run(1), await run(2)].map((r) => r.name);
    writeFileSync(dir('data/notes.json'), 'not json');
    await expect(run(3)).rejects.toThrow();
    expect(readdirSync(dir('out')).sort()).toEqual(good);
  });
});
