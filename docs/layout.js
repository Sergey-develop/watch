'use strict';
// Preserve the anchors of the 2880 × 1920 design. Each group has its own
// scale so text, controls and cards remain usable on smaller screens.
function layoutRoom(w,h){
  const min=Math.min,max=Math.max,base=min(w/2880,h/1920);
  const mid=w/2,compact=w<700,portrait=w/h<.85;
  // Lay out lettering at the final display size. A scaled compositor layer
  // can blur even an SVG when it lands between device pixels.
  const dpr=window.devicePixelRatio||1;
  const snap=v=>Math.round(v*dpr)/dpr;
  function box(el,x,y,width,height,roundHeight=true){
    Object.assign(el.style,{transform:'none',left:snap(x)+'px',top:snap(y)+'px',
      width:snap(width)+'px',height:(roundHeight?snap(height):height)+'px'});
  }
  function control(id,x,y,k){
    const el=document.getElementById(id);
    box(el,x,y,362*k,80*k);
    el.querySelector('.button-art').style.transform='scale('+k+')';
    Object.assign(el.querySelector('.button-label').style,{
      left:snap(107*k)+'px',top:snap(31*k)+'px',
      fontSize:20.337425*k+'px',lineHeight:snap(19*k)+'px'
    });
  }
  function place(id,x,y,k){
    const el=document.getElementById(id);
    el.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+k+')';
  }
  const title=min(w/2070,h/1410,max(w/2880,h/1920,.74));
  const artwork=min(max(w/2880,h/1920,title),w/1230);
  const cy=h*(portrait?.465:.5);
  place('sun',mid-1725.66667*artwork,cy-1475.55554*artwork,artwork);
  const brand=min(w/920,h/620,max(.62,base));
  box(document.getElementById('brand'),mid-125*brand,h*.06-35*brand,250*brand,70*brand);
  const start=min(w/1370,h/1180,max(base,title,.46));
  place('start',mid-587*start,h*1690.5/1920-69.5*start,start);
  const center=h*(portrait?.395:665/1920);
  const headlineX=mid+max(0,104*title-(w-2070*title)*.22);
  place('line1',headlineX-473*title,center-197*title,title);
  place('line2',headlineX-1004*title,center-60*title,title);
  place('line3',headlineX-227*title,center+77*title,title);
  const sign=min(w/1450,h/1170,max(title,.41));
  place('signature',mid-403*sign,h*(portrait?.61:1283.5/1920)-85.5*sign,sign);

  const edge=min(w*110/2880,h*.07);
  const stacked=w<700&&h>510;
  const controls=max(base,min(.68,w/(stacked?805:1250),h/750));
  const badge=max(base,min(.66,w/1180,h/760));
  const top=max(12,h*118/1920-40*controls,stacked?0:78*badge+min(18,h*.018)-40*controls);
  const by=stacked?top+80*controls+10:top+40*controls-78*badge;
  const badgeEl=document.getElementById('badge');
  box(badgeEl,mid-200*badge+30*max(0,(base-.8)*5),max(6,by),400*badge,156*badge);
  badgeEl.style.borderRadius=40*badge+'px';
  document.getElementById('load-state').style.top=snap(max(6,by)+156*badge+min(18,h*.018))+'px';
  box(badgeEl.firstElementChild,75*badge,43*badge,250*badge,70.561615*badge,false);
  control('home',edge,top,controls);
  control('spec',w-edge-362*controls,top,controls);
  const guide=min(w/2350,h/1720,max(1,base));
  document.getElementById('scene').style.transform='translate('+(mid-1440*guide)+'px,'+(h/2-960*guide)+'px) scale('+guide+')';
  document.getElementById('bar').style.transform='translate(-267px,0)';
  const prompt=min(w/860,h/940,max(.59,base));
  const label=document.querySelector('#bar .guide');
  const labelY=portrait?960-670-47*prompt/guide:960-47*prompt/guide;
  label.style.transform='translate('+(1707-257*prompt/guide)+'px,'+labelY+'px) scale('+prompt/guide+')';
  // The desktop frame crops 398 design pixels off each side of the
  // 3676px row. Keep its six full tiles and two 44px peeks at all widths.
  const stripScale=compact?min(max(.39,w/1890),h/850):w/2880;
  const stripWidth=w/stripScale;
  const margin=h*(compact?.036:100/1920);
  document.getElementById('gallery').style.width=stripWidth+'px';
  place('gallery',0,h-margin-323*stripScale,stripScale);

  const close=min(max(.84,base),w/430,h/480);
  const panelScale=compact?1:min((w-48)/900,max(.78,base));
  const panelWidth=compact?w-24:900;
  const outside=(w-panelWidth*panelScale)/2>=close*100+w/18+12;
  const room=h-(outside?max(48,h*.105):close*60+44);
  const panelHeight=min(compact?h:1239,room/panelScale);
  const panel=document.getElementById('panel');
  const panelY=outside?(h-panelHeight*panelScale)/2+1.5*base:close*60+28;
  panel.style.width=panelWidth+'px';panel.style.height=panelHeight+'px';
  // Lay out text at the actual zoom instead of scaling a scrolling bitmap.
  panel.style.zoom=panelScale;
  panel.style.left=snap(mid-panelWidth*panelScale/2)/panelScale+'px';
  panel.style.top=snap(panelY)/panelScale+'px';
  panel.style.transform='none';
  place('dismiss',w-(outside?w/18:12)-100*close,outside?h*93/1920:12,close);
  panel.style.setProperty('--photo',(panelWidth-44)/789);
  const railTop=min(299,panelHeight*.242);
  const railSize=panelHeight-railTop-min(57,panelHeight*.05);
  const rail=document.getElementById('rail');
  rail.style.top=railTop+'px';rail.style.height=railSize+'px';
  return {stripScale,stripWidth,panelScale,compact,range:railSize*530/883};
}
