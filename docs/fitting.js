import {Watch} from './render.js?v=7';
import {Tracker} from './pose.js?v=7';

const video=document.getElementById('video'),room=document.getElementById('room');
const makeContext=()=>document.createElement('canvas').getContext('2d',{alpha:false,willReadFrequently:true});
const current=makeContext(),feed=makeContext(),tracker=new Tracker();
const options={shift:36,size:100,mask:true,flip:false,roll:0};
let generation=0,worker,watch,stream,pose,frameId,raf,latest=-1,busy=false,limit=448,item=0;

function draw(p){
  room.classList.toggle('tracking',!!p);
  if(watch?.w)watch.draw(p,options);
}
export function select(i){
  item=i;
  watch?.setItem(i);
  if(pose)draw(pose);
}
export function stop(){
  generation++;
  if(frameId!==undefined)video.cancelVideoFrameCallback(frameId);
  cancelAnimationFrame(raf);
  worker?.terminate();
  stream?.getTracks().forEach(t=>t.stop());
  video.pause();video.srcObject=null;video.classList.remove('playing');
  worker=stream=frameId=undefined;
  busy=false;latest=-1;pose=null;tracker.reset();draw(null);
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
  feed.putImageData(data.frame,0,0);
  const found=tracker.solve(data,feed,true,false);
  if(found)pose=found;
  else if(!pose||data.stamp-pose.stamp>105){
    if(!pose)return;
    tracker.reset();pose=null;
  }
  draw(pose&&latest>data.stamp?tracker.follow(current,latest)||pose:pose);
}
function capture(){
  if(!video.videoWidth||!video.videoHeight||video.readyState<2)return;
  const scale=Math.min(1,limit/Math.max(video.videoWidth,video.videoHeight));
  const w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);
  if(current.canvas.width!==w||current.canvas.height!==h||!watch.w){
    for(const c of [current.canvas,feed.canvas]){c.width=w;c.height=h}
    watch.resize(w,h,Math.min(video.videoWidth/w,1280/Math.max(w,h)));
    tracker.reset();pose=null;draw(null);
  }
  latest=performance.now();
  current.drawImage(video,0,0,w,h);
  if(!busy)send();
  else if(pose&&latest-pose.stamp<160){
    const predicted=tracker.follow(current,latest);
    if(predicted)draw(predicted);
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
      width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60}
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
    function next(){
      if(id!==generation)return;
      try{
        if(video.requestVideoFrameCallback){
          frameId=video.requestVideoFrameCallback(next);
          capture();
        }else{
          raf=requestAnimationFrame(next);
          if(video.currentTime!==lastTime){lastTime=video.currentTime;capture()}
        }
      }catch(e){failed(e)}
    }
    worker=new Worker('./detect.js');
    worker.onerror=failed;
    worker.onmessage=({data})=>{
      if(id!==generation)return;
      try{
        if(data.error)throw Error(data.error);
        if(data.ready){limit=data.delegate==='GPU'?576:448;next()}
        else result(data);
      }catch(e){failed(e)}
    };
    worker.postMessage({});
  }catch(e){failed(e)}
}
