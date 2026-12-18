// The notepad: one text kept in DATA_DIR/notes.json, saved with a revision so a stale page cannot overwrite a newer one.
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findLinks, NOTES_MAX_CHARS, type Notes } from '../lib/notes.ts';
import { readJson } from './json.ts';
import type { ServerConfig } from './config.ts';
import { send } from './http.ts';

export const createNotes = (cfg: ServerConfig) => {
  const notesFile = cfg.dataDir ? join(cfg.dataDir, 'notes.json') : '';
  /** Throws if the file exists but cannot be read, so that it is never overwritten with an empty notepad. */
  const readNotes = (): Notes => {
    if (!existsSync(notesFile)) return { text: '', rev: 0 };
    const raw = JSON.parse(readFileSync(notesFile, 'utf8')) as Partial<Notes> | null;
    if (typeof raw?.text !== 'string' || typeof raw.rev !== 'number') throw new Error('notes.json is not valid');
    return { text: raw.text, rev: raw.rev };
  };

  /** Append a link that keeps failing to the notes, unless it is already there. Returns whether it was added. */
  const noteFailedLink = (url: string, tries: number): boolean => {
    if (!notesFile) return false;
    try {
      const { text, rev } = readNotes();
      if (findLinks(text).includes(url) || text.split(/\s+/).includes(url)) return false;
      const line = `${url} (failed ${tries} times, ${new Date().toISOString().slice(0, 10)})`;
      const next: Notes = { text: `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`, rev: rev + 1 };
      if (next.text.length > NOTES_MAX_CHARS) return false;
      writeNotes(next);
      return true;
    } catch (e) {
      console.error('Could not add a failed link to the notes:', (e as Error).message);
      return false;
    }
  };

  const writeNotes = (next: Notes) => {
    mkdirSync(cfg.dataDir, { recursive: true });
    writeFileSync(`${notesFile}.tmp`, JSON.stringify(next));
    renameSync(`${notesFile}.tmp`, notesFile);
  };

  const handleNotes = async (req: IncomingMessage, res: ServerResponse) => {
    if (!notesFile) return send(res, 404, { error: 'No data folder to keep notes in' });
    if (req.method === 'GET') return send(res, 200, readNotes());
    if (!(req.headers['content-type'] ?? '').startsWith('application/json'))
      return send(res, 415, { error: 'Content-Type must be application/json' });
    let body: Partial<Notes> | null;
    try {
      // Room for the longest notepad with every character escaped.
      body = (await readJson(req, NOTES_MAX_CHARS * 6 + 1024)) as Partial<Notes> | null;
    } catch (e) {
      return send(res, 400, { error: (e as Error).message });
    }
    if (typeof body?.text !== 'string' || body.text.length > NOTES_MAX_CHARS) return send(res, 400, { error: 'Invalid notes' });
    // No await between reading and writing: two saves cannot interleave.
    const current = readNotes();
    if (body.rev !== current.rev) return send(res, 409, { error: 'The notes were changed somewhere else' });
    const next: Notes = { text: body.text, rev: current.rev + 1 };
    writeNotes(next);
    return send(res, 200, { rev: next.rev });
  };

  return { handle: handleNotes, noteFailedLink };
};

export type NoteStore = ReturnType<typeof createNotes>;
