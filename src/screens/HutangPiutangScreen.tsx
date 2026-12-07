import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { ListScreen } from '../components/ui/ListScreen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import type { PaymentMethod } from '../domain/stats';
import { useFocusLoad } from '../hooks/useFocusLoad';
import {
  debtTotals,
  listPayables,
  listReceivables,
  recordPayment,
  type PayableRow,
  type ReceivableRow,
} from '../repo/paymentRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { METHOD_LABEL } from '../utils/labels';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';
import { AppModal } from '../components/ui/AppModal';

type Tab = 'piutang' | 'hutang';

interface PayTarget {
  kind: 'sale' | 'purchase';
  refId: number;
  title: string;
  party: string;
  outstanding: number;
}

type DebtRow =
  | { key: string; kind: 'sale'; row: ReceivableRow }
  | { key: string; kind: 'purchase'; row: PayableRow };

const METHODS: PaymentMethod[] = ['cash', 'qris', 'transfer'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function HutangPiutangScreen() {
  const db = useDb();
  const [tab, setTab] = useState<Tab>('piutang');
  const totals = useFocusLoad(() => debtTotals(db), [db]);
  const receivables = useFocusLoad(() => listReceivables(db), [db]);
  const payables = useFocusLoad(() => listPayables(db), [db]);
  const [target, setTarget] = useState<PayTarget | null>(null);

  const reloadAll = () => {
    totals.reload();
    receivables.reload();
    payables.reload();
  };

  const listRows: DebtRow[] =
    tab === 'piutang'
      ? (receivables.data ?? []).map((r) => ({ key: `s${r.saleId}`, kind: 'sale', row: r }))
      : (payables.data ?? []).map((p) => ({ key: `p${p.purchaseId}`, kind: 'purchase', row: p }));

  const emptyState =
    tab === 'piutang'
      ? receivables.data && receivables.data.length === 0
        ? <EmptyState title="Tidak ada piutang" message="Semua kasbon sudah lunas." />
        : null
      : payables.data && payables.data.length === 0
        ? <EmptyState title="Tidak ada hutang" message="Semua nota pembelian sudah lunas." />
        : null;

  function renderSale(r: ReceivableRow) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          setTarget({
            kind: 'sale',
            refId: r.saleId,
            title: `${r.number} • ${formatDateID(r.soldAt)}`,
            party: r.customerName ?? 'Tanpa pelanggan',
            outstanding: r.outstanding,
          })
        }
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <Text style={styles.body}>{r.customerName ?? 'Tanpa pelanggan'}</Text>
          <Text style={styles.muted}>
            {r.number} • {formatDateID(r.soldAt)} • total {formatRupiah(r.total)}
          </Text>
        </View>
        <Badge text={`Sisa ${formatRupiah(r.outstanding)}`} tone="negative" />
      </Pressable>
    );
  }

  function renderPurchase(p: PayableRow) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          setTarget({
            kind: 'purchase',
            refId: p.purchaseId,
            title: `Nota ${formatDateID(p.purchasedAt)}`,
            party: p.supplierName ?? 'Tanpa pemasok',
            outstanding: p.outstanding,
          })
        }
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <Text style={styles.body}>{p.supplierName ?? 'Tanpa pemasok'}</Text>
          <Text style={styles.muted}>
            {formatDateID(p.purchasedAt)} • total {formatRupiah(p.total)}
          </Text>
        </View>
        <Badge text={`Sisa ${formatRupiah(p.outstanding)}`} tone="negative" />
      </Pressable>
    );
  }

  return (
    <View style={styles.root}>
      <ListScreen
        data={listRows}
        keyExtractor={(item) => item.key}
        header={
          <>
            <View style={styles.totalsRow}>
              <Card style={styles.flex}>
                <Text style={styles.label}>Piutang</Text>
                <Text style={styles.big}>{formatRupiah(totals.data?.receivable ?? 0)}</Text>
              </Card>
              <Card style={styles.flex}>
                <Text style={styles.label}>Hutang</Text>
                <Text style={styles.big}>{formatRupiah(totals.data?.payable ?? 0)}</Text>
              </Card>
            </View>

            <View style={styles.tabs}>
              <Chip label="Piutang" selected={tab === 'piutang'} onPress={() => setTab('piutang')} />
              <Chip label="Hutang" selected={tab === 'hutang'} onPress={() => setTab('hutang')} />
            </View>
          </>
        }
        empty={emptyState}
        renderItem={(item) =>
          item.kind === 'sale' ? renderSale(item.row) : renderPurchase(item.row)
        }
      />

      <PaymentModal
        target={target}
        onClose={() => setTarget(null)}
        onSaved={() => {
          setTarget(null);
          reloadAll();
        }}
      />
    </View>
  );
}

function PaymentModal({
  target,
  onClose,
  onSaved,
}: {
  target: PayTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const db = useDb();
  // Remounted per target so the form starts from the selected balance.
  return (
    <AppModal visible={target !== null} onRequestClose={onClose}>
      {target ? (
        <PaymentForm key={`${target.kind}-${target.refId}`} db={db} target={target} onClose={onClose} onSaved={onSaved} />
      ) : null}
    </AppModal>
  );
}

function PaymentForm({
  db,
  target,
  onClose,
  onSaved,
}: {
  db: Db;
  target: PayTarget;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState<number | null>(target.outstanding);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(nowIso().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const dateValid = DATE_RE.test(date);
  const amountValid = amount !== null && amount > 0 && amount <= target.outstanding;
  const canSave = !saving && amountValid && dateValid;

  const save = async () => {
    if (!canSave || amount === null) return;
    setSaving(true);
    try {
      await recordPayment(db, {
        kind: target.kind,
        refId: target.refId,
        method,
        amount,
        paidAt: `${date}T${nowIso().slice(11)}`,
      });
      onSaved();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.modal}>
      <Text style={styles.title}>{target.party}</Text>
      <Text style={styles.muted}>{target.title}</Text>
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.label}>Sisa</Text>
          <Text style={styles.body}>{formatRupiah(target.outstanding)}</Text>
        </View>
      </Card>

      <MoneyInput
        label="Nominal dibayar"
        value={amount}
        placeholder="0"
        error={amount !== null && amount > target.outstanding ? 'Melebihi sisa tagihan' : null}
        onChange={setAmount}
      />
      <Button
        title="Lunasi penuh"
        variant="secondary"
        disabled={saving}
        onPress={() => setAmount(target.outstanding)}
      />

      <View style={styles.tabs}>
        {METHODS.map((m) => (
          <Chip key={m} label={METHOD_LABEL[m]} selected={method === m} onPress={() => setMethod(m)} />
        ))}
      </View>

      <TextField
        label="Tanggal bayar"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        error={dateValid ? null : 'Format tanggal: YYYY-MM-DD'}
        keyboardType="numbers-and-punctuation"
      />

      <Button
        title={saving ? 'Menyimpan...' : 'Catat pembayaran'}
        disabled={!canSave}
        onPress={save}
      />
      <Button title="Tutup" variant="secondary" disabled={saving} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  totalsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  big: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  title: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  modal: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  pressed: {
    opacity: 0.7,
  },
});
