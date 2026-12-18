// Which links can be previewed with the site's own player, and the address of that player. Pure rules, no requests.
// The address is always rebuilt from an id that matched a strict pattern: nothing typed by the user is used as a frame address.

export interface Embed {
  /** Shown to the user, and what they allow: one yes covers one site. */
  site: 'YouTube' | 'Vimeo' | 'SoundCloud';
  src: string;
  /** `audio` players have a fixed height; `tall` is a portrait video (Shorts). */
  shape: 'video' | 'tall' | 'audio';
  /** YouTube refuses to play (error 153) unless it is told which page the player is on. The others are not told. */
  needsOrigin: boolean;
}

const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_LIST = /^[\w-]{12,64}$/;
const SLUG = /^[\w-]{1,255}$/;
/** Pages of a SoundCloud profile that are not a track. */
const SOUNDCLOUD_PAGES = new Set(['tracks', 'albums', 'sets', 'likes', 'reposts', 'popular-tracks', 'followers', 'following', 'comments']);

const youtube = (u: URL, host: string, path: string[]): Embed | null => {
  const isShort = path[0] === 'shorts';
  const id =
    host === 'youtu.be'
      ? path[0]
      : path[0] === 'watch'
        ? u.searchParams.get('v')
        : isShort || path[0] === 'live' || path[0] === 'embed'
          ? path[1]
          : null;
  const base = { site: 'YouTube', needsOrigin: true } as const;
  if (id && YOUTUBE_ID.test(id)) return { ...base, src: `https://www.youtube-nocookie.com/embed/${id}`, shape: isShort ? 'tall' : 'video' };
  const list = path[0] === 'playlist' ? u.searchParams.get('list') : null;
  if (list && YOUTUBE_LIST.test(list))
    return { ...base, src: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`, shape: 'video' };
  return null;
};

const vimeo = (u: URL, path: string[]): Embed | null => {
  const at = path.findIndex((p) => /^\d{5,12}$/.test(p));
  // The number is first, or follows /video/, /channels/<name>/ and the like; a profile or showcase page is not a video.
  if (at < 0 || ['album', 'showcase', 'user'].includes(path[0])) return null;
  const hash = u.searchParams.get('h') ?? path[at + 1] ?? '';
  const unlisted = /^[0-9a-f]{6,20}$/.test(hash) ? `&h=${hash}` : '';
  return { site: 'Vimeo', src: `https://player.vimeo.com/video/${path[at]}?dnt=1${unlisted}`, shape: 'video', needsOrigin: false };
};

const soundcloud = (path: string[]): Embed | null => {
  const isSet = path[1] === 'sets';
  if (path.length < (isSet ? 3 : 2) || path.length > 4 || !path.every((p) => SLUG.test(p))) return null;
  if (path[0] === 'discover' || path[0] === 'you' || (!isSet && SOUNDCLOUD_PAGES.has(path[1]))) return null;
  const page = encodeURIComponent(`https://soundcloud.com/${path.join('/')}`);
  return { site: 'SoundCloud', src: `https://w.soundcloud.com/player/?url=${page}&auto_play=false`, shape: 'audio', needsOrigin: false };
};

// Dailymotion is left out on purpose: its public player address answers 403 to every page (checked 2026-12-18).

/** The site's own player for this link, or null if the link is not a video or track on a site we know. */
export const embedFor = (link: string): Embed | null => {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|m)\./, '');
  const path = u.pathname.split('/').filter(Boolean);
  switch (host) {
    case 'youtube.com':
    case 'music.youtube.com':
    case 'youtube-nocookie.com':
    case 'youtu.be':
      return youtube(u, host, path);
    case 'vimeo.com':
    case 'player.vimeo.com':
      return vimeo(u, path);
    case 'soundcloud.com':
      return soundcloud(path);
    default:
      return null;
  }
};
