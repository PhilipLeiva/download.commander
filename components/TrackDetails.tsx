import React, { useState } from 'react';
import { saveTags } from '../lib/runner';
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
          {message && (
            <span role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-green-400' : 'text-red-400'}>
              {message.text}
            </span>
          )}
        </div>
      </div>
    </form>
  );
};

export default TrackDetails;
