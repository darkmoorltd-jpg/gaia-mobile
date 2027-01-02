import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  Alert, Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import MapView, { UrlTile, Polygon, Marker } from 'react-native-maps';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import {
  parseBoundary, computeSurvey, boundingBox, readableRotation, P,
} from '../src/utils/geo';

const { width: SW } = Dimensions.get('window');

export default function SurveyPlan() {
  const router = useRouter();
  const { farmId } = useLocalSearchParams<{ farmId: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [farm, setFarm] = useState<any>(null);
  const [points, setPoints] = useState<P[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDims, setShowDims] = useState(true);
  const [showBearings, setShowBearings] = useState(true);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!farmId) return;
    setLoading(true);
    const { data } = await supabase
      .from('farms')
      .select('id, name, crop, state, lga, polygon, boundary, area_hectares, centroid_lat, centroid_lng, centroid_lon')
      .eq('id', farmId)
      .maybeSingle();
    if (data) {
      setFarm(data);
      setPoints(parseBoundary(data.boundary || data.polygon));
    } else {
      setFarm(null);
    }
    setLoading(false);
  }, [farmId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const survey = useMemo(() => computeSurvey(points), [points]);
  const bbox = useMemo(() => boundingBox(points), [points]);

  const exportPDF = async () => {
    if (!farm || points.length < 3) return;
    setExporting(true);
    try {
      const html = buildSurveyHTML(farm, survey);
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Export Survey Plan',
        });
      } else {
        Alert.alert('PDF ready', 'Saved at ' + uri);
      }
    } catch (e: any) {
      Alert.alert('Export failed', e.message);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }
  if (!farm) {
    return <View style={styles.center}><Text style={styles.muted}>Farm not found</Text></View>;
  }
  if (points.length < 3) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Boundary not drawn yet</Text>
        <Pressable
          onPress={() => router.push(`/farm-mapping?farmerId=${farm.id}` as any)}
          style={[styles.cta, { marginTop: 16 }]}
        >
          <Text style={styles.ctaTxt}>DRAW BOUNDARY</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.kicker}>SURVEY PLAN</Text>
        <Text style={styles.title} numberOfLines={1}>{farm.name}</Text>
        <Text style={styles.sub}>
          {[farm.crop, farm.lga, farm.state].filter(Boolean).join(' · ')}
        </Text>

        {/* MAP WITH DIMENSION LABELS */}
        {bbox ? (
          <View style={styles.mapWrap}>
            <MapView
              style={{ flex: 1 }}
              initialRegion={{
                latitude: bbox.centerLat,
                longitude: bbox.centerLon,
                latitudeDelta: bbox.latDelta,
                longitudeDelta: bbox.lonDelta,
              }}
              mapType="none"
              rotateEnabled={false}
              pitchEnabled={false}
            >
              <UrlTile
                urlTemplate="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"
                maximumZ={16}
              />
              <Polygon
                coordinates={points}
                strokeColor={palette.neon}
                fillColor={palette.neon + '18'}
                strokeWidth={3}
              />

              {/* Corner labels (A, B, C...) with optional interior-angle pill */}
              {survey.corners.map((c) => (
                <Marker
                  key={`corner-${c.label}`}
                  coordinate={c.point}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  <View style={styles.cornerStack}>
                    <View style={styles.cornerLabel}>
                      <Text style={styles.cornerLabelTxt}>{c.label}</Text>
                    </View>
                    {showBearings ? (
                      <View style={styles.anglePill}>
                        <Text style={styles.angleTxt}>
                          {String.fromCharCode(8736)}{c.interiorAngle.toFixed(1)}
                          {String.fromCharCode(176)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Marker>
              ))}

              {/* Edge dimension labels (m + ft) */}
              {showDims
                ? survey.edges.map((e) => (
                    <Marker
                      key={`edge-${e.index}`}
                      coordinate={e.midpoint}
                      anchor={{ x: 0.5, y: 0.5 }}
                    >
                      <View style={styles.dimLabelWrap}>
                        <View
                          style={[
                            styles.dimLabel,
                            {
                              transform: [
                                { rotate: `${readableRotation(e.bearingDeg)}deg` },
                              ],
                            },
                          ]}
                        >
                          <Text style={styles.dimLabelTxt}>
                            {e.lengthM.toFixed(1)}m
                          </Text>
                          <Text style={styles.dimLabelFt}>
                            {e.lengthFt.toFixed(1)}ft
                          </Text>
                        </View>
                      </View>
                    </Marker>
                  ))
                : null}

              {/* North arrow (top-right) */}
              <Marker coordinate={{ latitude: bbox.maxLat, longitude: bbox.maxLon }} anchor={{ x: 1, y: 0 }}>
                <View style={styles.northArrow}>
                  <Text style={styles.northN}>N</Text>
                  <Text style={styles.northArrowIcon}>▲</Text>
                </View>
              </Marker>
            </MapView>

            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => setShowDims((v) => !v)}
                style={[styles.dimToggle, showDims && styles.dimToggleOn]}
              >
                <Text style={[styles.dimToggleTxt, showDims && { color: '#000' }]}>
                  {showDims ? 'EDGES ON' : 'EDGES OFF'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setShowBearings((v) => !v)}
                style={[styles.dimToggle, showBearings && styles.dimToggleOn]}
              >
                <Text style={[styles.dimToggleTxt, showBearings && { color: '#000' }]}>
                  {showBearings ? 'ANGLES ON' : 'ANGLES OFF'}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* AREA / PERIMETER SUMMARY */}
        <Text style={styles.sectionLbl}>AREA</Text>
        <View style={styles.grid}>
          <StatBox label="HECTARES" value={survey.areaHa.toFixed(3)} styles={styles} />
          <StatBox label="ACRES" value={survey.areaAc.toFixed(3)} styles={styles} />
          <StatBox label="SQ METERS" value={survey.areaSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })} styles={styles} />
          <StatBox label="SQ FEET" value={survey.areaSqft.toLocaleString(undefined, { maximumFractionDigits: 0 })} styles={styles} />
        </View>

        <Text style={styles.sectionLbl}>PERIMETER</Text>
        <View style={styles.grid}>
          <StatBox label="METERS" value={survey.perimeterM.toFixed(2)} styles={styles} />
          <StatBox label="FEET" value={survey.perimeterFt.toFixed(2)} styles={styles} />
        </View>

        {/* EDGE TABLE */}
        <Text style={styles.sectionLbl}>BOUNDARY EDGES ({survey.edges.length})</Text>
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHeader]}>
            <Text style={[styles.th, { width: 50 }]}>EDGE</Text>
            <Text style={[styles.th, { flex: 1 }]}>BEARING</Text>
            <Text style={[styles.th, { width: 70, textAlign: 'right' }]}>m</Text>
            <Text style={[styles.th, { width: 70, textAlign: 'right' }]}>ft</Text>
          </View>
          {survey.edges.map((e) => (
            <View key={e.index} style={styles.tableRow}>
              <Text style={[styles.td, { width: 50, fontWeight: '900', color: palette.neon }]}>
                {e.fromLabel}→{e.toLabel}
              </Text>
              <Text style={[styles.td, { flex: 1, fontFamily: 'monospace', fontSize: 11 }]}>
                {e.bearingDMS}
              </Text>
              <Text style={[styles.td, { width: 70, textAlign: 'right', fontWeight: '700' }]}>
                {e.lengthM.toFixed(2)}
              </Text>
              <Text style={[styles.td, { width: 70, textAlign: 'right', color: palette.textMuted }]}>
                {e.lengthFt.toFixed(2)}
              </Text>
            </View>
          ))}
        </View>

        {/* CORNER TABLE */}
        <Text style={styles.sectionLbl}>CORNERS ({survey.corners.length})</Text>
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHeader]}>
            <Text style={[styles.th, { width: 40 }]}>#</Text>
            <Text style={[styles.th, { flex: 1 }]}>LAT</Text>
            <Text style={[styles.th, { flex: 1 }]}>LON</Text>
            <Text style={[styles.th, { width: 50, textAlign: 'right' }]}>INT°</Text>
          </View>
          {survey.corners.map((c) => (
            <View key={c.label} style={styles.tableRow}>
              <Text style={[styles.td, { width: 40, fontWeight: '900', color: palette.neon }]}>
                {c.label}
              </Text>
              <Text style={[styles.td, { flex: 1, fontFamily: 'monospace', fontSize: 11 }]}>
                {c.point.latitude.toFixed(6)}
              </Text>
              <Text style={[styles.td, { flex: 1, fontFamily: 'monospace', fontSize: 11 }]}>
                {c.point.longitude.toFixed(6)}
              </Text>
              <Text style={[styles.td, { width: 50, textAlign: 'right' }]}>
                {c.interiorAngle.toFixed(1)}
              </Text>
            </View>
          ))}
        </View>

        <Pressable
          onPress={exportPDF}
          disabled={exporting}
          style={[styles.cta, exporting && { opacity: 0.5 }]}
        >
          {exporting
            ? <ActivityIndicator color="#000" />
            : <Text style={styles.ctaTxt}>📄 EXPORT AS PDF</Text>}
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

