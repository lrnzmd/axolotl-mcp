# Axolotl MCP

Collega [Axolotl](https://github.com/lrnzmd/axolotl) (prenotazione dei posti in ufficio) a un
assistente AI come Claude. Alcune cose che si possono chiedere:

- "Prenotami giovedì il solito posto"
- "Chi c'è domani a Milano?"
- "C'è una sala libera per 6 persone alle 15? Prenotala"
- "Quanti giorni sono venuto in ufficio negli ultimi 3 mesi?"
- "Che numero ha Mario Rossi, e quando viene in ufficio?" (solo amministratori)

## Installazione facile: Claude Desktop

Non servono né il terminale né Node.js. Axolotl deve essere acceso.

1. Procurati il file `axolotl.mcpb` (chi sviluppa lo crea con `npm run extension`, in `release/`).
2. In Axolotl crea un token: Il mio profilo → App collegate → Crea token.
3. Apri il file con Claude Desktop, premi Installa e incolla il token. Se non si apre: nelle
   impostazioni di Claude Desktop, Estensioni → Impostazioni avanzate → Installa estensione.

Il token viene salvato cifrato dal sistema operativo. Se Axolotl non gira sul tuo PC, cambia anche
l'indirizzo: deve usare https e finire con `/api`.

## Installazione manuale: Claude Code e altri

Servono Node 20.12 o successivo e Axolotl acceso.

1. **Compila il progetto**

   ```
   npm install
   npm run build
   ```

2. **Crea un token** in Axolotl: Il mio profilo → App collegate → Crea token. Si vede una volta sola.
   Accendi "Può prenotare e annullare" solo se vuoi che l'assistente lo faccia.

3. **Collega l'assistente**, con il percorso completo di `dist/index.js`.

   Claude Code:

   ```
   claude mcp add axolotl --scope user --env AXOLOTL_TOKEN=axl_... -- node "C:/percorso/axolotl-mcp/dist/index.js"
   ```

   Claude Desktop (Impostazioni → Sviluppatore → Modifica configurazione, poi riavvia l'app):

   ```json
   {
     "mcpServers": {
       "axolotl": {
         "command": "node",
         "args": ["C:/percorso/axolotl-mcp/dist/index.js"],
         "env": { "AXOLOTL_TOKEN": "axl_..." }
       }
     }
   }
   ```

| Variabile       | Uso                                                                                 |
| --------------- | ----------------------------------------------------------------------------------- |
| `AXOLOTL_TOKEN` | Token personale, obbligatorio                                                       |
| `AXOLOTL_URL`   | API di Axolotl, default `http://localhost:3000/api`. Fuori da localhost serve https |

## Tool

| Tool                   | Cosa fa                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| `il_mio_profilo`       | Data di oggi, sede predefinita, solito posto, riepilogo                        |
| `sedi`                 | Elenco delle sedi                                                              |
| `le_mie_prenotazioni`  | Posti e sale riunioni prenotati in un periodo                                  |
| `prossimi_giorni`      | Quanto è piena una sede nelle prossime 4 settimane                             |
| `posti_liberi`         | Posti prenotabili in un giorno e in una fascia                                 |
| `chi_ce`               | Chi ha prenotato un posto in un giorno                                         |
| `sale_riunioni`        | Sale e orari occupati, filtrabili per capienza e orario                        |
| `le_mie_statistiche`   | Presenze nel mese corrente o negli ultimi 3, 6 o 12 mesi                       |
| `prenota_posto`        | Prenota un posto (token con permesso di scrittura)                             |
| `annulla_prenotazione` | Annulla la prenotazione di un posto (token con permesso di scrittura)          |
| `prenota_sala`         | Prenota una sala riunioni di qualsiasi sede (token con permesso di scrittura)  |
| `annulla_sala`         | Annulla la prenotazione di una sala riunioni (token con permesso di scrittura) |
| `cerca_utenti`         | Utenti con email, telefono, qualifica, ruolo e sede (admin)                    |
| `prenotazioni_utente`  | Posti e sale prenotati da un utente in un periodo (admin)                      |
| `statistiche_utente`   | Presenze di un utente (admin)                                                  |

I permessi sono quelli di Axolotl, controllati dal server a ogni richiesta:

| Ruolo         | Dati degli altri utenti                                              | Prenotazioni che può annullare                  |
| ------------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| Utente        | Solo nome e posto di chi è in ufficio, e chi ha prenotato una sala   | Solo le proprie                                 |
| Admin di sede | Anche contatti, prenotazioni e statistiche, solo per le proprie sedi | Anche quelle di altri nelle sedi che amministra |
| Super admin   | Anche contatti, prenotazioni e statistiche, per tutte le sedi        | Tutte                                           |

Nessuno, nemmeno un amministratore, può creare, modificare o eliminare utenti da qui.

Prenotare è sempre a proprio nome. Prima di annullare la prenotazione di un altro l'assistente deve
dire di chi è e avere conferma.

Limiti: le chiusure straordinarie della sede non
compaiono in `posti_liberi`: la prenotazione viene rifiutata con il motivo.

## Sicurezza e privacy

- Il token vale quanto un accesso al tuo account per le azioni qui sopra: non condividerlo e non
  metterlo in un repository. Si revoca dal profilo; cambiare password revoca tutti i token.
- Il server Axolotl accetta i token personali solo per le operazioni elencate in
  `server/src/modules/auth/domain/api-tokens.ts`. Niente password, modifica degli utenti o altri token.
- Il token di un amministratore legge i dati personali degli utenti che gestisce: dagli una durata
  breve e revocalo se non lo usi.
- Nomi e presenze dei colleghi arrivano al fornitore dell'assistente AI; email e telefono solo
  se li cerca un amministratore. Prima di farlo usare ad altri, verificalo con l'azienda.

## Sviluppo

```
npm run dev      # avvio senza compilare
npm run check    # tipi, lint, formattazione e test
npm run extension  # crea release/axolotl.mcpb per Claude Desktop
```

- `src/server.ts`: i tool. Non dipende da come il server è esposto (oggi stdio, domani HTTP).
- `src/api.ts`: chiamate ad Axolotl. `src/schemas.ts`: solo i campi usati, gli altri si scartano.
- Un tool che usa un endpoint nuovo richiede di aggiungerlo anche all'elenco in `api-tokens.ts`.
- Niente `console.log`: stdout è il canale del protocollo. Per il debug usa `console.error`.
