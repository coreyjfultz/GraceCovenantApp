'use dom';
/**
 * The writing desk's editor: a page you type the sermon on, with a Word-like toolbar.
 *
 * A DOM component: on the computer (web and the Windows app) it is part of the page; on a phone or
 * tablet Expo runs it in a web view, so the editor is the same everywhere. It reports the
 * manuscript as clean HTML (src/lib/workshop/manuscript.ts) and takes passages and clips to insert
 * through the `command` prop.
 */
import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type ReactNode } from 'react';

import { cleanHtml, MANUSCRIPT_CSS, minutesToPreach, parseManuscript, wordCount } from '@/lib/workshop/manuscript';

export type EditorCommand = { id: number; html: string };
export type EditorColors = { page: string; paper: string; text: string; muted: string; border: string; accent: string; button: string; active: string };

type Props = {
  initialHtml: string;
  onChange: (html: string) => Promise<void> | void;
  command?: EditorCommand | null;
  colors: EditorColors;
  fontSize?: number;
  dom?: import('expo/dom').DOMProps;
};

type Active = { b: boolean; i: boolean; u: boolean; block: string; ul: boolean; ol: boolean; center: boolean };
const NONE: Active = { b: false, i: false, u: false, block: 'p', ul: false, ol: false, center: false };

