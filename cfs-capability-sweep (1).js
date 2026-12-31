/* CFS appliance and capability sweep
   1. Open the Station_Find.asp results page that lists every SACFS station.
   2. F12 > Console, paste this whole file, press Enter. Leave the tab open (about 5 minutes).
   Reads public station pages from the same site only. Nothing is sent anywhere else. */
(async () => {
  const prog = document.createElement('div');
  prog.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:100000;background:#1F3864;color:#fff;font:bold 18px Arial;padding:12px;text-align:center';
  prog.textContent = 'CFS sweep started';
  document.body.append(prog);
  try {
  const DELAY_MS = 300, WORKERS = 2;
  const seen = new Map();
  let group = '', region = '';
  document.querySelectorAll('a[href*="Station_Display.asp"]').forEach(a => {
    const u = new URL(a.getAttribute('href'), location.href);
    const code = u.searchParams.get('Station_Code');
    if (u.searchParams.get('Service_Code') !== 'SACFS' || !code || seen.has(code)) return;
    const name = a.textContent.trim(), head = !!a.closest('b');
    const rm = name.match(/^(Region \d) Headquarters/);
    if (head && rm) { region = rm[1]; group = ''; } else if (head) group = name;
    const support = head || !region ||
      /operation|headquarters|logistic|support|training centre|fire tower/i.test(name);
    seen.set(code, { code, name, region, group, type: support ? 'Group/HQ/support' : 'Brigade', url: u.href, apps: [], caps: [], updated: '' });
  });
  const list = [...seen.values()];
  if (list.length < 400) alert('Only ' + list.length + ' stations are listed on this page. Open the page that lists every SACFS station first.');
  if (!list.length) { prog.remove(); return; }

  const txt = n => (n ? n.textContent : '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const parse = (html, s) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    s.updated = (txt(doc.body).match(/last updated on \w+, (\w+ \d{1,2}, \d{4})/i) || [])[1] || '';
    doc.querySelectorAll('a[href*="/vehicles/vehicles/"]').forEach(a => {
      const cell = a.closest('td'), t = txt(cell);
      const f = k => (t.match(new RegExp(k + ':\\s*(.+?)(?=\\s*(?:Comments|Water Capacity|Foam Quantity|Registration Number|Equipment):|$)')) || [])[1] || '';
      s.apps.push({ call: txt(cell && cell.previousElementSibling), type: txt(a), make: f('Make and Model'),
        water: parseInt(f('Water Capacity').replace(/,/g, ''), 10) || '' });
    });
    [['Response type', '/operations/response/'], ['Specialist equipment', '/equipment/equipment/'], ['Response area', '/operations/coverage/']].forEach(([cat, path]) => {
      const got = new Set();
      doc.querySelectorAll('a[href*="' + path + '"]').forEach(a => {
        const item = txt(a);
        if (!item || item.endsWith(':') || /default\.asp/i.test(a.getAttribute('href')) || got.has(item)) return;
        got.add(item);
        let after = '', n = (a.closest('strong') || a).nextSibling;
        while (n && !(n.nodeType === 1 && (n.tagName === 'STRONG' || n.tagName === 'A' || n.querySelector('a')))) { after += n.textContent; n = n.nextSibling; }
        const q = after.match(/^\s*-\s*(\d+)/);
        const det = after.replace(/\s+/g, ' ').trim().replace(/^-\s*/, '');
        s.caps.push({ cat, item, qty: q ? +q[1] : '', det: det === item ? '' : det });
      });
    });
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const failed = []; let done = 0, next = 0;
  const title = document.title;
  const worker = async () => {
    while (next < list.length) {
      const s = list[next++]; let ok = false;
      for (let i = 0; i < 3 && !ok; i++) {
        try { const r = await fetch(s.url); if (!r.ok) throw r.status; s.apps = []; s.caps = []; parse(await r.text(), s); ok = true; }
        catch (e) { await wait(1500); }
      }
      if (!ok) failed.push(s.name);
      document.title = ++done + '/' + list.length + ' stations'; prog.textContent = 'CFS sweep: ' + done + ' of ' + list.length + ' pages read. Keep this screen on.';
     
      await wait(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  document.title = title;

  const where = s => ({ Group: s.group, Region: s.region, 'Station type': s.type });
  const summary = (rows, key, extra) => {
    const m = new Map();
    rows.forEach(r => { const k = r[key]; if (!m.has(k)) m.set(k, { rows: [], st: new Set() }); m.get(k).rows.push(r); m.get(k).st.add(r.Station); });
    return [...m].map(([k, v]) => Object.assign({ [key]: k }, extra(v)));
  };
  const views = {
    'Appliance types': ss => summary(views['Every appliance'](ss), 'Appliance type', v => ({ Appliances: v.rows.length, Stations: v.st.size })),
    'Specialist equipment': ss => summary(views['Every capability'](ss).filter(r => r.Category === 'Specialist equipment'), 'Item',
      v => ({ Stations: v.st.size, 'Quantity listed': v.rows.reduce((t, r) => t + (+r.Quantity || 0), 0) })),
    'Response types': ss => summary(views['Every capability'](ss).filter(r => r.Category === 'Response type'), 'Item', v => ({ Stations: v.st.size })),
    'Response areas': ss => summary(views['Every capability'](ss).filter(r => r.Category === 'Response area'), 'Item', v => ({ Stations: v.st.size })),
    'Every appliance': ss => ss.flatMap(s => s.apps.map(a => Object.assign({ Station: s.name, Callsign: a.call, 'Appliance type': a.type,
      'Make and model': a.make, 'Water (L)': a.water }, where(s), { 'Page updated': s.updated }))),
    'Every capability': ss => ss.flatMap(s => s.caps.map(c => Object.assign({ Station: s.name, Category: c.cat, Item: c.item, Quantity: c.qty, Detail: c.det }, where(s))))
  };
  const none = list.filter(s => s.type === 'Brigade' && !s.apps.length && !failed.includes(s.name)).map(s => s.name);

  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, t) => { const e = document.createElement(tag); if (t) e.textContent = t; return e; };
  const box = el('div'); box.id = 'cfs-cap';
  box.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#fff;color:#111;z-index:99999;padding:16px;font:14px Arial';
  const sel = el('select'), find = el('input'), brig = el('input'), btn = el('button', 'Download CSV'), close = el('button', 'Close'), stat = el('p'), tbl = el('table');
  Object.keys(views).forEach(v => { const o = el('option', v); o.value = v; sel.append(o); });
  find.placeholder = 'Filter, e.g. pumper'; find.style.width = '220px'; brig.type = 'checkbox';
  const lab = el('label'); lab.append(brig, ' Brigades only');
  tbl.style.borderCollapse = 'collapse';
  let sortKey = null, dir = -1, shown = [];
  const draw = () => {
    const ss = brig.checked ? list.filter(s => s.type === 'Brigade') : list;
    const q = find.value.trim().toLowerCase();
    shown = views[sel.value](ss).filter(r => !q || Object.values(r).some(v => String(v).toLowerCase().includes(q)));
    const cols = shown.length ? Object.keys(shown[0]) : [];
    if (!cols.includes(sortKey)) { sortKey = cols.find(c => typeof shown[0][c] === 'number') || cols[0]; dir = typeof (shown[0] || {})[sortKey] === 'number' ? -1 : 1; }
    shown.sort((a, b) => dir * (typeof a[sortKey] === 'number' && typeof b[sortKey] === 'number' ? a[sortKey] - b[sortKey] : String(a[sortKey]).localeCompare(String(b[sortKey]))));
    const parts = [shown.length + ' rows'];
    if (cols.includes('Station')) parts.push(new Set(shown.map(r => r.Station)).size + ' stations');
    if (cols.includes('Appliances')) parts.push(shown.reduce((t, r) => t + r.Appliances, 0) + ' appliances');
    stat.textContent = parts.join(' · ');
    tbl.innerHTML = '<tr>' + cols.map(c => '<th data-k="' + esc(c) + '" style="cursor:pointer;border:1px solid #999;padding:4px 8px;background:#eee;text-align:left">' + esc(c) + '</th>').join('') + '</tr>' +
      shown.map(r => '<tr>' + cols.map(c => '<td style="border:1px solid #ccc;padding:4px 8px">' + esc(r[c]) + '</td>').join('') + '</tr>').join('');
    tbl.querySelectorAll('th').forEach(th => th.onclick = () => { dir = sortKey === th.dataset.k ? -dir : 1; sortKey = th.dataset.k; draw(); });
  };
  sel.onchange = () => { sortKey = null; draw(); };
  find.oninput = brig.onchange = draw;
  close.onclick = () => box.remove();
  btn.onclick = () => {
    if (!shown.length) return;
    const cols = Object.keys(shown[0]), qt = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = [cols, ...shown.map(r => cols.map(c => r[c]))].map(r => r.map(qt).join(',')).join('\r\n');
    const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = 'cfs-' + sel.value.toLowerCase().replace(/\s+/g, '-') + '.csv'; a.click();
  };
  box.append(el('h2', 'CFS appliances and capabilities'), 'View ', sel, ' ', find, ' ', lab, ' ', btn, ' ', close,
    el('p', list.length + ' pages listed, ' + (list.length - failed.length) + ' read. Failed: ' + (failed.join(', ') || 'none') +
      '. Brigades with no appliances listed: ' + none.length + (none.length ? ' (' + none.join(', ') + ')' : '') + '.'), stat, tbl);
  prog.remove();
  let vp = document.querySelector('meta[name=viewport]');
  if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.append(vp); }
  vp.content = 'width=device-width, initial-scale=1';
  document.body.append(box); draw();
  } catch (e) { prog.textContent = 'CFS sweep stopped: ' + (e && e.message || e); prog.style.background = '#a00'; }
})();
