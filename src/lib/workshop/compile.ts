/** Gathers a preparation's work into one document, a preaching-notes skeleton and a members' outline. */
import { divisionCount, fieldsFor, roman, STATUS_LABELS, stepWork, tentativeDivisions, USES, type Prep } from './preps';
import { PHASES, STEPS, type StepDef } from './workbook';

const f = (p: Prep, n: number, id: string) => stepWork(p, n).fields[id]?.trim() ?? '';
const short = (label: string) => label.replace(/\s*\(.*?\)\s*$/, '').replace(/[:?]\s*$/, '');

/** The headings of Step 13's divisions, or else Step 12's tentative divisions, one per line. */
export function divisions(p: Prep): string[] {
  const from13 = Array.from({ length: divisionCount(p) }, (_, i) => f(p, 13, `d${i + 1}h`)).filter(Boolean);
  if (from13.length) return from13;
  return tentativeDivisions(p);
}

/** A first draft of Step 19's one page of notes, from the work already done. */
export function notesSkeleton(p: Prep): string {
  const lines: string[] = [];
  const add = (label: string, text: string) => text && lines.push(`${label}: ${text}`);
  lines.push(`Text: ${p.passage}${p.unit ? ` (unit ${p.unit})` : ''}`);
  add('Proposition', f(p, 10, 'proposition') || f(p, 6, 'thrust'));
  add('Doctrine', f(p, 7, 'doctrine'));
  add('Aim', f(p, 10, 'aim'));
  add('Introduction', f(p, 18, 'intro'));
  const ds = divisions(p);
  ds.forEach((d, i) => {
    lines.push('', `${roman(i + 1)}. ${d}`);
    const n = i + 1;
    for (const [k, label] of [['d', 'Doctrine'], ['e', 'Experience'], ['p', 'Practice']] as const) {
      const t = f(p, 13, `d${n}${k}`);
      if (t) lines.push(`   ${label}: ${t.split('\n')[0]}`);
    }
    // The uses of this division (Step 14), applied as it is expounded.
    for (const u of USES) {
      const t = f(p, 14, `u${n}_${u.id}`);
      if (t) lines.push(`   Use (${u.label.split(' /')[0].toLowerCase()}): ${t.split('\n')[0]}`);
    }
  });
  const uses = USES.map((u) => [u.label, f(p, 14, u.id)] as const).filter(([, t]) => t);
  if (uses.length) {
    lines.push('', 'Uses:');
    for (const [label, t] of uses) lines.push(`   ${label}: ${t.split('\n')[0]}`);
  }
  const christ = f(p, 16, 'path');
  if (christ) lines.push('', `Christ: ${christ}`);
  const offer = f(p, 16, 'gospel');
  if (offer) lines.push(`Offer: ${offer}`);
  add('\nClimax', f(p, 18, 'climax'));
  return lines.join('\n');
}

/** The outline posted with the sermon for members: proposition, then the divisions. */
export function membersOutline(p: Prep): string {
  const prop = f(p, 10, 'proposition') || f(p, 6, 'thrust');
  const ds = divisions(p);
  return [prop, ...ds.map((d, i) => `${roman(i + 1)}. ${d}`)].filter(Boolean).join('\n');
}

export type CompiledStep = { step: StepDef; status: string; fields: { label: string; text: string }[]; clips: { text: string; source: string }[]; transcripts: string[]; photos: number };
export type Compiled = { title: string; passage: string; unit: string; preach_on: string | null; phases: { title: string; steps: CompiledStep[] }[] };

