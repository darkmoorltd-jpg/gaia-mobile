import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ALL_COUNTRIES } from '../data/countries';
import { supabase } from '../api/supabase';
import { setAppLanguage } from '../i18n';

export interface CountryInfo {
  code: string;
  name: string;
  region: string;
  phone_prefix: string | null;
  currency: string | null;
  currency_symbol: string | null;
  currency_codes: string[];
  languages: string[];
  default_language: string;
  payment_provider: 'paystack' | 'flutterwave' | 'stripe' | null;
}

interface LocaleState {
  country: CountryInfo | null;
  detectedCode: string | null;
  countries: CountryInfo[];
  language: string | null;
  rate: number | null;
  loaded: boolean;
  load: () => Promise<void>;
  setCountry: (c: CountryInfo | string) => Promise<void>;
  setLanguage: (code: string) => Promise<void>;
  clear: () => Promise<void>;
}


const KEY_C = 'gaia_country';
const KEY_L = 'gaia_language';
const KEY_JSON = 'gaia_country_json';
const KEY_RATE = 'gaia_rate';

export const useLocale = create<LocaleState>((set, get) => ({
  country: null,
  detectedCode: null,
  countries: ALL_COUNTRIES,
  language: null,
  rate: null,
  loaded: false,

  load: async () => {
    try {
      // Always fetch countries list (needs anon RLS policy: countries_public_read)
      try {
        const { data, error } = await supabase
          .from('countries')
          .select('code,name,region,phone_prefix,currency,currency_symbol,currency_codes,languages,default_language,payment_provider,iso_alpha3,iso_numeric,m49_code,continent,subregion,jurisdiction_class')
          .eq('enabled', true)
          .order('launch_order');
        if (!error && data) set({ countries: data as any });
        else console.warn('[locale] countries fetch failed:', error?.message);
      } catch (e) {
        console.warn('[locale] countries fetch exception:', e);
      }

      const [[, c], [, l], [, j], [, r]] = await AsyncStorage.multiGet([KEY_C, KEY_L, KEY_JSON, KEY_RATE]);
      if (j) {
        const cInfo = JSON.parse(j);
        set({ country: cInfo, language: l || cInfo.default_language || 'en', rate: cInfo.currency === 'NGN' ? 1 : (r && Number.isFinite(Number(r)) ? Number(r) : null), loaded: true });
        return;
      }
      set({ loaded: true });
    } catch { set({ loaded: true }); }
  },

  setCountry: async (input: CountryInfo | string) => {
    // 1. Resolve country SYNCHRONOUSLY (no DB call needed)
    let c: CountryInfo | null = null;
    if (typeof input === 'string') {
      const storeList = (get() as any).countries || [];
      c = storeList.find((x: any) => x.code === input)
        || ALL_COUNTRIES.find((x: any) => x.code === input)
        || null;
    } else {
      c = input;
    }
    if (!c) {
      console.warn('[locale] setCountry: unknown code', input);
      return;
    }

    // 2. Update state IMMEDIATELY — UI reflects change instantly
    set({ country: c, language: c.default_language || 'en', rate: c.currency === 'NGN' ? 1 : null });

    // 3. Persist + fetch rate in background (non-blocking)
    (async () => {
      try {
        if (c.currency === 'NGN') {
          set({ rate: 1 });
          await AsyncStorage.setItem(KEY_RATE, '1');
        } else if (c.currency) {
          const { data } = await supabase
            .from('currency_rates')
            .select('rate')
            .eq('code', c.currency)
            .maybeSingle();
          const resolvedRate = data?.rate != null && Number.isFinite(Number(data.rate)) && Number(data.rate) > 0
            ? Number(data.rate) : null;
          set({ rate: resolvedRate });
          if (resolvedRate == null) await AsyncStorage.removeItem(KEY_RATE);
          else await AsyncStorage.setItem(KEY_RATE, String(resolvedRate));
        } else {
          set({ rate: null });
          await AsyncStorage.removeItem(KEY_RATE);
        }
      } catch {
        set({ rate: c.currency === 'NGN' ? 1 : null });
      }
      try {
        await AsyncStorage.multiSet([
          [KEY_C, c.code],
          [KEY_JSON, JSON.stringify(c)],
        ]);
        await AsyncStorage.setItem(KEY_L, c.default_language || 'en');
      } catch {}
      try { await setAppLanguage(c.default_language || 'en'); } catch {}
    })();
  },

  setLanguage: async (code: string) => {
    await AsyncStorage.setItem(KEY_L, code);
    await setAppLanguage(code);
    set({ language: code });
  },

  clear: async () => {
    await AsyncStorage.multiRemove([KEY_C, KEY_L, KEY_JSON, KEY_RATE]);
    set({ country: null, language: null, rate: 1 });
  },
}));

