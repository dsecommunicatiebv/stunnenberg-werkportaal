# Stunnenberg werkportaal — Azure-overdracht

20 november 2026. Zelfstandige Node-adapter opgeleverd en lokaal getest; nog niet op Azure gepubliceerd of met de echte Microsoft-aanmelding getest. De huidige ChatGPT Sites-versie blijft beschikbaar tijdens de overdracht.

## Techniek en commando's

Vanilla JavaScript/HTML/CSS-frontend met bestaande fetch-serverroutes; geen React, Next.js, Express of server-side rendering. De Azure-adapter gebruikt de Node HTTP-server en de vastgepinde officiële Supabase JS-client. Database, Edge Functions en authenticatie blijven bij het bestaande Supabase-project `psshegbifrbpmcnvbqxm`. Microsoft Entra ID is de identiteitsprovider.

- Runtime: Linux, Node.js **24.x** (lokaal getest op 24.22.3).
- Installatie vanuit bron: `npm ci`.
- Adaptertests: `npm run test:azure`.
- Azure-build: `npm run build:azure` → `dist-azure/`.
- Definitief productie-startcommando: **`npm start`**, oftewel **`node server.mjs`**.
- De server luistert op `0.0.0.0` en de door Azure ingestelde `PORT` (fallback 8080).
- Healthcheck: **`/healthz`**, geeft alleen `ok`, geen gegevens of externe bereikbaarheidscontrole.
- `npm run dev` is uitsluitend een lokale preview, geen productie-startcommando.
- `npm run build` blijft de bestaande **Sites/Cloudflare Worker-build**. Gebruik voor Azure expliciet `build:azure`.

## Aanbevolen deployment door ICT

1. Maak een **private** repository aan en importeer het schone broncodepakket. Gebruik geen geschiedenis/bundle uit de bestaande Sites-repository: daarin kunnen oude bedrijfsprojecties staan. Het pakket bevat code, lockfile, tests en documentatie; geen `.git`, `node_modules`, echte `.env`, klant-/personeelsprojecties of bestaande runtime-builds.
2. CI op Node 24 Linux: `npm ci`, `npm run test:azure`, `npm run build:azure`.
3. Installeer in `dist-azure` de runtimeafhankelijkheden met `npm ci --omit=dev`. Maak een deployment-ZIP van **de inhoud** van deze map inclusief `node_modules` (geen bovenliggende map). Deploy vanuit die vastgelegde commit/artifact. Dit is geen statische website: er is een draaiend Node-proces nodig.
4. Azure Linux App Service: Node 24 LTS, HTTPS Only, Always On indien het gekozen abonnement dit ondersteunt, startcommando `npm start`, healthcheck `/healthz`. Bij dit reeds gebouwde ZIP-pakket `SCM_DO_BUILD_DURING_DEPLOYMENT=false`; geen tweede Oryx-build laten uitvoeren. Configureer geheimen als beveiligde appinstellingen/Key Vault-verwijzingen, niet in Git.
5. Plaats de vier private projecties afzonderlijk in de beveiligde persistente map uit `PRIVATE_DATA_DIR`. Geef alleen het appproces leestoegang. Laat `/home`-opslag persistent zijn. Deze map hoort **buiten** `wwwroot/web`. De server weigert te starten als vereiste bestanden ontbreken of ongeldig zijn.
6. Koppel `app.stunnenberg.nl`, controleer het eerder voorbereide DNS-record en activeer het certificaat. De app accepteert applicatieverzoeken alleen op de canonieke host uit `APP_ORIGIN`. Alleen de minimale healthcheck accepteert de Azure-probehost. Gebruik voor een testslot een eigen HTTPS-host en overeenkomstige instellingen.
7. Rond onderstaande acceptatietest af en schakel pas daarna productiegebruik over. Bewaar de bestaande werkende omgeving en vorige artifact/configuratie voor terugrollen.

## Omgevingsvariabelen

Het meegeleverde `.env.example` bevat alleen lege voorbeeldwaarden. De server leest Azure-appinstellingen; een lokaal `.env`-bestand wordt niet automatisch geladen. Voor lokaal testen kan Node 24 `node --env-file=.env server.mjs` gebruiken, met een lokale APP_ORIGIN en niet-productie NODE_ENV.

