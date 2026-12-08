/**
 * Printing the manuscript: half sheets (two pages to a landscape sheet, cut down the middle,
 * numbered at the bottom right) or full pages; as a PDF; or as a Word file to finish in Word.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import ManuscriptPages from '@/components/workshop/ManuscriptPages';
import { PastorOnly } from '@/components/workshop/parts';
import { Button, Empty, IconButton, Loading, Row, Segmented, Txt } from '@/components/ui';
import { notify } from '@/lib/dialogs';
import { useStoredState } from '@/lib/storage';
import { space, useTheme } from '@/lib/theme';
import { printManuscript, saveWordFile, shareManuscriptPdf } from '@/lib/workshop/exportManuscript';
import type { PageLayout } from '@/lib/workshop/manuscript';
import { seedManuscript } from '@/lib/workshop/manuscriptSeed';
import { SHEETS } from '@/lib/workshop/paginate';
import { usePrepSync, usePreps } from '@/lib/workshop/preps';

const web = Platform.OS === 'web';

export default function PrintScreen() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PastorOnly>
        <PrintView />
      </PastorOnly>
    </View>
  );
}

function PrintView() {
  usePrepSync();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { byId, ready } = usePreps();
  const { colors } = useTheme();
  const [layout, setLayout] = useStoredState<PageLayout>('manuscript-layout', 'half');
  const [sizes, setSizes] = useStoredState<Partial<Record<PageLayout, number>>>('manuscript-print-pt', {});
  const [paged, setPaged] = useState<{ doc: string; pages: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const p = byId[id];

  if (!ready) return <Loading />;
  if (!p || p.deleted) return <Empty icon="document-outline" title="Preparation not found" action={<Button title="All preparations" onPress={() => router.replace('/workshop')} />} />;
  const html = p.manuscript || seedManuscript(p);
  const pt = sizes[layout] ?? SHEETS[layout].points;
  const setPt = (v: number) => setSizes({ ...sizes, [layout]: Math.max(9, Math.min(18, v)) });
  const sheets = paged ? Math.ceil(paged.pages / SHEETS[layout].perSheet) : 0;

  const run = async (f: () => Promise<unknown> | unknown) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      notify('Couldn’t do that', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Print the manuscript' }} />
      <View style={{ padding: space.md, gap: space.sm, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
        <Segmented
          value={layout}
          onChange={(v) => {
            setPaged(null);
            setLayout(v);
          }}
          options={[{ value: 'half', label: 'Half sheets (cut in two)' }, { value: 'full', label: 'Full pages' }]}
        />
        <Row wrap style={{ alignItems: 'center' }}>
          <Txt variant="small">Text size</Txt>
          <IconButton name="remove-circle-outline" label="Smaller text" color={colors.primary} onPress={() => setPt(pt - 1)} />
          <Txt style={{ fontWeight: '700', minWidth: 36, textAlign: 'center' }}>{pt} pt</Txt>
          <IconButton name="add-circle-outline" label="Larger text" color={colors.primary} onPress={() => setPt(pt + 1)} />
          <Txt variant="small" style={{ flex: 1, minWidth: 160 }}>
            {paged ? `${paged.pages} page${paged.pages === 1 ? '' : 's'}${layout === 'half' ? ` on ${sheets} sheet${sheets === 1 ? '' : 's'}` : ''}` : 'Laying out…'}
          </Txt>
        </Row>
        <Row wrap>
          <Button small icon="print-outline" title="Print" disabled={!paged || busy} onPress={() => paged && run(() => printManuscript(p, paged.doc, layout))} />
          {!web ? <Button small variant="secondary" icon="share-outline" title="Save as PDF" disabled={!paged || busy} onPress={() => paged && run(() => shareManuscriptPdf(p, paged.doc, layout))} /> : null}
          <Button small variant="secondary" icon="document-text-outline" title="Word file" disabled={busy} onPress={() => run(() => saveWordFile(p, layout, html))} />
        </Row>
        <Txt variant="small">
          {layout === 'half'
            ? 'Two pages side by side on landscape letter paper, numbered at the bottom right of each half. Print, cut down the middle, and the halves stack in order. The Word file is set up the same way (Layout → Margins → 2 pages per sheet).'
            : 'One page to a sheet, numbered at the bottom right.'}
          {web ? ' To save a PDF, choose “Save as PDF” as the printer.' : ''}
        </Txt>
      </View>
      <View style={{ flex: 1, backgroundColor: colors.cardAlt }}>
        <ManuscriptPages
          key={`${layout}:${pt}`}
          html={html}
          layout={layout}
          fontPt={pt}
          title={p.title || p.passage}
          onPaged={(doc, pages) => setPaged({ doc, pages })}
          dom={{ style: { flex: 1 }, containerStyle: { flex: 1 } }}
        />
      </View>
    </>
  );
}
