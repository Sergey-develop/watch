self.exports = {};
importScripts('vision.js');
let task, small;
self.onmessage = async ({data})=>{
  const {frame, stamp} = data;
  try {
    if (!frame) {
      const {FilesetResolver, HandLandmarker} = self.exports;
      const assets=path=>new URL(path,self.location.href).href;
      task=await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(assets('./wasm')),{
        baseOptions:{modelAssetPath:assets('./hand_landmarker.task'),delegate:'CPU'},
        runningMode:'VIDEO', numHands:1,
        minHandDetectionConfidence:.52,minHandPresenceConfidence:.50,minTrackingConfidence:.5
      });
      return postMessage({ready:true});
    }
    const start=performance.now();
    // Keep the frame returned for display at full resolution.
    let input=frame;
    const ratio=512/Math.max(frame.width,frame.height);
    if(ratio<1 && !data.still){
      const w=Math.round(frame.width*ratio),h=Math.round(frame.height*ratio);
      if(small?.canvas.width!==w||small.canvas.height!==h)
        small=new OffscreenCanvas(w,h).getContext('2d',{alpha:false,willReadFrequently:true});
      small.drawImage(frame,0,0,w,h);
      input=small.canvas;
    }
    const res=task.detectForVideo(input,stamp);
    postMessage({frame, stamp,ms:performance.now()-start, points:res.landmarks[0],
      world:res.worldLandmarks[0], side:res.handedness[0]?.[0]},[frame]);
  } catch(e) {frame?.close(); postMessage({error:String(e)})}
};