export function getProvider(): 'paystack' | 'flutterwave' | 'stripe' | null {
  return useLocale.getState().country?.payment_provider ?? null;
}

export function getCurrency(): string | null {
  return useLocale.getState().country?.currency ?? null;
}

export function getCurrencySymbol(): string {
  const country = useLocale.getState().country;
  return country?.currency_symbol || country?.currency || '';
}

export function formatLocal(amountNGN: number): string {
  const st = useLocale.getState();
  const rate = st.rate;
  const sym = getCurrencySymbol();
  if (!st.country?.currency || rate == null) return amountNGN.toLocaleString() + ' NGN';
  const local = amountNGN * rate;
  if (rate === 1) return (sym ? sym + ' ' : '') + Math.round(local).toLocaleString();
  return sym + local.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 0 });
}

const LANG_NAMES: Record<string, string> = {
  en: 'English', ha: 'Hausa', yo: 'Yoruba', ig: 'Igbo', pcm: 'Pidgin',
  fr: 'Français', sw: 'Kiswahili', ar: 'العربية', pt: 'Português',
  es: 'Español', de: 'Deutsch', it: 'Italiano', nl: 'Nederlands',
  tw: 'Twi', so: 'Somali', am: 'Amharic', rw: 'Kinyarwanda',
  rn: 'Kirundi', mg: 'Malagasy', zu: 'isiZulu', af: 'Afrikaans',
  sn: 'chiShona', nd: 'isiNdebele', ny: 'Chichewa', tn: 'Setswana',
  st: 'Sesotho', ss: 'siSwati', mi: 'Māori', ho: 'Hiri Motu', tpi: 'Tok Pisin',
  fj: 'Fijian', hi: 'हिन्दी', ta: 'தமிழ்', te: 'తెలుగు', bn: 'বাংলা',
  mr: 'मराठी', gu: 'ગુજરાતી', kn: 'ಕನ್ನಡ', ml: 'മലയാളം', pa: 'ਪੰਜਾਬੀ',
  zh: '中文', ja: '日本語', ko: '한국어', id: 'Bahasa Indonesia',
  vi: 'Tiếng Việt', th: 'ไทย', fil: 'Filipino', ms: 'Bahasa Melayu',
  ur: 'اردو', si: 'සිංහල', ne: 'नेपाली', my: 'မြန်မာ', km: 'ខ្មែរ',
  lo: 'ລາວ', tr: 'Türkçe', fa: 'فارسی', he: 'עברית', ku: 'Kurdî',
  uk: 'Українська', ru: 'Русский', pl: 'Polski', cs: 'Čeština',
  hu: 'Magyar', ro: 'Română', bg: 'Български', hr: 'Hrvatski',
  fi: 'Suomi', sv: 'Svenska', no: 'Norsk', da: 'Dansk', el: 'Ελληνικά',
  ga: 'Gaeilge', qu: 'Quechua', ay: 'Aymar', gn: 'Guaraní',
  ca: 'Català', eu: 'Euskara', gl: 'Galego', cy: 'Cymraeg',
  ti: 'ትግርኛ', ka: 'ქართული', hy: 'Հայերեն', az: 'Azərbaycan',
};

export function langName(code: string): string {
  return LANG_NAMES[code] || code.toUpperCase();
}

export function flagEmoji(countryCode: string): string {
  return countryCode.toUpperCase().replace(/./g, (c) =>
    String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65)
  );
}

const REGION_GROUP: Record<string, string> = {
  west_africa: 'Africa', east_africa: 'Africa', central_africa: 'Africa',
  southern_africa: 'Africa', north_africa: 'Africa',
  europe: 'Europe',
  north_america: 'Americas', south_america: 'Americas',
  south_asia: 'Asia', east_asia: 'Asia', southeast_asia: 'Asia',
  middle_east: 'Middle East',
  central_asia: 'Asia',
  oceania: 'Oceania',
};

export function regionGroup(region: string): string {
  return REGION_GROUP[region] || 'Other';
}

export const countryFlag = flagEmoji;
