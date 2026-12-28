import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const DOMAINS = ['crop','pest','soil','livestock','aquaculture','agronomy','veterinary','climate','economics','farm_operations'];
const parseIds = (value: string) => value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);

export default function ResearchEvaluationCentre() {
  const palette = useTheme((s:any) => s.palette);
  const user = useAuth((s:any) => s.user);
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const [snapshot,setSnapshot] = useState<any>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [setName,setSetName] = useState('');
  const [setDescription,setSetDescription] = useState('');
  const [domain,setDomain] = useState('crop');
  const [selectedSet,setSelectedSet] = useState('');
  const [query,setQuery] = useState('');
  const [chunkIds,setChunkIds] = useState('');
  const [sourceIds,setSourceIds] = useState('');
  const [contextTerms,setContextTerms] = useState('');
  const [rationale,setRationale] = useState('');
  const [adminRationale,setAdminRationale] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const {data,error} = await supabase.rpc('gaia_researcher_retrieval_evaluation_snapshot');
    if (error) Alert.alert('Evaluation workspace', error.message);
    else {
      setSnapshot(data);
      if (!selectedSet && data?.benchmark_sets?.length) {
        const initial=data.benchmark_sets.find((x:any)=>x.status==='draft') || data.benchmark_sets[0];
        setSelectedSet(initial.id); setDomain(initial.domain);
      }
    }
    setLoading(false);
  },[user,selectedSet]);
  useFocusEffect(useCallback(()=>{load();},[load]));

  const createSet = async () => {
    if (!setName.trim() || setDescription.trim().length<20) return Alert.alert('Missing details','Enter a name and a description of at least 20 characters.');
    setBusy(true);
    const {data,error}=await supabase.rpc('gaia_researcher_create_retrieval_benchmark_set',{p_name:setName.trim(),p_description:setDescription.trim(),p_domain:domain,p_language_code:'en'});
    setBusy(false);
    if(error) return Alert.alert('Could not create benchmark',error.message);
    setSetName(''); setSetDescription(''); setSelectedSet(data);
    await load();
    Alert.alert('Benchmark created','The set is draft-only until an independent research administrator approves it.');
  };

  const addCase = async () => {
    const chunks=[...new Set(parseIds(chunkIds))], sources=[...new Set(parseIds(sourceIds))];
    if(!selectedSet || query.trim().length<8 || chunks.length===0 || rationale.trim().length<20) return Alert.alert('Incomplete benchmark case','Provide a benchmark set, question, at least one gold chunk UUID and an adjudication note of 20+ characters.');
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if([...chunks,...sources].some(x=>!uuid.test(x))) return Alert.alert('Invalid UUID','Gold chunk and source identifiers must be valid UUIDs.');
    setBusy(true);
    const {error}=await supabase.rpc('gaia_researcher_add_retrieval_benchmark_case',{
      p_set_id:selectedSet,p_query:query.trim(),p_domain:domain,
      p_context_terms:parseIds(contextTerms),p_expected_chunk_ids:chunks,p_expected_source_ids:sources,p_adjudication_note:rationale.trim()
    });
    setBusy(false);
    if(error) return Alert.alert('Could not add benchmark case',error.message);
    setQuery('');setChunkIds('');setSourceIds('');setContextTerms('');setRationale('');
    Alert.alert('Case submitted','Case is pending independent research-admin review.');
    await load();
  };

  const reviewCase = async (caseId:string, decision:'approve'|'reject') => {
    if(adminRationale.trim().length<30) return Alert.alert('Review rationale required','Enter at least 30 characters explaining the independent review decision.');
    setBusy(true);
    const {error}=await supabase.rpc('gaia_research_admin_review_retrieval_benchmark_case',{p_case_id:caseId,p_decision:decision,p_rationale:adminRationale.trim()});
    setBusy(false);
    if(error) return Alert.alert('Review failed',error.message);
    await load();
  };
  const activateSet = async (setId:string) => {
    if(adminRationale.trim().length<40) return Alert.alert('Activation rationale required','Enter at least 40 characters confirming benchmark independence and evidence quality.');
    setBusy(true);
    const {error}=await supabase.rpc('gaia_research_admin_activate_retrieval_benchmark_set',{p_set_id:setId,p_rationale:adminRationale.trim()});
    setBusy(false);
    if(error) return Alert.alert('Activation failed',error.message);
    await load();
  };

  const reviewCalibration = async (profileId: string, decision: 'approve' | 'reject') => {
    if (adminRationale.trim().length < 40) return Alert.alert('Review rationale required', 'Enter at least 40 characters describing the independent calibration review.');
    setBusy(true);
    const { error } = await supabase.rpc('gaia_research_admin_review_retrieval_calibration', { p_profile_id: profileId, p_decision: decision, p_rationale: adminRationale.trim() });
    setBusy(false);
    if (error) return Alert.alert('Calibration review failed', error.message);
    await load();
  };
  const activateCalibration = async (profileId: string) => {
    if (adminRationale.trim().length < 40) return Alert.alert('Activation rationale required', 'Enter at least 40 characters describing why this calibrated profile is safe to activate.');
    setBusy(true);
    const { error } = await supabase.rpc('gaia_research_admin_activate_retrieval_calibration', { p_profile_id: profileId, p_rationale: adminRationale.trim() });
    setBusy(false);
    if (error) return Alert.alert('Calibration activation failed', error.message);
    await load();
  };

  const runEvaluation = async () => {
    if (!selected || selected.status !== 'active') return Alert.alert('Benchmark inactive','A research administrator must activate this benchmark after at least 10 independent case approvals.');
    setBusy(true);
    try {
      const {data:cases,error:caseError}=await supabase.rpc('gaia_researcher_list_retrieval_benchmark_cases',{p_set_id:selected.id});
      if(caseError) throw caseError;
      if(!Array.isArray(cases)||cases.length<10) throw new Error('At least 10 independently approved cases are required.');
      if(cases.length>50) throw new Error('This mobile runner is capped at 50 cases per run. Split the benchmark into smaller approved sets.');
      const results=[];
      for(const item of cases){
        const {data:searchData,error:searchError}=await supabase.functions.invoke('gaia-brain-semantic-engine',{body:{
          action:'search',query:item.query,domain:item.domain,context_terms:item.context_terms||[],limit:20
        }});
        if(searchError) throw new Error('Retrieval failed for case '+item.case_id+': '+searchError.message);
        if(!searchData?.ok||!Array.isArray(searchData.results)) throw new Error('Invalid retrieval response for case '+item.case_id);
        const semanticScores=searchData.results.map((x:any)=>Number(x.semantic_similarity));
        if(semanticScores.some((score:number)=>!Number.isFinite(score)||score < -1||score > 1)) throw new Error('Invalid cosine similarity score for benchmark case '+item.case_id);
        results.push({
          case_id:item.case_id,
          retrieved_chunk_ids:searchData.results.map((x:any)=>x.chunk_id),
          cited_source_ids:[...new Set(searchData.results.map((x:any)=>x.source_id).filter(Boolean))],
          semantic_scores:semanticScores
        });
      }
      const {data:runId,error:runError}=await supabase.rpc('gaia_researcher_submit_retrieval_evaluation',{
        p_set_id:selected.id,p_engine_version:'gaia-brain-hybrid-v6',
        p_embedding_model:'Supabase/gte-small@supabase-edge-v1',
        p_retrieval_config:{retrieval:'hybrid_rrf',limit:20,benchmark_cases:cases.length,language:'en'},
        p_results:results
      });
      if(runError) throw runError;
      const {error:scoreError}=await supabase.rpc('gaia_researcher_attach_retrieval_score_observations',{
        p_run_id:runId,
        p_observations:results.map((x:any)=>({case_id:x.case_id,retrieved_chunk_ids:x.retrieved_chunk_ids,semantic_scores:x.semantic_scores}))
      });
      if(scoreError) throw scoreError;
      let calibrationMessage=' Score observations saved. At least 40 approved cases are recommended before calibration.';
      if(results.length>=40){
        const {data:profileId,error:calibrationError}=await supabase.rpc('gaia_researcher_build_retrieval_calibration',{p_run_id:runId});
        if(calibrationError) throw calibrationError;
        calibrationMessage=' Calibration candidate '+profileId+' awaits independent administrator review.';
      }
      await load();
      Alert.alert('Evaluation complete','Run '+runId+' completed across '+results.length+' approved benchmark cases.'+calibrationMessage);
    } catch(e:any) {
      Alert.alert('Evaluation failed',e?.message||'Could not complete retrieval evaluation.');
    } finally { setBusy(false); }
  };

  if(loading) return <View style={styles.center}><ActivityIndicator color={palette.neon}/><Text style={styles.muted}>Loading evaluation workspace…</Text></View>;
  const sets=snapshot?.benchmark_sets||[], runs=snapshot?.recent_runs||[];
  const selected=sets.find((x:any)=>x.id===selectedSet);
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>GAIA BRAIN · V8</Text>
    <Text style={styles.title}>Scientific Retrieval Evaluation</Text>
    <Text style={styles.copy}>Measure whether the retrieval engine finds independently adjudicated evidence and preserves correct source citations. Similarity scores are not scientific truth.</Text>
    {snapshot?.role==='research_admin'&&<View style={styles.card}>
      <Text style={styles.heading}>Independent benchmark review queue</Text>
      <TextInput value={adminRationale} onChangeText={setAdminRationale} placeholder="Independent review / activation rationale (30+ characters)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
      {(snapshot?.pending_cases||[]).length===0?<Text style={styles.muted}>No pending gold-standard cases.</Text>:(snapshot.pending_cases||[]).map((item:any)=><View key={item.id} style={styles.run}>
        <Text style={styles.setName}>{item.set_name} · {item.domain}</Text><Text style={styles.copy}>{item.query}</Text>
        <Text style={styles.muted}>Gold chunks: {item.gold_chunks?.length||0} · Gold sources: {item.gold_sources?.length||0}</Text>
        <Text style={styles.muted}>{item.rationale}</Text>
        <View style={styles.chips}><Pressable disabled={busy} onPress={()=>reviewCase(item.id,'approve')} style={styles.button}><Text style={styles.buttonText}>Approve</Text></Pressable><Pressable disabled={busy} onPress={()=>reviewCase(item.id,'reject')} style={[styles.button,{backgroundColor:palette.danger}]}><Text style={styles.buttonText}>Reject</Text></Pressable></View>
      </View>)}
    </View>}

    {snapshot?.role==='research_admin'&&<View style={styles.card}>
      <Text style={styles.heading}>Calibration reliability review</Text>
      {(snapshot?.pending_calibrations||[]).length===0?<Text style={styles.muted}>No calibration profiles awaiting review.</Text>:(snapshot.pending_calibrations||[]).map((p:any)=><View key={p.id} style={styles.run}>
        <Text style={styles.setName}>{p.domain} · {p.engine_version}</Text>
        <Text style={styles.muted}>Brier {pct(p.brier_score)} · ECE {pct(p.ece)} · Holdout {p.holdout_observations}</Text>
        <View style={styles.chips}>
          <Pressable disabled={busy} onPress={()=>reviewCalibration(p.id,'approve')} style={styles.button}><Text style={styles.buttonText}>Approve</Text></Pressable>
          <Pressable disabled={busy} onPress={()=>reviewCalibration(p.id,'reject')} style={[styles.button,{backgroundColor:palette.danger}]}><Text style={styles.buttonText}>Reject</Text></Pressable>
        </View>
      </View>)}
    </View>}

    {snapshot?.role!=='research_admin'&&<View style={styles.card}>
      <Text style={styles.heading}>Create benchmark set</Text>
      <TextInput value={setName} onChangeText={setSetName} placeholder="Benchmark name" placeholderTextColor={palette.textMuted} style={styles.input}/>
      <TextInput value={setDescription} onChangeText={setSetDescription} placeholder="Purpose, scope and inclusion criteria (20+ chars)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
      <Text style={styles.label}>Domain</Text>
      <View style={styles.chips}>{DOMAINS.filter(d=>snapshot?.domains?.includes(d)).map(d=><Pressable key={d} onPress={()=>setDomain(d)} style={[styles.chip,domain===d&&styles.chipActive]}><Text style={styles.chipText}>{d}</Text></Pressable>)}</View>
      <Pressable disabled={busy} onPress={createSet} style={styles.button}>{busy?<ActivityIndicator color="#07110b"/>:<Text style={styles.buttonText}>Create draft benchmark</Text>}</Pressable>
    </View>}
    <View style={styles.card}>
      <Text style={styles.heading}>Gold-standard cases</Text>
      {sets.length===0?<Text style={styles.muted}>No benchmark sets yet. Create one above. Gold cases require verified, released scientific chunks.</Text>:sets.map((s:any)=><Pressable key={s.id} onPress={()=>{setSelectedSet(s.id);setDomain(s.domain);}} style={[styles.setRow,selectedSet===s.id&&styles.selected]}><View style={{flex:1}}><Text style={styles.setName}>{s.name}</Text><Text style={styles.muted}>{s.domain} · {s.approved_cases} approved · {s.status}</Text></View><Text style={styles.muted}>{selectedSet===s.id?'SELECTED':'OPEN'}</Text></Pressable>)}
      {snapshot?.role==='research_admin'&&selected?.status==='draft'&&selected.approved_cases>=10&&<Pressable disabled={busy} onPress={()=>activateSet(selected.id)} style={styles.button}><Text style={styles.buttonText}>Activate independently reviewed benchmark</Text></Pressable>}
      {selected?.status==='active'&&<Pressable disabled={busy} onPress={runEvaluation} style={styles.button}>{busy?<ActivityIndicator color="#07110b"/>:<Text style={styles.buttonText}>Run live retrieval evaluation ({selected.approved_cases} approved cases)</Text>}</Pressable>}
      {snapshot?.role!=='research_admin'&&selected&&<><Text style={styles.label}>Add case to {selected.name}</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder="Scientific question / query" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={contextTerms} onChangeText={setContextTerms} placeholder="Context terms (comma separated)" placeholderTextColor={palette.textMuted} style={styles.input}/>
        <TextInput value={chunkIds} onChangeText={setChunkIds} placeholder="Expected relevant chunk UUIDs (comma separated)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={sourceIds} onChangeText={setSourceIds} placeholder="Expected citation source UUIDs (comma separated)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={rationale} onChangeText={setRationale} placeholder="Why these chunks are relevant; scope and adjudication rationale (20+ chars)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <Pressable disabled={busy||selected.status!=='draft'} onPress={addCase} style={[styles.button,selected.status!=='draft'&&styles.disabled]}>{busy?<ActivityIndicator color="#07110b"/>:<Text style={styles.buttonText}>Submit case for independent review</Text>}</Pressable>
      </>}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Calibration profiles</Text>
      <Text style={styles.muted}>Cosine similarity (-1 to 1) is mapped to observed relevance using training cases; Brier score and ECE are measured on a held-out case split. Profiles require independent approval before use.</Text>
      {(snapshot?.calibration_profiles||[]).length===0?<Text style={styles.muted}>No calibration candidates yet. Build one from at least 40 approved benchmark cases.</Text>:(snapshot.calibration_profiles||[]).map((p:any)=><View key={p.id} style={styles.run}>
        <Text style={styles.setName}>{p.domain} · {p.status.toUpperCase()}</Text>
        <Text style={styles.muted}>Brier {pct(p.brier_score)} · ECE {pct(p.ece)} · Train {p.training_observations} · Holdout {p.holdout_observations}</Text>
        {snapshot?.role==='research_admin'&&p.status==='approved'&&<Pressable disabled={busy} onPress={()=>activateCalibration(p.id)} style={styles.button}><Text style={styles.buttonText}>Activate calibrated relevance profile</Text></Pressable>}
      </View>)}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Evaluation history</Text>
      <Text style={styles.muted}>Metrics: Precision@5, Recall@5, Mean Reciprocal Rank, and retrieved-source precision/recall. Source coverage is a citation proxy, not an audit of citations in a generated answer.</Text>
      {runs.length===0?<Text style={styles.muted}>No evaluation runs yet. Runs require an active benchmark with at least 10 independently approved cases.</Text>:runs.map((r:any)=><View key={r.id} style={styles.run}><Text style={styles.setName}>Engine {r.engine_version} · {r.case_count} cases</Text><Text style={styles.muted}>P@5 {pct(r.precision_at_5)} · R@5 {pct(r.recall_at_5)} · MRR {pct(r.mrr)}</Text><Text style={styles.muted}>Citation P {pct(r.citation_precision)} · Citation R {pct(r.citation_recall)}</Text></View>)}
    </View>
    <Text style={styles.foot}>No automatic threshold tuning, model training or farmer-facing release is enabled. Retrieved-source coverage is not answer-level citation verification; human scientific approval remains mandatory.</Text>
  </ScrollView>;
}
const pct=(n:any)=>n==null?'—':`${(Number(n)*100).toFixed(1)}%`;
function makeStyles(p:any){return StyleSheet.create({
 page:{flex:1,backgroundColor:p.obsidian},content:{padding:18,paddingBottom:48,gap:14},
 center:{flex:1,alignItems:'center',justifyContent:'center',gap:10,backgroundColor:p.obsidian},
 eyebrow:{color:p.neon,fontWeight:'800',letterSpacing:1.5,fontSize:11},title:{color:p.text,fontSize:26,fontWeight:'900'},copy:{color:p.textMuted,lineHeight:21},
 card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:18,padding:16,gap:12},
 heading:{color:p.text,fontSize:17,fontWeight:'800'},label:{color:p.text,fontWeight:'700',marginTop:4},
 input:{borderWidth:1,borderColor:p.border,borderRadius:12,padding:12,color:p.text,backgroundColor:p.obsidian,minHeight:46},
 multiline:{minHeight:76,textAlignVertical:'top'},chips:{flexDirection:'row',flexWrap:'wrap',gap:7},
 chip:{paddingHorizontal:10,paddingVertical:7,borderRadius:20,borderWidth:1,borderColor:p.border},chipActive:{backgroundColor:p.neon,borderColor:p.neon},
 chipText:{color:p.text,fontSize:12},button:{backgroundColor:p.neon,padding:14,borderRadius:12,alignItems:'center',minHeight:46,justifyContent:'center'},
 buttonText:{color:'#07110b',fontWeight:'900'},disabled:{opacity:.45},muted:{color:p.textMuted,fontSize:12,lineHeight:18},
 setRow:{flexDirection:'row',alignItems:'center',padding:10,borderWidth:1,borderColor:p.border,borderRadius:12,gap:8},selected:{borderColor:p.neon},
 setName:{color:p.text,fontWeight:'700'},run:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:p.border},foot:{color:p.textMuted,fontSize:11,lineHeight:17}
});}
