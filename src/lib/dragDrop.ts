/**
 * Drag and drop from the Sermon Workshop's tools into the boxes you write in (on a computer: the
 * web app and the Windows app). A verse, a cross-reference, a doctrine, a quotation: drag its card
 * into an answer box, the notes or the manuscript, and its words land where you drop them with
 * where they came from. Phones keep the clip button (browsers there don't drag between boxes).
 *
 * The browser does the dropping itself (any box that takes typing takes dropped text); this file
 * makes the cards draggable, and tidies a drop into a plain text box onto a line of its own.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';

import { formatReference } from './bible/books';
import type { ClipSource } from './workshop/preps';

/** Marks a drag as one of ours (so a drop knows to tidy it), alongside the plain text. */
export const CLIP_TYPE = 'application/x-grace-clip';

export type DragClip = { text: string; source: string; from?: ClipSource };

const web = Platform.OS === 'web';

/**
 * How a dragged clip reads where it's dropped: "Hebrews 2:6 — But one…", or "“…” (Spurgeon, …)".
 * The NASB and the ESV keep their tags after the words, as their owners ask.
 */
export function dropText({ text, source, from }: DragClip): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (from?.type === 'bible') return `${formatReference(from.ref)} — ${t}${/ \((?:NASB 1995|ESV)\)/.exec(source)?.[0] ?? ''}`;
  return source ? `“${t}” (${source})` : t;
}

function start(e: DragEvent, clip: DragClip | null) {
  if (!clip || !e.dataTransfer) return false;
  e.dataTransfer.setData('text/plain', dropText(clip));
  e.dataTransfer.setData(CLIP_TYPE, '1');
  e.dataTransfer.effectAllowed = 'copy';
  return true;
}

/**
 * Make an element (a card in the tools) draggable on the web. `get` gives what it carries, read
 * when the drag starts; null: nothing to drag.
 */
export function useDraggable(ref: RefObject<unknown>, get: (() => DragClip | null) | null | undefined) {
  const latest = useRef(get);
  useEffect(() => {
    latest.current = get;
  });
  const on = !!get;
  useEffect(() => {
    const el = ref.current as HTMLElement | null;
    if (!web || !on || !el || typeof el.addEventListener !== 'function') return;
    el.setAttribute('draggable', 'true');
    el.style.cursor = 'grab';
    const onStart = (e: DragEvent) => {
      // A drag that starts in a text box isn't the card's.
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      if (!start(e, latest.current?.() ?? null)) e.preventDefault();
    };
    el.addEventListener('dragstart', onStart);
    return () => {
      el.removeEventListener('dragstart', onStart);
      el.removeAttribute('draggable');
      el.style.cursor = '';
    };
  }, [ref, on]);
}

/**
 * Words chosen (highlighted) in a passage: dragging them carries the verse reference along.
 * `refFor(selection)` gives the clip for the highlighted words, or null to leave the drag as it is.
 */
export function useSelectionDrag(ref: RefObject<unknown>, refFor: (sel: Selection) => DragClip | null, ready = true) {
  const latest = useRef(refFor);
  useEffect(() => {
    latest.current = refFor;
  });
  useEffect(() => {
    const el = ref.current as HTMLElement | null;
    if (!web || !el || typeof el.addEventListener !== 'function') return;
    const onStart = (e: DragEvent) => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      start(e, latest.current(sel));
    };
    el.addEventListener('dragstart', onStart);
    return () => el.removeEventListener('dragstart', onStart);
  }, [ref, ready]);
}

/**
 * A plain text box (TextInput on the web is a textarea): after one of our cards is dropped in,
 * put it on a line of its own, and call `set` with the new text (the box's own onChangeText has
 * already had the browser's version).
 */
export function useDropTidy(ref: RefObject<unknown>, set: (value: string) => void) {
  const latest = useRef(set);
  useEffect(() => {
    latest.current = set;
  });
  useEffect(() => {
    const el = ref.current as HTMLTextAreaElement | HTMLInputElement | null;
    if (!web || !el || typeof el.addEventListener !== 'function') return;
    const onDrop = (e: DragEvent) => {
      const types = e.dataTransfer?.types;
      if (!types || !Array.from(types).includes(CLIP_TYPE)) return;
      const payload = e.dataTransfer?.getData('text/plain') ?? '';
      if (!payload) return;
      // The browser inserts it after this event; tidy once it has.
      setTimeout(() => {
        const v = el.value;
        let i = (el.selectionEnd ?? 0) - payload.length;
        if (v.slice(i, i + payload.length) !== payload) i = v.lastIndexOf(payload);
        if (i < 0) return;
        // Not in the middle of a word or a sentence: before the line it was dropped on, if it
        // was dropped in that line's first half, otherwise after it; on a line of its own.
        const rest = v.slice(0, i) + v.slice(i + payload.length);
        const ls = rest.lastIndexOf('\n', i - 1) + 1;
        let le = rest.indexOf('\n', i);
        if (le < 0) le = rest.length;
        let next: string;
        let caret: number;
        if (ls === le) {
          next = rest.slice(0, ls) + payload + rest.slice(ls);
          caret = ls + payload.length;
        } else if (i - ls < (le - ls) / 2) {
          next = rest.slice(0, ls) + payload + '\n' + rest.slice(ls);
          caret = ls + payload.length;
        } else {
          next = rest.slice(0, le) + '\n' + payload + rest.slice(le);
          caret = le + 1 + payload.length;
        }
        if (next !== v) latest.current(next);
        // The caret just after it (the browser leaves the dropped words highlighted, and a
        // second card dropped onto a highlight would be lost).
        setTimeout(() => {
          try {
            el.setSelectionRange(caret, caret);
          } catch {
            // the box may have gone
          }
        }, 0);
      }, 0);
    };
    el.addEventListener('drop', onDrop as EventListener);
    return () => el.removeEventListener('drop', onDrop as EventListener);
  }, [ref]);
}
