/* Run with Node, playwright-core, Chrome and MediaPipe's pointing_up.jpg fixture.
   Never access a physical camera. Test card from Chrome followed by a canvas stream. */
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.join(__dirname,'..');
const fixture=path.resolve(process.argv[2]||'pointing_up.jpg');
const average=a=>a.reduce((s,n)=>s+n,0)/a.length;
const percentile=(a,p)=>[...a].sort((a,b)=>a-b)[Math.floor(a.length*p)];
const sd=a=>Math.sqrt(average(a.map(x=>(x-average(a))**2)));
async function main(){
  const server=require('node:child_process').spawn(process.execPath,['server.cjs','--no-open'],{cwd:root,windowsHide:true});
  let browser;
  try{
    const url=await new Promise(r=>server.stdout.once('data',b=>r(b.toString().match(/http:\S+/)[0])));
    browser=await chromium.launch({channel:'chrome',headless:true,args:[
      '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking']});
    const p=await browser.newPage();
    p.setDefaultTimeout(14000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/fixture.jpg',route=>route.fulfill({path:fixture}));
    await p.goto(url+'lab.html');
    const normals=await p.evaluate(async()=>{
      const {Tracker}=await import('./pose.js');
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.canvas.width=640;ctx.canvas.height=480;
      const results=[];
      for(const right of [true,false]){
        for(const deg of [0,45,85,135,180]){
          const a=deg*Math.PI/180;
          const points=Array.from({length:21},()=>({x:.5,y:.65,z:0}));
          [5,9,13,17].forEach((i,j)=>{
            const offset=(j-1.5)*25*(right?1:-1);
            points[i]={x:.5+offset*Math.cos(a)/640,y:.65-100/480,z:offset*Math.sin(a)/640};
          });
          const world=points.map(v=>({x:v.x*.64,y:v.y*.48,z:v.z*.64}));
          const pose=new Tracker().solve({points,world,side:{categoryName:right?'Right':'Left',score:1},stamp:1},ctx,false);
          const {x,y}=pose.q;
          results.push([deg,1-2*(x*x+y*y)]);
        }
      }
      return results;
    });
    for(const [deg,z] of normals)assert.ok(Math.abs(z-Math.cos(deg*Math.PI/180))<.1);
    console.log('Both hands, 0 to 180 deg, synthetic landmarks OK');
    const start=()=>p.click('#start');
    const tracked=()=>p.waitForSelector('#status.ok');
    const lost=()=>p.waitForFunction(()=>document.querySelector('#status').textContent.includes('не найдена'));
    await start();await lost();
    assert.equal(await p.evaluate(()=>document.querySelector('#video').srcObject.active),true);
    await start();
    console.log('Chrome test card via getUserMedia OK');
    await p.setInputFiles('#file',fixture);
    await tracked();await start();
    await p.evaluate(async rate=>{
      const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
      const c=canvas.getContext('2d'),img=new Image();img.src='/fixture.jpg';await img.decode();
      window.change=[0,0,1];
      window.sample=canvas.captureStream(rate);
      navigator.mediaDevices.getUserMedia=async()=>window.sample;
      navigator.mediaDevices.enumerateDevices=async()=>[];
      setInterval(()=>{
        const [dx,angle,zoom]=window.change;
        c.fillStyle='#ccc';c.fillRect(0,0,1280,720);
        c.save();c.translate(640+dx,360);c.rotate(angle);c.scale(1.38*zoom,1.38*zoom);
        c.drawImage(img,-img.width/2,-img.height/2);c.restore();
      },1000/rate);
    },process.argv.includes('--60')?60:30);
    await p.check('#flip');
    await start();await tracked();
    const read=async()=>{
      const pending=p.waitForEvent('download');await p.click('#save');
      const file=await (await pending).path();
      return require('fs').readFileSync(file,'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(',').map(Number));
    };
    await p.waitForTimeout(6000);
    console.log(await p.innerText('#fps'));
    const rows=await read(),stable=rows.filter(a=>a[0]>rows[0][0]+1000);
    const ok=stable.filter(a=>a[3]);
    assert.ok(ok.length>10);
    const series=i=>ok.map(a=>a[i]);
    console.log(JSON.stringify({version:browser.version(),frames:stable.length,found:ok.length,
      fps:(stable.length-1)*1000/(stable.at(-1)[0]-stable[0][0]),
      medianDetectMs:percentile(series(1),.5),p95ToRenderMs:percentile(series(2),.95),
      contour:average(series(5)),sdX:sd(series(6)),sdY:sd(series(7)),width:average(series(8)),sdWidth:sd(series(8))},null,2));
    await p.evaluate(()=>window.change=[140,.23,1.12]);
    await p.waitForTimeout(1600);
    const moved=(await read()).slice(-8);
    const dx=average(moved.map(a=>a[6]))-average(series(6));
    const zoom=average(moved.map(a=>a[8]))/average(series(8));
    const rotation=a=>Math.atan2(2*(a[10]*a[11]+a[13]*a[12]),1-2*(a[11]**2+a[12]**2));
    const delta=rotation(moved.at(-1))-rotation(ok.at(-1));
    console.log({dx,zoom,deg:Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI});
    assert.ok(dx>55&&zoom>1.015&&Math.abs(Math.sin(delta))>.07);
    await p.check('#freeze');
    await p.evaluate(()=>window.change=[140,.23,.96]);
    await p.waitForTimeout(900);
    const locked=(await read()).slice(-8).map(a=>a[8]);
    assert.ok(locked[0]>0 && locked.every(v=>v===locked[0]));
    await p.uncheck('#freeze');
    await p.waitForTimeout(900);
    assert.ok((await read()).at(-1)[8]<locked[0]*.94);
    console.log('Scale lock and automatic zoom OK');
    await p.evaluate(()=>window.change=[2000,0,1]);await lost();
    await p.evaluate(()=>window.change=[0,0,1]);await tracked();
    await start();
    assert.equal(await p.evaluate(()=>window.sample.active),false);
    await p.evaluate(async()=>{
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const c=canvas.getContext('2d'),img=new Image();img.src='/fixture.jpg';await img.decode();
      const stream=canvas.captureStream(20),rec=new MediaRecorder(stream,{mimeType:'video/webm'});
      const chunks=[];rec.ondataavailable=e=>chunks.push(e.data);
      const done=new Promise(r=>rec.onstop=r);
      rec.start();
      for(let i=0;i<20;i++){
        c.fillStyle='#ccc';c.fillRect(0,0,640,480);c.drawImage(img,120+i*2,50);
        await new Promise(r=>setTimeout(r,50));
      }
      rec.stop();await done;stream.getTracks().forEach(t=>t.stop());
      const dt=new DataTransfer();
      dt.items.add(new File(chunks,'fixture.webm',{type:'video/webm'}));
      const file=document.getElementById('file');file.files=dt.files;file.dispatchEvent(new Event('change'));
    });
    await tracked();await start();
    console.log('WebM file input OK');
    assert.deepEqual(errors,[]);
    console.log('Reacquisition, camera stop and CSV OK');
  }finally{await browser?.close();server.kill()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
