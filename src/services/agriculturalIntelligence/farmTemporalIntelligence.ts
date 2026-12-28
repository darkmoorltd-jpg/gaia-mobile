/**
 * UAIA Gate 3.5 — temporal farm intelligence.
 * Builds a traceable Digital Farm Twin timeline from owner-scoped field cases
 * and append-only specialist observations. It reports recurrence across
 * inspections; it does not infer prevalence, severity, resolution, yield,
 * or a synthetic farm-health score.
 */

export type TwinCaseStatus = 'capturing' | 'completed' | 'failed' | 'abandoned';
export type TwinObservationStatus = 'identified' | 'candidate' | 'not_detected' | 'insufficient_evidence' | 'needs_field_verification' | 'failed';

export interface TwinFieldCase {
  id: string; farm_id: string; session_id: string; status: TwinCaseStatus;
  crop_context: Record<string, unknown>; created_at: string; completed_at: string | null;
}
export interface TwinSpecialistObservation {
  id: string; case_id: string; domain: string; specialist_id: string;
  status: TwinObservationStatus;
  predictions: Array<{ taxonId?: string | null; scientificName?: string | null; commonName?: string | null; label: string; confidence: number }>;
  evidence_ids: string[]; observed_at: string; confirmation: string; limitations: string[];
}
export interface FarmTwinInspection {
  caseId: string; sessionId: string; status: TwinCaseStatus; startedAt: string;
  completedAt: string | null; cropContext: Record<string, unknown>;
  observationCount: number; evidenceReferenceCount: number; domainsObserved: string[];
}
export interface FarmTwinRecurringCandidate {
  key: string; domain: string; specialistId: string; label: string; taxonId: string | null;
  firstSeenAt: string; lastSeenAt: string; distinctInspectionCount: number;
  observationCount: number; statuses: TwinObservationStatus[]; caseIds: string[];
  interpretation: 'single_inspection' | 'repeated_across_inspections';
}
export interface FarmTwinTimeline {
  farmId: string; generatedAt: string; inspectionCount: number; completedInspectionCount: number;
  inspections: FarmTwinInspection[]; recurringCandidates: FarmTwinRecurringCandidate[];
  limitations: string[];
}
function validDate(value: string): number {
  const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : 0;
}
function candidateKey(domain: string, specialistId: string, prediction: TwinSpecialistObservation['predictions'][number]): string {
  const identity = prediction.taxonId?.trim() || prediction.scientificName?.trim().toLowerCase()
    || prediction.label.trim().toLowerCase().replace(/\s+/g, ' ');
  return domain + '|' + specialistId + '|' + identity;
}