function StatBox({ label, value, styles }: any) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statVal}>{value}</Text>
      <Text style={styles.statLbl}>{label}</Text>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// PDF BUILDER
// ═══════════════════════════════════════════════════════════════
function buildSurveyHTML(farm: any, survey: any): string {
  // Normalize polygon into a 400x400 SVG sketch
  const pts: P[] = survey.corners.map((c: any) => c.point);
  const lats = pts.map((p) => p.latitude);
  const lons = pts.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latRange = maxLat - minLat || 1e-6;
  const lonRange = maxLon - minLon || 1e-6;
  const SIZE = 360;
  const PAD = 20;

  const toSvg = (p: P) => {
    const x = PAD + ((p.longitude - minLon) / lonRange) * (SIZE - PAD * 2);
    // y is inverted because SVG y grows downward, latitude grows upward
    const y = PAD + ((maxLat - p.latitude) / latRange) * (SIZE - PAD * 2);
    return { x, y };
  };

  const svgPoints = pts.map(toSvg);
  const polyStr = svgPoints.map((p) => `${p.x},${p.y}`).join(' ');

  // SVG edge labels (midpoints)
  const edgeLabels = survey.edges.map((e: any) => {
    const mid = toSvg(e.midpoint);
    const label = `${e.lengthM.toFixed(1)}m`;
    return `<text x="${mid.x}" y="${mid.y - 4}" font-size="9" font-weight="700" fill="#0f766e" text-anchor="middle" stroke="#fff" stroke-width="2" paint-order="stroke">${label}</text>`;
  }).join('');

  // SVG corner labels (with offsets)
  const cornerLabels = survey.corners.map((c: any, i: number) => {
    const sp = svgPoints[i];
    return `<g>
      <circle cx="${sp.x}" cy="${sp.y}" r="8" fill="#00c853"/>
      <text x="${sp.x}" y="${sp.y + 3}" font-size="9" font-weight="900" fill="#fff" text-anchor="middle">${c.label}</text>
    </g>`;
  }).join('');

  const edgeRows = survey.edges.map((e: any) => `
    <tr>
      <td>${e.fromLabel} → ${e.toLabel}</td>
      <td style="font-family:monospace">${e.bearingDMS}</td>
      <td style="text-align:right">${e.lengthM.toFixed(2)}</td>
      <td style="text-align:right">${e.lengthFt.toFixed(2)}</td>
    </tr>`).join('');

  const cornerRows = survey.corners.map((c: any, i: number) => `
    <tr>
      <td style="font-weight:900;color:#00c853">${c.label}</td>
      <td style="font-family:monospace">${c.point.latitude.toFixed(6)}</td>
      <td style="font-family:monospace">${c.point.longitude.toFixed(6)}</td>
      <td style="text-align:right">${c.interiorAngle.toFixed(1)}°</td>
    </tr>`).join('');

  const today = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  body { font-family: Helvetica, Arial, sans-serif; color: #111; padding: 30px; font-size: 11px; }
  h1 { color: #0f766e; text-align: center; margin: 0; font-size: 22px; }
  .sub { text-align: center; color: #666; margin-top: 4px; font-size: 10px; letter-spacing: 2px; }
  .meta { text-align: center; margin-top: 16px; padding: 12px; background: #f0fdf4; border-radius: 8px; border: 1px solid #86efac; }
  .meta b { color: #0f766e; }
  .section { margin-top: 20px; }
  .section-title { font-size: 12px; font-weight: 900; color: #0f766e; letter-spacing: 1.5px; border-bottom: 2px solid #86efac; padding-bottom: 4px; margin-bottom: 8px; }
  .grid { display: flex; gap: 8px; }
  .stat { flex: 1; padding: 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; text-align: center; }
  .stat .val { font-size: 16px; font-weight: 900; color: #0f766e; }
  .stat .lbl { font-size: 8px; color: #666; letter-spacing: 1px; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #ecfdf5; color: #065f46; padding: 6px 8px; text-align: left; font-size: 9px; letter-spacing: 0.5px; border-bottom: 1px solid #86efac; }
  td { padding: 5px 8px; border-bottom: 1px solid #f3f4f6; font-size: 10px; }
  tr:nth-child(even) td { background: #fafafa; }
  .svg-wrap { text-align: center; margin-top: 12px; }
  .footer { margin-top: 30px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 9px; color: #888; text-align: center; }
</style>
</head>
<body>
  <h1>GAIA SURVEY PLAN</h1>
  <div class="sub">BOUNDARY & AREA MEASUREMENT</div>

  <div class="meta">
    <b>${farm.name}</b><br>
    ${[farm.crop, farm.lga, farm.state].filter(Boolean).join(' · ')}<br>
    Generated: ${today}
  </div>

  <div class="svg-wrap">
    <svg viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" style="border:1px solid #e5e7eb;border-radius:8px;background:#fafafa">
      <polygon points="${polyStr}" fill="#bbf7d0" fill-opacity="0.4" stroke="#00c853" stroke-width="2" stroke-linejoin="round"/>
      ${edgeLabels}
      ${cornerLabels}
    </svg>
  </div>

  <div class="section">
    <div class="section-title">AREA</div>
    <div class="grid">
      <div class="stat"><div class="val">${survey.areaHa.toFixed(3)}</div><div class="lbl">HECTARES</div></div>
      <div class="stat"><div class="val">${survey.areaAc.toFixed(3)}</div><div class="lbl">ACRES</div></div>
      <div class="stat"><div class="val">${survey.areaSqm.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div><div class="lbl">SQ METERS</div></div>
      <div class="stat"><div class="val">${survey.areaSqft.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div><div class="lbl">SQ FEET</div></div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">PERIMETER</div>
    <div class="grid">
      <div class="stat"><div class="val">${survey.perimeterM.toFixed(2)}</div><div class="lbl">METERS</div></div>
      <div class="stat"><div class="val">${survey.perimeterFt.toFixed(2)}</div><div class="lbl">FEET</div></div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">BOUNDARY EDGES (${survey.edges.length})</div>
    <table>
      <thead><tr>
        <th>EDGE</th><th>BEARING</th>
        <th style="text-align:right">LENGTH (m)</th>
        <th style="text-align:right">LENGTH (ft)</th>
      </tr></thead>
      <tbody>${edgeRows}</tbody>
    </table>
  </div>

  <div class="section">
    <div class="section-title">CORNERS (${survey.corners.length})</div>
    <table>
      <thead><tr>
        <th>#</th><th>LATITUDE</th><th>LONGITUDE</th>
        <th style="text-align:right">INTERIOR°</th>
      </tr></thead>
      <tbody>${cornerRows}</tbody>
    </table>
  </div>

  <div class="footer">
    Generated by GAIA · Darkmoor Ltd · Not a substitute for an official cadastral survey
  </div>
</body>
</html>`;
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  muted: { fontSize: 13, color: p.textMuted, textAlign: 'center' },
  scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: p.neon },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -0.5, marginTop: 6 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },

  mapWrap: { height: SW * 0.85, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: p.borderHi, position: 'relative' },
  cornerStack: { alignItems: 'center', gap: 3 },
  anglePill: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.82)', borderWidth: 1, borderColor: p.neon },
  angleTxt: { fontSize: 9, fontWeight: '900', color: p.neon },
  toggleRow: { position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', justifyContent: 'space-between' },
  cornerLabel: { width: 24, height: 24, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  cornerLabelTxt: { fontSize: 11, fontWeight: '900', color: '#000' },
  dimLabelWrap: { padding: 4 },
  dimLabel: { backgroundColor: 'rgba(0,0,0,0.85)', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  dimLabelTxt: { fontSize: 10, fontWeight: '900', color: p.neon },
  dimLabelFt: { fontSize: 8, color: 'rgba(255,255,255,0.7)', fontWeight: '700' },
  dimToggle: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 1, borderColor: p.neon },
  dimToggleOn: { backgroundColor: p.neon },
  dimToggleTxt: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
  northArrow: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#fff' },
  northN: { fontSize: 10, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  northArrowIcon: { fontSize: 14, color: '#fff', lineHeight: 16 },

  sectionLbl: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon, marginTop: 20, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { flex: 1, minWidth: '45%', padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '900', color: p.neon, letterSpacing: -0.5 },
  statLbl: { fontSize: 9, fontWeight: '800', color: p.textMuted, letterSpacing: 1, marginTop: 4 },

  table: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: p.border },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  tableHeader: { backgroundColor: 'rgba(0,255,136,0.08)', borderBottomColor: 'rgba(0,255,136,0.25)' },
  th: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
  td: { fontSize: 12, color: p.text },

  cta: { marginTop: 24, paddingVertical: 16, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
