/**
 * The service order, built from the bulletin screen: drag a part into place (on a computer; arrows
 * everywhere), take one out, leave one off the printed bulletin, change its hymn or passage, add
 * more hymns, or use Keach's Catechism in place of the London Baptist Confession.
 *
 * It changes this service's plan only. New services still start from the usual order (the
 * church's, or the one saved on the plan screen), so a special service doesn't disturb the rest.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewInstance, type ViewStyle } from 'react-native';

import { LiveField } from '@/components/services/parts';
import { Button, Chip, Icon, IconButton, Row, Txt } from '@/components/ui';
import { confirm } from '@/lib/dialogs';
import type { PartKind, Service, ServicePart } from '@/lib/pastoral/types';
import { newPart, PART_KINDS, partSummary, swapReading } from '@/lib/services/plan';
import { radius, space, useTheme } from '@/lib/theme';

const web = Platform.OS === 'web';
const PART_TYPE = 'application/x-grace-part';
// The web's grab cursor (React Native's own types know only pointer).
const GRAB = { cursor: 'grab' } as unknown as ViewStyle;

/** The parts with one moved before or after another. */
export function movePart(parts: ServicePart[], from: string, to: string, after: boolean): ServicePart[] {
  if (from === to) return parts;
  const moving = parts.find((p) => p.id === from);
  if (!moving) return parts;
  const rest = parts.filter((p) => p.id !== from);
  const i = rest.findIndex((p) => p.id === to);
  if (i < 0) return parts;
  rest.splice(i + (after ? 1 : 0), 0, moving);
  return rest;
}

type Over = { id: string; after: boolean } | null;

/** Drag by the handle, drop on any row (web and the Windows app). */
function useRowDrag(row: RefObject<unknown>, handle: RefObject<unknown>, id: string, onDrop: (from: string, after: boolean) => void, setOver: (o: Over) => void) {
  const latest = useRef({ onDrop, setOver });
  useEffect(() => {
    latest.current = { onDrop, setOver };
  });
  useEffect(() => {
    const el = row.current as HTMLElement | null;
    const h = handle.current as HTMLElement | null;
    if (!web || !el || !h || typeof el.addEventListener !== 'function') return;
    h.setAttribute('draggable', 'true');
    const ours = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(PART_TYPE);
    const half = (e: DragEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientY > r.top + r.height / 2;
    };
    const start = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(PART_TYPE, id);
      e.dataTransfer.setData('text/plain', '');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setDragImage(el, 24, 20);
    };
    const over = (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
      latest.current.setOver({ id, after: half(e) });
    };
    const drop = (e: DragEvent) => {
      if (!ours(e)) return;
      e.preventDefault();
      const from = e.dataTransfer!.getData(PART_TYPE);
      latest.current.setOver(null);
      if (from) latest.current.onDrop(from, half(e));
    };
    const end = () => latest.current.setOver(null);
    h.addEventListener('dragstart', start);
    h.addEventListener('dragend', end);
    el.addEventListener('dragover', over);
    el.addEventListener('drop', drop);
    return () => {
      h.removeEventListener('dragstart', start);
      h.removeEventListener('dragend', end);
      el.removeEventListener('dragover', over);
      el.removeEventListener('drop', drop);
    };
  }, [row, handle, id]);
}

