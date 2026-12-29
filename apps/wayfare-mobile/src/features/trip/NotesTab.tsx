import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { canEditTrip } from '../../lib/crewRules';
import { getTrip, updateTrip, type LocalTrip } from '../../lib/localDb';
import { openLink } from '../../lib/openLink';
import { linkParts } from '../../lib/shareInRules';
import { changeNote, isPlaceNote, MAX_NOTE_TITLE, MAX_NOTES_TEXT, NOTE_KINDS, noteIcon, noteKind, notesFit, parseNotes, serializeNotes, type TripNote } from '../../lib/tripNotes';
import { userMessage } from '../../lib/userMessage';
import { useToast } from '../../context/ToastContext';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { Sheet, SheetTextInput } from '../../ui/Sheet';
import { PackingTab } from './PackingTab';
import { DEVICE } from '../../lib/device';

type Props = {
  trip: LocalTrip;
  onChanged: () => void;
  /** Packed so far and in all, for the packing list card. */
  packed: number;
  packTotal: number;
  /** Start on the packing list (a packing reminder was tapped). */
  openPacking?: boolean;
};

/**
 * The Notes tab (it took the Pack tab's place): the packing list as one card that opens it, then
 * the journey's notes, such as a Wi-Fi password, the hotel's address or check-in details. Tap a note
 * to copy it. Notes live in the journey's own notes text (src/lib/tripNotes.ts).
 */
