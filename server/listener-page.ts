// The page a listener sees at the shared address: one play button, what is on, and nothing else. It is a fixed
// document (everything that varies arrives as JSON and is written with textContent), and its CSP lists the hashes of
// its own style and script, so nothing else can run on it even if the address were framed or injected into.
import { createHash } from 'node:crypto';
import { LEVELS, OPUS_TYPE, PROBE_BYTES } from './levels.ts';

const STYLE = `
*{box-sizing:border-box;touch-action:manipulation}
@property --c1{syntax:'<color>';inherits:true;initial-value:#1b1033}
@property --c2{syntax:'<color>';inherits:true;initial-value:#2a1458}
@property --c3{syntax:'<color>';inherits:true;initial-value:#4c1d95}
@property --t1{syntax:'<color>';inherits:true;initial-value:#c4b5fd}
@property --t2{syntax:'<color>';inherits:true;initial-value:#a78bfa}
@property --a1{syntax:'<color>';inherits:true;initial-value:#a855f7}
@property --a2{syntax:'<color>';inherits:true;initial-value:#6366f1}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font:16px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e9e5ff;background:linear-gradient(135deg,var(--c1,#1b1033),var(--c2,#2a1458) 55%,var(--c3,#4c1d95));transition:--c1 1.6s,--c2 1.6s,--c3 1.6s,--t1 1.6s,--t2 1.6s,--a1 1.6s,--a2 1.6s}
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
#play{width:112px;height:112px;border:0;border-radius:50%;cursor:pointer;color:#fff;background:linear-gradient(135deg,var(--a1,#a855f7),var(--a2,#6366f1));box-shadow:0 10px 40px color-mix(in srgb,var(--a1,#7c3aed) 40%,transparent);transition:transform .15s,box-shadow .2s}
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
#countdown{margin:-12px 0 24px}
#countdown[hidden],.songs[hidden]{display:none}
#countdown i{font-style:normal}
#countdown b{display:block;font-size:34px;font-variant-numeric:tabular-nums;color:#fff}
#countdown span{font-size:13px;color:var(--t2,#a78bfa)}
.songs{margin-top:24px;text-align:left}
.songs h2{margin:0 0 6px;font-size:15px}
.songs ol{margin:0;padding:0;list-style:none;font-size:14px;color:#ddd6fe}
.songs li{display:flex;justify-content:space-between;gap:12px;margin:4px 0}
.songs li span:first-child{min-width:0;overflow-wrap:anywhere}
.songs li span:last-child{flex:none;font-size:13px;color:var(--t2,#a78bfa)}
#party{margin-top:32px;padding-top:24px;border-top:1px solid #ffffff1f;text-align:left}
#party[hidden],#party [hidden]{display:none}
#party h2{margin:24px 0 8px;font-size:15px}
#here{margin:0 0 4px;font-size:14px;overflow-wrap:anywhere}
#you-line{margin:0}
#you{font-size:13px;color:var(--t1,#c4b5fd)}
#party form button,#party #rename{border:1px solid #ffffff33;border-radius:99px;padding:8px 16px;background:#ffffff14;color:#e9e5ff;font:inherit;font-size:14px;cursor:pointer}
#party form button:hover{background:#ffffff24}
#party form button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#party #rename{border:0;padding:4px 8px;background:none;font-size:13px;text-decoration:underline}
#party form{display:flex;gap:8px;margin:8px 0 0}
#party form input{flex:1;min-width:0;padding:8px 14px;border:1px solid #ffffff33;border-radius:99px;background:#00000040;color:#fff;font:inherit}
#party ::placeholder{color:#e9e5ffa6}
#chat{max-height:40vh;overflow:auto;margin:0;padding:10px 14px;border-radius:12px;background:#00000040;list-style:none;font-size:14px;color:#ddd6fe}
#chat li{margin:4px 0;overflow-wrap:anywhere}
#chat b{color:#fff}
#chat .host b{color:#fcd34d}
#chat .note{font-style:italic;opacity:.85}
#mine{margin:8px 0 0;padding:0;list-style:none;font-size:13px;color:#ddd6fe}
#mine li{display:flex;justify-content:space-between;gap:12px;margin:4px 0}
#mine span:first-child{min-width:0;overflow-wrap:anywhere}
#mine span:last-child{flex:none;opacity:.85}
.problem:empty{display:none}
.problem{margin:4px 0 0;font-size:13px;color:#fecaca}
footer{margin-top:32px;font-size:12px;color:var(--t2,#a78bfa)}
footer a{color:inherit}
.react{display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin:18px 0 0}
.react button{width:46px;height:46px;border:1px solid #ffffff22;border-radius:50%;background:#ffffff12;font-size:22px;line-height:1;cursor:pointer;transition:transform .12s,background .2s}
.react button:hover:not(:disabled){background:#ffffff24;transform:scale(1.1)}
.react button:active:not(:disabled){transform:scale(.9)}
.react button:disabled{opacity:.35;cursor:default}
.react button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#floaters{position:fixed;inset:0;overflow:hidden;pointer-events:none}
.fl{position:absolute;bottom:-10px;display:flex;flex-direction:column;align-items:center;font-size:34px;line-height:1;animation:rise 3s ease-out forwards}
.fl small{margin-top:3px;padding:1px 8px;border-radius:99px;background:#0006;font-size:11px;color:#fff}
@keyframes rise{0%{transform:translateY(0) scale(.6);opacity:0}10%{opacity:1;transform:translateY(-40px) scale(1)}100%{transform:translateY(-72vh) translateX(var(--dx,0)) scale(1.1);opacity:0}}
#settings-btn{position:fixed;top:12px;right:12px;z-index:5;width:44px;height:44px;display:grid;place-items:center;padding:0;border:1px solid #ffffff22;border-radius:50%;background:#ffffff14;color:#e9e5ff;cursor:pointer;transition:background .2s,transform .12s}
#settings-btn:hover{background:#ffffff26}
#settings-btn:active{transform:scale(.92)}
#settings-btn:focus-visible,#settings button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#settings-btn svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
#settings-btn svg circle{fill:var(--c1,#1b1033)}
.modal{overflow:hidden}
#settings{position:fixed;inset:0;z-index:20;display:grid;align-items:end;justify-items:center;background:#000a}
#settings[hidden]{display:none}
.sheet{color-scheme:dark;width:100%;max-width:420px;max-height:88vh;overflow:auto;padding:18px 20px 26px;border:1px solid #ffffff22;border-radius:20px 20px 0 0;background:linear-gradient(160deg,var(--c2,#2a1458),var(--c1,#1b1033));box-shadow:0 -10px 50px #0008;text-align:left;animation:sheet .22s ease-out}
@media (min-width:600px){#settings{align-items:center}.sheet{border-radius:20px;box-shadow:0 20px 60px #0008}}
.sheet-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.sheet h2{margin:0;font-size:20px}
.sheet h3{margin:18px 0 4px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--t2,#a78bfa)}
#settings-close{width:36px;height:36px;border:0;border-radius:50%;background:#ffffff14;color:#e9e5ff;font-size:16px;cursor:pointer}
#settings-close:hover{background:#ffffff26}
.opt{display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-top:1px solid #ffffff14;font-size:14px;cursor:pointer}
.opt input{margin-top:3px;accent-color:#a855f7}
.opt small{display:block;color:var(--t1,#c4b5fd);font-size:12px}
.levels{margin:0;padding:0;border:0}
.levels legend{padding:10px 0 8px;font-size:14px}
.sheet .keep{justify-content:flex-start;margin:0}
.hint{margin:6px 0 0;font-size:13px;color:var(--t1,#c4b5fd)}
#forget{margin-top:8px;padding:8px 16px;border:1px solid #ffffff33;border-radius:99px;background:#ffffff14;color:#e9e5ff;font:inherit;font-size:13px;cursor:pointer}
#forget:hover{background:#ffffff24}
.calm,.calm *{animation:none!important;transition:none!important}
@keyframes sheet{from{transform:translateY(24px);opacity:0}}
@keyframes eq{0%,100%{height:6px}50%{height:28px}}
@keyframes pulse{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){body:not(.motion),body:not(.motion) *{animation:none!important;transition:none!important}}
`;

