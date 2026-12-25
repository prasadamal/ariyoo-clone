import { useMemo } from 'react';
import { View } from 'react-native';
import { Chip, Text } from 'react-native-paper';
import { typeTime } from '../lib/timeInput';
import { dayChoices, dayLabel } from '../lib/whenRules';
import { useAppTheme } from '../theme';
import { ChipSelect } from './ChipSelect';
import { SheetTextInput } from './Sheet';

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
 */
export function WhenPicker({ startsOn, endsOn, day, onDay, time, onTime, timeError }: Props) {
  const { colors } = useAppTheme();
  const soFar = Boolean(onTime);
  const choices = useMemo(() => dayChoices(startsOn, endsOn, new Date(), { soFar }), [startsOn, endsOn, soFar]);
  // A day saved before that isn't among the chips (outside the journey's dates) stays choosable.
  const options = !day || choices.some(c => c.day === day) ? choices : [{ day, label: dayLabel(day, startsOn, endsOn) }, ...choices];
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '700' }}>Day</Text>
      <ChipSelect scroll options={options.map(c => ({ value: c.day, label: c.label }))} value={day} onChange={onDay} />
      {onTime ? (
        <>
          <Text style={{ fontWeight: '700', marginTop: 4 }}>Time</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <SheetTextInput
              mode="outlined"
              label="24-hour"
              placeholder="18:05"
              value={time ?? ''}
              onChangeText={t => onTime(typeTime(t))}
              keyboardType="number-pad"
              maxLength={5}
              error={Boolean(timeError)}
              style={{ width: 110 }}
              accessibilityLabel="Time, 24-hour"
            />
            {[
              { label: 'Morning', t: '08:00' },
              { label: 'Noon', t: '13:00' },
              { label: 'Evening', t: '19:00' },
            ].map(q => (
              // The same look as the day chips: solid when chosen, quiet grey when not.
              <Chip
                key={q.t}
                compact
                selected={time === q.t}
                showSelectedCheck={false}
                onPress={() => onTime(q.t)}
                style={{ backgroundColor: time === q.t ? colors.primary : colors.surfaceVariant }}
                textStyle={{ color: time === q.t ? colors.onPrimary : colors.onSurfaceVariant, fontWeight: time === q.t ? '700' : '500' }}
              >
                {q.label}
              </Chip>
            ))}
          </View>
          {timeError ? <Text style={{ color: colors.error, fontSize: 12 }}>{timeError}</Text> : null}
        </>
      ) : null}
    </View>
  );
}
