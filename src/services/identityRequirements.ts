import { supabase } from '../api/supabase';

const API_BASE = (
  process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com'
).replace(/\/$/, '');

export type IdentitySubjectRole = 'farmer' | 'agent' | 'buyer' | 'seller' | 'staff' | 'other';

export interface IdentityRequirement {
  identity_type: string;
  requirement: 'required' | 'optional' | 'not_accepted' | 'manual_review';
  verification_available: boolean;
  status: 'available' | 'not_operational';
}

export interface IdentityRequirementsResponse {
  country_code: string;
  subject_role: IdentitySubjectRole;
  jurisdiction_review_status: string;
  identity_rules_status: string;
  requirements: IdentityRequirement[];
  verification_available: boolean;
  reason_code: string | null;
}

export class IdentityRequirementsError extends Error {
  constructor(message: string, readonly status?: number, readonly reasonCode?: string) {
    super(message);
    this.name = 'IdentityRequirementsError';
  }
}

/**
 * Fetch reviewed identity requirements for an explicit country.
 * Country is intentionally not inferred from the phone prefix, residence,
 * nationality, or IP address.
 */
export async function getIdentityRequirements(
  countryCode: string,
  subjectRole: IdentitySubjectRole,
): Promise<IdentityRequirementsResponse> {
  if (!/^[A-Z]{2}$/.test(countryCode)) {
    throw new IdentityRequirementsError('Select a valid country before identity verification.');
  }

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    throw new IdentityRequirementsError('Sign in before checking identity requirements.', 401);
  }

  const url = new URL(`${API_BASE}/identity/requirements`);
  url.searchParams.set('country_code', countryCode);
  url.searchParams.set('subject_role', subjectRole);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        Accept: 'application/json',
      },
    });
  } catch {
    throw new IdentityRequirementsError('Identity requirements are temporarily unreachable.');
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== 'object') {
    const reasonCode = typeof payload?.detail === 'string' ? payload.detail : undefined;
    throw new IdentityRequirementsError(
      reasonCode || 'Could not load identity requirements.',
      response.status,
    );
  }

  return payload as IdentityRequirementsResponse;
}
