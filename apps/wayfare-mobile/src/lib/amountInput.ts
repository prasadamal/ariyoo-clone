import * as Localization from 'expo-localization';
import { cleanAmountInput } from './momentMoney';

/** The phone's decimal separator ("." or ","). */
export function phoneDecimalSeparator(): string {
  try {
    return Localization.getLocales()[0]?.decimalSeparator ?? '.';
  } catch {
    return '.';
  }
}

/** Use as onChangeText for amount boxes: `t => setAmount(typedAmount(t))`. */
export function typedAmount(text: string): string {
  return cleanAmountInput(text, phoneDecimalSeparator());
}
