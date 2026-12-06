import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text } from 'react-native';

import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Screen } from '../components/ui/Screen';
import { useDb } from '../db/DbProvider';
import { useFocusLoad } from '../hooks/useFocusLoad';
import { ROUTES, type RootStackParamList } from '../navigation/routes';
import { getSaleDetail } from '../repo/saleRepo';
import { colors, fontSize } from '../theme';
import { formatRupiah } from '../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'KasirStruk'>;

// Placeholder receipt: the full receipt preview and sharing arrive with the receipt card (K8).
export function KasirStrukScreen({ navigation, route }: Props) {
  const db = useDb();
  const { saleId, change = 0 } = route.params;
  const { data, error } = useFocusLoad(() => getSaleDetail(db, saleId), [db, saleId]);

  return (
    <Screen>
      {error ? <Text style={styles.negative}>{error}</Text> : null}
      {data ? (
        <Card>
          <Text style={styles.text}>No. {data.number}</Text>
          <Text style={styles.text}>Total {formatRupiah(data.total)}</Text>
          {change > 0 ? (
            <Text style={styles.big}>Kembalian {formatRupiah(change)}</Text>
          ) : null}
        </Card>
      ) : null}
      <Button title="Transaksi baru" onPress={() => navigation.navigate(ROUTES.Kasir)} />
      <Button title="Beranda" variant="secondary" onPress={() => navigation.popToTop()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  big: {
    fontSize: fontSize.heading,
    fontWeight: '700',
    color: colors.text,
  },
  negative: {
    color: colors.negative,
    fontWeight: '600',
  },
});
