import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { DeskScreen } from '@/components/pastoral/parts';
import { BulletinPreview, canPreview } from '@/components/services/BulletinPreview';
import { CoverPicker } from '@/components/services/CoverPicker';
import { OrderBuilder } from '@/components/services/OrderBuilder';
import { CatechismPicker, ConfessionPicker, LiveField } from '@/components/services/parts';
import { whenLabel } from '@/components/services/summary';
import { Button, Card, Empty, ErrorNote, Group, Loading, Note, Row, Section, Segmented, ToggleRow, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Bulletin, Service, ServicePart } from '@/lib/pastoral/types';
import { formatReference } from '@/lib/bible/books';
import { getPassageText } from '@/lib/bible/source';
import { bulletinHtml, lastCatechism, lastReading, memoryRef, newBulletin, orderFromPlan, readingsOf, roomForNotes, withSpotlight } from '@/lib/services/bulletin';
import { coverData } from '@/lib/services/cover';
import { printBulletin, shareBulletinPdf } from '@/lib/services/exportBulletin';
import { space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function BulletinScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Bulletin' }} />
      <DeskScreen maxWidth={1100}>
        <Editor />
      </DeskScreen>
    </>
  );
}

const web = Platform.OS === 'web';

/**
 * The bulletin from the last service that had one: its announcements, wording and front picture
 * carry over. One made early for a later service (Christmas Eve) counts only if there is no other.
 */
const lastBulletin = (services: Service[], s: Service) => {
  const made = [...services].filter((x) => x.id !== s.id && x.bulletin).sort((a, b) => (a.date < b.date ? 1 : -1));
  return (made.find((x) => x.date <= s.date) ?? made[0])?.bulletin ?? null;
};

/** What this service's bulletin starts as. */
const lastFor = (services: Service[], s: Service) => newBulletin(lastBulletin(services, s));

