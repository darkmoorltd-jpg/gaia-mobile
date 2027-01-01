import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../src/theme";
import { supabase } from "../src/api/supabase";

export default function EudrScreening() {
  const router = useRouter();
  const { farmId, plotId, farmName } = useLocalSearchParams<{farmId:string;plotId?:string;farmName?:string}>();
  const { palette } = useTheme();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const run = useCallback(async () => {
    if (!farmId) return;
    setLoading(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke("eudr-screening", {
        body: { farm_id: farmId, plot_id: plotId || null },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || "Screening failed");
      setResult(data);
    } catch (e: any) {
      Alert.alert("EUDR screening unavailable", e?.message || "Please try again.");
    } finally { setLoading(false); }
  }, [farmId, plotId]);

  const styles = StyleSheet.create({
    root:{flex:1,backgroundColor:palette.obsidian},
    header:{paddingTop:60,paddingHorizontal:20,paddingBottom:18},
    back:{color:palette.textMuted,fontSize:11,fontWeight:"900",marginBottom:12},
    title:{color:palette.text,fontSize:24,fontWeight:"900"},
    sub:{color:palette.textMuted,fontSize:12,marginTop:5},
    body:{padding:20,paddingBottom:50},
    card:{backgroundColor:palette.surface,borderColor:palette.border,borderWidth:1,borderRadius:14,padding:16,marginBottom:12},
    label:{color:palette.neon,fontSize:10,fontWeight:"900",letterSpacing:1.3,marginBottom:8},
    value:{color:palette.text,fontSize:17,fontWeight:"900"},
    text:{color:palette.textMuted,fontSize:12,lineHeight:19,marginTop:7},
    button:{backgroundColor:palette.neon,borderRadius:12,padding:16,alignItems:"center",marginBottom:16},
    buttonText:{color:"#000",fontSize:12,fontWeight:"900",letterSpacing:1},
    alert:{borderColor:"#ffb300"},
    row:{flexDirection:"row",justifyContent:"space-between",paddingVertical:8,borderBottomWidth:1,borderBottomColor:palette.border},
  });
  return <View style={styles.root}>
    <View style={styles.header}>
      <Pressable onPress={()=>router.back()}><Text style={styles.back}>BACK</Text></Pressable>
      <Text style={styles.title}>EUDR DEFORESTATION CHECK</Text>
      <Text style={styles.sub}>{farmName || "Mapped farm plot"} · Cut-off: 31 Dec 2020</Text>
    </View>
    <ScrollView contentContainerStyle={styles.body}>
      <View style={styles.card}>
        <Text style={styles.label}>WHAT THIS CHECK DOES</Text>
        <Text style={styles.text}>Screens for forest disturbance alerts from 1 January 2021 onward inside this mapped boundary. It is an evidence-screening tool, not a legal EUDR compliance certificate.</Text>
      </View>
      <Pressable onPress={()=>router.push({ pathname: "/eudr-dossier" as any, params: { farmId, plotId: plotId || "", farmName: farmName || "" } })} style={[styles.button,{backgroundColor:palette.neon}]}>
        <Text style={styles.buttonText}>GENERATE EUDR DUE DILIGENCE DOSSIER</Text>
      </Pressable>
      <Pressable onPress={()=>router.push({ pathname: "/eudr-evidence-review" as any, params: { farmId } })} style={[styles.button,{backgroundColor:palette.surface,borderWidth:1,borderColor:palette.neon}]}>
        <Text style={[styles.buttonText,{color:palette.neon}]}>VIEW EVIDENCE REGISTER & REVIEW STATUS</Text>
      </Pressable>
      <Pressable onPress={()=>router.push({ pathname: "/eudr-evidence-upload" as any, params: { farmId, plotId: plotId || "", farmName: farmName || "" } })} style={[styles.button,{backgroundColor:palette.surface,borderWidth:1,borderColor:palette.neon}]}>
        <Text style={[styles.buttonText,{color:palette.neon}]}>UPLOAD SUPPORTING EVIDENCE</Text>
      </Pressable>
      <Pressable onPress={run} disabled={loading} style={[styles.button,loading&&{opacity:.55}]}>
        {loading?<ActivityIndicator color="#000"/>:<Text style={styles.buttonText}>RUN FOREST DISTURBANCE SCREEN</Text>}
      </Pressable>
      {result ? <>
        <View style={[styles.card,result.alert_count?styles.alert:null]}>
          <Text style={styles.label}>DISTURBANCE SCREENING · LEGAL STATUS NOT ASSESSED</Text>
          <Text style={styles.value}>{result.alert_count ? "POTENTIAL DISTURBANCE DETECTED" : "NO GLAD ALERTS RETURNED"}</Text>
          <Text style={styles.text}>{result.alert_count} alert records · {Number(result.alert_area_ha||0).toFixed(4)} ha reported alert area</Text>
          <Text style={styles.text}>{result.screening_scope?.dataset || "Global Forest Watch GLAD disturbance alerts"} · {result.screening_scope?.start_date || "2021-01-01"} to {result.screening_scope?.end_date || "latest"}</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>2020 FOREST BASELINE</Text>
          <Text style={styles.value}>NOT YET ASSESSED</Text>
          <Text style={styles.text}>Source: {result.baseline?.source}. The 10 m baseline raster has not yet been intersected with this plot. This result cannot establish whether the land was forest on 31 December 2020.</Text>
        </View>
        {result.alerts?.length ? <View style={styles.card}>
          <Text style={styles.label}>DISTURBANCE ALERT RECORDS</Text>
          {result.alerts.map((a:any,i:number)=><View key={i} style={styles.row}>
            <Text style={styles.text}>{a.date || "Date unavailable"} · {a.confidence}</Text>
            <Text style={styles.text}>{Number(a.area_ha).toFixed(4)} ha</Text>
          </View>)}
        </View>:null}
        <View style={styles.card}>
          <Text style={styles.label}>IMPORTANT LIMITATION</Text>
          {(result.limitations || [result.limitation]).filter(Boolean).map((item:string,i:number)=><Text key={i} style={styles.text}>{item}</Text>)}
          <Text style={styles.text}>No alerts does not prove no deforestation. Cloud cover, sensor limitations, small clearings and dataset coverage can produce omissions. Confirm with historical imagery and land-use evidence.</Text>
        </View>
      </>:null}
      <View style={styles.card}>
        <Text style={styles.label}>REGULATORY REFERENCE</Text>
        <Text style={styles.text}>EUDR defines deforestation as conversion of forest to agricultural use. Forest includes land over 0.5 ha with trees over 5 m and canopy cover over 10%, subject to the regulation's land-use exclusions. The relevant cut-off is 31 December 2020.</Text>
        <Text style={styles.text}>Relevant commodities: cattle, cocoa, coffee, oil palm, rubber, soya and wood.</Text>
      </View>
    </ScrollView>
  </View>;
}
