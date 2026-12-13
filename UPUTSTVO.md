# Web Radar — uputstvo za podešavanje (korak po korak)

Sve je besplatno: GitHub (privatni repozitorijum), Cloudflare Workers (besplatan plan), Telegram bot.

## A. Telegram bot
1. Telegram → **@BotFather** → `/newbot` → ime i korisničko ime (završava se na `bot`).
2. Kopiraj **token** (počinje brojem, npr. `123456:ABC…`). Nikad ga ne deli javno. Ako procuri: BotFather → `/revoke`.
3. Otvori svog bota i pritisni **Start**.

## B. GitHub
1. github.com → **New repository** → ime npr. `web-radar2` → **Private** → Create.
2. Otpremi sadržaj foldera `web-radar` (Add file → Upload files), uključujući `public/`, `relay/`, `scripts/`, `test/`.
3. Fajlovi sa tačkom (`.github/workflows/…`) pravi se preko **Add file → Create new file** (ime: `.github/workflows/probe.yml`).

## C. Cloudflare
1. cloudflare.com → besplatan nalog → **Workers & Pages → Create → Import a repository** → izaberi repo.
2. Ime workera mora biti isto kao `name` u `wrangler.toml` (npr. `web-radar2`). Deploy command: `npm run deploy`.
3. Posle prvog deploy-a: **Settings → Variables and Secrets → Add** → tip **Secret**:
   - `KEY` = dug slučajan ključ (isti upisuješ u aplikaciji).
   - opciono `SR_PROXY` = `http://korisnik:lozinka@host:port` (srpski proxy, vidi odeljak F).
4. Proveri: `https://IME.TVOJE-IME.workers.dev/health?k=KLJUC` → `"ok":true,"kv":true`.

## D. Aplikacija
1. Otvori adresu workera (telefon: meni → Dodaj na početni ekran).
2. **Više**: Ključ za Cloudflare (isti kao `KEY`), Telegram token → **Proveri token** → botu pošalji `/start` → **Pronađi chat** → **Test** → Sačuvaj.
3. **☁️ Poveži Cloudflare** — sva praćenja prelaze na Cloudflare.
4. Opciono: besplatan **Jina ključ** (jina.ai) u polje „Jina API ključ“; smanjuje greške 429 za JavaScript sajtove i pomaže kod sajtova koji blokiraju Cloudflare.

## E. Praćenja
- **Preko bota:** pošalji link; izaberi uslov dugmetom; `/interval 1 480` = provera 3× dnevno.
- **Preko aplikacije:** ＋ → link → Pronađi izvor podataka → izaberi broj → uslov i prag → uključi ☁️ → Sačuvaj.
- Komande: `/lista`, `/status`, `/zadnje 24`, `/istorija 2`, `/greske`, `/proveri`, `/izvestaj`, `/prag 1 117.5`, `/pauza`, `/nastavi`.
- Besplatan plan: koristi intervale **≥ 5 min**; za „3 puta dnevno“ postavi 480.

## E2. Verzije stranice i „šta se promenilo“ (kao u Web Alert-u)
Za praćenja **cele stranice** worker čuva poslednjih 6 verzija teksta (samo kad se stranica promeni).
- **Telegram:** pri promeni stiže poruka „šta se promenilo“ sa ➖ uklonjeno i ➕ dodato. `/promena 2` pokazuje razliku poslednje dve verzije, `/verzije 2` spisak verzija.
- **Aplikacija:** na kartici je plavi broj nepregledanih promena. Detalji → **Verzije stranice**: izaberi dve verzije; crveno = uklonjeno, zeleno = dodato, reči koje su se promenile su posebno označene.
- Verzije postoje samo za praćenja sa ☁️ (Cloudflare), nema ih za praćenje jednog broja.

## F. Sajtovi koji blokiraju inostranstvo (🇷🇸)
Redom, staje se čim jedno proradi:
1. **Jina ključ** (D4) — često dovoljno.
2. **GitHub probe:** Actions → *Probe sajta* → Run workflow. Ako piše „✔ SAJT SE OTVARA“, uključi `relay.yml` (tajne `WORKER_URL` i `RADAR_KEY` u Settings → Secrets → Actions).
3. **Srpski proxy** (kao „VPN“): kao Secret `SR_PROXY` upiši `http://korisnik:lozinka@host:port` proxy-ja u Srbiji (HTTP CONNECT, bez `https://`). Zatim u botu `/srbija https://sajt.rs/stranica`. Worker tada sam čita sajt kroz proxy. Pravi VPN protokoli (WireGuard/OpenVPN) u Cloudflare worker-u ne postoje; proxy je ekvivalent. Proxy možeš da imaš: na svom srpskom hostingu/računaru (npr. tinyproxy sa otvorenim portom i lozinkom) ili iz plaćenog servisa sa lokacijom Srbija. Javni besplatni proxy-ji nisu preporučeni (nepouzdani i nesigurni).
4. **Uređaj u Srbiji:** `relay/relay.py` (vidi `relay/README.md`).

## G. Ograničenja i održavanje
- KV upisi 1000/dan: bot upozorava na 80%. 3 provere dnevno troše oko 3–10 upisa.
- Greška sajta se javlja posle 3 neuspele provere; kod intervala 8 h to je ~24 h. Gledaj `/greske` ili dnevni izveštaj.
- Posle izmene `worker.js` pokreni `npm run sync` (ili ručno zameni oba fajla na GitHub-u).
- Ključ i token nikad ne idu u fajlove repozitorijuma.
