/* CFS brigade incident sweep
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
    seen.set(code, { code, name, region, group, type: support ? 'Group/HQ/support' : 'Brigade', url: u.href, years: {} });
  });
  const list = [...seen.values()];
  if (list.length < 400) alert('Only ' + list.length + ' stations are listed on this page. Open the page that lists every SACFS station first.');
  if (!list.length) { prog.remove(); return; }

  const parse = html => {
    const t = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');
    const y = {}, n = s => +s.replace(/,/g, '');
    for (const m of t.matchAll(/Total Incidents for (\d{4}-\d{2}) ([\d,]+)\b(?! ?Hrs)/gi)) y[m[1]] = n(m[2]);
    for (const m of t.matchAll(/Statistics for (\d{4}-\d{2})\D*?([\d,]+) Responses/gi)) y[m[1]] = n(m[2]);
    return y;
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const failed = []; let done = 0, next = 0;
  const title = document.title;
  const worker = async () => {
    while (next < list.length) {
      const s = list[next++]; let ok = false;
      for (let i = 0; i < 3 && !ok; i++) {
        try { const r = await fetch(s.url); if (!r.ok) throw r.status; s.years = parse(await r.text()); ok = true; }
        catch (e) { await wait(1500); }
      }
      if (!ok) failed.push(s.name);
      document.title = ++done + '/' + list.length + ' stations'; prog.textContent = 'CFS sweep: ' + done + ' of ' + list.length + ' pages read. Keep this screen on.';
     
      await wait(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  document.title = title;

  const years = [...new Set(list.flatMap(s => Object.keys(s.years)))].sort().reverse();
  const none = list.filter(s => s.type === 'Brigade' && !Object.keys(s.years).length && !failed.includes(s.name)).map(s => s.name);
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, txt) => { const e = document.createElement(tag); if (txt) e.textContent = txt; return e; };
  const box = el('div'); box.id = 'cfs-sweep';
  box.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#fff;color:#111;z-index:99999;padding:16px;font:14px Arial';
  const sel = el('select'), all = el('input'), full = el('input'), btn = el('button', 'Download CSV'), close = el('button', 'Close'), tbl = el('table');
  years.forEach(y => { const o = el('option', y); o.value = y; sel.append(o); });
  all.type = full.type = 'checkbox';
  const lab = (i, t) => { const l = el('label'); l.append(i, ' ' + t + '  '); return l; };
  const note = el('p', list.length + ' pages listed, ' + (list.length - failed.length) + ' read. Failed: ' + (failed.join(', ') || 'none') +
    '. Brigades with no statistics published: ' + (none.join(', ') || 'none') + '.');
  tbl.style.borderCollapse = 'collapse';
  let sortKey = 'n', dir = -1;
  const draw = () => {
    const y = sel.value;
    let rows = list.filter(s => s.years[y] != null && (all.checked || s.type === 'Brigade'))
      .map(s => ({ name: s.name, region: s.region, group: s.group, type: s.type, n: s.years[y] }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    rows.forEach(r => { r.rank = 1 + rows.filter(x => x.n > r.n).length; });
    if (!full.checked) rows = rows.filter(r => r.rank <= 10);
    rows.sort((a, b) => dir * (typeof a[sortKey] === 'number' ? a[sortKey] - b[sortKey] : a[sortKey].localeCompare(b[sortKey])));
    const cols = [['rank', 'Rank'], ['name', 'Brigade'], ['n', 'Incidents ' + y], ['group', 'Group'], ['region', 'Region'], ['type', 'Type']];
    tbl.innerHTML = '<tr>' + cols.map(c => '<th data-k="' + c[0] + '" style="cursor:pointer;border:1px solid #999;padding:4px 8px;background:#eee">' + c[1] + '</th>').join('') + '</tr>' +
      rows.map(r => '<tr>' + cols.map(c => '<td style="border:1px solid #ccc;padding:4px 8px">' + esc(r[c[0]]) + '</td>').join('') + '</tr>').join('');
    tbl.querySelectorAll('th').forEach(th => th.onclick = () => { dir = sortKey === th.dataset.k ? -dir : 1; sortKey = th.dataset.k; draw(); });
  };
  sel.onchange = all.onchange = full.onchange = draw;
  close.onclick = () => box.remove();
  btn.onclick = () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = [['Code', 'Station', 'Type', 'Group', 'Region', ...years], ...list.map(s => [s.code, s.name, s.type, s.group, s.region, ...years.map(y => s.years[y])])]
      .map(r => r.map(q).join(',')).join('\r\n');
    const a = el('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'cfs-brigade-incidents.csv'; a.click();
  };
  box.append(el('h2', 'CFS incidents attended by brigade'), 'Season ', sel, ' ', lab(full, 'Show every brigade'), lab(all, 'Include groups, HQ and support units'), btn, ' ', close, note, tbl);
  prog.remove();
  let vp = document.querySelector('meta[name=viewport]');
  if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.append(vp); }
  vp.content = 'width=device-width, initial-scale=1';
  document.body.append(box); draw();
  } catch (e) { prog.textContent = 'CFS sweep stopped: ' + (e && e.message || e); prog.style.background = '#a00'; }
})();
