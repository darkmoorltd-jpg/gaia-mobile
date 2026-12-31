import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../src/theme";
import { supabase } from "../src/api/supabase";

type IntelligenceResult = {
  answer?: string;
  generated_at?: string;
  model?: string;
  evidence?: { weather?: { source?: string; fetched_at?: string } | null; soil_status?: string };
  disclaimer?: string;
};

export default function FarmIntelligenceScreen() {
  const router = useRouter();
  const { farmId, plotId } = useLocalSearchParams<{ farmId: string; plotId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const [farm, setFarm] = useState<any>(null);
  const [weather, setWeather] = useState<any>(null);
  const [reasoning, setReasoning] = useState<IntelligenceResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [reasoningBusy, setReasoningBusy] = useState(false);
  const [weatherBusy, setWeatherBusy] = useState(false);

  const loadFarm = useCallback(async () => {
    if (!farmId) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data: owned, error } = await supabase.from("farms")
        .select("id,name,crop,area_hectares,area_acres,state,lga,community,centroid_lat,centroid_lng,centroid_lon")
        .eq("id", farmId).maybeSingle();
      if (error) throw error;
      if (owned) setFarm(owned);
      else {
        const { data: agent, error: agentError } = await supabase.from("farmer_farms")
          .select("id,name,satellite_farm_id,satellite_plot_id,boundary_status,polygon_area_hectares,enterprise_category,enterprise_subcategory,state,lga,community,centroid_lat,centroid_lon")
          .eq("satellite_farm_id", farmId).eq("boundary_status", "approved").eq("is_archived", false).maybeSingle();
        if (agentError) throw agentError;
        if (!agent) throw new Error("Farm is unavailable or not approved for intelligence access.");
        setFarm({
          id: farmId, name: agent.name, crop: agent.enterprise_subcategory || agent.enterprise_category,
          area_hectares: agent.polygon_area_hectares, state: agent.state, lga: agent.lga,
          community: agent.community, centroid_lat: agent.centroid_lat, centroid_lng: agent.centroid_lon,
        });
      }
    } catch (e: any) {
      setFarm(null);
      Alert.alert("Farm unavailable", e?.message || "Could not load this farm.");
    } finally { setLoading(false); }
  }, [farmId]);

  const refreshWeather = useCallback(async () => {
    if (!farmId) return;
    setWeatherBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("weather-fetch", { body: { farm_id: farmId, force: true } });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || data?.reason || "Weather data unavailable");
      setWeather(data);
    } catch (e: any) {
      Alert.alert("Weather unavailable", e?.message || "Try again later.");
    } finally { setWeatherBusy(false); }
  }, [farmId]);

  const runReasoning = useCallback(async () => {
    if (!farmId) return;
    setReasoningBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("gaia-farm-reasoning", {
        body: { farm_id: farmId, plot_id: plotId || undefined,
          question: "Assess this selected farm using the available evidence. Identify current conditions, material risks, and the three highest-priority actions. Do not invent missing information." },
      });
      if (error) throw error;
      if (!data?.ok || !data?.answer) throw new Error(data?.error || "GAIA reasoning is unavailable.");
      setReasoning(data);
    } catch (e: any) {
      Alert.alert("GAIA reasoning unavailable", e?.message || "Check the connection and try again.");
    } finally { setReasoningBusy(false); }
  }, [farmId, plotId]);

  useFocusEffect(useCallback(() => { loadFarm(); }, [loadFarm]));

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;
  if (!farm) return <View style={styles.center}><Text style={styles.body}>Farm could not be loaded.</Text><Pressable style={styles.button} onPress={() => router.replace("/farms" as any)}><Text style={styles.buttonText}>BACK TO MY FARMS</Text></Pressable></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.replace("/farms" as any)}><Text style={styles.link}>‹ ALL FARMS</Text></Pressable>
          <Text style={styles.kicker}>GAIA FARM INTELLIGENCE</Text>
        </View>
        <Text style={styles.title}>{farm.name || "Selected Farm"}</Text>
        <Text style={styles.subtitle}>{[farm.crop, farm.community, farm.lga, farm.state].filter(Boolean).join(" · ") || "Farm profile"}</Text>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>ACTIVE FARM</Text>
          <Text style={styles.heroValue}>{farm.area_hectares != null ? Number(farm.area_hectares).toFixed(2) + " ha" : farm.area_acres != null ? Number(farm.area_acres).toFixed(2) + " acres" : "AREA NOT VERIFIED"}</Text>
          <Text style={styles.heroNote}>All intelligence below is scoped to this farm.</Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}><Text style={styles.sectionTitle}>WEATHER & RAINFALL</Text><Pressable onPress={refreshWeather} disabled={weatherBusy}><Text style={styles.link}>{weatherBusy ? "UPDATING…" : "REFRESH"}</Text></Pressable></View>
          {weather?.current ? (
            <>
              <View style={styles.metrics}>
                <Metric label="TEMPERATURE" value={weather.current.temperature != null ? weather.current.temperature + "°C" : "—"} styles={styles} />
                <Metric label="HUMIDITY" value={weather.current.humidity != null ? weather.current.humidity + "%" : "—"} styles={styles} />
                <Metric label="RAINFALL" value={weather.current.precipitation != null ? weather.current.precipitation + " mm" : "—"} styles={styles} />
              </View>
              <Text style={styles.muted}>Forecast provider: Open-Meteo · Updated {weather.fetched_at ? new Date(weather.fetched_at).toLocaleString() : "—"}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
                {(weather.daily || []).map((day: any) => <View key={day.date} style={styles.day}><Text style={styles.dayDate}>{day.date?.slice(5)}</Text><Text style={styles.dayTemp}>{day.tmax ?? "—"}°</Text><Text style={styles.dayRain}>{day.precipitation_sum ?? "—"} mm</Text></View>)}
              </ScrollView>
            </>
          ) : <Text style={styles.muted}>No current weather loaded. Refresh to fetch a farm-coordinate forecast.</Text>}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}><Text style={styles.sectionTitle}>GAIA REASONING</Text><Text style={styles.badge}>DEEPSEEK</Text></View>
          <Text style={styles.muted}>DeepSeek reasons over the authorised farm record, available soil data and cached weather. Missing data is treated as unknown, never fabricated.</Text>
          <Pressable style={styles.button} onPress={runReasoning} disabled={reasoningBusy}>
            {reasoningBusy ? <ActivityIndicator color="#06110a" /> : <Text style={styles.buttonText}>ANALYSE THIS FARM</Text>}
          </Pressable>
          {reasoning?.answer ? <View style={styles.answer}><Text style={styles.answerText}>{reasoning.answer}</Text><Text style={styles.muted}>Model: {reasoning.model} · {reasoning.generated_at ? new Date(reasoning.generated_at).toLocaleString() : ""}</Text></View> : null}
          <Text style={styles.disclaimer}>{reasoning?.disclaimer || "High-impact field actions require validation by a qualified local agronomist."}</Text>
        </View>

        <View style={styles.grid}>
          <Feature title="SATELLITE" detail="Vegetation and moisture indices" onPress={() => router.push({ pathname: "/satellite-intelligence", params: { farmId, ...(plotId ? { plotId } : {}) } } as any)} styles={styles} />
          <Feature title="SOIL" detail="Soil profile and sampling evidence" onPress={() => Alert.alert("Soil intelligence", "Soil records will appear here when verified measurements or modelled soil grids are available.")} styles={styles} />
          <Feature title="CROP LIFECYCLE" detail="Crop stages and field observations" onPress={() => Alert.alert("Crop lifecycle", "Crop-stage tracking is not yet connected to this farm.")} styles={styles} />
          <Feature title="FARM ACTIVITIES" detail="Operations and application history" onPress={() => Alert.alert("Farm activities", "Activity history is not yet connected to this farm.")} styles={styles} />
        </View>
      </ScrollView>
    </View>
  );
}

