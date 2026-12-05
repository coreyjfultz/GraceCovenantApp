import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { PastorOnly } from '@/components/workshop/parts';
import { ToolsPanel, type OnClip } from '@/components/workshop/ToolsPanel';
import { Button, Empty, Loading, Note, Screen } from '@/components/ui';
import { openClipSheet } from '@/lib/workshop/clipping';
import { passageRef, usePrepSync, usePreps } from '@/lib/workshop/preps';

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
  const { byId, update, ready } = usePreps();
  const p = byId[id];
  const onClip: OnClip = useCallback(
    (text, source, from) => {
      if (!p) return;
      // Clips from the open study go to the step the pastor last worked on that is still in progress.
      const n =
        Object.entries(p.steps)
          .filter(([, w]) => w.status === 'in-progress')
          .sort(([, a], [, b]) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))[0]?.[0] ?? '19';
      openClipSheet({ text, source, from, target: { prepId: p.id, step: Number(n), label: `Step ${n} · ${p.passage}` } });
    },
    [p],
  );
  if (!ready) return <Loading />;
  const passage = passageRef(p?.passage);
  if (!p || !passage) return <Empty title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  return (
    <>
      <Stack.Screen options={{ title: `Study ${p.passage}` }} />
      <Note icon="bookmark-outline">Clips from here go to the step you last worked on that is marked “in progress”, or to Step 19’s notes. You can choose another step as you clip.</Note>
      <ToolsPanel passage={passage} unit={passageRef(p.unit)} insights={p.insights} onInsights={(i) => update(p.id, (x) => ({ ...x, insights: i }))} onClip={onClip} />
    </>
  );
}
