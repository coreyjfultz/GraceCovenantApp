import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { FinanceScreen, Stepper } from '@/components/finance/parts';
import { Button, Card, Chip, ErrorNote, Field, IconButton, Loading, Note, Row, Section, Segmented, Txt } from '@/components/ui';
import { attempt, confirm } from '@/lib/dialogs';
import { addUp, finance, fullName, offered, parseAmount, subsOf, usd, usePlan, type Budget, type Category, type Kind, type Per, type Plan } from '@/lib/finance';
import { radius, space, useTheme } from '@/lib/theme';
import { invalidate } from '@/lib/useAsync';

export default function SetBudget() {
  const [year, setYear] = useState(new Date().getFullYear());
  return (
    <FinanceScreen>
      <Stack.Screen options={{ title: 'Set the budget' }} />
      <Load key={year} year={year} setYear={setYear} />
    </FinanceScreen>
  );
}

function Load({ year, setYear }: { year: number; setYear: (y: number) => void }) {
  const plan = usePlan(year);
  return (
    <>
      <Stepper label={String(year)} onStep={(n) => setYear(year + n)} canNext={year <= new Date().getFullYear()} />
      {plan.error ? <ErrorNote message={plan.error} onRetry={plan.reload} /> : null}
      {plan.data ? <Edit year={year} plan={plan.data} /> : plan.loading ? <Loading /> : null}
    </>
  );
}

type Draft = Record<string, { amount: string; per: Per }>;
const show = (n: number) => (n % 1 ? n.toFixed(2) : String(n));

