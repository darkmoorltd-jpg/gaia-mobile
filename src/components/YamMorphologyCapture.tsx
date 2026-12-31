import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme';

type Field = { key: string; label: string; options?: string[]; numeric?: boolean };
type Organ = { id: string; label: string; fields: Field[]; caution: string };

const CHOICES = {
  leaf: [
    ['leaf_arrangement','Leaf arrangement',['alternate','opposite','whorled','mixed_on_same_vine','not_observed']],
    ['leaf_type','Leaf type',['simple','compound','lobed','other','uncertain']],
    ['leaf_shape','Leaf shape',['cordate','sagittate','hastate','oval','other','uncertain']],
    ['leaf_lobing','Leaf lobing',['none','shallow','moderate','deep','not_applicable','uncertain']],
    ['leaf_apex','Leaf apex',['acute','acuminate','obtuse','other','uncertain']],
    ['leaf_base','Leaf base',['cordate','sagittate','hastate','other','uncertain']],
    ['leaf_upper_colour','Upper surface colour',null],['leaf_lower_colour','Lower surface colour',null],
    ['leaf_vein_colour','Vein colour/pattern',null],
    ['leaf_hairiness','Leaf hairiness',['absent','sparse','moderate','dense','not_observed']],
    ['leaf_texture','Leaf texture',['soft','intermediate','leathery','not_observed']],
    ['petiole_length_cm','Petiole length (cm)',null,true],['petiole_colour','Petiole colour',null],
    ['petiole_wings','Petiole wings',['absent','present','uncertain']],
  ],
  vine_stem: [
    ['twining_direction','Twining direction',['clockwise','counterclockwise','not_twining','uncertain']],
    ['stem_cross_section','Stem cross-section',['round','square','quadrangular','octagonal','winged','other','not_observed']],
    ['stem_wings','Stem wings',['absent','present','uncertain']],
    ['stem_wing_position','Wing position',['base','above_base','throughout','not_applicable']],
    ['stem_ridges','Stem ridges',['absent','present','uncertain']],['stem_spines','Stem spines',['absent','present','uncertain']],
    ['stem_spine_location','Spine location',['base','above_base','both','not_applicable']],
    ['stem_hairiness','Stem hairiness',['absent','sparse','moderate','dense','not_observed']],
    ['stem_waxiness','Stem waxiness',['absent','present','uncertain']],['stem_colour','Stem colour (young/mature)',null],
    ['stem_diameter_cm','Stem diameter (cm)',null,true],['internode_length_cm','Internode length (cm)',null,true],
    ['stem_branching','Branching',['none','few','many','not_observed']],
  ],
  tuber: [
    ['tuber_count_per_hill','Tuber count per hill',null,true],
    ['tuber_shape','Tuber shape',['round','oval','oval_oblong','elongated','flattened','irregular','branched','other']],
    ['tuber_relationship','Tuber arrangement',['free','clustered','fused','not_observed']],
    ['tuber_skin_colour','Skin colour (head/midsection)',null],
    ['tuber_skin_texture','Skin texture',['smooth','rough','wrinkled','cracked','prickly','mixed']],
    ['tuber_roots','Roots on tuber',['absent','few','moderate','many']],
    ['tuber_root_position','Root position',['lower','middle','upper','entire_surface','not_observed']],
    ['tuber_skin_thickness','Skin thickness',['thin','intermediate','thick','not_measured']],
    ['corm_presence','Corm presence',['absent','present','uncertain']],
    ['corm_separability','Corm separability',['separable','not_separable','not_observed']],
  ],
  tuber_flesh: [
    ['flesh_colour_head','Flesh colour at head',['white','cream','yellow','purple','mixed','other','not_observed']],
    ['flesh_colour_centre','Flesh colour at centre',['white','cream','yellow','purple','mixed','other','not_observed']],
    ['flesh_colour_base','Flesh colour at base',['white','cream','yellow','purple','mixed','other','not_observed']],
    ['flesh_uniformity','Flesh colour uniformity',['uniform','non_uniform','not_observed']],
    ['flesh_texture','Raw flesh texture',null],
    ['oxidation_after_cut','Colour change after cutting',['none','slight','moderate','strong','not_recorded']],
    ['oxidation_time_minutes','Minutes after cutting',null,true],
    ['gum_release','Gum release',['none','low','moderate','high','not_recorded']],
  ],
  aerial_bulbil: [
    ['bulbil_presence','Bulbil present',['absent','present','not_observed']],
    ['bulbil_position','Bulbil position',['leaf_axil','other','not_observed']],
    ['bulbil_number','Bulbil count',null,true],
    ['bulbil_shape','Bulbil shape',['round','oval','irregular','other','not_observed']],
    ['bulbil_size_mm','Bulbil size (mm)',null,true],
    ['bulbil_surface','Bulbil surface',['smooth','rough','other','not_observed']],
  ],
  root_system: [
    ['root_type','Root type',['fibrous','anchor','tuber_surface','basal','mixed','uncertain']],
    ['root_spininess','Root spines',['absent','few','many','not_observed']],
    ['root_distribution','Root distribution',['localized','spread','not_observed']],
    ['root_condition','Visible root condition',['intact','damaged','discoloured','rotted','not_assessed']],
  ],
} as const;

