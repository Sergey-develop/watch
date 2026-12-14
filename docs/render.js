import * as T from 'three';
import {GLTFLoader} from './loaders/GLTFLoader.js';
import {RoomEnvironment} from './environments/RoomEnvironment.js';

const X=new T.Vector3(1,0,0);
// The approved active thumbnails in Figma are the source for every dial.
// Crop coordinates in pixels: left, top, right, bottom, dial centre Y.
const catalogue=[
  [191,58,658,779,355],[93,79,573,842,390],
  [195,55,650,778,349],[199,58,650,780,350],
  [83,15,528,885,368],[228,64,618,794,376],
  [768,245,1272,1163,648],[23,0,430,614,259]
];
const photoSource=i=>document.getElementById('active'+i).content.querySelector('img').getAttribute('src');
export class Watch {
  constructor(canvas){
    this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
    this.renderer.localClippingEnabled=true;
    this.horizon=new T.Plane();
    this.radialY=new T.Vector3();this.radialZ=new T.Vector3();
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.92;
    this.camera=new T.OrthographicCamera(-1,1,1,-1,.1,10000);
    this.camera.position.z=5000;
    this.scene=new T.Scene();
    const env=new RoomEnvironment();
    const pmrem=new T.PMREMGenerator(this.renderer);
    this.scene.environment=pmrem.fromScene(env,.04).texture;
    this.scene.environmentIntensity=1.03;
    env.dispose();pmrem.dispose();
    const key=new T.DirectionalLight(0xffeed9,2.1);
    key.position.set(-4,6,6);
    this.group=new T.Group();
    this.scene.add(key,new T.HemisphereLight(0xfffaf3,0x939fa9,.65),this.group);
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
    // The Figma photographs end at the sides of the wrist.
    // Continue the band around the underside with a simple elliptical arc.
    const band=new T.CylinderGeometry(1,1,20,96,1,true,Math.PI/2-.025,Math.PI+.05);
    band.rotateZ(Math.PI/2);
    this.band=new T.Mesh(band,new T.MeshStandardMaterial({roughness:.9,clippingPlanes:[this.horizon]}));
    this.band.scale.set(1,37,22.7);
    this.band.position.y=-1.9;
    this.group.add(this.band);
    // The source photos show only the dial side. Give the reverse a simple
    // curved keeper and a buckle so the band has a visible point of rotation.
    this.fastener=new T.Group();
    this.fastener.position.y=-1.9;
    this.group.add(this.fastener);
    this.hardware=new T.MeshStandardMaterial({metalness:.86,roughness:.27,clippingPlanes:[this.horizon]});
    this.keeper=new T.MeshStandardMaterial({roughness:.78,clippingPlanes:[this.horizon]});
    const surface=(x,a,h)=>new T.Vector3(x,(37+h)*Math.sin(a),-(22.7+h)*Math.cos(a));
    const bar=(path,r,material)=>{
      const curve=new T.CatmullRomCurve3(path);
      this.fastener.add(new T.Mesh(new T.TubeGeometry(curve,24,r,10,false),material));
    };
    bar([surface(-10,.15,.4),surface(-10,0,1.2),surface(-9,-.15,1.3),
      surface(0,-.17,1.3),surface(9,-.15,1.3),surface(10,0,1.2),surface(10,.15,.4)],1,this.hardware);
    bar([surface(-10,.15,.5),surface(0,.15,.5),surface(10,.15,.5)],.8,this.hardware);
    bar([surface(0,.15,1),surface(0,0,1.8),surface(0,-.18,2.1)],.65,this.hardware);
    for(const a of [.32,.58]){
      const loop=new T.CylinderGeometry(1,1,21,10,1,true,Math.PI-a-.055,.11);
      loop.rotateZ(Math.PI/2);
      const keeper=new T.Mesh(loop,this.keeper);
      keeper.scale.set(1,38.2,24.1);
      this.fastener.add(keeper);
    }
    // Physical side wall behind the transparent front photo. The lowest
    // ring intersects the wrist proxy so the case rests on the surface.
    const section=[[0,20.9],[16,20.9],[18.9,21.6],[19.9,22.7],
      [20,26.8],[19.65,27.15],[19.9,27.65],[19.7,28.5],[19.3,29],[0,29]];
    const wall=new T.LatheGeometry(section.map(([r,z])=>new T.Vector2(r,z)),96);
    wall.rotateX(Math.PI/2);
    this.caseSide=new T.Mesh(wall,new T.MeshStandardMaterial({metalness:.78,roughness:.29}));
    this.caseSide.position.y=-1.9;
    this.group.add(this.caseSide);
    this.photos=new Map();
    this.item=0;
    for(const sign of [-1,1]){
      const pin=new T.Mesh(new T.CylinderGeometry(.8,.8,21,16),
        new T.MeshStandardMaterial({color:0xaaa9a5,metalness:.85,roughness:.3}));
      pin.rotation.z=Math.PI/2;pin.position.set(0,22.05*sign,23.1);
      this.solid.add(pin);
    }
    this.preview=new T.Euler(-.19,-.32,-.12,'YXZ');
  }
  async load(){
    const {scene}=await new GLTFLoader().loadAsync('./watch.glb');
    scene.scale.setScalar(1000);
    scene.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      m.side=T.FrontSide;
      if(m.name==='Gold'||m.name==='Satin')m.color.set(0xbab9b6);
      if(m.name==='Leather'){
        m.clippingPlanes=[this.horizon];
        m.color.set(0x171719);
      }
      if(m.name==='Crystal'){
        m.transparent=true;m.opacity=.115;m.depthWrite=false;m.roughness=.08;
      }
      if(m.name.endsWith('Disc')){
        // Procedural markings for the two absent JPG dial maps.
        const x=m.name==='HourDisc'?-8.07:7.95;
        const uv=[],a=o.geometry.attributes.position;
        for(let i=0;i<a.count;i++)uv.push(.5+(a.getX(i)*1000-x)/12.9,.5-(a.getY(i)*1000-3.68)/12.9);
        o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        const c=document.createElement('canvas');c.width=c.height=512;
        const g=c.getContext('2d');
        g.fillStyle='#efe2c4';g.fillRect(0,0,512,512);g.translate(256,256);
        g.rotate(x<0?.94:-.95);
        g.fillStyle='#241b17';g.textAlign='center';g.textBaseline='middle';g.font='bold 54px Georgia';
        for(let i=0;i<12;i++){
          g.fillText(String(x<0?i||12:i*5).padStart(x>0?2:1,'0'),0,-184);
          g.fillRect(-3,-241,6,17);g.rotate(Math.PI/6);
        }
        g.beginPath();g.arc(0,0,79,0,Math.PI*2);g.fill();
        m.map=new T.CanvasTexture(c);m.map.flipY=false;m.map.colorSpace=T.SRGBColorSpace;
        m.color.set(0xffffff);m.metalness=.13;
      }
    });
    // Keep the supplied case, crystal, strap and clasp. The original model
    // lacks two dial maps. Place the matching Figma dial under the crystal.
    const dial=new T.TextureLoader().load(photoSource(2),map=>{
      map.colorSpace=T.SRGBColorSpace;
      map.repeat.set(-332/850,332/850);
      map.offset.set((423+166)/850,1-(349+166)/850);
      face.visible=true;
    });
    const face=new T.Mesh(new T.CircleGeometry(16.55,96),
      new T.MeshBasicMaterial({map:dial,toneMapped:false}));
    face.position.z=31.35;
    face.visible=false;
    this.solid.add(face);
    this.solid.add(scene);
    this.loaded=true;
    this.setItem(this.item);
  }
  setItem(i){
    this.item=i;
    this.solid.visible=!!this.loaded&&i===2;
    this.band.visible=!this.solid.visible;
    this.fastener.visible=this.band.visible;
    this.caseSide.visible=!this.solid.visible;
    this.caseSide.material.color.set(i===2?0xc99a52:i===5?0x474542:0xc2bdb3);
    this.hardware.color.copy(this.caseSide.material.color);
    this.keeper.color.set(i===7?0x721821:i===4?0x263936:0x1d1b1b);
    for(const m of this.photos.values())m.visible=false;
    if(this.solid.visible)return;
    const [l,t,r,b,cy]=catalogue[i];
    if(!this.photos.has(i)){
      const tex=new T.TextureLoader().load(photoSource(i),map=>{
        const {width:w,height:h}=map.image;
        // Compensate for the mirrored video so the dial stays readable.
        map.repeat.set((l-r)/w,(b-t)/h);
        map.offset.set(r/w,1-b/h);
        map.colorSpace=T.SRGBColorSpace;
      });
      // Bend only the strap. Keep the centre of the watch face flat.
      // The product photos have unequal strap lengths. Keep the centre
      // of the dial over the same physical point for every selection.
      const shape=new T.PlaneGeometry(46,84,1,84);
      const a=shape.attributes.position;
      for(let j=0;j<a.count;j++){
        const y=a.getY(j),u=Math.abs(y),sign=Math.sign(y);
        const wrap=Math.max(0,(u-21)/21);
        const start=Math.asin(21/37);
        const angle=start+wrap*(Math.PI/2-start);
        const rim=cy-sign*21*(r-l)/46;
        const src=u<=21?cy-y*(r-l)/46:rim+.79*wrap*((y>0?t:b)-rim);
        shape.attributes.uv.setY(j,(b-src)/(b-t));
        a.setY(j,sign*(u<=21?u:37*Math.sin(angle))-1.9);
        a.setZ(j,22.7*Math.cos(angle)+(29.35-22.7*Math.cos(start))*(1-wrap)**4);
      }
      const photo=new T.Mesh(shape,new T.MeshBasicMaterial({
        map:tex,transparent:true,toneMapped:false,depthWrite:false
      }));
      photo.renderOrder=2;
      this.photos.set(i,photo);this.group.add(photo);
    }
    const face=this.photos.get(i);
    face.visible=true;
    // Continue the material using an interior strip of this watch's strap.
    // Mirror each repeat at the fold so there is no abrupt texture seam.
    const half=[.204,.20,.20,.202,.227,.232,.228,.201][i];
    const rim=cy+21*(r-l)/46;
    const {position,uv}=this.band.geometry.attributes;
    for(let k=0;k<uv.count;k++){
      const fold=Math.abs((k%97)%32-16)/16;
      uv.setXY(k,.5+position.getX(k)*half/10,(b-rim)*(.76-.55*fold)/(b-t));
    }
    uv.needsUpdate=true;
    this.band.scale.x=46*half/10;
    this.fastener.scale.x=this.band.scale.x;
    this.band.material.map=face.material.map;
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
