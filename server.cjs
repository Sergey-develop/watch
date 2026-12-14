const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, 'docs');
const mime = {'.png':'image/png','.woff2':'font/woff2','.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.mjs':'text/javascript','.wasm':'application/wasm','.glb':'model/gltf-binary'};
let port = 8741;
const server = http.createServer((req,res)=>{
  function reject(code) {res.writeHead(code); res.end()}
  if (req.headers.host !== '127.0.0.1:'+port || !['HEAD','GET'].includes(req.method)) return reject(403);
  const name = req.url.split('?')[0];
  if (!/^\/[a-zA-Z0-9._/-]*$/.test(name) || name.includes('..')) return reject(400);
  const file=path.join(root, name==='/'?'index.html':name);
  fs.stat(file,(err,info)=>{
    if(err||!info.isFile())return reject(404);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream',
      'Content-Length':info.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
      'Permissions-Policy':'camera=(self), microphone=()', 'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'"});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });
});
server.on('error',e=>{
  if(e.code==='EADDRINUSE' && port<8760){port++; server.listen(port,'127.0.0.1')}
  else throw e;
});
server.on('listening',()=>{
  const url='http://127.0.0.1:'+port+'/';
  console.log('Watch Lab | '+url+'\nClose this window to stop the local server.');
  if(process.argv.includes('--no-open'))return;
  const chrome=path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe');
  const edge=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Microsoft','Edge','Application','msedge.exe');
  const browser=[chrome,edge].find(f=>fs.existsSync(f))||'explorer.exe';
  const child=require('node:child_process').spawn(browser,[url],{detached:true,stdio:'ignore',windowsHide:false});
  child.on('error',()=>console.log('Open the URL above in Chrome or Edge.'));
  child.unref();
});
server.listen(port,'127.0.0.1');

