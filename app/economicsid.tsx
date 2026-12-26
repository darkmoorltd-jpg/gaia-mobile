import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';

const API = 'https://gaia-api-xuly.onrender.com';

function money(value: number | null | undefined, currency: string) {
  if (value == null || !Number.isFinite(value)) return '—';
  try { return new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
  catch { return currency + ' ' + Math.round(value).toLocaleString(); }
}

export default function EconomicsIDScreen() {
  const palette = useTheme((s: any) => s.palette);
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const [commodity, setCommodity] = useState('White maize');
  const [commodities, setCommodities] = useState<any[]>([]);
  const [economicSources, setEconomicSources] = useState<any[]>([]);
  const [enterpriseType, setEnterpriseType] = useState<'crop' | 'livestock' | 'aquaculture' | 'mixed' | 'processing' | 'trading' | 'other'>('crop');
  const [area, setArea] = useState('1');
  const [areaUnit, setAreaUnit] = useState<'hectare' | 'acre'>('hectare');
  const [yieldTotal, setYieldTotal] = useState('2500');
  const [price, setPrice] = useState('650');
  const [seed, setSeed] = useState('45000');
  const [fertilizer, setFertilizer] = useState('80000');
  const [labour, setLabour] = useState('60000');
  const [transport, setTransport] = useState('25000');
  const [fixed, setFixed] = useState('0');
  const [currency, setCurrency] = useState('NGN');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [farmPlanId, setFarmPlanId] = useState<string | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketState, setMarketState] = useState('');
  const [marketPrices, setMarketPrices] = useState<any[]>([]);
  const [marketNotice, setMarketNotice] = useState('');
  const [costBenchmarks, setCostBenchmarks] = useState<any[]>([]);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [capex, setCapex] = useState('');
  const [discountRate, setDiscountRate] = useState('0.12');
  const [annualCashflows, setAnnualCashflows] = useState('');
  const [investmentBusy, setInvestmentBusy] = useState(false);
  const [investmentResult, setInvestmentResult] = useState<any>(null);
  const [riskName, setRiskName] = useState('');
  const [riskCategory, setRiskCategory] = useState<'production' | 'price' | 'market_access' | 'climate' | 'financial' | 'operational' | 'policy' | 'logistics' | 'biosecurity' | 'other'>('production');
  const [riskLikelihood, setRiskLikelihood] = useState('3');
  const [riskImpact, setRiskImpact] = useState('3');
  const [riskMitigation, setRiskMitigation] = useState('');
  const [riskBusy, setRiskBusy] = useState(false);
  const [riskResult, setRiskResult] = useState<any>(null);
  const [scenarios, setScenarios] = useState<any[]>([]);
  const [scenarioBusy, setScenarioBusy] = useState(false);

  const num = (v: string) => Number(v);
  const valid = [area, yieldTotal, price, seed, fertilizer, labour, transport, fixed].every(v => v.trim() !== '' && Number.isFinite(num(v)) && num(v) >= 0) && num(area) > 0 && num(yieldTotal) > 0 && num(price) > 0;

  useEffect(() => { loadCommodities(); loadEconomicSources(); }, []);

  async function loadCommodities() {
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/commodities', { headers: { Authorization: 'Bearer ' + token } });
      const payload = await response.json();
      if (response.ok && payload.ok) setCommodities(payload.data || []);
    } catch {}
  }

  async function loadEconomicSources() {
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/sources', { headers: { Authorization: 'Bearer ' + token } });
      const payload = await response.json();
      if (response.ok && payload.ok) setEconomicSources(payload.data || []);
    } catch {}
  }

  async function getToken() {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Your session has expired. Sign in again.');
    return token;
  }

  async function savePlan() {
    if (!valid || !commodity.trim() || !/^[A-Za-z]{3}$/.test(currency)) {
      Alert.alert('Check your inputs', 'Enter a commodity, valid area, harvest, price and three-letter currency code.');
      return;
    }
    setPlanBusy(true);
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          plan_name: commodity + ' enterprise plan',
          enterprise_type: enterpriseType,
          country: 'Nigeria',
          area_value: num(area),
          area_unit: areaUnit,
          currency: currency.toUpperCase(),
          assumptions: { expected_yield: num(yieldTotal), yield_unit: 'kg', expected_price: num(price) }
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Could not save farm plan.');
      setFarmPlanId(payload.plan.id);
      Alert.alert('Farm plan saved', 'Future analyses will be linked to this plan.');
    } catch (e: any) {
      Alert.alert('EconomicsID', e?.message || 'Could not save farm plan.');
    } finally { setPlanBusy(false); }
  }

  async function searchMarketPrices() {
    if (commodity.trim().length < 2) {
      Alert.alert('Enter commodity', 'Enter a commodity name first.');
      return;
    }
    setMarketBusy(true);
    setMarketPrices([]);
    setMarketNotice('');
    try {
      const token = await getToken();
      const query = new URLSearchParams({ commodity_name: commodity.trim(), currency: currency.toUpperCase() });
      if (marketState.trim()) query.set('state', marketState.trim());
      const response = await fetch(API + '/economicsid/market-prices/search?' + query.toString(), {
        headers: { Authorization: 'Bearer ' + token }
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Could not retrieve verified market prices.');
      setMarketPrices(payload.data || []);
      setMarketNotice(payload.notice || 'Verified price observations only.');
    } catch (e: any) {
      Alert.alert('Market intelligence', e?.message || 'Price search failed.');
    } finally { setMarketBusy(false); }
  }

  async function searchCostBenchmarks() {
    const selected = commodities.find(item => item.name.toLowerCase() === commodity.trim().toLowerCase());
    if (!selected) {
      Alert.alert('Commodity not registered', 'Choose a registered commodity to retrieve verified cost benchmarks.');
      return;
    }
    setBenchmarkBusy(true);
    setCostBenchmarks([]);
    try {
      const token = await getToken();
      const query = new URLSearchParams({ commodity_id: selected.id, currency: currency.toUpperCase() });
      if (marketState.trim()) query.set('state', marketState.trim());
      const response = await fetch(API + '/economicsid/cost-benchmarks?' + query.toString(), {
        headers: { Authorization: 'Bearer ' + token }
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Could not retrieve verified cost benchmarks.');
      setCostBenchmarks(payload.data || []);
    } catch (e: any) {
      Alert.alert('Cost intelligence', e?.message || 'Benchmark search failed.');
    } finally { setBenchmarkBusy(false); }
  }

  async function loadHistory() {
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/analysis?limit=5', {
        headers: { Authorization: 'Bearer ' + token }
      });
      const payload = await response.json();
      if (response.ok && payload.ok) setHistory(payload.data || []);
    } catch {}
  }

  async function analyse() {
    if (!valid || !commodity.trim() || !/^[A-Za-z]{3}$/.test(currency)) {
      Alert.alert('Check your inputs', 'Enter a commodity, a three-letter currency code, positive area, harvest and price. Costs cannot be negative.');
      return;
    }
    setBusy(true); setResult(null);
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/analyse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          title: commodity + ' enterprise budget',
          commodity_name: commodity,
          farm_plan_id: farmPlanId || undefined,
          country: 'Nigeria',
          area: num(area),
          area_unit: areaUnit,
          expected_yield: num(yieldTotal),
          yield_unit: 'kg',
          expected_price: num(price),
          currency,
          selling_unit: 'kg',
          fixed_costs: num(fixed),
          costs: [
            { category: 'seed', item: 'Seed', quantity: 1, unit: 'lot', unit_cost: num(seed) },
            { category: 'fertilizer', item: 'Fertilizer and soil inputs', quantity: 1, unit: 'lot', unit_cost: num(fertilizer) },
            { category: 'labour', item: 'Labour', quantity: 1, unit: 'lot', unit_cost: num(labour) },
            { category: 'transport', item: 'Transport and logistics', quantity: 1, unit: 'lot', unit_cost: num(transport) }
          ],
          project_years: 1
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'EconomicsID analysis failed.');
      setResult(payload.result);
      loadHistory();
    } catch (e: any) {
      Alert.alert('EconomicsID', e?.message || 'Unable to calculate this enterprise.');
    } finally { setBusy(false); }
  }

  async function runSensitivity() {
    if (!valid) { Alert.alert('Check your inputs', 'Complete the enterprise inputs first.'); return; }
    setScenarioBusy(true);
    try {
      const token = await getToken();
      const body = {
        commodity_name: commodity, country: 'Nigeria', area: num(area), area_unit: areaUnit,
        farm_plan_id: farmPlanId || undefined,
        expected_yield: num(yieldTotal), yield_unit: 'kg', expected_price: num(price),
        currency, selling_unit: 'kg', fixed_costs: num(fixed), project_years: 1,
        costs: [
          { category: 'seed', item: 'Seed', quantity: 1, unit: 'lot', unit_cost: num(seed) },
          { category: 'fertilizer', item: 'Fertilizer and soil inputs', quantity: 1, unit: 'lot', unit_cost: num(fertilizer) },
          { category: 'labour', item: 'Labour', quantity: 1, unit: 'lot', unit_cost: num(labour) },
          { category: 'transport', item: 'Transport and logistics', quantity: 1, unit: 'lot', unit_cost: num(transport) }
        ]
      };
      const response = await fetch(API + '/economicsid/sensitivity', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body)
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Sensitivity analysis failed.');
      setScenarios(payload.scenarios || []);
    } catch (e: any) { Alert.alert('Sensitivity analysis', e?.message || 'Unable to run scenarios.'); }
    finally { setScenarioBusy(false); }
  }

  async function analyseInvestment() {
    const rawFlows = annualCashflows.split(',').map(v => v.trim());
    const flows = rawFlows.map(v => Number(v));
    const capexValue = Number(capex);
    const rate = Number(discountRate);
    if (!capex.trim() || !Number.isFinite(capexValue) || capexValue <= 0 ||
        !discountRate.trim() || !Number.isFinite(rate) || rate < 0 || rate > 1 ||
        !annualCashflows.trim() || rawFlows.some(v => v === '') ||
        flows.length < 1 || flows.length > 30 || flows.some(v => !Number.isFinite(v))) {
      Alert.alert('Check investment inputs', 'Enter positive initial capital, a discount rate from 0 to 1, and comma-separated annual net cash flows.');
      return;
    }
    setInvestmentBusy(true); setInvestmentResult(null);
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/investment/analyse', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          project_name: commodity + ' investment appraisal', sector: enterpriseType,
          currency: currency.toUpperCase(), projection_years: flows.length,
          discount_rate: rate, initial_capex: capexValue,
          annual_net_cashflows: flows, farm_plan_id: farmPlanId || undefined,
          assumptions: { cashflows_are_annual_net_amounts: true, entered_by_user: true }
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Investment appraisal failed.');
      setInvestmentResult(payload.metrics);
    } catch (e: any) { Alert.alert('Investment intelligence', e?.message || 'Investment appraisal failed.'); }
    finally { setInvestmentBusy(false); }
  }

  async function submitRisk() {
    const likelihood = Number(riskLikelihood);
    const impact = Number(riskImpact);
    if (!riskName.trim()) { Alert.alert('Risk name required', 'Describe the risk before saving.'); return; }
    if (!Number.isInteger(likelihood) || likelihood < 1 || likelihood > 5 ||
        !Number.isInteger(impact) || impact < 1 || impact > 5) {
      Alert.alert('Invalid risk score', 'Likelihood and impact must each be whole numbers from 1 to 5.');
      return;
    }
    setRiskBusy(true); setRiskResult(null);
    try {
      const token = await getToken();
      const response = await fetch(API + '/economicsid/risks', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          risk_category: riskCategory, risk_name: riskName.trim(),
          likelihood_score: Number(riskLikelihood), impact_score: Number(riskImpact),
          currency: currency.toUpperCase(), mitigation_plan: riskMitigation || null,
          farm_plan_id: farmPlanId || undefined,
          evidence: { scoring_basis: 'user_assessed_1_to_5', not_a_probability_model: true }
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.detail || 'Risk assessment could not be saved.');
      setRiskResult(payload);
    } catch (e: any) { Alert.alert('Risk intelligence', e?.message || 'Risk assessment failed.'); }
    finally { setRiskBusy(false); }
  }

  const metric = (label: string, value: string, emphasis = false) => (
    <View style={[styles.metric, emphasis && styles.metricEmphasis]} key={label}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, emphasis && { color: palette.neon }]}>{value}</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.kicker}>GAIA FINANCIAL INTELLIGENCE</Text>
          <Text style={styles.title}>EconomicsID</Text>
          <Text style={styles.subtitle}>Know your production cost, break-even point and farm profitability before you commit capital.</Text>
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Evidence rule</Text>
          <Text style={styles.noticeText}>Calculations use the figures you enter. EconomicsID will not invent market prices or promise yields. Verify local prices before making a financial decision.</Text>
        </View>

        <Text style={styles.section}>ENTERPRISE PROFILE</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Production sector</Text>
          <View style={styles.rowWrap}>
            {(['crop', 'livestock', 'aquaculture', 'mixed', 'processing', 'trading', 'other'] as const).map(kind =>
              <Pressable key={kind} onPress={() => setEnterpriseType(kind)} style={[styles.chip, enterpriseType === kind && styles.chipActive]}>
                <Text style={[styles.chipText, enterpriseType === kind && styles.chipTextActive]}>{kind.toUpperCase()}</Text>
              </Pressable>
            )}
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Registered commodities</Text>
          <View style={styles.rowWrap}>
            {commodities.map(item =>
              <Pressable key={item.id} onPress={() => setCommodity(item.name)} style={[styles.chip, commodity === item.name && styles.chipActive]}>
                <Text style={[styles.chipText, commodity === item.name && styles.chipTextActive]}>{item.name.toUpperCase()}</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.label}>Commodity / enterprise (you can also enter another)</Text>
          <TextInput value={commodity} onChangeText={setCommodity} style={styles.input} placeholder="e.g. maize, rice, poultry" placeholderTextColor={palette.textDim} />
          <Text style={styles.label}>Cultivated area</Text>
          <TextInput value={area} onChangeText={setArea} keyboardType="decimal-pad" style={styles.input} />
          <View style={styles.row}>
            {(['hectare', 'acre'] as const).map(u => <Pressable key={u} onPress={() => setAreaUnit(u)} style={[styles.chip, areaUnit === u && styles.chipActive]}><Text style={[styles.chipText, areaUnit === u && styles.chipTextActive]}>{u.toUpperCase()}{u === 'hectare' ? 'S' : 'S'}</Text></Pressable>)}
          </View>
          <Text style={styles.label}>Expected total harvest (kg)</Text>
          <TextInput value={yieldTotal} onChangeText={setYieldTotal} keyboardType="decimal-pad" style={styles.input} />
          <Text style={styles.label}>Expected selling price per kg ({currency})</Text>
          <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={styles.input} />
          <Text style={styles.label}>Currency code</Text>
          <TextInput value={currency} onChangeText={setCurrency} autoCapitalize="characters" maxLength={3} style={styles.input} />
        </View>

        <View style={styles.row}>
          <Pressable onPress={savePlan} disabled={planBusy} style={[styles.secondaryButton, planBusy && { opacity: 0.6 }]}>
            {planBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryButtonText}>{farmPlanId ? '✓ PLAN SAVED' : 'SAVE FARM PLAN'}</Text>}
          </Pressable>
          <Pressable onPress={searchMarketPrices} disabled={marketBusy} style={[styles.secondaryButton, marketBusy && { opacity: 0.6 }]}>
            {marketBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryButtonText}>CHECK VERIFIED PRICES</Text>}
          </Pressable>
        </View>
        {marketPrices.length > 0 && <View style={styles.card}>
          <Text style={styles.noticeTitle}>VERIFIED MARKET OBSERVATIONS</Text>
          {marketPrices.slice(0, 8).map((item: any) => <View key={item.id} style={styles.costRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.costName}>{item.market_name || item.geography_lga || item.geography_state || item.geography_country}</Text>
              <Text style={styles.footnote}>{item.observed_on} · {item.quality_grade || 'Grade not stated'} · {item.source_id ? 'Source recorded' : 'Source ID missing'}</Text>
            </View>
            <Text style={styles.costValue}>{money(item.price, item.currency)} / {item.unit}</Text>
          </View>)}
        </View>}
        {!!marketNotice && <Text style={styles.footnote}>{marketNotice}</Text>}
        <Pressable onPress={searchCostBenchmarks} disabled={benchmarkBusy} style={[styles.secondaryButton, { marginTop: 10 }, benchmarkBusy && { opacity: 0.6 }]}>
          {benchmarkBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryButtonText}>CHECK VERIFIED PRODUCTION-COST BENCHMARKS</Text>}
        </Pressable>
        {costBenchmarks.length > 0 && <View style={styles.card}>
          <Text style={styles.noticeTitle}>VERIFIED COST BENCHMARKS</Text>
          {costBenchmarks.slice(0, 8).map((item: any) => <View key={item.id} style={styles.costRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.costName}>{item.item_name} · {item.cost_category}</Text>
              <Text style={styles.footnote}>{item.observed_on} · {item.geography_lga || item.geography_state || item.geography_country}</Text>
            </View>
            <Text style={styles.costValue}>{money(item.amount, item.currency)} / {item.unit}</Text>
          </View>)}
        </View>}
        <Text style={styles.label}>Filter market prices and cost benchmarks by state (optional)</Text>
        <TextInput value={marketState} onChangeText={setMarketState} style={styles.input} placeholder="e.g. Rivers" placeholderTextColor={palette.textDim} />
        <Text style={styles.section}>VERIFIED ECONOMIC EVIDENCE SOURCES</Text>
        <View style={styles.card}>
          {economicSources.length === 0 ? <Text style={styles.footnote}>No verified source records are currently available.</Text> :
            economicSources.map((source: any) => <View key={source.id} style={styles.costRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.costName}>{source.source_name}</Text>
                <Text style={styles.footnote}>{source.publisher} · {source.access_type}</Text>
                {!!source.limitations && <Text style={styles.footnote}>{source.limitations}</Text>}
              </View>
              <Text style={styles.chipTextActive}>VERIFIED</Text>
            </View>
          )}
        </View>

        <Text style={styles.section}>INVESTMENT APPRAISAL</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Initial capital expenditure ({currency})</Text>
          <TextInput value={capex} onChangeText={setCapex} keyboardType="decimal-pad" style={styles.input} placeholder="Enter initial investment" placeholderTextColor={palette.textDim} />
          <Text style={styles.label}>Annual discount rate (decimal, e.g. 0.12 = 12%)</Text>
          <TextInput value={discountRate} onChangeText={setDiscountRate} keyboardType="decimal-pad" style={styles.input} />
          <Text style={styles.label}>Annual net cash flows (comma-separated, one per year)</Text>
          <TextInput value={annualCashflows} onChangeText={setAnnualCashflows} style={styles.input} placeholder="e.g. 500000, 650000, 700000" placeholderTextColor={palette.textDim} />
          <Pressable onPress={analyseInvestment} disabled={investmentBusy} style={[styles.secondaryButton, { marginTop: 12 }, investmentBusy && { opacity: 0.6 }]}>
            {investmentBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryButtonText}>CALCULATE NPV / IRR / PAYBACK</Text>}
          </Pressable>
          {investmentResult && <View style={{ marginTop: 12 }}>
            {metric('Net present value', money(investmentResult.npv, currency), true)}
            {metric('Internal rate of return', investmentResult.irr_percent == null ? 'No valid IRR found' : investmentResult.irr_percent.toFixed(2) + '%')}
            {metric('Payback period', investmentResult.payback_period_months == null ? 'Not recovered' : investmentResult.payback_period_months.toFixed(1) + ' months')}
            {metric('Total-horizon ROI', investmentResult.roi_percent.toFixed(2) + '%')}
            <Text style={styles.footnote}>Cash flows are user-entered annual net amounts. NPV is discounted at the rate you supplied. Non-conventional cash flows may produce no unique IRR.</Text>
          </View>}
        </View>

        <Text style={styles.section}>FARM RISK REGISTER</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Risk category</Text>
          <View style={styles.rowWrap}>
            {(['production','price','market_access','climate','financial','operational','policy','logistics','biosecurity','other'] as const).map(kind =>
              <Pressable key={kind} onPress={() => setRiskCategory(kind)} style={[styles.chip, riskCategory === kind && styles.chipActive]}>
                <Text style={[styles.chipText, riskCategory === kind && styles.chipTextActive]}>{kind.replace('_',' ').toUpperCase()}</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.label}>Describe the risk</Text>
          <TextInput value={riskName} onChangeText={setRiskName} style={styles.input} placeholder="e.g. Dry spell during flowering" placeholderTextColor={palette.textDim} />
          <Text style={styles.label}>Likelihood score (1-5)</Text>
          <TextInput value={riskLikelihood} onChangeText={setRiskLikelihood} keyboardType="number-pad" style={styles.input} />
          <Text style={styles.label}>Impact score (1-5)</Text>
          <TextInput value={riskImpact} onChangeText={setRiskImpact} keyboardType="number-pad" style={styles.input} />
          <Text style={styles.label}>Mitigation plan (optional)</Text>
          <TextInput value={riskMitigation} onChangeText={setRiskMitigation} style={[styles.input, { minHeight: 76, textAlignVertical: 'top' }]} multiline placeholder="Describe actions to reduce exposure" placeholderTextColor={palette.textDim} />
          <Pressable onPress={submitRisk} disabled={riskBusy} style={[styles.secondaryButton, { marginTop: 12 }, riskBusy && { opacity: 0.6 }]}>
            {riskBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryButtonText}>SAVE RISK ASSESSMENT</Text>}
          </Pressable>
          {riskResult && <View style={[styles.notice, { marginTop: 12 }]}>
            <Text style={styles.noticeTitle}>RISK SCORE: {riskResult.score}/25 · {String(riskResult.severity).toUpperCase()}</Text>
            <Text style={styles.noticeText}>Qualitative likelihood × impact score. It is not a statistically estimated probability.</Text>
          </View>}
        </View>

        <Text style={styles.section}>PRODUCTION COSTS</Text>
        <View style={styles.card}>
          {[
            ['Seed', seed, setSeed], ['Fertilizer & soil inputs', fertilizer, setFertilizer],
            ['Labour', labour, setLabour], ['Transport & logistics', transport, setTransport],
            ['Other fixed costs', fixed, setFixed]
          ].map(([label, value, setter]: any) => <View key={label}>
            <Text style={styles.label}>{label} ({currency})</Text>
            <TextInput value={value} onChangeText={setter} keyboardType="decimal-pad" style={styles.input} />
          </View>)}
        </View>

        <Pressable onPress={analyse} disabled={busy} style={[styles.button, busy && { opacity: 0.65 }]}>
          {busy ? <ActivityIndicator color="#07110c" /> : <Text style={styles.buttonText}>CALCULATE ENTERPRISE ECONOMICS →</Text>}
        </Pressable>

        {result && <View style={styles.results}>
          <Text style={styles.section}>YOUR ENTERPRISE ECONOMICS</Text>
          <View style={styles.resultHero}>
            <Text style={styles.resultEyebrow}>NET PROFIT / (LOSS)</Text>
            <Text style={[styles.profit, { color: result.net_profit >= 0 ? palette.neon : '#ff6b6b' }]}>{money(result.net_profit, currency)}</Text>
            <Text style={styles.resultHint}>Based on the exact inputs entered above</Text>
          </View>
          <View style={styles.grid}>
            {metric('Expected revenue', money(result.expected_revenue, currency))}
            {metric('Total production cost', money(result.total_cost, currency))}
            {metric('Gross margin', money(result.gross_margin, currency))}
            {metric('Return on investment', result.roi_percent == null ? '—' : result.roi_percent.toFixed(1) + '%')}
            {metric('Break-even harvest', result.break_even_yield.toLocaleString() + ' kg', true)}
            {metric('Break-even price', money(result.break_even_price, currency) + '/kg', true)}
            {metric('Revenue per hectare', money(result.revenue_per_hectare, currency))}
            {metric('Cost per hectare', money(result.cost_per_hectare, currency))}
          </View>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Decision checks</Text>
            <Text style={styles.noticeText}>• Expected harvest must exceed {result.break_even_yield.toLocaleString()} kg to cover modeled costs at your entered price.</Text>
            <Text style={styles.noticeText}>• Your selling price must exceed {money(result.break_even_price, currency)} per kg to break even at your entered harvest.</Text>
            <Text style={styles.noticeText}>• Taxes, depreciation, financing timing and working capital are excluded unless entered.</Text>
          </View>
          <Text style={styles.section}>COST BREAKDOWN</Text>
          {result.cost_breakdown.map((c: any, i: number) => <View key={i} style={styles.costRow}><Text style={styles.costName}>{c.item}</Text><Text style={styles.costValue}>{money(c.total, currency)}</Text></View>)}
          <Pressable onPress={runSensitivity} disabled={scenarioBusy} style={[styles.button, { marginTop: 18 }, scenarioBusy && { opacity: 0.65 }]}>
            {scenarioBusy ? <ActivityIndicator color="#07110c" /> : <Text style={styles.buttonText}>RUN DOWNSIDE / BASE / UPSIDE SCENARIOS</Text>}
          </Pressable>
          {scenarios.length > 0 && <View style={{ marginTop: 12 }}>
            <Text style={styles.section}>SENSITIVITY ANALYSIS</Text>
            {scenarios.map((s: any) => <View key={s.scenario} style={styles.metric}>
              <Text style={styles.metricLabel}>{s.scenario.toUpperCase()} CASE · PRICE {s.price_change_percent > 0 ? '+' : ''}{s.price_change_percent}% · YIELD {s.yield_change_percent > 0 ? '+' : ''}{s.yield_change_percent}% · COST {s.cost_change_percent > 0 ? '+' : ''}{s.cost_change_percent}%</Text>
              <Text style={[styles.metricValue, { color: s.net_profit >= 0 ? palette.neon : '#ff6b6b' }]}>{money(s.net_profit, currency)} net</Text>
            </View>)}
            <Text style={styles.footnote}>These are illustrative deterministic shocks, not probability-weighted forecasts. Replace them with locally justified assumptions.</Text>
          </View>}
          <Text style={styles.footnote}>Method: EconomicsID deterministic model. This is a planning calculation, not a guarantee or a substitute for local market validation.</Text>
          <Text style={styles.section}>RECENT SAVED ANALYSES</Text>
          {history.length === 0 ? <Text style={styles.footnote}>Your saved analyses will appear here after calculation.</Text> : history.map((item: any) =>
            <View key={item.id} style={styles.costRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.costName}>{item.title}</Text>
                <Text style={styles.footnote}>{new Date(item.created_at).toLocaleString()} · {item.status}</Text>
              </View>
              <Text style={styles.costValue}>{item.currency}</Text>
            </View>
          )}
        </View>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function makeStyles(p: any) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: p.obsidian },
    content: { padding: 20, paddingBottom: 56 },
    header: { paddingTop: 24, paddingBottom: 20 },
    kicker: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
    title: { color: p.text, fontSize: 32, fontWeight: '900', marginTop: 8 },
    subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 20, marginTop: 8 },
    notice: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 14, padding: 14, marginBottom: 18 },
    noticeTitle: { color: p.neon, fontWeight: '900', fontSize: 12, marginBottom: 6 },
    noticeText: { color: p.textMuted, fontSize: 12, lineHeight: 19, marginTop: 3 },
    section: { color: p.textMuted, fontSize: 10, letterSpacing: 1.6, fontWeight: '900', marginTop: 18, marginBottom: 10 },
    card: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 14 },
    label: { color: p.textMuted, fontSize: 11, fontWeight: '700', marginTop: 10, marginBottom: 6 },
    input: { backgroundColor: p.input || p.obsidian, color: p.text, borderColor: p.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15 },
    row: { flexDirection: 'row', gap: 8, marginTop: 10 },
    rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    chip: { borderWidth: 1, borderColor: p.border, borderRadius: 30, paddingHorizontal: 14, paddingVertical: 8 },
    chipActive: { borderColor: p.neon, backgroundColor: p.neon + '18' },
    chipText: { color: p.textMuted, fontSize: 10, fontWeight: '800' },
    chipTextActive: { color: p.neon },
    button: { backgroundColor: p.neon, borderRadius: 13, padding: 17, alignItems: 'center', marginTop: 8 },
    buttonText: { color: '#07110c', fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
    secondaryButton: { flex: 1, borderWidth: 1, borderColor: p.neon, borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center' },
    secondaryButtonText: { color: p.neon, fontSize: 10, fontWeight: '900', textAlign: 'center' },
    results: { marginTop: 8 },
    resultHero: { backgroundColor: p.surface, borderColor: p.neon, borderWidth: 1, borderRadius: 18, padding: 18 },
    resultEyebrow: { color: p.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: '900' },
    profit: { fontSize: 30, fontWeight: '900', marginTop: 8 },
    resultHint: { color: p.textDim, fontSize: 11, marginTop: 5 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    metric: { width: '48%', backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 13, padding: 12 },
    metricEmphasis: { borderColor: p.neon + '88' },
    metricLabel: { color: p.textMuted, fontSize: 10, fontWeight: '700' },
    metricValue: { color: p.text, fontSize: 14, fontWeight: '900', marginTop: 7 },
    costRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: p.border },
    costName: { color: p.textMuted, fontSize: 12 },
    costValue: { color: p.text, fontWeight: '800', fontSize: 12 },
    footnote: { color: p.textDim, fontSize: 10, lineHeight: 16, marginTop: 16 }
  });
}
