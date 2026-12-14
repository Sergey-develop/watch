'use strict';
const $=id=>document.getElementById(id);
const buttons=Array.from(document.querySelectorAll('.choice'));
const gallery=$('gallery'), page=$('page'), overlay=$('details');
const block=id=>$(id).content.cloneNode(true);
const original=buttons.map(b=>b.firstElementChild.cloneNode(true));
let selected=null,focusReturn,session=0,camera,layout,closing;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let keyboard=false;
window.addEventListener('keydown',()=>keyboard=true,true);
window.addEventListener('pointerdown',()=>keyboard=false,true);
const animate=()=>!reduced.matches&&!keyboard;
const roomEl=$('room');
for(const name of ['badge','home','spec'])roomEl.insertBefore($(name),gallery);
function centerChoice(smooth){
  const j=buttons.findIndex(b=>+b.dataset.i===selected);
  const x=j<0?1838:j*462+221;
  gallery.scrollTo({left:Math.max(0,x-layout.stripWidth/2),behavior:smooth?'smooth':'instant'});
}
function showContent(){
  const id=selected===null?'sample':'card'+selected;
  page.replaceChildren(block((layout.compact?'small':'')+id));
}
function resize(){
  const last=layout;
  layout=layoutRoom(innerWidth,innerHeight);
  if(!roomEl.hidden)centerChoice(false);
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
    b.replaceChildren(i===null?original[j].cloneNode(true):block((active?'active':'rest')+b.dataset.i));
    if(i!==null&&animate()){
      b.prepend(prev);
      const fade=b.lastElementChild.animate([{opacity:0},{opacity:1}],{duration:210,easing:'ease-out'});
      fade.onfinish=()=>prev.remove();
    }
  });
  if(i!==null)centerChoice(animate());
  camera?.select(i??0);
}
function scrollBar(){
  const p=page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight);
  $('thumb').style.transform='translateY('+p*layout.range+'px)';
  $('shade').style.opacity=Math.min(1,(1-p)*9);
}
page.onscroll=scrollBar;
function moveBar(e){
  const r=$('rail').getBoundingClientRect();
  const t=(e.clientY-r.top-r.height*176.5/883)/(layout.panelScale*layout.range);
  page.scrollTop=t*(page.scrollHeight-page.clientHeight);
}
$('rail').onpointerdown=e=>{$('rail').setPointerCapture(e.pointerId);moveBar(e)};
$('rail').onpointermove=e=>{if($('rail').hasPointerCapture(e.pointerId))moveBar(e)};
function details(){
  focusReturn=document.activeElement;
  showContent();
  overlay.hidden=false;$('room').inert=true;page.scrollTop=0;scrollBar();page.focus({preventScroll:true});
}
function closeCard(immediate=false){
  if(closing&&!immediate)return;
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
  if(!overlay.hidden)closeCard(true);
  $('room').hidden=true;$('landing').hidden=false;document.body.classList.remove('live');
  select(null);$('start').focus({preventScroll:true});
}
$('start').onclick=async()=>{
  const token=++session;
  $('landing').hidden=true;$('room').hidden=false;document.body.classList.add('live');
  centerChoice(false);
  if(location.protocol==='file:'||!navigator.mediaDevices)return;
  try{
    camera=await import('./fitting.js?v=10');
    if(session===token)await camera.start(selected??0);
  }catch(error){console.warn('Примерочная открыта без видеопотока.',error.name)}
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
