// Text states given to Jev. Same builder is used for reference videos and for our drafts, so scores are comparable.
// Narration speed is often 140-160 words/min; 2,200 words is about 15 minutes.
export const FORMAT = 'YouTube video'; // default; reference.json usually carries its own format
const words = (t, a, b) => t.split(/\s+/).slice(a, b).join(' ');
export function states(title, text, format = FORMAT) { // text: plain narration, no timestamps
  const w = text.split(/\s+/).length;
  const opening = words(text, 0, 2200);
  const full = w <= 2200 ? text : [words(text, 0, 900), '[…] ' + words(text, Math.floor(w * 0.3), Math.floor(w * 0.3) + 250), '[…] ' + words(text, Math.floor(w * 0.6), Math.floor(w * 0.6) + 250), '[…] ' + words(text, w - 300, w)].join(' ');
  return { title: { title, format }, opening: { title, format, opening_15min: opening }, full: { title, format, script_sampled: full } };
}
// Reference transcript → plain text: drop timestamps; stop at the last caption (music tail has none).
export const plainRef = tr => tr.replace(/^\[[^\]]+\] /gm, '').replace(/\s+/g, ' ').trim();
