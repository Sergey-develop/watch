import {Watch} from './render.js?81d65c0847';
import {Tracker} from './pose.js?76c1aa71ec';
import {DisplayPose} from './display.js?bd57bf3f08';
import {WristRest} from './rest.js?v=10';

const video=document.getElementById('video'),room=document.getElementById('room');
const makeContext=()=>document.createElement('canvas').getContext('2d',{alpha:false,willReadFrequently:true});
const current=makeContext(),tracker=new Tracker(),display=new DisplayPose();
const rest=new WristRest();
const options={shift:66,size:100,mask:true,flip:false,roll:0};
let generation=0,worker,watch,stream,pose,frameId,raf,latest=-1,busy=false,limit=448,item=0;
let rateMs=0,observed=-1;

function draw(p){
  room.classList.toggle('tracking',!!p);
  if(watch?.w)watch.draw(p,options);
}
export function select(i){
  item=i;
  watch?.setItem(i);
  if(pose)draw(display.output||pose);
}
export function stop(){
  generation++;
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
function send(){
  const frame=current.getImageData(0,0,current.canvas.width,current.canvas.height);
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
    watch.resize(w,h,Math.min(video.videoWidth/w,Math.max(800,Math.min(1280,innerWidth*devicePixelRatio))/Math.max(w,h)));
    clearTracking();
  }
  latest=performance.now();
  current.drawImage(video,0,0,w,h);
  if(!busy)send();
  else if(pose&&!rest.locked&&latest-pose.stamp<135&&latest>observed){
    const predicted=tracker.follow(current,latest);
    if(predicted){display.observe(predicted,latest);observed=latest}
  }
}
export async function start(i){
  stop();
  item=i;
  const id=generation;
  function failed(e){
    if(id===generation){console.warn('Примерка недоступна',e.message);stop()}
  }
  try{
    const media=await navigator.mediaDevices.getUserMedia({video:{
      width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60},
      advanced:[{frameRate:{min:50},width:{min:640},height:{min:360}}]
    },audio:false});
    if(id!==generation){media.getTracks().forEach(t=>t.stop());return}
    stream=media;
    media.getVideoTracks()[0].onended=()=>failed(Error('Камера отключена'));
    video.srcObject=media;
    await video.play();
    if(id!==generation)return;
    video.classList.add('playing');
    if(!watch){
      watch=new Watch(document.getElementById('gl'));
      watch.load().catch(e=>console.warn(e.message));
    }
    watch.setItem(item);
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
    worker=new Worker('./detect.js');
    worker.onerror=failed;
    worker.onmessage=({data})=>{
      if(id!==generation)return;
      try{
        if(data.error)throw Error(data.error);
        if(data.ready){
          limit=data.delegate==='GPU'?512:416;
          if(video.requestVideoFrameCallback)frameId=video.requestVideoFrameCallback(nextVideo);
          raf=requestAnimationFrame(present);
        }
        else result(data);
      }catch(e){failed(e)}
    };
    worker.postMessage({});
  }catch(e){failed(e)}
}
