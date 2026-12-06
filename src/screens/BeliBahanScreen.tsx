import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PickerField } from '../components/ui/PickerField';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { toBase } from '../domain/units';
import type { PaymentMethod } from '../domain/stats';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import {
  getIngredient,
  listIngredients,
  type IngredientDetail,
} from '../repo/ingredientRepo';
import { UserError } from '../repo/errors';
import { createPurchase, type PurchasePaymentInput } from '../repo/purchaseRepo';
import { createSupplier, listSuppliers } from '../repo/supplierRepo';
import { colors, fontSize, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatDateID, formatRupiah, nowIso } from '../utils/format';
import { METHOD_LABEL } from '../utils/labels';
import { formatQty, formatUnitCost, parseQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'BeliBahan'>;

type PayMode = 'paid' | 'partial' | 'credit';

const PAY_MODES: { key: PayMode; label: string }[] = [
  { key: 'paid', label: 'Lunas sekarang' },
  { key: 'partial', label: 'Bayar sebagian' },
  { key: 'credit', label: 'Bayar nanti' },
];

const METHODS: PaymentMethod[] = ['cash', 'qris', 'transfer'];

interface LineItem {
  key: number;
  ingredientId: number;
  ingredientName: string;
  baseUnit: string;
  qty: number;
  unitName: string;
  qtyBase: number;
  totalPrice: number;
}

interface Draft {
  ingredient: IngredientDetail | null;
  qty: string;
  unitName: string | null;
  totalPrice: number | null;
}

const EMPTY_DRAFT: Draft = { ingredient: null, qty: '', unitName: null, totalPrice: null };

/** Factor from a unit name of this ingredient to its base unit, or null if unknown. */
function factorFor(ingredient: IngredientDetail, unitName: string): number | null {
  if (unitName === ingredient.baseUnit) return 1;
  return ingredient.units.find((u) => u.unitName === unitName)?.factorToBase ?? null;
}

/** Builds "YYYY-MM-DDTHH:mm:ss" from the typed day, month and year, keeping the current time. */
function buildPurchasedAt(day: string, month: string, year: string): string {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const valid =
    Number.isInteger(d) &&
    Number.isInteger(m) &&
    Number.isInteger(y) &&
    year.length === 4 &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= 31;
  if (valid) {
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCDate() === d && check.getUTCMonth() === m - 1) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${y}-${pad(m)}-${pad(d)}${nowIso().slice(10)}`;
    }
  }
  throw new UserError('Tanggal tidak valid');
}

export function BeliBahanScreen({ navigation }: Props) {
  const db = useDb();

  const catalog = useFocusLoad(
    async () => ({
      ingredients: await listIngredients(db),
      suppliers: await listSuppliers(db),
    }),
    [db],
  );

  const [dateParts, setDateParts] = useState(() => {
    const [y, m, d] = nowIso().slice(0, 10).split('-');
    return { day: String(Number(d)), month: String(Number(m)), year: y };
  });
  const [supplierKey, setSupplierKey] = useState<string | null>(null);
  const [showNewSupplier, setShowNewSupplier] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');

  const [lines, setLines] = useState<LineItem[]>([]);
  const [nextLineKey, setNextLineKey] = useState(1);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  const [payMode, setPayMode] = useState<PayMode>('paid');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate(ROUTES.RiwayatBeli)}
          hitSlop={8}
        >
          <Text style={styles.headerAction}>Riwayat</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  const total = lines.reduce((sum, l) => sum + l.totalPrice, 0);

  let datePreview = 'Tanggal belum valid';
  try {
    datePreview = formatDateID(buildPurchasedAt(dateParts.day, dateParts.month, dateParts.year));
  } catch {
    // Keep the placeholder text; save shows the real message.
  }

  // Live preview for the draft line.
  const draftQty = parseQty(draft.qty);
  const draftFactor =
    draft.ingredient && draft.unitName ? factorFor(draft.ingredient, draft.unitName) : null;
  const draftQtyBase =
    draftQty !== null && draftQty > 0 && draftFactor !== null ? toBase(draftQty, draftFactor) : null;
  const draftUnitCost =
    draftQtyBase !== null && draftQtyBase > 0 && draft.totalPrice !== null
      ? draft.totalPrice / draftQtyBase
      : null;

  async function pickIngredient(key: string) {
    try {
      const detail = await getIngredient(db, Number(key));
      setDraft((d) => ({ ...d, ingredient: detail, unitName: detail.baseUnit }));
    } catch (e) {
      showError(e);
    }
  }

  function addLine() {
    try {
      const ing = draft.ingredient;
      if (!ing || !draft.unitName) throw new UserError('Pilih bahan dan satuan');
      if (draftQty === null || draftQty <= 0) throw new UserError('Jumlah harus lebih dari 0');
      if (draft.totalPrice === null) throw new UserError('Isi total harga');
      const factor = factorFor(ing, draft.unitName);
      if (factor === null) throw new UserError('Satuan tidak dikenal untuk bahan ini');
      setLines((prev) => [
        ...prev,
        {
          key: nextLineKey,
          ingredientId: ing.id,
          ingredientName: ing.name,
          baseUnit: ing.baseUnit,
          qty: draftQty,
          unitName: draft.unitName as string,
          qtyBase: toBase(draftQty, factor),
          totalPrice: draft.totalPrice as number,
        },
      ]);
      setNextLineKey((k) => k + 1);
      setDraft(EMPTY_DRAFT);
      setDraftOpen(false);
    } catch (e) {
      showError(e);
    }
  }

  async function saveNewSupplier() {
    try {
      const id = await createSupplier(db, { name: newSupplierName, phone: newSupplierPhone });
      setSupplierKey(String(id));
      setShowNewSupplier(false);
      setNewSupplierName('');
      setNewSupplierPhone('');
      catalog.reload();
    } catch (e) {
      showError(e);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const purchasedAt = buildPurchasedAt(dateParts.day, dateParts.month, dateParts.year);

      let payment: PurchasePaymentInput | undefined;
      if (payMode === 'paid' && total > 0) {
        payment = { method, amount: total };
      } else if (payMode === 'partial') {
        if (payAmount === null) throw new UserError('Isi jumlah yang dibayar');
        payment = { method, amount: payAmount };
      }

      await createPurchase(db, {
        purchasedAt,
        supplierId: supplierKey === null ? undefined : Number(supplierKey),
        items: lines.map((l) => ({
          ingredientId: l.ingredientId,
          qty: l.qty,
          unitName: l.unitName,
          totalPrice: l.totalPrice,
        })),
        payment,
      });

      Alert.alert('Tersimpan', 'Nota pembelian sudah disimpan.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  const ingredientItems = (catalog.data?.ingredients ?? []).map((i) => ({
    key: String(i.id),
    label: i.name,
    hint: `Sisa ${formatQty(i.stockQty)} ${i.baseUnit}`,
  }));
  const supplierItems = (catalog.data?.suppliers ?? []).map((s) => ({
    key: String(s.id),
    label: s.name,
    hint: s.phone ?? undefined,
  }));
  const supplierName =
    supplierItems.find((s) => s.key === supplierKey)?.label ?? null;

  const unitItems = draft.ingredient
    ? [
        { key: draft.ingredient.baseUnit, label: `${draft.ingredient.baseUnit} (satuan dasar)` },
        ...draft.ingredient.units.map((u) => ({
          key: u.unitName,
          label: u.unitName,
          hint: `1 ${u.unitName} = ${formatQty(u.factorToBase)} ${draft.ingredient?.baseUnit ?? ''}`,
        })),
      ]
    : [];

  return (
    <Screen>
      <Card>
        <Text style={styles.sectionTitle}>Tanggal</Text>
        <View style={styles.dateRow}>
          <View style={styles.dateCell}>
            <QtyInput
              label="Tanggal"
              value={dateParts.day}
              onChangeText={(v) => setDateParts((p) => ({ ...p, day: v }))}
            />
          </View>
          <View style={styles.dateCell}>
            <QtyInput
              label="Bulan"
              value={dateParts.month}
              onChangeText={(v) => setDateParts((p) => ({ ...p, month: v }))}
            />
          </View>
          <View style={styles.dateCellWide}>
            <QtyInput
              label="Tahun"
              value={dateParts.year}
              onChangeText={(v) => setDateParts((p) => ({ ...p, year: v }))}
            />
          </View>
        </View>
        <Text style={styles.hint}>{datePreview}</Text>
      </Card>

      <Card>
        <PickerField
          label="Pemasok (opsional)"
          displayValue={supplierName}
          placeholder="Tanpa pemasok"
          items={supplierItems}
          onSelect={setSupplierKey}
          footerAction={{
            label: '+ Pemasok baru',
            onPress: () => setShowNewSupplier(true),
          }}
        />
        {showNewSupplier ? (
          <View style={styles.inlineForm}>
            <TextField
              label="Nama pemasok"
              value={newSupplierName}
              onChangeText={setNewSupplierName}
              placeholder="Contoh: Toko Sumber Rejeki"
            />
            <TextField
              label="Telepon (opsional)"
              value={newSupplierPhone}
              onChangeText={setNewSupplierPhone}
              keyboardType="phone-pad"
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <Button
                  title="Simpan pemasok"
                  onPress={saveNewSupplier}
                  disabled={newSupplierName.trim() === ''}
                />
              </View>
              <View style={styles.flex}>
                <Button
                  title="Batal"
                  variant="secondary"
                  onPress={() => setShowNewSupplier(false)}
                />
              </View>
            </View>
          </View>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Item nota</Text>
        {lines.length === 0 ? <Text style={styles.muted}>Belum ada item.</Text> : null}
        {lines.map((l) => (
          <View key={l.key} style={styles.lineRow}>
            <View style={styles.flex}>
              <Text style={styles.body}>{l.ingredientName}</Text>
              <Text style={styles.muted}>
                {formatQty(l.qty)} {l.unitName} = {formatQty(l.qtyBase)} {l.baseUnit}
              </Text>
              <Text style={styles.muted}>
                {formatUnitCost(l.totalPrice / l.qtyBase)} / {l.baseUnit}
              </Text>
            </View>
            <View style={styles.lineSide}>
              <Text style={styles.body}>{formatRupiah(l.totalPrice)}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
              >
                <Text style={styles.remove}>Hapus</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {draftOpen ? (
          <View style={styles.inlineForm}>
            <PickerField
              label="Bahan"
              displayValue={draft.ingredient?.name ?? null}
              placeholder="Pilih bahan"
              items={ingredientItems}
              onSelect={pickIngredient}
            />
            {draft.ingredient ? (
              <>
                <PickerField
                  label="Satuan"
                  displayValue={draft.unitName}
                  items={unitItems}
                  onSelect={(key) => setDraft((d) => ({ ...d, unitName: key }))}
                />
                <QtyInput
                  label={`Jumlah (${draft.unitName ?? ''})`}
                  value={draft.qty}
                  placeholder="Contoh: 1,5"
                  onChangeText={(v) => setDraft((d) => ({ ...d, qty: v }))}
                />
              </>
            ) : null}
            <MoneyInput
              label="Total harga"
              value={draft.totalPrice}
              placeholder="Contoh: 20.000"
              onChange={(v) => setDraft((d) => ({ ...d, totalPrice: v }))}
            />
            {draftUnitCost !== null && draft.ingredient ? (
              <Text style={styles.hint}>
                Harga per {draft.ingredient.baseUnit}: {formatUnitCost(draftUnitCost)} /{' '}
                {draft.ingredient.baseUnit}
              </Text>
            ) : null}
            <View style={styles.row}>
              <View style={styles.flex}>
                <Button title="Masukkan ke nota" onPress={addLine} />
              </View>
              <View style={styles.flex}>
                <Button
                  title="Batal"
                  variant="secondary"
                  onPress={() => {
                    setDraft(EMPTY_DRAFT);
                    setDraftOpen(false);
                  }}
                />
              </View>
            </View>
          </View>
        ) : (
          <Button title="Tambah item" variant="secondary" onPress={() => setDraftOpen(true)} />
        )}
      </Card>

      <Card>
        <View style={styles.totalRow}>
          <Text style={styles.sectionTitle}>Total nota</Text>
          <Text style={styles.total}>{formatRupiah(total)}</Text>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Pembayaran</Text>
        <View style={styles.chipRow}>
          {PAY_MODES.map((m) => (
            <Chip
              key={m.key}
              label={m.label}
              selected={payMode === m.key}
              onPress={() => setPayMode(m.key)}
            />
          ))}
        </View>

        {payMode === 'paid' ? (
          <Text style={styles.hint}>Dibayar penuh sebesar {formatRupiah(total)}.</Text>
        ) : null}
        {payMode === 'credit' ? (
          <Text style={styles.hint}>
            Nota dicatat sebagai hutang sebesar {formatRupiah(total)}.
          </Text>
        ) : null}

        {payMode !== 'credit' ? (
          <>
            <View style={styles.chipRow}>
              {METHODS.map((m) => (
                <Chip
                  key={m}
                  label={METHOD_LABEL[m]}
                  selected={method === m}
                  onPress={() => setMethod(m)}
                />
              ))}
            </View>
            {payMode === 'partial' ? (
              <>
                <MoneyInput
                  label="Jumlah dibayar"
                  value={payAmount}
                  placeholder="Contoh: 10.000"
                  onChange={setPayAmount}
                  hint={
                    payAmount !== null && payAmount <= total
                      ? `Sisa hutang: ${formatRupiah(total - payAmount)}`
                      : undefined
                  }
                />
              </>
            ) : null}
          </>
        ) : null}
      </Card>

      <Button
        title="Simpan nota"
        onPress={save}
        disabled={lines.length === 0 || saving}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerAction: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  body: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  muted: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  remove: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
  },
  dateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  dateCell: {
    flex: 1,
  },
  dateCellWide: {
    flex: 1.5,
  },
  inlineForm: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  lineRow: {
    flexDirection: 'row',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
  },
  lineSide: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  total: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