| Variabele | Verplicht / doel |
| --- | --- |
| `NODE_ENV` | `production` op Azure |
| `PORT` | Door Azure geleverd; lokaal 8080 |
| `APP_ORIGIN` | `https://app.stunnenberg.nl`, alleen origin, geen pad |
| `SUPABASE_URL` | `https://psshegbifrbpmcnvbqxm.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Publiceerbare key of bestaande anon-key, **geen service-role/secret-key** |
| `AUTH_ALLOWED_EMAILS` | Expliciete toegelaten e-mails; initieel uitsluitend `arnoud@stunnenberg.nl` |
| `AUTH_SESSION_HOURS` | Optioneel, standaard 8, absoluut maximum 24 uur |
| `SESSION_ENCRYPTION_KEY` | Geheim: base64 van exact 32 willekeurige bytes; gelijk op alle instanties, niet per start regenereren |
| `PRIVATE_DATA_DIR` | Absolute beveiligde persistente map, bijvoorbeeld `/home/data/stunnenberg` |
| `PERSONNEL_FUNCTION_URL` | Bestaande personeel-Edge-Function-URL in hetzelfde Supabase-project |
| `WORKSPACE_FUNCTION_URL` | Bestaande werkruimte-Edge-Function-URL in hetzelfde Supabase-project |
| `PERSONNEL_PUBLISHABLE_KEY` | Optioneel afwijkende bestaande publiceerbare gatewaykey; anders bovengenoemde publiceerbare key |
| `PERSONNEL_GATEWAY_KEY` | Bestaand servergeheim, moet passen bij de controles in de bestaande Edge Functions |
| `GOOGLE_MAPS_API_KEY` | Optioneel; vereist voor routeberekening. Controleer Azure-uitgaande IP-beperkingen |
| `MAPS_ALLOWED_EMAILS` | Optioneel, standaard Arnoud; verandert geen overige autorisaties |
| `PRINTCOM_FUNCTION_URL` | Optioneel; bestaande `/functions/v1/printcom`-URL in hetzelfde project |
| `PRINTCOM_GATEWAY_KEY` | Vereist zodra PRINTCOM_FUNCTION_URL is ingesteld; bestaand overeenkomend servergeheim |

Nieuwe sessiesleutel genereren op een beveiligde beheermachine:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

De bestaande gatewaygeheimen worden veilig overgedragen of door ICT uit het huidige hostingbeheer ingesteld. Ze zijn niet af te leiden uit het broncodepakket. Roteren vereist afstemming met Supabase; roteer niet eenzijdig. De Supabase service-role key en Microsoft-clientsecret blijven bij Supabase en horen niet in de Azure-frontendconfiguratie. Print.com API-key blijft eveneens in de bestaande Edge Function.

## Private projecties

Afzonderlijk over te dragen, geen openbare assets en niet in dit pakket:

- `customer-directory.json` — serverprojectie van klanten/contacten/adressen.
- `planning-capacity.json` — personeelscapaciteit.
- `year-cards.json` — historische jaaroverzichten.
- `order-archive.json` — gedeeltelijke historische orderprojectie.

Deze zijn serverprojecties naast de centrale Supabase-data, geen nieuwe database-import. Maak geen nieuwe Supabase-database aan en overschrijf bestaande apprecords niet. Bestaande browser-localStorage en domeincookies verhuizen niet automatisch; controleer/exporteer eventuele nog uitsluitend lokaal bewaarde calculaties en instellingen vóór de domeinwissel.

## Microsoft / Supabase-aanmelding

Configureer Supabase Auth Site URL op de gekozen apphost en sta de exacte redirect toe: `https://app.stunnenberg.nl/auth/callback`. Voor een testslot afzonderlijk de exacte callback-URL toevoegen. De Microsoft OAuth-callback blijft `https://psshegbifrbpmcnvbqxm.supabase.co/auth/v1/callback`.

Entra tenant: `f85b5c02-c6ba-48ba-8c71-91c8fed1dabd`; client ID: `4e68f8b4-4c7d-4d9a-aff4-476d29cf1ff3`. Stel in de Supabase Azure-provider de tenantspecifieke URL in: `https://login.microsoftonline.com/f85b5c02-c6ba-48ba-8c71-91c8fed1dabd`. ICT beheert het clientsecret en de eerder ingestelde email-/xms_edov-claims. Vraag de `email`-scope aan (adapter doet dit).

De adapter gebruikt OAuth PKCE, een versleutelde HttpOnly/Secure flowcookie en versleutelde sessiecookies. Identiteit wordt bij Supabase via `getUser` gecontroleerd. Inkomende ChatGPT-/Azure-identiteitsheaders en Authorization-headers geven geen toegang; pas na controle worden bestaande serverroutes van geverifieerde identiteit voorzien. Geen CORS-toegang, state changes vereisen de eigen origin, antwoorden zijn niet cachebaar. `/account` bevat uitloggen; `/login` start de Microsoft-aanmelding.

**Eerste oplevering is de bestaande interne Arnoud-omgeving.** Alleen een e-mailadres toevoegen geeft geen beheerdersrechten: bestaande serverroutes blijven tot Arnoud beperkt. Gebruik dit pakket nog niet als onbeperkt medewerkers- of klantenportaal. Die rollen en schermtoegang moeten afzonderlijk worden aangesloten en getest. De bestaande personeels-PIN-controle blijft een aanvullende appcontrole, geen vervanging van Microsoft-authenticatie.

## Acceptatie en terugrollen

Lokaal gecontroleerd: configuratiefouten, ontbrekende sessie, vervalste identiteit, PKCE-flow met gesimuleerde provider, cookie-integriteit, toegangsweigering, absolute sessieduur, gelijktijdig vernieuwen, origincontrole en runtime-start. Bestaande businessroutes blijven hergebruikt. Een gesimuleerde OAuth-test is geen echte Microsoft-aanmelding.

Voor vrijgave door ICT en Arnoud:

1. HTTPS, `/healthz`, `/login`, echte Microsoft-aanmelding, onjuist account, uitloggen en opnieuw aanmelden testen.
2. Klant zoeken, bestaand dossier lezen en een herkenbaar testdossier bewaren; controleren in dezelfde Supabase-database.
3. Calculatie → offerte → order → planning controleren, inclusief PO-regels en prijsafspraken; geen echte klantmail/bestelling versturen tijdens de test.
4. Personeelscontrole, private projecties, Print.com-prijsopvraag en Google-reistijd controleren.
5. Herstart en indien van toepassing meerdere instanties testen met dezelfde sessiesleutel; geen tokens/cookies/authcodequery's in logging opnemen.
6. Terugrol testen naar vorige artifact/configuratie. Een databasewijziging wordt niet automatisch teruggedraaid door een code-rollback; deze hostingoverdracht vereist geen schemawijziging.

Nog nodig voor uitvoering: externe private repository-URL met passende schrijfrechten, Azure App Service/deploymenttoegang, veilige overdracht van bestaande instellingen en de private projecties, plus gezamenlijke test van de echte aanmelding. Geen van deze externe deployments is met dit pakket automatisch uitgevoerd.
