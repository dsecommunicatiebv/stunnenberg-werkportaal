# Introduction 
TODO: Give a short introduction of your project. Let this section explain the objectives or the motivation behind this project. 

# Getting Started
TODO: Guide users through getting your code up and running on their own system. In this section you can talk about:
1.	Installation process
2.	Software dependencies
3.	Latest releases
4.	API references

# Build and Test
TODO: Describe and show how to build your code and run the tests. 

# Contribute
TODO: Explain how other users and developers can contribute to make your code better. 

If you want to learn more about creating good readme files then refer the following [guidelines](https://docs.microsoft.com/en-us/azure/devops/repos/git/create-a-readme?view=azure-devops). You can also seek inspiration from the below readme files:
- [ASP.NET Core](https://github.com/aspnet/Home)
- [Visual Studio Code](https://github.com/Microsoft/vscode)
- [Chakra Core](https://github.com/Microsoft/ChakraCore)
## Nachtmail voor facturen in teststand

De Render Cron Job gebruikt `Dockerfile.invoice-test-mail` en het UTC-schema
`0 0,1 * * *`. De taak draait om 02:00 Nederlandse tijd en om 03:00 op de
dag waarop 02:00 door de zomertijd vervalt. De tweede 02:00 bij de overgang
naar wintertijd wordt overgeslagen.

Stel voor de taak `SUPABASE_URL`, `INVOICE_MAIL_SUPABASE_KEY` (server-side
Supabase-sleutel met de rol `service_role`), `INVOICE_MAIL_TENANT_ID`,
`INVOICE_MAIL_CLIENT_ID`, `INVOICE_MAIL_CLIENT_SECRET` en
`INVOICE_MAIL_SENDER` in. Beperk Microsoft 365-verzendrecht tot de gekozen
afzender. Zet `INVOICE_TEST_MAIL_ENABLED` pas na configuratie op `true`.

De taak stuurt uitsluitend naar `info@stunnenberg.nl`, met PDF, UBL/XML,
leveringsvoorwaarden en tips & tricks. Bestaande facturen zonder bekende
verzendstatus worden niet automatisch toegevoegd. Testverzending verandert de
verzendstatus voor de klant niet. Bij een onzekere uitkomst blijft de testmail
in de wachtrij met status `submitting` of `review`. Controleer in dat geval
de verzonden items van de gekozen mailbox voordat de factuur opnieuw wordt
ingepland.

Voor rechtstreeks verzenden van offerteproeven gebruikt de webservice dezelfde
vier Microsoft 365-instellingen (`INVOICE_MAIL_TENANT_ID`,
`INVOICE_MAIL_CLIENT_ID`, `INVOICE_MAIL_CLIENT_SECRET` en
`INVOICE_MAIL_SENDER`). Na toekenning van verzendrecht op de afzender kan
`QUOTE_TEST_MAIL_ENABLED` op de webservice op `true`. De server gebruikt
uitsluitend `info@stunnenberg.nl` als ontvanger.

## P:-schijf koppelen

De webservice op Render gebruikt `PROJECTS_CONNECTOR_TOKEN` met 32 willekeurige
bytes in hex op de webservice. De Windows-koppeling loopt via uitgaand HTTPS
naar het Werkportaal. Laat de Windows-agent draaien op een pc of server die
de map `P:\Projects` al kan lezen en er submappen in mag maken. Gebruik voor
onbeheerd draaien het UNC-pad van de Projects-map onder een Windows-account
met toegang tot die map.

Download [p-schijf-koppeling.ps1](https://app.stunnenberg.nl/p-schijf-koppeling.ps1)
en start het script op Windows vanuit PowerShell. Geef het pad naar de
Projects-map en de overeenkomende koppelsleutel op wanneer het script daarom
vraagt. De sleutel is een geheime Render-variabele en gaat niet in GitHub of
in de chat. Het agentvenster moet voor de eerste test open blijven.

Deze koppeling gebruikt één webservice-instantie op Render. Na een onderbreking
kan de opdracht vanuit het Werkportaal opnieuw worden uitgevoerd. De agent
kan mappen aanmaken en mapnamen en bestandstellingen ophalen binnen Projects.
