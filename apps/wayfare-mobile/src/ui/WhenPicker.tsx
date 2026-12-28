import { useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Button, Chip, Text } from 'react-native-paper';
import { DatePickerModal, en, registerTranslation } from 'react-native-paper-dates';
import { useAppLock } from '../context/AppLockContext';
import { parseDay, toDayString } from '../lib/format';
import { typeTime } from '../lib/timeInput';
import { DAY_PARTS, dayChoices, dayLabel, dayPartOf } from '../lib/whenRules';
import { useAppTheme } from '../theme';
import { ChipSelect } from './ChipSelect';
import { SheetTextInput } from './Sheet';

registerTranslation('en', en);

type Props = {
  startsOn: string | null | undefined;
  endsOn: string | null | undefined;
  /** The chosen day, "2026-08-14". */
  day: string;
  onDay: (day: string) => void;
  /** With a time box ("18:05") when given. */
  time?: string;
  onTime?: (time: string) => void;
  timeError?: string | null;
};

/**
 * Which day something happened (the journey's days, newest first, plus today) and, for a moment, at
 * what time. Sits inside a Sheet: written up after the trip, it still lands on the right day.
 * A moment has only days up to today; money can also go on a day still to come (a hotel paid ahead).
 * "Other date" opens a calendar, for a day that isn't among the journey's (or far back in a long one).
 * The time of day belonging to the time is chosen by itself: a photo from 22:52 shows "Night".
 */
export function WhenPicker({ startsOn, endsOn, day, onDay, time, onTime, timeError }: Props) {
  const { colors } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const soFar = Boolean(onTime);
  const [open, setOpen] = useState(false);
  const { covered } = useAppLock(); // the calendar lies above the lock (see AppModal)
  const part = dayPartOf(time ?? '');
  const choices = useMemo(() => dayChoices(startsOn, endsOn, new Date(), { soFar }), [startsOn, endsOn, soFar]);
  // A day saved before that isn't among the chips (outside the journey's dates) stays choosable.
  const options = !day || choices.some(c => c.day === day) ? choices : [{ day, label: dayLabel(day, startsOn, endsOn) }, ...choices];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '700' }}>Day</Text>
        <Button compact icon="calendar-month-outline" onPress={() => setOpen(true)} accessibilityLabel="Other date. Opens a calendar">
          Other date
        </Button>
      </View>
      <ChipSelect scroll whole options={options.map(c => ({ value: c.day, label: c.label }))} value={day} onChange={onDay} />
      {onTime ? (
        <>
          <Text style={{ fontWeight: '700', marginTop: 4 }}>Time</Text>
          {/* The times of day have a line of their own: all four beside each other, also on a phone 360 wide. (Beside the box
              they once grew it as high as two lines, and the last one lay under the panel's buttons.) */}
          <View style={{ gap: 8 }}>
            <View style={{ width: Math.round(110 * Math.min(1.6, Math.max(1, fontScale))) }}>
              <SheetTextInput
                mode="outlined"
                label="24-hour"
                placeholder="18:05"
                value={time ?? ''}
                onChangeText={t => onTime(typeTime(t))}
                keyboardType="number-pad"
                maxLength={5}
                error={Boolean(timeError)}
                accessibilityLabel="Time, 24-hour"
              />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {DAY_PARTS.map(q => {
              const on = q.label === part;
              return (
                // The same look as the day chips: solid when chosen, quiet grey when not. Tapping the one
                // that is chosen already keeps the exact time (a photo's 22:52 doesn't become 22:00).
                <Chip
                  key={q.t}
                  compact
                  selected={on}
                  showSelectedCheck={false}
                  onPress={() => (on ? undefined : onTime(q.t))}
                  style={{ backgroundColor: on ? colors.primary : colors.surfaceVariant }}
                  textStyle={{ color: on ? colors.onPrimary : colors.onSurfaceVariant, fontWeight: on ? '700' : '500' }}
                >
                  {q.label}
                </Chip>
              );
            })}
            </View>
          </View>
          {timeError ? <Text style={{ color: colors.error, fontSize: 12 }}>{timeError}</Text> : null}
        </>
      ) : null}
      <DatePickerModal
        locale="en"
        mode="single"
        visible={open && !covered}
        onDismiss={() => setOpen(false)}
        date={parseDay(day) ?? undefined}
        validRange={soFar ? { endDate: new Date() } : undefined}
        label="Which day was it?"
        saveLabel="Done"
        onConfirm={({ date }) => {
          setOpen(false);
          if (date) onDay(toDayString(date));
        }}
      />
    </View>
  );
}
