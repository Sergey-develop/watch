/** Deterministic wrist with sensor noise, detector jitter, edge dropouts and motion.
 * node tests/stability.mjs [path-to-previous-pose.js]
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Vector3} from '../docs/three.module.min.js';

async function run(path){
  const three=new URL('../docs/three.module.min.js',import.meta.url).href;
  const src=readFileSync(path,'utf8').replace("from 'three'", "from '"+three+"'");
  const {Tracker}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
  let seed=291;
  const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296-.5);
  const noise=()=>rand()+rand()+rand()+rand();
  const tracker=new Tracker(),w=640,h=480;
  let rx,ry,scale,low;
  const ctx={canvas:{width:w,height:h},getImageData(x,y,W,H){
    const data=new Uint8ClampedArray(W*H*4);
    for(let j=0,k=0;j<H;j++)for(let i=0;i<W;i++,k+=4){
      const u=(x+i-rx)/scale,v=(y+j-ry)/scale;
      const grain=4*Math.sin(u*.32+v*.49)+6*Math.cos(u*.42-v*.25)+9*Math.sin(v*.12+u*.16);
      const n=((i*61+j*37+seed)%29-14)*.23;
      const l=(Math.abs(u)<52?151+grain:low?147:48)+n;
      data[k]=l;data[k+1]=l*.84;data[k+2]=l*.71;data[k+3]=255;
    }
    return {data};
  }};
  const series=[];
  for(let f=0;f<250;f++){
    rx=255+Math.min(150,Math.max(0,f-142)*5);
    ry=250;
    scale=1+Math.min(.2,Math.max(0,f-180)*.01);
    low=f%24>=16;
    const points=Array.from({length:21},()=>({x:0,y:0,z:0}));
    const shift=f%41===22?21:0;
    function put(i,x,y){
      points[i]={x:(rx+x*scale+noise()*4+(i?0:shift))/w,
        y:(ry+y*scale+noise()*4)/h,z:noise()*.007};
    }
    put(0,0,0);
    for(const [j,i] of [5,9,13,17].entries())put(i,(j-1.5)*30,-123);
    const world=points.map(a=>({x:a.x*w*.001,y:a.y*h*.001,z:a.z*w*.001}));
    const pose=tracker.solve({points,world,side:{categoryName:'Right',score:.98},stamp:f*1000/30},ctx,true);
    assert.ok(pose);
    const center=pose.pos.clone().add(new Vector3(.36*pose.width,0,0).applyQuaternion(pose.q));
    const face=center.clone().add(new Vector3(0,0,pose.width*31/71).applyQuaternion(pose.q));
    series.push({center,face,size:pose.width,error:center.x-rx});
  }
  const still=series.slice(20,140),mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
  const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(n=>(n-m)**2)))};
  const jitter=key=>Math.hypot(sd(still.map(r=>r[key].x)),sd(still.map(r=>r[key].y)));
  const size=mean(still.map(r=>r.size));
  const result={centerRMS:jitter('center'),faceRMS:jitter('face'),sizeSDpct:100*sd(still.map(r=>r.size))/size,
    meanWidthPx:size,panErrorPx:mean(series.slice(145,172).map(r=>Math.abs(r.error))),
    zoom:mean(series.slice(-25).map(r=>r.size))/size};
  console.log(Object.fromEntries(Object.entries(result).map(([k,v])=>[k,+v.toFixed(3)])));
  return result;
}
if(process.argv[2])await run(pathToFileURL(process.argv[2]));
const current=await run(new URL('../docs/pose.js',import.meta.url));
assert.ok(current.centerRMS<1.6 && current.faceRMS<2 && current.sizeSDpct<1.6);
assert.ok(current.panErrorPx<6 && Math.abs(current.zoom-1.2)<.045);
