import React, { useEffect, useRef, useState } from 'react';
import { HiArrowUturnLeft, HiChevronRight, HiMagnifyingGlass, HiMusicalNote } from 'react-icons/hi2';
import type { Candidate, LookupResult } from '../lib/lookup';
import { lookupLyrics, lookupTags, saveLrc, saveTags } from '../lib/runner';
import type { LyricsCandidate, LyricsLookupResult } from '../lib/lyricsLookup';
import { parseLrc, toPlainText } from '../lib/lyrics';
import { maxLength, TAG_FIELDS, type MediaInfo, type Tags } from '../lib/tags';
import CoverPicker from './CoverPicker';
import { button } from './ui';

interface Props {
  file: string;
  info: MediaInfo;
  artworkUrl?: string;
  onSaved: (info: MediaInfo) => void;
  /** Length of the track in seconds, when known: it picks the right recording among lyrics results. */
  duration?: number;
  /** A `.lrc` file was written beside the track. */
  onLrcSaved?: () => void;
}

/** Fields behind "More fields": rarely filled in, so they do not crowd the common ones. */
const EXTRA: readonly string[] = ['album_artist', 'composer', 'comment'];
const WIDE: readonly string[] = ['title', 'comment'];
/** Long text: has its own box under the fields. */
const LONG: readonly string[] = ['lyrics'];
const SECONDARY = button('secondary', 'sm');

