// Exercise the actual hand detector on a rendered, rotating WebXR hand.
// Usage: node tests/palm-turn.cjs right.glb [--reverse] [--tilt] [--gold]
// Fixture: immersive-web/webxr-input-profiles, packages/assets/profiles/generic-hand/right.glb
const {chromium}=require('playwright-core');
const path=require('node:path'),assert=require('node:assert/strict');
const fixture=path.resolve(process.argv[2]||'right.glb');
const server=require('node:child_process').spawn(process.execPath,['server.cjs','--no-open'],{
  cwd:path.join(__dirname,'..'),windowsHide:true
});
(async()=>{
 let browser;
 try{
 const local=await new Promise(r=>server.stdout.once('data',d=>r(d.toString().match(/http:\S+/)[0])));
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
 const p=await browser.newPage();
 await p.route('**/right.glb',r=>r.fulfill({path:fixture}));
 await p.goto(local);
 const run=await p.evaluate(async({reverse,model,slope})=>{
 const T=await import('three'),{GLTFLoader}=await import('./loaders/GLTFLoader.js');
 const {Tracker}=await import('./pose.js'),{Watch}=await import('./render.js');
 const W=512,H=416;
 const gl=document.createElement('canvas'),render=new T.WebGLRenderer({canvas:gl,antialias:true,preserveDrawingBuffer:true});
 render.setSize(W,H);
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-W/2,W/2,H/2,-H/2,1,4000);
 camera.position.z=1200;
 const {scene:mesh}=await new GLTFLoader().loadAsync('./right.glb');
 const skin=new T.MeshStandardMaterial({color:0xc38d70,roughness:.89,side:T.DoubleSide});
 mesh.traverse(o=>{if(o.isMesh)o.material=skin});
 const hand=new T.Group(),root=new T.Group();
 mesh.position.set(-.0391,-.0558,-.0092);hand.add(mesh);hand.rotation.set(Math.PI,-Math.PI/2,0,'YXZ');
 root.add(hand);
 const arm=new T.Mesh(new T.CylinderGeometry(1,1.22,.19,80),skin);arm.scale.set(.0263,1,.019);
 arm.position.set(.001,-.105,0);root.add(arm);
 const sun=new T.DirectionalLight(0xfffaff,2.1);sun.position.set(-5,5,4);
 scene.add(root,new T.HemisphereLight(0xfff5ec,0xffeeee,1.6),sun);
 scene.background=new T.Color(0x69717d);
 const watchCanvas=document.createElement('canvas'),watch=new Watch(watchCanvas);await watch.load();watch.resize(W,H);watch.setItem(model);
 const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});ctx.canvas.width=W;ctx.canvas.height=H;
 const worker=new Worker('./detect.js');
 const send=data=>new Promise((resolve,reject)=>{worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);worker.postMessage(data)});
 await send({});let stamp=0;
 const tracker=new Tracker(),rows=[];let last,miss=0;
 for(let f=-10;f<=140;f++){
   const rad=Math.PI/180;
   const angle=Math.max(0,90-90*Math.cos(Math.PI*Math.max(0,f)/70))*rad*(reverse?-1:1);
   const roll=angle,yaw=slope+.1*Math.sin(f*.094),pitch=.12*Math.sin(f*.067);
   root.rotation.set(pitch,roll,yaw,'ZXY');
   const scale=1420+120*Math.sin(f*.074);root.scale.setScalar(scale);root.position.set(0,-74,0);
   render.render(scene,camera);ctx.drawImage(gl,0,0);
   const frame=ctx.getImageData(0,0,W,H);
   const data=await send({frame,stamp:stamp+=1000/30});
   const pose=tracker.solve(data,ctx,true);
   const aim=new T.Vector3(0,0,1).applyQuaternion(root.quaternion);
   const center=root.localToWorld(new T.Vector3(.001,-.021,0)).add(new T.Vector3(W/2,H/2,0)).setZ(0);
   const row={f,angle:angle/rad,width:scale*.053,side:data.side?.categoryName,conf:data.side?.score};
   if(pose){
     const n=new T.Vector3(0,0,1).applyQuaternion(pose.q);
     const midpoint=pose.pos.clone().add(new T.Vector3((pose.right?1:-1)*pose.width*.66,0,0).applyQuaternion(pose.q)).setZ(0);
     const diff=midpoint.clone().sub(center);
     const across=new T.Vector3(Math.cos(yaw),Math.sin(yaw),0);
     Object.assign(row,{dx:diff.dot(across),dy:diff.dot(new T.Vector3(-across.y,across.x,0)),err:n.angleTo(aim)/rad,est:Math.atan2(n.dot(across),n.z)/rad,step:last?pose.q.angleTo(last.q)/rad:0,fit:pose.fit,size:pose.width,thickness:pose.thickness});
     last=pose;miss=0;
   }else if(++miss>=4){tracker.reset();last=null}
   rows.push(row);
   if(pose&&f%10===0)watch.draw(pose,{shift:66,size:100,mask:true,roll:0});
 }
 worker.terminate();return rows;
 },{reverse:process.argv.includes('--reverse'),model:process.argv.includes('--gold')?2:0,slope:process.argv.includes('--tilt')?.68:.17});
 const hits=run.filter(r=>r.f>=0&&r.err!=null);
 const rms=key=>Math.sqrt(hits.reduce((sum,r)=>sum+r[key]**2,0)/hits.length);
 const worst=Math.max(...hits.map(r=>r.err));
 console.log({tracked:hits.length,total:141,angleRMS:rms('err'),maxAngle:worst,lateralRMS:rms('dx'),axialRMS:rms('dy')});
 assert.ok(hits.length>=125&&rms('err')<23&&worst<65);
 assert.ok(rms('dx')<5&&rms('dy')<14);
 }finally{await browser?.close();server.kill()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