function Metric({ label, value, styles }: any) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}
function Feature({ title, detail, onPress, styles }: any) {
  return <Pressable onPress={onPress} style={styles.feature}><Text style={styles.featureTitle}>{title} ↗</Text><Text style={styles.featureDetail}>{detail}</Text></Pressable>;
}
const createStyles = (p: any) => StyleSheet.create({
  container:{flex:1,backgroundColor:p.obsidian},scroll:{padding:20,paddingTop:58,paddingBottom:60},
  center:{flex:1,backgroundColor:p.obsidian,alignItems:"center",justifyContent:"center",padding:24},
  topRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:22},
  kicker:{fontSize:9,fontWeight:"900",letterSpacing:1.5,color:p.neon},link:{fontSize:10,fontWeight:"900",letterSpacing:1,color:p.neon},
  title:{fontSize:30,fontWeight:"900",color:p.text,letterSpacing:-1},subtitle:{fontSize:12,color:p.textMuted,marginTop:6},
  hero:{marginTop:22,padding:20,borderRadius:16,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},
  heroLabel:{fontSize:10,fontWeight:"900",letterSpacing:1.5,color:p.neon},heroValue:{fontSize:32,fontWeight:"900",color:p.text,marginTop:8},
  heroNote:{fontSize:11,color:p.textMuted,marginTop:6},
  section:{marginTop:18,padding:16,borderRadius:15,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},
  sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12},
  sectionTitle:{fontSize:11,fontWeight:"900",letterSpacing:1.3,color:p.text},badge:{fontSize:9,fontWeight:"900",color:"#06110a",backgroundColor:p.neon,paddingHorizontal:9,paddingVertical:5,borderRadius:6},
  metrics:{flexDirection:"row",gap:8},metric:{flex:1,padding:10,borderRadius:10,backgroundColor:p.obsidian},
  metricValue:{fontSize:21,fontWeight:"900",color:p.text},metricLabel:{fontSize:8,fontWeight:"800",color:p.textMuted,marginTop:5},
  muted:{fontSize:11,lineHeight:17,color:p.textMuted,marginTop:8},day:{minWidth:76,padding:10,borderRadius:10,backgroundColor:p.obsidian},
  dayDate:{fontSize:9,color:p.textMuted},dayTemp:{fontSize:17,fontWeight:"900",color:p.text,marginTop:4},dayRain:{fontSize:9,color:p.neon,marginTop:3},
  button:{marginTop:14,minHeight:48,borderRadius:11,backgroundColor:p.neon,alignItems:"center",justifyContent:"center"},
  buttonText:{fontSize:11,fontWeight:"900",letterSpacing:1,color:"#06110a"},answer:{marginTop:14,padding:14,borderRadius:12,backgroundColor:p.obsidian},
  answerText:{fontSize:12,lineHeight:19,color:p.text},disclaimer:{fontSize:9,lineHeight:14,color:p.textMuted,marginTop:12},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginTop:18},feature:{width:"48%",flexGrow:1,padding:14,borderRadius:12,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},
  featureTitle:{fontSize:10,fontWeight:"900",letterSpacing:.7,color:p.neon},featureDetail:{fontSize:10,lineHeight:15,color:p.textMuted,marginTop:7},
  body:{fontSize:13,color:p.text},
});
