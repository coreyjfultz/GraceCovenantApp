import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { Button, Card, Group, ListItem, Note, Screen, Section, Txt } from '@/components/ui';
import { church } from '@/church.config';
import { space, useTheme } from '@/lib/theme';

export default function Giving() {
  const { colors } = useTheme();
  const g = church.giving;
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Giving' }} />
      <Card accent>
        <Txt variant="title" color={colors.primaryText}>Give to {church.shortName}</Txt>
        <Txt variant="body" color={colors.primaryText} style={{ marginTop: space.sm, opacity: 0.9 }}>{g.note}</Txt>
      </Card>

      <Section title="Give online">
        {g.url ? (
          <>
            <Button title="Give securely online" icon="lock-closed-outline" onPress={() => WebBrowser.openBrowserAsync(g.url)} />
            <Txt variant="small" style={{ marginTop: space.sm, textAlign: 'center' }}>Opens our secure giving page in your browser.</Txt>
          </>
        ) : (
          <Note>Online giving will appear here once the church’s giving page is set up (add its link in church.config.ts).</Note>
        )}
      </Section>

      <Section title="Other ways to give">
        <Group>
          <ListItem icon="business-outline" title="In person" subtitle="Place your gift in the offering during worship" />
          <ListItem icon="mail-outline" title="By mail" subtitle={`Checks payable to “${g.checksPayableTo}”\n${g.mailingAddress}`} last />
        </Group>
      </Section>

      <Txt variant="muted" style={{ marginTop: space.xl, textAlign: 'center', fontStyle: 'italic' }}>
        “Every man according as he purposeth in his heart, so let him give; not grudgingly, or of necessity: for God loveth a cheerful giver.” — 2 Corinthians 9:7
      </Txt>
    </Screen>
  );
}
