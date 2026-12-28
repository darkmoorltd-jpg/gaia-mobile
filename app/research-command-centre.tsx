import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import * as DocumentPicker from 'expo-document-picker';
import { supabase } from 'src/api/supabase';

const ROLES = [
  'agronomist','plant_pathologist','soil_scientist','veterinarian',
  'aquaculture_specialist','climate_scientist','agricultural_economist','field_reviewer',
];
const DOMAINS = [
  'crop','pest','soil','livestock','aquaculture','agronomy','veterinary',
  'climate','economics','farm_operations',
];
const POSITIONS = ['support_approval','support_rejection','insufficient_evidence','alternative_finding'];
const RESOLUTIONS = ['uphold_approval','uphold_rejection','request_more_evidence','inconclusive'];
const SOURCE_KINDS = ['peer_reviewed_paper','government_standard','intergovernmental_guidance','textbook','field_protocol','laboratory_report','dataset','other'];
const EVIDENCE_BUCKET = 'gaia-research-evidence';
const CLAIM_TYPES = ['observation','association','causal_finding','recommendation','threshold','prevalence_estimate','diagnostic_criterion','treatment_outcome','methodological_note','limitation'];

type Snapshot = {
  membership: any | null;
  is_verified: boolean;
  cases: any[];
  completed_tasks: any[];
};

