// Simulate 30 Hz observations on common screen refresh rates, then a stop.
import {readFileSync} from 'node:fs';
import {Vector3,Quaternion} from '../docs/three.module.min.js';
import assert from 'node:assert/strict';
const three=new URL('../docs/three.module.min.js',import.meta.url).href;
const source=readFileSync(new URL('../docs/display.js',import.meta.url),'utf8').replace("from 'three'", "from '"+three+"'");
const {DisplayPose}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
for(const hz of [60,90,120,144,240]){
 const view=new DisplayPose();
 const axis=new Vector3(1,0,0);
 const obs=t=>({pos:new Vector3(100+.2*Math.min(t,1500),120,0),q:new Quaternion().setFromAxisAngle(axis,Math.min(t,1500)*.0015),width:100,stamp:t,right:true});
 let frame=0,lastX=100,peak=0,steps=0,maxLag=0,maxAngle=0;
 for(let i=0;i<2.1*hz;i++){
   const now=i*1000/hz,stamp=frame*1000/30;
   if(now>=stamp+7){view.observe(obs(stamp),stamp);frame++}
   const shown=view.sample(now);if(!shown)continue;
   if(now>300&&now<1300){
     if(shown.pos.x>lastX+.04)steps++;
     maxLag=Math.max(maxLag,(obs(now).pos.x-shown.pos.x)/.2);
     maxAngle=Math.max(maxAngle,obs(now).q.angleTo(shown.q)*180/Math.PI);
   }
   peak=Math.max(peak,shown.pos.x-400);
   lastX=shown.pos.x;
 }
 console.log({hz,steps,maxLagMs:+maxLag.toFixed(2),maxAngleDeg:+maxAngle.toFixed(2),overshootPx:+peak.toFixed(2)});
 assert.ok(steps>=57&&maxLag<40&&maxAngle<4&&peak<6);
 assert.ok(Math.abs(lastX-400)<.1);
 view.reset();assert.equal(view.sample(2300),null);
}
