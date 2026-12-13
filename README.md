# Web Radar

Praćenje sajtova (cene, stanje, nove objave, promene) **24/7** na Cloudflare Workers, sa obaveštenjima i komandama preko Telegrama. Aplikacija (`public/index.html`) i worker (`worker.js`) idu zajedno.

> ⚠️ **Repozitorijum držite PRIVATNIM i nikad ne upisujte ključ (`KEY`) ni Telegram token u fajlove.** Ključ se postavlja kao *Secret* u Cloudflare-u (dole), a Telegram token se unosi samo u aplikaciji.

## 1. Stavi na GitHub
```bash
git init && git add . && git commit -m "Web Radar"
git branch -M main
git remote add origin https://github.com/TVOJE-IME/web-radar.git   # PRIVATNI repo
git push -u origin main
```

## 2. Poveži GitHub sa Cloudflare-om (automatski deploy na svaki push)
1. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → izaberi repo (prvi put dozvoli GitHub pristup).
2. Ime projekta mora biti **web-radar** (isto kao `name` u `wrangler.toml`). Build command ostavi prazno, deploy command: `npx wrangler deploy`.
3. Sačuvaj i sačekaj prvi deploy. KV baza (`RADAR`) i Cron (svaki minut) se prave sami iz `wrangler.toml`.
4. **Postavi ključ:** Worker `web-radar` → **Settings → Variables and Secrets → Add** → tip **Secret**, ime `KEY`, vrednost = dugačak slučajan ključ (npr. `openssl rand -hex 16`). Isti ključ upiši u aplikaciji.
5. Otvori `https://web-radar.<tvoje-ime>.workers.dev` (i na telefonu → „Dodaj na početni ekran“).
6. U aplikaciji: **Više → podešavanja**: upiši **Ključ za Cloudflare**, **Telegram token** (od @BotFather) → „Proveri token“ → pošalji botu `/start` → Sačuvaj → **☁️ Poveži Cloudflare**.

Provera: `https://web-radar.<ime>.workers.dev/health?k=TVOJ_KLJUC` → `"kv":true` i `run` se menja svakog minuta.

### KV greška pri deploy-u
Ako deploy javi grešku za KV: `npx wrangler kv namespace create RADAR`, pa u `wrangler.toml` ispod `[[kv_namespaces]]` dodaj `id = "<id iz odgovora>"` i pushuj.

### Alternativa: deploy preko GitHub Actions
Vidi `.github/workflows/deploy.yml.example` (koristi jedno ili drugo, ne oba).

## 3. Kad menjaš `worker.js`
Aplikacija sadrži kopiju worker-a (dugme „Kopiraj kod za Worker“). Posle izmene pokreni `npm run sync` (CI proverava da su iste: `npm run check`).

## Ograničenja besplatnog plana (važno za 24/7)
| Limit | Besplatno | Posledica |
|---|---|---|
| KV upisi | 1000 / dan | Svaki minut u kom se neka provera izvrši = 1 upis. Koristi **intervale od 5 min ili više** (≈290 upisa/dan). Interval 1 min troši ~1440 upisa/dan i **staje do ponoći UTC**. Worker te upozori na Telegramu pri 80%. |
| Spoljni zahtevi po pokretanju | 50 | Worker sam deli provere na više minuta (najstarije prvo). |
| CPU po pokretanju | 10 ms | Za desetak i više praćenja (ili velike istorije) pređi na **Workers Paid ($5/mes)**; tada u Variables dodaj `SUBLIM` = `900`. |

Opciono (render JS sajtova): kao Secret dodaj `ACC` (Cloudflare Account ID) i `TOK` (API token sa pravom *Browser Rendering*). Bez njih se koristi r.jina.ai kao rezerva.

## Sajtovi koji blokiraju inostranstvo (npr. rgz.gov.rs)
Cloudflare ne može da čita sajt kao da je u Srbiji. Za takve sajtove koristi **relay**: skripta na uređaju sa srpskom IP adresom šalje sadržaj worker-u. Vidi `relay/README.md` i bot komandu `/srbija`.

## Lokalno
```bash
npm install
cp .dev.vars.example .dev.vars   # upiši svoj KEY
npm run dev                      # http://localhost:8787
npm test                         # testovi logike worker-a
```
