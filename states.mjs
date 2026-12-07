// Text states given to Jev. Same builder is used for reference videos and for our drafts, so scores are comparable.
// Reference speech rate in this corpus is roughly 140-160 words/min; 15 min ≈ 2,200 words ≈ 12,000 chars.
export const FORMAT = 'English YouTube long-form history narration for falling asleep (calm narrator, 1-3 hours)';
const words = (t, a, b) => t.split(/\s+/).slice(a, b).join(' ');
export function states(title, text) { // text: plain narration, no timestamps
  const w = text.split(/\s+/).length;
  const opening = words(text, 0, 2200);
  const full = w <= 2200 ? text : [words(text, 0, 900), '[…] ' + words(text, Math.floor(w * 0.3), Math.floor(w * 0.3) + 250), '[…] ' + words(text, Math.floor(w * 0.6), Math.floor(w * 0.6) + 250), '[…] ' + words(text, w - 300, w)].join(' ');
  return { title: { title, format: FORMAT }, opening: { title, format: FORMAT, opening_15min: opening }, full: { title, format: FORMAT, script_sampled: full } };
}
// Reference transcript → plain text: drop timestamps; stop at the last caption (music tail has none).
export const plainRef = tr => tr.replace(/^\[[^\]]+\] /gm, '').replace(/\s+/g, ' ').trim();
