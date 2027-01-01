import 'react-native-url-polyfill/auto';

import { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, StyleSheet, AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';
import { useSettings } from 'src/store/settings';
import { syncAllOfflineQueues } from 'src/utils/offlineSync';
import NetInfo from '@react-native-community/netinfo';
import { useLocation } from 'src/store/location';
import { useTheme, useSyncTheme } from 'src/theme';
import { useThemeMode } from 'src/store/themeMode';

import NotificationSetup from 'src/components/NotificationSetup';
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function RootNavigator() {
  useSyncTheme();
  const palette = useTheme((s) => s.palette);
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    useLocation.getState().start();
  }, []);

  const user = useAuth((s: any) => s.user);
  const role = useAuth((s: any) => s.role);
  const refreshRole = useAuth((s: any) => s.refreshRole);
  const loginContext = useAuth((s: any) => s.loginContext);
  const loadLoginContext = useAuth((s: any) => s.loadLoginContext);
  const setUser = useAuth((s: any) => s.setUser);
  const loading = useAuth((s: any) => s.loading);

  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        try { await useThemeMode.getState().load(); } catch {}
        try { await useSettings.getState().load(); } catch {}
        const { data } = await supabase.auth.getSession();
        if (mounted) {
          if (setUser) setUser(data.session?.user ?? null);
          if (data.session?.user) {
            try { await loadLoginContext(); } catch {}
            try { await refreshRole(); } catch {}
          }
          setReady(true);
        }
      } catch (e) {
        console.log('session bootstrap failed', e);
        if (mounted) setReady(true);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      if (setUser) setUser(s?.user ?? null);
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    syncAllOfflineQueues().catch((error) => {
      console.warn('[offline] post-auth sync scheduler failed:', error?.message || error);
    });
  }, [user?.id]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        useSettings.getState().load().catch(() => {});
        syncAllOfflineQueues().catch((error) => {
          console.warn('[offline] foreground sync scheduler failed:', error?.message || error);
        });
      }
    });
    return () => sub.remove();
  }, []);

  // Resume queued writes immediately when connectivity returns; the queue itself
  // enforces account isolation, FIFO dependencies and retry backoff.
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) syncAllOfflineQueues().catch((error) => {
        console.warn('[offline] reconnect sync scheduler failed:', error?.message || error);
      });
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      useSettings.getState().load().catch(() => {});
        syncAllOfflineQueues().catch(() => {});
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!ready || loading) return;
    const seg0 = String(segments[0] || '');
    const inAuth = seg0 === '(auth)';
    const PUBLIC_ROUTES = ['agent-apply', 'auth-callback', 'reset-password', 'index', 'trace-batch'];
    const isPublic = PUBLIC_ROUTES.includes(seg0) || seg0 === '';

    if (!user && !inAuth && !isPublic) {
      router.replace('/(auth)/login' as any);
      return;
    }

    // Agent-created farmer accounts must replace the temporary password before
    // any authenticated route can redirect them into the main app.
    if (user?.app_metadata?.must_change_password === true && !['first-login-password', 'phone-login-verify'].includes(seg0)) {
      router.replace('/first-login-password' as any);
      return;
    }

    if (user && inAuth) {
      const effContext = loginContext || (role === 'agent' ? 'agent' : 'user');
      const dest = effContext === 'agent' ? '/agent/home' : '/(tabs)';
      const timer = setTimeout(() => {
        try { router.replace(dest as any); } catch {}
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [user, ready, loading, segments, loginContext, role]);

  useEffect(() => {
    if (__DEV__) return;
    (async () => {
      try {
        const u = await Updates.checkForUpdateAsync();
        if (u.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (e) { console.log('OTA check failed', e); }
    })();
  }, []);

  if (!ready) {
    return (
      <View style={[styles.splash, { backgroundColor: palette.obsidian }]}>
        <ActivityIndicator color={palette.neon} size="large" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.obsidian } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="admin-driver-route-geofence" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="weedid" options={{ headerShown: false }} />
      <Stack.Screen name="clinical-alert-centre" />
      <Stack.Screen name="clinical-command-centre" />
      <Stack.Screen name="clinical-staff-management" />
      <Stack.Screen name="clinical-patient-workspace" />
      <Stack.Screen name="clinical-care-plans" />
      <Stack.Screen name="clinical-adherence" />
      <Stack.Screen name="rag" />
      <Stack.Screen name="marketplace-sell" options={{ presentation: 'modal' }} />
      <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
      <Stack.Screen name="admin-agents" options={{ headerShown: false }} />
      <Stack.Screen name="global-identity-admin" options={{ headerShown: false }} />
      <Stack.Screen name="admin-marketplace-command-centre" options={{ headerShown: false }} />
      <Stack.Screen name="admin-marketplace-national-map" options={{ headerShown: false }} />
      <Stack.Screen name="admin-farm-boundary-review" options={{ headerShown: false }} />
      <Stack.Screen name="admin-advanced-search" options={{ headerShown: false }} />
      <Stack.Screen name="agent-apply" options={{ headerShown: false }} />
      <Stack.Screen name="agent" options={{ headerShown: false }} />
      <Stack.Screen name="reset-password" options={{ headerShown: false }} />
      <Stack.Screen name="farm-mapping" />
      <Stack.Screen name="farm-detail" />
      <Stack.Screen name="earth-intelligence" options={{ headerShown: false }} />
      <Stack.Screen name="forest-intelligence" options={{ headerShown: false }} />
      <Stack.Screen name="farms" />
      <Stack.Screen name="boa-portal" options={{ headerShown: false }} />
      <Stack.Screen name="soil-data" options={{ headerShown: false }} />
      <Stack.Screen name="driver-app" options={{ headerShown: false }} />
      <Stack.Screen name="driver-register" options={{ headerShown: false }} />
      <Stack.Screen name="driver-earnings" options={{ headerShown: false }} />
      <Stack.Screen name="admin-drivers" options={{ headerShown: false }} />
      <Stack.Screen name="admin-driver-withdrawals" options={{ headerShown: false }} />
      <Stack.Screen name="driver-withdraw" options={{ headerShown: false }} />
      <Stack.Screen name="warehouse-network" options={{ headerShown: false }} />
      <Stack.Screen name="warehouse-register" options={{ headerShown: false }} />
      <Stack.Screen name="warehouse-dashboard" options={{ headerShown: false }} />
      <Stack.Screen name="warehouse-manager" options={{ headerShown: false }} />
      <Stack.Screen name="warehouse-assignment" options={{ headerShown: false }} />
      <Stack.Screen name="exporter-dashboard" options={{ headerShown: false }} />
      <Stack.Screen name="container-tracking" options={{ headerShown: false }} />
      <Stack.Screen name="farm-batches" options={{ headerShown: false }} />
      <Stack.Screen name="trace-batch" options={{ headerShown: false }} />
      {/* Consumer QR lookup is public; product lifecycle operations remain behind auth. */}
      <Stack.Screen name="product-lifecycle" options={{ headerShown: false }} />
      <Stack.Screen name="processor-packaging" options={{ headerShown: false }} />
      <Stack.Screen name="farmer-batch-access" options={{ headerShown: false }} />
      <Stack.Screen name="eudr" options={{ headerShown: false }} />
      <Stack.Screen name="eudr-pdf" options={{ headerShown: false }} />
      <Stack.Screen name="eudr-evidence-upload" options={{ headerShown: false }} />
      <Stack.Screen name="eudr-dossier" options={{ headerShown: false }} />
      <Stack.Screen name="eudr-risk-assessment" options={{ headerShown: false }} />
      <Stack.Screen name="eudr-mitigation" options={{ headerShown: false }} />\n      <Stack.Screen name="eudr-supply-chain" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const palette = useTheme((s) => s.palette);
  const mode = useTheme((s) => s.mode);
  return (
    <View style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <RootNavigator />
    </QueryClientProvider>
      <NotificationSetup />
    </View>
  
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
