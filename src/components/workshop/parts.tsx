import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { openBible } from '@/lib/bible/state';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { locationHref, newId } from '@/lib/notes';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';
import { STATUS_LABELS, type Clip, type Photo, type StepStatus } from '@/lib/workshop/preps';

import { Button, Empty, Icon, IconButton, Loading, Txt, type IconName } from '../ui';

/** The Workshop is for pastors. */
export function PastorOnly({ children }: { children: ReactNode }) {
  const { profile, loading, isPastor } = useSession();
  if (loading) return <Loading />;
  if (!profile)
    return <Empty icon="lock-closed-outline" title="For pastors" message="Sign in with your church account to use the Sermon Workshop." action={<Button title="Sign in" icon="log-in-outline" onPress={() => router.push('/sign-in')} />} />;
  if (!isPastor) return <Empty icon="shield-outline" title="For pastors" message="The Sermon Workshop is for members with the pastor role." />;
  return <>{children}</>;
}

export const STATUS_ICONS: Record<StepStatus, IconName> = {
  'not-started': 'ellipse-outline',
  'in-progress': 'time-outline',
  done: 'checkmark-circle',
  paper: 'document-text',
  skipped: 'play-skip-forward-outline',
};
export function useStatusColor() {
  const { colors } = useTheme();
  return (s: StepStatus) => (s === 'done' || s === 'paper' ? colors.success : s === 'in-progress' ? colors.accent : colors.textMuted);
}

