import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
} from 'react-native';

// ── Weather code → emoji map ──
function weatherIcon(code: number | null): string {
  if (code == null) return '❓';
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 55) return '🌦️';
  if (code <= 65) return '🌧️';
  if (code <= 75) return '❄️';
  if (code <= 82) return '🌧️';
  return '⛈️';
}

function dayLabel(dateStr: string, idx: number): string {
  if (idx === 0) return 'TODAY';
  if (idx === 1) return 'TOMORROW';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
}

// ═══════════════════════════════════════════════════════════════
// HEALTH SCORE PANEL
// ═══════════════════════════════════════════════════════════════
export function FarmHealthScore({ health }: { health: any }) {
  if (!health) return null;

  const score = Number(health.score ?? 0);
  const color =
    score >= 80 ? '#00ff88' :
    score >= 60 ? '#3b82f6' :
    score >= 40 ? '#ffb300' :
    score >= 20 ? '#ff6b35' : '#ff3b5c';

  return (
    <View style={[styles.healthCard, { borderColor: color }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text style={styles.healthLabel}>FARM HEALTH SCORE</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text style={[styles.healthNum, { color }]}>{score}</Text>
            <Text style={styles.healthOutOf}>/ 100</Text>
          </View>
          <Text style={[styles.healthStatus, { color }]}>{health.label}</Text>
        </View>
        <View style={[styles.scoreRing, { borderColor: color }]}>
          <View style={[styles.scoreRingInner, { borderColor: color, opacity: 0.3 }]} />
          <Text style={[styles.scoreRingPct, { color }]}>{score}</Text>
        </View>
      </View>

      <View style={styles.breakdownRow}>
        <BreakdownPill label="NDVI" value={health.ndvi_component} weight="60%" color="#00ff88" />
        <BreakdownPill label="MOISTURE" value={health.moisture_component} weight="25%" color="#3b82f6" />
        <BreakdownPill label="STABILITY" value={health.alert_component} weight="15%" color="#a855f7" />
      </View>

      {health.active_alerts > 0 ? (
        <Text style={styles.healthNote}>
          ⚠ {health.active_alerts} active alert{health.active_alerts === 1 ? '' : 's'} reducing stability
        </Text>
      ) : null}
    </View>
  );
}

function BreakdownPill({ label, value, weight, color }: any) {
  return (
    <View style={styles.bdPill}>
      <Text style={[styles.bdVal, { color }]}>{Math.round(value ?? 0)}</Text>
      <Text style={styles.bdLbl}>{label}</Text>
      <Text style={styles.bdWeight}>{weight}</Text>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// WEATHER STRIP
// ═══════════════════════════════════════════════════════════════
export function WeatherStrip({
  weather, onRefresh, loading,
}: { weather: any; onRefresh: () => void; loading?: boolean }) {
  if (!weather || !weather.ok) {
    return (
      <View style={styles.weatherBlock}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={styles.weatherTitle}>WEATHER</Text>
          <Pressable onPress={onRefresh} disabled={loading}>
            {loading ? <ActivityIndicator size="small" color="#00ff88" /> :
              <Text style={styles.weatherRefresh}>↻ LOAD</Text>}
          </Pressable>
        </View>
        <Text style={styles.weatherEmpty}>No forecast yet — tap LOAD</Text>
      </View>
    );
  }

  const current = weather.current ?? {};
  const daily = Array.isArray(weather.daily) ? weather.daily : [];

  return (
    <View style={styles.weatherBlock}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <View>
          <Text style={styles.weatherTitle}>WEATHER NOW</Text>
          <Text style={styles.weatherAge}>
            {weather.cached ? `cached · ${weather.age_minutes ?? 0}m ago` : 'just updated'}
          </Text>
        </View>
        <Pressable onPress={onRefresh} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color="#00ff88" /> :
            <Text style={styles.weatherRefresh}>↻ REFRESH</Text>}
        </Pressable>
      </View>

      <View style={styles.currentRow}>
        <Text style={styles.currentIcon}>{weatherIcon(current.weather_code)}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.currentTemp}>{current.temperature != null ? `${Math.round(current.temperature)}°C` : '—'}</Text>
          <Text style={styles.currentMeta}>
            {current.humidity != null ? `💧 ${Math.round(current.humidity)}%` : ''}
            {current.wind_speed != null ? `  ·  💨 ${Math.round(current.wind_speed)} km/h` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.currentRain}>{current.precipitation != null ? `${current.precipitation} mm` : '0 mm'}</Text>
          <Text style={styles.currentRainLbl}>RAIN NOW</Text>
        </View>
      </View>

      {daily.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
          {daily.map((d: any, i: number) => (
            <View key={i} style={styles.dayTile}>
              <Text style={styles.dayLbl}>{dayLabel(d.date, i)}</Text>
              <Text style={styles.dayIcon}>{weatherIcon(d.weather_code)}</Text>
              <Text style={styles.dayTempHi}>{d.tmax != null ? `${Math.round(d.tmax)}°` : '—'}</Text>
              <Text style={styles.dayTempLo}>{d.tmin != null ? `${Math.round(d.tmin)}°` : '—'}</Text>
              {d.precipitation_probability_max > 0 ? (
                <Text style={styles.dayRain}>💧 {Math.round(d.precipitation_probability_max)}%</Text>
              ) : <Text style={styles.dayRain}>—</Text>}
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// IRRIGATION ADVISORY
// ═══════════════════════════════════════════════════════════════
export function IrrigationAdvisory({ advisory }: { advisory: any }) {
  if (!advisory) return null;
  const color = advisory.color || '#8899a6';
  return (
    <View style={[styles.advisoryCard, { borderColor: color, backgroundColor: color + '10' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.advisoryDot, { backgroundColor: color }]} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.advisoryLabel, { color }]}>
            {String(advisory.advisory || '').replace(/_/g, ' ')}
          </Text>
          <Text style={styles.advisoryReason}>{advisory.reason}</Text>
        </View>
      </View>
      <View style={styles.advisoryRow}>
        <View style={styles.advisoryStat}>
          <Text style={styles.advisoryStatVal}>
            {advisory.moisture != null ? `${Math.round(advisory.moisture)}%` : '—'}
          </Text>
          <Text style={styles.advisoryStatLbl}>SOIL MOISTURE</Text>
        </View>
        <View style={styles.advisoryStat}>
          <Text style={styles.advisoryStatVal}>
            {advisory.rain_next_3d != null ? `${advisory.rain_next_3d}mm` : '—'}
          </Text>
          <Text style={styles.advisoryStatLbl}>RAIN 3-DAY</Text>
        </View>
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// YIELD BENCHMARK
// ═══════════════════════════════════════════════════════════════
export function YieldBenchmark({ benchmark }: { benchmark: any }) {
  if (!benchmark || !benchmark.ok) return null;

  const pct = Number(benchmark.percentile ?? 50);
  const color = pct >= 75 ? '#00ff88' : pct >= 50 ? '#3b82f6' : pct >= 25 ? '#ffb300' : '#ff3b5c';
  const bandLabel =
    pct >= 75 ? 'TOP QUARTILE' : pct >= 50 ? 'ABOVE AVERAGE' : pct >= 25 ? 'BELOW AVERAGE' : 'BOTTOM QUARTILE';

  return (
    <View style={styles.benchCard}>
      <Text style={styles.benchTitle}>YIELD BENCHMARK</Text>
      <Text style={styles.benchSub}>
        vs {benchmark.peer_farm_count ?? 0} other {benchmark.crop} farms in {benchmark.region}
      </Text>

      <View style={styles.benchRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.benchLbl}>YOUR FARM</Text>
          <Text style={[styles.benchNum, { color }]}>
            {benchmark.farm_ndvi != null ? Number(benchmark.farm_ndvi).toFixed(2) : '—'}
          </Text>
          <Text style={styles.benchSubLbl}>NDVI</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.benchLbl}>STATE AVG</Text>
          <Text style={styles.benchNum}>
            {benchmark.state_avg_ndvi != null ? Number(benchmark.state_avg_ndvi).toFixed(2) : '—'}
          </Text>
          <Text style={styles.benchSubLbl}>NDVI</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.benchLbl}>PERCENTILE</Text>
          <Text style={[styles.benchNum, { color }]}>{pct}th</Text>
          <Text style={styles.benchSubLbl}>{bandLabel}</Text>
        </View>
      </View>

      {!benchmark.has_comparison ? (
        <Text style={styles.benchNote}>
          Not enough peer farms yet — comparison will improve as more {benchmark.crop} farms register in {benchmark.region}
        </Text>
      ) : null}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// JOURNAL
// ═══════════════════════════════════════════════════════════════
export function FarmJournal({
  entries, onAdd, busy,
}: { entries: any[]; onAdd: (content: string) => void; busy?: boolean }) {
  const [text, setText] = React.useState('');
  const submit = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText('');
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <View style={styles.journalInputWrap}>
          <Text
            style={styles.journalInputPlaceholder}
            onPress={() => {}}
          >
            {text || 'Add a note…'}
          </Text>
          <View style={styles.journalInputFake}>
            {/* placeholder overlay so we can hide real TextInput inside props-heavy component */}
          </View>
        </View>
      </View>
      {entries.length === 0 ? (
        <Text style={styles.journalEmpty}>No notes yet — track what you observe</Text>
      ) : (
        entries.slice(0, 5).map((e, i) => (
          <View key={e.id || i} style={styles.journalEntry}>
            <Text style={styles.journalDate}>{new Date(e.created_at).toLocaleDateString()}</Text>
            <Text style={styles.journalText}>{e.content}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  healthCard: { marginTop: 16, padding: 20, borderRadius: 16, borderWidth: 2, backgroundColor: '#141414' },
  healthLabel: { fontSize: 10, fontWeight: '900', color: '#888', letterSpacing: 1.5 },
  healthNum: { fontSize: 48, fontWeight: '900', letterSpacing: -2, marginTop: 4 },
  healthOutOf: { fontSize: 16, fontWeight: '700', color: '#666' },
  healthStatus: { fontSize: 12, fontWeight: '900', letterSpacing: 1.5, marginTop: 4 },
  scoreRing: { width: 68, height: 68, borderRadius: 34, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  scoreRingInner: { position: 'absolute', width: 56, height: 56, borderRadius: 28, borderWidth: 1 },
  scoreRingPct: { fontSize: 20, fontWeight: '900' },
  breakdownRow: { flexDirection: 'row', gap: 6, marginTop: 16 },
  bdPill: { flex: 1, padding: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center' },
  bdVal: { fontSize: 16, fontWeight: '900' },
  bdLbl: { fontSize: 8, fontWeight: '900', color: '#888', letterSpacing: 0.5, marginTop: 2 },
  bdWeight: { fontSize: 7, color: '#555', marginTop: 1 },
  healthNote: { fontSize: 10, color: '#ffb300', fontStyle: 'italic', marginTop: 10 },

  weatherBlock: { marginTop: 16, padding: 16, borderRadius: 14, backgroundColor: '#141414', borderWidth: 1, borderColor: '#2a2a2a' },
  weatherTitle: { fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 1.5 },
  weatherAge: { fontSize: 9, color: '#666', marginTop: 2 },
  weatherRefresh: { fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 1 },
  weatherEmpty: { fontSize: 12, color: '#666', fontStyle: 'italic', marginTop: 8 },
  currentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  currentIcon: { fontSize: 40 },
  currentTemp: { fontSize: 32, fontWeight: '900', color: '#fff', letterSpacing: -1 },
  currentMeta: { fontSize: 11, color: '#888', marginTop: 2 },
  currentRain: { fontSize: 14, fontWeight: '900', color: '#3b82f6' },
  currentRainLbl: { fontSize: 8, fontWeight: '900', color: '#555', letterSpacing: 0.5 },
  dayTile: { width: 68, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center' },
  dayLbl: { fontSize: 8, fontWeight: '900', color: '#888', letterSpacing: 0.5 },
  dayIcon: { fontSize: 22, marginVertical: 4 },
  dayTempHi: { fontSize: 14, fontWeight: '900', color: '#fff' },
  dayTempLo: { fontSize: 11, color: '#888', marginTop: 1 },
  dayRain: { fontSize: 8, color: '#3b82f6', marginTop: 4, fontWeight: '700' },

  advisoryCard: { marginTop: 12, padding: 16, borderRadius: 14, borderWidth: 1.5 },
  advisoryDot: { width: 12, height: 12, borderRadius: 6 },
  advisoryLabel: { fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
  advisoryReason: { fontSize: 11, color: '#ccc', marginTop: 3, lineHeight: 16 },
  advisoryRow: { flexDirection: 'row', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  advisoryStat: { flex: 1, alignItems: 'center' },
  advisoryStatVal: { fontSize: 18, fontWeight: '900', color: '#fff' },
  advisoryStatLbl: { fontSize: 8, fontWeight: '900', color: '#888', letterSpacing: 0.5, marginTop: 2 },

  benchCard: { marginTop: 16, padding: 16, borderRadius: 14, backgroundColor: '#141414', borderWidth: 1, borderColor: '#2a2a2a' },
  benchTitle: { fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 1.5 },
  benchSub: { fontSize: 10, color: '#888', marginTop: 2 },
  benchRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  benchLbl: { fontSize: 8, fontWeight: '900', color: '#888', letterSpacing: 0.5 },
  benchNum: { fontSize: 22, fontWeight: '900', color: '#fff', marginTop: 4 },
  benchSubLbl: { fontSize: 8, color: '#666', marginTop: 2 },
  benchNote: { fontSize: 10, color: '#ffb300', fontStyle: 'italic', marginTop: 12, lineHeight: 15 },

  journalInputWrap: { flex: 1 },
  journalInputPlaceholder: { padding: 12, color: '#666', fontSize: 12 },
  journalInputFake: { height: 0 },
  journalEmpty: { fontSize: 11, color: '#666', fontStyle: 'italic', textAlign: 'center', padding: 12 },
  journalEntry: { padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.03)', marginBottom: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  journalDate: { fontSize: 9, color: '#00ff88', fontWeight: '900', letterSpacing: 0.5 },
  journalText: { fontSize: 12, color: '#ccc', marginTop: 4, lineHeight: 17 },
});
