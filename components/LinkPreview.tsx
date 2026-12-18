import React, { useState } from 'react';
import { HiPlay, HiXMark } from 'react-icons/hi2';
import { IS_DEMO } from '../constants';
import { embedFor, type Embed } from '../lib/embed';
import { button } from './ui';

export type PreviewSite = Embed['site'];

interface Props {
  url: string;
  /** Sites the user said yes to since the page was opened. Held in memory by App and never saved. */
  allowed: readonly PreviewSite[];
  onAllow: (site: PreviewSite) => void;
  onStop: (site: PreviewSite) => void;
}

const SHAPE: Record<Embed['shape'], string> = {
  video: 'aspect-video w-full max-w-2xl',
  tall: 'aspect-[9/16] w-full max-w-64',
  audio: 'h-42 w-full max-w-2xl',
};

/**
 * "Preview": the site's own player for the link in the box. It is the only thing in the app that loads another site's
 * page, so nothing is requested until the user has read what it means and agreed, for that site and this visit only.
 */
const LinkPreview: React.FC<Props> = ({ url, allowed, onAllow, onStop }) => {
  /** The site being asked about; a link to another site is a new question. */
  const [asking, setAsking] = useState<PreviewSite | null>(null);
  const embed = IS_DEMO ? null : embedFor(url); // the demo's host does not allow frames
  if (!embed) return null;
  const { site } = embed;

  if (allowed.includes(site))
    return (
      <section aria-label="Link preview" className="text-left space-y-2">
        <iframe
          key={embed.src}
          src={embed.src}
          title={`${site} preview`}
          // Its own origin, so this does not let it reach this page; it cannot open windows or navigate this one.
          sandbox="allow-scripts allow-same-origin allow-presentation"
          allow="fullscreen; encrypted-media; picture-in-picture"
          referrerPolicy={embed.needsOrigin ? 'strict-origin-when-cross-origin' : 'no-referrer'}
          className={`block rounded-xl border border-slate-700 bg-black ${SHAPE[embed.shape]}`}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={() => onStop(site)} className={button('secondary')}>
            <HiXMark className="w-3.5 h-3.5" /> Stop {site} previews
          </button>
          <p className="min-w-0 text-xs text-slate-400">
            Played by {site}. Some items cannot be played outside the site; that does not mean the download will fail.
          </p>
        </div>
      </section>
    );

  if (asking !== site)
    return (
      <div className="text-left">
        <button type="button" onClick={() => setAsking(site)} className={button('secondary')}>
          <HiPlay className="w-3.5 h-3.5" /> Preview
        </button>
      </div>
    );

  return (
    <section aria-label="Link preview" className="text-left rounded-xl border border-amber-500/40 bg-slate-800/50 p-4 space-y-3">
      <div role="alert" className="text-sm text-slate-300 space-y-1">
        <p className="font-semibold text-amber-400">This loads {site}&apos;s own player</p>
        <p>
          {site} will see your IP address and which link you are looking at{embed.needsOrigin ? ', and the address of this app' : ''}. Its
          scripts run inside the player, and it may set cookies.
        </p>
        <p>
          While this page stays open, other {site} links you put in the box are previewed without asking again. Reloading the page turns it
          off.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setAsking(null);
            onAllow(site);
          }}
          className={button('primary')}
        >
          Show {site} previews
        </button>
        <button type="button" onClick={() => setAsking(null)} className={button('secondary')}>
          Cancel
        </button>
      </div>
    </section>
  );
};

export default LinkPreview;
