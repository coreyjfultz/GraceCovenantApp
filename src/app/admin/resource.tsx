import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Allowed } from '@/components/MemberGate';
import { Button, Field, Screen } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt, confirm } from '@/lib/dialogs';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function ResourceForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [f, setF] = useState({ title: '', url: '', category: '', description: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (id) api.listResources().then((all) => {
      const r = all.find((x) => x.id === id);
      if (r) setF({ title: r.title, url: r.url, category: r.category, description: r.description ?? '' });
    });
  }, [id]);

  const save = async () => {
    let ok = false;
    await attempt(async () => {
      if (!/^https?:\/\//.test(f.url.trim())) throw new Error('The link must start with https://');
      await api.saveResource({ id, title: f.title.trim(), url: f.url.trim(), category: f.category.trim() || 'General', description: f.description.trim() || null });
      ok = true;
    });
    if (ok) {
      invalidate('resources');
      router.back();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Edit Resource' : 'New Resource' }} />
      <Allowed to="resources">
        <Field label="Title" value={f.title} onChangeText={set('title')} />
        <Field label="Link" value={f.url} onChangeText={set('url')} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
        <Field label="Section" value={f.category} onChangeText={set('category')} placeholder="About Our Church, Bible Study Tools…" />
        <Field label="Description" value={f.description} onChangeText={set('description')} />
        <Button title="Save" icon="checkmark" disabled={!f.title.trim() || !f.url.trim()} onPress={save} />
        {id ? (
          <Button title="Delete" variant="ghost" icon="trash-outline" style={{ marginTop: space.md }} onPress={async () => {
            if (await confirm('Delete this resource?', f.title, 'Delete', true)) {
              await attempt(() => api.deleteResource(id));
              invalidate('resources');
              router.back();
            }
          }} />
        ) : null}
      </Allowed>
    </Screen>
  );
}
