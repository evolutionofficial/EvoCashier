import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ComponentType } from 'react';

import { HomeScreen } from '../screens/HomeScreen';
import { PlaceholderScreen } from '../screens/PlaceholderScreen';
import { FEATURES } from './features';
import { ROUTES, type RootStackParamList } from './routes';

const Stack = createNativeStackNavigator<RootStackParamList>();

/** Builds a placeholder screen component showing the given title. */
function placeholderFor(title: string): ComponentType {
  return function Placeholder() {
    return <PlaceholderScreen title={title} />;
  };
}

// Created once at module load so the component identity stays stable.
const featureScreens = FEATURES.map((f) => ({
  name: f.route,
  label: f.label,
  component: placeholderFor(f.label),
}));

const KasirPlaceholder = placeholderFor('Kasir');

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
        component={KasirPlaceholder}
        options={{ headerShown: false }}
      />
      {featureScreens.map((s) => (
        <Stack.Screen
          key={s.name}
          name={s.name}
          component={s.component}
          options={{ title: s.label }}
        />
      ))}
    </Stack.Navigator>
  );
}
