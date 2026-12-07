import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { ListScreen } from '../components/ui/ListScreen';
import { TextField } from '../components/ui/TextField';
import { useDb } from '../db/DbProvider';
import type { Db } from '../db/types';
import { useFocusLoad } from '../hooks/useFocusLoad';
import {
  createCustomer,
  listCustomers,
  setCustomerActive,
  updateCustomer,
  type CustomerRow,
} from '../repo/customerRepo';
import { UserError } from '../repo/errors';
import {
  createSupplier,
  listSuppliers,
  setSupplierActive,
  updateSupplier,
  type SupplierRow,
} from '../repo/supplierRepo';
import { colors, fontSize, radius, spacing } from '../theme';
import { showError } from '../utils/alert';
import { formatRupiah } from '../utils/format';
import { AppModal } from '../components/ui/AppModal';

type Tab = 'pemasok' | 'pelanggan';

export function PelangganPemasokScreen() {
  const [tab, setTab] = useState<Tab>('pemasok');

  return (
    <View style={styles.root}>
      <View style={styles.tabs}>
        <Chip label="Pemasok" selected={tab === 'pemasok'} onPress={() => setTab('pemasok')} />
        <Chip label="Pelanggan" selected={tab === 'pelanggan'} onPress={() => setTab('pelanggan')} />
      </View>
      {tab === 'pemasok' ? (
        <SupplierTab />
      ) : (
        <CustomerTab />
      )}
    </View>
  );
}

function SupplierTab() {
  const db: Db = useDb();
  const [showInactive, setShowInactive] = useState(false);
  const list = useFocusLoad(() => listSuppliers(db, { includeInactive: showInactive }), [db, showInactive]);

  // null = closed, 'new' = adding, otherwise the supplier being edited.
  const [editing, setEditing] = useState<SupplierRow | 'new' | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  function openNew() {
    setName('');
    setPhone('');
    setEditing('new');
  }

  function openEdit(s: SupplierRow) {
    setName(s.name);
    setPhone(s.phone ?? '');
    setEditing(s);
  }

  function close() {
    setEditing(null);
  }

  async function save() {
    setSaving(true);
    try {
      if (editing === 'new') {
        await createSupplier(db, { name, phone });
      } else if (editing) {
        await updateSupplier(db, editing.id, { name, phone });
      } else {
        throw new UserError('Tidak ada data yang dipilih');
      }
      close();
      list.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive() {
    if (editing === 'new' || !editing) return;
    setSaving(true);
    try {
      await setSupplierActive(db, editing.id, !editing.active);
      close();
      list.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.flex}>
      <ListScreen
        data={list.data ?? []}
        keyExtractor={(s) => String(s.id)}
        header={
          <>
            <Button title="Tambah pemasok" onPress={openNew} />
            <View style={styles.switchRow}>
              <Text style={styles.label}>Tampilkan nonaktif</Text>
              <Switch value={showInactive} onValueChange={setShowInactive} />
            </View>

            {list.error ? <Text style={styles.negative}>{list.error}</Text> : null}
          </>
        }
        empty={list.data && list.data.length === 0 ? (
          <EmptyState title="Belum ada pemasok" />
        ) : null}
        renderItem={(s) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => openEdit(s)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.body}>{s.name}</Text>
              {s.phone ? <Text style={styles.muted}>{s.phone}</Text> : null}
            </View>
            {s.active ? null : <Badge text="Nonaktif" />}
          </Pressable>
        )}
      />

      <AppModal visible={editing !== null} onRequestClose={close}>
        <View style={styles.modal}>
          <Text style={styles.title}>{editing === 'new' ? 'Pemasok baru' : 'Ubah pemasok'}</Text>
          <TextField
            label="Nama pemasok"
            value={name}
            onChangeText={setName}
            placeholder="Contoh: Toko Sumber Rejeki"
          />
          <TextField
            label="Telepon (opsional)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <Button title="Simpan" onPress={save} disabled={saving || name.trim() === ''} />
          {editing && editing !== 'new' ? (
            <Button
              title={editing.active ? 'Nonaktifkan' : 'Aktifkan'}
              variant={editing.active ? 'danger' : 'secondary'}
              onPress={toggleActive}
              disabled={saving}
            />
          ) : null}
          <Button title="Tutup" variant="secondary" onPress={close} />
        </View>
      </AppModal>
    </View>
  );
}

function CustomerTab() {
  const db: Db = useDb();
  const [showInactive, setShowInactive] = useState(false);
  const list = useFocusLoad(() => listCustomers(db, { includeInactive: showInactive }), [db, showInactive]);

  // null = closed, 'new' = adding, otherwise the customer being edited.
  const [editing, setEditing] = useState<CustomerRow | 'new' | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  function openNew() {
    setName('');
    setPhone('');
    setEditing('new');
  }

  function openEdit(c: CustomerRow) {
    setName(c.name);
    setPhone(c.phone ?? '');
    setEditing(c);
  }

  function close() {
    setEditing(null);
  }

  async function save() {
    setSaving(true);
    try {
      if (editing === 'new') {
        await createCustomer(db, { name, phone });
      } else if (editing) {
        await updateCustomer(db, editing.id, { name, phone });
      } else {
        throw new UserError('Tidak ada data yang dipilih');
      }
      close();
      list.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive() {
    if (editing === 'new' || !editing) return;
    setSaving(true);
    try {
      await setCustomerActive(db, editing.id, !editing.active);
      close();
      list.reload();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.flex}>
      <ListScreen
        data={list.data ?? []}
        keyExtractor={(c) => String(c.id)}
        header={
          <>
            <Button title="Tambah pelanggan" onPress={openNew} />
            <View style={styles.switchRow}>
              <Text style={styles.label}>Tampilkan nonaktif</Text>
              <Switch value={showInactive} onValueChange={setShowInactive} />
            </View>

            {list.error ? <Text style={styles.negative}>{list.error}</Text> : null}
          </>
        }
        empty={list.data && list.data.length === 0 ? (
          <EmptyState title="Belum ada pelanggan" message="Pelanggan dibutuhkan untuk kasbon." />
        ) : null}
        renderItem={(c) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => openEdit(c)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.body}>{c.name}</Text>
              {c.phone ? <Text style={styles.muted}>{c.phone}</Text> : null}
            </View>
            {c.outstanding > 0 ? <Badge text={`Kasbon ${formatRupiah(c.outstanding)}`} tone="negative" /> : null}
            {c.active ? null : <Badge text="Nonaktif" />}
          </Pressable>
        )}
      />

      <AppModal visible={editing !== null} onRequestClose={close}>
        <View style={styles.modal}>
          <Text style={styles.title}>{editing === 'new' ? 'Pelanggan baru' : 'Ubah pelanggan'}</Text>
          <TextField
            label="Nama pelanggan"
            value={name}
            onChangeText={setName}
            placeholder="Contoh: Bu Sari"
          />
          <TextField
            label="Telepon (opsional)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />
          <Button title="Simpan" onPress={save} disabled={saving || name.trim() === ''} />
          {editing && editing !== 'new' ? (
            <Button
              title={editing.active ? 'Nonaktifkan' : 'Aktifkan'}
              variant={editing.active ? 'danger' : 'secondary'}
              onPress={toggleActive}
              disabled={saving}
            />
          ) : null}
          <Button title="Tutup" variant="secondary" onPress={close} />
        </View>
      </AppModal>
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
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.7,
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
    color: colors.negative,
  },
  modal: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  title: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
});
