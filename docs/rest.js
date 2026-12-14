// Look at the same camera pixels throughout a pause. A moving sample window
// would follow landmark jitter and incorrectly report motion on a still hand.
export class WristRest {
  constructor(){
    this.index=new Int32Array(23*25);
    this.base=new Float32Array(this.index.length);
    this.diff=new Float32Array(this.index.length);
    this.reset();
  }
  reset(){
    this.anchor=null;this.locked=false;this.votes=0;this.samples=0;this.drift=0;
    this.turnFrames=0;this.lastTurn=0;
  }
  begin(p,frame){
    this.reset();
    const {width:w,height:h}=frame;
    this.w=w;this.h=h;
    const axis=p.pos.clone().set(p.right?-1:1,0,0).applyQuaternion(p.q).setZ(0).normalize();
    let n=0;
    for(let i=-11;i<=11;i++)for(let j=-12;j<=12;j++){
      const x=Math.round(p.pos.x+(axis.x*j+axis.y*i)*p.width*.06);
      const y=Math.round(h-p.pos.y-(axis.y*j-axis.x*i)*p.width*.06);
      if(x<1||y<1||x>=w-1||y>=h-1)continue;
      this.index[n++]=(y*w+x)*4;
    }
    if(n<180)return false;
    this.count=n;
    this.anchor=p;
    this.read(frame.data,true);
    return false;
  }
  read(pixels,initial=false){
    const row=this.w*4;
    let mean=0;
    for(let k=0;k<this.count;k++){
      const i=this.index[k];
      let total=0;
      for(let y=i-row;y<=i+row;y+=row)
        for(let x=y-4;x<=y+4;x+=4)total+=pixels[x]+2*pixels[x+1]+pixels[x+2];
      if(initial)this.base[k]=total/36;
      const d=total/36-this.base[k];
      this.diff[k]=d;
      mean+=Math.min(28,Math.max(-28,d));
    }
    // Cancel a common exposure change, then count local changes.
    mean/=this.count;
    let sum=0,large=0;
    for(let k=0;k<this.count;k++){
      const a=Math.abs(this.diff[k]-mean);
      sum+=Math.min(a,32);
      if(a>15)large++;
    }
    return {error:sum/this.count,changed:large/this.count};
  }
  update(p,frame){
    const a=this.anchor;
    if(!a||frame.width!==this.w||frame.height!==this.h||p.stamp-this.time>220){
      this.time=p.stamp;
      return this.begin(p,frame);
    }
    this.time=p.stamp;
    const distance=a.pos.distanceTo(p.pos)/a.width;
    const turn=a.q.angleTo(p.q);
    const size=Math.abs(p.width/a.width-1);
    const {error,changed}=this.read(frame.data);
    const strong=changed>.105||error>7.5;
    const visible=strong||changed>.033||error>4.5;
    const shift=distance>.026||turn>.064||size>.034;
    const fast=distance>.065||turn>.15||size>.085;
    // Don't freeze part-way through a subtle, steadily increasing turn.
    // Check more than two frames so brief depth spikes cannot break a hold.
    this.turnFrames=turn>.018&&turn>this.lastTurn+.003?this.turnFrames+1:0;
    this.lastTurn=turn;
    const rotating=this.turnFrames>=3&&turn>.049&&(changed>.012||error>3.2||turn>.125);
    if(!this.locked){
      if(rotating||(visible&&shift)||strong||fast||a.right!==p.right)return this.begin(p,frame);
      if(++this.samples>=3&&p.stamp-a.stamp>=115)this.locked=true;
      return this.locked;
    }
    // A real move changes both appearance and geometry. Require confirmation
    // of small motions, but release on the first frame of a clear move.
    const distinct=distance>.014||turn>.04||size>.02;
    // A low-contrast surface can turn without many visible texture changes.
    // A sustained move must still unlock it. Ignore one-off pose spikes.
    const quiet=changed<.006&&error<2.6;
    const drift=quiet ? distance>.12||turn>.14||size>.085 :
      distance>.064||turn>.098||size>.054;
    this.drift=drift?this.drift+1:0;
    const evidence=(strong&&distinct)||(visible&&shift)||(turn>.07&&!quiet)||
      ((changed>.012||error>2.6)&&fast);
    this.votes=evidence?this.votes+1:0;
    const needed=strong&&fast?1:strong||fast?2:3;
    if(rotating||this.votes>=needed||this.drift>=3)return this.begin(p,frame);
    return true;
  }
}
