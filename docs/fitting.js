import {Watch} from './render.js?e25e7771a9';
import {Tracker} from './pose.js?5f5d8b95f7';
import {DisplayPose} from './display.js?5b4f61499e';
import {WristRest} from './rest.js?v=10';

const video=document.getElementById('video'),room=document.getElementById('room');
const makeContext=()=>document.createElement('canvas').getContext('2d',{alpha:false,willReadFrequently:true});
const current=makeContext(),tracker=new Tracker(),display=new DisplayPose();
const rest=new WristRest();
const options={shift:66,size:100,mask:true,flip:false,roll:0};
let generation=0,worker,watch,stream,pose,frameId,raf,latest=-1,busy=false,limit=448,item=0;
let rateMs=0,observed=-1;
let modelTask,run;

function draw(p){
  if(p&&!run?.ready)return;
  room.classList.toggle('tracking',!!p);
  if(watch?.w)watch.draw(p,options);
}
export function select(i){
  item=i;
  if(run)run.choose();
}
export function stop(){
  generation++;
  run=null;
  if(frameId!==undefined)video.cancelVideoFrameCallback(frameId);
  cancelAnimationFrame(raf);
  worker?.terminate();
  stream?.getTracks().forEach(t=>t.stop());
  video.pause();video.srcObject=null;video.classList.remove('playing');
  worker=stream=frameId=undefined;
  busy=false;latest=observed=-1;rateMs=0;clearTracking();
}
function clearTracking(){
  pose=null;tracker.reset();rest.reset();display.reset();draw(null);
}
function send(preview=false){
  const frame=current.getImageData(0,0,current.canvas.width,current.canvas.height);
  // Use the same pixels before transferring ownership to the worker. A
  // fast detector used to leave most video frames without a preview.
  if(preview&&pose?.fit&&!rest.locked&&latest-pose.stamp<95){
    const early=tracker.follow({canvas:frame,frame},latest,true);
    if(early&&early.pos.distanceTo(pose.pos)>.016*pose.width){
      display.observe(early,latest);
      observed=latest;
    }
  }
  busy=true;
  worker.postMessage({frame,stamp:latest},[frame.data.buffer]);
}
function result(data){
  busy=false;
  if(latest>data.stamp)send();
  const {width:w,height:h}=data.frame;
  if(w!==current.canvas.width||h!==current.canvas.height)return;
  // The worker transfers the original RGBA buffer back. Read its pixels
  // directly for edge detection instead of copying it twice via a canvas.
  const found=tracker.solve(data,{canvas:data.frame,frame:data.frame},true,false);
  rateMs=rateMs?rateMs*.9+data.ms*.1:data.ms;
  if(found)pose=found;
  else if(!pose||data.stamp-pose.stamp>(rest.locked?165:105)){
    if(!pose)return;
    clearTracking();return;
  }
  if(!found){
    // During a brief edge-on miss, keep following only if the two forearm
    // edges still agree. Do not refresh the timeout from extrapolated data.
    if(!rest.locked){
      const coast=tracker.follow({canvas:data.frame,frame:data.frame},data.stamp,true);
      if(coast)display.observe(coast,data.stamp);
    }
    return;
  }
  if(rest.update(found,data.frame)&&display.output){
    // Keep the entire transform fixed, including rotation and scale. Still
    // render the held pose when a newly selected watch finishes loading.
    display.hold(data.stamp);
    draw(display.output);
    return;
  }
  const predicted=latest>data.stamp?tracker.follow(current,latest):null;
  display.observe(predicted||pose,predicted?latest:data.stamp);
  observed=latest;
}
function capture(){
  if(!video.videoWidth||!video.videoHeight||video.readyState<2)return;
  const scale=Math.min(1,limit/Math.max(video.videoWidth,video.videoHeight));
  const w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);
  if(current.canvas.width!==w||current.canvas.height!==h||!watch.w){
    current.canvas.width=w;current.canvas.height=h;
    const maxPixels=watch.mobile?960:1280;
    watch.resize(w,h,Math.min(video.videoWidth/w,Math.max(800,Math.min(maxPixels,innerWidth*devicePixelRatio))/Math.max(w,h)));
    clearTracking();
  }
  latest=performance.now();
  current.drawImage(video,0,0,w,h);
  if(!busy)send(true);
  else if(pose&&!rest.locked&&latest-pose.stamp<135&&latest>observed){
    const predicted=tracker.follow(current,latest);
    if(predicted){display.observe(predicted,latest);observed=latest}
  }
}
export async function start(i,notify=()=>{}){
  stop();
  item=i;
  const id=generation;
  let playing=false,detector=false,firstResult=false,dialReady=false,choice=0;
  const state=run={ready:false,choose};
  function failed(e,stage='detector'){
    if(id!==generation)return;
    console.warn('Примерка недоступна',e.message);
    stop();
    notify('error',e.name==='NotAllowedError'?'denied':stage);
  }
  function update(){
    if(id!==generation||state.ready)return;
    if(!playing)return notify('camera');
    if(!dialReady)return notify('model');
    if(!firstResult)return notify('detector');
    // Warm up the shaders on a real model even if no hand is in view.
    // Clear the preview before the browser composites the video.
    watch.draw(null,options,true);
    watch.draw(null,options);
    watch.active.warmed=true;
    state.ready=true;
    if(pose)draw(display.output||pose);
    notify('ready');
  }
  function choose(){
    if(id!==generation||!watch?.loaded)return;
    const currentChoice=++choice;
    try{
      watch.setItem(item);
      if(watch.active.warmed){
        dialReady=true;
        if(state.ready){if(pose)draw(display.output||pose)}
        else update();
        return;
      }
      dialReady=state.ready=false;
      draw(null);
      update();
      watch.active.ready.then(ok=>{
        if(id!==generation||currentChoice!==choice)return;
        if(!ok)throw Error('Циферблат недоступен');
        dialReady=true;
        update();
      }).catch(e=>failed(e,'model'));
    }catch(e){failed(e,'model')}
  }
  function startFrames(){
    if(!playing||!detector||id!==generation)return;
    if(video.requestVideoFrameCallback)frameId=video.requestVideoFrameCallback(nextVideo);
    raf=requestAnimationFrame(present);
  }
  let lastTime=-1;
  function nextVideo(){
    if(id!==generation)return;
    try{
      frameId=video.requestVideoFrameCallback(nextVideo);
      capture();
    }catch(e){failed(e)}
  }
  function present(now){
    if(id!==generation)return;
    try{
      raf=requestAnimationFrame(present);
      if(!video.requestVideoFrameCallback&&video.currentTime!==lastTime){
        lastTime=video.currentTime;capture();
      }
      if(pose&&performance.now()-pose.stamp>Math.max(180,rateMs*3)){
        clearTracking();return;
      }
      const frame=display.sample(now);
      if(frame)draw(frame);
    }catch(e){failed(e)}
  }
  try{
    notify('camera');
    const request=navigator.mediaDevices.getUserMedia({video:{
      width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60},
      advanced:[{frameRate:{min:50},width:{min:640},height:{min:360}}]
    },audio:false});
    // Fetch both models while the browser is asking for camera permission.
    request.then(async media=>{
      if(id!==generation){media.getTracks().forEach(t=>t.stop());return}
      stream=media;
      media.getVideoTracks()[0].onended=()=>failed(Error('Камера отключена'),'camera');
      video.srcObject=media;
      await video.play();
      if(id!==generation)return;
      video.classList.add('playing');
      playing=true;update();startFrames();
    }).catch(e=>failed(e,'camera'));
    worker=new Worker('./detect.js');
    worker.onerror=e=>failed(e);
    worker.onmessage=({data})=>{
      if(id!==generation)return;
      try{
        if(data.error)throw Error(data.error);
        if(data.ready){
          // The detector uses a separate, smaller buffer than the video and 3D layer.
          const gpu=data.delegate==='GPU';
          limit=watch.mobile?(gpu?384:352):(gpu?512:416);
          detector=true;
          startFrames();
        }else{
          result(data);
          if(!firstResult){firstResult=true;update()}
        }
      }catch(e){failed(e)}
    };
    worker.postMessage({});
    watch??=new Watch(document.getElementById('gl'));
    watch.setItem(item);
    modelTask??=watch.load().catch(e=>{modelTask=null;throw e});
    modelTask.then(choose).catch(e=>failed(e,'model'));
  }catch(e){failed(e,'model')}
}
