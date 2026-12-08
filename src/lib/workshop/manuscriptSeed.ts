/** The manuscript's first page, from the preparation (kept apart from manuscript.ts, which has no app imports). */
import { divisions } from './compile';
import { blocksToHtml, type Block } from './manuscript';
import { stepWork, type Prep } from './preps';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

/** A manuscript to start from: the title and text, the proposition, and a heading for each division. */
export function seedManuscript(p: Prep): string {
  const f = (n: number, id: string) => stepWork(p, n).fields[id]?.trim() ?? '';
  const prop = f(10, 'proposition') || f(6, 'thrust');
  const blocks: Block[] = [
    { kind: 'h1', runs: [{ text: p.title || p.passage }], align: 'center' },
    ...(p.title && p.passage ? [{ kind: 'p' as const, runs: [{ text: p.passage, i: true }], align: 'center' as const }] : []),
    { kind: 'h2', runs: [{ text: 'Introduction' }] },
    { kind: 'p', runs: [] },
  ];
  if (prop) blocks.push({ kind: 'p', runs: [{ text: 'Proposition: ', b: true }, { text: prop }] });
  divisions(p).forEach((d, i) => blocks.push({ kind: 'h2', runs: [{ text: `${ROMAN[i] ?? i + 1}. ${d}` }] }, { kind: 'p', runs: [] }));
  blocks.push({ kind: 'h2', runs: [{ text: 'Application' }] }, { kind: 'p', runs: [] }, { kind: 'h2', runs: [{ text: 'Conclusion' }] }, { kind: 'p', runs: [] });
  return blocksToHtml(blocks);
}
