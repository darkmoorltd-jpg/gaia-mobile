import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../src/theme";
import { supabase } from "../src/api/supabase";

type Row = Record<string, any>;
type IntelligenceResult = { answer?: string; generated_at?: string; model?: string; disclaimer?: string; evidence?: Row };
type Evidence = {
  plots: Row[];
  crops: Row[];
  calendar: Row[];
  journal: Row[];
  fieldJournal: Row[];
  environment: Row[];
  alerts: Row[];
  satellite: Row[];
  errors: string[];
};

const EMPTY: Evidence = { plots: [], crops: [], calendar: [], journal: [], fieldJournal: [], environment: [], alerts: [], satellite: [], errors: [] };
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString() : "Date not recorded";
const valueLabel = (value: any, unit = "") => value === null || value === undefined || value === "" ? "Not recorded" : `${value}${unit}`;

export default function FarmIntelligenceScreen() {
  const router = useRouter();
  const { farmId, plotId } = useLocalSearchParams<{ farmId: string; plotId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const [farm, setFarm] = useState<Row | null>(null);
  const [weather, setWeather] = useState<Row | null>(null);
  const [evidence, setEvidence] = useState<Evidence>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [reasoning, setReasoning] = useState<IntelligenceResult | null>(null);
  const [reasoningBusy, setReasoningBusy] = useState(false);
  const [weatherBusy, setWeatherBusy] = useState(false);

  const loadFarmEvidence = useCallback(async () => {
    if (!farmId) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data: owned, error: ownedError } = await supabase.from("farms")
        .select("id,user_id,name,crop,area_hectares,area_acres,state,lga,community,ward,centroid_lat,centroid_lng,country_code")
        .eq("id", farmId).maybeSingle();
      if (ownedError) throw ownedError;

      let farmRecord: Row | null = owned;
      let farmerUserId: string | null = owned?.user_id ?? null;
      let agentLink: Row | null = null;
      if (!farmRecord) {
        const { data: linked, error: linkedError } = await supabase.from("farmer_farms")
          .select("id,farmer_user_id,name,satellite_farm_id,satellite_plot_id,boundary_status,polygon_area_hectares,enterprise_category,enterprise_subcategory,state,lga,community,ward,centroid_lat,centroid_lon,is_archived")
          .eq("satellite_farm_id", farmId).eq("is_archived", false).maybeSingle();
        if (linkedError) throw linkedError;
        if (!linked || linked.boundary_status !== "approved") {
          throw new Error("This farm is not available for intelligence. Agent-registered farms require an approved boundary.");
        }
        agentLink = linked;
        farmerUserId = linked.farmer_user_id;
        farmRecord = {
          id: farmId, name: linked.name,
          crop: linked.enterprise_subcategory || linked.enterprise_category,
          area_hectares: linked.polygon_area_hectares, state: linked.state, lga: linked.lga,
          community: linked.community, ward: linked.ward,
          centroid_lat: linked.centroid_lat, centroid_lng: linked.centroid_lon,
        };
      }
      if (!farmRecord) throw new Error("Farm record not found.");
      setFarm(farmRecord);

      const errors: string[] = [];
      const safeQuery = async (label: string, query: PromiseLike<any>) => {
        try {
          const result = await query;
          if (result.error) { errors.push(label); return []; }
          return Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
        } catch {
          errors.push(label);
          return [];
        }
      };

      const effectivePlotId = plotId || agentLink?.satellite_plot_id || null;
      const plotQuery = supabase.from("farm_plots")
        .select("id,farm_id,plot_name,area_hectares,crop,status,soil_ph,soil_organic_carbon,soil_nitrogen,soil_sand_pct,soil_clay_pct,soil_silt_pct,soil_texture_class,soil_cec,soil_bulk_density,soil_quality_score,soil_grids_json,soil_grids_fetched_at,notes")
        .eq("farm_id", farmId);
      const plotsPromise = safeQuery("soil and plots", effectivePlotId ? plotQuery.eq("id", effectivePlotId) : plotQuery);
      const cropsPromise = farmerUserId
        ? safeQuery("crop records", supabase.from("farmer_crops").select("id,crop,planting_date,expected_yield,season").eq("user_id", farmerUserId).order("planting_date", { ascending: false }).limit(30))
        : Promise.resolve([]);
      const calendarPromise = safeQuery("farm calendar", supabase.from("farming_calendar")
        .select("id,crop,planting_date,location,activities,crop_group,state,source,hectares,updated_at")
        .eq("farm_id", farmId).order("planting_date", { ascending: false }).limit(20));
      const journalPromise = safeQuery("farm journal", supabase.from("farm_journal")
        .select("id,content,tags,created_at,author_id").eq("farm_id", farmId).order("created_at", { ascending: false }).limit(20));
      const fieldPromise = safeQuery("field journal", supabase.from("field_journal")
        .select("id,kind,note,mood,created_at,source,transcript,tags,location_name")
        .eq("farm_id", farmId).order("created_at", { ascending: false }).limit(20));
      const environmentPromise = safeQuery("environment readings", supabase.from("farm_environment_readings")
        .select("id,reading_type,value,unit,source,captured_at").eq("farm_id", farmId)
        .order("captured_at", { ascending: false }).limit(20));
      const alertsPromise = safeQuery("farm alerts", supabase.from("farm_alerts")
        .select("id,alert_type,severity,title,body,triggered_at,acknowledged_at")
        .eq("farm_id", farmId).order("triggered_at", { ascending: false }).limit(15));
      const satellitePromise = safeQuery("satellite snapshots", supabase.from("farm_satellite_snapshots")
        .select("id,captured_date,index_type,mean_value,min_value,max_value,cloud_pct,healthy_pct,moderate_pct,stressed_pct,bare_pct,water_pct,source,plot_id")
        .eq("farm_id", farmId)
        .order("captured_date", { ascending: false }).limit(24));
      const [plots, crops, calendar, journal, fieldJournal, environment, alerts, satellite] = await Promise.all([
        plotsPromise, cropsPromise, calendarPromise, journalPromise, fieldPromise, environmentPromise, alertsPromise, satellitePromise,
      ]);
      setEvidence({ plots, crops, calendar, journal, fieldJournal, environment, alerts, satellite, errors });
    } catch (error: any) {
      setFarm(null);
      Alert.alert("Farm unavailable", error?.message || "Could not load this farm.");
    } finally {
      setLoading(false);
    }
  }, [farmId, plotId]);

  const refreshWeather = useCallback(async () => {
    if (!farmId) return;
    setWeatherBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("weather-fetch", { body: { farm_id: farmId, force: true } });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || data?.reason || "Weather data unavailable");
      setWeather(data);
    } catch (error: any) {
      Alert.alert("Weather unavailable", error?.message || "Try again later.");
    } finally { setWeatherBusy(false); }
  }, [farmId]);

  const runReasoning = useCallback(async () => {
    if (!farmId) return;
    setReasoningBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("gaia-farm-reasoning", {
        body: { farm_id: farmId, plot_id: plotId || undefined,
          question: "Assess this selected farm using available soil, crop lifecycle, weather, satellite and activity evidence. Identify current conditions, material risks and the three highest-priority actions. Clearly state missing or estimated data." },
      });
      if (error) throw error;
      if (!data?.ok || !data?.answer) throw new Error(data?.error || "GAIA reasoning is unavailable.");
      setReasoning(data);
    } catch (error: any) {
      Alert.alert("GAIA reasoning unavailable", error?.message || "Check the connection and try again.");
    } finally { setReasoningBusy(false); }
  }, [farmId, plotId]);

  useFocusEffect(useCallback(() => { loadFarmEvidence(); }, [loadFarmEvidence]));

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;
  if (!farm) return <View style={styles.center}><Text style={styles.body}>Farm could not be loaded.</Text><Pressable style={styles.button} onPress={() => router.replace("/farms" as any)}><Text style={styles.buttonText}>BACK TO MY FARMS</Text></Pressable></View>;

  const selectedPlot = evidence.plots[0];
  const soil = selectedPlot;
  const latestSatellite = evidence.satellite.filter(row => !plotId || row.plot_id === plotId);
  const activeAlerts = evidence.alerts.filter(row => !row.acknowledged_at);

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
          <Text style={styles.heroNote}>Canonical farm ID: {farmId}{plotId ? ` · Plot: ${plotId}` : ""}</Text>
        </View>

        <Section title="WEATHER & RAINFALL" styles={styles} action={<Pressable onPress={refreshWeather} disabled={weatherBusy}><Text style={styles.link}>{weatherBusy ? "UPDATING…" : "REFRESH"}</Text></Pressable>}>
          {weather?.current ? <>
            <View style={styles.metrics}>
              <Metric label="TEMPERATURE" value={valueLabel(weather.current.temperature, "°C")} styles={styles} />
              <Metric label="HUMIDITY" value={valueLabel(weather.current.humidity, "%")} styles={styles} />
              <Metric label="PRECIPITATION" value={valueLabel(weather.current.precipitation, " mm")} styles={styles} />
            </View>
            <Text style={styles.muted}>Open-Meteo · Updated {weather.fetched_at ? new Date(weather.fetched_at).toLocaleString() : "time unavailable"}. Current conditions and forecast are provider data, not farm sensor measurements.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
              {(weather.daily || []).map((day: Row) => <View key={day.date} style={styles.day}><Text style={styles.dayDate}>{day.date?.slice(5)}</Text><Text style={styles.dayTemp}>{day.tmax ?? "—"}°</Text><Text style={styles.dayRain}>{day.precipitation_sum ?? "—"} mm</Text></View>)}
            </ScrollView>
          </> : <Text style={styles.muted}>Weather has not been loaded in this session. Refresh to request the farm-coordinate forecast.</Text>}
        </Section>

        <Section title="SOIL PROFILE" styles={styles}>
          {soil ? <>
            <View style={styles.metrics}>
              <Metric label="SOIL pH" value={valueLabel(soil.soil_ph)} styles={styles} />
              <Metric label="ORGANIC CARBON" value={valueLabel(soil.soil_organic_carbon)} styles={styles} />
              <Metric label="NITROGEN" value={valueLabel(soil.soil_nitrogen)} styles={styles} />
            </View>
            <View style={styles.dataRow}><Text style={styles.dataLabel}>Texture</Text><Text style={styles.dataValue}>{soil.soil_texture_class || "Not recorded"}</Text></View>
            <View style={styles.dataRow}><Text style={styles.dataLabel}>CEC</Text><Text style={styles.dataValue}>{valueLabel(soil.soil_cec)}</Text></View>
            <View style={styles.dataRow}><Text style={styles.dataLabel}>Bulk density</Text><Text style={styles.dataValue}>{valueLabel(soil.soil_bulk_density)}</Text></View>
            <Text style={styles.muted}>Soil record on this plot. Check its source and sampling method before treating it as laboratory-measured. SoilGrids retrieval: {dateLabel(soil.soil_grids_fetched_at)}.</Text>
          </> : <Empty text="No soil profile is currently visible for this farm/plot. Add a plot soil test or retrieve a modelled soil profile." styles={styles} />}
          {evidence.plots.map(row => <Text key={row.id} style={styles.muted}>{row.plot_name || "Plot"} · {row.area_hectares != null ? `${row.area_hectares} ha` : "area unavailable"} · {row.crop || "crop not recorded"}</Text>)}
        </Section>

        <Section title="CROP LIFECYCLE" styles={styles}>
          {evidence.crops.length || evidence.calendar.length ? <>
            {evidence.crops.map(row => <DataCard key={String(row.id)} title={row.crop || "Crop not named"} subtitle={row.season || "Farmer crop record"} detail={`Planting: ${dateLabel(row.planting_date)} · Expected yield: ${valueLabel(row.expected_yield)}`} styles={styles} />)}
            {evidence.calendar.map(row => <DataCard key={row.id} title={row.crop || row.crop_group || "Calendar entry"} subtitle={`Planting: ${dateLabel(row.planting_date)} · ${row.source || "source not recorded"}`} detail={calendarSummary(row.activities)} styles={styles} />)}
          </> : <Empty text="No crop lifecycle or farm calendar records are linked to this farm yet." styles={styles} />}
        </Section>

        <Section title="SATELLITE OBSERVATIONS" styles={styles} action={<Pressable onPress={() => router.push({ pathname: "/satellite-intelligence", params: { farmId, ...(plotId ? { plotId } : {}) } } as any)}><Text style={styles.link}>OPEN MAP ↗</Text></Pressable>}>
          {latestSatellite.length ? latestSatellite.map(row => <View key={row.id} style={styles.record}>
            <View style={styles.recordHead}><Text style={styles.recordTitle}>{String(row.index_type || "INDEX").toUpperCase()}</Text><Text style={styles.badge}>{dateLabel(row.captured_date)}</Text></View>
            <View style={styles.metrics}>
              <Metric label="MEAN" value={valueLabel(row.mean_value)} styles={styles} />
              <Metric label="MIN / MAX" value={`${row.min_value ?? "—"} / ${row.max_value ?? "—"}`} styles={styles} />
              <Metric label="CLOUD" value={valueLabel(row.cloud_pct, "%")} styles={styles} />
            </View>
            <Text style={styles.muted}>Source: {row.source || "Not recorded"} · These indices indicate surface conditions; they are not direct diagnoses.</Text>
          </View>) : <Empty text="No satellite snapshots are available for the selected farm/plot. Agent-linked satellite access requires an approved boundary." styles={styles} />}
        </Section>

        <Section title="FARM ACTIVITIES & FIELD NOTES" styles={styles}>
          {evidence.journal.length || evidence.fieldJournal.length ? <>
            {evidence.journal.map(row => <DataCard key={row.id} title={row.tags?.length ? row.tags.join(" · ") : "Farm journal"} subtitle={dateLabel(row.created_at)} detail={row.content || "No note text"} styles={styles} />)}
            {evidence.fieldJournal.map(row => <DataCard key={String(row.id)} title={row.kind || "Field observation"} subtitle={dateLabel(row.created_at)} detail={row.note || row.transcript || "No observation text"} styles={styles} />)}
          </> : <Empty text="No activity notes have been recorded against this farm." styles={styles} />}
        </Section>

        <Section title="ENVIRONMENTAL READINGS" styles={styles}>
          {evidence.environment.length ? evidence.environment.map(row => <DataCard key={row.id} title={row.reading_type || "Reading"} subtitle={`${dateLabel(row.captured_at)} · ${row.source || "source not recorded"}`} detail={`${row.value ?? "—"} ${row.unit || ""}`} styles={styles} />) : <Empty text="No farm environmental sensor or manual readings are recorded." styles={styles} />}
        </Section>

        <Section title={`ALERTS · ${activeAlerts.length} UNACKNOWLEDGED`} styles={styles}>
          {evidence.alerts.length ? evidence.alerts.map(row => <DataCard key={row.id} title={row.title || row.alert_type || "Farm alert"} subtitle={`${String(row.severity || "unknown").toUpperCase()} · ${dateLabel(row.triggered_at)}`} detail={row.body || "No alert description"} styles={styles} />) : <Empty text="No alerts are recorded for this farm." styles={styles} />}
        </Section>

        <Section title="GAIA REASONING" styles={styles} action={<Text style={styles.badge}>DEEPSEEK</Text>}>
          <Text style={styles.muted}>GAIA uses the selected farm's authorised records. Forecasts, modelled soil data and satellite indicators are not presented as field measurements.</Text>
          <Pressable style={styles.button} onPress={runReasoning} disabled={reasoningBusy}>
            {reasoningBusy ? <ActivityIndicator color="#06110a" /> : <Text style={styles.buttonText}>ANALYSE THIS FARM</Text>}
          </Pressable>
          {reasoning?.answer ? <View style={styles.answer}><Text style={styles.answerText}>{reasoning.answer}</Text><Text style={styles.muted}>Model: {reasoning.model} · {reasoning.generated_at ? new Date(reasoning.generated_at).toLocaleString() : ""}</Text></View> : null}
          <Text style={styles.disclaimer}>{reasoning?.disclaimer || "High-impact field actions require validation by a qualified local agronomist."}</Text>
        </Section>

        {evidence.errors.length ? <Text style={styles.warning}>Some data sources could not be loaded: {evidence.errors.join(", ")}. Empty sections may reflect access policy or missing records; they do not prove that no records exist.</Text> : null}
      </ScrollView>
    </View>
  );
}

