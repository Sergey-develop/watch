import * as T from 'three';
import {GLTFLoader} from './loaders/GLTFLoader.js';

const X=new T.Vector3(1,0,0);

// Source coordinates in pixels on the approved photographs. Only the round
// artwork below the crystal comes from a photo. Everything else uses the GLB.
const catalogue=[
  // cx, cy, diameter, steel, leather, stitching, dial trim
  [426,356,328,0xb7b8b2,'#191a1c','#55a68c',0x11684f],
  [333,374,311,0x93989f,'#19181a','#383638',0xa8b5c7],
  [423,349,332,0xbab9b6,'#171719','#302d2d',0xcdb379],
  [426,341,316,0xc3bfb9,'#171719','#e5ad28',0xd1a345],
  [306,356,352,0x747a7c,'#1c3735','#a5b1a1',0x373a38],
  [424,379,306,0x93908c,'#171618','#dbd9cd',0xb7b4af],
  [1020,635,404,0xa29d9a,'#17151a','#14bfec',0x334c77],
  [226,259,283,0xcecaca,'#78101b','#dc7973',0x9c0e18]
];
const photoSource=i=>document.getElementById('active'+i).content.querySelector('img').getAttribute('src');

// Fixed studio panels in camera space. Bake into the metal's environment
// once. Sample the same panels on the curved crystal without another pass.
const panels=`
  float strip(vec2 p,vec2 size,float feather){
    vec2 d=abs(p)-size;
    return 1.-smoothstep(-feather,feather,max(d.x,d.y));
  }
  vec3 studio(vec3 r){
    vec2 uv=mat2(.866,-.5,.5,.866)*r.xy;
    float front=smoothstep(.04,.44,r.z);
    vec3 light=mix(vec3(.055,.032,.018),vec3(.12,.16,.245),smoothstep(-.55,.8,r.y));
    light*=.35+.65*smoothstep(-.6,.6,uv.x);
    // Broad key and its narrower edge, with a dark gap between them.
    light+=vec3(1.,.959,.887)*front*(
      6.5*strip(uv-vec2(.285,.16),vec2(.067,.66),.044)
      +3.8*strip(uv-vec2(.173,.16),vec2(.007,.65),.011));
    light+=vec3(.76,.88,1.)*front*2.9*strip(uv+vec2(.48,.12),vec2(.116,.75),.105);
    light+=vec3(.91,.97,1.)*5.6*strip(vec2(r.z+.13,r.y-.12),vec2(.083,.78),.065);
    light+=vec3(1.,.84,.68)*3.2*strip(vec2(r.x+.09,r.z+.52),vec2(.72,.15),.095);
    light+=vec3(.78,.89,1.)*2.9*smoothstep(.76,.96,r.y);
    return light;
  }`;

