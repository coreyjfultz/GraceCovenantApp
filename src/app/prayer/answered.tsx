import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Screen, Txt } from '@/components/ui';
import { api } from '@/lib/data';
import { attempt } from '@/lib/dialogs';
import { space } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function MarkAnswered() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [note, setNote] = useState('');
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Answered Prayer', presentation: 'modal' }} />
      <Txt variant="muted" style={{ marginBottom: space.lg }}>Praise God! Share how the Lord answered, to encourage the church (optional).</Txt>
      <Field label="Praise report" value={note} onChangeText={setNote} multiline />
      <Button
        title="Mark as answered"
        icon="sparkles"
        onPress={async () => {
          await attempt(() => api.markAnswered(id, note.trim() || undefined));
          invalidate('prayer');
          router.back();
        }}
      />
    </Screen>
  );
}
