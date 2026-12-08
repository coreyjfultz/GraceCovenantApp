/**
 * The pulpit view: the manuscript in large print on a tablet or phone, nothing else on the screen.
 * It can scroll by itself at a steady pace (tap the page to pause), and the screen stays on.
 */
import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Empty, IconButton, Loading } from '@/components/ui';
import { useStoredState } from '@/lib/storage';
import { fonts, useTheme } from '@/lib/theme';
import { parseManuscript, type Block, type Run } from '@/lib/workshop/manuscript';
import { seedManuscript } from '@/lib/workshop/manuscriptSeed';
import { usePreps } from '@/lib/workshop/preps';

const THEMES = {
  dark: { bg: '#111111', text: '#F2EFE8', muted: '#9C978C', accent: '#D6B57E', mark: '#6B5A1E', bar: '#1C1C1C' },
  light: { bg: '#FFFDF8', text: '#1C1A17', muted: '#6F695F', accent: '#A9844C', mark: '#FFF1A8', bar: '#F1ECE2' },
};

export default function PulpitScreen() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PastorOnly>
        <Pulpit />
      </PastorOnly>
    </View>
  );
}

function Pulpit() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, ready } = usePreps();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useStoredState('pulpit-font', 28);
  const [themeName, setThemeName] = useStoredState<'dark' | 'light'>('pulpit-theme', 'light');
  const [speed, setSpeed] = useStoredState('pulpit-speed', 30); // pixels a second
  const [rolling, setRolling] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const y = useRef(0);
  const p = byId[id];
  const blocks = useMemo(() => (p ? parseManuscript(p.manuscript || seedManuscript(p)) : []), [p]);
  const t = THEMES[themeName];

  // Scroll at a steady pace while rolling.
  useEffect(() => {
    if (!rolling) return;
    let last = 0;
    let frame = 0;
    const tick = (now: number) => {
      if (last) {
        y.current += (speed * (now - last)) / 1000;
        scroll.current?.scrollTo({ y: y.current, animated: false });
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [rolling, speed]);

  if (!ready) return <Loading />;
  if (!p || p.deleted) return <Empty icon="document-outline" title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;

  const runs = (rs: Run[]) =>
    rs.map((r, i) => (
      <Text key={i} style={{ fontWeight: r.b ? '700' : undefined, fontStyle: r.i ? 'italic' : undefined, textDecorationLine: r.u ? 'underline' : undefined, backgroundColor: r.mark ? t.mark : undefined }}>
        {r.text}
      </Text>
    ));
  const block = (b: Block, i: number) => {
    const align = b.align ?? 'left';
    const base = { fontFamily: fonts.serif, color: t.text, fontSize: size, lineHeight: size * 1.45, textAlign: align } as const;
    if (b.items) {
      return (
        <View key={i} style={{ marginBottom: size * 0.6 }}>
          {b.items.map((it, k) => (
            <View key={k} style={{ flexDirection: 'row', marginBottom: size * 0.2 }}>
              <Text style={[base, { width: size * 1.4, color: t.accent }]}>{b.kind === 'ol' ? `${k + 1}.` : '•'}</Text>
              <Text style={[base, { flex: 1 }]}>{runs(it)}</Text>
            </View>
          ))}
        </View>
      );
    }
    if (b.kind === 'h1') return <Text key={i} style={[base, { fontSize: size * 1.35, lineHeight: size * 1.7, fontWeight: '700', marginBottom: size * 0.4 }]}>{runs(b.runs)}</Text>;
    if (b.kind === 'h2') return <Text key={i} style={[base, { fontSize: size * 1.15, lineHeight: size * 1.55, fontWeight: '700', color: t.accent, marginTop: size * 0.8, marginBottom: size * 0.3 }]}>{runs(b.runs)}</Text>;
    if (b.kind === 'h3') return <Text key={i} style={[base, { fontWeight: '700', fontStyle: 'italic', marginTop: size * 0.5, marginBottom: size * 0.2 }]}>{runs(b.runs)}</Text>;
    if (b.kind === 'quote')
      return (
        <View key={i} style={{ borderLeftWidth: 4, borderLeftColor: t.accent, paddingLeft: size * 0.6, marginBottom: size * 0.6 }}>
          <Text style={[base, { fontStyle: 'italic' }]}>{runs(b.runs)}</Text>
        </View>
      );
    return <Text key={i} style={[base, { marginBottom: size * 0.6 }]}>{b.runs.length ? runs(b.runs) : ' '}</Text>;
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <Pressable style={{ flex: 1 }} onPress={() => setRolling(false)} accessible={false}>
        <ScrollView
          ref={scroll}
          onScroll={(e) => (y.current = e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={32}
          onScrollBeginDrag={() => setRolling(false)}
          contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: 400, paddingHorizontal: 28, maxWidth: 1000, width: '100%', alignSelf: 'center' }}>
          {blocks.map(block)}
        </ScrollView>
      </Pressable>
      <View style={[styles.bar, { backgroundColor: t.bar, paddingBottom: insets.bottom + 6 }]}>
        <IconButton name="close" label="Leave the pulpit view" color={t.muted} onPress={() => router.back()} />
        <View style={{ flex: 1 }} />
        <IconButton name="text" size={16} label="Smaller text" color={t.text} onPress={() => setSize(Math.max(16, size - 2))} />
        <IconButton name="text" size={26} label="Larger text" color={t.text} onPress={() => setSize(Math.min(56, size + 2))} />
        <IconButton name={themeName === 'dark' ? 'sunny-outline' : 'moon-outline'} label={themeName === 'dark' ? 'Light page' : 'Dark page'} color={t.text} onPress={() => setThemeName(themeName === 'dark' ? 'light' : 'dark')} />
        <View style={{ width: 16 }} />
        <IconButton name="play-back-outline" label="Scroll slower" color={t.text} onPress={() => setSpeed(Math.max(5, speed - 5))} />
        <IconButton name={rolling ? 'pause-circle' : 'play-circle'} size={40} label={rolling ? 'Stop scrolling' : 'Scroll by itself'} color={t.accent} onPress={() => setRolling(!rolling)} />
        <IconButton name="play-forward-outline" label="Scroll faster" color={t.text} onPress={() => setSpeed(Math.min(200, speed + 5))} />
        <Text style={{ color: t.muted, fontSize: 12, width: 52 }}>{speed} px/s</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 6, gap: 2 },
});