function studioMap(renderer){
  const scene=new T.Scene();
  const box=new T.Mesh(new T.BoxGeometry(8,8,8),new T.ShaderMaterial({
    side:T.BackSide,toneMapped:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
      ${panels}
      void main(){gl_FragColor=vec4(studio(normalize(ray)),1.);}`
  }));
  scene.add(box);
  const generator=new T.PMREMGenerator(renderer);
  const reflection=generator.fromScene(scene,0).texture;
  generator.dispose();box.geometry.dispose();box.material.dispose();
  return reflection;
}

function sapphire(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec3 n; varying vec2 face;
      void main(){
        face=position.xy/.0164;
        // Blend the nearly flat centre into the bevel of the domed crystal.
        float dome=smoothstep(.72,.975,normal.z)*smoothstep(.0325,.0335,position.z);
        vec3 opticalNormal=normalize(vec3(.245*face,1.));
        n=normalMatrix*normalize(mix(normal,opticalNormal,.78*dome));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 n; varying vec2 face;
      ${panels}
      void main(){
        vec3 N=normalize(n);
        vec3 reflected=reflect(vec3(0.,0.,-1.),N);
        vec3 l=studio(reflected);
        float fresnel=.048+.8*pow(1.-clamp(N.z,0.,1.),5.);
        float peak=max(max(l.r,l.g),l.b);
        float fade=.46+.54*smoothstep(.04,.77,length(face));
        float opacity=(1.-exp(-peak*(fresnel+.070)))*fade;
        gl_FragColor=vec4(l/max(peak,.001),min(.68,opacity));
        #include <colorspace_fragment>
      }`
  });
}

// Height and albedo maps in strap coordinates, shared across the two
// halves of the band. The buckle and the leather loops are in the GLB.
function leatherMaps(i){
  const [, , , ,base,thread]=catalogue[i];
  const canvas=document.createElement('canvas'),relief=document.createElement('canvas');
  canvas.width=relief.width=128;canvas.height=relief.height=512;
  const g=canvas.getContext('2d'),h=relief.getContext('2d');
  g.fillStyle=base;g.fillRect(0,0,128,512);
  h.fillStyle='#888';h.fillRect(0,0,128,512);
  let seed=903;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let y=-32;y<530;y+=64){
    const seam=52+rand()*22;
    for(const [x,w] of [[-5,seam+4],[seam,132-seam]]){
      for(const pen of [g,h]){
        pen.beginPath();pen.roundRect(x,y,w,62,7);
        pen.strokeStyle=pen===g?'rgba(0,0,0,.26)':'#555';pen.lineWidth=2;pen.stroke();
      }
    }
  }
  for(let k=0;k<9500;k++){
    h.fillStyle=rand()>.5?'#909090':'#777';h.fillRect(rand()*128,rand()*512,1.3,1.6);
  }
  for(const x of [10,118]){
    for(const pen of [g,h]){
      pen.beginPath();pen.moveTo(x,0);pen.lineTo(x,512);
      pen.strokeStyle=pen===g?'#100e0e':'#333';pen.lineWidth=7;pen.stroke();
      pen.strokeStyle=pen===g?thread:'#ddd';pen.lineWidth=4;
      pen.setLineDash([12,4]);pen.stroke();pen.setLineDash([]);
    }
  }
  const map=new T.CanvasTexture(canvas),bumpMap=new T.CanvasTexture(relief);
  for(const tex of [map,bumpMap]){tex.wrapT=T.RepeatWrapping;tex.anisotropy=4}
  map.colorSpace=T.SRGBColorSpace;
  return {map,bumpMap};
}

// A continuous shallow relief lifts the time discs under the sapphire.
// All measurements here and on the extra case parts are in millimetres.
function dialSurface(i,mobile){
  if(i===2)return new T.CircleGeometry(16.55,96);
  const [offset,height,radius]=[
    [7.95,4,6.6],[8.6,4.4,6.8],null,[8.2,3.8,6.3],
    [8.35,3.4,5.1],[7.1,3.5,4.6],[7.4,4.8,5.4],[8.25,3,6.5]
  ][i];
  const shape=new T.RingGeometry(.0001,16.55,mobile?72:112,mobile?22:38);
  const p=shape.attributes.position;
  for(let j=0;j<p.count;j++){
    const x=p.getX(j),y=p.getY(j);
    const d=Math.hypot(Math.abs(x)-offset,y-height)/radius;
    const lip=Math.exp(-((d-1)**2)*100);
    const edge=T.MathUtils.smoothstep(16.5-Math.hypot(x,y),0,3);
    p.setZ(j,edge*(.47*Math.max(0,1-d*d)+.18*lip));
  }
  shape.computeVertexNormals();
  return shape;
}

