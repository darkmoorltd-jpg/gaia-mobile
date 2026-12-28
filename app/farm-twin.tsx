import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { getFarmTwinTimeline, type FarmTwinTimeline, type FarmTwinInspection } from '../src/services/agriculturalIntelligence/farmTemporalIntelligence';
import { getFarmLongitudinalComparisons, type LongitudinalComparisonResult } from '../src/services/agriculturalIntelligence/farmLongitudinalComparison';

type FarmSummary = { id:string; name:string|null };

function formatDate(value:string|null|undefined):string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}
function titleCase(value:string):string {
  return value.replace(/_/g,' ').replace(/\b\w/g,(letter)=>letter.toUpperCase());
}

export default function FarmTwinScreen() {
  const router=useRouter();
  const { farmId }=useLocalSearchParams<{farmId?:string|string[]}>();
  const resolvedFarmId=Array.isArray(farmId)?farmId[0]:farmId;
  const {palette}=useTheme();
  const styles=useMemo(()=>createStyles(palette),[palette]);
  const [farm,setFarm]=useState<FarmSummary|null>(null);
  const [timeline,setTimeline]=useState<FarmTwinTimeline|null>(null);
  const [comparisons,setComparisons]=useState<LongitudinalComparisonResult|null>(null);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState('');
  const [expandedCase,setExpandedCase]=useState<string|null>(null);

  const load=useCallback(async()=>{
    if(!resolvedFarmId){setError('A registered farm is required to open its Digital Farm Twin.');setLoading(false);return;}
    setError('');
    try {
      const {data:farmData,error:farmError}=await supabase.from('farmer_farms')
        .select('id,name').eq('id',resolvedFarmId).maybeSingle();
      if(farmError) throw farmError;
      if(!farmData) throw new Error('Farm not found or you do not have access to it.');
      setFarm(farmData as FarmSummary);
      const [result, comparisonResult]=await Promise.all([
        getFarmTwinTimeline(resolvedFarmId),
        getFarmLongitudinalComparisons(resolvedFarmId),
      ]);
      setTimeline(result);
      setComparisons(comparisonResult);
    } catch(e:any) {
      setError(e?.message??'Could not load the farm history.');
      setFarm(null); setTimeline(null); setComparisons(null);
    } finally {setLoading(false);setRefreshing(false);}
  },[resolvedFarmId]);

  useFocusEffect(useCallback(()=>{setLoading(true);void load();},[load]));
  const refresh=()=>{setRefreshing(true);void load();};

  const renderInspection=(inspection:FarmTwinInspection,index:number)=>{
    const expanded=expandedCase===inspection.caseId;
    return <Pressable key={inspection.caseId} onPress={()=>setExpandedCase(expanded?null:inspection.caseId)} style={styles.inspectionCard}>
      <View style={styles.inspectionTop}>
        <View style={styles.number}><Text style={styles.numberText}>{String(index+1).padStart(2,'0')}</Text></View>
        <View style={{flex:1}}>
          <Text style={styles.inspectionTitle}>Field inspection</Text>
          <Text style={styles.muted}>{formatDate(inspection.startedAt)}</Text>
        </View>
        <View style={[styles.statusPill,inspection.status==='completed'?styles.statusGood:styles.statusOther]}>
          <Text style={styles.statusText}>{titleCase(inspection.status)}</Text>
        </View>
      </View>
      <View style={styles.metricsRow}>
        <Text style={styles.metric}>{inspection.observationCount} observations</Text>
        <Text style={styles.metric}>{inspection.evidenceReferenceCount} evidence refs</Text>
      </View>
      {inspection.domainsObserved.length>0?<Text style={styles.domainLine}>{inspection.domainsObserved.map(titleCase).join(' · ')}</Text>:<Text style={styles.muted}>No specialist observations recorded</Text>}
      {expanded?<View style={styles.expanded}>
        <Text style={styles.detailLabel}>Inspection ID</Text><Text selectable style={styles.detailValue}>{inspection.caseId}</Text>
        <Text style={styles.detailLabel}>Session ID</Text><Text selectable style={styles.detailValue}>{inspection.sessionId}</Text>
        <Text style={styles.detailLabel}>Crop context</Text><Text style={styles.detailValue}>{Object.keys(inspection.cropContext??{}).length?JSON.stringify(inspection.cropContext):'Not recorded'}</Text>
        <Text style={styles.detailLabel}>Completed</Text><Text style={styles.detailValue}>{formatDate(inspection.completedAt)}</Text>
        <Text style={styles.notice}>Evidence images are stored privately. This screen does not create public image links.</Text>
      </View>:null}
      <Text style={styles.expandHint}>{expanded?'Tap to collapse':'Tap to inspect details'}</Text>
    </Pressable>;
  };

  if(loading) return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon}/><Text style={styles.muted}>Building farm timeline…</Text></View>;

  return <View style={styles.container}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon}/>}>
      <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ BACK</Text></Pressable>
      <Text style={styles.kicker}>UAIA · LONGITUDINAL FARM INTELLIGENCE</Text>
      <Text style={styles.title}>Digital Farm Twin</Text>
      <Text style={styles.subtitle}>A traceable history of recorded field inspections and specialist observations.</Text>

      {error?<View style={styles.errorCard}><Text style={styles.errorTitle}>Farm history unavailable</Text><Text style={styles.errorText}>{error}</Text><Pressable onPress={refresh} style={styles.retry}><Text style={styles.retryText}>TRY AGAIN</Text></Pressable></View>:null}
      {farm&&timeline?<>
        <View style={styles.farmCard}>
          <Text style={styles.farmName}>{farm.name||'Registered farm'}</Text>
          <Text style={styles.farmMeta}>Registered farm · longitudinal inspection history</Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCell}><Text style={styles.summaryValue}>{timeline.inspectionCount}</Text><Text style={styles.summaryLabel}>INSPECTIONS</Text></View>
            <View style={styles.summaryCell}><Text style={styles.summaryValue}>{timeline.completedInspectionCount}</Text><Text style={styles.summaryLabel}>COMPLETED</Text></View>
            <View style={styles.summaryCell}><Text style={styles.summaryValue}>{timeline.recurringCandidates.length}</Text><Text style={styles.summaryLabel}>CANDIDATES</Text></View>
          </View>
        </View>

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Recorded candidate recurrence</Text><Text style={styles.sectionCount}>{timeline.recurringCandidates.length}</Text></View>
        <Text style={styles.muted}>This section groups candidates across recorded inspections without proving they came from the same station, crop stage or model version. Use Comparable station trends below for controlled exact-match comparisons.</Text>
        {timeline.recurringCandidates.length===0?<View style={styles.emptyCard}><Text style={styles.emptyTitle}>No recurring candidates recorded</Text><Text style={styles.muted}>A candidate appears here only when the same specialist identity is recorded across distinct field cases.</Text></View>:
          timeline.recurringCandidates.map(item=><View key={item.key} style={styles.candidateCard}>
            <View style={styles.candidateHeader}><Text style={styles.candidateName}>{item.label}</Text><Text style={styles.candidateDomain}>{titleCase(item.domain)}</Text></View>
            <Text style={styles.candidateMeta}>{item.specialistId} · {item.distinctInspectionCount} distinct inspection{item.distinctInspectionCount===1?'':'s'}</Text>
            <Text style={styles.candidateDates}>First: {formatDate(item.firstSeenAt)}</Text>
            <Text style={styles.candidateDates}>Latest: {formatDate(item.lastSeenAt)}</Text>
            <View style={[styles.statusPill,item.interpretation==='repeated_across_inspections'?styles.statusGood:styles.statusOther]}><Text style={styles.statusText}>{item.interpretation==='repeated_across_inspections'?'Repeated across inspections':'Single inspection'}</Text></View>
          </View>)}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Comparable station trends</Text>
          <Text style={styles.sectionCount}>{comparisons?.trends.length ?? 0}</Text>
        </View>
        {comparisons?.trends.length ? comparisons.trends.map(item => (
          <View key={item.key} style={styles.candidateCard}>
            <View style={styles.candidateHeader}>
              <Text style={styles.candidateName}>{item.candidate_label}</Text>
              <Text style={styles.candidateDomain}>{titleCase(item.domain)}</Text>
            </View>
            <Text style={styles.candidateMeta}>{item.specialist_id} · Station {item.station_id} · {item.inspection_count} comparable inspection{item.inspection_count===1?'':'s'}</Text>
            <Text style={styles.candidateDates}>Crop stage: {titleCase(item.crop_stage)}</Text>
            <Text style={styles.candidateDates}>Verified model fingerprint: {item.specialist_version}</Text>
            <Text style={styles.candidateDates}>First: {formatDate(item.first_seen_at)}</Text>
            <Text style={styles.candidateDates}>Latest: {formatDate(item.latest_seen_at)}</Text>
            <View style={[styles.statusPill,item.interpretation==='repeated_at_station'?styles.statusGood:styles.statusOther]}>
              <Text style={styles.statusText}>{item.interpretation==='repeated_at_station'?'Repeated at same station':'Single comparable observation'}</Text>
            </View>
            <Text style={styles.notice}>Same protocol and verified boundary signature. This is candidate recurrence, not prevalence, severity or proof of resolution. Stored model identifiers are not yet immutable model-weight hashes.</Text>
          </View>
        )) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No comparable station trends yet</Text>
            <Text style={styles.muted}>GAIA requires completed inspections with a matched station, the same crop growth stage, the same verified boundary and the exact same stored specialist model identifier (soil observations do not require crop stage).</Text>
            {comparisons ? <Text style={styles.muted}>Excluded records — missing stage: {comparisons.excluded.missing_growth_stage}; missing model version: {comparisons.excluded.missing_model_version}; unmatched station: {comparisons.excluded.unmatched_station_evidence}; incomplete inspection: {comparisons.excluded.incomplete_inspections}.</Text> : null}
          </View>
        )}
        {comparisons ? <View style={styles.noticeCard}>
          {comparisons.limitations.map((item,index)=><Text key={index} style={styles.noticeBullet}>• {item}</Text>)}
        </View> : null}

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Inspection history</Text><Text style={styles.sectionCount}>{timeline.inspections.length}</Text></View>
        {timeline.inspections.length===0?<View style={styles.emptyCard}><Text style={styles.emptyTitle}>No inspections yet</Text><Text style={styles.muted}>Start a Video Agronomist field inspection to begin building this farm's history.</Text><Pressable onPress={()=>router.push({pathname:'/video-scan',params:{farmId:resolvedFarmId}} as any)} style={styles.primaryButton}><Text style={styles.primaryText}>START FIELD INSPECTION</Text></Pressable></View>:
          [...timeline.inspections].reverse().map((item,index)=>renderInspection(item,index))}
        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Interpretation safeguards</Text></View>
        <View style={styles.noticeCard}>{timeline.limitations.map((item,index)=><Text key={index} style={styles.noticeBullet}>• {item}</Text>)}</View>
        <Text style={styles.generated}>Timeline generated {formatDate(timeline.generatedAt)}</Text>
      </>:null}
      <View style={{height:48}}/>
    </ScrollView>
  </View>;
}

const createStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},content:{padding:20,paddingTop:58,paddingBottom:36},
 center:{flex:1,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:p.obsidian},
 back:{color:p.textMuted,fontSize:13,fontWeight:'800',marginBottom:22},
 kicker:{fontSize:10,fontWeight:'900',letterSpacing:1.5,color:p.neon},
 title:{fontSize:30,fontWeight:'900',color:p.text,marginTop:7},
 subtitle:{fontSize:13,color:p.textMuted,lineHeight:19,marginTop:7,marginBottom:20},
 farmCard:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:18,padding:17,marginBottom:22},
 farmName:{fontSize:20,fontWeight:'900',color:p.text},farmMeta:{fontSize:12,color:p.textMuted,marginTop:5},
 summaryRow:{flexDirection:'row',marginTop:20,paddingTop:15,borderTopWidth:1,borderTopColor:p.border},
 summaryCell:{flex:1,alignItems:'center'},summaryValue:{fontSize:24,fontWeight:'900',color:p.neon},summaryLabel:{fontSize:9,fontWeight:'800',letterSpacing:1,color:p.textMuted,marginTop:3},
 sectionHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8,marginBottom:11},
 sectionTitle:{fontSize:17,fontWeight:'900',color:p.text},sectionCount:{fontSize:12,color:p.neon,fontWeight:'800'},
 candidateCard:{padding:15,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:14,marginBottom:9},
 candidateHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},candidateName:{flex:1,color:p.text,fontSize:15,fontWeight:'800'},candidateDomain:{fontSize:10,color:p.neon,fontWeight:'800'},
 candidateMeta:{fontSize:11,color:p.textMuted,marginTop:7},candidateDates:{fontSize:11,color:p.textMuted,marginTop:4},
 inspectionCard:{padding:15,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:14,marginBottom:10},
 inspectionTop:{flexDirection:'row',alignItems:'center',gap:10},number:{width:34,height:34,borderRadius:10,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center'},numberText:{color:p.neon,fontWeight:'900'},
 inspectionTitle:{fontSize:14,fontWeight:'800',color:p.text},muted:{fontSize:11,color:p.textMuted,lineHeight:17,marginTop:3},
 statusPill:{paddingHorizontal:9,paddingVertical:5,borderRadius:20,alignSelf:'flex-start',marginTop:7},statusGood:{backgroundColor:'rgba(0,255,136,0.12)'},statusOther:{backgroundColor:p.obsidian},statusText:{fontSize:9,color:p.neon,fontWeight:'900'},
 metricsRow:{flexDirection:'row',gap:14,marginTop:12},metric:{fontSize:11,color:p.textMuted,fontWeight:'700'},domainLine:{fontSize:11,color:p.text,marginTop:8},
 expanded:{borderTopWidth:1,borderTopColor:p.border,marginTop:13,paddingTop:10},detailLabel:{fontSize:9,color:p.neon,fontWeight:'900',letterSpacing:1,marginTop:8},detailValue:{fontSize:11,color:p.text,lineHeight:17,marginTop:3},
 expandHint:{fontSize:9,color:p.textMuted,marginTop:10},notice:{fontSize:10,color:p.textMuted,lineHeight:15,marginTop:9},
 emptyCard:{padding:17,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:14,marginBottom:12},emptyTitle:{fontSize:14,fontWeight:'800',color:p.text,marginBottom:5},
 primaryButton:{alignSelf:'flex-start',backgroundColor:p.neon,paddingHorizontal:14,paddingVertical:11,borderRadius:9,marginTop:14},primaryText:{fontSize:10,fontWeight:'900',color:p.obsidian,letterSpacing:0.6},
 noticeCard:{padding:14,backgroundColor:p.surface,borderRadius:13,borderWidth:1,borderColor:p.border},noticeBullet:{fontSize:10,color:p.textMuted,lineHeight:16,marginBottom:7},
 generated:{fontSize:9,color:p.textMuted,textAlign:'center',marginTop:18},
 errorCard:{padding:16,borderRadius:14,borderWidth:1,borderColor:'#ff5964',backgroundColor:p.surface,marginBottom:18},errorTitle:{fontSize:15,fontWeight:'900',color:p.text},errorText:{fontSize:12,color:p.textMuted,lineHeight:18,marginTop:6},retry:{marginTop:12,alignSelf:'flex-start',backgroundColor:p.neon,padding:10,borderRadius:8},retryText:{color:p.obsidian,fontSize:10,fontWeight:'900'},
});