export default function ResearchCommandCentre() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const user = useAuth((s: any) => s.user);

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [evidenceSources, setEvidenceSources] = useState<any[]>([]);
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidencePublisher, setEvidencePublisher] = useState('');
  const [evidenceKind, setEvidenceKind] = useState('peer_reviewed_paper');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceDoi, setEvidenceDoi] = useState('');
  const [evidenceDate, setEvidenceDate] = useState('');
  const [evidenceLicense, setEvidenceLicense] = useState('');
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceReviewReasons, setEvidenceReviewReasons] = useState<Record<string,string>>({});
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [researchClaims, setResearchClaims] = useState<any[]>([]);
  const [claimSourceId, setClaimSourceId] = useState('');
  const [claimText, setClaimText] = useState('');
  const [claimExcerpt, setClaimExcerpt] = useState('');
  const [claimPageStart, setClaimPageStart] = useState('1');
  const [claimPageEnd, setClaimPageEnd] = useState('1');
  const [claimSection, setClaimSection] = useState('');
  const [claimDomain, setClaimDomain] = useState('crop');
  const [claimType, setClaimType] = useState('observation');
  const [claimEntities, setClaimEntities] = useState('');
  const [claimStudyDesign, setClaimStudyDesign] = useState('');
  const [claimSampleSize, setClaimSampleSize] = useState('');
  const [claimMethods, setClaimMethods] = useState('');
  const [claimLimitations, setClaimLimitations] = useState('');
  const [claimConfidence, setClaimConfidence] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimReviewReasons, setClaimReviewReasons] = useState<Record<string,string>>({});
  const [literatureJobs, setLiteratureJobs] = useState<any[]>([]);
  const [synthesisReports, setSynthesisReports] = useState<any[]>([]);
  const [synthesisTitle, setSynthesisTitle] = useState('');
  const [synthesisDomain, setSynthesisDomain] = useState('crop');
  const [synthesisScope, setSynthesisScope] = useState('');
  const [synthesisGeography, setSynthesisGeography] = useState('Nigeria');
  const [synthesisSubject, setSynthesisSubject] = useState('');
  const [creatingSynthesis, setCreatingSynthesis] = useState(false);
  const [selectedSynthesisReportId, setSelectedSynthesisReportId] = useState('');
  const [selectedSynthesisClaimId, setSelectedSynthesisClaimId] = useState('');
  const [synthesisEvidenceRole, setSynthesisEvidenceRole] = useState('supports_conclusion');
  const [synthesisInterpretation, setSynthesisInterpretation] = useState('');
  const [synthesisEvidenceSummary, setSynthesisEvidenceSummary] = useState('');
  const [synthesisUncertainty, setSynthesisUncertainty] = useState('');
  const [synthesisImplications, setSynthesisImplications] = useState('');
  const [synthesisReviewReason, setSynthesisReviewReason] = useState<Record<string,string>>({});
  const [knowledgeReleases, setKnowledgeReleases] = useState<any[]>([]);
  const [brainSearchQuery, setBrainSearchQuery] = useState('');
  const [brainSearchResults, setBrainSearchResults] = useState<any[]>([]);
  const [brainTrace, setBrainTrace] = useState<any[]>([]);
  const [brainSearchBusy, setBrainSearchBusy] = useState(false);
  const [brainSearchDomain, setBrainSearchDomain] = useState('');
  const [brainContextTerms, setBrainContextTerms] = useState('');
  const [brainEmbeddingBusy, setBrainEmbeddingBusy] = useState(false);
  const [brainEmbeddingOffset, setBrainEmbeddingOffset] = useState(0);
  const [brainEmbeddingStatus, setBrainEmbeddingStatus] = useState('');
  const [releaseBoundaries, setReleaseBoundaries] = useState('Applies only to the crop/species, production system, geography, study population and environmental conditions represented in the verified evidence. Validate local conditions before operational use.');
  const [releaseExclusions, setReleaseExclusions] = useState('Do not apply outside the documented crop/species, cultivar, geography, treatment, dosage or environmental conditions without additional evidence.');
  const [releaseUncertainty, setReleaseUncertainty] = useState('Evidence remains limited by the reported study designs, sample sizes, methods and documented limitations. This synthesis is not a guarantee of outcomes.');
  const [releaseSafetyClass, setReleaseSafetyClass] = useState('research_only');
  const [releaseChannel, setReleaseChannel] = useState('gaia_brain_internal');
  const [releaseRationales, setReleaseRationales] = useState<Record<string,string>>({});

  const [comparisonCandidates, setComparisonCandidates] = useState<any[]>([]);
  const [comparisonThreshold, setComparisonThreshold] = useState('0.18');
  const [comparisonScanning, setComparisonScanning] = useState(false);
  const [comparisonReviewReasons, setComparisonReviewReasons] = useState<Record<string,string>>({});
  const [semanticCandidates, setSemanticCandidates] = useState<any[]>([]);
  const [semanticThreshold, setSemanticThreshold] = useState('0.68');
  const [semanticScanOffset, setSemanticScanOffset] = useState(0);
  const [semanticWorkerBusy, setSemanticWorkerBusy] = useState(false);
  const [semanticReviewReasons, setSemanticReviewReasons] = useState<Record<string,string>>({});
  const [contextClaimId, setContextClaimId] = useState('');
  const [contextJson, setContextJson] = useState('{"crop":"","cultivar":"","pathogen":"","geography":{"country":"Nigeria","region":""},"soil":{},"climate":{},"treatment":"","dosage":"","study_design":"","outcomes":"","temporal_conditions":""}');
  const [panelContextJson, setPanelContextJson] = useState('{"crop":"unknown","cultivar":"unknown","geography":"unknown","soil":"unknown","climate":"unknown","treatment":"unknown","study_design":"unknown","outcomes":"unknown","temporal_conditions":"unknown"}');
  const [contextPanels, setContextPanels] = useState<any[]>([]);
  const [panelAssessment, setPanelAssessment] = useState<Record<string,any>>({});



  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [displayName, setDisplayName] = useState(user?.user_metadata?.full_name || '');
  const [professionalRole, setProfessionalRole] = useState('agronomist');
  const [domains, setDomains] = useState<string[]>(['crop']);
  const [credentialType, setCredentialType] = useState('professional_registration');
  const [credentialReference, setCredentialReference] = useState('');
  const [credentialIssuer, setCredentialIssuer] = useState('');
  const [submittingMembership, setSubmittingMembership] = useState(false);

  const [taskReason, setTaskReason] = useState<Record<string, string>>({});
  const [opinionCase, setOpinionCase] = useState<any>(null);
  const [position, setPosition] = useState('alternative_finding');
  const [finding, setFinding] = useState('');
  const [rationale, setRationale] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [submittingOpinion, setSubmittingOpinion] = useState(false);

  const [resolutionCase, setResolutionCase] = useState<any>(null);
  const [resolution, setResolution] = useState('inconclusive');
  const [resolutionRationale, setResolutionRationale] = useState('');
  const [resolutionEvidence, setResolutionEvidence] = useState('');

  const load = useCallback(async () => {
    if (!user?.id) { setBusy(false); return; }
    setError('');
    const { data, error: snapError } = await supabase.rpc('gaia_researcher_command_centre_snapshot');
    if (snapError) {
      setError(snapError.message);
      setSnapshot(null);
      setTasks([]);
      setBusy(false);
      setRefreshing(false);
      return;
    }
    const next = data as Snapshot;
    setSnapshot(next);
    if (next?.is_verified) {
      const [{ data: queue, error: queueError }, { data: evidence, error: evidenceError }, { data: claims, error: claimsError }, { data: jobs, error: jobsError }, { data: syntheses, error: synthesesError }, { data: candidates, error: candidatesError }, { data: semantic, error: semanticError }, { data: panels, error: panelsError }, { data: releases, error: releasesError }] = await Promise.all([
        supabase.rpc('gaia_researcher_my_review_queue', { p_status: 'all', p_limit: 40 }),
        supabase.rpc('gaia_researcher_list_evidence', { p_limit: 80 }),
        supabase.rpc('gaia_researcher_list_claims', { p_limit: 100 }),
        supabase.rpc('gaia_researcher_list_literature_jobs', { p_limit: 30 }),
        supabase.rpc('gaia_researcher_list_synthesis_reports', { p_limit: 40 }),
        supabase.rpc('gaia_researcher_list_comparison_candidates', { p_status: 'pending_comparison', p_limit: 40 }),
        supabase.rpc('gaia_researcher_list_semantic_candidates', { p_status: 'pending_expert_assessment', p_limit: 40 }),
        supabase.rpc('gaia_researcher_list_multi_expert_context_panels', { p_limit: 30 }),
        supabase.rpc('gaia_researcher_list_knowledge_release_candidates', { p_limit: 40 }),
      ]);
      if (queueError) setError(queueError.message);
      if (evidenceError) setError(evidenceError.message);
      if (claimsError) setError(claimsError.message);
      if (jobsError) setError(jobsError.message);
      if (synthesesError) setError(synthesesError.message);
      if (candidatesError) setError(candidatesError.message);
      if (semanticError) setError(semanticError.message);
      if (panelsError) setError(panelsError.message);
      if (releasesError) setError(releasesError.message);
      setTasks(queue || []);
      setEvidenceSources(evidence || []);
      setResearchClaims(claims || []);
      setLiteratureJobs(jobs || []);
      setSynthesisReports(syntheses || []);
      setComparisonCandidates(candidates || []);
      setSemanticCandidates(semantic || []);
      setContextPanels(panels || []);
      setKnowledgeReleases(releases || []);
    } else {
      setTasks([]);
      setEvidenceSources([]);
      setResearchClaims([]);
      setLiteratureJobs([]);
      setSynthesisReports([]);
      setComparisonCandidates([]);
      setSemanticCandidates([]);
      setContextPanels([]);
      setKnowledgeReleases([]);
    }
    setBusy(false);
    setRefreshing(false);
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const refresh = async () => {
    setRefreshing(true);
    await load();
  };

  const toggleDomain = (domain: string) => {
    setDomains(current => current.includes(domain)
      ? current.filter(x => x !== domain)
      : [...current, domain]);
  };

  const submitMembership = async () => {
    if (!displayName.trim() || !credentialReference.trim() || !credentialIssuer.trim() || domains.length === 0) {
      Alert.alert('Complete your application', 'Enter your name, credential reference, issuer and at least one research domain.');
      return;
    }
    setSubmittingMembership(true);
    const { error: rpcError } = await supabase.rpc('gaia_researcher_submit_membership', {
      p_display_name: displayName.trim(),
      p_professional_role: professionalRole,
      p_domains: domains,
      p_credential_type: credentialType.trim(),
      p_credential_reference: credentialReference.trim(),
      p_credential_issuer: credentialIssuer.trim(),
      p_credential_evidence: {},
    });
    setSubmittingMembership(false);
    if (rpcError) { Alert.alert('Application failed', rpcError.message); return; }
    Alert.alert('Application submitted', 'Your researcher credentials are pending independent administrator verification.');
    await load();
  };

  const claimTask = async (task: any) => {
    const { data, error: rpcError } = await supabase.rpc('gaia_researcher_claim_review_task', { p_task_id: task.task_id });
    if (rpcError) { Alert.alert('Unable to claim task', rpcError.message); return; }
    if (data !== true) { Alert.alert('Task unavailable', 'Another researcher may have claimed this task. Refresh the queue.'); await load(); return; }
    Alert.alert('Task claimed', 'This review is now assigned to your researcher account.');
    await load();
  };

  const decideTask = async (task: any, decision: string) => {
    const reason = (taskReason[task.task_id] || '').trim();
    if (reason.length < 10) {
      Alert.alert('Rationale required', 'Provide at least 10 characters explaining the scientific basis for this decision.');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('gaia_researcher_decide_review_task', {
      p_task_id: task.task_id, p_decision: decision, p_reason: reason, p_evidence: {},
    });
    if (rpcError) { Alert.alert('Review not saved', rpcError.message); return; }
    if (data !== true) { Alert.alert('Review not saved', 'The server did not confirm the review decision. Refresh and check task status.'); return; }
    Alert.alert('Review recorded', 'Your decision and rationale have been recorded in the review audit trail.');
    await load();
  };

  const openCase = async (task: any) => {
    const reason = (taskReason[task.task_id] || '').trim();
    if (reason.length < 10) {
      Alert.alert('Dispute rationale required', 'Explain why this completed review requires independent adjudication (at least 10 characters).');
      return;
    }
    const { error: rpcError } = await supabase.rpc('gaia_researcher_open_adjudication', {
      p_review_task_id: task.task_id, p_reason: reason, p_minimum_opinions: 2,
    });
    if (rpcError) { Alert.alert('Could not open case', rpcError.message); return; }
    Alert.alert('Adjudication opened', 'The case is now available to independent verified experts in its domain.');
    await load();
  };

  const submitOpinion = async () => {
    if (!opinionCase || finding.trim().length < 20 || rationale.trim().length < 20) {
      Alert.alert('Incomplete opinion', 'Provide a finding and rationale of at least 20 characters each.');
      return;
    }
    setSubmittingOpinion(true);
    const { error: rpcError } = await supabase.rpc('gaia_researcher_submit_adjudication_opinion', {
      p_case_id: opinionCase.id,
      p_position: position,
      p_finding: finding.trim(),
      p_rationale: rationale.trim(),
      p_evidence: evidenceNote.trim() ? { note: evidenceNote.trim() } : {},
      p_source_ids: selectedSourceIds,
      p_conflict_declared: false,
      p_conflict_details: null,
    });
    setSubmittingOpinion(false);
    if (rpcError) { Alert.alert('Opinion not submitted', rpcError.message); return; }
    setOpinionCase(null); setFinding(''); setRationale(''); setEvidenceNote(''); setSelectedSourceIds([]);
    Alert.alert('Independent opinion recorded', 'Your opinion has been preserved separately from the original review.');
    await load();
  };

  const runComparisonDiscovery = async () => {
    const threshold = Number(comparisonThreshold);
    if (!Number.isFinite(threshold) || threshold < 0.08 || threshold > 0.65) {
      Alert.alert('Invalid retrieval threshold', 'Use a value between 0.08 and 0.65. Lower values return more lexical matches and more noise.');
      return;
    }
    setComparisonScanning(true);
    const { data, error: rpcError } = await supabase.rpc('gaia_researcher_generate_comparison_candidates', {
      p_similarity_threshold: threshold, p_limit: 300,
    });
    setComparisonScanning(false);
    if (rpcError) { Alert.alert('Comparison discovery failed', rpcError.message); return; }
    Alert.alert('Candidate scan completed', (data?.new_candidates_created || 0) + ' new lexical comparison candidates created. These are not confirmed contradictions.');
    await load();
  };

  const reviewComparisonCandidate = async (candidate:any, decision:'reviewed_related'|'reviewed_not_relevant'|'escalated_to_adjudication') => {
    const reason = (comparisonReviewReasons[candidate.id] || '').trim();
    if (reason.length < 30) { Alert.alert('Review rationale required', 'Provide at least 30 characters explaining the comparison decision.'); return; }
    const { error: rpcError } = await supabase.rpc('gaia_research_admin_review_comparison_candidate', {
      p_candidate_id: candidate.id, p_decision: decision, p_rationale: reason,
    });
    if (rpcError) { Alert.alert('Candidate review failed', rpcError.message); return; }
    Alert.alert('Candidate review recorded', decision==='reviewed_related' ? 'Marked as related evidence; no support/contradiction conclusion was made.' : decision==='reviewed_not_relevant' ? 'Marked as not relevant to the comparison queue.' : 'Flagged for adjudication follow-up. No adjudication case was automatically created.');
    await load();
  };

  const runSemanticEvidenceEngine = async () => {
    const threshold = Number(semanticThreshold);
    if (!Number.isFinite(threshold) || threshold < 0.35 || threshold > 0.95) {
      Alert.alert('Invalid semantic threshold', 'Use a cosine similarity threshold between 0.35 and 0.95.');
      return;
    }
    Alert.alert(
      'English-only embedding model',
      'This worker uses Supabase gte-small, which supports English text and truncates inputs beyond 512 tokens. Confirm that the claims in this batch are English. Similarity retrieves related claims; it does not decide scientific agreement or contradiction.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'CONFIRM & RUN', onPress: async () => {
          setSemanticWorkerBusy(true);
          const { data: worker, error: workerError } = await supabase.functions.invoke('gaia-semantic-embedding-worker', {
            body: { confirm_english_only: true, batch_size: 20, scan_offset: semanticScanOffset },
          });
          if (workerError || worker?.error) {
            setSemanticWorkerBusy(false);
            Alert.alert('Embedding worker failed', workerError?.message || worker?.error || 'Unknown worker error.');
            return;
          }
          if ((worker?.pending_changed || 0) === 0 && (worker?.failed || 0) === 0 && worker?.has_more_claim_pages) {
            setSemanticScanOffset((current:number) => current + 500);
          } else if (!worker?.has_more_claim_pages && (worker?.pending_changed || 0) === 0 && (worker?.failed || 0) === 0) {
            setSemanticScanOffset(0);
          }
          const { data: discovery, error: discoveryError } = await supabase.rpc('gaia_researcher_generate_semantic_candidates', {
            p_similarity_threshold: threshold, p_limit: 250,
          });
          setSemanticWorkerBusy(false);
          if (discoveryError) {
            Alert.alert('Semantic retrieval failed', discoveryError.message);
            await load();
            return;
          }
          Alert.alert(
            'Semantic retrieval completed',
            (worker?.embedded || 0) + ' claims embedded; ' + (discovery?.new_candidates_created || 0) +
            ' new semantic candidates created.' +
            ((worker?.pending_changed || 0) > 0 ? ' More changed claims remain on this page; run the next batch again.' : (worker?.has_more_claim_pages ? ' Current page complete; the next run scans the next page.' : ' Current verified-claim scan is complete.')) +
            ' No scientific conclusion was generated.'
          );
          await load();
        }},
      ]
    );
  };

  const assessSemanticCandidate = async (candidate:any, assessment:'supports'|'contradicts'|'context_dependent'|'inconclusive'|'not_comparable'|'referred_to_adjudication') => {
    const reason = (semanticReviewReasons[candidate.id] || '').trim();
    if (reason.length < 60) {
      Alert.alert('Scientific rationale required', 'Provide at least 60 characters explaining the comparison, including context and methodological limitations.');
      return;
    }
    const { error: rpcError } = await supabase.rpc('gaia_research_admin_assess_semantic_candidate', {
      p_candidate_id: candidate.id, p_assessment: assessment, p_rationale: reason,
    });
    if (rpcError) { Alert.alert('Assessment not saved', rpcError.message); return; }
    Alert.alert('Independent assessment recorded', assessment==='referred_to_adjudication'
      ? 'Referred for adjudication follow-up. No case was automatically created.'
      : 'Recorded as one independent expert assessment, not a consensus finding or farmer recommendation.');
    await load();
  };

  const createSynthesisReport = async () => {
    if (synthesisTitle.trim().length < 8 || synthesisScope.trim().length < 30) {
      Alert.alert('Incomplete synthesis scope', 'Enter a title of at least 8 characters and a scope statement of at least 30 characters.');
      return;
    }
    setCreatingSynthesis(true);
    const { data, error: rpcError } = await supabase.rpc('gaia_researcher_create_synthesis_report', {
      p_title: synthesisTitle.trim(),
      p_domain: synthesisDomain,
      p_scope_statement: synthesisScope.trim(),
      p_geography: synthesisGeography.trim() || null,
      p_species_or_crop: synthesisSubject.trim() || null,
      p_conditions: {},
    });
    setCreatingSynthesis(false);
    if (rpcError) { Alert.alert('Synthesis draft not created', rpcError.message); return; }
    setSynthesisTitle(''); setSynthesisScope(''); setSynthesisSubject('');
    setSelectedSynthesisReportId(data || '');
    Alert.alert('Synthesis draft created', 'Attach only independently verified claims from at least two distinct publications before submitting it for expert review.');
    await load();
  };

  const attachSynthesisClaim = async () => {
    if (!selectedSynthesisReportId || !selectedSynthesisClaimId || synthesisInterpretation.trim().length < 20) {
      Alert.alert('Incomplete evidence link', 'Select a draft, select a verified claim and explain its relevance in at least 20 characters.');
      return;
    }
    const { error: rpcError } = await supabase.rpc('gaia_researcher_attach_synthesis_claim', {
      p_report_id: selectedSynthesisReportId, p_claim_id: selectedSynthesisClaimId,
      p_evidence_role: synthesisEvidenceRole, p_interpretation: synthesisInterpretation.trim(),
    });
    if (rpcError) { Alert.alert('Claim not attached', rpcError.message); return; }
    setSynthesisInterpretation('');
    Alert.alert('Evidence linked', 'The verified claim has been linked to the synthesis draft.');
    await load();
  };

  const submitSynthesisReport = async (report:any) => {
    if (synthesisEvidenceSummary.trim().length < 80 || synthesisUncertainty.trim().length < 40 || synthesisImplications.trim().length < 30) {
      Alert.alert('Synthesis is incomplete', 'Provide an evidence synthesis (80+ characters), uncertainty statement (40+) and practical implications (30+).');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('gaia_researcher_submit_synthesis_report', {
      p_report_id: report.id, p_evidence_summary: synthesisEvidenceSummary.trim(),
      p_uncertainty_statement: synthesisUncertainty.trim(), p_practical_implications: synthesisImplications.trim(),
    });
    if (rpcError) { Alert.alert('Synthesis not submitted', rpcError.message); return; }
    setSynthesisEvidenceSummary(''); setSynthesisUncertainty(''); setSynthesisImplications('');
    Alert.alert('Synthesis submitted for review', 'The report now awaits independent research administrator review. It is not yet approved for GAIA Brain.');
    await load();
  };

  const publishSynthesisReport = async (report:any, decision:'published'|'rejected') => {
    const reason = (synthesisReviewReason[report.id] || '').trim();
    if (reason.length < 30) { Alert.alert('Review rationale required', 'Provide at least 30 characters explaining the publication decision.'); return; }
    const { error: rpcError } = await supabase.rpc('gaia_research_admin_publish_synthesis_report', {
      p_report_id: report.id, p_decision: decision, p_rationale: reason,
    });
    if (rpcError) { Alert.alert('Review decision failed', rpcError.message); return; }
    Alert.alert('Synthesis review recorded', decision==='published' ? 'The synthesis is now published as an expert-approved report.' : 'The synthesis was rejected with an audit rationale.');
    await load();
  };

  const requestLiteratureExtraction = async (sourceId:string) => {
    const { data, error: requestError } = await supabase.rpc('gaia_researcher_request_literature_extraction', { p_source_id: sourceId });
    if (requestError) {
      Alert.alert('Extraction request failed', requestError.message);
      return;
    }
    const { data: workerData, error: workerError } = await supabase.functions.invoke('gaia-literature-worker', { body: {} });
    if (workerError) {
      Alert.alert('Extraction queued — worker not ready', 'The job is safely queued, but the extraction worker could not run. Check the configured extraction service and worker logs. ' + workerError.message);
    } else if (workerData?.processed) {
      Alert.alert('Literature processing started', 'The worker processed the document and saved ' + (workerData.claims_saved ?? 0) + ' machine-extracted claims. Every claim still requires researcher review.');
    } else {
      Alert.alert('Literature extraction queued', 'The job is queued. No worker job was claimed in this run.');
    }
    await load();
  };

  const submitResearchClaim = async () => {
    const pageStart = Number(claimPageStart);
    const pageEnd = Number(claimPageEnd);
    if (!claimSourceId || claimText.trim().length < 20 || claimExcerpt.trim().length < 10 ||
        !Number.isInteger(pageStart) || !Number.isInteger(pageEnd) || pageStart < 1 || pageEnd < pageStart) {
      Alert.alert('Incomplete claim evidence', 'Choose a verified source, enter a claim and supporting passage, and provide valid page numbers.');
      return;
    }
    let entities:any[] = [];
    try {
      entities = claimEntities.trim() ? JSON.parse(claimEntities) : [];
      if (!Array.isArray(entities)) throw new Error('Entities must be a JSON array.');
    } catch (e:any) {
      Alert.alert('Invalid entities', e?.message || 'Enter entities as a JSON array, for example ["maize","fall armyworm"].');
      return;
    }
    const confidence = claimConfidence.trim() ? Number(claimConfidence) : null;
    if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      Alert.alert('Invalid confidence', 'Confidence must be between 0 and 1.');
      return;
    }
    setSubmittingClaim(true);
    const { error: claimError } = await supabase.rpc('gaia_researcher_submit_claim', {
      p_source_id: claimSourceId, p_claim_text: claimText.trim(), p_supporting_excerpt: claimExcerpt.trim(),
      p_page_start: pageStart, p_page_end: pageEnd, p_section_heading: claimSection.trim() || null,
      p_domain: claimDomain, p_claim_type: claimType, p_entities: entities,
      p_study_design: claimStudyDesign.trim() || null, p_sample_size: claimSampleSize.trim() || null,
      p_methods_summary: claimMethods.trim() || null, p_limitations: claimLimitations.trim() || null,
      p_extraction_method: 'human_assisted', p_confidence: confidence,
    });
    setSubmittingClaim(false);
    if (claimError) { Alert.alert('Claim submission failed', claimError.message); return; }
    setClaimText(''); setClaimExcerpt(''); setClaimPageStart('1'); setClaimPageEnd('1');
    setClaimSection(''); setClaimEntities(''); setClaimStudyDesign(''); setClaimSampleSize('');
    setClaimMethods(''); setClaimLimitations(''); setClaimConfidence('');
    Alert.alert('Claim submitted', 'The claim is stored with its source passage and page provenance. It is pending administrator review.');
    await load();
  };

  const reviewResearchClaim = async (claim:any,status:string) => {
    const rationaleText = (claimReviewReasons[claim.id] || '').trim();
    if (rationaleText.length < 10) {
      Alert.alert('Review rationale required', 'Provide at least 10 characters explaining the claim decision.');
      return;
    }
    const { data, error: reviewError } = await supabase.rpc('gaia_research_admin_review_claim', {
      p_claim_id: claim.id, p_status: status, p_rationale: rationaleText,
    });
    if (reviewError) { Alert.alert('Claim review failed', reviewError.message); return; }
    if (data !== true) { Alert.alert('Review unconfirmed', 'The server did not confirm this decision.'); return; }
    Alert.alert('Claim review recorded', pretty(status));
    await load();
  };

  const uploadEvidence = async () => {
    if (!user?.id || !evidenceTitle.trim()) {
      Alert.alert('Source details required', 'Enter the publication or document title before uploading.');
      return;
    }
    if (evidenceUrl.trim() && !/^https?:\/\//i.test(evidenceUrl.trim())) {
      Alert.alert('Invalid source URL', 'Use a complete HTTP or HTTPS URL.');
      return;
    }
    if (evidenceDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(evidenceDate.trim())) {
      Alert.alert('Invalid publication date', 'Use YYYY-MM-DD.');
      return;
    }
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf','image/jpeg','image/png','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];
    const mime = asset.mimeType || 'application/pdf';
    const size = asset.size || 0;
    if (!size || size > 25 * 1024 * 1024) {
      Alert.alert('File size not accepted', 'The file must be between 1 byte and 25 MB.');
      return;
    }
    setUploadingEvidence(true);
    try {
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100) || 'evidence';
      const objectPath = `${user.id}/${Date.now()}-${safeName}`;
      const response = await fetch(asset.uri);
      if (!response.ok) throw new Error('Could not read the selected document.');
      const blob = await response.blob();
      const { error: storageError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(objectPath, blob, { contentType: mime, upsert: false });
      if (storageError) throw storageError;
      const { error: registerError } = await supabase.rpc('gaia_researcher_register_evidence', {
        p_title: evidenceTitle.trim(), p_publisher: evidencePublisher.trim() || null,
        p_source_kind: evidenceKind, p_canonical_url: evidenceUrl.trim() || null,
        p_doi: evidenceDoi.trim() || null, p_publication_date: evidenceDate.trim() || null,
        p_license_id: evidenceLicense.trim() || null, p_object_path: objectPath,
        p_original_file_name: asset.name, p_mime_type: mime, p_byte_size: size,
        p_description: evidenceDescription.trim() || null,
      });
      if (registerError) {
        await supabase.storage.from(EVIDENCE_BUCKET).remove([objectPath]);
        throw registerError;
      }
      setEvidenceTitle(''); setEvidencePublisher(''); setEvidenceUrl(''); setEvidenceDoi('');
      setEvidenceDate(''); setEvidenceLicense(''); setEvidenceDescription('');
      Alert.alert('Evidence submitted', 'The document is stored privately. Its source record remains pending scientific verification.');
      await load();
    } catch (e:any) {
      Alert.alert('Evidence upload failed', e?.message || 'Unable to upload evidence.');
    } finally {
      setUploadingEvidence(false);
    }
  };

  const openEvidenceFile = async (item:any) => {
    const { data, error: signedError } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(item.object_path, 300);
    if (signedError || !data?.signedUrl) {
      Alert.alert('Evidence unavailable', signedError?.message || 'Could not create a temporary access link.');
      return;
    }
    await Linking.openURL(data.signedUrl);
  };

  const reviewEvidenceSource = async (item:any, approve:boolean) => {
    const reason = (evidenceReviewReasons[item.source_id] || '').trim();
    if (reason.length < 10) {
      Alert.alert('Review rationale required', 'Provide at least 10 characters explaining the source verification decision.');
      return;
    }
    const { data, error: reviewError } = await supabase.rpc('gaia_research_admin_review_evidence', {
      p_source_id: item.source_id, p_approve: approve, p_reason: reason,
    });
    if (reviewError) {
      Alert.alert('Source review failed', reviewError.message);
      return;
    }
    if (data !== true) {
      Alert.alert('Source review unconfirmed', 'The server did not confirm the verification decision.');
      return;
    }
    Alert.alert('Evidence source updated', approve ? 'The source is now marked verified.' : 'The source was rejected.');
    await load();
  };

  const resolveCase = async () => {
    if (!resolutionCase || resolutionRationale.trim().length < 20) {
      Alert.alert('Rationale required', 'Provide at least 20 characters explaining the adjudication.');
      return;
    }
    const { error: rpcError } = await supabase.rpc('gaia_researcher_resolve_adjudication', {
      p_case_id: resolutionCase.id,
      p_resolution: resolution,
      p_rationale: resolutionRationale.trim(),
      p_evidence: resolutionEvidence.trim() ? { note: resolutionEvidence.trim() } : {},
    });
    if (rpcError) { Alert.alert('Resolution not saved', rpcError.message); return; }
    setResolutionCase(null); setResolutionRationale(''); setResolutionEvidence('');
    Alert.alert('Adjudication recorded', resolution === 'request_more_evidence'
      ? 'The case has been returned for additional evidence.'
      : 'The adjudication decision has been recorded.');
    await load();
  };

  const member = snapshot?.membership;
  const verified = snapshot?.is_verified === true;
  const isResearchAdmin = member?.professional_role === 'research_admin';
  const cases = snapshot?.cases || [];
  const completedTasks = snapshot?.completed_tasks || [];

  if (busy) return <View style={styles.center}><ActivityIndicator color={p.neon} size="large" /><Text style={styles.muted}>Loading research workspace…</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.neon} />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
        <Text style={styles.kicker}>DARKMOORAI · SCIENTIFIC GOVERNANCE</Text>
        <Text style={styles.title}>Research Command Centre</Text>
        <Text style={styles.subtitle}>Expert review, independent evidence and scientific adjudication.</Text>

        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

        {!member ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Researcher registration</Text>
            <Text style={styles.muted}>Submit your professional credentials. Your account remains restricted until a verified research administrator approves it.</Text>
            <Field label="Professional name" value={displayName} onChangeText={setDisplayName} styles={styles} />
            <Text style={styles.label}>Professional role</Text>
            <View style={styles.chips}>{ROLES.map(x => <Chip key={x} label={pretty(x)} active={professionalRole===x} onPress={() => setProfessionalRole(x)} styles={styles} />)}</View>
            <Text style={styles.label}>Research domains</Text>
            <View style={styles.chips}>{DOMAINS.map(x => <Chip key={x} label={pretty(x)} active={domains.includes(x)} onPress={() => toggleDomain(x)} styles={styles} />)}</View>
            <Field label="Credential type" value={credentialType} onChangeText={setCredentialType} styles={styles} />
            <Field label="Credential / registration reference" value={credentialReference} onChangeText={setCredentialReference} styles={styles} />
            <Field label="Issuing institution" value={credentialIssuer} onChangeText={setCredentialIssuer} styles={styles} />
            <Action label={submittingMembership ? 'SUBMITTING…' : 'SUBMIT CREDENTIALS'} onPress={submitMembership} disabled={submittingMembership} styles={styles} />
          </View>
        ) : !verified ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Credential verification pending</Text>
            <Text style={styles.status}>{String(member.credential_status || 'pending').toUpperCase()}</Text>
            <Text style={styles.body}>Your researcher profile has been submitted. Research review and adjudication functions remain locked until an authorized administrator verifies your credentials.</Text>
            <Text style={styles.muted}>Role: {pretty(member.professional_role)} · Domains: {(member.domains || []).map(pretty).join(', ')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.statsRow}>
              <Stat label="REVIEW TASKS" value={tasks.length} styles={styles} />
              <Stat label="OPEN CASES" value={cases.filter((c:any)=>!['resolved','closed'].includes(c.status)).length} styles={styles} />
              <Stat label="MY ROLE" value={isResearchAdmin ? 'ADMIN' : 'EXPERT'} styles={styles} />
            </View>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Verified researcher</Text>
              <Text style={styles.body}>{member.display_name}</Text>
              <Text style={styles.muted}>{pretty(member.professional_role)} · {(member.domains || []).map(pretty).join(', ')}</Text>
              <Text style={styles.verified}>✓ CREDENTIALS VERIFIED</Text>
            </View>

            <Text style={styles.sectionTitle}>Expert review queue</Text>
            {tasks.length === 0 ? <Text style={styles.empty}>No review tasks are currently available in your verified domains.</Text> : tasks.map((task:any) => (
              <View key={task.task_id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{pretty(task.task_family || task.event_type || 'Research review')}</Text><Badge label={task.review_status} styles={styles} /></View>
                <Text style={styles.muted}>{pretty(task.domain)} · Quality score {task.quality_score ?? '—'} · Captured {task.captured_at ? new Date(task.captured_at).toLocaleDateString() : '—'}</Text>
                {Array.isArray(task.quality_reasons) && task.quality_reasons.length ? <Text style={styles.small}>Quality flags: {task.quality_reasons.join(', ')}</Text> : null}
                {['pending'].includes(task.review_status) ? (
                  <Action label="CLAIM REVIEW TASK" onPress={() => claimTask(task)} styles={styles} />
                ) : ['assigned','in_review'].includes(task.review_status) ? (
                  <>
                    <Field label="Scientific rationale" value={taskReason[task.task_id] || ''} onChangeText={(v:string)=>setTaskReason(s=>({...s,[task.task_id]:v}))} multiline styles={styles} />
                    <View style={styles.buttonRow}>
                      <Action label="APPROVE" onPress={() => decideTask(task,'approve')} styles={styles} compact />
                      <Action label="REJECT" onPress={() => decideTask(task,'reject')} styles={styles} compact danger />
                      <Action label="NEED EVIDENCE" onPress={() => decideTask(task,'request_evidence')} styles={styles} compact />
                    </View>
                  </>
                ) : null}
              </View>
            ))}

            <Text style={styles.sectionTitle}>My completed expert reviews</Text>
            {completedTasks.length === 0 ? <Text style={styles.empty}>Completed reviews you personally decided will appear here for escalation when justified.</Text> : completedTasks.map((task:any) => (
              <View key={task.task_id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{pretty(task.task_family || task.event_type || 'Completed review')}</Text><Badge label={task.review_status} styles={styles} /></View>
                <Text style={styles.muted}>{pretty(task.domain)} · Quality score {task.quality_score ?? '—'} · Resolved {task.resolved_at ? new Date(task.resolved_at).toLocaleDateString() : '—'}</Text>
                <Text style={styles.small}>{task.resolution_reason || 'No rationale supplied.'}</Text>
                {cases.some((c:any) => c.review_task_id === task.task_id) ? (
                  <Text style={styles.verified}>ADJUDICATION CASE ALREADY OPENED</Text>
                ) : (
                  <>
                    <Field label="Reason for independent adjudication" value={taskReason[task.task_id] || ''} onChangeText={(v:string)=>setTaskReason(s=>({...s,[task.task_id]:v}))} multiline styles={styles} />
                    <Action label="OPEN ADJUDICATION" onPress={() => openCase(task)} styles={styles} />
                  </>
                )}
              </View>
            ))}

            <Text style={styles.sectionTitle}>Scientific Evidence Vault</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Register research evidence</Text>
              <Text style={styles.muted}>Upload source documents privately. New sources remain pending until a verified research administrator checks their identity, publication details and relevance.</Text>
              <Field label="Document / publication title" value={evidenceTitle} onChangeText={setEvidenceTitle} styles={styles} />
              <Field label="Publisher / institution" value={evidencePublisher} onChangeText={setEvidencePublisher} styles={styles} />
              <Text style={styles.label}>Source classification</Text>
              <View style={styles.chips}>{SOURCE_KINDS.map(x=><Chip key={x} label={pretty(x)} active={evidenceKind===x} onPress={()=>setEvidenceKind(x)} styles={styles}/>)}</View>
              <Field label="Canonical URL (optional)" value={evidenceUrl} onChangeText={setEvidenceUrl} styles={styles} />
              <Field label="DOI (optional)" value={evidenceDoi} onChangeText={setEvidenceDoi} styles={styles} />
              <Field label="Publication date YYYY-MM-DD (optional)" value={evidenceDate} onChangeText={setEvidenceDate} styles={styles} />
              <Field label="License identifier (optional)" value={evidenceLicense} onChangeText={setEvidenceLicense} styles={styles} />
              <Field label="Relevance / evidence description" value={evidenceDescription} onChangeText={setEvidenceDescription} multiline styles={styles} />
              <Action label={uploadingEvidence ? 'UPLOADING…' : 'SELECT DOCUMENT & UPLOAD'} onPress={uploadEvidence} disabled={uploadingEvidence} styles={styles}/>
              <Text style={styles.small}>Accepted: PDF, JPG, PNG, TXT and DOCX · Maximum 25 MB · Private bucket.</Text>
            </View>
            {evidenceSources.length===0 ? <Text style={styles.empty}>No evidence documents have been registered yet.</Text> : evidenceSources.map((item:any)=>(
              <View key={item.source_id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{item.title}</Text><Badge label={item.verification_status} styles={styles}/></View>
                <Text style={styles.muted}>{pretty(item.source_kind)} · {item.publisher || 'Publisher not supplied'} · {(item.byte_size/1024/1024).toFixed(2)} MB</Text>
                {item.doi ? <Text style={styles.small}>DOI: {item.doi}</Text> : null}
                {item.canonical_url ? <Text style={styles.small}>{item.canonical_url}</Text> : null}
                {item.description ? <Text style={styles.body}>{item.description}</Text> : null}
                <Action label="OPEN DOCUMENT (5-MINUTE LINK)" onPress={()=>openEvidenceFile(item)} styles={styles} secondary/>
                {item.verification_status==='verified' && item.asset_status==='available' ? <Action label="QUEUE AI LITERATURE EXTRACTION" onPress={()=>requestLiteratureExtraction(item.source_id)} styles={styles} secondary/> : null}
                {isResearchAdmin && item.verification_status==='pending' ? (
                  <>
                    <Field label="Verification rationale" value={evidenceReviewReasons[item.source_id] || ''} onChangeText={(v:string)=>setEvidenceReviewReasons(old=>({...old,[item.source_id]:v}))} multiline styles={styles}/>
                    <View style={styles.buttonRow}>
                      <Action label="VERIFY SOURCE" onPress={()=>reviewEvidenceSource(item,true)} styles={styles} compact/>
                      <Action label="REJECT SOURCE" onPress={()=>reviewEvidenceSource(item,false)} styles={styles} compact danger/>
                    </View>
                  </>
                ) : null}
              </View>
            ))}

            <Text style={styles.sectionTitle}>Automated Literature Processing Queue</Text>
            {literatureJobs.length===0 ? <Text style={styles.empty}>No literature extraction jobs requested yet.</Text> : literatureJobs.map((job:any)=>(
              <View key={job.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{job.source_title}</Text><Badge label={job.status} styles={styles}/></View>
                <Text style={styles.muted}>Attempts: {job.attempts} · Extracted claims: {job.extracted_claim_count}</Text>
                {job.error_code ? <Text style={styles.small}>Last error: {job.error_code}</Text> : null}
                <Text style={styles.small}>Submitted: {new Date(job.created_at).toLocaleString()}</Text>
              </View>
            ))}

            <Text style={styles.sectionTitle}>Evidence Intelligence & Contradiction Discovery</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Cross-publication claim comparison</Text>
              <Text style={styles.muted}>This first release uses PostgreSQL trigram lexical similarity to find potentially related wording across independently verified claims and publications. It does not understand meaning, detect negation reliably, infer contradiction, rank study quality or establish scientific truth. Every candidate requires expert comparison.</Text>
              <Field label="Lexical similarity threshold (0.08–0.65)" value={comparisonThreshold} onChangeText={setComparisonThreshold} styles={styles}/>
              <Action label={comparisonScanning?'SCANNING…':'DISCOVER COMPARISON CANDIDATES'} disabled={comparisonScanning} onPress={runComparisonDiscovery} styles={styles}/>
              <Text style={styles.small}>Only verified claims from verified publications within your approved research domains are considered. Different publications and matching domains are required.</Text>
            </View>
            {comparisonCandidates.length===0 ? <Text style={styles.empty}>No pending comparison candidates. Run discovery after verified claims have been registered.</Text> : comparisonCandidates.map((candidate:any)=>(
              <View key={candidate.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>Potentially related claims</Text><Badge label={candidate.status} styles={styles}/></View>
                <Text style={styles.small}>Lexical overlap: {(Number(candidate.lexical_similarity)*100).toFixed(1)}% · {candidate.candidate_method}</Text>
                <Text style={styles.small}>This percentage is character/word-pattern overlap, not probability of contradiction.</Text>
                {[candidate.claim_a,candidate.claim_b].map((claim:any,index:number)=>(
                  <View key={claim.id} style={{marginTop:12,paddingTop:10,borderTopWidth:1,borderTopColor:p.border}}>
                    <Text style={styles.label}>Publication {index+1}: {claim.source_title}</Text>
                    <Text style={styles.body}>{claim.claim_text}</Text>
                    <Text style={styles.small}>{claim.publisher || 'Publisher not recorded'} · pp. {claim.page_start ?? '—'}–{claim.page_end ?? '—'} · {pretty(claim.study_design || 'study design not recorded')}</Text>
                    <Text style={styles.small}>Sample: {claim.sample_size || 'Not recorded'} · DOI: {claim.doi || 'Not recorded'}</Text>
                    {claim.excerpt ? <Text style={styles.muted}>“{claim.excerpt}”</Text> : null}
                    {claim.limitations ? <Text style={styles.small}>Limitations: {claim.limitations}</Text> : null}
                  </View>
                ))}
                <Text style={styles.small}>Context comparison: study design differs — {candidate.context_differences?.study_design_differs ? 'yes' : 'no / not recorded'}; methods differ — {candidate.context_differences?.methods_summary_differs ? 'yes' : 'no / not recorded'}.</Text>
                {snapshot?.membership?.professional_role==='research_admin' && candidate.status==='pending_comparison' ? (
                  <>
                    <Field label="Independent review rationale (30+ characters)" value={comparisonReviewReasons[candidate.id]||''} onChangeText={(v:string)=>setComparisonReviewReasons(old=>({...old,[candidate.id]:v}))} multiline styles={styles}/>
                    <View style={styles.buttonRow}>
                      <Action label="RELATED" onPress={()=>reviewComparisonCandidate(candidate,'reviewed_related')} styles={styles} compact/>
                      <Action label="NOT RELEVANT" onPress={()=>reviewComparisonCandidate(candidate,'reviewed_not_relevant')} styles={styles} compact danger/>
                    </View>
                    <Action label="FLAG FOR ADJUDICATION FOLLOW-UP" onPress={()=>reviewComparisonCandidate(candidate,'escalated_to_adjudication')} styles={styles} secondary/>
                  </>
                ) : null}
                {candidate.review_rationale ? <Text style={styles.muted}>Review: {candidate.review_rationale}</Text> : null}
              </View>
            ))}

            <Text style={styles.sectionTitle}>Semantic Evidence Reasoning Engine v2</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Versioned scientific claim embeddings</Text>
              <Text style={styles.muted}>GAIA generates 384-dimensional embeddings with Supabase gte-small. This model is English-only and truncates long inputs at 512 tokens. The worker only processes independently verified claims from verified publications. It records model identity and an input SHA-256 fingerprint so changed claims can be re-embedded.</Text>
              <Text style={styles.small}>Semantic similarity is not a contradiction probability, evidence grade, causal conclusion or measure of study quality. Claims must be compared in their actual scientific context.</Text>
              <Field label="Cosine similarity threshold (0.35–0.95)" value={semanticThreshold} onChangeText={setSemanticThreshold} styles={styles}/>
              <Action label={semanticWorkerBusy?'GENERATING EMBEDDINGS…':'GENERATE EMBEDDINGS & DISCOVER SEMANTIC CANDIDATES'} disabled={semanticWorkerBusy} onPress={runSemanticEvidenceEngine} styles={styles}/>
              <Text style={styles.small}>Each run processes up to 20 changed claims from a 500-claim page in your approved domains. The workspace advances through pages and repeats changed batches until the scan is complete. No third-party embedding API is used.</Text>
            </View>
            {semanticCandidates.length===0 ? <Text style={styles.empty}>No pending semantic candidates. Generate embeddings after verified research claims have been registered.</Text> : semanticCandidates.map((candidate:any)=>(
              <View key={candidate.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>Semantic evidence candidate</Text><Badge label={candidate.status} styles={styles}/></View>
                <Text style={styles.small}>Cosine similarity: {(Number(candidate.cosine_similarity)*100).toFixed(1)}% · {candidate.model_id}</Text>
                <Text style={styles.muted}>This score measures embedding proximity only. It does not mean the claims agree or contradict each other.</Text>
                {[candidate.claim_a,candidate.claim_b].map((claim:any,index:number)=>(
                  <View key={claim.id} style={{marginTop:12,paddingTop:10,borderTopWidth:1,borderTopColor:p.border}}>
                    <Text style={styles.label}>Study {index+1}: {claim.source_title}</Text>
                    <Text style={styles.body}>{claim.claim_text}</Text>
                    <Text style={styles.small}>{claim.publisher || 'Publisher not recorded'} · {pretty(claim.domain)} · {pretty(claim.claim_type)} · {pretty(claim.study_design || 'study design not recorded')}</Text>
                    <Text style={styles.small}>Sample: {claim.sample_size || 'Not recorded'} · pp. {claim.page_start ?? '—'}–{claim.page_end ?? '—'} · DOI: {claim.doi || 'Not recorded'}</Text>
                    {claim.excerpt ? <Text style={styles.muted}>“{claim.excerpt}”</Text> : null}
                    {claim.methods_summary ? <Text style={styles.small}>Methods: {claim.methods_summary}</Text> : null}
                    {claim.limitations ? <Text style={styles.small}>Limitations: {claim.limitations}</Text> : null}
                  </View>
                ))}
                <Text style={styles.small}>Context flags: study design differs — {candidate.context_snapshot?.study_design_differs ? 'yes' : 'no / not recorded'}; methods differ — {candidate.context_snapshot?.methods_differ ? 'yes' : 'no / not recorded'}.</Text>
                {snapshot?.membership?.professional_role==='research_admin' && candidate.status==='pending_expert_assessment' ? (
                  <>
                    <Field label="Independent scientific rationale (60+ characters)" value={semanticReviewReasons[candidate.id]||''} onChangeText={(v:string)=>setSemanticReviewReasons(old=>({...old,[candidate.id]:v}))} multiline styles={styles}/>
                    <View style={styles.buttonRow}>
                      <Action label="SUPPORTS" onPress={()=>assessSemanticCandidate(candidate,'supports')} styles={styles} compact/>
                      <Action label="CONTRADICTS" onPress={()=>assessSemanticCandidate(candidate,'contradicts')} styles={styles} compact danger/>
                    </View>
                    <View style={styles.buttonRow}>
                      <Action label="CONTEXT DEPENDENT" onPress={()=>assessSemanticCandidate(candidate,'context_dependent')} styles={styles} compact/>
                      <Action label="INCONCLUSIVE" onPress={()=>assessSemanticCandidate(candidate,'inconclusive')} styles={styles} compact/>
                    </View>
                    <View style={styles.buttonRow}>
                      <Action label="NOT COMPARABLE" onPress={()=>assessSemanticCandidate(candidate,'not_comparable')} styles={styles} compact/>
                      <Action label="REFER TO ADJUDICATION" onPress={()=>assessSemanticCandidate(candidate,'referred_to_adjudication')} styles={styles} compact/>
                    </View>
                  </>
                ) : null}
                {candidate.assessment ? <Text style={styles.muted}>Independent assessment: {pretty(candidate.assessment)} · {candidate.review_rationale}</Text> : null}
              </View>
            ))}


            <Text style={styles.sectionTitle}>Scientific Context & Multi-Expert Reasoning v3</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Structured context normalization</Text>
              <Text style={styles.muted}>Record the conditions under which a claim was observed: crop/species, cultivar, pathogen, geography, soil, climate, treatment and dose, study design, outcomes and time window. Use explicit "unknown" rather than silently filling missing values. Context records are versioned and never overwrite source evidence.</Text>
              <Text style={styles.label}>Verified claim to contextualize</Text>
              <View style={styles.chips}>{researchClaims.filter((c:any)=>c.review_status==='verified').slice(0,30).map((c:any)=><Chip key={c.id} label={(c.claim_text||'').slice(0,34)} active={contextClaimId===c.id} onPress={()=>setContextClaimId(c.id)} styles={styles}/>)}</View>
              <Field label="Context JSON (structured fields; unknown is not a match)" value={contextJson} onChangeText={setContextJson} multiline styles={styles}/>
              <Action label="SAVE VERSIONED CLAIM CONTEXT" onPress={async()=>{
                if(!contextClaimId){Alert.alert('Select a claim','Choose a verified claim first.');return;}
                try{const parsed=JSON.parse(contextJson);const {error:e}=await supabase.rpc('gaia_researcher_upsert_claim_context',{p_claim_id:contextClaimId,p_context:parsed});if(e)throw e;Alert.alert('Context version saved','The new context profile is stored separately from the source claim.');}catch(e:any){Alert.alert('Context not saved',e?.message||'Invalid JSON.');}
              }} styles={styles}/>
            </View>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Independent multi-expert panel</Text>
              <Text style={styles.muted}>Open a panel from a semantic candidate. Three or more verified experts in the research domain must assess applicability, methodological quality, limitations and context alignment. The panel reports disagreement; it does not turn majority vote into scientific truth.</Text>
              <Field label="Context comparison JSON (claim A vs B; record match/mismatch/unknown)" value={panelContextJson} onChangeText={setPanelContextJson} multiline styles={styles}/>
              {semanticCandidates.map((c:any)=><View key={c.id} style={{marginTop:8}}>
                <Text style={styles.small}>{(c.claim_a?.claim_text||'').slice(0,90)} ↔ {(c.claim_b?.claim_text||'').slice(0,90)}</Text>
                <Action label="OPEN 3-EXPERT PANEL" onPress={async()=>{try{const parsed=JSON.parse(panelContextJson);const {error:e}=await supabase.rpc('gaia_researcher_open_multi_expert_context_panel',{p_candidate_id:c.id,p_context_comparison:parsed,p_minimum_reviewers:3});if(e)throw e;Alert.alert('Panel opened','Independent domain experts can now submit separate assessments.');await load();}catch(e:any){Alert.alert('Panel not opened',e?.message||'Invalid comparison JSON.');}}} styles={styles} compact/>
              </View>)}
            </View>
            {contextPanels.map((panel:any)=><View key={panel.panel_id} style={styles.card}>
              <View style={styles.rowBetween}><Text style={styles.cardTitle}>Expert context panel</Text><Badge label={panel.status} styles={styles}/></View>
              <Text style={styles.small}>Independent assessments: {panel.review_count}/{panel.minimum_reviewers}</Text>
              <Text style={styles.body}>Claim A: {panel.claim_a}</Text><Text style={styles.body}>Claim B: {panel.claim_b}</Text>
              <Text style={styles.small}>Context comparison: {JSON.stringify(panel.context_comparison)}</Text>
              {(panel.assessments||[]).map((a:any,i:number)=><View key={i} style={{marginTop:8}}><Text style={styles.label}>{pretty(a.assessment)} · quality {a.methodological_quality}/5 · context {a.context_alignment}</Text><Text style={styles.small}>Applicability: {a.applicability}</Text><Text style={styles.small}>Limitations: {a.limitations}</Text></View>)}
              {panel.status==='open' ? <>
                <Text style={styles.label}>Your independent assessment</Text>
                <View style={styles.chips}>{['supports','contradicts','context_dependent','not_comparable','inconclusive'].map(x=><Chip key={x} label={pretty(x)} active={panelAssessment[panel.panel_id]?.assessment===x} onPress={()=>setPanelAssessment(old=>({...old,[panel.panel_id]:{...(old[panel.panel_id]||{}),assessment:x}}))} styles={styles}/>)}</View>
                <Field label="Applicability boundary (40+ chars)" value={panelAssessment[panel.panel_id]?.applicability||''} onChangeText={(v:string)=>setPanelAssessment(old=>({...old,[panel.panel_id]:{...(old[panel.panel_id]||{}),applicability:v}}))} multiline styles={styles}/>
                <Field label="Methodological quality (1–5)" value={panelAssessment[panel.panel_id]?.quality||'3'} onChangeText={(v:string)=>setPanelAssessment(old=>({...old,[panel.panel_id]:{...(old[panel.panel_id]||{}),quality:v}}))} styles={styles}/>
                <Field label="Methodological limitations (30+ chars)" value={panelAssessment[panel.panel_id]?.limitations||''} onChangeText={(v:string)=>setPanelAssessment(old=>({...old,[panel.panel_id]:{...(old[panel.panel_id]||{}),limitations:v}}))} multiline styles={styles}/>
                <View style={styles.chips}>{['high','partial','low','unknown'].map(x=><Chip key={x} label={'Context '+x} active={panelAssessment[panel.panel_id]?.alignment===x} onPress={()=>setPanelAssessment(old=>({...old,[panel.panel_id]:{...(old[panel.panel_id]||{}),alignment:x}}))} styles={styles}/>)}</View>
                <Action label="SUBMIT INDEPENDENT ASSESSMENT" onPress={async()=>{const a=panelAssessment[panel.panel_id]||{};try{const {error:e}=await supabase.rpc('gaia_researcher_submit_multi_expert_context_assessment',{p_panel_id:panel.panel_id,p_assessment:a.assessment,p_applicability:a.applicability,p_methodological_quality:Number(a.quality),p_limitations:a.limitations,p_context_alignment:a.alignment,p_declared_conflict:false,p_conflict_details:null});if(e)throw e;Alert.alert('Assessment recorded','Your independent assessment is immutable and attributed to your verified researcher identity.');await load();}catch(e:any){Alert.alert('Assessment not saved',e?.message||'Complete every field.');}}} styles={styles}/>
              </>:null}
            </View>)}

            <Text style={styles.sectionTitle}>Scientific Knowledge Synthesis</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Create an evidence synthesis draft</Text>
              <Text style={styles.muted}>A synthesis is not a vote. Only verified claims can be attached. Publication requires at least two claims from two distinct publications, explicit uncertainty and independent administrator approval.</Text>
              <Field label="Synthesis title" value={synthesisTitle} onChangeText={setSynthesisTitle} styles={styles}/>
              <Field label="Scope statement (population, exposure/intervention, outcome and study context)" value={synthesisScope} onChangeText={setSynthesisScope} multiline styles={styles}/>
              <Text style={styles.label}>Research domain</Text>
              <View style={styles.chips}>{DOMAINS.map(x=><Chip key={x} label={pretty(x)} active={synthesisDomain===x} onPress={()=>setSynthesisDomain(x)} styles={styles}/>)}</View>
              <Field label="Geography (e.g. Nigeria, humid tropics)" value={synthesisGeography} onChangeText={setSynthesisGeography} styles={styles}/>
              <Field label="Crop, species or production system" value={synthesisSubject} onChangeText={setSynthesisSubject} styles={styles}/>
              <Action label={creatingSynthesis?'CREATING…':'CREATE SYNTHESIS DRAFT'} disabled={creatingSynthesis} onPress={createSynthesisReport} styles={styles}/>
            </View>
            {synthesisReports.map((report:any)=>(
              <View key={report.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{report.title}</Text><Badge label={report.status} styles={styles}/></View>
                <Text style={styles.muted}>{pretty(report.domain)} · {report.geography || 'Geography not specified'} · Version {report.version}</Text>
                <Text style={styles.body}>{report.scope_statement}</Text>
                <Text style={styles.small}>{report.claim_count} linked claims · {report.source_count} distinct publications</Text>
                {(report.claims||[]).map((claim:any)=>(
                  <View key={claim.claim_id} style={{marginTop:10,paddingTop:9,borderTopWidth:1,borderTopColor:p.border}}>
                    <Text style={styles.body}>{claim.claim_text}</Text>
                    <Text style={styles.small}>{claim.source_title} · pp. {claim.page_start}-{claim.page_end} · {pretty(claim.evidence_role)}</Text>
                    <Text style={styles.small}>“{claim.excerpt}”</Text>
                    <Text style={styles.muted}>{claim.interpretation}</Text>
                  </View>
                ))}
                {report.status==='draft' || report.status==='rejected' ? (
                  <>
                    <Text style={styles.label}>Attach a verified scientific claim</Text>
                    <View style={styles.chips}>{researchClaims.filter((x:any)=>x.review_status==='verified').map((claim:any)=><Chip key={claim.id} label={(claim.claim_text||'').slice(0,48)} active={selectedSynthesisReportId===report.id && selectedSynthesisClaimId===claim.id} onPress={()=>{setSelectedSynthesisReportId(report.id);setSelectedSynthesisClaimId(claim.id);}} styles={styles}/>)}</View>
                    <Text style={styles.label}>Evidence role</Text>
                    <View style={styles.chips}>{['supports_conclusion','contradicts_conclusion','contextualizes','background'].map(x=><Chip key={x} label={pretty(x)} active={synthesisEvidenceRole===x} onPress={()=>setSynthesisEvidenceRole(x)} styles={styles}/>)}</View>
                    <Field label="Why this claim matters in this scope (20+ characters)" value={synthesisInterpretation} onChangeText={setSynthesisInterpretation} multiline styles={styles}/>
                    <Action label="ATTACH SELECTED VERIFIED CLAIM" onPress={attachSynthesisClaim} styles={styles} secondary/>
                    <Field label="Evidence synthesis (minimum 80 characters)" value={synthesisEvidenceSummary} onChangeText={setSynthesisEvidenceSummary} multiline styles={styles}/>
                    <Field label="Uncertainty and limitations (minimum 40 characters)" value={synthesisUncertainty} onChangeText={setSynthesisUncertainty} multiline styles={styles}/>
                    <Field label="Practical implications and applicability (minimum 30 characters)" value={synthesisImplications} onChangeText={setSynthesisImplications} multiline styles={styles}/>
                    <Action label="SUBMIT FOR INDEPENDENT REVIEW" onPress={()=>submitSynthesisReport(report)} styles={styles}/>
                  </>
                ) : null}
                {report.status==='under_review' && snapshot?.membership?.professional_role==='research_admin' ? (
                  <>
                    <Field label="Administrator review rationale (30+ characters)" value={synthesisReviewReason[report.id]||''} onChangeText={(v:string)=>setSynthesisReviewReason(old=>({...old,[report.id]:v}))} multiline styles={styles}/>
                    <View style={styles.buttonRow}>
                      <Action label="PUBLISH" onPress={()=>publishSynthesisReport(report,'published')} styles={styles} compact/>
                      <Action label="REJECT" onPress={()=>publishSynthesisReport(report,'rejected')} styles={styles} compact danger/>
                    </View>
                  </>
                ) : null}
                {report.status==='published' ? <Text style={styles.verified}>EXPERT-APPROVED SYNTHESIS · NOT AUTOMATICALLY A FARMER RECOMMENDATION</Text> : null}
              </View>
            ))}
            {synthesisReports.length===0 ? <Text style={styles.empty}>No synthesis reports created yet.</Text> : null}



            <Text style={styles.sectionTitle}>GAIA Brain Knowledge Ingestion & Scientific Traceability v5</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Search released scientific evidence</Text>
              <Text style={styles.muted}>Hybrid retrieval combines English full-text matching with 384-dimensional semantic similarity using reciprocal-rank fusion. Results are restricted to active approved releases with currently verified claims and publications. Similarity measures relevance, not scientific agreement or truth.</Text>
              <Field label="Scientific question" value={brainSearchQuery} onChangeText={setBrainSearchQuery} styles={styles}/>
              <Field label="Optional research domain filter" value={brainSearchDomain} onChangeText={setBrainSearchDomain} styles={styles}/>
              <Field label="Context terms (comma-separated: crop, pathogen, region, soil, treatment)" value={brainContextTerms} onChangeText={setBrainContextTerms} styles={styles}/>
              <Action label={brainSearchBusy?"SEARCHING…":"RUN HYBRID SCIENTIFIC SEARCH"} disabled={brainSearchBusy || brainSearchQuery.trim().length<3} onPress={async()=>{setBrainSearchBusy(true);try{const {data,error:e}=await supabase.functions.invoke("gaia-brain-semantic-engine",{body:{action:"search",query:brainSearchQuery.trim(),domain:brainSearchDomain.trim()||undefined,context_terms:brainContextTerms.split(",").map((x)=>x.trim()).filter(Boolean),limit:12}});if(e)throw e;if(!data?.ok)throw new Error(data?.error||"Semantic retrieval failed");setBrainSearchResults(data.results||[]);setBrainTrace([]);}catch(e:any){Alert.alert("Scientific search failed",e?.message||"Unable to search released evidence.");}finally{setBrainSearchBusy(false);}}} styles={styles}/>
              <View style={styles.buttonRow}>
                <Action label={brainEmbeddingBusy?"EMBEDDING…":"GENERATE KNOWLEDGE EMBEDDINGS"} disabled={brainEmbeddingBusy} onPress={async()=>{setBrainEmbeddingBusy(true);try{const {data,error:e}=await supabase.functions.invoke("gaia-brain-semantic-engine",{body:{action:"embed",batch_size:20,offset:brainEmbeddingOffset}});if(e)throw e;if(!data?.ok)throw new Error(data?.error||"Embedding worker failed");setBrainEmbeddingOffset(data.next_offset||0);setBrainEmbeddingStatus("Scanned "+data.scanned+" · Embedded "+data.embedded+" · Failed "+data.failed+" · "+(data.has_more?"More batches remain":"No more eligible chunks in this batch"));}catch(e:any){Alert.alert("Embedding worker failed",e?.message||"Unable to generate embeddings.");}finally{setBrainEmbeddingBusy(false);}}} styles={styles} compact/>
              </View>
              {brainEmbeddingStatus?<Text style={styles.small}>{brainEmbeddingStatus}</Text>:null}>
            </View>
            {brainSearchResults.map((item:any)=><View key={item.chunk_id} style={styles.card}>
              <Text style={styles.cardTitle}>{item.source_title}</Text>
              <Text style={styles.small}>{item.publisher||'Publisher unavailable'} · {item.doi||'DOI unavailable'} · {item.page_start?('pp. '+item.page_start+(item.page_end&&item.page_end!==item.page_start?'-'+item.page_end:'')):'Page reference unavailable'}</Text>
              <Text style={styles.body}>{item.content}</Text>
              {item.exact_supporting_passage?<Text style={styles.muted}>Exact source passage: “{item.exact_supporting_passage}”</Text>:<Text style={styles.muted}>No exact supporting passage was captured for this claim.</Text>}
              <Text style={styles.small}>Applicability: {item.applicability_boundaries}</Text>
              <Text style={styles.small}>Excluded: {item.excluded_conditions}</Text>
              <Text style={styles.small}>Uncertainty: {item.uncertainty_statement}</Text>
              <Text style={styles.small}>Safety: {pretty(item.safety_class)} · Farmer guidance: disabled · Hybrid: {Number(item.hybrid_score||0).toFixed(4)} · Semantic: {Number(item.semantic_similarity||0).toFixed(3)} · Keyword: {Number(item.keyword_score||0).toFixed(3)}</Text>
              {Array.isArray(item.evidence_assessments)&&item.evidence_assessments.length>0?<View style={{marginTop:8}}><Text style={styles.small}>Expert evidence assessments (not model-inferred):</Text>{item.evidence_assessments.map((a:any,index:number)=><Text key={index} style={styles.muted}>{pretty(a.assessment)} · {pretty(a.review_status)} · Similarity {Number(a.similarity||0).toFixed(3)}</Text>)}</View>:null}
              <Action label="VIEW FULL PROVENANCE TRACE" onPress={async()=>{try{const {data,error:e}=await supabase.rpc('gaia_brain_list_release_trace',{p_release_id:item.knowledge_release_id});if(e)throw e;setBrainTrace(data||[]);}catch(e:any){Alert.alert('Trace unavailable',e?.message||'Unable to retrieve provenance trace.');}}} styles={styles} compact/>
            </View>)}
            {brainSearchResults.length===0 && brainSearchQuery.trim().length>=3?<Text style={styles.empty}>No active verified scientific evidence matched this query.</Text>:null}
            {brainTrace.length>0?<View style={styles.panel}>
              <Text style={styles.panelTitle}>Scientific provenance trace</Text>
              {brainTrace.map((trace:any)=><View key={trace.chunk_id} style={{marginBottom:12}}>
                <Text style={styles.body}>{trace.source_title} · {trace.doi||'DOI unavailable'}</Text>
                <Text style={styles.small}>Claim {String(trace.claim_id).slice(0,8)} · Source {String(trace.source_id).slice(0,8)} · Pages {trace.page_start||'?'}–{trace.page_end||'?'}</Text>
                <Text style={styles.small}>SHA-256: {trace.content_sha256}</Text>
                <Text style={styles.small}>Claim verified: {trace.claim_verified?'YES':'NO'} · Source verified: {trace.source_verified?'YES':'NO'} · Release active: {trace.release_active?'YES':'NO'}</Text>
              </View>)}
            </View>:null}

            <Text style={styles.sectionTitle}>Scientific Evidence Synthesis & Knowledge Release v4</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Prepare a governed knowledge release</Text>
              <Text style={styles.muted}>Only a published synthesis with at least two currently verified claims from distinct publications and a completed independent expert panel covering claims in that synthesis can enter this workflow. Approval creates a versioned internal knowledge record. It does not train a model, publish farmer advice or authorize treatment recommendations.</Text>
              <Field label="Applicability boundaries (minimum 80 characters)" value={releaseBoundaries} onChangeText={setReleaseBoundaries} multiline styles={styles}/>
              <Field label="Excluded conditions (minimum 40 characters)" value={releaseExclusions} onChangeText={setReleaseExclusions} multiline styles={styles}/>
              <Field label="Uncertainty statement (minimum 40 characters)" value={releaseUncertainty} onChangeText={setReleaseUncertainty} multiline styles={styles}/>
              <Text style={styles.label}>Safety classification</Text>
              <View style={styles.chips}>{['research_only','decision_support_candidate','restricted_high_impact'].map(x=><Chip key={x} label={pretty(x)} active={releaseSafetyClass===x} onPress={()=>setReleaseSafetyClass(x)} styles={styles}/>)}</View>
              <Text style={styles.label}>Release channel</Text>
              <View style={styles.chips}>{['gaia_brain_internal','research_reference'].map(x=><Chip key={x} label={pretty(x)} active={releaseChannel===x} onPress={()=>setReleaseChannel(x)} styles={styles}/>)}</View>
              {synthesisReports.filter((r:any)=>r.status==='published').map((report:any)=><View key={report.id} style={{marginTop:10}}>
                <Text style={styles.body}>{report.title} · v{report.version} · {report.claim_count} claims / {report.source_count} publications</Text>
                <Action label="CREATE RELEASE CANDIDATE" onPress={async()=>{try{const {data,error:e}=await supabase.rpc('gaia_researcher_create_knowledge_release_candidate',{p_report_id:report.id,p_applicability_boundaries:releaseBoundaries,p_excluded_conditions:releaseExclusions,p_uncertainty_snapshot:releaseUncertainty,p_safety_class:releaseSafetyClass,p_release_channel:releaseChannel});if(e)throw e;Alert.alert('Release candidate created',String(data||'Candidate saved.'));await load();}catch(e:any){Alert.alert('Release candidate blocked',e?.message||'Eligibility requirements were not met.');}}} styles={styles} compact/>
              </View>)}
            </View>
            {knowledgeReleases.map((release:any)=><View key={release.release_id} style={styles.card}>
              <View style={styles.rowBetween}><Text style={styles.cardTitle}>Knowledge release · {String(release.release_id).slice(0,8)}</Text><Badge label={release.status} styles={styles}/></View>
              <Text style={styles.small}>Report {String(release.report_id).slice(0,8)} · v{release.report_version} · {pretty(release.release_channel)} · {pretty(release.safety_class)}</Text>
              <Text style={styles.body}>Applicability: {release.applicability_boundaries}</Text>
              <Text style={styles.small}>Excluded: {release.excluded_conditions}</Text>
              <Text style={styles.small}>Uncertainty: {release.uncertainty_snapshot}</Text>
              <Text style={styles.small}>{(release.evidence_snapshot||[]).length} evidence claims · {(release.expert_review_snapshot||[]).length} independent expert panels</Text>
              {release.status==='draft'?<Action label="SUBMIT RELEASE FOR ADMIN REVIEW" onPress={async()=>{try{const {error:e}=await supabase.rpc('gaia_researcher_submit_knowledge_release_candidate',{p_release_id:release.release_id,p_rationale:'Submitting this versioned evidence package for independent research governance review.'});if(e)throw e;Alert.alert('Submitted','The release is now awaiting an independent research administrator.');await load();}catch(e:any){Alert.alert('Submission blocked',e?.message||'Unable to submit.');}}} styles={styles}/>:null}
              {release.status==='submitted' && snapshot?.membership?.professional_role==='research_admin'?<>
                <Field label="Independent admin decision rationale (minimum 50 characters)" value={releaseRationales[release.release_id]||''} onChangeText={(v:string)=>setReleaseRationales(old=>({...old,[release.release_id]:v}))} multiline styles={styles}/>
                <View style={styles.buttonRow}>
                  <Action label="APPROVE INTERNAL RELEASE" onPress={async()=>{try{const {error:e}=await supabase.rpc('gaia_research_admin_decide_knowledge_release',{p_release_id:release.release_id,p_decision:'approve',p_rationale:releaseRationales[release.release_id]});if(e)throw e;Alert.alert('Approved','Versioned internal knowledge record created. Farmer guidance remains disabled.');await load();}catch(e:any){Alert.alert('Approval blocked',e?.message||'Unable to approve.');}}} styles={styles} compact/>
                  <Action label="REJECT" onPress={async()=>{try{const {error:e}=await supabase.rpc('gaia_research_admin_decide_knowledge_release',{p_release_id:release.release_id,p_decision:'reject',p_rationale:releaseRationales[release.release_id]});if(e)throw e;Alert.alert('Rejected','Decision and rationale were audited.');await load();}catch(e:any){Alert.alert('Decision blocked',e?.message||'Unable to reject.');}}} styles={styles} compact danger/>
                </View>
              </>:null}
              {release.status==='approved'?<Text style={styles.verified}>APPROVED INTERNAL KNOWLEDGE · FARMER GUIDANCE DISABLED</Text>:null}
            </View>)}
            {knowledgeReleases.length===0?<Text style={styles.empty}>No knowledge release candidates yet.</Text>:null}

            <Text style={styles.sectionTitle}>Scientific Claim Extraction & Evidence Mapping</Text>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Capture a source-backed scientific claim</Text>
              <Text style={styles.muted}>This version uses researcher-assisted extraction. Record the claim in your own words, preserve the supporting passage exactly, and identify its page range. Claims cannot be submitted from unverified sources.</Text>
              <Text style={styles.label}>Verified source</Text>
              <View style={styles.chips}>{evidenceSources.filter((x:any)=>x.verification_status==='verified' && x.asset_status==='available').map((x:any)=><Chip key={x.source_id} label={x.title.slice(0,34)} active={claimSourceId===x.source_id} onPress={()=>setClaimSourceId(x.source_id)} styles={styles}/>)}</View>
              <Field label="Scientific claim (paraphrase)" value={claimText} onChangeText={setClaimText} multiline styles={styles}/>
              <Field label="Exact supporting passage from source" value={claimExcerpt} onChangeText={setClaimExcerpt} multiline styles={styles}/>
              <View style={styles.buttonRow}>
                <View style={{flex:1}}><Field label="Page from" value={claimPageStart} onChangeText={setClaimPageStart} styles={styles}/></View>
                <View style={{flex:1}}><Field label="Page to" value={claimPageEnd} onChangeText={setClaimPageEnd} styles={styles}/></View>
              </View>
              <Field label="Section / table / figure heading" value={claimSection} onChangeText={setClaimSection} styles={styles}/>
              <Text style={styles.label}>Research domain</Text>
              <View style={styles.chips}>{DOMAINS.map(x=><Chip key={x} label={pretty(x)} active={claimDomain===x} onPress={()=>setClaimDomain(x)} styles={styles}/>)}</View>
              <Text style={styles.label}>Claim type</Text>
              <View style={styles.chips}>{CLAIM_TYPES.map(x=><Chip key={x} label={pretty(x)} active={claimType===x} onPress={()=>setClaimType(x)} styles={styles}/>)}</View>
              <Field label='Entities JSON array e.g. ["maize","Fusarium"]' value={claimEntities} onChangeText={setClaimEntities} styles={styles}/>
              <Field label="Study design" value={claimStudyDesign} onChangeText={setClaimStudyDesign} styles={styles}/>
              <Field label="Sample size / study population" value={claimSampleSize} onChangeText={setClaimSampleSize} styles={styles}/>
              <Field label="Methods summary" value={claimMethods} onChangeText={setClaimMethods} multiline styles={styles}/>
              <Field label="Study limitations / caveats" value={claimLimitations} onChangeText={setClaimLimitations} multiline styles={styles}/>
              <Field label="Extractor confidence 0–1 (optional)" value={claimConfidence} onChangeText={setClaimConfidence} styles={styles}/>
              <Action label={submittingClaim ? 'SUBMITTING CLAIM…' : 'SUBMIT SOURCE-BACKED CLAIM'} onPress={submitResearchClaim} disabled={submittingClaim} styles={styles}/>
            </View>
            {researchClaims.length===0 ? <Text style={styles.empty}>No scientific claims have been captured yet.</Text> : researchClaims.map((claim:any)=>(
              <View key={claim.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{claim.claim_text}</Text><Badge label={claim.review_status} styles={styles}/></View>
                <Text style={styles.muted}>{claim.source_title} · {pretty(claim.domain)} · {pretty(claim.claim_type)} · pp. {claim.page_start}-{claim.page_end}</Text>
                <Text style={styles.body}>“{claim.supporting_excerpt}”</Text>
                {claim.section_heading ? <Text style={styles.small}>Section: {claim.section_heading}</Text> : null}
                {claim.study_design ? <Text style={styles.small}>Study design: {claim.study_design}</Text> : null}
                {claim.sample_size ? <Text style={styles.small}>Sample: {claim.sample_size}</Text> : null}
                {claim.methods_summary ? <Text style={styles.small}>Methods: {claim.methods_summary}</Text> : null}
                {claim.limitations ? <Text style={styles.small}>Limitations: {claim.limitations}</Text> : null}
                {claim.review_rationale ? <Text style={styles.small}>Review: {claim.review_rationale}</Text> : null}
                {isResearchAdmin && claim.review_status==='pending_review' ? (
                  <>
                    <Field label="Claim review rationale" value={claimReviewReasons[claim.id] || ''} onChangeText={(v:string)=>setClaimReviewReasons(old=>({...old,[claim.id]:v}))} multiline styles={styles}/>
                    <View style={styles.buttonRow}>
                      <Action label="VERIFY CLAIM" onPress={()=>reviewResearchClaim(claim,'verified')} styles={styles} compact/>
                      <Action label="NEEDS CONTEXT" onPress={()=>reviewResearchClaim(claim,'needs_context')} styles={styles} compact secondary/>
                      <Action label="REJECT" onPress={()=>reviewResearchClaim(claim,'rejected')} styles={styles} compact danger/>
                    </View>
                  </>
                ) : null}
              </View>
            ))}

            <Text style={styles.sectionTitle}>Scientific adjudication cases</Text>
            {cases.length === 0 ? <Text style={styles.empty}>No adjudication cases in your domain yet.</Text> : cases.map((c:any) => (
              <View key={c.id} style={styles.card}>
                <View style={styles.rowBetween}><Text style={styles.cardTitle}>{pretty(c.task_family)}</Text><Badge label={c.status} styles={styles} /></View>
                <Text style={styles.muted}>{pretty(c.domain)} · {c.opinions?.length || 0}/{c.minimum_independent_opinions} independent opinions</Text>
                <Text style={styles.body}>{c.opening_reason}</Text>
                {(c.opinions || []).map((o:any) => (
                  <View key={o.id} style={styles.opinion}>
                    <Text style={styles.opinionTitle}>{pretty(o.position)} · {o.reviewer_name}</Text>
                    <Text style={styles.body}>{o.finding}</Text>
                    <Text style={styles.muted}>{o.rationale}</Text>
                    {o.source_ids?.length ? <Text style={styles.small}>Verified source references: {o.source_ids.length}</Text> : null}
                  </View>
                ))}
                {c.resolution ? <View style={styles.resolution}><Text style={styles.verified}>FINAL: {pretty(c.resolution)}</Text><Text style={styles.body}>{c.resolution_rationale}</Text></View> : null}
                {(c.status === 'open' || c.status === 'evidence_requested') && c.opened_by !== user?.id ? (
                  <Action label="SUBMIT INDEPENDENT OPINION" onPress={() => { setOpinionCase(c); setPosition('alternative_finding'); }} styles={styles} />
                ) : null}
                {isResearchAdmin && c.status === 'ready_for_adjudication' ? (
                  <Action label="ADJUDICATE CASE" onPress={() => { setResolutionCase(c); setResolution('inconclusive'); }} styles={styles} />
                ) : null}
              </View>
            ))}
          </>
        )}

        {opinionCase ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Independent scientific opinion</Text>
            <Text style={styles.muted}>Case {opinionCase.id.slice(0,8)} · Your identity and prior review participation are checked by the database.</Text>
            <Text style={styles.label}>Position</Text>
            <View style={styles.chips}>{POSITIONS.map(x=><Chip key={x} label={pretty(x)} active={position===x} onPress={()=>setPosition(x)} styles={styles}/>)}</View>
            <Field label="Finding" value={finding} onChangeText={setFinding} multiline styles={styles} />
            <Field label="Scientific rationale" value={rationale} onChangeText={setRationale} multiline styles={styles} />
            <Field label="Evidence note (optional)" value={evidenceNote} onChangeText={setEvidenceNote} multiline styles={styles} />
            <Text style={styles.label}>Verified sources to cite</Text>
            <View style={styles.chips}>{evidenceSources.filter((x:any)=>x.verification_status==='verified' && x.asset_status==='available').map((x:any)=><Chip key={x.source_id} label={x.title.slice(0,28)} active={selectedSourceIds.includes(x.source_id)} onPress={()=>setSelectedSourceIds(old=>old.includes(x.source_id)?old.filter(id=>id!==x.source_id):[...old,x.source_id])} styles={styles}/>)}</View>
            <Text style={styles.small}>Only verified sources are selectable. Unverified documents cannot be cited as verified evidence.</Text>
            <Action label={submittingOpinion ? 'SUBMITTING…' : 'SUBMIT OPINION'} onPress={submitOpinion} disabled={submittingOpinion} styles={styles} />
            <Action label="CANCEL" onPress={()=>setOpinionCase(null)} styles={styles} secondary />
          </View>
        ) : null}

        {resolutionCase ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Adjudicator decision</Text>
            <Text style={styles.muted}>Only an independent verified research administrator can finalize this case.</Text>
            <Text style={styles.label}>Decision</Text>
            <View style={styles.chips}>{RESOLUTIONS.map(x=><Chip key={x} label={pretty(x)} active={resolution===x} onPress={()=>setResolution(x)} styles={styles}/>)}</View>
            <Field label="Decision rationale" value={resolutionRationale} onChangeText={setResolutionRationale} multiline styles={styles} />
            <Field label="Evidence note (optional)" value={resolutionEvidence} onChangeText={setResolutionEvidence} multiline styles={styles} />
            <Action label="RECORD ADJUDICATION" onPress={resolveCase} styles={styles} />
            <Action label="CANCEL" onPress={()=>setResolutionCase(null)} styles={styles} secondary />
          </View>
        ) : null}
        <Text style={styles.footer}>Scientific decisions are auditable. Opinion thresholds are procedural safeguards, not substitutes for evidence quality or expert judgment.</Text>
      </ScrollView>
    </View>
  );
}

function pretty(value: string) { return String(value || '').replace(/_/g,' ').replace(/\b\w/g, m=>m.toUpperCase()); }
function Field({label,value,onChangeText,multiline,styles}:any) {
  return <View style={{marginTop:12}}><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} multiline={multiline} placeholder={label} placeholderTextColor="#7a8884" style={[styles.input,multiline&&{minHeight:86,textAlignVertical:'top'}]} /></View>;
}
function Chip({label,active,onPress,styles}:any) {
  return <Pressable onPress={onPress} style={[styles.chip,active&&styles.chipActive]}><Text style={[styles.chipText,active&&styles.chipTextActive]}>{label}</Text></Pressable>;
}
function Action({label,onPress,disabled,styles,secondary,danger,compact}:any) {
  return <Pressable disabled={disabled} onPress={onPress} style={[styles.action,secondary&&styles.secondary,danger&&styles.danger,compact&&styles.compact,disabled&&{opacity:0.5}]}><Text style={[styles.actionText,secondary&&styles.secondaryText]}>{label}</Text></Pressable>;
}
function Badge({label,styles}:any) { return <View style={styles.badge}><Text style={styles.badgeText}>{pretty(label)}</Text></View>; }
function Stat({label,value,styles}:any) { return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>; }

const makeStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},
 content:{padding:18,paddingTop:58,paddingBottom:80},
 center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian,gap:12},
 back:{color:p.neon,fontWeight:'900',fontSize:12,letterSpacing:1,marginBottom:20},
 kicker:{fontSize:9,color:p.neon,fontWeight:'900',letterSpacing:2},
 title:{fontSize:29,fontWeight:'900',color:p.text,marginTop:7},
 subtitle:{fontSize:13,color:p.textMuted,marginTop:5,marginBottom:20,lineHeight:19},
 panel:{backgroundColor:p.surface,borderWidth:1,borderColor:p.borderHi,borderRadius:18,padding:16,marginTop:14},
 panelTitle:{fontSize:17,fontWeight:'900',color:p.text,marginBottom:8},
 sectionTitle:{fontSize:13,fontWeight:'900',color:p.neon,letterSpacing:1.2,marginTop:26,marginBottom:10},
 card:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:15,padding:14,marginBottom:10},
 rowBetween:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 cardTitle:{fontSize:14,fontWeight:'900',color:p.text,flex:1},
 label:{fontSize:10,fontWeight:'900',color:p.textMuted,letterSpacing:1,marginTop:8,marginBottom:5},
 input:{borderWidth:1,borderColor:p.border,borderRadius:10,padding:11,color:p.text,backgroundColor:p.surfaceHi,fontSize:13},
 chips:{flexDirection:'row',flexWrap:'wrap',gap:7,marginTop:6},
 chip:{borderWidth:1,borderColor:p.border,borderRadius:999,paddingHorizontal:10,paddingVertical:7,backgroundColor:p.surface},
 chipActive:{borderColor:p.neon,backgroundColor:p.neonSoft},
 chipText:{fontSize:10,color:p.textMuted,fontWeight:'700'},
 chipTextActive:{color:p.neon},
 action:{backgroundColor:p.neon,borderRadius:10,paddingVertical:12,paddingHorizontal:13,alignItems:'center',marginTop:12},
 actionText:{fontSize:10,fontWeight:'900',letterSpacing:0.8,color:p.obsidian},
 secondary:{backgroundColor:'transparent',borderWidth:1,borderColor:p.border},
 secondaryText:{color:p.text},
 danger:{backgroundColor:p.danger},
 compact:{flex:1,paddingHorizontal:7},
 buttonRow:{flexDirection:'row',gap:7},
 muted:{fontSize:11,color:p.textMuted,lineHeight:17,marginTop:5},
 body:{fontSize:12,color:p.text,lineHeight:18,marginTop:7},
 small:{fontSize:10,color:p.textMuted,lineHeight:15,marginTop:6},
 status:{color:p.warning,fontSize:13,fontWeight:'900',marginTop:8},
 verified:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:0.7,marginTop:10},
 statsRow:{flexDirection:'row',gap:8,marginTop:14},
 stat:{flex:1,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:12,padding:11},
 statValue:{fontSize:18,fontWeight:'900',color:p.neon},
 statLabel:{fontSize:8,color:p.textMuted,fontWeight:'900',letterSpacing:0.7,marginTop:5},
 badge:{backgroundColor:p.neonSoft,borderWidth:1,borderColor:p.borderHi,borderRadius:999,paddingHorizontal:8,paddingVertical:5},
 badgeText:{fontSize:8,color:p.neon,fontWeight:'900'},
 empty:{fontSize:12,color:p.textMuted,lineHeight:18,padding:14,backgroundColor:p.surface,borderRadius:10},
 opinion:{borderLeftWidth:2,borderLeftColor:p.neon,paddingLeft:10,marginTop:12},
 opinionTitle:{fontSize:10,fontWeight:'900',color:p.neon},
 resolution:{marginTop:12,padding:10,backgroundColor:p.neonSoft,borderRadius:10},
 errorBox:{padding:12,backgroundColor:'rgba(255,59,92,0.1)',borderWidth:1,borderColor:p.danger,borderRadius:10},
 errorText:{fontSize:11,color:p.danger},
 footer:{fontSize:10,color:p.textDim,lineHeight:16,marginTop:28,textAlign:'center'},
});
