import {Vector3,Matrix4,Quaternion} from 'three';
const V=(x,y,z=0)=>new Vector3(x,y,z);
const clamp=(v,lo,hi)=>Math.min(Math.max(v,lo),hi);
function median(a){
  if(!a.length)return 0;
  a.sort((x,y)=>x-y);
  return (a[(a.length-1)>>1]+a[a.length>>1])*.5;
}
const gain=(dt,rate)=>1-Math.exp(-dt*rate);
const ramp=(n,a,b)=>clamp((n-a)/(b-a),0,1);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const depthRatio=21.5/35.6;
const middle=p=>p[9].clone().add(p[13]).addScaledVector(p[5],.5).addScaledVector(p[17],.5).multiplyScalar(1/3);
const span=p=>p[17].clone().sub(p[5]).addScaledVector(p[13].clone().sub(p[9]),.6).multiplyScalar(1/1.2);

// Estimate the palm plane independently of the model-space depth prediction.
// The thumb base sits out of the plane of the metacarpals. Its projected
// displacement relative to the index/pinky span resolves the two possible
// directions of twist when the fingers overlap. Ignore the movable thumb tip.
function palmRoll(p,lateral,front,length,hand,wide,real){
  const image=wide.clone().normalize();
  const c=image.dot(lateral),s=image.dot(front);
  const cosWorld=real.dot(lateral),sinWorld=real.dot(front);
  const root=p[0].clone().sub(p[1]);
  const span=p[17].clone().sub(p[5]).dot(lateral);
  const rootLength=root.length()/length;
  if(rootLength<.13||rootLength>1.1){
    const x=.65*cosWorld+.35*c,y=.65*sinWorld+.35*s;
    return Math.hypot(x,y)<.23?null:{angle:Math.atan2(y,x),cue:0};
  }
  const projected=clamp(span/(.76*length),-1,1);
  const thumb=clamp(-hand*(root.dot(lateral)-.55*span)/(.29*length),-1,1);
  // Use world depth only as supporting evidence. It can reverse sign
  // while all the 2D joints still describe a continuous rotation.
  const depth=.85*s+.15*sinWorld;
  const agree=1-ramp(Math.abs(thumb-depth),.4,1.15);
  const weight=.22+.32*agree;
  const cue=depth*(1-weight)+thumb*weight;
  const edge=ramp(1-Math.abs(projected),.12,.8);
  const direction=Math.sign(cue||s||thumb);
  const sin=direction*Math.max(Math.abs(cue),edge*Math.sqrt(1-projected**2));
  // When the palm is in profile the network may artificially separate
  // occluded knuckles. Extended fingers supply a second span estimate.
  const tip=p[20].clone().sub(p[8]).dot(lateral)/length;
  const extended=Math.min(...[8,12,16,20].map(i=>p[i].distanceTo(p[0])))/length;
  const overlap=ramp(extended,1.35,1.65)*(1-ramp(Math.abs(tip),.1,.55))*
    ramp(Math.abs(s),.52,.83)*(1-ramp(Math.abs(projected),.48,.78));
  const cos=(projected*.73+c*.27)*(1-.68*overlap);
  if(Math.hypot(cos,sin)<.2)return null;
  return {angle:Math.atan2(sin,cos),cue:thumb*agree,projected};
}

// Search for paired colour edges on cross-sections proximal to landmark 0.
// No fixed skin colour. Reject unilateral edges, sleeves and inconsistent width.
function crop(ctx,wrist,estimate){
  const {width:w,height:h}=ctx.canvas;
  if(ctx.frame)return {x:0,y:0,W:w,H:h,h,pixels:ctx.frame.data};
  const r=Math.ceil(1.3*estimate), x=Math.max(0,Math.floor(wrist.x-r)), y=Math.max(0,Math.floor(h-wrist.y-r));
  const W=Math.min(w-x,2*r), H=Math.min(h-y,2*r);
  if(W<=0||H<=0)return null;
  return {x,y,W,H,h,pixels:ctx.getImageData(x,y,W,H).data};
}

