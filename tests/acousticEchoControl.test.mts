import assert from 'node:assert/strict';
import test from 'node:test';
import {estimateClockDrift,ClockDriftController,resampleWithRatio,AdaptiveNlmsEchoCanceller} from '../src/utils/acousticEchoControl.ts';
test('measures asynchronous clock drift in ppm',()=>{const m=estimateClockDrift(0,480480,48000,0,480000,48000,10);assert.ok(Math.abs(m.driftPpm-100)<0.01);});
test('rejects invalid clock intervals',()=>assert.throws(()=>estimateClockDrift(0,0,48000,0,48000,48000,1)));
test('drift controller clamps and slews',()=>{const c=new ClockDriftController(300,20);const a=c.update(900);assert.equal(a.clamped,true);assert.ok(Math.abs(a.driftPpm-20)<0.01);});
test('fractional resampler carries phase',()=>{const a=resampleWithRatio(Float32Array.from({length:100},(_,i)=>i),1.0001);assert.ok(a.samples.length>0);assert.ok(a.phase>=0&&a.phase<1);});
test('NLMS converges on delayed scaled echo',()=>{const n=12000,ref=Float32Array.from({length:n},(_,i)=>0.4*Math.sin(i*0.071)+0.2*Math.sin(i*0.193)),mic=new Float32Array(n);for(let i=2;i<n;i++)mic[i]=0.55*ref[i-2];const aec=new AdaptiveNlmsEchoCanceller(64,0.35);let first=0,last=0;for(let s=0;s<n;s+=160){const out=aec.process(ref.slice(s,s+160),mic.slice(s,s+160)).output;const e=out.reduce((a,v)=>a+v*v,0);if(s===0)first=e;if(s>=n-160)last=e;}assert.ok(last<first*0.35,`last=${last} first=${first}`);assert.ok(aec.coefficientEnergy<100);});
test('double-talk freezes adaptation and preserves near-end residual',()=>{const n=512,ref=Float32Array.from({length:n},(_,i)=>0.3*Math.sin(i*0.08)),speech=Float32Array.from({length:n},(_,i)=>0.7*Math.sin(i*0.31)),mic=Float32Array.from({length:n},(_,i)=>0.4*ref[i]+speech[i]),aec=new AdaptiveNlmsEchoCanceller(64);const before=aec.coefficientEnergy,r=aec.process(ref,mic);assert.equal(r.doubleTalk,true);assert.equal(r.adaptationFrozen,true);assert.ok(r.output.some(v=>Math.abs(v)>0.1));assert.equal(aec.coefficientEnergy,before);});
test('AEC rejects mismatched frames',()=>assert.throws(()=>new AdaptiveNlmsEchoCanceller().process(new Float32Array(4),new Float32Array(3))));

import {estimateNativeClockDrift} from '../src/utils/acousticEchoControl.ts';
test('native hardware snapshots estimate relative clock drift',()=>{
 const previous={captureValid:true,renderValid:true,captureFramePosition:0,renderFramePosition:0,captureTimeSeconds:10,renderTimeSeconds:10,captureSampleRate:48000,renderSampleRate:48000};
 const current={...previous,captureFramePosition:480480,renderFramePosition:480000,captureTimeSeconds:20,renderTimeSeconds:20};
 const result=estimateNativeClockDrift(previous,current);
 assert.ok(Math.abs(result.driftPpm-100)<0.01);
});
test('native clock drift rejects invalid timestamps',()=>{
 const snapshot={captureValid:false,renderValid:true,captureFramePosition:0,renderFramePosition:0,captureTimeSeconds:1,renderTimeSeconds:1,captureSampleRate:48000,renderSampleRate:48000};
 assert.throws(()=>estimateNativeClockDrift(snapshot,{...snapshot,captureValid:true,captureTimeSeconds:2,renderTimeSeconds:2,captureFramePosition:48000,renderFramePosition:48000}));
});

test('NLMS remains causal when a PCM frame exceeds the filter history',()=>{
 const n=4096,ref=Float32Array.from({length:n},(_,i)=>0.35*Math.sin(i*0.071)+0.17*Math.sin(i*0.193)),mic=new Float32Array(n);
 for(let i=3;i<n;i++)mic[i]=0.62*ref[i-3];
 const aec=new AdaptiveNlmsEchoCanceller(64,0.3);
 const result=aec.process(ref,mic);
 const tail=result.output.slice(2048);
 const inputTail=mic.slice(2048);
 const residual=tail.reduce((s,v)=>s+v*v,0);
 const baseline=inputTail.reduce((s,v)=>s+v*v,0);
 assert.ok(residual<baseline*0.25, `residual=${residual} baseline=${baseline}`);
});
test('NLMS reset clears learned filter state',()=>{
 const ref=Float32Array.from({length:2048},(_,i)=>0.4*Math.sin(i*0.07));
 const mic=Float32Array.from({length:2048},(_,i)=>0.5*Math.sin((i-2)*0.07));
 const aec=new AdaptiveNlmsEchoCanceller(64,0.3);
 aec.process(ref,mic);
 assert.ok(aec.coefficientEnergy>0);
 aec.reset();
 assert.equal(aec.coefficientEnergy,0);
});
