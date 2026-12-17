// Listens to a live stream like a player would and reports whether it keeps up with the clock.
//   node scripts/check-stream.mjs <listen link> [seconds=120] [level: 128 | 64 | 32]
// Run it on the host, not in the container: the container's clock is one of the things being checked.
// The link is a secret, so it is never printed.
const [link, seconds = '120', level = '128'] = process.argv.slice(2);
const suffix = { 128: '.mp3', 64: '.64.mp3', 32: '.32.mp3' }[level];
if (!link || !suffix || !(Number(seconds) > 0)) {
  console.error('Usage: node scripts/check-stream.mjs <listen link> [seconds=120] [128|64|32]');
  process.exit(2);
}
const url = link.replace(/(\.mp3)?$/, suffix);
const bytesPerSecond = (Number(level) * 1000) / 8;
const began = Date.now();
const until = began + Number(seconds) * 1000;
const at = () => `${((Date.now() - began) / 1000).toFixed(1).padStart(6)} s`;

let drops = 0;
let dry = 0;
let lowest = Infinity;
let longestGap = 0;
while (Date.now() < until) {
  const asked = Date.now();
  let first = 0;
  let last = 0;
  let got = 0;
  let empty = false;
  let shown = 0;
  /** Seconds of music a player that started with the first byte would still have. */
  const cushion = () => got / bytesPerSecond - (Date.now() - first) / 1000;
  const look = setInterval(() => {
    if (Date.now() >= until) return stop.abort();
    if (!first || Date.now() - first < 2000) return;
    const left = cushion();
    lowest = Math.min(lowest, left);
    if (left < 0 && !empty) {
      dry++;
      console.log(`${at()}  ran dry`);
    }
    empty = left < 0;
    if (Date.now() - shown > 10_000) {
      shown = Date.now();
      console.log(`${at()}  ${left.toFixed(1)} s in hand`);
    }
  }, 100);
  const stop = new AbortController();
  try {
    const res = await fetch(url, { signal: stop.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    for await (const chunk of res.body) {
      const now = Date.now();
      if (!first) {
        first = last = now;
        console.log(`${at()}  first sound after ${now - asked} ms`);
      }
      longestGap = Math.max(longestGap, now - last);
      last = now;
      got += chunk.length;
    }
    throw new Error('the connection ended');
  } catch (e) {
    if (Date.now() < until) {
      drops++;
      console.log(`${at()}  dropped: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  } finally {
    clearInterval(look);
  }
}
console.log(
  `\nLowest cushion ${Number.isFinite(lowest) ? `${lowest.toFixed(1)} s` : 'unknown'}, ran dry ${dry}x, dropped ${drops}x, longest pause in the data ${longestGap} ms`,
);
process.exit(dry || drops ? 1 : 0);
