'use dom';
/**
 * The print preview: the manuscript laid out on its sheets (src/lib/workshop/paginate.ts), shown
 * small, and handed back as a finished document for the printer or a PDF.
 *
 * A DOM component, because laying out pages needs a browser to measure the lines: on the computer
 * it is part of the page, on a phone it runs in a web view.
 */
import { useEffect, useRef, useState } from 'react';

import type { PageLayout } from '@/lib/workshop/manuscript';
import { paginate, printDocument, SHEETS } from '@/lib/workshop/paginate';

type Props = {
  html: string;
  layout: PageLayout;
  fontPt: number;
  title: string;
  /** The document to print, and how many pages it has. */
  onPaged: (doc: string, pages: number) => Promise<void> | void;
  dom?: import('expo/dom').DOMProps;
};

export default function ManuscriptPages({ html, layout, fontPt, title, onPaged }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState('');
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    // Wait a moment for the fonts, so the lines are measured as they'll print.
    let live = true;
    const run = () => {
      if (!live) return;
      const opts = { layout, fontPt, title };
      const pages = paginate(document, html, opts);
      const d = printDocument(pages, opts);
      setDoc(d);
      onPaged(d, pages.length);
    };
    const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
    if (fonts?.ready) fonts.ready.then(run, run);
    else setTimeout(run, 50);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, layout, fontPt, title]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sheetPx = SHEETS[layout].sheet[0] * 96;
  const scale = width ? Math.min(1, (width - 16) / sheetPx) : 0.5;

  return (
    <div ref={box} style={{ height: '100%', width: '100%', overflowY: 'auto', overflowX: 'hidden', padding: '12px 0 40px', boxSizing: 'border-box' }}>
      <style>{'html,body,#root{height:100%;margin:0}'}</style>
      {doc ? (
        <div style={{ width: sheetPx * scale, height: height * scale, margin: '0 auto' }}>
          <iframe
            title="Print preview"
            srcDoc={doc}
            scrolling="no"
            onLoad={(e) => setHeight((e.currentTarget.contentDocument?.documentElement.scrollHeight ?? 0) + 4)}
            style={{ width: sheetPx, height: height || 2000, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: 'transparent' }}
          />
        </div>
      ) : (
        <p style={{ textAlign: 'center', fontFamily: 'system-ui, sans-serif', color: '#888' }}>Laying out the pages…</p>
      )}
    </div>
  );
}
