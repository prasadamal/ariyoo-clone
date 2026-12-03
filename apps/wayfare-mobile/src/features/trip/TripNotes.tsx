import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { canEditTrip } from '../../lib/crewRules';
import { updateTrip, type LocalTrip } from '../../lib/localDb';
import { linkParts } from '../../lib/shareInRules';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { Sheet, SheetTextInput } from '../../ui/Sheet';
import { openLink } from '../../lib/openLink';

const MAX_NOTES = 20000;

/**
 * The journey's notes: Wi-Fi passwords, door codes, booking links, anything shared in from another
 * app. Links open in the browser. (A fuller Notes page comes with the new design.)
 */
export function TripNotes({ trip, onChanged }: { trip: LocalTrip; onChanged: () => void }) {
  const { colors } = useAppTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const canEdit = canEditTrip(trip);
  const notes = (trip.notes ?? '').trim();

  const open = () => {
    setDraft(trip.notes ?? '');
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    try {
      await updateTrip(trip.id, { notes: draft.trim() ? draft.trimEnd().slice(0, MAX_NOTES) : null });
      setEditing(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  if (!notes && !canEdit) return null;
  return (
    <View style={{ padding: 14, borderRadius: 18, backgroundColor: colors.surfaceVariant, marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: notes ? 6 : 2 }}>
        <Icon name="note-text-outline" size={18} color={colors.primary} />
        <Text style={{ fontWeight: '800', flex: 1 }}>Notes</Text>
        {canEdit ? (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={notes ? 'Edit notes' : 'Add notes'} hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{notes ? 'Edit' : 'Add'}</Text>
          </Pressable>
        ) : null}
      </View>
      {notes ? (
        <Text selectable style={{ lineHeight: 21 }}>
          {linkParts(notes).map((part, i) =>
            part.url ? (
              <Text key={i} style={{ color: colors.primary, textDecorationLine: 'underline' }} onPress={() => openLink(part.url!)}>
                {part.text}
              </Text>
            ) : (
              <Text key={i}>{part.text}</Text>
            )
          )}
        </Text>
      ) : (
        <Text style={{ color: colors.muted }}>Wi-Fi passwords, door codes, booking links. Or share them here from any app.</Text>
      )}
      <Sheet visible={editing} onDismiss={() => setEditing(false)} title="Notes">
        <SheetTextInput mode="outlined" value={draft} onChangeText={setDraft} multiline maxLength={MAX_NOTES} style={{ minHeight: 160, maxHeight: 320 }} placeholder="Wi-Fi: …  Door code: …" />
        <Button mode="contained" onPress={save} loading={saving} disabled={saving} style={{ marginTop: 12 }}>
          Save notes
        </Button>
      </Sheet>
    </View>
  );
}
