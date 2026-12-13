# Web Radar — kompletno uputstvo, od prvog fajla do kraja

Pretpostavka: već imaš GitHub repozitorijum `jdragan1/web-radar2`, Cloudflare Worker `web-radar2` (adresa `https://web-radar2.dobrodosli.workers.dev`), KV `RADAR`, i Telegram bota. Ovo uputstvo ih **ažurira** i dodaje aplikaciju za telefon. Sve je besplatno. Sve adrese su `https://`.

---
## DEO 1 — Zamena fajlova u GitHub-u

### 1.1 Priprema
1. Preuzmi `web-radar-github.zip` i **raspakuj** ga. Dobijaš folder `web-radar` sa fajlovima.
2. Otvori GitHub u pregledaču (na računaru je lakše): `github.com/jdragan1/web-radar2`.

### 1.2 Šta se zamenjuje, a šta dodaje
Najlakše: **Add file → Upload files**, prevuci **sve fajlove i foldere** iz raspakovanog `web-radar` foldera, pa na dnu **Commit changes**. Fajl sa istim imenom i putanjom se prepiše, novi se dodaju. Ništa ne brišeš.

| Fajl u zip-u | Putanja u GitHub-u | Akcija |
|---|---|---|
| `worker.js` | koren | ZAMENA |
| `wrangler.toml` | koren | ZAMENA (u njemu već piše `name = "web-radar2"`, ne menjaj) |
| `package.json`, `package-lock.json` | koren | ZAMENA |
| `.gitignore` | koren | ZAMENA |
| `capacitor.config.json` | koren | NOVO |
| `public/index.html` | `public/` | ZAMENA |
| `public/sw.js`, `manifest.webmanifest`, `icon*.png/svg` | `public/` | ZAMENA/NOVO |
| `public/runners/radar.js` | `public/runners/` | NOVO |
| `apk/webradar.keystore` | `apk/` | NOVO |
| `.github/workflows/*.yml` | `.github/workflows/` | NOVO (`apk.yml`, `check.yml`, `probe.yml`, `relay.yml`) |
| `relay/`, `scripts/`, `test/`, `README.md`, `UPUTSTVO.md`… | isto | NOVO/ZAMENA |

**Skriveni folder `.github`:** ako ga prevlačenje ne uzme, otvori **Add file → Create new file**, u polje imena upiši `.github/workflows/apk.yml`, otvori `apk.yml` iz zip-a u Beležnici, kopiraj sve i nalepi. Isto za ostale `.yml` (bar `apk.yml` ti treba).

Ako prevlačenje foldera ne radi na telefonu, koristi računar ili uploaduj fajlove po folderu (prvo koren, pa `public`, pa `public/runners`, pa `apk`).

### 1.3 Privatni repozitorijum
GitHub → **Settings** → na dnu **Danger Zone → Change repository visibility → Make private**, potvrdi upisivanjem imena. Ako Cloudflare posle toga ne vidi repozitorijum: GitHub **Settings → Applications → Cloudflare Workers and Pages → Configure** → dodaj `web-radar2` u dozvoljene repozitorijume.

---
## DEO 2 — Cloudflare

### 2.1 Build
1. Cloudflare → **Workers & Pages → web-radar2 → Deployments**. Posle commit-a build kreće sam. Čekaj **Success** (1–3 min).
2. Ako je crven: otvori ga, kopiraj poslednjih 20 redova greške i pošalji mi.

### 2.2 Podešavanja koja moraju postojati (Worker → Settings)
- **Build → Deploy command:** `npm run deploy` (već imaš).
- **Bindings:** KV namespace, promenljiva `RADAR` (već imaš).
- **Triggers → Cron:** `* * * * *` (dolazi iz `wrangler.toml`).
- **Variables and Secrets → Add → tip Secret:**
  | Ime | Vrednost | Obavezno |
  |---|---|---|
  | `KEY` | tvoja lozinka (dugačak izmišljen niz, bez razmaka) | DA |
  | `ACC` | Cloudflare Account ID (za render) | ne |
  | `TOK` | API token „Browser Rendering – Edit“ | ne |
  | `SR_PROXY` | srpski proxy, ako ga imaš | ne |
  | `SUBLIM` | ne treba | ne |
  Posle dodavanja secret-a klikni **Deploy**.
- Ako je ključ ikad bio vidljiv na javnom GitHub-u, **promeni `KEY`** na novu vrednost.

### 2.3 Provera
Otvori `https://web-radar2.dobrodosli.workers.dev/health?k=TVOJ_KEY` — treba da vrati JSON sa `"ok":true`. Ako piše `forbidden`, ključ je pogrešan.

---
## DEO 3 — Aplikacija u pregledaču/telefonu i Telegram
1. Otvori `https://web-radar2.dobrodosli.workers.dev`.
2. **Telegram bot:** u Telegramu @BotFather → `/newbot` → dobiješ token (samo token, npr. `123456:ABC…`, bez reči ispred). Chat ID: pošalji bilo šta botu `@userinfobot` ili otvori bota i pošalji `/start`.
3. U aplikaciji → **Više/Podešavanja**: nalepi token, chat ID, ključ (`KEY`), adresu workera `https://web-radar2.dobrodosli.workers.dev`.
4. **Sačuvaj podešavanja** → **☁️ Poveži Cloudflare**. Mora da piše da je povezano.
5. U Telegram botu pošalji `/pomoc`, `/lista`, `/status`. Ako piše „Nema praćenja“, a imaš ih, ponovo klikni **Poveži Cloudflare**.