function edges(tile,wrist,forward,estimate,profile=false){
  const {pixels,x,y,W,H,h}=tile;
  const across=V(forward.y,-forward.x);
  const hits=[];
  for(const dist of [.12,.21,.30,.39,.48,.57,.66,.75,.84]){
    const center=wrist.clone().addScaledVector(forward,-dist*estimate);
    function sample(s){
      const i=Math.round(center.x+s*across.x-x), j=Math.round(h-center.y-s*across.y-y);
      return i<0||i>=W||j<0||j>=H?-1:(j*W+i)*4;
    }
    function find(sign){
      let best=profile?5:19,result=null;
      const step=Math.max(1,estimate*.011);
      for(let d=estimate*(profile?.06:.22);d<estimate*(profile?1.12:.83);d+=step){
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
  if(hits.length<4)return null;
  const width=median(hits.map(a=>a.width));
  const good=hits.filter(a=>Math.abs(a.width-width)<.12*estimate);
  if(good.length<4)return null;
  const slopes=[];
  for(const a of good)for(const b of good)if(a.dist-b.dist>.2)
    slopes.push((a.offset-b.offset)/(estimate*(a.dist-b.dist)));
  const slope=clamp(median(slopes)||0,-.68,.68);
  const intercept=median(good.map(a=>a.offset-slope*estimate*a.dist));
  const valid=good.filter(a=>Math.abs(a.offset-intercept-slope*estimate*a.dist)<.055*estimate);
  if(valid.length<4)return null;
  // Width measured along an oblique scan exceeds the normal section.
  const spread=median(valid.map(a=>Math.abs(a.offset-intercept-slope*estimate*a.dist)));
  if(profile&&(valid.length<6||spread>.026*estimate||Math.abs(slope)>.36))return null;
  const quality=Math.min(1,valid.length/7)*(1-.55*ramp(spread/estimate,.008,.045));
  return {width:median(valid.map(a=>a.width))/Math.hypot(1,slope),slope,intercept,quality};
}

// Measure across the actual band, not the wrist landmark. The two sections
// can differ appreciably on a tapered arm, especially close to the camera.
function bandSection(tile,center,axis,width,expected,proximal=false){
  const {pixels,x,y,W,H,h}=tile;
  const sample=(u,v)=>{
    const i=Math.round(center.x+u*axis.y+v*axis.x-x);
    const j=Math.round(h-center.y+u*axis.x-v*axis.y-y);
    return i<0||j<0||i>=W||j>=H?-1:(j*W+i)*4;
  };
  const step=Math.max(1,width*.009);
  const sides=[];
  for(const sign of [-1,1]){
    const hits=[];
    for(let k=-4;k<=4;k++){
      const v=(proximal?k-4:k)*width*.045;
      let peak=12,at=0;
      for(let d=width*.10;d<width*.84;d+=step){
        const a=sample(sign*(d-step),v),b=sample(sign*(d+step),v);
        if(a<0||b<0)continue;
        const diff=Math.abs(pixels[a]-pixels[b])+Math.abs(pixels[a+1]-pixels[b+1])+Math.abs(pixels[a+2]-pixels[b+2]);
        const score=diff/(1+4*((d-expected*.5)/width)**2);
        if(score>peak){peak=score;at=d}
      }
      if(at)hits.push(at);
    }
    if(hits.length<5)return null;
    const d=median(hits);
    if(hits.filter(a=>Math.abs(a-d)<width*.061).length<5)return null;
    sides.push(d);
  }
  const span=sides[0]+sides[1];
  if(span<.48*width||span>1.25*width)return null;
  return {span,offset:(sides[1]-sides[0])*.5};
}

// Estimate the displacement of textured patches on the wrist, independently
// of the hand network. A match always starts at the last measured frame.
function motion(ref,tile){
  if(!ref?.tile||!tile)return null;
  const old=ref.tile, size=ref.width, step=Math.max(1,Math.round(size*.035));
  const axis=ref.axis, across=V(axis.y,-axis.x);
  const matches=[];
  const luma=(t,i)=>t.pixels[i]+2*t.pixels[i+1]+t.pixels[i+2];
  for(const d of [-.54,-.22,.13]){
    for(const side of [-.31,0,.31]){
      const pt=ref.pos.clone().addScaledVector(axis,d*size).addScaledVector(across,side*size*ref.aspect);
      const x=Math.round(pt.x),y=Math.round(old.h-pt.y);
      const a=x-old.x,b=y-old.y,c=x-tile.x,e=y-tile.y;
      if(Math.min(a,b,old.W-1-a,old.H-1-b)<step*4||
        Math.min(c,e,tile.W-1-c,tile.H-1-e)<step*10)continue;
      const vals=new Int16Array(81),offsets=new Int32Array(81);
      let total=0,k=0;
      for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++,k++){
        offsets[k]=4*(j*step*tile.W+i*step);
        total+=vals[k]=luma(old,4*((b+j*step)*old.W+a+i*step));
      }
      let contrast=0;
      for(const v of vals)contrast+=Math.abs(v-total/81);
      if(contrast<81*4*4)continue;
      let cost=Infinity,dx=0,dy=0;
      function score(u,v){
        const base=4*((e+v)*tile.W+c+u);
        let sum=0;
        for(let i=0;i<81;i++)sum+=luma(tile,base+offsets[i]);
        const diff=(sum-total)/81;
        let err=(Math.abs(u)+Math.abs(v))*20/step;
        for(let i=0;i<81&&err<cost;i++)err+=Math.abs(luma(tile,base+offsets[i])-vals[i]-diff);
        if(err<cost){cost=err;dx=u;dy=v}
      }
      score(0,0);
      if(cost<81*4*3.2){matches.push(V(0,0));continue}
      for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++)score(i*step,j*step);
      for(let s=step;s>1;){
        s=Math.ceil(s/2);
        const x0=dx,y0=dy;
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)score(x0+i*s,y0+j*s);
      }
      if(cost<contrast*.58)matches.push(V(dx,-dy));
    }
  }
  if(matches.length<3)return null;
  const delta=V(median(matches.map(a=>a.x)),median(matches.map(a=>a.y)));
  const agree=matches.filter(m=>m.distanceTo(delta)<Math.max(1.6,size*.038));
  if(agree.length<3||agree.length<matches.length*.55)return null;
  return delta;
}

