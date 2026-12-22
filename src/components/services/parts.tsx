import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardScroll } from '@/components/KeyboardScroll';

import { BibleNotice } from '@/components/BibleNotice';
import { Pill } from '@/components/pastoral/parts';
import { Button, Card, Chip, Field, Icon, IconButton, Loading, Row, Txt } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { isTranslationAvailable, NASB_QUOTE_NOTICE } from '@/lib/bible/source';
import { api, type Profile } from '@/lib/data';
import { attempt, notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import type { CatechismAnswer, ConfessionReading, Leader, PartKind, Service, ServicePart } from '@/lib/pastoral/types';
import { usePrefs } from '@/lib/prefs';
import { followingParagraph, followingQuestion, loadCatechism, loadConfession, readingFrom } from '@/lib/services/bulletin';
import { CALLS_TO_WORSHIP, PASSAGE_BANK, ROTATION, WORSHIP_PASSAGES } from '@/lib/services/banks';
import { passageRefs, passageVerses } from '@/lib/services/passages';
import { askText, personWords, suggestMen } from '@/lib/services/plan';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export { LiveField } from '@/components/LiveField';

export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[styles.sheetHead, { borderBottomColor: colors.border }]}>
          <Txt variant="h2" style={{ flex: 1 }}>{title}</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <KeyboardScroll contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl * 2, width: '100%', maxWidth: 760, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          {children}
        </KeyboardScroll>
      </View>
    </Modal>
  );
}

/** A search box that filters as you type. */
function Search({ value, onChange, placeholder }: { value: string; onChange: (t: string) => void; placeholder: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Icon name="search" size={16} color={colors.textMuted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.textMuted} style={{ flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 }} autoCorrect={false} />
      {value ? <IconButton name="close-circle" size={16} color={colors.textMuted} label="Clear" onPress={() => onChange('')} /> : null}
    </View>
  );
}

const matches = (q: string, ...texts: string[]) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = texts.join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
};

/**
 * Choose a passage: from the 52-week rotation and the prayer-meeting passage bank, or from the Call
 * to Worship passages; or type any reference.
 */
