/** Bible study: your studies, and a new one. */
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Empty, Field, Icon, Loading, Row, Screen, Section, Txt } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { timeAgo } from '@/lib/format';
import { answered, QUESTIONS, studyLabel, useStudies } from '@/lib/studies';
import { space, useTheme } from '@/lib/theme';
import { passageRef } from '@/lib/workshop/preps';

export default function Studies() {
  const { colors } = useTheme();
  const { studies, start, ready } = useStudies();
  const [passage, setPassage] = useState('');

  const begin = () => {
    const r = passageRef(passage);
    if (!r) return notify('Which passage?', 'Type a passage like “Romans 8:28”, “Psalm 23” or “John 3:1-21”.');
    setPassage('');
    start(r);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Bible study' }} />
      <Card>
        <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
          <Icon name="school-outline" size={22} color={colors.accent} />
          <View style={{ flex: 1, gap: 6 }}>
            <Txt variant="h3">Study a passage in depth</Txt>
            <Txt variant="muted">
              Read the passage with a commentary beside it, and work through questions like these: What does this teach me about God? About man? Is there a sin to forsake, a promise to believe? What does God require of me here? Clip what helps you from the commentaries, the library and the Bible.
            </Txt>
          </View>
        </Row>
      </Card>

      <Section title="Begin a study" style={{ marginTop: space.lg }}>
        <Field value={passage} onChangeText={setPassage} placeholder="A passage, e.g. Romans 8:28–30" autoCorrect={false} returnKeyType="go" onSubmitEditing={begin} />
        <Button icon="arrow-forward" title="Begin" onPress={begin} disabled={!passage.trim()} />
        <Txt variant="small" style={{ marginTop: space.sm }}>Or, while reading the Bible: tap a verse (or several), then Study, then Study in depth.</Txt>
      </Section>

      <Section title="My studies" style={{ marginTop: space.lg }}>
        {!ready ? <Loading /> : null}
        {ready && !studies.length ? <Empty icon="book-outline" title="No studies yet" message="Your studies will be kept here, on this device and in your church account." /> : null}
        {studies.map((s) => {
          const n = answered(s);
          return (
            <Card key={s.id} style={{ marginBottom: space.md }} onPress={() => router.push({ pathname: '/study/[id]', params: { id: s.id } })}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="label" color={colors.accent}>{s.passage}</Txt>
                <Txt variant="small">{timeAgo(s.updated_at)}</Txt>
              </Row>
              <Txt variant="h3" style={{ marginTop: 4 }}>{studyLabel(s)}</Txt>
              <Txt variant="small" style={{ marginTop: 4 }}>
                {n ? `${n} of ${QUESTIONS.length} questions answered` : 'Not begun'}
                {s.clips.length ? ` · ${s.clips.length} clip${s.clips.length === 1 ? '' : 's'}` : ''}
              </Txt>
            </Card>
          );
        })}
      </Section>
      <View style={styles.privacy}>
        <Icon name="lock-closed-outline" size={12} color={colors.textMuted} />
        <Txt variant="small">Only you can see your studies.</Txt>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ privacy: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: space.lg } });