/** Cover art and the file's tags, editable. Give it a `key` per file so the form starts fresh. */
const TrackDetails: React.FC<Props> = ({ file, info, artworkUrl, onSaved, duration, onLrcSaved }) => {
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

  const [findingLyrics, setFindingLyrics] = useState(false);
  const [lyricsResults, setLyricsResults] = useState<LyricsLookupResult | null>(null);

  const findLyrics = async () => {
    setFindingLyrics(true);
    setLyricsResults(null);
    setMessage(null);
    try {
      setLyricsResults(await lookupLyrics(artist, title, duration));
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Lookup failed', ok: false });
    } finally {
      setFindingLyrics(false);
    }
  };

  // The panel is short: bring the answers into view so a lookup never seems to have done nothing.
  const lyricsList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!lyricsResults) return;
    let live = true;
    const list = lyricsList.current;
    // Measure only once the list has stopped sliding in (see `panel-swap`), or the target is off by the slide distance.
    const settled = Promise.all((list?.getAnimations?.({ subtree: true }) ?? []).map((a) => a.finished.catch(() => undefined)));
    void settled.then(() => {
      const panel = list?.closest<HTMLElement>('.panel-scroll');
      // Only the panel moves (scrollIntoView would scroll the page too). `scrollTo` is missing in some test environments.
      if (live && list && panel?.scrollTo) {
        panel.scrollTo({
          top: panel.scrollTop + list.getBoundingClientRect().top - panel.getBoundingClientRect().top - 4,
          behavior: 'smooth',
        });
      }
    });
    return () => {
      live = false;
    };
  }, [lyricsResults]);

  const wordsOf = (c: LyricsCandidate) => c.plain ?? toPlainText(parseLrc(c.synced ?? ''));

  const fillLyrics = (c: LyricsCandidate) => {
    setEdits((prev) => ({ ...prev, lyrics: wordsOf(c) }));
    setLyricsResults(null);
    setMessage({ text: 'Lyrics filled in. Read them, then Save to file.', ok: true });
  };

  const saveTimed = async (c: LyricsCandidate) => {
    if (!c.synced) return;
    setBusy(true);
    setMessage(null);
    try {
      await saveLrc(file, c.synced);
      setLyricsResults(null);
      setMessage({ text: 'Saved the timed lyrics beside the file as an .lrc file.', ok: true });
      onLrcSaved?.();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Could not save', ok: false });
    } finally {
      setBusy(false);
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

  const fileName = file.replace(/^.*\//, '');
  const field = ({ key, label }: (typeof TAG_FIELDS)[number]) => (
    <label key={key} className={`flex flex-col gap-1 ${WIDE.includes(key) ? 'col-span-2' : ''}`}>
      <span className={`transition-colors ${key in changes ? 'text-emerald-300' : 'text-slate-400'}`}>{label}</span>
      <input
        value={edits[key] ?? info.tags[key] ?? ''}
        onChange={(e) => setEdits((prev) => ({ ...prev, [key]: e.target.value }))}
        maxLength={maxLength(key)}
        dir="auto"
        className={`w-full min-w-0 rounded-xl border bg-white/5 px-3 py-2 text-sm text-slate-100 transition focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${key in changes ? 'border-emerald-500/60' : 'border-transparent hover:border-white/10'}`}
      />
    </label>
  );

  return (
    <form onSubmit={save} aria-label="Track details" className="flex flex-col min-h-0">
      <div className="panel-scroll min-h-0 overflow-y-auto overscroll-contain px-4 pb-3">
        <div className="mb-3 flex items-center gap-3">
          <span className="grid place-items-center w-16 h-16 shrink-0 overflow-hidden rounded-xl bg-slate-800 shadow-lg shadow-black/40">
            {info.hasArtwork && artworkUrl ? (
              <img src={artworkUrl} alt="Cover art" className="w-full h-full object-cover" />
            ) : (
              <HiMusicalNote aria-hidden="true" className="w-6 h-6 text-slate-500" />
            )}
          </span>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold text-slate-100">{info.tags.title || fileName}</div>
            <div className="truncate text-slate-400">{info.tags.artist || 'Unknown artist'}</div>
            <div className="truncate text-slate-500" title={file}>
              {fileName}
            </div>
            <CoverPicker file={file} onSaved={onSaved} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {TAG_FIELDS.filter(({ key }) => !EXTRA.includes(key) && !LONG.includes(key)).map(field)}
        </div>
        <label className="mt-2 flex flex-col gap-1">
          <span className={`transition-colors ${'lyrics' in changes ? 'text-emerald-300' : 'text-slate-400'}`}>Lyrics</span>
          <textarea
            value={edits.lyrics ?? info.tags.lyrics ?? ''}
            onChange={(e) => setEdits((prev) => ({ ...prev, lyrics: e.target.value }))}
            maxLength={maxLength('lyrics')}
            rows={5}
            dir="auto"
            placeholder="Paste the words here. One line per line."
            className={`w-full min-w-0 resize-y rounded-xl border bg-white/5 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${'lyrics' in changes ? 'border-emerald-500/60' : 'border-transparent hover:border-white/10'}`}
          />
        </label>
        <details className="group mt-2">
          <summary className="flex w-fit items-center gap-1 rounded py-1 text-slate-400 hover:text-slate-200 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <HiChevronRight aria-hidden="true" className="w-3.5 h-3.5 transition-transform duration-200 group-open:rotate-90" />
            More fields
          </summary>
          <div className="panel-swap mt-1 grid grid-cols-2 gap-2">{TAG_FIELDS.filter(({ key }) => EXTRA.includes(key)).map(field)}</div>
        </details>
        {lyricsResults && (
          <div ref={lyricsList} className="panel-swap mt-3">
            {lyricsResults.unavailable && <p className="text-amber-400">Could not reach LRCLIB. Try again in a moment.</p>}
            {!lyricsResults.unavailable && lyricsResults.candidates.length === 0 ? (
              <p role="status" className="text-slate-400">
                No lyrics found. Try a shorter title or a different artist.
              </p>
            ) : (
              <ul aria-label="Lyrics results" className="space-y-1.5">
                {lyricsResults.candidates.map((c, i) => (
                  <li
                    key={i}
                    dir="auto" // from the title, the first text: a right-to-left song gets a right-aligned, mirrored card
                    style={{ animationDelay: `${i * 30}ms` }}
                    className="panel-swap rounded-xl bg-white/5 px-3 py-2"
                  >
                    <span className="text-sm text-slate-100">
                      {c.title} · {c.artist}
                    </span>
                    <span className="block text-slate-400">
                      {[
                        c.album,
                        c.duration && `${Math.floor(c.duration / 60)}:${String(c.duration % 60).padStart(2, '0')}`,
                        c.synced ? 'timed' : 'words only',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {!(c.titleMatches && c.artistMatches) && (
                      <span className="block text-amber-400">
                        Different {[!c.titleMatches && 'title', !c.artistMatches && 'artist'].filter(Boolean).join(' and ')}: may be another
                        song or version
                      </span>
                    )}
                    {duration && c.duration && !c.durationMatches && (
                      <span className="block text-amber-400">A different length than this track, so the timing may be off</span>
                    )}
                    <span dir="auto" className="mt-1 block max-h-12 overflow-hidden whitespace-pre-line text-slate-500">
                      {wordsOf(c).split('\n').slice(0, 2).join('\n')}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => fillLyrics(c)}
                        aria-label={`Use the lyrics of ${c.title} by ${c.artist}`}
                        className={SECONDARY}
                      >
                        Use lyrics
                      </button>
                      {c.synced && (
                        <button
                          type="button"
                          onClick={() => saveTimed(c)}
                          disabled={busy}
                          title="Writes a .lrc file next to the track, so the player can follow along"
                          aria-label={`Save the timed lyrics of ${c.title} by ${c.artist} as a .lrc file`}
                          className={SECONDARY}
                        >
                          Save timed (.lrc)
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {results && (
          <div className="panel-swap mt-3">
            {results.unavailable.length > 0 && (
              <p className="text-amber-400">Could not reach {results.unavailable.join(' and ')}. Try again in a moment.</p>
            )}
            {results.candidates.length === 0 ? (
              <p role="status" className="text-slate-400">
                No matches. Try a shorter title or a different artist.
              </p>
            ) : (
              <ul aria-label="Lookup results" className="space-y-1.5">
                {results.candidates.map((c, i) => (
                  <li
                    key={i}
                    dir="auto" // from the title, the first text: a right-to-left song gets a mirrored card, button on the left
                    style={{ animationDelay: `${i * 30}ms` }}
                    className="panel-swap flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-sm text-slate-100">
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
                      className={SECONDARY}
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
      {/* Outside the scrolling part, so saving never needs a scroll. */}
      <div className="border-t border-white/5 px-4 py-3">
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`panel-swap mb-2 ${message.ok ? 'text-emerald-300' : 'text-red-400'}`}>
            {message.text}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!dirty || busy} className={button('primary')}>
            {busy ? 'Saving…' : 'Save to file'}
          </button>
          <button
            type="button"
            onClick={search}
            disabled={searching || busy || !title}
            title="Sends the title and artist above to Apple and MusicBrainz"
            className={SECONDARY}
          >
            <HiMagnifyingGlass aria-hidden="true" className={`w-4 h-4 ${searching ? 'animate-pulse' : ''}`} />
            {searching ? 'Looking up…' : 'Look up tags'}
          </button>
          <button
            type="button"
            onClick={findLyrics}
            disabled={findingLyrics || busy || !title}
            title="Sends the title, artist and track length above to LRCLIB (lrclib.net)"
            className={SECONDARY}
          >
            <HiMagnifyingGlass aria-hidden="true" className={`w-4 h-4 ${findingLyrics ? 'animate-pulse' : ''}`} />
            {findingLyrics ? 'Looking up…' : 'Find lyrics'}
          </button>
          {dirty && !busy && (
            <button
              type="button"
              onClick={() => {
                setEdits({});
                setMessage(null);
              }}
              className={`${SECONDARY} panel-swap ml-auto`}
            >
              <HiArrowUturnLeft aria-hidden="true" className="w-4 h-4" />
              Undo changes
            </button>
          )}
        </div>
      </div>
    </form>
  );
};

export default TrackDetails;
