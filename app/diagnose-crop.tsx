import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../src/theme';
import { DiagnoseScreen } from '../src/screens/DiagnoseScreen';

// Reads ?crop=X&image=Y from QuickScan, then renders DiagnoseScreen
// with those values pre-selected so analysis runs automatically.

export default function DiagnoseCropBridge() {
  const params = useLocalSearchParams<{ crop?: string; image?: string }>();
  const router = useRouter();
  const { palette } = useTheme();

  const crop = params.crop;
  const image = params.image ? decodeURIComponent(params.image as string) : null;

  if (!crop) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.obsidian }}>
        <Text style={{ color: palette.textMuted }}>No crop specified</Text>
      </View>
    );
  }

  // Render DiagnoseScreen with pre-filled params via the config options lookup
  // DiagnoseScreen reads config.options to find a matching option by key
  const buildConfig = () => {
    const commonOpts = [
      { key: 'maize', label: 'Maize' },
      { key: 'rice', label: 'Rice' },
      { key: 'cassava', label: 'Cassava' },
      { key: 'tomato', label: 'Tomato' },
      { key: 'groundnut', label: 'Groundnut' },
      { key: 'millet', label: 'Millet' },
      { key: 'cotton', label: 'Cotton' },
      { key: 'okra', label: 'Okra' },
      { key: 'potato', label: 'Potato' },
      { key: 'soybean', label: 'Soybean' },
      { key: 'sorghum', label: 'Sorghum' },
      { key: 'wheat', label: 'Wheat' },
      { key: 'onion', label: 'Onion' },
      { key: 'cabbage', label: 'Cabbage' },
      { key: 'pepper', label: 'Pepper' },
      { key: 'cowpea', label: 'Cowpea' },
      { key: 'bean', label: 'Bean' },
      { key: 'yam', label: 'Yam' },
      { key: 'sweet_potato', label: 'Sweet Potato' },
      { key: 'banana', label: 'Banana' },
      { key: 'mango', label: 'Mango' },
      { key: 'orange', label: 'Orange' },
      { key: 'coffee', label: 'Coffee' },
      { key: 'cocoa', label: 'Cocoa' },
      { key: 'oil_palm', label: 'Oil Palm' },
      { key: 'sugarcane', label: 'Sugarcane' },
      { key: 'pineapple', label: 'Pineapple' },
      { key: 'pearl_millet', label: 'Pearl Millet' },
      { key: 'barley', label: 'Barley' },
      { key: 'rapeseed', label: 'Rapeseed' },
      { key: 'sunflower', label: 'Sunflower' },
      { key: 'chickpea', label: 'Chickpea' },
    ];
    // Ensure the detected crop is in the list (even if not in commonOpts)
    const hasCrop = commonOpts.some(o => o.key === crop);
    if (!hasCrop) {
      commonOpts.unshift({
        key: crop,
        label: crop.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
      });
    }
    return {
      key: 'crops',
      title: 'Crop Diagnosis',
      subtitle: 'Auto-detected diagnosis',
      emoji: '🌿',
      color: '#00ff88',
      modelKey: crop,
      contextType: 'crop' as const,
      options: commonOpts,
      autoStart: true,
      autoImage: image,
      autoCrop: crop,
    };
  };

  return <DiagnoseScreen config={buildConfig() as any} />;
}
