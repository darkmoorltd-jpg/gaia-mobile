import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import MapView, { Polygon, Marker } from 'react-native-maps';
import { useTheme } from '../theme';
import { parseBoundary } from '../utils/geo';

type Props = {
  geojson: any;
  areaHectares?: number | null;
  perimeterMeters?: number | null;
  verticesCount?: number | null;
  height?: number;
  label?: string;
};

export default function FarmPolygonPreview({
  geojson, areaHectares, perimeterMeters, verticesCount, height = 220, label = 'SAVED BOUNDARY',
}: Props) {
  const { palette } = useTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const points = useMemo(() => {
    try { return parseBoundary(geojson); } catch { return []; }
  }, [geojson]);

  const centroid = useMemo(() => {
    if (points.length === 0) return null;
    const lat = points.reduce((s, p) => s + p.latitude, 0) / points.length;
    const lon = points.reduce((s, p) => s + p.longitude, 0) / points.length;
    return { latitude: lat, longitude: lon };
  }, [points]);

  if (!centroid || points.length < 3) return null;

  // Fit-to-polygon latitudeDelta — 3× bbox diagonal with a floor
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (const p of points) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLon) minLon = p.longitude;
    if (p.longitude > maxLon) maxLon = p.longitude;
  }
  const dLat = Math.max((maxLat - minLat) * 2.4, 0.002);
  const dLon = Math.max((maxLon - minLon) * 2.4, 0.002);

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        style={StyleSheet.absoluteFillObject}
        initialRegion={{
          latitude: centroid.latitude,
          longitude: centroid.longitude,
          latitudeDelta: dLat,
          longitudeDelta: dLon,
        }}
        mapType="satellite"
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsCompass={false}
        showsUserLocation={false}
        liteMode={false}
      >
        <Polygon
          coordinates={points}
          strokeColor="#00ff88"
          fillColor="rgba(0,255,136,0.22)"
          strokeWidth={2}
        />
        {points.map((p, i) => (
          <Marker key={i} coordinate={p} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={styles.dot}>
              <Text style={styles.dotTxt}>{i + 1}</Text>
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={styles.badge}>
        <Text style={styles.badgeTxt}>{label}</Text>
      </View>

      <View style={styles.overlay}>
        {areaHectares != null && (
          <View style={styles.stat}>
            <Text style={styles.statVal}>{Number(areaHectares).toFixed(2)}</Text>
            <Text style={styles.statLbl}>HECTARES</Text>
          </View>
        )}
        {perimeterMeters != null && (
          <View style={styles.stat}>
            <Text style={styles.statVal}>{Math.round(Number(perimeterMeters))}</Text>
            <Text style={styles.statLbl}>PERIMETER (m)</Text>
          </View>
        )}
        <View style={styles.stat}>
          <Text style={styles.statVal}>{verticesCount ?? points.length}</Text>
          <Text style={styles.statLbl}>VERTICES</Text>
        </View>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  wrap: {
    borderRadius: 14, overflow: 'hidden',
    borderWidth: 1.5, borderColor: p.neon,
    backgroundColor: '#0a0a0a',
  },
  dot: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#00ff88', borderWidth: 2, borderColor: '#000',
    alignItems: 'center', justifyContent: 'center',
  },
  dotTxt: { fontSize: 10, fontWeight: '900', color: '#000' },
  badge: {
    position: 'absolute', top: 10, left: 10,
    backgroundColor: 'rgba(0,0,0,0.85)',
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6,
    borderWidth: 1, borderColor: 'rgba(0,255,136,0.5)',
  },
  badgeTxt: { fontSize: 9, fontWeight: '900', color: '#00ff88', letterSpacing: 1.2 },
  overlay: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.85)',
    paddingVertical: 10, paddingHorizontal: 12,
    borderTopWidth: 1, borderTopColor: 'rgba(0,255,136,0.3)',
  },
  stat: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '900', color: '#00ff88', letterSpacing: -0.5 },
  statLbl: { fontSize: 8, fontWeight: '800', color: '#ccc', marginTop: 2, letterSpacing: 1 },
});
