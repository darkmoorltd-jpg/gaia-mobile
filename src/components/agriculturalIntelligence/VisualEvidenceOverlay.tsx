import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon, Rect } from 'react-native-svg';
import {
  computeContainViewport,
  projectNormalizedBox,
  projectNormalizedPolygon,
  type NormalizedBox,
} from '../../services/agriculturalIntelligence/visualGrounding';

export interface GroundedVisualDetection {
  detectionId: string;
  label: string;
  bbox: NormalizedBox;
  polygon?: readonly (readonly [number, number])[] | null;
  detectorConfidence: number;
}

interface Props {
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  detections: readonly GroundedVisualDetection[];
  accessibilityLabel?: string;
}

export default function VisualEvidenceOverlay({
  imageUri,
  imageWidth,
  imageHeight,
  detections,
  accessibilityLabel = 'Farm evidence image with visual detection annotations',
}: Props) {
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const viewport = useMemo(
    () => computeContainViewport(layout.width, layout.height, imageWidth, imageHeight),
    [layout.width, layout.height, imageWidth, imageHeight],
  );

  const visibleDetections = useMemo(() => {
    if (!viewport) return [];
    return detections.slice(0, 100).flatMap((detection) => {
      const box = projectNormalizedBox(detection.bbox, viewport);
      if (!box || !Number.isFinite(detection.detectorConfidence) ||
          detection.detectorConfidence < 0 || detection.detectorConfidence > 1) return [];
      const polygon = detection.polygon
        ? projectNormalizedPolygon(detection.polygon, viewport)
        : null;
      return [{ ...detection, box, polygon }];
    });
  }, [detections, viewport]);

  return (
    <View
      style={styles.container}
      onLayout={(event) => setLayout(event.nativeEvent.layout)}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
    >
      <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      {viewport && (
        <Svg
          pointerEvents="none"
          width={layout.width}
          height={layout.height}
          style={StyleSheet.absoluteFill}
        >
          {visibleDetections.map((detection) => (
            <React.Fragment key={detection.detectionId}>
              {detection.polygon ? (
                <Polygon
                  points={detection.polygon}
                  fill="rgba(0,255,136,0.12)"
                  stroke="#00ff88"
                  strokeWidth={2}
                />
              ) : null}
              <Rect
                x={detection.box.x}
                y={detection.box.y}
                width={detection.box.width}
                height={detection.box.height}
                fill="none"
                stroke="#00ff88"
                strokeWidth={2}
              />
            </React.Fragment>
          ))}
        </Svg>
      )}
      {visibleDetections.map((detection) => (
        <View
          key={detection.detectionId}
          pointerEvents="none"
          style={[
            styles.label,
            {
              left: Math.max(0, Math.min(layout.width - 120, detection.box.x)),
              top: Math.max(0, detection.box.y - 24),
            },
          ]}
        >
          <Text style={styles.labelText} numberOfLines={1}>
            {detection.label} · {Math.round(detection.detectorConfidence * 100)}% detector score
          </Text>
        </View>
      ))}
      {visibleDetections.length === 0 ? (
        <View style={styles.empty} pointerEvents="none">
          <Text style={styles.emptyText}>No grounded detections supplied</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', height: 300, overflow: 'hidden', backgroundColor: '#101714' },
  label: { position: 'absolute', maxWidth: 120, backgroundColor: '#001a0d', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 3 },
  labelText: { color: '#00ff88', fontSize: 9, fontWeight: '800' },
  empty: { position: 'absolute', bottom: 8, left: 8, right: 8, alignItems: 'center' },
  emptyText: { color: '#ffffff', fontSize: 10, backgroundColor: 'rgba(0,0,0,0.65)', padding: 5, borderRadius: 4 },
});
