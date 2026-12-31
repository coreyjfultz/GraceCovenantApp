import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Chip, Empty, Field, Group, Icon, ListItem, Row, Screen, Section, Txt } from '@/components/ui';
import { hymnal } from '../../../content/registry';
import { commentaries } from '@/lib/commentaries';
import { hasTopical } from '@/lib/topical';
import { availableDevotionals } from '@/lib/devotionals';
import { CATEGORY_LABELS, catalog, readingMinutes, useBookProgress } from '@/lib/library';
import { isAudioBook } from '@/lib/readAloud';
import { availablePlans } from '@/lib/plans';
import { fonts, radius, space, useTheme } from '@/lib/theme';

/** Sort authors by surname ("Owen, John"); bodies such as "Westminster Assembly" by their name. */
function authorSortKey(author: string) {
  const first = author.split(/\s+and\s+|\s*\(/)[0].trim();
  if (/\b(Assembly|Synod|Churches|Church)\b/.test(first)) return first.toLowerCase();
  const words = first.split(/\s+/);
  return `${words[words.length - 1]}, ${words.slice(0, -1).join(' ')}`.toLowerCase();
}
const titleKey = (t: string) => t.replace(/^(The|A|An)\s+/i, '').toLowerCase();

export default function LibraryScreen() {
  const { colors } = useTheme();
  const [progress] = useBookProgress();
  const [category, setCategory] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [audioOnly, setAudioOnly] = useState(false);
  const devotionals = availableDevotionals();
  const plans = availablePlans();

  const recent = Object.entries(progress)
    .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
    .map(([id, p]) => ({ book: catalog.find((b) => b.id === id), p }))
    .filter((x) => x.book)
    .slice(0, 3);

  const categories = Array.from(new Set(catalog.map((b) => b.category)));
  // grouped by author, authors in surname order, each author's books by title
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const found = catalog.filter((b) => (!audioOnly || isAudioBook(b.id)) && (!category || b.category === category) && (!s || `${b.title} ${b.author}`.toLowerCase().includes(s)));
    const byAuthor = new Map<string, typeof found>();
    for (const b of found) byAuthor.set(b.author, [...(byAuthor.get(b.author) ?? []), b]);
    return [...byAuthor.entries()]
      .sort(([a], [b]) => authorSortKey(a).localeCompare(authorSortKey(b)))
      .map(([author, list]) => ({ author, books: list.sort((x, y) => titleKey(x.title).localeCompare(titleKey(y.title))) }));
  }, [category, q, audioOnly]);
  const books = groups.flatMap((g) => g.books);

  return (
    <Screen>
      {recent.length ? (
        <Section title="Continue reading" style={{ marginTop: 0 }}>
          <Group>
            {recent.map(({ book, p }, i) => (
              <ListItem
                key={book!.id}
                icon="bookmark"
                iconColor={colors.accent}
                title={book!.title}
                subtitle={`${book!.chapters[p.chapter]?.title ?? ''} · ${Math.round(((p.chapter + 1) / book!.chapters.length) * 100)}%`}
                onPress={() => router.push({ pathname: '/library/[id]/[chapter]', params: { id: book!.id, chapter: String(p.chapter) } })}
                last={i === recent.length - 1}
              />
            ))}
          </Group>
        </Section>
      ) : null}

      <Section title="Daily devotionals" style={recent.length ? undefined : { marginTop: 0 }}>
        <View style={styles.devGrid}>
          {devotionals.map((d) => (
            <Card key={d.id} style={styles.devCard} onPress={() => router.push({ pathname: '/devotional/[id]', params: { id: d.id } })}>
              <Icon name="sunny-outline" size={22} color={colors.accent} />
              <Txt variant="h3" style={{ marginTop: space.sm, fontFamily: fonts.serif }} numberOfLines={2}>{d.title}</Txt>
              <Txt variant="small">{d.author}</Txt>
            </Card>
          ))}
          {plans.map((p) => (
            <Card key={p.id} style={styles.devCard} onPress={() => router.push({ pathname: '/plan/[id]', params: { id: p.id } })}>
              <Icon name="calendar-outline" size={22} color={colors.accent} />
              <Txt variant="h3" style={{ marginTop: space.sm, fontFamily: fonts.serif }} numberOfLines={2}>{p.title}</Txt>
              <Txt variant="small">Reading plan</Txt>
            </Card>
          ))}
          {hasTopical() ? (
            <Card style={styles.devCard} onPress={() => router.push('/topics')}>
              <Icon name="pricetags-outline" size={22} color={colors.accent} />
              <Txt variant="h3" style={{ marginTop: space.sm, fontFamily: fonts.serif }} numberOfLines={2}>Topical Bible</Txt>
              <Txt variant="small">Nave’s · every passage by subject</Txt>
            </Card>
          ) : null}
          {hymnal ? (
            <Card style={styles.devCard} onPress={() => router.push('/hymnal')}>
              <Icon name="musical-notes-outline" size={22} color={colors.accent} />
              <Txt variant="h3" style={{ marginTop: space.sm, fontFamily: fonts.serif }} numberOfLines={2}>{hymnal.title}</Txt>
              <Txt variant="small">Hymnal with accompaniment</Txt>
            </Card>
          ) : null}
        </View>
      </Section>

      {commentaries.length ? (
        <Section title="Commentaries">
          <Group>
            {commentaries.map((c, i) => (
              <ListItem
                key={c.id}
                icon="library-outline"
                iconColor={colors.accent}
                title={c.shortTitle && c.shortTitle !== c.author ? `${c.shortTitle} — ${c.title}` : `${c.author} — ${c.title}`}
                subtitle={`${c.year ? `${c.year} · ` : ''}${c.books.length === 66 ? 'Whole Bible' : c.books.length === 1 ? 'Psalms' : `${c.books.length} books`}`}
                onPress={() => router.push({ pathname: '/commentary/[id]', params: { id: c.id } })}
                last={i === commentaries.length - 1}
              />
            ))}
          </Group>
          <Txt variant="small" style={{ marginTop: space.sm, paddingHorizontal: 4 }}>In the Bible, tap any verse and choose “Study” to see what each commentary says.</Txt>
        </Section>
      ) : null}

      <Section title={`Books (${catalog.length})`}>
        <Field value={q} onChangeText={setQ} placeholder="Search titles and authors" autoCorrect={false} />
        <Row wrap style={{ marginBottom: space.md }}>
          <Chip label="All" selected={!category && !audioOnly} onPress={() => { setCategory(null); setAudioOnly(false); }} />
          {catalog.some((b) => isAudioBook(b.id)) ? <Chip label="With audio" selected={audioOnly} onPress={() => setAudioOnly(!audioOnly)} /> : null}
          {categories.map((c) => (
            <Chip key={c} label={CATEGORY_LABELS[c] ?? c} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />
          ))}
        </Row>
        {books.length ? (
          <View style={{ gap: space.md }}>
            {groups.flatMap((g) => [
              <Txt key={`a:${g.author}`} variant="label" style={styles.authorHead}>
                {g.author}
              </Txt>,
              ...g.books.map((b) => (
              <Card key={b.id} onPress={() => router.push({ pathname: '/library/[id]', params: { id: b.id } })} style={styles.bookCard}>
                <View style={[styles.spine, { backgroundColor: SPINES[b.category] ?? colors.primary }]}>
                  <Txt variant="title" color="#fff" style={{ fontFamily: fonts.serif, fontSize: 30 }}>{b.title.replace(/^(The|A|An)\s+/i, '')[0]}</Txt>
                  <View style={styles.spineRule} />
                  <Txt variant="small" color="#ffffffcc" style={{ fontSize: 10, textAlign: 'center' }} numberOfLines={1}>{b.author.split(/\s+/).pop()}</Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt variant="h3" style={{ fontFamily: fonts.serif, fontSize: 17 }}>{b.title}</Txt>
                  <Txt variant="small">{b.author}{b.year ? ` · ${b.year}` : ''}</Txt>
                  <Txt variant="muted" numberOfLines={2} style={{ marginTop: 4, fontSize: 14 }}>{b.description}</Txt>
                  <Txt variant="small" style={{ marginTop: 4 }}>
                    {b.chapters.length} {b.category === 'sermons' ? 'sermons' : 'chapters'} · about {Math.round(readingMinutes(b.words) / 60) || '<1'} hr{isAudioBook(b.id) ? ' · read aloud' : ''}
                  </Txt>
                </View>
              </Card>
              )),
            ])}
          </View>
        ) : (
          <Empty icon="library-outline" title={catalog.length ? 'No matching books' : 'Library is empty'} message={catalog.length ? undefined : 'Add books to content/library and run npm run content:index.'} />
        )}
      </Section>
    </Screen>
  );
}

const SPINES: Record<string, string> = {
  puritan: '#1E3A5F', sermons: '#6B2E3B', catechism: '#2E5A4B', confession: '#4A3B6B', devotional: '#7A5A2E', biography: '#3E5266', theology: '#2F3E5C', reformer: '#5C3A1E',
};

const styles = StyleSheet.create({
  devGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  authorHead: { marginTop: space.md, marginBottom: -space.xs, paddingHorizontal: 4 },
  devCard: { flexBasis: '46%', flexGrow: 1, minHeight: 120 },
  spineRule: { width: 20, height: 1, backgroundColor: '#ffffff88', marginVertical: 4 },
  bookCard: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  spine: { width: 62, height: 88, borderRadius: radius.sm, padding: 6, alignItems: 'center', justifyContent: 'center' },
});
