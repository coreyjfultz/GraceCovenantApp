import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, ErrorNote, Icon, IconButton, Row, Segmented, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { usePastoral } from '@/lib/pastoral/store';
import type { Bulletin, Cover, Service } from '@/lib/pastoral/types';
import { addCover, chooseCover, COVER_SHAPE, coverIsNew, coverOf, LOGO, nextCover } from '@/lib/services/cover';
import { LOGO_JPEG } from '@/lib/services/logo';
import { radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

/** The picture on the front of the bulletin: the logo, a new one, or one used before. */
export function CoverPicker({ s, b, set }: { s: Service; b: Bulletin; set: (patch: Partial<Bulletin>) => Promise<unknown> }) {
  const { colors } = useTheme();
  const { rhythm, services, setRhythm } = usePastoral();
  const [busy, setBusy] = useState(false);
  const cover = coverOf(b);
  const mine = rhythm.covers ?? [];
  // One chosen earlier stays in sight even if it was taken off the list.
  const list = [LOGO, ...(cover.path && !mine.some((c) => c.path === cover.path) ? [cover] : []), ...mine];

  const add = async () => {
    setBusy(true);
    await attempt(async () => {
      const c = await addCover();
      if (!c) return;
      await setRhythm((r) => ({ ...r, covers: [c, ...(r.covers ?? [])] }));
      await set(chooseCover(b, c));
    });
    setBusy(false);
  };
  const setFit = async (fit: Cover['fit']) => {
    await set({ cover: { ...cover, fit } });
    await setRhythm((r) => ({ ...r, covers: (r.covers ?? []).map((c) => (c.path === cover.path ? { ...c, fit } : c)) }));
  };
  const remove = async (c: Cover) => {
    const used = services.some((x) => x.id !== s.id && [x.bulletin?.cover?.path, x.bulletin?.cover_back?.path].includes(c.path)) || b.cover_back?.path === c.path;
    if (!(await confirm('Take this picture off the list?', used ? 'Bulletins that already have it keep it.' : '', 'Remove', true))) return;
    await setRhythm((r) => ({ ...r, covers: (r.covers ?? []).filter((x) => x.path !== c.path) }));
    if (!used) await api.removePrepPhotos([c.path!]).catch(() => {});
  };
  const after = nextCover({ ...b, cover: { ...cover, once: true } });

  return (
    <Card style={{ marginBottom: space.lg }}>
      <Txt variant="h3">Front picture</Txt>
      <Txt variant="small" style={{ marginBottom: space.md }}>For a Christmas Eve service, a sermon series and so on. The small logo above the announcements stays.</Txt>
      <Row wrap gap={space.md} style={{ alignItems: 'flex-start' }}>
        {list.map((c) => {
          const on = c.path === cover.path;
          return (
            <View key={c.path ?? 'logo'} style={{ width: 148 }}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={c.name}
                onPress={() => (on ? undefined : set(chooseCover(b, c)))}
                style={[styles.tile, { borderColor: on ? colors.primary : colors.border }]}>
                <CoverImage c={on ? cover : c} />
                {on ? <View style={[styles.tick, { backgroundColor: colors.primary }]}><Icon name="checkmark" size={14} color="#fff" /></View> : null}
              </Pressable>
              <Row gap={2}>
                <Txt variant="small" numberOfLines={1} style={{ flex: 1 }}>{c.name}</Txt>
                {c.path && !on ? <IconButton name="trash-outline" size={16} color={colors.textMuted} label={`Take ${c.name} off the list`} onPress={() => remove(c)} /> : null}
              </Row>
            </View>
          );
        })}
      </Row>
      <Button small variant="secondary" icon="image-outline" title={busy ? 'Adding…' : 'Add a picture'} disabled={busy} style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={add} />

      {cover.path ? (
        <View style={{ marginTop: space.lg }}>
          <Txt variant="label" style={{ marginBottom: 6 }}>How it fits</Txt>
          <Segmented<Cover['fit']> value={cover.fit} onChange={setFit} options={[{ value: 'whole', label: 'Whole picture' }, { value: 'fill', label: 'Fill the space' }]} />
          <Txt variant="small" style={{ marginTop: 4 }}>{cover.fit === 'fill' ? 'The edges may be cut off a little.' : 'Nothing is cut off; there may be white around it.'} A picture 11 × 8 in shape fits exactly.</Txt>
        </View>
      ) : null}
      {coverIsNew(b) ? (
        <View style={{ marginTop: space.lg }}>
          <Txt variant="label" style={{ marginBottom: 6 }}>Use it for</Txt>
          <Segmented<'once' | 'keep'> value={cover.once ? 'once' : 'keep'} onChange={(v) => set({ cover: { ...cover, once: v === 'once' } })} options={[{ value: 'once', label: 'Just this service' }, { value: 'keep', label: 'Until I change it' }]} />
          <Txt variant="small" style={{ marginTop: 4 }}>
            {cover.once ? `The next bulletin goes back to ${after.path ? `“${after.name}”` : 'the church logo'}.` : 'New bulletins after this one start with it too, for a series.'}
          </Txt>
        </View>
      ) : null}
    </Card>
  );
}

/** The picture as it sits in the cover's space. */
function CoverImage({ c }: { c: Cover }) {
  const q = useAsync(() => (c.path ? api.prepPhotoUrl(c.path) : Promise.resolve(LOGO_JPEG)), [c.path]);
  if (q.error) return <View style={styles.image}><ErrorNote message="Can’t load it" onRetry={q.reload} /></View>;
  return <Image source={q.data ? { uri: q.data } : undefined} style={styles.image} contentFit={!c.path ? 'fill' : c.fit === 'fill' ? 'cover' : 'contain'} />;
}

const styles = StyleSheet.create({
  tile: { borderWidth: 3, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#fff' },
  image: { width: '100%', aspectRatio: COVER_SHAPE, backgroundColor: '#fff' },
  tick: { position: 'absolute', right: 6, top: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
