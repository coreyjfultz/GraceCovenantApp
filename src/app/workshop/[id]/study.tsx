import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { PastorOnly } from '@/components/workshop/parts';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { Button, Empty, Loading, Note, Screen } from '@/components/ui';
import { newClip, passageRef, usePrepSync, usePreps } from '@/lib/workshop/preps';
import { getStep } from '@/lib/workshop/workbook';

/** All the research tools for the passage, without a step. Clips go to the step chosen below. */
export default function StudyScreen() {
  return (
    <Screen>
      <PastorOnly>
        <Study />
      </PastorOnly>
    </Screen>
  );
}

function Study() {
  usePrepSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, update, updateStep, ready } = usePreps();
  const [last, setLast] = useState<string | null>(null);
  const p = byId[id];
  const onClip: OnClip = useCallback(
    (text, source, from) => {
      if (!p) return;
      // Clips from the open study go to the step the pastor last worked on that is still in progress.
      const n =
        Object.entries(p.steps)
          .filter(([, w]) => w.status === 'in-progress')
          .sort(([, a], [, b]) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))[0]?.[0] ?? '19';
      updateStep(p.id, Number(n), (w) => ({ ...w, clips: [...w.clips, newClip(text, source, from)] }));
      setLast(`Clipped to Step ${n}, ${getStep(Number(n))?.title}.`);
    },
    [p, updateStep],
  );
  if (!ready) return <Loading />;
  const passage = passageRef(p?.passage);
  if (!p || !passage) return <Empty title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  return (
    <>
      <Stack.Screen options={{ title: `Study ${p.passage}` }} />
      <Note icon="bookmark-outline">{last ?? 'Clips from here go to the step you last worked on that is marked “in progress”, or to Step 19’s notes.'}</Note>
      <ToolsPanel passage={passage} unit={passageRef(p.unit)} insights={p.insights} onInsights={(i) => update(p.id, (x) => ({ ...x, insights: i }))} onClip={onClip} />
    </>
  );
}
