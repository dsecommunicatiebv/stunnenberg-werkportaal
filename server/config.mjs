import {isAbsolute} from 'node:path';
import {readGraphMail} from './graph-mail.mjs';
export function loadConfig(env=process.env){
 const required=name=>{const v=String(env[name]||'').trim();if(!v)throw Error('Missing configuration: '+name);return v;};
 const origin=new URL(required('APP_ORIGIN'));
 const local=['localhost','127.0.0.1','[::1]'].includes(origin.hostname);
 if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||origin.protocol!=='https:'&&!(env.NODE_ENV!=='production'&&local&&origin.protocol==='http:'))throw Error('APP_ORIGIN must be an HTTPS origin (HTTP allowed only on local development).');
 const supabase=new URL(required('SUPABASE_URL'));if(supabase.protocol!=='https:'||supabase.pathname!=='/'||supabase.search||supabase.hash||supabase.username||supabase.password)throw Error('SUPABASE_URL must be an HTTPS origin.');
 const key=Buffer.from(required('SESSION_ENCRYPTION_KEY'),'base64');if(key.length!==32)throw Error('SESSION_ENCRYPTION_KEY must contain exactly 32 random bytes in base64.');
 const personnelAccessGatewayKey=String(env.PERSONNEL_ACCESS_GATEWAY_KEY||'').trim();
 if(personnelAccessGatewayKey&&!/^[A-Za-z0-9_-]{64}$/.test(personnelAccessGatewayKey))throw Error('Invalid personnel access gateway key.');
 const logisticsGatewayKey=String(env.LOGISTICS_GATEWAY_KEY||'').trim();
 if(logisticsGatewayKey&&!/^[A-Za-z0-9_-]{64}$/.test(logisticsGatewayKey))throw Error('Invalid logistics gateway key.');
 const rosterAccessGatewayKey=String(env.ROSTER_ACCESS_GATEWAY_KEY||'').trim();
 if(rosterAccessGatewayKey&&!/^[A-Za-z0-9_-]{64}$/.test(rosterAccessGatewayKey))throw Error('Invalid roster gateway key.');
 const supplierAccessGatewayKey=String(env.SUPPLIER_ACCESS_GATEWAY_KEY||'').trim();
 if(supplierAccessGatewayKey&&!/^[A-Za-z0-9_-]{64}$/.test(supplierAccessGatewayKey))throw Error('Invalid supplier gateway key.');
 const supplierAccessKey=env.SUPPLIER_ACCESS_ENCRYPTION_KEY?Buffer.from(env.SUPPLIER_ACCESS_ENCRYPTION_KEY,'base64'):null;
 if(supplierAccessKey&&supplierAccessKey.length!==32)throw Error('SUPPLIER_ACCESS_ENCRYPTION_KEY must contain exactly 32 random bytes in base64.');
 const supplierImportKey=env.SUPPLIER_IMPORT_ENCRYPTION_KEY?Buffer.from(env.SUPPLIER_IMPORT_ENCRYPTION_KEY,'base64'):null;
 if(supplierImportKey&&supplierImportKey.length!==32)throw Error('SUPPLIER_IMPORT_ENCRYPTION_KEY must contain exactly 32 random bytes in base64.');
 const privateDir=required('PRIVATE_DATA_DIR');if(!isAbsolute(privateDir))throw Error('PRIVATE_DATA_DIR must be absolute and outside the public webroot.');
 const projectsConnectorToken=String(env.PROJECTS_CONNECTOR_TOKEN||'').trim();
 if(projectsConnectorToken&&!/^[a-f0-9]{64}$/.test(projectsConnectorToken))throw Error('Invalid Windows project connector token.');
 const projectsDir=String(env.PROJECTS_DIR||'').trim();if(projectsDir&&!isAbsolute(projectsDir))throw Error('PROJECTS_DIR must be an absolute directory.');
 const port=Number(env.PORT||8080);if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be between 1 and 65535.');
 const allowed=required('AUTH_ALLOWED_EMAILS').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);if(!allowed.length||allowed.some(v=>!/^[-+.\w]+@[-.\w]+\.[a-z]{2,}$/i.test(v)))throw Error('AUTH_ALLOWED_EMAILS must contain exact email addresses; no wildcards.');
 const hours=Number(env.AUTH_SESSION_HOURS||8);if(!Number.isInteger(hours)||hours<1||hours>24)throw Error('AUTH_SESSION_HOURS must be between 1 and 24.');
 const publicKey=required('SUPABASE_PUBLISHABLE_KEY');let legacyRole;try{legacyRole=JSON.parse(Buffer.from(publicKey.split('.')[1]||'','base64url').toString()).role;}catch{}if(publicKey.startsWith('sb_secret_')||legacyRole==='service_role')throw Error('Use a Supabase publishable key, never a secret key.');
 for(const name of ['PERSONNEL_FUNCTION_URL','WORKSPACE_FUNCTION_URL']){const u=new URL(required(name));if(u.origin!==supabase.origin||!u.pathname.startsWith('/functions/v1/')||u.username||u.password||u.search||u.hash)throw Error(name+' must point to an Edge Function in the configured Supabase project.');}
 required('PERSONNEL_GATEWAY_KEY');
 if(env.PRINTCOM_FUNCTION_URL){const u=new URL(env.PRINTCOM_FUNCTION_URL);if(u.origin!==supabase.origin||u.pathname!=='/functions/v1/printcom'||u.search||u.hash)throw Error('Invalid PRINTCOM_FUNCTION_URL.');required('PRINTCOM_GATEWAY_KEY');}
 return {productionCompletionMail:readGraphMail(env),quoteTestMail:env.QUOTE_TEST_MAIL_ENABLED==='true'?readGraphMail(env):null,origin:origin.origin,supabase:supabase.origin,publicKey,key,logisticsGatewayKey,personnelAccessGatewayKey,rosterAccessGatewayKey,supplierAccessKey,supplierAccessGatewayKey,supplierImportKey,privateDir,projectsDir,projectsConnectorToken,port,allowed:new Set(allowed),sessionSeconds:hours*3600,secure:origin.protocol==='https:',maxBody:300000,workerEnv:{WERKPORTAAL_BUILD:env.WERKPORTAAL_BUILD||'',PANEL_VISION_EMAIL:env.PANEL_VISION_EMAIL||'',PANEL_VISION_PASSWORD:env.PANEL_VISION_PASSWORD||'',PROBO_API_TOKEN:env.PROBO_API_TOKEN||'',PERSONNEL_FUNCTION_URL:env.PERSONNEL_FUNCTION_URL,WORKSPACE_FUNCTION_URL:env.WORKSPACE_FUNCTION_URL,PERSONNEL_GATEWAY_KEY:env.PERSONNEL_GATEWAY_KEY,PERSONNEL_PUBLISHABLE_KEY:env.PERSONNEL_PUBLISHABLE_KEY||publicKey,CUSTOMER_PREPRESS_RATE:env.CUSTOMER_PREPRESS_RATE||'95',GOOGLE_MAPS_API_KEY:env.GOOGLE_MAPS_API_KEY||'',MAPS_ALLOWED_EMAILS:env.MAPS_ALLOWED_EMAILS||'arnoud@stunnenberg.nl',PRINTCOM_FUNCTION_URL:env.PRINTCOM_FUNCTION_URL||'',PRINTCOM_GATEWAY_KEY:env.PRINTCOM_GATEWAY_KEY||''}};
}
