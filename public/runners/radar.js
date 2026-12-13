// Web Radar — pozadinski zadatak (Capacitor Background Runner).
// Android ga pokreće sam na oko 2 h. Čita 🇷🇸 sajtove sa telefona (srpski IP) i šalje ih worker-u.
// Adresa workera i ključ stižu iz aplikacije (dugme "Uključi pozadinsku proveru") i čuvaju se u CapacitorKV.
addEventListener('setCfg', (resolve, reject, args) => {
  try {
    CapacitorKV.set('url', String(args.url || '').replace(/\/+$/, ''));
    CapacitorKV.set('key', String(args.key || ''));
    if (args.url) CapacitorKV.set('since', String(Date.now()));
    resolve();
  } catch (e) { reject(e); }
});

addEventListener('check', async (resolve, reject) => {
  try {
    const url = (CapacitorKV.get('url') || {}).value, key = (CapacitorKV.get('key') || {}).value;
    if (!url || !key || !/^https:\/\//.test(url)) return resolve();
    const q = '?k=' + encodeURIComponent(key);
    const post = (path, data) => fetch(url + path + q, { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(data) });
    // 1) Obaveštenja: nove alarme sa Cloudflare-a prikaži kao notifikaciju same aplikacije.
    try {
      const since = +((CapacitorKV.get('since') || {}).value || 0);
      const a = await (await fetch(url + '/alerts' + q + '&since=' + since)).json();
      if (a && a.ok) {
        for (const x of (a.al || [])) {
          try { CapacitorNotifications.schedule([{ id: Math.floor(x.t % 2147483000), title: String(x.n || 'Web Radar').slice(0, 60), body: String(x.b || '').slice(0, 280) }]); } catch (_) {}
        }
        CapacitorKV.set('since', String(a.now || Date.now()));
      }
    } catch (_) {}
    // 2) Čitanje 🇷🇸 sajtova sa telefona.
    const list = await (await fetch(url + '/relay' + q)).json();
    for (const m of (list.mons || [])) {
      try {
        if (m.render) throw new Error('traži render');
        const hd = {};
        String(m.hdr || '').split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) hd[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
        const r = await fetch(m.url, { method: 'GET', headers: hd });
        const body = await r.text();
        if (r.status >= 400) throw new Error('HTTP ' + r.status);
        await post('/ingest', { id: m.id, body: String(body).slice(0, 4000000) });
      } catch (e) {
        try { await post('/ingest', { id: m.id, err: ('telefon: ' + e.message).slice(0, 300) }); } catch (_) {}
      }
    }
    resolve();
  } catch (e) { reject(e); }
});
