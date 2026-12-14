// Simulated pronation, independent palm flexion, tilted arm and inconsistent
// detector depth/handedness near the silhouette. No video or camera required.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {Vector3} from '../docs/three.module.min.js';
const three=new URL('../docs/three.module.min.js',import.meta.url).href;
const source=process.argv[2]?pathToFileURL(process.argv[2]):new URL('../docs/pose.js',import.meta.url);
const js=readFileSync(source,'utf8').replace("from 'three'","from '"+three+"'");
const {Tracker}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const V=(x,y,z=0)=>new Vector3(x,y,z),degrees=180/Math.PI;
const rms=a=>Math.sqrt(a.reduce((s,n)=>s+n*n,0)/a.length);
for(const hand of [1,-1])for(const mode of ['small','edge','flip']){
 const tracker=new Tracker(),w=480,h=400,size=88;
 let last,swaps=0,maxStep=0;
 const err=[],edge=[],sizes=[];
 for(let i=0;i<180;i++){
  const t=i/30;
  const roll=mode==='small'?.27*Math.sin(3*t):mode==='edge'?1.56+.26*Math.sin(3*t):1.57*(1-Math.cos(t*2.1));
  const yaw=.55+.26*Math.sin(2*t),pitch=.26*Math.cos(t*2.3),bend=.23*Math.sin(t*3);
  const axis=V(Math.sin(yaw),Math.cos(yaw)),across=V(axis.y,-axis.x);
  const forward=a=>V(Math.sin(a)*Math.cos(pitch),Math.cos(a)*Math.cos(pitch),Math.sin(pitch));
  const palm=forward(yaw+bend),side=V(Math.cos(yaw+bend),-Math.sin(yaw+bend));
  const depth=side.clone().cross(palm);
  const glitch=i%27===15||i%27===16;
  const measured=roll+.025*Math.sin(i*1.67);
  const span=side.clone().multiplyScalar(Math.cos(measured)).addScaledVector(depth,
    Math.sin(measured)*(glitch?-1:1)).multiplyScalar(hand);
  const center=V(238,199),pts=Array.from({length:21},()=>center.clone());
  for(const [j,id] of [5,9,13,17].entries())pts[id].addScaledVector(palm,size/.76).addScaledVector(span,(j-1.5)*size/3);
  const points=pts.map(({x,y,z})=>({x:x/w,y:1-y/h,z:-z/w}));
  const world=pts.map(({x,y,z})=>({x:x/1000,y:-y/1000,z:-z/1000}));
  const half=size/2*Math.hypot(Math.cos(roll),.70*Math.sin(roll));
  const ctx={canvas:{width:w,height:h},getImageData(X,Y,W,H){
   const data=new Uint8ClampedArray(W*H*4);
   for(let j=0,k=0;j<H;j++)for(let x=0;x<W;x++,k+=4){
    const u=(X+x-center.x)*across.x+(h-Y-j-center.y)*across.y;
    const c=Math.abs(u)<half?155+6*Math.cos(.32*u+roll*4):41;
    data[k]=data[k+1]=data[k+2]=c;
   }
   return {data};
  }};
  const wrong=mode==='flip'&&i%90>=32&&i%90<41;
  const label=hand*(wrong?-1:1)>0?'Right':'Left';
  const p=tracker.solve({points,world,side:{categoryName:label,score:.97},stamp:1000*t},ctx,true);
  assert.ok(p);
  if(last)maxStep=Math.max(maxStep,last.q.angleTo(p.q)*degrees);
  last=p;
  const normal=across.clone().cross(forward(yaw)).multiplyScalar(Math.cos(roll)).addScaledVector(across,-Math.sin(roll));
  const z=V(0,0,1).applyQuaternion(p.q),y=V(0,1).applyQuaternion(p.q);
  if(p.right!==(hand===1))swaps++;
  err.push(z.angleTo(normal)*degrees);
  sizes.push(p.width-size);
  edge.push((p.width/71*Math.hypot(35.6*y.dot(across),21.5*(p.thickness??1)*z.dot(across)))-half);
 }
 console.log({hand,mode,swaps,maxStep:+maxStep.toFixed(2),angleRMS:+rms(err).toFixed(2),sizeRMS:+rms(sizes).toFixed(2),edgeRMS:+rms(edge).toFixed(2)});
 if(!process.argv[2]){
   assert.equal(swaps,0);
   assert.ok(maxStep<(mode==='flip'?13:6));
   assert.ok(rms(err)<6&&rms(edge)<2.5);
 }
}
