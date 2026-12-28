/**
 * UAIA Gate 3.5.3 — comparable longitudinal station observations.
 *
 * A comparison is emitted only when the same farm station, sampling protocol,
 * boundary signature, crop growth stage, specialist identity and exact model
 * version are represented in multiple completed inspections.
 */

export interface LongitudinalCase {
  id: string;
  farm_id: string;
  status: string;
  crop_context: Record<string, unknown> | null;
  created_at: string;
}
export interface LongitudinalObservation {
  id: string;
  case_id: string;
  domain: string;
  specialist_id: string;
  specialist_version: string | null;
  model_provenance?: { status?: string; fingerprint?: string | null } | null;
  status: string;
  predictions: Array<{
    taxonId?: string | null;
    scientificName?: string | null;
    label?: string;
    confidence?: number;
  }>;
  evidence_ids: string[];
  observed_at: string;
}
export interface LongitudinalEvidence {
  id: string;
  case_id: string;
  captured_at: string;
  quality: Record<string, unknown> | null;
}
export interface ComparableStationTrend {
  key: string;
  station_id: string;
  domain: string;
  specialist_id: string;
  specialist_version: string;
  candidate_label: string;
  taxon_id: string | null;
  crop_stage: string;
  protocol_version: string;
  boundary_signature: string;
  first_seen_at: string;
  latest_seen_at: string;
  inspection_count: number;
  case_ids: string[];
  interpretation: 'repeated_at_station' | 'single_station_observation';
  limitations: string[];
}
export interface LongitudinalComparisonResult {
  trends: ComparableStationTrend[];
  excluded: {
    incomplete_inspections: number;
    missing_growth_stage: number;
    missing_model_version: number;
    unmatched_station_evidence: number;
    unsupported_observation_status: number;
  };
  limitations: string[];
}
type SamplingMetadata = {
  status?: string;
  stationId?: string | null;
  protocolVersion?: string;
  boundarySignature?: string;
  planSignature?: string;
};
function normalized(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}
function candidateIdentity(prediction: LongitudinalObservation['predictions'][number]): string {
  return normalized(prediction.taxonId) || normalized(prediction.scientificName) || normalized(prediction.label);
}
function getSampling(quality: Record<string, unknown> | null): SamplingMetadata | null {
  const raw = quality?.repeatableSampling;
  if (!raw || typeof raw !== 'object') return null;
  return raw as SamplingMetadata;
}
function parseStage(context: Record<string, unknown> | null): string | null {
  const value = context?.growthStage;
  if (typeof value !== 'string') return null;
  const stage = normalized(value);
  return stage && stage !== 'unknown' && stage !== 'not specified' ? stage : null;
}
function timestamp(value: string): number {
  const result = Date.parse(value);
  return Number.isFinite(result) ? result : 0;
}

/** Pure, deterministic comparison builder. It never computes prevalence or severity. */
export function buildComparableStationTrends(
  cases: LongitudinalCase[],
  observations: LongitudinalObservation[],
  evidence: LongitudinalEvidence[],
): LongitudinalComparisonResult {
  const caseMap = new Map(cases.map((row) => [row.id, row]));
  const evidenceMap = new Map(evidence.map((row) => [row.id, row]));
  const excluded = {
    incomplete_inspections: 0,
    missing_growth_stage: 0,
    missing_model_version: 0,
    unmatched_station_evidence: 0,
    unsupported_observation_status: 0,
  };
  const groups = new Map<string, {
    stationId: string; domain: string; specialistId: string; specialistVersion: string;
    label: string; taxonId: string | null; cropStage: string; protocolVersion: string;
    boundarySignature: string; rows: Array<{ caseId: string; observedAt: string }>;
  }>();

  for (const observation of observations) {
    const fieldCase = caseMap.get(observation.case_id);
    if (!fieldCase || fieldCase.status !== 'completed') {
      excluded.incomplete_inspections++;
      continue;
    }
    const cropStage = observation.domain === 'soil' ? 'not_applicable' : parseStage(fieldCase.crop_context);
    if (!cropStage) { excluded.missing_growth_stage++; continue; }
    const modelVersion = observation.specialist_version?.trim();
    const provenance = observation.model_provenance;
    if (!modelVersion || !/^sha256:[0-9a-f]{64}$/.test(modelVersion)
      || provenance?.status !== 'verified' || provenance.fingerprint !== modelVersion) {
      excluded.missing_model_version++;
      continue;
    }
    if (!['identified', 'candidate', 'needs_field_verification'].includes(observation.status)) {
      excluded.unsupported_observation_status++;
      continue;
    }
    const linked = (observation.evidence_ids ?? [])
      .map((id) => evidenceMap.get(id))
      .filter((row): row is LongitudinalEvidence => !!row && row.case_id === observation.case_id);
    const matched = linked.map((row) => ({ row, sampling: getSampling(row.quality) }))
      .filter((item) => item.sampling?.status === 'matched'
        && !!item.sampling.stationId && !!item.sampling.protocolVersion
        && !!item.sampling.boundarySignature && !!item.sampling.planSignature);
    if (!matched.length) { excluded.unmatched_station_evidence++; continue; }

    for (const prediction of observation.predictions ?? []) {
      const identity = candidateIdentity(prediction);
      const label = typeof prediction.label === 'string' ? prediction.label.trim() : '';
      if (!identity || !label) continue;
      for (const item of matched) {
        const sampling = item.sampling!;
        const key = [
          sampling.stationId, observation.domain, observation.specialist_id, modelVersion,
          identity, cropStage, sampling.protocolVersion, sampling.boundarySignature,
          sampling.planSignature,
        ].join('|');
        const group = groups.get(key) ?? {
          stationId: sampling.stationId!, domain: observation.domain,
          specialistId: observation.specialist_id, specialistVersion: modelVersion,
          label, taxonId: prediction.taxonId ?? null, cropStage,
          protocolVersion: sampling.protocolVersion!, boundarySignature: sampling.boundarySignature!,
          rows: [],
        };
        group.rows.push({ caseId: fieldCase.id, observedAt: observation.observed_at });
        groups.set(key, group);
      }
    }
  }

  const trends: ComparableStationTrend[] = [...groups.entries()].map(([key, group]) => {
    const byCase = new Map<string, string>();
    for (const row of group.rows) {
      const prior = byCase.get(row.caseId);
      if (!prior || timestamp(row.observedAt) < timestamp(prior)) byCase.set(row.caseId, row.observedAt);
    }
    const dates = [...byCase.values()].sort((a, b) => timestamp(a) - timestamp(b));
    const caseIds = [...byCase.keys()];
    return {
      key, station_id: group.stationId, domain: group.domain, specialist_id: group.specialistId,
      specialist_version: group.specialistVersion, candidate_label: group.label, taxon_id: group.taxonId,
      crop_stage: group.cropStage, protocol_version: group.protocolVersion,
      boundary_signature: group.boundarySignature, first_seen_at: dates[0], latest_seen_at: dates[dates.length - 1],
      inspection_count: caseIds.length, case_ids: caseIds,
      interpretation: caseIds.length > 1 ? 'repeated_at_station' as const : 'single_station_observation' as const,
      limitations: [
        'Candidate recurrence at a fixed station is not disease incidence, pest density, weed cover, severity, or field-wide prevalence.',
        'Only completed inspections with the same growth stage, sampling protocol, farm boundary signature and exact specialist model version are grouped.',
        'A candidate not observed later is not evidence of resolution; non-detection and failed runs are not treated as absence.',
      ],
    };
  }).sort((a, b) => timestamp(b.latest_seen_at) - timestamp(a.latest_seen_at));

  return {
    trends, excluded,
    limitations: [
      'Comparisons are exact-match strata, not statistical estimates of the whole farm.',
      'The same station and growth stage reduce confounding but do not control cultivar, management, camera geometry, weather, observer behaviour or biological variability.',
      'Model-version changes are separated, not normalized; trends across versions are deliberately withheld.',
      'Confidence values are not compared as severity or biological change.',
    ],
  };
}

