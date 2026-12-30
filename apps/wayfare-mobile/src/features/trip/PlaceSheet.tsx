import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from 'react-native-paper';
import type { Place } from '../../lib/places';
import type { FoundPlace } from '../../lib/reverseGeocode';
import { useAppTheme } from '../../theme';
import { PlaceField } from '../../ui/PlaceField';
import { Sheet } from '../../ui/Sheet';

type Props = {
  visible: boolean;
  onDismiss: () => void;
  /** The name of the moment's place, if it has one (the sheet opens filled in). */
  initial: string | null;
  onDone: (place: FoundPlace | null) => void;
  subtitle: string;
  /** Offers where you are now, for a moment that is happening now. */
  onHere?: () => void;
};

/** "Where was this?": the place of a moment, typed. Used by the moment box and by photos being sorted into moments. */
export function PlaceSheet({ visible, onDismiss, initial, onDone, subtitle, onHere }: Props) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [match, setMatch] = useState<Place | undefined>(undefined);
  useEffect(() => {
    if (!visible) return;
    setText(initial ?? '');
    setMatch(undefined);
  }, [visible, initial]);
  const done = (place: FoundPlace | null) => {
    onDone(place);
    onDismiss();
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title="Where was this?" subtitle={subtitle}>
      {onHere ? (
        <Button mode="outlined" icon="crosshairs-gps" onPress={() => { onHere(); onDismiss(); }} style={{ alignSelf: 'flex-start', marginBottom: 12 }}>
          Where I am now
        </Button>
      ) : null}
      <PlaceField
        label="Place"
        inSheet
        value={text}
        onChange={(t, d) => {
          setText(t);
          setMatch(d);
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        {initial ? (
          <Button textColor={colors.danger} onPress={() => done(null)}>
            Remove place
          </Button>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button mode="contained" disabled={!text.trim()} contentStyle={{ paddingHorizontal: 12 }} onPress={() => done({ name: text.trim(), region: match?.region || null, countryCode: match?.countryCode ?? null })}>
          Add place
        </Button>
      </View>
    </Sheet>
  );
}
