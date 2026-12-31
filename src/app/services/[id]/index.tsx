import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { DeskScreen, Pill } from '@/components/pastoral/parts';
import { AskSheet, CatechismPicker, ConfessionPicker, LeaderPicker, LiveField, PassagePicker, PassageText } from '@/components/services/parts';
import { whenLabel } from '@/components/services/summary';
import { Button, Card, Chip, Empty, ErrorNote, Field, Icon, IconButton, Loading, Note, Row, Section, Segmented, Txt } from '@/components/ui';
import { withoutLicensed } from '@/lib/bible/source';
import { api, type PrayerRequest } from '@/lib/data';
import { attempt, confirm, notify } from '@/lib/dialogs';
import { formatDate, formatTime, parseLocalDate, timeAgo } from '@/lib/format';
import { firstLine, hymnal, hymnCitation, isPsalm, type Hymn } from '@/lib/hymnal';
import { addDays, ymd } from '@/lib/pastoral/rhythm';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { PartKind, Service, ServicePart } from '@/lib/pastoral/types';
import { PAIRINGS, ROTATION, SUBJECTS } from '@/lib/services/banks';
import { hymnsSung, lastCatechism, lastReading } from '@/lib/services/bulletin';
import { printOrderSheet, shareOrderSheetPdf } from '@/lib/services/exportBulletin';
import { passagePlainText } from '@/lib/services/passages';
import { builtInOrder, newPart, swapReading, nextWeekday, PART_KINDS, PERSON_KINDS, personWords, planText, readiness, toOrder, totalMinutes, typeInfo, withPairing, withWeek } from '@/lib/services/plan';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import { usePreps } from '@/lib/workshop/preps';

export default function ServicePlan() {
  return (
    <>
      <Stack.Screen options={{ title: 'Service plan' }} />
      <DeskScreen maxWidth={900}>
        <Plan />
      </DeskScreen>
    </>
  );
}

const mmss = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

