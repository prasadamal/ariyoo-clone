import { useMemo, useState } from 'react';
import { SOCIAL_ENABLED } from '../lib/features';
import { View } from 'react-native';
import { Chip, Text } from 'react-native-paper';
import { TextInput } from './TextInput';
import { placeText, popularPlaces, readPlace, searchPlaces, type Place } from '../lib/places';
import { useAppTheme } from '../theme';
import { SheetTextInput } from './Sheet';

type Props = {
  label?: string;
  value: string;
  onChange: (text: string, place: Place | undefined) => void;
  /** Inside a swipe-up sheet: the box tells the sheet when it's typed in, so it rises above the keyboard. */
  inSheet?: boolean;
  /** Shows a few well-known places while the box is empty (choosing where a journey goes). */
  ideas?: boolean;
};

const HOME = 'IN';
/** Where it is, in a word or two: the state in India, else the country. Nothing for a country itself, or a name that says it. */
const where = (p: Place) => {
  if (p.area === 'country' || p.name === p.country) return '';
  const place = p.countryCode === HOME ? p.region || p.country : p.country;
  return p.area === 'state' || place === p.name ? p.country : place;
};

/** Destination input with suggestions from all over the world — picking one links trips, rooms and matches. */
export function PlaceField({ label = 'Destination', value, onChange, inSheet, ideas }: Props) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  // Tapped, not typed: "Granada" typed out still offers the other Granada.
  const [picked, setPicked] = useState<string | null>(null);
  const read = useMemo(() => readPlace(value), [value]);
  const matched = read?.place;
  const suggestions = useMemo(
    () => (value.trim() ? searchPlaces(value) : ideas ? popularPlaces() : []),
    [value, ideas]
  );
  const left = suggestions.filter(p => !(read?.whole && p.key === matched?.key));
  const showSuggestions = focused && left.length > 0 && picked !== value;
  const Input = inSheet ? SheetTextInput : TextInput;
  return (
    <View>
      <Input
        mode="outlined"
        label={label}
        value={value}
        onChangeText={t => onChange(t, readPlace(t)?.place)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        left={<TextInput.Icon icon="map-marker-outline" />}
        right={matched ? <TextInput.Icon icon="check-decagram" color={colors.secondary} /> : undefined}
        autoCorrect={false}
        maxLength={80}
      />
      {matched ? (
        <Text style={{ color: colors.secondaryText, fontSize: 12, marginTop: 4 }}>
          {[matched.name, [matched.region, matched.country].filter((x, i, all) => x && x !== matched.name && all.indexOf(x) === i).join(', ')].filter(Boolean).join(' · ')}
          {SOCIAL_ENABLED ? ' — travellers heading here can find you' : ''}
        </Text>
      ) : null}
      {showSuggestions ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {left.map(p => (
            <Chip
              key={p.key}
              icon={p.area ? 'earth' : 'map-marker'}
              compact
              onPress={() => {
                setPicked(placeText(p));
                onChange(placeText(p), p);
              }}
            >
              {p.name}
              {where(p) ? <Text style={{ color: colors.muted, fontSize: 12 }}>{`  ${where(p)}`}</Text> : null}
            </Chip>
          ))}
        </View>
      ) : null}
    </View>
  );
}