function calendarSummary(value: any) {
  if (!value) return "No activity schedule supplied";
  if (Array.isArray(value)) return value.map(item => typeof item === "string" ? item : item?.name || item?.activity || JSON.stringify(item)).join(" · ");
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${key}: ${typeof item === "string" ? item : JSON.stringify(item)}`).join(" · ");
  return String(value);
}
function Section({ title, action, children, styles }: any) {
  return <View style={styles.section}><View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{action}</View>{children}</View>;
}
function Metric({ label, value, styles }: any) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}
function Empty({ text, styles }: any) { return <Text style={styles.muted}>{text}</Text>; }
function DataCard({ title, subtitle, detail, styles }: any) {
  return <View style={styles.dataCard}><Text style={styles.recordTitle}>{title}</Text><Text style={styles.muted}>{subtitle}</Text><Text style={styles.dataDetail}>{detail}</Text></View>;
}
const createStyles = (p: any) => StyleSheet.create({
  container:{flex:1,backgroundColor:p.obsidian},scroll:{padding:20,paddingTop:58,paddingBottom:60},
  center:{flex:1,backgroundColor:p.obsidian,alignItems:"center",justifyContent:"center",padding:24},
  topRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:22},
  kicker:{fontSize:9,fontWeight:"900",letterSpacing:1.5,color:p.neon},link:{fontSize:10,fontWeight:"900",letterSpacing:1,color:p.neon},
  title:{fontSize:30,fontWeight:"900",color:p.text,letterSpacing:-1},subtitle:{fontSize:12,color:p.textMuted,marginTop:6},
  hero:{marginTop:22,padding:20,borderRadius:16,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},
  heroLabel:{fontSize:10,fontWeight:"900",letterSpacing:1.5,color:p.neon},heroValue:{fontSize:32,fontWeight:"900",color:p.text,marginTop:8},
  heroNote:{fontSize:9,color:p.textMuted,marginTop:7},
  section:{marginTop:18,padding:16,borderRadius:15,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},
  sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:12,gap:8},
  sectionTitle:{fontSize:10,fontWeight:"900",letterSpacing:1,color:p.text,flexShrink:1},badge:{fontSize:9,fontWeight:"900",color:"#06110a",backgroundColor:p.neon,paddingHorizontal:9,paddingVertical:5,borderRadius:6},
  metrics:{flexDirection:"row",gap:7,marginTop:4},metric:{flex:1,minWidth:0,padding:9,borderRadius:10,backgroundColor:p.obsidian},
  metricValue:{fontSize:16,fontWeight:"900",color:p.text},metricLabel:{fontSize:7,fontWeight:"800",color:p.textMuted,marginTop:5},
  muted:{fontSize:10,lineHeight:16,color:p.textMuted,marginTop:7},day:{minWidth:76,padding:10,borderRadius:10,backgroundColor:p.obsidian},
  dayDate:{fontSize:9,color:p.textMuted},dayTemp:{fontSize:17,fontWeight:"900",color:p.text,marginTop:4},dayRain:{fontSize:9,color:p.neon,marginTop:3},
  button:{marginTop:14,minHeight:48,borderRadius:11,backgroundColor:p.neon,alignItems:"center",justifyContent:"center"},
  buttonText:{fontSize:11,fontWeight:"900",letterSpacing:1,color:"#06110a"},answer:{marginTop:14,padding:14,borderRadius:12,backgroundColor:p.obsidian},
  answerText:{fontSize:12,lineHeight:19,color:p.text},disclaimer:{fontSize:9,lineHeight:14,color:p.textMuted,marginTop:12},
  record:{paddingVertical:9,borderTopWidth:1,borderTopColor:p.border},recordHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  recordTitle:{fontSize:11,fontWeight:"900",color:p.text},dataCard:{padding:11,marginTop:8,borderRadius:10,backgroundColor:p.obsidian},
  dataRow:{flexDirection:"row",justifyContent:"space-between",paddingVertical:7,borderBottomWidth:1,borderBottomColor:p.border},
  dataLabel:{fontSize:10,color:p.textMuted},dataValue:{fontSize:10,fontWeight:"800",color:p.text},dataDetail:{fontSize:11,lineHeight:17,color:p.text,marginTop:7},
  warning:{fontSize:10,lineHeight:16,color:p.textMuted,marginTop:16,padding:12,borderWidth:1,borderColor:p.border,borderRadius:10},
  body:{fontSize:13,color:p.text},
});
