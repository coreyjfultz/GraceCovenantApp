import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { DeskScreen } from '@/components/pastoral/parts';
import { BulletinPreview, canPreview } from '@/components/services/BulletinPreview';
import { ConfessionPicker, LiveField } from '@/components/services/parts';
import { whenLabel } from '@/components/services/summary';
import { Button, Card, Empty, Loading, Note, Row, Section, Txt } from '@/components/ui';
import { attempt } from '@/lib/dialogs';
import { usePastoral, usePastoralSync } from '@/lib/pastoral/store';
import type { Bulletin, Service } from '@/lib/pastoral/types';
import { bulletinHtml, lastReading, newBulletin, orderFromPlan, readingOf } from '@/lib/services/bulletin';
import { printBulletin, shareBulletinPdf } from '@/lib/services/exportBulletin';
import { space, useTheme } from '@/lib/theme';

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

/** The bulletin from the last service that had one: its announcements and wording carry over. */
const lastBulletin = (services: Service[], s: Service) =>
  [...services].filter((x) => x.id !== s.id && x.bulletin).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.bulletin ?? null;

function Editor() {
  usePastoralSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { services, ready, update } = usePastoral();
  const { colors } = useTheme();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null);
  const s = services.find((x) => x.id === id);
  if (!ready) return <Loading />;
  if (!s) return <Empty icon="newspaper-outline" title="This plan isn’t here" message="It may have been deleted on another device." action={<Button title="Services" onPress={() => router.replace('/services')} />} />;

  // Nothing is saved until something is changed: until then it is the last bulletin's wording.
  const b = s.bulletin ?? newBulletin(lastBulletin(services, s));
  const set = (patch: Partial<Bulletin>) => update<Service>(s.id, (x) => ({ ...x, bulletin: { ...(x.bulletin ?? b), ...patch } }));
  const confession = s.parts.find((p) => p.kind === 'confession') ?? null;
  const reading = readingOf(s);
  const html = bulletinHtml(s, b);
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
          <BulletinPreview html={html} />
        </Section>
      ) : null}

      <Section title="Announcements">
        <LiveField value={b.announcements} onCommit={(t) => set({ announcements: t })} multiline placeholder="Monthly Memory Verse: …" style={{ minHeight: 140 }} hint="Leave a blank line between announcements. They carry over to next week’s bulletin." />
      </Section>

      <Section title="Service order">
        {b.order_text === null ? (
          <Card>
            <Txt variant="small" style={{ marginBottom: space.sm }}>From the plan: change hymns, passages, the reading and the sermon title there, and the bulletin follows.</Txt>
            {orderFromPlan(s).split(/\n\s*\n/).map((item, i) => (
              <Txt key={i} color={colors.text} style={{ marginBottom: 6 }}>{item}</Txt>
            ))}
            <Row wrap style={{ marginTop: space.sm }}>
              <Button small variant="secondary" icon="list-outline" title="Change the plan" onPress={openPlan} />
              <Button small variant="ghost" icon="create-outline" title="Word it differently" onPress={() => set({ order_text: orderFromPlan(s) })} />
            </Row>
          </Card>
        ) : (
          <>
            <LiveField value={b.order_text} onCommit={(t) => set({ order_text: t })} multiline style={{ minHeight: 260 }} hint="One item to a paragraph, with a blank line between items. This wording no longer follows the plan." />
            <Button small variant="ghost" icon="refresh" title="Follow the plan again" style={{ alignSelf: 'flex-start' }} onPress={() => set({ order_text: null })} />
          </>
        )}
      </Section>

      <Section title="Beside the order">
        <Card>
          {reading ? (
            <>
              <Txt variant="h3">London Baptist Confession, chapter {reading.chapter}, paragraph {reading.paragraph}</Txt>
              <Txt variant="small">{reading.chapterTitle}</Txt>
              <Txt color={colors.text} numberOfLines={4} style={{ marginTop: space.sm }}>{reading.text}</Txt>
            </>
          ) : (
            <Txt color={colors.text}>{confession ? 'No paragraph is chosen yet, so this half has lines for sermon notes.' : 'This service has no confession reading, so this half has lines for sermon notes.'}</Txt>
          )}
          {confession ? <Button small variant={reading ? 'secondary' : 'primary'} icon="library-outline" title={reading ? 'Another paragraph' : 'Choose the paragraph'} style={{ alignSelf: 'flex-start', marginTop: space.md }} onPress={() => setPicking(true)} /> : null}
        </Card>
      </Section>

      <Section title="The cover">
        <LiveField label="Welcome" value={b.welcome} onCommit={(t) => set({ welcome: t })} multiline style={{ minHeight: 110 }} />
      </Section>

      <Section title="Connect and giving">
        <LiveField label="Connect with us" value={b.connect_text} onCommit={(t) => set({ connect_text: t })} multiline style={{ minHeight: 80 }} />
        <LiveField label="Connect card web address (the QR code)" value={b.connect_url} onCommit={(t) => set({ connect_url: t.trim() })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <LiveField label="Online giving" value={b.giving_text} onCommit={(t) => set({ giving_text: t })} multiline style={{ minHeight: 80 }} />
        <LiveField label="Giving web address (the QR code)" value={b.giving_url} onCommit={(t) => set({ giving_url: t.trim() })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <View style={{ marginTop: space.sm }}>
          <Note>These, the welcome and the announcements carry over from one bulletin to the next. The date, the service order and the reading come from this week’s plan.</Note>
        </View>
      </Section>

      {confession ? (
        <ConfessionPicker
          visible={picking}
          value={confession.reading ?? null}
          last={lastReading(services, s.date)}
          onPick={(r) => update<Service>(s.id, (x) => ({ ...x, parts: x.parts.map((p) => (p.id === confession.id ? { ...p, reading: r } : p)) }))}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
