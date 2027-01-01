import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { getFirstLevelDivisions, getSecondLevelDivisions, geographicFieldLevel } from '../../data/global_geography';
import { ALL_COUNTRIES } from '../../data/countries';

export type PhaseOneField = {
  key: string; label: string; type?: string; required?: boolean;
  options?: string[]; placeholder?: string; locked?: boolean;
};

type Props = {
  fields: PhaseOneField[];
  countryCode?: string;
  payload: Record<string, any>;
  setField: (key: string, value: any) => void;
  palette: any;
  editableForField?: (key: string) => boolean;
  fieldMeta?: (key: string) => { suffix?: string; instruction?: string };
};

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WEEKDAYS = ['S','M','T','W','T','F','S'];
const dateKey = (d: Date) => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');

export default function PhaseOneRegistrationFields({ fields, payload, setField, palette, editableForField, fieldMeta, countryCode = 'NG' }: Props) {
  const [picker, setPicker] = useState<{key:string;title:string;items:string[]}|null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear()-18, new Date().getMonth(), 1));
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [search, setSearch] = useState('');
  const [divisionBusy, setDivisionBusy] = useState(false);
  const [divisionNotice, setDivisionNotice] = useState('');
  const hasNigeriaLocationFields = fields.some(f => geographicFieldLevel(f.key) !== null) && fields.some(f => ['residential_address','address'].includes(f.key));
  const styles = {
    field:{marginBottom:10},
    label:{color:palette.text,fontSize:11,fontWeight:'800' as const,marginBottom:7},
    input:{backgroundColor:palette.surface,borderColor:palette.border,borderWidth:1,borderRadius:10,color:palette.text,padding:13,marginBottom:8,fontSize:13},
    options:{flexDirection:'row' as const,flexWrap:'wrap' as const,gap:7},
    option:{padding:9,borderWidth:1,borderColor:palette.border,borderRadius:8},
    optionOn:{borderColor:palette.neon,backgroundColor:'rgba(0,255,136,0.1)'},
    optionText:{color:palette.textMuted,fontSize:11},
    optionTextOn:{color:palette.neon,fontWeight:'900' as const},
    copy:{color:palette.textMuted,fontSize:11,lineHeight:17,marginTop:4,marginBottom:8},
    modal:{flex:1,backgroundColor:palette.obsidian,paddingTop:55,paddingHorizontal:18},
    modalHeader:{color:palette.text,fontSize:18,fontWeight:'900' as const,marginBottom:16},
    action:{padding:14,borderRadius:10,borderWidth:1,borderColor:palette.neon,alignItems:'center' as const,marginVertical:6},
  };
  const selectedDate = String(payload.date_of_birth || '');
  const parsedDate = /^\\d{4}-\\d{2}-\\d{2}$/.test(selectedDate) ? new Date(selectedDate+'T12:00:00') : null;
  const daysInMonth = new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0).getDate();
  const firstWeekday = new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1).getDay();
  const dateCells = [...Array(firstWeekday).fill(null),...Array.from({length:daysInMonth},(_,i)=>i+1)];
  const filteredItems = (picker?.items || []).filter(x=>x.toLowerCase().includes(search.toLowerCase()));

  const pickDate = (day:number) => {
    const chosen = new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),day);
    if (chosen > new Date()) return;
    setField('date_of_birth',dateKey(chosen));
    setCalendarOpen(false);
  };
  const useGps = async () => {
    setGpsBusy(true); setGpsMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Allow location access to use GPS. You can still enter your address manually.');
      const position = await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
      setField('residential_gps_lat',position.coords.latitude);
      setField('residential_gps_lng',position.coords.longitude);
      const places = await Location.reverseGeocodeAsync({latitude:position.coords.latitude,longitude:position.coords.longitude});
      const place:any = places?.[0] || {};
      const address = [place.name,place.street,place.district,place.city,place.region,place.postalCode].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ');
      if (address) setField('residential_address',address);
      const country = ALL_COUNTRIES.find(c=>c.code===countryCode.toUpperCase());
      const region = String(place.region || place.state || '').trim();
      const firstKey = fields.find(f=>geographicFieldLevel(f.key)===1)?.key;
      const secondKey = fields.find(f=>geographicFieldLevel(f.key)===2)?.key;
      let firstMatch = '';
      if (firstKey && region) {
        const divisions = await getFirstLevelDivisions(countryCode, country?.name || countryCode);
        firstMatch = divisions.items.find(x=>x.name.toLowerCase()===region.toLowerCase())?.name || '';
        if (firstMatch) {
          setField(firstKey,firstMatch);
          if (secondKey) {
            const candidates = [place.district,place.subregion,place.city,place.name].filter(Boolean).map(String);
            const second = await getSecondLevelDivisions(countryCode,country?.name||countryCode,firstMatch);
            const match = second.items.find(x=>candidates.some(v=>v.toLowerCase()===x.name.toLowerCase()));
            if (match) setField(secondKey,match.name);
          }
        }
      }
      const accuracy = position.coords.accuracy ? Math.round(position.coords.accuracy) : null;
      setGpsMessage((address?'Address captured from GPS. ':'')+(firstMatch?'Administrative area detected: '+firstMatch+'. ':'Administrative area could not be reliably identified; select it manually. ')+(accuracy?'GPS accuracy about '+accuracy+' m.':''));
    } catch (e:any) {
      setGpsMessage(e?.message || 'Could not read GPS location. Enter the address manually.');
    } finally { setGpsBusy(false); }
  };

  return <>
    {fields.map(field => {
      const value = payload[field.key] ?? '';
      const editable = field.locked === true ? false : (editableForField ? editableForField(field.key) : true);
      const meta = fieldMeta ? fieldMeta(field.key) : {};
      const suffix = meta.suffix ? ' · '+meta.suffix : '';
      const instruction = meta.instruction;
      if (field.type === 'select') return <View key={field.key} style={[styles.field,!editable&&{opacity:0.65}]}>
        <Text style={styles.label}>{field.label}{field.required?' *':''}{field.locked?' · LOCKED TO SIGNUP ACCOUNT':''}{suffix}</Text>
        <View style={styles.options}>{(field.options||[]).map(option=><Pressable key={option} disabled={!editable} onPress={()=>setField(field.key,option)} style={[styles.option,value===option&&styles.optionOn,!editable&&{opacity:0.7}]}><Text style={[styles.optionText,value===option&&styles.optionTextOn]}>{option}</Text></Pressable>)}</View>
        {instruction?<Text style={styles.copy}>{instruction}</Text>:null}
      </View>;
      if (field.type === 'boolean') return <Pressable key={field.key} disabled={!editable} onPress={()=>setField(field.key,!value)} style={[styles.field,!editable&&{opacity:0.65}]}><Text style={styles.label}>{field.label}{field.required?' *':''} · {value?'YES':'NO'}{suffix}</Text>{instruction?<Text style={styles.copy}>{instruction}</Text>:null}</Pressable>;

      const divisionLevel = geographicFieldLevel(field.key);
      const firstDivisionField = fields.find(f=>geographicFieldLevel(f.key)===1);
      const isDob = field.key === 'date_of_birth' || field.type === 'date';
      if (divisionLevel) return <View key={field.key} style={[styles.field,!editable&&{opacity:0.65}]}>
        <Text style={styles.label}>{field.label}{field.required?' *':''}{suffix}</Text>
        <Pressable disabled={!editable || (divisionLevel===2&&!payload[firstDivisionField?.key||'']) || divisionBusy} onPress={async()=>{
          setSearch('');setDivisionNotice('');
          const country = ALL_COUNTRIES.find(c=>c.code===countryCode.toUpperCase());
          setDivisionBusy(true);
          try {
            const result = divisionLevel===1
              ? await getFirstLevelDivisions(countryCode,country?.name||countryCode)
              : await getSecondLevelDivisions(countryCode,country?.name||countryCode,String(payload[firstDivisionField?.key||'']||''));
            if(result.items.length) setPicker({key:field.key,title:field.label,items:result.items.map(x=>x.name)});
            else setDivisionNotice('A verified dropdown dataset is not available for this location yet. Enter the '+field.label.toLowerCase()+' manually.');
          } finally { setDivisionBusy(false); }
        }} style={styles.input}>
          <Text style={{color:value?palette.text:palette.textDim,fontSize:13}}>{String(value|| (divisionLevel===2&&!payload[firstDivisionField?.key||'']?'Select '+(firstDivisionField?.label||'first region')+' first': 'Select '+field.label.toLowerCase()))}  ▾</Text>
        </Pressable>
        {divisionNotice?<Text style={styles.copy}>{divisionNotice}</Text>:null}
        {divisionNotice?<TextInput editable={editable} value={String(value)} onChangeText={next=>{setField(field.key,next);if(divisionLevel===1){const dependent=fields.find(f=>geographicFieldLevel(f.key)===2);if(dependent)setField(dependent.key,'');}}} placeholder={'Enter '+field.label.toLowerCase()} placeholderTextColor={palette.textDim} style={styles.input}/>:null}
        {instruction?<Text style={styles.copy}>{instruction}</Text>:null}
      </View>;
      if (isDob) return <View key={field.key} style={[styles.field,!editable&&{opacity:0.65}]}>
        <Text style={styles.label}>{field.label}{field.required?' *':''}{suffix}</Text>
        <Pressable disabled={!editable} onPress={()=>{const d=parsedDate&&!Number.isNaN(parsedDate.getTime())?parsedDate:new Date(new Date().getFullYear()-18,new Date().getMonth(),1);setCalendarMonth(new Date(d.getFullYear(),d.getMonth(),1));setCalendarOpen(true);}} style={styles.input}>
          <Text style={{color:value?palette.text:palette.textDim,fontSize:13}}>{String(value||'Select date of birth')}  ▦</Text>
        </Pressable>
        {instruction?<Text style={styles.copy}>{instruction}</Text>:null}
      </View>;
      return <View key={field.key} style={[styles.field,!editable&&{opacity:0.65}]}>
        <Text style={styles.label}>{field.label}{field.required?' *':''}{suffix}</Text>
        <TextInput editable={editable} value={String(value)} onChangeText={next=>setField(field.key,next)} placeholder={field.placeholder||field.label} placeholderTextColor={palette.textDim} keyboardType={field.type==='number'?'numeric':field.type==='email'?'email-address':field.type==='phone'?'phone-pad':'default'} autoCapitalize={field.type==='email'?'none':'sentences'} multiline={field.type==='textarea'} style={[styles.input,field.type==='textarea'&&{minHeight:90,textAlignVertical:'top'},!editable&&{opacity:0.7}]} />
        {instruction?<Text style={styles.copy}>{instruction}</Text>:null}
      </View>;
    })}
    {hasNigeriaLocationFields ? <View style={{marginTop:4,marginBottom:12}}>
      <Pressable disabled={gpsBusy || (editableForField && (!editableForField('state')||!editableForField('lga')||!editableForField('residential_address')))} onPress={useGps} style={[styles.action,{backgroundColor:palette.surface}]}>
        {gpsBusy?<ActivityIndicator color={palette.neon}/>:<Text style={{color:palette.neon,fontWeight:'900',fontSize:11}}>◎ USE GPS TO FILL MY LOCATION</Text>}
      </Pressable>
      <Text style={styles.copy}>GPS requires your permission. It suggests your address and available administrative divisions for the selected country. Verify every result; enter missing divisions manually. GPS does not prove permanent residence. GPS does not determine your permanent residence or replace your confirmation.</Text>
      {gpsMessage?<Text style={styles.copy}>{gpsMessage}</Text>:null}
    </View>:null}
    <Modal visible={!!picker} animationType="slide" onRequestClose={()=>setPicker(null)}>
      <View style={styles.modal}><Text style={styles.modalHeader}>Select {picker?.title}</Text>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search..." placeholderTextColor={palette.textDim} style={styles.input}/>
        <ScrollView keyboardShouldPersistTaps="handled">{filteredItems.map(item=><Pressable key={item} onPress={()=>{if(picker&&geographicFieldLevel(picker.key)===1){const second=fields.find(f=>geographicFieldLevel(f.key)===2);if(second&&payload[picker.key]!==item)setField(second.key,'');}if(picker)setField(picker.key,item);setPicker(null);}} style={{paddingVertical:15,borderBottomWidth:1,borderBottomColor:palette.border}}><Text style={{color:palette.text,fontSize:14}}>{item}</Text></Pressable>)}</ScrollView>
        <Pressable onPress={()=>setPicker(null)} style={styles.action}><Text style={{color:palette.neon,fontWeight:'900'}}>CANCEL</Text></Pressable>
      </View>
    </Modal>
    <Modal visible={calendarOpen} animationType="slide" onRequestClose={()=>setCalendarOpen(false)}>
      <View style={styles.modal}><Text style={styles.modalHeader}>Date of birth</Text>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:18}}>
          <Pressable onPress={()=>setCalendarMonth(d=>new Date(d.getFullYear(),d.getMonth()-1,1))} style={styles.action}><Text style={{color:palette.neon}}>‹</Text></Pressable>
          <Text style={{color:palette.text,fontWeight:'900',fontSize:16}}>{MONTHS[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}</Text>
          <Pressable onPress={()=>setCalendarMonth(d=>new Date(d.getFullYear(),d.getMonth()+1,1))} disabled={calendarMonth.getFullYear()===new Date().getFullYear()&&calendarMonth.getMonth()===new Date().getMonth()} style={styles.action}><Text style={{color:palette.neon}}>›</Text></Pressable>
        </View>
        <View style={{flexDirection:'row',flexWrap:'wrap'}}>{WEEKDAYS.map(day=><View key={day} style={{width:'14.285%',alignItems:'center',paddingVertical:8}}><Text style={{color:palette.textMuted,fontWeight:'800'}}>{day}</Text></View>)}
          {dateCells.map((day,index)=><View key={index} style={{width:'14.285%',padding:3}}>{day?<Pressable disabled={new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),day)>new Date()} onPress={()=>pickDate(day)} style={{paddingVertical:12,alignItems:'center',borderRadius:8,backgroundColor:selectedDate===dateKey(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),day))?palette.neon:'transparent'}}><Text style={{color:selectedDate===dateKey(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),day))?'#001b10':palette.text}}>{day}</Text></Pressable>:null}</View>)}
        </View>
        <Pressable onPress={()=>setCalendarOpen(false)} style={styles.action}><Text style={{color:palette.neon,fontWeight:'900'}}>CLOSE</Text></Pressable>
      </View>
    </Modal>
  </>;
}