export function PassagePicker({ visible, mode, week, value, onPick, onClose }: { visible: boolean; mode: 'prayer' | 'call' | 'any'; week?: number | null; value: string; onPick: (passage: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [typed, setTyped] = useState('');
  const first = mode === 'call' ? 'worship' : mode === 'prayer' ? 'suggested' : 'bank';
  const [tab, setTab] = useState<'suggested' | 'bank' | 'worship'>(first);
  // Each time it opens, start on the list that suits the part.
  useEffect(() => {
    if (visible) setTab(first);
  }, [visible, first]);
  const pick = (p: string) => {
    onPick(p);
    setQ('');
    setTyped('');
    onClose();
  };
  const row = (passage: string, sub?: string, extra?: ReactNode) => (
    <Pressable key={passage + (sub ?? '')} onPress={() => pick(passage)} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
      <View style={{ flex: 1 }}>
        <Row gap={6}>
          <Txt variant="h3">{passage}</Txt>
          {extra}
          {passage === value ? <Icon name="checkmark" size={16} color={colors.primary} /> : null}
        </Row>
        {sub ? <Txt variant="small">{sub}</Txt> : null}
      </View>
    </Pressable>
  );
  const group = (title: string, children: ReactNode[]) =>
    children.length ? (
      <View key={title} style={{ marginTop: space.lg }}>
        <Txt variant="label" style={{ marginBottom: 6 }}>{title}</Txt>
        <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>
      </View>
    ) : null;

  const rotation = useMemo(() => {
    const start = week ? week - 1 : 0;
    return [...ROTATION.slice(start), ...ROTATION.slice(0, start)].map((r) => ({ ...r, n: ROTATION.indexOf(r) + 1 }));
  }, [week]);
  const typedOk = typed.trim() && passageRefs(typed.trim());

  return (
    <Sheet visible={visible} title={mode === 'call' ? 'Call to worship' : 'Choose the passage'} onClose={onClose}>
      <Row wrap>
        {mode === 'prayer' ? <Chip label="Weekly rotation" selected={tab === 'suggested'} onPress={() => setTab('suggested')} /> : null}
        {mode !== 'call' ? <Chip label="Passage bank" selected={tab === 'bank'} onPress={() => setTab('bank')} /> : null}
        <Chip label={mode === 'call' ? 'Call to worship' : 'Worship passages'} selected={tab === 'worship'} onPress={() => setTab('worship')} />
      </Row>
      <View style={{ marginTop: space.md }}>
        <Search value={q} onChange={setQ} placeholder={tab === 'worship' ? 'Search: Psalm, praise, holy…' : 'Search: Psalm 67, revival, missions…'} />
      </View>

      {tab === 'suggested'
        ? group(
            week ? `From week ${week} of the rotation` : 'The 52-week rotation',
            rotation.filter((r) => matches(q, r.passage, r.theme)).map((r) => row(r.passage, `Week ${r.n} · ${r.theme}`, r.n === week ? <Pill label="This week" /> : null)),
          )
        : null}
      {tab === 'bank' ? PASSAGE_BANK.map((b) => group(b.title, b.passages.filter((p) => matches(q, p, b.title)).map((p) => row(p)))) : null}
      {tab === 'worship' ? (
        <>
          {group(
            'Direct calls to worship',
            CALLS_TO_WORSHIP.filter((c) => matches(q, c.passage, c.why))
              .sort((a, b) => Number(b.strong) - Number(a.strong))
              .map((c) => row(c.passage, c.why, c.strong ? <Pill label="Strong" /> : null)),
          )}
          {WORSHIP_PASSAGES.map((g) => group(`${g.title}: other worship passages`, g.passages.filter((p) => matches(q, p.passage, p.why)).map((p) => row(p.passage, p.why))))}
          {mode === 'call' ? (
            <Txt variant="small" style={{ marginTop: space.lg }}>
              A Call to Worship is strongest when God’s own Word summons the congregation: come, sing, praise, bless, worship, bow down, give thanks, rejoice, exalt, behold. The other worship passages may suit an assurance of pardon, a reading or the pastoral prayer better.
            </Txt>
          ) : null}
        </>
      ) : null}

      <View style={{ marginTop: space.xl }}>
        <Field label="Or type a passage" value={typed} onChangeText={setTyped} placeholder="Psalm 27:4-8" hint={typed.trim() && !typedOk ? 'Write it like “Psalm 27:4-8” or “Romans 8:26-39”.' : undefined} onSubmitEditing={() => typedOk && pick(typed.trim())} />
        <Button title="Use this passage" icon="checkmark" disabled={!typedOk} onPress={() => pick(typed.trim())} />
      </View>
    </Sheet>
  );
}

/** The passage's text, in the reader's translation (the KJV when the NASB isn't set up). */
export function PassageText({ passage, large, collapsed: startCollapsed = true }: { passage: string; large?: boolean; collapsed?: boolean }) {
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const translation = prefs.translation === 'nasb1995' && isTranslationAvailable('nasb1995') ? 'nasb1995' : 'kjv';
  const { data, error, loading } = useAsync(() => (passage ? passageVerses(translation, passage) : Promise.resolve(null)), [passage, translation]);
  if (!passage) return null;
  if (loading && !data) return <Loading />;
  if (error || !data) return <Txt variant="small">The text of {passage} couldn’t be shown here. You can open it in the Bible.</Txt>;
  const multi = new Set(data.verses.map((v) => v.chapter)).size > 1;
  const clip = collapsed && data.verses.length > 4;
  const shown = clip ? data.verses.slice(0, 3) : data.verses;
  const ref = passageRefs(passage)?.[0] ?? parseReference(passage);
  return (
    <View>
      <Txt variant="serif" selectable style={large ? { fontSize: 22, lineHeight: 34 } : { fontSize: 17, lineHeight: 26 }}>
        {shown.map((v) => (
          <Txt key={`${v.chapter}:${v.verse}`} variant="serif" style={large ? { fontSize: 22, lineHeight: 34 } : { fontSize: 17, lineHeight: 26 }}>
            <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{multi ? `${v.chapter}:${v.verse}` : v.verse} </Txt>
            {v.text}{' '}
          </Txt>
        ))}
        {clip ? '…' : ''}
      </Txt>
      <Row wrap style={{ marginTop: 4 }}>
        {data.verses.length > 4 ? <Button small variant="ghost" title={clip ? `Read all ${data.verses.length} verses` : 'Show less'} onPress={() => setCollapsed(!collapsed)} /> : null}
        {ref ? <Button small variant="ghost" icon="book-outline" title="Open in the Bible" onPress={() => openBible(ref)} /> : null}
      </Row>
      <BibleNotice text={data.copyright ? NASB_QUOTE_NOTICE : undefined} />
    </View>
  );
}

const lastLabel = (last: string | null, did = 'led') => (last ? `Last ${did} ${formatDate(parseLocalDate(last), { year: parseLocalDate(last).getFullYear() !== new Date().getFullYear() })}` : `Hasn’t ${did === 'led' ? 'led' : did === 'read' ? 'read' : 'done this'} yet`);

/**
 * Choose who leads in prayer, or who reads, prays or preaches: the men on the pastor's list first,
 * those who have waited longest at the top; then other members; or type a name.
 */
export function LeaderPicker({ visible, service, men, services, exclude, kind = 'assigned', onPick, onClose }: { visible: boolean; service: Service; men: Leader[]; services: Service[]; exclude: (Leader | null)[]; kind?: PartKind; onPick: (l: Leader | null) => void; onClose: () => void }) {
  const words = personWords(kind);
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [typed, setTyped] = useState('');
  const members = useAsync(() => (visible ? api.listMembers() : Promise.resolve([] as Profile[])), [visible]);
  const ranked = suggestMen(services.filter((s) => s.id !== service.id), men, service.date, exclude, words.history);
  const onList = (p: Profile) => men.some((m) => m.member_id === p.id);
  const others = (members.data ?? []).filter((p) => p.approved && !onList(p)).filter((p) => matches(q, p.full_name));
  const pick = (l: Leader | null) => {
    onPick(l);
    setQ('');
    setTyped('');
    onClose();
  };
  return (
    <Sheet visible={visible} title={kind === 'assigned' ? 'Who will lead?' : words.ask} onClose={onClose}>
      <Search value={q} onChange={setQ} placeholder="Search by name" />
      {men.length ? (
        <View style={{ marginTop: space.lg }}>
          <Txt variant="label" style={{ marginBottom: 6 }}>{kind === 'assigned' ? 'Praying men' : 'Men on your list'} · longest waiting first</Txt>
          <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {ranked
              .filter((r) => matches(q, r.man.name))
              .map((r, i) => (
                <Pressable key={r.man.member_id ?? r.man.name} onPress={() => pick(r.man)} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
                  <View style={{ flex: 1 }}>
                    <Row gap={6}>
                      <Txt variant="h3">{r.man.name}</Txt>
                      {i < 2 && !q ? <Pill label="Suggested" /> : null}
                    </Row>
                    <Txt variant="small">{lastLabel(r.last, words.did)}{r.count ? ` · ${r.count} time${r.count === 1 ? '' : 's'}` : ''}</Txt>
                  </View>
                </Pressable>
              ))}
          </View>
        </View>
      ) : kind !== 'assigned' ? null : (
        <Card style={{ marginTop: space.lg }}>
          <Txt>Keep a list of the men you may ask to lead in prayer, and the app suggests those who have waited longest, so the asking goes round all of them.</Txt>
          <Button small icon="people-outline" title="Make the list" style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={() => { onClose(); router.push('/services/men'); }} />
        </Card>
      )}
      {others.length ? (
        <View style={{ marginTop: space.lg }}>
          <Txt variant="label" style={{ marginBottom: 6 }}>Other members</Txt>
          <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {others.slice(0, q ? 50 : 12).map((p) => (
              <Pressable key={p.id} onPress={() => pick({ name: p.full_name, member_id: p.id })} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
                <Txt variant="h3">{p.full_name}</Txt>
              </Pressable>
            ))}
          </View>
          {!q && others.length > 12 ? <Txt variant="small" style={{ marginTop: 4 }}>Search to see everyone.</Txt> : null}
        </View>
      ) : null}
      <View style={{ marginTop: space.xl }}>
        <Field label="Or type a name" value={typed} onChangeText={setTyped} placeholder="Brother Tom Reed" onSubmitEditing={() => typed.trim() && pick({ name: typed.trim(), member_id: null })} />
        <Row>
          <Button title="Use this name" icon="checkmark" disabled={!typed.trim()} onPress={() => pick({ name: typed.trim(), member_id: null })} />
          <Button title="No one yet" variant="ghost" onPress={() => pick(null)} />
        </Row>
      </View>
    </Sheet>
  );
}

/** Ask a brother to lead: a short note, sent as an app message (if he has an account) or shared by text or email. */
export function AskSheet({ visible, service, part, onSent, onClose }: { visible: boolean; service: Service; part: ServicePart | null; onSent: () => void; onClose: () => void }) {
  const { profile } = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const d = parseLocalDate(service.date);
  const days = Math.round((d.getTime() - parseLocalDate(new Date().toISOString().slice(0, 10)).getTime()) / 86400000);
  const when = days === 0 ? 'tonight' : days === 1 ? 'tomorrow' : `on ${formatDate(d, { weekday: true })}`;
  const draft = part ? askText(service, part, when, profile?.full_name ? `— ${profile.full_name}` : '') : '';
  const body = text || draft;
  const done = () => {
    onSent();
    setText('');
    onClose();
  };
  const sendInApp = async () => {
    if (!part?.leader?.member_id) return;
    setBusy(true);
    const ok = await attempt(async () => {
      const id = await api.startDirectConversation(part.leader!.member_id!);
      await api.sendMessage(id, body.trim());
      return true;
    });
    setBusy(false);
    if (ok) done();
  };
  const share = async () => {
    const r = await Share.share({ message: body.trim() }).catch(() => null);
    if (r && r.action !== Share.dismissedAction) return done();
    if (!r) {
      // No share sheet here (a computer's browser): copy it instead.
      await Clipboard.setStringAsync(body.trim());
      notify('Copied', 'The note is copied: paste it into a text or an email.');
      done();
    }
  };
  if (!part?.leader) return null;
  return (
    <Sheet visible={visible} title={`Ask ${part.leader.name}`} onClose={onClose}>
      <Txt variant="muted" style={{ marginBottom: space.md }}>
        {part.kind === 'assigned'
          ? 'Telling him his burden beforehand lets him come prepared, without scripting a performance. Change the note as you like.'
          : 'Letting them know beforehand gives them time to prepare. Change the note as you like.'}
      </Txt>
      <Field value={body} onChangeText={setText} multiline style={{ minHeight: 200 }} />
      <Row wrap>
        {part.leader.member_id ? <Button icon="chatbubble-outline" title="Send as a message in the app" loading={busy} onPress={sendInApp} /> : null}
        <Button icon="share-outline" variant={part.leader.member_id ? 'secondary' : 'primary'} title="Send by text or email" onPress={share} />
      </Row>
      <Button small variant="ghost" icon="checkmark" title={part.kind === 'assigned' ? 'I told him myself' : 'I told them myself'} style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={done} />
    </Sheet>
  );
}

/**
 * Choose the paragraph of the 1689 Confession read in the service: by chapter, or simply the one
 * after the paragraph read last time.
 */
export function ConfessionPicker({ visible, value, last, onPick, onClose }: { visible: boolean; value: ConfessionReading | null; last: ConfessionReading | null; onPick: (r: ConfessionReading) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const book = useAsync(() => (visible ? loadConfession() : Promise.resolve(null)), [visible]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (visible) setOpen(value?.chapter ?? last?.chapter ?? null);
  }, [visible, value?.chapter, last?.chapter]);
  const chapters = book.data ?? [];
  const next = followingParagraph(chapters, last);
  const pick = (r: ConfessionReading) => {
    onPick(r);
    onClose();
  };
  return (
    <Sheet visible={visible} title="The 1689 Confession" onClose={onClose}>
      {book.loading && !book.data ? <Loading /> : null}
      {book.error ? <Txt color={colors.danger}>{book.error}</Txt> : null}
      {next ? (
        <Card style={{ marginBottom: space.lg }}>
          <Txt variant="label" color={colors.accent}>{last ? `Next after chapter ${last.chapter}, paragraph ${last.paragraph}` : 'From the beginning'}</Txt>
          <Txt variant="h3" style={{ marginTop: 2 }}>Chapter {next.ch.n}: {next.ch.title} · Paragraph {next.p.n}</Txt>
          <Txt variant="small" numberOfLines={3} style={{ marginTop: 2 }}>{next.p.text}</Txt>
          <Button small icon="checkmark" title="Read this one" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => pick(readingFrom(next.ch, next.p))} />
        </Card>
      ) : null}
      {chapters.length ? (
        <View style={[styles.group, { borderColor: colors.border, backgroundColor: colors.card }]}>
          {chapters.map((ch) => (
            <View key={ch.n}>
              <Pressable onPress={() => setOpen(open === ch.n ? null : ch.n)} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
                <Txt variant="h3" style={{ flex: 1 }}>{ch.n}. {ch.title}</Txt>
                <Txt variant="small">{ch.paragraphs.length} ¶</Txt>
                <Icon name={open === ch.n ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
              </Pressable>
              {open === ch.n
                ? ch.paragraphs.map((p) => {
                    const on = value?.chapter === ch.n && value.paragraph === p.n;
                    return (
                      <Pressable key={p.n} onPress={() => pick(readingFrom(ch, p))} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, paddingLeft: space.xl, opacity: pressed ? 0.6 : 1, backgroundColor: on ? colors.background : undefined }]}>
                        <Txt variant="small" color={on ? colors.primary : colors.text} numberOfLines={3}>
                          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{p.n}. </Txt>
                          {p.text}
                        </Txt>
                      </Pressable>
                    );
                  })
                : null}
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

/**
 * Choose the question of Keach's Catechism asked in the service: the one after last time's, by
 * number, or by searching the questions and answers.
 */
export function CatechismPicker({ visible, value, last, onPick, onClose }: { visible: boolean; value: CatechismAnswer | null; last: CatechismAnswer | null; onPick: (q: CatechismAnswer) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const book = useAsync(() => (visible ? loadCatechism() : Promise.resolve(null)), [visible]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const all = useMemo(() => book.data ?? [], [book.data]);
  useEffect(() => {
    if (visible) {
      setQuery('');
      const n = value?.n ?? last?.n ?? null;
      setOpen(n ? Math.floor((n - 1) / 30) : null);
    }
  }, [visible, value?.n, last?.n]);
  const next = followingQuestion(all, last);
  const pick = (q: CatechismAnswer) => {
    onPick(q);
    onClose();
  };
  const q = query.trim().toLowerCase();
  const found = q ? all.filter((x) => String(x.n) === q || matches(q, x.question, x.answer)) : null;
  const groups = Array.from({ length: Math.ceil(all.length / 30) }, (_, i) => all.slice(i * 30, i * 30 + 30));
  const row = (x: CatechismAnswer) => {
    const on = value?.n === x.n;
    return (
      <Pressable key={x.n} onPress={() => pick(x)} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, paddingLeft: space.xl, opacity: pressed ? 0.6 : 1, backgroundColor: on ? colors.background : undefined }]}>
        <Txt variant="small" color={on ? colors.primary : colors.text} style={{ fontWeight: '600' }}>
          <Txt variant="small" color={colors.accent} style={{ fontWeight: '700' }}>{x.n}. </Txt>
          {x.question}
        </Txt>
        <Txt variant="small" numberOfLines={2}>{x.answer}</Txt>
      </Pressable>
    );
  };
  return (
    <Sheet visible={visible} title="Keach’s Catechism" onClose={onClose}>
      {book.loading && !book.data ? <Loading /> : null}
      {book.error ? <Txt color={colors.danger}>{book.error}</Txt> : null}
      {next && !q ? (
        <Card style={{ marginBottom: space.lg }}>
          <Txt variant="label" color={colors.accent}>{last ? `Next after question ${last.n}` : 'From the beginning'}</Txt>
          <Txt variant="h3" style={{ marginTop: 2 }}>{next.n}. {next.question}</Txt>
          <Txt variant="small" numberOfLines={3} style={{ marginTop: 2 }}>{next.answer}</Txt>
          <Button small icon="checkmark" title="Ask this one" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => pick(next)} />
        </Card>
      ) : null}
      {all.length ? <Search value={query} onChange={setQuery} placeholder="Search, or a question’s number" /> : null}
      {found ? (
        <View style={[styles.group, { borderColor: colors.border, backgroundColor: colors.card, marginTop: space.md }]}>
          {found.length ? found.map(row) : <Txt variant="small" style={{ padding: space.lg }}>No question has those words.</Txt>}
        </View>
      ) : all.length ? (
        <View style={[styles.group, { borderColor: colors.border, backgroundColor: colors.card, marginTop: space.md }]}>
          {groups.map((g, i) => (
            <View key={i}>
              <Pressable onPress={() => setOpen(open === i ? null : i)} style={({ pressed }) => [styles.pickRow, { borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
                <Txt variant="h3" style={{ flex: 1 }}>Questions {g[0].n}–{g[g.length - 1].n}</Txt>
                <Icon name={open === i ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
              </Pressable>
              {open === i ? g.map(row) : null}
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pickRow: { paddingVertical: 11, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
});