/** Everything written so far, in the workbook's order. Steps with nothing in them are left out. */
export function compile(p: Prep): Compiled {
  return {
    title: p.title || p.passage,
    passage: p.passage,
    unit: p.unit,
    preach_on: p.preach_on,
    phases: PHASES.map((ph) => ({
      title: ph.title,
      steps: STEPS.filter((s) => s.phase === ph.id)
        .map((s) => {
          const w = stepWork(p, s.n);
          return {
            step: s,
            status: STATUS_LABELS[w.status],
            fields: fieldsFor(s, p).map((fd) => ({ label: short(fd.label), text: w.fields[fd.id]?.trim() ?? '' })).filter((x) => x.text),
            clips: w.clips.map((c) => ({ text: c.text, source: c.source })),
            transcripts: w.photos.map((ph) => ph.transcript?.trim() ?? '').filter(Boolean),
            photos: w.photos.length,
          };
        })
        .filter((c) => c.fields.length || c.clips.length || c.transcripts.length || c.photos),
    })).filter((ph) => ph.steps.length),
  };
}

export function compiledText(c: Compiled): string {
  const out: string[] = [c.title, [c.title !== c.passage ? c.passage : '', c.unit ? `Unit: ${c.unit}` : '', c.preach_on ? `To be preached ${c.preach_on}` : ''].filter(Boolean).join(' · '), ''];
  for (const ph of c.phases) {
    out.push(ph.title.toUpperCase(), '');
    for (const s of ph.steps) {
      out.push(`Step ${s.step.n}. ${s.step.title} (${s.status})`);
      for (const fd of s.fields) out.push(`${fd.label}:`, fd.text, '');
      for (const cl of s.clips) out.push(`“${cl.text}” (${cl.source})`, '');
      for (const t of s.transcripts) out.push('From handwritten notes:', t, '');
      if (s.photos && !s.transcripts.length) out.push(`[${s.photos} photo${s.photos === 1 ? '' : 's'} of handwritten notes]`, '');
      out.push('');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const paras = (s: string) => esc(s).split(/\n{2,}/).map((x) => `<p>${x.replace(/\n/g, '<br>')}</p>`).join('');

/** A printable page (web). */
export function compiledHtml(c: Compiled): string {
  const body = c.phases
    .map(
      (ph) =>
        `<h2>${esc(ph.title)}</h2>` +
        ph.steps
          .map(
            (s) =>
              `<section><h3>Step ${s.step.n}. ${esc(s.step.title)} <small>${esc(s.status)}</small></h3>` +
              s.fields.map((fd) => `<h4>${esc(fd.label)}</h4>${paras(fd.text)}`).join('') +
              s.clips.map((cl) => `<blockquote>${paras(cl.text)}<cite>${esc(cl.source)}</cite></blockquote>`).join('') +
              s.transcripts.map((t) => `<h4>From handwritten notes</h4>${paras(t)}`).join('') +
              (s.photos && !s.transcripts.length ? `<p class="muted">${s.photos} photo${s.photos === 1 ? '' : 's'} of handwritten notes</p>` : '') +
              `</section>`,
          )
          .join(''),
    )
    .join('');
  const sub = [c.title !== c.passage ? c.passage : '', c.unit ? `Unit: ${c.unit}` : '', c.preach_on ? `To be preached ${c.preach_on}` : ''].filter(Boolean).join(' · ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>
body{font:16px/1.55 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1.5rem;color:#222}
h1{margin-bottom:.2rem}h2{border-bottom:1px solid #ccc;margin-top:2.2rem;font-size:1.2rem;text-transform:uppercase;letter-spacing:.06em}
h3{margin:1.4rem 0 .4rem;font-size:1.05rem}h3 small{font-weight:normal;color:#777;font-size:.8rem;margin-left:.4rem}
h4{margin:.8rem 0 .2rem;font:600 .8rem system-ui,sans-serif;color:#555;text-transform:uppercase;letter-spacing:.04em}
p{margin:.2rem 0 .6rem}blockquote{margin:.6rem 0;padding-left:1rem;border-left:3px solid #b08d57}cite{display:block;font-size:.85rem;color:#666}
.muted{color:#777;font-style:italic}section{break-inside:avoid-page}
</style></head><body><h1>${esc(c.title)}</h1><p class="muted">${esc(sub)}</p>${body}</body></html>`;
}
