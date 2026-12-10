'use strict';
/* ============================================================
   POM-EAST Web (PWA) — Google Sheet remote control + offline sync
   Owner: paste the 4 published CSV URLs below. Empty = sync off
   (app still works fully offline from bundled/cached data).
   ============================================================ */
const SheetConfig = {
  MEMBERS_CSV_URL: '',
  DRIVERS_CSV_URL: '',
  SENIOR_OFFICERS_CSV_URL: '',
  CONTROL_CSV_URL: ''
};
const WEB_VERSION = 1;
const CACHE_KEY = 'pomeast_cache_v1';
const RECENT_KEY = 'pomeast_recent_v1';
const NOTICE_DISMISS_KEY = 'pomeast_notice_dismissed';
const MIN_MEMBERS_FLOOR = 100;
const MIN_OFFICERS_FLOOR = 5;

/* ---------------- Pure helpers (unit-tested) ---------------- */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function normalizeDigits(s) {
  return String(s == null ? '' : s).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}
function toBnDigits(s) {
  return String(s == null ? '' : s).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}
function digitsOnly(s) {
  return normalizeDigits(s).replace(/[^0-9]/g, '');
}
function cacheBust(url, t) {
  if (!url) return url;
  return url + (url.includes('?') ? '&t=' : '?t=') + (t == null ? Date.now() : t);
}
function parseActive(v) {
  if (v == null) return true;
  const s = String(v).trim().toLowerCase();
  if (s === '') return true;
  return !(s === 'false' || s === '0' || s === 'no' || s === 'n');
}
function splitPhones(v) {
  return String(v == null ? '' : v)
    .split(';')
    .map((p) => normalizeDigits(p).trim().replace(/[^0-9+]/g, ''))
    .filter((p) => p.replace(/[^0-9]/g, '').length >= 3);
}
/* RFC4180-style CSV parser: quoted commas, "" escapes, embedded newlines, CRLF/LF. */
function parseCSV(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      if (field === '') inQuotes = true;
      else field += c;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0].trim() !== ''));
}
function rowsToObjects(rows) {
  if (!rows || rows.length === 0) return { headers: [], objects: [] };
  const headers = rows[0].map((h) => String(h).trim());
  const objects = [];
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = rows[i][idx] == null ? '' : String(rows[i][idx]).trim(); });
    objects.push(obj);
  }
  return { headers, objects };
}
function hasHeaders(headers, required) {
  const set = new Set(headers);
  return required.every((h) => set.has(h));
}
function mapMembers(objects) {
  const out = [];
  for (const o of objects) {
    const id = (o.id || '').trim(), name = (o.fullName || '').trim();
    if (!id || !name) continue;
    if (!parseActive(o.active)) continue;
    out.push({
      id, rank: (o.rank || '').trim(), brush: normalizeDigits(o.brush || '').trim(),
      fullName: name, phones: splitPhones(o.phones), blood: (o.blood || '').trim(),
      comp: (o.comp || '').trim(), bp: normalizeDigits(o.bp || '').trim(),
      joinDate: (o.joinDate || '').trim(), batchTag: (o.batchTag || '').trim()
    });
  }
  return out;
}
function mapDrivers(objects) {
  const out = [];
  for (const o of objects) {
    const id = (o.id || '').trim(), name = (o.name || '').trim();
    if (!id || !name) continue;
    if (!parseActive(o.active)) continue;
    out.push({ id, code: normalizeDigits(o.code || '').trim(), type: (o.type || '').trim(), name, phones: splitPhones(o.phones) });
  }
  return out;
}
function mapOfficers(objects) {
  const out = [];
  objects.forEach((o, idx) => {
    const id = (o.id || '').trim(), name = (o.name || '').trim();
    if (!id || !name) return;
    if (!parseActive(o.active)) return;
    const serial = parseInt(normalizeDigits(o.serial || ''), 10);
    out.push({
      id, serial: Number.isFinite(serial) ? serial : idx + 1, name,
      bcsBatch: (o.bcsBatch || '').trim(), designationAndPosting: (o.designationAndPosting || '').trim()
    });
  });
  out.sort((a, b) => a.serial - b.serial);
  return out;
}
function mapControl(objects) {
  const kv = {};
  for (const o of objects) {
    const k = (o.key || '').trim();
    if (k) kv[k] = o.value == null ? '' : String(o.value).trim();
  }
  const intOr = (v, d) => { const n = parseInt(normalizeDigits(v || ''), 10); return Number.isFinite(n) ? n : d; };
  return {
    data_version: intOr(kv.data_version, 0),
    app_status: (kv.app_status || 'active').toLowerCase() === 'maintenance' ? 'maintenance' : 'active',
    notice_text: kv.notice_text != null && kv.notice_text !== '' ? kv.notice_text : (kv.notice || ''),
    min_version: intOr(kv.min_version, 0),
    update_link: kv.update_link || '',
    updated_at: kv.updated_at || ''
  };
}
function fnvHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
async function sha256Hex(str) {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fall through */ }
  return 'fnv:' + fnvHash(str);
}
function shouldSkipSync(storedVersion, storedHash, newVersion, newHash) {
  return newVersion <= storedVersion && newHash === storedHash && storedHash !== '';
}
function memberMatchesDialer(member, digits) {
  if (!digits) return false;
  if (digitsOnly(member.brush).includes(digits)) return true;
  if (digits.length >= 3 && member.phones.some((p) => digitsOnly(p).includes(digits))) return true;
  if (digits.length >= 5 && digitsOnly(member.bp).includes(digits)) return true;
  return false;
}
function searchMembers(members, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return members.slice();
  const qDigits = digitsOnly(q);
  const scored = [];
  for (const m of members) {
    const name = m.fullName.toLowerCase();
    const hay = [m.fullName, m.rank, m.comp, m.batchTag, m.joinDate, m.blood].join(' ').toLowerCase();
    let score = -1;
    if (name.startsWith(q)) score = 100;
    else if (name.includes(q)) score = 80;
    else if (qDigits && digitsOnly(m.brush) === qDigits) score = 90;
    else if (qDigits && digitsOnly(m.brush).includes(qDigits)) score = 70;
    else if (qDigits.length >= 3 && m.phones.some((p) => digitsOnly(p).includes(qDigits))) score = 60;
    else if (qDigits.length >= 5 && digitsOnly(m.bp).includes(qDigits)) score = 55;
    else if (m.blood && m.blood.toUpperCase() === q.toUpperCase()) score = 50;
    else if (hay.includes(q)) score = 40;
    if (score >= 0) scored.push({ m, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.m);
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SheetConfig, WEB_VERSION, normalizeDigits, toBnDigits, digitsOnly, cacheBust, parseActive, splitPhones, parseCSV, rowsToObjects, hasHeaders, mapMembers, mapDrivers, mapOfficers, mapControl, fnvHash, shouldSkipSync, memberMatchesDialer, searchMembers, MIN_MEMBERS_FLOOR, MIN_OFFICERS_FLOOR };
}

/* ---------------- Browser app ---------------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const state = {
    data: { members: [], drivers: [], officers: [] },
    control: { data_version: 0, app_status: 'active', notice_text: '', min_version: 0, update_link: '', updated_at: '' },
    hash: '', lastSyncAt: 0, source: 'fallback',
    view: 'members', memberShown: 60, memberQuery: '', driverQuery: '', officerQuery: '', dialerDigits: '',
    syncing: false
  };
  const GALLERY = [
    { src: 'images/gallery_demra_campus.jpg', cap: 'ডেমরা ক্যাম্পাস' },
    { src: 'images/gallery_dc_luna.jpg', cap: 'ডিসি লুনা' },
    { src: 'images/gallery_saidul_9547.jpg', cap: 'সাইদুল ৯৫৪৭' },
    { src: 'images/dev_anowar.jpg', cap: 'ডেভেলপার আনোয়ার' },
    { src: 'images/img_welcome_example.jpg', cap: 'স্বাগতম' }
  ];
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._h); toast._h = setTimeout(() => { t.hidden = true; }, ms || 3200);
  }
  function fmtTime(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return new Date(ts).toLocaleString(); }
  }
  /* ----- storage ----- */
  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const c = JSON.parse(raw);
      if (!c || !Array.isArray(c.members) || c.members.length === 0) return null;
      return c;
    } catch (e) { return null; }
  }
  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        members: state.data.members, drivers: state.data.drivers, officers: state.data.officers,
        control: state.control, hash: state.hash, lastSyncAt: state.lastSyncAt
      }));
    } catch (e) { /* storage full/unavailable: app keeps working in memory */ }
  }
  function readRecent() {
    try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(r) ? r : []; } catch (e) { return []; }
  }
  function pushRecent(q) {
    const query = String(q || '').trim(); if (!query) return;
    const list = [query, ...readRecent().filter((x) => x !== query)].slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) {}
    renderRecent();
  }
  /* ----- rendering helpers ----- */
  const callSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const skip = ['জনাব', 'মোঃ', 'মো', 'মোহাম্মদ', 'মুহাম্মদ'];
    const pick = parts.find((p) => !skip.includes(p)) || parts[0] || '?';
    return pick.charAt(0);
  }
  function memberCard(m) {
    const sub = [m.rank, m.brush ? 'ব্রাশ ' + toBnDigits(m.brush) : '', m.comp].filter(Boolean).join(' • ');
    const call = m.phones.length ? `<a class="call-btn" href="tel:${esc(m.phones[0])}" aria-label="কল করুন" onclick="event.stopPropagation()">${callSvg}</a>` : '';
    const blood = m.blood ? `<span class="badge badge-blood">${esc(m.blood)}</span>` : '';
    return `<button type="button" class="card" data-member="${esc(m.id)}"><span class="avatar">${esc(initials(m.fullName))}</span><span class="card-main"><span class="card-name">${esc(m.fullName)}</span><span class="card-sub">${esc(sub)}</span></span>${blood}${call}</button>`;
  }
  function renderMembers() {
    const results = searchMembers(state.data.members, state.memberQuery);
    const shown = results.slice(0, state.memberShown);
    $('member-list').innerHTML = shown.map(memberCard).join('');
    $('member-count').textContent = state.memberQuery
      ? `${toBnDigits(results.length)} জন পাওয়া গেছে`
      : `মোট ${toBnDigits(state.data.members.length)} জন সদস্য`;
    $('member-more').hidden = results.length <= state.memberShown;
    $('member-empty').hidden = results.length !== 0;
    $('member-list').querySelectorAll('[data-member]').forEach((el) => {
      el.addEventListener('click', () => openMember(el.getAttribute('data-member')));
    });
  }
  function renderRecent() {
    const list = readRecent();
    $('recent-wrap').hidden = list.length === 0;
    $('recent-chips').innerHTML = list.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('');
    $('recent-chips').querySelectorAll('[data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q');
        $('member-search').value = q; state.memberQuery = q; state.memberShown = 60; renderMembers();
      });
    });
  }
  function openMember(id) {
    const m = state.data.members.find((x) => x.id === id);
    if (!m) return;
    if (state.memberQuery) pushRecent(state.memberQuery);
    $('detail-avatar').textContent = initials(m.fullName);
    $('detail-name').textContent = m.fullName;
    $('detail-sub').textContent = [m.rank, m.comp].filter(Boolean).join(' • ');
    $('detail-phones').innerHTML = m.phones.length
      ? m.phones.map((p) => `<div class="phone-row"><span class="phone-num">${esc(toBnDigits(p))}</span><span class="phone-actions"><button type="button" data-copy="${esc(p)}">কপি</button><a class="call" href="tel:${esc(p)}">কল</a></span></div>`).join('')
      : '<p class="empty-line">ফোন নম্বর নেই।</p>';
    $('detail-phones').querySelectorAll('[data-copy]').forEach((b) => {
      b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.getAttribute('data-copy')); toast('নম্বর কপি হয়েছে'); }
        catch (e) { toast('কপি করা যায়নি'); }
      });
    });
    const rows = [
      ['পদবি', m.rank], ['ব্রাশ নম্বর', m.brush ? toBnDigits(m.brush) : ''], ['রক্তের গ্রুপ', m.blood],
      ['কোম্পানি', m.comp], ['বিপি নম্বর', m.bp ? toBnDigits(m.bp) : ''], ['যোগদানের তারিখ', m.joinDate], ['ব্যাচ', m.batchTag]
    ].filter((r) => r[1]);
    $('detail-fields').innerHTML = rows.map((r) => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('');
    $('detail-overlay').hidden = false;
  }
  function closeMember() { $('detail-overlay').hidden = true; }
  function renderDialer() {
    const d = state.dialerDigits;
    const disp = $('dialer-digits');
    disp.textContent = d ? toBnDigits(d) : 'নম্বর লিখুন';
    disp.classList.toggle('placeholder', !d);
    $('dialer-clear').hidden = !d;
    const callBtn = $('dialer-call');
    if (d.length >= 3) { callBtn.hidden = false; callBtn.href = 'tel:' + d; callBtn.textContent = toBnDigits(d) + ' নম্বরে কল করুন'; }
    else callBtn.hidden = true;
    if (d.length < 2) { $('dialer-results').innerHTML = ''; return; }
    const mHits = state.data.members.filter((m) => memberMatchesDialer(m, d)).slice(0, 25);
    const dHits = state.data.drivers.filter((dr) => digitsOnly(dr.code).includes(d) || (d.length >= 3 && dr.phones.some((p) => digitsOnly(p).includes(d)))).slice(0, 10);
    const driverCards = dHits.map((dr) => {
      const call = dr.phones.length ? `<a class="call-btn" href="tel:${esc(dr.phones[0])}" aria-label="কল করুন">${callSvg}</a>` : '';
      return `<div class="card"><span class="avatar">${esc(initials(dr.name))}</span><span class="card-main"><span class="card-name">${esc(dr.name)}</span><span class="card-sub">ড্রাইভার • ${esc(dr.type)} • কোড ${esc(toBnDigits(dr.code))}</span></span>${call}</div>`;
    }).join('');
    $('dialer-results').innerHTML = mHits.map(memberCard).join('') + driverCards ||
      '<p class="empty-line">কোনো মিল পাওয়া যায়নি।</p>';
    $('dialer-results').querySelectorAll('[data-member]').forEach((el) => {
      el.addEventListener('click', () => openMember(el.getAttribute('data-member')));
    });
  }
  function renderDrivers() {
    const q = state.driverQuery.trim().toLowerCase();
    const qd = digitsOnly(q);
    const list = state.data.drivers.filter((dr) => {
      if (!q) return true;
      return dr.name.toLowerCase().includes(q) || dr.type.toLowerCase().includes(q) ||
        (qd && (digitsOnly(dr.code).includes(qd) || dr.phones.some((p) => digitsOnly(p).includes(qd))));
    });
    $('driver-list').innerHTML = list.map((dr) => {
      const call = dr.phones.length ? `<a class="call-btn" href="tel:${esc(dr.phones[0])}" aria-label="কল করুন">${callSvg}</a>` : '';
      const phones = dr.phones.map((p) => toBnDigits(p)).join(', ');
      return `<div class="card"><span class="avatar">${esc(initials(dr.name))}</span><span class="card-main"><span class="card-name">${esc(dr.name)}</span><span class="card-sub">${esc(dr.type)} • কোড ${esc(toBnDigits(dr.code))}${phones ? ' • ' + esc(phones) : ''}</span></span>${call}</div>`;
    }).join('');
    $('driver-count').textContent = `মোট ${toBnDigits(list.length)} জন ড্রাইভার`;
    $('driver-empty').hidden = list.length !== 0;
  }
  function renderOfficers() {
    const q = state.officerQuery.trim().toLowerCase();
    const list = state.data.officers.filter((o) => {
      if (!q) return true;
      return o.name.toLowerCase().includes(q) || o.designationAndPosting.toLowerCase().includes(q) ||
        normalizeDigits(o.bcsBatch).includes(digitsOnly(q)) || o.bcsBatch.includes(q);
    });
    const groups = new Map();
    for (const o of list) {
      const key = o.bcsBatch || 'অন্যান্য';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    $('officer-list').innerHTML = Array.from(groups.entries()).map(([batch, items]) =>
      `<div class="officer-group"><h3>বিসিএস ব্যাচ ${esc(batch)}</h3><div class="card-list">${items.map((o) =>
        `<div class="card officer-card"><span class="officer-serial">${esc(toBnDigits(o.serial))}</span><span class="card-main"><span class="card-name">${esc(o.name)}</span><span class="card-sub" style="white-space:normal">${esc(o.designationAndPosting)}</span></span></div>`
      ).join('')}</div></div>`
    ).join('');
    $('officer-count').textContent = `মোট ${toBnDigits(list.length)} জন সিনিয়র অফিসার`;
    $('officer-empty').hidden = list.length !== 0;
  }
  function renderGallery() {
    $('gallery-grid').innerHTML = GALLERY.map((g, i) =>
      `<button type="button" class="gallery-item" data-gal="${i}"><img src="${g.src}" alt="${esc(g.cap)}" loading="lazy"><span>${esc(g.cap)}</span></button>`
    ).join('');
    $('gallery-grid').querySelectorAll('[data-gal]').forEach((el) => {
      el.addEventListener('click', () => {
        const g = GALLERY[Number(el.getAttribute('data-gal'))];
        $('lightbox-img').src = g.src; $('lightbox-img').alt = g.cap; $('lightbox-cap').textContent = g.cap;
        $('lightbox').hidden = false;
      });
    });
  }
  function renderCounts() {
    $('data-counts').textContent = `সদস্য ${toBnDigits(state.data.members.length)} • ড্রাইভার ${toBnDigits(state.data.drivers.length)} • অফিসার ${toBnDigits(state.data.officers.length)}`;
    $('last-sync').textContent = 'সর্বশেষ সিঙ্ক: ' + (state.lastSyncAt ? fmtTime(state.lastSyncAt) : 'এখনো হয়নি');
  }
  function renderAll() { renderMembers(); renderDialer(); renderDrivers(); renderOfficers(); renderGallery(); renderCounts(); renderRecent(); }
  /* ----- admin controls ----- */
  function applyControl() {
    const c = state.control;
    const maintenance = c.app_status === 'maintenance';
    $('maintenance-overlay').hidden = !maintenance;
    if (maintenance) {
      $('maintenance-text').textContent = c.notice_text || 'অ্যাপটি সাময়িকভাবে রক্ষণাবেক্ষণে আছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    }
    const notice = c.notice_text || '';
    let dismissed = '';
    try { dismissed = localStorage.getItem(NOTICE_DISMISS_KEY) || ''; } catch (e) {}
    const showNotice = !maintenance && notice !== '' && dismissed !== fnvHash(notice);
    $('notice-banner').hidden = !showNotice;
    if (showNotice) $('notice-text').textContent = notice;
    const needsUpdate = c.min_version > WEB_VERSION;
    $('update-banner').hidden = !needsUpdate;
    if (needsUpdate) {
      const linkBtn = $('update-link-btn');
      if (c.update_link) { linkBtn.href = c.update_link; linkBtn.hidden = false; } else linkBtn.hidden = true;
      const nowBtn = $('update-now');
      if (c.update_link) { nowBtn.href = c.update_link; nowBtn.hidden = false; } else nowBtn.hidden = true;
      if (!applyControl._dialogShown) { $('update-dialog').hidden = false; applyControl._dialogShown = true; }
    } else {
      $('update-dialog').hidden = true;
    }
  }
  /* ----- sync ----- */
  function syncConfigured() {
    return Boolean(SheetConfig.MEMBERS_CSV_URL || SheetConfig.DRIVERS_CSV_URL || SheetConfig.SENIOR_OFFICERS_CSV_URL || SheetConfig.CONTROL_CSV_URL);
  }
  async function fetchText(url) {
    const res = await fetch(cacheBust(url), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  }
  async function syncNow(manual) {
    if (state.syncing) return;
    if (!syncConfigured()) {
      if (manual) toast('Sync লিংক এখনো বসানো হয়নি — সেভ করা ডাটা দেখানো হচ্ছে');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (manual) toast('ইন্টারনেট নেই — সেভ করা ডাটা দেখানো হচ্ছে');
      return;
    }
    state.syncing = true;
    $('sync-btn').classList.add('spinning');
    $('sync-status').textContent = 'সিঙ্ক হচ্ছে…';
    try {
      let newControl = state.control;
      if (SheetConfig.CONTROL_CSV_URL) {
        const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.CONTROL_CSV_URL)));
        if (hasHeaders(headers, ['key', 'value'])) newControl = mapControl(objects);
      }
      let membersBody = '', driversBody = '', officersBody = '';
      let newMembers = null, newDrivers = null, newOfficers = null;
      if (SheetConfig.MEMBERS_CSV_URL) {
        membersBody = await fetchText(SheetConfig.MEMBERS_CSV_URL);
        const { headers, objects } = rowsToObjects(parseCSV(membersBody));
        if (!hasHeaders(headers, ['id', 'fullName'])) throw new Error('members headers');
        newMembers = mapMembers(objects);
        if (newMembers.length < MIN_MEMBERS_FLOOR) throw new Error('members floor');
      }
      if (SheetConfig.DRIVERS_CSV_URL) {
        driversBody = await fetchText(SheetConfig.DRIVERS_CSV_URL);
        const { headers, objects } = rowsToObjects(parseCSV(driversBody));
        if (!hasHeaders(headers, ['id', 'name'])) throw new Error('drivers headers');
        const parsed = mapDrivers(objects);
        if (parsed.length > 0) newDrivers = parsed;
      }
      if (SheetConfig.SENIOR_OFFICERS_CSV_URL) {
        officersBody = await fetchText(SheetConfig.SENIOR_OFFICERS_CSV_URL);
        const { headers, objects } = rowsToObjects(parseCSV(officersBody));
        if (hasHeaders(headers, ['id', 'name'])) {
          const parsed = mapOfficers(objects);
          if (parsed.length >= MIN_OFFICERS_FLOOR) newOfficers = parsed;
        }
      }
      const newHash = await sha256Hex(membersBody + '\n' + driversBody + '\n' + officersBody);
      const unchanged = shouldSkipSync(state.control.data_version || 0, state.hash, newControl.data_version || 0, newHash);
      state.control = newControl;
      state.lastSyncAt = Date.now();
      if (!unchanged) {
        if (newMembers) state.data.members = newMembers;
        if (newDrivers) state.data.drivers = newDrivers;
        if (newOfficers) state.data.officers = newOfficers;
        state.hash = newHash;
        state.source = 'remote';
        state.memberShown = 60;
        renderAll();
        if (manual) toast('ডাটা আপডেট হয়েছে');
      } else if (manual) {
        toast('ডাটা ইতিমধ্যে হালনাগাদ আছে');
      }
      saveCache();
      applyControl();
      renderCounts();
      $('sync-status').textContent = '';
    } catch (e) {
      $('sync-status').textContent = '';
      if (manual) toast('সিঙ্ক হয়নি — সেভ করা ডাটা দেখানো হচ্ছে');
    } finally {
      state.syncing = false;
      $('sync-btn').classList.remove('spinning');
    }
  }
  /* ----- routing (hash-based, GitHub Pages safe) ----- */
  const VIEWS = ['members', 'dialer', 'drivers', 'officers', 'gallery'];
  function showView(view) {
    if (!VIEWS.includes(view)) view = 'members';
    state.view = view;
    VIEWS.forEach((v) => $('view-' + v).classList.toggle('active', v === view));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.getAttribute('data-view') === view));
  }
  function routeFromHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    showView(h || 'members');
  }
  /* ----- init ----- */
  function debounce(fn, ms) { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; }
  function bindEvents() {
    document.querySelectorAll('.tab').forEach((t) => {
      t.addEventListener('click', () => { location.hash = '/' + t.getAttribute('data-view'); });
    });
    window.addEventListener('hashchange', routeFromHash);
    $('member-search').addEventListener('input', debounce((e) => {
      state.memberQuery = e.target.value; state.memberShown = 60;
      $('member-search-clear').hidden = !e.target.value; renderMembers();
    }, 120));
    $('member-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') pushRecent(e.target.value); });
    $('member-search-clear').addEventListener('click', () => {
      $('member-search').value = ''; state.memberQuery = ''; state.memberShown = 60;
      $('member-search-clear').hidden = true; renderMembers();
    });
    $('member-more').addEventListener('click', () => { state.memberShown += 60; renderMembers(); });
    $('driver-search').addEventListener('input', debounce((e) => {
      state.driverQuery = e.target.value; $('driver-search-clear').hidden = !e.target.value; renderDrivers();
    }, 120));
    $('driver-search-clear').addEventListener('click', () => {
      $('driver-search').value = ''; state.driverQuery = ''; $('driver-search-clear').hidden = true; renderDrivers();
    });
    $('officer-search').addEventListener('input', debounce((e) => {
      state.officerQuery = e.target.value; $('officer-search-clear').hidden = !e.target.value; renderOfficers();
    }, 120));
    $('officer-search-clear').addEventListener('click', () => {
      $('officer-search').value = ''; state.officerQuery = ''; $('officer-search-clear').hidden = true; renderOfficers();
    });
    $('keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]'); if (!btn) return;
      const k = btn.getAttribute('data-key');
      if (k === 'back') state.dialerDigits = state.dialerDigits.slice(0, -1);
      else if (k === 'clear') state.dialerDigits = '';
      else if (state.dialerDigits.length < 15) state.dialerDigits += k;
      renderDialer();
    });
    $('dialer-clear').addEventListener('click', () => { state.dialerDigits = ''; renderDialer(); });
    $('detail-back').addEventListener('click', closeMember);
    $('detail-overlay').addEventListener('click', (e) => { if (e.target === $('detail-overlay')) closeMember(); });
    $('lightbox-close').addEventListener('click', () => { $('lightbox').hidden = true; });
    $('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox')) $('lightbox').hidden = true; });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeMember(); $('lightbox').hidden = true; $('update-dialog').hidden = true; }
    });
    $('sync-btn').addEventListener('click', () => syncNow(true));
    $('maintenance-retry').addEventListener('click', () => syncNow(true));
    $('notice-dismiss').addEventListener('click', () => {
      try { localStorage.setItem(NOTICE_DISMISS_KEY, fnvHash(state.control.notice_text || '')); } catch (e) {}
      $('notice-banner').hidden = true;
    });
    $('update-later').addEventListener('click', () => { $('update-dialog').hidden = true; });
    const setNet = () => {
      const on = navigator.onLine !== false;
      $('net-indicator').classList.toggle('offline', !on);
      $('net-label').textContent = on ? 'অনলাইন' : 'অফলাইন';
    };
    window.addEventListener('online', () => { setNet(); syncNow(false); });
    window.addEventListener('offline', setNet);
    setNet();
    let deferredInstall = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); deferredInstall = e; $('install-btn').hidden = false;
    });
    $('install-btn').addEventListener('click', async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch (e) {}
      deferredInstall = null; $('install-btn').hidden = true;
    });
  }
  async function loadFallback() {
    const res = await fetch('fallback-data.json');
    if (!res.ok) throw new Error('fallback ' + res.status);
    return res.json();
  }
  async function init() {
    bindEvents();
    routeFromHash();
    const cache = readCache();
    if (cache) {
      state.data = { members: cache.members, drivers: cache.drivers || [], officers: cache.officers || [] };
      state.control = cache.control || state.control;
      state.hash = cache.hash || ''; state.lastSyncAt = cache.lastSyncAt || 0; state.source = 'cache';
      renderAll(); applyControl();
    } else {
      try {
        const fb = await loadFallback();
        state.data = { members: fb.members || [], drivers: fb.drivers || [], officers: fb.officers || [] };
        if (fb.control) state.control = fb.control;
        state.source = 'fallback';
        renderAll(); applyControl(); saveCache();
      } catch (e) {
        $('member-list').innerHTML = '<p class="empty-line">ডাটা লোড করা যায়নি। ইন্টারনেট সংযোগ দিয়ে আবার খুলুন।</p>';
      }
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    syncNow(false);
  }
  document.addEventListener('DOMContentLoaded', init);
}
