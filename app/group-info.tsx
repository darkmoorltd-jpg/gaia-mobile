import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Switch } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useGaiaPalette, useGaiaToggle, useGaiaMode } from 'src/store/gaiaTheme';

export default function GroupInfo() {
  const router = useRouter();
  const params = useLocalSearchParams<{ title?: string }>();
  const palette = useGaiaPalette();
  const mode = useGaiaMode();
  const toggle = useGaiaToggle();
  const [notify, setNotify] = useState(true);
  const title = (params.title as string) || 'Farmers Lagos Group';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.bg }}
      contentContainerStyle={{ padding: 20, paddingTop: 58, gap: 16 }}
    >
      <Pressable onPress={() => router.back()}>
        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '800' }}>← Group Info</Text>
      </Pressable>

      <View style={{ alignItems: 'center', gap: 6, paddingVertical: 12 }}>
        <View style={{
          width: 96, height: 96, borderRadius: 48,
          backgroundColor: palette.greenSoft,
          borderWidth: 2, borderColor: palette.green,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <Text style={{ fontSize: 38, fontWeight: '900', color: palette.green }}>
            {title.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '900', color: palette.text }}>{title}</Text>
        <Text style={{ fontSize: 13, color: palette.textMuted }}>247 members • Agriculture Community</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {['Voice Chat', 'Video Call', 'Add Member', 'Search'].map((act) => (
          <Pressable
            key={act}
            onPress={() => router.push((act.includes('Call') ? '/call' : '/add-friend') as any)}
            style={{
              flex: 1, paddingVertical: 12, borderRadius: 12,
              backgroundColor: palette.surface,
              borderWidth: 1, borderColor: palette.border,
              alignItems: 'center',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: palette.green, textAlign: 'center' }}>
              {act}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{
        backgroundColor: palette.surface, borderRadius: 16,
        borderWidth: 1, borderColor: palette.border, overflow: 'hidden',
      }}>
        {[
          ['Starred Messages', '12'],
          ['Media, Files & Links', '842'],
          ['Theme', mode === 'light' ? 'Green Light' : 'Dark Green'],
        ].map(([label, value]) => (
          <View
            key={label}
            style={{
              flexDirection: 'row', justifyContent: 'space-between',
              padding: 16,
              borderBottomWidth: 1, borderBottomColor: palette.border,
            }}
          >
            <Text style={{ color: palette.text, fontWeight: '700' }}>{label}</Text>
            <Text style={{ color: palette.textMuted }}>{value} ›</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Notifications</Text>
          <Switch value={notify} onValueChange={setNotify} trackColor={{ true: palette.green }} />
        </View>
        <Pressable onPress={toggle} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Toggle Theme</Text>
          <Text style={{ color: palette.green, fontWeight: '800' }}>{mode === 'dark' ? 'Switch to Light →' : 'Switch to Dark →'}</Text>
        </Pressable>
      </View>

      <Pressable style={{
        padding: 14, borderRadius: 12, borderWidth: 1,
        borderColor: '#EF4444', alignItems: 'center',
      }}>
        <Text style={{ color: '#EF4444', fontWeight: '800' }}>Block Group</Text>
      </Pressable>
      <Pressable style={{
        padding: 14, borderRadius: 12, borderWidth: 1,
        borderColor: '#EF4444', alignItems: 'center',
      }}>
        <Text style={{ color: '#EF4444', fontWeight: '800' }}>Report Group</Text>
      </Pressable>
    </ScrollView>
  );
}
