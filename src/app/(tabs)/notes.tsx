import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PhotoCount } from '@/components/NotePhotos';
import { Button, Card, Chip, Empty, Field, Group, Icon, ListItem, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { api, type Sermon } from '@/lib/data';
import { formatDate, parseLocalDate, timeAgo, toYMD } from '@/lib/format';
import { describeLocation, locationHref, noteKind, useNotes, type Note } from '@/lib/notes';
import { useStudies } from '@/lib/studies';
import { fonts, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

type Kind = 'all' | 'sermon' | 'bible' | 'book' | 'general';
const KINDS: [Kind, string][] = [
  ['all', 'All'],
  ['sermon', 'Sermons'],
  ['bible', 'Bible'],
  ['book', 'Books'],
  ['general', 'Other'],
];

const preview = (n: Note) => (n.body.trim() || Object.values(n.point_notes).find((v) => v?.trim()) || '').replace(/\s+/g, ' ');
const openNote = (n: Note) => router.push({ pathname: '/notes/[id]', params: { id: n.id } });

function NoteCard({ n, sermon }: { n: Note; sermon?: Sermon | null }) {
  const { colors } = useTheme();
  const kind = noteKind(n);
  const where = n.location ? describeLocation(n.location) : null;
  const passages = Array.from(new Set(n.links.filter((l) => !l.label).map((l) => formatReference(l.ref)))).slice(0, 3);
  const points = Object.values(n.point_notes).filter((v) => v.trim()).length;
  const label =
    kind === 'sermon' ? `Sermon${sermon ? ` · ${formatDate(parseLocalDate(sermon.preached_on), { year: true })}` : ''}`
    : kind === 'book' ? where!.sub
    : kind === 'bible' ? passages.join(' · ')
    : 'Note';
  const icon = kind === 'sermon' ? 'headset-outline' : kind === 'book' ? (n.location?.type === 'devotional' ? 'sunny-outline' : n.location?.type === 'commentary' ? 'reader-outline' : 'library-outline') : kind === 'bible' ? 'book-outline' : 'document-text-outline';
  return (
    <Card style={{ marginBottom: space.md }} onPress={() => openNote(n)}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Row gap={6} style={{ flex: 1 }}>
          <Icon name={icon} size={14} color={colors.accent} />
          <Txt variant="label" color={colors.accent} numberOfLines={1} style={{ flex: 1 }}>{label}</Txt>
        </Row>
        <Txt variant="small">{timeAgo(n.updated_at)}</Txt>
      </Row>
      <Txt variant="h3" style={{ marginTop: 4 }}>{sermon?.title ?? (n.title || 'Untitled note')}</Txt>
      {n.location ? (
        <Txt variant="small" style={{ fontFamily: fonts.serif, fontStyle: 'italic', marginTop: 4 }} numberOfLines={2}>“{n.location.quote}”</Txt>
      ) : null}
      {preview(n) ? <Txt variant="muted" numberOfLines={3} style={{ marginTop: 4 }}>{preview(n)}</Txt> : null}
      {kind === 'sermon' && points ? <Txt variant="small" style={{ marginTop: 4 }}>Notes on {points} outline point{points > 1 ? 's' : ''}</Txt> : null}
      <PhotoCount photos={n.photos} />
      {n.location ? (
        <Button
          small
          variant="ghost"
          icon="arrow-forward-circle-outline"
          title={n.location.type === 'book' ? 'Open in the book' : n.location.type === 'commentary' ? 'Open in the commentary' : 'Open the reading'}
          style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 0 }}
          onPress={() => router.push(locationHref(n.location!))}
        />
      ) : null}
    </Card>
  );
}

const dayNumber = (ymd: string) => Math.round(Date.parse(`${ymd.slice(0, 10)}T12:00:00Z`) / 86400000);

/** The sermon members are taking notes on this week: the next one with an outline (up to a week ahead), else one from the last two days. */
function thisWeeksSermon(sermons: Sermon[], today: string) {
  const t = dayNumber(today);
  const near = sermons.filter((s) => s.outline?.trim() && dayNumber(s.preached_on) - t <= 7 && t - dayNumber(s.preached_on) <= 2);
  return near.filter((s) => s.preached_on >= today).sort((a, b) => a.preached_on.localeCompare(b.preached_on))[0] ?? near.sort((a, b) => b.preached_on.localeCompare(a.preached_on))[0] ?? null;
}

