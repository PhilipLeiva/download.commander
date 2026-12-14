// Stand-in for yt-dlp in server tests. Behaviour is chosen by the URL it is given.
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('2026.01.01');
  process.exit(0);
}
const url = args[args.length - 1];
console.log(`ARGS ${args.join(' ')}`);
if (url.includes('sleep')) {
  // A grandchild, like ffmpeg under yt-dlp. Its pid is recorded so the test can check it is gone after a cancel.
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  writeFileSync(process.env.FAKE_PID_FILE ?? 'child.pid', String(child.pid));
  console.log('started');
  setTimeout(() => {}, 60000);
} else if (url.includes('botcheck') && (url.includes('always') || !args.includes('--extractor-args'))) {
  console.error('ERROR: [youtube] x: Sign in to confirm you’re not a bot.');
  process.exit(1);
} else if (url.includes('fail')) {
  console.error('ERROR: boom');
  process.exit(1);
} else {
  console.log('[download]  50.0% of 1.00MiB at 1.00MiB/s ETA 00:01');
  console.log('[download] 100.0% of 1.00MiB at 1.00MiB/s ETA 00:00');
  writeFileSync('video.txt', 'hello');
  if (url.includes('two-tracks')) {
    const list = args[args.indexOf('--print-to-file') + 2];
    for (const name of ['1 first.mp3', '2 second.mp3']) {
      writeFileSync(name, 'x');
      appendFileSync(list, `${process.cwd()}/${name}\n`);
    }
  }
}
