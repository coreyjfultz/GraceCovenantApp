import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PastorOnly, STATUS_ICONS, useStatusColor } from '@/components/workshop/parts';
import { Button, Card, Empty, Field, Group, Icon, ListItem, Loading, Note, Row, Screen, Section, ToggleRow, Txt } from '@/components/ui';
import { formatReference } from '@/lib/bible/books';
import { confirm, notify } from '@/lib/dialogs';
import { formatDate, parseLocalDate } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { sendOutline } from '@/lib/workshop/send';
import { hasWork, nextStep, passageRef, progress, STATUS_LABELS, stepWork, usePrepSync, usePreps } from '@/lib/workshop/preps';
import { PHASES, STEPS, WHEN_TIME_COLLAPSES } from '@/lib/workshop/workbook';

export default function PrepOverview() {
  return (
    <Screen>
      <PastorOnly>
        <Overview />
      </PastorOnly>
    </Screen>
  );
}

function Overview() {
  usePrepSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, update, remove, ready } = usePreps();
  const { colors } = useTheme();
  const color = useStatusColor();
  const [editing, setEditing] = useState(false);
  const p = byId[id];
  const [draft, setDraft] = useState({ title: '', passage: '', unit: '', preach_on: '' });

  if (!ready) return <Loading />;
  if (!p || p.deleted) return <Empty icon="document-outline" title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;

  const pr = progress(p);
  const next = nextStep(p);
  const complete = async () => {
    await update(p.id, (x) => ({ ...x, completed_at: new Date().toISOString() }));
    notify('Completed', 'This preparation now sits under Completed in the Workshop. Reopen it any time.');
  };
  const startEdit = () => {
    setDraft({ title: p.title, passage: p.passage, unit: p.unit, preach_on: p.preach_on ?? '' });
    setEditing(true);
  };
  const saveEdit = async () => {
    const r = passageRef(draft.passage);
    if (!r) return notify('Which passage?', 'Enter the text, e.g. “Romans 8:28”.');
    const u = draft.unit.trim() ? passageRef(draft.unit) : null;
    if (draft.preach_on.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(draft.preach_on.trim())) return notify('Date', 'Use the form 2026-12-13, or leave it empty.');
    // A new text means Claude's study of the old one no longer applies.
    const passage = formatReference(r);
    await update(p.id, (x) => ({ ...x, title: draft.title.trim(), passage, unit: u ? formatReference(u) : '', preach_on: draft.preach_on.trim() || null, insights: passage === x.passage ? x.insights : null }));
    setEditing(false);
  };

  return (
    <>
      <Stack.Screen options={{ title: p.title || p.passage }} />
      <Card>
        <Txt variant="label" color={colors.accent}>Sermon preparation</Txt>
        <Txt variant="title">{p.title || p.passage}</Txt>
        <Txt variant="muted">
          {[p.title ? p.passage : '', p.unit ? `unit ${p.unit}` : '', p.preach_on ? `to be preached ${formatDate(parseLocalDate(p.preach_on), { weekday: true, year: true })}` : ''].filter(Boolean).join(' · ')}
        </Txt>
        {p.completed_at ? (
          <Row style={{ marginTop: 6 }}>
            <Icon name="checkmark-circle" size={18} color={colors.success} />
            <Txt variant="small" color={colors.text} style={{ flex: 1 }}>Completed {formatDate(new Date(p.completed_at), { year: true })}. It is kept under Completed in the Workshop.</Txt>
          </Row>
        ) : (
          <Txt variant="small" style={{ marginTop: 6 }}>{pr.done} of {pr.total} steps finished{next ? `. Next: Step ${next.n}, ${next.title}.` : '. Ready to compile. When it has been preached, Mark complete puts it under Completed.'}</Txt>
        )}
        <Row wrap style={{ marginTop: space.md }}>
          {p.completed_at ? (
            <Button small variant="secondary" icon="refresh-outline" title="Reopen" onPress={() => update(p.id, (x) => ({ ...x, completed_at: null }))} />
          ) : (
            <Button small variant={next ? 'secondary' : 'primary'} icon="checkmark-done-outline" title="Mark complete" onPress={complete} />
          )}
          {next && !p.completed_at ? <Button small icon="arrow-forward" title={`Step ${next.n}`} onPress={() => router.push({ pathname: '/workshop/[id]/[step]', params: { id: p.id, step: String(next.n) } })} /> : null}
          <Button small variant={next ? 'secondary' : 'primary'} icon="create-outline" title={p.manuscript ? 'Manuscript' : 'Write the sermon'} onPress={() => router.push({ pathname: '/workshop/[id]/manuscript', params: { id: p.id } })} />
          <Button small variant="secondary" icon="search-outline" title="Study the passage" onPress={() => router.push({ pathname: '/workshop/[id]/study', params: { id: p.id } })} />
          <Button small variant="secondary" icon="print-outline" title="Compile" onPress={() => router.push({ pathname: '/workshop/[id]/compile', params: { id: p.id } })} />
          <Button small variant="secondary" icon="megaphone-outline" title="Send outline to members" onPress={() => sendOutline(p)} />
          {!editing ? <Button small variant="ghost" icon="create-outline" title="Edit details" onPress={startEdit} /> : null}
        </Row>
      </Card>

      {editing ? (
        <Card style={{ marginTop: space.md }}>
          <Field label="Text" value={draft.passage} onChangeText={(v) => setDraft((d) => ({ ...d, passage: v }))} />
          <Field label="Preaching unit" value={draft.unit} onChangeText={(v) => setDraft((d) => ({ ...d, unit: v }))} placeholder="Romans 8:14–39" />
          <Field label="Working title" value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
          <Field label="To be preached on" value={draft.preach_on} onChangeText={(v) => setDraft((d) => ({ ...d, preach_on: v }))} placeholder="YYYY-MM-DD" />
          <Row>
            <Button title="Save" onPress={saveEdit} />
            <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
          </Row>
        </Card>
      ) : null}

      <Section title="Pace">
        <Group>
          <ToggleRow
            label="Quick mode"
            hint="Show only the steps the workbook says never to skip. The rest stay here, one tap away."
            value={p.quick}
            onChange={(v) => update(p.id, (x) => ({ ...x, quick: v }))}
            last
          />
        </Group>
        {p.quick ? <Note icon="time-outline">{WHEN_TIME_COLLAPSES}</Note> : null}
      </Section>

      {PHASES.map((ph) => {
        const steps = STEPS.filter((s) => s.phase === ph.id && (!p.quick || s.quick || hasWork(stepWork(p, s.n))));
        if (!steps.length) return null;
        return (
          <Section key={ph.id} title={`${ph.title}`}>
            <Txt variant="small" style={{ marginBottom: space.sm, marginLeft: 4 }}>{ph.steps}</Txt>
            <Group>
              {steps.map((s, i) => {
                const w = stepWork(p, s.n);
                const extras = [w.clips.length ? `${w.clips.length} clip${w.clips.length === 1 ? '' : 's'}` : '', w.photos.length ? `${w.photos.length} photo${w.photos.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
                return (
                  <ListItem
                    key={s.n}
                    title={`${s.n}. ${s.title}`}
                    subtitle={[STATUS_LABELS[w.status], extras, s.quick ? 'never skip' : ''].filter(Boolean).join(' · ')}
                    right={<Icon name={STATUS_ICONS[w.status]} size={20} color={color(w.status)} />}
                    onPress={() => router.push({ pathname: '/workshop/[id]/[step]', params: { id: p.id, step: String(s.n) } })}
                    last={i === steps.length - 1}
                  />
                );
              })}
            </Group>
          </Section>
        );
      })}

      <View style={{ marginTop: space.xxl, alignItems: 'center' }}>
        <Button
          variant="ghost"
          icon="trash-outline"
          title="Delete this preparation"
          onPress={async () => {
            if (!(await confirm('Delete this preparation?', 'Its notes, clips and photos will be removed from all your devices.', 'Delete', true))) return;
            await remove(p.id);
            router.replace('/workshop');
          }}
        />
      </View>
    </>
  );
}
