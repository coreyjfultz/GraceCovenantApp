import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { photoUri, pickPhotos, queueKey, queuePhotos, readPhoto, type NotePhoto, type Queue } from '@/lib/notePhotos';
import { newId } from '@/lib/notes';
import { useSession } from '@/lib/session';
import { useStoredState } from '@/lib/storage';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

import { Button, Icon, IconButton, Row, Section, Txt } from './ui';

const SIZES = [1, 1.6, 2.4, 3.6];

/** Pictures of handwritten notes, kept with a note. */
export function NotePhotos({ uid, photos, onChange, onText, about, sermon }: {
  uid: string | null; photos: NotePhoto[]; onChange: (next: (list: NotePhoto[]) => NotePhoto[]) => void;
  /** The words read from a picture, to put in the note. */
  onText: (text: string, id: string) => Promise<void>;
  /** The sermon or passage, which helps make out names. */
  about: () => string;
  sermon?: boolean;
}) {
  const { colors } = useTheme();
  const { isApproved } = useSession();
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [agreed, setAgreed] = useStoredState(`note-text-ok:${uid ?? 'guest'}`, false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [queue] = useStoredState<Queue>(queueKey(uid), {});
  const web = Platform.OS === 'web';
  const unread = photos.filter((p) => !p.read_at);
  const waiting = api.mode === 'supabase' && uid ? photos.filter((p) => queue[p.id] === 'up').length : 0;

  const add = async (camera: boolean) => {
    setBusy(true);
    await attempt(async () => {
      const added = await pickPhotos(camera, newId);
      if (!added.length) return;
      onChange((list) => [...list, ...added]);
      await queuePhotos(uid, added.map((p) => p.id), 'up');
    });
    setBusy(false);
  };
  const read = async () => {
    if (!agreed) {
      const body = 'The picture is sent to Claude, an AI service made by Anthropic, which sends back the words. No one at church sees it.\n\nThe words are added to this note. Check them against the picture: some handwriting is misread.';
      if (!(await confirm('Turn your handwriting into text?', body, 'Send and read'))) return;
      setAgreed(true);
    }
    setSaid('');
    let none = 0;
    let done = 0;
    await attempt(async () => {
      for (const [i, p] of unread.entries()) {
        setReading(unread.length > 1 ? `Reading page ${i + 1} of ${unread.length}…` : 'Reading…');
        const text = await readPhoto(p.id, about());
        if (text) done++;
        else none++;
        await onText(text, p.id);
      }
    });
    setReading(null);
    setSaid([done ? `Added ${sermon ? 'under Other notes, below the outline' : 'to your note, above'}. Check it against the picture: [?] marks a word that couldn’t be read.` : '', none ? (none === 1 ? 'No writing was found in one picture.' : `No writing was found in ${none} pictures.`) : ''].filter(Boolean).join(' '));
  };
  const remove = async (id: string) => {
    if (!(await confirm('Remove this picture?', 'It is taken off this note for good.', 'Remove', true))) return;
    setViewing(null);
    onChange((list) => list.filter((p) => p.id !== id));
    await queuePhotos(uid, [id], 'del');
  };

  return (
    <Section title="Pictures of my notes" style={sermon ? { marginTop: 0, marginBottom: space.xl } : undefined}>
      {photos.length ? (
        <Row wrap gap={space.sm} style={{ marginBottom: space.md }}>
          {photos.map((p, i) => (
            <Pressable key={p.id} onPress={() => setViewing(p.id)} accessibilityRole="button" accessibilityLabel={`Open picture ${i + 1} of ${photos.length}`}>
              <Thumb id={p.id} />
            </Pressable>
          ))}
        </Row>
      ) : (
        <Txt variant="small" style={{ marginBottom: space.sm }}>Do you write on paper? Keep a picture of the page with {sermon ? 'the sermon' : 'this note'}.</Txt>
      )}
      <Row wrap gap={space.sm}>
        {!web ? <Button small variant="secondary" icon="camera-outline" title="Take a picture" disabled={busy} onPress={() => add(true)} /> : null}
        <Button small variant="secondary" icon="image-outline" title={busy && web ? 'Adding…' : web ? 'Add a picture' : 'From my photos'} disabled={busy} onPress={() => add(false)} />
        {unread.length && isApproved && api.mode === 'supabase' ? (
          <Button small variant="secondary" icon="text-outline" title={reading ?? (unread.length > 1 ? `Turn ${unread.length} pages into text` : photos.length > 1 ? 'Turn the new page into text' : 'Turn into text')} disabled={!!reading || busy} onPress={read} />
        ) : null}
      </Row>
      {said ? <View accessibilityLiveRegion="polite" style={{ marginTop: space.sm }}><Txt variant="small">{said}</Txt></View> : null}
      {waiting ? (
        <Row gap={6} style={{ marginTop: space.sm }}>
          <Icon name="cloud-upload-outline" size={14} color={colors.textMuted} />
          <Txt variant="small" style={{ flex: 1 }}>
            {waiting === 1 ? 'One picture is' : `${waiting} pictures are`} saved on this device and will be copied to your account when it can be reached.
          </Txt>
        </Row>
      ) : null}
      {viewing ? <Viewer photos={photos} id={viewing} onShow={setViewing} onRemove={remove} /> : null}
    </Section>
  );
}

function Thumb({ id }: { id: string }) {
  const { colors } = useTheme();
  const { data, error } = useAsync(() => photoUri(id), [id]);
  return (
    <View style={[styles.thumb, { backgroundColor: colors.cardAlt, borderColor: colors.border }]}>
      {error ? <Icon name="cloud-offline-outline" size={22} color={colors.textMuted} /> : <Image source={data ? { uri: data } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" />}
    </View>
  );
}

/** One picture on the whole screen, which can be made larger to read. */
function Viewer({ photos, id, onShow, onRemove }: { photos: NotePhoto[]; id: string; onShow: (id: string | null) => void; onRemove: (id: string) => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [size, setSize] = useState(0);
  const at = photos.findIndex((p) => p.id === id);
  const p = photos[at];
  const { data, error, reload } = useAsync(() => photoUri(id), [id]);
  if (!p) return null;
  const roomW = width - space.md * 2;
  const roomH = height - insets.top - insets.bottom - 130;
  const shape = p.w && p.h ? p.w / p.h : 0.75;
  const w = Math.min(roomW, roomH * shape) * SIZES[size];
  const go = (to: number) => {
    setSize(0);
    onShow(photos[to].id);
  };
  return (
    <Modal visible animationType="fade" onRequestClose={() => onShow(null)}>
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Row style={{ paddingHorizontal: space.md, minHeight: 56 }}>
          <Txt variant="muted" style={{ flex: 1 }}>{photos.length > 1 ? `Picture ${at + 1} of ${photos.length}` : ''}</Txt>
          <IconButton name="trash-outline" label="Remove this picture" color={colors.danger} onPress={() => onRemove(id)} />
          <IconButton name="close" label="Close" onPress={() => onShow(null)} />
        </Row>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.md }}>
            {error ? (
              <View style={{ alignItems: 'center', gap: space.md, maxWidth: roomW }}>
                <Txt variant="muted" style={{ textAlign: 'center' }}>This picture isn’t on this device yet. It comes once you’re online and the device it was added on has sent it.</Txt>
                <Button small variant="secondary" title="Try again" onPress={reload} />
              </View>
            ) : (
              <Image source={data ? { uri: data } : undefined} style={{ width: w, height: w / shape }} contentFit="contain" accessibilityLabel="Picture of my notes" />
            )}
          </ScrollView>
        </ScrollView>
        <Row style={{ justifyContent: 'center', minHeight: 60 }} gap={space.lg}>
          {photos.length > 1 ? <IconButton name="chevron-back" label="Picture before" color={at ? colors.text : colors.border} onPress={() => (at ? go(at - 1) : undefined)} /> : null}
          <IconButton name="remove-circle-outline" label="Smaller" color={size ? colors.text : colors.border} onPress={() => setSize((s) => Math.max(0, s - 1))} />
          <IconButton name="add-circle-outline" label="Larger" color={size < SIZES.length - 1 ? colors.text : colors.border} onPress={() => setSize((s) => Math.min(SIZES.length - 1, s + 1))} />
          {photos.length > 1 ? <IconButton name="chevron-forward" label="Next picture" color={at < photos.length - 1 ? colors.text : colors.border} onPress={() => (at < photos.length - 1 ? go(at + 1) : undefined)} /> : null}
        </Row>
      </View>
    </Modal>
  );
}

/** "2 pictures", on cards that list notes. */
export function PhotoCount({ photos }: { photos?: NotePhoto[] | null }) {
  const { colors } = useTheme();
  if (!photos?.length) return null;
  return (
    <Row gap={6} style={{ marginTop: 4 }}>
      <Icon name="image-outline" size={14} color={colors.textMuted} />
      <Txt variant="small">{photos.length === 1 ? '1 picture' : `${photos.length} pictures`}</Txt>
    </Row>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 92, height: 118, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
