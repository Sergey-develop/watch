import assert from 'node:assert/strict';
import {WristRest} from '../docs/rest.js';
import {Vector3,Quaternion} from '../docs/three.module.min.js';
const w=240,h=208,ex=new Vector3(1,0,0);
function step(lock,i,{x=0,roll=0,zoom=1,noise=0,plain=false,spike=false}={}){
 const data=new Uint8ClampedArray(w*h*4);
 const half=36*Math.hypot(Math.cos(roll),.604*Math.sin(roll))*zoom;
 for(let j=0;j<h;j++)for(let k=0;k<w;k++){
   const u=k-120-x,v=j-104;
   const shade=plain?135:Math.abs(u)<half?155+10*Math.sin((u+roll*18)*.22+v*.16)+4*Math.cos(u*.3-v*.2):42;
   const value=shade+noise*((k*17+j*29+i*13)%31-15)+6*Math.sin(i*.27);
   const idx=4*(j*w+k);
   data[idx]=data[idx+1]=data[idx+2]=value;
 }
 const pose={pos:new Vector3(120+x+(spike?47:Math.sin(i*1.1)),104,0),right:true,stamp:i*1000/30,
   q:new Quaternion().setFromAxisAngle(ex,roll+(spike?.99:.023*Math.cos(i))),width:72*zoom};
 return lock.update(pose,{width:w,height:h,data});
}
for(const [type,opts] of Object.entries({
 translate:i=>({x:i*.75}),roll:i=>({roll:i*.027}),zoom:i=>({zoom:1+i*.012}),plain:i=>({roll:i*.027,plain:true})
})){
 const lock=new WristRest();
 for(let i=0;i<36;i++){
   const fixed=step(lock,i,{...opts(0),noise:.65,spike:i===18||i===19});
   if(i>8)assert.equal(fixed,true,'unexpected unlock at '+i);
 }
 let release=0;
 for(let i=1;i<=16;i++)if(!step(lock,i+35,opts(i))){release=i;break}
 console.log(type,release);
 assert.ok(release>0&&release<=10);
}
