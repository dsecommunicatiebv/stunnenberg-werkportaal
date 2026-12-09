import {cp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'..'),out=join(root,'dist-azure');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const name of ['server.mjs','server','worker','web','package-lock.json','.env.example','OVERDRACHT_AZURE.md'])await cp(join(root,name),join(out,name),{recursive:true});
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));pkg.scripts={start:'node server.mjs'};await writeFile(join(out,'package.json'),JSON.stringify(pkg,null,2)+'\n');
console.log('Azure runtime built in dist-azure; private data and secrets excluded.');
