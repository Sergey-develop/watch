// Usage: node tests/cadence.cjs pointing_up.jpg [30|60] [minimum worker latency (ms)]
// Synthetic moving canvas stream only. Count distinct poses displayed between
// animation ticks, not attempts to render a repeated frame.
const {chromium}=require('playwright-core');
const path=require('path'),assert=require('node:assert/strict');
const fps=+(process.argv[3]||30),hold=+(process.argv[4]||0);
const input=path.resolve(process.argv[2]||'pointing_up.jpg');
const server=require('node:child_process').spawn(process.execPath,['server.cjs','--no-open'],{cwd:path.join(__dirname,'..'),windowsHide:true});
(async()=>{
 let b;
 try{
  const url=await new Promise(r=>server.stdout.once('data',d=>r(d.toString().match(/http:\S+/)[0])));
  b=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking']});
  const p=await b.newPage({viewport:{width:1440,height:960}});
  const failures=[];p.on('pageerror',e=>failures.push(e.message));
  await p.route('**/fixture.jpg',route=>route.fulfill({path:input}));
  await p.goto(url);
  await p.evaluate(async({fps,hold})=>{
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
    canvas.width=1280;canvas.height=720;
    const image=new Image();image.src='/fixture.jpg';await image.decode();
    let t0=performance.now(),last=-1;
    const stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
    const metrics=window.metrics={frames:[],results:[],video:[],draws:[],source:[],alive:true};
    navigator.mediaDevices.getUserMedia=async()=>stream;
    function move(now){
      if(!metrics.alive)return;
      const frame=Math.floor((now-t0)*fps/1000);
      if(frame>last){
        const t=frame/fps;
        g.fillStyle='#ccc';g.fillRect(0,0,1280,720);
        g.drawImage(image,340+130*Math.sin(2.6*t),-45,606,637);
        track.requestFrame();last=frame;metrics.source.push(now);
      }
      requestAnimationFrame(move);
    }
    requestAnimationFrame(move);
    const video=document.querySelector('video');
    video.requestVideoFrameCallback(function tick(t){metrics.video.push(t);if(metrics.alive)video.requestVideoFrameCallback(tick)});
    const WorkerBase=window.Worker;
    window.Worker=class extends WorkerBase{
      set onmessage(handler){
        super.onmessage=e=>{
          if(!e.data.frame)return handler(e);
          const deliver=()=>{metrics.results.push([performance.now(),e.data.ms]);handler(e)};
          const wait=hold-(performance.now()-e.data.stamp);
          if(wait>1)setTimeout(deliver,wait);else deliver();
        }
      }
    };
    const source=await (await fetch(document.querySelector('script[src^="ui.js"]').src)).text();
    const fit=await (await fetch(source.match(/'(.\/fitting\.js[^']*)'/)[1])).text();
    const {Watch}=await import(fit.match(/'(.\/render\.js[^']*)'/)[1]);
    const draw=Watch.prototype.draw;
    let x=null;
    Watch.prototype.draw=function(p,...args){
      draw.call(this,p,...args);
      if(p){x=this.group.position.x*1280/this.w;metrics.draws.push(performance.now())}
    };
    requestAnimationFrame(function tick(t){metrics.frames.push([t,x]);if(metrics.alive)requestAnimationFrame(tick)});
  },{fps,hold});
  await p.click('#start');await p.waitForSelector('#room.tracking',{timeout:17000});
  for(const item of [0,2]){
    await p.click('[data-i="'+item+'"]');await p.waitForTimeout(1000);
    const start=await p.evaluate(()=>performance.now());
    await p.waitForTimeout(4200);
    const data=await p.evaluate(()=>({...metrics,end:performance.now()}));
    const frames=data.frames.filter(a=>a[0]>=start);
    const times=frames.filter(([t,x],i)=>i&&x!=null&&Math.abs(x-frames[i-1][1])>.05).map(r=>r[0]);
    const intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
    const rate=(list)=>+(list.filter(t=>t>=start).length*1000/(data.end-start)).toFixed(1);
    const d=frames.slice(1).map((f,i)=>f[1]-frames[i][1]);
    const jerk=Math.sqrt(d.slice(1).reduce((a,v,i)=>a+(v-d[i])**2,0)/(d.length-1));
    const m={item,fps,hold,video:rate(data.video),tracking:rate(data.results.map(r=>r[0])),screen:rate(frames.map(f=>f[0])),draws:rate(data.draws),motion:rate(times),gap95ms:+intervals[Math.floor(intervals.length*.95)]?.toFixed(1),stepDeltaPx:+jerk.toFixed(2)};
    console.log(JSON.stringify(m));
    assert.ok(times.length>30);
  }
  await p.click('#home');await p.evaluate(()=>metrics.alive=false);assert.deepEqual(failures,[]);
 }finally{if(b)await b.close();server.kill()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