export function NotesTab({ trip, onChanged, packed, packTotal, openPacking = false }: Props) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const canEdit = canEditTrip(trip);
  const notes = parseNotes(trip.notes);
  const [packing, setPacking] = useState(openPacking);
  // The note being added (original null) or changed (the note as it was read); the sheet is open while set.
  const [sheet, setSheet] = useState<{ original: TripNote | null } | null>(null);
  const [title, setTitle] = useState('');
  // "Other" was tapped: it has no title of its own to show that by.
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  // A second tap while a save is running does nothing (checked before any await).
  const savingRef = useRef(false);

  if (packing) {
    return (
      <View>
        <Pressable onPress={() => setPacking(false)} accessibilityRole="button" accessibilityLabel="Back to notes" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' }}>
          <Icon name="chevron-left" size={20} color={colors.primary} />
          <Text style={{ color: colors.primary, fontWeight: '700' }}>Notes</Text>
        </Pressable>
        <PackingTab trip={trip} onChanged={onChanged} />
      </View>
    );
  }

  const openAdd = () => {
    setTitle('');
    setOther(false);
    setText('');
    setSheet({ original: null });
  };
  const openEdit = (n: TripNote) => {
    setTitle(n.title ?? '');
    setOther(true);
    setText(n.text);
    setSheet({ original: n });
  };

  /**
   * Applies a change to the journey's notes as they are saved now (a sync may have brought changes
   * since this screen drew them), so another note added or changed meanwhile isn't overwritten.
   */
  const write = async (change: (current: TripNote[]) => TripNote[] | null) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const fresh = await getTrip(trip.id);
      if (!fresh) throw new Error(`That journey is no longer on this ${DEVICE}.`);
      const next = change(parseNotes(fresh.notes));
      if (!next) {
        // Keeps the sheet open with what was typed, so nothing is lost.
        toast('This note was changed meanwhile (maybe on another phone). Close this and check it first.');
        onChanged();
        return false;
      }
      if (!notesFit(next)) {
        toast(`Notes can hold up to ${MAX_NOTES_TEXT.toLocaleString('en-IN')} characters in all. Shorten one first.`);
        return false;
      }
      await updateTrip(trip.id, { notes: serializeNotes(next) });
      onChanged();
      return true;
    } catch (e) {
      toast(userMessage(e, 'Could not save the note. Try again.'));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const save = async () => {
    if (!sheet || !text.trim()) return;
    const note: TripNote = { title: title.trim() || null, text: text.trim() };
    const { original } = sheet;
    if (await write(current => (original ? changeNote(current, original, note) : [...current, note]))) setSheet(null);
  };

  const remove = () => {
    const original = sheet?.original;
    if (!original) return;
    Alert.alert('Delete this note?', original.title ?? undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (await write(current => changeNote(current, original, null))) setSheet(null);
        },
      },
    ]);
  };

  const copy = async (n: TripNote) => {
    try {
      await Clipboard.setStringAsync(n.text);
      toast(n.title ? `${n.title} copied` : 'Note copied');
    } catch {
      toast('Could not copy this note');
    }
  };

  const ratio = packTotal ? packed / packTotal : 0;

  return (
    <View style={{ gap: 10 }}>
      {/* The packing list, one tap away. */}
      <Pressable
        onPress={() => setPacking(true)}
        accessibilityRole="button"
        accessibilityLabel={packTotal ? `Packing list, ${packed} of ${packTotal} packed` : 'Packing list'}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.secondaryContainer, opacity: pressed ? 0.85 : 1 })}
      >
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="bag-checked" size={22} color={colors.onSecondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 15 }}>Packing list</Text>
          <Text style={{ fontSize: 13, color: colors.onSecondaryContainer }}>{packTotal ? `${packed} of ${packTotal} packed` : 'Make your list'}</Text>
        </View>
        {packTotal ? (
          <View style={{ width: 64, height: 6, borderRadius: 3, backgroundColor: colors.outlineVariant, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(ratio * 100)}%`, height: '100%', backgroundColor: colors.secondary }} />
          </View>
        ) : (
          <Icon name="chevron-right" size={20} color={colors.onSecondaryContainer} />
        )}
      </Pressable>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 6 }}>
        <Text variant="titleMedium" style={{ fontWeight: '900' }} accessibilityRole="header">
          Notes
        </Text>
        {notes.length ? <Text style={{ fontSize: 12, color: colors.muted }}>Tap a note to copy it</Text> : null}
      </View>

      {notes.length ? (
        notes.map((n, i) => (
          <Pressable
            key={`${i}-${n.title ?? ''}`}
            onPress={() => copy(n)}
            accessibilityRole="button"
            accessibilityLabel={`${n.title ?? 'Note'}: ${n.text}`}
            accessibilityHint="Copies it"
            style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surfaceVariant, opacity: pressed ? 0.85 : 1 })}
          >
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={noteIcon(n.title)} size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              {n.title ? <Text style={{ fontSize: 12, color: colors.onSurfaceVariant, fontWeight: '500' }}>{n.title}</Text> : null}
              <Text style={{ fontSize: 15, fontWeight: '700', marginTop: n.title ? 2 : 0, lineHeight: 21 }}>
                {linkParts(n.text).map((part, j) =>
                  part.url ? (
                    <Text key={j} style={{ color: colors.primary, textDecorationLine: 'underline' }} onPress={() => openLink(part.url!)}>
                      {part.text}
                    </Text>
                  ) : (
                    <Text key={j}>{part.text}</Text>
                  )
                )}
              </Text>
              {isPlaceNote(n.title) ? (
                <Pressable onPress={() => openLink(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(n.text.replace(/\n/g, ', '))}`)} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
                  <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '500' }}>Open in Maps</Text>
                </Pressable>
              ) : null}
            </View>
            {canEdit ? (
              <Pressable onPress={() => openEdit(n)} accessibilityRole="button" accessibilityLabel={`Edit ${n.title ?? 'note'}`} hitSlop={10} style={{ padding: 4, alignSelf: 'flex-start' }}>
                <Icon name="pencil-outline" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </Pressable>
        ))
      ) : (
        <Text style={{ color: colors.muted }}>{canEdit ? 'Wi-Fi passwords, the hotel address, check-in times: keep them here.' : 'No notes yet.'}</Text>
      )}

      {canEdit ? (
        <Button mode="contained" icon="plus" onPress={openAdd} style={{ marginTop: 8 }} contentStyle={{ minHeight: 50 }}>
          Add a note
        </Button>
      ) : null}

      <Sheet visible={!!sheet} onDismiss={() => setSheet(null)} title={sheet?.original ? 'Edit note' : 'New note'}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {NOTE_KINDS.map(k => {
            const on = noteKind(title, other) === k;
            return (
              <Pressable
                key={k}
                onPress={() => {
                  setOther(k === 'Other');
                  // "Other" clears the name of another kind, but keeps a title you typed yourself.
                  if (k !== 'Other') setTitle(k);
                  else if (noteKind(title, false) !== 'Other') setTitle('');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{ height: 34, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? colors.primary : colors.surfaceVariant }}
              >
                <Text style={{ fontSize: 13, fontWeight: '500', color: on ? colors.onPrimary : colors.onSurfaceVariant }}>{k}</Text>
              </Pressable>
            );
          })}
        </View>
        <SheetTextInput mode="outlined" label="Title" value={title} onChangeText={setTitle} maxLength={MAX_NOTE_TITLE} />
        <SheetTextInput mode="outlined" label="Note" value={text} onChangeText={setText} multiline maxLength={4000} style={{ marginTop: 10, minHeight: 96, maxHeight: 220 }} />
        <Button mode="contained" onPress={save} loading={saving} disabled={saving || !text.trim()} style={{ marginTop: 14 }} contentStyle={{ minHeight: 48 }}>
          Save note
        </Button>
        {sheet?.original ? (
          <Button textColor={colors.error} icon="delete-outline" onPress={remove} disabled={saving} style={{ marginTop: 6 }}>
            Delete note
          </Button>
        ) : null}
      </Sheet>
    </View>
  );
}
