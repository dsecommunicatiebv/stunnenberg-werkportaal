# Stunnenberg Werkportaal — database-inrichting

Project: `psshegbifrbpmcnvbqxm` (eu-west-1, bestaand project).
Ingericht op 14 november 2026. Geen Access-import uitgevoerd. Geen gebruikers aangemaakt.

## Wat is toegepast

- `schema/portal_core.sql`: 16 relationele portaal-tabellen, controles, RLS, transactieregels en auditregistratie.
- `schema/portal_policy_optimization.sql`: dezelfde toegangsregels samengevoegd per bewerking, extra FK-indexen en controles tegen niet-eindige bedragen.
- Dit zijn bronbestanden van reeds toegepaste remote migraties; niet nogmaals ongecontroleerd uitvoeren. Raadpleeg de Supabase-migratiehistorie voor de toegepaste versies.
- `tests/portal_access.sql`: tijdelijke testgebruikers en voorbeeldrecords, binnen één transactie die wordt teruggedraaid. Test klantisolatie, verborgen concepten/interne kosten/planning, offerte-akkoord, afdelingsrechten, urenregistratie, meerdere medewerkers, versiecontrole en audit.

## Identiteit en toegang

De database gebruikt Supabase Auth-gebruikers. `portal_members` kent hun expliciet een rol toe: admin, office, studio, logistiek, montage of customer. Klanten zijn gekoppeld aan één klant-ID. Een aangemelde gebruiker zonder actieve toewijzing krijgt geen toegang tot bedrijfsgegevens. Rollen komen niet uit door gebruikers wijzigbare metadata.

Microsoft Entra-aanmelding is nog NIET geactiveerd. De bestaande demo blijft achter ChatGPT-aanmelding; de productieweergave is nog niet aangesloten op deze database. De demo-toggle 'Bekijk als klant' is geen toegangsbeveiliging en wordt niet gebruikt voor productie.

De ICT-beheerder moet de Entra-appregistratie instellen met Supabase redirect:
`https://psshegbifrbpmcnvbqxm.supabase.co/auth/v1/callback`.
Tenant ID en Application/Client ID mogen via normale projectcommunicatie worden aangeleverd. Het client secret moet rechtstreeks in een beveiligde configuratie worden gezet. Geen secrets in Git, browsercode of chat.

Bij Microsoft-koppeling: eigen tenant voor medewerkers, expliciete toewijzing, MFA volgens ICT-beleid en claims `email` / `xms_edov`. Klantidentiteit apart ontwerpen; geen medewerkerrol toekennen op basis van alleen een e-maildomein. Eerste admin alleen na geverifieerde aanmelding en bevestiging van de gebruikersidentiteit toekennen.

## Uitwisseling met Access

Nog niet gebouwd. De schema's bevatten wel expliciete externe sleutels:
- klant: `access_customer_number`;
- order: `work_route` + `access_order_id`;
- orderregel: `work_route` + `access_orderregelid`;
- planactiviteit: `access_planitemid`.
Drukwerk en belettering blijven verschillende routes. Geen jaarfilter. Specificaties zijn een JSON-object; pagina-opbouw blijft tekst, bijvoorbeeld `60+4`.

## Datagrens

Klanten kunnen aanvragen indienen, eigen openbare offerteversies bekijken en één reactie op een actuele aangeboden versie geven. Aangeboden offerte-inhoud wordt bevroren; wijzigen vereist een nieuwe versie. Een reactie wordt onder een database-lock gecontroleerd en werkt de status en opvolging transactioneel bij. Er worden nog geen echte e-mails of herinneringen verzonden.

Interne kostprijzen staan apart van de klant-offertegegevens. Klanten zien alleen de klantfasen; planningsinstructies, medewerkers, tijdregistratie en audit blijven intern. Medewerkers kunnen de planning van hun eigen afdeling aanpassen; admin/office beheert klantgegevens, calculaties en offertes. Een revocable lidmaatschap wordt bij iedere databasebewerking opnieuw gecontroleerd.

## Nog te verbinden

1. Microsoft Entra-appregistratie en veilige providerconfiguratie via ICT.
2. Productie-interface op Supabase-sessies, rolcontroles en centrale CRUD aansluiten; geen brede JSON-snapshot-sync uit de demo.
3. GitHub-account/repository verbinden; er bestaat nog geen aparte GitHub-repository voor dit project. De bron is momenteel opgeslagen in de repository van het privéportaal.
4. DNS bij Squarespace en certificaatvalidatie voor app.stunnenberg.nl. De domeinkoppeling is gereserveerd, nog niet actief.
5. Klantuitnodigingen en bestandsopslag, e-mailverzending en later Access-synchronisatie.

## DNS-voorbereiding (alleen subdomein app)

Bevestig eerst bestaande records in Squarespace. Wijzig geen bestaande www-, root- of e-mailrecords.

| Type | Host binnen stunnenberg.nl | Waarde |
| --- | --- | --- |
| CNAME | app | custom-domains.chatgpt.site. |
| TXT | _openai-site-verification.app | openai-site-verification=iv5e5cCzkose4iBqW6ICQ2coCBHn9hLxkGjMkQ0WSg0 |
| TXT | _cf-custom-hostname.app | e2525323-4a2f-4f30-a7ee-e8344519b96b |

De TXT-records zijn domeinvalidatie, geen wachtwoorden. Controleer de actuele domeinstatus voordat records worden ingesteld. De huidige host gebruikt nog ChatGPT-toegang; Microsoft-aanmelding vervangt deze niet automatisch.

Bronnen: https://supabase.com/docs/guides/auth/social-sign-in/auth-azure en https://supabase.com/docs/guides/database/postgres/row-level-security.
