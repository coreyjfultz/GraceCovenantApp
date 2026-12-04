import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Platform, Share, View } from 'react-native';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Card, Empty, Loading, Note, Row, Screen, Section, Txt } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { compile, compiledHtml, compiledText, membersOutline } from '@/lib/workshop/compile';
import { usePrepSync, usePreps } from '@/lib/workshop/preps';

export default function CompileScreen() {
  return (
    <Screen>
      <PastorOnly>
        <Compiled />
      </PastorOnly>
    </Screen>
  );
}

function Compiled() {
  usePrepSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, ready } = usePreps();
  const { isAdmin } = useSession();
  const { colors } = useTheme();
  const p = byId[id];
  const doc = useMemo(() => (p ? compile(p) : null), [p]);
  const outline = useMemo(() => (p ? membersOutline(p) : ''), [p]);

  if (!ready) return <Loading />;
  if (!p || !doc) return <Empty title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  const text = compiledText(doc);

  const print = () => {
    if (Platform.OS !== 'web') return Share.share({ message: text, title: doc.title }).catch(() => {});
    const w = window.open('', '_blank');
    if (!w) return notify('Print', 'Allow pop-ups for this site to print.');
    w.document.write(compiledHtml(doc));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Compiled' }} />
      <Txt variant="title">{doc.title}</Txt>
      <Txt variant="muted">{[doc.title !== doc.passage ? doc.passage : '', doc.unit ? `unit ${doc.unit}` : '', doc.preach_on ? `to be preached ${doc.preach_on}` : ''].filter(Boolean).join(' · ')}</Txt>
      <Row wrap style={{ marginTop: space.md }}>
        <Button small icon="print-outline" title={Platform.OS === 'web' ? 'Print' : 'Share'} onPress={print} />
        <Button small variant="secondary" icon="copy-outline" title="Copy all" onPress={async () => { await Clipboard.setStringAsync(text); notify('Copied', 'Your preparation is on the clipboard.'); }} />
        {Platform.OS === 'web' ? <Button small variant="secondary" icon="share-outline" title="Share" onPress={() => Share.share({ message: text, title: doc.title }).catch(() => {})} /> : null}
      </Row>

      {outline ? (
        <Section title="Outline for members">
          <Card>
            <Txt selectable style={{ fontSize: 15 }}>{outline}</Txt>
          </Card>
          <Txt variant="small" style={{ marginTop: 6 }}>From Step 10’s proposition and Step 13’s division headings (or Step 12’s divisions).</Txt>
          {isAdmin ? (
            <Button
              small
              variant="secondary"
              icon="megaphone-outline"
              title="Post with the sermon…"
              style={{ marginTop: space.sm, alignSelf: 'flex-start' }}
              onPress={() => router.push({ pathname: '/admin/sermon', params: { title: p.title || p.passage, scripture: p.passage, outline, ...(p.preach_on ? { preached_on: p.preach_on } : {}) } })}
            />
          ) : null}
        </Section>
      ) : null}

      {!doc.phases.length ? <Note>Nothing written yet. Your fields, clips and photo transcriptions gather here in the workbook’s order.</Note> : null}
      {doc.phases.map((ph) => (
        <Section key={ph.title} title={ph.title}>
          {ph.steps.map((s) => (
            <Card key={s.step.n} style={{ marginBottom: space.md }}>
              <Txt variant="h3">Step {s.step.n}. {s.step.title}</Txt>
              <Txt variant="small">{s.status}</Txt>
              {s.fields.map((f) => (
                <View key={f.label} style={{ marginTop: space.sm }}>
                  <Txt variant="label">{f.label}</Txt>
                  <Txt selectable style={{ fontSize: 15 }}>{f.text}</Txt>
                </View>
              ))}
              {s.clips.map((c, i) => (
                <View key={i} style={{ marginTop: space.sm, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.md }}>
                  <Txt selectable style={{ fontSize: 15 }}>“{c.text}”</Txt>
                  <Txt variant="small">— {c.source}</Txt>
                </View>
              ))}
              {s.transcripts.map((t, i) => (
                <View key={i} style={{ marginTop: space.sm }}>
                  <Txt variant="label">From handwritten notes</Txt>
                  <Txt selectable style={{ fontSize: 15 }}>{t}</Txt>
                </View>
              ))}
              {s.photos && !s.transcripts.length ? <Txt variant="small" style={{ marginTop: space.sm }}>{s.photos} photo{s.photos === 1 ? '' : 's'} of handwritten notes (open the step to transcribe)</Txt> : null}
            </Card>
          ))}
        </Section>
      ))}
    </>
  );
}