export class Tracker {
  // Keep the displayed band centre stable while rolling. The anchor used by
  // the landmark solver stays independent, so scale errors don't accumulate.
  stabilize(p,stamp){
    const toward=V(p.right?-1:1,0,0).applyQuaternion(p.q);
    const center=p.pos.clone().addScaledVector(toward,-.66*p.width);
    const prev=this.bandMotion;
    if(prev&&prev.right===p.right&&stamp>=prev.stamp&&stamp-prev.stamp<220&&center.distanceTo(prev.center)<.82*p.width){
      const dt=clamp(stamp-prev.stamp,6,70)/1000;
      const spin=p.q.angleTo(prev.q);
      const turning=Math.max(prev.turning*Math.exp(-dt/.27),ramp(spin,.012,.05));
      const delta=center.clone().sub(prev.center);
      const move=center.clone().sub(prev.raw);
      const axis=toward.clone().setZ(0).normalize(),side=V(axis.y,-axis.x);
      const raw=center.clone();
      for(const dir of [axis,side]){
        const along=dir===axis;
        const v=delta.dot(dir);
        const speed=move.dot(dir)/p.width;
        const sustained=Math.sign(speed)===Math.sign(prev.velocity.dot(dir))?Math.min(Math.abs(speed),Math.abs(prev.velocity.dot(dir))):0;
        const free=Math.max(1-ramp(turning,.1,.56),ramp(sustained,.12,.24),ramp(Math.abs(v)/p.width,.37,.71));
        const lim=dt*p.width*((along?1.05:1.45)+10*free);
        const response=free>=.99?1:gain(dt,(along?12:21)+100*free);
        const step=clamp(v*response,-lim,lim);
        center.addScaledVector(dir,step-v);
      }
      this.bandMotion={center,raw,velocity:move.divideScalar(p.width),q:p.q,stamp,turning,right:p.right};
      return {...p,pos:center.clone().addScaledVector(toward,.66*p.width)};
    }
    this.bandMotion={center,raw:center,velocity:V(0,0),q:p.q,stamp,turning:0,right:p.right};
    return p;
  }
  reset(){
    this.bandMotion=null;
    this.last=null;this.side=null;this.history=[];
    this.roll=null;this.rate=0;this.mirrors=0;this.angularSpeed=0;
    this.thickness=1;this.calibration=null;
    this.correction=null;this.ref=null;this.spin=null;
    this.relocation=null;
    this.initialSide=null;
    this.recentTurns=[];
  }
  // Only for actual detector misses, never feed a temporary pose back into
  // calibration. A missing contour or an old observation ends recovery.
  recover(ctx,stamp){
    if(!this.last)return null;
    const age=stamp-this.last.stamp;
    if(age<=0||age>170)return null;
    const p=this.follow(ctx,stamp,true);
    if(!p)return null;
    const past=this.recentTurns[0];
    if(past&&this.last.stamp-past.stamp>=80){
      // Use the net turn rather than amplifying a single noisy last step.
      const step=past.q.clone().invert().multiply(this.last.q);
      const angle=past.q.angleTo(this.last.q);
      if(angle>.04&&angle<.95){
        const k=Math.min(.85,age/(this.last.stamp-past.stamp),.21/angle);
        p.q.copy(this.last.q).multiply(new Quaternion().slerp(step,k));
      }
    }
    const axis=V(p.right?-1:1,0,0).applyQuaternion(p.q);
    const center=p.pos.clone().addScaledVector(axis,-.66*p.width);
    axis.setZ(0).normalize();
    const tile=crop(ctx,p.pos,p.width),expected=p.width*this.ref.aspect;
    const band=tile&&bandSection(tile,center,axis,p.width,expected);
    if(band&&Math.abs(band.span-expected)<.24*expected&&Math.abs(band.offset)<.2*p.width){
      p.pos.addScaledVector(V(axis.y,-axis.x),band.offset*.85);
      p.contact*=clamp(band.span/expected,.93,1.07);
    }
    return p;
  }
  follow(ctx,stamp,requireContour=false){
    if(!this.last||!this.ref)return null;
    const last=this.last;
    const tile=crop(ctx,last.pos,last.width);
    const delta=motion(this.ref,tile);
    const pos=last.pos.clone();
    if(delta)pos.add(delta);
    const q=last.q.clone();
    const age=stamp-last.stamp;
    if(this.spin&&age>0&&age<110){
      // Never feed the predicted rotation back into the measurements.
      const {step,ms,angle}=this.spin;
      q.multiply(new Quaternion().slerp(step,Math.min(1.35,age/ms,.15/angle)*.9));
    }
    let matched=false;
    if(last.fit&&tile){
      const fit=edges(tile,last.pos,this.ref.axis,last.width*this.ref.aspect);
      if(fit&&fit.quality>.62){
        const side=V(this.ref.axis.y,-this.ref.axis.x);
        const offset=fit.intercept-pos.clone().sub(last.pos).dot(side);
        matched=Math.abs(offset)<last.width*.21&&Math.abs(fit.slope)<.4;
        if(Math.abs(offset)<last.width*.21&&Math.abs(offset)>.55)
          pos.addScaledVector(side,offset*.85*fit.quality);
      }
    }
    if(requireContour&&!matched)return null;
    return {...last,pos,q,contour:matched};
  }
  solve(data,ctx,refine,freeze=false){
    const {points,world,side,stamp}=data;
    if(!points||!world||!side)return null;
    const {width:w,height:h}=ctx.canvas;
    // Image coordinates in px, y up, z toward camera.
    const p=points.map(a=>V(a.x*w,(1-a.y)*h,-a.z*w));
    const m=world.map(a=>V(a.x,-a.y,-a.z));
    const wrist=p[0].clone().setZ(0);
    // An isolated detection elsewhere must not reset the wrist history.
    // Let a second nearby observation confirm an actual relocation.
    const prior=this.last;
    if(prior&&this.w===w&&this.h===h&&stamp-prior.stamp<95&&
       wrist.distanceTo(prior.pos)>.8*prior.width){
      if(!this.relocation||wrist.distanceTo(this.relocation)>.45*prior.width){
        this.relocation=wrist;
        return null;
      }
      this.reset();
    }
    this.relocation=null;
    const long=middle(p).sub(p[0]),wide=span(p);
    const axis=long.clone().setZ(0);
    const length=axis.length(),breadth=wide.clone().setZ(0).length();
    if(length<Math.max(14,.022*w)||wrist.x<0||wrist.y<0||wrist.x>w||wrist.y>h)return null;
    axis.normalize();
    const depth=middle(m).sub(m[0]).normalize().z;
    const pitch=clamp(depth*.32+long.clone().normalize().z*.43,-.6,.6);
    // Project the 3D knuckle span onto the transverse plane. A tiny
    // projected 2D span cannot reliably distinguish the two sides at 90°.
    const lateral=V(axis.y,-axis.x);
    const flat=Math.sqrt(1-pitch*pitch);
    const front=axis.clone().multiplyScalar(-pitch).setZ(flat);
    if(this.last&&(stamp-this.last.stamp>300||this.w!==w||this.h!==h||
       this.last.pos.distanceTo(wrist)>this.last.width*1.6))this.reset();
    // Handedness remains fixed through a turn. Require confirmation before
    // locking a low-confidence first label on a partially cropped hand.
    if(!this.last&&side.score<.78&&this.initialSide!==side.categoryName){
      this.initialSide=side.categoryName;
      return null;
    }
    const palm=palmRoll(p,lateral,front,length,(this.side||side.categoryName)==='Right'?1:-1,wide,span(m).normalize());
    if(!palm)return null;
    let roll=palm.angle;
    const rawSin=Math.sin(roll);
    const along=length/Math.sqrt(1-pitch*pitch)*.76;
    const across=breadth/Math.max(.45,Math.sqrt(1-rawSin*rawSin))*1.02;
    let width=along+(clamp(across,.68*along,1.35*along)-along)*.58*(1-rawSin*rawSin);
    if(!Number.isFinite(width)||width<14||width>.65*Math.max(w,h))return null;
    if(!this.last)this.reset();
    this.w=w;this.h=h;
    // A continuous wrist cannot switch hands during pronation. Reacquire
    // handedness on loss, a different wrist location or camera reset.
    if(!this.side)this.side=side.categoryName;
    const prev=this.last;
    const dt=prev?clamp(stamp-prev.stamp,6,150)/1000:1/30;
    if(prev){
      // When knuckles overlap in projection the depth estimate can mirror.
      // Choose the branch consistent with recent motion, including at ±π.
      const expected=this.roll+this.rate*Math.min(dt,.065);
      const mirrored=Math.abs(rawSin)>.11&&Math.abs(wrap(-roll-expected))+.055<Math.abs(wrap(roll-expected));
      this.mirrors=mirrored?this.mirrors+1:0;
      // Even small rotations can get two inverted depth estimates. Allow
      // a sustained change near face-on to correct the initial branch.
      const supported=Math.sign(palm.cue)===Math.sign(rawSin)&&Math.abs(palm.cue)>.28;
      if(mirrored&&(Math.abs(rawSin)>.60||this.mirrors<=2)&&!(supported&&this.mirrors>=2))
        roll=-roll;
      // Depth is noisy around flat poses. Ramp up angular speed there
      // instead of snapping to the opposite tilt after a sign change.
      const base=2+4.5*ramp(Math.abs(rawSin),.18,.6);
      const limit=Math.min(.58,dt*(base+Math.min(4,Math.abs(this.rate))));
      const step=clamp(wrap(roll-this.roll),-limit,limit);
      roll=wrap(this.roll+step);
      this.rate+=gain(dt,20)*(step/dt-this.rate);
    }
    let dz=Math.sin(roll),cos=Math.cos(roll);
    let aspect=Math.hypot(cos,depthRatio*this.thickness*dz);
    const tile=crop(ctx,wrist,width);
    // Start the section search on the last forearm, independent of wrist flexion.
    const priorAxis=this.ref?.axis;
    const scan=priorAxis&&priorAxis.dot(axis)>.78?priorAxis.clone().lerp(axis,.15).normalize():axis;
    let fit=refine&&tile?edges(tile,wrist,scan,width*aspect):null;
    if(!fit&&prev?.fit&&refine&&tile){
      // Reacquire both contours around their last measured centre when the
      // detector's wrist landmark slides with the visible side of the palm.
      const shift=V(scan.y,-scan.x).dot(prev.pos.clone().sub(wrist));
      if(Math.abs(shift)<.45*prev.width){
        const probe=wrist.clone().addScaledVector(V(scan.y,-scan.x),shift);
        fit=edges(tile,probe,scan,prev.width*this.ref.aspect);
        if(fit)fit.intercept+=shift;
      }
    }
    // At a quarter turn, weak boundaries and an off-centre landmark can
    // defeat the ordinary scan. Require six consistent paired sections
    // before accepting a lower-contrast, wider search around the arm.
    if(!fit&&refine&&tile&&Math.abs(dz)>.67){
      const natural=along*(this.calibration??1);
      const estimate=natural*Math.max(.91,aspect);
      fit=edges(tile,wrist,scan,estimate,true);
    }
    const acrossScan=V(scan.y,-scan.x),arm=axis.clone();
    let midline;
    // Keep an estimate in palm-relative units across brief contour dropouts.
    // A missed edge must not instantly resize or reorient the bracelet.
    if(!refine)this.correction=null;
    if(fit){
      if(palm.projected!=null&&prev&&this.calibration){
        // An independent observation of absolute twist from the narrowing
        // silhouette. It can correct a late depth reversal, never its sign.
        const natural=prev.width*.72+along*this.calibration*.28;
        const ratio=fit.width/natural;
        const minor=depthRatio*this.thickness;
        const sinEdge=Math.sqrt(clamp((1-ratio*ratio)/(1-minor*minor),0,1));
        const angle=Math.asin(sinEdge);
        const candidate=Math.sign(dz)*(cos<0?Math.PI-angle:angle);
        const k=.48*fit.quality*ramp(1-ratio,.025,.14)*ramp(Math.abs(cos),.12,.53)
          *ramp(Math.abs(palm.projected),.22,.58);
        roll+=k*clamp(candidate-roll,-.45,.45);
        dz=Math.sin(roll);cos=Math.cos(roll);
        aspect=Math.hypot(cos,depthRatio*this.thickness*dz);
      }
      // Calibrate width with the back or palm facing the camera. Near the
      // edge the same measurement describes thickness, not a larger dial.
      const frontal=1-ramp(Math.abs(dz),.28,.65);
      if(frontal>0){
        const ratio=clamp(fit.width/(aspect*along),.72,1.32);
        this.calibration??=ratio;
        this.calibration+=gain(dt,5*frontal*fit.quality)*(ratio-this.calibration);
      }
      const sideWeight=ramp(Math.abs(dz),.55,.93);
      if(sideWeight>0&&!freeze){
        const relative=fit.width/(along*(this.calibration??1));
        const thick=Math.sqrt(Math.max(0,relative**2-cos**2))/Math.abs(dz)/depthRatio;
        const weight=fit.quality*sideWeight;
        this.thickness+=(clamp(thick,.86,1.26)-this.thickness)*(prev?gain(dt,13*weight):weight);
        aspect=Math.hypot(cos,depthRatio*this.thickness*dz);
      }
      const observed=scan.clone().addScaledVector(acrossScan,-fit.slope).normalize();
      const bend=-observed.dot(lateral)/Math.max(.5,observed.dot(axis));
      const measured={ratio:fit.width/(width*aspect),offset:fit.intercept/width,slope:bend};
      const c=this.correction;
      if(!c)this.correction={...measured,stamp};
      else{
        const k=gain(dt,6*fit.quality);
        for(const field of ['ratio','offset','slope'])c[field]+=k*(measured[field]-c[field]);
        c.stamp=stamp;
      }
      const confidence=fit.quality;
      const correction=this.correction;
      const edgeWidth=width*correction.ratio;
      width=.12*width+.88*(edgeWidth+(fit.width/aspect-edgeWidth)*.88*confidence);
      width+=(along*(this.calibration??1)-width)*sideWeight*.72*confidence;
      wrist.addScaledVector(acrossScan,fit.intercept);
      midline=wrist.clone();
      arm.lerp(observed,.96*confidence).normalize();
    }else if(this.correction){
      const c=this.correction;
      const weight=1-ramp(stamp-c.stamp,350,1400);
      wrist.addScaledVector(V(axis.y,-axis.x),c.offset*width*.96*weight);
      arm.addScaledVector(lateral,-c.slope*.86*weight).normalize();
      width*=1+.88*(c.ratio-1)*weight;
    }
    this.roll=roll;
    // Apply the hand's roll around the fitted forearm, not the bent palm.
    const direction=arm.clone().multiplyScalar(flat).setZ(pitch);
    const armSide=V(arm.y,-arm.x);
    const normal=armSide.clone().cross(direction).multiplyScalar(Math.cos(roll)).addScaledVector(armSide,-dz);
    const right=this.side==='Right';
    if(!right)normal.negate();
    const x=direction.clone().multiplyScalar(right?-1:1);
    const y=normal.clone().cross(x).normalize();
    const z=x.clone().cross(y).normalize();
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
    if(palm.projected!=null&&fit&&!freeze){
      // The wrist landmark drifts towards the knuckles on the palm side.
      // Share the longitudinal anchor with the four metacarpal bases.
      const reach=long.dot(arm);
      const scale=prev?.width??width;
      const extension=clamp(reach-1.45*scale*flat,-.20*scale,.12*scale);
      const amount=ramp(arm.dot(axis),.88,.985)*fit.quality;
      wrist.addScaledVector(arm,extension*.27*amount);
      midline.copy(wrist);
    }
    const raw={width,q:q.clone(),pos:wrist.clone()};
    this.history.push(raw);
    if(this.history.length>3)this.history.shift();
    this.spin=null;
    if(prev){
      const history=this.history, prior=history.at(-2);
      const flow=motion(this.ref,tile);
      const predicted=prev.pos.clone();
      if(flow)predicted.add(flow);
      const distance=wrist.distanceTo(predicted)/prev.width;
      const coherent=prior.pos.distanceTo(prev.pos)>.045*prev.width&&
        prior.pos.clone().sub(prev.pos).dot(wrist.clone().sub(prev.pos))>0;
      let posGain=gain(dt,(flow?2.3:5)+ramp(distance,.038,.17)*(flow?22:64));
      if(flow&&flow.length()<Math.max(1.1,prev.width*.012)){
        const sustained=coherent?ramp(distance,.035,.11):0;
        predicted.lerp(prev.pos,.65*(1-sustained));
        posGain=distance<.014?0:gain(dt,1.8+32*sustained);
        if(distance>.075&&!coherent)posGain=0;
      }
      if(!flow&&distance<.009)posGain=0;
      if(distance>.15&&!coherent&&wrist.distanceTo(prior.pos)>.18*prev.width)posGain=Math.min(posGain,.16);
      wrist.lerp(predicted,1-posGain);

      // Robust log-scale filter with a soft dead band. Large real zooms
      // follow promptly once confirmed by more than one observation.
      const target=median(history.map(r=>r.width));
      const error=Math.log(target/prev.width);
      const k=gain(dt,8+20*ramp(Math.abs(error),.022,.115));
      width=freeze||Math.abs(error)<.008?prev.width:
        prev.width*Math.exp(k*clamp(error,-.075,.075));

      const angle=prev.q.angleTo(q);
      const confirmed=prior.q.angleTo(q)<angle*.86;
      const turning=confirmed&&angle>.04;
      const turn=gain(dt,5+26*ramp(angle,.055,.28)+(turning?32*ramp(angle,.022,.13):0));
      const maxStep=Math.min(4.6,this.angularSpeed+.6+14*dt)*dt;
      const blend=angle<.012?0:Math.min(turn,maxStep/angle,!confirmed&&angle>.20?.08:1);
      q.slerp(prev.q,1-blend);
      const step=prev.q.clone().invert().multiply(q);
      const moved=prev.q.angleTo(q);
      this.angularSpeed=moved/dt;
      if(turning&&moved>.022&&moved<.4)this.spin={step,ms:dt*1000,angle:moved};
      if(midline&&fit.quality>.55){
        // Skin slides sideways during pronation. Use flow along the arm,
        // but hold the lateral position between its two measured edges.
        const residual=midline.sub(wrist);
        const error=residual.dot(armSide);
        const limit=width*.14;
        if(Math.abs(error)>.006*width&&Math.abs(error)<limit*1.6)
          wrist.addScaledVector(armSide,clamp(error,-limit,limit)*.9*fit.quality);
        // Turning can slide texture along an oblique patch as well.
        // Bound the lag against the detected wrist only during confirmed motion.
        const alongError=residual.dot(arm);
        if(turning&&Math.abs(alongError)<limit)
          wrist.addScaledVector(arm,alongError*.54*fit.quality*ramp(angle,.045,.095));
      }
    }
    // Fit the band to the observed cross-section after rotation filtering.
    // Otherwise the depth mask can be a few frames wider than the real arm.
    const bandCos=V(0,1).applyQuaternion(q).dot(armSide);
    const bandSin=V(0,0,1).applyQuaternion(q).dot(armSide);
    const profile=ramp(Math.abs(bandSin),.77,.97);
    const alongBand=V(right?-1:1,0,0).applyQuaternion(q);
    const center=wrist.clone().addScaledVector(alongBand,-.66*width);
    const toward=alongBand.setZ(0).normalize();
    let band=null;
    if(tile&&refine&&!freeze&&Math.abs(bandSin)>.52){
      const expected=width*Math.hypot(bandCos,bandSin*depthRatio*this.thickness);
      band=bandSection(tile,center,toward,width,expected);
      if(!band||profile>.4){
        // The near end of the band may straddle the narrower base of the
        // palm. Include the forearm-facing half of the same strap.
        const inner=bandSection(tile,center,toward,width,expected,true);
        if(inner&&(!band||inner.span>band.span*1.07))band=inner;
      }
    }
    const spanAtWatch=band?.span??fit?.width;
    if(band&&Math.abs(band.offset)<.35*width){
      wrist.addScaledVector(V(toward.y,-toward.x),band.offset*gain(dt,55)*ramp(Math.abs(bandSin),.52,.83));
    }
    // At the side the back of the case must meet the visible dorsal
    // boundary. Scale depth, not the dial diameter, for a thicker wrist.
    if(spanAtWatch&&!freeze&&profile>0){
      const depth=spanAtWatch/(width*depthRatio);
      this.thickness+=gain(dt,24*profile*(band?1:fit.quality))*(clamp(depth,.86,1.52)-this.thickness);
    }
    const projected=Math.hypot(bandCos,bandSin*depthRatio*this.thickness);
    const radius=spanAtWatch&&!freeze?clamp(spanAtWatch/(width*projected),.89,1.11+.16*profile):1;
    const contact=prev?prev.contact+gain(dt,band?52:fit?32*fit.quality:5)*(radius-prev.contact):radius;
    this.ref={tile,pos:wrist.clone(),axis:arm,width,aspect:projected*contact};
    this.recentTurns.push({stamp,q});
    while(stamp-this.recentTurns[0].stamp>210)this.recentTurns.shift();
    return this.last={pos:wrist,width,q,right,stamp,fit:!!fit,thickness:this.thickness,contact};
  }
}
