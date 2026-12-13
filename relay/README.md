# Relay: sajtovi koji blokiraju inostranstvo (npr. rgz.gov.rs)

Cloudflare ne može da bira državu iz koje čita sajt. Ako sajt propušta samo srpske IP adrese, sadržaj mora da pročita uređaj u Srbiji. `relay.py` radi baš to i šalje stranicu tvom worker-u. Worker dalje radi sve isto: uslove, staro → novo, Telegram, istoriju.

## Varijanta sa srpskim proxy-jem (bez skripte)
Ako imaš proxy u Srbiji, u Cloudflare-u dodaj Secret `SR_PROXY` = `http://korisnik:lozinka@host:port` i praćenje označi sa `/srbija`. Worker ga tada čita sam kroz proxy, pa `relay.py` ne treba. Vidi `UPUTSTVO.md`, odeljak F.

## Varijanta bez ikakvog uređaja: GitHub Actions
`.github/workflows/relay.yml` pokreće istu skriptu na GitHub-u (besplatno, ne treba ti telefon ni računar). **Ograničenje:** GitHub serveri su u SAD, ne u Srbiji. Radi samo ako sajt blokira Cloudflare, a ne sve strane adrese. Proveri prvo: Actions → **Probe sajta** → Run workflow. Ako piše „✔ SAJT SE OTVARA“, uključi relay: Settings → Secrets and variables → Actions → dodaj `WORKER_URL` i `RADAR_KEY`. Ako piše „✖ NEUSPEH“, treba ti uređaj u Srbiji (ispod).

## Šta ti treba (uređaj u Srbiji)
Bilo koji uređaj sa **srpskom IP adresom** i **Python 3**, koji je uključen u vreme provere: računar kod kuće, Raspberry Pi, srpski hosting sa cron-om (ili telefon sa Termux-om). Nema instalacije paketa.

## 1. Označi sajt kao „preko Srbije“
- U Telegramu: `/srbija https://www.rgz.gov.rs/javne-nabavke-oglasi-za-radna-mesta` (novo praćenje, interval 360 min; drugi broj je interval: `/srbija link 480`).
- Postojeće praćenje: `/srbija 2` (broj iz `/lista`); vraćanje: `/srbija 2 off`.
- Ili u aplikaciji: **✎ Izmeni** → uključi **☁️ Cloudflare**, pa **🇷🇸 čitaj preko mog uređaja u Srbiji**.

Praćenja sa „Živi prikaz“ ili „render“ (JavaScript sajtovi) relay ne podržava.

## 2. Pokreni skriptu
```bash
export WORKER_URL=https://web-radar2.dobrodosli.workers.dev
export RADAR_KEY=tvoj_kljuc            # isti kao KEY u Cloudflare-u
python3 relay.py
```
Treba da ispiše npr. `✔ RGZ: 52 stavki`. Prvi put praćenje dobija prvu vrednost; promene se javljaju od druge provere.

## 3. Raspored (svakih 30 min je dovoljno)
Worker sam vraća samo praćenja koja su na redu po intervalu, pa češće pokretanje ne šteti.

- **Linux / Raspberry Pi / hosting (cron):** `crontab -e` pa dodaj  
  `*/30 * * * * WORKER_URL=https://web-radar2.dobrodosli.workers.dev RADAR_KEY=KLJUC /usr/bin/python3 /putanja/relay.py >> /putanja/relay.log 2>&1`
- **Windows:** Task Scheduler → Create Basic Task → ponavljaj na 30 min → Action: `python` sa argumentima `C:\putanja\relay.py URL KLJUC` (URL i ključ se mogu proslediti i kao 1. i 2. argument).
- **Android (Termux):** `pkg install python`, pa raspored kroz `termux-job-scheduler` ili `cronie`.

Ključ ne stavljaj u repozitorijum i ne deli skriptu sa upisanim ključem.

## Upozorenje
Ako uređaj ne javi sadržaj duže od 2 intervala (najmanje 12 h), bot šalje „relay već dugo nije javio“.