### Praćenja i uslovi
- **Dodaj praćenje:** u aplikaciji (+) ili u botu `/dodaj https://link 480 Cene` (480 = svakih 8 h = 3 puta dnevno).
- **Uslov:** u praćenju izaberi vrstu (npr. „≤ prag“, „pad %“, „nova linija“, „bilo koja promena“) i unesi prag. Kad se uslov ispuni, stiže poruka.
- **Izveštaji:** `/izvestaj` (odmah), `/zadnje 24` (promene u 24 h), `/promena 2`, `/verzije 2` (staro → novo), `/istorija 2`, `/greske`. Dnevni pregled uključuješ u aplikaciji (dnevni izveštaj + sat).

---
## DEO 4 — Sajtovi koji blokiraju inostranstvo (rgz.gov.rs…)
Označi ih sa 🇷🇸: u botu `/srbija https://www.rgz.gov.rs/...` (ili `/srbija 2` za već dodato praćenje). Takve sajtove čita **tvoj telefon** (Deo 5). Izaberi interval 480 min.

---
## DEO 5 — Android aplikacija (APK)

### 5.1 Promenljiva
GitHub → repozitorijum → **Settings → Secrets and variables → Actions → tab „Variables“ → New repository variable**:
- Name: `WORKER_URL`
- Value: `https://web-radar2.dobrodosli.workers.dev` (bez `/` na kraju, mora `https://`).

### 5.2 Pravljenje APK-a
1. Tab **Actions** → levo **APK** → **Run workflow** → zeleno dugme **Run workflow**.
2. Sačekaj 5–10 min do zelene kvačice. Crveno = otvori run i pošalji mi grešku.
3. Otvori taj run, skroluj na dno → **Artifacts → web-radar-apk** (preuzima se zip). Raspakuj; unutra je **app-debug.apk**.
(Za ovo nema ograničenja ni troška; privatni repozitorijum ima 2000 besplatnih minuta mesečno, a jedna gradnja troši ~10.)

### 5.3 Instalacija
1. Prebaci `app-debug.apk` na telefon (Telegram „Saved messages“, Google Drive ili kabl).
2. Otvori fajl → dozvoli „Instaliraj nepoznate aplikacije“ za program iz kog otvaraš → **Instaliraj**. Ako Play Protect upozori: **Ipak instaliraj**.
3. Otvori **Web Radar**.

### 5.4 Podešavanje u aplikaciji
1. Više/Podešavanja → ključ (`KEY`), adresa workera, Telegram → **Poveži Cloudflare**.
2. Pojaviće se kartica **🇷🇸 Telefon u Srbiji**. Pritisni **🇷🇸 Proveri sada** → treba ✔ pored svakog 🇷🇸 sajta, a poruka „Gotovo“.
3. Pritisni **Uključi pozadinsku proveru** (jednom).
4. **Baterija:** Podešavanja telefona → Aplikacije → Web Radar → Baterija → **Bez ograničenja** (ili „Ne optimizuj“). Na Xiaomi/Huawei/Samsung još i „Automatsko pokretanje“ uključi.
5. Proveri u botu: `/promena`, `/verzije`.

### 5.5 Nova verzija
Menjao si samo `index.html`/`worker.js`: ništa više, Cloudflare sam objavi, a aplikacija učitava sa servera. Menjao si `capacitor.config.json` ili `runners/radar.js`: ponovi 5.2 i instaliraj novi APK preko starog (isti potpis, podaci ostaju).

---
## DEO 6 — Ako nešto ne radi
| Problem | Rešenje |
|---|---|
| Build na Cloudflare-u crven | pošalji poslednjih 20 redova greške |
| `/health` → `forbidden` | `KEY` secret ne odgovara ključu u aplikaciji |
| Bot: „Nema praćenja“ | klikni **Poveži Cloudflare** u aplikaciji |
| Telegram ne šalje | token mora biti samo `123:ABC…`; proveri chat ID |
| 🇷🇸 sajt: „uređaj u Srbiji nije javio“ | otvori aplikaciju, **Proveri sada**; proveri bateriju (5.4) |
| APK build crven | Actions → run → pošalji grešku |
| Pozadinska provera ne radi, ručna radi | javi mi (telefon, model); pozadinski modul je najmanje proveren deo |
| Sajt traži JavaScript | uključi „render“ (Jina ključ ili `ACC`+`TOK`), ali ne za 🇷🇸 praćenja |

## Iskreno
Pozadinsku proveru i gradnju APK-a nisam mogao da pokrenem ovde (nemam Android uređaj ni internet za Gradle). Ostatak (Worker, bot, uslovi, verzije, relay, dugme „Proveri sada“) je testiran. Ručno dugme radi uvek; pozadinsko vreme određuje Android (kasni).