export default function ManuscriptEditor({ initialHtml, onChange, command, colors, fontSize = 18 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommand = useRef<number | null>(command?.id ?? null);
  const [active, setActive] = useState<Active>(NONE);
  const [words, setWords] = useState(() => wordCount(parseManuscript(initialHtml)));
  const [state, setState] = useState<'saved' | 'saving'>('saved');

  // The page's content is set once; after that the browser owns it, so the caret never jumps.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = initialHtml || '<p><br></p>';
    try {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      // Older engines: the defaults are fine.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const el = ref.current;
    if (!el) return;
    const html = cleanHtml(el.innerHTML);
    setWords(wordCount(parseManuscript(html)));
    Promise.resolve(onChange(html)).finally(() => setState('saved'));
  };
  const changed = () => {
    setState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  // Save what's pending when the page goes away.
  useEffect(() => () => {
    if (timer.current) flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep track of where the caret is, so an insert from the tools lands there, and light up the toolbar.
  useEffect(() => {
    const onSel = () => {
      const el = ref.current;
      const sel = document.getSelection();
      if (!el || !sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.commonAncestorContainer)) return;
      saved.current = r.cloneRange();
      const q = (c: string) => {
        try {
          return document.queryCommandState(c);
        } catch {
          return false;
        }
      };
      let block = 'p';
      try {
        block = String(document.queryCommandValue('formatBlock') || 'p').toLowerCase().replace(/[<>]/g, '');
      } catch {
        // keep 'p'
      }
      setActive({ b: q('bold'), i: q('italic'), u: q('underline'), block, ul: q('insertUnorderedList'), ol: q('insertOrderedList'), center: q('justifyCenter') });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  const restore = () => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const sel = document.getSelection();
    if (saved.current && sel) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    } else if (sel) {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  };

  const exec = (cmd: string, value?: string) => {
    restore();
    document.execCommand(cmd, false, value);
    changed();
  };
  const block = (tag: string) => exec('formatBlock', active.block === tag && tag !== 'p' ? 'p' : tag);

  // Passages and clips sent from the notes and tools beside the page.
  useEffect(() => {
    if (!command || command.id === lastCommand.current) return;
    lastCommand.current = command.id;
    restore();
    document.execCommand('insertHTML', false, command.html);
    changed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    const clean = html
      ? cleanHtml(html)
      : text
          .split(/\r?\n\s*\r?\n/)
          .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>')}</p>`)
          .join('');
    document.execCommand('insertHTML', false, clean);
    changed();
  };

  const bar: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', padding: '8px 10px', borderBottom: `1px solid ${colors.border}`, background: colors.page, position: 'sticky', top: 0, zIndex: 2 };
  const minutes = minutesToPreach(words);

  return (
    <div style={{ height: '100%', width: '100%', display: 'flex', flexDirection: 'column', background: colors.page, color: colors.text, fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
      <style>{`${MANUSCRIPT_CSS}
.ms-page:focus{outline:none}
.ms-page{caret-color:${colors.accent}}
.ms-page blockquote{border-left-color:${colors.accent}}
.ms-tb{border:1px solid transparent;background:transparent;color:${colors.text};border-radius:6px;min-width:34px;height:34px;padding:0 8px;font-size:15px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px}
.ms-tb:hover{border-color:${colors.border}}
.ms-tb.on{background:${colors.active};border-color:${colors.border}}
.ms-sep{width:1px;height:22px;background:${colors.border};margin:0 4px}
html,body,#root{height:100%;margin:0}
@media (max-width:600px){.ms-scroll{padding:0 0 40vh!important}.ms-page{padding:18px 16px!important;border-radius:0!important;border-left:0!important;border-right:0!important;box-shadow:none!important}.ms-tb{min-width:32px;padding:0 6px}}
`}</style>
      <div style={bar} onMouseDown={(e) => e.preventDefault()}>
        <Tb label="Undo" onPress={() => exec('undo')}>↶</Tb>
        <Tb label="Redo" onPress={() => exec('redo')}>↷</Tb>
        <span className="ms-sep" />
        <Tb label="Title" on={active.block === 'h1'} onPress={() => block('h1')}><b>Title</b></Tb>
        <Tb label="Heading" on={active.block === 'h2'} onPress={() => block('h2')}><b>H</b></Tb>
        <Tb label="Subheading" on={active.block === 'h3'} onPress={() => block('h3')}><i>h</i></Tb>
        <Tb label="Normal text" on={active.block === 'p' || active.block === 'div' || !active.block} onPress={() => block('p')}>¶</Tb>
        <Tb label="Quotation" on={active.block === 'blockquote'} onPress={() => block('blockquote')}>❝</Tb>
        <span className="ms-sep" />
        <Tb label="Bold (Ctrl+B)" on={active.b} onPress={() => exec('bold')}><b>B</b></Tb>
        <Tb label="Italic (Ctrl+I)" on={active.i} onPress={() => exec('italic')}><i style={{ fontFamily: 'Georgia, serif' }}>I</i></Tb>
        <Tb label="Underline (Ctrl+U)" on={active.u} onPress={() => exec('underline')}><u>U</u></Tb>
        <Tb label="Highlight" onPress={() => exec('hiliteColor', '#fff1a8')}><span style={{ background: '#fff1a8', color: '#222', padding: '0 4px', borderRadius: 3 }}>ab</span></Tb>
        <Tb label="Clear formatting" onPress={() => exec('removeFormat')}>T̸</Tb>
        <span className="ms-sep" />
        <Tb label="Bulleted list" on={active.ul} onPress={() => exec('insertUnorderedList')}>••</Tb>
        <Tb label="Numbered list" on={active.ol} onPress={() => exec('insertOrderedList')}>1.</Tb>
        <Tb label={active.center ? 'Align left' : 'Centre'} on={active.center} onPress={() => exec(active.center ? 'justifyLeft' : 'justifyCenter')}>≡</Tb>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: colors.muted, whiteSpace: 'nowrap' }}>
          {words.toLocaleString()} words{minutes ? ` · about ${minutes} min` : ''} · {state === 'saving' ? 'Saving…' : 'Saved'}
        </span>
      </div>
      <div className="ms-scroll" style={{ flex: 1, overflowY: 'auto', padding: '18px 12px 40vh' }} onClick={(e) => e.target === e.currentTarget && ref.current?.focus()}>
        <div
          ref={ref}
          className="ms ms-page"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          role="textbox"
          aria-multiline="true"
          aria-label="Sermon manuscript"
          onInput={changed}
          onPaste={onPaste}
          onBlur={() => timer.current && flush()}
          style={{
            maxWidth: 720, margin: '0 auto', minHeight: '70vh', background: colors.paper, color: colors.text,
            border: `1px solid ${colors.border}`, borderRadius: 8, padding: '36px 44px',
            fontFamily: 'Georgia, "Times New Roman", serif', fontSize, lineHeight: 1.6, boxShadow: '0 1px 6px rgba(0,0,0,.06)',
            wordWrap: 'break-word',
          }}
        />
      </div>
    </div>
  );
}

function Tb({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`ms-tb${on ? ' on' : ''}`} title={label} aria-label={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onPress}>
      {children}
    </button>
  );
}
