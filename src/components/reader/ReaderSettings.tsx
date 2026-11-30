import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePrefs } from '@/lib/prefs';
import { fonts, radius, readerThemes, space, useTheme } from '@/lib/theme';

import { IconButton, Segmented, ToggleRow, Txt } from '../ui';

/** The "Aa" sheet: font size, spacing and page colour, like an e-reader. */
export function ReaderSettings({ visible, onClose, bible }: { visible: boolean; onClose: () => void; bible?: boolean }) {
  const { prefs, setPref } = usePrefs();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const sizes = [15, 17, 19, 21, 24, 28, 32];
  const idx = Math.max(0, sizes.findIndex((s) => s >= prefs.readerFontSize));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close reading settings" />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.header}>
          <Txt variant="h2">Reading settings</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>

        <Txt variant="label" style={styles.label}>Text size</Txt>
        <View style={styles.sizeRow}>
          <Pressable style={[styles.sizeBtn, { borderColor: colors.border }]} onPress={() => setPref('readerFontSize', sizes[Math.max(0, idx - 1)])} accessibilityLabel="Smaller text">
            <Text style={{ fontFamily: fonts.serif, fontSize: 16, color: colors.text }}>A</Text>
          </Pressable>
          <View style={styles.dots}>
            {sizes.map((s, i) => (
              <View key={s} style={[styles.dot, { backgroundColor: i <= idx ? colors.primary : colors.border }]} />
            ))}
          </View>
          <Pressable style={[styles.sizeBtn, { borderColor: colors.border }]} onPress={() => setPref('readerFontSize', sizes[Math.min(sizes.length - 1, idx + 1)])} accessibilityLabel="Larger text">
            <Text style={{ fontFamily: fonts.serif, fontSize: 26, color: colors.text }}>A</Text>
          </Pressable>
        </View>

        <Txt variant="label" style={styles.label}>Line spacing</Txt>
        <Segmented
          value={String(prefs.readerLineSpacing)}
          onChange={(v) => setPref('readerLineSpacing', Number(v))}
          options={[{ value: '1.4', label: 'Compact' }, { value: '1.6', label: 'Normal' }, { value: '1.85', label: 'Relaxed' }]}
        />

        <Txt variant="label" style={styles.label}>Page</Txt>
        <View style={styles.themes}>
          {(['auto', 'paper', 'sepia', 'night'] as const).map((t) => {
            const c = t === 'auto' ? { background: colors.background, text: colors.text } : readerThemes[t];
            const on = prefs.readerTheme === t;
            return (
              <Pressable key={t} onPress={() => setPref('readerTheme', t)} style={[styles.swatch, { backgroundColor: c.background, borderColor: on ? colors.primary : colors.border, borderWidth: on ? 2 : 1 }]}>
                <Text style={{ fontFamily: fonts.serif, fontSize: 18, color: c.text }}>Aa</Text>
                <Text style={{ fontSize: 11, color: c.text, marginTop: 2, textTransform: 'capitalize' }}>{t === 'auto' ? 'Match app' : t}</Text>
              </Pressable>
            );
          })}
        </View>

        {bible ? (
          <View style={{ marginTop: space.md, marginHorizontal: -space.lg }}>
            <ToggleRow label="Verse numbers" value={prefs.showVerseNumbers} onChange={(v) => setPref('showVerseNumbers', v)} />
            <ToggleRow label="Paragraph layout" hint="Flow verses together like a printed page" value={prefs.paragraphMode} onChange={(v) => setPref('paragraphMode', v)} last />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { marginTop: space.lg, marginBottom: space.sm },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sizeBtn: { width: 52, height: 44, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  themes: { flexDirection: 'row', gap: space.sm },
  swatch: { flex: 1, height: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