function Plan() {
  usePastoralSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { services, rhythm, ready, update, remove, setRhythm } = usePastoral();
  const { colors } = useTheme();
  const s = services.find((x) => x.id === id);
  const [picking, setPicking] = useState<{ part: string; mode: 'prayer' | 'call' | 'any' } | null>(null);
  const [leaderFor, setLeaderFor] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [readingFor, setReadingFor] = useState<string | null>(null);
  if (!ready) return <Loading />;
  if (!s) return <Empty icon="calendar-outline" title="This plan isn’t here" message="It may have been deleted on another device." action={<Button title="Services" onPress={() => router.replace('/services')} />} />;

  const change = (fn: (x: Service) => Service) => update<Service>(s.id, fn);
  const setPart = (pid: string, patch: Partial<ServicePart>) => change((x) => ({ ...x, parts: x.parts.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }));
  const move = (pid: string, dir: -1 | 1) =>
    change((x) => {
      const i = x.parts.findIndex((p) => p.id === pid);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= x.parts.length) return x;
      const parts = [...x.parts];
      [parts[i], parts[j]] = [parts[j], parts[i]];
      return { ...x, parts };
    });
  const removePart = async (p: ServicePart) => {
    if (await confirm(`Take “${p.title}” out of this service?`, '', 'Remove', true)) change((x) => ({ ...x, parts: x.parts.filter((q) => q.id !== p.id) }));
  };
  const addPart = (kind: PartKind) => {
    change((x) => ({ ...x, parts: [...x.parts, newPart(kind)] }));
    setAdding(false);
  };

  const total = totalMinutes(s.parts);
  const start = s.time ? parseLocalDate(s.date) : null;
  if (start && s.time) {
    const [h, m] = s.time.split(':').map(Number);
    start.setHours(h, m, 0, 0);
  }
  const todo = readiness(s);
  const info = typeInfo(s.type);
  const isPast = s.date < ymd(new Date());
  const pickingPart = s.parts.find((p) => p.id === picking?.part) ?? null;
  const leaderPart = s.parts.find((p) => p.id === leaderFor) ?? null;
  const askingPart = s.parts.find((p) => p.id === asking) ?? null;
  const readingPart = s.parts.find((p) => p.id === readingFor) ?? null;
  const sung = hymnsSung(services.filter((x) => x.id !== s.id));

  // Where each part starts, in minutes from the beginning.
  const starts = s.parts.map((_, i) => totalMinutes(s.parts.slice(0, i)));
  return (
    <>
      <Txt variant="label" color={colors.accent}>{info.label}</Txt>
      <Txt variant="title">{s.title}</Txt>
      <Txt variant="muted">{whenLabel(s)} · {total} minutes{start ? `, ending about ${formatTime(new Date(start.getTime() + total * 60000))}` : ''}</Txt>

      <Row wrap style={{ marginTop: space.md }}>
        <Button icon="play" title={s.run && !s.run.ended_at ? 'Back to leading' : 'Lead this service'} onPress={() => router.push({ pathname: '/services/[id]/lead', params: { id: s.id } })} />
        <Button
          variant="secondary"
          icon="copy-outline"
          title="Copy the plan"
          onPress={async () => {
            await Clipboard.setStringAsync(planText(s, whenLabel(s)));
            notify('Copied', 'Paste it into a bulletin, an email or a note.');
          }}
        />
        <Button variant="secondary" icon="print-outline" title="Print the service order" onPress={() => attempt(() => (Platform.OS === 'web' ? printOrderSheet(s) : shareOrderSheetPdf(s)))} />
        {s.type !== 'prayer' ? (
          <Button variant="secondary" icon="newspaper-outline" title="Bulletin" onPress={() => router.push({ pathname: '/services/[id]/bulletin', params: { id: s.id } })} />
        ) : null}
      </Row>

      {todo.length && !isPast ? (
        <Card style={{ marginTop: space.md }}>
          <Txt variant="h3">Still to do</Txt>
          {todo.map((t) => <Txt key={t} variant="small" color={colors.text} style={{ marginTop: 3 }}>• {t}</Txt>)}
        </Card>
      ) : null}

      <Section title="When">
        <Card>
          <LiveField label="Name" value={s.title} onCommit={(t) => change((x) => ({ ...x, title: t }))} />
          <Txt variant="label" style={{ marginBottom: 6 }}>Day</Txt>
          {info.weekday != null ? (
            <Row wrap style={{ marginBottom: space.sm }}>
              {[0, 7, 14].map((n) => {
                const d = ymd(addDays(nextWeekday(info.weekday!), n));
                return <Chip key={n} label={formatDate(parseLocalDate(d), { weekday: true })} selected={s.date === d} onPress={() => change((x) => ({ ...x, date: d }))} />;
              })}
            </Row>
          ) : null}
          <DayAndTime key={`${s.date} ${s.time}`} s={s} onChange={change} />
        </Card>
      </Section>

      {s.type === 'prayer' ? (
        <Section title="This week’s rotation">
          <Card>
            <Row>
              <IconButton name="chevron-back" label="Earlier week" onPress={() => change((x) => withWeek(x, x.week && x.week > 1 ? x.week - 1 : ROTATION.length))} />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Txt variant="h3">Week {s.week ?? '–'} of 52 · {s.theme || 'no theme'}</Txt>
                <Txt variant="small">{s.week ? ROTATION[s.week - 1].passage : ''}</Txt>
              </View>
              <IconButton name="chevron-forward" label="Later week" onPress={() => change((x) => withWeek(x, x.week && x.week < ROTATION.length ? x.week + 1 : 1))} />
            </Row>
            <Txt variant="label" style={{ marginTop: space.md, marginBottom: 6 }}>Burdens for the two men</Txt>
            <Segmented value={s.pairing ?? 'A'} onChange={(v) => change((x) => withPairing(x, v))} options={PAIRINGS.map((p) => ({ value: p.id, label: `Week ${p.id}` }))} />
            <Txt variant="small" style={{ marginTop: 6 }}>
              {(() => {
                const p = PAIRINGS.find((x) => x.id === (s.pairing ?? 'A'))!;
                return `First: ${p.first}. Second: ${p.second}.`;
              })()}
            </Txt>
            <Txt variant="small" style={{ marginTop: space.sm }}>Urgent needs can replace one burden: change the subject below. The next plan carries on from this week and pairing.</Txt>
          </Card>
        </Section>
      ) : null}

      <Section title={`Order of service · ${total} min`}>
        {s.parts.map((p, i) => {
          return (
            <PartCard
              key={p.id}
              s={s}
              p={p}
              at={starts[i]}
              first={i === 0}
              last={i === s.parts.length - 1}
              onChange={(patch) => setPart(p.id, patch)}
              onMove={(dir) => move(p.id, dir)}
              onRemove={() => removePart(p)}
              onPickPassage={() => setPicking({ part: p.id, mode: p.kind === 'call' ? 'call' : s.type === 'prayer' ? 'prayer' : 'any' })}
              onPickLeader={() => setLeaderFor(p.id)}
              onAsk={() => setAsking(p.id)}
              onPickReading={() => setReadingFor(p.id)}
              sung={sung}
            />
          );
        })}
        <Txt variant="small" style={{ marginBottom: space.sm }}>{mmss(total)} End</Txt>
        {adding ? (
          <Card>
            <Txt variant="h3" style={{ marginBottom: space.sm }}>Add a part</Txt>
            <Row wrap>
              {PART_KINDS.map((k) => <Chip key={k.kind} label={k.label} onPress={() => addPart(k.kind)} />)}
            </Row>
            <Button small variant="ghost" title="Cancel" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => setAdding(false)} />
          </Card>
        ) : (
          <Button small variant="ghost" icon="add" title="Add a part" style={{ alignSelf: 'flex-start' }} onPress={() => setAdding(true)} />
        )}
      </Section>

      {s.type === 'prayer' || s.type === 'lords-day' ? <Requests s={s} onChange={change} /> : null}

      {isPast || s.run?.ended_at ? (
        <Section title="Afterwards">
          {s.run?.ended_at ? <RunSummary s={s} /> : null}
          <LiveField value={s.after_notes} onCommit={(t) => change((x) => ({ ...x, after_notes: t }))} multiline placeholder="Anything to remember: who prayed, what to follow up, what to do differently." />
        </Section>
      ) : null}

      <Section title="This order">
        <Txt variant="small" style={{ marginBottom: space.sm }}>
          New {info.label.toLowerCase()} plans start from {rhythm.orders?.[s.type]?.length ? 'your saved order' : 'the app’s order'}. Save this plan’s parts and minutes to start from them instead.
        </Txt>
        <Row wrap>
          <Button
            small
            variant="secondary"
            icon="bookmark-outline"
            title={`Use this order for new ${info.label.toLowerCase()} plans`}
            onPress={async () => {
              await setRhythm((r) => ({ ...r, orders: { ...r.orders, [s.type]: toOrder(s.parts) } }));
              notify('Saved', `New ${info.label.toLowerCase()} plans will start from this order.`);
            }}
          />
          {rhythm.orders?.[s.type]?.length ? (
            <Button
              small
              variant="ghost"
              title="Go back to the app’s order"
              onPress={async () => {
                if (!(await confirm('Go back to the app’s order?', `New ${info.label.toLowerCase()} plans will start from the app’s order (${totalMinutes(builtInOrder(s.type))} minutes). This plan stays as it is.`, 'Go back'))) return;
                await setRhythm((r) => {
                  const orders = { ...r.orders };
                  delete orders[s.type];
                  return { ...r, orders };
                });
              }}
            />
          ) : null}
        </Row>
        <Button
          small
          variant="ghost"
          icon="trash-outline"
          title="Delete this plan"
          style={{ alignSelf: 'flex-start', marginTop: space.lg }}
          onPress={async () => {
            if (!(await confirm('Delete this plan?', `${s.title}, ${whenLabel(s)}`, 'Delete', true))) return;
            await remove(s.id);
            router.back();
          }}
        />
      </Section>

      <PassagePicker
        visible={!!picking}
        mode={picking?.mode ?? 'any'}
        week={s.week}
        value={pickingPart?.passage ?? ''}
        onPick={(passage) => pickingPart && setPart(pickingPart.id, { passage, ...(pickingPart.leader && passage !== pickingPart.passage ? { told_at: null } : {}) })}
        onClose={() => setPicking(null)}
      />
      {leaderPart ? (
        <LeaderPicker
          visible
          service={s}
          men={rhythm.praying_men}
          services={services}
          kind={leaderPart.kind}
          exclude={leaderPart.kind === 'assigned' ? s.parts.filter((p) => p.kind === 'assigned' && p.id !== leaderPart.id).map((p) => p.leader) : []}
          onPick={(leader) => setPart(leaderPart.id, { leader, told_at: null })}
          onClose={() => setLeaderFor(null)}
        />
      ) : null}
      <CatechismPicker
        visible={readingPart?.kind === 'catechism'}
        value={readingPart?.catechism ?? null}
        last={lastCatechism(services, s.date)}
        onPick={(catechism) => readingPart && setPart(readingPart.id, { catechism, ...(readingPart.leader ? { told_at: null } : {}) })}
        onClose={() => setReadingFor(null)}
      />
      <ConfessionPicker
        visible={readingPart?.kind === 'confession'}
        value={readingPart?.reading ?? null}
        last={lastReading(services, s.date)}
        onPick={(reading) => readingPart && setPart(readingPart.id, { reading, ...(readingPart.leader ? { told_at: null } : {}) })}
        onClose={() => setReadingFor(null)}
      />
      <AskSheet visible={!!askingPart} service={s} part={askingPart} onSent={() => askingPart && setPart(askingPart.id, { told_at: new Date().toISOString() })} onClose={() => setAsking(null)} />
    </>
  );
}

