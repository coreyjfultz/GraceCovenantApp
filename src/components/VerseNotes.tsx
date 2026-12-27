import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatReference } from '@/lib/bible/books';
import type { Sermon } from '@/lib/data';
import { timeAgo } from '@/lib/format';
import { uniqueNotes, type Note, type VerseNote } from '@/lib/notes';
import { fonts, radius, space, useTheme } from '@/lib/theme';

import { PhotoCount } from './NotePhotos';
import { Button, Icon, IconButton, Txt, type IconName } from './ui';

export type SheetItem = { key: string; note: Note; label: string; sub?: string; text: string; icon?: IconName };

function NoteCard({ item, onOpen }: { item: SheetItem; onOpen: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.card, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.cardHead}>
        <Icon name={item.icon ?? 'create-outline'} size={14} color={colors.accent} />
        <Txt variant="label" color={colors.accent} style={{ flex: 1 }} numberOfLines={2}>{item.label}</Txt>
        {item.sub ? <Txt variant="small">{item.sub}</Txt> : null}
      </View>
      {item.text ? <Txt variant="serif" style={{ fontSize: 16, lineHeight: 24 }} numberOfLines={6}>{item.text}</Txt> : null}
      <PhotoCount photos={item.note.photos} />
      <Txt variant="small" style={{ marginTop: 4 }}>Edited {timeAgo(item.note.updated_at)} · tap to open</Txt>
    </Pressable>
  );
}

/** Bottom sheet listing notes on a verse or paragraph, with a button to add another. */
export function NotesSheet({
  title, items, visible, onClose, onAdd,
}: { title: string; items: SheetItem[]; visible: boolean; onClose: () => void; onAdd: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close notes" />
      <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.header}>
          <Txt variant="h2" style={{ fontFamily: fonts.serif, flex: 1 }} numberOfLines={1}>Notes on {title}</Txt>
          <IconButton name="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.sm }}>
          {items.map((it) => (
            <NoteCard
              key={it.key}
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

export const verseSheetItems = (items: VerseNote[]): SheetItem[] =>
  items.map((it, i) => ({
    key: `${it.note.id}-${i}`,
    note: it.note,
    label: it.link.label ?? (it.note.title || 'My note'),
    sub: formatReference(it.link.ref),
    text: it.link.text,
    icon: it.note.sermon_id ? 'headset-outline' : 'create-outline',
  }));

export const paragraphSheetItems = (notes: Note[]): SheetItem[] =>
  notes.map((n) => ({ key: n.id, note: n, label: n.title || 'My note', text: n.body.trim().replace(/\s+/g, ' ').slice(0, 280) }));

/** Top-of-chapter links: notes on the whole chapter and sermons preached from it. */
export function ChapterBanner({
  notes, sermons, onShowNotes, commentaries = [], onOpenCommentary, studies = [],
}: {
  notes: VerseNote[]; sermons: Sermon[]; onShowNotes: () => void;
  commentaries?: { id: string; name: string }[]; onOpenCommentary?: (id: string) => void;
  /** Your Bible studies of passages in this chapter. */
  studies?: { id: string; label: string; passage: string }[];
}) {
  const { colors } = useTheme();
  if (!notes.length && !sermons.length && !commentaries.length && !studies.length) return null;
  return (
    <View style={{ gap: 6, marginBottom: space.lg }}>
      {commentaries.length ? (
        <View style={styles.commentaryRow}>
          <Icon name="library-outline" size={14} color={colors.accent} />
          <Txt variant="small">Commentary:</Txt>
          {commentaries.map((c) => (
            <Pressable key={c.id} onPress={() => onOpenCommentary?.(c.id)} hitSlop={6} style={[styles.cmtChip, { borderColor: colors.border }]}>
              <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>{c.name}</Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
      {sermons.map((s) => (
        <Pressable key={s.id} onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: s.id } })} style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.accent + '14' }]}>
          <Icon name="headset-outline" size={16} color={colors.accent} />
          <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>
            Preached here: <Txt variant="small" color={colors.text} style={{ fontWeight: '700' }}>{s.title}</Txt> ({s.scripture})
          </Txt>
          <Icon name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      ))}
      {studies.map((s) => (
        <Pressable key={s.id} onPress={() => router.push({ pathname: '/study/[id]', params: { id: s.id } })} style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.accent + '14' }]}>
          <Icon name="school-outline" size={16} color={colors.accent} />
          <Txt variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={1}>
            My study: <Txt variant="small" color={colors.text} style={{ fontWeight: '700' }}>{s.label}</Txt>{s.label.includes(s.passage) ? '' : ` (${s.passage})`}
          </Txt>
          <Icon name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      ))}
      {notes.length ? (
        <Pressable onPress={onShowNotes} style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.accent + '14' }]}>
          <Icon name="create-outline" size={16} color={colors.accent} />
          <Txt variant="small" color={colors.text} style={{ flex: 1 }}>My notes on this passage ({uniqueNotes(notes)})</Txt>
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
  commentaryRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  cmtChip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingVertical: 3, paddingHorizontal: 10 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
});
