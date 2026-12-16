# Saywise

PWA per registrare le spese a voce. I dati finiscono in un Google Sheet nel Drive di chi la usa.

- **Stack**: Svelte 5, Vite, TypeScript, vite-plugin-pwa, Dexie (IndexedDB)
- **Nessun backend**: l'app parla direttamente con Google Sheets/Drive tramite l'accesso Google dell'utente
- **Permesso `drive.file`**: l'app vede solo il foglio che crea lei, non il resto del Drive

## Comandi

```bash
npm install
npm run dev      # sviluppo su http://localhost:5173
npm test         # test del parser
npm run check    # controllo dei tipi
npm run build    # build di produzione in dist/
```

## 1. Configurare Google Cloud (una volta, circa 10 minuti, gratuito)

1. Vai su <https://console.cloud.google.com/>, crea un progetto (es. «Saywise»).
2. **API e servizi → Libreria**: abilita **Google Sheets API** e **Google Drive API**.
3. **API e servizi → Schermata consenso OAuth** (o «Google Auth Platform»):
   - Tipo di utente: **Esterno**
   - Nome app, email di assistenza e email dello sviluppatore: usa la tua email
   - Ambiti (scopes): aggiungi `.../auth/drive.file` e `.../auth/userinfo.email`
   - **Utenti di test**: aggiungi la tua email (e poi quelle dei familiari, fino a 100)
   - Lascia lo stato di pubblicazione su **Test**
4. **API e servizi → Credenziali → Crea credenziali → ID client OAuth**:
   - Tipo: **Applicazione web**
   - **Origini JavaScript autorizzate**: `http://localhost:5173` e `https://<utente-github>.github.io`
   - **URI di reindirizzamento autorizzati**: `http://localhost:5173/` e `https://<utente-github>.github.io/<nome-repository>/` (con la barra finale)
5. Copia l'**ID client** (finisce con `.apps.googleusercontent.com`).

Per provare in locale: copia `.env.example` in `.env.local` e incolla l'ID client.

Al primo accesso Google mostra l'avviso «Google non ha verificato questa app»: è normale in modalità test. Premi **Continua**.

## 2. Pubblicare su GitHub Pages

1. Crea un repository su GitHub (es. `spese`) e carica il progetto sul ramo `main`.
2. **Settings → Pages → Source**: scegli **GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables**: crea la variabile `VITE_GOOGLE_CLIENT_ID` con l'ID client.
4. A ogni push su `main` il workflow esegue i test, fa la build e pubblica su `https://<utente-github>.github.io/<nome-repository>/`.

## 3. Installare sul telefono Android

1. Apri l'indirizzo in **Chrome**.
2. Banner «Installa app», oppure menu **⋮ → Installa app**.
3. Apri l'app → **Impostazioni → Accedi con Google**. Il foglio «Saywise» viene creato nel tuo Drive.
4. Al primo tap sul microfono concedi il permesso («Mentre usi l'app»).

Tenendo premuta l'icona compare la scorciatoia **Nuova spesa**.

## Come funziona

```
🎤 frase → SpeechRecognition (it-IT, 3 alternative)
  → parser (src/lib/parser): numeri a lettere, data, prezzo, quantità, market, prodotto, categoria
  → schermata di conferma (campi incerti evidenziati in giallo)
  → IndexedDB + coda (outbox) → Google Sheet (alla prima occasione con rete e accesso valido)
```

- **Offline**: le spese restano in coda sul telefono (⏳ nello storico) e partono appena possibile.
- **Accesso**: il token Google dura un'ora. Quando scade, alla sincronizzazione successiva compare «Accedi»; se il consenso è già stato dato, il passaggio è immediato.
- **Apprendimento**: se correggi un market o un prodotto (es. «lì del» → Lidl), il nome sentito diventa un alias, salvato nei fogli `Market` e `Prodotti`.
- **Più dispositivi**: l'app ritrova il proprio foglio tramite una proprietà nascosta del file su Drive.
- **Modifiche a mano nel foglio**: vengono lette alla sincronizzazione successiva.

### Fogli creati

| Foglio | Colonne |
|---|---|
| Spese | Data, Tipo (Uscita/Entrata), Descrizione, Categoria, Importo, Market / fonte, Pagamento, Quantità, Unità, ID (nascosta) |
| Prodotti | Nome, Alias, Categoria, Unità (solo prodotti creati o corretti da te) |
| Market | Nome, Alias (solo market creati o corretti da te) |

Puoi aggiungere o correggere righe direttamente nel foglio: l'app le legge alla sincronizzazione successiva. Le righe aggiunte a mano senza ID vengono ignorate.

## Prossime fasi

2. Market preferiti e lista settimanale, con caricamento della dieta
3. Statistiche e confronto prezzi dallo storico
4. Notifiche «sta per finire» / «qui conviene»
