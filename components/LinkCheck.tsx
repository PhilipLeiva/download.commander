import React, { useState } from 'react';
import { HiMagnifyingGlass } from 'react-icons/hi2';
import { formatDuration, type LinkInfo } from '../lib/history';
import { checkLink } from '../lib/runner';
import { button } from './ui';

/** The line under a title: who made it, how long it is, or how many items a playlist lists. */
export const describe = (info: LinkInfo): string =>
  [
    info.uploader,
    info.count ? `${info.count} ${info.count === 1 ? 'item' : 'items'}` : '',
    info.duration ? formatDuration(info.duration) : '',
  ]
    .filter(Boolean)
    .join(' · ');

interface Props {
  url: string;
  /** The container can ask the site; without it there is nothing to check with. */
  enabled: boolean;
  /** A cookies.txt is mounted, which is tried once if the site wants a sign-in. */
  cookies: boolean;
  /** Also keep a small picture of the link, for History. */
  picture?: boolean;
  /** What is known about the current link, from this check or from history. */
  known?: LinkInfo;
  onInfo: (url: string, info: LinkInfo) => void;
}

/** "Check link": shows what the site says the link is, before anything is downloaded. */
const LinkCheck: React.FC<Props> = ({ url, enabled, cookies, picture = false, known, onInfo }) => {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ url: string; message: string } | null>(null);
  const clean = url.trim();
  /** A failure belongs to the link it was for; change the link and it is gone. */
  const error = failure?.url === clean ? failure.message : '';
  if (!enabled || !clean) return null;

  const run = async () => {
    setBusy(true);
    setFailure(null);
    try {
      let info: LinkInfo;
      try {
        info = await checkLink(clean, false, picture);
      } catch (e) {
        if (!cookies || !/sign-in/i.test(String((e as Error).message))) throw e;
        info = await checkLink(clean, true, picture);
      }
      onInfo(clean, info);
    } catch (e) {
      setFailure({ url: clean, message: e instanceof Error ? e.message : 'Could not check the link' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-left" aria-live="polite">
      <button type="button" onClick={run} disabled={busy} className={button('secondary')}>
        <HiMagnifyingGlass className="w-3.5 h-3.5" /> {busy ? 'Checking...' : known ? 'Check again' : 'Check link'}
      </button>
      {known && !error && (
        <p className="min-w-0 text-sm">
          <span dir="auto" className="font-semibold text-slate-100 break-words">
            {known.title}
          </span>
          {describe(known) && <span className="text-slate-400"> · {describe(known)}</span>}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
};

export default LinkCheck;
