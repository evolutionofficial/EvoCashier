import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useCart } from '../features/kasir/CartContext';
import type { Discount } from '../domain/cart';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { colors, fontSize, spacing } from '../theme';
import { formatRupiah } from '../utils/format';
import { formatQty, parseQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirKeranjang'>;
type DiscountType = Discount['type'];

/** Turns the discount inputs into a discount, or an error message when the percent is out of range. */
function discountFrom(
  type: DiscountType,
  amount: number | null,
  percentText: string,
): { discount: Discount | undefined; error: string | null } {
  if (type === 'amount') {
    return {
      discount: amount !== null && amount > 0 ? { type: 'amount', value: amount } : undefined,
      error: null,
    };
  }
  if (percentText.trim() === '') {
    return { discount: undefined, error: null };
  }
  const value = parseQty(percentText);
  if (value === null || value < 0 || value > 100) {
    return { discount: undefined, error: 'Diskon persen harus antara 0 dan 100' };
  }
  return {
    discount: value > 0 ? { type: 'percent', value } : undefined,
    error: null,
  };
}

export function KasirKeranjangScreen({ navigation }: Props) {
  const cart = useCart();
  const [editing, setEditing] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const initial = cart.discount;
  const [dType, setDType] = useState<DiscountType>(initial?.type ?? 'amount');
  const [dAmount, setDAmount] = useState<number | null>(
    initial?.type === 'amount' ? initial.value : null,
  );
  const [dPercent, setDPercent] = useState(
    initial?.type === 'percent' ? formatQty(initial.value) : '',
  );

  const check = discountFrom(dType, dAmount, dPercent);

  const applyDiscount = (type: DiscountType, amount: number | null, percentText: string) => {
    cart.setDiscount(discountFrom(type, amount, percentText).discount);
  };

  const changeLine = (fn: () => void) => {
    // Line indexes shift when lines are removed or merged, so the note editor is closed.
    setEditing(null);
    fn();
  };

  if (cart.lines.length === 0) {
    return (
      <Screen>
        <EmptyState
          title="Keranjang kosong"
          message="Pilih menu di kasir untuk mengisi keranjang."
          actionLabel="Kembali ke kasir"
          onAction={() => navigation.goBack()}
        />
      </Screen>
    );
  }

  const { totals } = cart;

  return (
    <Screen>
      {cart.lines.map((line, i) => (
        <Card key={`${line.productId}-${i}`}>
          <View style={styles.lineHead}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Catatan untuk ${line.name}`}
              onPress={() => {
                setEditing(i);
                setNoteDraft(line.note ?? '');
              }}
              style={({ pressed }) => [styles.lineName, pressed && styles.pressed]}
            >
              <Text style={styles.name}>{line.name}</Text>
              <Text style={styles.muted}>{line.note ? `* ${line.note}` : 'Ketuk untuk catatan'}</Text>
            </Pressable>
            <Text style={styles.lineTotal}>{formatRupiah(line.unitPrice * line.qty)}</Text>
          </View>

          {editing === i ? (
            <View style={styles.noteEditor}>
              <TextField
                label="Catatan item"
                value={noteDraft}
                onChangeText={setNoteDraft}
                placeholder="Contoh: tanpa gula"
              />
              <Button
                title="Simpan catatan"
                variant="secondary"
                onPress={() => changeLine(() => cart.setNote(i, noteDraft))}
              />
            </View>
          ) : null}

          <View style={styles.lineActions}>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Kurangi"
                onPress={() => changeLine(() => cart.setQty(i, line.qty - 1))}
                style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
              >
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.qty}>{line.qty}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tambah"
                onPress={() => changeLine(() => cart.setQty(i, line.qty + 1))}
                style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
              >
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => changeLine(() => cart.remove(i))}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text style={styles.danger}>Hapus</Text>
            </Pressable>
          </View>
        </Card>
      ))}

      <Card>
        <Text style={styles.section}>Diskon</Text>
        <View style={styles.chipRow}>
          <Chip
            label="Rp"
            selected={dType === 'amount'}
            onPress={() => {
              setDType('amount');
              applyDiscount('amount', dAmount, dPercent);
            }}
          />
          <Chip
            label="%"
            selected={dType === 'percent'}
            onPress={() => {
              setDType('percent');
              applyDiscount('percent', dAmount, dPercent);
            }}
          />
        </View>
        {dType === 'amount' ? (
          <MoneyInput
            label="Nilai diskon (Rp)"
            value={dAmount}
            onChange={(v) => {
              setDAmount(v);
              applyDiscount('amount', v, dPercent);
            }}
          />
        ) : (
          <QtyInput
            label="Nilai diskon (%)"
            value={dPercent}
            placeholder="0"
            error={check.error}
            onChangeText={(text) => {
              setDPercent(text);
              applyDiscount('percent', dAmount, text);
            }}
          />
        )}
      </Card>

      <Card>
        <MoneyInput
          label="Biaya tambahan"
          hint="Kemasan, ongkir, dll"
          value={cart.extraFee === 0 ? null : cart.extraFee}
          onChange={(v) => cart.setExtraFee(v ?? 0)}
        />
        <TextField
          label="Catatan transaksi"
          value={cart.note}
          onChangeText={cart.setSaleNote}
          placeholder="Opsional"
        />
      </Card>

      <Card>
        <SummaryRow label="Subtotal" value={formatRupiah(totals.subtotal)} />
        {totals.discountAmount > 0 ? (
          <SummaryRow label="Diskon" value={formatRupiah(-totals.discountAmount)} />
        ) : null}
        {totals.extraFee > 0 ? (
          <SummaryRow label="Biaya tambahan" value={formatRupiah(totals.extraFee)} />
        ) : null}
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatRupiah(totals.total)}</Text>
        </View>
      </Card>

      <Button
        title="Bayar"
        disabled={check.error !== null}
        onPress={() => navigation.navigate(ROUTES.KasirBayar)}
      />
    </Screen>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lineHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  lineName: {
    flex: 1,
    gap: spacing.xs,
  },
  name: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  lineTotal: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  noteEditor: {
    gap: spacing.sm,
  },
  lineActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  stepText: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.primary,
  },
  qty: {
    minWidth: 32,
    textAlign: 'center',
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  danger: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  section: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryLabel: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  summaryValue: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  totalLabel: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  totalValue: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.7,
  },
});
