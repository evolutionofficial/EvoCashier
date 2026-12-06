import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DbProvider } from './src/db/DbProvider';
import { RootNavigator } from './src/navigation/RootNavigator';

export default function App() {
  return (
    <SafeAreaProvider>
      <DbProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
      </DbProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
