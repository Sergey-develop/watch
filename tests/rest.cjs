// Exercise the real detector and renderer using a stationary camera fixture,
// sensor noise, varying brightness, a translation, a pause and removal.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const path=require('node:path');
const fixture=path.resolve(process.argv[2]||'pointing_up.jpg');
const srv=require('child_process').spawn(process.execPath,['server.cjs','--no-open'],{cwd:path.join(__dirname,'..'),windowsHide:true});
(async()=>{
 let b;
 try{
  const url=await new Promise(r=>srv.stdout.once('data',d=>r(d.toString().match(/http:\S+/)[0])));
  b=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking']});
  const p=await b.newPage({viewport:{width:1440,height:960}});
  p.on('pageerror',e=>console.log(e.message));
  await p.route('**/fixture.jpg',r=>r.fulfill({path:fixture}));
  await p.goto(url);
  await p.evaluate(async()=>{
    const source=await (await fetch(document.querySelector('script[src^="ui.js"]').src)).text();
    const fit=await (await fetch(source.match(/'(.\/fitting\.js[^']*)'/)[1])).text();
    const {Watch}=await import(fit.match(/'(.\/render\.js[^']*)'/)[1]);
    const img=new Image();img.src='/fixture.jpg';await img.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    canvas.width=960;canvas.height=640;
    ctx.fillStyle='#ccc';ctx.fillRect(0,0,960,640);ctx.drawImage(img,176,0);
    const raw=ctx.getImageData(0,0,960,640),tmp=ctx.createImageData(960,640);
    const stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
    navigator.mediaDevices.getUserMedia=async()=>stream;
    let seed=365,k=0;window.offset=0;window.gone=false;
    setInterval(()=>{
      const light=7*Math.sin(++k*.31);
      for(let j=0;j<raw.data.length;j+=4){
        seed=(Math.imul(seed,1664525)+1013904223)|0;
        const noise=light+((seed>>>28)-7.5)*1.6;
        for(let z=0;z<3;z++)tmp.data[j+z]=raw.data[j+z]+noise;
        tmp.data[j+3]=255;
      }
      ctx.fillStyle='#ccc';ctx.fillRect(0,0,960,640);
      if(!window.gone)ctx.putImageData(tmp,window.offset,0);
      track.requestFrame();
    },33);
    const original=Watch.prototype.draw;window.series=[];
    Watch.prototype.draw=function(p,...args){
      original.call(this,p,...args);
      if(!p)return;
      const v=this.group.position.clone().set(0,0,31);this.group.localToWorld(v);
      series.push([performance.now(),v.x*960/this.w,v.y*960/this.w,p.width*960/this.w,...p.q.toArray()]);
    };
  });
  await p.click('#start');await p.waitForSelector('#room.tracking');
  await p.waitForTimeout(1000);
  const stats=async(label)=>{
    await p.evaluate(()=>series=[]);await p.waitForTimeout(3000);
    const a=await p.evaluate(()=>series);
    assert.ok(a.length>5);
    const ranges=[1,2,3].map(i=>Math.max(...a.map(v=>v[i]))-Math.min(...a.map(v=>v[i])));
    const turn=Math.max(...a.map(v=>2*Math.acos(Math.min(1,Math.abs(v.slice(4).reduce((s,x,i)=>s+x*a[0][i+4],0))))*180/Math.PI));
    console.log(label,JSON.stringify({samples:a.length,xPx:+ranges[0].toFixed(2),yPx:+ranges[1].toFixed(2),widthPx:+ranges[2].toFixed(2),angleDeg:+turn.toFixed(2)}));
    return {x:a.at(-1)[1],span:Math.max(...ranges,turn)};
  };
  const still=await stats('Stationary');
  const moved=await p.evaluate(()=>{window.offset=80;return performance.now()});
  await p.waitForFunction(x=>series.at(-1)[1]>x+20,still.x,{timeout:2000});
  console.log('Motion detected in ms',Math.round(await p.evaluate(({x,t})=>series.find(r=>r[0]>=t&&r[1]>x+20)[0]-t,{x:still.x,t:moved})));
  await p.waitForTimeout(850);
  const again=await stats('After motion');
  await p.evaluate(()=>window.gone=true);
  await p.waitForSelector('#room:not(.tracking)',{timeout:1800});
  await p.click('#home');
  assert.ok(Math.abs(again.x-still.x-80)<10);
  if(!process.argv.includes('--baseline'))assert.ok(still.span<.25&&again.span<.25);
 }finally{await b?.close();srv.kill()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
