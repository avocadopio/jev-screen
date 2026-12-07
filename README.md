# jev-screen

A cheap check for YouTube titles and scripts **before** you spend money on voice-over and visuals.

Point it at the competitor channels in your niche. It downloads their recent videos and subtitles, works out which videos did better or worse than usual for each channel, and scores them. Then it compares your own title ideas and draft scripts against that reference set.

## What it does

1. **Builds a reference set from channel URLs** (`build-reference.mjs`).
   - Lists the newest uploads of each channel and downloads English subtitles with yt-dlp.
   - Adjusts views for channel size and upload date: each video is compared with the 8 videos of the same channel closest in date. Videos are then sorted into top 25%, middle and bottom 25% per channel.
   - Asks the Jev model a set of yes/no questions about each title, opening and ending.
   - Saves only public titles, channel names, view tier and scores. Subtitle text stays in a local cache and is never written to the output.
2. **Scores your titles.** Gives a percentile against the reference set and the 3 most similar reference titles.
3. **Checks your script.** Compares your opening and ending against the reference videos (for example: a concrete scene early, no list-style structure, a calm ending).
4. **Free local checks.** Optional word-count range and sentence length trend. No API calls.

Results are **warnings, not verdicts**. Use them with your own judgment.

## How it works

Questions live in `core.json` and are answered by the Jev decision model (`typesafe/jev-1.14`) through the OpenRouter decisions API. Jev returns probabilities only and does not rewrite anything. Edit `core.json` to ask questions that fit your niche. The bundled `data/reference.json` is a sample set (280 videos, 6 channels, December 2026).

Cost: about $0.0005 per reference video when building, $0.0001 per title and $0.0005 per script when screening.

## Usage

Requires Node 20+, [yt-dlp](https://github.com/yt-dlp/yt-dlp) and an OpenRouter key.

```bash
export OPENROUTER_API_KEY=sk-or-...

# 1. Build a reference set from competitor channels
node build-reference.mjs \
  --channel https://www.youtube.com/@ChannelA \
  --channel https://www.youtube.com/@ChannelB \
  --per-channel 50 --min-age-days 30 \
  --format "short description of the video format"

# 2. Compare title ideas
node screen-script.mjs --titles-only --alt "Title idea A" --alt "Title idea B"

# 3. Script + title
node screen-script.mjs draft.md --title "Your Title"

# Free local checks only
node screen-script.mjs --check-local draft.md --min-words 4500 --max-words 5200

# Tests
node --test
```

Options: `--reference <file>` uses another reference set, `--questions <file>` uses another question set, `--min-minutes <n>` skips short videos when building.

Output labels are in Korean (`소재_백분위` = topic percentile, `판정` = verdict, `위반의심` = possible rule miss).

## Limits

- The signal is weak. In the sample set the title score had a rank correlation of about 0.2 with adjusted views.
- Videos need English subtitles (manual or automatic). Videos younger than `--min-age-days` are skipped because their views are not settled.

## License

MIT