/** The day and time, typed: saved once they make sense. */
function DayAndTime({ s, onChange }: { s: Service; onChange: (fn: (x: Service) => Service) => void }) {
  const [date, setDate] = useState(s.date);
  const [time, setTime] = useState(s.time ?? '');
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(parseLocalDate(date).getTime());
  const timeOk = !time || /^([01]?\d|2[0-3]):[0-5]\d$/.test(time);
  return (
    <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Field value={date} onChangeText={setDate} onBlur={() => dateOk && date !== s.date && onChange((x) => ({ ...x, date }))} placeholder="YYYY-MM-DD" hint={dateOk ? formatDate(parseLocalDate(date), { weekday: true, year: true }) : 'Day, e.g. 2026-12-16'} />
      </View>
      <View style={{ flex: 1 }}>
        <Field value={time} onChangeText={setTime} onBlur={() => timeOk && onChange((x) => ({ ...x, time: time ? time.padStart(5, '0') : null }))} placeholder="19:00" hint={time && timeOk ? formatTime(new Date(`2000-01-01T${time.padStart(5, '0')}:00`)) : 'Time, 24-hour (19:00), or empty'} />
      </View>
    </Row>
  );
}

function PartCard({
  s, p, at, first, last, onChange, onMove, onRemove, onPickPassage, onPickLeader, onAsk, onPickReading, sung,
}: {
  s: Service; p: ServicePart; at: number; first: boolean; last: boolean; onChange: (patch: Partial<ServicePart>) => void; onMove: (dir: -1 | 1) => void;
  onRemove: () => void; onPickPassage: () => void; onPickLeader: () => void; onAsk: () => void; onPickReading: () => void; sung: string[];
}) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const icon = (PART_KINDS.find((k) => k.kind === p.kind)?.icon ?? 'ellipse-outline') as 'book-outline';
  const minutes = Number(p.minutes) || 0;
  return (
    <Card style={{ marginBottom: space.sm }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Txt variant="small" style={{ width: 38, marginTop: 2, fontVariant: ['tabular-nums'] }}>{mmss(at)}</Txt>
        <Icon name={icon} size={18} color={colors.accent} style={{ marginTop: 1 }} />
        <Txt variant="h3" style={{ flex: 1 }}>{p.title}</Txt>
        <Row gap={2}>
          <IconButton name="remove-circle-outline" size={20} color={colors.textMuted} label="Less time" onPress={() => onChange({ minutes: Math.max(0, minutes - 1) })} />
          <Txt variant="small" color={colors.text} style={{ minWidth: 42, textAlign: 'center', fontWeight: '600' }}>{minutes} min</Txt>
          <IconButton name="add-circle-outline" size={20} color={colors.textMuted} label="More time" onPress={() => onChange({ minutes: minutes + 1 })} />
          <IconButton name={editing ? 'chevron-up' : 'ellipsis-horizontal'} size={18} color={colors.textMuted} label="Change this part" onPress={() => setEditing(!editing)} />
        </Row>
      </Row>

      {p.purpose && !editing ? <Txt variant="small" style={{ marginTop: 4 }}>{p.purpose}</Txt> : null}

      {editing ? (
        <View style={{ marginTop: space.md }}>
          <LiveField label="Name" value={p.title} onCommit={(t) => onChange({ title: t })} />
          <LiveField label="What it is for" value={p.purpose} onCommit={(t) => onChange({ purpose: t })} multiline style={{ minHeight: 60 }} />
          <Row wrap>
            <Button small variant="secondary" icon="arrow-up" title="Earlier" disabled={first} onPress={() => onMove(-1)} />
            <Button small variant="secondary" icon="arrow-down" title="Later" disabled={last} onPress={() => onMove(1)} />
            <Button small variant="ghost" icon="trash-outline" title="Remove" onPress={onRemove} />
          </Row>
        </View>
      ) : null}

      <View style={{ marginTop: space.md, gap: space.sm }}>
        {p.kind === 'hymn' ? <HymnField p={p} sung={sung} onChange={onChange} /> : null}
        {p.kind === 'sermon' ? <LiveField label="Title" value={p.subject} onCommit={(t) => onChange({ subject: t })} placeholder="The title, for the bulletin" style={{ marginBottom: 0 }} /> : null}
        {p.kind === 'confession' ? <ConfessionField p={p} onPick={onPickReading} onChange={onChange} /> : null}
        {p.kind === 'catechism' ? <CatechismField p={p} onPick={onPickReading} onChange={onChange} /> : null}
        {p.kind === 'call' || p.kind === 'scripture' || p.kind === 'sermon' ? <PassageField s={s} p={p} onPick={onPickPassage} onChange={onChange} /> : null}
        {p.kind === 'scripture' && s.type === 'prayer' ? <Devotional s={s} p={p} onChange={onChange} /> : null}
        {p.kind === 'assigned' ? <Assigned s={s} p={p} onChange={onChange} onPickLeader={onPickLeader} onAsk={onAsk} /> : null}
        {PERSON_KINDS.includes(p.kind) ? <Person p={p} onPick={onPickLeader} onAsk={onAsk} /> : null}
        {p.kind === 'open' ? (
          <Txt variant="small" color={colors.text} style={{ fontStyle: 'italic' }}>
            “We will now have an open season of prayer. Please feel free to pray as the Lord brings these matters to your heart.”
          </Txt>
        ) : null}
        {p.kind !== 'scripture' || s.type !== 'prayer' ? (
          <LiveField value={p.notes} onCommit={(t) => onChange({ notes: t })} placeholder={p.kind === 'prayer' ? 'Notes for the prayer (optional)' : 'Notes (optional)'} multiline style={{ minHeight: 44 }} />
        ) : null}
      </View>
    </Card>
  );
}

