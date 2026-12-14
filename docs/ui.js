'use strict';
const $=id=>document.getElementById(id);
const buttons=Array.from(document.querySelectorAll('.choice'));
const gallery=$('gallery'), page=$('page'), overlay=$('details');
const block=id=>$(id).content.cloneNode(true);
let selected=null,focusReturn,session=0,camera,layout,closing;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let keyboard=false;
window.addEventListener('keydown',()=>keyboard=true,true);
window.addEventListener('pointerdown',()=>keyboard=false,true);
const animate=()=>!reduced.matches&&!keyboard;
const roomEl=$('room');
for(const name of ['badge','home','spec'])roomEl.insertBefore($(name),gallery);
const notice=document.createElement('div');
notice.id='load-state';
notice.hidden=true;
notice.innerHTML='<span role="status" aria-live="polite" aria-atomic="true"></span><button hidden>Повторить</button>';
roomEl.append(notice);
const [message,retry]=notice.children;
const progress={
  boot:'Загружаем примерочную…',camera:'Подключаем камеру…',
  model:'Загружаем часы…',detector:'Настраиваем распознавание руки…',ready:'Примерочная готова'
};
const errors={
  denied:'Разрешите доступ к камере в настройках',
  camera:'Камера недоступна. Проверьте подключение',
  model:'Не удалось загрузить часы',detector:'Не удалось запустить распознавание руки',
  boot:'Не удалось загрузить примерочную',insecure:'Откройте примерочную по HTTPS или из приложения'
};
let noticeTimer,slowTimer,switchTimer,started=false;
let offlinePending=false;
async function prepareOffline(){
  if(offlinePending||!navigator.onLine||!('serviceWorker' in navigator)||
     !(location.protocol==='https:'||location.hostname==='127.0.0.1'))return;
  offlinePending=true;
  try{
    const revision=new URL(document.querySelector('script[src^="ui.js"]').src).search;
    const path=new URL('./offline.js'+revision,location.href);
    const reg=await navigator.serviceWorker.register(path.href);
    if(reg.active?.scriptURL===path.href)return;
    const worker=reg.installing||reg.waiting;
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='redundant')offlinePending=false;
      if(worker.state!=='activated'||!started||roomEl.hidden||
         (notice.dataset.stage&&notice.dataset.stage!=='ready'))return;
      showStatus('offline');
      noticeTimer=setTimeout(()=>showStatus(''),3200);
    });
  }catch{offlinePending=false}
}
progress.offline='Можно открывать без интернета';
function cameraStatus(stage,reason){
  // Avoid flashing the notice when switching between cached dials.
  clearTimeout(switchTimer);
  if(started&&stage==='model'){
    switchTimer=setTimeout(()=>showStatus(stage),220);
    return;
  }
  if(stage==='ready'){
    if(started&&notice.dataset.stage!=='model')return;
    started=true;
    prepareOffline();
  }
  showStatus(stage,reason);
}
function showStatus(stage,reason){
  if(stage===notice.dataset.stage&&stage!=='error')return;
  clearTimeout(noticeTimer);clearTimeout(slowTimer);
  notice.dataset.stage=stage;
  notice.hidden=!stage;
  const error=stage==='error';
  retry.hidden=!error||reason==='insecure';
  message.textContent=error?errors[reason]:progress[stage]||'';
  if(!stage||error||stage==='offline')return;
  if(stage==='ready'){
    noticeTimer=setTimeout(()=>showStatus(''),3000);
    return;
  }
  if(stage==='camera')noticeTimer=setTimeout(()=>{message.textContent='Разрешите доступ к камере'},2500);
  slowTimer=setTimeout(()=>{retry.hidden=false},20000);
}
function positionChoices(smooth){
  const item=buttons.find(b=>+b.dataset.i===selected);
  const width=gallery.clientWidth;
  let left=(gallery.scrollWidth-width)/2;
  if(item){
    const start=item.offsetLeft,end=start+item.offsetWidth;
    // On desktop, selecting a fully visible tile must not move its neighbours.
    left=layout.compact?(start+end-width)/2:
      Math.min(start,Math.max(end-width,gallery.scrollLeft));
  }
  gallery.scrollTo({left,behavior:smooth?'smooth':'instant'});
}
function showContent(){
  const id='card'+(selected??0);
  page.replaceChildren(block((layout.compact?'small':'')+id));
}
function resize(){
  const last=layout;
  layout=layoutRoom(innerWidth,innerHeight);
  if(!roomEl.hidden)positionChoices(false);
  if(!overlay.hidden){
    if(last?.compact!==layout.compact)showContent();
    scrollBar();
  }
}
resize();
window.addEventListener('resize',resize);
function select(i){
  selected=i;
  buttons.forEach((b,j)=>{
    const active=+b.dataset.i===i;
    const changed=active!==b.matches('[aria-pressed=true]');
    b.setAttribute('aria-pressed',String(active));
    if(!changed&&i!==null)return;
    const prev=b.lastElementChild;
    b.replaceChildren(block((active?'active':'rest')+b.dataset.i));
    if(i!==null&&animate()){
      b.prepend(prev);
      const fade=b.lastElementChild.animate([{opacity:0},{opacity:1}],{duration:210,easing:'ease-out'});
      fade.onfinish=()=>prev.remove();
    }
  });
  if(i!==null)positionChoices(animate());
  camera?.select(i??0);
}
function scrollBar(){
  const p=page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight);
  $('thumb').style.transform='translateY('+p*layout.range+'px)';
  $('shade').style.opacity=Math.min(1,(1-p)*9);
}
page.onscroll=scrollBar;
const rail=$('rail');
let scrollDrag;
function endScrollDrag(){
  if(!scrollDrag)return;
  const {target,id}=scrollDrag;
  scrollDrag=null;
  page.classList.remove('dragging');
  if(target.hasPointerCapture(id))target.releasePointerCapture(id);
}
for(const target of [page,rail]){
  target.onpointerdown=e=>{
    // Leave native touch scrolling and its inertia on the article intact.
    if(!e.isPrimary||e.button!==0||scrollDrag||closing)return;
    if(target===page&&e.pointerType!=='mouse')return;
    const max=page.scrollHeight-page.clientHeight;
    if(max<=0)return;
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    if(target===rail){
      const thumb=$('thumb').getBoundingClientRect();
      if(e.clientY<thumb.top||e.clientY>thumb.bottom){
        const offset=e.clientY-rail.getBoundingClientRect().top-thumb.height/2;
        page.scrollTop=max*offset/(layout.range*layout.panelScale);
      }
    }else{
      page.focus({preventScroll:true});
      page.classList.add('dragging');
    }
    const factor=(target===page?-1:max/layout.range)/layout.panelScale;
    scrollDrag={target,id:e.pointerId,y:e.clientY,top:page.scrollTop,factor};
  };
  target.onpointermove=e=>{
    const d=scrollDrag;
    if(!d||e.pointerId!==d.id||d.target!==target)return;
    page.scrollTop=d.top+(e.clientY-d.y)*d.factor;
  };
  target.onpointerup=target.onpointercancel=target.onlostpointercapture=e=>{
    if(scrollDrag?.id===e.pointerId&&scrollDrag.target===target)endScrollDrag();
  };
}
window.addEventListener('blur',endScrollDrag);
rail.onwheel=e=>{
  if(e.ctrlKey)return;
  e.preventDefault();
  page.scrollTop+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?page.clientHeight:1);
};
function details(){
  focusReturn=document.activeElement;
  showContent();
  overlay.hidden=false;$('room').inert=true;page.scrollTop=0;scrollBar();page.focus({preventScroll:true});
}
function closeCard(immediate=false){
  if(closing&&!immediate)return;
  endScrollDrag();
  clearTimeout(closing);
  const finish=()=>{
    closing=null;overlay.hidden=true;overlay.classList.remove('closing');roomEl.inert=false;
    focusReturn?.focus({preventScroll:true});
  };
  if(immediate||!animate())return finish();
  overlay.classList.add('closing');
  closing=setTimeout(finish,170);
}
function home(){
  session++;camera?.stop();
  clearTimeout(switchTimer);
  showStatus('');
  if(!overlay.hidden)closeCard(true);
  $('room').hidden=true;$('landing').hidden=false;document.body.classList.remove('live');
  select(null);$('start').focus({preventScroll:true});
}
async function connect(){
  const token=++session;
  started=false;
  clearTimeout(switchTimer);
  camera?.stop();
  showStatus('boot');
  if(location.protocol==='file:'||!navigator.mediaDevices?.getUserMedia)return showStatus('error','insecure');
  try{
    camera=await import('./fitting.js?58acda980b');
    if(session===token)await camera.start(selected??0,(stage,reason)=>{
      if(token===session)cameraStatus(stage,reason);
    });
  }catch(error){
    if(session===token)showStatus('error','boot');
  }
}
retry.onclick=connect;
$('start').onclick=()=>{
  $('landing').hidden=true;$('room').hidden=false;document.body.classList.add('live');
  positionChoices(false);
  connect();
};
$('home').onclick=home;$('spec').onclick=details;$('dismiss').onclick=()=>closeCard();
overlay.onclick=e=>{if(e.target===overlay)closeCard()};
for(const b of buttons)b.onclick=()=>{const i=+b.dataset.i;i===selected?details():select(i)};
let drag,swiped=false;
gallery.onwheel=e=>{e.preventDefault();gallery.scrollLeft+=((e.deltaX||e.deltaY)/layout.stripScale)};
gallery.onpointerdown=e=>{
  swiped=false;
  if(e.pointerType==='mouse')drag={x:e.clientX,from:gallery.scrollLeft};
};
gallery.onpointermove=e=>{
  if(!drag||!e.buttons)return;
  if(Math.abs(e.clientX-drag.x)>4){
    gallery.setPointerCapture(e.pointerId);swiped=true;
    gallery.scrollLeft=drag.from+(drag.x-e.clientX)/layout.stripScale;
  }
};
gallery.onpointerup=gallery.onpointercancel=()=>drag=null;
gallery.addEventListener('click',e=>{if(swiped){e.stopPropagation();swiped=false}},true);
document.addEventListener('keydown',e=>{
  if(!$('landing').hidden){if(e.key==='Enter'||e.key===' '){e.preventDefault();$('start').click()}return}
  if(!overlay.hidden){
    if(e.key==='Escape')closeCard();
    if(e.key==='Tab'){e.preventDefault();(document.activeElement===page?$('dismiss'):page).focus({preventScroll:true})}
    return;
  }
  if(e.key==='Escape')home();
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();
    let j=buttons.findIndex(b=>+b.dataset.i===selected);
    j=(j+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
    select(+buttons[j].dataset.i);buttons[j].focus({preventScroll:true});
  }
});
window.addEventListener('pagehide',()=>camera?.stop());
