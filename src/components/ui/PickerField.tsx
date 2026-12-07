import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';
import { TextField } from './TextField';
import { AppModal } from './AppModal';

export interface PickerItem {
  key: string;
  label: string;
  hint?: string;
}

interface Props {
  label: string;
  /** Text shown in the field; null shows the placeholder. */
  displayValue: string | null;
  placeholder?: string;
  items: PickerItem[];
  onSelect: (key: string) => void;
  /** Optional row at the top of the list, e.g. "+ Pemasok baru". */
  footerAction?: { label: string; onPress: () => void };
  error?: string | null;
}

/** Tap-to-open selector. The modal list has a search box and returns the chosen key. */
export function PickerField({
  label,
  displayValue,
  placeholder,
  items,
  onSelect,
  footerAction,
  error,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q === '' ? items : items.filter((i) => i.label.toLowerCase().includes(q));
  }, [items, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          error ? styles.fieldError : null,
          pressed && styles.pressed,
        ]}
      >
        <Text style={displayValue ? styles.value : styles.placeholder}>
          {displayValue ?? placeholder ?? 'Pilih'}
        </Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AppModal visible={open} onRequestClose={close}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{label}</Text>
            <Pressable accessibilityRole="button" onPress={close}>
              <Text style={styles.close}>Tutup</Text>
            </Pressable>
          </View>
          <TextField
            label="Cari"
            value={query}
            onChangeText={setQuery}
            placeholder="Ketik untuk mencari"
          />
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.key}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              footerAction ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    close();
                    footerAction.onPress();
                  }}
                  style={styles.row}
                >
                  <Text style={styles.rowAction}>{footerAction.label}</Text>
                </Pressable>
              ) : undefined
            }
            ListEmptyComponent={<Text style={styles.empty}>Tidak ada pilihan</Text>}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onSelect(item.key);
                  close();
                }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={styles.rowLabel}>{item.label}</Text>
                {item.hint ? <Text style={styles.rowHint}>{item.hint}</Text> : null}
              </Pressable>
            )}
          />
        </View>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  field: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  fieldError: {
    borderColor: colors.negative,
  },
  pressed: {
    opacity: 0.7,
  },
  value: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  placeholder: {
    fontSize: fontSize.body,
    color: colors.textMuted,
  },
  error: {
    fontSize: fontSize.caption,
    color: colors.negative,
  },
  modal: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  close: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  rowLabel: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  rowHint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  rowAction: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.primary,
  },
  empty: {
    fontSize: fontSize.body,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
