// Known elliptical wrist, independently rotating palm, a bend and a noisy landmark 0.
// Pass a previous pose.js to compare algorithms on the same deterministic frames.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {Vector3} from '../docs/three.module.min.js';
const three=new URL('../docs/three.module.min.js',import.meta.url).href;
const V=(x,y,z=0)=>new Vector3(x,y,z);
const rms=list=>Math.sqrt(list.reduce((a,b)=>a+b*b,0)/list.length);
async function test(source,hand){
 const js=readFileSync(source,'utf8').replace("from 'three'","from '"+three+"'");
 const {Tracker}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const tracker=new Tracker(),w=640,h=480,width=100;
 const errors=[],turns=[],sizes=[],surface=[],moving=[];
 let fits=0;
 function sample(f){
  const turn=2.38*Math.sin(f*.042), bend=.37*Math.sin(f*.077),yaw=.30*Math.sin(f*.046);
  const x=320+18*Math.sin(f*.081),y=240;
  const axis=V(Math.sin(yaw),Math.cos(yaw));
  const across=V(axis.y,-axis.x);
  const palm=V(Math.sin(yaw+bend),Math.cos(yaw+bend));
  const span=V(palm.y*Math.cos(turn),-palm.x*Math.cos(turn),Math.sin(turn)).multiplyScalar(hand);
  const center=V(x,y),anchor=center.clone().addScaledVector(axis,-36);
  const normal=V(-across.x*Math.sin(turn),-across.y*Math.sin(turn),Math.cos(turn));
  const half=50*Math.hypot(Math.cos(turn),.604*Math.sin(turn));
  const ctx={canvas:{width:w,height:h},getImageData(X,Y,W,H){
   const data=new Uint8ClampedArray(W*H*4);
   for(let j=0,k=0;j<H;j++)for(let i=0;i<W;i++,k+=4){
    const dx=X+i-x,dy=h-Y-j-y, u=dx*across.x+dy*across.y,v=dx*axis.x+dy*axis.y;
    const c=Math.abs(u)<half?168+7*Math.sin((u+turn*27)*.22+v*.17)+6*Math.cos(u*.25-v*.12):37;
    data[k]=c; data[k+1]=c*.82; data[k+2]=c*.7; data[k+3]=255;
   }
   return {data};
  }};
  const marks=Array.from({length:21},()=>center.clone());
  marks[0].addScaledVector(across,6*Math.sin(turn)+1.5*Math.sin(f*3));
  for(const [j,i] of [5,9,13,17].entries())marks[i].addScaledVector(palm,131).addScaledVector(span,(j-1.5)*32);
  const points=marks.map(({x,y,z})=>({x:x/w,y:1-y/h,z:-z/w}));
  const world=marks.map(({x,y,z})=>({x:x/1000,y:-y/1000,z:-z/1000}));
  const data={points,world,side:{categoryName:hand===1?'Right':'Left',score:.97},stamp:1000*f/30};
  return {data,ctx,anchor,normal,axis};
 }
 for(let i=0;i<180;i++){
  const cur=sample(i),next=sample(i+.75);
  const p=tracker.solve(cur.data,cur.ctx,true);
  assert.ok(p);fits+=+p.fit;
  if(i<5)continue;
  const center=p=>p.pos.clone().add(V(.36*p.width*hand,0).applyQuaternion(p.q));
  const face=p=>center(p).add(V(0,0,p.width*31/71).applyQuaternion(p.q)).setZ(0);
  const target=s=>s.anchor.clone().addScaledVector(s.normal,31*width/71).setZ(0);
  errors.push(center(p).setZ(0).distanceTo(cur.anchor));
  turns.push(V(0,0,1).applyQuaternion(p.q).angleTo(cur.normal)*180/Math.PI);
  sizes.push(p.width-width);
  surface.push(face(p).distanceTo(target(cur)));
  moving.push(face(tracker.follow(next.ctx,next.data.stamp)).distanceTo(target(next)));
 }
 const scores=[errors,turns,sizes,surface,moving].map(a=>+rms(a).toFixed(2));
 console.log({hand,fits,anchorPx:scores[0],rollDeg:scores[1],widthPx:scores[2],dialPx:scores[3],intermediatePx:scores[4]});
 return scores;
}
if(process.argv[2])await test(pathToFileURL(process.argv[2]),1);
for(const hand of [1,-1]){
 const [anchor,angle,width,face,inMotion]=await test(new URL('../docs/pose.js',import.meta.url),hand);
 assert.ok(anchor<2.5&&angle<4&&width<2&&face<3.5&&inMotion<4);
}
