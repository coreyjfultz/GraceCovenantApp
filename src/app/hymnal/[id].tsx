import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AudioControls } from '@/components/AudioControls';
import { ReaderSettings } from '@/components/reader/ReaderSettings';
import { Button, Empty, Icon, IconButton, Row, Segmented, Txt } from '@/components/ui';
import { parseReference } from '@/lib/bible/books';
import { openBible } from '@/lib/bible/state';
import { audioSource, getHymn, hymnName, isPsalm, lineAt, performance, useSyncOverrides } from '@/lib/hymnal';
import { usePrefs, type HymnVoice } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { fonts, radius, space, useReaderTheme, useTheme } from '@/lib/theme';

export default function HymnScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const hymn = getHymn(id);
  if (!hymn) return <Empty title="Hymn not found" />;
  return <HymnView key={id} id={id} />;
}

function HymnView({ id }: { id: string }) {
  const hymn = getHymn(id)!;
  const insets = useSafeAreaInsets();
  const { colors: app } = useTheme();
  const { colors, fontSize, lineHeight } = useReaderTheme();
  const { isAdmin } = useSession();
  const [overrides] = useSyncOverrides();
  const sync = overrides[id] ?? hymn.sync ?? null;
  const { prefs, setPref, loaded } = usePrefs();
  const voices = hymn.voices?.piano ? (['organ', 'piano'] as const) : null;
  const voice: HymnVoice = voices ? prefs.hymnVoice : 'organ';
  const source = audioSource(hymn, voice);
  // The player keeps its first recording; a change of instrument swaps it in place (below).
  const [initial] = useState(source);
  const player = useAudioPlayer(initial, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const playing = useRef(source);
  useEffect(() => {
    if (!loaded || !source || playing.current === source) return;
    playing.current = source;
    // Same tune, same timing: carry on from the same place on the other instrument.
    const at = player.currentTime;
    player.replace(source);
    if (at > 0) player.seekTo(at);
  }, [source, loaded, player]);
  const [follow, setFollow] = useState(true);
  const [settings, setSettings] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lineY = useRef<Record<number, number>>({});
  const blockY = useRef<Record<number, number>>({});

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  }, []);

  const blocks = performance(hymn);
  // flat index → [block, line]
  const flat = blocks.flatMap((b, bi) => b.stanza.lines.map((_, li) => [bi, li] as const));
  const current = source && (status.playing || status.currentTime > 0) ? lineAt(sync, status.currentTime) : -1;
  const inIntro = !!sync && status.playing && current === -1;

  // Keep the current line in view.
  useEffect(() => {
    if (!follow || current < 0) return;
    const [b] = flat[current] ?? [];
    if (b == null) return;
    const y = (blockY.current[b] ?? 0) + (lineY.current[current] ?? 0);
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
  }, [current, follow, flat]);

  const scripture = hymn.scripture ? parseReference(hymn.scripture) : null;
  const psalm = isPsalm(hymn);
  let flatIndex = 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: hymnName(hymn),
          headerRight: () => (
            <Row gap={0}>
              {isAdmin && source ? <IconButton name="timer-outline" label="Sync words to music" color={app.primary} onPress={() => router.push({ pathname: '/hymnal/sync/[id]', params: { id } })} /> : null}
              <Pressable onPress={() => setSettings(true)} style={{ padding: 6 }} accessibilityLabel="Text settings">
                <Text style={{ fontFamily: fonts.serif, fontSize: 20, color: app.primary }}>Aa</Text>
              </Pressable>
            </Row>
          ),
        }}
      />
      <ScrollView ref={scrollRef} contentContainerStyle={styles.page} onScrollBeginDrag={() => status.playing && setFollow(false)}>
        <View style={styles.column}>
          {psalm ? <Text style={[styles.kicker, { color: colors.verseNum }]}>PSALM</Text> : null}
          <Text style={[styles.number, { color: colors.verseNum }]}>{hymn.number}</Text>
          {psalm ? (
            hymn.subtitle ? <Text style={[styles.title, { color: colors.text, fontSize: 20 }]}>{hymn.subtitle}</Text> : null
          ) : (
            <Text style={[styles.title, { color: colors.text }]}>{hymn.title}</Text>
          )}
          {hymn.tune || hymn.meter ? <Text style={[styles.meta, { color: colors.muted }]}>{[hymn.tune, hymn.meter].filter(Boolean).join('  ·  ')}</Text> : null}
          {hymn.motto ? (
            <Pressable disabled={!scripture} onPress={() => scripture && openBible(scripture)}>
              <Text style={[styles.motto, { color: colors.muted }]}>{hymn.motto}</Text>
            </Pressable>
          ) : scripture ? (
            <Pressable onPress={() => openBible(scripture)}>
              <Text style={[styles.meta, { color: colors.verseNum, fontWeight: '600' }]}>{psalm ? `Read Psalm ${hymn.number} in the Bible` : hymn.scripture}</Text>
            </Pressable>
          ) : null}

          <View style={{ marginTop: space.xl }}>
            {blocks.map((b, bi) => (
              <View key={bi} style={styles.stanza} onLayout={(e) => (blockY.current[bi] = e.nativeEvent.layout.y)}>
                {psalm ? null : <Text style={[styles.label, { color: colors.verseNum }]}>{b.stanza.refrain ? '' : b.stanza.label}</Text>}
                <View style={{ flex: 1, paddingLeft: b.stanza.refrain ? fontSize : 0 }}>
                  {b.stanza.refrain ? <Text style={[styles.refrain, { color: colors.verseNum }]}>REFRAIN</Text> : null}
                  {b.stanza.lines.map((line, li) => {
                    const idx = flatIndex++;
                    const on = idx === current;
                    const past = current >= 0 && idx < current;
                    return (
                      <Pressable
                        key={li}
                        disabled={!sync || !source}
                        onPress={() => {
                          if (!sync) return;
                          player.seekTo(Math.max(0, sync.lines[idx] - 0.15));
                          setFollow(true);
                          if (!status.playing) player.play();
                        }}
                        onLayout={(e) => (lineY.current[idx] = e.nativeEvent.layout.y)}
                        style={psalm ? { flexDirection: 'row' } : undefined}>
                        {psalm ? <Text style={[styles.verse, { color: colors.verseNum, lineHeight }]}>{b.stanza.verses?.[li] ?? ''}</Text> : null}
                        <Text
                          style={{
                            fontFamily: fonts.serif, fontSize, lineHeight, color: on ? colors.text : past ? colors.muted : colors.text,
                            fontStyle: b.stanza.refrain || b.stanza.italic?.[li] ? 'italic' : 'normal',
                            flexShrink: 1,
                            backgroundColor: on ? colors.selection : 'transparent', borderRadius: 6, paddingHorizontal: 4, marginHorizontal: -4,
                            fontWeight: on ? '600' : '400',
                          }}>
                          {smallCaps(line, fontSize)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>

          <View style={[styles.credits, { borderTopColor: app.border }]}>
            {hymn.author ? <Txt variant="small">Words: {hymn.author}</Txt> : null}
            {hymn.composer ? <Txt variant="small">Music: {hymn.composer}</Txt> : null}
            {hymn.copyright ? <Txt variant="small">{hymn.copyright}</Txt> : null}
            {hymn.audioNote ? <Txt variant="small" style={{ fontStyle: 'italic' }}>{hymn.audioNote}</Txt> : null}
          </View>
        </View>
      </ScrollView>

      {source ? (
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.sm, backgroundColor: colors.background }]}>
          <View style={{ width: '100%', maxWidth: 680, alignSelf: 'center' }}>
            {inIntro ? <Text style={[styles.intro, { color: colors.muted }]}>Introduction…</Text> : null}
            {!follow && status.playing ? (
              <Button small variant="secondary" icon="locate-outline" title="Follow along" onPress={() => setFollow(true)} style={{ alignSelf: 'center', marginBottom: space.sm }} />
            ) : null}
            {!sync ? (
              <View style={[styles.noSync, { backgroundColor: app.cardAlt }]}>
                <Icon name="information-circle-outline" size={16} color={app.textMuted} />
                <Txt variant="small" style={{ flex: 1 }}>Words aren’t synced to this recording yet{isAdmin ? ' — tap the timer icon above to sync them.' : '.'}</Txt>
              </View>
            ) : null}
            {voices ? (
              <Segmented
                options={voices.map((v) => ({ value: v, label: v === 'organ' ? 'Organ' : 'Piano' }))}
                value={voice}
                onChange={(v) => setPref('hymnVoice', v)}
                style={{ alignSelf: 'center', marginBottom: space.sm, minWidth: 200 }}
              />
            ) : null}
            <AudioControls player={player} status={status} skip={10} speeds={[0.8, 0.9, 1, 1.1]} />
          </View>
        </View>
      ) : null}
      <ReaderSettings visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

/** "LORD" and "GOD" in capitals are printed in small capitals, as in the Psalter. */
function smallCaps(line: string, size: number) {
  if (!/\b(LORD|GOD)\b/.test(line)) return line;
  return line.split(/\b(LORD|GOD)\b/).map((part, i) =>
    i % 2 ? (
      <Text key={i}>
        {part[0]}
        <Text style={{ fontSize: size * 0.78, letterSpacing: 0.5 }}>{part.slice(1)}</Text>
      </Text>
    ) : (
      part
    ),
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 260 },
  column: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  number: { fontFamily: fonts.serif, fontSize: 40, textAlign: 'center', fontWeight: '300' },
  title: { fontFamily: fonts.serif, fontSize: 26, textAlign: 'center', fontWeight: '600', marginTop: 2 },
  meta: { textAlign: 'center', fontSize: 13, marginTop: 6, letterSpacing: 0.5 },
  kicker: { textAlign: 'center', fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  refrain: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: 2 },
  motto: { textAlign: 'center', fontFamily: fonts.serif, fontStyle: 'italic', fontSize: 15, marginTop: space.sm, lineHeight: 21 },
  verse: { width: 28, fontSize: 12, fontWeight: '700', paddingTop: 2 },
  stanza: { flexDirection: 'row', marginBottom: space.xl },
  label: { width: 28, fontFamily: fonts.serif, fontSize: 16, fontWeight: '700', paddingTop: 4 },
  credits: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.lg, gap: 2 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.md, paddingTop: space.sm },
  intro: { textAlign: 'center', fontStyle: 'italic', marginBottom: space.sm, fontFamily: fonts.serif },
  noSync: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm, borderRadius: radius.md, marginBottom: space.sm },
});
