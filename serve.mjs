import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('./', import.meta.url)));
const port = Number(process.env.PORT || 8080);
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8' };
http.createServer(async (req,res)=>{
  try {
    if(req.method!=='GET' && req.method!=='HEAD') { res.writeHead(405);res.end();return; }
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(file!==root && !file.startsWith(root+path.sep)) {res.writeHead(403);res.end();return;}
    if(!['index.html','app.js','engine.js','style.css'].includes(path.basename(file))||path.dirname(file)!==root){res.writeHead(404);res.end();return;}
    const contents=await fs.readFile(file);
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:contents);
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Файл не найден');}
}).listen(port,'127.0.0.1',()=>console.log('ЧатКвест: http://127.0.0.1:'+port));
