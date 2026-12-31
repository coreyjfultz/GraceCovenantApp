import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { Blocks } from '@/components/reader/Blocks';
import { useParagraphNotes } from '@/components/reader/ParagraphNotes';
import { BAR_ROOM, useListening } from '@/components/reader/ReadAloud';
import { ReaderSettings } from '@/components/reader/ReaderSettings';
import { Button, Empty, IconButton, Loading, Row, Segmented } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { currentPeriod, getDevotionalMeta, useDevotionalEntry } from '@/lib/devotionals';
import { formatLongDate, parseLocalDate, sameDay } from '@/lib/format';
import type { NoteLocation } from '@/lib/notes';
import type { Reading } from '@/lib/readAloud';
import { fonts, space, useReaderTheme, useTheme } from '@/lib/theme';

export default function DevotionalScreen() {
  const params = useLocalSearchParams<{ id: string; date?: string; period?: string; block?: string }>();
  const meta = getDevotionalMeta(params.id);
  const { colors: app } = useTheme();
  const { colors, fontSize } = useReaderTheme();
  const [date, setDate] = useState(() => (params.date ? parseLocalDate(params.date) : new Date()));
  const [period, setPeriod] = useState(params.period ?? (meta?.periods.includes(currentPeriod()) ? currentPeriod() : meta?.periods[0] ?? 'daily'));
  const [settings, setSettings] = useState(false);

  const { value: entry } = useDevotionalEntry(meta?.id, date, period);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  // February 29 shows the 28th's reading, so the recording goes by the entry.
  const entryDay = entry?.day;
  const reading = useMemo<Reading | null>(() => (entryDay ? { kind: 'devotional', id: params.id, month, day: entryDay, period } : null), [entryDay, params.id, month, period]);
  const listening = useListening(reading, scrollRef);
  const { play } = listening;
  const notes = useParagraphNotes({
    blocks: entry?.blocks,
    match: useCallback(
      (loc: NoteLocation) => loc.type === 'devotional' && loc.devotionalId === params.id && loc.month === month && loc.day === day && loc.period === period,
      [params.id, month, day, period],
    ),
    locate: (block, quote) => ({ type: 'devotional', devotionalId: params.id, title: meta?.title ?? '', author: meta?.author ?? '', month, day, period, block, quote }),
    citation: `— ${meta?.author ?? ''}, ${meta?.title ?? ''} (${formatLongDate(date)}, ${period})`,
    scrollRef,
    initialBlock: params.block != null ? Number(params.block) : null,
    onListen: play ? (block) => play({ block }) : null,
    lift: listening.open ? 84 : 0,
  });
  if (!meta) return <Empty title="Devotional not found" />;
  const shift = (n: number) => setDate((d) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  });
  const ref = entry?.reference ? parseReference(entry.reference) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: meta.author,
          headerRight: () => (
            <Row gap={0}>
              {listening.button}
              {entry ? (
                <IconButton
                  name="share-outline"
                  label="Share"
                  onPress={() => Share.share({ message: `${meta.title} — ${formatLongDate(date)} (${period})\n\n“${entry.scripture ?? ''}” ${entry.reference ?? ''}\n\n${entry.blocks.map((b) => (typeof b === 'string' ? b : b.text)).join('\n\n')}` }).catch(() => {})}
                />
              ) : null}
              <Pressable onPress={() => setSettings(true)} style={{ padding: 6 }} accessibilityLabel="Reading settings">
                <Text style={{ fontFamily: fonts.serif, fontSize: 20, color: app.primary }}>Aa</Text>
              </Pressable>
            </Row>
          ),
        }}
      />
      <ScrollView ref={scrollRef} onLayout={listening.onLayout} onScroll={listening.onScroll} scrollEventThrottle={200} contentContainerStyle={[styles.page, listening.open ? { paddingBottom: BAR_ROOM } : null]}>
        <View style={styles.column}>
          <Row style={{ justifyContent: 'space-between' }}>
            <IconButton name="chevron-back" label="Previous day" color={colors.text} onPress={() => shift(-1)} />
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={{ fontFamily: fonts.serif, color: colors.muted, letterSpacing: 1.5, fontSize: 12, textTransform: 'uppercase', textAlign: 'center' }}>{meta.title}</Text>
              <Text style={{ fontFamily: fonts.serif, color: colors.text, fontSize: 22, fontWeight: '600', marginTop: 2, textAlign: 'center' }}>{formatLongDate(date)}</Text>
            </View>
            <IconButton name="chevron-forward" label="Next day" color={colors.text} onPress={() => shift(1)} />
          </Row>
          {!sameDay(date, new Date()) ? <Button title="Today" variant="ghost" small onPress={() => setDate(new Date())} /> : null}
          {meta.periods.length > 1 ? (
            <Segmented
              style={{ marginVertical: space.lg }}
              value={period}
              onChange={setPeriod}
              options={meta.periods.map((p) => ({ value: p, label: p === 'morning' ? '☀︎  Morning' : p === 'evening' ? '☾  Evening' : p }))}
            />
          ) : null}

          {entry ? (
            <>
              {entry.title ? <Text style={{ fontFamily: fonts.serif, fontSize: fontSize * 1.15, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: space.md }}>{entry.title}</Text> : null}
              {entry.scripture ? (
                <Pressable onPress={() => ref && openBible(ref)} disabled={!ref} style={styles.epigraph}>
                  <Text style={{ fontFamily: fonts.serif, fontSize: fontSize * 1.02, lineHeight: fontSize * 1.5, color: colors.text, fontStyle: 'italic', textAlign: 'center' }}>“{entry.scripture}”</Text>
                  {entry.reference ? <Text style={{ fontSize: 13, color: colors.verseNum, textAlign: 'center', marginTop: 6, fontWeight: '700', letterSpacing: 0.5 }}>{entry.reference.toUpperCase()}</Text> : null}
                </Pressable>
              ) : null}
              <View style={[styles.rule, { backgroundColor: colors.verseNum }]} />
              <View onLayout={(e) => { notes.onContainerLayout(e); listening.onContainerLayout(e); }}>
                <Blocks blocks={entry.blocks} {...notes.blockProps} reading={listening.block} onBlockLayout={(i, y, h) => { notes.blockProps.onBlockLayout(i, y); listening.onBlockLayout(i, y, h); }} />
              </View>
            </>
          ) : entry === undefined ? (
            <Loading />
          ) : (
            <Empty icon="calendar-outline" title="No reading for this day" message="This day’s reading hasn’t been added yet." />
          )}
        </View>
      </ScrollView>
      {listening.bar()}
      {notes.overlay}
      <ReaderSettings visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 80 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  epigraph: { paddingHorizontal: space.md, marginTop: space.sm },
  rule: { width: 40, height: 2, alignSelf: 'center', marginVertical: space.xl, opacity: 0.6, borderRadius: 1 },
});
