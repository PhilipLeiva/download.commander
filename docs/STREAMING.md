# Streaming: keeping it responsive and unbroken

What a listener notices is simple: how soon the music starts, and whether it ever stops. This page is about those two things: the rules, what went wrong before and how it was found, what happens when a part fails, and how to measure. How the stream is put together is in [ARCHITECTURE.md](ARCHITECTURE.md#live-stream).

## Targets

| What | Target | Measured (2026-12-16) |
|---|---|---|
| Press play to first sound, any level | under 1 s | 0.2 to 0.6 s |
| Host goes live to first sound, for a page that is waiting | under 2 s | 0.8 s |
| Host starts another playlist, gap for listeners | under 1 s | 0.6 s |
| Music in hand while playing (High, Medium) | 8 s, never under 2 s | 7 to 8 s |
| Encoder or Icecast restarts | not heard | not heard (2 s away) |
| The app restarts, gap for listeners | under 3 s, same song goes on | 1.8 s (restart); 3 s (killed, back after 3 s) |
| A file hangs | next file, no dropped listeners | silence for a few seconds, then the next |

Measured on one machine, at home, with Chrome. Not yet on a real phone or through the tunnel (#83).

## Rules

1. **Pace by the wall clock, never by ffmpeg's `-re`.** See the first lesson below.
2. **A listener's cushion is the only protection there is.** It is what Icecast sends at once (`burst` in `server/levels.ts`), and it never grows back by itself: anything that sends even 1% too slowly empties it sooner or later. So whatever can take time (tags, a slow disk, a track change) has to fit inside it.
3. **Never let the source go quiet.** Icecast drops a source after 10 s without data (`source-timeout`), and with it every listener.
4. **Never wait without a limit** for a disk, a process, a connection or a fetch. Each wait has a time after which something else happens.
5. **Nothing ends a show except the host, a minute and a half of failed restarts of the encoder, or the app being away for more than 10 minutes.**
6. **A failure of one thing is not a failure of another.** The page gets its details and its music over different connections: one failed look at `.json` does not mean that the music stopped.
7. **Do not believe browser events alone.** They come late, twice or not at all. `currentTime` moving is the only proof of music.
8. **Test for minutes, not seconds, and against the clock of the host.** The worst bug was invisible for the first minute.

## Lessons: four faults found in real use

### The station sent music too slowly, so everybody ran dry after a minute

- **Seen:** music stopped for a moment about once a minute, on a perfect connection, at every level.
- **Cause:** ffmpeg's `-re` follows the machine's *monotonic* clock. In Docker Desktop's virtual machine that clock ran about 6.5% slow, while the wall clock was corrected in jumps of 2 s or so. A listener's player runs on real time, so it used 4 s of cushion in about 60 s. `-re` also starts anew with each file, so every track change cost a moment more.
- **Fix:** `server/pace.ts` feeds the encoder by `Date.now()`, on one timeline for the whole show, 8 s ahead. Corrections of the clock up to 10 s are made up for; a bigger jump (sleep) starts the timeline over.
- **To see it:** compare both clocks inside the container. They should agree within a few ms; a difference of hundreds is the fault. It comes and goes.

  ```
  docker exec housecast-app node -e "const a=Date.now(),b=performance.now();setTimeout(()=>console.log('wall',Date.now()-a,'mono',Math.round(performance.now()-b)),30000)"
  ```
- **Watch out:** `setTimeout`, `performance.now()` and ffmpeg all follow the slow clock. That is fine for "wait a little and look again", and wrong for "how much music is due".

### Starting another playlist silently disconnected the listeners

- **Cause:** when a connection ends, browsers send `pause` just before `ended`. The page took that `pause` for the listener's own (lock screen, headphones) and stopped for good.
- **Fix:** `pause` while `audio.ended` is true belongs to the reconnect.

### The automatic reconnect could cancel itself

- **Cause:** Chrome sends one more `timeupdate` after the music has stopped. The page took it for progress and cleared its 12 s reconnect timer.
- **Fix:** only a `currentTime` that has moved more than half a second counts.

### High took almost 5 seconds to start

- **Cause:** Chrome hands audio on in blocks of 32 KB and wants about four of them at 128k. Icecast's default burst is 64 KB, so the rest came at the speed of the music. At 32k a block is 8 s of music, so a burst of 4 s stalled for ever.
- **Fix:** a burst per level (128, 64, 48 KB), set in `icecast/start.sh` and checked against `server/levels.ts` by a test.
- **Price:** listeners are 8 s behind (Low 12 s), so a skip is heard that much later. Less delay means less cushion and a slower start; do not trade it without measuring all three.

## What happens when a part fails

| Failure | Before | Now | Where |
|---|---|---|---|
| Icecast or the encoder goes away | The show ended for everybody, until the host noticed | The encoder is started again after 0.5, 1, 2, 4, 8, 10 ... s (12 tries in a row). The host sees "Trying again" | `encode` |
| The same, for listeners | Cut off | Their connection is held for up to 10 s and goes on with the new stream (see "Joining two streams"), so it is not heard while the cushion lasts. Players that asked for ICY titles are cut off instead, because the titles sit at fixed distances | `attach` in `listen` |
| The encoder is running but takes no data (Icecast frozen) | Dead air | Killed after 15 s, then as above | `lookAfter` |
| A file hangs, or the disk does | Listeners cut off after 10 s and refused from then on, while the host still saw "live" | Silence goes out when less than 2 s is left; after 15 s the next file plays | `lookAfter`, `within` |
| A listener comes before the stream is ready | Refused, tried again 1 s later | The request waits for it, up to 10 s | `attach` |
| A phone disappears without goodbye | Could hold one of the 25 places for many minutes | Let go after 60 s without taking data | `GONE` |
| The host goes live, stops, or the song changes | Seen at the next look, up to 5 s later | Pushed to the pages (`station` event), which look at once. The look every 5 s remains as a safety net | `stationChanged` |
| One look at `.json` fails | The page thought the station was off air, and did not reconnect | The last known state stays; "Cannot reach the stream" after two failures | `refresh` in the page |
| The phone changes from wifi to mobile data | Up to 12 s of silence | Plays what is in hand, then connects at once | `moved` in the page |
| The browser stops without any event | Silent until the listener pressed play | Connects again after 15 s without progress | the watchdog in the page |
| Downloads and conversions use every core | Same priority as the stream | Lower priority | `server/priority.ts` |
| A proxy reuses a connection that the server just closed (an occasional 502) | Possible, Node closes idle ones after 5 s | Kept 95 s, longer than cloudflared's 90 s | `KEEP_ALIVE` |

| The app restarts, crashes or is rebuilt | The show was over | It goes on by itself, see below | `server/onair.ts`, `resume`, `suspend` |

## After a restart of the app

While a show is on, `DATA_DIR/onair.json` holds the playlist as it is being played (with requests put in), which file is on and how far it had been *sent*. It is written at the start, every 5 s, and once more when the app closes in an orderly way. `createApp` reads it and goes on from there.

- **From what was sent, not what was heard:** listeners still play the 8 s they have in hand, and then get what follows. After a crash, up to 5 s are heard twice.
- **It does not start by itself when** the host stopped the show (the file is removed), the app was away for more than 10 minutes, or the show was started this way 3 times without running for a minute (it may be what brings the app down).
- **The host is told:** "The app was restarted, and the show went on by itself" in the health line.
- **Not kept:** recently played, chat and requests. They are in memory.
- **`resume()` has to be the last thing in `createApp`.** It looks up files at once. Called earlier, it ran before the look-up existed, every file seemed to be missing, and the show went on with the wrong song. Only a test through the whole app shows this.
- **The page** finds out from `run` in `.json`, a value that is new for each process. After a crash a browser may not notice that its connection is dead (Chrome sat silent for 12 s), so the page connects anew when its music runs out, or at once if it already has.
- To stay off air over a restart, stop the stream first.

The same moments are shown to the host: the Party tab has a health line (`components/StreamHealth.tsx`, from `health` in `GET /api/stream`).

- **Healthy, running low, reconnecting.** "Running low" means under 4 s sent ahead; a clock correction alone can take 2 or 3 of the 8, which is why it is not higher. "Reconnecting" lasts until a new encoder has run for 3 s.
- **Seconds in hand** is what the server has sent ahead, the same for everybody. It says nothing about one listener's own connection.
- **Listeners on a lower quality** are counted per level. The server cannot tell a choice from Automatic giving way to a slow line; several at once suggests the host's own upload is too slow.
- **Problems** of this show, the last 5, each text once with a count; the same one within 30 s is one problem that lasts. They are cleared at the next start. To report a new kind, call `note()` in `server/stream.ts` with words that a host understands and no path.
- A file that the host skips before it sounds is neither a problem nor a failed file. It used to count as failed, so a few quick skips ended the show.

Every recovery writes a line starting with `Stream` to the container's log: `docker logs housecast-app`. None of them should be there on a normal day.

## Formats: Opus beside MP3

Medium and Low are encoded twice, as Opus (`.64.ogg`, `.32.ogg`) and as MP3. High is MP3 only. The page takes Opus where the browser can play it.

| | Treble kept (pink noise, 12 kHz / 15 kHz) | Channels |
|---|---|---|
| Medium, MP3 | -6 dB / -16 dB | stereo |
| Medium, Opus | 0 / 0 | stereo |
| Low, MP3 | -15 dB / -28 dB | mono |
| Low, Opus | 0 / 0 | stereo |

This shows what is cut off, not how good it sounds; published listening tests put Opus at 64k at or above MP3 at 96k and more. Five outputs take about 4% of one core, three took 2%.

- **Why not AAC:** every iPhone plays it, but the ffmpeg in the image has only plain AAC, which gains little at these speeds. The kind made for them (HE-AAC) needs an encoder that Debian does not build in, for licence reasons.
- **Constant bitrate (`-vbr off`) is a must.** Opus normally sends next to nothing in a quiet passage. Chrome waits for blocks of 32 KB, and would stop in the middle of a soft song. Tested with 40 s of silence.
- **Apple devices get MP3 for now.** Safari 18.4 is said to play Ogg Opus files; whether an endless stream lasts, also with the phone locked, nobody has tested here. To try: add `#opus` to the listen link and choose Low (High is always MP3). The line under "Sound quality" in the page's settings must say `Now: Low (32 kbps, Opus)`; the Icecast access log shows `/live-32.ogg` once the listener leaves. If it holds, remove the `Apple` check in `server/listener-page.ts`.
- **The way back:** if Opus does not start three times in a row, the page uses MP3 until it is loaded again.
- **Song titles** are only announced on the MP3 mounts: Icecast does not take them this way for Ogg.

### Joining two streams

When Icecast restarts, a listener's connection goes on with the new stream. Ogg begins with its own headers, and Chrome plays on without a gap. MP3 needs care: the old stream ends and the new one begins in the middle of a frame, and what lies around the seam can look like a frame of another kind. Chrome then gave up with "Unsupported midstream configuration change" (seen at Low, mono taken for stereo). `server/mp3.ts` fills up the cut frame with zeros and starts the new stream at its first real frame. Checked with four restarts in a row at every level.

## Measuring

`scripts/check-stream.mjs` listens like a player and reports the time to the first sound, the cushion, and every drop. It ends with an error if the music would have stopped.

```
node scripts/check-stream.mjs <listen link> 300 128
```

- Run it on the host, not in the container, and for at least 5 minutes: the cushion has to be as big at the end as at the beginning.
- It counts as a listener. Its link is the secret one, so do not paste its command line anywhere.
- Do this after every change to pacing, levels, bursts, ffmpeg or the Docker setup.

**Causing failures on purpose.** Never on the station that is on air: start copies of both images on their own network, with `./server` and `./lib` mounted over the app's to test without building. While `check-stream` runs:

| To test | Do |
|---|---|
| Icecast restarts | `docker restart -t 1 <icecast>` |
| Icecast freezes | `docker pause <icecast>`, and `unpause` after 25 s |
| A file hangs | `kill -STOP` the ffmpeg with `loudnorm` in its command line |

Then do it once more with the page open in a real browser: `jsdom` has no player, and both Chrome faults above were only found that way. In the page, log `playing`, `waiting`, `pause` and `ended` with `currentTime`. Use a low volume rather than mute: a muted page may be paused by the browser.

Automated: `tests/pace.test.ts`, `tests/mp3.test.ts`, `tests/stream.test.ts` ("when something fails"), `tests/listener-page.test.ts` ("quality").