function caseDetails(i){
  const group=new T.Group();
  if(i===2)return group;
  const metal=new T.MeshStandardMaterial({color:catalogue[i][3],metalness:.95,roughness:.18});
  const inset=new T.MeshStandardMaterial({color:0x303034,metalness:.62,roughness:.41});
  const trim=new T.MeshStandardMaterial({color:catalogue[i][6],metalness:.64,roughness:.24});
  function add(shape,x,y,z,material=metal){
    const part=new T.Mesh(shape,material);part.position.set(x,y,z);group.add(part);return part;
  }
  add(new T.TorusGeometry(16.72,.34,10,96),0,0,31.54,trim);
  if(i===4||i===5||i===6){
    for(const side of [-1,1]){
      const round=i===5;
      const shape=round?new T.SphereGeometry(4.15,24,16):new T.ConeGeometry(4.25,i===4?10.2:6.4,24);
      const ear=add(shape,side*(round?14.4:13.8),round?15.7:16.8,27.8);
      ear.scale.z=round?.78:.8;ear.rotation.z=-side*.54;
      const inner=add(shape,ear.position.x,ear.position.y,29.28,inset);
      inner.scale.set(.73,.73,.58);inner.rotation.z=ear.rotation.z;
    }
  }
  return group;
}

export class Watch {
  constructor(canvas){
    // Keep the same mode in portrait and landscape, independent of tab size.
    this.mobile=navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height)<=600;
    this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
    this.renderer.localClippingEnabled=true;
    this.horizon=new T.Plane();
    this.radialY=new T.Vector3();this.radialZ=new T.Vector3();
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.92;
    this.camera=new T.OrthographicCamera(-1,1,1,-1,.1,10000);
    this.camera.position.z=5000;
    this.scene=new T.Scene();
    this.scene.environment=studioMap(this.renderer);
    this.scene.environmentIntensity=1.12;
    const key=new T.DirectionalLight(0xffeed7,2.35);
    key.position.set(4,5,6);
    this.group=new T.Group();
    this.scene.add(key,new T.HemisphereLight(0xfffaf3,0x939fa9,.32),this.group);
    // Closed wrist proxy. Only nearer fragments of the bracelet survive the depth test.
    const tube=new T.CylinderGeometry(1,1,1,80);
    tube.rotateZ(Math.PI/2);
    this.occluder=new T.Mesh(tube,new T.MeshBasicMaterial({colorWrite:false,depthWrite:true}));
    this.occluder.scale.set(154,35.6,21.5);
    this.occluder.position.y=-1.9;
    this.occluder.renderOrder=-10;
    this.group.add(this.occluder);
    this.shadow=new T.Mesh(tube,new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec3 local;
      void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 local;
      void main(){
        float u=abs(local.x)*154.;
        float band=1.-smoothstep(5.,11.,u);
        float shell=1.-smoothstep(16.,24.,length(vec2(u,local.y*35.6-1.9)));
        gl_FragColor=vec4(.07,.025,.014,.28*max(band,shell*step(.0,local.z)));
      }`
    }));
    this.shadow.scale.copy(this.occluder.scale).multiplyScalar(1.002);
    this.shadow.position.copy(this.occluder.position);
    this.group.add(this.shadow);
    this.solid=new T.Group();
    this.group.add(this.solid);

    this.photos=new Map();
    this.variants=new Map();
    this.metals=[];
    this.crowns=new T.Group();
    this.crowns.scale.setScalar(1000);
    this.item=0;
    this.preview=new T.Euler(-.19,-.32,-.12,'YXZ');
  }
  async load(){
    const {scene}=await new GLTFLoader().loadAsync('./watch.glb');
    scene.scale.setScalar(1000);
    scene.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      m.side=T.FrontSide;
      if(m.name==='Gold'){m.metalness=.97;m.roughness=.125}
      if(m.name==='Satin'){m.metalness=.91;m.roughness=.28}
      if(m.name==='Steel'){m.metalness=.96;m.roughness=.18}
      if(m.name==='Gold'||m.name==='Satin')this.metals.push(m);
      // The reference strap is wider than the occlusion proxy. Fit the outer
      // arcs to the proxy while leaving the lugs, crystal and case untouched.
      const geo=o.geometry,p=geo.attributes.position;
      // Remove only triangles entirely inside the case, behind the opaque
      // dial. Keep the case back, bezel, lugs, crystal and texture untouched.
      if(this.mobile&&['Steel','Gold','Satin'].includes(m.name)){
        const hidden=new Uint8Array(p.count);
        for(let v=0;v<p.count;v++){
          const x=p.getX(v),y=p.getY(v),z=p.getZ(v);
          hidden[v]=z>.021&&z<.0313&&x*x+y*y<.0163*.0163;
        }
        const index=geo.getIndex().array,kept=[];
        for(let k=0;k<index.length;k+=3){
          const a=index[k],b=index[k+1],c=index[k+2];
          if(!hidden[a]||!hidden[b]||!hidden[c])kept.push(a,b,c);
        }
        geo.setIndex(kept);
      }
      const leather=m.name==='Leather';
      const uv=[];
      for(let j=0;j<p.count;j++){
        const x=p.getX(j)*1000,y=p.getY(j)*1000,z=p.getZ(j)*1000;
        if(leather){
          const angle=Math.atan2((y+1.9)/40.8,z/24.8);
          uv.push(.5+x/14.5,2*angle/Math.PI);
          // Widen each end between the lugs and wrap it onto the spring bar.
          const end=T.MathUtils.smoothstep(z,14,23)*(1-T.MathUtils.smoothstep(Math.abs(y),22,30));
          p.setX(j,x*(1+.28*end)/1000);
          p.setY(j,(y-Math.sign(y)*2.1*end)/1000);
        }
        if(leather||z<0){
          const dy=y+1.9;
          const tension=T.MathUtils.smoothstep(Math.abs(dy),23,40.8);
          p.setY(j,p.getY(j)-dy*tension*.089/1000);
          if(z<0)p.setZ(j,z*.93/1000);
        }
      }
      if(leather){
        geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        this.leather=m;
        m.clippingPlanes=[this.horizon];m.color.set(0xffffff);
        m.roughness=.55;m.bumpScale=.000125;m.envMapIntensity=.55;
      }
      if(m.name==='Crystal'){
        o.material=sapphire();
        o.renderOrder=3;
      }
      // The opaque dial hides the reference mechanism. Skip those draws.
      if(['Bridge','Onyx','RubyRed','HourDisc','MinuteDisc'].includes(m.name))o.visible=false;
      if(m.name==='Gold'||m.name==='Satin'){
        // Separate the two winding crowns from the grouped GLB surface.
        // On animal cases a single crown sits at the six o'clock lug.
        const index=geo.getIndex(),body=[],crowns=[];
        for(let j=0;j<index.count;j+=3){
          const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
          const isCrown=Math.max(Math.abs(p.getX(a)),Math.abs(p.getX(b)),Math.abs(p.getX(c)))>.02004;
          (isCrown?crowns:body).push(a,b,c);
        }
        geo.setIndex(body);
        const part=new T.BufferGeometry();
        part.setAttribute('position',p);part.setAttribute('normal',geo.attributes.normal);
        part.setIndex(crowns);
        this.crowns.add(new T.Mesh(part,m));
      }
    });
    for(const dir of [-1,1]){
      const pin=new T.Mesh(new T.CylinderGeometry(.9,.9,21.5,20),this.metals[1]);
      pin.rotation.z=Math.PI/2;
      pin.position.set(0,21.65*dir,24.5);
      this.solid.add(pin);
    }
    this.bottomCrown=new T.Mesh(new T.CylinderGeometry(3.35,3.35,2.7,32),this.metals[0]);
    this.bottomCrown.position.set(0,-21.2,25);
    this.solid.add(this.crowns,this.bottomCrown,scene);
    this.loaded=true;
    this.setItem(this.item);
  }
  variant(i){
    if(this.variants.has(i))return this.variants.get(i);
    const [cx,cy,d]=catalogue[i];
    const group=caseDetails(i);
    let finish;
    const ready=new Promise(resolve=>{finish=resolve});
    const texture=new T.TextureLoader().load(photoSource(i),map=>{
      const {width:w,height:h}=map.image;
      // The video layer is mirrored. Reverse U on the dial only.
      map.repeat.set(-d/w,d/h);
      map.offset.set((cx+d/2)/w,1-(cy+d/2)/h);
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=4;
      face.visible=true;
      finish(true);
    },undefined,()=>{
      this.variants.delete(i);
      this.photos.delete(i);
      finish(false);
    });
    const material=new T.MeshLambertMaterial({map:texture,color:0x808080,emissiveMap:texture,
      emissive:0xd9d9d9,toneMapped:false});
    const face=new T.Mesh(dialSurface(i,this.mobile),material);
    face.position.z=31.35;
    face.visible=false;
    group.add(face);
    this.photos.set(i,face);
    const variant={group,skin:leatherMaps(i),ready};
    this.variants.set(i,variant);
    return variant;
  }
  setItem(i){
    this.item=i;
    if(!this.loaded)return;
    const variant=this.variant(i);
    if(this.active===variant)return;
    if(this.active)this.solid.remove(this.active.group);
    this.active=variant;
    this.solid.add(variant.group);
    this.crowns.visible=i!==4&&i!==5&&i!==6;
    this.bottomCrown.visible=!this.crowns.visible;
    for(const metal of this.metals)metal.color.set(catalogue[i][3]);
    Object.assign(this.leather,variant.skin);
    this.leather.needsUpdate=true;
  }

  resize(w,h,ratio=1){
    this.renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false);
    Object.assign(this.camera,{left:0,right:w,top:h,bottom:0});
    this.camera.updateProjectionMatrix();this.w=w;this.h=h;
  }
  draw(pose,options,demo=false){
    const g=this.group;
    g.visible=!!pose||demo;
    this.shadow.visible=this.occluder.visible=!demo&&options.mask;
    this.horizon.constant=1e6;
    if(demo){
      g.position.set(this.w/2,this.h/2,0);
      g.scale.setScalar(Math.min(this.h/115,this.w/95));
      g.rotation.copy(this.preview);
    }else if(pose){
      const offset=pose.width*options.shift/100*(pose.right?1:-1);
      g.position.copy(pose.pos).addScaledVector(X.clone().applyQuaternion(pose.q),offset);
      g.quaternion.copy(pose.q);
      g.rotateX((options.flip?Math.PI:0)+options.roll*Math.PI/180);
      // Turn the whole watch about the dial normal after anchoring the strap.
      // The wrist axis and the outward-facing side stay unchanged.
      g.rotateZ(Math.PI);
      g.scale.setScalar(pose.width/71*options.size/100);
      g.scale.y*=pose.contact??1;
      g.scale.z*=(pose.thickness??1)*(pose.contact??1);
      if(options.mask){
        // A ray tangent to the elliptic cross-section separates the visible
        // leather from its far side. Reject the back even where a flared
        // strap would protrude past the depth proxy's silhouette.
        const y=this.radialY.set(0,1,0).applyQuaternion(g.quaternion);
        const z=this.radialZ.set(0,0,1).applyQuaternion(g.quaternion);
        const n=this.horizon.normal.copy(y).multiplyScalar(y.z/(35.6*g.scale.y)**2)
          .addScaledVector(z,z.z/(21.5*g.scale.z)**2).normalize();
        this.horizon.constant=-n.dot(g.position)+1.2*g.scale.x;
      }
      // Centre the bracelet's inner ellipse, rather than the dial's origin.
      g.translateY(1.9*g.scale.y);
    }
    this.renderer.render(this.scene,this.camera);
  }
}
