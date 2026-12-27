import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Map as MapLibreMap,
  Camera,
  GeoJSONSource,
  Layer,
  ViewAnnotation,
} from '@maplibre/maplibre-react-native';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import { useLocation } from '../store/location';

interface Point { latitude: number; longitude: number; }
type ViewMode = 'standard' | 'satellite' | 'hybrid' | 'terrain';
type DisplayMode = 'line' | 'points';

interface Props {
  points: Point[];
  center?: Point;
  height?: number;
  closed?: boolean;
  mapType?: ViewMode;
  display?: DisplayMode;
}

const TILE_URLS: Record<ViewMode, string> = {
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  hybrid: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  standard: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  terrain: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
};

function buildStyle(mapType: ViewMode) {
  return {
    version: 8 as const,
    sources: {
      'gaia-base': {
        type: 'raster' as const,
        tiles: [TILE_URLS[mapType]],
        tileSize: 256,
        attribution: mapType === 'standard' ? '© OpenStreetMap contributors' : 'Esri',
      },
    },
    layers: [{ id: 'gaia-base-layer', type: 'raster' as const, source: 'gaia-base' }],
  };
}

export function GoogleMap({
  points,
  center,
  height = 340,
  closed = false,
  mapType = 'satellite',
  display = 'line',
}: Props) {
  const cameraRef = useRef<any>(null);
  const userLocation = useLocation((state) => state.coords);

  const initialCenter: [number, number] = center
    ? [center.longitude, center.latitude]
    : points[0]
      ? [points[0].longitude, points[0].latitude]
      : userLocation
        ? [userLocation.longitude, userLocation.latitude]
        : [8.6753, 9.082];

  const mapStyle = useMemo(() => buildStyle(mapType), [mapType]);
  const lineFeature = useMemo<Feature<LineString> | null>(() => {
    if (display !== 'line' || points.length < 2) return null;
    const coordinates: [number, number][] = points.map(point => [point.longitude, point.latitude]);
    if (closed && points.length > 2) coordinates.push(coordinates[0]);
    return {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates },
    };
  }, [points, closed, display]);

  const lineCollection = useMemo<FeatureCollection<LineString>>(() => ({
    type: 'FeatureCollection',
    features: lineFeature ? [lineFeature] : [],
  }), [lineFeature]);

  useEffect(() => {
    if (!cameraRef.current || points.length === 0) return;
    if (points.length === 1) {
      cameraRef.current.setCamera({
        center: [points[0].longitude, points[0].latitude],
        zoom: 17,
        animationDuration: 500,
      });
      return;
    }
    const lngs = points.map(point => point.longitude);
    const lats = points.map(point => point.latitude);
    cameraRef.current.setCamera({
      center: [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2],
      zoom: 15,
      animationDuration: 500,
    });
  }, [points]);

  useEffect(() => {
    if (!cameraRef.current || !userLocation || points.length > 0 || center) return;
    cameraRef.current.setCamera({
      center: [userLocation.longitude, userLocation.latitude],
      zoom: 17,
      animationDuration: 500,
    });
  }, [userLocation?.latitude, userLocation?.longitude, points.length, center]);

  return (
    <View style={[styles.wrap, { height }]}>
      <MapLibreMap
        style={styles.map}
        mapStyle={mapStyle as any}
        logoEnabled={false}
        attributionEnabled={true}
        compassEnabled
        rotateEnabled={false}
        pitchEnabled={false}
      >
        <Camera ref={cameraRef} initialViewState={{ center: initialCenter, zoom: 17 }} />
        {lineFeature ? (
          <GeoJSONSource id="gaia-farm-boundary" data={lineCollection}>
            <Layer
              id="gaia-farm-boundary-line"
              type="line"
              paint={{ 'line-color': '#00ff88', 'line-width': 4, 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        ) : null}
        {points.map((point, index) => (
          <ViewAnnotation
            key={`gaia-farm-pin-${index}`}
            coordinate={[point.longitude, point.latitude]}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={index === 0 ? styles.startPin : styles.cornerPin} />
          </ViewAnnotation>
        ))}
        {userLocation ? (
          <ViewAnnotation
            coordinate={[userLocation.longitude, userLocation.latitude]}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.userPin} />
          </ViewAnnotation>
        ) : null}
      </MapLibreMap>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', overflow: 'hidden', borderRadius: 20, backgroundColor: '#0a0e0c' },
  map: { flex: 1 },
  startPin: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,255,136,0.35)',
    borderWidth: 2, borderColor: '#00ff88', elevation: 6,
  },
  cornerPin: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#00ff88', borderWidth: 2, borderColor: '#fff', elevation: 4 },
  userPin: { width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.25)', borderWidth: 2, borderColor: '#fff' },
});