export function StatusPicker({ value, onChange }: { value: StepStatus; onChange: (s: StepStatus) => void }) {
  const { colors } = useTheme();
  const color = useStatusColor();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {(Object.keys(STATUS_LABELS) as StepStatus[]).map((s) => {
        const on = s === value;
        return (
          <Pressable
            key={s}
            onPress={() => onChange(s)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }} aria-checked={on}
            style={[styles.status, { borderColor: on ? color(s) : colors.border, backgroundColor: on ? color(s) + '1F' : colors.card }]}>
            <Icon name={STATUS_ICONS[s]} size={14} color={on ? color(s) : colors.textMuted} />
            <Txt variant="small" color={on ? colors.text : colors.textMuted} style={{ fontWeight: on ? '700' : '500' }}>{STATUS_LABELS[s]}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ClipList({ clips, onRemove }: { clips: Clip[]; onRemove: (id: string) => void }) {
  const { colors } = useTheme();
  if (!clips.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      {clips.map((c) => {
        const from = c.from;
        const href: Href | null =
          from && (from.type === 'book' || from.type === 'devotional' || from.type === 'commentary')
            ? (locationHref(from) as Href)
            : from?.type === 'doctrine'
              ? { pathname: '/doctrine/[id]', params: { id: from.id } }
              : from?.type === 'commentary-verse'
                ? { pathname: '/commentary/[id]', params: { id: from.commentaryId, book: from.book, chapter: String(from.chapter), verse: String(from.verse) } }
                : null;
        return (
          <View key={c.id} style={[styles.clip, { borderLeftColor: from?.type === 'claude' ? colors.primary : colors.accent, backgroundColor: colors.card }]}>
            <Pressable style={{ flex: 1, gap: 4 }} disabled={!href && from?.type !== 'bible'} onPress={() => (from?.type === 'bible' ? openBible(from.ref) : href && router.push(href))}>
              <ClipText text={c.text} />
              <Txt variant="small">— {c.source}{href || from?.type === 'bible' ? '  ›' : ''}</Txt>
            </Pressable>
            <IconButton name="close" size={18} label="Remove this clip" color={colors.textMuted} onPress={async () => (await confirm('Remove this clip?')) && onRemove(c.id)} />
          </View>
        );
      })}
    </View>
  );
}

/** A clip's words; a long one folds to a few lines until tapped open. */
function ClipText({ text }: { text: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const long = text.length > 420;
  return (
    <>
      <Txt variant="body" style={{ fontSize: 15 }} numberOfLines={long && !open ? 6 : undefined} selectable>“{text}”</Txt>
      {long ? (
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={6} accessibilityRole="button">
          <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>{open ? 'Show less' : 'Show all'}</Txt>
        </Pressable>
      ) : null}
    </>
  );
}

const toBase64 = (buf: ArrayBuffer) => {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Photos of handwritten pages for one step, with Claude's transcription on request. */
export function Photos({ prepId, photos, onChange }: { prepId: string; photos: Photo[]; onChange: (next: (list: Photo[]) => Photo[]) => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Photo | null>(null);

  const add = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.length) return;
    setBusy('upload');
    await attempt(async () => {
      for (const a of res.assets) {
        const path = await api.uploadPrepPhoto(prepId, { uri: a.uri, base64: a.base64, mimeType: a.mimeType });
        onChange((list) => [...list, { id: newId(), path, added_at: new Date().toISOString() }]);
      }
    });
    setBusy(null);
  };

  const transcribe = async (p: Photo) => {
    setBusy(p.id);
    await attempt(async () => {
      const url = await api.prepPhotoUrl(p.path);
      const res = await fetch(url);
      const type = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
      const image = toBase64(await res.arrayBuffer());
      const r = await api.assist<{ transcript: { text: string; references: string[] } }>({ action: 'transcribe', image, mediaType: type });
      const text = [r.transcript.text, r.transcript.references.length ? `References: ${r.transcript.references.join('; ')}` : ''].filter(Boolean).join('\n\n');
      onChange((list) => list.map((x) => (x.id === p.id ? { ...x, transcript: text } : x)));
    });
    setBusy(null);
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {photos.map((p) => (
          <Pressable key={p.id} onPress={() => setViewing(p)} accessibilityLabel="Open photo">
            <Thumb path={p.path} />
            {p.transcript ? <Icon name="text" size={14} color={colors.success} style={styles.badge} /> : null}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {Platform.OS !== 'web' ? <Button small variant="secondary" icon="camera-outline" title="Photograph a page" loading={busy === 'upload'} onPress={() => add(true)} /> : null}
        <Button small variant="secondary" icon="image-outline" title={Platform.OS === 'web' ? 'Attach a photo' : 'From photos'} loading={busy === 'upload' && Platform.OS === 'web'} onPress={() => add(false)} />
      </View>
      <Modal visible={!!viewing} animationType="fade" onRequestClose={() => setViewing(null)} transparent>
        <View style={[styles.viewer, { backgroundColor: colors.background }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, alignItems: 'center' }}>
            {viewing ? (
              <Button
                small
                variant="danger"
                icon="trash-outline"
                title="Remove"
                onPress={async () => {
                  if (!viewing || !(await confirm('Remove this photo?', '', 'Remove', true))) return;
                  const p = viewing;
                  setViewing(null);
                  onChange((list) => list.filter((x) => x.id !== p.id));
                  api.removePrepPhotos([p.path]).catch(() => {});
                }}
              />
            ) : null}
            <IconButton name="close" label="Close" onPress={() => setViewing(null)} />
          </View>
          {viewing ? (
            <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xxl }}>
              <Full path={viewing.path} />
              {photos.find((x) => x.id === viewing.id)?.transcript ? (
                <View style={{ gap: 4 }}>
                  <Txt variant="label">Transcription (Claude)</Txt>
                  <Txt selectable>{photos.find((x) => x.id === viewing.id)?.transcript}</Txt>
                </View>
              ) : (
                <Button small icon="sparkles-outline" title="Turn the handwriting into text" disabled={api.mode !== 'supabase'} loading={busy === viewing.id} onPress={() => transcribe(viewing)} />
              )}
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function Thumb({ path }: { path: string }) {
  const { colors } = useTheme();
  const { data } = useAsync(() => api.prepPhotoUrl(path), [path]);
  return <Image source={data ? { uri: data } : undefined} style={[styles.thumb, { backgroundColor: colors.cardAlt, borderColor: colors.border }]} contentFit="cover" />;
}
function Full({ path }: { path: string }) {
  const { data } = useAsync(() => api.prepPhotoUrl(path), [path]);
  return <Image source={data ? { uri: data } : undefined} style={{ width: '100%', aspectRatio: 0.75, borderRadius: radius.md }} contentFit="contain" />;
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  clip: { flexDirection: 'row', gap: space.sm, borderLeftWidth: 3, borderRadius: radius.sm, padding: space.md },
  thumb: { width: 84, height: 108, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  badge: { position: 'absolute', right: 4, bottom: 4 },
  viewer: { flex: 1, padding: space.lg, paddingTop: space.xxl, width: '100%', maxWidth: 760, alignSelf: 'center' },
});
