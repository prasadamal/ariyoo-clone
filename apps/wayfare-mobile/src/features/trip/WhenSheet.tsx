import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button } from 'react-native-paper';
import { toDayString } from '../../lib/format';
import { clockOf, momentAt, whenProblem } from '../../lib/whenRules';
import { Sheet } from '../../ui/Sheet';
import { WhenPicker } from '../../ui/WhenPicker';

type Props = {
  visible: boolean;
  onDismiss: () => void;
  /** The moment's time so far (null: now). */
  initial: string | null;
  /** The journey's dates: the days offered. */
  startsOn?: string | null;
  endsOn?: string | null;
  onDone: (iso: string) => void;
  /** The way back to the time without one set by hand. */
  onReset?: () => void;
  resetLabel?: string;
};

/** "When did it happen?": a day of the journey and a time. Used by the moment box and by photos being sorted into moments. */
export function WhenSheet({ visible, onDismiss, initial, startsOn, endsOn, onDone, onReset, resetLabel = 'Use now' }: Props) {
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    const base = initial ?? new Date().toISOString();
    setDay(toDayString(new Date(base)));
    setTime(clockOf(base));
    setError(null);
    // Only as it opens: the time it opened with stays while one is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const apply = () => {
    const iso = momentAt(day, time);
    const problem = whenProblem(iso);
    if (problem || !iso) return setError(problem);
    onDone(iso);
    onDismiss();
  };
  return (
    <Sheet visible={visible} onDismiss={onDismiss} title="When did it happen?" subtitle="Writing it up later? Put it on the day it happened.">
      <WhenPicker
        startsOn={startsOn}
        endsOn={endsOn}
        day={day}
        onDay={d => {
          setDay(d);
          setError(null);
        }}
        time={time}
        onTime={t => {
          setTime(t);
          setError(null);
        }}
        timeError={error}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 }}>
        {onReset ? (
          <Button
            onPress={() => {
              onReset();
              onDismiss();
            }}
          >
            {resetLabel}
          </Button>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button mode="contained" onPress={apply} contentStyle={{ paddingHorizontal: 12, minHeight: 44 }}>
          Set time
        </Button>
      </View>
    </Sheet>
  );
}
