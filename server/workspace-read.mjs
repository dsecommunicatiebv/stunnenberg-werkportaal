import {createHash} from 'node:crypto';
import {verifyOrderVehicleChoices,verifyVehicleFolders} from './order-line-vehicle-folders.mjs';

export function createWorkspaceAccess(config, fetcher = fetch,{readFolder}={}) {
  const forbidden = () => Response.json({error: 'De centrale dossiers zijn alleen beschikbaar voor de interne beheerder.'}, {status: 403});
  const unavailable = () => Response.json({error: 'De centrale opslag reageert niet.'}, {status: 503});

  return async (request, session) => {
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind');
    const read = request.method === 'GET' && url.pathname === '/api/cloud/read' && kind !== 'plan';
    const projectPaths = request.method === 'POST' && url.pathname === '/api/cloud/order-projects';
    const vehicleFolder = request.method === 'POST' && url.pathname === '/api/cloud/order-line-vehicle-folder';
    const orderDetails = request.method === 'POST' && url.pathname === '/api/cloud/order-details';
    const repeatVehicle = request.method === 'POST' && url.pathname === '/api/cloud/repeat-vehicle-line';
    const confirmation = request.method === 'POST' && url.pathname === '/api/cloud/order-confirmation';
    const archive = request.method === 'POST' && url.pathname === '/api/cloud/archive-request';
    const issueLink = request.method === 'POST' && url.pathname === '/api/cloud/issue-quote-link';
    const acceptQuote = request.method === 'POST' && url.pathname === '/api/cloud/quote-acceptance';
    const createOrder = request.method === 'POST' && url.pathname === '/api/cloud/create-order';
    const testQuote = request.method === 'POST' && url.pathname === '/api/cloud/quote-workflow-test';
    const quoteUpdates = request.method === 'GET' && url.pathname === '/api/cloud/quote-link-updates';
    const productionState = request.method === 'GET' && url.pathname === '/api/cloud/production-state';
    const invoiceRegistration = request.method === 'POST' && url.pathname === '/api/cloud/register-invoice';
    const productionCompletion = request.method === 'POST' && url.pathname === '/api/cloud/complete-production';
    const write = request.method === 'POST' && url.pathname === '/api/cloud/write' &&
      request.headers.get('content-type')?.startsWith('application/json') ? await request.clone().json().catch(() => null) : null;
    const ownerWrite = write?.deleted === false && (
      ['requests', 'dossiers', 'orderPlanningSettings'].includes(write.kind) ||
      write.kind === 'plan' && !String(write.data?.sourceLineId || '').startsWith('access:102:')
    );
    if (!read && !archive && !productionState && !productionCompletion && !invoiceRegistration && !ownerWrite && !issueLink && !quoteUpdates && !confirmation && !testQuote && !acceptQuote && !createOrder && !projectPaths && !vehicleFolder && !orderDetails && !repeatVehicle) return null;

    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return forbidden();
    if (session.user?.email?.toLowerCase() !== 'arnoud@stunnenberg.nl' || !session.accessToken) return forbidden();

    const offset = Number(url.searchParams.get('offset') || 0);
    if (read && (!kind || !Number.isInteger(offset) || offset < 0 || offset > 100000)) {
      return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
    }

    const payload = invoiceRegistration || productionCompletion || archive || issueLink || confirmation || testQuote || acceptQuote || createOrder || projectPaths || vehicleFolder || orderDetails || repeatVehicle ? await request.json().catch(() => null) : null;
    if ((invoiceRegistration || productionCompletion || archive || confirmation || testQuote || acceptQuote || createOrder || projectPaths || vehicleFolder || orderDetails || repeatVehicle) && (!payload || typeof payload !== 'object' || Array.isArray(payload))) {
      return Response.json({error: 'Ongeldige aanvraag.'}, {status: 400});
    }
    if (issueLink && (typeof payload?.token !== 'string' || !/^[a-f0-9]{64}$/.test(payload.token))) {
      return Response.json({error: 'Ongeldige persoonlijke klantlink.'}, {status: 422});
    }
    let name = 'portal_read_workspace_records', args = {p_kind: kind, p_offset: offset};
    if (invoiceRegistration) {
      name = 'portal_register_owner_invoice';
      args = {p_payload: payload};
    } else if (archive) {
      name = 'portal_archive_workspace_request';
      args = {p_payload: payload};
    } else if (issueLink) {
      name = 'portal_issue_owner_quote_link';
      const {token,sourceKey,expected,offer} = payload;
      args = {p_payload: {sourceKey,expected,offer}, p_hash: createHash('sha256').update(token).digest('hex')};
    } else if (testQuote || acceptQuote) {
      name = acceptQuote ? 'portal_record_owner_quote_acceptance' : 'portal_owner_quote_workflow_test';
      args = {p_source: payload.sourceKey, p_expected: payload.expected, p_acceptance: payload.acceptance ?? null};
    } else if (createOrder) {
      name = 'portal_create_owner_order';
      args = {p_source:payload.sourceKey,p_expected:payload.expected,p_values:payload.values};
    } else if (vehicleFolder) {
      name = 'portal_save_order_line_vehicle_folder';
      args = {p_id:payload.id,p_revision:payload.revision,p_path:payload.path};
    } else if (repeatVehicle) {
      name = 'portal_repeat_owner_vehicle_line';
      args = {p_source:payload.source,p_revision:payload.revision,p_draft:payload.draft,p_line:payload.line};
    } else if (orderDetails) {
      name = 'portal_save_owner_order_details';
      args = {p_kind:payload.kind,p_id:payload.id,p_revision:payload.revision,p_values:payload.values};
    } else if (projectPaths) {
      name = 'portal_save_owner_order_projects';
      args = {p_id:payload.id,p_revision:payload.revision,p_locations:payload.locations,p_root:payload.root??null};
    } else if (confirmation) {
      name = 'portal_save_order_confirmation';
      args = {p_id: payload.id, p_revision: payload.revision, p_confirmation: payload.confirmation};
    } else if (quoteUpdates) {
      name = 'portal_read_owner_quote_updates';
      args = {};
    }
    try {
      if(createOrder&&Object.hasOwn(payload.values??{},'vehicleFolders')){
        const {vehicleFolders:choices,...values}=payload.values;
        await verifyOrderVehicleChoices(choices,readFolder);
        args.p_values=values;
        if(choices.length){name='portal_create_order_with_vehicle_folders';args.p_folders=choices;}
      }
      if(vehicleFolder){
        if(typeof payload.id!=='string'||!payload.id||payload.id.length>150||!Number.isInteger(payload.revision)||payload.revision<1){
          return Response.json({error:'Open de actuele orderregel opnieuw.'},{status:400});
        }
        if(payload.path!=='')await verifyVehicleFolders([payload.path],readFolder);
      }
      const endpoint = ownerWrite || productionCompletion || productionState ? config.workerEnv?.WORKSPACE_FUNCTION_URL : new URL('/rest/v1/rpc/' + name, config.supabase);
      if (!endpoint) return unavailable();
      const body = ownerWrite || productionCompletion || productionState ? {
        action: productionState ? 'production-state' : productionCompletion ? 'complete-production' : 'write',
        siteUser: session.user.id,
        payload: {...(productionState ? {number:url.searchParams.get('number')} : productionCompletion ? payload : write),
          actorEmail: session.user.email.toLowerCase()}
      } : args;
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: {apikey: config.publicKey, Authorization: 'Bearer ' + session.accessToken, 'Content-Type': 'application/json'},
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403 || data?.code === '42501') return forbidden();
      if (invoiceRegistration) {
        if (['40001','23505'].includes(data?.code)) return Response.json({error:data.message},{status:409});
        if (['22023','22P02'].includes(data?.code)) return Response.json({error:data.code==='22023'?data.message:'Controleer de factuurgegevens.'},{status:422});
        return response.ok && data?.ok === true && Array.isArray(data.records) ? Response.json(data) : unavailable();
      }
      if (productionState) {
        if (!response.ok) return Response.json({error: data?.error || 'De orderplanning kon niet worden opgehaald.'}, {status: response.status});
        return Array.isArray(data?.records) ? Response.json(data) : unavailable();
      }
      if (ownerWrite || productionCompletion) {
        if (!response.ok) return Response.json(data?.error ? data : {error: 'De wijziging kon niet centraal worden opgeslagen.'}, {status: response.status});
        return data?.ok === true && Number.isInteger(data.revision) ? Response.json(data) : unavailable();
      }
      if (issueLink) {
        if (data?.code === '22023') return Response.json({error: data.message}, {status: 422});
        if (response.ok && data === false) return Response.json({error: 'De offerte is centraal gewijzigd. Open de actuele offerte opnieuw.'}, {status: 409});
        return response.ok && data === true ? Response.json({token: payload.token}) : unavailable();
      }
      if (testQuote || acceptQuote) {
        if (data?.code === '22023') return Response.json({error: data.message}, {status: 422});
        if (response.ok && data === null) return Response.json({error:'De offerte is centraal gewijzigd. Open de actuele offerte opnieuw.'},{status:409});
        return response.ok && Array.isArray(data?.records) ? Response.json(data) : unavailable();
      }
      if (createOrder) {
        if (['22023','22P02'].includes(data?.code)) return Response.json({error: data.code==='22023'?data.message:'Controleer de ordergegevens.'},{status:422});
        if (['40001','23505'].includes(data?.code)) return Response.json({error:data.message},{status:409});
        return response.ok && data?.ok === true && data.header && Array.isArray(data.records) ? Response.json(data) : unavailable();
      }
      if (quoteUpdates) return response.ok && Array.isArray(data?.records) ? Response.json({records: data.records}) : unavailable();
      if ((archive || confirmation || projectPaths || vehicleFolder || orderDetails || repeatVehicle) && data?.code === '40001') return Response.json({error: data.message, conflict: true}, {status: 409});
      if ((archive || confirmation || projectPaths || vehicleFolder || orderDetails || repeatVehicle) && ['22023', '22P02'].includes(data?.code)) return Response.json({error: data.code === '22023' ? data.message : 'Ongeldige aanvraag.'}, {status: 400});
      if (confirmation || projectPaths) return response.ok && data?.kind === 'orderHeaders' && Number.isInteger(data.revision) ? Response.json(data) : unavailable();
      if(repeatVehicle)return response.ok&&Array.isArray(data)&&data.length===2?Response.json(data):unavailable();
      if(orderDetails)return response.ok&&data?.kind===payload.kind&&data.id===payload.id&&Number.isInteger(data.revision)?Response.json(data):unavailable();
      if(vehicleFolder)return response.ok&&data?.kind==='orders'&&Number.isInteger(data.revision)?Response.json(data):unavailable();
      if (data?.code === '22023') return Response.json({error: 'Ongeldige aanvraag voor centrale gegevens.'}, {status: 400});
      if (!response.ok || !Array.isArray(data?.records) || (archive ? data.ok !== true : typeof data.more !== 'boolean')) return unavailable();
      return Response.json(data);
    } catch (error) {
      if([422,503].includes(error.status))return Response.json({error:error.message},{status:error.status});
      return unavailable();
    }
  };
}
