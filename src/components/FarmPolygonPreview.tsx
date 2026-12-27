import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, Image } from 'react-native';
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
  const [expanded, setExpanded] = useState(false);
  const [snapshotUri, setSnapshotUri] = useState<string | null>(null);
  const previewMapRef = useRef<any>(null);

  useEffect(() => {
    setSnapshotUri(null);
  }, [geojson]);

  const captureSnapshot = useCallback(async () => {
    if (!previewMapRef.current || snapshotUri) return;
    try {
      const uri = await previewMapRef.current.takeSnapshot({
        width: 1200,
        height: 720,
        format: 'png',
        quality: 0.92,
        result: 'file',
      });
      if (uri) setSnapshotUri(uri);
    } catch {
      // Keep the live standard map visible if the native snapshot API is unavailable.
    }
  }, [snapshotUri]);
  const points = useMemo(() => {
    try { return parseBoundary(geojson); } catch { return []; }
  }, [geojson]);
  const geometry = useMemo(() => {
    if (points.length < 3) return null;
    const lats = points.map(p => p.latitude);
    const lons = points.map(p => p.longitude);
    return {
      latitude: lats.reduce((a, b) => a + b, 0) / points.length,
      longitude: lons.reduce((a, b) => a + b, 0) / points.length,
      latitudeDelta: Math.max((Math.max(...lats) - Math.min(...lats)) * 2.4, 0.002),
      longitudeDelta: Math.max((Math.max(...lons) - Math.min(...lons)) * 2.4, 0.002),
    };
  }, [points]);
  if (!geometry) return null;
  const boundaryKey = points.map(p => p.latitude.toFixed(7) + ',' + p.longitude.toFixed(7)).join('|');

  const mapContent = (interactive: boolean) => (
    <MapView
      key={boundaryKey}
      ref={interactive ? undefined : previewMapRef}
      onMapLoaded={interactive ? undefined : captureSnapshot}
      style={StyleSheet.absoluteFillObject}
      pointerEvents={interactive ? "auto" : "none"}
      initialRegion={geometry}
      mapType="standard"
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      pitchEnabled={interactive}
      toolbarEnabled={false}
      showsCompass={interactive}
      showsUserLocation={false}
    >
      <Polygon coordinates={points} strokeColor="#00ff88" fillColor="rgba(0,255,136,0.22)" strokeWidth={3} />
      {points.map((p, i) => (
        <Marker key={i} coordinate={p} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={styles.dot}><Text style={styles.dotTxt}>{i + 1}</Text></View>
        </Marker>
      ))}
    </MapView>
  );

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Open farm boundary map"
        onPress={() => setExpanded(true)} style={[styles.wrap, { height }]}>
        {mapContent(false)}
        {snapshotUri ? <Image source={{ uri: snapshotUri }} resizeMode="cover" pointerEvents="none" style={StyleSheet.absoluteFillObject} /> : null}
        <View pointerEvents="none" style={styles.badge}>
          <Text style={styles.badgeTxt}>{label} · TAP TO EXPAND</Text>
        </View>
        <View pointerEvents="none" style={styles.overlay}>
          {areaHectares != null ? <View style={styles.stat}>
            <Text style={styles.statVal}>{Number(areaHectares).toFixed(2)}</Text>
            <Text style={styles.statLbl}>HECTARES</Text>
          </View> : null}
          {perimeterMeters != null ? <View style={styles.stat}>
            <Text style={styles.statVal}>{Math.round(Number(perimeterMeters))}</Text>
            <Text style={styles.statLbl}>PERIMETER (m)</Text>
          </View> : null}
          <View style={styles.stat}>
            <Text style={styles.statVal}>{verticesCount ?? points.length}</Text>
            <Text style={styles.statLbl}>VERTICES</Text>
          </View>
        </View>
      </Pressable>
      <Modal visible={expanded} animationType="slide" onRequestClose={() => setExpanded(false)}>
        <View style={styles.fullscreen}>
          <View style={styles.fullHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fullTitle}>{label}</Text>
              <Text style={styles.fullSub}>
                {areaHectares != null ? Number(areaHectares).toFixed(2) + ' ha · ' : ''}
                {verticesCount ?? points.length} boundary points
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setExpanded(false)} style={styles.closeBtn}>
              <Text style={styles.closeTxt}>CLOSE</Text>
            </Pressable>
          </View>
          <View style={styles.fullMap}>{mapContent(true)}</View>
          <View style={styles.fullFooter}>
            <Text style={styles.footerTxt}>STANDARD MAP · SAVED FARM BOUNDARY</Text>
            {perimeterMeters != null ? <Text style={styles.footerTxt}>{Math.round(Number(perimeterMeters))} m perimeter</Text> : null}
          </View>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  wrap: { borderRadius: 14, overflow: 'hidden', borderWidth: 1.5, borderColor: p.neon, backgroundColor: '#0a0a0a' },
  dot: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#00ff88', borderWidth: 2, borderColor: '#000', alignItems: 'center', justifyContent: 'center' },
  dotTxt: { fontSize: 10, fontWeight: '900', color: '#000' },
  badge: { position: 'absolute', top: 10, left: 10, backgroundColor: 'rgba(0,0,0,0.88)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(0,255,136,0.6)' },
  badgeTxt: { fontSize: 9, fontWeight: '900', color: '#00ff88', letterSpacing: 1 },
  overlay: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.88)', paddingVertical: 10, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: 'rgba(0,255,136,0.3)' },
  stat: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '900', color: '#00ff88', letterSpacing: -0.5 },
  statLbl: { fontSize: 8, fontWeight: '800', color: '#ccc', marginTop: 2, letterSpacing: 1 },
  fullscreen: { flex: 1, backgroundColor: '#050807' },
  fullHeader: { paddingTop: 58, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(0,255,136,0.25)' },
  fullTitle: { color: '#00ff88', fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  fullSub: { color: '#aab4ae', fontSize: 11, marginTop: 5 },
  closeBtn: { paddingHorizontal: 15, paddingVertical: 10, borderWidth: 1, borderColor: '#00ff88', borderRadius: 8 },
  closeTxt: { color: '#00ff88', fontSize: 11, fontWeight: '900' },
  fullMap: { flex: 1, overflow: 'hidden' },
  fullFooter: { padding: 14, flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#07100b' },
  footerTxt: { color: '#00ff88', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
});
