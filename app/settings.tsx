import { useState, type ReactNode } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, Modal, TextInput,
  Alert, useColorScheme,
} from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'src/theme';
import { useLocale, langName } from 'src/store/locale';
import { useAuth } from 'src/store/auth';
import { useThemeMode, ThemeMode } from 'src/store/themeMode';

const ALL_LANGUAGES: { code: string; region: string }[] = [
  { code: 'en', region: 'Global' }, { code: 'fr', region: 'Africa / Europe' },
  { code: 'pt', region: 'Africa / Europe' }, { code: 'ar', region: 'Africa / Middle East' },
  { code: 'sw', region: 'Africa' }, { code: 'ha', region: 'Nigeria' },
  { code: 'yo', region: 'Nigeria' }, { code: 'ig', region: 'Nigeria' },
  { code: 'pcm', region: 'Nigeria' }, { code: 'tw', region: 'Ghana' },
  { code: 'am', region: 'Ethiopia' }, { code: 'so', region: 'Somalia' },
  { code: 'zu', region: 'South Africa' }, { code: 'af', region: 'South Africa' },
  { code: 'rw', region: 'Rwanda' }, { code: 'mg', region: 'Madagascar' },
  { code: 'sn', region: 'Zimbabwe' }, { code: 'es', region: 'Americas / Europe' },
  { code: 'de', region: 'Europe' }, { code: 'it', region: 'Europe' },
  { code: 'nl', region: 'Europe' }, { code: 'el', region: 'Europe' },
  { code: 'pl', region: 'Europe' }, { code: 'sv', region: 'Europe' },
  { code: 'no', region: 'Europe' }, { code: 'da', region: 'Europe' },
  { code: 'uk', region: 'Europe' }, { code: 'ru', region: 'Europe / Asia' },
  { code: 'tr', region: 'Asia / Europe' }, { code: 'fa', region: 'Middle East' },
  { code: 'he', region: 'Middle East' }, { code: 'ur', region: 'South Asia' },
  { code: 'hi', region: 'South Asia' }, { code: 'bn', region: 'South Asia' },
  { code: 'zh', region: 'Asia' }, { code: 'ja', region: 'Asia' },
  { code: 'ko', region: 'Asia' }, { code: 'th', region: 'Southeast Asia' },
  { code: 'vi', region: 'Southeast Asia' }, { code: 'id', region: 'Southeast Asia' },
  { code: 'ms', region: 'Southeast Asia' }, { code: 'fil', region: 'Southeast Asia' },
];

