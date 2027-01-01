import React from 'react';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../src/theme';

type Module = {
  number: string;
  title: string;
  purpose: string;
  capabilities: string[];
  status: string;
  action: string;
  route: string;
  statusTone: 'ready' | 'partial' | 'planned';
};

const MODULES: Module[] = [
  {
    number: '01', title: 'Satellite Intelligence',
    purpose: 'Acquire and quality-check Earth observation data, then derive repeatable farm-level indicators.',
    capabilities: ['Sentinel-2 optical observations', 'NDVI, NDMI, NDWI, SAVI and EVI', 'Farm-boundary analysis and observation history', 'Cloud, shadow and valid-pixel quality gates'],
    status: 'Existing Sentinel-2 workflow', statusTone: 'ready',
    action: 'OPEN FARM SATELLITE MAP', route: '/satellite-picker',
  },
  {
    number: '02', title: 'Forest Intelligence',
    purpose: 'Detect potential forest disturbance and distinguish a screening signal from a verified land-use change.',
    capabilities: ['Global Forest Watch GLAD disturbance screening', 'Plot-level alert intersection', 'Historical forest baseline assessment is still required', 'Field and documentary review before conclusions'],
    status: 'Mobile evidence view implemented; worker deployment pending', statusTone: 'partial',
    action: 'OPEN FOREST INTELLIGENCE', route: '/forest-intelligence',
  },
  {
    number: '03', title: 'EUDR Compliance',
    purpose: 'Organise plot geolocation, commodity provenance and due-diligence evidence for regulated supply chains.',
    capabilities: ['Farm and plot geolocation evidence', 'Commodity and batch traceability workflows', 'Forest-risk evidence linked to a plot', 'Evidence gaps and operator review; no automatic legal clearance'],
    status: 'Traceability and screening workflows exist; legal due diligence remains operator-owned', statusTone: 'partial',
    action: 'OPEN EUDR COMMAND CENTRE', route: '/eudr',
  },
  {
    number: '04', title: 'Land-Use Intelligence',
    purpose: 'Classify land cover and measure change across agricultural, forest, wetland, water and built-up areas.',
    capabilities: ['Land-cover class registry and confidence reporting', 'Multi-date change detection', 'Farm and landscape summaries', 'Suitability analysis must combine validated soil, terrain and water evidence'],
    status: 'Dedicated land-cover classification engine required', statusTone: 'planned',
    action: 'OPEN SATELLITE EVIDENCE', route: '/satellite-picker',
  },
  {
    number: '05', title: 'Climate Intelligence',
    purpose: 'Combine observed weather, historical climate and forecast data to identify agricultural hazards.',
    capabilities: ['Rainfall and temperature monitoring', 'Drought and flood indicators', 'Forecast-based risk alerts', 'Uncertainty and source timestamps on every alert'],
    status: 'Farm weather and forecast views exist; geospatial climate-risk engine required', statusTone: 'partial',
    action: 'OPEN CLIMATE BRIEFING', route: '/briefing',
  },
  {
    number: '06', title: 'Agricultural Monitoring',
    purpose: 'Translate satellite and climate observations into farm-level monitoring, inspection prompts and production insights.',
    capabilities: ['Crop-season and vegetation trend monitoring', 'Farm stress-zone identification', 'Field-photo and agronomist evidence correlation', 'Yield estimates only after local calibration'],
    status: 'Farm intelligence and satellite indicators exist; integrated monitoring workflow required', statusTone: 'partial',
    action: 'OPEN MY FARMS', route: '/farms',
  },
];

export default function EarthIntelligenceScreen() {
  const router = useRouter();
  const palette = useTheme((s: any) => s.palette);
  const styles = createStyles(palette);
  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.kicker}>GAIA GEOSPATIAL PLATFORM</Text>
        <Text style={styles.title}>Earth Intelligence</Text>
        <Text style={styles.subtitle}>One shared geospatial foundation. Six specialist intelligence components.</Text>
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>IMPLEMENTATION STATUS</Text>
          <Text style={styles.noticeText}>This workspace connects existing GAIA workflows and makes capability gaps visible. A module is not considered operational merely because its screen exists: live data retrieval, spatial processing, persistence and validation must all pass.</Text>
        </View>
        {MODULES.map((item) => {
          const tone = item.statusTone === 'ready' ? palette.neon : item.statusTone === 'partial' ? '#f0b44d' : palette.textMuted;
          return (
            <View key={item.number} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.number}>{item.number}</Text>
                <View style={[styles.status, { borderColor: tone }]}>
                  <View style={[styles.dot, { backgroundColor: tone }]} />
                  <Text style={[styles.statusText, { color: tone }]}>{item.status}</Text>
                </View>
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.purpose}>{item.purpose}</Text>
              {item.capabilities.map((capability) => (
                <View key={capability} style={styles.capabilityRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={styles.capability}>{capability}</Text>
                </View>
              ))}
              <Pressable onPress={() => router.push(item.route as any)} style={styles.button}>
                <Text style={styles.buttonText}>{item.action}  ↗</Text>
              </Pressable>
            </View>
          );
        })}
        <View style={styles.footer}>
          <Text style={styles.footerTitle}>EVIDENCE RULE</Text>
          <Text style={styles.footerText}>Never manufacture satellite observations, classify a plot from an index threshold alone, or label a farm EUDR-compliant from an alert-free result. Preserve source, acquisition date, spatial resolution, valid-pixel coverage, model version and review status for every assessment.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 58, paddingBottom: 48 },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '900', marginBottom: 18 },
  kicker: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  title: { color: p.text, fontSize: 30, fontWeight: '900', marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 18 },
  notice: { borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, borderRadius: 14, padding: 14, marginBottom: 14 },
  noticeTitle: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  noticeText: { color: p.textMuted, fontSize: 12, lineHeight: 19, marginTop: 7 },
  card: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  number: { color: p.neon, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  status: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 9, fontWeight: '800', flexShrink: 1 },
  cardTitle: { color: p.text, fontSize: 19, fontWeight: '900', marginTop: 12 },
  purpose: { color: p.textMuted, fontSize: 12, lineHeight: 19, marginTop: 6, marginBottom: 10 },
  capabilityRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 5 },
  bullet: { color: p.neon, fontSize: 14, marginRight: 8, lineHeight: 18 },
  capability: { color: p.text, fontSize: 11, lineHeight: 18, flex: 1 },
  button: { backgroundColor: p.neon, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 13, alignItems: 'center', marginTop: 15 },
  buttonText: { color: '#07110c', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  footer: { padding: 15, borderWidth: 1, borderColor: p.border, borderRadius: 14, marginTop: 4 },
  footerTitle: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  footerText: { color: p.textMuted, fontSize: 11, lineHeight: 18, marginTop: 7 },
});
