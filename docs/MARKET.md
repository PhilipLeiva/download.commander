# Market review

First written 2026-12-15 as Download Commander; updated 2026-12-18 after the rename to Housecast and the listener and reliability work. Scores and scenarios are judgement and assumptions, not measured data. Not legal or financial advice. A dashboard version with sliders was made from these numbers.

## Where the project stands (2026-12-18)
- 105 of 113 backlog items done (93%); all security, robustness and quality items closed. Open: #64 (extension signing), #83 (real-device test), #85 to #89 (launch and decisions), #102 (link preview).
- 229 commits, about 18,400 lines of TypeScript, 32 test files. 91 commits landed in the three days after the first review.
- Still no git tag or release (version 0.1.1); every feature since is listed as Unreleased. The demo is private. No outside users are known, and the app has no telemetry by design, so GitHub stars, clones and issues are the only demand signal.
- Since 15 December: renamed to Housecast (#90, #107); listener chat, reactions, nicknames, song requests the host approves, countdown, recently played and up next; stream quality levels with Opus and automatic step-down; a self-restarting stream that resumes after an app restart; LRCLIB lyrics, timed lyrics and right-to-left text; delete to a trash folder; link check with history; notes as a retry list; the server split into modules.

## Narrative
- **Now:** your own music library and private radio in one self-hosted container, with a safe yt-dlp command builder. Proof points: shell-safe quoting, one-command container, localhost by default, no accounts, no telemetry, a stream that restarts itself.
- **Next:** the easiest way to run a private radio for your friends from home. Prove it on real phones (#83), ship and go public (#85, #86), then let stars and issues decide whether a paid layer is worth designing (#87, #89).
- Lead with legitimate sources (own uploads, Creative Commons, lectures, archives), as in [POSITIONING.md](POSITIONING.md). The radio is for invited listeners and is not a public directory.
- Name: Housecast is shared with small home-audio projects and podcasts, and its PyPI, Docker Hub and .com names are taken (#90). A trademark register search is still to do before going public.

## Markets, best fit first (by the default weights)
Self-hosters and homelab users; friend groups and listening parties; music collectors and hobby DJs; creators backing up their own uploads; privacy-minded households; educators, researchers and archivists; community radio and podcasters (lower since the radio is invite-only by design); yt-dlp power users (largest, least willing to pay).

## Revenue scenarios at maturity (about year 5, gross per year)
Unchanged since 2026-12-15: the rename and new features do not change any input, and nothing has been launched to support them.

| Scenario | Within current policy | If gated streams are allowed |
|----------|----------------------|------------------------------|
| Conservative (2,000 installs) | $3k | $6k |
| Base (10,000 installs) | $18k | $59k |
| Ambitious (40,000 installs) | $137k | $489k |

Streams: donations (inside policy), paid support for teams (services only), Pro licence and managed relay (both need a policy change and legal advice). "Active installs" cannot be observed today and is the least certain input.

## Anchors found (2026 snapshots, confidence varies)
- yt-dlp: about 21M PyPI downloads a month (automated installs inflate it); about 447k Homebrew installs in 30 days.
- MeTube, the closest web UI: roughly 13k GitHub stars.
- Plex Pass: $69.99 a year. Navidrome's Open Collective shows $2.88 raised in total; under 40% of GitHub Sponsors profiles had received any gift.
- Not found: unique yt-dlp users, install counts for self-hosted media servers, Docker pulls for MeTube.

## Weekly demand log (#86)
| Week of | Stars | Clones | Outside issues or discussions |
|---------|-------|--------|-------------------------------|
