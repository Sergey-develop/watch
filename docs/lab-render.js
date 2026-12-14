import * as T from 'three';
import {GLTFLoader} from './loaders/GLTFLoader.js';
import {RoomEnvironment} from './environments/RoomEnvironment.js';

const X=new T.Vector3(1,0,0);
export class Watch {
  constructor(canvas){
    this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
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
    for(const sign of [-1,1]){
      const pin=new T.Mesh(new T.CylinderGeometry(.8,.8,21,16),
        new T.MeshStandardMaterial({color:0xb88642,metalness:.85,roughness:.3}));
      pin.rotation.z=Math.PI/2;pin.position.set(0,22.05*sign,23.1);
      this.group.add(pin);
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
    this.group.add(scene);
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
      g.translateY(1.9*g.scale.x);
    }
    this.renderer.render(this.scene,this.camera);
  }
}
