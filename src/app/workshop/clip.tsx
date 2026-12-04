import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { PastorOnly } from '@/components/workshop/parts';
import { Button, Card, Empty, Group, ListItem, Loading, Note, Screen, Section, Txt } from '@/components/ui';
import { space } from '@/lib/theme';
import { newClip, STATUS_LABELS, stepWork, usePrepSync, usePreps, type ClipSource, type Prep } from '@/lib/workshop/preps';
import { STEPS } from '@/lib/workshop/workbook';

/** Clip a paragraph from the library, a commentary or a devotional into a step of a sermon preparation. */
export default function ClipScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Add to sermon prep', presentation: 'modal' }} />
      <PastorOnly>
        <ClipTo />
      </PastorOnly>
    </Screen>
  );
}

/** The step a pastor most likely wants: the last one worked on that isn't finished, else the next unfinished. */
function likelyStep(p: Prep): number {
  const open = Object.entries(p.steps)
    .filter(([, w]) => w.status === 'in-progress')
    .sort(([, a], [, b]) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''));
  if (open.length) return Number(open[0][0]);
  return STEPS.find((s) => stepWork(p, s.n).status === 'not-started')?.n ?? 19;
}

function ClipTo() {
  usePrepSync();
  const params = useLocalSearchParams<{ text?: string; source?: string; from?: string }>();
  const { preps, updateStep, ready } = usePreps();
  const [prep, setPrep] = useState<Prep | null>(null);
  const from = useMemo(() => {
    try {
      return params.from ? (JSON.parse(params.from) as ClipSource) : undefined;
    } catch {
      return undefined;
    }
  }, [params.from]);
  const text = params.text?.trim() ?? '';

  if (!ready) return <Loading />;
  if (!text) return <Empty title="Nothing to clip" />;

  const save = async (p: Prep, n: number) => {
    await updateStep(p.id, n, (w) => ({ ...w, clips: [...w.clips, newClip(text, params.source || 'Library', from)], status: w.status === 'not-started' ? 'in-progress' : w.status }));
    router.back();
  };

  return (
    <>
      <Card>
        <Txt style={{ fontSize: 15 }} numberOfLines={8}>“{text}”</Txt>
        <Txt variant="small" style={{ marginTop: 4 }}>— {params.source}</Txt>
      </Card>
      {!preps.length ? (
        <Empty icon="create-outline" title="No preparations yet" message="Start one in the Sermon Workshop, then clip into it." action={<Button title="Sermon Workshop" onPress={() => router.replace('/workshop')} />} />
      ) : !prep ? (
        <Section title="Which preparation?">
          <Group>
            {preps.map((p, i) => (
              <ListItem key={p.id} icon="document-text-outline" title={p.title || p.passage} subtitle={p.title ? p.passage : undefined} onPress={() => setPrep(p)} last={i === preps.length - 1} />
            ))}
          </Group>
        </Section>
      ) : (
        <Section title={`Which step of ${prep.title || prep.passage}?`}>
          <Button small icon="checkmark" title={`Step ${likelyStep(prep)}, ${STEPS.find((s) => s.n === likelyStep(prep))?.title}`} onPress={() => save(prep, likelyStep(prep))} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />
          <Group>
            {STEPS.map((s, i) => (
              <ListItem
                key={s.n}
                title={`${s.n}. ${s.title}`}
                subtitle={STATUS_LABELS[stepWork(prep, s.n).status]}
                onPress={() => save(prep, s.n)}
                last={i === STEPS.length - 1}
              />
            ))}
          </Group>
          <Button small variant="ghost" icon="arrow-back" title="Another preparation" onPress={() => setPrep(null)} style={{ marginTop: space.sm }} />
        </Section>
      )}
      {from ? <Note icon="link-outline">The clip keeps a link back to this paragraph.</Note> : null}
    </>
  );
}
