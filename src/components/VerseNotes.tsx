import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatReference } from '@/lib/bible/books';
import type { Sermon } from '@/lib/data';
import { timeAgo } from '@/lib/format';
import { uniqueNotes, type VerseNote } from '@/lib/notes';
import { fonts, radius, space, useTheme } from '@/lib/theme';

import { Button, Icon, IconButton, Txt } from './ui';

function NoteCard({ item, onOpen }: { item: VerseNote; onOpen: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.cardHead}>
        <Icon name={item.note.sermon_id ? 'headset-outline' : 'create-outline'} size={14} color={colors.accent} />
        <Txt variant="label" color={colors.accent} style={{ flex: 1 }} numberOfLines={2}>
          {item.link.label ?? (item.note.title || 'My note')}
        </Txt>
        <Txt variant="small">{formatReference(item.link.ref)}</Txt>
      </View>
      {item.link.text ? <Txt variant="serif" style={{ fontSize: 16, lineHeight: 24 }} numberOfLines={6}>{item.link.text}</Txt> : null}
      <Txt variant="small" style={{ marginTop: 4 }}>Edited {timeAgo(item.note.updated_at)} · tap to open</Txt>
    </Pressable>
  );
}

/** Bottom sheet listing the notes on a verse, with a button to add another. */
export function VerseNotesSheet({
  title, items, visible, onClose, onAdd,
}: { title: string; items: VerseNote[]; visible: boolean; onClose: () => void; onAdd: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close notes" />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.header}>
          <Txt variant="h2" style={{ fontFamily: fonts.serif }}>Notes on {title}</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.sm }}>
          {items.map((it, i) => (
            <NoteCard
              key={`${it.note.id}-${i}`}
              item={it}
              onOpen={() => {
                onClose();
                router.push({ pathname: '/notes/[id]', params: { id: it.note.id } });
              }}
            />
          ))}
        </ScrollView>
        <Button title="Add a note here" icon="add" variant="secondary" style={{ marginTop: space.md }} onPress={onAdd} />
      </View>
    </Modal>
  );
}

/** Top-of-chapter links: notes on the whole chapter and sermons preached from it. */
export function ChapterBanner({ notes, sermons, onShowNotes }: { notes: VerseNote[]; sermons: Sermon[]; onShowNotes: () => void }) {
  const { colors } = useTheme();
  if (!notes.length && !sermons.length) return null;
  return (
    <View style={{ gap: 6, marginBottom: space.lg }}>
      {sermons.map((s) => (
        <Pressable key={s.id} onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: s.id } })} style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.accent + '14' }]}>
          <Icon name="headset-outline" size={16} color={colors.accent} />
          <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>
            Preached here: <Txt variant="small" color={colors.text} style={{ fontWeight: '700' }}>{s.title}</Txt> ({s.scripture})
          </Txt>
          <Icon name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      ))}
      {notes.length ? (
        <Pressable onPress={onShowNotes} style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.accent + '14' }]}>
          <Icon name="create-outline" size={16} color={colors.accent} />
          <Txt variant="small" color={colors.text} style={{ flex: 1 }}>
            My notes on this passage ({uniqueNotes(notes)})
          </Txt>
          <Icon name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
});
