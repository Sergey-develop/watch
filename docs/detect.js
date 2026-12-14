self.exports = {};
importScripts('vision.js');
let task,files,delegate;
function supportsGPU(){
  try{
    const gl=new OffscreenCanvas(2,2).getContext('webgl2',{failIfMajorPerformanceCaveat:true});
    if(!gl)return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  }catch{return false}
}
async function load(backend){
  const assets=path=>new URL(path,self.location.href).href;
  files??=await self.exports.FilesetResolver.forVisionTasks(assets('./wasm'));
  task=await self.exports.HandLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:assets('./hand_landmarker.task'),delegate:backend},
    runningMode:'VIDEO', numHands:1,
    minHandDetectionConfidence:.52,minHandPresenceConfidence:.50,minTrackingConfidence:.5
  });
  delegate=backend;
}
self.onmessage = async ({data})=>{
  const {frame, stamp} = data;
  try {
    if (!frame) {
      if(supportsGPU()){
        try{await load('GPU')}catch{await load('CPU')}
      }else await load('CPU');
      return postMessage({ready:true,delegate});
    }
    const start=performance.now();
    let res;
    try{res=task.detectForVideo(frame,stamp)}
    catch(e){
      if(delegate!=='GPU')throw e;
      try{task.close()}catch{}
      await load('CPU');
      res=task.detectForVideo(frame,stamp);
    }
    postMessage({frame, stamp,delegate,ms:performance.now()-start, points:res.landmarks[0],
      world:res.worldLandmarks[0], side:res.handedness[0]?.[0]},[frame.data.buffer]);
  } catch(e) {postMessage({error:String(e)})}
};
