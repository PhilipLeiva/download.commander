// The page a listener sees at the shared address: one play button, what is on, and nothing else. It is a fixed
// document (everything that varies arrives as JSON and is written with textContent), and its CSP lists the hashes of
// its own style and script, so nothing else can run on it even if the address were framed or injected into.
import { createHash } from 'node:crypto';

const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font:16px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e9e5ff;background:linear-gradient(135deg,var(--c1,#1b1033),var(--c2,#2a1458) 55%,var(--c3,#4c1d95))}
main{width:100%;max-width:420px;text-align:center}
.badge{display:inline-flex;align-items:center;gap:8px;padding:4px 12px;border-radius:99px;background:#ffffff14;font-size:13px;color:var(--t1,#c4b5fd)}
.dot{width:8px;height:8px;border-radius:50%;background:#64748b}
.on .dot{background:#f87171;animation:pulse 1.6s ease-in-out infinite}
#art{display:block;width:min(260px,70vw);aspect-ratio:1;object-fit:cover;margin:20px auto 0;border-radius:16px;box-shadow:0 10px 40px #0008}
#art[hidden]{display:none}
#sub{margin:0;font-size:14px;color:var(--t2,#a78bfa)}
h1{margin:20px 0 4px;font-size:28px;overflow-wrap:anywhere}
#meta{min-height:1.2em;margin:-22px 0 20px;font-size:13px;color:var(--t2,#a78bfa);overflow-wrap:anywhere}
#lyrics-btn{margin:-8px 0 20px;padding:6px 16px;border:1px solid #ffffff33;border-radius:99px;background:#ffffff14;color:#e9e5ff;font:inherit;font-size:13px;cursor:pointer}
#lyrics-btn:hover{background:#ffffff24}
#lyrics-btn[hidden],#lyrics[hidden]{display:none}
#lyrics{max-height:40vh;overflow:auto;margin:0 0 20px;padding:14px 16px;border-radius:12px;background:#00000040;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:14px;line-height:1.6;color:#ddd6fe}
#title{min-height:1.4em;margin:0 0 28px;color:var(--t1,#c4b5fd);overflow-wrap:anywhere}
#play{width:112px;height:112px;border:0;border-radius:50%;cursor:pointer;color:#fff;background:linear-gradient(135deg,#a855f7,#6366f1);box-shadow:0 10px 40px #7c3aed66;transition:transform .15s,box-shadow .2s}
#play:hover{transform:scale(1.05)}
#play:active{transform:scale(.96)}
#play:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #fff;outline-offset:3px}
#play svg{width:48px;height:48px;fill:currentColor}
#pause,.playing #go{display:none}
.playing #pause{display:inline}
.bars{display:flex;justify-content:center;align-items:flex-end;gap:4px;height:28px;margin:24px 0 8px}
.bars i{width:5px;height:6px;border-radius:3px;background:var(--t1,#c4b5fd);opacity:.4}
.hearing .bars i{opacity:1;animation:eq 1s ease-in-out infinite}
.bars i:nth-child(2){animation-delay:-.3s}.bars i:nth-child(3){animation-delay:-.6s}.bars i:nth-child(4){animation-delay:-.15s}.bars i:nth-child(5){animation-delay:-.45s}
#time{display:flex;align-items:center;gap:10px;margin:0 auto 20px;max-width:300px;font-size:13px;font-variant-numeric:tabular-nums;color:var(--t1,#c4b5fd)}
#time[hidden]{display:none}
#bar{flex:1;height:6px;accent-color:#a855f7}
#msg{min-height:1.4em;margin:0;font-size:14px;color:#ddd6fe}
.vol{display:flex;align-items:center;gap:10px;margin:20px auto 0;max-width:260px;font-size:13px;color:var(--t1,#c4b5fd)}
.keep{display:flex;justify-content:center;align-items:center;gap:8px;margin:16px 0 0;font-size:13px;color:var(--t1,#c4b5fd);cursor:pointer}
.keep[hidden]{display:none}
.keep input{accent-color:#a855f7}
.vol input{flex:1;accent-color:#a855f7}
footer{margin-top:32px;font-size:12px;color:var(--t2,#a78bfa)}
footer a{color:inherit}
.react{display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin:18px 0 0}
.react button{width:46px;height:46px;border:1px solid #ffffff22;border-radius:50%;background:#ffffff12;font-size:22px;line-height:1;cursor:pointer;transition:transform .12s,background .2s}
.react button:hover:not(:disabled){background:#ffffff24;transform:scale(1.1)}
.react button:active:not(:disabled){transform:scale(.9)}
.react button:disabled{opacity:.35;cursor:default}
.react button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#here{min-height:1.2em;margin:12px 0 0;font-size:13px;color:var(--t2,#a78bfa);overflow-wrap:anywhere}
.nick{display:flex;justify-content:center;align-items:center;gap:8px;margin:12px 0 0;font-size:13px;color:var(--t1,#c4b5fd)}
.nick input{width:150px;padding:5px 10px;border:1px solid #ffffff33;border-radius:99px;background:#ffffff10;color:#e9e5ff;font:inherit;font-size:13px}
#floaters{position:fixed;inset:0;overflow:hidden;pointer-events:none}
.fl{position:absolute;bottom:-10px;display:flex;flex-direction:column;align-items:center;font-size:34px;line-height:1;animation:rise 3s ease-out forwards}
.fl small{margin-top:3px;padding:1px 8px;border-radius:99px;background:#0006;font-size:11px;color:#fff}
@keyframes rise{0%{transform:translateY(0) scale(.6);opacity:0}10%{opacity:1;transform:translateY(-40px) scale(1)}100%{transform:translateY(-72vh) translateX(var(--dx,0)) scale(1.1);opacity:0}}
@keyframes eq{0%,100%{height:6px}50%{height:28px}}
@keyframes pulse{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const SCRIPT = `
const base = location.pathname.replace(/\\/$/, '');
const $ = (id) => document.getElementById(id);
const audio = $('audio'), play = $('play'), root = document.body, art = $('art');
let live = false, wanted = false, hearing = false, shown = '', tries = 0, timer = 0, stall = 0;
let clock = { elapsed: 0, length: 0, at: 0 };
art.addEventListener('error', () => { art.hidden = true; tint(null); });
art.addEventListener('load', () => tintFrom(art));

// Colours from the cover art: the dominant hue of the picture (grey pixels ignored) sets the background and the soft
// text colours, kept dark and light enough to read. Set through the style object, which the CSP allows. Art with no
// colour in it, or an image that cannot be read, puts the default purple back.
const TINT = { c1: '--c1', c2: '--c2', c3: '--c3', t1: '--t1', t2: '--t2' };
const tint = (hue) => {
  const style = document.body.style;
  const v = hue === null ? null : { c1: 'hsl(' + hue + ',45%,9%)', c2: 'hsl(' + hue + ',45%,15%)', c3: 'hsl(' + hue + ',50%,22%)', t1: 'hsl(' + hue + ',90%,82%)', t2: 'hsl(' + hue + ',80%,74%)' };
  for (const [k, name] of Object.entries(TINT)) { if (v) style.setProperty(name, v[k]); else style.removeProperty(name); }
};
const tintFrom = (img) => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 24, 24);
    const px = g.getImageData(0, 0, 24, 24).data;
    let x = 0, y = 0, weight = 0;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i] / 255, gr = px[i + 1] / 255, b = px[i + 2] / 255;
      const hi = Math.max(r, gr, b), chroma = hi - Math.min(r, gr, b);
      if (chroma < 0.08 || hi < 0.15) continue;
      const sector = hi === r ? ((gr - b) / chroma) % 6 : hi === gr ? (b - r) / chroma + 2 : (r - gr) / chroma + 4;
      const w = chroma * hi, angle = sector * Math.PI / 3;
      x += Math.cos(angle) * w; y += Math.sin(angle) * w; weight += w;
    }
    if (weight < 15) return tint(null);
    tint(Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360));
  } catch { tint(null); }
};

let trackId = '', hasLyrics = false, lyricsOpen = false, lyricsFor = '';
const shownDate = (d) => {
  const m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(d || '');
  if (!m) return d || '';
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const closeLyrics = () => {
  lyricsOpen = false; lyricsFor = '';
  $('lyrics').hidden = true;
  $('lyrics-btn').textContent = 'Lyrics';
  $('lyrics-btn').setAttribute('aria-expanded', 'false');
};
const loadLyrics = async (title) => {
  lyricsFor = title;
  try {
    const r = await fetch(base + '.lyrics?t=' + encodeURIComponent(title), { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const body = await r.text();
    if (lyricsFor === title && lyricsOpen) $('lyrics').textContent = body;
  } catch { if (lyricsFor === title) $('lyrics').textContent = 'The lyrics are not available.'; }
};
$('lyrics-btn').addEventListener('click', () => {
  if (lyricsOpen) return closeLyrics();
  lyricsOpen = true;
  $('lyrics').hidden = false;
  $('lyrics').textContent = '';
  $('lyrics-btn').textContent = 'Hide lyrics';
  $('lyrics-btn').setAttribute('aria-expanded', 'true');
  loadLyrics(trackId);
});

let awake = false, lock = null, lastTrack = '';
const wake = async () => {
  if (!awake || !wanted || !navigator.wakeLock || document.visibilityState !== 'visible' || lock) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch { lock = null; }
};
const unwake = () => { if (lock) lock.release().catch(() => undefined); lock = null; };
const remembered = () => { try { return localStorage.getItem('keepAwake') === '1'; } catch { return false; } };
if (navigator.wakeLock) {
  $('keep').hidden = false;
  awake = $('awake').checked = remembered();
  $('awake').addEventListener('change', (e) => {
    awake = e.target.checked;
    try { localStorage.setItem('keepAwake', awake ? '1' : '0'); } catch { /* private mode */ }
    if (awake) wake(); else unwake();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  wake();
  // Coming back to the page: pick the stream up again if the phone let it go while away.
  if (wanted && live && (audio.paused || !hearing) && !timer) connect();
});

const text = (id, value) => { $(id).textContent = value; };
const sync = () => {
  root.classList.toggle('on', live);
  root.classList.toggle('playing', wanted);
  root.classList.toggle('hearing', hearing);
  play.setAttribute('aria-label', wanted ? 'Pause' : 'Play');
  if (navigator.mediaSession) navigator.mediaSession.playbackState = wanted ? 'playing' : 'paused';
  if (wanted) wake(); else unwake();
};
const detach = () => {
  clearTimeout(timer); clearTimeout(stall); timer = 0; stall = 0;
  hearing = false;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
};
const stop = (message) => {
  wanted = false; tries = 0;
  detach();
  text('msg', message || '');
  sync();
};
const connect = async () => {
  if (!wanted || !live) return;
  detach();
  text('msg', tries ? 'Reconnecting...' : 'Connecting...');
  audio.src = base + '.mp3?r=' + Date.now();
  try { await audio.play(); }
  catch (e) {
    if (e && e.name === 'NotAllowedError') stop('The stream is live. Press play to listen.');
    else retry();
  }
};
const retry = () => {
  if (!wanted) return;
  detach();
  text('msg', 'Reconnecting...');
  sync();
  const delay = Math.min(1000 * 2 ** tries, 10000);
  tries += 1;
  timer = setTimeout(() => { timer = 0; connect(); }, delay);
};
const start = () => {
  wanted = true; tries = 0;
  sync();
  if (live) connect();
  else { text('msg', ''); text('title', 'Waiting for the host to go live...'); }
};

play.addEventListener('click', () => (wanted ? stop('') : start()));
audio.addEventListener('playing', () => { hearing = true; tries = 0; clearTimeout(stall); text('msg', ''); sync(); });
audio.addEventListener('timeupdate', () => { clearTimeout(stall); stall = 0; });
audio.addEventListener('waiting', () => { if (wanted && !stall) stall = setTimeout(retry, 12000); });
audio.addEventListener('error', () => wanted && audio.getAttribute('src') && retry());
audio.addEventListener('ended', () => wanted && retry());
// Paused from outside the page (lock screen, headphones unplugged): the page follows, so the button tells the truth.
audio.addEventListener('pause', () => { if (wanted && audio.getAttribute('src')) stop(''); });
if (navigator.mediaSession) {
  const handlers = { play: () => { if (!wanted) start(); }, pause: () => { if (wanted) stop(''); }, stop: () => { if (wanted) stop(''); } };
  for (const [action, handler] of Object.entries(handlers)) {
    try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* not supported here */ }
  }
}
$('volume').addEventListener('input', (e) => { audio.volume = Number(e.target.value); });

const clockText = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const tick = () => {
  const has = live && clock.length > 0;
  $('time').hidden = !has;
  if (!has) return;
  const at = Math.min(clock.length, clock.elapsed + (performance.now() - clock.at) / 1000);
  $('bar').value = at / clock.length;
  text('pos', clockText(at));
  text('rem', '-' + clockText(clock.length - at));
};
setInterval(tick, 500);

const refresh = async () => {
  try {
    const r = await fetch(base + '.json', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const s = await r.json();
    const was = live;
    live = Boolean(s.live);
    clock = { elapsed: Number(s.elapsed) || 0, length: Number(s.length) || 0, at: performance.now() };
    text('name', 'Live Radio');
    text('sub', s.name && s.name.toLowerCase() !== 'radio' ? s.name : '');
    const key = s.live && s.art ? String(s.track) : '';
    if (key !== shown) {
      shown = key;
      if (key) art.src = base + '.art?t=' + encodeURIComponent(key);
      else { art.removeAttribute('src'); tint(null); }
      art.hidden = !key;
    }
    const line = [s.artist, s.album, shownDate(s.date)].filter(Boolean).join(' \u00b7 ');
    text('meta', live ? line : '');
    trackId = String(s.track);
    hasLyrics = live && Boolean(s.lyrics);
    $('lyrics-btn').hidden = !hasLyrics;
    if (!hasLyrics) closeLyrics();
    else if (lyricsOpen && lyricsFor !== String(s.track)) loadLyrics(String(s.track));
    text('title', live ? s.title : wanted ? 'Waiting for the host to go live...' : 'The stream is off right now. Press play to join when it starts.');
    text('status', live ? (s.listeners === 1 ? '1 listening' : s.listeners + ' listening') : 'Off air');
    if (!live && was && wanted) { detach(); tries = 0; text('msg', 'The stream stopped. Waiting for it to start again...'); }
    if (live && wanted && !hearing && !timer && !audio.getAttribute('src')) connect();
    if (navigator.mediaSession && lastTrack !== (live ? s.track + ':' + Boolean(s.art) : '')) {
      lastTrack = live ? s.track + ':' + Boolean(s.art) : '';
      navigator.mediaSession.metadata = live ? new MediaMetadata({ title: s.title || 'Live Radio', artist: s.artist || 'Live Radio', album: s.album || '', artwork: s.art ? [{ src: base + '.art?t=' + s.track }] : [] }) : null;
    }
  } catch {
    live = false;
    text('status', 'Cannot reach the stream');
  }
  sync();
  tick();
};
const EMOJI = ['\u{1F525}', '❤️', '\u{1F64C}', '\u{1F60D}', '\u{1F389}', '\u{1F44F}'];
let me = '';
const post = (part, body) => {
  if (!me) return;
  fetch(base + '.' + part, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: me, ...body }) }).catch(() => undefined);
};
const buttons = EMOJI.map((e, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.disabled = true; b.textContent = e;
  b.setAttribute('aria-label', 'Send ' + e);
  b.addEventListener('click', () => post('react', { e: i }));
  $('react').appendChild(b);
  return b;
});
const rise = (i, who) => {
  const box = $('floaters');
  if (!EMOJI[i] || box.children.length > 30) return;
  const el = document.createElement('div');
  el.className = 'fl';
  el.style.left = 8 + Math.random() * 78 + '%';
  el.style.setProperty('--dx', Math.round(Math.random() * 60 - 30) + 'px');
  el.textContent = EMOJI[i];
  if (who) { const tag = document.createElement('small'); tag.textContent = who; el.appendChild(tag); }
  box.appendChild(el);
  setTimeout(() => el.remove(), 3200);
};
const nick = $('nick');
try { nick.value = localStorage.getItem('nick') || ''; } catch { /* private mode */ }
nick.addEventListener('change', () => {
  try { localStorage.setItem('nick', nick.value.trim()); } catch { /* private mode */ }
  post('name', { name: nick.value });
});
if (window.EventSource) {
  const room = new EventSource(base + '.events');
  room.addEventListener('hello', (ev) => {
    me = JSON.parse(ev.data).id;
    buttons.forEach((b) => { b.disabled = false; });
    if (nick.value.trim()) post('name', { name: nick.value });
  });
  room.addEventListener('presence', (ev) => {
    const p = JSON.parse(ev.data);
    const rest = p.here - p.names.length;
    text('here', p.names.length ? p.names.join(', ') + (rest > 0 ? ' and ' + rest + ' more' : '') + ' here' : p.here + ' here');
  });
  room.addEventListener('reaction', (ev) => { const r = JSON.parse(ev.data); rise(r.e, r.n); });
  room.addEventListener('error', () => { me = ''; buttons.forEach((b) => { b.disabled = true; }); });
}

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
<meta name="description" content="Tap play to listen along.">
<meta property="og:type" content="website">
<meta property="og:title" content="Live Radio">
<meta property="og:description" content="Tap play to listen along.">
<meta name="twitter:card" content="summary">
<style>${STYLE}</style>
</head>
<body>
<main>
  <span class="badge"><span class="dot"></span><span id="status">Checking...</span></span>
  <img id="art" alt="" hidden>
  <h1 id="name">Live Radio</h1>
  <p id="sub"></p>
  <p id="title"></p>
  <p id="meta"></p>
  <button id="lyrics-btn" type="button" aria-expanded="false" hidden>Lyrics</button>
  <pre id="lyrics" hidden></pre>
  <div id="time" hidden><span id="pos">0:00</span><progress id="bar" max="1" value="0" aria-hidden="true"></progress><span id="rem">-0:00</span></div>
  <button id="play" type="button" aria-label="Play">
    <svg id="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
    <svg id="pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>
  </button>
  <div class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
  <p id="msg" role="status" aria-live="polite"></p>
  <div id="react" class="react" role="group" aria-label="Reactions"></div>
  <p id="here" role="status"></p>
  <label class="nick">Your name <input id="nick" maxlength="20" autocomplete="nickname" placeholder="optional"></label>
  <label id="keep" class="keep" hidden><input id="awake" type="checkbox"> Keep screen on</label>
  <label class="vol">Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="1"></label>
  <audio id="audio" preload="none"></audio>
  <footer>Plays in this page. No app or player needed.</footer>
</main>
<div id="floaters" aria-hidden="true"></div>
<script>${SCRIPT}</script>
</body>
</html>
`;
