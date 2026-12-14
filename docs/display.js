import {Vector3,Quaternion} from 'three';
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const ID=new Quaternion();
const ramp=(x,a,b)=>clamp((x-a)/(b-a),0,1);

// Camera events, worker completions and monitor refreshes run on different
// clocks. Keep the two newest observations and present at most once per tick.
// The presentation state never feeds back into the landmark tracker.
export class DisplayPose {
  constructor(){
    this.velocity=new Vector3();
    this.rotation=new Quaternion();
    this.point=new Vector3();
    this.delta=new Quaternion();
    this.turn=new Quaternion();
    this.reset();
  }
  reset(){
    this.target=this.output=null;
    this.velocity.set(0,0,0);this.rotation.identity();
    this.interval=33;this.lastTick=0;
    this.pending=false;
  }
  hold(stamp){
    this.pending=false;
    this.lastTick=0;
    this.velocity.set(0,0,0);this.rotation.identity();
    this.stamp=stamp;
    this.target=this.output;
  }
  observe(p,stamp){
    const old=this.target;
    if(old&&stamp<this.stamp)return;
    const dt=old?stamp-this.stamp:Infinity;
    if(!old||dt>140||old.right!==p.right||p.pos.distanceTo(old.pos)>p.width*.75){
      this.reset();
      this.output={...p,pos:p.pos.clone(),q:p.q.clone()};
    }else if(dt>=5){
      const size=p.width;
      const speed=this.point.subVectors(p.pos,old.pos).length()/size;
      const angle=old.q.angleTo(p.q);
      // Fade prediction at rest, on reversals and when a measurement jumps.
      const k=1-Math.exp(-dt/28);
      const valid=dt<85&&speed<.34;
      this.interval+=.23*(clamp(dt,8,66)-this.interval);
      this.point.multiplyScalar(valid?ramp(speed,.008,.035)/dt:0);
      if(this.velocity.dot(this.point)<0)this.velocity.set(0,0,0);
      this.velocity.lerp(this.point,k);
      this.delta.copy(old.q).invert().multiply(p.q);
      this.delta.slerp(ID,1-(valid&&angle<.41?ramp(angle,.016,.065)*Math.min(1,10/dt):0));
      if(this.delta.x*this.rotation.x+this.delta.y*this.rotation.y+this.delta.z*this.rotation.z<0)
        this.rotation.identity();
      this.rotation.slerp(this.delta,k);
    }
    this.target=p;this.stamp=stamp;this.pending=true;
  }
  sample(now){
    const p=this.target,out=this.output;
    if(!p||!this.pending)return null;
    // On 144/240 Hz panels use a whole number of refresh intervals.
    if(this.lastTick&&now-this.lastTick<7.65)return null;
    const dt=clamp(now-(this.lastTick||now-16),4,50);
    this.lastTick=now;
    const age=Math.max(0,now-this.stamp);
    const tau=clamp(this.interval*.63,12,24);
    const blend=1-Math.exp(-dt/tau);
    // Compensate for the smoothing time but never run far past the camera.
    // Avoid extrapolating stale motion on loss of the wrist.
    const ms=clamp(age+tau-dt*.5-this.interval*.5,0,Math.min(34,this.interval))*
      (1-ramp(age,this.interval+10,this.interval+55));
    const maxShift=.14*p.width;
    const lead=Math.min(ms,maxShift/Math.max(.0001,this.velocity.length()));
    this.point.copy(p.pos).addScaledVector(this.velocity,lead);
    const angle=this.rotation.angleTo(ID);
    const t=Math.min(ms/10,.14/Math.max(.0001,angle));
    this.turn.copy(p.q).multiply(this.delta.copy(ID).slerp(this.rotation,t));
    // A verified contour belongs to the video frame already on screen.
    // Follow it promptly, without adding prediction on top of optical flow.
    const direct=p.contour&&age<34;
    out.pos.lerp(direct?p.pos:this.point,direct?Math.max(blend,1-Math.exp(-dt/11.5)):blend);
    // Ease back into tracking after a hold, even if several camera frames
    // of rotation accumulated while the movement was being confirmed.
    out.q.rotateTowards(this.turn,Math.min(dt*.009,blend*out.q.angleTo(this.turn)));
    out.width+=blend*(p.width-out.width);
    out.thickness=(out.thickness??1)+blend*((p.thickness??1)-(out.thickness??1));
    out.contact=(out.contact??1)+blend*((p.contact??1)-(out.contact??1));
    out.stamp=p.stamp;
    if(age>this.interval+38&&out.pos.distanceTo(p.pos)<.035&&out.q.angleTo(p.q)<.0015&&
      Math.abs(out.width-p.width)<.035){
      this.pending=false;
      out.pos.copy(p.pos);out.q.copy(p.q);out.width=p.width;out.thickness=p.thickness??1;
      out.contact=p.contact??1;
    }
    return out;
  }
}