function Edit({ year, plan }: { year: number; plan: Plan }) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [dividing, setDividing] = useState<string | null>(null);
  const saved = (c: Category): Budget | undefined => plan.budgets.find((b) => b.category_id === c.id);
  const row = (c: Category) => draft[c.id] ?? { amount: saved(c) ? show(saved(c)!.amount) : '', per: saved(c)?.per ?? 'month' };
  const set = (c: Category, patch: Partial<Draft[string]>) => setDraft((d) => ({ ...d, [c.id]: { ...(d[c.id] ?? row(c)), ...patch } }));
  const value = (c: Category) => (row(c).amount.trim() ? parseAmount(row(c).amount) : null);
  const bad = (c: Category) => !!row(c).amount.trim() && (value(c) === null || value(c)! < 0);
  const changed = plan.categories.filter((c) => draft[c.id] && (value(c) !== (saved(c)?.amount ?? null) || (value(c) !== null && row(c).per !== saved(c)?.per)));
  const live = { expense: offered(plan.categories, 'expense'), income: offered(plan.categories, 'income') };
  const own = (c: Category) => (value(c) === null || bad(c) ? undefined : { amount: value(c)!, per: row(c).per });
  /** What its subcategories add up to, as typed so far. */
  const parts = (c: Category) => addUp(subsOf(c, live[c.kind]).flatMap((s) => own(s) ?? []));
  const inYear = (b?: { amount: number; per: Per }) => (b ? b.amount * (b.per === 'month' ? 12 : 1) : 0);
  // A category's own amount covers its subcategories.
  const yearly = (kind: Kind) => live[kind].filter((c) => !c.parent_id).reduce((n, c) => n + inYear(own(c) ?? parts(c)), 0);
  const words = (b: { amount: number; per: Per }) => `${usd(b.amount, b.amount % 1 !== 0)} a ${b.per}`;
  const nextSort = (kind: Kind, parent_id: string | null) => Math.max(0, ...plan.categories.filter((c) => c.kind === kind && c.parent_id === parent_id).map((c) => c.sort)) + 1;

  const save = async () => {
    setBusy(true);
    const ok = await attempt(() => Promise.all(changed.map((c) => finance.setBudget(c.id, year, value(c), row(c).per))).then(() => true));
    setBusy(false);
    if (ok) setDraft({});
    invalidate('finance');
  };
  const change = async (fn: () => Promise<void>) => {
    await attempt(fn);
    invalidate('finance');
  };

  return (
    <>
      {!plan.budgets.length ? (
        <Card style={{ marginTop: space.md }}>
          <Txt variant="small">Nothing is set for {year} yet. Put in the amounts below, or start from the year before.</Txt>
          <Button small variant="secondary" icon="copy-outline" title={`Start from ${year - 1}`} style={{ alignSelf: 'flex-start', marginTop: space.sm }} onPress={() => change(() => finance.copyBudget(year - 1, year))} />
        </Card>
      ) : null}
      {(['expense', 'income'] as const).map((kind) => (
        <Section key={kind} title={kind === 'expense' ? 'Spending' : 'Expected income'} action={<Txt variant="small">{usd(yearly(kind), false)} for the year</Txt>}>
          {live[kind].map((c, i) => {
            const subs = subsOf(c, live[kind]);
            const total = parts(c);
            // After the last of a category's subcategories.
            const up = c.parent_id ?? c.id;
            const ends = live[kind][i + 1]?.parent_id !== up;
            return (
              <View key={c.id}>
                <View style={[styles.row, c.parent_id ? styles.inside : null, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  {renaming?.id === c.id ? (
                    <View style={{ flex: 1, minWidth: 220, gap: space.sm }}>
                      <Row>
                        <TextInput accessibilityLabel="Name" autoFocus value={renaming.name} onChangeText={(name) => setRenaming({ id: c.id, name })} maxLength={80} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.border }]} />
                        <IconButton name="checkmark" label="Save the name" onPress={() => { const name = renaming.name.trim(); setRenaming(null); if (name && name !== c.name) change(() => finance.saveCategory({ id: c.id, name, kind })); }} />
                        <IconButton
                          name="archive-outline"
                          label={`Put ${c.name} away`}
                          onPress={async () => {
                            setRenaming(null);
                            if (await confirm(`Put ${c.name} away?`, `${subs.length ? 'It and its subcategories are' : 'It’s'} no longer offered for new transactions. What is already in ${subs.length ? 'them' : 'it'} stays and still counts.`, 'Put away')) change(() => finance.saveCategory({ id: c.id, name: c.name, kind, archived: true }));
                          }}
                        />
                      </Row>
                      {!plan.categories.some((x) => x.parent_id === c.id) ? (
                        <>
                          <Txt variant="small">Part of</Txt>
                          <Row wrap>
                            {[null, ...live[kind].filter((x) => !x.parent_id && x.id !== c.id)].map((x) => (
                              <Chip
                                key={x?.id ?? 'none'}
                                label={x?.name ?? 'None: on its own'}
                                selected={c.parent_id === (x?.id ?? null)}
                                onPress={() => { setRenaming(null); if (c.parent_id !== (x?.id ?? null)) change(() => finance.saveCategory({ id: c.id, name: c.name, kind, parent_id: x?.id ?? null })); }}
                              />
                            ))}
                          </Row>
                        </>
                      ) : null}
                    </View>
                  ) : (
                    <View style={{ flex: 1, minWidth: 150 }}>
                      <Row gap={2}>
                        <Txt variant={c.parent_id ? 'body' : 'h3'} style={{ flexShrink: 1 }}>{c.name}</Txt>
                        <IconButton name="create-outline" size={16} color={colors.textMuted} label={`Rename ${c.name}, or put it away`} onPress={() => setRenaming({ id: c.id, name: c.name })} />
                      </Row>
                      {total && own(c) ? <Txt variant="small" color={inYear(total) > inYear(own(c)) + 0.004 ? colors.danger : undefined}>Its subcategories add up to {words(total)}{inYear(total) > inYear(own(c)) + 0.004 ? ', more than this' : ''}</Txt>
                        : total ? <Txt variant="small">{words(total)}, from its subcategories</Txt> : null}
                      {!c.parent_id ? (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Add a subcategory to ${c.name}`} hitSlop={6} onPress={() => setDividing(c.id)} style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
                          <Txt variant="small" color={colors.primary} style={{ fontWeight: '600' }}>+ Subcategory</Txt>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                  <Row>
                    <TextInput
                      accessibilityLabel={`Amount for ${c.name}`}
                      value={row(c).amount}
                      onChangeText={(amount) => set(c, { amount })}
                      placeholder={total ? 'Added up' : '$'}
                      placeholderTextColor={colors.textMuted}
                      keyboardType="decimal-pad"
                      style={[styles.input, { width: 96, textAlign: 'right', color: colors.text, borderColor: bad(c) ? colors.danger : colors.border }]}
                    />
                    <Segmented<Per> value={row(c).per} onChange={(per) => set(c, { per })} options={[{ value: 'month', label: 'a month' }, { value: 'year', label: 'a year' }]} style={{ width: 156 }} />
                  </Row>
                </View>
                {ends && dividing === up ? <AddCategory key={up} kind={kind} sort={nextSort(kind, up)} up={live[kind].find((x) => x.id === up)} onClose={() => setDividing(null)} /> : null}
              </View>
            );
          })}
          <AddCategory kind={kind} sort={nextSort(kind, null)} />
        </Section>
      ))}
      <Card style={{ marginTop: space.xl }}>
        <Txt variant="h3">For {year}: {usd(yearly('income'), false)} in, {usd(yearly('expense'), false)} out</Txt>
        <Txt variant="small" style={{ marginBottom: space.sm }}>{yearly('income') >= yearly('expense') ? `${usd(yearly('income') - yearly('expense'), false)} left over` : `${usd(yearly('expense') - yearly('income'), false)} more out than in`}</Txt>
        <Button title={changed.length ? 'Save the budget' : 'Saved'} icon="checkmark" disabled={!changed.length || plan.categories.some(bad)} loading={busy} onPress={save} />
      </Card>
      <Note>Leave an amount empty for no budget. “A year” suits things that come once or unevenly, such as insurance. A category with subcategories can have its own amount for all of them together, or be left empty to use what they add up to.</Note>
      {plan.categories.some((c) => c.archived) ? (
        <Section title="Put away">
          <Row wrap>{plan.categories.filter((c) => c.archived).map((c) => <Chip key={c.id} label={`${fullName(c, plan.categories)}: bring back`} icon="arrow-undo-outline" onPress={() => change(() => finance.saveCategory({ id: c.id, name: c.name, kind: c.kind, archived: false }))} />)}</Row>
        </Section>
      ) : null}
    </>
  );
}

/** up: the category it will be a subcategory of. That one stays open, to add several. */
function AddCategory({ kind, sort, up, onClose }: { kind: Kind; sort: number; up?: Category; onClose?: () => void }) {
  const [open, setOpen] = useState(!!up);
  const [name, setName] = useState('');
  if (!open) return <Button small variant="ghost" icon="add" title="Add a category" style={{ alignSelf: 'flex-start' }} onPress={() => setOpen(true)} />;
  const add = async () => {
    if (!name.trim()) return;
    if (!(await attempt(() => finance.saveCategory({ name, kind, sort, ...(up ? { parent_id: up.id } : {}) }).then(() => true)))) return;
    setName('');
    if (!up) setOpen(false);
    invalidate('finance');
  };
  return (
    <Card style={up ? styles.inside : undefined}>
      <Field label={up ? `New subcategory of ${up.name}` : 'New category'} value={name} onChangeText={setName} placeholder={up?.name === 'Utilities' ? 'Electric' : undefined} autoFocus maxLength={80} onSubmitEditing={add} />
      <Row>
        <Button small title="Add" disabled={!name.trim()} onPress={add} />
        <Button small variant="ghost" title={up ? 'Done' : 'Cancel'} onPress={() => { setOpen(false); onClose?.(); }} />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: space.md, marginBottom: 6 },
  inside: { marginLeft: space.xl, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16 },
});
