import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {createPersonnelAccessStore} from '../server/personnel-access-store.mjs';
import {pinHash} from '../supabase/functions/personnel/index.ts';
import {createPersonnelAccessHandler} from '../supabase/functions/personnel-access/index.ts';
import {personnelRoute} from '../worker/personnel.mjs';

test('personnel cards require both the portal session and the existing personnel role',async()=>{
 const gateway='test-gateway', testOrigin='https://portal.example', owner={id:'signed-in-user'};
 const employeeSession='a'.repeat(64), managerSession='b'.repeat(64);
 const accounts=[{employee_id:'E1',username:'medewerker',enabled:true,role:'employee'},{employee_id:'M1',username:'beheerder',enabled:true,role:'manager'}];
 accounts[1].pin_salt='12345678abcdef00';
 accounts[1].pin_hash=await pinHash('2468',accounts[1].pin_salt);
 accounts[1].failed_count=0;
 const profiles=[{id:'E1',name:'Medewerker'},{id:'M1',name:'Beheerder'}];
 const sessions=new Map([[createHash('sha256').update(employeeSession).digest('hex'),'E1'],[createHash('sha256').update(managerSession).digest('hex'),'M1']]);
 const endpoint=createPersonnelAccessHandler({
  expectedHash:createHash('sha256').update(gateway).digest('hex'),
  env:key=>key==='SUPABASE_URL'?'https://database.example':'test-key',
  fetcher:async(url,request)=>{
   const u=new URL(url);
   if(u.pathname==='/auth/v1/user')return request.headers.Authorization==='Bearer valid-token'?
    Response.json({...owner,email_confirmed_at:'confirmed',identities:[{provider:'azure'}]}):Response.json({}, {status:401});
   if(u.pathname==='/rest/v1/hr_sessions'){
    if(request.method==='POST'){
     const row=JSON.parse(request.body);
     assert.equal(row.site_user_id,owner.id);
     sessions.set(row.token_hash,row.employee_id);
     return new Response(null,{status:201});
    }
    assert.equal(u.searchParams.get('site_user_id'),'eq.'+owner.id);
    const id=sessions.get(u.searchParams.get('token_hash')?.slice(3));
    return Response.json(id?[{employee_id:id}]:[]);
   }
   if(u.pathname==='/rest/v1/hr_accounts'){
    if(request.method==='PATCH')return new Response(null,{status:204});
    const id=u.searchParams.get('employee_id')?.slice(3),username=u.searchParams.get('username')?.slice(3);
    return Response.json(id?accounts.filter(row=>row.employee_id===id):username?accounts.filter(row=>row.username===username):accounts);
   }
   if(u.pathname==='/rest/v1/hr_profiles'){
    const id=u.searchParams.get('id')?.slice(3);
    return Response.json(id?profiles.filter(row=>row.id===id):profiles);
   }
   throw Error('Unexpected request');
  }
 });
 const store=createPersonnelAccessStore({supabase:'https://database.example',publicKey:'test-publishable',personnelAccessGatewayKey:gateway},
  (url,options)=>endpoint(new Request(url,options)));
 const env={CALL_PERSONNEL_ACCESS:(...args)=>store(owner,'valid-token',...args)};
 const request=session=>new Request(testOrigin+'/api/personnel/me',{headers:{
  'oai-authenticated-user-id':owner.id,...(session?{cookie:'__Host-st-personnel='+session}:{})
 }});
 assert.equal((await personnelRoute(request(),env)).status,401);
 const signin=new Request(testOrigin+'/api/personnel/login',{method:'POST',
  headers:{origin:testOrigin,'Content-Type':'application/json','oai-authenticated-user-id':owner.id},
  body:JSON.stringify({username:'beheerder',pin:'2468'})
 });
 const signed=await personnelRoute(signin,env);
 assert.equal(signed.status,200);
 assert.equal((await signed.json()).user.role,'manager');
 const session=signed.headers.get('set-cookie').match(/__Host-st-personnel=([a-f0-9]+)/)[1];
 assert.equal((await (await personnelRoute(request(session),env)).json()).profiles.length,2);
 const self=await (await personnelRoute(request(employeeSession),env)).json();
 assert.equal(self.user.role,'employee');
 assert.deepEqual(self.profiles.map(p=>p.id),['E1']);
 const manager=await (await personnelRoute(request(managerSession),env)).json();
 assert.equal(manager.user.role,'manager');
 assert.deepEqual(manager.profiles.map(p=>p.id),['E1','M1']);
 assert.equal((await store(owner,'wrong-token','list',owner.id,managerSession,{})).status,403);
 assert.equal((await store(owner,'valid-token','list','another-user',managerSession,{})).status,403);
});