/** Hymns in the hymnal that match what's typed: a number ("48", "Ps 23") or words of the title or first line. */
function lookUp(text: string): Hymn[] {
  const all = hymnal?.hymns ?? [];
  const q = text.trim().toLowerCase();
  if (!q || all.some((h) => hymnCitation(h).toLowerCase() === q)) return [];
  const ps = q.match(/^(?:ps|psa|psalm)\.?\s*(\d+)$/);
  if (ps) return all.filter((h) => isPsalm(h) && String(h.number) === ps[1]).slice(0, 6);
  if (/^\d+$/.test(q)) return all.filter((h) => !isPsalm(h) && String(h.number) === q);
  const words = q.split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  return all.filter((h) => words.every((w) => `${h.title} ${firstLine(h)}`.toLowerCase().includes(w))).slice(0, 6);
}

function HymnField({ p, sung, onChange }: { p: ServicePart; sung: string[]; onChange: (patch: Partial<ServicePart>) => void }) {
  const [more, setMore] = useState(false);
  // Hymns sung before, first: the doxology part offers the doxology.
  const doxology = /doxology/i.test(p.title);
  const before = sung.filter((h) => h !== p.hymn && (doxology ? /doxology/i.test(h) : !/doxology/i.test(h)));
  const found = lookUp(p.hymn);
  return (
    <View>
      <LiveField value={p.hymn} onCommit={(t) => onChange({ hymn: t })} placeholder="Hymn number or title (48, Ps 23, Holy, Holy)" style={{ marginBottom: 0 }} />
      {found.length ? (
        <Row wrap style={{ marginTop: -space.sm }}>
          {found.map((h) => <Chip key={h.id} label={`${isPsalm(h) ? h.title : `${h.number}. ${h.title}`}`} onPress={() => onChange({ hymn: hymnCitation(h) })} />)}
        </Row>
      ) : before.length ? (
        <Row wrap style={{ marginTop: -space.sm }}>
          {before.slice(0, more ? 40 : 6).map((h) => <Chip key={h} label={h} onPress={() => onChange({ hymn: h })} />)}
          {before.length > 6 ? <Chip label={more ? 'Fewer' : `${before.length - 6} more`} onPress={() => setMore(!more)} /> : null}
        </Row>
      ) : null}
    </View>
  );
}