async function fetchObservations(caseIds: string[], client: any): Promise<LongitudinalObservation[]> {
  const all: LongitudinalObservation[] = [];
  for (let offset = 0; offset < caseIds.length; offset += 100) {
    const batch = caseIds.slice(offset, offset + 100);
    for (let from = 0;; from += 500) {
      const { data, error } = await client.from('gaia_specialist_observations')
        .select('id,case_id,domain,specialist_id,specialist_version,model_provenance,status,predictions,evidence_ids,observed_at')
        .in('case_id', batch).order('observed_at', { ascending: true }).range(from, from + 499);
      if (error) throw error;
      const page = (data ?? []) as LongitudinalObservation[];
      all.push(...page);
      if (page.length < 500) break;
    }
  }
  return all;
}
async function fetchEvidence(evidenceIds: string[], client: any): Promise<LongitudinalEvidence[]> {
  const all: LongitudinalEvidence[] = [];
  for (let offset = 0; offset < evidenceIds.length; offset += 100) {
    const batch = evidenceIds.slice(offset, offset + 100);
    for (let from = 0;; from += 500) {
      const { data, error } = await client.from('gaia_field_evidence')
        .select('id,case_id,captured_at,quality').in('id', batch).range(from, from + 499);
      if (error) throw error;
      const page = (data ?? []) as LongitudinalEvidence[];
      all.push(...page);
      if (page.length < 500) break;
    }
  }
  return all;
}

/** Uses authenticated RLS-scoped reads; no service-role access or public evidence URLs. */
export async function getFarmLongitudinalComparisons(farmId: string): Promise<LongitudinalComparisonResult> {
  if (!farmId?.trim()) throw new Error('A registered farm ID is required.');
  const { supabase } = await import('../../api/supabase');
  const { data: auth, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!auth.session?.user?.id) throw new Error('Sign in to compare farm inspections.');
  const cases: LongitudinalCase[] = [];
  for (let from = 0;; from += 500) {
    const { data: caseRows, error: caseError } = await supabase.from('gaia_field_cases')
      .select('id,farm_id,status,crop_context,created_at').eq('farm_id', farmId)
      .order('created_at', { ascending: true }).range(from, from + 499);
    if (caseError) throw caseError;
    const page = (caseRows ?? []) as LongitudinalCase[];
    cases.push(...page);
    if (page.length < 500) break;
  }
  if (!cases.length) return buildComparableStationTrends([], [], []);
  const caseIds = cases.map((row) => row.id);
  const observations = await fetchObservations(caseIds, supabase);
  const evidenceIds = [...new Set(observations.flatMap((row) => row.evidence_ids ?? []))];
  const evidence = evidenceIds.length ? await fetchEvidence(evidenceIds, supabase) : [];
  return buildComparableStationTrends(cases, observations, evidence);
}
