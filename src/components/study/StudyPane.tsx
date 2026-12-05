/**
 * Your side of a Bible study: the questions, your answers, and what you clipped under each.
 * On the study screen it sits beside the Bible and the commentaries; elsewhere (beside a book,
 * or over the page on a phone) it is `compact`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ClipList } from '@/components/workshop/parts';
import { Icon, Txt } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';
import { answered, QUESTIONS, studyLabel, useActiveStudy, useStudies } from '@/lib/studies';

export function StudyPane({ studyId, compact }: { studyId: string; compact?: boolean }) {
  const { colors } = useTheme();
  const { byId, update } = useStudies();
  const s = byId[studyId];
  const [active, setActive] = useActiveStudy();
  const [answers, setAnswers] = useState<Record<string, string>>(s?.answers ?? {});
  const [hints, setHints] = useState(!compact);
  const pending = useRef<Record<string, string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const changed = pending.current;
    pending.current = null;
    if (changed) update(studyId, (x) => ({ ...x, answers: { ...x.answers, ...changed } }));
  }, [studyId, update]);
  // Save on leaving.
  useEffect(() => flush, [flush]);

  // Answers typed somewhere else (the same study open beside a book) come in when not typing here.
  const saved = s?.answers;
  useEffect(() => {
    if (saved && !pending.current) setAnswers(saved);
  }, [saved]);

  if (!s || s.deleted) return <Txt variant="small">This study was deleted.</Txt>;

  const edit = (q: string, v: string) => {
    setAnswers((cur) => ({ ...cur, [q]: v }));
    pending.current = { ...(pending.current ?? {}), [q]: v };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  // Clips go under the question you're writing in.
  const focus = (q: string) => setActive({ studyId, q, label: studyLabel(s) });
  const clipsHere = active?.studyId === studyId ? active.q : null;
  const done = answered(s);

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Txt variant="small" style={{ flex: 1 }}>
          {done ? `${done} of ${QUESTIONS.length} answered.` : 'Answer as many as you like, in any order.'} Saved as you type.
        </Txt>
        <Pressable onPress={() => setHints((h) => !h)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name={hints ? 'eye-off-outline' : 'bulb-outline'} size={14} color={colors.primary} />
          <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>{hints ? 'Hide help' : 'Show help'}</Txt>
        </Pressable>
      </View>

      {QUESTIONS.map((q) => {
        const clips = s.clips.filter((c) => c.q === q.id);
        const here = clipsHere === q.id;
        return (
          <View key={q.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Txt variant="h3" style={{ flex: 1, fontSize: 16 }}>{q.title}</Txt>
              {here ? (
                <View style={[styles.here, { borderColor: colors.accent }]}>
                  <Icon name="document-attach-outline" size={12} color={colors.accent} />
                  <Txt variant="small" color={colors.accent} style={{ fontSize: 11, fontWeight: '700' }}>Clips go here</Txt>
                </View>
              ) : null}
            </View>
            {hints ? <Txt variant="small">{q.hint}</Txt> : null}
            <TextInput
              value={answers[q.id] ?? ''}
              onChangeText={(v) => edit(q.id, v)}
              onFocus={() => focus(q.id)}
              onBlur={flush}
              multiline
              placeholder={hints ? undefined : q.hint}
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, backgroundColor: compact ? colors.background : colors.card, borderColor: here ? colors.accent : colors.border }]}
              accessibilityLabel={q.title}
            />
            {clips.length ? <ClipList clips={clips} onRemove={(cid) => update(studyId, (x) => ({ ...x, clips: x.clips.filter((c) => c.id !== cid) }))} /> : null}
          </View>
        );
      })}

      {!s.clips.length ? (
        <Txt variant="small">
          {Platform.OS === 'web'
            ? 'To clip from the Bible, a commentary or a book: highlight the words and click the Clip button that appears. Clips go under the question you were last writing in.'
            : 'To clip from the Bible, a commentary or a book: highlight the words, choose Copy, then tap the Clip button that appears. Clips go under the question you were last writing in.'}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16, lineHeight: 22, minHeight: 88, textAlignVertical: 'top' },
  here: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 },
});
