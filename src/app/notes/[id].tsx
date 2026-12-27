import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { NotePhotos } from '@/components/NotePhotos';
import { OutlineView, PassageChips } from '@/components/Outline';
import { Button, Card, Field, Icon, IconButton, Loading, Note as Hint, Row, Screen, Section, Txt } from '@/components/ui';
import { formatReference, parseReference, type BibleRef } from '@/lib/bible/books';
import { findReferences, refKey } from '@/lib/bible/refs';
import { api } from '@/lib/data';
import { confirm, notify } from '@/lib/dialogs';
import { formatLongDate, parseLocalDate, timeAgo } from '@/lib/format';
import { blankNote, describeLocation, hasContent, locationHref, sermonPassage, useNotes, type Note, type NoteLocation } from '@/lib/notes';
import type { NotePhoto } from '@/lib/notePhotos';
import { parseOutline } from '@/lib/outline';
import { useSession } from '@/lib/session';
import { fonts, radius, space, useTheme } from '@/lib/theme';
import { useAsync } from '@/lib/useAsync';

export default function NoteScreen() {
  const params = useLocalSearchParams<{ id: string; sermon?: string; ref?: string; location?: string }>();
  const { byId, ready, save, saved, remove, notes, uid } = useNotes();
  const { loading: signingIn } = useSession();
  const { colors } = useTheme();

  // A sermon has one notes page per person: reopen it if it exists.
  const existing = params.id && params.id !== 'new' ? byId[params.id] : params.sermon ? notes.find((n) => n.sermon_id === params.sermon) : undefined;
  const [draft, setDraft] = useState<Note | null>(null);
  useEffect(() => {
    // (after a reload, wait to know whose notes these are, or a saved note looks like a blank one)
    if (!ready || signingIn || draft) return;
    if (existing) setDraft(existing);
    else {
      let refs: BibleRef[] = [];
      let location: NoteLocation | null = null;
      try {
        if (params.ref) refs = [JSON.parse(params.ref)];
        if (params.location) location = JSON.parse(params.location);
      } catch {}
      const title = location
        ? location.type === 'book' ? location.bookTitle : location.type === 'commentary' ? `${location.author} on ${location.ref}` : location.title
        : refs[0] ? formatReference(refs[0]) : '';
      setDraft(blankNote({ sermon_id: params.sermon ?? null, refs, location, title }));
    }
  }, [ready, signingIn, existing, draft, params.ref, params.sermon, params.location]);

  const sermonId = draft?.sermon_id ?? null;
  const sermon = useAsync(() => (sermonId ? api.getSermon(sermonId) : Promise.resolve(null)), [sermonId], ['sermons']);
  const main = sermonPassage(sermon.data);
  const outline = useMemo(() => parseOutline(sermon.data?.outline, main), [sermon.data, main]);

  // Autosave shortly after typing stops, and when leaving the screen.
  const [status, setStatus] = useState<'idle' | 'pending' | 'saved'>('idle');
  const pending = useRef<Note | null>(null);
  const latest = useRef<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sermonRef = useRef(sermon.data);
  useEffect(() => {
    sermonRef.current = sermon.data;
  }, [sermon.data]);
  const mounted = useRef(true);
  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    const n = pending.current;
    pending.current = null;
    if (!n || (!hasContent(n) && !n.photos)) return;
    await save(n, sermonRef.current);
    setStatus('saved');
    if (mounted.current && params.id === 'new') router.setParams({ id: n.id, sermon: undefined, ref: undefined, location: undefined });
  };
  useEffect(
    () => () => {
      mounted.current = false;
      void flush();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const update = (patch: Partial<Note>) => {
    if (!draft) return;
    // (from the newest draft: a picture can take a moment to add, while the person goes on writing)
    const n = { ...(latest.current ?? draft), ...patch };
    latest.current = n;
    setDraft(n);
    pending.current = n;
    setStatus('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  const [addRef, setAddRef] = useState('');
  if (!draft || (sermonId && sermon.loading && !sermon.data)) return <Loading />;

  const detected = findReferences(draft.body, main).filter((r) => !draft.refs.some((x) => refKey(x) === refKey(r)));
  const isSermon = !!sermonId;
  const shareText = () => {
    const parts: string[] = [];
    if (sermon.data) parts.push(`${sermon.data.title} — ${sermon.data.preacher}${sermon.data.scripture ? ` (${sermon.data.scripture})` : ''}`);
    else if (draft.title) parts.push(draft.title);
    if (draft.location) parts.push(`“${draft.location.quote}”\n— ${draft.location.type === 'book' ? `${draft.location.author}, ${draft.location.bookTitle}` : draft.location.type === 'commentary' ? `${draft.location.author} on ${draft.location.ref}` : `${draft.location.author}, ${draft.location.title}`}`);
    outline.sections.forEach((s, i) => {
      const n = draft.point_notes[String(i)]?.trim();
      if (isSermon) parts.push(`${s.marker} ${s.heading}${n ? `\n   ${n}` : ''}`);
    });
    if (draft.body.trim()) parts.push(draft.body.trim());
    return parts.join('\n\n');
  };

  // Saved at once, so a picture is never kept without the note it belongs to.
  const setPhotos = (next: (list: NotePhoto[]) => NotePhoto[]) => {
    update({ photos: next(latest.current?.photos ?? draft.photos ?? []) });
    void flush();
  };
  // The words read from a picture go under what is already written.
  const addText = async (text: string, photoId: string) => {
    const add = (n: Note): Note => ({
      ...n,
      body: [n.body.trimEnd(), text].filter(Boolean).join('\n\n'),
      photos: n.photos?.map((p) => (p.id === photoId ? { ...p, read_at: new Date().toISOString() } : p)),
    });
    if (mounted.current) {
      const { body, photos } = add(latest.current ?? draft);
      update({ body, photos });
      return flush();
    }
    // The person went elsewhere meanwhile: add to the note as it is now, unless it was deleted.
    const now = await saved(draft.id);
    if (now && !now.deleted) await save(add(now), sermonRef.current);
  };
  const about = () => {
    const s = sermon.data;
    if (s) return [`Sermon: ${s.title}, ${s.preacher}`, s.scripture ? `Text: ${s.scripture}` : '', s.outline ?? ''].filter(Boolean).join('\n');
    return [draft.title, draft.refs.map(formatReference).join('; '), draft.location ? describeLocation(draft.location).sub : ''].filter(Boolean).join('\n');
  };
  const pictures = <NotePhotos uid={uid} sermon={isSermon} photos={draft.photos ?? []} onChange={setPhotos} onText={addText} about={about} />;

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: isSermon ? 'Sermon Notes' : 'Note',
          headerRight: () => (
            <Row gap={0}>
              <IconButton name="share-outline" label="Share note" color={colors.primary} onPress={() => Share.share({ message: shareText() }).catch(() => {})} />
              {hasContent(draft) ? (
                <IconButton
                  name="trash-outline"
                  label="Delete note"
                  color={colors.primary}
                  onPress={async () => {
                    if (await confirm('Delete this note?', '', 'Delete', true)) {
                      pending.current = null;
                      await remove(draft.id);
                      router.back();
                    }
                  }}
                />
              ) : null}
            </Row>
          ),
        }}
      />

      {isSermon && sermon.data ? (
        <Card style={{ marginBottom: space.lg }} onPress={() => router.push({ pathname: '/sermons/[id]', params: { id: sermon.data!.id } })}>
          <Txt variant="label">{sermon.data.series ?? 'Sermon'}</Txt>
          <Txt variant="title" style={{ marginTop: 2 }}>{sermon.data.title}</Txt>
          <Txt variant="small">{sermon.data.preacher} · {formatLongDate(parseLocalDate(sermon.data.preached_on))}</Txt>
          {main ? <PassageChips refs={findReferences(sermon.data.scripture ?? '')} /> : null}
        </Card>
      ) : isSermon ? (
        <Hint>This sermon is no longer available, but your notes are kept.</Hint>
      ) : (
        <TextInput
          value={draft.title}
          onChangeText={(title) => update({ title })}
          placeholder="Title"
          placeholderTextColor={colors.textMuted}
          style={[styles.title, { color: colors.text }]}
        />
      )}

      {draft.location ? (
        <Card style={{ marginBottom: space.md }}>
          <Row gap={6}>
            <Icon name={draft.location.type === 'book' ? 'library-outline' : draft.location.type === 'commentary' ? 'reader-outline' : 'sunny-outline'} size={14} color={colors.accent} />
            <Txt variant="label" color={colors.accent} style={{ flex: 1 }}>{describeLocation(draft.location).sub}</Txt>
          </Row>
          <Txt variant="serif" style={{ fontStyle: 'italic', marginTop: space.sm, fontSize: 16, lineHeight: 24 }} numberOfLines={6}>“{draft.location.quote}”</Txt>
          <Button
            small
            variant="secondary"
            icon="arrow-forward-circle-outline"
            title={draft.location.type === 'book' ? 'Go to this place in the book' : draft.location.type === 'commentary' ? 'Go to this place in the commentary' : 'Go to this reading'}
            style={{ alignSelf: 'flex-start', marginTop: space.md }}
            onPress={async () => {
              await flush();
              router.push(locationHref(draft.location!));
            }}
          />
        </Card>
      ) : null}

      {isSermon ? pictures : null}

      {isSermon && outline.sections.length ? (
        <Section title="Outline & my notes" style={{ marginTop: 0 }}>
          <OutlineView outline={outline} notes={draft.point_notes} onChangeNote={(i, t) => update({ point_notes: { ...draft.point_notes, [i]: t } })} />
        </Section>
      ) : isSermon && sermon.data ? (
        <Hint>There’s no outline for this sermon yet — write your notes below.</Hint>
      ) : null}

      <Section title={isSermon ? 'Other notes' : undefined} style={isSermon ? undefined : { marginTop: space.sm }}>
        <TextInput
          value={draft.body}
          onChangeText={(body) => update({ body })}
          placeholder={isSermon ? 'Applications, questions, prayer…' : draft.location ? 'Your thoughts on this passage…' : 'Write your note. Mention a passage like “Romans 8:28” and it will be linked.'}
          placeholderTextColor={colors.textMuted}
          multiline
          autoFocus={!isSermon && !existing}
          style={[styles.body, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
        />
      </Section>

      {isSermon ? null : pictures}

      <Section title="Linked passages">
        <Txt variant="small" style={{ marginBottom: space.sm }}>This note appears beside these verses when you read the Bible.</Txt>
        <PassageChips refs={draft.refs} onRemove={(r) => update({ refs: draft.refs.filter((x) => refKey(x) !== refKey(r)) })} />
        <PassageChips refs={detected} />
        {isSermon && outline.refs.length ? <Txt variant="small" style={{ marginTop: space.sm }}>Notes under each outline point are linked to that point’s verses.</Txt> : null}
        <Row style={{ marginTop: space.md, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field value={addRef} onChangeText={setAddRef} placeholder="Attach a passage, e.g. John 3:16" autoCorrect={false} style={{ paddingVertical: 9 }} />
          </View>
          <Button
            small
            variant="secondary"
            icon="add"
            title="Attach"
            style={{ marginTop: 4 }}
            onPress={() => {
              const r = parseReference(addRef.replace(/[–—]/g, '-'));
              if (!r) return notify('Couldn’t read that reference', 'Try something like “Romans 8:28” or “Psalm 23”.');
              update({ refs: [...draft.refs, r] });
              setAddRef('');
            }}
          />
        </Row>
      </Section>

      <Row style={{ justifyContent: 'center', marginTop: space.lg }} gap={6}>
        <Icon name={status === 'pending' ? 'ellipsis-horizontal' : 'checkmark-circle-outline'} size={14} color={colors.textMuted} />
        <Txt variant="small">
          {status === 'pending' ? 'Saving…' : status === 'saved' || existing ? `Saved ${timeAgo(byId[draft.id]?.updated_at ?? draft.updated_at)}` : 'Start writing: your note saves automatically'}
        </Txt>
      </Row>
      <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 }}>Only you can see your notes.</Text>
      <Pressable onPress={() => router.push('/notes')} style={{ alignSelf: 'center', marginTop: space.md }}>
        <Txt variant="small" color={colors.primary}>All my notes</Txt>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serif, fontSize: 26, fontWeight: '600', paddingVertical: space.sm },
  body: { borderWidth: 1, borderRadius: radius.md, padding: 14, fontSize: 17, lineHeight: 25, minHeight: 180, textAlignVertical: 'top', fontFamily: fonts.serif },
});
