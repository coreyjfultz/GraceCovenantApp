import { View } from 'react-native';

import type { ContentSource } from '../../content/registry';
import { downloadProgress, isRemote, useDownloads } from '@/lib/remote';
import { formatMB } from '@/lib/sermons/downloads';
import { space } from '@/lib/theme';

import { Button, Empty, Loading, Txt } from './ui';

/**
 * Shown while a book or commentary that isn't built into the app is being fetched (with its
 * progress), or when fetching it failed (offline) — with a way to try again.
 */
export function RemoteGate({ src, error, onRetry, what = 'book' }: { src: ContentSource | null; error: string | null; onRetry: () => void; what?: string }) {
  useDownloads();
  const progress = isRemote(src) ? downloadProgress(src) : null;
  const size = isRemote(src) ? formatMB(src.bytes) : '';
  if (error)
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: space.xl }}>
        <Empty
          icon="cloud-offline-outline"
          title={`Couldn’t download this ${what}`}
          message={`${error}${size ? ` (${size})` : ''}`}
        />
        <Button title="Try again" icon="refresh" style={{ alignSelf: 'center', marginTop: space.md }} onPress={onRetry} />
      </View>
    );
  if (progress != null)
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl }}>
        <Loading />
        <Txt variant="muted" style={{ marginTop: space.md, textAlign: 'center' }}>
          Downloading this {what}{size ? ` (${size})` : ''}… {Math.round(progress * 100)}%{'\n'}It will stay on your phone for reading offline.
        </Txt>
      </View>
    );
  return <Loading />;
}
