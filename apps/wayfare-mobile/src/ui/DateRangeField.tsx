import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Button, Switch, Text } from 'react-native-paper';
import { TextInput } from './TextInput';
import { DatePickerModal, en, registerTranslation } from 'react-native-paper-dates';
import { formatDateRange, formatDay, parseDay, toDayString } from '../lib/format';
import { pickedRange } from '../lib/whenRules';
import { useAppLock } from '../context/AppLockContext';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';

registerTranslation('en', en);

type Props = {
  startsOn: string | null;
  endsOn: string | null;
  onChange: (range: { startsOn: string | null; endsOn: string | null }) => void;
  label?: string;
  /** Two boxes, From and To ("Open" with no end date), instead of one. */
  split?: boolean;
  /** Shown while no dates are chosen. */
  hint?: string;
};

/**
 * Start and end date picked on ONE calendar: tap the first day, then the last day. A single day
 * (tap it twice) is a one-day trip; only a first day means there is no end date yet (it used to be saved
 * as a one-day trip, and then every moment could only go on "Day 1"). Days are stored as YYYY-MM-DD.
 */
export function DateRangeField({ startsOn, endsOn, onChange, label = 'Dates', split = false, hint }: Props) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  // Very large text: a date doesn't fit in half the width (it ran under its icon), so the boxes stand below each other.
  const stacked = useWindowDimensions().fontScale > 1.3;
  const { covered } = useAppLock(); // the calendar lies above the lock (see AppModal)
  const text = startsOn || endsOn ? formatDateRange(startsOn, endsOn) : '';
  // A start date with no end: an open-ended journey (on the road until you end it).
  const openEnded = !!startsOn && !endsOn;
  const thisYear = String(new Date().getFullYear());
  const toggleOpenEnded = () => {
    if (openEnded) onChange({ startsOn, endsOn: startsOn });
    else onChange({ startsOn: startsOn ?? toDayString(new Date()), endsOn: null });
  };

  return (
    <View>
      {split ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${text || 'not set'}. Opens a calendar.`} style={{ flexDirection: stacked ? 'column' : 'row', gap: 8 }}>
          {[
            // The year shows when it isn't this year (a trip last year, or one booked for next).
            { key: 'From', value: startsOn ? formatDay(startsOn, { weekday: true, year: startsOn.slice(0, 4) !== thisYear }) : '' },
            { key: 'To', value: endsOn ? formatDay(endsOn, { weekday: true, year: endsOn.slice(0, 4) !== thisYear }) : openEnded ? 'Open' : '' },
          ].map(box => (
            <View key={box.key} pointerEvents="none" style={stacked ? undefined : { flex: 1 }}>
              <TextInput mode="outlined" label={box.key} value={box.value} placeholder="Pick a day" editable={false} />
              <View style={{ position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' }}>
                <Icon name={box.key === 'From' ? 'calendar-start' : 'calendar-end'} size={20} color={colors.onSurfaceVariant} />
              </View>
            </View>
          ))}
        </Pressable>
      ) : (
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
      )}
      {!text && hint ? <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4 }}>{hint}</Text> : null}
      {/* The words toggle it too; the switch is its own control (no button inside a button). */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 4 }}>
        <Pressable onPress={toggleOpenEnded} style={{ flex: 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={{ fontWeight: '600' }}>No end date yet</Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>Open-ended: you end the journey when you're back</Text>
        </Pressable>
        <Switch value={openEnded} onValueChange={toggleOpenEnded} accessibilityLabel="No end date yet" />
      </View>
      {text ? (
        <Button compact style={{ alignSelf: 'flex-end', marginTop: -4 }} textColor={colors.muted} onPress={() => onChange({ startsOn: null, endsOn: null })}>
          Clear dates
        </Button>
      ) : null}
      {openEnded ? (
        <DatePickerModal
          locale="en"
          mode="single"
          visible={open && !covered}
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
          visible={open && !covered}
          onDismiss={() => setOpen(false)}
          startDate={parseDay(startsOn) ?? undefined}
          endDate={parseDay(endsOn) ?? undefined}
          label="Select the journey's dates"
          saveLabel="Done"
          startLabel="Start"
          endLabel="End"
          onConfirm={({ startDate, endDate }) => {
            setOpen(false);
            onChange(pickedRange(startDate, endDate));
          }}
        />
      )}
    </View>
  );
}
