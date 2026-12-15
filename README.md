# Axolotl MCP

Collega [Axolotl](https://github.com/lrnzmd/axolotl) (prenotazione dei posti in ufficio) a un
assistente AI come Claude. Alcune cose che si possono chiedere:

- "Prenotami giovedì il solito posto"
- "Chi c'è domani a Milano?"
- "C'è una sala libera per 6 persone alle 15?"
- "Quanti giorni sono venuto in ufficio negli ultimi 3 mesi?"

## Installazione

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

| Tool                   | Cosa fa                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `il_mio_profilo`       | Data di oggi, sede predefinita, solito posto, riepilogo            |
| `sedi`                 | Elenco delle sedi                                                  |
| `le_mie_prenotazioni`  | Posti e sale riunioni prenotati in un periodo                      |
| `prossimi_giorni`      | Quanto è piena una sede nelle prossime 4 settimane                 |
| `posti_liberi`         | Posti prenotabili in un giorno e in una fascia                     |
| `chi_ce`               | Chi ha prenotato un posto in un giorno                             |
| `sale_riunioni`        | Sale e orari occupati, filtrabili per capienza e orario            |
| `le_mie_statistiche`   | Presenze nel mese corrente o negli ultimi 3, 6 o 12 mesi           |
| `prenota_posto`        | Prenota un posto (token con permesso di scrittura)                 |
| `annulla_prenotazione` | Annulla una propria prenotazione (token con permesso di scrittura) |

Limiti: le sale riunioni si possono solo consultare. Le chiusure straordinarie della sede non
compaiono in `posti_liberi`: la prenotazione viene rifiutata con il motivo.

## Sicurezza e privacy

- Il token vale quanto un accesso al tuo account per le azioni qui sopra: non condividerlo e non
  metterlo in un repository. Si revoca dal profilo; cambiare password revoca tutti i token.
- Il server Axolotl accetta i token personali solo per le operazioni elencate in
  `server/src/modules/auth/domain/api-tokens.ts`. Niente password, gestione utenti o altri token.
- Nomi e presenze dei colleghi arrivano al fornitore dell'assistente AI. Email e telefono no.
  Prima di farlo usare ad altri, verificalo con l'azienda.

## Sviluppo

```
npm run dev      # avvio senza compilare
npm run check    # tipi, lint, formattazione e test
```

- `src/server.ts`: i tool. Non dipende da come il server è esposto (oggi stdio, domani HTTP).
- `src/api.ts`: chiamate ad Axolotl. `src/schemas.ts`: solo i campi usati, gli altri si scartano.
- Un tool che usa un endpoint nuovo richiede di aggiungerlo anche all'elenco in `api-tokens.ts`.
- Niente `console.log`: stdout è il canale del protocollo. Per il debug usa `console.error`.
