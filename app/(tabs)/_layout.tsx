import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '../../src/theme';
import NotificationSetup from '../../src/components/NotificationSetup';
import FloatingBell from '../../src/components/FloatingBell';

export default function TabsLayout() {
  const palette = useTheme((s) => s.palette);
  return (
    <View style={{ flex: 1, backgroundColor: palette.obsidian }}>
      <Tabs screenOptions={{ headerShown: false, tabBarStyle: { display: 'none' }, sceneStyle: { backgroundColor: palette.obsidian } }}>
        <Tabs.Screen name="index" options={{ title: 'GAIA' }} />
        {/* Existing specialist and social experiences remain addressable by route,
            but are no longer competing primary navigation destinations. */}
        <Tabs.Screen name="crops" options={{ href: null }} />
        <Tabs.Screen name="pests" options={{ href: null }} />
        <Tabs.Screen name="soil" options={{ href: null }} />
        <Tabs.Screen name="livestock" options={{ href: null }} />
        <Tabs.Screen name="chat" options={{ href: null }} />
        <Tabs.Screen name="voice" options={{ href: null }} />
        <Tabs.Screen name="profile" options={{ href: null }} />
      </Tabs>
      <NotificationSetup />
      <FloatingBell />
    </View>
  );
}
