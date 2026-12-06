import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { BeliBahanScreen } from '../screens/BeliBahanScreen';
import { DetailBahanScreen } from '../screens/DetailBahanScreen';
import { HutangPiutangScreen } from '../screens/HutangPiutangScreen';
import { LaporanScreen } from '../screens/LaporanScreen';
import { FormBahanScreen } from '../screens/FormBahanScreen';
import { FormMenuScreen } from '../screens/FormMenuScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { KasirBayarScreen } from '../screens/KasirBayarScreen';
import { KasirKeranjangScreen } from '../screens/KasirKeranjangScreen';
import { KasirScreen } from '../screens/KasirScreen';
import { KasirStrukScreen } from '../screens/KasirStrukScreen';
import { KasirRiwayatScreen } from '../screens/KasirRiwayatScreen';
import { KasirDetailScreen } from '../screens/KasirDetailScreen';
import { KasirTutupScreen } from '../screens/KasirTutupScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { BahanRusakScreen } from '../screens/BahanRusakScreen';
import { BiayaScreen } from '../screens/BiayaScreen';
import { MenuScreen } from '../screens/MenuScreen';
import { OpnameScreen } from '../screens/OpnameScreen';
import { PelangganPemasokScreen } from '../screens/PelangganPemasokScreen';
import { PengaturanScreen } from '../screens/PengaturanScreen';
import { RiwayatBeliScreen } from '../screens/RiwayatBeliScreen';
import { StokScreen } from '../screens/StokScreen';
import { ROUTES, type RootStackParamList } from './routes';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator initialRouteName={ROUTES.Beranda}>
      <Stack.Screen
        name={ROUTES.Beranda}
        component={HomeScreen}
        options={{ title: 'Beranda' }}
      />
      <Stack.Screen
        name={ROUTES.Kasir}
        component={KasirScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name={ROUTES.KasirKeranjang}
        component={KasirKeranjangScreen}
        options={{ headerShown: true, title: 'Keranjang' }}
      />
      <Stack.Screen
        name={ROUTES.KasirBayar}
        component={KasirBayarScreen}
        options={{ headerShown: true, title: 'Bayar' }}
      />
      <Stack.Screen
        name={ROUTES.KasirStruk}
        component={KasirStrukScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name={ROUTES.KasirRiwayat}
        component={KasirRiwayatScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name={ROUTES.KasirDetail}
        component={KasirDetailScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name={ROUTES.KasirTutup}
        component={KasirTutupScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name={ROUTES.Stok} component={StokScreen} options={{ title: 'Stok' }} />
      <Stack.Screen name={ROUTES.FormBahan} component={FormBahanScreen} options={{ title: 'Bahan' }} />
      <Stack.Screen name={ROUTES.Menu} component={MenuScreen} options={{ title: 'Menu dan Resep' }} />
      <Stack.Screen name={ROUTES.Opname} component={OpnameScreen} options={{ title: 'Stok Opname' }} />
      <Stack.Screen
        name={ROUTES.BahanRusak}
        component={BahanRusakScreen}
        options={{ title: 'Bahan Rusak' }}
      />
      <Stack.Screen name={ROUTES.FormMenu} component={FormMenuScreen} options={{ title: 'Menu' }} />
      <Stack.Screen
        name={ROUTES.Pengaturan}
        component={PengaturanScreen}
        options={{ title: 'Pengaturan' }}
      />
      <Stack.Screen
        name={ROUTES.DetailBahan}
        component={DetailBahanScreen}
        options={{ title: 'Detail bahan' }}
      />
      <Stack.Screen
        name={ROUTES.BeliBahan}
        component={BeliBahanScreen}
        options={{ title: 'Beli Bahan' }}
      />
      <Stack.Screen
        name={ROUTES.RiwayatBeli}
        component={RiwayatBeliScreen}
        options={{ title: 'Riwayat Beli' }}
      />
      <Stack.Screen name={ROUTES.Backup} component={BackupScreen} options={{ title: 'Backup' }} />
      <Stack.Screen name={ROUTES.Biaya} component={BiayaScreen} options={{ title: 'Biaya' }} />
      <Stack.Screen name={ROUTES.Laporan} component={LaporanScreen} options={{ title: 'Laporan' }} />
      <Stack.Screen
        name={ROUTES.HutangPiutang}
        component={HutangPiutangScreen}
        options={{ title: 'Hutang dan Piutang' }}
      />
      <Stack.Screen
        name={ROUTES.PelangganPemasok}
        component={PelangganPemasokScreen}
        options={{ title: 'Pelanggan dan Pemasok' }}
      />
    </Stack.Navigator>
  );
}
