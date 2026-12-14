'use strict';
const $=id=>document.getElementById(id);
const buttons=Array.from(document.querySelectorAll('.choice'));
const gallery=$('gallery'), page=$('page'), overlay=$('details');
const block=id=>$(id).content.cloneNode(true);
const original=buttons.map(b=>b.firstElementChild.cloneNode(true));
let selected=null,focusReturn,session=0,camera,scale;
function resize(){
  scale=Math.min(innerWidth/2880,innerHeight/1920);
  document.documentElement.style.setProperty('--zoom',scale);
}
resize();
window.addEventListener('resize',resize);
function select(i){
  selected=i;
  buttons.forEach((b,j)=>{
    const active=+b.dataset.i===i;
    b.setAttribute('aria-pressed',String(active));
    b.replaceChildren(i===null?original[j].cloneNode(true):block((active?'active':'rest')+b.dataset.i));
    if(active)gallery.scrollLeft=Math.max(0,Math.min(796,j*462+221-1440));
  });
  camera?.select(i??0);
}
function scrollBar(){
  const p=page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight);
  $('thumb').style.transform='translateY('+p*530+'px)';
  $('shade').style.opacity=Math.min(1,(1-p)*9);
}
page.onscroll=scrollBar;
function moveBar(e){
  const r=$('rail').getBoundingClientRect();
  const t=((e.clientY-r.top)/scale-176.5)/530;
  page.scrollTop=t*(page.scrollHeight-page.clientHeight);
}
$('rail').onpointerdown=e=>{$('rail').setPointerCapture(e.pointerId);moveBar(e)};
$('rail').onpointermove=e=>{if($('rail').hasPointerCapture(e.pointerId))moveBar(e)};
function details(){
  focusReturn=document.activeElement;
  page.replaceChildren(block(selected===null?'sample':'card'+selected));
  overlay.hidden=false;$('room').inert=true;page.scrollTop=0;scrollBar();page.focus({preventScroll:true});
}
function closeCard(){
  overlay.hidden=true;$('room').inert=false;
  focusReturn?.focus({preventScroll:true});
}
function home(){
  session++;camera?.stop();
  if(!overlay.hidden)closeCard();
  $('room').hidden=true;$('landing').hidden=false;document.body.classList.remove('live');
  select(null);$('start').focus({preventScroll:true});
}
$('start').onclick=async()=>{
  const token=++session;
  $('landing').hidden=true;$('room').hidden=false;document.body.classList.add('live');
  gallery.scrollLeft=398;
  if(location.protocol==='file:'||!navigator.mediaDevices)return;
  try{
    camera=await import('./fitting.js');
    if(session===token)await camera.start(selected??0);
  }catch(error){console.warn('Примерочная открыта без видеопотока.',error.name)}
};
$('home').onclick=home;$('spec').onclick=details;$('dismiss').onclick=closeCard;
overlay.onclick=e=>{if(e.target===overlay)closeCard()};
for(const b of buttons)b.onclick=()=>{const i=+b.dataset.i;i===selected?details():select(i)};
let drag,swiped=false;
gallery.onwheel=e=>{e.preventDefault();gallery.scrollLeft+=((e.deltaX||e.deltaY)/scale)};
gallery.onpointerdown=e=>{
  swiped=false;
  if(e.pointerType==='mouse')drag={x:e.clientX,from:gallery.scrollLeft};
};
gallery.onpointermove=e=>{
  if(!drag||!e.buttons)return;
  if(Math.abs(e.clientX-drag.x)>4){
    gallery.setPointerCapture(e.pointerId);swiped=true;
    gallery.scrollLeft=drag.from+(drag.x-e.clientX)/scale;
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
