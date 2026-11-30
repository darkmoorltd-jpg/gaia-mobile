export const NIGERIA_STATES = ['Lagos','Kano','Kaduna','Rivers','Oyo'];
export const NIGERIA_LGAS: Record<string, string[]> = { 'Lagos': ['Ikeja','Surulere'], 'Kano': ['Fagge'], 'Kaduna': ['Zaria'], 'Rivers': ['Port Harcourt'], 'Oyo': ['Ibadan'] };
export const NIGERIA_WARDS: Record<string, Record<string, string[]>> = {};
export function lgasForState(s: string | null | undefined) { return s ? (NIGERIA_LGAS[s] || []) : []; }
export function wardsForLga(s: string | null | undefined, l: string | null | undefined) { return (s && l) ? ((NIGERIA_WARDS[s] || {})[l] || []) : []; }
