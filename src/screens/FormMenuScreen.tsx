import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { MoneyInput } from '../components/ui/MoneyInput';
import { PickerField } from '../components/ui/PickerField';
import { QtyInput } from '../components/ui/QtyInput';
import { Screen } from '../components/ui/Screen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import { marginPercent, suggestPrice } from '../domain/costing';
import type { RootStackParamList } from '../navigation/routes';
import { listIngredients, type IngredientRow } from '../repo/ingredientRepo';
import { UserError } from '../repo/errors';
import {
  createCategory,
  createProduct,
  getProduct,
  listCategories,
  previewCost,
  setProductActive,
  updateProduct,
  type CategoryRow,
} from '../repo/productRepo';
import { getTargetMargin } from '../repo/settingsRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatPercent, formatRupiah } from '../utils/format';
import { formatQty, parseQty } from '../utils/numbers';

type Props = NativeStackScreenProps<RootStackParamList, 'FormMenu'>;

interface RecipeRow {
  ingredientId: number;
  name: string;
  baseUnit: string;
  qtyBase: number;
}

interface Preview {
  hpp: number;
  lineCosts: number[];
}

const NO_CATEGORY = 'none';

export function FormMenuScreen({ navigation, route }: Props) {
  const db = useDb();
  const id = route.params?.id;
  const isEdit = id !== undefined;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [yieldText, setYieldText] = useState('1');
  const [recipe, setRecipe] = useState<RecipeRow[]>([]);
  const [active, setActive] = useState(true);
  const [ingredients, setIngredients] = useState<IngredientRow[]>([]);
  const [targetMargin, setTargetMargin] = useState(0.4);
  const [preview, setPreview] = useState<Preview | null>(null);

  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftIngredientId, setDraftIngredientId] = useState<number | null>(null);
  const [draftQty, setDraftQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [toggling, setToggling] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Ubah Menu' : 'Tambah Menu' });
  }, [navigation, isEdit]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cats, ings, target, detail] = await Promise.all([
          listCategories(db),
          listIngredients(db),
          getTargetMargin(db),
          id === undefined ? Promise.resolve(null) : getProduct(db, id),
        ]);
        if (cancelled) return;
        setCategories(cats);
        setIngredients(ings);
        setTargetMargin(target);
        if (detail) {
          setName(detail.name);
          setCategoryId(detail.categoryId);
          setPrice(detail.price);
          setYieldText(formatQty(detail.yieldQty));
          setActive(detail.active);
          setRecipe(
            detail.recipe.map((r) => ({
              ingredientId: r.ingredientId,
              name: r.name,
              baseUnit: r.baseUnit,
              qtyBase: r.qtyBase,
            })),
          );
        }
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, id]);

  const yieldQty = parseQty(yieldText);
  const yieldValid = yieldQty !== null && yieldQty > 0;

  // Live cost preview. Nothing is written; the last valid result stays shown while typing.
  useEffect(() => {
    if (yieldQty === null || yieldQty <= 0) return;
    let cancelled = false;
    previewCost(db, {
      yieldQty,
      recipe: recipe.map((r) => ({ ingredientId: r.ingredientId, qtyBase: r.qtyBase })),
    }).then(
      (p) => {
        if (!cancelled) setPreview(p);
      },
      () => {
        if (!cancelled) setPreview(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, yieldQty, recipe]);

  const priceValue = price ?? 0;
  const hpp = preview?.hpp ?? 0;
  const margin = marginPercent(priceValue, hpp);
  const belowTarget = priceValue > 0 && margin < targetMargin;
  const suggested = hpp > 0 ? suggestPrice(hpp, targetMargin) : null;

  const draftIngredient = ingredients.find((i) => i.id === draftIngredientId) ?? null;
  const usedIds = new Set(recipe.map((r) => r.ingredientId));
  const ingredientItems = ingredients
    .filter((i) => !usedIds.has(i.id))
    .map((i) => ({ key: String(i.id), label: i.name, hint: `Satuan ${i.baseUnit}` }));
  const categoryItems = [
    { key: NO_CATEGORY, label: 'Tanpa kategori' },
    ...categories.map((c) => ({ key: String(c.id), label: c.name })),
  ];
  const categoryName =
    categoryId === null ? 'Tanpa kategori' : categories.find((c) => c.id === categoryId)?.name ?? null;

  function closeDraft() {
    setDraftOpen(false);
    setDraftIngredientId(null);
    setDraftQty('');
  }

  function addDraft() {
    try {
      if (draftIngredient === null) {
        throw new UserError('Pilih bahan dulu');
      }
      const qty = parseQty(draftQty);
      if (qty === null || qty <= 0) {
        throw new UserError('Takaran bahan harus lebih dari 0');
      }
      const ing = draftIngredient;
      setRecipe((rows) => [
        ...rows,
        { ingredientId: ing.id, name: ing.name, baseUnit: ing.baseUnit, qtyBase: qty },
      ]);
      closeDraft();
    } catch (e) {
      showError(e);
    }
  }

  async function addCategory() {
    setSavingCategory(true);
    try {
      const newId = await createCategory(db, newCategoryName);
      setCategories(await listCategories(db));
      setCategoryId(newId);
      setNewCategoryOpen(false);
      setNewCategoryName('');
    } catch (e) {
      showError(e);
    } finally {
      setSavingCategory(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      if (price === null) {
        throw new UserError('Harga jual wajib diisi');
      }
      if (yieldQty === null) {
        throw new UserError('Hasil porsi harus berupa angka');
      }
      const input = {
        name,
        categoryId,
        price,
        yieldQty,
        recipe: recipe.map((r) => ({ ingredientId: r.ingredientId, qtyBase: r.qtyBase })),
      };
      if (id === undefined) {
        await createProduct(db, input);
      } else {
        await updateProduct(db, id, input);
      }
      navigation.goBack();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  function confirmToggleActive() {
    if (id === undefined) return;
    const productId = id;
    const next = !active;
    Alert.alert(
      next ? 'Aktifkan menu' : 'Nonaktifkan menu',
      next
        ? `Tampilkan "${name}" lagi di kasir?`
        : `Menu "${name}" tidak akan tampil di kasir. Riwayat penjualan tetap tersimpan.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: next ? 'Aktifkan' : 'Nonaktifkan',
          style: next ? 'default' : 'destructive',
          onPress: async () => {
            setToggling(true);
            try {
              await setProductActive(db, productId, next);
              navigation.goBack();
            } catch (e) {
              showError(e);
            } finally {
              setToggling(false);
            }
          },
        },
      ],
    );
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.negative}>{loadError}</Text>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Memuat...</Text>
      </View>
    );
  }

  return (
    <Screen>
      <TextField
        label="Nama menu"
        value={name}
        onChangeText={setName}
        placeholder="Contoh: Roti coklat"
      />

      <PickerField
        label="Kategori"
        displayValue={categoryName}
        placeholder="Tanpa kategori"
        items={categoryItems}
        onSelect={(key) => setCategoryId(key === NO_CATEGORY ? null : Number(key))}
        footerAction={{ label: '+ Kategori baru', onPress: () => setNewCategoryOpen(true) }}
      />
      {newCategoryOpen ? (
        <Card>
          <TextField
            label="Nama kategori baru"
            value={newCategoryName}
            onChangeText={setNewCategoryName}
            placeholder="Contoh: Roti"
          />
          <View style={styles.actions}>
            <View style={styles.half}>
              <Button
                title="Batal"
                variant="secondary"
                onPress={() => {
                  setNewCategoryOpen(false);
                  setNewCategoryName('');
                }}
              />
            </View>
            <View style={styles.half}>
              <Button
                title="Simpan kategori"
                onPress={addCategory}
                disabled={savingCategory || newCategoryName.trim() === ''}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <MoneyInput
        label="Harga jual"
        value={price}
        onChange={setPrice}
        placeholder="Contoh: 5.000"
      />

      <QtyInput
        label="Hasil porsi"
        value={yieldText}
        onChangeText={setYieldText}
        placeholder="1"
        hint="Resep ini menghasilkan berapa porsi"
        error={yieldValid ? null : 'Hasil porsi harus lebih dari 0'}
      />

      <Card>
        <Text style={styles.sectionTitle}>Bahan resep</Text>
        {recipe.length === 0 ? (
          <Text style={styles.hint}>Belum ada bahan. Menu tanpa resep dihitung HPP Rp0.</Text>
        ) : null}

        {recipe.map((row, index) => (
          <View key={row.ingredientId} style={styles.lineRow}>
            <View style={styles.lineMain}>
              <Text style={styles.lineName}>{row.name}</Text>
              <Text style={styles.hint}>
                {formatQty(row.qtyBase)} {row.baseUnit}
              </Text>
            </View>
            <Text style={styles.lineCost}>{formatRupiah(preview?.lineCosts[index] ?? 0)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                setRecipe((rows) => rows.filter((r) => r.ingredientId !== row.ingredientId))
              }
            >
              <Text style={styles.remove}>Hapus</Text>
            </Pressable>
          </View>
        ))}

        {draftOpen ? (
          <View style={styles.draft}>
            <PickerField
              label="Bahan"
              displayValue={draftIngredient?.name ?? null}
              placeholder="Pilih bahan"
              items={ingredientItems}
              onSelect={(key) => setDraftIngredientId(Number(key))}
            />
            <QtyInput
              label={`Takaran dalam ${draftIngredient?.baseUnit ?? 'satuan dasar'}`}
              value={draftQty}
              onChangeText={setDraftQty}
              placeholder="Contoh: 500"
            />
            <View style={styles.actions}>
              <View style={styles.half}>
                <Button title="Batal" variant="secondary" onPress={closeDraft} />
              </View>
              <View style={styles.half}>
                <Button
                  title="Tambah ke resep"
                  onPress={addDraft}
                  disabled={draftIngredient === null}
                />
              </View>
            </View>
          </View>
        ) : (
          <Button title="Tambah bahan" variant="secondary" onPress={() => setDraftOpen(true)} />
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Perhitungan</Text>
        <ResultRow label="HPP per porsi" value={formatRupiah(hpp)} />
        <ResultRow
          label="Margin"
          value={formatPercent(margin)}
          negative={belowTarget}
        />
        <ResultRow label="Target margin" value={formatPercent(targetMargin)} />
        <ResultRow label="Saran harga" value={suggested === null ? '-' : formatRupiah(suggested)} />
        {suggested !== null ? (
          <Button
            title="Pakai harga saran"
            variant="secondary"
            onPress={() => setPrice(suggested)}
          />
        ) : null}
        {recipe.length === 0 ? (
          <Text style={styles.warning}>Resep kosong, HPP dihitung Rp0.</Text>
        ) : null}
        {belowTarget ? (
          <Text style={styles.warning}>Margin di bawah target {formatPercent(targetMargin)}.</Text>
        ) : null}
      </Card>

      <Button title="Simpan" onPress={save} disabled={saving || name.trim() === ''} />

      {isEdit ? (
        <Button
          title={active ? 'Nonaktifkan menu' : 'Aktifkan menu'}
          variant={active ? 'danger' : 'secondary'}
          disabled={toggling}
          onPress={confirmToggleActive}
        />
      ) : null}
    </Screen>
  );
}

function ResultRow({ label, value, negative = false }: { label: string; value: string; negative?: boolean }) {
  return (
    <View style={styles.resultRow}>
      <Text style={styles.resultLabel}>{label}</Text>
      <Text style={[styles.resultValue, negative ? styles.negative : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  muted: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  negative: {
    fontSize: fontSize.body,
    color: colors.negative,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: fontSize.title,
    fontWeight: '600',
    color: colors.text,
  },
  hint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  warning: {
    fontSize: fontSize.caption,
    color: colors.negative,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.sm,
  },
  lineMain: {
    flex: 1,
  },
  lineName: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  lineCost: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  remove: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.negative,
  },
  draft: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  half: {
    flex: 1,
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultLabel: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  resultValue: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
});
