import { router, Stack } from 'expo-router';
import { useState } from 'react';

import { PastorOnly } from '@/components/workshop/parts';
import { ErrorNote, Field, Group, ListItem, Loading, Screen, Section, Txt } from '@/components/ui';
import { useAsync } from '@/lib/useAsync';
import { doctrineList } from '@/lib/workshop/study';

/** The Workshop's doctrine resource, by locus. */
export default function Doctrines() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Doctrines' }} />
      <PastorOnly>
        <List />
      </PastorOnly>
    </Screen>
  );
}

function List() {
  const { data, error, reload } = useAsync(doctrineList, []);
  const [q, setQ] = useState('');
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const needle = q.trim().toLowerCase();
  const match = (d: (typeof data.doctrines)[number]) => !needle || d.name.toLowerCase().includes(needle) || d.def.toLowerCase().includes(needle);
  return (
    <>
      <Txt variant="muted">
        Each doctrine with its confessional statement, the chapters in the library that treat it, the paragraphs that discuss it, and the verses most often cited with it.
      </Txt>
      <Field placeholder="Search doctrines" value={q} onChangeText={setQ} style={{ marginTop: 12 }} />
      {data.loci.map((l) => {
        const ds = data.doctrines.filter((d) => d.locus === l.id && match(d));
        if (!ds.length) return null;
        return (
          <Section key={l.id} title={l.name}>
            <Group>
              {ds.map((d, i) => (
                <ListItem key={d.id} title={d.name} subtitle={d.see.join(' · ')} onPress={() => router.push({ pathname: '/doctrine/[id]', params: { id: d.id } })} last={i === ds.length - 1} />
              ))}
            </Group>
          </Section>
        );
      })}
    </>
  );
}
