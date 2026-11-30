import type { BibleRef } from './bible/books';
import { cleanRef, findReferences } from './bible/refs';

export type OutlinePoint = { marker: string; heading: string; details: string[]; refs: BibleRef[] };
export type OutlineSection = OutlinePoint & { children: OutlinePoint[] };
export type Outline = { intro: string[]; sections: OutlineSection[]; refs: BibleRef[] };

const MARKER = /^\s*((?:[IVXLCivxlc]+|\d{1,2}|[A-Za-z])[.)]|[-•*–])\s+(.+)$/;
const ROMAN = /^(?=[IVX])X{0,3}(IX|IV|V?I{0,3})$/;

type Kind = 'roman' | 'upper' | 'number' | 'lower' | 'bullet';

function kindOf(token: string, lastUpper: string | null): Kind {
  const t = token.replace(/[.)]$/, '');
  if (/^[-•*–]$/.test(token)) return 'bullet';
  if (/^\d+$/.test(t)) return 'number';
  // "C." after "B." is a sub-point letter, not Roman numeral 100.
  const nextUpper = lastUpper ? String.fromCharCode(lastUpper.charCodeAt(0) + 1) : 'A';
  if (ROMAN.test(t) && !(t.length === 1 && t === nextUpper && lastUpper)) return 'roman';
  if (/^[A-Z]$/.test(t)) return 'upper';
  return 'lower';
}

/**
 * Turns a pastor's outline, typed or pasted as plain text, into points:
 *
 *   Introduction line…
 *   I. The Shepherd's Provision (Psalm 23:1-3)
 *      A. He leads — v. 2
 *      Explanation lines become details.
 *   II. The Shepherd's Presence — v. 4
 *
 * The first kind of marker used (I., 1., A., -) becomes the main points; others become
 * sub-points. Scripture references (and "v. 4" relative to the sermon text) are linked.
 */
export function parseOutline(text: string | null | undefined, context?: BibleRef | null): Outline {
  const lines = (text ?? '').split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  const intro: string[] = [];
  const sections: OutlineSection[] = [];
  const order: Kind[] = [];
  let lastUpper: string | null = null;
  let current: OutlinePoint | null = null;
  const anyMarkers = lines.some((l) => MARKER.test(l));

  for (const line of lines) {
    const m = anyMarkers ? line.match(MARKER) : null;
    if (!anyMarkers) {
      const s: OutlineSection = { marker: '', heading: line.trim(), details: [], refs: [], children: [] };
      sections.push(s);
      current = s;
      continue;
    }
    if (!m) {
      if (current) current.details.push(line.trim());
      else intro.push(line.trim());
      continue;
    }
    const kind = kindOf(m[1], lastUpper);
    if (!order.includes(kind)) order.push(kind);
    const point: OutlinePoint = { marker: m[1], heading: m[2].trim(), details: [], refs: [] };
    if (kind === order[0] || !sections.length) {
      sections.push({ ...point, children: [] });
      current = sections[sections.length - 1];
      lastUpper = null;
    } else {
      sections[sections.length - 1].children.push(point);
      current = point;
    }
    if (kind === 'upper') lastUpper = m[1].replace(/[.)]$/, '');
  }

  // Link Scripture. "v. 4" refers to the main point's passage if its heading names one,
  // otherwise to the sermon text (cross-references in sub-points don't change that).
  const all: BibleRef[] = [];
  let sectionCtx = context ?? null;
  const link = (p: OutlinePoint, ctx: BibleRef | null) => {
    p.refs = findReferences([p.heading, ...p.details].join('\n'), ctx).map(cleanRef);
    all.push(...p.refs);
  };
  findReferences(intro.join('\n'), context).forEach((r) => all.push(cleanRef(r)));
  for (const s of sections) {
    const own = findReferences(s.heading, null)[0];
    if (own) sectionCtx = cleanRef(own);
    else if (context) sectionCtx = context;
    link(s, sectionCtx);
    for (const c of s.children) link(c, sectionCtx);
  }
  return { intro, sections, refs: all };
}

/** References for one main point including its sub-points. */
export const sectionRefs = (s: OutlineSection) => [...s.refs, ...s.children.flatMap((c) => c.refs)];
