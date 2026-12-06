import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PickerField } from '../components/ui/PickerField';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { quickCashAmounts } from '../domain/cart';
import type { PaymentMethod } from '../domain/stats';
import { useCart } from '../features/kasir/CartContext';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { createCustomer, listCustomers } from '../repo/customerRepo';
import { UserError } from '../repo/errors';
import { createSale, type SalePaymentInput } from '../repo/saleRepo';
import { getActiveShift } from '../repo/shiftRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah, nowIso } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirBayar'>;
type Choice = PaymentMethod | 'mixed' | 'credit';

const CHOICES: { key: Choice; label: string }[] = [
  { key: 'cash', label: 'Tunai' },
  { key: 'qris', label: 'QRIS' },
  { key: 'transfer', label: 'Transfer' },
  { key: 'mixed', label: 'Campur' },
  { key: 'credit', label: 'Kasbon' },
];

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
};
const METHODS: PaymentMethod[] = ['cash', 'qris', 'transfer'];

interface MixRow {
  id: number;
  method: PaymentMethod;
  amount: number | null;
}

export function KasirBayarScreen({ navigation }: Props) {
  const db = useDb();
  const cart = useCart();
  const total = cart.totals.total;

  const [choice, setChoice] = useState<Choice>('cash');
  const [received, setReceived] = useState<number | null>(null);
  const [rows, setRows] = useState<MixRow[]>([{ id: 1, method: 'cash', amount: null }]);
  const [nextRowId, setNextRowId] = useState(2);
  const [saving, setSaving] = useState(false);

  // Hardware back is ignored while the sale is being saved, so it cannot cut the save short.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => saving);
      return () => subscription.remove();
    }, [saving]),
  );
  const [dpAmount, setDpAmount] = useState<number | null>(null);
  const [dpMethod, setDpMethod] = useState<PaymentMethod>('cash');
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);
  const customers = useFocusLoad(() => listCustomers(db), [db]);

  if (cart.lines.length === 0) {
    return (
      <Screen>
        <EmptyState
          title="Keranjang kosong"
          actionLabel="Kembali ke kasir"
          onAction={() => navigation.navigate(ROUTES.Kasir)}
        />
      </Screen>
    );
  }

  const receivedValue = received ?? 0;
  const change = choice === 'cash' ? Math.max(0, receivedValue - total) : 0;
  const mixedSum = rows.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  const mixedValid =
    rows.every((r) => r.amount !== null && r.amount > 0) && mixedSum === total;

  // Kasbon: a customer is required; an optional down payment must be above 0 and below the total.
  const dpValid = dpAmount === null || (dpAmount > 0 && dpAmount < total);
  const creditValid = cart.customerId !== null && dpValid;
  const customerName =
    customers.data?.find((c) => c.id === cart.customerId)?.name ?? null;
  const creditOwed = total - (dpAmount ?? 0);

  // A sale with a zero total needs no payment row.
  const canPay =
    !saving &&
    (total === 0 ||
      (choice === 'cash'
        ? receivedValue >= total
        : choice === 'mixed'
          ? mixedValid
          : choice === 'credit'
            ? creditValid
            : true));

  const buildPayments = (): SalePaymentInput[] => {
    if (total === 0) return [];
    if (choice === 'mixed') {
      return rows.map((r) => ({ method: r.method, amount: r.amount ?? 0 }));
    }
    if (choice === 'credit') {
      return dpAmount === null ? [] : [{ method: dpMethod, amount: dpAmount }];
    }
    // Cash is recorded as the amount applied to the sale, never the amount handed over.
    return [{ method: choice, amount: total }];
  };

  const save = async () => {
    if (!canPay) return;
    setSaving(true);
    try {
      const shift = await getActiveShift(db);
      if (!shift) {
        throw new UserError('Kasir belum dibuka');
      }
      const result = await createSale(db, {
        soldAt: nowIso(),
        customerId: cart.customerId,
        shiftId: shift.id,
        note: cart.note,
        items: cart.lines.map((l) => ({ productId: l.productId, qty: l.qty, itemNote: l.note })),
        discount: cart.discount,
        extraFee: cart.extraFee,
        payments: buildPayments(),
      });
      cart.clear();
      // Replace the payment and cart screens, so going back from the receipt returns to the cashier.
      navigation.reset({
        index: 2,
        routes: [
          { name: ROUTES.Beranda },
          { name: ROUTES.Kasir },
          { name: ROUTES.KasirStruk, params: { saleId: result.saleId, change } },
        ],
      });
    } catch (e) {
      setSaving(false);
      showError(e);
    }
  };

  const updateRow = (id: number, patch: Partial<Omit<MixRow, 'id'>>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setRows((prev) => [...prev, { id: nextRowId, method: 'cash', amount: null }]);
    setNextRowId((n) => n + 1);
  };

  const removeRow = (id: number) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const saveNewCustomer = async () => {
    setSavingCustomer(true);
    try {
      const id = await createCustomer(db, { name: newName, phone: newPhone });
      cart.setCustomerId(id);
      setAddingCustomer(false);
      setNewName('');
      setNewPhone('');
      customers.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSavingCustomer(false);
    }
  };

  const primaryLabel =
    choice === 'qris' || choice === 'transfer'
      ? 'Tandai sudah dibayar'
      : choice === 'credit'
        ? 'Simpan kasbon'
        : 'Selesai dan simpan';

  return (
    <Screen>
      <Card>
        <Text style={styles.label}>Total</Text>
        <Text style={styles.total}>{formatRupiah(total)}</Text>
      </Card>

      <View style={styles.chipRow}>
        {CHOICES.map((c) => (
          <Chip
            key={c.key}
            label={c.label}
            selected={choice === c.key}
            onPress={() => setChoice(c.key)}
          />
        ))}
      </View>

      {choice === 'cash' ? (
        <Card>
          <View style={styles.chipRow}>
            <Chip label="Uang pas" selected={received === total} onPress={() => setReceived(total)} />
            {quickCashAmounts(total).map((amount) => (
              <Chip
                key={amount}
                label={formatRupiah(amount)}
                selected={received === amount}
                onPress={() => setReceived(amount)}
              />
            ))}
          </View>
          <MoneyInput
            label="Uang diterima"
            value={received}
            placeholder="0"
            onChange={setReceived}
          />
          {receivedValue >= total ? (
            <View style={styles.row}>
              <Text style={styles.label}>Kembalian</Text>
              <Text style={styles.value}>{formatRupiah(change)}</Text>
            </View>
          ) : (
            <Text style={styles.negative}>Kurang {formatRupiah(total - receivedValue)}</Text>
          )}
        </Card>
      ) : null}

      {choice === 'qris' || choice === 'transfer' ? (
        <Card>
          <Text style={styles.hint}>
            Tandai setelah {choice === 'qris' ? 'pembayaran QRIS' : 'transfer'} benar-benar masuk.
          </Text>
        </Card>
      ) : null}

      {choice === 'credit' ? (
        <Card>
          <PickerField
            label="Pelanggan"
            displayValue={customerName}
            placeholder="Pilih pelanggan"
            items={(customers.data ?? []).map((c) => ({
              key: String(c.id),
              label: c.name,
              hint: c.phone ?? undefined,
            }))}
            onSelect={(key) => cart.setCustomerId(Number(key))}
            footerAction={{ label: '+ Pelanggan baru', onPress: () => setAddingCustomer(true) }}
          />
          {addingCustomer ? (
            <Card>
              <TextField
                label="Nama pelanggan"
                value={newName}
                onChangeText={setNewName}
                placeholder="Contoh: Bu Sari"
              />
              <TextField
                label="Telepon (opsional)"
                value={newPhone}
                onChangeText={setNewPhone}
                keyboardType="phone-pad"
              />
              <Button
                title={savingCustomer ? 'Menyimpan...' : 'Simpan pelanggan'}
                disabled={savingCustomer || newName.trim() === ''}
                onPress={saveNewCustomer}
              />
              <Button
                title="Batal"
                variant="secondary"
                disabled={savingCustomer}
                onPress={() => setAddingCustomer(false)}
              />
            </Card>
          ) : null}
          <MoneyInput
            label="Bayar di muka (DP), opsional"
            value={dpAmount}
            placeholder="0"
            error={dpValid ? null : 'DP harus lebih dari 0 dan kurang dari total'}
            onChange={setDpAmount}
          />
          {dpAmount !== null ? (
            <View style={styles.chipRow}>
              {METHODS.map((m) => (
                <Chip
                  key={m}
                  label={METHOD_LABEL[m]}
                  selected={dpMethod === m}
                  onPress={() => setDpMethod(m)}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.label}>Sisa kasbon</Text>
            <Text style={styles.value}>{formatRupiah(creditOwed)}</Text>
          </View>
          {cart.customerId === null ? (
            <Text style={styles.hint}>Pilih pelanggan dulu untuk menyimpan kasbon.</Text>
          ) : null}
        </Card>
      ) : null}

      {choice === 'mixed' ? (
        <>
          {rows.map((row, i) => (
            <Card key={row.id}>
              <View style={styles.chipRow}>
                {METHODS.map((m) => (
                  <Chip
                    key={m}
                    label={METHOD_LABEL[m]}
                    selected={row.method === m}
                    onPress={() => updateRow(row.id, { method: m })}
                  />
                ))}
              </View>
              <MoneyInput
                label={`Jumlah pembayaran ${i + 1}`}
                value={row.amount}
                placeholder="0"
                onChange={(v) => updateRow(row.id, { amount: v })}
              />
              {rows.length > 1 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => removeRow(row.id)}
                  style={({ pressed }) => [pressed && styles.pressed]}
                >
                  <Text style={styles.negative}>Hapus baris</Text>
                </Pressable>
              ) : null}
            </Card>
          ))}
          <Button title="Tambah baris pembayaran" variant="secondary" onPress={addRow} />
          <View style={styles.row}>
            <Text style={styles.label}>
              {total - mixedSum >= 0 ? 'Sisa belum terbayar' : 'Melebihi total'}
            </Text>
            <Text style={total - mixedSum >= 0 ? styles.value : styles.negative}>
              {formatRupiah(Math.abs(total - mixedSum))}
            </Text>
          </View>
        </>
      ) : null}

      <Button title={saving ? 'Menyimpan...' : primaryLabel} disabled={!canPay} onPress={save} />
      <Button
        title="Kembali ke keranjang"
        variant="secondary"
        disabled={saving}
        onPress={() => navigation.goBack()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: fontSize.body,
    color: colors.textMuted,
    fontWeight: '600',
  },
  total: {
    fontSize: fontSize.big,
    fontWeight: '700',
    color: colors.text,
  },
  value: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  hint: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
