import React, { useCallback, useMemo, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  RefreshControl, Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';

const SEVERITY_COLORS: Record<string, string> = {
  severe: '#ff3b5c',
  high: '#ff6b3b',
  medium: '#ffb300',
  low: '#3b82f6',
};

export default function AdminWeeds() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [stats, setStats] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [threshold, setThreshold] = useState(3);
  const [windowDays, setWindowDays] = useState(14);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const [statsRes, alertsRes] = await Promise.all([
        supabase.rpc('weedid_admin_stats'),
        supabase.rpc('weedid_outbreak_alerts', { p_threshold: threshold, p_days: windowDays }),
      ]);
      if (!statsRes.error) setStats(statsRes.data || {});
      if (!alertsRes.error) setAlerts(alertsRes.data || []);
    } finally {
      setBusy(false);
    }
  }, [isAdmin, threshold, windowDays]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Real-time refresh every 30s
  useEffect(() => {
    if (!isAdmin) return;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [isAdmin, load]);

  if (!isAdmin) {
    return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  }

  const topSpecies = Array.isArray(stats?.top_species) ? stats.top_species : [];
  const byRegion = Array.isArray(stats?.by_region) ? stats.by_region : [];
  const total = Number(stats?.total_scans || 0);
  const confident = Number(stats?.confident_count || 0);
  const uncertain = Number(stats?.uncertain_count || 0);
  const insufficient = Number(stats?.insufficient_count || 0);
  const confidencePct = total > 0 ? Math.round((confident / total) * 100) : 0;
  const alertCount = alerts.length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>
        <Text style={styles.title}>WeedID Admin</Text>
        <Text style={styles.sub}>
          {total} scans · {stats?.unique_farmers || 0} farmers · {alertCount} active alerts
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}
      >
        {busy && !stats ? (
          <ActivityIndicator color={palette.neon} style={{ marginTop: 40 }} />
        ) : null}

        {/* KPI CARDS */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{total}</Text>
            <Text style={styles.kpiLbl}>TOTAL SCANS</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={[styles.kpiVal, { color: palette.neon }]}>{confident}</Text>
            <Text style={styles.kpiLbl}>CONFIDENT</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={[styles.kpiVal, { color: '#ffb300' }]}>{uncertain}</Text>
            <Text style={styles.kpiLbl}>UNCERTAIN</Text>
          </View>
        </View>
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={[styles.kpiVal, { color: '#ff3b5c' }]}>{insufficient}</Text>
            <Text style={styles.kpiLbl}>INSUFFICIENT</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{confidencePct}%</Text>
            <Text style={styles.kpiLbl}>ID RATE</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{stats?.species_detected || 0}</Text>
            <Text style={styles.kpiLbl}>SPECIES SEEN</Text>
          </View>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{stats?.scans_7d || 0}</Text>
            <Text style={styles.kpiLbl}>LAST 7D</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{stats?.scans_30d || 0}</Text>
            <Text style={styles.kpiLbl}>LAST 30D</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiVal}>{byRegion.length}</Text>
            <Text style={styles.kpiLbl}>REGIONS</Text>
          </View>
        </View>

        {/* OUTBREAK ALERTS */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>🚨 OUTBREAK ALERTS</Text>
          <View style={styles.filterRow}>
            {[3, 5, 10].map(t => (
              <Pressable
                key={t}
                onPress={() => setThreshold(t)}
                style={[styles.filterChip, threshold === t && styles.filterChipOn]}
              >
                <Text style={[styles.filterChipTxt, threshold === t && { color: '#000' }]}>≥{t}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.windowRow}>
          {[7, 14, 30].map(d => (
            <Pressable
              key={d}
              onPress={() => setWindowDays(d)}
              style={[styles.windowChip, windowDays === d && styles.windowChipOn]}
            >
              <Text style={[styles.windowChipTxt, windowDays === d && { color: '#000' }]}>Last {d}d</Text>
            </Pressable>
          ))}
        </View>

        {alerts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>✓ No outbreaks detected in the last {windowDays} days</Text>
            <Text style={styles.emptySub}>
              An alert triggers when {threshold}+ confident scans of the same species appear in one region.
            </Text>
          </View>
        ) : (
          alerts.map((a, i) => {
            const color = SEVERITY_COLORS[a.severity] || '#888';
            const commonNames = Array.isArray(a.common_names) ? a.common_names.slice(0, 2).join(', ') : '';
            return (
              <View key={i} style={[styles.alertCard, { borderLeftColor: color }]}>
                <View style={styles.alertHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.alertSpecies}>{a.scientific_name}</Text>
                    {commonNames ? <Text style={styles.alertCommon}>{commonNames}</Text> : null}
                  </View>
                  <View style={[styles.severityBadge, { borderColor: color }]}>
                    <Text style={[styles.severityTxt, { color }]}>{String(a.severity).toUpperCase()}</Text>
                  </View>
                </View>
                <View style={styles.alertStats}>
                  <View style={styles.alertStat}>
                    <Text style={styles.alertStatVal}>{a.occurrences}</Text>
                    <Text style={styles.alertStatLbl}>OCCURRENCES</Text>
                  </View>
                  <View style={styles.alertStat}>
                    <Text style={styles.alertStatVal}>{a.unique_farmers}</Text>
                    <Text style={styles.alertStatLbl}>FARMERS</Text>
                  </View>
                  <View style={styles.alertStat}>
                    <Text style={styles.alertStatVal}>{a.region_code}</Text>
                    <Text style={styles.alertStatLbl}>REGION</Text>
                  </View>
                </View>
                <Text style={styles.alertMeta}>
                  First seen: {new Date(a.first_seen).toLocaleDateString()} ·
                  Last: {new Date(a.last_seen).toLocaleDateString()}
                </Text>
              </View>
            );
          })
        )}

        {/* TOP SPECIES */}
        <Text style={styles.sectionLabel}>🏆 TOP WEEDS DETECTED</Text>
        {topSpecies.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No confirmed species yet</Text>
          </View>
        ) : (
          topSpecies.map((sp: any, i: number) => {
            const max = Number(topSpecies[0]?.count || 1);
            const pct = Math.min(100, (Number(sp.count) / max) * 100);
            const common = Array.isArray(sp.common_names) && sp.common_names.length > 0
              ? sp.common_names.slice(0, 2).join(' · ')
              : '';
            return (
              <View key={i} style={styles.speciesCard}>
                <View style={styles.speciesHeader}>
                  <Text style={styles.speciesRank}>#{i + 1}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.speciesName}>{sp.scientific_name}</Text>
                    {common ? <Text style={styles.speciesCommon}>{common}</Text> : null}
                  </View>
                  <Text style={styles.speciesCount}>{sp.count}</Text>
                </View>
                <View style={styles.barBg}>
                  <View style={[styles.barFill, { width: `${pct}%` }]} />
                </View>
              </View>
            );
          })
        )}

        {/* BY REGION */}
        <Text style={styles.sectionLabel}>📍 SCANS BY REGION</Text>
        {byRegion.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No regional data yet</Text>
            <Text style={styles.emptySub}>Scans with region_code will appear here</Text>
          </View>
        ) : (
          <View style={styles.card}>
            {byRegion.map((r: any, i: number) => {
              const max = Number(byRegion[0]?.count || 1);
              const pct = Math.min(100, (Number(r.count) / max) * 100);
              return (
                <View key={i} style={styles.regionRow}>
                  <Text style={styles.regionCode}>{r.region_code}</Text>
                  <View style={styles.regionBarBg}>
                    <View style={[styles.regionBarFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.regionCount}>{r.count}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* FOOTER */}
        <View style={styles.footerBox}>
          <Text style={styles.footerTxt}>
            Auto-refreshes every 30s · Pull down for manual refresh
          </Text>
        </View>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedTxt: { fontSize: 20, fontWeight: '900', color: '#ff3b5c' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  kpi: { flex: 1, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  kpiVal: { fontSize: 22, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  kpiLbl: { fontSize: 8, fontWeight: '800', color: p.textMuted, marginTop: 4, letterSpacing: 0.5, textAlign: 'center' },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 22, marginBottom: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 10 },
  filterRow: { flexDirection: 'row', gap: 4 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  filterChipOn: { backgroundColor: p.neon, borderColor: p.neon },
  filterChipTxt: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 0.5 },
  windowRow: { flexDirection: 'row', gap: 4, marginBottom: 12 },
  windowChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  windowChipOn: { backgroundColor: '#3b82f6', borderColor: '#3b82f6' },
  windowChipTxt: { fontSize: 10, fontWeight: '800', color: p.textMuted },
  emptyCard: { padding: 20, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  emptyText: { fontSize: 13, fontWeight: '700', color: p.text },
  emptySub: { fontSize: 11, color: p.textMuted, marginTop: 6, textAlign: 'center', lineHeight: 16 },
  alertCard: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderLeftWidth: 4, marginBottom: 10 },
  alertHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  alertSpecies: { fontSize: 14, fontWeight: '900', color: p.text },
  alertCommon: { fontSize: 11, color: p.textMuted, marginTop: 2, fontStyle: 'italic' },
  severityBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1.5 },
  severityTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  alertStats: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  alertStat: { alignItems: 'flex-start' },
  alertStatVal: { fontSize: 16, fontWeight: '900', color: p.text },
  alertStatLbl: { fontSize: 8, fontWeight: '800', color: p.textMuted, letterSpacing: 0.5, marginTop: 2 },
  alertMeta: { fontSize: 10, color: p.textDim, fontStyle: 'italic' },
  speciesCard: { padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 6 },
  speciesHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  speciesRank: { fontSize: 14, fontWeight: '900', color: p.neon, width: 28 },
  speciesName: { fontSize: 13, fontWeight: '800', color: p.text, fontStyle: 'italic' },
  speciesCommon: { fontSize: 10, color: p.textMuted, marginTop: 2 },
  speciesCount: { fontSize: 14, fontWeight: '900', color: p.neon },
  barBg: { height: 4, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: p.neon, borderRadius: 2 },
  card: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  regionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  regionCode: { fontSize: 11, fontWeight: '900', color: p.text, width: 70, fontFamily: 'monospace' },
  regionBarBg: { flex: 1, height: 6, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 3, overflow: 'hidden' },
  regionBarFill: { height: '100%', backgroundColor: '#3b82f6', borderRadius: 3 },
  regionCount: { fontSize: 12, fontWeight: '900', color: p.textMuted, width: 40, textAlign: 'right' },
  footerBox: { marginTop: 24, alignItems: 'center' },
  footerTxt: { fontSize: 10, color: p.textDim, fontStyle: 'italic' },
});
