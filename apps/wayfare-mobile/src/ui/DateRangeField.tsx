import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Switch, Text, TextInput } from 'react-native-paper';
import { DatePickerModal, en, registerTranslation } from 'react-native-paper-dates';
import { formatDateRange, parseDay, toDayString } from '../lib/format';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';

registerTranslation('en', en);

type Props = {
  startsOn: string | null;
  endsOn: string | null;
  onChange: (range: { startsOn: string | null; endsOn: string | null }) => void;
  label?: string;
};

/**
 * Start and end date picked on ONE calendar: tap the first day, then the last day. A single day
 * (tap it twice) is a one-day trip. Days are stored as YYYY-MM-DD.
 */
export function DateRangeField({ startsOn, endsOn, onChange, label = 'Dates' }: Props) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const text = startsOn || endsOn ? formatDateRange(startsOn, endsOn) : '';
  // A start date with no end: an open-ended journey (on the road until you end it).
  const openEnded = !!startsOn && !endsOn;
  const toggleOpenEnded = () => {
    if (openEnded) onChange({ startsOn, endsOn: startsOn });
    else onChange({ startsOn: startsOn ?? toDayString(new Date()), endsOn: null });
  };

  return (
    <View>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${text || 'not set'}. Opens a calendar.`}>
        <View pointerEvents="none">
          <TextInput
            mode="outlined"
            label={label}
            placeholder={openEnded ? 'Choose the start' : 'Choose start and end'}
            value={text}
            editable={false}
          />
          {/* A plain icon, not TextInput.Icon: that one is a button, and this whole field is already one. */}
          <View style={{ position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' }}>
            <Icon name="calendar-range" size={22} color={colors.onSurfaceVariant} />
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={toggleOpenEnded}
        accessibilityRole="switch"
        accessibilityState={{ checked: openEnded }}
        accessibilityLabel="No end date yet"
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, paddingHorizontal: 4 }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600' }}>No end date yet</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>Open-ended: you end the journey when you're back</Text>
        </View>
        <Switch value={openEnded} onValueChange={toggleOpenEnded} />
      </Pressable>
      {text ? (
        <Button compact style={{ alignSelf: 'flex-end', marginTop: -4 }} textColor={colors.muted} onPress={() => onChange({ startsOn: null, endsOn: null })}>
          Clear dates
        </Button>
      ) : null}
      {openEnded ? (
        <DatePickerModal
          locale="en"
          mode="single"
          visible={open}
          onDismiss={() => setOpen(false)}
          date={parseDay(startsOn) ?? undefined}
          label="When does the journey start?"
          saveLabel="Done"
          onConfirm={({ date }) => {
            setOpen(false);
            if (date) onChange({ startsOn: toDayString(date), endsOn: null });
          }}
        />
      ) : (
        <DatePickerModal
          locale="en"
          mode="range"
          visible={open}
          onDismiss={() => setOpen(false)}
          startDate={parseDay(startsOn) ?? undefined}
          endDate={parseDay(endsOn) ?? undefined}
          label="Select the journey's dates"
          saveLabel="Done"
          startLabel="Start"
          endLabel="End"
          onConfirm={({ startDate, endDate }) => {
            setOpen(false);
            const start = startDate ? toDayString(startDate) : null;
            onChange({ startsOn: start, endsOn: endDate ? toDayString(endDate) : start });
          }}
        />
      )}
    </View>
  );
}