/** Pure aggregation function, separated for deterministic tests. */
export function buildFarmTwinTimeline(
  farmId: string, cases: TwinFieldCase[], observations: TwinSpecialistObservation[],
  generatedAt = new Date().toISOString(),
): FarmTwinTimeline {
  const caseById = new Map(cases.map((item) => [item.id, item]));
  const grouped = new Map<string, TwinSpecialistObservation[]>();
  for (const observation of observations) {
    if (!caseById.has(observation.case_id)) continue;
    const rows = grouped.get(observation.case_id) ?? [];
    rows.push(observation); grouped.set(observation.case_id, rows);
  }
  const inspections = [...cases].sort((a,b) => validDate(a.created_at)-validDate(b.created_at)).map((item) => {
    const rows = grouped.get(item.id) ?? [];
    return {
      caseId:item.id, sessionId:item.session_id, status:item.status, startedAt:item.created_at,
      completedAt:item.completed_at, cropContext:item.crop_context ?? {}, observationCount:rows.length,
      evidenceReferenceCount:new Set(rows.flatMap((row) => row.evidence_ids ?? [])).size,
      domainsObserved:[...new Set(rows.map((row) => row.domain))].sort(),
    };
  });
  const candidateGroups = new Map<string, { domain:string; specialistId:string; label:string; taxonId:string|null; rows:TwinSpecialistObservation[] }>();
  for (const observation of observations) {
    if (!caseById.has(observation.case_id)) continue;
    if (!['identified','candidate','needs_field_verification'].includes(observation.status)) continue;
    for (const prediction of observation.predictions ?? []) {
      if (!prediction.label?.trim()) continue;
      const key = candidateKey(observation.domain, observation.specialist_id, prediction);
      const group = candidateGroups.get(key) ?? {
        domain:observation.domain, specialistId:observation.specialist_id,
        label:prediction.label.trim(), taxonId:prediction.taxonId ?? null, rows:[],
      };
      group.rows.push(observation); candidateGroups.set(key, group);
    }
  }
  const recurringCandidates = [...candidateGroups.entries()].map(([key, group]) => {
    const uniqueCases = [...new Set(group.rows.map((row) => row.case_id))];
    const dates = group.rows.map((row) => row.observed_at).sort((a,b) => validDate(a)-validDate(b));
    return {
      key, domain:group.domain, specialistId:group.specialistId, label:group.label, taxonId:group.taxonId,
      firstSeenAt:dates[0], lastSeenAt:dates[dates.length-1], distinctInspectionCount:uniqueCases.length,
      observationCount:group.rows.length, statuses:[...new Set(group.rows.map((row) => row.status))],
      caseIds:uniqueCases,
      interpretation:uniqueCases.length > 1 ? 'repeated_across_inspections' as const : 'single_inspection' as const,
    };
  }).sort((a,b) => validDate(b.lastSeenAt)-validDate(a.lastSeenAt));
  return {
    farmId, generatedAt, inspectionCount:cases.length,
    completedInspectionCount:cases.filter((item) => item.status === 'completed').length,
    inspections, recurringCandidates,
    limitations:[
      'Repeated specialist candidates indicate recurrence in recorded inspections, not field prevalence or infestation density.',
      'A candidate not seen in a later inspection is not proof that it has been resolved.',
      'Model confidence is not disease severity, crop damage, or farm health.',
      'Comparisons are limited by the locations, angles, image quality, and sampling coverage of each inspection.',
      'The timeline contains only observations available under the signed-in farmer account and current row-level security policies.',
    ],
  };
}

async function fetchAllCases(farmId: string, client: any): Promise<TwinFieldCase[]> {
  const pageSize = 500; const all: TwinFieldCase[] = [];
  for (let from=0;;from+=pageSize) {
    const {data,error} = await client.from('gaia_field_cases')
      .select('id,farm_id,session_id,status,crop_context,created_at,completed_at')
      .eq('farm_id',farmId).order('created_at',{ascending:true}).range(from,from+pageSize-1);
    if (error) throw error;
    const page = (data ?? []) as TwinFieldCase[]; all.push(...page);
    if (page.length < pageSize) break;
  }
  return all;
}
async function fetchObservations(caseIds: string[], client: any): Promise<TwinSpecialistObservation[]> {
  const all: TwinSpecialistObservation[] = [];
  for (let offset=0;offset<caseIds.length;offset+=100) {
    const ids=caseIds.slice(offset,offset+100);
    const {data,error}=await client.from('gaia_specialist_observations')
      .select('id,case_id,domain,specialist_id,status,predictions,evidence_ids,observed_at,confirmation,limitations')
      .in('case_id',ids).order('observed_at',{ascending:true});
    if (error) throw error;
    all.push(...((data ?? []) as TwinSpecialistObservation[]));
  }
  return all;
}
/** RLS remains the authorization boundary; callers cannot request another user's rows. */
export async function getFarmTwinTimeline(farmId: string): Promise<FarmTwinTimeline> {
  if (!farmId?.trim()) throw new Error('A registered farm ID is required.');
  const { supabase } = await import('../../api/supabase');
  const {data,error}=await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.user?.id) throw new Error('Sign in to view this farm timeline.');
  const cases=await fetchAllCases(farmId, supabase);
  const observations=cases.length ? await fetchObservations(cases.map((item)=>item.id), supabase) : [];
  return buildFarmTwinTimeline(farmId,cases,observations);
}
