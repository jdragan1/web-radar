# Web Radar — Android aplikacija (APK) korak po korak

Aplikacija je ista kao tvoj sajt na `https://…workers.dev`, ali u omotaču za telefon koji može da čita **sajtove koji blokiraju inostranstvo (🇷🇸)** sa tvog telefona, kao Web Alert. Sve ostalo radi Cloudflare. Besplatno je, bez ograničenja i bez GoNative-a. Sve ide preko HTTPS (cleartext/http je isključen).

## Šta gde ide u GitHub (repozitorijum `jdragan1/web-radar2`, može da bude PRIVATE)
Najlakše: raspakuj `web-radar-github.zip` i u GitHub-u **Add file → Upload files** prevuci SVE iz foldera (uključujući skrivene `.github`). Novi/izmenjeni fajlovi za APK:

| Fajl | Gde | Čemu služi |
|---|---|---|
| `capacitor.config.json` | koren | podešavanje omotača (https, pozadinska provera na 2 h) |
| `package.json` | koren (zameni stari) | dodaje Capacitor pakete |
| `public/index.html` | folder `public` (zameni) | aplikacija + dugme „🇷🇸 Proveri sada“ |
| `public/runners/radar.js` | folder `public/runners` | pozadinski zadatak na telefonu |
| `.github/workflows/apk.yml` | folder `.github/workflows` | pravi APK |
| `apk/webradar.keystore` | folder `apk` | stalni potpis, da se nova verzija instalira preko stare |
| `.gitignore` | koren | ignoriše `android/` |

Ako GitHub ne dozvoljava prevlačenje skrivenih foldera (`.github`): **Add file → Create new file**, upiši putanju `.github/workflows/apk.yml` i nalepi sadržaj.

## Koraci
1. **Postavi fajlove** gore. Sačekaj da Cloudflare build bude zelen (Cloudflare i dalje gradi iz istog repozitorijuma; APK fajlovi mu ne smetaju).
2. **Promenljiva WORKER_URL:** GitHub → repozitorijum → **Settings → Secrets and variables → Actions → tab Variables → New repository variable**. Name: `WORKER_URL`, Value: `https://web-radar2.dobrodosli.workers.dev` (mora `https://`, bez kose crte na kraju).
3. **Pravljenje APK-a:** tab **Actions → APK → Run workflow → Run workflow**. Traje 5–10 min. Kad bude zeleno, otvori taj run i na dnu u **Artifacts** preuzmi `web-radar-apk` (zip; unutra je `app-debug.apk`). Ako je crveno, otvori run i pošalji mi tekst greške.
4. **Instalacija na telefon:** prebaci `app-debug.apk` na telefon (Telegram „Saved messages“, Drive, kabl), otvori ga, dozvoli „Instaliraj nepoznate aplikacije“ za taj program. Ako Play Protect pita, izaberi „Ipak instaliraj“ (aplikacija nije iz Play prodavnice).
5. **Prvo pokretanje:** otvori Web Radar → Više → podešavanja → upiši ključ (`KEY`) i adresu workera ako ih traži → **Poveži Cloudflare**.
6. **Pozadinska provera:** u istom ekranu pritisni **„Uključi pozadinsku proveru“** (jednom). Android će pokretati proveru oko svaka 2 h.
7. **Baterija (važno):** Podešavanja telefona → Aplikacije → Web Radar → Baterija → **Bez ograničenja / Ne optimizuj**. Inače neki telefoni (Xiaomi, Samsung, Huawei) ubijaju pozadinske zadatke.
8. **Označi sajtove:** u Telegram botu pošalji `/srbija https://www.rgz.gov.rs/...` ili u praćenju uključi „🇷🇸“. Takvo praćenje čita telefon, a Cloudflare ga više ne otvara.
9. **Test:** u aplikaciji pritisni **🇷🇸 Proveri sada** → treba da vidiš ✔ pored sajta. Zatim u botu `/promena` i `/verzije`.

## Izveštaji
Svaka promena (staro → novo), uslovi i dnevni pregled stižu na Telegram. Isto vidiš u aplikaciji (kartica praćenja → verzije, crveno/zeleno).

## Bitno i iskreno
- APK nisam mogao da pokrenem na pravom telefonu (nemam ga ovde). Sinhronizacija projekta i logika dugmeta su testirane, ali **pozadinska provera na pravom telefonu je prva stvar koju treba da proveriš**. Test: pritisni „Proveri sada“; ako to radi, a pozadinska ne, javi mi.
- Android određuje tačno vreme pozadinske provere (min. 15 min, u praksi kasni). Ručno dugme uvek radi odmah.
- Ako stranica traži JavaScript render, telefon je ne čita (isključi render za 🇷🇸 praćenja).
- Nova verzija aplikacije: ponovo pokreni **Actions → APK**, instaliraj novi APK preko starog (isti potpis, podaci ostaju).
- Aplikacija učitava stranicu sa tvog Workera, pa se izmene u `index.html` vide odmah posle deploy-a, bez novog APK-a. Novi APK treba samo kad menjaš `capacitor.config.json` ili `runners/radar.js`.
- Ključ za potpis `apk/webradar.keystore` ima standardnu lozinku `android`. Služi samo za instalaciju na tvoj telefon; ne objavljuj aplikaciju u Play prodavnici sa njim.
