#!/usr/bin/env node
import fs from 'node:fs';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/calibrate-echo-probability.mjs <annotated.jsonl> <calibration.json>');
  process.exit(2);
}
const lines=fs.readFileSync(inputPath,'utf8').split(/\r?\n/).filter(Boolean);
const records=[];
for(let i=0;i<lines.length;i++){
  let row;
  try{row=JSON.parse(lines[i]);}catch{throw new Error(`Invalid JSON on line ${i+1}`);}
  if(row.type!=='metadata')continue;
  if(row.echoLabel!==0&&row.echoLabel!==1)throw new Error(`Metadata line ${i+1} needs independently assigned echoLabel 0 or 1`);
  if(!Number.isFinite(row.rawEchoAlignmentScore)||row.rawEchoAlignmentScore<0||row.rawEchoAlignmentScore>1)throw new Error(`Metadata line ${i+1} needs rawEchoAlignmentScore within 0..1`);
  records.push({score:row.rawEchoAlignmentScore,label:row.echoLabel});
}
const positive=records.filter(r=>r.label===1).length;
const negative=records.filter(r=>r.label===0).length;
if(positive<10||negative<10)throw new Error(`Need at least 10 independent sessions per class; got positive=${positive}, negative=${negative}`);
let intercept=0,slope=1;
const sigmoid=x=>1/(1+Math.exp(-Math.max(-30,Math.min(30,x))));
for(let iteration=0;iteration<4000;iteration++){
  let gi=0,gs=0;
  for(const r of records){const error=sigmoid(intercept+slope*r.score)-r.label;gi+=error;gs+=error*r.score;}
  const rate=0.03/records.length;
  intercept-=rate*gi;slope-=rate*gs;
}
const model={version:1,method:'platt_logistic',intercept,slope,sampleCount:records.length,positiveCount:positive,negativeCount:negative};
fs.writeFileSync(outputPath,JSON.stringify(model,null,2)+'\n');
console.log(JSON.stringify({outputPath,...model}));
