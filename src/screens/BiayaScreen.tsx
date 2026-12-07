import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { MoneyInput } from '../components/ui/MoneyInput';
import { ListScreen } from '../components/ui/ListScreen';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import { useFocusLoad } from '../hooks/useFocusLoad';
import {
  createExpense,
  deleteExpense,
  EXPENSE_CATEGORIES,
  expenseTotal,
  expenseTotalsByCategory,
  listExpenses,
  payExpense,
  updateExpense,
  type ExpenseRow,
} from '../repo/expenseRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';
import { AppModal } from '../components/ui/AppModal';

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const OTHER = 'Lainnya';

interface Month {
  year: number;
  month: number; // 1 to 12
}

function monthRange({ year, month }: Month): { from: string; to: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  const last = new Date(year, month, 0).getDate();
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(last)}`,
  };
}

function stepMonth(m: Month, delta: number): Month {
  const index = m.year * 12 + (m.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function currentMonth(): Month {
  const iso = nowIso();
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
}

interface MonthData {
  rows: ExpenseRow[];
  total: number;
  byCategory: { category: string; amount: number }[];
}

type Sheet = { mode: 'detail'; row: ExpenseRow } | { mode: 'form'; row: ExpenseRow | null } | null;

export function BiayaScreen() {
  const db = useDb();
  const [month, setMonth] = useState<Month>(currentMonth);
  const range = monthRange(month);
  const { data, loading, error, reload } = useFocusLoad<MonthData>(
    async () => ({
      rows: await listExpenses(db, range),
      total: await expenseTotal(db, range),
      byCategory: await expenseTotalsByCategory(db, range),
    }),
    [db, range.from, range.to],
  );
  const [sheet, setSheet] = useState<Sheet>(null);

  const maxCategory = Math.max(1, ...(data?.byCategory.map((c) => c.amount) ?? [1]));

  return (
    <View style={styles.root}>
      <ListScreen
        data={data?.rows ?? []}
        keyExtractor={(r) => String(r.id)}
        header={
          <>
            <View style={styles.monthRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" onPress={() => setMonth((m) => stepMonth(m, -1))} style={styles.navButton}>
                <Text style={styles.navText}>‹</Text>
              </Pressable>
              <Text style={styles.monthLabel}>
                {MONTHS_ID[month.month - 1]} {month.year}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" onPress={() => setMonth((m) => stepMonth(m, 1))} style={styles.navButton}>
                <Text style={styles.navText}>›</Text>
              </Pressable>
            </View>

            <Card>
              <Text style={styles.label}>Total biaya bulan ini</Text>
              <Text style={styles.big}>{formatRupiah(data?.total ?? 0)}</Text>
            </Card>

            {error ? <Text style={styles.negative}>{error}</Text> : null}
            {loading && !data ? <Text style={styles.muted}>Memuat...</Text> : null}

            {data && data.byCategory.length > 0 ? (
              <Card>
                <Text style={styles.heading}>Per kategori</Text>
                {data.byCategory.map((c) => (
                  <View key={c.category} style={styles.catBlock}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.body}>{c.category}</Text>
                      <Text style={styles.body}>{formatRupiah(c.amount)}</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${Math.round((c.amount / maxCategory) * 100)}%` }]} />
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        }
        empty={
          data && data.rows.length === 0 ? (
            <EmptyState title="Belum ada biaya" message="Tekan Tambah biaya untuk mencatat." />
          ) : null
        }
        renderItem={(r) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => setSheet({ mode: 'detail', row: r })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.body}>{r.category}</Text>
              <Text style={styles.muted}>
                {formatDateID(r.spentAt)}
                {r.note ? ` • ${r.note}` : ''}
              </Text>
            </View>
            <View style={styles.end}>
              <Text style={styles.body}>{formatRupiah(r.amount)}</Text>
              {r.outstanding > 0 ? (
                <Badge text={`Sisa ${formatRupiah(r.outstanding)}`} tone="negative" />
              ) : null}
            </View>
          </Pressable>
        )}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => setSheet({ mode: 'form', row: null })}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <Text style={styles.fabText}>+ Tambah biaya</Text>
      </Pressable>

      <AppModal visible={sheet !== null} onRequestClose={() => setSheet(null)}>
        {sheet?.mode === 'detail' ? (
          <ExpenseDetail
            row={sheet.row}
            db={db}
            onEdit={() => setSheet({ mode: 'form', row: sheet.row })}
            onChanged={() => {
              setSheet(null);
              reload();
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet?.mode === 'form' ? (
          <ExpenseForm
            key={sheet.row?.id ?? 'new'}
            db={db}
            row={sheet.row}
            onSaved={() => {
              setSheet(null);
              reload();
            }}
            onClose={() => setSheet(null)}
          />
        ) : null}
      </AppModal>
    </View>
  );
}

function ExpenseDetail({
  row,
  db,
  onEdit,
  onChanged,
  onClose,
}: {
  row: ExpenseRow;
  db: Db;
  onEdit: () => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [payAmount, setPayAmount] = useState<number | null>(row.outstanding);
  const [paying, setPaying] = useState(false);
  const [removing, setRemoving] = useState(false);

  const pay = async () => {
    if (payAmount === null) return;
    setPaying(true);
    try {
      await payExpense(db, row.id, payAmount);
      onChanged();
    } catch (e) {
      showError(e);
    } finally {
      setPaying(false);
    }
  };

  const remove = () => {
    Alert.alert('Hapus biaya?', 'Biaya akan dihapus permanen.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          setRemoving(true);
          try {
            await deleteExpense(db, row.id);
            onChanged();
          } catch (e) {
            showError(e);
          } finally {
            setRemoving(false);
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <Text style={styles.title}>{row.category}</Text>
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Tanggal</Text>
          <Text style={styles.body}>{formatDateID(row.spentAt)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Jumlah</Text>
          <Text style={styles.body}>{formatRupiah(row.amount)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Sudah dibayar</Text>
          <Text style={styles.body}>{formatRupiah(row.paidAmount)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Sisa</Text>
          <Text style={row.outstanding > 0 ? styles.negative : styles.body}>
            {formatRupiah(row.outstanding)}
          </Text>
        </View>
        {row.note ? <Text style={styles.muted}>{row.note}</Text> : null}
      </Card>

      {row.outstanding > 0 ? (
        <Card>
          <MoneyInput
            label="Bayar sisa"
            value={payAmount}
            placeholder="0"
            onChange={setPayAmount}
          />
          <Button
            title={paying ? 'Menyimpan...' : 'Bayar sisa'}
            disabled={paying || removing || payAmount === null}
            onPress={pay}
          />
        </Card>
      ) : null}

      <Button title="Ubah" variant="secondary" onPress={onEdit} />
      <Button
        title={removing ? 'Menghapus...' : 'Hapus'}
        variant="danger"
        disabled={paying || removing}
        onPress={remove}
      />
      <Button title="Tutup" variant="secondary" onPress={onClose} />
    </Screen>
  );
}

function ExpenseForm({
  db,
  row,
  onSaved,
  onClose,
}: {
  db: Db;
  row: ExpenseRow | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const initialCategory = row
    ? (EXPENSE_CATEGORIES as readonly string[]).includes(row.category)
      ? row.category
      : OTHER
    : EXPENSE_CATEGORIES[0];

  const [date, setDate] = useState(row ? row.spentAt.slice(0, 10) : nowIso().slice(0, 10));
  const [category, setCategory] = useState<string>(initialCategory);
  const [customCategory, setCustomCategory] = useState(
    row && initialCategory === OTHER ? row.category : '',
  );
  const [amount, setAmount] = useState<number | null>(row ? row.amount : null);
  const [status, setStatus] = useState<'paid' | 'partial' | 'unpaid'>(
    !row ? 'paid' : row.outstanding === 0 ? 'paid' : row.paidAmount === 0 ? 'unpaid' : 'partial',
  );
  const [partialPaid, setPartialPaid] = useState<number | null>(row ? row.paidAmount : null);
  const [note, setNote] = useState(row?.note ?? '');
  const [saving, setSaving] = useState(false);

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const finalCategory = category === OTHER ? customCategory.trim() : category;
  const paidValue = status === 'paid' ? amount ?? 0 : status === 'unpaid' ? 0 : partialPaid ?? 0;
  const valid =
    dateValid &&
    finalCategory !== '' &&
    amount !== null &&
    amount > 0 &&
    paidValue >= 0 &&
    paidValue <= amount;

  const save = async () => {
    if (!valid || amount === null) return;
    setSaving(true);
    try {
      const input = {
        spentAt: `${date}T${row ? row.spentAt.slice(11) : nowIso().slice(11)}`,
        category: finalCategory,
        amount,
        paidAmount: paidValue,
        note,
      };
      if (row) {
        await updateExpense(db, row.id, input);
      } else {
        await createExpense(db, input);
      }
      onSaved();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Text style={styles.title}>{row ? 'Ubah biaya' : 'Biaya baru'}</Text>
      <TextField
        label="Tanggal"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        error={dateValid ? null : 'Format tanggal: YYYY-MM-DD'}
      />

      <Text style={styles.label}>Kategori</Text>
      <View style={styles.chips}>
        {[...EXPENSE_CATEGORIES, OTHER].map((c) => (
          <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>
      {category === OTHER ? (
        <TextField
          label="Nama kategori"
          value={customCategory}
          onChangeText={setCustomCategory}
          placeholder="Contoh: Perbaikan oven"
        />
      ) : null}

      <MoneyInput label="Jumlah" value={amount} placeholder="0" onChange={setAmount} />

      <Text style={styles.label}>Status pembayaran</Text>
      <View style={styles.chips}>
        <Chip label="Lunas" selected={status === 'paid'} onPress={() => setStatus('paid')} />
        <Chip label="Sebagian" selected={status === 'partial'} onPress={() => setStatus('partial')} />
        <Chip label="Belum dibayar" selected={status === 'unpaid'} onPress={() => setStatus('unpaid')} />
      </View>
      {status === 'partial' ? (
        <MoneyInput
          label="Jumlah yang sudah dibayar"
          value={partialPaid}
          placeholder="0"
          error={amount !== null && (partialPaid ?? 0) > amount ? 'Melebihi jumlah biaya' : null}
          onChange={setPartialPaid}
        />
      ) : null}

      <TextField label="Catatan (opsional)" value={note} onChangeText={setNote} />

      <Button title={saving ? 'Menyimpan...' : 'Simpan'} disabled={!valid || saving} onPress={save} />
      <Button title="Batal" variant="secondary" disabled={saving} onPress={onClose} />
    </Screen>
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
  end: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  navText: {
    fontSize: fontSize.heading,
    color: colors.primary,
    fontWeight: '700',
  },
  monthLabel: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  big: {
    fontSize: fontSize.big,
    fontWeight: '700',
    color: colors.text,
  },
  heading: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  title: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  catBlock: {
    gap: spacing.xs,
  },
  barTrack: {
    height: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    backgroundColor: colors.primary,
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
    gap: spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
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
  negative: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.negative,
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  fabText: {
    color: colors.primaryText,
    fontSize: fontSize.body,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
});
