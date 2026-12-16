# Market review

Written 2026-12-15. Scores and scenarios are judgement and assumptions, not measured data. Not legal or financial advice.

## Where the project stands
- 69 of 82 backlog items done at the time of review; all security, robustness and quality items closed.
- No git tag or release; every feature since 0.1.1 is listed as Unreleased.
- No known outside users. The app has no telemetry by design, so GitHub stars, clones and issues are the only demand signal.

## Narrative
- **Now:** the safe, self-hosted control panel for yt-dlp, with a player and a private radio built in. Proof points: shell-safe quoting, one-command container, localhost by default, no accounts, no telemetry.
- **Next:** your own radio station and listening room in one container. The no-sign-up listen link is what no yt-dlp front end offers.
- Lead with legitimate sources (own uploads, Creative Commons, lectures, archives), as in [POSITIONING.md](POSITIONING.md).

## Markets, best fit first (by the default weights)
Self-hosters and homelab users; friend groups and listening parties; music collectors and hobby DJs; creators backing up their own uploads; educators, researchers and archivists; community radio and podcasters; privacy-minded households; yt-dlp power users (largest, least willing to pay).

## Revenue scenarios at maturity (about year 5, gross per year)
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
