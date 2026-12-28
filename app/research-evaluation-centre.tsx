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

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const {data,error} = await supabase.rpc('gaia_researcher_retrieval_evaluation_snapshot');
    if (error) Alert.alert('Evaluation workspace', error.message);
    else {
      setSnapshot(data);
      if (!selectedSet && data?.benchmark_sets?.length) setSelectedSet(data.benchmark_sets.find((x:any)=>x.status==='draft')?.id || data.benchmark_sets[0].id);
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
    const chunks=parseIds(chunkIds), sources=parseIds(sourceIds);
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

  if(loading) return <View style={styles.center}><ActivityIndicator color={palette.primary}/><Text style={styles.muted}>Loading evaluation workspace…</Text></View>;
  const sets=snapshot?.benchmark_sets||[], runs=snapshot?.recent_runs||[];
  const selected=sets.find((x:any)=>x.id===selectedSet);
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>GAIA BRAIN · V7</Text>
    <Text style={styles.title}>Scientific Retrieval Evaluation</Text>
    <Text style={styles.copy}>Measure whether the retrieval engine finds independently adjudicated evidence and preserves correct source citations. Similarity scores are not scientific truth.</Text>
    <View style={styles.card}>
      <Text style={styles.heading}>Create benchmark set</Text>
      <TextInput value={setName} onChangeText={setSetName} placeholder="Benchmark name" placeholderTextColor={palette.textMuted} style={styles.input}/>
      <TextInput value={setDescription} onChangeText={setSetDescription} placeholder="Purpose, scope and inclusion criteria (20+ chars)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
      <Text style={styles.label}>Domain</Text>
      <View style={styles.chips}>{DOMAINS.filter(d=>snapshot?.domains?.includes(d)).map(d=><Pressable key={d} onPress={()=>setDomain(d)} style={[styles.chip,domain===d&&styles.chipActive]}><Text style={styles.chipText}>{d}</Text></Pressable>)}</View>
      <Pressable disabled={busy} onPress={createSet} style={styles.button}>{busy?<ActivityIndicator color="#07110b"/>:<Text style={styles.buttonText}>Create draft benchmark</Text>}</Pressable>
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Gold-standard cases</Text>
      {sets.length===0?<Text style={styles.muted}>No benchmark sets yet. Create one above. Gold cases require verified, released scientific chunks.</Text>:sets.map((s:any)=><Pressable key={s.id} onPress={()=>{setSelectedSet(s.id);setDomain(s.domain);}} style={[styles.setRow,selectedSet===s.id&&styles.selected]}><View style={{flex:1}}><Text style={styles.setName}>{s.name}</Text><Text style={styles.muted}>{s.domain} · {s.approved_cases} approved · {s.status}</Text></View><Text style={styles.muted}>{selectedSet===s.id?'SELECTED':'OPEN'}</Text></Pressable>)}
      {selected&&<><Text style={styles.label}>Add case to {selected.name}</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder="Scientific question / query" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={contextTerms} onChangeText={setContextTerms} placeholder="Context terms (comma separated)" placeholderTextColor={palette.textMuted} style={styles.input}/>
        <TextInput value={chunkIds} onChangeText={setChunkIds} placeholder="Expected relevant chunk UUIDs (comma separated)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={sourceIds} onChangeText={setSourceIds} placeholder="Expected citation source UUIDs (comma separated)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <TextInput value={rationale} onChangeText={setRationale} placeholder="Why these chunks are relevant; scope and adjudication rationale (20+ chars)" placeholderTextColor={palette.textMuted} multiline style={[styles.input,styles.multiline]}/>
        <Pressable disabled={busy||selected.status!=='draft'} onPress={addCase} style={[styles.button,selected.status!=='draft'&&styles.disabled]}>{busy?<ActivityIndicator color="#07110b"/>:<Text style={styles.buttonText}>Submit case for independent review</Text>}</Pressable>
      </>}
    </View>
    <View style={styles.card}>
      <Text style={styles.heading}>Evaluation history</Text>
      <Text style={styles.muted}>Metrics: Precision@5, Recall@5, Mean Reciprocal Rank, citation precision and citation recall.</Text>
      {runs.length===0?<Text style={styles.muted}>No evaluation runs yet. Runs require an active benchmark with at least 10 independently approved cases.</Text>:runs.map((r:any)=><View key={r.id} style={styles.run}><Text style={styles.setName}>Engine {r.engine_version} · {r.case_count} cases</Text><Text style={styles.muted}>P@5 {pct(r.precision_at_5)} · R@5 {pct(r.recall_at_5)} · MRR {pct(r.mrr)}</Text><Text style={styles.muted}>Citation P {pct(r.citation_precision)} · Citation R {pct(r.citation_recall)}</Text></View>)}
    </View>
    <Text style={styles.foot}>No automatic threshold tuning or farmer-facing release is enabled by this evaluation workspace. Human approval remains mandatory.</Text>
  </ScrollView>;
}
const pct=(n:any)=>n==null?'—':`${(Number(n)*100).toFixed(1)}%`;
function makeStyles(p:any){return StyleSheet.create({
 page:{flex:1,backgroundColor:p.background},content:{padding:18,paddingBottom:48,gap:14},
 center:{flex:1,alignItems:'center',justifyContent:'center',gap:10,backgroundColor:p.background},
 eyebrow:{color:p.primary,fontWeight:'800',letterSpacing:1.5,fontSize:11},title:{color:p.text,fontSize:26,fontWeight:'900'},copy:{color:p.textSecondary,lineHeight:21},
 card:{backgroundColor:p.card,borderColor:p.border,borderWidth:1,borderRadius:18,padding:16,gap:12},
 heading:{color:p.text,fontSize:17,fontWeight:'800'},label:{color:p.text,fontWeight:'700',marginTop:4},
 input:{borderWidth:1,borderColor:p.border,borderRadius:12,padding:12,color:p.text,backgroundColor:p.background,minHeight:46},
 multiline:{minHeight:76,textAlignVertical:'top'},chips:{flexDirection:'row',flexWrap:'wrap',gap:7},
 chip:{paddingHorizontal:10,paddingVertical:7,borderRadius:20,borderWidth:1,borderColor:p.border},chipActive:{backgroundColor:p.primary,borderColor:p.primary},
 chipText:{color:p.text,fontSize:12},button:{backgroundColor:p.primary,padding:14,borderRadius:12,alignItems:'center',minHeight:46,justifyContent:'center'},
 buttonText:{color:'#07110b',fontWeight:'900'},disabled:{opacity:.45},muted:{color:p.textSecondary,fontSize:12,lineHeight:18},
 setRow:{flexDirection:'row',alignItems:'center',padding:10,borderWidth:1,borderColor:p.border,borderRadius:12,gap:8},selected:{borderColor:p.primary},
 setName:{color:p.text,fontWeight:'700'},run:{paddingVertical:10,borderBottomWidth:1,borderBottomColor:p.border},foot:{color:p.textSecondary,fontSize:11,lineHeight:17}
});}
