/**
 * Turns YouVersion's HTML for a chapter into one line of text per verse.
 *
 * A verse starts at <span class="yv-v" v="16"></span>, followed by its printed number in
 * <span class="yv-vlbl">. Small capitals ("L<span class="sc">ord</span>", and the Old Testament
 * quoted in the New) become capitals, as the NASB is printed in plain text. In a few places the
 * space after italics or small capitals is missing from the source ("the LORDforever"); it is put back.
 */
export function chapterVerses(html: string): string[] {
  const out: string[] = [];
  const open: string[] = []; // the classes of the elements we are inside
  let verse = 0;
  let ended = false; // italics or small capitals have just ended
  const add = (s: string) => {
    if (verse) out[verse - 1] = (out[verse - 1] ?? '') + s;
  };
  for (const [, tag, text] of html.matchAll(/(<[^>]*>)|([^<]+)/g)) {
    if (text !== undefined) {
      if (open.includes('yv-vlbl')) continue;
      const t = decode(text);
      if (ended && /^\p{L}/u.test(t) && /[\p{L},;:.?!]$/u.test(out[verse - 1] ?? '')) add(' ');
      ended = false;
      add(open.includes('sc') || open.includes('nd') ? t.toUpperCase() : t);
      continue;
    }
    const name = /^<\/?([a-z0-9]+)/i.exec(tag)?.[1].toLowerCase() ?? '';
    if (name === 'br') add(' ');
    else if (tag.startsWith('</')) {
      const cls = open.pop();
      if (name !== 'span') add(' '); // the end of a paragraph or a line of poetry
      else if (cls === 'it' || cls === 'sc' || cls === 'nd') ended = true;
    } else if (!tag.endsWith('/>')) {
      const cls = /\bclass="([^"]*)"/.exec(tag)?.[1] ?? '';
      open.push(cls);
      if (cls === 'yv-v') {
        verse = Number(/\bv="(\d+)/.exec(tag)?.[1] ?? verse);
        ended = false;
      }
    }
  }
  return Array.from(out, (v) => (v ?? '').replace(/\s+/g, ' ').trim());
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (NAMED[name.toLowerCase()] ?? all)));

/**
 * When each verse starts in a recording, in seconds: the first is verse 1. Verses read together
 * ("JHN.3.16-17") start together, and one without a time starts with the verse before it.
 */
export function verseStarts(timings: readonly { passage_id: string; start_ms: number }[] | null): number[] {
  const at: number[] = [];
  for (const t of timings ?? []) {
    for (const part of t.passage_id.split('+')) {
      const [, first, last] = /\.\d+\.(\d+)(?:-(?:\d+\.)?(\d+))?$/.exec(part) ?? [];
      for (let v = Number(first); v <= Number(last ?? first); v++) at[v - 1] ??= t.start_ms / 1000;
    }
  }
  for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i] ?? 0, at[i - 1] ?? 0);
  return at;
}
