import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatReference, type BibleRef } from '@/lib/bible/books';
import { refKey } from '@/lib/bible/refs';
import { openBible } from '@/lib/bible/state';
import { sectionRefs, type Outline } from '@/lib/outline';
import { fonts, radius, space, useTheme } from '@/lib/theme';

import { Icon, Txt } from './ui';

export function PassageChip({ r, onRemove }: { r: BibleRef; onRemove?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.accent + '1F', borderColor: colors.accent + '55' }]}>
      <Pressable onPress={() => openBible(r)} style={styles.chipInner} accessibilityLabel={`Open ${formatReference(r)}`} hitSlop={4}>
        <Icon name="book-outline" size={13} color={colors.accent} />
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{formatReference(r)}</Text>
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityLabel={`Remove ${formatReference(r)}`}>
          <Icon name="close" size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function PassageChips({ refs, onRemove }: { refs: BibleRef[]; onRemove?: (r: BibleRef) => void }) {
  const seen = new Set<string>();
  const unique = refs.filter((r) => (seen.has(refKey(r)) ? false : (seen.add(refKey(r)), true)));
  if (!unique.length) return null;
  return (
    <View style={styles.chips}>
      {unique.map((r) => <PassageChip key={refKey(r)} r={r} onRemove={onRemove ? () => onRemove(r) : undefined} />)}
    </View>
  );
}

/**
 * The pastor's sermon outline. With `notes`, a notes box appears under every main
 * point — that's the member's sermon-notes page.
 */
export function OutlineView({
  outline, notes, onChangeNote,
}: { outline: Outline; notes?: Record<string, string>; onChangeNote?: (index: string, text: string) => void }) {
  const { colors } = useTheme();
  return (
    <View>
      {outline.intro.map((l, i) => (
        <Txt key={i} variant="serif" style={{ fontStyle: 'italic', marginBottom: space.sm }}>{l}</Txt>
      ))}
      {outline.sections.map((s, i) => (
        <View key={i} style={[styles.section, { borderLeftColor: colors.accent }]}>
          <Text style={[styles.heading, { color: colors.text }]}>
            {s.marker ? <Text style={{ color: colors.accent }}>{s.marker} </Text> : null}
            {s.heading}
          </Text>
          {s.details.map((d, j) => <Txt key={j} variant="muted" style={{ marginTop: 2 }}>{d}</Txt>)}
          {s.children.map((c, j) => (
            <View key={j} style={{ marginTop: 6, paddingLeft: space.md }}>
              <Text style={{ fontFamily: fonts.serif, fontSize: 16, lineHeight: 23, color: colors.text }}>
                <Text style={{ color: colors.textMuted }}>{c.marker} </Text>
                {c.heading}
              </Text>
              {c.details.map((d, k) => <Txt key={k} variant="small">{d}</Txt>)}
            </View>
          ))}
          <PassageChips refs={sectionRefs(s)} />
          {onChangeNote ? (
            <TextInput
              value={notes?.[String(i)] ?? ''}
              onChangeText={(t) => onChangeNote(String(i), t)}
              placeholder="My notes on this point…"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.noteInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 10 },
  chipInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  section: { borderLeftWidth: 3, paddingLeft: space.md, marginBottom: space.lg },
  heading: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 25, fontWeight: '700' },
  noteInput: { marginTop: space.sm, borderWidth: 1, borderRadius: radius.md, padding: 12, fontSize: 16, minHeight: 64, textAlignVertical: 'top' },
});