function ThisSunday({ s, mine }: { s: Sermon; mine?: Note }) {
  const { colors } = useTheme();
  const points = Object.values(mine?.point_notes ?? {}).filter((v) => v.trim()).length;
  return (
    <Card style={{ marginTop: space.lg, borderColor: colors.accent, borderWidth: 1 }} onPress={() => router.push({ pathname: '/notes/[id]', params: mine ? { id: mine.id } : { id: 'new', sermon: s.id } })}>
      <Row gap={6}>
        <Icon name="megaphone-outline" size={14} color={colors.accent} />
        <Txt variant="label" color={colors.accent}>{formatDate(parseLocalDate(s.preached_on), { weekday: true })} · Sermon outline</Txt>
      </Row>
      <Txt variant="h3" style={{ marginTop: 4 }}>{s.title}</Txt>
      <Txt variant="muted">{[s.scripture, s.preacher].filter(Boolean).join(' · ')}</Txt>
      <Button
        small
        icon="create-outline"
        variant={mine ? 'secondary' : 'primary'}
        title={mine ? (points ? `Open my notes (${points} point${points > 1 ? 's' : ''})` : 'Open my notes') : 'Take notes with the outline'}
        style={{ alignSelf: 'flex-start', marginTop: space.md }}
        onPress={() => router.push({ pathname: '/notes/[id]', params: mine ? { id: mine.id } : { id: 'new', sermon: s.id } })}
      />
    </Card>
  );
}

