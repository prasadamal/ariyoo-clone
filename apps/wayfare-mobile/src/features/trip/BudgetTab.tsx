import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { typedAmount } from '../../lib/amountInput';
import { amountProblem, parseAmount } from '../../lib/momentMoney';
import { track } from '../../lib/telemetry';
import { Alert, Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { Button, Dialog, IconButton, Portal, Text } from 'react-native-paper';
import { TextInput } from '../../ui/TextInput';
import { uuid } from '../../lib/id';
import { getRates, type RatesSnapshot } from '../../lib/currency';
import { formatMoney, sumInCurrency } from '../../lib/currencyMath';
import { formatDay, timeAgoPhrase, toDayString } from '../../lib/format';
import { deleteExpense, listExpenses, updateTrip, upsertExpense, type LocalExpense, type LocalTrip } from '../../lib/localDb';
import { computeBalances, expenseForViewer, isSpending, ME, parseCompanions, parseSplitWith, SETTLEMENT, settlementFor, settleUp } from '../../lib/split';
import { useAppTheme } from '../../theme';
import { ChipSelect } from '../../ui/ChipSelect';
import { Icon } from '../../ui/Icon';
import { Notice } from '../../ui/Notice';
import { Sheet, SheetTextInput } from '../../ui/Sheet';
import { Meter } from '../../ui/Meter';
import { capitalizeName, firstName } from '../../lib/names';
import { cleanUpiId, isValidUpiId, upiKey, upiPayLink, upiRequestMessage } from '../../lib/upi';
import { getUpiIds, MY_UPI, setUpiId } from '../../lib/upiIds';
import { useToast } from '../../context/ToastContext';
import { CREW_ENABLED } from '../../lib/features';
import { categoryIcon, categoryLabel, EXPENSE_CATEGORIES, noteAfterCategoryPick } from '../../lib/expenseCategories';
import { userMessage } from '../../lib/userMessage';
import { defaultExpenseDay } from '../../lib/whenRules';
import { WhenPicker } from '../../ui/WhenPicker';

/** How a person shows on a chip or row: "You" for yourself, otherwise just a first name. */
const personLabel = (name: string) => (name === ME ? 'You' : firstName(name));

/** readOnly: a crew member (not an admin) sees the spending but can't change it. */
type Props = {
  trip: LocalTrip;
  onChanged: () => void;
  readOnly?: boolean;
  /** Crew member id → their name, for expenses others wrote in a shared journey. */
  authorNames?: Record<string, string>;
  /** The viewer's own names (first name, username), so their name in someone else's expense reads as You. */
  myNames?: string[];
};

export function BudgetTab({ trip, onChanged, readOnly = false, authorNames = {}, myNames = [] }: Props) {
  // Every expense counted from this viewer's side: "Me" is whoever wrote it.
  const view = (e: LocalExpense) => expenseForViewer(e, e.author_id ? authorNames[e.author_id] ?? 'Crew member' : null, myNames);
  const { colors } = useAppTheme();
  const tripCurrency = trip.currency || 'INR';
  // Companions the owner typed, minus the viewer's own name (that's "You").
  const companions = useMemo(() => {
    const mine = new Set(myNames.map(n => n.toLowerCase()));
    if (!CREW_ENABLED) return [];
    return parseCompanions(trip.companions).filter(c => !mine.has(c.toLowerCase()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.companions, myNames.join('|')]);
  const people = useMemo(() => [ME, ...companions], [companions]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [rates, setRates] = useState<RatesSnapshot | null>(null);
  const [amount, setAmount] = useState('');
  // Expenses use the journey's currency, chosen once when the journey is created.
  const currency = tripCurrency;
  const [category, setCategory] = useState('other');
  const [noteFocused, setNoteFocused] = useState(false);
  const [showCategories, setShowCategories] = useState(true);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetText, setBudgetText] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [showSettle, setShowSettle] = useState(false);
  // UPI: IDs remembered on this phone, and the pay / request sheet for one Settle up payment.
  const [upiIds, setUpiIds] = useState<Record<string, string>>({});
  const [upiSheet, setUpiSheet] = useState<{ kind: 'pay' | 'request'; who: string; t: { from: string; to: string; amount: number } } | null>(null);
  const [upiText, setUpiText] = useState('');
  const [upiOpened, setUpiOpened] = useState(false);
  const upiToast = useToast();
  useEffect(() => {
    getUpiIds().then(setUpiIds).catch(() => undefined);
  }, []);
  /** Opens the sheet for paying (you owe) or requesting (you're owed) one payment, with the ID filled in if known. */
  const openUpi = (kind: 'pay' | 'request', t: { from: string; to: string; amount: number }) => {
    const who = kind === 'pay' ? t.to : t.from;
    setUpiText(upiIds[upiKey(kind === 'pay' ? who : MY_UPI)] ?? '');
    setUpiOpened(false);
    setUpiSheet({ kind, who, t });
  };
  const sendUpi = async () => {
    const sheet = upiSheet;
    if (!sheet || !isValidUpiId(upiText)) return;
    const id = cleanUpiId(upiText);
    setUpiIds(await setUpiId(sheet.kind === 'pay' ? sheet.who : MY_UPI, id));
    if (sheet.kind === 'pay') {
      const link = upiPayLink({ upiId: id, name: firstName(sheet.who), amount: sheet.t.amount, note: trip.title });
      try {
        await Linking.openURL(link);
        setUpiOpened(true); // back from the UPI app: "Mark as paid" is the next step
      } catch {
        upiToast('No UPI app found on this phone');
      }
    } else {
      const link = upiPayLink({ upiId: id, name: 'Wayfare', amount: sheet.t.amount, note: trip.title });
      setUpiSheet(null);
      void Share.share({ message: upiRequestMessage({ to: firstName(sheet.who), amount: formatMoney(sheet.t.amount, 'INR'), trip: trip.title, myUpiId: id, link }) });
    }
  };
  // The expense list is open by default; the arrow folds it away.
  const [showExpenses, setShowExpenses] = useState(true);
  const [note, setNote] = useState('');
  // The day the money was spent: written up after the trip, it still lands on the right day.
  const [day, setDay] = useState(() => defaultExpenseDay(trip.starts_on, trip.ends_on));
  // The expense being changed (tap one in the list), or null while adding a new one.
  const [editing, setEditing] = useState<LocalExpense | null>(null);
  const [paidBy, setPaidBy] = useState(ME);
  const [splitWith, setSplitWith] = useState<string[]>(people);

  const load = useCallback(async () => setExpenses(await listExpenses(trip.id)), [trip.id]);
  useEffect(() => {
    load();
    getRates().then(setRates);
  }, [load]);
  useEffect(() => setSplitWith(people), [people]);

  // "Paid back" records from Settle up move money between people; they aren't trip spending.
  const spending = useMemo(() => expenses.filter(isSpending), [expenses]);
  const total = useMemo(
    () => sumInCurrency(spending.map(e => ({ amount: e.amount, currency: e.currency })), tripCurrency, rates?.rates ?? null),
    [spending, tripCurrency, rates]
  );

  const byCategory = useMemo(() => {
    const out: Record<string, number> = {};
    for (const e of spending) {
      const v = sumInCurrency([{ amount: e.amount, currency: e.currency }], tripCurrency, rates?.rates ?? null).total;
      out[e.category] = (out[e.category] ?? 0) + v;
    }
    return Object.entries(out).sort((a, b) => b[1] - a[1]);
  }, [spending, tripCurrency, rates]);

  // Settle up separately per currency — never silently mix exchange rates into debts.
  const settlements = useMemo(() => {
    if (!CREW_ENABLED) return [];
    const byCur = new Map<string, LocalExpense[]>();
    for (const e of expenses) byCur.set(e.currency, [...(byCur.get(e.currency) ?? []), e]);
    return [...byCur.entries()]
      .map(([cur, list]) => ({
        currency: cur,
        transfers: settleUp(
          computeBalances(
            list.map(e => ({ amount: e.amount, ...view(e) }))
          )
        ),
      }))
      .filter(s => s.transfers.length);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, authorNames, myNames]);

  // A quick second tap on Add (before the panel closes) must not save the expense twice.
  const adding = useRef(false);
  const add = async () => {
    const value = parseAmount(amount);
    if (value === null || adding.current) return;
    adding.current = true;
    const now = new Date().toISOString();
    try {
      if (editing) {
        // Who paid and how it's split stay as they were; the amount, words, category and day change.
        await upsertExpense({ ...editing, amount: Math.round(value * 100) / 100, category, note: note.trim() || null, spent_on: day, sync_status: 'pending', updated_at: now });
      } else await upsertExpense({
        id: uuid(),
        trip_id: trip.id,
        category,
        amount: Math.round(value * 100) / 100,
        currency,
        note: note.trim() || null,
        spent_on: day, // a local day ("2026-08-14"), never the UTC one
        paid_by: paidBy === ME ? null : paidBy,
        split_with: JSON.stringify(companions.length ? splitWith : []),
        sync_status: 'pending',
        updated_at: now,
      });
      setAmount('');
      setNote('');
      setCategory('other');
      setFormOpen(false);
      if (!editing) void track('expense_added');
      setEditing(null);
    } catch (e) {
      upiToast(userMessage(e, 'Could not save the expense. Try again.'));
      return;
    } finally {
      adding.current = false;
    }
    await load();
    onChanged();
  };

  // Settle up: record that someone paid their share back (one tap, confirmed; can't be sent twice).
  const paying = useRef(false);
  const markPaid = (t: { from: string; to: string; amount: number }, cur: string) =>
    Alert.alert('Mark as paid?', `${personLabel(t.from)} paid ${personLabel(t.to)} ${formatMoney(t.amount, cur)}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark paid',
        onPress: async () => {
          if (paying.current) return;
          paying.current = true;
          try {
            const s = settlementFor(t);
            const now = new Date().toISOString();
            await upsertExpense({
              id: uuid(),
              trip_id: trip.id,
              category: SETTLEMENT,
              amount: s.amount,
              currency: cur,
              note: `${personLabel(t.from)} paid ${personLabel(t.to)} back`,
              spent_on: toDayString(new Date()), // the local day (the ISO string is UTC: wrong before 5:30 am in India)
              paid_by: s.paidBy,
              split_with: JSON.stringify(s.splitWith),
              sync_status: 'pending',
              updated_at: now,
            });
            await load();
            onChanged();
          } finally {
            paying.current = false;
          }
        },
      },
    ]);

  const openAdd = () => {
    setEditing(null);
    setAmount('');
    setNote('');
    setCategory('other');
    setDay(defaultExpenseDay(trip.starts_on, trip.ends_on));
    setFormOpen(true);
  };
  /** Tap an expense: the same panel, filled in, to change it (or delete it). */
  const openEdit = (e: LocalExpense) => {
    if (e.category === SETTLEMENT) return remove(e); // a "paid back" record is only undone, not edited
    setEditing(e);
    setAmount(String(e.amount));
    setNote(e.note ?? '');
    setCategory(e.category);
    setDay(e.spent_on ?? toDayString(new Date(e.updated_at)));
    setFormOpen(true);
  };

  const remove = (e: LocalExpense) =>
    Alert.alert('Delete expense?', `${e.note || categoryLabel(e.category)} · ${formatMoney(e.amount, e.currency, { exact: true })}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setFormOpen(false);
          setEditing(null);
          try {
            await deleteExpense(e.id);
          } catch (err) {
            upiToast(userMessage(err, 'Could not delete the expense. Try again.'));
            return;
          }
          await load();
          onChanged();
        },
      },
    ]);

  const budget = trip.budget_total ?? 0;

  // Expenses by day, newest day first.
  const byDay = useMemo(() => {
    const map = new Map<string, LocalExpense[]>();
    for (const e of expenses) {
      const day = e.spent_on ?? toDayString(new Date(e.updated_at));
      map.set(day, [...(map.get(day) ?? []), e]);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [expenses]);
  const dayHeading = (day: string) => {
    const today = toDayString(new Date());
    const yesterday = toDayString(new Date(Date.now() - 86400000));
    return day === today ? 'Today' : day === yesterday ? 'Yesterday' : formatDay(day, { weekday: true });
  };

  const saveBudget = async () => {
    if (amountProblem(budgetText)) return;
    const value = Number(typedAmount(budgetText));
    try {
      await updateTrip(trip.id, { budget_total: value > 0 ? Math.round(value) : null });
    } catch (err) {
      upiToast(userMessage(err, 'Could not save the budget. Try again.'));
      return;
    }
    setBudgetOpen(false);
    onChanged();
  };
  const used = budget > 0 ? total.total / budget : 0;

  const openBudget = () => {
    setBudgetText(budget > 0 ? String(budget) : '');
    setBudgetOpen(true);
  };
  // No budget yet: tapping anywhere on the card sets one (the pencil still works too).
  const tapToSet = !readOnly && budget <= 0;

  return (
    <View>
      <Pressable
        disabled={!tapToSet}
        onPress={openBudget}
        // No button role: the card holds the pencil and arrow buttons (screen readers use the pencil).
        accessible={false}
        style={({ pressed }) => ({ backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, opacity: pressed ? 0.85 : 1 })}
      >
        {/* The money spent is the title; the bar below runs from 0 to the budget. */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="displaySmall" style={{ fontWeight: '900', flex: 1 }} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={`${formatMoney(total.total, tripCurrency)} spent`}>
            {formatMoney(total.total, tripCurrency)}
          </Text>
          {readOnly ? null : (
            <IconButton
              icon="pencil-outline"
              size={20}
              iconColor={colors.primary}
              onPress={openBudget}
              accessibilityLabel={budget > 0 ? 'Edit budget' : 'Set budget'}
              style={{ margin: 0 }}
            />
          )}
          {byCategory.length ? (
            // Spending by category is open by default; the arrow folds it away.
            <IconButton
              icon={showCategories ? 'chevron-up' : 'chevron-down'}
              size={22}
              onPress={() => setShowCategories(v => !v)}
              accessibilityLabel={showCategories ? 'Hide spending by category' : 'Show spending by category'}
              style={{ margin: 0 }}
            />
          ) : null}
        </View>
        {budget > 0 ? (
          <View
            accessible
            accessibilityLabel={used > 1 ? `${formatMoney(total.total - budget, tripCurrency)} over the ${formatMoney(budget, tripCurrency)} budget` : `${formatMoney(budget - total.total, tripCurrency)} left of the ${formatMoney(budget, tripCurrency)} budget`}
          >
            <Meter accessibilityLabel={`Budget used: ${Math.round(used * 100)} percent`} progress={Math.min(1, used)} color={used > 1 ? colors.danger : used > 0.85 ? colors.warning : colors.primary} height={8} style={{ marginTop: 10 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>{formatMoney(0, tripCurrency)}</Text>
              <Text style={{ color: used > 1 ? colors.danger : colors.muted, fontSize: 13, fontWeight: '600' }}>{formatMoney(budget, tripCurrency)}</Text>
            </View>
          </View>
        ) : null}
        {budget <= 0 ? (
          <Text style={{ color: colors.muted, marginTop: 8, fontSize: 13 }}>{readOnly ? 'No budget set for this journey.' : 'No budget yet. Tap here to set one.'}</Text>
        ) : null}
        {total.unconverted.length ? (
          <Notice tone="warning" text={`${total.unconverted.join(', ')} not included — connect once to download exchange rates.`} />
        ) : rates && expenses.some(e => e.currency !== tripCurrency) ? (
          <Text style={{ color: colors.muted, fontSize: 11, marginTop: 6 }}>
            Converted with {rates.source} rates from {timeAgoPhrase(rates.fetchedAt)}.
          </Text>
        ) : null}
        {byCategory.length && showCategories ? (
          <View style={{ marginTop: 12, gap: 6 }}>
            {byCategory.map(([cat, v]) => (
              <View key={cat} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name={categoryIcon(cat)} size={16} color={colors.onSurfaceVariant} />
                <Text style={{ width: 88 }} numberOfLines={1}>{categoryLabel(cat)}</Text>
                <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceVariant, overflow: 'hidden' }}>
                  <View style={{ width: `${total.total ? Math.max(4, (v / total.total) * 100) : 0}%`, height: 8, backgroundColor: colors.primary }} />
                </View>
                <Text style={{ width: 84, textAlign: 'right', fontSize: 12 }}>{formatMoney(v, tripCurrency, { compact: true })}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Pressable>

      {readOnly ? null : (
        <Button mode="contained" icon="plus" onPress={openAdd} style={{ marginTop: 14 }} contentStyle={{ height: 48 }}>
          Add expense
        </Button>
      )}

      {settlements.length ? (
        <View style={{ backgroundColor: colors.surfaceVariant, borderRadius: 18, padding: 16, marginTop: 16 }}>
          <Pressable onPress={() => setShowSettle(v => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Settle up</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {settlements.reduce((n, s) => n + s.transfers.length, 0)} payment{settlements.reduce((n, s) => n + s.transfers.length, 0) === 1 ? '' : 's'} square everyone up
              </Text>
            </View>
            <Icon name={showSettle ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
          </Pressable>
          {showSettle && settlements.map(s =>
            s.transfers.map((t, i, arr) => (
              <View
                key={`${s.currency}-${t.from}-${t.to}`}
                style={{ paddingVertical: 8, borderBottomWidth: i === arr.length - 1 ? 0 : 1, borderBottomColor: colors.border, gap: 6 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontWeight: '700' }} numberOfLines={1}>{personLabel(t.from)}</Text>
                  <Icon name="arrow-right" size={16} color={colors.muted} />
                  <Text style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>{personLabel(t.to)}</Text>
                  <Text style={{ fontWeight: '800', color: colors.secondary }}>{formatMoney(t.amount, s.currency)}</Text>
                  {/* Between two other people (or not in rupees): just "Paid", on the same line. */}
                  {readOnly || (s.currency === 'INR' && (t.from === ME || t.to === ME)) ? null : (
                    <Button compact mode="outlined" onPress={() => markPaid(t, s.currency)} accessibilityLabel={`Mark ${personLabel(t.from)} paid ${personLabel(t.to)}`}>
                      Paid
                    </Button>
                  )}
                </View>
                {readOnly || !(s.currency === 'INR' && (t.from === ME || t.to === ME)) ? null : (
                  // UPI for rupees: "Pay" when you owe, "Request" when you're owed. "Paid" records it.
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                    {s.currency === 'INR' && t.from === ME ? (
                      <Button compact mode="contained" icon="cellphone-arrow-down" onPress={() => openUpi('pay', t)} accessibilityLabel={`Pay ${personLabel(t.to)} with UPI`}>
                        Pay with UPI
                      </Button>
                    ) : null}
                    {s.currency === 'INR' && t.to === ME ? (
                      <Button compact mode="contained-tonal" icon="send-outline" onPress={() => openUpi('request', t)} accessibilityLabel={`Ask ${personLabel(t.from)} to pay with UPI`}>
                        Request
                      </Button>
                    ) : null}
                    <Button compact mode="outlined" onPress={() => markPaid(t, s.currency)} accessibilityLabel={`Mark ${personLabel(t.from)} paid ${personLabel(t.to)}`}>
                      Paid
                    </Button>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      ) : null}

      {expenses.length ? (
        <View style={{ backgroundColor: colors.surfaceVariant, borderRadius: 18, padding: 16, marginTop: 16 }}>
          <Pressable onPress={() => setShowExpenses(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: showExpenses }} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Expenses</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}{readOnly ? '' : ' · tap one to change it'}
              </Text>
            </View>
            <Icon name={showExpenses ? 'chevron-up' : 'chevron-down'} size={22} color={colors.muted} />
          </Pressable>
          {showExpenses ? (
            <View style={{ marginTop: 6 }}>
            {/* Grouped by day, newest first, so the list reads like a statement. */}
            {byDay.map(([day, list]) => (
              <View key={day} style={{ marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, marginBottom: 2 }}>
                  <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4 }}>{dayHeading(day).toUpperCase()}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>
                    {formatMoney(sumInCurrency(list.filter(isSpending).map(e => ({ amount: e.amount, currency: e.currency })), tripCurrency, rates?.rates ?? null).total, tripCurrency)}
                  </Text>
                </View>
                {list.map(e => {
                  const split = parseSplitWith(e.split_with);
                  return (
                    <Pressable
                      key={e.id}
                      disabled={readOnly}
                      onPress={() => openEdit(e)}
                      onLongPress={() => remove(e)}
                      accessibilityRole={readOnly ? undefined : 'button'}
                      accessibilityHint={readOnly ? undefined : e.category === SETTLEMENT ? 'Undo this payment' : 'Change or delete this expense'}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name={e.category === SETTLEMENT ? 'handshake-outline' : categoryIcon(e.category)} size={18} color={colors.onPrimaryContainer} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '600' }} numberOfLines={1}>{e.note || categoryLabel(e.category)}</Text>
                        <Text style={{ color: colors.muted, fontSize: 12 }}>
                          {/* The category under a note, unless the note is just the category's name. */}
                          {CREW_ENABLED && (view(e).paidBy || companions.length) ? '' : e.note && e.note.trim() !== categoryLabel(e.category) ? categoryLabel(e.category) : ''}
                          {!CREW_ENABLED ? '' : view(e).paidBy ? `Paid by ${firstName(view(e).paidBy!)}` : companions.length || e.author_id ? 'Paid by you' : ''}
                          {CREW_ENABLED && split.length > 1 ? ` · split ${split.length} ways` : ''}
                        </Text>
                      </View>
                      <Text style={{ fontWeight: '800' }}>{formatMoney(e.amount, e.currency, { exact: true })}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {/* Pay or request one Settle up payment over UPI: the amount, the UPI ID, then the UPI app. */}
      <Sheet
        visible={!!upiSheet}
        onDismiss={() => setUpiSheet(null)}
        title={upiSheet?.kind === 'pay' ? `Pay ${firstName(personLabel(upiSheet.who))}` : `Ask ${upiSheet ? firstName(personLabel(upiSheet.who)) : ''} to pay`}
      >
        {upiSheet ? (
          <View>
            <Text style={{ fontSize: 36, fontWeight: '900', color: colors.secondary }} accessibilityLabel={`Amount ${formatMoney(upiSheet.t.amount, 'INR')}`}>
              {formatMoney(upiSheet.t.amount, 'INR')}
            </Text>
            <Text style={{ color: colors.muted, marginBottom: 14 }}>{trip.title}</Text>
            <SheetTextInput
              mode="outlined"
              label={upiSheet.kind === 'pay' ? `${firstName(personLabel(upiSheet.who))}\u2019s UPI ID` : 'Your UPI ID'}
              placeholder="name@okaxis"
              value={upiText}
              onChangeText={setUpiText}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              error={!!upiText.trim() && !isValidUpiId(upiText)}
            />
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>
              {`${upiSheet.kind === 'pay' ? 'Saved on this phone for next time.' : 'Your friend pays this ID from the link you send.'} It\u2019s shown in GPay, PhonePe or Paytm under your profile.`}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
              {upiSheet.kind === 'pay'
                ? 'Wayfare never handles money. Your UPI app gets the ID, amount and the journey\u2019s name as the note, and you confirm the payment there.'
                : 'Wayfare never handles money. The link carries your UPI ID, the amount and the journey\u2019s name as the note.'}
            </Text>
            <Button
              mode={upiOpened ? 'outlined' : 'contained'}
              icon={upiSheet.kind === 'pay' ? 'cellphone-arrow-down' : 'send-outline'}
              disabled={!isValidUpiId(upiText)}
              onPress={sendUpi}
              style={{ marginTop: 16 }}
              contentStyle={{ height: 48 }}
            >
              {upiSheet.kind === 'pay' ? (upiOpened ? 'Open UPI app again' : 'Open UPI app') : 'Send request'}
            </Button>
            <Button
              mode={upiOpened ? 'contained' : 'text'}
              icon="check"
              onPress={() => {
                const t = upiSheet.t;
                setUpiSheet(null);
                markPaid(t, 'INR');
              }}
              style={{ marginTop: 8 }}
              contentStyle={{ height: 44 }}
            >
              {upiSheet.kind === 'pay' ? 'I\u2019ve paid, mark as paid' : 'They\u2019ve paid, mark as paid'}
            </Button>
            {upiSheet.kind === 'pay' ? (
              <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>Your UPI app asks for your PIN. Wayfare never sees or handles the payment.</Text>
            ) : null}
          </View>
        ) : null}
      </Sheet>
      {/* Add expense: slides up with the amount ready to type; the panel rises with the keyboard. */}
      <Sheet visible={formOpen} onDismiss={() => { setFormOpen(false); setEditing(null); }} title={editing ? 'Edit expense' : 'Add expense'}>
        <SheetTextInput
          mode="outlined"
          label={`Amount (${editing?.currency ?? tripCurrency})`}
          value={amount}
          onChangeText={t => setAmount(typedAmount(t))}
          keyboardType="decimal-pad"
          autoFocus={!editing}
          maxLength={14}
          error={Boolean(amountProblem(amount))}
        />
        {amountProblem(amount) ? <Text style={{ color: colors.error, fontSize: 12, marginTop: 6 }}>{amountProblem(amount)}</Text> : null}
        <SheetTextInput mode="outlined" label="What for (optional)" value={note} onChangeText={setNote} style={{ marginTop: 10 }} maxLength={80} />
        <View style={{ marginTop: 12 }}>
          <ChipSelect
            scroll
            options={EXPENSE_CATEGORIES}
            value={category}
            onChange={c => {
              setCategory(c);
              setNote(n => noteAfterCategoryPick(n, c));
            }}
          />
        </View>
        <View style={{ marginTop: 12 }}>
          <WhenPicker startsOn={trip.starts_on} endsOn={trip.ends_on} day={day} onDay={setDay} />
        </View>
        {companions.length && !editing ? (
          <View style={{ marginTop: 12, gap: 8 }}>
            <Text style={{ fontWeight: '700' }}>Paid by</Text>
            <ChipSelect scroll options={people.map(p => ({ value: p, label: personLabel(p) }))} value={paidBy} onChange={setPaidBy} />
            <Text style={{ fontWeight: '700' }}>Split between</Text>
            <ChipSelect multi options={people.map(p => ({ value: p, label: personLabel(p) }))} value={splitWith} onChange={setSplitWith} />
          </View>
        ) : CREW_ENABLED && !editing ? (
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 10 }}>Add companions to this journey (Edit) to split costs.</Text>
        ) : null}
        <Button mode="contained" icon="check" onPress={add} disabled={parseAmount(amount) === null || (!editing && companions.length > 0 && !splitWith.length)} style={{ marginTop: 16 }} contentStyle={{ height: 48 }}>
          {editing ? 'Save' : 'Add'} {parseAmount(amount) !== null ? formatMoney(parseAmount(amount)!, editing?.currency ?? currency, { exact: true }) : 'expense'}
        </Button>
        {editing ? (
          <Button textColor={colors.danger} icon="delete-outline" onPress={() => remove(editing)} style={{ marginTop: 6 }}>
            Delete expense
          </Button>
        ) : null}
      </Sheet>
      <Sheet visible={budgetOpen} onDismiss={() => setBudgetOpen(false)} title="Expected budget" subtitle="Leave it empty to remove the budget.">
        <SheetTextInput
          mode="outlined"
          label={`Budget (${tripCurrency})`}
          value={budgetText}
          onChangeText={t => setBudgetText(typedAmount(t))}
          keyboardType="decimal-pad"
          autoFocus
          maxLength={14}
          error={Boolean(amountProblem(budgetText))}
        />
        {amountProblem(budgetText) ? <Text style={{ color: colors.error, fontSize: 12, marginTop: 6 }}>{amountProblem(budgetText)}</Text> : null}
        <Button mode="contained" onPress={saveBudget} style={{ marginTop: 14 }} contentStyle={{ height: 46 }}>
          Save budget
        </Button>
      </Sheet>
    </View>
  );
}
