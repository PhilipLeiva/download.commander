// "Back up now": copies the notes, job history, downloads and the page's settings into a mounted folder.
// Every copy is checked against its source by SHA-256; only a verified backup is kept, then old ones are removed.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { EDIT_PREFIX } from './tags.ts';

export const BACKUPS_KEPT = 2;
const PREFIX = 'housecast-app-';
// Backups made before the app was renamed carry the old prefix and still count towards the ones kept.
const NAME = /^(?:housecast|dl-commander)-app-(\d{8}-\d{9})$/;
const stampOf = (name: string) => NAME.exec(name)?.[1] ?? '';

export interface BackupResult {
  name: string;
  files: number;
  bytes: number;
}

const sha256 = async (path: string): Promise<{ hash: string; size: number }> => {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
    size += (chunk as Buffer).length;
  }
  return { hash: hash.digest('hex'), size };
};

/** Regular files under `dir`, without partial downloads and temporary files. Links are not followed. */
const filesIn = async (dir: string): Promise<string[]> => {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesIn(full)));
    else if (e.isFile() && !/\.(part|ytdl|tmp)$/.test(e.name) && !e.name.startsWith(EDIT_PREFIX)) out.push(full);
  }
  return out;
};

export const runBackup = async (opts: {
  backupDir: string;
  dataDir: string;
  downloadDir: string;
  /** The page's exported settings, which only the browser has. */
  settings?: string;
  now?: Date;
}): Promise<BackupResult> => {
  const stamp = (opts.now ?? new Date())
    .toISOString()
    .replace(/[-:.Z]/g, '')
    .replace('T', '-');
  const name = PREFIX + stamp;
  const work = join(opts.backupDir, `${name}.partial`);
  const manifest: string[] = [];
  let bytes = 0;
  try {
    await mkdir(work, { recursive: true });

    const copy = async (source: string, rel: string) => {
      const target = join(work, rel);
      await mkdir(dirname(target), { recursive: true });
      // Twice: a file saved during the copy would make the first comparison fail.
      for (let attempt = 1; ; attempt++) {
        const before = await sha256(source);
        await copyFile(source, target);
        if ((await sha256(target)).hash === before.hash) {
          if (rel.startsWith('data/') && rel.endsWith('.json')) JSON.parse(await readFile(target, 'utf8'));
          manifest.push(`${before.hash}  ${rel}`);
          bytes += before.size;
          return;
        }
        if (attempt === 2) throw new Error(`Verification failed, the copy differs: ${rel}`);
      }
    };

    for (const [folder, dir] of [
      ['data', opts.dataDir],
      ['downloads', opts.downloadDir],
    ]) {
      if (!dir) continue;
      for (const file of await filesIn(dir)) await copy(file, `${folder}/${relative(dir, file).split(sep).join('/')}`);
    }

    if (opts.settings) {
      const target = join(work, 'settings.json');
      await writeFile(target, opts.settings);
      const written = await sha256(target);
      if (written.hash !== createHash('sha256').update(opts.settings).digest('hex')) throw new Error('Verification failed: settings.json');
      manifest.push(`${written.hash}  settings.json`);
      bytes += written.size;
    }

    await writeFile(join(work, 'manifest.sha256'), manifest.map((l) => `${l}\n`).join(''));
    await rename(work, join(opts.backupDir, name));
  } catch (e) {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }

  // Only folders named by this function are ever removed.
  const old = (await readdir(opts.backupDir, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && NAME.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => stampOf(a).localeCompare(stampOf(b)))
    .slice(0, -BACKUPS_KEPT);
  for (const dir of old) await rm(join(opts.backupDir, dir), { recursive: true, force: true });

  return { name, files: manifest.length, bytes };
};
