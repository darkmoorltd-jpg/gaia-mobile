import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('calibration CLI creates a model from independently labelled metadata', () => {
  const dir=mkdtempSync(join(tmpdir(),'gaia-echo-cal-'));
  try {
    const input=join(dir,'annotated.jsonl'), output=join(dir,'model.json');
    const rows=[
      ...Array.from({length:12},(_,i)=>({type:'metadata',rawEchoAlignmentScore:0.05+i*0.003,echoLabel:0})),
      ...Array.from({length:12},(_,i)=>({type:'metadata',rawEchoAlignmentScore:0.85+i*0.003,echoLabel:1})),
    ];
    writeFileSync(input,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const result=spawnSync(process.execPath,['scripts/calibrate-echo-probability.mjs',input,output],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const model=JSON.parse(readFileSync(output,'utf8'));
    assert.equal(model.sampleCount,24);
    assert.equal(model.positiveCount,12);
    assert.equal(model.negativeCount,12);
    assert.equal(model.method,'platt_logistic');
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('calibration CLI rejects datasets without both labelled classes', () => {
  const dir=mkdtempSync(join(tmpdir(),'gaia-echo-cal-'));
  try {
    const input=join(dir,'annotated.jsonl'), output=join(dir,'model.json');
    writeFileSync(input,Array.from({length:20},()=>JSON.stringify({type:'metadata',rawEchoAlignmentScore:0.1,echoLabel:0})).join('\n'));
    const result=spawnSync(process.execPath,['scripts/calibrate-echo-probability.mjs',input,output],{encoding:'utf8'});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Need at least 10 independent sessions per class/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
