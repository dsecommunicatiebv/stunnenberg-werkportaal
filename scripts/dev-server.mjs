// Managed Sites preview entrypoint. Production is built by build-worker.mjs.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {readFile,readdir} from 'node:fs/promises';
import {join,relative,extname} from 'node:path';
import {createWorker} from '../worker/index.mjs';
const root=join(import.meta.dirname,'../web'),assets={},mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.woff2':'font/woff2'};
async function walk(dir){for(const f of await readdir(dir,{withFileTypes:true})){const path=join(dir,f.name);if(f.isDirectory())await walk(path);else assets['/'+relative(root,path).replaceAll('\\','/')]={type:mime[extname(path)]||'application/octet-stream',data:(await readFile(path)).toString('base64')};}}
await walk(root);const worker=createWorker(assets),portArg=process.argv.indexOf('--port'),port=Number(process.env.PORT||(portArg>=0?process.argv[portArg+1]:3000));if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid preview port.');
createServer(async(req,res)=>{try{const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value);const options={method:req.method,headers};if(!['GET','HEAD'].includes(req.method)){options.body=Readable.toWeb(req);options.duplex='half';}const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,options),{});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(500);res.end('Preview error.');}}).listen(port,'0.0.0.0',()=>console.log('Sites preview listening on '+port));
