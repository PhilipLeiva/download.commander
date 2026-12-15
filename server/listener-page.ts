// The page a listener sees at the shared address: one play button, what is on, and nothing else. It is a fixed
// document (everything that varies arrives as JSON and is written with textContent), and its CSP lists the hashes of
// its own style and script, so nothing else can run on it even if the address were framed or injected into.
import { createHash } from 'node:crypto';

const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font:16px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e9e5ff;background:linear-gradient(135deg,#1b1033,#2a1458 55%,#4c1d95)}
main{width:100%;max-width:420px;text-align:center}
.badge{display:inline-flex;align-items:center;gap:8px;padding:4px 12px;border-radius:99px;background:#ffffff14;font-size:13px;color:#c4b5fd}
.dot{width:8px;height:8px;border-radius:50%;background:#64748b}
.on .dot{background:#f87171;animation:pulse 1.6s ease-in-out infinite}
#art{display:block;width:min(260px,70vw);aspect-ratio:1;object-fit:cover;margin:20px auto 0;border-radius:16px;box-shadow:0 10px 40px #0008}
#art[hidden]{display:none}
#sub{margin:0;font-size:14px;color:#a78bfa}
h1{margin:20px 0 4px;font-size:28px;overflow-wrap:anywhere}
#title{min-height:1.4em;margin:0 0 28px;color:#c4b5fd;overflow-wrap:anywhere}
#play{width:112px;height:112px;border:0;border-radius:50%;cursor:pointer;color:#fff;background:linear-gradient(135deg,#a855f7,#6366f1);box-shadow:0 10px 40px #7c3aed66;transition:transform .15s,box-shadow .2s}
#play:hover:not(:disabled){transform:scale(1.05)}
#play:active:not(:disabled){transform:scale(.96)}
#play:disabled{opacity:.4;cursor:not-allowed;box-shadow:none}
#play:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #fff;outline-offset:3px}
#play svg{width:48px;height:48px;fill:currentColor}
#pause,.playing #go{display:none}
.playing #pause{display:inline}
.bars{display:flex;justify-content:center;align-items:flex-end;gap:4px;height:28px;margin:24px 0 8px}
.bars i{width:5px;height:6px;border-radius:3px;background:#c4b5fd;opacity:.4}
.playing .bars i{opacity:1;animation:eq 1s ease-in-out infinite}
.bars i:nth-child(2){animation-delay:-.3s}.bars i:nth-child(3){animation-delay:-.6s}.bars i:nth-child(4){animation-delay:-.15s}.bars i:nth-child(5){animation-delay:-.45s}
#msg{min-height:1.4em;margin:0;font-size:14px;color:#ddd6fe}
.vol{display:flex;align-items:center;gap:10px;margin:20px auto 0;max-width:260px;font-size:13px;color:#c4b5fd}
.vol input{flex:1;accent-color:#a855f7}
footer{margin-top:32px;font-size:12px;color:#a78bfa}
footer a{color:inherit}
@keyframes eq{0%,100%{height:6px}50%{height:28px}}
@keyframes pulse{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const SCRIPT = `
const base = location.pathname.replace(/\\/$/, '');
const $ = (id) => document.getElementById(id);
const audio = $('audio'), play = $('play'), root = document.body;
let live = false, wanted = false, shown = '';
const art = $('art');
art.addEventListener('error', () => { art.hidden = true; });

const text = (id, value) => { $(id).textContent = value; };
const sync = () => {
  root.classList.toggle('on', live);
  root.classList.toggle('playing', wanted);
  play.disabled = !live && !wanted;
  play.setAttribute('aria-label', wanted ? 'Pause' : 'Play');
};
const stop = (message) => {
  wanted = false;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  text('msg', message || '');
  sync();
};
const start = async () => {
  text('msg', 'Connecting...');
  audio.src = base + '.mp3';
  wanted = true;
  sync();
  try { await audio.play(); text('msg', ''); }
  catch { stop('Could not start. Press play to try again.'); }
};

play.addEventListener('click', () => (wanted ? stop('') : start()));
audio.addEventListener('error', () => wanted && stop('Lost the stream. Press play to try again.'));
audio.addEventListener('ended', () => wanted && stop('The stream ended.'));
$('volume').addEventListener('input', (e) => { audio.volume = Number(e.target.value); });

const refresh = async () => {
  try {
    const r = await fetch(base + '.json', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const s = await r.json();
    live = Boolean(s.live);
    text('name', 'Live Radio');
    text('sub', s.name && s.name.toLowerCase() !== 'radio' ? s.name : '');
    const key = s.live && s.art ? s.title : '';
    if (key !== shown) {
      shown = key;
      if (key) art.src = base + '.art?t=' + encodeURIComponent(key);
      else art.removeAttribute('src');
      art.hidden = !key;
    }
    text('title', live ? s.title : 'The stream is off right now');
    text('status', live ? (s.listeners === 1 ? '1 listening' : s.listeners + ' listening') : 'Off air');
    if (!live && wanted) stop('The stream stopped.');
    if (navigator.mediaSession) navigator.mediaSession.metadata = live ? new MediaMetadata({ title: s.title || 'Live Radio', artist: 'Live Radio', artwork: s.art ? [{ src: base + '.art?t=' + encodeURIComponent(s.title) }] : [] }) : null;
  } catch {
    live = false;
    text('status', 'Cannot reach the stream');
  }
  sync();
};
refresh();
setInterval(refresh, 5000);
`;

const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

export const LISTENER_PAGE_CSP = [
  "default-src 'none'",
  `style-src ${hash(STYLE)}`,
  `script-src ${hash(SCRIPT)}`,
  "media-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const LISTENER_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>Live Radio</title>
<style>${STYLE}</style>
</head>
<body>
<main>
  <span class="badge"><span class="dot"></span><span id="status">Checking...</span></span>
  <img id="art" alt="" hidden>
  <h1 id="name">Live Radio</h1>
  <p id="sub"></p>
  <p id="title"></p>
  <button id="play" type="button" aria-label="Play" disabled>
    <svg id="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
    <svg id="pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>
  </button>
  <div class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
  <p id="msg" role="status" aria-live="polite"></p>
  <label class="vol">Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="1"></label>
  <audio id="audio" preload="none"></audio>
  <footer>Plays in this page. No app or player needed.</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
