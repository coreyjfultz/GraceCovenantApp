import { router, Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { Button, Empty, ErrorNote, Group, ListItem, Loading, Note, Screen, Section } from '@/components/ui';
import { api, type Resource } from '@/lib/data';
import { recommendedReading } from '@/lib/recommended';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function Resources() {
  const { can } = useSession();
  const isAdmin = can('resources');
  const { data, error, loading, reload } = useAsync(() => api.listResources(), [], ['resources']);
  const groups = new Map<string, Resource[]>();
  (data ?? []).forEach((r) => groups.set(r.category, [...(groups.get(r.category) ?? []), r]));

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ title: 'Resources' }} />
      {isAdmin ? <Button small variant="secondary" icon="add" title="Add resource" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/admin/resource')} /> : null}
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading /> : null}
      {data && !data.length && !recommendedReading.length ? <Empty icon="link-outline" title="No resources yet" /> : null}
      {[...groups.entries()].map(([cat, items], gi) => (
        <Section key={cat} title={cat} style={gi === 0 && !isAdmin ? { marginTop: 0 } : { marginTop: space.xl }}>
          <Group>
            {items.map((r, i) => (
              <ListItem
                key={r.id}
                icon="open-outline"
                title={r.title}
                subtitle={r.description}
                onPress={() => (isAdmin ? router.push({ pathname: '/admin/resource', params: { id: r.id } }) : WebBrowser.openBrowserAsync(r.url))}
                right={isAdmin ? <Button small variant="ghost" title="Open" onPress={() => WebBrowser.openBrowserAsync(r.url)} /> : undefined}
                last={i === items.length - 1}
              />
            ))}
          </Group>
        </Section>
      ))}
      {recommendedReading.length ? (
        <Section title="Free reading from other ministries" style={{ marginTop: data?.length || isAdmin ? space.xl : 0 }}>
          <Group>
            {recommendedReading.map((r, i) => (
              <ListItem
                key={r.url}
                icon="book-outline"
                title={r.title}
                subtitle={r.description}
                onPress={() => WebBrowser.openBrowserAsync(r.url)}
                last={i === recommendedReading.length - 1}
              />
            ))}
          </Group>
          <Note>These open each ministry’s own website.</Note>
        </Section>
      ) : null}
    </Screen>
  );
}
