import {Watch} from './lab-render.js?v=7';
import {Tracker} from './pose.js?v=7';

const $=id=>document.getElementById(id);
const view=$('view'),stage=view.parentNode,video=$('video'),start=$('start'),file=$('file');
const feed=$('feed').getContext('2d',{alpha:false,willReadFrequently:true});
const current=document.createElement('canvas').getContext('2d',{alpha:false,willReadFrequently:true});
const debug=$('debug').getContext('2d');
const tracker=new Tracker();
let watch,mode='demo',worker,sourceURL,epoch=0,stream,pose,busy=false,raf,drag;
let frames=0,shown=0,windowStart=0,avgMs=0,lastVideo=-1,latest=0,ratio=1;
let frameCallback,metrics=[],liveSize=448,displayed=null;
const columns='capture_ms,detect_ms,to_render_ms,found,held,contour,center_x_px,center_y_px,wrist_px,model_px_per_mm,qx,qy,qz,qw,frame_w,frame_h';
$('save').onclick=()=>{
  const blob=new Blob([[columns,...metrics.map(a=>a.join(','))].join('\r\n')],{type:'text/csv'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='watch-lab-'+Date.now()+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
const options={}, sliders=['size','shift','roll'], checks=['mirror','mask','flip','points','contour','freeze'];
function status(s,ok=false){
  if($('status').textContent!==s)$('status').textContent=s;
  $('status').classList.toggle('ok',ok);
}
function hint(s){if($('hint').textContent!==s)$('hint').textContent=s}
function resize(){
  if(!watch)return;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(mode==='demo')watch.resize(Math.round(w),Math.round(h));
  const scale=Math.min(w/watch.w,h/watch.h);
  view.style.width=watch.w*scale+'px';view.style.height=watch.h*scale+'px';
  draw();
}
function draw(display=pose){
  if(!watch)return;
  displayed=display;
  view.classList.toggle('mirror',mode==='camera'&&options.mirror);
  watch.draw(display,options,mode==='demo');
  const w=debug.canvas.width,h=debug.canvas.height;
  if(debug.canvas.hidden&&!options.points)return;
  debug.canvas.hidden=!options.points;
  debug.clearRect(0,0,w,h);
  if(!options.points||!pose)return;
  const circle=(x,y,r,c)=>{debug.fillStyle=c;debug.beginPath();debug.arc(x,y,r,0,Math.PI*2);debug.fill()};
  for(const a of pose.points)circle(a.x*w,a.y*h,Math.max(2,w/300),'#5ff1c0');
  const center=watch.group.position;
  debug.strokeStyle='#ffcb70';debug.lineWidth=2;debug.beginPath();
  debug.moveTo(pose.pos.x,h-pose.pos.y);debug.lineTo(center.x,h-center.y);debug.stroke();
  circle(center.x,h-center.y,4,'#ffcb70');
}
function controls(){
  for(const id of sliders){
    options[id]=+$(id).value;
    $(id).previousElementSibling.querySelector('output').textContent=options[id]+(id==='roll'?'°':'%');
  }
  for(const id of checks)options[id]=$(id).checked;
  if(mode==='image'&&pose?.data){
    tracker.reset();
    const data=pose.data;
    const updated=tracker.solve(data,feed,options.contour);
    if(updated)pose={...updated,points:data.points,data};
  }
  draw();
}
for(const id of [...sliders,...checks])$(id).oninput=controls;
$('reset').onclick=()=>{
  for(const id of sliders)$(id).value=$(id).defaultValue;
  for(const id of checks)$(id).checked=$(id).defaultChecked;
  watch?.preview.set(-.19,-.32,-.12,'YXZ');controls();
};
view.onpointerdown=e=>{
  if(mode!=='demo'||!watch)return;
  view.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];
};
view.onpointermove=e=>{
  if(!drag||mode!=='demo')return;
  watch.preview.y+=(e.clientX-drag[0])*.012;
  watch.preview.x+=(e.clientY-drag[1])*.012;
  drag=[e.clientX,e.clientY];draw();
};
view.onlostpointercapture=()=>drag=null;
function release(){
  epoch++;cancelAnimationFrame(raf);
  if(frameCallback!==undefined)video.cancelVideoFrameCallback(frameCallback);
  frameCallback=undefined;metrics=[];$('save').hidden=true;
  worker?.terminate();worker=null;busy=false;
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  video.pause();video.onended=video.onerror=null;video.srcObject=null;video.removeAttribute('src');video.load();
  if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL=null;
  tracker.reset();pose=null;frames=0;shown=0;lastVideo=-1;latest=0;avgMs=0;
  video.hidden=true;current.canvas.width=1;
  $('fps').textContent='';$('devices').hidden=true;file.value='';
  feed.canvas.hidden=true;feed.canvas.width=1;
}
function demo(){
  release();mode='demo';stage.classList.remove('live');
  start.querySelector('span').textContent='Включить камеру';
  status('Просмотр 3D');hint('Покажите тыльную сторону кисти и часть предплечья.');
  resize();
}
function fail(err){
  console.error(err);
  demo();status('Источник недоступен');
  hint(({NotAllowedError:'Разрешите доступ к камере в браузере и настройках Windows.',
    NotFoundError:'Подключите веб-камеру или откройте файл.',
    NotReadableError:'Проверьте, не занята ли камера другой программой.'})[err.name]||err.message||'Не удалось обработать кадр.');
}
function result(data){
  const {frame,stamp,ms}=data;
  const w=frame.width,h=frame.height;
  if(w!==current.canvas.width||h!==current.canvas.height)return;
  if(feed.canvas.width!==w||feed.canvas.height!==h){
    for(const canvas of [feed.canvas,debug.canvas]){canvas.width=w;canvas.height=h}
    ratio=mode==='image'?1:Math.min(video.videoWidth/w,1280/Math.max(w,h));
    watch.resize(w,h,ratio);resize();
  }
  feed.putImageData(frame,0,0);feed.canvas.hidden=mode!=='image';
  const found=tracker.solve(data,feed,options.contour,options.freeze);
  if(found){
    pose={...found,points:data.points,data:mode==='image'?data:null};
    status('Рука в кадре'+(options.points?(pose.fit?' · контур':' · точки'):''),true);
    hint(mode==='image'?'На фото можно проверить посадку и перекрытие.':options.freeze?
      'Масштаб зафиксирован. Сохраняйте расстояние до камеры.':'Медленно поворачивайте предплечье, держите кисть прямо.');
  }else if(!pose||stamp-pose.stamp>105){
    tracker.reset();pose=null;
    status('Рука не найдена');
    hint('Покажите кисть целиком, оставьте место в кадре со стороны локтя.');
  }
  draw(pose&&latest>stamp?tracker.follow(current,latest):pose);
  if(pose){
    const {x,y}=watch.group.position;
    if(Math.min(x,y,w-x,h-y)<pose.width*.42)
      hint('Сместите руку к центру кадра, чтобы было видно запястье и часть предплечья.');
  }
  if(mode!=='image'){
    const g=watch.group, q=g.quaternion;
    const fields=pose?[g.position.x*ratio,(h-g.position.y)*ratio,pose.width*ratio,g.scale.x*ratio,q.x,q.y,q.z,q.w]:Array(8).fill('');
    metrics.push([stamp,ms,performance.now()-stamp,+!!found,+!!(!found&&pose),+!!found?.fit,
      ...fields,Math.round(w*ratio),Math.round(h*ratio)].map(v=>typeof v==='number'?+v.toFixed(5):v));
    if(metrics.length>3600)metrics.shift();
    $('save').hidden=false;
  }
  frames++;avgMs=avgMs?avgMs*.85+ms*.15:ms;
  const elapsed=performance.now()-windowStart;
  if(mode==='image')$('fps').textContent=Math.round(ms)+' мс';
  else if(elapsed>=1000){
    $('fps').textContent='Видео '+Math.round(shown*1000/elapsed)+' FPS · Трекинг '+Math.round(frames*1000/elapsed)+' FPS · '+data.delegate;
    frames=0;shown=0;windowStart=performance.now();
  }
}
// One inference in flight. Any waiting frame is replaced by the newest one.
function dispatch(){
  const frame=current.getImageData(0,0,current.canvas.width,current.canvas.height);
  busy=true;
  worker.postMessage({frame,stamp:latest},[frame.data.buffer]);
}
function capture(src){
  const w=src.videoWidth||src.naturalWidth,h=src.videoHeight||src.naturalHeight;
  if(!w||!h)return;
  const scale=Math.min(1,(mode==='image'?1280:liveSize)/Math.max(w,h));
  const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));
  if(W!==current.canvas.width||H!==current.canvas.height){
    current.canvas.width=W;current.canvas.height=H;
    tracker.reset();pose=null;
  }
  latest=performance.now();
  shown++;
  try{
    current.drawImage(src,0,0,W,H);
    const pending=busy;
    if(!busy)dispatch();
    if((pending||avgMs>14)&&pose&&latest-pose.stamp<160){
      const tracked=tracker.follow(current,latest);
      if(tracked&&(!displayed||tracked.pos.distanceToSquared(displayed.pos)>.01))draw(tracked);
    }
  }catch(e){fail(e)}
}
function tick(token){
  if(token!==epoch)return;
  if(video.requestVideoFrameCallback){
    frameCallback=video.requestVideoFrameCallback(()=>{
      if(token!==epoch)return;
      capture(video);
      tick(token);
    });
    return;
  }
  if(video.readyState>=2&&video.currentTime!==lastVideo){
    lastVideo=video.currentTime;capture(video);
  }
  raf=requestAnimationFrame(()=>tick(token));
}
async function openSource(kind,blob,deviceId){
  release();
  const token=epoch;
  mode=kind;stage.classList.add('live');
  start.querySelector('span').textContent=kind==='camera'?'Выключить камеру':'Закрыть файл';
  draw();status('Подготовка…');hint('Загружаем локальную модель распознавания.');
  try{
    let image;
    if(kind==='camera'){
      const input=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:60},...(deviceId?{deviceId:{exact:deviceId}}:{})},audio:false});
      if(token!==epoch){input.getTracks().forEach(t=>t.stop());return}
      stream=input;
      const track=stream.getVideoTracks()[0];
      track.onended=()=>{if(token===epoch)fail(Error('Камера отключена.'))};
      video.srcObject=stream;
      const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
      if(token!==epoch)return;
      $('devices').replaceChildren(...devices.map((d,i)=>new Option(d.label||'Камера '+(i+1),d.deviceId)));
      $('devices').value=track.getSettings().deviceId;$('devices').hidden=devices.length<2;
    }else{
      sourceURL=URL.createObjectURL(blob);
      if(kind==='image'){image=new Image();image.src=sourceURL;await image.decode()}
      else{video.src=sourceURL;video.loop=true}
    }
    if(token!==epoch)return;
    if(!image){video.hidden=false;await video.play()}
    if(token!==epoch)return;
    worker=new Worker('./detect.js?v=2');
    worker.onerror=e=>{if(token===epoch)fail(Error(e.message||'Ошибка загрузки MediaPipe.'))};
    worker.onmessage=({data})=>{
      if(token!==epoch)return;
      if(data.error)return fail(Error(data.error));
      if(data.ready){
        windowStart=performance.now();
        liveSize=data.delegate==='GPU'?576:448;
        if(image)capture(image);else tick(token);
      }else{
        try{
          busy=false;
          if(latest>data.stamp)dispatch();
          result(data);
        }catch(e){fail(e)}
      }
    };
    worker.postMessage({});
  }catch(e){if(token===epoch)fail(e)}
}
start.onclick=()=>mode==='demo'?openSource('camera'):demo();
$('devices').onchange=e=>openSource('camera',null,e.target.value);
$('fileBtn').onclick=()=>file.click();
file.onchange=()=>{
  const f=file.files[0];
  if(f)openSource(f.type.startsWith('image/')?'image':'video',f);
};
window.addEventListener('pagehide',release);
controls();
try{
  watch=new Watch($('gl'));
  await watch.load();demo();
  new ResizeObserver(resize).observe(stage);
  start.disabled=$('fileBtn').disabled=false;
}catch(e){
  console.error(e);status('Не удалось открыть 3D-модель');
  hint('Проверьте поддержку WebGL 2 и запустите приложение через Start.cmd.');
}
