#!/usr/bin/env python3
"""
Web Radar relay — čita sajtove koji blokiraju inostranstvo SA SRPSKE IP ADRESE
i šalje sadržaj tvom Web Radar worker-u (on dalje radi uslove, staro→novo i Telegram).

Samo Python 3 (bez instalacije paketa). Podešavanje (promenljive okruženja ili argumenti):
  WORKER_URL  npr. https://web-radar2.dobrodosli.workers.dev
  RADAR_KEY   isti ključ kao KEY u Cloudflare-u
Pokretanje:  python3 relay.py
Rasporedi da se pokreće na svakih 30 min; worker sam vraća samo praćenja koja su na redu
(po intervalu), pa je dovoljno retko i jeftino.
"""
import json, os, sys, time, urllib.request, urllib.error, urllib.parse

WORKER = (os.environ.get("WORKER_URL") or (sys.argv[1] if len(sys.argv) > 1 else "")).rstrip("/")
KEY = os.environ.get("RADAR_KEY") or (sys.argv[2] if len(sys.argv) > 2 else "")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
MAX = 4_000_000


def call(path, data=None, timeout=60):
    url = f"{WORKER}{path}{'&' if '?' in path else '?'}k={urllib.parse.quote(KEY)}"
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"content-type": "application/json", "user-agent": "web-radar-relay"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def fetch(url, hdr=""):
    headers = {"user-agent": UA, "accept": "text/html,application/json,*/*;q=0.8", "accept-language": "sr,en;q=0.8"}
    for line in (hdr or "").splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=40) as r:
        raw = r.read(MAX)
        ctype = r.headers.get_content_charset() or "utf-8"
        return raw.decode(ctype, errors="replace")


def main():
    if not WORKER or not KEY:
        sys.exit("Podesi WORKER_URL i RADAR_KEY (vidi komentar na vrhu fajla).")
    try:
        todo = call("/relay").get("mons", [])
    except Exception as e:
        sys.exit(f"Ne mogu da dohvatim listu sa worker-a: {e}")
    print(f"{time.strftime('%d.%m. %H:%M')} — za proveru: {len(todo)}")
    for m in todo:
        try:
            if m.get("render"):
                raise RuntimeError("praćenje traži JavaScript render, relay ga ne podržava (isključi render)")
            body = fetch(m["url"], m.get("hdr", ""))
            r = call("/ingest", {"id": m["id"], "body": body})
            print(f"  ✔ {m['name']}: {r.get('val') or 'ok'}" + (f" (greška: {r['err']})" if r.get("err") else ""))
        except Exception as e:
            msg = f"relay: {e}"[:300]
            try:
                call("/ingest", {"id": m["id"], "err": msg})
            except Exception:
                pass
            print(f"  ✖ {m['name']}: {msg}")


if __name__ == "__main__":
    main()
