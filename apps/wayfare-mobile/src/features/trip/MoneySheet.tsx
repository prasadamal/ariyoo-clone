import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { typedAmount } from '../../lib/amountInput';
import { EXPENSE_CATEGORIES } from '../../lib/expenseCategories';
import { amountProblem, parseAmount } from '../../lib/momentMoney';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { Sheet, SheetTextInput } from '../../ui/Sheet';

export type MomentMoney = { amount: number; category: string };

type Props = {
  visible: boolean;
  onDismiss: () => void;
  /** ₹, $, € ... the journey's own currency. */
  currencySymbol: string;
  /** The money already on the moment, if any (the sheet opens filled in). */
  initial: MomentMoney | null;
  onDone: (money: MomentMoney) => void;
  doneLabel?: string;
};

/** "Money spent here": an amount and what it was for. Used by the moment box and the Edit moment screen. */
export function MoneySheet({ visible, onDismiss, currencySymbol, initial, onDone, doneLabel = 'Add to moment' }: Props) {
  const { colors } = useAppTheme();
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState('food');
  const amount = parseAmount(amountText);

  // Each time it opens, start from the moment's money (or empty).
  useEffect(() => {
    if (!visible) return;
    setAmountText(initial ? String(initial.amount) : '');
    setCategory(initial?.category ?? 'food');
  }, [visible, initial]);

  return (
    <Sheet visible={visible} onDismiss={onDismiss} title="Money spent here" subtitle="It goes into this journey's budget when you save the moment.">
      {/* Built like the Budget tab's amount box, which works on every phone tried: the currency sits in
          the label. (A tester saw nothing appear when typing in the old box, which had a ₹ prefix inside it.) */}
      <SheetTextInput
        mode="outlined"
        label={`Amount (${currencySymbol})`}
        value={amountText}
        onChangeText={t => setAmountText(typedAmount(t))}
        keyboardType="decimal-pad"
        autoFocus
        maxLength={14}
        error={amountText.length > 0 && amount === null}
      />
      {amountProblem(amountText) ? <Text style={{ color: colors.error, fontSize: 12, marginTop: 6 }}>{amountProblem(amountText)}</Text> : null}
      <View style={{ height: 12 }} />
      <ChipSelect scroll options={EXPENSE_CATEGORIES} value={category} onChange={setCategory} />
      <Button
        mode="contained"
        disabled={amount === null}
        style={{ marginTop: 16 }}
        contentStyle={{ minHeight: 48 }}
        onPress={() => {
          if (amount !== null) onDone({ amount, category });
          onDismiss();
        }}
      >
        {doneLabel}
      </Button>
    </Sheet>
  );
}