const SCRIPT = `
const base = location.pathname.replace(/\\/$/, '');
const $ = (id) => document.getElementById(id);
const audio = $('audio'), play = $('play'), root = document.body, art = $('art');
let live = false, wanted = false, hearing = false, shown = '', tries = 0, timer = 0, stall = 0;
let clock = { elapsed: 0, length: 0, at: 0 };
// When the planned start is, on this page's own running clock (0: none), and whether the page has asked again since.
let startsAt = 0, asked = false;
art.addEventListener('error', () => { art.hidden = true; tint(null); });
art.addEventListener('load', () => tintFrom(art));

// Colours from the cover art, set on the body through the style object (which the CSP allows). The properties are
// registered in the style above, so a change of cover fades into the next. No art, or an image that cannot be read,
// puts the default purple back.
const TINT = ['c1', 'c2', 'c3', 't1', 't2', 'a1', 'a2'];
// The cover's own colours: pixels are grouped by likeness (in OKLab, where distance matches what the eye sees), the
// three groups that matter most are kept (common ones, with colourful ones favoured), and each is only made darker or
// lighter as far as reading the text needs, so its hue stays that of the picture.
const toLab = (r, g, b) => {
  const lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
// Back to #rrggbb, giving up some colourfulness where the screen cannot show it at that lightness (the hue holds).
const hex = (L, C, H) => {
  for (let c = C; ; c -= 0.005) {
    const a = Math.max(c, 0) * Math.cos(H), b = Math.max(c, 0) * Math.sin(H);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c > 0 && rgb.some((v) => v < -0.001 || v > 1.001)) continue;
    return '#' + rgb.map((v) => {
      v = Math.min(1, Math.max(0, v));
      return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
    }).join('');
  }
};
const apart = (p, q) => Math.hypot(p.lab[0] - q.lab[0], p.lab[1] - q.lab[1], p.lab[2] - q.lab[2]);
const paletteOf = (px) => {
  const bins = new Map();
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const key = (px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4);
    const bin = bins.get(key) || [0, 0, 0, 0];
    bin[0] += px[i]; bin[1] += px[i + 1]; bin[2] += px[i + 2]; bin[3] += 1;
    bins.set(key, bin);
    total += 1;
  }
  if (!total) return null;
  const groups = [];
  for (const [r, g, b, n] of [...bins.values()].sort((p, q) => q[3] - p[3])) {
    const one = { lab: toLab(r / n, g / n, b / n), n };
    const near = groups.find((group) => apart(group, one) < 0.09);
    if (!near) { groups.push(one); continue; }
    near.lab = near.lab.map((v, i) => (v * near.n + one.lab[i] * n) / (near.n + n));
    near.n += n;
  }
  for (const group of groups) {
    group.chroma = Math.hypot(group.lab[1], group.lab[2]);
    group.hue = Math.atan2(group.lab[2], group.lab[1]);
    group.score = (group.n / total) * (0.25 + Math.min(group.chroma, 0.2) * 8);
  }
  groups.sort((p, q) => q.score - p.score);
  // A speck of colour is not what the cover looks like: under 3% of the picture does not count.
  const picked = [groups[0]];
  for (const group of groups) {
    if (picked.length < 3 && group.n >= total * 0.03 && picked.every((other) => apart(other, group) > 0.13)) picked.push(group);
  }
  const main = picked[0], second = picked[1] || main, third = picked[2] || main;
  // Background: dark covers stay dark and light ones lighter, inside the range that light text reads on.
  const back = (group, scale) => {
    const L = (0.19 + 0.3 * group.lab[0]) * scale;
    return hex(L, group.chroma * Math.min(1, (L / Math.max(group.lab[0], 0.01)) * 1.9), group.hue);
  };
  const accent = picked.reduce((best, group) => (group.chroma > best.chroma ? group : best));
  return {
    c1: back(third, third === main ? 0.6 : 0.85),
    c2: back(main, 1),
    c3: back(second, second === main ? 1.25 : 1),
    t1: hex(0.91, Math.min(accent.chroma, 0.08), accent.hue),
    t2: hex(0.83, Math.min(accent.chroma, 0.11), accent.hue),
    // The play button: the most colourful of them, bright enough to stand out and dark enough for its white icon.
    a1: hex(0.63, Math.min(accent.chroma, 0.2), accent.hue),
    a2: hex(0.5, Math.min(accent.chroma, 0.18), accent.hue),
  };
};
// Settings can turn the colours off; the last palette is kept so turning them back on needs no new picture.
let colours = (() => { try { return localStorage.getItem('pref-colours') !== '0'; } catch { return true; } })();
let lastPalette = null;
const tint = (palette) => {
  lastPalette = palette;
  const style = document.body.style;
  for (const k of TINT) { if (palette && colours) style.setProperty('--' + k, palette[k]); else style.removeProperty('--' + k); }
};
const tintFrom = (img) => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    // Only the middle square: that is what the page shows, and video thumbnails often carry bars at the sides.
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 48, 48);
    tint(paletteOf(g.getImageData(0, 0, 48, 48).data));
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
// Quality: every level is its own address. On Automatic the page starts with the best one, goes down a level when the
// music keeps stopping and a test shows the connection is slow, and goes up again only after a long calm spell and a test that shows there is room. If the
// better level does not hold, the next try waits twice as long, so it does not go back and forth.
const LEVELS = ${JSON.stringify(LEVELS.map(({ kbps, name, suffix, opus }) => ({ kbps, name, suffix, opus: opus?.suffix })))};
const PROBE_BYTES = ${PROBE_BYTES};
// The lower levels sound much better as Opus. Not on Apple devices until somebody has heard it last there, also with the
// phone locked: add #opus to the address to try. Where it will not start three times in a row, MP3 takes over.
const opusHere = () => Boolean(audio.canPlayType && audio.canPlayType('${OPUS_TYPE}')) && (!/Apple/.test(navigator.vendor || '') || location.hash === '#opus');
let opus = opusHere();
let opusFails = 0;
const address = () => (opus && LEVELS[level].opus) || LEVELS[level].suffix;
const showLevel = () => text('level-now', 'Now: ' + LEVELS[level].name + ' (' + LEVELS[level].kbps + ' kbps, ' + (address() === LEVELS[level].opus ? 'Opus' : 'MP3') + ')');
// Adding #opus to the address of an open page does not load it again.
addEventListener('hashchange', () => {
  const before = address();
  opus = opusHere(); opusFails = 0;
  if (address() !== before) connect();
});
const MINUTE = 60000, LONGEST = 30 * MINUTE;
const savedQuality = (() => { try { return localStorage.getItem('pref-quality'); } catch { return null; } })();
let level = LEVELS.findIndex((l) => String(l.kbps) === savedQuality), auto = level < 0;
if (auto) level = 0;
let stalls = [], stoppedAt = 0, calmSince = 0, raisedAt = -Infinity, patience = 3 * MINUTE, testing = false;
const canDrop = () => auto && level < LEVELS.length - 1;
const setLevel = (to, note) => {
  level = to;
  tries = 0;
  connect(note);
};
const drop = () => {
  if (!canDrop()) return false;
  if (performance.now() - raisedAt < 5 * MINUTE) patience = Math.min(patience * 2, LONGEST);
  raisedAt = -Infinity;
  setLevel(level + 1, 'Slow connection. Switching to a lighter stream...');
  return true;
};
// Room for a level means the test data arrives at twice its speed, next to the music that is playing.
const hasRoom = async (kbps) => {
  const abort = new AbortController();
  const late = setTimeout(() => abort.abort(), PROBE_BYTES * 8 / (kbps * 2));
  try {
    const r = await fetch(base + '.probe?r=' + Date.now(), { cache: 'no-store', signal: abort.signal });
    return r.ok && (await r.arrayBuffer()).byteLength === PROBE_BYTES;
  } catch { return false; }
  finally { clearTimeout(late); }
};
// Changing level is a short gap, so it is done as a new track starts, or after a much longer calm in a long one. Not
// while the page is hidden: a locked phone may refuse to start the audio again.
const raise = async (newTrack) => {
  const ready = () => auto && level > 0 && wanted && live && hearing && document.visibilityState === 'visible';
  if (testing || !ready() || performance.now() - calmSince < patience * (newTrack ? 1 : 4)) return;
  const from = level, since = calmSince;
  testing = true;
  const room = await hasRoom(LEVELS[from - 1].kbps);
  testing = false;
  if (level !== from || calmSince !== since || !ready()) return;
  if (!room) { calmSince = performance.now(); return; }
  raisedAt = performance.now();
  setLevel(from - 1, 'Switching to better sound...');
};

const detach = () => {
  clearTimeout(timer); clearTimeout(stall); timer = 0; stall = 0;
  stalls = []; calmSince = performance.now();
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
const connect = async (note) => {
  showLevel();
  if (!wanted || !live) return;
  detach();
  text('msg', note || (tries ? 'Reconnecting...' : 'Connecting...'));
  const src = base + address() + '?r=' + Date.now();
  audio.src = src;
  try { await audio.play(); }
  catch (e) {
    if (audio.getAttribute('src') !== src) return; // replaced by a newer connection, which answers for itself
    if (e && e.name === 'NotAllowedError') stop('The stream is live. Press play to listen.');
    else retry();
  }
};
const retry = () => {
  if (!wanted) return;
  if (!hearing && address() === LEVELS[level].opus && ++opusFails > 2) opus = false;
  detach();
  text('msg', 'Reconnecting...');
  sync();
  const delay = tries ? Math.min(1000 * 2 ** (tries - 1), 10000) : 250;
  tries += 1;
  timer = setTimeout(() => { timer = 0; connect(); }, delay);
};
const offAir = () =>
  wanted
    ? startsAt ? 'You are in. The music starts by itself.' : 'Waiting for the host to go live...'
    : startsAt ? 'Press play now and the music starts by itself.' : 'The stream is off right now. Press play to join when it starts.';
const start = () => {
  wanted = true; tries = 0;
  sync();
  if (live) connect();
  else { text('msg', ''); text('title', offAir()); }
};

play.addEventListener('click', () => (wanted ? stop('') : start()));
audio.addEventListener('playing', () => { hearing = true; tries = 0; opusFails = 0; clearTimeout(stall); stall = 0; text('msg', ''); sync(); });
// Chrome sends one more of these after the music has stopped, so only real progress means it goes on.
audio.addEventListener('timeupdate', () => { if (audio.currentTime > stoppedAt + 0.5) { clearTimeout(stall); stall = 0; } });
audio.addEventListener('waiting', async () => {
  if (!wanted || stall) return;
  if (performance.now() - movedAt < MINUTE) { movedAt = -Infinity; return retry(); }
  stoppedAt = audio.currentTime;
  // Only a stop in music that was playing counts as a repeat: the wait at the start of a connection is normal.
  if (hearing) {
    const now = performance.now();
    stalls = stalls.filter((at) => now - at < MINUTE).concat(now);
    calmSince = now;
  }
  const again = stalls.length > 1, src = audio.getAttribute('src'), mine = stall = setTimeout(retry, 12000);
  if (!canDrop()) return;
  // The station may be what paused (the host skipped a song): a lighter stream helps only if this connection is slow.
  if ((await hasRoom(LEVELS[level].kbps)) || !wanted || audio.getAttribute('src') !== src) return;
  if (again) drop();
  else if (stall === mine) { clearTimeout(stall); stall = setTimeout(() => { if (!drop()) retry(); }, 5000); }
});
audio.addEventListener('error', () => wanted && audio.getAttribute('src') && retry());
audio.addEventListener('ended', () => wanted && retry());
// Paused from outside the page (lock screen, headphones unplugged): the page follows, so the button tells the truth.
// Browsers also send this just before 'ended', when the connection closed: that one is for the reconnect.
audio.addEventListener('pause', () => { if (wanted && !audio.ended && audio.getAttribute('src')) stop(''); });
if (navigator.mediaSession) {
  const handlers = { play: () => { if (!wanted) start(); }, pause: () => { if (wanted) stop(''); }, stop: () => { if (wanted) stop(''); } };
  for (const [action, handler] of Object.entries(handlers)) {
    try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* not supported here */ }
  }
}
// Another network (wifi to mobile data): the old connection is dead, but the browser may wait on it for minutes. What is
// in hand plays on; the moment it runs out, connect anew instead of hoping.
let movedAt = -Infinity;
const moved = () => {
  movedAt = performance.now();
  tries = 0;
  if (timer) { clearTimeout(timer); timer = 0; connect(); }
  refresh();
};
window.addEventListener('online', moved);
if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', () => { if (navigator.onLine) moved(); });
// The last resort: some browsers stop without any event. Music that should play but has not moved for 15 s is started again.
let lastAt = -1, movingAt = performance.now();
setInterval(() => {
  const now = performance.now();
  if (!wanted || !live || timer || !audio.getAttribute('src') || audio.currentTime !== lastAt) { lastAt = audio.currentTime; movingAt = now; return; }
  if (now - movingAt > 15000) { movingAt = now; retry(); }
}, 1000);
$('volume').addEventListener('input', (e) => { audio.volume = Number(e.target.value); });

const clockText = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const countText = (left) => {
  const s = Math.ceil(left), days = Math.floor(s / 86400), hours = Math.floor(s / 3600) % 24;
  const rest = String(Math.floor(s / 60) % 60).padStart(hours || days ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0');
  return (days ? days + (days === 1 ? ' day ' : ' days ') : '') + (hours || days ? hours + ':' : '') + rest;
};
const countdown = () => {
  const on = !live && startsAt > 0;
  $('countdown').hidden = !on;
  if (!on) return;
  const left = (startsAt - performance.now()) / 1000;
  text('soon', left > 0 ? 'Starts in' : '');
  text('left', left > 0 ? countText(left) : 'Starting...');
  if (left <= 0 && !asked) { asked = true; setTimeout(refresh, 1000); }
};
const songLine = (song, side) => {
  const li = document.createElement('li');
  for (const part of [song.artist ? song.artist + ' \u2013 ' + song.title : song.title, side]) {
    const span = document.createElement('span');
    span.textContent = part;
    li.append(span);
  }
  return li;
};
const agoText = (seconds) => {
  const m = Math.round(seconds / 60);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
};
const showSongs = (box, list, side) => {
  $(box).hidden = !list.length;
  $(box).querySelector('ol').replaceChildren(...list.map((song) => songLine(song, side(song))));
};
const tick = () => {
  countdown();
  const has = live && clock.length > 0;
  $('time').hidden = !has;
  if (!has) return;
  const at = Math.min(clock.length, clock.elapsed + (performance.now() - clock.at) / 1000);
  $('bar').value = at / clock.length;
  text('pos', clockText(at));
  text('rem', '-' + clockText(clock.length - at));
};
setInterval(tick, 500);

// One look at a time, each with a limit: on a dying connection they would pile up. Asked for again meanwhile: one more.
let looking = false, lookAgain = false, misses = 0, run = '';
const refresh = async () => {
  if (looking) { lookAgain = true; return; }
  looking = true;
  const abort = new AbortController(), late = setTimeout(() => abort.abort(), 10000);
  try {
    const r = await fetch(base + '.json', { cache: 'no-store', signal: abort.signal });
    if (!r.ok) throw new Error();
    const s = await r.json();
    const restarted = Boolean(run && s.run && run !== s.run), back = misses > 0 || restarted;
    run = s.run || '';
    misses = 0;
    const was = live;
    live = Boolean(s.live);
    clock = { elapsed: Number(s.elapsed) || 0, length: Number(s.length) || 0, at: performance.now() };
    const before = startsAt;
    startsAt = typeof s.startsIn === 'number' ? performance.now() + s.startsIn * 1000 : 0;
    if (Math.abs(startsAt - before) > 2000) {
      asked = false;
      if (startsAt) text('when', new Date(Date.now() + s.startsIn * 1000).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }));
    }
    showSongs('up-next', live ? s.next || [] : [], () => '');
    showSongs('played', (s.recent || []).slice(0, 5), (song) => agoText(song.ago));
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
    const newTrack = trackId !== String(s.track);
    trackId = String(s.track);
    hasLyrics = live && Boolean(s.lyrics);
    $('lyrics-btn').hidden = !hasLyrics;
    if (!hasLyrics) closeLyrics();
    else if (lyricsOpen && lyricsFor !== String(s.track)) loadLyrics(String(s.track));
    text('title', live ? s.title : offAir());
    text('status', live ? (s.listeners === 1 ? '1 listening' : s.listeners + ' listening') : 'Off air');
    if (!live && was && wanted) { detach(); tries = 0; text('msg', 'The stream stopped. Waiting for it to start again...'); }
    // The server is back after it could not be reached: no need to sit out the rest of a long wait.
    if (back && live && wanted && timer) { clearTimeout(timer); timer = 0; tries = 0; }
    // After a crash the browser may not notice that the old connection is dead: connect anew when the music runs out.
    if (restarted && live && wanted && audio.getAttribute('src')) { if (stall) { tries = 0; retry(); } else movedAt = performance.now(); }
    if (live && wanted && !hearing && !timer && !audio.getAttribute('src')) connect();
    raise(newTrack);
    if (navigator.mediaSession && lastTrack !== (live ? s.track + ':' + Boolean(s.art) : '')) {
      lastTrack = live ? s.track + ':' + Boolean(s.art) : '';
      navigator.mediaSession.metadata = live ? new MediaMetadata({ title: s.title || 'Live Radio', artist: s.artist || 'Live Radio', album: s.album || '', artwork: s.art ? [{ src: base + '.art?t=' + s.track }] : [] }) : null;
    }
  } catch {
    // One failed look says nothing about the music, which comes over its own connection: what was known stays true.
    misses += 1;
    if (!hearing || misses > 1) text('status', 'Cannot reach the stream');
  }
  clearTimeout(late);
  looking = false;
  sync();
  tick();
  if (lookAgain) { lookAgain = false; refresh(); }
};
refresh();
setInterval(refresh, 5000);

// ---- together: nickname, who is here, reactions, chat and requests. One event stream in, one address to send to. ----
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let me = store.get('listenerKey');
if (!/^[0-9a-f]{32}$/.test(me)) {
  me = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  store.set('listenerKey', me);
}
const ANSWERS = { waiting: 'Waiting for the host', downloading: 'On its way', added: 'Added', declined: 'Not this time', failed: 'Did not work' };
const el = (tag, value, cls) => { const n = document.createElement(tag); n.textContent = value; if (cls) n.className = cls; return n; };
const say = async (type, value) => {
  try {
    const r = await fetch(base + '.say', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: me, type, text: value }) });
    if (r.ok) return '';
    return (await r.json()).error || 'That did not work. Try again.';
  } catch { return 'Could not send. Try again.'; }
};
const sendForm = (form, field, problem, type, done) => {
  let busy = false;
  $(form).addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = $(field).value.trim();
    if (!value || busy) return;
    busy = true;
    const why = await say(type, value);
    busy = false;
    text(problem, why);
    if (!why) done(value);
  });
};
let naming = false, restored = false;
const showNaming = (on) => {
  naming = on;
  $('name-form').hidden = !on;
  $('rename').setAttribute('aria-expanded', String(on));
  if (on) $('nick').focus();
};
$('rename').addEventListener('click', () => showNaming(!naming));
sendForm('name-form', 'nick', 'name-problem', 'name', (value) => { store.set('nickname', value); showNaming(false); $('rename').focus(); });
sendForm('chat-form', 'line', 'chat-problem', 'chat', () => { $('line').value = ''; });
sendForm('ask-form', 'song', 'ask-problem', 'request', () => { $('song').value = ''; });

const showRoom = (s) => {
  $('party').hidden = false;
  buttons.forEach((b) => { b.disabled = false; });
  const count = s.guests ? s.guests + (s.guests === 1 ? ' guest' : ' guests') : '';
  text('here', 'Here now: ' + s.people.concat(count || []).join(', '));
  text('you', 'You are ' + s.you.name);
  text('rename', s.you.named ? 'Change' : 'Choose a nickname');
  $('chat-part').hidden = !s.chat;
  $('ask-part').hidden = !s.requests && !s.mine.length;
  $('ask-form').hidden = !s.requests;
  $('mine').replaceChildren(...s.mine.slice(-5).reverse().map((m) => {
    const li = document.createElement('li');
    li.append(el('span', m.text), el('span', ANSWERS[m.state] || ''));
    return li;
  }));
  // A nickname from an earlier visit is used again, once per connection.
  const before = store.get('nickname');
  if (!s.you.named && before && !restored) { restored = true; say('name', before); }
  if (!naming && !$('nick').value) $('nick').value = before;
};
const showChat = (list) => {
  const box = $('chat'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const ids = new Set(list.map((m) => String(m.id)));
  for (const li of [...box.children]) if (!ids.has(li.dataset.id)) li.remove();
  const have = new Set([...box.children].map((li) => li.dataset.id));
  // Only new lines are added, so a screen reader does not read the whole chat again.
  for (const m of list) {
    if (have.has(String(m.id))) continue;
    const li = document.createElement('li');
    li.dataset.id = m.id;
    if (m.kind !== 'person') li.className = m.kind;
    if (m.from) li.append(el('b', m.from), ' ');
    li.append(m.text);
    box.append(li);
  }
  box.hidden = !list.length;
  if (atEnd) box.scrollTop = box.scrollHeight;
};
const EMOJI = ['\u{1F525}', '❤️', '\u{1F64C}', '\u{1F60D}', '\u{1F389}', '\u{1F44F}'];
const buttons = EMOJI.map((e, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.disabled = true; b.textContent = e;
  b.setAttribute('aria-label', 'Send ' + e);
  b.addEventListener('click', () => say('react', i));
  $('react').appendChild(b);
  return b;
});
const rise = (i, who) => {
  const box = $('floaters');
  if (!EMOJI[i] || box.children.length > 30) return;
  const up = document.createElement('div');
  up.className = 'fl';
  up.style.left = 8 + Math.random() * 78 + '%';
  up.style.setProperty('--dx', Math.round(Math.random() * 60 - 30) + 'px');
  up.textContent = EMOJI[i];
  if (who) { const tag = document.createElement('small'); tag.textContent = who; up.appendChild(tag); }
  box.appendChild(up);
  setTimeout(() => up.remove(), 3200);
};

const join = () => {
  const source = new EventSource(base + '.events?k=' + me);
  source.addEventListener('open', () => { restored = false; });
  source.addEventListener('room', (e) => showRoom(JSON.parse(e.data)));
  source.addEventListener('station', refresh); // on or off air, or another song
  source.addEventListener('chat', (e) => showChat(JSON.parse(e.data)));
  // The browser reconnects by itself after a dropped line, but gives up after a refusal (full, or a replaced link).
  source.addEventListener('reaction', (e) => { const r = JSON.parse(e.data); rise(r.e, r.n); });
  source.addEventListener('error', () => { buttons.forEach((b) => { b.disabled = true; }); if (source.readyState === 2) { $('party').hidden = true; setTimeout(join, 15000); } });
};
if (window.EventSource) join();

// ---- settings: options kept on this device only ----
const panel = $('settings'), gear = $('settings-btn');
const SAVED = ['keepAwake', 'nickname', 'pref-quality', 'pref-colours', 'pref-calm', 'listenerKey'];
let returnTo = null;
const openSettings = () => {
  returnTo = document.activeElement;
  panel.hidden = false;
  document.body.classList.add('modal');
  gear.setAttribute('aria-expanded', 'true');
  $('settings-close').focus();
};
const closeSettings = () => {
  panel.hidden = true;
  document.body.classList.remove('modal');
  gear.setAttribute('aria-expanded', 'false');
  (returnTo || gear).focus();
};
gear.addEventListener('click', () => (panel.hidden ? openSettings() : closeSettings()));
$('settings-close').addEventListener('click', closeSettings);
panel.addEventListener('click', (e) => { if (e.target === panel) closeSettings(); });
panel.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return closeSettings();
  if (e.key !== 'Tab') return;
  const items = [...panel.querySelectorAll('button, input')].filter((el) => !el.disabled && !el.closest('[hidden]'));
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
$('keep-none').hidden = Boolean(navigator.wakeLock);

const levelChoices = [...panel.querySelectorAll('input[name=quality]')];
const showChoice = () => levelChoices.forEach((c) => { c.checked = c.value === (auto ? 'auto' : String(LEVELS[level].kbps)); });
const choose = (value) => {
  const picked = LEVELS.findIndex((l) => String(l.kbps) === value), before = level;
  auto = picked < 0;
  patience = 3 * MINUTE;
  // Automatic carries on from the level that is playing, unless nothing is: then it starts with the best.
  if (!auto || !wanted) level = Math.max(0, picked);
  showChoice();
  if (level !== before) setLevel(level, 'Changing the quality...');
};
for (const c of levelChoices) c.addEventListener('change', () => { if (c.checked) { store.set('pref-quality', c.value); choose(c.value); } });
showChoice();
setLevel(level);

const coloursBox = $('colours');
coloursBox.checked = colours;
coloursBox.addEventListener('change', () => {
  colours = coloursBox.checked;
  store.set('pref-colours', colours ? '1' : '0');
  tint(lastPalette);
});
// Reduce motion follows the phone's own setting until the listener chooses.
const systemCalm = Boolean(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const calmBox = $('calm');
const setCalm = (on) => {
  document.body.classList.toggle('calm', on);
  document.body.classList.toggle('motion', !on && systemCalm);
  calmBox.checked = on;
};
setCalm(store.get('pref-calm') ? store.get('pref-calm') === '1' : systemCalm);
calmBox.addEventListener('change', () => { store.set('pref-calm', calmBox.checked ? '1' : '0'); setCalm(calmBox.checked); });

$('forget').addEventListener('click', () => {
  try { SAVED.forEach((k) => localStorage.removeItem(k)); } catch { /* private mode */ }
  $('nick').value = '';
  if ($('awake').checked) { $('awake').checked = false; awake = false; unwake(); }
  choose('auto');
  colours = true;
  coloursBox.checked = true;
  tint(lastPalette);
  setCalm(systemCalm);
  text('forgot', 'Done. This device has forgotten your nickname and settings. Reload the page to start fresh.');
});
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

const LEVEL_OPTIONS = LEVELS.map(
  (l) =>
    `      <label class="opt"><input type="radio" name="quality" value="${l.kbps}"><span>${l.name}<small>${l.hint}</small></span></label>`,
).join('\n');

export const LISTENER_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>Live Radio</title>
<link rel="icon" href="/listen/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/listen/icon.png">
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
  <div id="countdown" hidden><i id="soon">Starts in</i> <b id="left" role="timer"></b><span id="when"></span></div>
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
  <label class="vol">Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="1"></label>
  <audio id="audio" preload="none"></audio>
  <section id="up-next" class="songs" aria-label="Up next" hidden><h2>Up next</h2><ol></ol></section>
  <section id="played" class="songs" aria-label="Recently played" hidden><h2>Recently played</h2><ol></ol></section>
  <section id="party" aria-label="Listening together" hidden>
    <p id="here"></p>
    <p id="you-line"><span id="you"></span> <button id="rename" type="button" aria-expanded="false" aria-controls="name-form">Choose a nickname</button></p>
    <form id="name-form" hidden><input id="nick" aria-label="Nickname" placeholder="Nickname" maxlength="24" autocomplete="nickname"><button>Save</button></form>
    <p id="name-problem" class="problem" role="alert"></p>
    <div id="chat-part">
      <h2>Chat</h2>
      <ul id="chat" role="log" aria-label="Chat messages" tabindex="0" hidden></ul>
      <form id="chat-form"><input id="line" aria-label="Message" placeholder="Say something" maxlength="280" autocomplete="off"><button>Send</button></form>
      <p id="chat-problem" class="problem" role="alert"></p>
    </div>
    <div id="ask-part">
      <h2>Request a song</h2>
      <form id="ask-form"><input id="song" aria-label="Song title or link" placeholder="Artist and title, or a link" maxlength="200" autocomplete="off"><button>Request</button></form>
      <p id="ask-problem" class="problem" role="alert"></p>
      <ul id="mine" aria-label="Your requests"></ul>
    </div>
  </section>
  <footer>Plays in this page. No app or player needed.</footer>
</main>
<div id="floaters" aria-hidden="true"></div>
<button id="settings-btn" type="button" aria-label="Settings" aria-haspopup="dialog" aria-expanded="false" aria-controls="settings">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg>
</button>
<div id="settings" hidden>
  <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <div class="sheet-head"><h2 id="settings-title">Settings</h2><button id="settings-close" type="button" aria-label="Close settings">&#x2715;</button></div>
    <p class="hint">These are kept on this device only.</p>
    <h3>Listening</h3>
    <fieldset class="levels"><legend>Sound quality</legend>
      <p id="level-now" class="hint"></p>
      <label class="opt"><input type="radio" name="quality" value="auto"><span>Automatic<small>Starts with the best, and goes lower if your connection is too slow for it.</small></span></label>
${LEVEL_OPTIONS}
    </fieldset>
    <label id="keep" class="opt keep" hidden><input id="awake" type="checkbox"><span>Keep screen on<small>While you are listening, so the page is not put to sleep.</small></span></label>
    <p id="keep-none" class="hint" hidden>Keeping the screen on is not available in this browser.</p>
    <h3>Look</h3>
    <label class="opt"><input id="colours" type="checkbox"><span>Colours from the cover<small>The page takes its colours from the picture of the song.</small></span></label>
    <label class="opt"><input id="calm" type="checkbox"><span>Reduce motion<small>Less moving: no bouncing bars, floating emoji or slides. Follows your phone until you choose.</small></span></label>
    <h3>This device</h3>
    <button id="forget" type="button">Forget my nickname and settings</button>
    <p id="forgot" class="hint" role="status"></p>
  </section>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