const ORGANS: Organ[] = [
  { id:'leaf', label:'Leaf and petiole', fields:CHOICES.leaf as unknown as Field[], caution:'Leaf shape and colour alone do not establish species. Observe more than one mature leaf and node.' },
  { id:'vine_stem', label:'Vine, stem and climbing habit', fields:CHOICES.vine_stem as unknown as Field[], caution:'Record the viewing convention for twining direction. Do not infer taxon from one stem trait.' },
  { id:'tuber', label:'Underground tuber and corm', fields:CHOICES.tuber as unknown as Field[], caution:'Only record tuber traits at harvest or an approved sampling event. Do not excavate a standing plant solely for identification.' },
  { id:'tuber_flesh', label:'Tuber cut surface and flesh', fields:CHOICES.tuber_flesh as unknown as Field[], caution:'Record only at harvest/approved sampling. Never taste unknown yam sap; follow field-safety procedures.' },
  { id:'aerial_bulbil', label:'Aerial tubers / bulbils', fields:CHOICES.aerial_bulbil as unknown as Field[], caution:'Not seeing bulbils in one image or season does not establish absence.' },
  { id:'root_system', label:'Roots and basal attachment', fields:CHOICES.root_system as unknown as Field[], caution:'Root damage/rot is a condition observation, not a species trait.' },
];

const STAGES = [
  ['emergence','Emergence / early vine establishment'],
  ['vegetative','Active vine and leaf development'],
  ['tuber_bulking','Tuber bulking'],
  ['senescence_harvest','Senescence / harvest'],
];

type Observation = { id:string; plantId:string; organ:string; traits:Record<string,string>; createdAt:string };
type Draft = { schemaVersion:'1.0.0'; farmerDeclaredSpecies:string; cultivarOrLandrace:string; farmRegion:string; observationDate:string; plantingDate:string; growthStage:string; observerRole:string; scaleReference:string; observations:Observation[]; updatedAt:string };

