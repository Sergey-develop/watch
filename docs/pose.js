import {Vector3,Matrix4,Quaternion} from 'three';
const V=(x,y,z=0)=>new Vector3(x,y,z);
const clamp=(v,lo,hi)=>Math.min(Math.max(v,lo),hi);
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
const middle=p=>p[9].clone().add(p[13]).addScaledVector(p[5],.5).addScaledVector(p[17],.5).multiplyScalar(1/3);
const span=p=>p[17].clone().sub(p[5]).addScaledVector(p[13].clone().sub(p[9]),.6).multiplyScalar(1/1.2);

// Search for paired colour edges on cross-sections proximal to landmark 0.
// No fixed skin colour. Reject unilateral edges, sleeves and inconsistent width.
function edges(ctx,wrist,forward,estimate){
  const {width:w,height:h}=ctx.canvas;
  const r=Math.ceil(1.3*estimate), x=Math.max(0,Math.floor(wrist.x-r)), y=Math.max(0,Math.floor(h-wrist.y-r));
  const W=Math.min(w-x,2*r), H=Math.min(h-y,2*r);
  if(W<=0||H<=0)return null;
  const pixels=ctx.getImageData(x,y,W,H).data;
  const across=V(forward.y,-forward.x);
  const hits=[];
  for(const dist of [.11,.24,.37,.50,.63,.76]){
    const center=wrist.clone().addScaledVector(forward,-dist*estimate);
    function sample(s){
      const i=Math.round(center.x+s*across.x-x), j=Math.round(h-center.y-s*across.y-y);
      return i<0||i>=W||j<0||j>=H?-1:(j*W+i)*4;
    }
    function find(sign){
      let best=19,result=null;
      const step=Math.max(1,estimate*.018);
      for(let d=estimate*.22;d<estimate*.83;d+=step){
        const a=sample(sign*(d-step*1.6)),b=sample(sign*(d+step*1.6));
        if(a<0||b<0)continue;
        let delta=0;
        for(let i=0;i<3;i++) delta+=Math.abs(pixels[a+i]-pixels[b+i])/3;
        const score=delta/(1+8*(d/estimate-.5)**2);
        if(score>best){best=score;result=d}
      }
      return result;
    }
    const l=find(-1),rr=find(1);
    if(l&&rr&&l+rr>.66*estimate&&l+rr<1.38*estimate)
      hits.push({dist,offset:(rr-l)/2,width:rr+l});
  }
  if(hits.length<3)return null;
  const width=median(hits.map(a=>a.width));
  const good=hits.filter(a=>Math.abs(a.width-width)<.12*estimate);
  if(good.length<3)return null;
  const slopes=[];
  for(const a of good)for(const b of good)if(a.dist-b.dist>.2)
    slopes.push((a.offset-b.offset)/(estimate*(a.dist-b.dist)));
  const slope=clamp(median(slopes)||0,-.46,.46);
  const intercept=median(good.map(a=>a.offset-slope*estimate*a.dist));
  if(good.filter(a=>Math.abs(a.offset-intercept-slope*estimate*a.dist)<.065*estimate).length<3)return null;
  return {width,across,slope,intercept};
}

export class Tracker {
  reset(){this.last=null;this.side=null;this.votes=0}
  solve(data,ctx,refine){
    const {points,world,side,stamp}=data;
    if(!points||!world||!side)return null;
    const {width:w,height:h}=ctx.canvas;
    // Image coordinates in px, y up, z toward camera.
    const p=points.map(a=>V(a.x*w,(1-a.y)*h,-a.z*w));
    const m=world.map(a=>V(a.x,-a.y,-a.z));
    const wrist=p[0].clone().setZ(0);
    const long=middle(p).sub(p[0]),wide=span(p);
    const axis=long.clone().setZ(0);
    const length=axis.length(),breadth=wide.clone().setZ(0).length();
    if(length<Math.max(14,.022*w)||wrist.x<0||wrist.y<0||wrist.x>w||wrist.y>h)return null;
    axis.normalize();
    const depth=middle(m).sub(m[0]).normalize().z;
    const pitch=clamp(depth*.40+long.clone().normalize().z*.32,-.6,.6);
    const direction=axis.clone().multiplyScalar(Math.sqrt(1-pitch*pitch)).setZ(pitch);
    const cross=span(m).normalize();
    const dz=clamp(cross.z*.65+wide.clone().normalize().z*.35,-.985,.985);
    const sideAxis=wide.clone().setZ(0).normalize().multiplyScalar(Math.sqrt(1-dz*dz)).setZ(dz);
    const normal=sideAxis.clone().cross(direction);
    if(normal.length()<.23)return null;
    normal.normalize();
    const along=length/Math.sqrt(1-pitch*pitch)*.76;
    const across=breadth/Math.max(.45,Math.sqrt(1-dz*dz))*1.02;
    let width=along+(clamp(across,.68*along,1.35*along)-along)*.58*(1-dz*dz);
    if(!Number.isFinite(width)||width<14||width>.65*Math.max(w,h))return null;
    const aspect=Math.sqrt(.40+.60*normal.z**2);
    const fit=refine?edges(ctx,wrist,axis,width*aspect):null;
    if(fit){
      wrist.addScaledVector(fit.across,fit.intercept*.85);
      direction.addScaledVector(fit.across,-fit.slope*.8).normalize();
      width+=.73*(fit.width/aspect-width);
    }
    if(!this.last||stamp-this.last.stamp>260||this.last.pos.distanceTo(wrist)>width*1.45)this.reset();
    const label=side.categoryName;
    if(!this.side)this.side=label;
    this.votes=label!==this.side&&side.score>.78?this.votes+1:0;
    if(this.votes>=4){this.side=label;this.votes=0;this.last=null}
    const right=this.side==='Right';
    if(!right)normal.negate();
    const x=direction.clone().multiplyScalar(right?-1:1);
    const y=normal.clone().cross(x).normalize();
    const z=x.clone().cross(y).normalize();
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
    const prev=this.last;
    if(prev){
      const dt=clamp(stamp-prev.stamp,6,120)/1000;
      const alpha=(base,speed)=>1-Math.exp(-dt*(base+speed));
      const speed=wrist.distanceTo(prev.pos)/width/dt;
      wrist.lerp(prev.pos,1-alpha(10,16*speed));
      const angle=prev.q.angleTo(q);
      q.slerp(prev.q,1-alpha(8,angle/dt*5));
      width=prev.width+(width-prev.width)*alpha(7,Math.abs(Math.log(width/prev.width))/dt*6);
    }
    return this.last={pos:wrist,width,q,right,stamp,fit:!!fit};
  }
}
