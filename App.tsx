import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from './src/components/ErrorBoundary';
import { CartProvider } from './src/features/kasir/CartContext';
import { DbProvider } from './src/db/DbProvider';
import { RootNavigator } from './src/navigation/RootNavigator';
import { UpdateProvider } from './src/update/UpdateContext';

export default function App() {
  return (
    <SafeAreaProvider>
      <DbProvider>
        <UpdateProvider>
          <CartProvider>
            <NavigationContainer>
              <ErrorBoundary>
                <RootNavigator />
              </ErrorBoundary>
            </NavigationContainer>
          </CartProvider>
        </UpdateProvider>
      </DbProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