function PassageField({ s, p, onPick, onChange }: { s: Service; p: ServicePart; onPick: () => void; onChange: (patch: Partial<ServicePart>) => void }) {
  const { preps } = usePreps();
  // The sermon prepared in the Workshop for this day.
  const prep = p.kind === 'sermon' ? preps.find((x) => !x.deleted && x.preach_on === s.date) : null;
  return (
    <View style={{ gap: space.sm }}>
      <Row wrap>
        <Button small variant={p.passage ? 'secondary' : 'primary'} icon="book-outline" title={p.passage || (p.kind === 'call' ? 'Choose the call to worship' : 'Choose the passage')} onPress={onPick} />
        {prep && prep.passage && prep.passage !== p.passage ? (
          <Button small variant="ghost" icon="create-outline" title={`From the Workshop: ${prep.title || prep.passage}`} onPress={() => onChange({ passage: prep.passage, subject: p.subject || prep.title })} />
        ) : null}
      </Row>
      {p.passage && p.kind !== 'sermon' ? <PassageText passage={p.passage} /> : null}
    </View>
  );
}

/** The confession paragraph read in the service, printed in the bulletin. */
function ConfessionField({ p, onPick, onChange }: { p: ServicePart; onPick: () => void; onChange: (patch: Partial<ServicePart>) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const r = p.reading;
  return (
    <View style={{ gap: space.sm }}>
      <Row wrap>
        <Button small variant={r ? 'secondary' : 'primary'} icon="library-outline" title={r ? `Chapter ${r.chapter}, paragraph ${r.paragraph}` : 'Choose the paragraph'} onPress={onPick} />
        {r ? <Button small variant="ghost" icon={open ? 'chevron-up' : 'chevron-down'} title={open ? 'Hide' : 'Read it'} onPress={() => setOpen(!open)} /> : null}
      </Row>
      {r ? <Txt variant="small">{r.chapterTitle}</Txt> : null}
      {r && open ? (
        <View>
          <Txt color={colors.text} style={{ lineHeight: 22 }}>{r.text}</Txt>
          {r.proofs ? <Txt variant="small" style={{ marginTop: space.xs }}>{r.proofs}</Txt> : null}
        </View>
      ) : null}
      {r ? null : <Txt variant="small">It is printed in full beside the service order in the bulletin.</Txt>}
      <Row wrap>
        {r && open ? <Button small variant="ghost" icon="close" title="No paragraph" onPress={() => onChange({ reading: null })} /> : null}
        <Button small variant="ghost" icon="swap-horizontal" title="Use Keach’s Catechism instead" onPress={() => onChange(swapReading(p))} />
      </Row>
    </View>
  );
}

/** The question of Keach's Catechism asked in the service, printed in the bulletin. */
function CatechismField({ p, onPick, onChange }: { p: ServicePart; onPick: () => void; onChange: (patch: Partial<ServicePart>) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const q = p.catechism;
  return (
    <View style={{ gap: space.sm }}>
      <Row wrap>
        <Button small variant={q ? 'secondary' : 'primary'} icon="help-circle-outline" title={q ? `Question ${q.n}` : 'Choose the question'} onPress={onPick} />
        {q ? <Button small variant="ghost" icon={open ? 'chevron-up' : 'chevron-down'} title={open ? 'Hide' : 'Read it'} onPress={() => setOpen(!open)} /> : null}
      </Row>
      {q ? <Txt variant="small">{q.question}</Txt> : <Txt variant="small">The question and answer are printed in full beside the service order in the bulletin.</Txt>}
      {q && open ? (
        <View>
          <Txt color={colors.text} style={{ lineHeight: 22 }}>{q.answer}</Txt>
          {q.proofs ? <Txt variant="small" style={{ marginTop: space.xs }}>{q.proofs}</Txt> : null}
        </View>
      ) : null}
      <Row wrap>
        {q && open ? <Button small variant="ghost" icon="close" title="No question" onPress={() => onChange({ catechism: null })} /> : null}
        <Button small variant="ghost" icon="swap-horizontal" title="Use the London Baptist Confession instead" onPress={() => onChange(swapReading(p))} />
      </Row>
    </View>
  );
}

type Draft = { central_truth: string; points: string[]; exhortation: string; prayer_turns: string[] };

/** The 3–5 minute exhortation: the pastor's own notes, with a draft from Claude if he wants one. */
function Devotional({ s, p, onChange }: { s: Service; p: ServicePart; onChange: (patch: Partial<ServicePart>) => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [ask, setAsk] = useState('');
  const getDraft = async () => {
    if (!p.passage) return;
    setBusy(true);
    setErr(null);
    try {
      const text = await passagePlainText('kjv', p.passage);
      const r = await api.assist<{ devotional: Draft }>({ action: 'devotional', reference: p.passage, text, theme: s.theme || undefined, request: withoutLicensed(ask.trim()) || undefined });
      setDraft(r.devotional);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const asNotes = (d: Draft) =>
    [d.central_truth, d.points.map((x) => `• ${x}`).join('\n'), d.exhortation, d.prayer_turns.length ? `To pray:\n${d.prayer_turns.map((x) => `• ${x}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label">The exhortation · one truth, then turn to prayer</Txt>
      <LiveField value={p.notes} onCommit={(t) => onChange({ notes: t })} placeholder="The one truth of the passage, and how it turns the meeting to prayer." multiline style={{ minHeight: 120 }} />
      {p.passage ? (
        <View style={{ marginTop: -space.md }}>
          {!draft ? (
            <>
              <Field value={ask} onChangeText={setAsk} placeholder="Ask for something particular (optional): “dwell on verse 6”" style={{ marginBottom: space.sm }} />
              <Button small variant="secondary" icon="sparkles-outline" title={p.notes ? 'Ask Claude for another draft' : 'Ask Claude for a draft'} loading={busy} onPress={getDraft} style={{ alignSelf: 'flex-start' }} />
            </>
          ) : (
            <Card style={{ backgroundColor: colors.cardAlt }}>
              <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>Claude’s draft for {p.passage}</Txt>
              <Txt variant="h3" style={{ marginTop: 6 }}>{draft.central_truth}</Txt>
              {draft.points.map((x) => <Txt key={x} variant="small" color={colors.text} style={{ marginTop: 3 }}>• {x}</Txt>)}
              <Txt variant="serif" selectable style={{ marginTop: space.sm, fontSize: 16, lineHeight: 25 }}>{draft.exhortation}</Txt>
              {draft.prayer_turns.length ? (
                <>
                  <Txt variant="label" style={{ marginTop: space.md }}>To pray</Txt>
                  {draft.prayer_turns.map((x) => <Txt key={x} variant="small" color={colors.text} style={{ marginTop: 3 }}>• {x}</Txt>)}
                </>
              ) : null}
              <Row wrap style={{ marginTop: space.md }}>
                <Button small icon="checkmark" title={p.notes ? 'Replace my notes with this' : 'Use this draft'} onPress={async () => {
                  if (p.notes.trim() && !(await confirm('Replace your notes?', 'Your notes for the exhortation will be replaced with this draft.', 'Replace', true))) return;
                  onChange({ notes: asNotes(draft) });
                  setDraft(null);
                }} />
                {p.notes ? <Button small variant="secondary" title="Add below my notes" onPress={() => { onChange({ notes: `${p.notes.trim()}\n\n${asNotes(draft)}` }); setDraft(null); }} /> : null}
                <Button small variant="ghost" title="Put it away" onPress={() => setDraft(null)} />
              </Row>
              <Txt variant="small" style={{ marginTop: space.sm }}>A starting point to make your own. Check every quotation against the text.</Txt>
            </Card>
          )}
          {err ? <View style={{ marginTop: space.sm }}><ErrorNote message={err} /></View> : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Who takes the part, and whether they've been asked. A reading part shows only a quiet
 * "Who reads?" until someone is chosen: most weeks the pastor reads himself.
 */
function Person({ p, onPick, onAsk }: { p: ServicePart; onPick: () => void; onAsk: () => void }) {
  const { colors } = useTheme();
  const words = personWords(p.kind);
  if (!p.leader && p.kind !== 'assigned') return <Button small variant="ghost" icon="person-add-outline" title={words.ask} style={{ alignSelf: 'flex-start' }} onPress={onPick} />;
  return (
    <Row wrap>
      <Button small variant={p.leader ? 'secondary' : 'primary'} icon="person-outline" title={p.leader ? (p.kind === 'assigned' ? p.leader.name : `${words.by} ${p.leader.name}`) : words.ask} onPress={onPick} />
      {p.leader ? (
        p.told_at ? (
          <Pressable onPress={onAsk}>
            <Row gap={4}>
              <Icon name="checkmark-circle" size={16} color={colors.success} />
              <Txt variant="small" color={colors.success}>Asked {timeAgo(p.told_at)}</Txt>
            </Row>
          </Pressable>
        ) : (
          <Button small icon="paper-plane-outline" title={`Ask ${p.leader.name.split(/\s+/)[0]}`} onPress={onAsk} />
        )
      ) : null}
    </Row>
  );
}

function Assigned({ s, p, onChange, onPickLeader, onAsk }: { s: Service; p: ServicePart; onChange: (patch: Partial<ServicePart>) => void; onPickLeader: () => void; onAsk: () => void }) {
  const [subjects, setSubjects] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Person p={p} onPick={onPickLeader} onAsk={onAsk} />
      <View>
        <LiveField label="His one burden" value={p.subject} onCommit={(t) => onChange({ subject: t, told_at: null })} placeholder="Church, holiness, preaching" style={{ marginBottom: 0 }} />
        <Button small variant="ghost" title={subjects ? 'Hide the usual burdens' : 'Choose from the usual burdens'} style={{ alignSelf: 'flex-start' }} onPress={() => setSubjects(!subjects)} />
        {subjects ? (
          <Row wrap>
            {SUBJECTS.map((t) => <Chip key={t} label={t} selected={p.subject === t} onPress={() => { onChange({ subject: t, told_at: p.subject === t ? p.told_at : null }); setSubjects(false); }} />)}
          </Row>
        ) : null}
      </View>
      {s.parts.filter((x) => x.kind === 'assigned' && x.id !== p.id).some((x) => x.subject && x.subject === p.subject) ? (
        <Note>The other brother has the same burden. Normally each prays for a different one.</Note>
      ) : null}
    </View>
  );
}

/** Prayer requests to bring to the service, and other burdens in the pastor's words. */
function Requests({ s, onChange }: { s: Service; onChange: (fn: (x: Service) => Service) => void }) {
  const { colors } = useTheme();
  const { data, loading, error } = useAsync(() => api.listPrayerRequests('pastor'), [], ['prayer']);
  const open = (data ?? []).filter((r) => r.status === 'open' && !r.hidden);
  const toggle = (r: PrayerRequest) => onChange((x) => ({ ...x, request_ids: x.request_ids.includes(r.id) ? x.request_ids.filter((i) => i !== r.id) : [...x.request_ids, r.id] }));
  return (
    <Section title="Requests and burdens">
      <Txt variant="small" style={{ marginBottom: space.sm }}>
        Gather requests before the meeting, so the time is spent in prayer rather than discussing it. Tick the ones to mention; they show while you lead.
      </Txt>
      {loading && !data ? <Loading /> : null}
      {error ? <ErrorNote message={error} /> : null}
      {open.map((r) => {
        const on = s.request_ids.includes(r.id);
        return (
          <Pressable key={r.id} onPress={() => toggle(r)}>
            <Card style={{ marginBottom: space.sm, borderColor: on ? colors.primary : colors.border }}>
              <Row style={{ alignItems: 'flex-start' }}>
                <Icon name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.primary : colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Row wrap gap={6}>
                    <Txt variant="h3">{r.author_name ?? 'A member'}</Txt>
                    {r.visibility === 'pastor' ? <Pill label="Private: only you" color={colors.danger} /> : null}
                    <Txt variant="small" style={{ marginLeft: 'auto' }}>{timeAgo(r.created_at)}</Txt>
                  </Row>
                  <Txt variant="small" color={colors.text} numberOfLines={3}>{r.body}</Txt>
                </View>
              </Row>
            </Card>
          </Pressable>
        );
      })}
      {data && !open.length ? <Txt variant="small" style={{ marginBottom: space.sm }}>No open requests in the app.</Txt> : null}
      {s.request_ids.some((rid) => open.find((r) => r.id === rid)?.visibility === 'pastor') ? (
        <Note icon="lock-closed-outline">A private request was sent only to you. Mention it only in words the member would be glad for the church to hear, or ask them first.</Note>
      ) : null}
      <LiveField label="Other burdens" value={s.burdens} onCommit={(t) => onChange((x) => ({ ...x, burdens: t }))} multiline placeholder="Ruth Bennett’s surgery on Thursday; the Hall family’s move; the mission in Peru." style={{ minHeight: 80, marginTop: space.sm }} />
    </Section>
  );
}

function RunSummary({ s }: { s: Service }) {
  const { colors } = useTheme();
  const run = s.run!;
  const total = Math.round((new Date(run.ended_at!).getTime() - new Date(run.started_at).getTime()) / 60000);
  return (
    <Card style={{ marginBottom: space.md }}>
      <Txt variant="h3">It took {total} minutes (planned {totalMinutes(s.parts)})</Txt>
      {s.parts.map((p) => {
        const sec = run.seconds[p.id] ?? 0;
        const min = Math.round(sec / 60);
        return (
          <Row key={p.id} style={{ marginTop: 4 }}>
            <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>{p.title}{p.leader ? ` · ${p.leader.name}` : ''}</Txt>
            <Txt variant="small" style={{ fontVariant: ['tabular-nums'] }}>{sec ? `${min} min` : 'skipped'} / {p.minutes}</Txt>
          </Row>
        );
      })}
    </Card>
  );
}
