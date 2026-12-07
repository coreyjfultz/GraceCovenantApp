import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';

import { Empty, Field, Icon, Segmented, Txt } from '@/components/ui';
import { firstLine, hymnal, isPsalm, type Hymn } from '@/lib/hymnal';
import { fonts, space, useTheme } from '@/lib/theme';

type Tab = 'hymns' | 'psalter';
type Group = { title: string; data: Hymn[] };

const all = hymnal?.hymns ?? [];
const hymns = all.filter((h) => !isPsalm(h));
const psalms = all.filter(isPsalm);
const hasPsalter = psalms.length > 0;

/** The hymns under their sections, in book order. */
function bySection(list: Hymn[]): Group[] {
  const out: Group[] = [];
  for (const h of list) {
    const title = h.section || 'Hymns';
    if (out[out.length - 1]?.title === title) out[out.length - 1].data.push(h);
    else out.push({ title, data: [h] });
  }
  return out;
}
const hymnGroups = bySection(hymns);
const psalmGroups: Group[] = psalms.length ? [{ title: 'The Psalter', data: psalms }] : [];

const haystack = (h: Hymn) => [h.title, h.author, h.tune, h.meter, firstLine(h), h.section, h.subsection, ...(h.topics ?? [])].join(' ').toLowerCase();
const index = new Map(all.map((h) => [h.id, haystack(h)]));

function search(q: string, tab: Tab): Group[] {
  const s = q.trim().toLowerCase();
  const ps = s.match(/^(?:ps|psa|psalm)\.?\s*(\d+)$/);
  if (ps) return [{ title: 'The Psalter', data: psalms.filter((h) => String(h.number) === ps[1]) }];
  if (/^\d+$/.test(s)) {
    // A number: the hymn with that number, then the psalm, the open tab's first.
    const hy = hymns.filter((h) => String(h.number) === s);
    const pa = psalms.filter((h) => String(h.number) === s);
    const groups = [{ title: 'Hymns', data: hy }, { title: 'The Psalter', data: pa }];
    return (tab === 'psalter' ? groups.reverse() : groups).filter((g) => g.data.length);
  }
  const words = s.split(/\s+/).filter(Boolean);
  const hit = (h: Hymn) => words.every((w) => index.get(h.id)!.includes(w));
  const groups = [{ title: 'Hymns', data: hymns.filter(hit) }, { title: 'The Psalter', data: psalms.filter(hit) }];
  return (tab === 'psalter' ? groups.reverse() : groups).filter((g) => g.data.length);
}

export default function HymnalIndex() {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('hymns');
  const sections = useMemo(() => (q.trim() ? search(q, tab) : tab === 'psalter' ? psalmGroups : hymnGroups), [q, tab]);

  if (!hymnal) return <Empty icon="musical-notes-outline" title="Hymnal not added yet" message="See docs/HYMNAL.md." />;

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={(h) => h.id}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled
      initialNumToRender={30}
      windowSize={11}
      ListHeaderComponent={
        <View style={styles.column}>
          <View style={{ alignItems: 'center', marginBottom: space.lg }}>
            <Txt variant="display" style={{ textAlign: 'center' }}>{hymnal.title}</Txt>
            {hymnal.subtitle ? <Txt variant="muted" style={{ textAlign: 'center' }}>{hymnal.subtitle}</Txt> : null}
            {hymnal.description ? <Txt variant="muted" style={{ textAlign: 'center', marginTop: space.sm }}>{hymnal.description}</Txt> : null}
          </View>
          <Field value={q} onChangeText={setQ} placeholder="Number, title, first line, tune or topic" autoCorrect={false} style={{ marginBottom: hasPsalter ? space.md : space.lg }} />
          {hasPsalter ? (
            <Segmented
              value={tab}
              onChange={setTab}
              options={[{ value: 'hymns', label: `Hymns (${hymns.length})` }, { value: 'psalter', label: 'Psalter' }]}
              style={{ marginBottom: space.lg }}
            />
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View style={[styles.column, styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
          <Txt variant="label">{section.title}</Txt>
        </View>
      )}
      renderItem={({ item: h }) => (
        <Pressable
          onPress={() => router.push({ pathname: '/hymnal/[id]', params: { id: h.id } })}
          style={({ pressed }) => [styles.column, styles.row, { borderBottomColor: colors.border, backgroundColor: pressed ? colors.cardAlt : 'transparent' }]}>
          <Txt variant="h2" style={{ width: 48, fontFamily: fonts.serif, color: colors.accent }}>{h.number}</Txt>
          <View style={{ flex: 1 }}>
            <Txt variant="h3" style={{ fontFamily: fonts.serif, fontSize: 17 }} numberOfLines={1}>
              {isPsalm(h) ? `Psalm ${h.number}` : h.title}
              {h.subtitle ? <Txt variant="small"> · {h.subtitle}</Txt> : null}
            </Txt>
            <Txt variant="small" numberOfLines={1}>{firstLine(h)}</Txt>
          </View>
          {h.audio ? <Icon name="musical-note" size={18} color={colors.primary} /> : null}
        </Pressable>
      )}
      ListEmptyComponent={<Empty title="Nothing matches" message="Try a number, a few words of a line, or a tune name." />}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xxl * 2 },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { paddingTop: space.md, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
