/**
 * Global administrative geography adapter.
 *
 * Nigeria is served from the verified bundled 36-state/774-LGA dataset.
 * Other jurisdictions are loaded from the public CountriesNow geography API.
 * Remote results are cached in-memory. Missing/unavailable coverage falls back
 * to manual entry; it is never represented as a complete official registry.
 */
import { NIGERIA_STATES, lgasForState } from './nigeria_locations';

export type GeographyOption = { name: string; code?: string };
export type GeographyCoverage = 'bundled' | 'remote' | 'unavailable';

const cache = new Map<string, GeographyOption[]>();
const API = 'https://countriesnow.space/api/v0.1/countries';

async function post(path: string, body: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Geography service returned HTTP ' + response.status);
    const json = await response.json();
    if (json?.error) throw new Error(String(json.msg || 'Geography data unavailable'));
    return json?.data;
  } finally { clearTimeout(timer); }
}

function normalize(value: any): GeographyOption[] {
  const values = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  return values.map((item: any) => typeof item === 'string' ? item : item?.name)
    .filter((name: any): name is string => typeof name === 'string' && !!name.trim())
    .map((name: string) => name.trim())
    .filter((name: string) => {
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).sort((a,b) => a.localeCompare(b)).map(name => ({ name }));
}

export async function getFirstLevelDivisions(countryCode: string, countryName: string): Promise<{items: GeographyOption[]; coverage: GeographyCoverage}> {
  const code = countryCode.toUpperCase();
  if (code === 'NG') return { items: NIGERIA_STATES.map(name => ({name})), coverage: 'bundled' };
  const key = code + ':first';
  if (cache.has(key)) return { items: cache.get(key)!, coverage: 'remote' };
  try {
    const data = await post('/states', { country: countryName });
    const items = normalize(data?.states || data);
    if (items.length) { cache.set(key, items); return {items, coverage:'remote'}; }
  } catch {}
  return {items:[],coverage:'unavailable'};
}

export async function getSecondLevelDivisions(countryCode: string, countryName: string, firstLevel: string): Promise<{items: GeographyOption[]; coverage: GeographyCoverage}> {
  const code = countryCode.toUpperCase();
  if (code === 'NG') return {items: lgasForState(firstLevel).map(name=>({name})),coverage:'bundled'};
  const key = code + ':second:' + firstLevel.toLocaleLowerCase();
  if (cache.has(key)) return {items:cache.get(key)!,coverage:'remote'};
  try {
    const data = await post('/state/cities', {country:countryName,state:firstLevel});
    const items = normalize(data?.cities || data);
    if (items.length) {cache.set(key,items);return {items,coverage:'remote'};}
  } catch {}
  return {items:[],coverage:'unavailable'};
}

export function geographicFieldLevel(key: string): 1 | 2 | null {
  const value = key.toLowerCase();
  if (['state','province','region','prefecture','oblast','department','governorate'].includes(value)) return 1;
  if (['lga','district','county','municipality','city','locality','commune'].includes(value)) return 2;
  return null;
}
