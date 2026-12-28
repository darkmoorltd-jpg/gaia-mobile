#!/usr/bin/env node
import fs from 'node:fs';

const [inputPath,modelPath]=process.argv.slice(2);
if(!inputPath||!modelPath){
  console.error('Usage: node scripts/evaluate-echo-calibration.mjs <held-out.jsonl> <calibration.json>');
  process.exit(2);
}
const model=JSON.parse(fs.readFileSync(modelPath,'utf8'));
if(model.version!==1||model.method!=='platt_logistic'||!Number.isFinite(model.intercept)||!Number.isFinite(model.slope))throw new Error('Unsupported calibration model');
const records=[];
for(const [index,line] of fs.readFileSync(inputPath,'utf8').split(/\r?\n/).filter(Boolean).entries()){
  const row=JSON.parse(line);
  if(row.type!=='metadata')continue;
  if(row.echoLabel!==0&&row.echoLabel!==1)throw new Error(`Held-out metadata line ${index+1} requires independent echoLabel 0 or 1`);
  if(!Number.isFinite(row.rawEchoAlignmentScore)||row.rawEchoAlignmentScore<0||row.rawEchoAlignmentScore>1)throw new Error(`Invalid raw score on line ${index+1}`);
  const z=Math.max(-30,Math.min(30,model.intercept+model.slope*row.rawEchoAlignmentScore));
  records.push({label:row.echoLabel,probability:1/(1+Math.exp(-z))});
}
if(records.length<20)throw new Error('Need at least 20 held-out labelled sessions');
let tp=0,tn=0,fp=0,fn=0,brier=0;
const bins=Array.from({length:10},()=>({count:0,predicted:0,observed:0}));
for(const r of records){
  const predicted=r.probability>=0.5?1:0;
  if(predicted&&r.label)tp++;else if(predicted&&!r.label)fp++;else if(!predicted&&r.label)fn++;else tn++;
  brier+=(r.probability-r.label)**2;
  const bin=Math.min(9,Math.floor(r.probability*10));
  bins[bin].count++;bins[bin].predicted+=r.probability;bins[bin].observed+=r.label;
}
const reliability=bins.map((b,index)=>({bin:index,lower:index/10,upper:(index+1)/10,count:b.count,meanPredicted:b.count?b.predicted/b.count:null,observedRate:b.count?b.observed/b.count:null}));
console.log(JSON.stringify({sampleCount:records.length,brierScore:brier/records.length,threshold:0.5,confusion:{tp,tn,fp,fn},far:fp/Math.max(1,fp+tn),frr:fn/Math.max(1,fn+tp),reliability},null,2));
