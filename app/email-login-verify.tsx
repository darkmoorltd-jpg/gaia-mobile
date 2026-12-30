import React,{useState} from 'react';
import {ActivityIndicator,KeyboardAvoidingView,Platform,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {useTheme} from '../src/theme';
import {supabase} from '../src/api/supabase';
import {useAuth} from '../src/store/auth';

export default function EmailLoginVerify(){
 const router=useRouter();const params=useLocalSearchParams<{email?:string}>();const email=String(params.email||'').trim().toLowerCase();
 const {palette}=useTheme();const [code,setCode]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const styles=StyleSheet.create({root:{flex:1,backgroundColor:palette.obsidian,justifyContent:'center',padding:24},card:{backgroundColor:palette.surface,borderColor:palette.border,borderWidth:1,borderRadius:18,padding:22},title:{color:palette.text,fontSize:25,fontWeight:'900'},copy:{color:palette.textMuted,lineHeight:20,marginTop:12,marginBottom:20},input:{backgroundColor:palette.surfaceHi,borderColor:palette.border,borderWidth:1,borderRadius:12,padding:15,color:palette.text,fontSize:22,textAlign:'center',letterSpacing:8},button:{backgroundColor:palette.neon,borderRadius:12,padding:16,alignItems:'center',marginTop:16},buttonText:{color:palette.obsidian,fontWeight:'900'},error:{color:palette.danger,marginTop:12}});
 const verify=async()=>{setBusy(true);setError('');const token=code.replace(/\D/g,'').slice(0,8);const {data,error:e}=await supabase.auth.verifyOtp({email,token,type:'email'});if(e||!data.session||!data.user){setError(e?.message||'Verification failed.');setBusy(false);return;}useAuth.getState().setAuth(data.user,data.session);await useAuth.getState().setLoginContext('user');await useAuth.getState().refreshRole();router.replace(data.user.app_metadata?.must_change_password===true?('/first-login-password' as any):('/(tabs)' as any));setBusy(false);};
 return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS==='ios'?'padding':undefined}><View style={styles.card}><Text style={styles.title}>Verify your email</Text><Text style={styles.copy}>Enter the GAIA verification code sent to {email}. This confirms control of the email address before you access the account.</Text><TextInput value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={8} style={styles.input} placeholder="••••••" placeholderTextColor={palette.textDim}/>{error?<Text style={styles.error}>{error}</Text>:null}<Pressable disabled={busy||code.replace(/\D/g,'').length<4} onPress={verify} style={styles.button}>{busy?<ActivityIndicator color={palette.obsidian}/>:<Text style={styles.buttonText}>VERIFY & CONTINUE</Text>}</Pressable></View></KeyboardAvoidingView>;
}