export default function NotesTab() {
  const { colors } = useTheme();
  const { notes } = useNotes();
  const { studies } = useStudies();
  const sermons = useAsync(() => api.listSermons(), [], ['sermons']);
  const sermonById = useMemo(() => new Map((sermons.data ?? []).map((s) => [s.id, s])), [sermons.data]);
  const [section, setSection] = useState<Kind>('all');
  const [q, setQ] = useState('');
  const [today] = useState(() => toYMD(new Date()));
  const week = useMemo(() => thisWeeksSermon(sermons.data ?? [], today), [sermons.data, today]);

  const search = q.trim().toLowerCase();
  const matches = (n: Note) =>
    !search ||
    [n.title, n.body, ...Object.values(n.point_notes), sermonById.get(n.sermon_id ?? '')?.title ?? '', n.location ? `${describeLocation(n.location).title} ${n.location.quote}` : '']
      .join(' ')
      .toLowerCase()
      .includes(search);
  const list = notes.filter((n) => (section === 'all' || noteKind(n) === section) && matches(n));
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    notes.forEach((n) => (c[noteKind(n)] = (c[noteKind(n)] ?? 0) + 1));
    return c;
  }, [notes]);

  // Books: group by book / devotional.
  const bookGroups = useMemo(() => {
    const m = new Map<string, { title: string; sub: string; notes: Note[] }>();
    for (const n of list) {
      if (!n.location) continue;
      const key = n.location.type === 'book' ? n.location.bookId : n.location.type === 'commentary' ? `cmt:${n.location.commentaryId}` : `dev:${n.location.devotionalId}`;
      const d = describeLocation(n.location);
      const g = m.get(key) ?? { title: n.location.type === 'commentary' ? n.location.title : d.title, sub: n.location.author, notes: [] };
      g.notes.push(n);
      m.set(key, g);
    }
    for (const g of m.values()) g.notes.sort((a, b) => (a.location!.type === 'book' && b.location!.type === 'book' ? a.location!.chapter - b.location!.chapter || a.location!.block - b.location!.block : 0));
    return [...m.values()];
  }, [list]);

  const sermonNotes = new Map(notes.filter((n) => n.sermon_id).map((n) => [n.sermon_id!, n]));

  return (
    <Screen>
      <Row>
        <Button title="New note" icon="create-outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/notes/[id]', params: { id: 'new' } })} />
        <Button title={studies.length ? `Bible studies ${studies.length}` : 'Bible study'} icon="school-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/study')} />
      </Row>
      {week ? <ThisSunday s={week} mine={sermonNotes.get(week.id)} /> : null}
      <View style={{ marginTop: space.lg }}>
        <Field value={q} onChangeText={setQ} placeholder="Search all my notes" autoCorrect={false} />
      </View>
      <Row wrap style={{ marginBottom: space.md }}>
        {KINDS.map(([v, l]) => (
          <Chip key={v} label={v !== 'all' && counts[v] ? `${l} ${counts[v]}` : l} selected={section === v} onPress={() => setSection(v)} />
        ))}
      </Row>

      {section === 'sermon' && !search ? (
        <>
          <Section title="Sermons" style={{ marginTop: space.sm }}>
            <Group>
              {(sermons.data ?? []).slice(0, 25).map((s, i, arr) => {
                const mine = sermonNotes.get(s.id);
                return (
                  <ListItem
                    key={s.id}
                    icon={mine ? 'create' : 'create-outline'}
                    iconColor={mine ? colors.accent : colors.textMuted}
                    title={s.title}
                    subtitle={`${[s.scripture, formatDate(parseLocalDate(s.preached_on), { year: true })].filter(Boolean).join(' · ')}\n${mine ? `My notes · edited ${timeAgo(mine.updated_at)}` : s.outline ? 'Outline available — tap to take notes' : 'Tap to take notes'}`}
                    onPress={() => router.push({ pathname: '/notes/[id]', params: mine ? { id: mine.id } : { id: 'new', sermon: s.id } })}
                    last={i === arr.length - 1}
                  />
                );
              })}
              {sermons.data && !sermons.data.length ? <ListItem title="No sermons yet" last /> : null}
            </Group>
          </Section>
          {list.some((n) => n.sermon_id && !sermonById.has(n.sermon_id)) ? (
            <Section title="Older sermon notes">
              {list.filter((n) => n.sermon_id && !sermonById.has(n.sermon_id)).map((n) => <NoteCard key={n.id} n={n} />)}
            </Section>
          ) : null}
        </>
      ) : section === 'book' && !search ? (
        bookGroups.length ? (
          bookGroups.map((g) => (
            <Section key={g.title} title={`${g.title} · ${g.sub}`} style={{ marginTop: space.md }}>
              {g.notes.map((n) => <NoteCard key={n.id} n={n} />)}
            </Section>
          ))
        ) : (
          <Empty
            icon="library-outline"
            title="No book notes yet"
            message="While reading a book in the Library (or a devotional), tap a paragraph, then tap ✎ to write a note. It will be saved here and bring you back to that spot."
            action={<Button small variant="secondary" title="Go to the Library" onPress={() => router.navigate('/library')} />}
          />
        )
      ) : list.length ? (
        list.map((n) => <NoteCard key={n.id} n={n} sermon={n.sermon_id ? sermonById.get(n.sermon_id) : null} />)
      ) : notes.length ? (
        <Empty title={search ? 'No matching notes' : 'Nothing here yet'} message={section === 'bible' ? 'Tap a verse while reading the Bible, then tap ✎.' : undefined} />
      ) : (
        <View style={{ marginTop: space.lg }}>
          <Empty icon="create-outline" title="Your notes will live here" message="Keep sermon notes on the pastor’s outline, notes on Bible verses, and notes on the books you’re reading — all in one place." />
          <Group>
            <ListItem icon="headset-outline" title="Sermon notes" subtitle="Choose a sermon and write under each point" onPress={() => setSection('sermon')} />
            <ListItem icon="book-outline" title="Bible notes" subtitle="Tap a verse while reading, then ✎" onPress={() => router.navigate('/bible')} />
            <ListItem icon="library-outline" title="Book notes" subtitle="Tap a paragraph in any library book, then ✎" onPress={() => router.navigate('/library')} last />
          </Group>
        </View>
      )}
      <View style={styles.privacy}>
        <Icon name="lock-closed-outline" size={12} color={colors.textMuted} />
        <Txt variant="small">Only you can see your notes.</Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: space.lg } });