export function OrderBuilder({
  s, hidden, onHidden, change, onPickReading,
}: {
  s: Service;
  hidden: string[];
  onHidden: (hidden: string[]) => void;
  change: (fn: (x: Service) => Service) => void;
  /** Open the confession or catechism picker for a part. */
  onPickReading: (partId: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<Over>(null);
  const [adding, setAdding] = useState(false);

  const setPart = (pid: string, patch: Partial<ServicePart>) => change((x) => ({ ...x, parts: x.parts.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }));
  const step = (pid: string, dir: -1 | 1) =>
    change((x) => {
      const i = x.parts.findIndex((p) => p.id === pid);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= x.parts.length) return x;
      const parts = [...x.parts];
      [parts[i], parts[j]] = [parts[j], parts[i]];
      return { ...x, parts };
    });
  const remove = async (p: ServicePart) => {
    if (!(await confirm(`Take “${p.title}” out of this service?`, 'It comes off the plan and the bulletin. Other services keep their order.', 'Remove', true))) return;
    change((x) => ({ ...x, parts: x.parts.filter((q) => q.id !== p.id) }));
    if (hidden.includes(p.id)) onHidden(hidden.filter((h) => h !== p.id));
  };
  const toggleHidden = (p: ServicePart) => onHidden(hidden.includes(p.id) ? hidden.filter((h) => h !== p.id) : [...hidden, p.id]);
  const add = (kind: PartKind) => {
    const part = newPart(kind);
    change((x) => {
      const i = open ? x.parts.findIndex((p) => p.id === open) : -1;
      const parts = [...x.parts];
      parts.splice(i >= 0 ? i + 1 : parts.length, 0, part);
      return { ...x, parts };
    });
    setOpen(part.id);
    setAdding(false);
  };
  const openPart = s.parts.find((p) => p.id === open) ?? null;

  return (
    <View>
      <View style={[styles.group, { borderColor: colors.border, backgroundColor: colors.card }]}>
        {s.parts.map((p, i) => (
          <PartRow
            key={p.id}
            p={p}
            first={i === 0}
            last={i === s.parts.length - 1}
            hidden={hidden.includes(p.id)}
            open={open === p.id}
            over={over?.id === p.id ? (over.after ? 'after' : 'before') : null}
            onToggle={() => setOpen(open === p.id ? null : p.id)}
            onStep={(dir) => step(p.id, dir)}
            onHide={() => toggleHidden(p)}
            onRemove={() => remove(p)}
            onDrop={(from, after) => change((x) => ({ ...x, parts: movePart(x.parts, from, p.id, after) }))}
            setOver={setOver}
            onChange={(patch) => setPart(p.id, patch)}
            onPickReading={() => onPickReading(p.id)}
          />
        ))}
        {!s.parts.length ? <Txt variant="small" style={{ padding: space.lg }}>No parts yet. Add the first below.</Txt> : null}
      </View>
      {web ? <Txt variant="small" style={{ marginTop: 6 }}>Drag a part by its handle to move it. Tap a part to change it.</Txt> : <Txt variant="small" style={{ marginTop: 6 }}>Use the arrows to move a part. Tap a part to change it.</Txt>}

      {adding ? (
        <View style={[styles.add, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <Txt variant="h3">Add to the service</Txt>
          <Txt variant="small" style={{ marginBottom: space.sm }}>{openPart ? `After “${openPart.title}”.` : 'At the end; then move it into place.'}</Txt>
          <Row wrap>
            {PART_KINDS.map((k) => (
              <Chip key={k.kind} label={k.label} onPress={() => add(k.kind)} />
            ))}
          </Row>
          <Button small variant="ghost" title="Cancel" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => setAdding(false)} />
        </View>
      ) : (
        <Row wrap style={{ marginTop: space.sm }}>
          <Button small variant="secondary" icon="musical-notes-outline" title="Add a hymn" onPress={() => add('hymn')} />
          <Button small variant="ghost" icon="add" title="Add something else" onPress={() => setAdding(true)} />
        </Row>
      )}
    </View>
  );
}

function PartRow({
  p, first, last, hidden, open, over, onToggle, onStep, onHide, onRemove, onDrop, setOver, onChange, onPickReading,
}: {
  p: ServicePart;
  first: boolean;
  last: boolean;
  hidden: boolean;
  open: boolean;
  over: 'before' | 'after' | null;
  onToggle: () => void;
  onStep: (dir: -1 | 1) => void;
  onHide: () => void;
  onRemove: () => void;
  onDrop: (from: string, after: boolean) => void;
  setOver: (o: Over) => void;
  onChange: (patch: Partial<ServicePart>) => void;
  onPickReading: () => void;
}) {
  const { colors } = useTheme();
  const row = useRef<ViewInstance>(null);
  const handle = useRef<ViewInstance>(null);
  useRowDrag(row, handle, p.id, onDrop, setOver);
  const kind = PART_KINDS.find((k) => k.kind === p.kind);
  const summary = partSummary(p);
  const faint = colors.textMuted + '55';
  const line = { borderColor: colors.accent, borderTopWidth: over === 'before' ? 3 : 0, borderBottomWidth: over === 'after' ? 3 : 0 };

  return (
    <View ref={row} style={[{ borderBottomColor: colors.border, borderBottomWidth: last && !open ? 0 : StyleSheet.hairlineWidth }, line]}>
      <View style={styles.row}>
        {web ? (
          <View ref={handle} accessibilityLabel="Drag to move" style={[styles.handle, GRAB]}>
            <Icon name="reorder-three" size={22} color={colors.textMuted} />
          </View>
        ) : null}
        <Pressable onPress={onToggle} style={({ pressed }) => [{ flex: 1, opacity: pressed ? 0.6 : 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
          <Icon name={(kind?.icon ?? 'ellipse-outline') as 'book-outline'} size={18} color={hidden ? colors.textMuted : colors.accent} />
          <View style={{ flex: 1 }}>
            <Txt variant="h3" color={hidden ? colors.textMuted : colors.text} numberOfLines={1}>{p.title || kind?.label}</Txt>
            {summary || hidden ? (
              <Txt variant="small" numberOfLines={1}>{[summary, hidden ? 'not on the bulletin' : ''].filter(Boolean).join(' · ')}</Txt>
            ) : null}
          </View>
        </Pressable>
        <IconButton name="chevron-up" size={20} color={first ? faint : colors.textMuted} label="Earlier" onPress={first ? undefined : () => onStep(-1)} />
        <IconButton name="chevron-down" size={20} color={last ? faint : colors.textMuted} label="Later" onPress={last ? undefined : () => onStep(1)} />
        <IconButton name={hidden ? 'eye-off-outline' : 'eye-outline'} size={20} color={hidden ? colors.accent : colors.textMuted} label={hidden ? 'Put it on the bulletin' : 'Leave it off the bulletin'} onPress={onHide} />
        <IconButton name="trash-outline" size={20} color={colors.textMuted} label="Take it out of the service" onPress={onRemove} />
      </View>
      {open ? (
        <View style={[styles.edit, { backgroundColor: colors.background }]}>
          <LiveField label="Name" value={p.title} onCommit={(t) => onChange({ title: t })} placeholder={kind?.title ?? kind?.label} />
          {p.kind === 'hymn' ? <LiveField label="Hymn" value={p.hymn} onCommit={(t) => onChange({ hymn: t })} placeholder="Holy, Holy, Holy - Hymn 48" hint="As it should read on the bulletin. Empty: the name above is printed." /> : null}
          {p.kind === 'sermon' ? <LiveField label="Sermon title" value={p.subject} onCommit={(t) => onChange({ subject: t })} /> : null}
          {p.kind === 'call' || p.kind === 'scripture' || p.kind === 'sermon' ? <LiveField label="Passage" value={p.passage} onCommit={(t) => onChange({ passage: t })} placeholder="Psalm 95:1-7" autoCorrect={false} /> : null}
          {p.kind === 'confession' || p.kind === 'catechism' ? (
            <Row wrap style={{ marginBottom: space.md }}>
              <Button
                small
                variant={(p.kind === 'confession' ? p.reading : p.catechism) ? 'secondary' : 'primary'}
                icon={p.kind === 'confession' ? 'library-outline' : 'help-circle-outline'}
                title={p.kind === 'confession' ? (p.reading ? 'Another paragraph' : 'Choose the paragraph') : p.catechism ? 'Another question' : 'Choose the question'}
                onPress={onPickReading}
              />
              <Button small variant="ghost" icon="swap-horizontal" title={p.kind === 'confession' ? 'Use Keach’s Catechism instead' : 'Use the London Baptist Confession instead'} onPress={() => onChange(swapReading(p))} />
            </Row>
          ) : null}
          <Txt variant="small">More for this part (who reads, minutes, notes) is on the service plan.</Txt>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 8, paddingLeft: space.sm, paddingRight: 4, minHeight: 52 },
  handle: { paddingHorizontal: 4, paddingVertical: 6 },
  edit: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
  add: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, marginTop: space.sm },
});
