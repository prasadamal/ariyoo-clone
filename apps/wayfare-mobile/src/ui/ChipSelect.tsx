import { useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';

export type ChipOption<T extends string> = { value: T; label: string; icon?: string };

type Single<T extends string> = { multi?: false; value: T | null; onChange: (v: T) => void; allowDeselect?: boolean };
type Multi<T extends string> = { multi: true; value: T[]; onChange: (v: T[]) => void };

type Props<T extends string> = { options: ChipOption<T>[]; scroll?: boolean; whole?: boolean } & (Single<T> | Multi<T>);

/**
 * `scroll`: one row to swipe sideways. It opens with the chosen chip in sight, however far along it is. A chip tapped while
 * the keyboard is open is chosen by that tap ("handled"): without it, the first tap only closed the keyboard.
 * `whole`: in sight means all of its label (a day: "Day 3 · Sat, 26" looked cut off). Without it, a chosen chip of which
 * more than its icon shows leaves the row at its start (the kinds of an expense begin with "Food").
 */
export function ChipSelect<T extends string>(props: Props<T>) {
  const { colors } = useAppTheme();
  const row = useRef<ScrollView>(null);
  const rowWidth = useRef(0);
  const chosenAt = useRef<{ x: number; width: number } | null>(null);
  // Placed once, when the row opens; from then on it stays where your finger left it.
  const placed = useRef(false);
  const showChosen = () => {
    const chosen = chosenAt.current;
    if (placed.current || !chosen || !rowWidth.current) return;
    placed.current = true;
    // It shows already: the row stays at its start.
    if (chosen.x + (props.whole ? chosen.width : Math.min(chosen.width, 64)) <= rowWidth.current) return;
    // Else it comes to the front, with a little of the one before it, so the row looks like one that moves.
    row.current?.scrollTo({ x: chosen.x - 32, animated: false });
  };
  const isSelected = (v: T) => (props.multi ? props.value.includes(v) : props.value === v);
  const toggle = (v: T) => {
    placed.current = true; // a tap never moves the row
    if (props.multi) {
      props.onChange(props.value.includes(v) ? props.value.filter(x => x !== v) : [...props.value, v]);
    } else if (props.value === v && props.allowDeselect) {
      props.onChange('' as T);
    } else {
      props.onChange(v);
    }
  };
  const chips = props.options.map(o => (
    <Chip
      key={o.value}
      icon={o.icon ? ({ size }) => <Icon name={o.icon!} size={size} color={isSelected(o.value) ? colors.onPrimary : colors.primary} /> : undefined}
      selected={isSelected(o.value)}
      showSelectedCheck={false}
      onPress={() => toggle(o.value)}
      compact
      // Chosen: solid brand colour. Not chosen: quiet grey. The difference reads at a glance.
      style={{ backgroundColor: isSelected(o.value) ? colors.primary : colors.surfaceVariant }}
      textStyle={{ color: isSelected(o.value) ? colors.onPrimary : colors.onSurfaceVariant, fontWeight: isSelected(o.value) ? '700' : '500' }}
      selectedColor={isSelected(o.value) ? colors.onPrimary : colors.onSurfaceVariant}
    >
      {o.label}
    </Chip>
  ));
  if (props.scroll) {
    return (
      <ScrollView
        ref={row}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
        onLayout={e => {
          rowWidth.current = e.nativeEvent.layout.width;
          showChosen();
        }}
      >
        {chips.map((chip, i) => (
          <View
            key={chip.key}
            onLayout={e => {
              if (chosenAt.current || !isSelected(props.options[i].value)) return;
              chosenAt.current = { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width };
              showChosen();
            }}
          >
            {chip}
          </View>
        ))}
      </ScrollView>
    );
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{chips}</View>;
}