export default function Settings() {
  const router = useRouter();
  const { palette } = useTheme();
  const { t } = useTranslation();
  const styles = createStyles(palette);
  const system = useColorScheme();
  const currentLang = useLocale((s) => s.language);
  const setLanguage = useLocale((s) => s.setLanguage);
  const signOut = useAuth((s) => s.signOut);
  const themeMode = useThemeMode((s) => s.mode);
  const setThemeMode = useThemeMode((s) => s.setMode);
  const [langOpen, setLangOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = search.trim()
    ? ALL_LANGUAGES.filter((l) => langName(l.code).toLowerCase().includes(search.toLowerCase()))
    : ALL_LANGUAGES;
  const grouped = filtered.reduce((acc, l) => {
    (acc[l.region] = acc[l.region] || []).push(l);
    return acc;
  }, {} as Record<string, typeof ALL_LANGUAGES>);

  const navigateBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  };

  const pickLang = async (code: string) => {
    await setLanguage(code);
    setLangOpen(false);
  };
  const pickTheme = async (mode: ThemeMode) => {
    await setThemeMode(mode);
    setThemeOpen(false);
  };
  const themeLabel = (mode: ThemeMode) =>
    mode === 'dark' ? t('theme.dark') : mode === 'light' ? t('theme.light') : t('theme.auto');

  const doSignOut = () => {
    Alert.alert(t('common.signOut'), t('common.signOut') + '?', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.signOut'),
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const SettingRow = ({ label, value, onPress, destructive = false }: {
    label: string; value?: string; onPress?: () => void; destructive?: boolean;
  }) => (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && onPress ? styles.rowPressed : null]}
    >
      <Text style={[styles.rowLabel, destructive && { color: palette.danger }]}>{label}</Text>
      <Text style={styles.rowValue}>{value || (onPress ? '›' : '')}</Text>
    </Pressable>
  );

  const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <View style={styles.sectionBlock}>
      <Text style={styles.section}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );

  const version = Constants.expoConfig?.version || '1.0.0';
  const build = String(Constants.expoConfig?.extra?.buildHash || 'dev').slice(0, 7);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={navigateBack} hitSlop={12}>
          <Text style={styles.back}>← {t('common.back')}</Text>
        </Pressable>
        <Text style={styles.title}>{t('profile.items.settings')}</Text>
        <Text style={styles.subtitle}>Manage your GAIA account and app preferences.</Text>

        <Section title={t('settings.sections.account')}>
          <SettingRow label={t('settings.items.myAccount')} onPress={() => router.push('/profile')} />
          <SettingRow label={t('profile.items.verification')} onPress={() => router.push('/verification')} />
        </Section>

        <Section title="App preferences">
          <SettingRow
            label={t('settings.items.language')}
            value={langName(currentLang || 'en') + ' ›'}
            onPress={() => setLangOpen(true)}
          />
          <SettingRow
            label={t('theme.label')}
            value={themeLabel(themeMode) + ' ›'}
            onPress={() => setThemeOpen(true)}
          />
        </Section>

        <Section title="Privacy & security">
          <SettingRow
            label="Privacy centre & data rights"
            value="Manage ›"
            onPress={() => router.push('/privacy-center' as any)}
          />
        </Section>

        <Section title={t('settings.sections.support')}>
          <SettingRow label={t('profile.items.helpSupport')} onPress={() => router.push('/help')} />
        </Section>

        <Section title="Legal & compliance">
          <SettingRow label="All legal documents" onPress={() => router.push('/legal' as any)} />
          <SettingRow label="Privacy Policy" onPress={() => router.push('/legal/privacy' as any)} />
          <SettingRow label="Terms of Service" onPress={() => router.push('/legal/terms' as any)} />
          <SettingRow label="Refund Policy" onPress={() => router.push('/legal/refunds' as any)} />
        </Section>

        <Section title={t('settings.sections.about')}>
          <SettingRow label={t('settings.items.appVersion')} value={'v' + version} />
          <SettingRow label={t('settings.items.buildHash')} value={build} />
          <SettingRow label="Product" value="GAIA · DarkmoorAI" />
        </Section>

        <Section title="Account actions">
          <SettingRow label={t('common.signOut')} onPress={doSignOut} destructive />
        </Section>

        <Text style={styles.version}>GAIA v{version} · build {build}</Text>
      </ScrollView>

      <Modal visible={langOpen} animationType="slide" transparent onRequestClose={() => setLangOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <Pressable onPress={() => setLangOpen(false)}><Text style={styles.back}>{t('common.close').toUpperCase()}</Text></Pressable>
            <Text style={styles.title}>{t('settings.sections.language')}</Text>
            <Text style={styles.sub}>{ALL_LANGUAGES.length} {t('settings.items.language')}</Text>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('onboarding.searchLanguage')}
              placeholderTextColor={palette.textDim}
              style={styles.search}
              autoCapitalize="none"
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {Object.entries(grouped).map(([region, languages]) => (
                <View key={region}>
                  <Text style={styles.regionHeader}>{region.toUpperCase()}</Text>
                  {languages.map((language) => (
                    <Pressable
                      key={language.code}
                      onPress={() => pickLang(language.code)}
                      style={[styles.langRow, language.code === currentLang && styles.langRowActive]}
                    >
                      <Text style={[styles.langName, language.code === currentLang && styles.langNameActive]}>
                        {langName(language.code)}
                      </Text>
                      {language.code === currentLang ? <Text style={styles.check}>✓</Text> : null}
                    </Pressable>
                  ))}
                </View>
              ))}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={themeOpen} animationType="slide" transparent onRequestClose={() => setThemeOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <Pressable onPress={() => setThemeOpen(false)}><Text style={styles.back}>{t('common.close').toUpperCase()}</Text></Pressable>
            <Text style={styles.title}>{t('theme.label')}</Text>
            <Text style={styles.sub}>{t('theme.choose')}</Text>
            {(['dark', 'light', 'auto'] as ThemeMode[]).map((mode) => {
              const active = themeMode === mode;
              const description = mode === 'dark'
                ? t('theme.darkDesc')
                : mode === 'light'
                  ? t('theme.lightDesc')
                  : t('theme.autoDesc') + (system ? ' (' + system + ')' : '');
              return (
                <Pressable
                  key={mode}
                  onPress={() => pickTheme(mode)}
                  style={[styles.themeRow, active && styles.themeRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.langName, active && styles.langNameActive]}>{themeLabel(mode)}</Text>
                    <Text style={styles.themeDesc}>{description}</Text>
                  </View>
                  {active ? <Text style={styles.check}>✓</Text> : null}
                </Pressable>
              );
            })}
            <View style={{ height: 40 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 44 },
  back: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: p.textMuted, marginTop: 6 },
  sectionBlock: { marginTop: 22 },
  section: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8, color: p.textMuted, marginBottom: 8 },
  row: { minHeight: 54, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 14, backgroundColor: p.surface, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: p.border },
  rowPressed: { opacity: 0.72 },
  rowLabel: { flex: 1, fontSize: 14, color: p.text, fontWeight: '600', paddingRight: 12 },
  rowValue: { fontSize: 13, color: p.neon, fontWeight: '700' },
  version: { fontSize: 10, color: p.textDim, textAlign: 'center', marginTop: 28, letterSpacing: 0.8 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 12 },
  search: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 14, marginBottom: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '94%' },
  regionHeader: { fontSize: 11, fontWeight: '700', letterSpacing: 2, color: p.textMuted, marginTop: 20, marginBottom: 8 },
  langRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: p.border },
  langRowActive: { backgroundColor: 'rgba(0,255,136,0.08)' },
  langName: { fontSize: 15, color: p.text },
  langNameActive: { color: p.neon, fontWeight: '800' },
  check: { fontSize: 16, color: p.neon, fontWeight: '900' },
  themeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: p.border },
  themeRowActive: { backgroundColor: 'rgba(0,255,136,0.08)' },
  themeDesc: { fontSize: 12, color: p.textMuted, marginTop: 2 },
});