export default function YamMorphologyCapture({ userId, declaredSpecies }: { userId:string; declaredSpecies:string }) {
  const { palette } = useTheme();
  const [draft,setDraft] = useState<Draft | null>(null);
  const [organId,setOrganId] = useState('leaf');
  const [plantId,setPlantId] = useState('plant-01');
  const [traits,setTraits] = useState<Record<string,string>>({});
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState('');
  const storageKey = useMemo(()=> 'gaia.yam.morphology.draft.v1.'+userId,[userId]);
  const organ = ORGANS.find(o=>o.id===organId)!;

  useEffect(()=>{
    let alive=true;
    AsyncStorage.getItem(storageKey).then(raw=>{
      if(!alive) return;
      if(raw) setDraft(JSON.parse(raw) as Draft);
      else setDraft({schemaVersion:'1.0.0',farmerDeclaredSpecies:declaredSpecies,cultivarOrLandrace:'',farmRegion:'',observationDate:new Date().toISOString().slice(0,10),plantingDate:'',growthStage:'vegetative',observerRole:'farmer',scaleReference:'',observations:[],updatedAt:new Date().toISOString()});
    }).catch(()=>setMessage('Could not load the local draft on this device.'));
    return ()=>{alive=false;};
  },[storageKey,declaredSpecies]);

  useEffect(()=>{
    // Keep the farmer's selected species declaration aligned with the field record.
    // "unknown" is only the form's initial placeholder and must not overwrite a saved declaration.
    if(!draft || !declaredSpecies || declaredSpecies === 'unknown' || draft.farmerDeclaredSpecies === declaredSpecies) return;
    const next={...draft,farmerDeclaredSpecies:declaredSpecies,updatedAt:new Date().toISOString()};
    setDraft(next);
    AsyncStorage.setItem(storageKey,JSON.stringify(next)).catch(()=>setMessage('Species selection changed, but the local draft could not be updated. Save the field record again.'));
  },[declaredSpecies,draft?.farmerDeclaredSpecies,storageKey]);

  const save = async (next:Draft) => {
    setSaving(true); setMessage('');
    try { const value={...next,updatedAt:new Date().toISOString()}; await AsyncStorage.setItem(storageKey,JSON.stringify(value)); setDraft(value); setMessage('Saved on this device. Not uploaded to GAIA.'); }
    catch { setMessage('Save failed. Check available device storage.'); }
    finally { setSaving(false); }
  };
  const update = (key:keyof Draft,value:string) => { if(draft) setDraft({...draft,[key]:value}); };
  const addObservation = async () => {
    if(!draft || !plantId.trim()) { setMessage('Enter a plant / hill identifier first.'); return; }
    const clean=Object.fromEntries(Object.entries(traits).filter(([,v])=>v.trim().length>0));
    if(!Object.keys(clean).length) { setMessage('Record at least one observed trait, or explicitly choose not observed / uncertain.'); return; }
    await save({...draft,observations:[...draft.observations,{id:'obs-'+Date.now(),plantId:plantId.trim(),organ:organId,traits:clean,createdAt:new Date().toISOString()}]});
    setTraits({});
  };
  const input=(label:string,value:string,onChange:(v:string)=>void,placeholder='')=> <TextInput value={value} onChangeText={onChange} placeholder={placeholder||label} placeholderTextColor="#94a3b8" style={{color:palette.text,borderWidth:1,borderColor:palette.border,borderRadius:9,padding:10,marginTop:6,fontSize:12}} />;
  if(!draft) return <View style={{padding:14}}><ActivityIndicator color={palette.neon}/></View>;
  return <View style={{marginTop:16,padding:14,borderRadius:14,borderWidth:1,borderColor:palette.border,backgroundColor:palette.surface}}>
    <Text style={{color:palette.neon,fontSize:12,fontWeight:'900'}}>YAM FIELD MORPHOLOGY · MZ-19.5</Text>
    <Text style={{color:palette.text,fontSize:11,marginTop:5}}>Structured field notes for separate plants / hills. This does not identify species or diagnose disease.</Text>
    <Text style={{color:palette.warning,fontSize:10,marginTop:8}}>LOCAL DRAFT ONLY · Stored in app device storage (not encrypted by this feature); not sent to GAIA or attached to diagnostic images.</Text>
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:14}}>FARMER-DECLARED SPECIES (not image-verified)</Text>
    {input('Declared species',draft.farmerDeclaredSpecies,v=>update('farmerDeclaredSpecies',v))}
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>CULTIVAR / LANDRACE</Text>
    {input('Cultivar or landrace',draft.cultivarOrLandrace,v=>update('cultivarOrLandrace',v),'Unknown / local name')}
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>FARM REGION / COMMUNITY (optional)</Text>
    {input('Farm region',draft.farmRegion,v=>update('farmRegion',v))}
    <View style={{flexDirection:'row',gap:8}}>
      <View style={{flex:1}}><Text style={{color:palette.text,fontSize:10,marginTop:10}}>OBSERVATION DATE</Text>{input('YYYY-MM-DD',draft.observationDate,v=>update('observationDate',v))}</View>
      <View style={{flex:1}}><Text style={{color:palette.text,fontSize:10,marginTop:10}}>PLANTING DATE</Text>{input('YYYY-MM-DD / unknown',draft.plantingDate,v=>update('plantingDate',v))}</View>
    </View>
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>GROWTH STAGE</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:7}}>{STAGES.map(([id,label])=><Pressable key={id} onPress={()=>update('growthStage',id)} style={{padding:8,borderRadius:8,backgroundColor:draft.growthStage===id?palette.neon:palette.abyss,borderWidth:1,borderColor:palette.border}}><Text style={{fontSize:10,color:draft.growthStage===id?palette.obsidian:palette.text}}>{label}</Text></Pressable>)}</View>
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>OBSERVER ROLE</Text>
    <View style={{flexDirection:'row',gap:6,marginTop:6}}>{['farmer','extension_agent','researcher','other'].map(v=><Pressable key={v} onPress={()=>update('observerRole',v)} style={{padding:8,borderRadius:8,backgroundColor:draft.observerRole===v?palette.neon:palette.abyss}}><Text style={{fontSize:10,color:draft.observerRole===v?palette.obsidian:palette.text}}>{v.replace('_',' ')}</Text></Pressable>)}</View>
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>PLANT / HILL ID</Text>
    {input('Plant or hill identifier',plantId,setPlantId,'e.g. HILL-01')}
    <Text style={{color:palette.text,fontSize:10,fontWeight:'800',marginTop:10}}>SCALE REFERENCE</Text>
    {input('Scale reference',draft.scaleReference,v=>update('scaleReference',v),'e.g. ruler, 10 cm card, none')}
    <Text style={{color:palette.text,fontSize:11,fontWeight:'900',marginTop:16}}>SELECT ORGAN TO OBSERVE</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:7}}>{ORGANS.map(o=><Pressable key={o.id} onPress={()=>{setOrganId(o.id);setTraits({});}} style={{padding:8,borderRadius:8,backgroundColor:organId===o.id?palette.neon:palette.abyss,borderWidth:1,borderColor:palette.border}}><Text style={{fontSize:10,color:organId===o.id?palette.obsidian:palette.text}}>{o.label}</Text></Pressable>)}</View>
    <Text style={{color:palette.text,fontSize:11,fontWeight:'900',marginTop:12}}>{organ.label.toUpperCase()}</Text>
    <Text style={{color:palette.warning,fontSize:10,marginTop:4}}>{organ.caution}</Text>
    {organ.fields.map(field=><View key={field.key} style={{marginTop:10}}>
      <Text style={{color:palette.text,fontSize:10,fontWeight:'700'}}>{field.label}</Text>
      {field.options ? <View style={{flexDirection:'row',flexWrap:'wrap',gap:5,marginTop:6}}>{field.options.map(option=><Pressable key={option} onPress={()=>setTraits(old=>({...old,[field.key]:option}))} style={{padding:7,borderRadius:7,backgroundColor:traits[field.key]===option?palette.neon:palette.abyss,borderWidth:1,borderColor:palette.border}}><Text style={{fontSize:9,color:traits[field.key]===option?palette.obsidian:palette.text}}>{option.replace(/_/g,' ')}</Text></Pressable>)}</View> : input(field.label,traits[field.key]||'',v=>setTraits(old=>({...old,[field.key]:v})),field.numeric?'e.g. 12.5':'Describe observed trait')}
    </View>)}
    <Pressable onPress={addObservation} disabled={saving} style={{marginTop:14,padding:13,borderRadius:10,backgroundColor:palette.neon,alignItems:'center'}}><Text style={{color:palette.obsidian,fontWeight:'900',fontSize:11}}>SAVE THIS ORGAN OBSERVATION</Text></Pressable>
    <Pressable onPress={()=>setPlantId('plant-'+String(draft.observations.reduce((n,o)=>n+(o.plantId.startsWith('plant-')?1:0),1)+1).padStart(2,'0'))} style={{marginTop:8,padding:10,borderRadius:9,borderWidth:1,borderColor:palette.border,alignItems:'center'}}><Text style={{color:palette.text,fontSize:10}}>START ANOTHER PLANT / HILL RECORD</Text></Pressable>
    <Text style={{color:palette.text,fontSize:10,fontWeight:'900',marginTop:14}}>SAVED OBSERVATIONS · {draft.observations.length}</Text>
    {draft.observations.map(o=><View key={o.id} style={{padding:9,marginTop:6,borderRadius:8,backgroundColor:palette.abyss}}><Text style={{color:palette.neon,fontSize:10,fontWeight:'800'}}>{o.plantId} · {ORGANS.find(x=>x.id===o.organ)?.label}</Text><Text style={{color:palette.text,fontSize:9,marginTop:3}}>{Object.entries(o.traits).map(([k,v])=>k.replace(/_/g,' ')+': '+v).join(' · ')}</Text></View>)}
    <Pressable onPress={()=>save(draft)} disabled={saving} style={{marginTop:12,padding:11,borderRadius:9,borderWidth:1,borderColor:palette.neon,alignItems:'center'}}><Text style={{color:palette.neon,fontSize:10,fontWeight:'900'}}>SAVE FIELD RECORD</Text></Pressable>
    {message?<Text style={{color:palette.text,fontSize:10,marginTop:8}}>{message}</Text>:null}
  </View>;
}
