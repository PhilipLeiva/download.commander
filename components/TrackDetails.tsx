import React, { useState } from 'react';
import type { Candidate, LookupResult } from '../lib/lookup';
import { lookupTags, saveTags } from '../lib/runner';
import { MAX_TAG_LENGTH, TAG_FIELDS, type MediaInfo, type Tags } from '../lib/tags';

interface Props {
  file: string;
  info: MediaInfo;
  artworkUrl?: string;
  onSaved: (info: MediaInfo) => void;
}

/** Large cover art and the file's tags, editable. Give it a `key` per file so the form starts fresh. */
const TrackDetails: React.FC<Props> = ({ file, info, artworkUrl, onSaved }) => {
  const [edits, setEdits] = useState<Tags>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const changes = Object.fromEntries(Object.entries(edits).filter(([k, v]) => v.trim() !== (info.tags[k as keyof Tags] ?? ''))) as Tags;
  const dirty = Object.keys(changes).length > 0;
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<LookupResult | null>(null);
  // Search for what the form shows, so a messy title can be corrected and looked up again.
  const title = (edits.title ?? info.tags.title ?? file.replace(/^.*\//, '').replace(/\.[^.]+$/, '')).trim();
  const artist = (edits.artist ?? info.tags.artist ?? '').trim();

  const search = async () => {
    setSearching(true);
    setResults(null);
    setMessage(null);
    try {
      setResults(await lookupTags(artist, title));
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Lookup failed', ok: false });
    } finally {
      setSearching(false);
    }
  };

  const use = (c: Candidate) => {
    setEdits((prev) => ({ ...prev, ...c.tags }));
    setResults(null);
    setMessage({ text: 'Filled in. Check the fields, then Save to file.', ok: true });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const saved = await saveTags(file, changes);
      setEdits({});
      setMessage({ text: 'Saved to the file.', ok: true });
      onSaved(saved);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Could not save', ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} aria-label="Track details" className="mb-3 max-h-72 overflow-auto flex flex-col sm:flex-row gap-3">
      {info.hasArtwork && artworkUrl && (
        <img src={artworkUrl} alt="Cover art" className="self-center sm:self-start w-40 h-40 shrink-0 rounded object-contain bg-black" />
      )}
      <div className="flex-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TAG_FIELDS.map(({ key, label }) => (
            <label key={key} className="flex flex-col gap-0.5 text-slate-400">
              {label}
              <input
                value={edits[key] ?? info.tags[key] ?? ''}
                onChange={(e) => setEdits((prev) => ({ ...prev, [key]: e.target.value }))}
                maxLength={MAX_TAG_LENGTH}
                className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-slate-200 focus:border-emerald-500 focus:outline-none"
              />
            </label>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={!dirty || busy}
            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-default"
          >
            {busy ? 'Saving…' : 'Save to file'}
          </button>
          <button
            type="button"
            onClick={search}
            disabled={searching || busy || !title}
            title="Sends the title and artist above to Apple and MusicBrainz"
            className="px-3 py-1 rounded border border-slate-600 text-slate-200 hover:border-slate-400 cursor-pointer disabled:opacity-50 disabled:cursor-default"
          >
            {searching ? 'Looking up…' : 'Look up tags'}
          </button>
          {message && (
            <span role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-green-400' : 'text-red-400'}>
              {message.text}
            </span>
          )}
        </div>
        {results && (
          <div className="mt-2">
            {results.unavailable.length > 0 && (
              <p className="text-amber-400">Could not reach {results.unavailable.join(' and ')}. Try again in a moment.</p>
            )}
            {results.candidates.length === 0 ? (
              <p role="status" className="text-slate-400">
                No matches. Try a shorter title or a different artist.
              </p>
            ) : (
              <ul aria-label="Lookup results" className="divide-y divide-slate-700">
                {results.candidates.map((c, i) => (
                  <li key={i} className="flex items-center gap-2 py-1">
                    <div className="flex-1">
                      <span className="text-slate-200">
                        {c.tags.title} · {c.tags.artist}
                      </span>
                      <span className="block text-slate-400">
                        {[c.tags.album, c.tags.date, c.tags.genre, c.tags.track && `track ${c.tags.track}`, c.source]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {!(c.titleMatches && c.artistMatches) && (
                        <span className="block text-amber-400">
                          Different {[!c.titleMatches && 'title', !c.artistMatches && 'artist'].filter(Boolean).join(' and ')}: may be
                          another song or version
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => use(c)}
                      aria-label={`Use ${c.tags.title} from ${c.tags.album ?? c.source}`}
                      className="px-2 py-1 rounded border border-slate-600 text-slate-200 hover:border-emerald-500 cursor-pointer"
                    >
                      Use
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </form>
  );
};

export default TrackDetails;
