// Return only the date prefix. Never turn a malformed day into a valid year.
export function prefix(value) {
  const match = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?=$|T|[\s\p{P}])(?!-\d)/u.exec(value?.trim());
  if (!match) return '';
  const [, year, month = '1', day = '1'] = match;
  const d = new Date(Date.UTC(+year, +month - 1, +day));
  if (d.getUTCFullYear() !== +year || d.getUTCMonth() !== +month - 1 || d.getUTCDate() !== +day) return '';
  return d.toISOString().slice(0, match[3] ? 10 : match[2] ? 7 : 4);
}
export function entryDate(entry) {
  return entry.date !== undefined ? prefix(entry.date) : prefix(entry.detail) || prefix(entry.text);
}

// Some old lists repeat the same date in both text and detail. Preserve
// the stored source and omit only the redundant prefix in a dated view.
export function eventText(entry) {
  const date = entryDate(entry);
  const text = entry.text.trim();
  return date && text.startsWith(date) && prefix(text) === date ? text.slice(date.length).replace(/^[\s.,:;–—-]+/u, '') || text : text;
}
