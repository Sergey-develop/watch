// The UI revision changes with the fitting engine. Install a complete,
 // isolated snapshot before retiring a previous working offline copy.
const scope=self.registration.scope;
const prefix='chaykin-tryon:'+scope;
const name=prefix+new URL(self.location.href).search;
const files=[
  './','style.css','layout.js','ui.js','fitting.js','pose.js','display.js','rest.js',
  'detect.js','vision.js','hand_landmarker.task','render.js','watch.glb',
  'three.core.min.js','three.module.min.js','loaders/GLTFLoader.js',
  'utils/BufferGeometryUtils.js','environments/RoomEnvironment.js','fonts/fonts.css',
  ...['cyrillic','cyrillic-ext','latin','latin-ext','math','symbols','vietnamese']
    .map(lang=>'fonts/onest-'+lang+'-wght-normal.woff2'),
  ...['1dbc80b89e','36f0e04ad5','5076c4517a','55ee5a5ccd','6f0934ddbf','76e26055f5',
      '9c4bc3a4f4','b4fbcba3a7','c50d50f029','cd4ad3f4e6','de192dc5af','e0a00371df',
      'e8189ba327','e8d45e1a3f','ea87ac9bd5'].map(id=>'assets/'+id+'.png'),
  ...['internal.js','internal.wasm','nosimd_internal.js','nosimd_internal.wasm']
    .map(file=>'wasm/vision_wasm_'+file)
].map(file=>new URL(file,scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll(files.map(url=>new Request(url,{cache:'no-cache'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith(prefix+'?')&&key!==name)await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(scope))return;
  const url=new URL(req.url);
  url.search='';
  const key=url.href===scope+'index.html'?scope:url.href;
  if(!files.includes(key))return;
  event.respondWith((async()=>{
    // Prefer a new deployment whenever online. Never cache camera data.
    try{
      const response=await fetch(req);
      if(response.status<500)return response;
    }catch{}
    return (await caches.match(key,{cacheName:name}))||Response.error();
  })());
});