function Editor() {
  usePastoralSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { services, ready, update } = usePastoral();
  const { colors } = useTheme();
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null);
  const s = services.find((x) => x.id === id);
  // The front picture, for the preview.
  const cover = (s?.bulletin ?? (s ? lastFor(services, s) : null))?.cover?.path ?? null;
  const picture = useAsync(() => (cover && canPreview ? coverData(cover) : Promise.resolve(null)), [cover]);
  if (!ready) return <Loading />;
  if (!s) return <Empty icon="newspaper-outline" title="This plan isn’t here" message="It may have been deleted on another device." action={<Button title="Services" onPress={() => router.replace('/services')} />} />;

  // Nothing is saved until something is changed: until then it is the last bulletin's wording.
  const b = s.bulletin ? withSpotlight(s.bulletin) : lastFor(services, s);
  const set = (patch: Partial<Bulletin>) => update<Service>(s.id, (x) => ({ ...x, bulletin: { ...(x.bulletin ? withSpotlight(x.bulletin) : b), ...patch } }));
  const ref = memoryRef(b.memory_verse);
  const verseHint = !b.memory_verse?.trim() ? 'Leave empty to leave it off.' : ref ? formatReference(ref) : 'Not a reference the app recognizes; it will be printed as typed.';
  // The verse's words are looked up (KJV, on this device) when the reference changes.
  const wordsOf = async (t: string | undefined) => {
    const r = memoryRef(t);
    return r && (!r.endChapter || r.endChapter === r.chapter) ? getPassageText('kjv', r.book, r.chapter, r.verse, r.endVerse ?? r.verse).catch(() => '') : '';
  };
  const setVerse = async (t: string) => {
    set({ memory_verse: t });
    set({ memory_verse: t, memory_text: await wordsOf(t) });
  };
  // A verse carried over from an older bulletin may not have its words yet.
  const setPrint = async (on: boolean) => {
    set({ memory_print: on });
    if (on && !b.memory_text) set({ memory_print: true, memory_text: await wordsOf(b.memory_verse) });
  };
  const hidden = b.hidden ?? [];
  const change = (fn: (x: Service) => Service) => update<Service>(s.id, fn);
  const setPart = (pid: string, patch: Partial<ServicePart>) => change((x) => ({ ...x, parts: x.parts.map((p) => (p.id === pid ? { ...p, ...patch } : p)) }));
  // The confession paragraphs and catechism questions on the bulletin, whether or not one is chosen yet.
  const readingParts = s.parts.filter((p) => (p.kind === 'confession' || p.kind === 'catechism') && !hidden.includes(p.id));
  const readings = readingsOf(s, { hidden });
  const pickingPart = s.parts.find((p) => p.id === picking) ?? null;
  const html = bulletinHtml(s, b, cover && !picture.error ? (picture.data ?? '') : null);
  const run = async (kind: 'print' | 'pdf') => {
    setBusy(kind);
    await attempt(() => (kind === 'print' ? printBulletin(s, b) : shareBulletinPdf(s, b)));
    setBusy(null);
  };
  const openPlan = () => router.push({ pathname: '/services/[id]', params: { id: s.id } });

  return (
    <>
      <Txt variant="label" color={colors.accent}>Weekly bulletin</Txt>
      <Txt variant="title">{s.title}</Txt>
      <Txt variant="muted">{whenLabel(s)}</Txt>

      <Row wrap style={{ marginTop: space.md }}>
        {web ? (
          <Button icon="print-outline" title={busy ? 'Opening…' : 'Print or save as PDF'} disabled={!!busy} onPress={() => run('print')} />
        ) : (
          <>
            <Button icon="share-outline" title={busy === 'pdf' ? 'Making the PDF…' : 'Share as PDF'} disabled={!!busy} onPress={() => run('pdf')} />
            <Button variant="secondary" icon="print-outline" title={busy === 'print' ? 'Opening…' : 'Preview and print'} disabled={!!busy} onPress={() => run('print')} />
          </>
        )}
        <Button variant="ghost" icon="list-outline" title="The service plan" onPress={openPlan} />
      </Row>
      <Txt variant="small" style={{ marginTop: space.sm }}>
        Two landscape letter pages, printed on both sides (flip on the short edge) and folded in half.{web ? ' In the print dialog choose landscape, no margins, and turn on background graphics if the colours are missing.' : ''}
      </Txt>

      {canPreview ? (
        <Section title="Preview">
          {picture.error ? <ErrorNote message={picture.error} onRetry={picture.reload} /> : null}
          <BulletinPreview html={html} />
        </Section>
      ) : null}

      <Section title="The cover">
        <CoverPicker s={s} b={b} set={set} />
        <Row wrap style={{ alignItems: 'flex-start' }}>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <LiveField label="Heading, small line" value={b.heading_top ?? ''} onCommit={(t) => set({ heading_top: t })} placeholder={b.heading ? '' : 'Weekly'} maxLength={40} hint="For this service only, such as “Christmas Eve” over “Service”. Leave both empty for “Weekly Bulletin”." />
          </View>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <LiveField label="Heading, large line" value={b.heading ?? ''} onCommit={(t) => set({ heading: t })} placeholder={b.heading_top ? '' : 'Bulletin'} maxLength={40} />
          </View>
        </Row>
        <LiveField label="Welcome" value={b.welcome} onCommit={(t) => set({ welcome: t })} multiline style={{ minHeight: 110 }} />
      </Section>

      <Section title="Memory verse">
        <Row wrap style={{ alignItems: 'flex-start' }}>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <LiveField label="Heading" value={b.memory_label ?? ''} onCommit={(t) => set({ memory_label: t })} placeholder="Monthly Memory Verse" />
          </View>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <LiveField label="Verse" value={b.memory_verse ?? ''} onCommit={setVerse} placeholder="Proverbs 23:17-18" autoCorrect={false} hint={verseHint} />
          </View>
        </Row>
        <Group>
          <ToggleRow label="Print the words of the verse" hint={b.memory_text ? `“${b.memory_text.length > 90 ? `${b.memory_text.slice(0, 88)}…` : b.memory_text}” (KJV)` : 'From the King James Version, under the reference'} value={!!b.memory_print} onChange={setPrint} last />
        </Group>
      </Section>

      <Section title="Book study">
        <Row wrap style={{ alignItems: 'flex-start' }}>
          <View style={{ flexGrow: 1, flexBasis: 200 }}>
            <LiveField label="Heading" value={b.study_label ?? ''} onCommit={(t) => set({ study_label: t })} placeholder="Wednesday Study" />
          </View>
          <View style={{ flexGrow: 2, flexBasis: 260 }}>
            <LiveField label="What we’re studying" value={b.study ?? ''} onCommit={(t) => set({ study: t })} placeholder="Essentials of Reformed Theology" />
          </View>
        </Row>
        <LiveField label="This week (optional)" value={b.study_note ?? ''} onCommit={(t) => set({ study_note: t })} placeholder="Chapter 5: The Covenant of Grace" />
      </Section>

      <Section title="Other announcements">
        <LiveField value={b.announcements} onCommit={(t) => set({ announcements: t })} multiline placeholder="Fellowship meal after the service on the 21st." style={{ minHeight: 120 }} hint="Printed under the memory verse and book study. Leave a blank line between announcements. All of these carry over to next week’s bulletin until you change them." />
      </Section>

      <Section title="Service order">
        <Txt variant="small" style={{ marginBottom: space.sm }}>
          For this service only: move parts, take them out, add more hymns, or use Keach’s Catechism in place of the Confession. New services still start from your usual order.
        </Txt>
        <OrderBuilder s={s} hidden={hidden} onHidden={(h) => set({ hidden: h })} change={change} onPickReading={setPicking} />
        {b.order_text === null ? (
          <Button small variant="ghost" icon="create-outline" title="Word the printed order differently" style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => set({ order_text: orderFromPlan(s, hidden) })} />
        ) : (
          <View style={{ marginTop: space.md }}>
            <Note icon="create-outline">The bulletin prints your own wording of the order below, so changes above don’t show on it until you follow the plan again.</Note>
            <LiveField value={b.order_text} onCommit={(t) => set({ order_text: t })} multiline style={{ minHeight: 260 }} hint="One item to a paragraph, with a blank line between items." />
            <Button small variant="ghost" icon="refresh" title="Follow the plan again" style={{ alignSelf: 'flex-start' }} onPress={() => set({ order_text: null })} />
          </View>
        )}
      </Section>

      <Section title="Beside the order">
        <Card>
          {readings.length ? (
            <Segmented
              options={[
                { value: 'reading', label: readings.length > 1 ? 'The readings' : readings[0].kind === 'confession' ? 'The Confession' : 'The catechism' },
                { value: 'notes', label: 'Sermon notes lines' },
              ]}
              value={b.beside ?? 'reading'}
              onChange={(v) => set({ beside: v })}
              style={{ marginBottom: space.md }}
            />
          ) : null}
          {b.beside === 'notes' && readings.length ? (
            <Txt color={colors.text}>This half has lines for sermon notes. The reading is still read in the service.</Txt>
          ) : readingParts.length ? (
            readingParts.map((p) => (
              <View key={p.id} style={{ marginBottom: space.md }}>
                {p.kind === 'confession' ? (
                  p.reading ? (
                    <>
                      <Txt variant="h3">London Baptist Confession, chapter {p.reading.chapter}, paragraph {p.reading.paragraph}</Txt>
                      <Txt variant="small">{p.reading.chapterTitle}</Txt>
                      <Txt color={colors.text} numberOfLines={4} style={{ marginTop: space.sm }}>{p.reading.text}</Txt>
                    </>
                  ) : (
                    <Txt color={colors.text}>No Confession paragraph is chosen yet.</Txt>
                  )
                ) : p.catechism ? (
                  <>
                    <Txt variant="h3">Keach’s Catechism, question {p.catechism.n}</Txt>
                    <Txt color={colors.text} style={{ marginTop: space.sm, fontWeight: '600' }}>Q. {p.catechism.question}</Txt>
                    <Txt color={colors.text} numberOfLines={4}>A. {p.catechism.answer}</Txt>
                  </>
                ) : (
                  <Txt color={colors.text}>No catechism question is chosen yet.</Txt>
                )}
                <Button
                  small
                  variant={(p.kind === 'confession' ? p.reading : p.catechism) ? 'secondary' : 'primary'}
                  icon={p.kind === 'confession' ? 'library-outline' : 'help-circle-outline'}
                  title={p.kind === 'confession' ? (p.reading ? 'Another paragraph' : 'Choose the paragraph') : p.catechism ? 'Another question' : 'Choose the question'}
                  style={{ alignSelf: 'flex-start', marginTop: space.sm }}
                  onPress={() => setPicking(p.id)}
                />
              </View>
            ))
          ) : (
            <Txt color={colors.text}>This service has no Confession or catechism reading on the bulletin, so this half has lines for sermon notes. Add one in the service order above.</Txt>
          )}
          {readings.length && b.beside !== 'notes' && !readingParts.every((p) => (p.kind === 'confession' ? p.reading : p.catechism)) ? (
            <Txt variant="small">Only the chosen ones are printed.</Txt>
          ) : null}
          {b.beside !== 'notes' && roomForNotes(readings) ? (
            <ToggleRow label="Sermon notes lines under it" hint="This reading is short enough to leave room" value={!!b.notes_under} onChange={(v) => set({ notes_under: v })} last />
          ) : null}
        </Card>
      </Section>

      <Section title="Connect and giving">
        <LiveField label="Connect with us" value={b.connect_text} onCommit={(t) => set({ connect_text: t })} multiline style={{ minHeight: 80 }} />
        <LiveField label="Connect card web address (the QR code)" value={b.connect_url} onCommit={(t) => set({ connect_url: t.trim() })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <LiveField label="Online giving" value={b.giving_text} onCommit={(t) => set({ giving_text: t })} multiline style={{ minHeight: 80 }} />
        <LiveField label="Giving web address (the QR code)" value={b.giving_url} onCommit={(t) => set({ giving_url: t.trim() })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <View style={{ marginTop: space.sm }}>
          <Note>These, the welcome, the memory verse, the book study and the announcements carry over from one bulletin to the next. The date, the service order and the reading come from this week’s plan.</Note>
        </View>
      </Section>

      <ConfessionPicker
        visible={pickingPart?.kind === 'confession'}
        value={pickingPart?.reading ?? null}
        last={lastReading(services, s.date)}
        onPick={(r) => pickingPart && setPart(pickingPart.id, { reading: r })}
        onClose={() => setPicking(null)}
      />
      <CatechismPicker
        visible={pickingPart?.kind === 'catechism'}
        value={pickingPart?.catechism ?? null}
        last={lastCatechism(services, s.date)}
        onPick={(q) => pickingPart && setPart(pickingPart.id, { catechism: q })}
        onClose={() => setPicking(null)}
      />
    </>
  );
}
