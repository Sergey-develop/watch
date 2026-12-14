// Exercise early contour measurements, reversals and false relocations.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const three=new URL('../docs/three.module.min.js',import.meta.url).href;
async function load(file){
  const src=readFileSync(new URL('../docs/'+file,import.meta.url),'utf8').replace("from 'three'", "from '"+three+"'");
  return import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
}
const {Tracker}=await load('pose.js'),{DisplayPose}=await load('display.js');
const width=384,height=216,frame={width,height,data:new Uint8ClampedArray(width*height*4)};
const ctx={canvas:frame,frame};
function paint(x){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width;i++){
    const u=i-x;
    const c=Math.abs(u)<34?160+12*Math.sin(u*.41):42;
    for(let k=i*4;k<data.length;k+=width*4){
      data[k]=c;data[k+1]=c*.84;data[k+2]=c*.7;data[k+3]=255;
    }
  }
  frame.data=data;
}
function locate(tracker,x,stamp){
  const points=Array.from({length:21},()=>({x:x/width,y:120/height,z:0}));
  for(const [j,i] of [5,9,13,17].entries())points[i]={x:(x+(j-1.5)*20)/width,y:40/height,z:0};
  const world=points.map(a=>({x:a.x*width*.001,y:a.y*height*.001,z:0}));
  return tracker.solve({points,world,side:{categoryName:'Right'},stamp},ctx,true);
}
function simulate(preview){
  const tracker=new Tracker(),view=new DisplayPose();
  let sum=0;
  for(let f=0;f<60;f++){
    const x=120+Math.max(0,20-Math.abs(30-f))*6;
    paint(x);
    const stamp=f*1000/30;
    if(preview&&tracker.last?.fit){
      const look=tracker.follow(ctx,stamp,true);
      if(look&&look.pos.distanceTo(tracker.last.pos)>.016*look.width)view.observe(look,stamp);
    }
    const early=view.sample(stamp+6);
    if(f>10&&f<=50)sum+=Math.abs(early.pos.x-x);
    view.observe(locate(tracker,x,stamp),stamp);
    view.sample(stamp+22.67);
  }
  const saved=tracker.last;
  assert.ok(tracker.recover(ctx,saved.stamp+133)?.contour);
  assert.equal(tracker.recover(ctx,saved.stamp+185),null);
  frame.data=new Uint8ClampedArray(width*height*4);
  assert.equal(tracker.recover(ctx,saved.stamp+133),null);
  assert.equal(tracker.last,saved);
  paint(120);
  assert.equal(locate(tracker,260,2000),null);
  assert.equal(tracker.last,saved);
  assert.ok(Math.abs(locate(tracker,120,2033).pos.x-120)<3);
  paint(260);
  assert.equal(locate(tracker,260,2066),null);
  assert.ok(Math.abs(locate(tracker,260,2100).pos.x-260)<3);
  return sum/40;
}
const before=simulate(false),after=simulate(true);
console.log({before,after});
assert.ok(after<before*.75);
