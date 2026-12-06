import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from './src/components/ErrorBoundary';
import { CartProvider } from './src/features/kasir/CartContext';
import { DbProvider } from './src/db/DbProvider';
import { RootNavigator } from './src/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <DbProvider>
        <CartProvider>
          <NavigationContainer>
            <ErrorBoundary>
              <RootNavigator />
            </ErrorBoundary>
          </NavigationContainer>
        </CartProvider>
      </DbProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
