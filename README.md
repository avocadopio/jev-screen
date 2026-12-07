# jev-screen

A cheap pre-production check for **English "history for sleep" YouTube scripts and titles**.

Before you spend money on voice-over and visuals, run your title (and optionally your draft script) through this tool. It tells you how your topic compares with 280 real videos from 6 channels in this niche, and flags writing habits that often hurt sleep narration.

## What it does

1. **Topic / title score.** Asks four yes/no questions about your title (for example "Does it cover a whole civilization or era?" or "Is it about one single object or food?"). These four were the only title features that tracked views in our reference set. You get a percentile against the 280 reference videos and the 3 most similar reference titles.
2. **Script rule checks.** Checks the opening and the ending of your draft: concrete scene in the first 90 seconds, no list-style structure, no graphic violence early on, a calm ending, and so on. It reports where your draft sits against the reference videos.
3. **Local checks (free, no API).** Word count band, sentence length falling toward the end (to help the listener drift off), and required title disclosures.

Everything is **advisory**. A low score is a warning to look again, not an automatic rejection. The signal is weak (rank correlation about 0.2, AUC about 0.6), so use it together with your own judgment.

## How it works

Questions are answered by the Jev decision model (`typesafe/jev-1.14`) through the OpenRouter decisions API. Jev returns only probabilities. It does not rewrite anything. Reference scores live in `data/reference.json` (public titles, channel names and scores only, no transcripts).

Cost: about $0.0001 per title and $0.0005 per script.

## Usage

Requires Node 20+ and an OpenRouter key.

```bash
export OPENROUTER_API_KEY=sk-or-...

# Compare title ideas
node screen-script.mjs --titles-only --alt "How the Inca Ran an Empire Without Money" --alt "The History of Bread"

# Script + title
node screen-script.mjs draft.md --title "Your Title"

# Free local checks only
node screen-script.mjs --check-local draft.md --title "Your Title"

# Tests
node --test
```

Output labels are in Korean (`소재_백분위` = topic percentile, `판정` = verdict, `위반의심` = possible rule miss).

## Limits

- Built from 6 channels and 280 videos as of December 2026. Niche trends change.
- Script rule checks showed no proven link to views. Treat them as style conventions.

## License

MIT
