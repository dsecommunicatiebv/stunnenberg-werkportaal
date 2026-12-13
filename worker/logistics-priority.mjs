// Access to the list's shared ordering is independent of the existing plan records.
export async function logisticsPriorityRoute(request, env, respond, verifyPersonnel, readSession) {
  const account = request.headers.get('oai-authenticated-user-id');
  if (!account) return respond({error:'Meld je aan om de prioriteitenlijst te openen.'}, 401);

  const storage = env.LOGISTICS_DB, store = env.LOGISTICS_STORE;
  const origin = new URL(request.url).origin;
  if (!['GET','POST'].includes(request.method)) return respond({error:'Verkeerde methode.'}, 405);
  const writing = request.method === 'POST';
  if (writing && request.headers.get('origin') !== origin) return respond({error:'Niet toegestaan.'}, 403);
  if (!storage && !store) return respond({error:'De gedeelde volgorde is tijdelijk niet beschikbaar.'}, 503);

  let canMove = false, needsLogin = true, loginUnavailable = false;
  const session = readSession(request);
  if(session){
    try{
      const result = await verifyPersonnel(account,session);
      const user = result.status === 200 ? result.data.user : null;
      needsLogin = !user;
      loginUnavailable = result.status >= 500;
      canMove = ['arnoud','jennifer','berry'].includes(user?.username);
    }catch{loginUnavailable=true;}
  }
  if(writing){
    if(loginUnavailable) return respond({error:'De personeelslogin is tijdelijk niet beschikbaar.'},503);
    if(needsLogin) return respond({error:'Meld je aan met je eigen voornaam en code.'},401);
    if(!canMove) return respond({error:'Je account mag de logistieke volgorde niet wijzigen.'},403);
  }
  try {
    if (request.method === 'GET') {
      const row = store ? await store.read('priority') : await storage.prepare('SELECT revision, item_ids FROM logistics_priority WHERE id = 1').first();
      return respond({canMove, needsLogin, loginUnavailable, revision:row?.revision ?? 0, ids:store ? row.entries : row ? JSON.parse(row.item_ids) : []});
    }

    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return respond({error:'Ongeldige invoer.'}, 415);
    const input = await request.text();
    if (input.length > 200000) return respond({error:'De prioriteitenlijst is te groot.'}, 413);
    let data;
    try { data = JSON.parse(input); }
    catch { return respond({error:'Ongeldige invoer.'}, 400); }
    const {ids,revision} = data || {};
    const validId = id => typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id));
    if (!Array.isArray(ids) || !ids.length || ids.length > 10000 || !ids.every(validId) ||
        new Set(ids).size !== ids.length || !Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER)
      return respond({error:'Controleer de prioriteitenlijst.'}, 400);

    const encoded = JSON.stringify(ids);
    if (store) {
      const changed = await store.write('priority', revision, ids);
      if (!changed) return respond({error:'De volgorde is elders gewijzigd.'}, 409);
      return respond({canMove, needsLogin, loginUnavailable, revision:revision + 1, ids});
    }
    const statement = revision === 0
      ? storage.prepare('INSERT INTO logistics_priority (id, revision, item_ids) VALUES (1, 1, ?) ON CONFLICT (id) DO NOTHING').bind(encoded)
      : storage.prepare('UPDATE logistics_priority SET item_ids = ?, revision = revision + 1 WHERE id = 1 AND revision = ?').bind(encoded, revision);
    const result = await statement.run();
    if (!result.meta.changes) return respond({error:'De volgorde is elders gewijzigd.'}, 409);
    return respond({canMove, needsLogin, loginUnavailable, revision:revision + 1, ids});
  } catch {
    return respond({error:'De gedeelde volgorde is tijdelijk niet beschikbaar.'}, 503);
  }
}
