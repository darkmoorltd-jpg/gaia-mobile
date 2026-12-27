import { supabase } from '../api/supabase';

export type AgriculturalDataConsent = {
  service_analytics: boolean;
  research_training: boolean;
  voice_research: boolean;
  image_research: boolean;
  consent_version: string;
};

export type AgriculturalEventInput = {
  event_type:
    | 'crop_scan' | 'pest_scan' | 'soil_scan' | 'livestock_scan' | 'aquaculture_scan'
    | 'agronomy_chat_turn' | 'veterinary_chat_turn' | 'aquaculture_chat_turn'
    | 'farm_observation' | 'treatment_followup' | 'harvest_observation'
    | 'market_observation' | 'weather_observation';
  domain: 'crop' | 'pest' | 'soil' | 'livestock' | 'aquaculture' | 'agronomy'
    | 'veterinary' | 'climate' | 'economics' | 'farm_operations';
  source_table: string;
  source_record_id?: string | number | null;
  payload: Record<string, unknown>;
  requires_image_consent?: boolean;
  requires_conversation_consent?: boolean;
};

const CONSENT_VERSION = 'gaia-agricultural-data-v1';

/** Research participation is opt-in. No row means no research collection. */
export async function getAgriculturalDataConsent(): Promise<AgriculturalDataConsent | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('gaia_data_consent')
    .select('service_analytics,research_training,voice_research,image_research,consent_version')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data as AgriculturalDataConsent;
}

/** Explicit user action only. Disabling research immediately withdraws all research scopes. */
export async function setAgriculturalDataConsent(input: {
  research_training: boolean;
  voice_research?: boolean;
  image_research?: boolean;
  service_analytics?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Sign in required.' };
  const enabled = input.research_training === true;
  const { error } = await supabase.from('gaia_data_consent').upsert({
    user_id: user.id,
    service_analytics: input.service_analytics ?? true,
    research_training: enabled,
    voice_research: enabled && input.voice_research === true,
    image_research: enabled && input.image_research === true,
    consent_version: CONSENT_VERSION,
    consented_at: enabled ? new Date().toISOString() : null,
    withdrawn_at: enabled ? null : new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Writes consent-gated observations. Callers must minimize payloads and must never
 * include identity documents, exact GPS, account identifiers, or image URLs.
 */
export async function captureAgriculturalEvent(input: AgriculturalEventInput): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const consent = await getAgriculturalDataConsent();
    if (!consent?.research_training) return false;
    if (input.requires_image_consent && !consent.image_research) return false;
    if (input.requires_conversation_consent && !consent.voice_research) return false;

    const { error } = await supabase.from('gaia_agricultural_data_events').insert({
      user_id: user.id,
      event_type: input.event_type,
      domain: input.domain,
      source_table: input.source_table,
      source_record_id: input.source_record_id == null ? null : String(input.source_record_id),
      schema_version: '1',
      payload: input.payload,
      consent_version: consent.consent_version,
      privacy_status: 'minimized',
    });
    if (error) {
      console.warn('[GAIA data intelligence] event capture failed:', error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('[GAIA data intelligence] event capture exception:', error);
    return false;
  }
}

/** Remove common direct identifiers before an explicitly consented research export. */
export function sanitizeAgriculturalResearchText(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/(?:\+?234|0)[ -]?(?:\d[ -]?){9,11}/g, '[redacted-phone]')
    .replace(/\b\d{10,14}\b/g, '[redacted-number]')
    .replace(/https?:\/\/\S+/gi, '[redacted-link]')
    .slice(0, 6000);
}

export function classifyAgriculturalConversation(question: string): {
  event_type: 'agronomy_chat_turn' | 'veterinary_chat_turn' | 'aquaculture_chat_turn';
  domain: 'agronomy' | 'veterinary' | 'aquaculture';
} | null {
  const q = question.toLowerCase();
  if (/fish|pond|tilapia|catfish|aquaculture|hatchery|water quality/.test(q)) {
    return { event_type: 'aquaculture_chat_turn', domain: 'aquaculture' };
  }
  if (/cattle|cow|goat|sheep|poultry|chicken|livestock|animal|veterinary|vet /.test(q)) {
    return { event_type: 'veterinary_chat_turn', domain: 'veterinary' };
  }
  if (/farm|farmer|agricultur|crop|maize|corn|cassava|yam|rice|cocoa|tomato|pepper|plant|seed|soil|fertili[sz]er|pest|disease|fungus|fungal|harvest|yield|irrigat|weed|compost|biochar|greenhouse|agronom|weather|rainfall|drought|market price/.test(q)) {
    return { event_type: 'agronomy_chat_turn', domain: 'agronomy' };
  }
  return null;
}
