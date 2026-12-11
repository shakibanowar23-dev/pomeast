'use strict';
/* ============================================================
   POM-EAST Web (PWA) — Google Sheet remote control + offline sync
   Owner: paste the 4 published CSV URLs below. Empty = sync off
   (app still works fully offline from bundled/cached data).
   ============================================================ */
const SheetConfig = {
  MEMBERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=2068280509',
  DRIVERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=2125270694',
  SENIOR_OFFICERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=758346368',
  CONTROL_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=401381128',
  APPLICATIONS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=991012862',
  EMERGENCY_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=509984878',
  TEXTS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=599147652',
  STATS_URL: 'https://script.google.com/macros/s/AKfycbwMNpVXwLwr6gNbUVEqO2tmiLIW28RYSaV9fddmYUR5bWRfF1h3DC9Avty9Fp3CEOTBRg/exec'
};
/* Login-recording backend (Apps Script web app). Replace the placeholder
   with the deployed /exec URL to enable login pings + the admin list. */
const LOGINS_URL = 'https://script.google.com/macros/s/AKfycbyX-W1q8LFGJRB4iYAB4f_3q-qGETEttoaD6Qt-PuUa8HvtxHoe2ZvBmwVxTrHtrJZW/exec';
const LOGIN_ADMIN_NUMBERS = ['01847808803', '01610743272'];
const WEB_VERSION = 1;
const CACHE_KEY = 'pomeast_cache_v1';
const RECENT_KEY = 'pomeast_recent_v1';
const NOTICE_DISMISS_KEY = 'pomeast_notice_dismissed';
const WELCOME_KEY = 'pomeast_welcome_seen';
const APPLICANT_KEY = 'pomeast_applicant_v1';
const APP_EDITS_KEY = 'pomeast_app_edits_v1';
const APPLICATIONS_CACHE_KEY = 'pomeast_applications_v1';
const EMERGENCY_CACHE_KEY = 'pomeast_emergency_v1';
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
/* Home welcome-card body text: Sheet control `welcome_text` wins when
   non-blank; blank/missing keeps this built-in text (never blanks the card). */
const WELCOME_FALLBACK_TEXT = 'অ্যাপটি ব্যবহারের জন্য ধন্যবাদ, অ্যাপস-এর এখনো সম্পূর্ণ কাজ সম্পন্ন হয়নি। যেকোনো সমস্যা হলে App Developer-কে জানান।';
function resolveWelcomeText(control) {
  const t = control && control.welcome_text != null ? String(control.welcome_text).trim() : '';
  return t !== '' ? t : WELCOME_FALLBACK_TEXT;
}
/* News items live in one Sheet cell separated by " | ". */
function parseNewsItems(text) {
  return String(text == null ? '' : text).split('|').map((s) => s.trim()).filter((s) => s !== '');
}
/* Rotation order: welcome text first, then each news item, then loop. */
function buildWelcomeItems(control) {
  return [resolveWelcomeText(control), ...parseNewsItems(control && control.news_text)];
}
function nextWelcomeIndex(index, length) {
  return length > 0 ? (index + 1) % length : 0;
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
    latest_version: intOr(kv.latest_version, 0),
    update_text: kv.update_text || '',
    welcome_text: kv.welcome_text || '',
    news_text: kv.news_text || '',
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

/* ---- Standby list logic (mirrors Android BengaliUtils) ---- */
function extractBrushCodes(text) {
  const matches = normalizeDigits(text).match(/\d+/g) || [];
  const seen = new Set(); const out = [];
  for (const code of matches) { if (!seen.has(code)) { seen.add(code); out.push(code); } }
  return out;
}
function standbyCompanyLabel(comp) {
  const c = String(comp || '').trim();
  if (c.startsWith('এ')) return 'A- Company';
  if (c.startsWith('বি')) return 'B- Company';
  if (c.startsWith('সি')) return 'C- Company';
  if (c.startsWith('ডি')) return 'D- Company';
  if (c.startsWith('ই')) return 'E- Company';
  if (c.startsWith('হেড')) return 'HQ- Company';
  return c;
}
function generateStandbyList(codes, members) {
  const byBrush = new Map();
  for (const m of members || []) {
    const key = digitsOnly(m.brush);
    if (key && !byBrush.has(key)) byBrush.set(key, m);
  }
  return (codes || []).map((brushDigits, index) => {
    const member = byBrush.get(brushDigits) || null;
    const formattedLineWithoutNumber = member
      ? `${member.rank || ''}/${brushDigits} ${member.fullName || ''} — ${standbyCompanyLabel(member.comp)} ( ${member.phones.join(', ')})`
      : `${brushDigits} — (তালিকায় পাওয়া যায়নি)`;
    return {
      orderOneBased: index + 1, brushDigits, member, formattedLineWithoutNumber,
      fullCopyLine: `${index + 1}. ${formattedLineWithoutNumber}`
    };
  });
}
/* ---- Rank ordering / member filters (mirrors Android BengaliUtils + MemberFilter) ---- */
function rankOrder(rank) {
  const r = String(rank || '');
  if (r.includes('অ্যাডিশনাল')) return 1;
  if (r.includes('এসপি')) return 0;
  if (r.includes('পুলিশ পরিদর্শক')) return 2;
  if (r.includes('এএসআই')) return 4;
  if (r.includes('এসআই')) return 3;
  if (r.includes('নায়েক')) return 5;
  if (r.includes('কং') || r.includes('কঙ')) return 6;
  return 99;
}
function rankAccentPair(rank) {
  switch (rankOrder(rank)) {
    case 0: case 1: case 2: return ['#FFD35A', '#F59E0B'];
    case 3: return ['#FFA93B', '#FF6B4A'];
    case 4: return ['#33D185', '#11A886'];
    case 5: return ['#38BDF8', '#3B6EFF'];
    case 6: return ['#B36CFF', '#FC5C8D'];
    default: return ['#5D6BFF', '#8B6BFF'];
  }
}
function filterMembersByRank(members, filterKey) {
  if (!filterKey || filterKey === 'ALL') return members.slice();
  return members.filter((m) => {
    const o = rankOrder(m.rank);
    if (filterKey === 'OFFICERS') return o <= 2;
    if (filterKey === 'SI') return o === 3;
    if (filterKey === 'ASI') return o === 4;
    if (filterKey === 'NAYEK') return o === 5;
    if (filterKey === 'CONSTABLE') return o === 6;
    return true;
  });
}
/* ---- Abedon (application letters) ---- */
const BN_NUMBER_WORDS = ['', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়', 'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'ঊনিশ', 'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আঠাশ', 'ঊনত্রিশ', 'ত্রিশ', 'একত্রিশ'];
function bnNumberWords(n) {
  const num = parseInt(normalizeDigits(n == null ? '' : n), 10);
  if (Number.isFinite(num) && num >= 1 && num <= 31) return BN_NUMBER_WORDS[num];
  return toBnDigits(String(n == null ? '' : n).trim());
}
function bnNum(v) { return toBnDigits(String(v == null ? '' : v).trim()); }
const DEFAULT_BORABOR = ['উপ-পুলিশ কমিশনার', 'পিওএম পূর্ব', 'ঢাকা মেট্রোপলিটন পুলিশ (ডিএমপি), ঢাকা।'];
/* Built-in templates: identical to the Sheet "applications" tab. The Sheet
   copy wins when fetched; this is the offline/failure fallback. */
const APPLICATIONS_FALLBACK = [
  {
    id: 'ration-uttolon', title: 'বকেয়া রেশন উত্তোলনের আবেদন',
    subject: 'বকেয়া রেশন উত্তোলনের আবেদন।',
    body: 'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। {arrearsMonth} মাসে {reason} ব্যস্ত থাকায় রেশন উত্তোলন করতে পারিনি। উক্ত মাসের বকেয়া রেশন উত্তোলন করা আমার একান্ত প্রয়োজন।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমাকে {arrearsMonth} মাসের বকেয়া রেশন উত্তোলনের অনুমতি প্রদান করিতে মর্জি হয়।',
    attachments: [], extra: ''
  },
  {
    id: 'strir-ration', title: 'স্ত্রীর রেশন অন্তর্ভুক্তির আবেদন',
    subject: 'স্ত্রীর রেশনসহ {members} সদস্যের পারিবারিক রেশন বরাদ্দের আবেদন।',
    body: 'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। আমি গত {marriageDate} তারিখে বিবাহ বন্ধনে আবদ্ধ হইয়াছি। আমার স্ত্রীর নাম {wifeName}। বিধি মোতাবেক আমার স্ত্রীর রেশনসহ {members} সদস্যের পারিবারিক রেশন বরাদ্দ পাওয়া আমার প্রাপ্য।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমার স্ত্রীর রেশনসহ {members} সদস্যের পারিবারিক রেশন বরাদ্দের প্রয়োজনীয় ব্যবস্থা গ্রহণ করিতে মর্জি হয়।',
    attachments: ['বিয়ের সনদ (কাবিননামা)-এর ফটোকপি', 'স্ত্রীর জাতীয় পরিচয়পত্র/জন্ম নিবন্ধনের ফটোকপি', 'পাসপোর্ট সাইজের ছবি (প্রয়োজনে)'],
    extra: ''
  },
  {
    id: 'dari-onumoti', title: 'দাড়ি রাখার অনুমতির আবেদন',
    subject: 'দাড়ি রাখার অনুমতি প্রদানের আবেদন।',
    body: 'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। {reason} আমি দাড়ি রাখিতে ইচ্ছুক। দাড়ি রাখার ক্ষেত্রে আমি বাহিনীর পোশাক বিধি ও শৃঙ্খলা অনুযায়ী দাড়ি পরিষ্কার-পরিচ্ছন্ন ও মানানসই রাখিব বলিয়া অঙ্গীকার করিতেছি।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমাকে দাড়ি রাখার অনুমতি প্রদান করিতে মর্জি হয়।',
    attachments: [], extra: ''
  },
  {
    id: 'noimittik-chuti', title: 'নৈমিত্তিক ছুটির আবেদন',
    subject: '{days} ({daysWord}) দিনের নৈমিত্তিক ছুটি ও কর্মস্থল ত্যাগের আবেদন।',
    body: 'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। {reason} আগামী {fromDate} হইতে {toDate} পর্যন্ত মোট {days} ({daysWord}) দিনের নৈমিত্তিক ছুটি ও কর্মস্থল ত্যাগের অনুমতি আমার একান্ত প্রয়োজন।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমাকে উক্ত {days} ({daysWord}) দিনের নৈমিত্তিক ছুটি মঞ্জুর ও কর্মস্থল ত্যাগের অনুমতি প্রদান করিতে মর্জি হয়।',
    attachments: [],
    extra: 'ছুটিকালীন ঠিকানা: {leaveAddress}\nছুটিকালীন মোবাইল: {leaveMobile}\nইতোপূর্বে ভোগকৃত নৈমিত্তিক ছুটি: {usedCL} দিন\nপ্রাপ্য নৈমিত্তিক ছুটি: {dueCL} দিন\nছুটিকালীন দায়িত্ব পালনকারী: {dutyName}'
  },
  {
    id: 'orjito-chuti', title: 'অর্জিত ছুটির আবেদন',
    subject: '{days} ({daysWord}) দিনের অর্জিত ছুটির আবেদন।',
    body: 'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। {reason} আগামী {fromDate} হইতে {toDate} পর্যন্ত মোট {days} ({daysWord}) দিনের অর্জিত ছুটি আমার একান্ত প্রয়োজন। আমার প্রাপ্য অর্জিত ছুটির পরিমাণ {dueEL} দিন।\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমাকে উক্ত {days} ({daysWord}) দিনের অর্জিত ছুটি মঞ্জুর করিতে মর্জি হয়।',
    attachments: [],
    extra: 'ছুটিকালীন ঠিকানা: {leaveAddress}\nছুটিকালীন মোবাইল: {leaveMobile}'
  }
];
const APPLICATION_SUBTITLES = {
  'ration-uttolon': 'বকেয়া মাসের রেশন তোলার অনুমতি',
  'strir-ration': 'স্ত্রীসহ পারিবারিক রেশন বরাদ্দ',
  'dari-onumoti': 'ধর্মীয় কারণে দাড়ি রাখার অনুমতি',
  'noimittik-chuti': 'নৈমিত্তিক ছুটি ও কর্মস্থল ত্যাগ',
  'orjito-chuti': 'অর্জিত ছুটি মঞ্জুরের আবেদন'
};
/* Per-application extra form fields (common applicant + বরাবর fields are shared). */
const APPLICATION_FIELDS = {
  'ration-uttolon': [
    { key: 'arrearsMonth', label: 'বকেয়া মাস', type: 'text', def: '', placeholder: 'যেমন: সেপ্টেম্বর ২০২৬' },
    { key: 'reason', label: 'কারণ (কীসে ব্যস্ত ছিলেন)', type: 'text', def: 'ডিউটিতে', wide: true }
  ],
  'strir-ration': [
    { key: 'wifeName', label: 'স্ত্রীর নাম', type: 'text', def: '', wide: true },
    { key: 'marriageDate', label: 'বিয়ের তারিখ', type: 'text', def: '', placeholder: 'দিন/মাস/বছর' },
    { key: 'members', label: 'সদস্য সংখ্যা', type: 'number', def: '2' }
  ],
  'dari-onumoti': [
    { key: 'reason', label: 'কারণ', type: 'text', def: 'ধর্মীয় অনুশাসন পালনের নিমিত্তে', wide: true }
  ],
  'noimittik-chuti': [
    { key: 'days', label: 'কত দিন', type: 'number', def: '3' },
    { key: 'fromDate', label: 'তারিখ থেকে', type: 'text', def: '', placeholder: 'দিন/মাস/বছর' },
    { key: 'toDate', label: 'তারিখ পর্যন্ত', type: 'text', def: '', placeholder: 'দিন/মাস/বছর' },
    { key: 'reason', label: 'কারণ', type: 'text', def: 'পারিবারিক প্রয়োজনে', wide: true },
    { key: 'leaveAddress', label: 'ছুটিকালীন ঠিকানা', type: 'text', def: '', wide: true },
    { key: 'leaveMobile', label: 'ছুটিকালীন মোবাইল', type: 'tel', def: '' },
    { key: 'usedCL', label: 'ইতোপূর্বে ভোগকৃত নৈমিত্তিক ছুটি (দিন)', type: 'number', def: '' },
    { key: 'dueCL', label: 'প্রাপ্য ছুটি (দিন)', type: 'number', def: '' },
    { key: 'dutyName', label: 'দায়িত্ব পালনকারীর নাম ও পদবী', type: 'text', def: '', wide: true }
  ],
  'orjito-chuti': [
    { key: 'days', label: 'কত দিন', type: 'number', def: '10' },
    { key: 'fromDate', label: 'তারিখ থেকে', type: 'text', def: '', placeholder: 'দিন/মাস/বছর' },
    { key: 'toDate', label: 'তারিখ পর্যন্ত', type: 'text', def: '', placeholder: 'দিন/মাস/বছর' },
    { key: 'reason', label: 'কারণ', type: 'text', def: 'পারিবারিক প্রয়োজনে', wide: true },
    { key: 'leaveAddress', label: 'ছুটিকালীন ঠিকানা', type: 'text', def: '', wide: true },
    { key: 'leaveMobile', label: 'ছুটিকালীন মোবাইল', type: 'tel', def: '' },
    { key: 'dueEL', label: 'প্রাপ্য অর্জিত ছুটির পরিমাণ (দিন)', type: 'number', def: '' }
  ]
};
const BN_MONTH_NAMES = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
function formatDateDMY(d) {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
}
function defaultApplicationFields(appId, today) {
  const now = today instanceof Date ? today : new Date();
  const out = {};
  (APPLICATION_FIELDS[appId] || []).forEach((f) => { out[f.key] = f.def; });
  if (appId === 'ration-uttolon') {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    out.arrearsMonth = BN_MONTH_NAMES[prev.getMonth()] + ' ' + prev.getFullYear();
  }
  if (appId === 'noimittik-chuti' || appId === 'orjito-chuti') {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    const days = parseInt(out.days, 10) || 1;
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days - 1);
    out.fromDate = formatDateDMY(from);
    out.toDate = formatDateDMY(to);
  }
  return out;
}
function mapApplications(objects) {
  const out = [];
  for (const o of objects || []) {
    const id = (o.id || '').trim(), title = (o.title || '').trim();
    if (!id || !title) continue;
    if (!parseActive(o.active)) continue;
    const subject = (o.subject || '').trim();
    const body = (o.body || '').trim();
    if (!subject || !body) continue;
    out.push({
      id, title, subject, body,
      attachments: String(o.attachments || '').split('|').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean),
      extra: String(o.extra || '').trim()
    });
  }
  return out;
}
const TEMPLATE_KEYS = ['name', 'rank', 'brush', 'bp', 'company', 'mobile', 'date', 'months', 'monthsWord', 'fromMonth', 'arrearsMonth', 'reason', 'wifeName', 'marriageDate', 'members', 'days', 'daysWord', 'fromDate', 'toDate', 'leaveAddress', 'leaveMobile', 'usedCL', 'dueCL', 'dutyName', 'dueEL'];
function buildTemplateValues(fields) {
  const f = fields || {};
  const get = (k) => String(f[k] == null ? '' : f[k]).trim();
  return {
    name: get('name'), rank: get('rank'), brush: bnNum(get('brush')), bp: bnNum(get('bp')),
    company: get('company'), mobile: bnNum(get('mobile')), date: bnNum(get('date')),
    months: bnNum(get('months')), monthsWord: bnNumberWords(get('months')),
    fromMonth: bnNum(get('fromMonth') || get('arrearsMonth')), arrearsMonth: bnNum(get('arrearsMonth')), reason: get('reason'),
    wifeName: get('wifeName'), marriageDate: bnNum(get('marriageDate')),
    members: bnNum(get('members')),
    days: bnNum(get('days')), daysWord: bnNumberWords(get('days')),
    fromDate: bnNum(get('fromDate')), toDate: bnNum(get('toDate')),
    leaveAddress: get('leaveAddress'), leaveMobile: bnNum(get('leaveMobile')),
    usedCL: bnNum(get('usedCL')), dueCL: bnNum(get('dueCL')),
    dutyName: get('dutyName'), dueEL: bnNum(get('dueEL'))
  };
}
function substituteTemplate(text, values) {
  const v = values || {};
  return String(text == null ? '' : text).replace(/\{([A-Za-z]+)\}/g, (m, key) => {
    if (TEMPLATE_KEYS.includes(key)) return v[key] == null ? '' : String(v[key]);
    return m; /* unknown placeholder: leave as-is, never crash */
  });
}
function splitParagraphs(text) {
  return String(text == null ? '' : text)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
function buildLetterModel(template, fields, overrides) {
  const f = fields || {};
  const values = buildTemplateValues(f);
  const ov = overrides || {};
  const subject = ov.subject != null ? String(ov.subject).trim() : substituteTemplate(template.subject, values).trim();
  const bodyText = ov.body != null ? String(ov.body) : substituteTemplate(template.body, values);
  const dateText = bnNum(f.date) || toBnDigits(formatDateDMY(new Date()));
  const borabor = [f.borabor1, f.borabor2, f.borabor3].map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
  const signatureLines = [];
  const rankBrush = digitsOnly(f.brush)
    ? [String(f.rank || '').trim(), bnNum(f.brush)].filter(Boolean).join('/')
    : String(f.rank || '').trim();
  if (rankBrush) signatureLines.push(rankBrush);
  if (digitsOnly(f.bp)) signatureLines.push('বিপি নং- ' + bnNum(f.bp));
  const company = String(f.company || '').trim();
  signatureLines.push(company ? company + ', পিওএম (পূর্ব), ডেমরা, ঢাকা।' : 'পিওএম (পূর্ব), ডেমরা, ঢাকা।');
  if (digitsOnly(f.mobile)) signatureLines.push('মোবাইল: ' + bnNum(f.mobile));
  return {
    dateLine: 'তারিখ: ' + dateText + (dateText.includes('খ্রি') ? '' : ' খ্রিঃ'),
    boraborLines: borabor.length ? borabor : DEFAULT_BORABOR.slice(),
    subject,
    paragraphs: splitParagraphs(bodyText),
    attachments: (template.attachments || []).map((a) => substituteTemplate(a, values)).filter(Boolean),
    extraLines: String(template.extra || '').split('\n').map((s) => substituteTemplate(s, values).trim()).filter(Boolean),
    signerName: String(f.name || '').trim(),
    signatureLines
  };
}
function companyDisplay(comp) {
  const c = String(comp || '').trim();
  if (!c) return '';
  if (c.includes('কোম্পানি')) return c;
  if (c.length <= 3) return c + ' কোম্পানি';
  return c;
}
function findMemberByBrush(members, brush) {
  const d = digitsOnly(brush);
  if (!d) return null;
  return (members || []).find((m) => digitsOnly(m.brush) === d) || null;
}
function applicationFileName(slug, brush, ext) {
  return String(slug || 'abedon') + '-' + (digitsOnly(brush) || 'abedon') + '.' + ext;
}
/* Minimal valid PDF: one A4 page, full-page JPEG image (DCTDecode). */
function buildPdfFromJpeg(jpegBytes, imgW, imgH) {
  const enc = (s) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff; return a; };
  const parts = []; const offsets = [0]; let len = 0;
  const push = (u8) => { parts.push(u8); len += u8.length; };
  push(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const obj = (n, body) => { offsets[n] = len; push(enc(n + ' 0 obj\n')); push(body); push(enc('\nendobj\n')); };
  obj(1, enc('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, enc('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>'));
  const content = 'q 595.28 0 0 841.89 0 0 cm /Im1 Do Q';
  obj(4, enc('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
  offsets[5] = len;
  push(enc('5 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpegBytes.length + ' >>\nstream\n'));
  push(jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes));
  push(enc('\nendstream\nendobj\n'));
  const xrefPos = len; const count = 6;
  let xref = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (let i = 1; i < count; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(enc(xref + 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF'));
  const out = new Uint8Array(len);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}
/* ---- Emergency numbers (Sheet "emergency" tab; bundled fallback identical) ---- */
const EMERGENCY_FALLBACK = [
  { id: 'em-999', category: 'জরুরি সেবা', title: 'জাতীয় জরুরি সেবা', number: '999', note: 'পুলিশ, ফায়ার সার্ভিস ও অ্যাম্বুলেন্স — ২৪ ঘণ্টা, টোল ফ্রি' },
  { id: 'em-102', category: 'জরুরি সেবা', title: 'ফায়ার সার্ভিস', number: '102', note: 'আগুন ও উদ্ধার' },
  { id: 'em-16263', category: 'স্বাস্থ্য', title: 'স্বাস্থ্য বাতায়ন', number: '16263', note: '২৪ ঘণ্টা ডাক্তারের পরামর্শ' },
  { id: 'em-109', category: 'জরুরি সেবা', title: 'নারী ও শিশু নির্যাতন প্রতিরোধ', number: '109', note: 'টোল ফ্রি' },
  { id: 'em-1098', category: 'জরুরি সেবা', title: 'শিশু সহায়তা হেল্পলাইন', number: '1098', note: 'টোল ফ্রি' },
  { id: 'em-333', category: 'সরকারি সেবা', title: 'সরকারি তথ্য ও সেবা', number: '333', note: 'সরকারি সেবার তথ্য ও অভিযোগ' },
  { id: 'em-106', category: 'সরকারি সেবা', title: 'দুর্নীতি দমন কমিশন (দুদক)', number: '106', note: 'দুর্নীতির তথ্য জানাতে' },
  { id: 'em-16430', category: 'সরকারি সেবা', title: 'সরকারি আইনি সহায়তা', number: '16430', note: 'বিনামূল্যে আইনি পরামর্শ' },
  { id: 'em-16999', category: 'সরকারি সেবা', title: 'বিদ্যুৎ বিভাগ', number: '16999', note: 'বিদ্যুৎ সংক্রান্ত অভিযোগ' },
  { id: 'em-1090', category: 'জরুরি সেবা', title: 'দুর্যোগ সতর্কতা', number: '1090', note: 'আবহাওয়া ও দুর্যোগের আগাম সতর্কতা' },
  { id: 'em-phq1', category: 'পুলিশ কন্ট্রোল রুম', title: 'পুলিশ হেডকোয়ার্টার্স কন্ট্রোল রুম', number: '0223380661', note: '' },
  { id: 'em-phq2', category: 'পুলিশ কন্ট্রোল রুম', title: 'পুলিশ হেডকোয়ার্টার্স কন্ট্রোল রুম', number: '01320001299', note: '' },
  { id: 'em-dmp1', category: 'ডিএমপি কন্ট্রোল রুম', title: 'ডিএমপি কন্ট্রোল রুম', number: '02223355500', note: '' },
  { id: 'em-dmp2', category: 'ডিএমপি কন্ট্রোল রুম', title: 'ডিএমপি কন্ট্রোল রুম', number: '01817602050', note: '' },
  { id: 'em-dmp3', category: 'ডিএমপি কন্ট্রোল রুম', title: 'ডিএমপি কন্ট্রোল রুম', number: '01320037845', note: '' },
  { id: 'em-rab', category: 'পুলিশ কন্ট্রোল রুম', title: 'র‌্যাব কন্ট্রোল রুম', number: '01777720029', note: '' },
  { id: 'em-fire1', category: 'পুলিশ কন্ট্রোল রুম', title: 'ফায়ার সার্ভিস কেন্দ্রীয় কন্ট্রোল রুম', number: '02223355555', note: '' },
  { id: 'em-fire2', category: 'পুলিশ কন্ট্রোল রুম', title: 'ফায়ার সার্ভিস কেন্দ্রীয় কন্ট্রোল রুম', number: '01713038181', note: '' },
  { id: 'em-demra-oc', category: 'ডেমরা থানা', title: 'ওসি, ডেমরা থানা', number: '01320040537', note: '', unit: 'ডেমরা থানা' },
  { id: 'em-demra-oc2', category: 'ডেমরা থানা', title: 'ওসি, ডেমরা থানা (সরকারি মোবাইল)', number: '01713373144', note: '', unit: 'ডেমরা থানা' },
  { id: 'em-demra-duty', category: 'ডেমরা থানা', title: 'ডিউটি অফিসার, ডেমরা থানা', number: '01320040544', note: '', unit: 'ডেমরা থানা' },
  { id: 'em-demra-inv', category: 'ডেমরা থানা', title: 'পরিদর্শক (তদন্ত), ডেমরা থানা', number: '01320040538', note: '', unit: 'ডেমরা থানা' },
  { id: 'em-demra-ops', category: 'ডেমরা থানা', title: 'পরিদর্শক (অপারেশন), ডেমরা থানা', number: '01320040539', note: '', unit: 'ডেমরা থানা' },
  { id: 'em-pom-east', category: 'POM', title: 'পিওএম পূর্ব কন্ট্রোল রুম', number: '01320047512', note: '' },
  { id: 'oc-ramna', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, রমনা থানা', number: '01320039492', note: '', unit: 'রমনা থানা' },
  { id: 'oc-shahbag', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, শাহবাগ থানা', number: '01320039520', note: '', unit: 'শাহবাগ থানা' },
  { id: 'oc-dhanmondi', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, ধানমন্ডি থানা', number: '01320039548', note: '', unit: 'ধানমন্ডি থানা' },
  { id: 'oc-newmarket', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, নিউ মার্কেট থানা', number: '01320039576', note: '', unit: 'নিউ মার্কেট থানা' },
  { id: 'oc-hazaribag', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, হাজারীবাগ থানা', number: '01320039604', note: '', unit: 'হাজারীবাগ থানা' },
  { id: 'oc-kalabagan', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, কলাবাগান থানা', number: '01320039632', note: '', unit: 'কলাবাগান থানা' },
  { id: 'oc-kotwali', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, কোতয়ালী থানা', number: '01320039809', note: '', unit: 'কোতয়ালী থানা' },
  { id: 'oc-lalbag', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, লালবাগ থানা', number: '01320039837', note: '', unit: 'লালবাগ থানা' },
  { id: 'oc-bangshal', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, বংশাল থানা', number: '01320039865', note: '', unit: 'বংশাল থানা' },
  { id: 'oc-chawkbazar', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, চকবাজার থানা', number: '01320039893', note: '', unit: 'চকবাজার থানা' },
  { id: 'oc-kamrangirchar', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, কামরাঙ্গীরচর থানা', number: '01320039921', note: '', unit: 'কামরাঙ্গীরচর থানা' },
  { id: 'oc-sutrapur', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, সূত্রাপুর থানা', number: '01320039949', note: '', unit: 'সূত্রাপুর থানা' },
  { id: 'oc-paltan', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, পল্টন থানা', number: '01320040132', note: '', unit: 'পল্টন থানা' },
  { id: 'oc-motijheel', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, মতিঝিল থানা', number: '01320040160', note: '', unit: 'মতিঝিল থানা' },
  { id: 'oc-sabujbag', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, সবুজবাগ থানা', number: '01320040188', note: '', unit: 'সবুজবাগ থানা' },
  { id: 'oc-khilgaon', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, খিলগাঁও থানা', number: '01320040216', note: '', unit: 'খিলগাঁও থানা' },
  { id: 'oc-rampura', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, রামপুরা থানা', number: '01320040244', note: '', unit: 'রামপুরা থানা' },
  { id: 'oc-mugda', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, মুগদা থানা', number: '01320040272', note: '', unit: 'মুগদা থানা' },
  { id: 'oc-shahjahanpur', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, শাহজাহানপুর থানা', number: '01320040300', note: '', unit: 'শাহজাহানপুর থানা' },
  { id: 'oc-shyampur', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, শ্যামপুর থানা', number: '01320040481', note: '', unit: 'শ্যামপুর থানা' },
  { id: 'oc-jatrabari', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, যাত্রাবাড়ী থানা', number: '01320040509', note: '', unit: 'যাত্রাবাড়ী থানা' },
  { id: 'oc-kadamtali', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, কদমতলী থানা', number: '01320040565', note: '', unit: 'কদমতলী থানা' },
  { id: 'oc-gendaria', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, গেন্ডারিয়া থানা', number: '01320040593', note: '', unit: 'গেন্ডারিয়া থানা' },
  { id: 'oc-wari', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, ওয়ারী থানা', number: '01320040621', note: '', unit: 'ওয়ারী থানা' },
  { id: 'oc-tejgaon', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, তেজগাঁও থানা', number: '01320040802', note: '', unit: 'তেজগাঁও থানা' },
  { id: 'oc-tejgaonind', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, তেজগাঁও শিল্পাঞ্চল থানা', number: '01320040830', note: '', unit: 'তেজগাঁও শিল্পাঞ্চল থানা' },
  { id: 'oc-mohammadpur', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, মোহাম্মদপুর থানা', number: '01320040858', note: '', unit: 'মোহাম্মদপুর থানা' },
  { id: 'oc-adabor', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, আদাবর থানা', number: '01320040886', note: '', unit: 'আদাবর থানা' },
  { id: 'oc-sherbangla', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, শেরেবাংলা নগর থানা', number: '01320040914', note: '', unit: 'শেরেবাংলা নগর থানা' },
  { id: 'oc-hatirjheel', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, হাতিরঝিল থানা', number: '01320040942', note: '', unit: 'হাতিরঝিল থানা' },
  { id: 'oc-mirpur', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, মিরপুর মডেল থানা', number: '01320041122', note: '', unit: 'মিরপুর মডেল থানা' },
  { id: 'oc-shahali', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, শাহ আলী থানা', number: '01320041150', note: '', unit: 'শাহ আলী থানা' },
  { id: 'oc-pallabi', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, পল্লবী থানা', number: '01320041178', note: '', unit: 'পল্লবী থানা' },
  { id: 'oc-kafrul', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, কাফরুল থানা', number: '01320041206', note: '', unit: 'কাফরুল থানা' },
  { id: 'oc-rupnagar', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, রূপনগর থানা', number: '01320041234', note: '', unit: 'রূপনগর থানা' },
  { id: 'oc-vashantek', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, ভাষানটেক থানা', number: '01320041262', note: '', unit: 'ভাষানটেক থানা' },
  { id: 'oc-darussalam', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, দারুস সালাম থানা', number: '01320041290', note: '', unit: 'দারুস সালাম থানা' },
  { id: 'oc-gulshan', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, গুলশান থানা', number: '01320041472', note: '', unit: 'গুলশান থানা' },
  { id: 'oc-badda', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, বাড্ডা থানা', number: '01320041500', note: '', unit: 'বাড্ডা থানা' },
  { id: 'oc-khilkhet', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, খিলক্ষেত থানা', number: '01320041528', note: '', unit: 'খিলক্ষেত থানা' },
  { id: 'oc-cantonment', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, ক্যান্টনমেন্ট থানা', number: '01320041556', note: '', unit: 'ক্যান্টনমেন্ট থানা' },
  { id: 'oc-vatara', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, ভাটারা থানা', number: '01320041584', note: '', unit: 'ভাটারা থানা' },
  { id: 'oc-banani', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, বনানী থানা', number: '01320041612', note: '', unit: 'বনানী থানা' },
  { id: 'oc-uttaraeast', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, উত্তরা পূর্ব থানা', number: '01320041789', note: '', unit: 'উত্তরা পূর্ব থানা' },
  { id: 'oc-uttarawest', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, উত্তরা পশ্চিম থানা', number: '01320041817', note: '', unit: 'উত্তরা পশ্চিম থানা' },
  { id: 'oc-turag', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, তুরাগ থানা', number: '01320041845', note: '', unit: 'তুরাগ থানা' },
  { id: 'oc-airport', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, বিমানবন্দর থানা', number: '01320041873', note: '', unit: 'বিমানবন্দর থানা' },
  { id: 'oc-dakshinkhan', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, দক্ষিণখান থানা', number: '01320041901', note: '', unit: 'দক্ষিণখান থানা' },
  { id: 'oc-uttarkhan', category: 'থানার ওসি (ডিএমপি)', title: 'ওসি, উত্তরখান থানা', number: '01320041929', note: '', unit: 'উত্তরখান থানা' },
  { id: 'em-cph-emg', category: 'পুলিশ হাসপাতাল', title: 'জরুরি বিভাগ, কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)', number: '013200225021', note: '', unit: 'কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)' },
  { id: 'em-cph-serial', category: 'পুলিশ হাসপাতাল', title: 'সিরিয়াল, কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)', number: '013200225598', note: '', unit: 'কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)' },
  { id: 'em-cph-blood', category: 'পুলিশ হাসপাতাল', title: 'পুলিশ ব্লাড ব্যাংক, কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)', number: '01320037333', note: '', unit: 'কেন্দ্রীয় পুলিশ হাসপাতাল (রাজারবাগ)' },
  { id: 'em-cid-hotline', category: 'পুলিশ ইউনিট', title: 'CID হটলাইন, CID', number: '13219', note: 'শিশু নিখোঁজ বা অপহরণের তথ্য', unit: 'CID' },
  { id: 'em-cid-hq', category: 'পুলিশ ইউনিট', title: 'CID সদর দপ্তর, CID', number: '01320019998', note: '', unit: 'CID' },
  { id: 'em-sb1', category: 'পুলিশ ইউনিট', title: 'SB (স্পেশাল ব্রাঞ্চ), SB', number: '01320009998', note: '', unit: 'SB' },
  { id: 'em-sb2', category: 'পুলিশ ইউনিট', title: 'SB (স্পেশাল ব্রাঞ্চ), SB', number: '0244070374', note: '', unit: 'SB' },
  { id: 'em-atu', category: 'পুলিশ ইউনিট', title: 'ATU কন্ট্রোল রুম, ATU', number: '01320026999', note: '', unit: 'ATU' },
  { id: 'em-pbi', category: 'পুলিশ ইউনিট', title: 'PBI সদর দপ্তর, PBI', number: '01769690333', note: '', unit: 'PBI' },
  { id: 'em-tourist1', category: 'পুলিশ ইউনিট', title: 'হেল্পলাইন, ট্যুরিস্ট পুলিশ', number: '01320222222', note: '', unit: 'ট্যুরিস্ট পুলিশ' },
  { id: 'em-tourist2', category: 'পুলিশ ইউনিট', title: 'হেল্পলাইন, ট্যুরিস্ট পুলিশ', number: '01887878787', note: '', unit: 'ট্যুরিস্ট পুলিশ' },
  { id: 'em-highway', category: 'পুলিশ ইউনিট', title: 'সদর দপ্তর, হাইওয়ে পুলিশ', number: '01320182598', note: '', unit: 'হাইওয়ে পুলিশ' },
  { id: 'em-railway', category: 'পুলিশ ইউনিট', title: 'সদর দপ্তর, রেলওয়ে পুলিশ', number: '01320177598', note: '', unit: 'রেলওয়ে পুলিশ' },
  { id: 'em-river', category: 'পুলিশ ইউনিট', title: 'সদর দপ্তর, নৌ পুলিশ', number: '01320169598', note: '', unit: 'নৌ পুলিশ' },
  { id: 'em-phq3', category: 'পুলিশ কন্ট্রোল রুম', title: 'অপারেশন কন্ট্রোল রুম, পুলিশ হেডকোয়ার্টার্স কন্ট্রোল রুম', number: '01320001223', note: '', unit: 'পুলিশ হেডকোয়ার্টার্স কন্ট্রোল রুম' },
  { id: 'em-dmp4', category: 'ডিএমপি কন্ট্রোল রুম', title: 'ডিএমপি কন্ট্রোল রুম', number: '01320051998', note: '' },
  { id: 'em-dhaka-dist', category: 'পুলিশ কন্ট্রোল রুম', title: 'জেলা পুলিশ কন্ট্রোল রুম, ঢাকা', number: '01320090298', note: '', unit: 'জেলা পুলিশ কন্ট্রোল রুম, ঢাকা' }
];
const EMERGENCY_CATEGORY_ORDER = ['ডিএমপি কন্ট্রোল রুম', 'থানার ওসি (ডিএমপি)', 'ডেমরা থানা', 'জরুরি সেবা', 'POM', 'পুলিশ হাসপাতাল', 'পুলিশ ইউনিট', 'পুলিশ কন্ট্রোল রুম', 'স্বাস্থ্য', 'সরকারি সেবা'];
function mapEmergency(objects) {
  const out = [];
  for (const o of objects || []) {
    const id = (o.id || '').trim(), title = (o.title || '').trim();
    const number = normalizeDigits(o.number || '').trim().replace(/[^0-9+]/g, '');
    if (!id || !title || digitsOnly(number).length < 3) continue;
    if (!parseActive(o.active)) continue;
    out.push({
      id, title, number,
      category: (o.category || '').trim() || 'অন্যান্য',
      note: (o.note || '').trim(),
      unit: (o.unit || '').trim()
    });
  }
  return out;
}
/* A unit's numbers stay together: unit = Sheet unit column, else derived
   from the title ("ওসি, ডেমরা থানা" -> ডেমরা থানা), else the title itself. */
function emergencyUnit(e) {
  if (e.unit) return e.unit;
  const t = e.title || '';
  const i = t.lastIndexOf(', ');
  return i > 0 ? t.slice(i + 2).trim() : t;
}
function emergencyLabel(e) {
  const u = emergencyUnit(e);
  const t = e.title || '';
  if (t === u) return '';
  const suffix = ', ' + u;
  return t.endsWith(suffix) ? t.slice(0, t.length - suffix.length).trim() : t;
}
/* Group by category, then by unit: known categories in
   EMERGENCY_CATEGORY_ORDER first, unknown ones after in Sheet order;
   units and rows keep Sheet order within a group. */
function groupEmergency(list) {
  const groups = [];
  const byCategory = new Map();
  for (const e of list || []) {
    const cat = e.category || 'অন্যান্য';
    if (!byCategory.has(cat)) { const g = { category: cat, units: [], items: [] }; byCategory.set(cat, g); groups.push(g); }
    const g = byCategory.get(cat);
    g.items.push(e);
    const u = emergencyUnit(e);
    let unit = g.units.find((x) => x.unit === u);
    if (!unit) { unit = { unit: u, items: [] }; g.units.push(unit); }
    unit.items.push(e);
  }
  const rank = (cat) => {
    const i = EMERGENCY_CATEGORY_ORDER.indexOf(cat);
    return i >= 0 ? i : EMERGENCY_CATEGORY_ORDER.length;
  };
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => (rank(a.g.category) - rank(b.g.category)) || (a.i - b.i))
    .map((x) => x.g);
}
function searchEmergency(list, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return (list || []).slice();
  const qDigits = digitsOnly(q);
  return (list || []).filter((e) => {
    const hay = [e.title, e.category, e.note].join(' ').toLowerCase();
    if (hay.includes(q)) return true;
    if (qDigits && digitsOnly(e.number).includes(qDigits)) return true;
    return false;
  });
}

/* App texts live in the Sheet "texts" tab so wording can change without an
   app update; every key falls back to the built-in text below. */
const TEXTS_FALLBACK = {
  app_tagline: 'Public Order Management',
  welcome_title: 'স্বাগতম',
  home_search_placeholder: 'খুঁজুন (নাম, ব্রাশ, বিপি, ব্যাচ, রক্ত)...',
  home_search_card_title: 'সদস্য ও সকল তথ্য সার্চ',
  home_search_card_sub: 'নাম, ব্রাশ, বিপি, মোবাইল, ব্যাচ ও রক্তের গ্রুপ একসাথে খুঁজুন',
  tile_standby_title: 'স্ট্যান্ডবাই',
  tile_standby_sub: 'সিরিয়াল লিস্ট',
  tile_drivers_title: 'ড্রাইভার',
  tile_drivers_sub: 'নম্বর ও কল',
  tile_officers_title: 'সিনিয়র অফিসার',
  tile_officers_sub: 'ডিকশনারি',
  tile_abedon_title: 'আবেদন',
  tile_abedon_sub: 'আবেদনপত্র তৈরি',
  emergency_button_title: 'জরুরি নম্বর',
  emergency_button_sub: 'এক চাপে কল করুন',
  emergency_search_placeholder: 'নাম বা নম্বর খুঁজুন',
  emergency_empty: 'কোনো নম্বর পাওয়া যায়নি',
  gallery_title: 'Police Gallery',
  gallery_subtitle: 'স্মরণীয় গল্প ও ছবি — বিভাগ অনুযায়ী সাজানো',
  abedon_list_title: 'আবেদনপত্র',
  abedon_list_sub: 'আবেদন বেছে নিন, তথ্য পূরণ করুন, PDF/JPG ডাউনলোড করে প্রিন্ট করুন',
  borabor1: 'উপ-পুলিশ কমিশনার',
  borabor2: 'পিওএম পূর্ব',
  borabor3: 'ঢাকা মেট্রোপলিটন পুলিশ (ডিএমপি), ঢাকা।',
  dev_name: 'Anowar Hossain',
  dev_phone: '01847808803',
  help_title: 'অ্যাপ ব্যবহারবিধি',
  help_body: 'হোম থেকে নাম, ব্রাশ বা বিপি নম্বর দিয়ে সদস্য খুঁজুন। ডায়ালারে নম্বর লিখলে মিলে যাওয়া সদস্য দেখাবে। জরুরি নম্বরে এক চাপে কল করা যাবে। আবেদন থেকে আবেদনপত্র PDF/JPG বানিয়ে প্রিন্ট করা যাবে। আপডেট পেজ থেকে তথ্য সিঙ্ক করা যাবে।',
  login_title: 'বাংলাদেশ পুলিশ',
  login_subtitle: 'আপনার সঠিক নম্বরটি ব্যবহার করুন',
  login_mobile_placeholder: 'মোবাইল নম্বর',
  login_brush_placeholder: 'কনস্টেবল/ব্রাশ নম্বর',
  login_brush_hint: 'পাসওয়ার্ড হিসেবে আপনার কনস্টেবল/ব্রাশ নম্বর ব্যবহার করুন',
  login_button: 'লগইন',
  login_footer: 'শুধুমাত্র বাংলাদেশ পুলিশের সদস্যদের জন্য',
  login_error: 'এই তথ্যে বাংলাদেশ পুলিশের কোনো তথ্য নেই। সঠিক নম্বর ব্যবহার করুন।',
  login_error_mobile: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর ব্যবহার করুন।',
  logout_button: 'লগআউট',
  login_list_title: 'লগইন তালিকা'
};
function mapTexts(objects) {
  const out = {};
  for (const o of objects || []) {
    const k = (o.key || '').trim();
    const v = (o.value || '').trim();
    if (k && v) out[k] = v;
  }
  return out;
}
function resolveText(texts, key) {
  const v = texts && texts[key];
  return (typeof v === 'string' && v.trim()) ? v : (TEXTS_FALLBACK[key] || '');
}
/* ---------------- Member login (pure helpers, unit-tested) ---------------- */
function normalizeMobileInput(raw) {
  let d = digitsOnly(raw);
  if (d.startsWith('880')) {
    const rest = d.slice(3);
    if (rest.length === 10 && rest.startsWith('1')) d = '0' + rest;
    else if (rest.length === 11 && rest.startsWith('01')) d = rest;
  }
  return d;
}
function isValidBdMobile(d) {
  return /^01[3-9]\d{8}$/.test(String(d == null ? '' : d));
}
function brushKey(raw) {
  const d = digitsOnly(raw).replace(/^0+/, '');
  return d;
}
function memberPhoneKeys(member) {
  return ((member && member.phones) || []).map((p) => normalizeMobileInput(p)).filter((p) => p !== '');
}
/* Login succeeds when EITHER field matches the members list: the
   constable/brush number matches a member's brush, OR the mobile
   number matches a member's listed phone number. The mobile number
   must still be a valid Bangladeshi format (11 digits, 01, third
   digit 3-9) and the brush field non-empty digits. Identity: the
   brush-matched member when the brush matched, otherwise the member
   whose listed number matched. Returns null only when neither field
   matches (or the mobile is malformed / brush empty). */
function findLoginMember(members, rawMobile, rawBrush) {
  const mobile = normalizeMobileInput(rawMobile);
  if (!isValidBdMobile(mobile)) return null;
  const bk = brushKey(rawBrush);
  if (!bk) return null;
  let brushMatch = null;
  let mobileMatch = null;
  for (const m of members || []) {
    if (!m) continue;
    if (brushKey(m.brush) === bk) {
      if (memberPhoneKeys(m).includes(mobile)) return m;
      if (!brushMatch) brushMatch = m;
    } else if (!mobileMatch && memberPhoneKeys(m).includes(mobile)) {
      mobileMatch = m;
    }
  }
  return brushMatch || mobileMatch;
}
function isAdminNumber(raw) {
  return LOGIN_ADMIN_NUMBERS.includes(normalizeMobileInput(raw));
}
function sortLoginRows(rows) {
  return (rows || []).slice().sort((a, b) => {
    const ta = Date.parse(a && a.last_seen) || 0;
    const tb = Date.parse(b && b.last_seen) || 0;
    return tb - ta;
  });
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SheetConfig, WEB_VERSION, normalizeDigits, toBnDigits, digitsOnly, cacheBust, parseActive, splitPhones, parseCSV, rowsToObjects, hasHeaders, mapMembers, mapDrivers, mapOfficers, mapControl, WELCOME_FALLBACK_TEXT, resolveWelcomeText, parseNewsItems, buildWelcomeItems, nextWelcomeIndex, fnvHash, shouldSkipSync, memberMatchesDialer, searchMembers, extractBrushCodes, standbyCompanyLabel, generateStandbyList, rankOrder, rankAccentPair, filterMembersByRank, MIN_MEMBERS_FLOOR, MIN_OFFICERS_FLOOR, BN_NUMBER_WORDS, bnNumberWords, bnNum, DEFAULT_BORABOR, APPLICATIONS_FALLBACK, APPLICATION_SUBTITLES, APPLICATION_FIELDS, BN_MONTH_NAMES, formatDateDMY, defaultApplicationFields, mapApplications, TEMPLATE_KEYS, buildTemplateValues, substituteTemplate, splitParagraphs, buildLetterModel, companyDisplay, findMemberByBrush, applicationFileName, buildPdfFromJpeg, EMERGENCY_FALLBACK, EMERGENCY_CATEGORY_ORDER, mapEmergency, groupEmergency, searchEmergency, emergencyUnit, emergencyLabel, TEXTS_FALLBACK, mapTexts, resolveText, LOGINS_URL, LOGIN_ADMIN_NUMBERS, normalizeMobileInput, isValidBdMobile, brushKey, memberPhoneKeys, findLoginMember, isAdminNumber, sortLoginRows };
}

/* ---------------- Browser app ---------------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const state = {
    data: { members: [], drivers: [], officers: [] },
    control: { data_version: 0, app_status: 'active', notice_text: '', min_version: 0, latest_version: 0, update_text: '', welcome_text: '', news_text: '', update_link: '', updated_at: '' },
    hash: '', lastSyncAt: 0, source: 'fallback',
    view: 'home', memberShown: 60, memberQuery: '', memberFilter: 'ALL',
    driverQuery: '', officerQuery: '', dialerDigits: '',
    standbyShift: 'day', standbyNumber: 1, standbyResults: null,
    syncing: false, lightboxIndex: 0,
    abedon: { templates: null, currentId: null, manualEdit: false, lastAutoBrush: '', fieldValues: {}, fontsReady: false },
    emergency: { list: null, query: '', openUnit: null },
    gallery: { openCategory: null },
    session: null
  };
  const SUBTITLES = {
    home: 'হোম', dialer: 'ডায়ালার', standby: 'স্ট্যান্ডবাই লিস্ট', search: 'সার্চ',
    drivers: 'ড্রাইভার', officers: 'সিনিয়র অফিসার ডিকশনারি', gallery: 'গ্যালারি', manage: 'তথ্য যোগ ও আপডেট',
    abedon: 'আবেদন', 'abedon-form': 'আবেদনপত্র', emergency: 'জরুরি নম্বর'
  };
  const PRIMARY_TABS = ['home', 'dialer', 'gallery', 'manage'];
  const VIEWS = ['home', 'dialer', 'standby', 'search', 'drivers', 'officers', 'gallery', 'manage', 'abedon', 'abedon-form', 'emergency'];
  const MEMBER_FILTERS = [
    { key: 'ALL', label: 'সব' }, { key: 'OFFICERS', label: 'অফিসার' }, { key: 'SI', label: 'এসআই' },
    { key: 'ASI', label: 'এএসআই' }, { key: 'NAYEK', label: 'নায়েক' }, { key: 'CONSTABLE', label: 'কং' }
  ];
  /* Gallery order: DC sir, Saidul, Demra campus. The developer profile is
     intentionally not a gallery entry; it remains available via its dialog. */
  const GALLERY = [
    {
      id: "dmp_1", category: "DMP", badge: "ঢাকা মেট্রোপলিটন পুলিশ", tag: "ঢাকা",
      src: "images/gallery_dmp_1.jpg", desc: "ডিএমপি সদর দপ্তরের প্রধান ফটক", ratio: "2.081",
      headline: "ঢাকা মেট্রোপলিটন পুলিশ (DMP)", overlay: "শান্তি শপথে বলীয়ান",
      chips: ["প্রতিষ্ঠা ১৯৭৬", "ঢাকা"],
      lead: "ডিএমপি সদর দপ্তরের কারুকাজ করা প্রধান ফটক ও পেছনে কার্যালয় ভবন।",
      body: [
        "ঢাকা মেট্রোপলিটন পুলিশ (ডিএমপি) রাজধানী ঢাকার মহানগর এলাকায় আইনশৃঙ্খলা রক্ষা, অপরাধ প্রতিরোধ ও জননিরাপত্তার দায়িত্বে নিয়োজিত বাংলাদেশ পুলিশের প্রধান মহানগর ইউনিট। এর সদর দপ্তর ঢাকার রমনার ৩৬ শহীদ ক্যাপ্টেন মনসুর আলী সরণিতে অবস্থিত এবং পুলিশ কমিশনার এই বাহিনীর প্রধান।",
        "১৯৭৬ সালের ঢাকা মেট্রোপলিটন পুলিশ অধ্যাদেশের অধীনে ১৯৭৬ সালের ১ ফেব্রুয়ারি ডিএমপি যাত্রা শুরু করে। প্রথম কমিশনার ছিলেন ই. এ. চৌধুরী। শুরুতে ১২টি থানা ও প্রায় ৬,০০০ সদস্য নিয়ে কাজ শুরু হলেও বর্তমানে ডিএমপিতে ৫০টি থানা ও প্রায় ৩৪,০০০ সদস্য রয়েছে।",
        "ডিএমপির কাজ ছয়টি প্রধান ইউনিটে বিভক্ত: প্রশাসন, ক্রাইম অ্যান্ড অপারেশনস, লজিস্টিকস, ট্রাফিক, কাউন্টার টেরোরিজম অ্যান্ড ট্রান্সন্যাশনাল ক্রাইম (সিটিটিসি) এবং ডিটেকটিভ ব্রাঞ্চ (ডিবি)। প্রশাসন ইউনিটের অধীনে পাবলিক অর্ডার ম্যানেজমেন্ট (POM) রাজারবাগ, ডেমরা ও বাসিলা পুলিশ লাইনসসহ রাজধানীর জনশৃঙ্খলা রক্ষায় প্রয়োজনীয় ফোর্স সরবরাহ করে। ট্রাফিক ইউনিট ঢাকার যান চলাচল ব্যবস্থাপনার দায়িত্ব পালন করে।"
      ],
      quote: ''
    },
    {
      id: "dmp_2", category: "DMP", badge: "ঢাকা মেট্রোপলিটন পুলিশ", tag: "ঢাকা",
      src: "images/gallery_dmp_2.jpg", desc: "ঢাকার সড়কে ট্রাফিক পুলিশ", ratio: "1.774",
      headline: "ট্রাফিক ব্যবস্থাপনা", overlay: "যান চলাচলে শৃঙ্খলা",
      chips: ["ট্রাফিক ব্যবস্থাপনা"],
      lead: "ঢাকার ব্যস্ত সড়কে যান চলাচল নিয়ন্ত্রণ করছেন ট্রাফিক পুলিশ সদস্য।",
      body: [
        "ঢাকার যান চলাচল ব্যবস্থাপনার দায়িত্ব পালন করে ডিএমপির ট্রাফিক ইউনিট।"
      ],
      quote: ''
    },
    {
      id: "dmp_3", category: "DMP", badge: "ঢাকা মেট্রোপলিটন পুলিশ", tag: "ঢাকা",
      src: "images/gallery_dmp_3.jpg", desc: "সড়কে ডিএমপির সশস্ত্র টহল", ratio: "1.499",
      headline: "টহল কার্যক্রম", overlay: "রাজধানীর নিরাপত্তায় টহল",
      chips: ["টহল কার্যক্রম"],
      lead: "সড়কে সশস্ত্র টহলে ডিএমপির পুলিশ সদস্যরা।",
      body: [
        "রাজধানীর আইনশৃঙ্খলা ও জননিরাপত্তায় নিয়মিত টহল দেয় ডিএমপি।"
      ],
      quote: ''
    },
    {
      id: "dmp_4", category: "DMP", badge: "ঢাকা মেট্রোপলিটন পুলিশ", tag: "ঢাকা",
      src: "images/gallery_dmp_4.jpg", desc: "ঢাকা মেট্রোপলিটন পুলিশের প্রতীক", ratio: "1.5",
      headline: "ডিএমপির প্রতীক", overlay: "শান্তি শপথে বলীয়ান",
      chips: ["ডিএমপির প্রতীক"],
      lead: "“শান্তি শপথে বলীয়ান” লেখাসহ ঢাকা মেট্রোপলিটন পুলিশের প্রতীক।",
      body: [
        "“শান্তি শপথে বলীয়ান” — ডিএমপির মূলমন্ত্র।"
      ],
      quote: ''
    },
    {
      id: 'dc_luna', category: 'POM EAST', badge: 'নেতৃত্ব ও পরিচিতি', tag: '২৭তম বিসিএস (পুলিশ)',
      src: 'images/gallery_dc_luna.jpg', desc: 'জনাব কাজী নুসরাত এদীব লুনা - উপ-পুলিশ কমিশনার', ratio: '0.948',
      headline: 'জনাব কাজী নুসরাত এদীব লুনা', overlay: 'উপ-পুলিশ কমিশনার (ডিসি), ডেমরা ও পিওএম-পূর্ব বিভাগ',
      chips: ['বিপি: ৮২০৮১২১৫৮২', '২৭তম বিসিএস', 'ডিএমপি'],
      lead: 'জনাব কাজী নুসরাত এদীব লুনা — তিনি ডেমরার উপ-পুলিশ কমিশনার (ডিসি) এবং ঢাকা মেট্রোপলিটন পুলিশের (ডিএমপি) পিওএম-পূর্ব বিভাগের দায়িত্ব পালন করছেন।',
      body: [
        'পরিচিতি: জনাব কাজী নুসরাত এদীব লুনা (২৭তম বিসিএস, পুলিশ ক্যাডার)\nপদবি: উপ-পুলিশ কমিশনার (ডিসি), ডেমরা ও পিওএম-পূর্ব বিভাগ, ডিএমপি\nবিপি নম্বর: ৮২০৮১২১৫৮২',
        'দায়িত্ব ও পদায়ন: ২০২৫ সালের ফেব্রুয়ারির শেষ দিকে স্বরাষ্ট্র মন্ত্রণালয়ের প্রজ্ঞাপনে তিনি ডিএমপিতে বদলি হন এবং এরপর থেকে ডেমরা ও পিওএম-পূর্বের ডিসি হিসেবে দায়িত্ব পালন করে আসছেন।'
      ],
      quote: ''
    },
    {
      id: 'saidul_9547', category: 'POM EAST', badge: 'স্মৃতিচারণ ও শ্রদ্ধাঞ্জলি', tag: 'ব্যাচ ২৬ (২৬-ক)',
      src: 'images/gallery_saidul_9547.jpg', desc: 'কং/৯৫৪৭ সাইদুল ইসলাম - স্মরণীয় ছবি', ratio: '1',
      headline: 'কং/৯৫৪৭ সাইদুল ইসলাম', overlay: 'জেলা: ফেনী  •  যোগদান: ০৪/০২/২০২৬',
      chips: ['জেলা: ফেনী', 'ডেমরা পুলিশ লাইন্স'],
      lead: 'কং/৯৫৪৭ সাইদুল ইসলাম, ব্যাচ ২৬ (২৬-ক), জেলা: ফেনী।',
      body: [
        'বাংলাদেশ পুলিশে মৌলিক প্রশিক্ষণ সম্পন্ন করে ০৪/০২/২০২৬ তারিখে Demra police line এ যোগদান করেন।',
        'যোগদানের কিছুদিন পর তিনি বিবাহবন্ধনে আবদ্ধ হন। পরবর্তীতে পারিবারিক কলহের জেরে বিয়ের এক মাসের মাথায় ২০ তলা ভবনের ৯ম তলার কক্ষে সিলিং ফ্যানের সাথে বিছানার চাদর পেঁচিয়ে আত্মহত্যার পথ বেছে নেন।'
      ],
      quote: 'মহান আল্লাহ তাআলা যেন তাঁর ভুলত্রুটি ক্ষমা করে তাঁকে জান্নাতুল ফেরদৌস নসীব করেন এবং শোকসন্তপ্ত পরিবারকে ধৈর্য ধারণের তৌফিক দান করেন। আমিন।'
    },
    {
      id: 'demra_campus', category: 'POM EAST', badge: 'ক্যাম্পাস ও প্রকৃতি', tag: 'পিওএম-পূর্ব বিভাগ',
      src: 'images/gallery_demra_campus.jpg', desc: 'ডেমরা পুলিশ লাইন্সের প্রাকৃতিক সৌন্দর্য', ratio: '1.333',
      headline: 'ডেমরা পুলিশ লাইন্সের সৌন্দর্য', overlay: 'শান্ত, সবুজ ও খোলামেলা প্রাঙ্গণ',
      chips: ['প্রকৃতি ও প্রাঙ্গণ'],
      lead: 'ডেমরা পুলিশ লাইন্সের সৌন্দর্য যেন ব্যস্ত শহরের কোলাহল থেকে দূরে একটু শান্ত ও খোলামেলা আশ্রয়।',
      body: [
        'এখানে আকাশের নিচে সবুজ গাছপালার মাঝে হালকা বৃষ্টির আগে মেঘ জমলে যে নীরবতা নামে, তা মনের ক্লান্তি নিজের মতো করে মুছে দেয়।',
        'ভোরের কাঁচা আলো আর সন্ধ্যার হাওয়ায় যখন প্রাঙ্গণটা নিস্তব্ধ হয়ে ওঠে, তখন পুরো জায়গাটা একটা কাব্যিক ছবির মতো মনে হয়, যেখানে সময় যেন একটু থমকে দাঁড়িয়ে শ্বাস নেয়।'
      ],
    },
    {
      id: "phq_1", category: "PHQ", badge: "পুলিশ হেডকোয়ার্টার্স", tag: "ঢাকা",
      src: "images/gallery_phq_1.jpg", desc: "পুলিশ হেডকোয়ার্টার্সের প্রধান প্রবেশদ্বার", ratio: "1.506",
      headline: "পুলিশ হেডকোয়ার্টার্স (PHQ)", overlay: "সারা দেশের পুলিশের কেন্দ্রীয় সদর দপ্তর",
      chips: ["ঢাকা", "ফুলবাড়িয়া"],
      lead: "ঢাকায় পুলিশ হেডকোয়ার্টার্সের প্রধান প্রবেশদ্বার ও পেছনে সদর দপ্তর ভবন।",
      body: [
        "পুলিশ হেডকোয়ার্টার্স (PHQ) বাংলাদেশ পুলিশের কেন্দ্রীয় সদর দপ্তর। এটি ঢাকার ফুলবাড়িয়ার ৬ ফিনিক্স রোডে অবস্থিত। পুলিশ মহাপরিদর্শক (IGP)-এর নেতৃত্বে ও স্বরাষ্ট্র মন্ত্রণালয়ের অধীনে থেকে সারা দেশের সব পুলিশ ইউনিটের নীতি নির্ধারণ, প্রশাসন ও অভিযানিক সমন্বয়ের কাজ এখান থেকে পরিচালিত হয়।",
        "আধুনিক পুলিশ ব্যবস্থার ভিত্তি ১৮৬১ সালের পুলিশ আইন। মুক্তিযুদ্ধের সময় মুজিবনগর সরকারের অধীনে কলকাতায় পুলিশ হেডকোয়ার্টার্স গঠিত হয় এবং আব্দুল খালেক ছিলেন প্রথম পুলিশ মহাপরিদর্শক। ১৯৭১ সালের ২২ ডিসেম্বর সদর দপ্তর ঢাকায় স্থানান্তরিত হয়। দীর্ঘদিন সচিবালয় থেকে কাজ চলার পর ১৯৯৩ সালের ৮ জুন ফুলবাড়িয়ায় পুলিশ হেডকোয়ার্টার্সের নিজস্ব ভবন উদ্বোধন করা হয়।",
        "PHQ-এর বিভিন্ন শাখা প্রশাসন, অপারেশন, অপরাধ ব্যবস্থাপনা, অর্থ ও বাজেট, প্রশিক্ষণ, লজিস্টিকস, তথ্যপ্রযুক্তি ও জনসংযোগের কাজ করে। অপরাধ নিয়ন্ত্রণ ও আইনশৃঙ্খলা রক্ষায় সারা দেশে নির্দেশনা দেওয়ার পাশাপাশি জাতিসংঘ শান্তিরক্ষা মিশনে পুলিশ সদস্য পাঠানোর কাজও এখান থেকে সমন্বয় করা হয়।"
      ],
      quote: ''
    },
    {
      id: "phq_2", category: "PHQ", badge: "পুলিশ হেডকোয়ার্টার্স", tag: "ঢাকা",
      src: "images/gallery_phq_2.jpg", desc: "পুলিশ হেডকোয়ার্টার্স ভবন", ratio: "0.667",
      headline: "সদর দপ্তর ভবন", overlay: "ফুলবাড়িয়ায় সদর দপ্তর ভবন",
      chips: ["সদর দপ্তর ভবন"],
      lead: "নীল আকাশের নিচে পুলিশ হেডকোয়ার্টার্সের বহুতল ভবনের অংশ।",
      body: [
        "১৯৯৩ সালের ৮ জুন ফুলবাড়িয়ায় পুলিশ হেডকোয়ার্টার্সের নিজস্ব ভবন উদ্বোধন করা হয়।"
      ],
      quote: ''
    },
    {
      id: "phq_3", category: "PHQ", badge: "পুলিশ হেডকোয়ার্টার্স", tag: "ঢাকা",
      src: "images/gallery_phq_3.jpg", desc: "পুলিশ সপ্তাহের কুচকাওয়াজ", ratio: "1.778",
      headline: "পুলিশ সপ্তাহের কুচকাওয়াজ", overlay: "শৃঙ্খলা ও ঐতিহ্যের প্রদর্শনী",
      chips: ["পুলিশ সপ্তাহের কুচকাওয়াজ"],
      lead: "রাজারবাগে পুলিশ সপ্তাহের কুচকাওয়াজে বাদকদলসহ পুলিশ সদস্যরা।",
      body: [
        "প্রতি বছর পুলিশ সপ্তাহে কুচকাওয়াজে অংশ নেন সারা দেশের পুলিশ সদস্যরা।"
      ],
      quote: ''
    },
    {
      id: "phq_4", category: "PHQ", badge: "পুলিশ হেডকোয়ার্টার্স", tag: "ঢাকা",
      src: "images/gallery_phq_4.jpg", desc: "বাংলাদেশ পুলিশের প্রতীক", ratio: "1.5",
      headline: "পুলিশের প্রতীক", overlay: "শাপলা-খচিত পুলিশের প্রতীক",
      chips: ["পুলিশের প্রতীক"],
      lead: "গাঢ় নীল বৃত্তে শাপলা-খচিত বাংলাদেশ পুলিশের প্রতীক।",
      body: [
        "গাঢ় নীল বৃত্তে শাপলা-খচিত এই প্রতীক বাংলাদেশ পুলিশের পরিচয় বহন করে।"
      ],
      quote: ''
    },
    {
      id: "rab_1", category: "SRB", badge: "স্পেশাল রেসপন্স ব্যাটালিয়ন", tag: "ঢাকা",
      src: "images/gallery_rab_1.jpg", desc: "RAB হেডকোয়ার্টার্স ভবন", ratio: "1.5",
      headline: "স্পেশাল রেসপন্স ব্যাটালিয়ন (SRB)", overlay: "বাংলাদেশ আমার অহংকার",
      chips: ["SRB", "প্রতিষ্ঠা ২০০৪", "ঢাকা"],
      lead: "সামনে হেলিকপ্টারের মডেলসহ RAB হেডকোয়ার্টার্স ভবন।",
      body: [
        "র‌্যাপিড অ্যাকশন ব্যাটালিয়ন (RAB) ছিল বাংলাদেশের একটি বিশেষায়িত আইন প্রয়োগকারী বাহিনী। ২০০৪ সালের ২৬ মার্চ এটি গঠিত হয় এবং একই বছরের ১৪ এপ্রিল থেকে কার্যক্রম শুরু করে। সদর দপ্তর ছিল ঢাকার কুর্মিটোলায়। পুলিশ, সেনাবাহিনী, নৌবাহিনী ও বিমানবাহিনীসহ বিভিন্ন বাহিনীর সদস্যদের সমন্বয়ে গঠিত এই বাহিনীর প্রধান ছিলেন একজন মহাপরিচালক (ডিজি) এবং এর মূলমন্ত্র ছিল “বাংলাদেশ আমার অহংকার”।",
        "সংগঠিত অপরাধ, সন্ত্রাসবাদ ও মাদক পাচারের বিরুদ্ধে অভিযান এবং গুরুত্বপূর্ণ অপরাধ তদন্তে সহায়তা করা ছিল RAB-এর প্রধান কাজ। সারা দেশে ব্যাটালিয়নভিত্তিক ইউনিটের মাধ্যমে এটি কাজ করত। তবে মানবাধিকার সংগঠনগুলো বিভিন্ন সময়ে এই বাহিনীর বিরুদ্ধে বিচারবহির্ভূত হত্যা ও গুমের অভিযোগ তুলে সমালোচনা করেছে।",
        "২০২৬ সালের ১০ সেপ্টেম্বর জাতীয় সংসদে স্পেশাল রেসপন্স ব্যাটালিয়ন (SRB) আইন পাস হয় এবং ১৫ সেপ্টেম্বর গেজেট প্রকাশের মাধ্যমে RAB বিলুপ্ত করে বাংলাদেশ পুলিশের অধীনে SRB গঠন করা হয়। RAB-এর সদস্য, সম্পদ, ক্ষমতা ও দায়িত্ব নতুন বাহিনী SRB-তে হস্তান্তরিত হয় এবং ১৬ সেপ্টেম্বর থেকে SRB নামে কার্যক্রম শুরু হয়।",
        "• ২০০৪ সালের ২৬ মার্চ গঠনের পর থেকে ২০২৬ সালের ১৫ সেপ্টেম্বর পর্যন্ত এই বাহিনী RAB (র‌্যাপিড অ্যাকশন ব্যাটালিয়ন) নামে পরিচিত ছিল।"
      ],
      quote: ''
    },
    {
      id: "rab_2", category: "SRB", badge: "স্পেশাল রেসপন্স ব্যাটালিয়ন", tag: "ঢাকা",
      src: "images/gallery_rab_2.jpg", desc: "সড়কে RAB সদস্যদের টহল", ratio: "1.19",
      headline: "সদস্যদের টহল", overlay: "কালো পোশাকের বিশেষ বাহিনী",
      chips: ["সদস্যদের টহল"],
      lead: "কালো পোশাকে সড়কে দায়িত্ব পালন করছেন RAB সদস্যরা।",
      body: [
        "সংগঠিত অপরাধ ও সন্ত্রাসবাদের বিরুদ্ধে অভিযান চালাত RAB।"
      ],
      quote: ''
    },
    {
      id: "rab_3", category: "SRB", badge: "স্পেশাল রেসপন্স ব্যাটালিয়ন", tag: "ঢাকা",
      src: "images/gallery_rab_3.jpg", desc: "RAB-এর সাঁজোয়া যান", ratio: "1.501",
      headline: "সাঁজোয়া যান", overlay: "বিশেষ অভিযানে সাঁজোয়া বহর",
      chips: ["সাঁজোয়া যান"],
      lead: "সড়কে RAB-এর সাঁজোয়া যানের বহর।",
      body: [
        "গুরুত্বপূর্ণ অভিযানে সাঁজোয়া যান ব্যবহার করত RAB।"
      ],
      quote: ''
    },
    {
      id: "rab_4", category: "SRB", badge: "স্পেশাল রেসপন্স ব্যাটালিয়ন", tag: "ঢাকা",
      src: "images/gallery_rab_4.jpg", desc: "RAB-এর প্রতীক", ratio: "1",
      headline: "RAB-এর প্রতীক", overlay: "বাংলাদেশ আমার অহংকার",
      chips: ["RAB-এর প্রতীক"],
      lead: "“বাংলাদেশ আমার অহংকার” লেখাসহ RAB-এর প্রতীক।",
      body: [
        "“বাংলাদেশ আমার অহংকার” ছিল RAB-এর মূলমন্ত্র।"
      ],
      quote: ''
    },
    {
      id: "cid_1", category: "CID", badge: "অপরাধ তদন্ত বিভাগ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_cid_1.jpg", desc: "সিআইডির প্রধান কার্যালয় ভবন", ratio: "1.776",
      headline: "অপরাধ তদন্ত বিভাগ (CID)", overlay: "সত্য উদ্‌ঘাটনে বিজ্ঞান আর তদন্ত",
      chips: ["মালিবাগ, ঢাকা"],
      lead: "ঢাকায় সিআইডির প্রধান কার্যালয় ভবন, ছাদে “সি আই ডি / CID” সাইনবোর্ড দেখা যাচ্ছে।",
      body: [
        "অপরাধ তদন্ত বিভাগ (সিআইডি) বাংলাদেশ পুলিশের বিশেষায়িত তদন্ত শাখা। দেশজুড়ে গুরুতর ও জটিল অপরাধের তদন্তে পেশাদার সহায়তা দেওয়াই এর মূল কাজ। সিআইডির সদস্যরা সাধারণত সাদা পোশাকে দায়িত্ব পালন করেন। এর প্রধান কার্যালয় ঢাকার মালিবাগে।",
        "সিআইডির শিকড় ব্রিটিশ আমলে। ১৯০২–০৩ সালের পুলিশ কমিশনের সুপারিশে প্রতিটি প্রদেশে অপরাধ তদন্ত বিভাগ গঠনের সিদ্ধান্ত হয়; বাংলায় সিআইডি কার্যক্রম শুরু হয় ১৯০৬ সালের ১ এপ্রিল। স্বাধীনতার পর বাংলাদেশ পুলিশের অধীনে সিআইডি তার কাজ চালিয়ে যায় এবং ধীরে ধীরে দেশের প্রধান তদন্ত সংস্থাগুলোর একটিতে পরিণত হয়।",
        "হত্যা, সংঘবদ্ধ অপরাধ, আর্থিক অপরাধ ও সাইবার অপরাধসহ নানা গুরুত্বপূর্ণ মামলার তদন্ত করে সিআইডি। পাশাপাশি ফরেনসিক পরীক্ষা-নিরীক্ষা ও বিশেষজ্ঞ মতামত দিয়ে অন্যান্য আইনশৃঙ্খলা বাহিনীকে সহায়তা করে। আধুনিক প্রযুক্তি ও গোয়েন্দা তথ্য ব্যবহার করে দ্রুত ও মানসম্মত তদন্ত নিশ্চিত করাই এর লক্ষ্য।",
        "তদন্তকারীদের দক্ষতা বাড়াতে সিআইডির অধীনে রয়েছে ডিটেকটিভ ট্রেনিং স্কুল। চট্টগ্রামসহ বিভিন্ন স্থানে ফরেনসিক ল্যাবের সুবিধা বাড়ানো হয়েছে, যাতে ঘটনাস্থল থেকে সংগৃহীত আলামত বিজ্ঞানসম্মতভাবে পরীক্ষা করা যায়।"
      ],
      quote: ''
    },
    {
      id: "cid_2", category: "CID", badge: "অপরাধ তদন্ত বিভাগ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_cid_2.jpg", desc: "ক্রাইম সিনে সিআইডি ইউনিট", ratio: "1.905",
      headline: "ক্রাইম সিন তদন্ত", overlay: "ঘটনাস্থলে আলামত সংগ্রহ",
      chips: ["ক্রাইম সিন তদন্ত"],
      lead: "পুকুরপাড়ে হলুদ “CRIME SCENE DO NOT CROSS” ফিতা ঘেরা এলাকায় সিআইডির ক্রাইম সিন ইউনিটের সদস্যরা।",
      body: [
        "ঘটনাস্থল থেকে বিজ্ঞানসম্মতভাবে আলামত সংগ্রহ করে সিআইডির ক্রাইম সিন ইউনিট।"
      ],
      quote: ''
    },
    {
      id: "cid_3", category: "CID", badge: "অপরাধ তদন্ত বিভাগ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_cid_3.jpg", desc: "সিআইডির ফরেনসিক দল", ratio: "1.776",
      headline: "ফরেনসিক দল", overlay: "ফরেনসিক পরীক্ষায় দক্ষতা",
      chips: ["ফরেনসিক দল"],
      lead: "ক্যামেরা ও আলামত সংগ্রহের বাক্স হাতে ঘটনাস্থল থেকে ফিরছেন সিআইডির ফরেনসিক সদস্যরা।",
      body: [
        "ফরেনসিক পরীক্ষা ও বিশেষজ্ঞ মতামত দিয়ে অন্যান্য বাহিনীকে সহায়তা করে সিআইডি।"
      ],
      quote: ''
    },
    {
      id: "cid_4", category: "CID", badge: "অপরাধ তদন্ত বিভাগ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_cid_4.jpg", desc: "সিআইডির প্রতীক", ratio: "0.909",
      headline: "সিআইডির প্রতীক", overlay: "অপরাধ তদন্ত বিভাগের প্রতীক",
      chips: ["সিআইডির প্রতীক"],
      lead: "বাংলাদেশ পুলিশের অপরাধ তদন্ত বিভাগের (সি আই ডি) প্রতীক।",
      body: [
        "বাংলাদেশ পুলিশের বিশেষায়িত তদন্ত শাখা সিআইডির প্রতীক।"
      ],
      quote: ''
    },
    {
      id: "sb_1", category: "SB", badge: "স্পেশাল ব্রাঞ্চ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_sb_1.jpg", desc: "বিমানবন্দরে ইমিগ্রেশন কাউন্টার", ratio: "2.575",
      headline: "স্পেশাল ব্রাঞ্চ (SB)", overlay: "নীরব পাহারায় দেশের নিরাপত্তা",
      chips: ["মালিবাগ, ঢাকা"],
      lead: "বিমানবন্দরে “বাংলাদেশি পাসপোর্ট” লেখা ইমিগ্রেশন কাউন্টারের সামনে যাত্রীদের সারি; কাউন্টারে “Immigration Police, Special Branch” লেখা দেখা যাচ্ছে।",
      body: [
        "স্পেশাল ব্রাঞ্চ (এসবি) বাংলাদেশ পুলিশের গোয়েন্দা শাখা এবং দেশের গোয়েন্দা সংস্থাগুলোর অন্যতম প্রধান সদস্য। অভ্যন্তরীণ নিরাপত্তা, রাজনৈতিক পরিস্থিতি, চরমপন্থী তৎপরতা ও জনশৃঙ্খলার প্রতি হুমকি সম্পর্কে তথ্য সংগ্রহ, বিশ্লেষণ ও সরকারের কাছে পৌঁছে দেওয়াই এর প্রধান কাজ। এসবির প্রধান কার্যালয় ঢাকার মালিবাগ–রাজারবাগ এলাকায়; ভবনটি গুরুত্বপূর্ণ স্থাপনা (কেপিআই) হিসেবে চিহ্নিত।",
        "এসবির ইতিহাস ব্রিটিশ আমল পর্যন্ত বিস্তৃত। ১৮৮৭ সালের ২২ ডিসেম্বর কেন্দ্রীয় স্পেশাল ব্রাঞ্চ ও প্রাদেশিক স্পেশাল ব্রাঞ্চ গঠনের নির্দেশ দেওয়া হয়। পরে জেলা পর্যায়েও গোয়েন্দা শাখা গড়ে ওঠে। স্বাধীন বাংলাদেশে ১৯৭১ সালের ১৬ ডিসেম্বর থেকে এসবি বাংলাদেশ পুলিশের গোয়েন্দা শাখা হিসেবে কাজ করে আসছে।",
        "গোয়েন্দা কাজের পাশাপাশি এসবি বেশ কিছু গুরুত্বপূর্ণ সেবা দেয়: অভিবাসন (ইমিগ্রেশন) নিয়ন্ত্রণ, বিদেশি নাগরিকদের নিবন্ধন, ভিসা অন অ্যারাইভাল ও ভিসার মেয়াদ বাড়ানো, পুলিশ ভেরিফিকেশন, গুরুত্বপূর্ণ স্থাপনার নিরাপত্তা পর্যবেক্ষণ এবং ভিভিআইপি–ভিআইপি নিরাপত্তায় গোয়েন্দা সহায়তা। বিমানবন্দর ও স্থলবন্দরে এসবির ইমিগ্রেশন পুলিশ যাত্রীদের কাগজপত্র যাচাই করে।",
        "সারা দেশে এসবির কার্যক্রম চলে জেলা স্পেশাল ব্রাঞ্চ (ডিএসবি) ও শহর এলাকায় সিটি স্পেশাল ব্রাঞ্চের মাধ্যমে। কর্মকর্তাদের প্রশিক্ষণের জন্য রয়েছে স্পেশাল ব্রাঞ্চ ট্রেনিং স্কুল, যেখানে গোয়েন্দা তথ্য সংগ্রহ, নজরদারি, অভিবাসন নিয়ন্ত্রণ ও ভিভিআইপি নিরাপত্তা বিষয়ে প্রশিক্ষণ দেওয়া হয়।"
      ],
      quote: ''
    },
    {
      id: "sb_2", category: "SB", badge: "স্পেশাল ব্রাঞ্চ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_sb_2.jpg", desc: "ভিসা অন অ্যারাইভাল ডেস্ক", ratio: "3.2",
      headline: "ভিসা অন অ্যারাইভাল", overlay: "বিদেশি যাত্রীদের সেবা",
      chips: ["ভিসা অন অ্যারাইভাল"],
      lead: "“VISA ON ARRIVAL — IMMIGRATION POLICE, SPECIAL BRANCH, BANGLADESH POLICE” লেখা ডেস্কে সেবা নিচ্ছেন যাত্রীরা।",
      body: [
        "বিমানবন্দরে ভিসা অন অ্যারাইভাল ও ভিসার মেয়াদ বাড়ানোর সেবা দেয় এসবি।"
      ],
      quote: ''
    },
    {
      id: "sb_3", category: "SB", badge: "স্পেশাল ব্রাঞ্চ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_sb_3.jpg", desc: "ইমিগ্রেশন পুলিশের কাগজপত্র যাচাই", ratio: "1.6",
      headline: "যাত্রীর কাগজপত্র যাচাই", overlay: "যাত্রীদের নথি যাচাই",
      chips: ["যাত্রীর কাগজপত্র যাচাই"],
      lead: "ইমিগ্রেশন কাউন্টারে এক যাত্রীর কাগজপত্র দেখছেন স্পেশাল ব্রাঞ্চের ইমিগ্রেশন পুলিশ সদস্যরা।",
      body: [
        "বিমানবন্দর ও স্থলবন্দরে যাত্রীদের কাগজপত্র যাচাই করে এসবির ইমিগ্রেশন পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "sb_4", category: "SB", badge: "স্পেশাল ব্রাঞ্চ", tag: "মালিবাগ, ঢাকা",
      src: "images/gallery_sb_4.jpg", desc: "স্পেশাল ব্রাঞ্চের সিলমোহর", ratio: "1",
      headline: "এসবির সিলমোহর", overlay: "সাদা পায়রা-খচিত সিলমোহর",
      chips: ["এসবির সিলমোহর"],
      lead: "বাংলাদেশ পুলিশের স্পেশাল ব্রাঞ্চের সিলমোহর — মাঝখানে সাদা পায়রা, চারপাশে “BANGLADESH POLICE / SPECIAL BRANCH” লেখা।",
      body: [
        "মাঝখানে সাদা পায়রা-খচিত এই সিলমোহর স্পেশাল ব্রাঞ্চের পরিচয়।"
      ],
      quote: ''
    },
    {
      id: "apbn_1", category: "APBn", badge: "আর্মড পুলিশ ব্যাটালিয়ন", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_apbn_1.jpg", desc: "৮ এপিবিএন সদর দপ্তর ভবন", ratio: "3.582",
      headline: "আর্মড পুলিশ ব্যাটালিয়ন (APBn)", overlay: "অপরাজেয় — দেশ রক্ষায় সদা প্রস্তুত",
      chips: ["প্রতিষ্ঠা ১৯৭৫", "উত্তরা, ঢাকা"],
      lead: "“BATTALION HEADQUARTERS 8 APBN, BANGLADESH POLICE” সাইনবোর্ডসহ ৮ আর্মড পুলিশ ব্যাটালিয়নের সদর দপ্তর ভবনের সামনের অংশ। (মূল ছবির ওপরের অংশ কেটে নেওয়া হয়েছে।)",
      body: [
        "আর্মড পুলিশ ব্যাটালিয়ন (এপিবিএন) বাংলাদেশ পুলিশের বিশেষায়িত সশস্ত্র ইউনিট। এর মূলমন্ত্র “অপরাজেয়”। অভ্যন্তরীণ নিরাপত্তা রক্ষা, সশস্ত্র সন্ত্রাসী দল দমন, অবৈধ অস্ত্র ও বিস্ফোরক উদ্ধার এবং আইনশৃঙ্খলা রক্ষায় পুলিশকে সহায়তা করাই এর প্রধান কাজ। এপিবিএনের প্রধান কার্যালয় ঢাকার উত্তরা এপিবিএন কমপ্লেক্সে।",
        "এপিবিএনের যাত্রা শুরু ১৯৭৫ সালের ১ অক্টোবর। ১৯৭৯ সালের আর্মড পুলিশ ব্যাটালিয়ন অধ্যাদেশের মাধ্যমে বাহিনীটি আইনি কাঠামো পায়। সময়ের সঙ্গে সঙ্গে দেশের বিভিন্ন অঞ্চলে একের পর এক ব্যাটালিয়ন গড়ে উঠেছে — বরিশাল, বগুড়া, খুলনা, চট্টগ্রাম, ময়মনসিংহ ও পার্বত্য এলাকাসহ নানা জায়গায়।",
        "বর্তমানে এপিবিএনের অধীনে ১১টি ব্যাটালিয়ন রয়েছে; পাশাপাশি গুরুত্বপূর্ণ স্থাপনা ও বিশিষ্ট ব্যক্তিদের নিরাপত্তায় রয়েছে স্পেশাল সিকিউরিটি অ্যান্ড প্রোটেকশন ব্যাটালিয়ন। হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের নিরাপত্তায় দায়িত্ব পালন করে এয়ারপোর্ট আর্মড পুলিশ। কক্সবাজারের রোহিঙ্গা আশ্রয়শিবিরের নিরাপত্তার জন্য গঠন করা হয়েছে ১৪ ও ১৬ এপিবিএন।",
        "নারী সদস্যদের অংশগ্রহণও এপিবিএনের একটি বড় দিক। ২০১১ সালে প্রথম নারী ইউনিট চালু হয়; উত্তরায় অবস্থিত ১১ এপিবিএন নারী ব্যাটালিয়ন হিসেবে পরিচিত। সশস্ত্র টহল, গুরুত্বপূর্ণ স্থাপনা পাহারা ও বিশেষ অভিযানে এপিবিএন সদস্যরা দেশের নানা প্রান্তে দায়িত্ব পালন করে চলেছেন।"
      ],
      quote: ''
    },
    {
      id: "apbn_2", category: "APBn", badge: "আর্মড পুলিশ ব্যাটালিয়ন", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_apbn_2.jpg", desc: "১১ এপিবিএনের গেটে নারী সদস্য", ratio: "1.778",
      headline: "১১ এপিবিএন, উত্তরা", overlay: "নারী ব্যাটালিয়নের পাহারা",
      chips: ["১১ এপিবিএন, উত্তরা"],
      lead: "ঢাকার উত্তরায় “১১ আর্মড পুলিশ ব্যাটালিয়ন” গেটে অস্ত্র হাতে পাহারায় নারী সদস্যরা।",
      body: [
        "উত্তরার ১১ এপিবিএন নারী ব্যাটালিয়ন হিসেবে পরিচিত।"
      ],
      quote: ''
    },
    {
      id: "apbn_3", category: "APBn", badge: "আর্মড পুলিশ ব্যাটালিয়ন", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_apbn_3.jpg", desc: "বিমানবন্দরে আর্মড পুলিশ চেকপোস্ট", ratio: "1.333",
      headline: "বিমানবন্দর নিরাপত্তা", overlay: "বিমানবন্দরের নিরাপত্তায়",
      chips: ["বিমানবন্দর নিরাপত্তা"],
      lead: "হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের সামনে চেকপোস্টে এয়ারপোর্ট আর্মড পুলিশের সদস্যরা।",
      body: [
        "হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের নিরাপত্তায় দায়িত্ব পালন করে এয়ারপোর্ট আর্মড পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "apbn_4", category: "APBn", badge: "আর্মড পুলিশ ব্যাটালিয়ন", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_apbn_4.jpg", desc: "আশ্রয়শিবিরে এপিবিএন টহল", ratio: "1.5",
      headline: "আশ্রয়শিবিরে টহল", overlay: "শিবিরের নিরাপত্তায় টহল",
      chips: ["আশ্রয়শিবিরে টহল"],
      lead: "আশ্রয়শিবিরের সরু পথে অস্ত্র হাতে টহলরত এপিবিএন সদস্যরা; পাশে অস্থায়ী ঘরবাড়ি দেখা যাচ্ছে।",
      body: [
        "কক্সবাজারের রোহিঙ্গা আশ্রয়শিবিরের নিরাপত্তায় রয়েছে ১৪ ও ১৬ এপিবিএন।"
      ],
      quote: ''
    },
    {
      id: "pbi_1", category: "PBI", badge: "পুলিশ ব্যুরো অব ইনভেস্টিগেশন", tag: "ধানমন্ডি, ঢাকা",
      src: "images/gallery_pbi_1.jpg", desc: "পিবিআই সদর দপ্তরের সভাকক্ষ", ratio: "1.428",
      headline: "পুলিশ ব্যুরো অব ইনভেস্টিগেশন (PBI)", overlay: "জটিল অপরাধের বৈজ্ঞানিক তদন্তে পিবিআই",
      chips: ["প্রতিষ্ঠা ২০১২", "ধানমন্ডি, ঢাকা"],
      lead: "পিবিআইয়ের সভাকক্ষে দেয়ালে সংস্থার প্রতীকসহ কর্মকর্তাদের সভা।",
      body: [
        "পুলিশ ব্যুরো অব ইনভেস্টিগেশন (পিবিআই) বাংলাদেশ পুলিশের একটি বিশেষায়িত তদন্ত সংস্থা। থানার নিয়মিত দায়িত্বের চাপে অনেক মামলার তদন্তে পর্যাপ্ত মনোযোগ দেওয়া কঠিন হয়ে পড়ায়, শুধু তদন্তের কাজে নিবেদিত একটি পৃথক সংস্থা হিসেবে পিবিআই গঠন করা হয়। এটি ২০১২ সালের ১৮ সেপ্টেম্বর আনুষ্ঠানিকভাবে গঠিত হয় এবং ২০১৫ সাল থেকে মামলার তদন্ত কার্যক্রম শুরু করে।",
        "পিবিআই মূলত জটিল ও আলোচিত অপরাধের তদন্ত করে থাকে। খুন, ধর্ষণ, ডাকাতি, অস্ত্র ও মাদকসংক্রান্ত অপরাধ, সাইবার অপরাধ, মানব পাচার ও সংঘবদ্ধ অপরাধের মতো মামলায় এটি বৈজ্ঞানিক, ফরেনসিক ও প্রযুক্তিনির্ভর পদ্ধতিতে তদন্ত পরিচালনা করে। আদালতের নির্দেশে কিংবা পুলিশ হেডকোয়ার্টার্সের সিদ্ধান্তে যেকোনো মামলার তদন্তভার পিবিআইকে দেওয়া যায়।",
        "পিবিআইয়ের সদর দপ্তর ঢাকার ধানমন্ডি আবাসিক এলাকার ৪ নম্বর সড়কে অবস্থিত। সারাদেশের বিভিন্ন জেলায় এর জেলা কার্যালয় রয়েছে, যেখান থেকে স্থানীয় মামলাগুলোর তদন্ত করা হয়। সদর দপ্তরে সাইবার অপরাধ ও সংঘবদ্ধ অপরাধ তদন্তের জন্য বিশেষায়িত ইউনিটও রয়েছে।"
      ],
      quote: ''
    },
    {
      id: "pbi_2", category: "PBI", badge: "পুলিশ ব্যুরো অব ইনভেস্টিগেশন", tag: "ধানমন্ডি, ঢাকা",
      src: "images/gallery_pbi_2.jpg", desc: "পিবিআই ঢাকা জেলা কার্যালয়", ratio: "1.778",
      headline: "ঢাকা জেলা কার্যালয়", overlay: "জেলা পর্যায়ে তদন্ত সেবা",
      chips: ["ঢাকা জেলা কার্যালয়"],
      lead: "পিবিআই ঢাকা জেলা কার্যালয়ের ভবন ও সামনে পুলিশের গাড়ি।",
      body: [
        "সারাদেশের জেলা কার্যালয় থেকে স্থানীয় মামলার তদন্ত করে পিবিআই।"
      ],
      quote: ''
    },
    {
      id: "pbi_3", category: "PBI", badge: "পুলিশ ব্যুরো অব ইনভেস্টিগেশন", tag: "ধানমন্ডি, ঢাকা",
      src: "images/gallery_pbi_3.jpg", desc: "অপরাধস্থলে পিবিআই তদন্তকারী", ratio: "1.525",
      headline: "অপরাধস্থলে তদন্ত", overlay: "বৈজ্ঞানিক পদ্ধতিতে তদন্ত",
      chips: ["অপরাধস্থলে তদন্ত"],
      lead: "হলুদ টেপে ঘেরা অপরাধস্থলে পিবিআই তদন্তকারীরা কাজ করছেন।",
      body: [
        "বৈজ্ঞানিক, ফরেনসিক ও প্রযুক্তিনির্ভর পদ্ধতিতে তদন্ত পরিচালনা করে পিবিআই।"
      ],
      quote: ''
    },
    {
      id: "atu_1", category: "ATU", badge: "অ্যান্টি টেররিজম ইউনিট", tag: "বারিধারা, ঢাকা",
      src: "images/gallery_atu_1.jpg", desc: "সারিবদ্ধ এটিইউ সদস্যরা", ratio: "1.6",
      headline: "অ্যান্টি টেররিজম ইউনিট (ATU)", overlay: "সন্ত্রাস ও জঙ্গিবাদ দমনে দেশজুড়ে এটিইউ",
      chips: ["বারিধারা, ঢাকা"],
      lead: "ATU লেখা ভেস্ট পরে সারিবদ্ধভাবে দাঁড়িয়ে থাকা এটিইউ সদস্যরা।",
      body: [
        "অ্যান্টি টেররিজম ইউনিট (এটিইউ) বাংলাদেশ পুলিশের একটি বিশেষায়িত সন্ত্রাসবিরোধী ইউনিট। দেশে জঙ্গি হামলার হুমকি মোকাবিলায় গোয়েন্দা তথ্য ও আধুনিক প্রযুক্তিনির্ভর একটি পৃথক বাহিনী হিসেবে এটি গঠন করা হয়। বিশেষ করে ২০১৬ সালের ১ জুলাই ঢাকার গুলশানে হলি আর্টিজান বেকারিতে জঙ্গি হামলার পর সন্ত্রাসবিরোধী সক্ষমতা বাড়াতে সরকার এ উদ্যোগ নেয়।",
        "২০১৭ সালের সেপ্টেম্বরে স্বরাষ্ট্র মন্ত্রণালয় এটিইউ গঠনের অনুমোদন দেয়। পরে ২০১৯ সালের নভেম্বরে অ্যান্টি টেররিজম ইউনিট বিধিমালা অনুমোদিত হলে ইউনিটটি পূর্ণাঙ্গভাবে কার্যক্রম শুরু করে এবং সন্ত্রাস ও জঙ্গিবাদসংক্রান্ত মামলা তদন্তের ক্ষমতা পায়। এটিইউ ঢাকার মহানগর এলাকার বাইরেও সারাদেশে অভিযান ও তদন্ত পরিচালনা করতে পারে।",
        "এটিইউয়ের সদর দপ্তর ঢাকার বারিধারার সোহরাওয়ার্দী অ্যাভিনিউতে অবস্থিত। ইউনিটটিতে সোয়াট টিম, বোমা নিষ্ক্রিয়করণ দল, ক্রাইসিস ইমার্জেন্সি রেসপন্স টিম (CERT), অপরাধস্থল তদন্ত দল ও ডগ স্কোয়াডসহ বিভিন্ন বিশেষ দল রয়েছে। অভিযানের পাশাপাশি সাইবার অপরাধ দমন, জঙ্গি অর্থায়ন প্রতিরোধ এবং তরুণদের মধ্যে জঙ্গিবাদবিরোধী সচেতনতা তৈরিতেও এটিইউ কাজ করে।"
      ],
      quote: ''
    },
    {
      id: "atu_2", category: "ATU", badge: "অ্যান্টি টেররিজম ইউনিট", tag: "বারিধারা, ঢাকা",
      src: "images/gallery_atu_2.jpg", desc: "অভিযানে এটিইউ সদস্যরা", ratio: "1.778",
      headline: "অভিযানে এটিইউ", overlay: "জঙ্গিবিরোধী অভিযান",
      chips: ["অভিযানে এটিইউ"],
      lead: "অভিযানে একটি বাড়িতে প্রবেশ করছেন হেলমেট ও ভেস্ট পরা এটিইউ সদস্যরা।",
      body: [
        "সারাদেশে সন্ত্রাস ও জঙ্গিবাদবিরোধী অভিযান পরিচালনা করে এটিইউ।"
      ],
      quote: ''
    },
    {
      id: "atu_4", category: "ATU", badge: "অ্যান্টি টেররিজম ইউনিট", tag: "বারিধারা, ঢাকা",
      src: "images/gallery_atu_4.jpg", desc: "এটিইউর প্রতীক", ratio: "0.878",
      headline: "এটিইউ প্রতীক", overlay: "বাঘের মুখ-খচিত প্রতীক",
      chips: ["এটিইউ প্রতীক"],
      lead: "বাঘের মুখ ও লরেল পাতাসহ অ্যান্টি টেররিজম ইউনিটের প্রতীক।",
      body: [
        "বাঘের মুখ ও লরেল পাতাসহ এই প্রতীক অ্যান্টি টেররিজম ইউনিটের পরিচয়।"
      ],
      quote: ''
    },
    {
      id: "tourist_1", category: "Tourist Police", badge: "ট্যুরিস্ট পুলিশ", tag: "ঢাকা",
      src: "images/gallery_tourist_1.jpg", desc: "কক্সবাজারে ট্যুরিস্ট পুলিশের এটিভি টহল", ratio: "1.333",
      headline: "ট্যুরিস্ট পুলিশ", overlay: "পর্যটকদের নিরাপত্তায় সারাদেশে ট্যুরিস্ট পুলিশ",
      chips: ["প্রতিষ্ঠা ২০১৩", "ঢাকা"],
      lead: "কক্সবাজার সমুদ্রসৈকতে এটিভিসহ সারিবদ্ধ ট্যুরিস্ট পুলিশের টহলদল।",
      body: [
        "ট্যুরিস্ট পুলিশ বাংলাদেশ পুলিশের একটি বিশেষ শাখা, যার প্রধান কাজ দেশি-বিদেশি পর্যটকদের নিরাপত্তা দেওয়া এবং পর্যটন এলাকাগুলোতে শৃঙ্খলা বজায় রাখা। পর্যটকদের বিরুদ্ধে সংঘটিত অপরাধের তদন্ত, পর্যটন স্থানগুলোতে টহল এবং বিপদে পড়া পর্যটকদের সহায়তা করা এ বাহিনীর দায়িত্বের মধ্যে পড়ে।",
        "২০০৯ সালের আগস্টে কক্সবাজারে পরীক্ষামূলকভাবে ট্যুরিস্ট পুলিশের কার্যক্রম শুরু হয়। পরে ২০১৩ সালের ৬ নভেম্বর এটিকে বাংলাদেশ পুলিশের একটি পৃথক বিশেষায়িত ইউনিট হিসেবে গঠন করা হয় এবং সে বছরের ৩১ ডিসেম্বর থেকে এর কার্যক্রম শুরু হয়। পর্যটকদের তথ্য ও সেবা সহজ করতে ২০১৭ সালের ফেব্রুয়ারিতে ট্যুরিস্ট পুলিশ ‘Hello Tourist’ নামে একটি মোবাইল অ্যাপ চালু করে।",
        "ট্যুরিস্ট পুলিশের সদর দপ্তর ঢাকার পুরানা পল্টনের তোপখানা রোডের ফেয়ারইস্ট টাওয়ারে অবস্থিত। কক্সবাজার, কুয়াকাটা, সিলেট, চট্টগ্রাম ও ঢাকাসহ দেশের প্রধান পর্যটন এলাকাগুলোতে এর জোন ও সাব-জোন রয়েছে। সমুদ্রসৈকত ও পর্যটন স্থানে টহলের জন্য বাহিনীটি এটিভি, পিকআপ, মোটরসাইকেল ও নৌযান ব্যবহার করে। পর্যটকদের নিরাপত্তার পাশাপাশি পর্যটন এলাকার পরিবেশ, জীববৈচিত্র্য ও ঐতিহ্য রক্ষায়ও ট্যুরিস্ট পুলিশ ভূমিকা রাখে।"
      ],
      quote: ''
    },
    {
      id: "tourist_2", category: "Tourist Police", badge: "ট্যুরিস্ট পুলিশ", tag: "ঢাকা",
      src: "images/gallery_tourist_2.jpg", desc: "কক্সবাজার সৈকতে টহল", ratio: "1.778",
      headline: "সৈকতে টহল", overlay: "পর্যটকদের মাঝে নিরাপত্তা",
      chips: ["সৈকতে টহল"],
      lead: "কক্সবাজার সৈকতে পর্যটকদের মাঝে টহল দিচ্ছেন ট্যুরিস্ট পুলিশ সদস্যরা।",
      body: [
        "সমুদ্রসৈকতে পর্যটকদের নিরাপত্তায় নিয়মিত টহল দেয় ট্যুরিস্ট পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "tourist_3", category: "Tourist Police", badge: "ট্যুরিস্ট পুলিশ", tag: "ঢাকা",
      src: "images/gallery_tourist_3.jpg", desc: "মেগাফোনে পর্যটকদের সতর্কবার্তা", ratio: "1.778",
      headline: "পর্যটকদের সতর্কবার্তা", overlay: "সৈকতে সতর্কতা প্রচার",
      chips: ["পর্যটকদের সতর্কবার্তা"],
      lead: "ভিড়ের সৈকতে মেগাফোন হাতে পর্যটকদের সতর্ক করছেন ট্যুরিস্ট পুলিশ সদস্য।",
      body: [
        "বিপদ এড়াতে পর্যটকদের সতর্কবার্তা দেয় ট্যুরিস্ট পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "tourist_4", category: "Tourist Police", badge: "ট্যুরিস্ট পুলিশ", tag: "ঢাকা",
      src: "images/gallery_tourist_4.jpg", desc: "কুয়াকাটায় ট্যুরিস্ট পুলিশের এটিভি", ratio: "1.778",
      headline: "কুয়াকাটায় এটিভি", overlay: "কুয়াকাটা সৈকতে টহল",
      chips: ["কুয়াকাটায় এটিভি"],
      lead: "কুয়াকাটা সৈকতে সারিবদ্ধ ট্যুরিস্ট পুলিশের এটিভি ও পাশে পুলিশের যানবাহন।",
      body: [
        "কুয়াকাটাসহ প্রধান পর্যটন এলাকায় এটিভি নিয়ে টহল দেয় ট্যুরিস্ট পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "highway_1", category: "Highway Police", badge: "হাইওয়ে পুলিশ", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_highway_1.jpg", desc: "হাইওয়ে পুলিশ হেডকোয়ার্টার্সের কনফারেন্স রুম", ratio: "1.778",
      headline: "হাইওয়ে পুলিশ", overlay: "মহাসড়কে শৃঙ্খলা ও নিরাপত্তা",
      chips: ["প্রতিষ্ঠা ২০০৫", "উত্তরা, ঢাকা"],
      lead: "হাইওয়ে পুলিশ হেডকোয়ার্টার্সের কনফারেন্স রুমে কর্মকর্তাদের সভা চলছে; পেছনের দেয়ালে ইউনিটের নাম ও লোগো দেখা যাচ্ছে।",
      body: [
        "হাইওয়ে পুলিশ বাংলাদেশ পুলিশের একটি বিশেষায়িত ইউনিট, যার মূল দায়িত্ব দেশের মহাসড়ক ও সড়কপথে আইনশৃঙ্খলা রক্ষা করা। মহাসড়কে টহল, যানবাহন তল্লাশি, ট্রাফিক শৃঙ্খলা বজায় রাখা, সড়ক দুর্ঘটনা প্রতিরোধ ও তদন্ত এবং মহাসড়কে সংঘটিত অপরাধ দমনে এই ইউনিট কাজ করে। ইউনিটটির মূলমন্ত্র (motto) হলো \"Disciplined Secured Highway\"।",
        "হাইওয়ে পুলিশ প্রতিষ্ঠিত হয় ২০০৫ সালের ১১ জুন। বিধিমালা প্রণয়নের মাধ্যমে ২০০৯ সাল থেকে এটি কার্যকরভাবে অপারেশনাল কার্যক্রম শুরু করে। ইউনিটটির সদর দপ্তর ঢাকার উত্তরা, সেক্টর ৪-এর ৩৪ নম্বর শাহজালাল অ্যাভিনিউতে অবস্থিত এবং এটি একজন অতিরিক্ত মহাপরিদর্শক (অতিরিক্ত আইজিপি) পদমর্যাদার কর্মকর্তার নেতৃত্বে পরিচালিত হয়।",
        "সারাদেশের জাতীয় মহাসড়কজুড়ে হাইওয়ে পুলিশের থানা ও ফাঁড়ি ছড়িয়ে আছে। ২০২৩ সালের এক প্রতিবেদন অনুযায়ী, আটটি অঞ্চলে ৭৩টি হাইওয়ে পুলিশ থানার মাধ্যমে প্রায় ৩,০০০ কিলোমিটার জাতীয় মহাসড়কে তাদের কার্যক্রম পরিচালিত হয়। দুর্ঘটনায় আহতদের সহায়তা, মহাসড়কে ডাকাতি-ছিনতাই প্রতিরোধ এবং যাত্রীদের নিরাপদ যাত্রা নিশ্চিত করা এই ইউনিটের দৈনন্দিন কাজের অংশ।"
      ],
      quote: ''
    },
    {
      id: "highway_2", category: "Highway Police", badge: "হাইওয়ে পুলিশ", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_highway_2.jpg", desc: "মহাসড়কে যানবাহন তল্লাশি", ratio: "1.777",
      headline: "টহল ও যানবাহন তল্লাশি", overlay: "টহল ও তল্লাশি কার্যক্রম",
      chips: ["টহল ও যানবাহন তল্লাশি"],
      lead: "মহাসড়কে থামানো একটি গাড়ির পাশে হাইওয়ে পুলিশ সদস্যরা দায়িত্ব পালন করছেন; পাশে টহল গাড়ি ও 'উথুলী' সাইনবোর্ড দেখা যাচ্ছে।",
      body: [
        "মহাসড়কে টহল ও যানবাহন তল্লাশির মাধ্যমে অপরাধ দমন করে হাইওয়ে পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "highway_3", category: "Highway Police", badge: "হাইওয়ে পুলিশ", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_highway_3.jpg", desc: "হাইওয়ে পুলিশের টহল গাড়ি", ratio: "1.333",
      headline: "টহল দল", overlay: "মহাসড়কে টহল দল",
      chips: ["টহল দল"],
      lead: "'হাইওয়ে পুলিশ' লেখা নীল টহল গাড়ির সামনে দাঁড়িয়ে তিনজন সদস্য।",
      body: [
        "জাতীয় মহাসড়কজুড়ে টহল দিয়ে যাত্রীদের নিরাপদ যাত্রা নিশ্চিত করে হাইওয়ে পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "highway_4", category: "Highway Police", badge: "হাইওয়ে পুলিশ", tag: "উত্তরা, ঢাকা",
      src: "images/gallery_highway_4.jpg", desc: "খাটিহাটা হাইওয়ে থানা", ratio: "1.5",
      headline: "হাইওয়ে থানা", overlay: "মহাসড়কজুড়ে হাইওয়ে থানা",
      chips: ["হাইওয়ে থানা"],
      lead: "খাটিহাটা হাইওয়ে থানা ভবনের ওপরে থানার বড় সাইনবোর্ড।",
      body: [
        "সারাদেশের জাতীয় মহাসড়কজুড়ে ছড়িয়ে আছে হাইওয়ে পুলিশের থানা ও ফাঁড়ি।"
      ],
      quote: ''
    },
    {
      id: "river_1", category: "River Police", badge: "নৌ পুলিশ", tag: "ঢাকা",
      src: "images/gallery_river_1.jpg", desc: "নদীতে নৌ পুলিশের লঞ্চ ও টহল নৌকা", ratio: "1.778",
      headline: "নৌ পুলিশ", overlay: "নদীপথে নিরাপত্তা ও শৃঙ্খলা",
      chips: ["প্রতিষ্ঠা ২০১৩", "ঢাকা"],
      lead: "প্রশস্ত নদীতে নৌ পুলিশের বড় লঞ্চ ও পাশে টহল নৌকা; লঞ্চে 'নৌ পুলিশ, বাংলাদেশ' লেখা ব্যানার দেখা যাচ্ছে।",
      body: [
        "নৌ পুলিশ (River Police) বাংলাদেশ পুলিশের একটি বিশেষায়িত ইউনিট, যা দেশের অভ্যন্তরীণ নদীপথ ও নৌপথে আইনশৃঙ্খলা রক্ষার দায়িত্ব পালন করে। নৌ-পুলিশ বিধিমালা, ২০২০ অনুযায়ী নৌ চলাচল, পণ্য ও যাত্রীর নিরাপত্তা নিশ্চিত করা, ফেরিঘাট, লঞ্চঘাট ও নৌ টার্মিনালে শৃঙ্খলা বজায় রাখা এবং চোরাচালান, মাদক ও মানব পাচারসহ নদীপথের সংঘবদ্ধ অপরাধ দমন করা এই ইউনিটের প্রধান কাজ। অবৈধ জাল ও বাল্কহেডের বিরুদ্ধে অভিযানও তাদের নিয়মিত দায়িত্বের অংশ।",
        "নৌ পুলিশ প্রতিষ্ঠিত হয় ২০১৩ সালের ১২ নভেম্বর। শুরুতে একজন উপ-মহাপরিদর্শক (ডিআইজি)-এর অধীনে ৭৪৭ জন জনবল নিয়ে ইউনিটটি যাত্রা শুরু করে; এর আগে ২০১০ সালের ২০ জুলাই ঢাকার মিরপুরে নৌ পুলিশের প্রথম ক্যাম্প স্থাপিত হয়েছিল। ইউনিটটির সদর দপ্তর ঢাকায় অবস্থিত এবং এটি একজন অতিরিক্ত মহাপরিদর্শক (অতিরিক্ত আইজিপি) পদমর্যাদার কর্মকর্তার নেতৃত্বে পরিচালিত হয়।",
        "সাম্প্রতিক প্রতিবেদন অনুযায়ী, উত্তর ও দক্ষিণ — দুই বিভাগের অধীনে মোট ১১টি জোন ও ১২২টি ফাঁড়ির মাধ্যমে প্রায় ২,০০০ জনবল নিয়ে নৌ পুলিশ সারাদেশে কার্যক্রম চালায়। নদীতে টহলের জন্য তারা স্পিডবোট, অগভীর ইঞ্জিনচালিত নৌকা ও ফাইবার বোট ব্যবহার করে।"
      ],
      quote: ''
    },
    {
      id: "river_2", category: "River Police", badge: "নৌ পুলিশ", tag: "ঢাকা",
      src: "images/gallery_river_2.jpg", desc: "নৌ পুলিশের স্পিডবোট টহল", ratio: "1.332",
      headline: "টহল নৌকা", overlay: "নদীপথে নিয়মিত টহল",
      chips: ["টহল নৌকা"],
      lead: "'নৌ পুলিশ' লেখা স্পিডবোটে লাইফ জ্যাকেট পরা সদস্যরা নদীতে টহল দিচ্ছেন।",
      body: [
        "স্পিডবোট ও টহল নৌকা দিয়ে নদীপথে টহল দেয় নৌ পুলিশ।"
      ],
      quote: ''
    },
    {
      id: "river_3", category: "River Police", badge: "নৌ পুলিশ", tag: "ঢাকা",
      src: "images/gallery_river_3.jpg", desc: "নৌকা তল্লাশিতে নৌ পুলিশ", ratio: "1.778",
      headline: "নৌকা তল্লাশি", overlay: "অবৈধ জালের বিরুদ্ধে অভিযান",
      chips: ["নৌকা তল্লাশি"],
      lead: "নৌ পুলিশের বোটের পাশে জালবোঝাই একটি নৌকা; সদস্যরা নৌকাটির কাছে অবস্থান করছেন।",
      body: [
        "অবৈধ জাল ও বাল্কহেডের বিরুদ্ধে অভিযান নৌ পুলিশের নিয়মিত দায়িত্ব।"
      ],
      quote: ''
    },
    {
      id: "river_4", category: "River Police", badge: "নৌ পুলিশ", tag: "ঢাকা",
      src: "images/gallery_river_4.jpg", desc: "নৌ পুলিশের লোগো", ratio: "1.333",
      headline: "লোগো", overlay: "পালতোলা নৌকা-খচিত লোগো",
      chips: ["লোগো"],
      lead: "নৌ পুলিশের লোগো — ঢালের ভেতরে পালতোলা নৌকা ও নিচে নদীর ঢেউ।",
      body: [
        "ঢালের ভেতরে পালতোলা নৌকা ও নদীর ঢেউ-খচিত এই লোগো নৌ পুলিশের পরিচয়।"
      ],
      quote: ''
    },
    {
      id: "railway_1", category: "Railway Police", badge: "রেলওয়ে পুলিশ", tag: "ঢাকা",
      src: "images/gallery_railway_1.jpg", desc: "কমলাপুরে ঢাকা রেলওয়ে থানা", ratio: "0.753",
      headline: "রেলওয়ে পুলিশ", overlay: "রেলপথ ও যাত্রীর নিরাপত্তা",
      chips: ["প্রতিষ্ঠা ১৮৮১", "ঢাকা"],
      lead: "কমলাপুরে ঢাকা রেলওয়ে থানার সাইনবোর্ড ও প্রবেশপথ।",
      body: [
        "রেলওয়ে পুলিশ (সরকারি রেলওয়ে পুলিশ / GRP) বাংলাদেশ পুলিশের একটি বিশেষায়িত ইউনিট, যার দায়িত্ব বাংলাদেশ রেলওয়ের সম্পত্তির নিরাপত্তা রক্ষা এবং রেলওয়ে এলাকায় সংঘটিত অপরাধের তদন্ত করা। ট্রেন ও স্টেশনে যাত্রীদের নিরাপত্তা, রেলওয়ে প্রাঙ্গণে আইনশৃঙ্খলা বজায় রাখা, অপরাধ প্রতিরোধ ও শনাক্তকরণ এবং রেলওয়ে আইনের অধীনে মামলা পরিচালনা এই ইউনিটের প্রধান কাজ। নিজ নিজ এলাকায় রেলওয়ে পুলিশ জেলা পুলিশের সমমানের দায়িত্ব পালন করে।",
        "রেলওয়ে পুলিশ বাংলাদেশ পুলিশের সবচেয়ে পুরোনো বিশেষায়িত ইউনিটগুলোর একটি — এর প্রতিষ্ঠা ১৮৮১ সালে। ইউনিটটির সদর দপ্তর ঢাকার গুলশান-২-এর ১০৫ নম্বর সড়কের ১২/সি নম্বর বাড়িতে অবস্থিত এবং এটি একজন অতিরিক্ত মহাপরিদর্শক (অতিরিক্ত আইজিপি) পদমর্যাদার কর্মকর্তার নেতৃত্বে পরিচালিত হয়।",
        "বর্তমানে রেলওয়ে পুলিশের ছয়টি জেলা রয়েছে — ঢাকা, চট্টগ্রাম, সৈয়দপুর, পাকশী, খুলনা ও সিলেট — এবং এসব জেলার অধীনে মোট ২৪টি রেলওয়ে থানা রয়েছে। সারাদেশের রেলস্টেশন, ট্রেন ও রেললাইনজুড়ে এই থানা-ফাঁড়িগুলোর মাধ্যমে যাত্রী ও রেলসম্পত্তির নিরাপত্তা নিশ্চিত করা হয়।"
      ],
      quote: ''
    },
    {
      id: "railway_3", category: "Railway Police", badge: "রেলওয়ে পুলিশ", tag: "ঢাকা",
      src: "images/gallery_railway_3.jpg", desc: "জামালপুর রেলওয়ে থানা", ratio: "1.798",
      headline: "রেলওয়ে থানা", overlay: "রেলওয়ে থানার ভবন",
      chips: ["রেলওয়ে থানা"],
      lead: "জামালপুর রেলওয়ে থানার লাল ইটের ভবন ও সাইনবোর্ড।",
      body: [
        "সারাদেশে ২৪টি রেলওয়ে থানার মাধ্যমে যাত্রী ও রেলসম্পত্তির নিরাপত্তা নিশ্চিত করা হয়।"
      ],
      quote: ''
    },
    {
      id: "railway_4", category: "Railway Police", badge: "রেলওয়ে পুলিশ", tag: "ঢাকা",
      src: "images/gallery_railway_4.jpg", desc: "টঙ্গী রেলওয়ে পুলিশ ফাঁড়ি", ratio: "1.333",
      headline: "পুলিশ ফাঁড়ি", overlay: "স্টেশনে পুলিশ ফাঁড়ি",
      chips: ["পুলিশ ফাঁড়ি"],
      lead: "টঙ্গী রেলওয়ে পুলিশ ফাঁড়ির ভবন ও সাইনবোর্ড; পাশে জাতীয় পতাকা দেখা যাচ্ছে।",
      body: [
        "রেলস্টেশন ও ট্রেনে যাত্রীদের নিরাপত্তায় দায়িত্ব পালন করে রেলওয়ে পুলিশ।"
      ],
      quote: ''
    },
    {
      id: 'bpa_gate', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_gate.jpg', desc: 'বাংলাদেশ পুলিশ একাডেমির প্রধান ফটক', ratio: '1.641',
      headline: 'বাংলাদেশ পুলিশ একাডেমি (BPA), সারদা', overlay: 'HOME OF POLICE — শৃঙ্খলা, ইতিহাস ও দেশপ্রেমের শতবর্ষী সূতিকাগার',
      chips: ['প্রতিষ্ঠা ১৯১২', 'সারদা, রাজশাহী'],
      lead: 'বাংলাদেশ পুলিশ একাডেমির প্রধান ফটক — পুলিশের ঘর, HOME OF POLICE।',
      body: [
        '১৯১২ সালের জুলাই মাসে ব্রিটিশ ভারত সরকারের উদ্যোগে রাজশাহীর চারঘাট উপজেলার সারদায় এই একাডেমির যাত্রা শুরু হয়। প্রতিষ্ঠাতা অধ্যক্ষ ছিলেন ব্রিটিশ পুলিশ কর্মকর্তা মেজর এইচ. চ্যামনে (Major H. Chamney)।',
        'একাডেমিটি গড়ে উঠেছে প্রাচীন ডাচ (ওলন্দাজ) ইস্ট ইন্ডিয়া কোম্পানির নীলকুঠি ও পরবর্তীতে রেশম কুঠির জায়গায়; সেই পুরোনো কুঠিবাড়িটিই আজকের ঐতিহাসিক ছোট কুঠি।',
        '১৯৭১ সালের ১৩ এপ্রিল পাকিস্তানি বাহিনীর হামলার মুখে এখানকার পুলিশ সদস্য ও প্রশিক্ষণার্থীরা সশস্ত্র প্রতিরোধ গড়ে তোলেন এবং বহু সদস্য দেশের জন্য শহীদ হন।',
        'এখানে বিসিএস (পুলিশ) সহকারী পুলিশ সুপার (ASP), সাব-ইন্সপেক্টর (SI) ও কনস্টেবলদের মৌলিক প্রশিক্ষণ দেওয়া হয় — প্যারেড, ফিটনেস, অস্ত্র প্রশিক্ষণের পাশাপাশি ফৌজদারি আইন, অপরাধ তদন্ত, মানবাধিকার ও জনবান্ধব পুলিশিংয়ের পাঠ।',
        'প্রায় ১৪২.৬৬ একর জায়গাজুড়ে বিস্তৃত ক্যাম্পাসটির একপাশ দিয়ে বয়ে গেছে পদ্মা নদী; শতবর্ষী স্থাপত্য, বিশাল প্যারেড গ্রাউন্ড আর বোটানিক্যাল গার্ডেন জায়গাটিকে অনন্য রূপ দিয়েছে।'
      ],
      quote: ''
    },
    {
      id: 'bpa_admin', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_admin.jpg', desc: 'বাংলাদেশ পুলিশ একাডেমির প্রশাসনিক ভবন', ratio: '1.508',
      headline: 'প্রশাসনিক ভবন', overlay: 'একাডেমির প্রশাসনিক ভবন',
      chips: ['প্রশাসনিক ভবন'],
      lead: 'বাংলাদেশ পুলিশ একাডেমির প্রশাসনিক ভবন, সারদা।',
      body: ['একাডেমির সব প্রশাসনিক কাজ পরিচালিত হয় এই ভবন থেকে।'],
      quote: ''
    },
    {
      id: 'bpa_parade', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_parade.jpg', desc: 'প্রশিক্ষণার্থীদের প্যারেড', ratio: '1.502',
      headline: 'প্রশিক্ষণার্থীদের প্যারেড', overlay: 'শৃঙ্খলা আর সাজের নিখুঁত ছন্দ',
      chips: ['প্যারেড'],
      lead: 'একাডেমির প্রশিক্ষণার্থীদের প্যারেড — শৃঙ্খলা আর সাজের নিখুঁত ছন্দ।',
      body: ['প্যারেড, ফিটনেস ও অস্ত্র প্রশিক্ষণের নিয়মিত অনুশীলনেই গড়ে ওঠে পেশাদার পুলিশ।'],
      quote: ''
    },
    {
      id: 'bpa_passingout', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_passingout.jpg', desc: 'প্রশিক্ষণ সমাপনী কুচকাওয়াজের মঞ্চ', ratio: '1.365',
      headline: 'প্রশিক্ষণ সমাপনী কুচকাওয়াজ', overlay: '৪৩তম বিসিএস (পুলিশ) ব্যাচের সমাপনী কুচকাওয়াজ',
      chips: ['সমাপনী কুচকাওয়াজ'],
      lead: '৪৩তম বিসিএস (পুলিশ) ব্যাচের প্রশিক্ষণ সমাপনী কুচকাওয়াজের মঞ্চ।',
      body: ['প্রশিক্ষণ শেষে নতুন কর্মকর্তাদের বিদায়ী কুচকাওয়াজ অনুষ্ঠিত হয় এই মঞ্চে।'],
      quote: ''
    },
    {
      id: 'bpa_bridge', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_bridge.jpg', desc: 'পদ্মার পাড়ে রঙিন ঝুলন্ত সেতু', ratio: '1.502',
      headline: 'রঙিন ঝুলন্ত সেতু', overlay: 'পদ্মার পাড়ে একাডেমির রঙিন ঝুলন্ত সেতু',
      chips: ['ঝুলন্ত সেতু'],
      lead: 'পদ্মার পাড়ে একাডেমির রঙিন ঝুলন্ত সেতু।',
      body: ['ক্যাম্পাসের একপাশ দিয়ে বয়ে যাওয়া পদ্মা নদীর পাড়ের এই সেতুটি দর্শনার্থীদের প্রিয় জায়গা।'],
      quote: ''
    },
    {
      id: 'bpa_padmakuthi', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_padmakuthi.jpg', desc: 'পদ্মা কুঠি টাওয়ার', ratio: '3.039',
      headline: 'পদ্মা কুঠি', overlay: 'পদ্মার বুকে দাঁড়ানো দর্শনীয় টাওয়ার',
      chips: ['পদ্মা কুঠি'],
      lead: 'পদ্মার বুকে পদ্মা কুঠি — একাডেমির দর্শনীয় টাওয়ার।',
      body: ['পদ্মা নদীর পানির উপর দাঁড়ানো এই টাওয়ার থেকে পুরো ক্যাম্পাস আর নদীর সৌন্দর্য দেখা যায়।'],
      quote: ''
    },
    {
      id: 'bpa_redbuilding', category: 'BPA', badge: 'বাংলাদেশ পুলিশ একাডেমি', tag: 'সারদা, রাজশাহী',
      src: 'images/gallery_bpa_redbuilding.jpg', desc: 'তরুনীমা ভবন', ratio: '1.251',
      headline: 'তরুনীমা', overlay: 'একাডেমি ক্যাম্পাসের পরিচিত ভবন',
      chips: ['তরুনীমা'],
      lead: 'বাংলাদেশ পুলিশ একাডেমি, সারদার তরুনীমা ভবন।',
      body: ['তরুনীমা — বাংলাদেশ পুলিশ একাডেমি, সারদার ক্যাম্পাসের একটি পরিচিত ভবন।'],
    },
    {
      id: 'rajarbag_gate', category: 'RAJARBAG', badge: 'রাজারবাগ পুলিশ লাইন্স', tag: 'ঢাকা',
      src: 'images/gallery_rajarbag_gate.jpg', desc: 'রাজারবাগ পুলিশ লাইন্সের প্রধান ফটক', ratio: '1.333',
      headline: 'রাজারবাগ পুলিশ লাইন্স, ঢাকা', overlay: 'মুক্তিযুদ্ধের প্রথম সশস্ত্র প্রতিরোধ ও পুলিশি ঐতিহ্যের প্রাণকেন্দ্র',
      chips: ['মুক্তিযুদ্ধের প্রথম প্রতিরোধ', 'ঢাকা'],
      lead: 'রাজারবাগ পুলিশ লাইন্সের প্রধান ফটক।',
      body: [
        'ব্রিটিশ শাসনামলে উনিশ শতকের শেষভাগে ও বিশ শতকের শুরুতে ঢাকার পুলিশ বাহিনীকে সুসংগঠিত করার লক্ষ্যে রাজারবাগ এলাকায় এই পুলিশ লাইন্স গড়ে তোলা হয়। ইতিহাসবিদদের মতে, ভাওয়ালের রাজাদের বাগানবাড়ি ছিল এই এলাকায়; সেই রাজার বাগান থেকেই কালক্রমে জায়গাটির নাম হয় রাজারবাগ।',
        '১৯৭১ সালের ২৫শে মার্চ কালরাতে পাকিস্তানি হানাদার বাহিনী অপারেশন সার্চলাইট শুরু করলে রাজারবাগ পুলিশ লাইন্সের বাঙালি পুলিশ সদস্যরা থ্রি-নট-থ্রি রাইফেল দিয়েই দেশের প্রথম সশস্ত্র প্রতিরোধ গড়ে তোলেন। অসংখ্য পুলিশ সদস্য সে রাতে শহীদ হন।',
        'ঢাকা মেট্রোপলিটন পুলিশের (DMP) অন্যতম প্রধান প্রশাসনিক কেন্দ্র হিসেবে এখান থেকে রাজধানীর আইনশৃঙ্খলা রক্ষার বড় অংশ পরিচালিত হয়। জরুরি পরিস্থিতি, ভিআইপি নিরাপত্তা, বিশেষ ডিউটি ও রিজার্ভ ফোর্সের প্রধান কেন্দ্র এটি।',
        'পুলিশ সদস্যদের আবাসন, কেন্দ্রীয় পুলিশ হাসপাতাল (CPH), পুলিশ মুক্তিযুদ্ধ জাদুঘর, প্যারেড গ্রাউন্ড ও বিভিন্ন ইন-সার্ভিস প্রশিক্ষণের ব্যবস্থা এখানে রয়েছে। ঢাকার প্রাণকেন্দ্র মতিঝিল ও শান্তিনগরের সংযোগস্থলে বিশাল এলাকাজুড়ে এর অবস্থান।'
      ],
      quote: ''
    },
    {
      id: 'rajarbag_ground', category: 'RAJARBAG', badge: 'রাজারবাগ পুলিশ লাইন্স', tag: 'ঢাকা',
      src: 'images/gallery_rajarbag_ground.jpg', desc: 'রাজারবাগ পুলিশ লাইন্সের প্যারেড মাঠ', ratio: '1.334',
      headline: 'প্যারেড মাঠ', overlay: 'বিশাল সবুজ প্যারেড মাঠ',
      chips: ['প্যারেড মাঠ'],
      lead: 'রাজারবাগ পুলিশ লাইন্সের বিশাল প্যারেড মাঠ।',
      body: ['বিশাল প্যারেড মাঠ, সবুজ গাছপালা আর সারিবদ্ধ ব্যারাক জায়গাটিকে এক গম্ভীর ও ঐতিহ্যবাহী রূপ দিয়েছে।'],
      quote: ''
    },
    {
      id: 'rajarbag_aerial', category: 'RAJARBAG', badge: 'রাজারবাগ পুলিশ লাইন্স', tag: 'ঢাকা',
      src: 'images/gallery_rajarbag_aerial.jpg', desc: 'উপর থেকে প্যারেড গ্রাউন্ড', ratio: '1.333',
      headline: 'উপর থেকে প্যারেড গ্রাউন্ড', overlay: 'আকাশ থেকে দেখা রাজারবাগ পুলিশ লাইন্স',
      chips: ['প্যারেড গ্রাউন্ড'],
      lead: 'উপর থেকে রাজারবাগ পুলিশ লাইন্সের প্যারেড গ্রাউন্ড।',
      body: ['ঢাকার প্রাণকেন্দ্রে বিশাল এলাকাজুড়ে বিস্তৃত রাজারবাগ পুলিশ লাইন্স।'],
      quote: ''
    },
    {
      id: 'rajarbag_monument', category: 'RAJARBAG', badge: 'রাজারবাগ পুলিশ লাইন্স', tag: 'ঢাকা',
      src: 'images/gallery_rajarbag_monument.jpg', desc: 'শহীদ পুলিশ সদস্যদের স্মৃতিস্তম্ভ', ratio: '0.745',
      headline: 'স্মৃতিস্তম্ভ', overlay: 'মুক্তিযুদ্ধে শহীদ পুলিশ সদস্যদের স্মরণে',
      chips: ['স্মৃতিস্তম্ভ', 'মুক্তিযুদ্ধ'],
      lead: 'মুক্তিযুদ্ধে শহীদ পুলিশ সদস্যদের স্মৃতিস্তম্ভ।',
      body: ['ক্যাম্পাসের ভেতরে রয়েছে মুক্তিযুদ্ধে শহীদ পুলিশ সদস্যদের স্মরণে নির্মিত স্মৃতিস্তম্ভ এবং সমৃদ্ধ বাংলাদেশ পুলিশ মুক্তিযুদ্ধ জাদুঘর।'],
      quote: ''
    }

  ];
  const callSvg = '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 3.57.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>';
  const copySvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z"/></svg>';
  const starSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
  const zoomSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14zm1-2h2v2h2v-2h2V8h-2V6H9v2H7v2h2z" transform="translate(-1.5 -1) scale(.92)"/></svg>';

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
  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || 'নম্বর কপি হয়েছে'); }
    catch (e) { toast('কপি করা যায়নি'); }
  }
  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const skip = ['জনাব', 'মোঃ', 'মো', 'মোহাম্মদ', 'মুহাম্মদ'];
    const pick = parts.find((p) => !skip.includes(p)) || parts[0] || '?';
    return pick.charAt(0);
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
    } catch (e) { /* storage unavailable: app keeps working in memory */ }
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
  function renderRecent() {
    const list = readRecent();
    const html = list.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('');
    $('recent-wrap').hidden = list.length === 0;
    $('recent-chips').innerHTML = html;
    $('driver-recent-wrap').hidden = list.length === 0;
    $('driver-recent-chips').innerHTML = html;
    document.querySelectorAll('#recent-chips [data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q');
        $('member-search').value = q; state.memberQuery = q; state.memberShown = 60;
        $('member-search-clear').hidden = !q; renderMembers();
      });
    });
    document.querySelectorAll('#driver-recent-chips [data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q');
        $('driver-search').value = q; state.driverQuery = q;
        $('driver-search-clear').hidden = !q; renderDrivers();
      });
    });
  }
  /* ----- shared card pieces ----- */
  function phoneBox(phones) {
    if (!phones || phones.length === 0) {
      return '<div class="phone-box"><div class="phone-box-label">মোবাইল</div><span class="no-phone">নম্বর নেই</span></div>';
    }
    const rows = phones.map((p) =>
      `<div class="phone-row"><span class="phone-num">${esc(p)}</span>` +
      `<button type="button" class="mini-chip" data-copy="${esc(p)}">${copySvg}কপি</button>` +
      `<a class="mini-chip call" href="tel:${esc(p)}">${callSvg}কল</a></div>`
    ).join('');
    return `<div class="phone-box"><div class="phone-box-label">মোবাইল</div>${rows}</div>`;
  }
  function bindCopyButtons(root) {
    root.querySelectorAll('[data-copy]').forEach((b) => {
      b.addEventListener('click', () => copyText(b.getAttribute('data-copy'), 'নম্বর কপি হয়েছে'));
    });
  }
  function infoCell(label, value, isBlood) {
    return `<div class="info-cell${isBlood ? ' blood' : ''}"><span class="info-label">${esc(label)}</span><span class="info-value">${esc(value || '—')}</span></div>`;
  }
  function rankBrushLabel(m) {
    // The constable number IS the brush number — always shown combined, e.g. কং/৯৪৫২.
    if (m.brush) return m.rank ? m.rank + '/' + toBnDigits(m.brush) : toBnDigits(m.brush);
    return m.rank || '—';
  }
  function memberCard(m) {
    const pair = rankAccentPair(m.rank);
    const badge = `<span class="rank-badge" style="background:linear-gradient(135deg,${pair[0]},${pair[1]})">${esc(rankBrushLabel(m))}</span>`;
    const batch = m.batchTag ? `ব্যাচ ${esc(m.batchTag)}` : '';
    return `<article class="card">
      <div class="card-top">${badge}<span class="card-brush">${esc(batch)}</span></div>
      <h3 class="card-name">${esc(m.fullName || '(নাম নেই)')}</h3>
      <div class="info-grid">
        ${infoCell('বিপি নম্বর', m.bp ? toBnDigits(m.bp) : '')}
        ${infoCell('রক্তের গ্রুপ', m.blood, Boolean(m.blood))}
        ${infoCell('কোম্পানী', m.comp)}
        ${infoCell('যোগদান', m.joinDate)}
      </div>
      ${phoneBox(m.phones)}
    </article>`;
  }
  function driverCard(dr) {
    const type = dr.type ? `<p class="card-type">${esc(dr.type)}</p>` : '';
    return `<article class="card">
      <div class="card-top"><span class="rank-badge grad-purple">ড্রাইঃ</span><span class="card-brush">কোড ${esc(toBnDigits(dr.code))}</span></div>
      <h3 class="card-name">${esc(dr.name || '(নাম নেই)')}</h3>${type}
      ${phoneBox(dr.phones)}
    </article>`;
  }
  /* ----- home ----- */
  function renderHome() {
    $('welcome-counts').textContent = `সদস্য ${toBnDigits(state.data.members.length)} জন · ড্রাইভার ${toBnDigits(state.data.drivers.length)} জন`;
    setupWelcomeRotation();
  }
  /* ----- welcome card rotation: welcome text <-> news items -----
     Horizontal slide (in from right, out to left), TelegramEaseOut
     cubic-bezier(0.22,1,0.36,1), 320ms, translate3d only. The rotator
     height is fixed to the tallest item while rotating so the card
     never jumps; panes sit on the card's opaque background. */
  const welcomeRot = { key: null, items: [], index: 0, timer: null, animating: false, bound: false };
  function welcomeInterval() {
    return (typeof window !== 'undefined' && window.__welcomeRotateMs > 0) ? window.__welcomeRotateMs : 5000;
  }
  function welcomePanes() {
    const a = $('welcome-pane-a'), b = $('welcome-pane-b');
    if (!a || !b) return null;
    return a.classList.contains('is-active') ? { cur: a, nxt: b } : { cur: b, nxt: a };
  }
  function welcomePaused() {
    if (document.hidden) return true;
    const home = $('view-home');
    if (!home || !home.classList.contains('active')) return true;
    return ['lightbox', 'update-dialog', 'welcome-overlay', 'dev-overlay', 'faq-overlay', 'officer-overlay', 'maintenance-overlay']
      .some((id) => { const el = $(id); return el && !el.hidden; });
  }
  function scheduleWelcome(ms) {
    if (welcomeRot.timer) clearTimeout(welcomeRot.timer);
    welcomeRot.timer = setTimeout(welcomeTick, ms);
  }
  function measureWelcomeHeight(items) {
    const panes = welcomePanes();
    if (!panes) return 0;
    const probe = panes.nxt;
    let max = 0;
    probe.style.visibility = 'hidden';
    items.forEach((t) => { probe.textContent = t; max = Math.max(max, probe.scrollHeight || 0); });
    probe.textContent = '';
    return max;
  }
  function slideWelcomeTo(text) {
    const panes = welcomePanes();
    if (!panes) return;
    const { cur, nxt } = panes;
    nxt.textContent = text;
    nxt.setAttribute('aria-hidden', 'false');
    nxt.style.visibility = 'visible';
    const finish = () => {
      if (!welcomeRot.animating && cur.classList.contains('is-next')) return;
      welcomeRot.animating = false;
      cur.classList.remove('is-active'); cur.classList.add('is-next');
      cur.setAttribute('aria-hidden', 'true'); cur.style.visibility = 'hidden'; cur.style.transform = '';
      nxt.classList.remove('is-next'); nxt.classList.add('is-active'); nxt.style.transform = '';
    };
    const reduced = typeof window !== 'undefined' && window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof cur.animate !== 'function') { welcomeRot.animating = true; finish(); return; }
    welcomeRot.animating = true;
    const opts = { duration: 320, easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'forwards' };
    nxt.animate([{ transform: 'translate3d(100%,0,0)' }, { transform: 'translate3d(0,0,0)' }], opts);
    const out = cur.animate([{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(-100%,0,0)' }], opts);
    out.onfinish = finish;
    setTimeout(finish, 420);
  }
  function welcomeTick() {
    if (welcomeRot.items.length < 2) return;
    if (welcomePaused()) { scheduleWelcome(800); return; }
    if (!welcomeRot.animating) {
      welcomeRot.index = nextWelcomeIndex(welcomeRot.index, welcomeRot.items.length);
      slideWelcomeTo(welcomeRot.items[welcomeRot.index]);
    }
    scheduleWelcome(welcomeInterval());
  }
  function setupWelcomeRotation() {
    const vp = $('welcome-rotator');
    if (!vp) return;
    const items = buildWelcomeItems(state.control);
    const key = items.join('\u0001');
    if (key === welcomeRot.key) return;
    welcomeRot.key = key; welcomeRot.items = items; welcomeRot.index = 0; welcomeRot.animating = false;
    if (welcomeRot.timer) { clearTimeout(welcomeRot.timer); welcomeRot.timer = null; }
    const a = $('welcome-pane-a'), b = $('welcome-pane-b');
    a.classList.add('is-active'); a.classList.remove('is-next');
    a.setAttribute('aria-hidden', 'false'); a.style.visibility = 'visible'; a.style.transform = '';
    b.classList.add('is-next'); b.classList.remove('is-active');
    b.setAttribute('aria-hidden', 'true'); b.style.visibility = 'hidden'; b.style.transform = ''; b.textContent = '';
    a.textContent = items[0];
    if (items.length > 1) {
      vp.classList.add('rotating');
      const h = measureWelcomeHeight(items);
      if (h > 0) vp.style.height = h + 'px';
      scheduleWelcome(welcomeInterval());
    } else {
      vp.classList.remove('rotating');
      vp.style.height = '';
    }
    if (!welcomeRot.bound) {
      welcomeRot.bound = true;
      document.addEventListener('visibilitychange', () => {
        if (welcomeRot.items.length < 2) return;
        if (document.hidden) { if (welcomeRot.timer) { clearTimeout(welcomeRot.timer); welcomeRot.timer = null; } }
        else scheduleWelcome(welcomeInterval());
      });
      let resizeT = null;
      window.addEventListener('resize', () => {
        if (welcomeRot.items.length < 2) return;
        clearTimeout(resizeT);
        resizeT = setTimeout(() => {
          const h = measureWelcomeHeight(welcomeRot.items);
          if (h > 0) vp.style.height = h + 'px';
        }, 200);
      });
    }
  }
  /* ----- search (members) ----- */
  function renderFilters() {
    $('member-filters').innerHTML = MEMBER_FILTERS.map((f) =>
      `<button type="button" class="filter-chip${state.memberFilter === f.key ? ' active' : ''}" data-filter="${f.key}">${esc(f.label)}</button>`
    ).join('');
    $('member-filters').querySelectorAll('[data-filter]').forEach((el) => {
      el.addEventListener('click', () => {
        state.memberFilter = el.getAttribute('data-filter'); state.memberShown = 60;
        renderFilters(); renderMembers();
      });
    });
  }
  function renderMembers() {
    const searched = searchMembers(state.data.members, state.memberQuery);
    const results = filterMembersByRank(searched, state.memberFilter);
    const shown = results.slice(0, state.memberShown);
    $('member-list').innerHTML = shown.map(memberCard).join('');
    bindCopyButtons($('member-list'));
    $('member-count').textContent = `${toBnDigits(results.length)} জন পাওয়া গেছে`;
    const more = $('member-more');
    more.hidden = results.length <= state.memberShown;
    if (!more.hidden) more.textContent = `আরও দেখান (${toBnDigits(results.length - state.memberShown)})`;
    $('member-empty').hidden = results.length !== 0;
  }
  /* ----- drivers ----- */
  function renderDrivers() {
    const q = state.driverQuery.trim().toLowerCase();
    const qd = digitsOnly(q);
    const list = state.data.drivers.filter((dr) => {
      if (!q) return true;
      return dr.name.toLowerCase().includes(q) || dr.type.toLowerCase().includes(q) ||
        (qd && (digitsOnly(dr.code).includes(qd) || dr.phones.some((p) => digitsOnly(p).includes(qd))));
    });
    $('driver-list').innerHTML = list.map(driverCard).join('');
    bindCopyButtons($('driver-list'));
    $('driver-count').textContent = `${toBnDigits(list.length)} জন পাওয়া গেছে`;
    $('driver-empty').hidden = list.length !== 0;
  }
  /* ----- officers ----- */
  function renderOfficers() {
    const q = state.officerQuery.trim().toLowerCase();
    const qd = digitsOnly(q);
    const list = state.data.officers.filter((o) => {
      if (!q) return true;
      return o.name.toLowerCase().includes(q) || o.designationAndPosting.toLowerCase().includes(q) ||
        o.bcsBatch.includes(q) || (qd && normalizeDigits(o.bcsBatch).includes(qd));
    });
    $('officer-list').innerHTML = list.map((o) =>
      `<button type="button" class="card officer-card" data-officer="${esc(o.id)}">
        <span class="officer-serial">${esc(toBnDigits(o.serial))}</span>
        <span class="officer-main">
          <span class="officer-name">${esc(o.name)}</span><br>
          ${o.bcsBatch ? `<span class="officer-badge">বিসিএস ${esc(o.bcsBatch)} তম</span>` : ''}
          <span class="officer-post">${esc(o.designationAndPosting)}</span>
          <span class="officer-details-link">বিস্তারিত দেখুন</span>
        </span>
      </button>`
    ).join('');
    $('officer-list').querySelectorAll('[data-officer]').forEach((el) => {
      el.addEventListener('click', () => openOfficer(el.getAttribute('data-officer')));
    });
    $('officer-count').textContent = `${toBnDigits(list.length)} জন অফিসার`;
    $('officer-empty').hidden = list.length !== 0;
  }
  function openOfficer(id) {
    const o = state.data.officers.find((x) => x.id === id);
    if (!o) return;
    $('officer-modal-serial').textContent = toBnDigits(o.serial);
    $('officer-modal-kicker').textContent = `অফিসার #${toBnDigits(o.serial)}${o.bcsBatch ? ' · বিসিএস ' + o.bcsBatch : ''}`;
    $('officer-modal-name').textContent = o.name;
    $('officer-modal-name2').textContent = o.name;
    $('officer-modal-batch').textContent = o.bcsBatch ? `${o.bcsBatch} তম বিসিএস` : '—';
    $('officer-modal-post').textContent = o.designationAndPosting || '—';
    openDialog('officer-overlay');
  }
  /* ----- gallery ----- */
  function openLightbox(i) {
    const g = GALLERY[i]; if (!g) return;
    state.lightboxIndex = i;
    $('lightbox-img').src = g.src; $('lightbox-img').alt = g.desc; $('lightbox-cap').textContent = g.headline;
    openDialog('lightbox');
  }
  function closeLightbox() { closeDialog('lightbox'); }
  function stepLightbox(dir) {
    const cur = GALLERY[state.lightboxIndex]; if (!cur) return;
    const sameCat = GALLERY.map((g, i) => i).filter((i) => (GALLERY[i].category || 'গ্যালারি') === (cur.category || 'গ্যালারি'));
    const pos = sameCat.indexOf(state.lightboxIndex);
    const next = sameCat[((pos + dir) % sameCat.length + sameCat.length) % sameCat.length];
    state.lightboxIndex = next;
    const g = GALLERY[next];
    const img = $('lightbox-img');
    img.src = g.src; img.alt = g.desc; $('lightbox-cap').textContent = g.headline;
    img.classList.remove('lb-in-next', 'lb-in-prev');
    void img.offsetWidth;
    img.classList.add(dir > 0 ? 'lb-in-next' : 'lb-in-prev');
  }
  function galleryCategories() {
    const cats = [];
    for (const g of GALLERY) { const c = g.category || 'গ্যালারি'; if (!cats.includes(c)) cats.push(c); }
    return cats;
  }
  function renderGallery() {
    const card = (g, i) =>
      `<article class="magazine-card" data-gallery-id="${esc(g.id)}">
        <div class="mag-top"><span class="mag-badge">${esc(g.badge)}</span><span class="mag-tag">${esc(g.tag)}</span></div>
        <div class="mag-photo">
          <img src="${g.src}" alt="${esc(g.desc)}" loading="lazy" style="aspect-ratio:${g.ratio}">
          <div class="mag-photo-overlay"><h3 class="mag-headline">${esc(g.headline)}</h3><p class="mag-overlay-sub">${esc(g.overlay)}</p></div>
        </div>
        <div class="mag-chips">${g.chips.map((c) => `<span class="mag-chip">${esc(c)}</span>`).join('')}</div>
        <p class="mag-lead">${esc(g.lead)}</p>
        <div class="mag-body">${g.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        ${g.quote ? `<div class="mag-quote">${esc(g.quote)}</div>` : ''}
        <button type="button" class="mag-zoom-btn" data-gal="${i}">${zoomSvg}বড় করে দেখুন</button>
      </article>`;
    const open = state.gallery.openCategory;
    if (open && galleryCategories().includes(open)) {
      $('gallery-list').innerHTML =
        `<button type="button" class="em-back-chip" data-gal-back="1">← সব বিভাগ</button>` +
        `<h3 class="gallery-cat-title">${esc(open)}</h3>` +
        GALLERY.map((g, i) => ((g.category || 'গ্যালারি') === open ? card(g, i) : '')).join('');
    } else {
      state.gallery.openCategory = null;
      const CAT_SUB = { "DMP": "ঢাকা মেট্রোপলিটন পুলিশ, ঢাকা", "POM EAST": "ঢাকা মেট্রোপলিটন পুলিশ", "PHQ": "পুলিশ হেডকোয়ার্টার্স, ঢাকা", "SRB": "স্পেশাল রেসপন্স ব্যাটালিয়ন", "CID": "অপরাধ তদন্ত বিভাগ, বাংলাদেশ পুলিশ", "SB": "স্পেশাল ব্রাঞ্চ, বাংলাদেশ পুলিশ", "APBn": "আর্মড পুলিশ ব্যাটালিয়ন, বাংলাদেশ পুলিশ", "PBI": "পুলিশ ব্যুরো অব ইনভেস্টিগেশন", "ATU": "অ্যান্টি টেররিজম ইউনিট (সন্ত্রাসবিরোধী ইউনিট)", "Tourist Police": "ট্যুরিস্ট পুলিশ", "Highway Police": "হাইওয়ে পুলিশ — বাংলাদেশ পুলিশ", "River Police": "নৌ পুলিশ — বাংলাদেশ পুলিশ", "Railway Police": "রেলওয়ে পুলিশ — বাংলাদেশ পুলিশ", "BPA": "বাংলাদেশ পুলিশ একাডেমি, সারদা", "RAJARBAG": "রাজারবাগ পুলিশ লাইন্স, ঢাকা" };
      $('gallery-list').innerHTML = '<div class="gal-cat-list">' + galleryCategories().map((cat) => {
        const items = GALLERY.filter((g) => (g.category || 'গ্যালারি') === cat);
        const cover = items[0];
        return `<button type="button" class="gal-cat-card" data-gal-cat="${esc(cat)}">
          <img src="${cover.src}" alt="${esc(cover.desc)}" loading="lazy">
          <span class="gal-cat-shade"></span>
          <span class="gal-cat-text"><span class="gal-cat-name">${esc(cat)}</span>${CAT_SUB[cat] ? `<span class="gal-cat-sub">${esc(CAT_SUB[cat])}</span>` : ''}</span>
        </button>`;
      }).join('') + '</div>';
    }
    $('gallery-list').querySelectorAll('[data-gal]').forEach((el) => {
      el.addEventListener('click', () => openLightbox(Number(el.getAttribute('data-gal'))));
    });
    $('gallery-list').querySelectorAll('[data-gal-cat]').forEach((el) => {
      el.addEventListener('click', () => { state.gallery.openCategory = el.getAttribute('data-gal-cat'); location.hash = '/gallery/category'; });
    });
    $('gallery-list').querySelectorAll('[data-gal-back]').forEach((el) => {
      el.addEventListener('click', () => history.back());
    });
  }
  /* ----- dialer ----- */
  function dialerMatches(d) {
    if (!d) return [];
    const out = [];
    for (const m of state.data.members) {
      if (!memberMatchesDialer(m, d)) continue;
      let score = 10;
      if (digitsOnly(m.brush) === d) score = 100;
      else if (digitsOnly(m.brush).startsWith(d)) score = 80;
      else if (m.phones.some((p) => digitsOnly(p) === d)) score = 90;
      else if (m.phones.some((p) => digitsOnly(p).startsWith(d))) score = 70;
      out.push({ kind: 'member', member: m, score });
    }
    for (const dr of state.data.drivers) {
      const code = digitsOnly(dr.code);
      const hit = code.includes(d) || (d.length >= 3 && dr.phones.some((p) => digitsOnly(p).includes(d)));
      if (!hit) continue;
      let score = 10;
      if (code === d) score = 100;
      else if (code.startsWith(d)) score = 80;
      else if (dr.phones.some((p) => digitsOnly(p) === d)) score = 90;
      out.push({ kind: 'driver', driver: dr, score });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }
  function matchHeroCard(match, digits) {
    if (match.kind === 'member') {
      const m = match.member;
      const pair = rankAccentPair(m.rank);
      const sub = [rankBrushLabel(m), m.blood ? 'রক্ত: ' + m.blood : '', m.comp].filter(Boolean).join(' · ');
      const callRow = m.phones.length
        ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(m.phones[0])}">${callSvg}কল করুন · ${esc(m.phones[0])}</a><button type="button" class="match-copy-btn" data-copy="${esc(m.phones[0])}">${copySvg}নম্বর কপি করুন</button></div>`
        : '<p class="no-phone-note">এই সদস্যের কোনো মোবাইল নম্বর সংরক্ষিত নেই</p>';
      return `<article class="card match-hero">
        <span class="match-badge">${starSvg}মিলেছে</span>
        <h3 class="card-name">${esc(m.fullName || '(নাম নেই)')}</h3>
        <p class="match-sub">${esc(sub)}</p>
        ${phoneBox(m.phones)}${callRow}
      </article>`;
    }
    const dr = match.driver;
    const callRow = dr.phones.length
      ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(dr.phones[0])}">${callSvg}কল করুন · ${esc(dr.phones[0])}</a><button type="button" class="match-copy-btn" data-copy="${esc(dr.phones[0])}">${copySvg}নম্বর কপি করুন</button></div>`
      : '<p class="no-phone-note">এই ড্রাইভারের কোনো মোবাইল নম্বর সংরক্ষিত নেই</p>';
    return `<article class="card match-hero">
      <span class="match-badge">${starSvg}মিলেছে</span>
      <h3 class="card-name">${esc(dr.name || '(নাম নেই)')}</h3>
      <p class="match-sub">ড্রাইভার · গাড়ির নম্বর ${esc(toBnDigits(dr.code))}${dr.type ? ' · ' + esc(dr.type) : ''}</p>
      ${phoneBox(dr.phones)}${callRow}
    </article>`;
  }
  function compactRow(match) {
    if (match.kind === 'member') {
      const m = match.member;
      const pair = rankAccentPair(m.rank);
      const sub = [rankBrushLabel(m), m.comp].filter(Boolean).join(' · ');
      const call = m.phones.length ? `<a class="call-circle" href="tel:${esc(m.phones[0])}" aria-label="কল করুন">${callSvg}</a>` : '';
      return `<div class="compact-row"><span class="avatar-squircle" style="background:linear-gradient(135deg,${pair[0]},${pair[1]})">${esc(initials(m.fullName))}</span><span class="compact-main"><span class="compact-name">${esc(m.fullName || '(নাম নেই)')}</span><span class="compact-sub">${esc(sub)}</span></span>${call}</div>`;
    }
    const dr = match.driver;
    const call = dr.phones.length ? `<a class="call-circle" href="tel:${esc(dr.phones[0])}" aria-label="কল করুন">${callSvg}</a>` : '';
    return `<div class="compact-row"><span class="avatar-squircle grad-purple">${esc(initials(dr.name))}</span><span class="compact-main"><span class="compact-name">${esc(dr.name || '(নাম নেই)')}</span><span class="compact-sub">ড্রাইঃ · গাড়ি ${esc(toBnDigits(dr.code))}</span></span>${call}</div>`;
  }
  function renderDialer() {
    const d = state.dialerDigits;
    const disp = $('dialer-digits');
    disp.textContent = d || 'ব্রাশ, গাড়ির বা মোবাইল নম্বর চাপুন';
    disp.classList.toggle('placeholder', !d);
    $('dialer-clear').hidden = !d;
    const callBtn = $('dialer-call');
    if (d) {
      callBtn.classList.remove('disabled'); callBtn.removeAttribute('aria-disabled');
      callBtn.href = 'tel:' + d;
      $('dialer-call-label').textContent = `কল করুন (${d})`;
    } else {
      callBtn.classList.add('disabled'); callBtn.setAttribute('aria-disabled', 'true');
      callBtn.href = '#'; $('dialer-call-label').textContent = 'কল করুন';
    }
    const box = $('dialer-results');
    if (!d) {
      box.innerHTML = `<article class="card idle-card"><h3>স্মার্ট ব্রাশ ও গাড়ি ডায়ালার</h3><p>নিচের ডায়ালপ্যাডে ব্রাশ নম্বর, গাড়ির নম্বর (কোড) বা মোবাইল নম্বর চাপলে সদস্য বা ড্রাইভারের নাম ও নম্বর দেখাবে এবং এক ট্যাপে কল করা যাবে।</p></article>`;
      box.scrollTop = 0;
      return;
    }
    const matches = dialerMatches(d);
    if (matches.length === 0) {
      box.innerHTML = `<article class="card raw-card"><span class="match-badge" style="background:linear-gradient(135deg,var(--amber),var(--orange))">মিল পাওয়া যায়নি</span><p class="match-sub" style="margin-top:10px">এই নম্বরে কোনো সদস্য বা গাড়ি পাওয়া যায়নি</p><p class="raw-digits">${esc(d)}</p><div class="match-call-row"><a class="match-call-btn" href="tel:${esc(d)}">${callSvg}কল করুন · ${esc(d)}</a><button type="button" class="match-copy-btn" data-copy="${esc(d)}">${copySvg}নম্বর কপি করুন</button></div></article>`;
      box.scrollTop = 0;
      bindCopyButtons(box);
      return;
    }
    const [top, ...rest] = matches;
    let html = matchHeroCard(top, d);
    if (rest.length) {
      html += `<p class="other-matches-head">অন্যান্য মিল (${toBnDigits(rest.length)})</p><div class="card-list">${rest.slice(0, 24).map(compactRow).join('')}</div>`;
    }
    box.innerHTML = html;
    box.scrollTop = 0;
    bindCopyButtons(box);
  }
  /* ----- standby ----- */
  function standbyHeaderText() {
    const label = state.standbyShift === 'night' ? 'Night Standby' : 'Day Standby';
    return label + ' ' + String(state.standbyNumber).padStart(2, '0');
  }
  function renderStandby() {
    const input = $('standby-input').value;
    const codes = extractBrushCodes(input);
    $('standby-generate').textContent = `Generate (${toBnDigits(codes.length)})`;
    $('standby-number').textContent = toBnDigits(state.standbyNumber);
    document.querySelectorAll('.shift-chip').forEach((c) => c.classList.toggle('active', c.getAttribute('data-shift') === state.standbyShift));
    const box = $('standby-results');
    if (state.standbyResults == null) { box.innerHTML = ''; return; }
    if (state.standbyResults.length === 0) {
      box.innerHTML = '<div class="empty-card standby-empty"><p>কোনো নম্বর পাওয়া যায়নি</p></div>';
      return;
    }
    const pairs = [['#38BDF8', '#3B6EFF'], ['#FFA93B', '#FF6B4A'], ['#33D185', '#11A886'], ['#5D6BFF', '#8B6BFF']];
    const rows = state.standbyResults.map((r, i) => {
      const pair = pairs[i % pairs.length];
      const missing = !r.member;
      const addBtn = missing ? `<button type="button" class="add-missing-btn" data-missing="${esc(r.brushDigits)}">যোগ করুন</button>` : '';
      return `<div class="standby-row${missing ? ' missing' : ''}"><span class="standby-serial" style="background:linear-gradient(135deg,${pair[0]},${pair[1]})">${esc(toBnDigits(r.orderOneBased))}</span><span class="standby-line">${esc(r.formattedLineWithoutNumber)}</span>${addBtn}</div>`;
    }).join('');
    box.innerHTML = `<div class="standby-header-card"><div class="standby-header-text"><h3>${esc(standbyHeaderText())}</h3><p>${toBnDigits(state.standbyResults.length)} জন</p></div><button type="button" class="copy-all-btn" id="standby-copy-all">${copySvg}কপি করুন · ${esc(standbyHeaderText())} (${toBnDigits(state.standbyResults.length)})</button></div>${rows}`;
    $('standby-copy-all').addEventListener('click', () => {
      const text = standbyHeaderText() + '\n' + state.standbyResults.map((r) => r.fullCopyLine).join('\n');
      copyText(text, 'পুরো লিস্ট কপি হয়েছে');
    });
    box.querySelectorAll('[data-missing]').forEach((b) => {
      b.addEventListener('click', () => {
        const brush = b.getAttribute('data-missing');
        $('member-search').value = brush; state.memberQuery = brush; state.memberShown = 60;
        $('member-search-clear').hidden = false;
        location.hash = '/search';
        renderMembers();
        toast('ওয়েবে নতুন সদস্য যোগ করা যায় না — অ্যাডমিন Sheet থেকে আপডেট করুন');
      });
    });
  }
  /* ----- manage / counts ----- */
  function renderCounts() {
    $('data-counts').textContent = `সদস্য ${toBnDigits(state.data.members.length)} জন · ড্রাইভার ${toBnDigits(state.data.drivers.length)} জন · সিনিয়র অফিসার ${toBnDigits(state.data.officers.length)} জন`;
    $('last-sync').textContent = 'সর্বশেষ সিঙ্ক: ' + (state.lastSyncAt ? fmtTime(state.lastSyncAt) : 'এখনো হয়নি');
    const c = state.control;
    $('sync-version-line').textContent = syncConfigured()
      ? `ডাটা সংস্করণ: ${toBnDigits(c.data_version || 0)}${c.updated_at ? ' · হালনাগাদ: ' + c.updated_at : ''}`
      : 'Sync লিংক বসানো হয়নি — সেভ করা ডাটা চলছে';
    renderHome();
  }
  function renderAll() {
    renderHome(); renderMembers(); renderDialer(); renderDrivers(); renderOfficers(); renderGallery(); renderStandby(); renderCounts(); renderRecent(); renderAbedonList();
  }
  /* ----- abedon (application letters) ----- */
  const ABEDON_GRADS = ['grad-indigo', 'grad-emerald', 'grad-amber', 'grad-purple', 'grad-cyan'];
  const ABEDON_DOC_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>';
  const ABEDON_ARROW = '<svg class="ab-list-arrow" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/></svg>';
  function getApplicationTemplates() {
    const t = state.abedon.templates;
    return Array.isArray(t) && t.length ? t : APPLICATIONS_FALLBACK;
  }
  function currentTemplate() {
    const list = getApplicationTemplates();
    return list.find((t) => t.id === state.abedon.currentId) || list[0] || null;
  }
  function readApplicationsCache() {
    try {
      const raw = localStorage.getItem(APPLICATIONS_CACHE_KEY);
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length) return null;
      const valid = arr.filter((t) => t && t.id && t.title && t.subject && t.body);
      return valid.length ? valid : null;
    } catch (e) { return null; }
  }
  function saveApplicationsCache(list) {
    try { localStorage.setItem(APPLICATIONS_CACHE_KEY, JSON.stringify(list)); } catch (e) {}
  }
  async function syncApplications() {
    if (!SheetConfig.APPLICATIONS_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.APPLICATIONS_CSV_URL)));
      if (!hasHeaders(headers, ['id', 'title', 'subject', 'body'])) return;
      const parsed = mapApplications(objects);
      if (!parsed.length) return;
      state.abedon.templates = parsed;
      saveApplicationsCache(parsed);
      renderAbedonList();
      if (state.view === 'abedon-form' && state.abedon.currentId) refreshAbedonForm(false);
    } catch (e) { /* keep cache/fallback templates */ }
  }
  function renderAbedonList() {
    const box = $('abedon-list'); if (!box) return;
    const list = getApplicationTemplates();
    box.innerHTML = list.map((t, i) => `
      <button type="button" class="ab-list-item" data-abedon="${esc(t.id)}">
        <span class="tile-icon ${ABEDON_GRADS[i % ABEDON_GRADS.length]}">${ABEDON_DOC_ICON}</span>
        <span class="ab-list-text">
          <span class="ab-list-title">${esc(t.title)}</span>
          <span class="ab-list-sub">${esc(APPLICATION_SUBTITLES[t.id] || 'আবেদনপত্র তৈরি করুন')}</span>
        </span>
        ${ABEDON_ARROW}
      </button>`).join('');
    box.querySelectorAll('[data-abedon]').forEach((el) => {
      el.addEventListener('click', () => openApplication(el.getAttribute('data-abedon')));
    });
  }
  /* ----- emergency numbers ----- */
  function getEmergencyList() {
    const l = state.emergency.list;
    return Array.isArray(l) && l.length ? l : EMERGENCY_FALLBACK;
  }
  function readEmergencyCache() {
    try {
      const raw = localStorage.getItem(EMERGENCY_CACHE_KEY);
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length) return null;
      const valid = arr.filter((e) => e && e.id && e.title && digitsOnly(e.number).length >= 3);
      return valid.length ? valid : null;
    } catch (e) { return null; }
  }
  function saveEmergencyCache(list) {
    try { localStorage.setItem(EMERGENCY_CACHE_KEY, JSON.stringify(list)); } catch (e) {}
  }
  const TEXTS_KEY = 'pomeast_texts_v1';
  function loadTextsCache() {
    try { const c = JSON.parse(localStorage.getItem(TEXTS_KEY) || 'null'); return c && typeof c === 'object' ? c : {}; }
    catch (e) { return {}; }
  }
  state.texts = loadTextsCache();
  function t(key) { return resolveText(state.texts, key); }
  function applyTexts() {
    document.querySelectorAll('[data-text-key]').forEach((el) => { el.textContent = t(el.getAttribute('data-text-key')); });
    document.querySelectorAll('[data-text-ph]').forEach((el) => { el.placeholder = t(el.getAttribute('data-text-ph')); });
    const devName = $('dev-name');
    if (devName && devName.firstChild) devName.firstChild.textContent = t('dev_name');
  }
  /* Anonymous install/use counting: a random device id pings the owner's
     Sheet counter once on first open and once a day after. No personal data. */
  function statsDeviceId() {
    try {
      let id = localStorage.getItem('pomeast_device_id');
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('pomeast_device_id', id);
      }
      return id;
    } catch (e) { return ''; }
  }
  function pingStats() {
    if (!SheetConfig.STATS_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const installed = localStorage.getItem('pomeast_stats_install');
      const lastPing = localStorage.getItem('pomeast_stats_day');
      if (installed && lastPing === today) return;
      const event = installed ? 'open' : 'install';
      const url = SheetConfig.STATS_URL + '?d=' + encodeURIComponent(statsDeviceId()) + '&v=web&e=' + event + '&p=web';
      const img = new Image();
      img.src = url;
      localStorage.setItem('pomeast_stats_install', '1');
      localStorage.setItem('pomeast_stats_day', today);
    } catch (e) { /* counting must never break the app */ }
  }
  /* ----- member login gate ----- */
  const SESSION_KEY = 'pomeast_session_v1';
  const LOGIN_PING_DAY_KEY = 'pomeast_login_ping_day';
  function readSession() {
    try {
      const v = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (v && typeof v === 'object' && v.number && v.memberId) return v;
    } catch (e) {}
    return null;
  }
  function saveSession(sess) {
    state.session = sess;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(sess)); } catch (e) {}
  }
  function clearSession() {
    state.session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function loginsBackendReady() {
    return Boolean(LOGINS_URL) && LOGINS_URL !== 'LOGINS_URL_PLACEHOLDER';
  }
  function pingLogin(sess) {
    if (!sess || !loginsBackendReady()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const url = LOGINS_URL + '?a=login&n=' + encodeURIComponent(sess.number) +
        '&d=' + encodeURIComponent(statsDeviceId()) + '&p=web&name=' +
        encodeURIComponent(sess.name || '') + '&brush=' + encodeURIComponent(sess.brush || '');
      const img = new Image();
      img.src = url;
      try { localStorage.setItem(LOGIN_PING_DAY_KEY, new Date().toISOString().slice(0, 10)); } catch (e) {}
    } catch (e) { /* login recording must never break the app */ }
  }
  function pingLoginDaily() {
    if (!state.session) return;
    let last = '';
    try { last = localStorage.getItem(LOGIN_PING_DAY_KEY) || ''; } catch (e) {}
    if (last === new Date().toISOString().slice(0, 10)) return;
    pingLogin(state.session);
  }
  function showLoginError(mobileBad) {
    const err = $('login-error');
    err.textContent = mobileBad ? t('login_error_mobile') : t('login_error');
    err.hidden = false;
    const card = $('login-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }
  function applyLoginGate() {
    $('login-screen').hidden = Boolean(state.session);
    if (!state.session) {
      const err = $('login-error');
      if (err) err.hidden = true;
    }
    renderSessionArea();
  }
  /* Login matching is fully offline: it checks only the on-device
     members cache / bundled fallback and never waits for a network
     fetch. Background sync (started at init) may refresh the cache
     for later attempts, but entry is never blocked on it. */
  async function ensureLocalMembers() {
    if (state.data.members.length) return;
    const cache = readCache();
    if (cache && cache.members && cache.members.length) {
      state.data.members = cache.members;
      return;
    }
    try {
      const fb = await loadFallback();
      if (fb && fb.members && fb.members.length) {
        state.data.members = fb.members;
        if (fb.drivers) state.data.drivers = fb.drivers;
        if (fb.officers) state.data.officers = fb.officers;
      }
    } catch (e) {}
  }
  async function submitLogin(ev) {
    ev.preventDefault();
    const btn = $('login-submit');
    if (btn.disabled) return;
    btn.disabled = true;
    const btnLabel = btn.textContent;
    btn.textContent = 'যাচাই হচ্ছে…';
    try {
      await ensureLocalMembers();
      if (!isValidBdMobile(normalizeMobileInput($('login-mobile').value))) { showLoginError(true); return; }
      const member = findLoginMember(state.data.members, $('login-mobile').value, $('login-brush').value);
      if (!member) { showLoginError(false); return; }
      const sess = {
        number: normalizeMobileInput($('login-mobile').value),
        name: member.fullName || '',
        brush: digitsOnly(member.brush || ''),
        memberId: member.id,
        at: Date.now()
      };
      saveSession(sess);
      $('login-error').hidden = true;
      $('login-brush').value = '';
      applyLoginGate();
      pingLogin(sess);
      toast('স্বাগতম, ' + sess.name);
      let welcomed = '';
      try { welcomed = localStorage.getItem(WELCOME_KEY) || ''; } catch (e) {}
      if (!welcomed) openDialog('welcome-overlay');
    } finally {
      btn.disabled = false;
      btn.textContent = btnLabel;
    }
  }
  function doLogout() {
    clearSession();
    $('login-mobile').value = '';
    $('login-brush').value = '';
    applyLoginGate();
    toast('লগআউট হয়েছে');
  }
  function renderSessionArea() {
    const card = $('session-card');
    if (!card) return;
    const sess = state.session;
    card.hidden = !sess;
    const admin = $('admin-logins');
    if (!sess) { if (admin) admin.hidden = true; return; }
    $('session-info').innerHTML =
      '<span class="session-name">' + esc(sess.name) + '</span>' +
      '<span class="session-sub">কং/' + esc(toBnDigits(sess.brush)) + ' · ' + esc(toBnDigits(sess.number)) + '</span>';
    const isAdmin = isAdminNumber(sess.number);
    admin.hidden = !isAdmin;
    if (isAdmin) loadAdminLogins();
  }
  function fmtLoginTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return d.toLocaleString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return toBnDigits(d.toLocaleString('en-GB')); }
  }
  async function loadAdminLogins() {
    const meta = $('admin-logins-meta');
    const list = $('admin-logins-list');
    if (!meta || !list || !state.session) return;
    if (!loginsBackendReady()) {
      meta.textContent = 'লগইন তালিকার সার্ভার এখনো যুক্ত হয়নি।';
      list.innerHTML = '';
      return;
    }
    meta.textContent = 'তালিকা লোড হচ্ছে…';
    try {
      const url = LOGINS_URL + '?a=list&n=' + encodeURIComponent(state.session.number) + '&k=2310476fe565434da93fd0767dbd972b';
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.rows)) throw new Error('bad list');
      const rows = sortLoginRows(data.rows);
      const totalLogins = rows.reduce((sum, r) => sum + (Number(r.logins) || 0), 0);
      meta.textContent = 'মোট ' + toBnDigits(rows.length) + 'টি লগইন রেকর্ড · মোট লগইন ' + toBnDigits(totalLogins) + ' বার';
      list.innerHTML = rows.length ? rows.map((r) =>
        '<div class="admin-login-row">' +
          '<span class="admin-login-main"><span class="admin-login-name">' + esc(r.name || '—') + '</span>' +
          '<span class="admin-login-sub">কং/' + esc(toBnDigits(r.brush || '—')) + ' · ' + esc(toBnDigits(r.number || '')) + '</span></span>' +
          '<span class="admin-login-meta">' + esc(r.platform || '') + ' · ' + esc(fmtLoginTime(r.last_seen)) + ' · লগইন ' + esc(toBnDigits(r.logins || 0)) + ' বার</span>' +
        '</div>').join('')
        : '<p class="info-muted">এখনো কেউ লগইন করেনি।</p>';
    } catch (e) {
      meta.textContent = 'তালিকা আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।';
      list.innerHTML = '';
    }
  }
  async function syncTexts() {
    if (!SheetConfig.TEXTS_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.TEXTS_CSV_URL)));
      if (!hasHeaders(headers, ['key', 'value'])) return;
      const parsed = mapTexts(objects);
      if (!Object.keys(parsed).length) return;
      state.texts = parsed;
      try { localStorage.setItem(TEXTS_KEY, JSON.stringify(parsed)); } catch (e) {}
      applyTexts();
    } catch (e) { /* keep cache/fallback texts */ }
  }
  async function syncEmergency() {
    if (!SheetConfig.EMERGENCY_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.EMERGENCY_CSV_URL)));
      if (!hasHeaders(headers, ['id', 'title', 'number'])) return;
      const parsed = mapEmergency(objects);
      if (!parsed.length) return;
      state.emergency.list = parsed;
      saveEmergencyCache(parsed);
      if (state.view === 'emergency') renderEmergency();
    } catch (e) { /* keep cache/fallback numbers */ }
  }
  function emergencyNumberLine(e) {
    const label = emergencyLabel(e);
    const note = e.note ? `<span class="em-note">${esc(e.note)}</span>` : '';
    return `<div class="em-numline">
      <span class="em-text">
        ${label ? `<span class="em-title">${esc(label)}</span>` : ''}
        ${note}
        <span class="em-number">${esc(toBnDigits(e.number))}</span>
      </span>
      <span class="em-actions">
        <a class="em-call-btn" href="tel:${esc(e.number)}" aria-label="${esc(e.title)} নম্বরে কল করুন">${callSvg}কল</a>
        <button type="button" class="mini-chip" data-copy="${esc(e.number)}">${copySvg}কপি</button>
      </span>
    </div>`;
  }
  function emergencyUnitCard(u) {
    const featured = u.items.some((e) => digitsOnly(e.number) === '999');
    const wide = featured || u.items.length > 1;
    return `<article class="card em-row em-unit${featured ? ' em-featured' : ''}${wide ? ' em-unit-wide' : ''}">
      <div class="em-unit-head"><span class="em-icon grad-red">${callSvg}</span><span class="em-unit-name">${esc(u.unit)}</span></div>
      ${u.items.map(emergencyNumberLine).join('')}
    </article>`;
  }
  function emergencyUnitButton(u) {
    return `<button type="button" class="card em-unit-btn" data-em-unit="${esc(u.unit)}">
      <span class="em-icon grad-red">${callSvg}</span>
      <span class="em-unit-btn-text">
        <span class="em-unit-name">${esc(u.unit)}</span>
        <span class="em-unit-count">${esc(toBnDigits(u.items.length))}টি নম্বর</span>
      </span>
    </button>`;
  }
  function renderEmergency() {
    const box = $('emergency-list'); if (!box) return;
    const all = getEmergencyList();
    const query = state.emergency.query;
    const open = state.emergency.openUnit;
    if (open && !query) {
      const group = groupEmergency(all).find((g) => g.category === open.category);
      const unit = group && group.units.find((u) => u.unit === open.unit);
      if (unit) {
        $('emergency-count').textContent = `${toBnDigits(unit.items.length)}টি নম্বর`;
        box.innerHTML = `<button type="button" class="em-back-chip" data-em-back="1">← সব ইউনিট</button>` +
          `<h3 class="em-cat-title">${esc(open.category)}</h3>` + emergencyUnitCard(unit);
        $('emergency-empty').hidden = true;
        bindCopyButtons(box);
        return;
      }
      state.emergency.openUnit = null;
    }
    const list = searchEmergency(all, query);
    $('emergency-count').textContent = list.length ? `${toBnDigits(list.length)}টি নম্বর` : '';
    if (query) {
      box.innerHTML = groupEmergency(list).map((g) =>
        `<h3 class="em-cat-title">${esc(g.category)}</h3><div class="em-grid">` + g.units.map(emergencyUnitCard).join('') + '</div>'
      ).join('');
    } else {
      box.innerHTML = groupEmergency(list).map((g) =>
        `<h3 class="em-cat-title">${esc(g.category)}</h3><div class="em-grid">` + g.units.map((u) =>
          u.items.some((e) => digitsOnly(e.number) === '999') ? emergencyUnitCard(u) : emergencyUnitButton(u)
        ).join('') + '</div>'
      ).join('');
    }
    $('emergency-empty').hidden = list.length > 0;
    bindCopyButtons(box);
  }
  function readApplicant() {
    try { const a = JSON.parse(localStorage.getItem(APPLICANT_KEY) || 'null'); return a && typeof a === 'object' ? a : {}; }
    catch (e) { return {}; }
  }
  function saveApplicant(fields) {
    const keep = {};
    ['name', 'rank', 'brush', 'bp', 'company', 'mobile', 'borabor1', 'borabor2', 'borabor3'].forEach((k) => { keep[k] = fields[k] || ''; });
    try { localStorage.setItem(APPLICANT_KEY, JSON.stringify(keep)); } catch (e) {}
  }
  function readAppEdits() {
    try { const a = JSON.parse(localStorage.getItem(APP_EDITS_KEY) || 'null'); return a && typeof a === 'object' ? a : {}; }
    catch (e) { return {}; }
  }
  function saveAppEdit(id, subject, body) {
    const edits = readAppEdits();
    edits[id] = { subject, body };
    try { localStorage.setItem(APP_EDITS_KEY, JSON.stringify(edits)); } catch (e) {}
  }
  function clearAppEdit(id) {
    const edits = readAppEdits();
    delete edits[id];
    try { localStorage.setItem(APP_EDITS_KEY, JSON.stringify(edits)); } catch (e) {}
  }
  function abFieldHtml(f, value) {
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    const mode = f.type === 'number' || f.type === 'tel' ? ' inputmode="numeric"' : '';
    return `<div class="ab-field${f.wide ? ' wide' : ''}"><label for="ab-f-${f.key}">${esc(f.label)}</label><input id="ab-f-${f.key}" class="ab-input" type="${f.type || 'text'}" data-ab-field="${f.key}" value="${esc(value == null ? '' : value)}"${ph}${mode} autocomplete="off"></div>`;
  }
  function buildAbedonForm() {
    const tpl = currentTemplate(); if (!tpl) return;
    const applicant = readApplicant();
    const saved = state.abedon.fieldValues[tpl.id] || {};
    const defaults = defaultApplicationFields(tpl.id, new Date());
    const val = (k, d) => (saved[k] != null ? saved[k] : (applicant[k] != null && applicant[k] !== '' ? applicant[k] : (d == null ? '' : d)));
    const common = [
      { key: 'brush', label: 'ব্রাশ নং', type: 'text' },
      { key: 'name', label: 'আবেদনকারীর নাম', type: 'text' },
      { key: 'rank', label: 'পদবী', type: 'text' },
      { key: 'bp', label: 'বিপি নং', type: 'text' },
      { key: 'company', label: 'কোম্পানি', type: 'text' },
      { key: 'mobile', label: 'মোবাইল নং', type: 'tel' },
      { key: 'date', label: 'তারিখ', type: 'text', placeholder: 'দিন/মাস/বছর' }
    ];
    const commonVals = {
      brush: val('brush', ''), name: val('name', ''), rank: val('rank', 'কং'),
      bp: val('bp', ''), company: val('company', 'সি কোম্পানি'), mobile: val('mobile', ''),
      date: saved.date != null ? saved.date : formatDateDMY(new Date())
    };
    const boraborVals = {
      borabor1: val('borabor1', t('borabor1') || DEFAULT_BORABOR[0]),
      borabor2: val('borabor2', t('borabor2') || DEFAULT_BORABOR[1]),
      borabor3: val('borabor3', t('borabor3') || DEFAULT_BORABOR[2])
    };
    const extraFields = APPLICATION_FIELDS[tpl.id] || [];
    const extraHtml = extraFields.map((f) => abFieldHtml(f, saved[f.key] != null ? saved[f.key] : defaults[f.key])).join('');
    $('abedon-fields').innerHTML = `
      <div class="ab-card">
        <h3 class="ab-card-title">আবেদনকারীর তথ্য</h3>
        <div class="ab-grid">${common.map((f) => abFieldHtml(f, commonVals[f.key])).join('')}</div>
        <p id="abedon-hint" class="ab-hint"></p>
      </div>
      <div class="ab-card">
        <h3 class="ab-card-title">বরাবর</h3>
        <div class="ab-grid">
          ${abFieldHtml({ key: 'borabor1', label: 'লাইন ১', type: 'text', wide: true }, boraborVals.borabor1)}
          ${abFieldHtml({ key: 'borabor2', label: 'লাইন ২', type: 'text', wide: true }, boraborVals.borabor2)}
          ${abFieldHtml({ key: 'borabor3', label: 'লাইন ৩', type: 'text', wide: true }, boraborVals.borabor3)}
        </div>
      </div>
      ${extraFields.length ? `<div class="ab-card"><h3 class="ab-card-title">আবেদনের তথ্য</h3><div class="ab-grid">${extraHtml}</div></div>` : ''}`;
    $('abedon-form-title').textContent = tpl.title;
    state.abedon.lastAutoBrush = '';
    const edit = readAppEdits()[tpl.id];
    if (edit && (edit.subject != null || edit.body != null)) {
      state.abedon.manualEdit = true;
      $('abedon-subject').value = edit.subject || '';
      $('abedon-body').value = edit.body || '';
    } else {
      state.abedon.manualEdit = false;
      regenerateAbedonText();
    }
    updateAbedonResetBtn();
    scheduleLetterRender();
  }
  function collectAbedonFields() {
    const out = {};
    document.querySelectorAll('#abedon-fields [data-ab-field]').forEach((el) => { out[el.getAttribute('data-ab-field')] = el.value; });
    return out;
  }
  function regenerateAbedonText() {
    const tpl = currentTemplate(); if (!tpl) return;
    const values = buildTemplateValues(collectAbedonFields());
    $('abedon-subject').value = substituteTemplate(tpl.subject, values);
    $('abedon-body').value = substituteTemplate(tpl.body, values);
  }
  function refreshAbedonForm(rebuild) {
    if (rebuild) { buildAbedonForm(); return; }
    const tpl = currentTemplate(); if (!tpl) return;
    $('abedon-form-title').textContent = tpl.title;
    if (!state.abedon.manualEdit) regenerateAbedonText();
    scheduleLetterRender();
  }
  function updateAbedonResetBtn() {
    $('abedon-reset').hidden = !state.abedon.manualEdit;
  }
  function openApplication(id) {
    const list = getApplicationTemplates();
    if (!list.some((t) => t.id === id)) return;
    state.abedon.currentId = id;
    buildAbedonForm();
    goto('abedon-form');
  }
  function ensureAbedonForm() {
    if (!state.abedon.currentId) {
      const list = getApplicationTemplates();
      if (list.length) state.abedon.currentId = list[0].id;
    }
    if (!$('abedon-fields').children.length) buildAbedonForm();
    else scheduleLetterRender();
  }
  function onAbedonFieldsInput(e) {
    const fields = collectAbedonFields();
    const tpl = currentTemplate();
    if (tpl) state.abedon.fieldValues[tpl.id] = fields;
    saveApplicant(fields);
    if (e && e.target && e.target.getAttribute && e.target.getAttribute('data-ab-field') === 'brush') {
      const digits = digitsOnly(fields.brush);
      const hint = $('abedon-hint');
      if (digits.length >= 3) {
        const m = findMemberByBrush(state.data.members, digits);
        if (m) {
          if (hint) hint.textContent = 'সদস্য পাওয়া গেছে: ' + m.fullName;
          if (state.abedon.lastAutoBrush !== digits) {
            state.abedon.lastAutoBrush = digits;
            const set = (k, v) => { const el = $('ab-f-' + k); if (el && v) el.value = v; };
            set('name', m.fullName); set('rank', m.rank); set('bp', m.bp);
            set('company', companyDisplay(m.comp)); set('mobile', m.phones && m.phones[0]);
            const filled = collectAbedonFields();
            if (tpl) state.abedon.fieldValues[tpl.id] = filled;
            saveApplicant(filled);
          }
        } else if (hint) hint.textContent = '';
      } else if (hint) hint.textContent = '';
    }
    if (!state.abedon.manualEdit) regenerateAbedonText();
    scheduleLetterRender();
  }
  function onAbedonTextInput() {
    const tpl = currentTemplate(); if (!tpl) return;
    state.abedon.manualEdit = true;
    saveAppEdit(tpl.id, $('abedon-subject').value, $('abedon-body').value);
    updateAbedonResetBtn();
    scheduleLetterRender();
  }
  let letterRenderTimer = 0;
  function scheduleLetterRender() {
    clearTimeout(letterRenderTimer);
    letterRenderTimer = setTimeout(renderLetterPreview, 120);
  }
  function currentLetterModel() {
    const tpl = currentTemplate(); if (!tpl) return null;
    return buildLetterModel(tpl, collectAbedonFields(), {
      subject: $('abedon-subject').value,
      body: $('abedon-body').value
    });
  }
  function renderLetterPreview() {
    const canvas = $('abedon-canvas'); if (!canvas) return;
    const model = currentLetterModel(); if (!model) return;
    const draw = () => {
      let ctx = null;
      try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
      if (!ctx) return; /* jsdom / no canvas: structure stays, drawing skipped */
      drawLetterPage(ctx, model, canvas.width, canvas.height);
    };
    if (state.abedon.fontsReady) { draw(); return; }
    if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
      let done = false;
      const finish = () => { if (done) return; done = true; state.abedon.fontsReady = true; draw(); };
      Promise.all([
        document.fonts.load('400 34px "Noto Sans Bengali"'),
        document.fonts.load('700 34px "Noto Sans Bengali"')
      ]).then(finish).catch(finish);
      if (document.fonts.ready && typeof document.fonts.ready.then === 'function') document.fonts.ready.then(finish).catch(() => {});
      setTimeout(finish, 1500);
    } else {
      state.abedon.fontsReady = true;
      draw();
    }
  }
  /* A4 canvas renderer (~200dpi). One renderer for preview + JPG/PDF/print. */
  function letterFont(px, bold) { return (bold ? '700 ' : '400 ') + px + 'px "Noto Sans Bengali", sans-serif'; }
  function wrapTextLines(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    const pushWord = (w) => {
      if (ctx.measureText(w).width <= maxW) { cur = w; return; }
      let chunk = '';
      for (const ch of w) {
        if (ctx.measureText(chunk + ch).width > maxW && chunk) { lines.push(chunk); chunk = ch; }
        else chunk += ch;
      }
      cur = chunk;
    };
    for (const w of words) {
      if (!cur) { pushWord(w); continue; }
      const test = cur + ' ' + w;
      if (ctx.measureText(test).width <= maxW) cur = test;
      else { lines.push(cur); cur = ''; pushWord(w); }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  function drawWrapped(ctx, text, x, y, w, lineH, opts) {
    const o = opts || {};
    const lines = wrapTextLines(ctx, text, w);
    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      const isLast = idx === lines.length - 1;
      const words = line.split(' ').filter(Boolean);
      if (o.justify && !isLast && words.length > 1) {
        const lineW = ctx.measureText(line).width;
        const extra = (w - lineW) / (words.length - 1);
        let cx = x;
        words.forEach((word, wi) => {
          ctx.fillText(word, cx, y);
          cx += ctx.measureText(word).width + ctx.measureText(' ').width + extra;
          if (wi === words.length - 1) return;
        });
      } else {
        ctx.fillText(line, x, y);
      }
      y += lineH;
    });
    return y;
  }
  function drawLabeled(ctx, label, text, x, y, w, lineH, fontPx) {
    ctx.font = letterFont(fontPx, true);
    const labelW = ctx.measureText(label).width;
    ctx.fillText(label, x, y);
    ctx.font = letterFont(fontPx, false);
    const firstW = Math.max(60, w - labelW);
    const firstLines = wrapTextLines(ctx, text, firstW);
    ctx.fillText(firstLines[0] || '', x + labelW, y);
    y += lineH;
    const rest = firstLines.slice(1);
    rest.forEach((line) => { ctx.fillText(line, x, y); y += lineH; });
    return y;
  }
  function drawLetterAt(ctx, model, W, H, fontPx) {
    const mm = W / 210;
    const L = Math.round(25 * mm), R = Math.round(20 * mm), T = Math.round(20 * mm);
    const contentW = W - L - R;
    const lineH = fontPx * 1.9;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111111';
    ctx.textBaseline = 'alphabetic';
    let y = T + fontPx;
    ctx.font = letterFont(fontPx, false);
    ctx.textAlign = 'right';
    ctx.fillText(model.dateLine, L + contentW, y);
    y += lineH * 1.3;
    ctx.textAlign = 'left';
    ctx.font = letterFont(fontPx, true);
    ctx.fillText('বরাবর', L, y);
    y += lineH;
    ctx.font = letterFont(fontPx, false);
    model.boraborLines.forEach((line) => { y = drawWrapped(ctx, line, L, y, contentW, lineH, {}); });
    y += lineH * 0.5;
    ctx.font = letterFont(fontPx, true);
    const subjLabel = 'বিষয়: ';
    const subjLabelW = ctx.measureText(subjLabel).width;
    ctx.fillText(subjLabel, L, y);
    const subjLines = wrapTextLines(ctx, model.subject, Math.max(60, contentW - subjLabelW));
    ctx.fillText(subjLines[0] || '', L + subjLabelW, y);
    y += lineH;
    subjLines.slice(1).forEach((line) => { ctx.fillText(line, L, y); y += lineH; });
    y += lineH * 0.6;
    ctx.font = letterFont(fontPx, false);
    model.paragraphs.forEach((p, i) => {
      y = drawWrapped(ctx, p, L, y, contentW, lineH, { justify: true });
      if (i < model.paragraphs.length - 1) y += lineH * 0.55;
    });
    y += lineH * 1.1;
    const sigLines = model.signatureLines || [];
    ctx.font = letterFont(fontPx, false);
    let blockW = contentW * 0.42;
    sigLines.concat([model.signerName || '', 'বিনীত নিবেদক,']).forEach((s) => {
      blockW = Math.max(blockW, ctx.measureText(s).width);
    });
    blockW = Math.min(blockW, contentW);
    const bx = L + contentW - blockW;
    ctx.fillText('বিনীত নিবেদক,', bx, y);
    y += lineH * 1.6;
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = Math.max(1, fontPx * 0.03);
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + blockW * 0.75, y);
    ctx.stroke();
    y += fontPx * 1.15;
    ctx.font = letterFont(fontPx, true);
    ctx.fillText(model.signerName || '', bx, y);
    y += lineH;
    ctx.font = letterFont(fontPx, false);
    sigLines.forEach((line) => { y = drawWrapped(ctx, line, bx, y, blockW, lineH, {}); });
    if (model.attachments && model.attachments.length) {
      y += lineH * 0.8;
      ctx.font = letterFont(fontPx, true);
      ctx.fillText('সংযুক্তি:', L, y);
      y += lineH;
      ctx.font = letterFont(fontPx, false);
      model.attachments.forEach((item, i) => {
        const label = toBnDigits(String(i + 1)) + '. ';
        const labelW = ctx.measureText(label).width;
        ctx.fillText(label, L, y);
        const lines = wrapTextLines(ctx, item, contentW - labelW);
        ctx.fillText(lines[0] || '', L + labelW, y);
        y += lineH;
        lines.slice(1).forEach((line) => { ctx.fillText(line, L + labelW, y); y += lineH; });
      });
    }
    if (model.extraLines && model.extraLines.length) {
      y += lineH * 0.8;
      model.extraLines.forEach((line) => {
        const colon = line.indexOf(':');
        if (colon > 0) y = drawLabeled(ctx, line.slice(0, colon + 1) + ' ', line.slice(colon + 1).trim(), L, y, contentW, lineH, fontPx);
        else { ctx.font = letterFont(fontPx, false); y = drawWrapped(ctx, line, L, y, contentW, lineH, {}); }
      });
    }
    return y;
  }
  function drawLetterPage(ctx, model, W, H) {
    let fontPx = 34;
    for (let attempt = 0; attempt < 4; attempt++) {
      const endY = drawLetterAt(ctx, model, W, H, fontPx);
      if (endY <= H - Math.round(20 * (W / 210)) || fontPx <= 25) return;
      fontPx = Math.max(25, Math.round(fontPx * 0.92));
    }
  }
  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function abedonCanvasBlob(cb) {
    const canvas = $('abedon-canvas');
    if (!canvas || typeof canvas.toBlob !== 'function') { toast('ছবি তৈরি করা যায়নি'); return; }
    renderLetterPreview();
    canvas.toBlob((blob) => {
      if (!blob) { toast('ছবি তৈরি করা যায়নি'); return; }
      cb(blob, canvas);
    }, 'image/jpeg', 0.92);
  }
  const ABEDON_REQUIRED = {
    'ration-uttolon': ['arrearsMonth'],
    'strir-ration': ['wifeName', 'marriageDate']
  };
  function abedonRequiredMissing() {
    // Returns the first empty required field label, or '' when all filled / body hand-edited.
    const tpl = currentTemplate(); if (!tpl) return '';
    if (state.abedon.manualEdit) return '';
    const required = ABEDON_REQUIRED[tpl.id] || [];
    const fields = collectAbedonFields();
    const defs = APPLICATION_FIELDS[tpl.id] || [];
    for (const key of required) {
      if (!String(fields[key] || '').trim()) {
        const def = defs.find((f) => f.key === key);
        return { key, label: def ? def.label : key };
      }
    }
    return '';
  }
  function abedonGuard() {
    const missing = abedonRequiredMissing();
    if (!missing) return true;
    toast('আগে "' + missing.label + '" ঘরটি পূরণ করুন');
    const el = $('ab-f-' + missing.key);
    if (el) { try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} try { el.focus(); } catch (e) {} }
    return false;
  }
  function downloadAbedonJpg() {
    const tpl = currentTemplate(); if (!tpl) return;
    if (!abedonGuard()) return;
    const brush = collectAbedonFields().brush;
    abedonCanvasBlob((blob) => saveBlob(blob, applicationFileName(tpl.id, brush, 'jpg')));
  }
  async function downloadAbedonPdf() {
    const tpl = currentTemplate(); if (!tpl) return;
    if (!abedonGuard()) return;
    const brush = collectAbedonFields().brush;
    abedonCanvasBlob(async (blob, canvas) => {
      try {
        const buf = await blob.arrayBuffer();
        const pdf = buildPdfFromJpeg(new Uint8Array(buf), canvas.width, canvas.height);
        saveBlob(new Blob([pdf], { type: 'application/pdf' }), applicationFileName(tpl.id, brush, 'pdf'));
      } catch (e) { toast('PDF তৈরি করা যায়নি'); }
    });
  }
  function printAbedon() {
    if (!abedonGuard()) return;
    const canvas = $('abedon-canvas');
    if (!canvas || typeof canvas.toDataURL !== 'function') { toast('প্রিন্ট করা যায়নি'); return; }
    renderLetterPreview();
    try {
      $('abedon-print-img').src = canvas.toDataURL('image/jpeg', 0.92);
    } catch (e) { toast('প্রিন্ট করা যায়নি'); return; }
    setTimeout(() => window.print(), 60);
  }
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
    $('manage-notice').hidden = notice === '';
    if (notice !== '') $('manage-notice-text').textContent = notice;
    const forcedUpdate = c.min_version > WEB_VERSION;
    const softUpdate = (c.latest_version || 0) > WEB_VERSION;
    const needsUpdate = forcedUpdate || softUpdate;
    const updateMsg = c.update_text || 'নতুন সংস্করণ এসেছে। আপডেট করুন।';
    $('update-banner').hidden = !needsUpdate;
    $('manage-update').hidden = !needsUpdate;
    if (needsUpdate) {
      $('update-banner-text').textContent = updateMsg;
      $('manage-update-text').textContent = updateMsg;
      $('update-dialog-text').textContent = updateMsg;
      const linkBtn = $('update-link-btn');
      const reloadBtn = $('update-reload-btn');
      if (c.update_link) { linkBtn.href = c.update_link; linkBtn.hidden = false; reloadBtn.hidden = true; }
      else { linkBtn.hidden = true; reloadBtn.hidden = false; }
      const nowBtn = $('update-now');
      if (c.update_link) { nowBtn.href = c.update_link; nowBtn.hidden = false; } else nowBtn.hidden = true;
      const mLink = $('manage-update-link');
      if (c.update_link) { mLink.href = c.update_link; mLink.hidden = false; } else mLink.hidden = true;
      if (forcedUpdate && !applyControl._dialogShown) { openDialog('update-dialog'); applyControl._dialogShown = true; }
    } else {
      closeDialog('update-dialog');
    }
    renderCounts();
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
    syncApplications(); /* independent: template refresh never blocks data sync */
    syncEmergency(); /* independent: emergency-number refresh never blocks data sync */
    syncTexts(); /* independent: text refresh never blocks data sync */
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
        if (state.standbyResults != null) {
          state.standbyResults = generateStandbyList(extractBrushCodes($('standby-input').value), state.data.members);
        }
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
  /* ----- dialogs -----
     Close behavior (user request): no explicit close button needed —
     backdrop (outside) click, the browser/Android back button, and
     Escape all close. Opening a dialog pushes a history state with the
     same URL (hash route intact) so Back closes the dialog instead of
     leaving the tab; closing any other way pops that state back off. */
  const dialogHistoryStack = [];
  let dialogHistorySeq = 0;
  function onDialogClosed(id) {
    if (id === 'welcome-overlay') {
      try { localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {}
    }
  }
  function pushDialogHistory(id) {
    const top = dialogHistoryStack[dialogHistoryStack.length - 1];
    if (top && top.id === id) {
      if (top.closing) { top.reopen = true; return; }
      if (!top.closed) return;
    }
    if (!window.history || typeof history.pushState !== 'function') return;
    const token = ++dialogHistorySeq;
    const prevState = history.state && typeof history.state === 'object' ? history.state : {};
    try {
      history.pushState(Object.assign({}, prevState, { __pomeastDialog: id, __pomeastDialogToken: token }), '', location.href);
    } catch (e) { return; }
    dialogHistoryStack.push({ id, token, closing: false, closed: false, reopen: false });
  }
  function openDialog(id) {
    const el = $(id); if (!el) return;
    const wasHidden = el.hidden;
    el.hidden = false;
    if (wasHidden) pushDialogHistory(id);
  }
  function closeDialog(id, opts) {
    const el = $(id); if (!el || el.hidden) return;
    const fromPopstate = Boolean(opts && opts.fromPopstate);
    el.hidden = true;
    onDialogClosed(id);
    let entry = null;
    for (let i = dialogHistoryStack.length - 1; i >= 0; i--) {
      if (dialogHistoryStack[i].id === id && !dialogHistoryStack[i].closed) { entry = dialogHistoryStack[i]; break; }
    }
    if (!entry) return;
    if (fromPopstate) { entry.closed = true; return; }
    const isTop = dialogHistoryStack[dialogHistoryStack.length - 1] === entry;
    const currentToken = history.state && typeof history.state === 'object' ? history.state.__pomeastDialogToken : undefined;
    if (isTop && currentToken === entry.token && typeof history.back === 'function') {
      entry.closing = true;
      history.back();
    } else {
      entry.closed = true;
    }
  }
  function handleDialogPopState() {
    while (dialogHistoryStack.length) {
      const top = dialogHistoryStack[dialogHistoryStack.length - 1];
      if (top.closed) { dialogHistoryStack.pop(); return; }
      if (top.closing) {
        dialogHistoryStack.pop();
        const el = $(top.id);
        if (el && !el.hidden) pushDialogHistory(top.id);
        return;
      }
      dialogHistoryStack.pop();
      const el = $(top.id);
      if (el && !el.hidden) {
        el.hidden = true;
        onDialogClosed(top.id);
      }
      return;
    }
  }
  function closeTopDialog() {
    for (let i = dialogHistoryStack.length - 1; i >= 0; i--) {
      const entry = dialogHistoryStack[i];
      if (!entry.closed && !entry.closing && !$(entry.id).hidden) { closeDialog(entry.id); return true; }
    }
    const ids = ['lightbox', 'update-dialog', 'welcome-overlay', 'dev-overlay', 'faq-overlay', 'officer-overlay'];
    for (const id of ids) {
      if (!$(id).hidden) { closeDialog(id); return true; }
    }
    return false;
  }
  function openDeveloper() {
    const dev = state.data.members.find((m) => digitsOnly(m.brush) === '9561');
    const phone = dev && dev.phones.length ? dev.phones[0] : (t('dev_phone') || '01847808803');
    const bp = dev && dev.bp ? dev.bp : '0726266466';
    const blood = dev && dev.blood ? dev.blood : 'O+';
    const comp = dev && dev.comp ? dev.comp : 'C-company';
    $('dev-line1').textContent = `কং/৯৫৬১ - মোবাঃ ${phone}`;
    $('dev-line2').textContent = `${comp}, BP- ${bp}`;
    $('dev-blood').textContent = `Blood. ${blood}`;
    $('dev-phone').textContent = phone;
    $('dev-call').href = 'tel:' + phone;
    $('dev-copy').setAttribute('data-copy', phone);
    openDialog('dev-overlay');
  }
  async function shareApp() {
    const url = location.origin + location.pathname;
    const data = { title: 'POM ডিরেক্টরি', text: 'POM ডিরেক্টরি অ্যাপ', url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(url, 'অ্যাপের লিংক কপি হয়েছে');
  }
  /* ----- routing (hash-based, GitHub Pages safe) ----- */
  let pagerTimer = null;
  let pagerStart = null; /* {out, inc} px offsets captured at swipe release */
  function pagerWidth() {
    const m = $('main');
    return (m && m.clientWidth) || window.innerWidth || 360;
  }
  function finishPager() {
    if (pagerTimer) { clearTimeout(pagerTimer); pagerTimer = null; }
    document.querySelectorAll('.pager-leave-next, .pager-leave-prev').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.view').forEach((el) => {
      el.classList.remove('pager-enter-next', 'pager-enter-prev', 'pager-leave-next', 'pager-leave-prev', 'pager-neighbor', 'pager-run', 'dragging', 'drag-release');
      el.style.transform = '';
    });
    const m = $('main');
    if (m) { m.classList.remove('pager-animating'); m.style.height = ''; }
    dragNeighbor = null;
    if (dragResetTimer) { clearTimeout(dragResetTimer); dragResetTimer = 0; }
  }
  function showView(view) {
    if (!VIEWS.includes(view)) view = 'home';
    const prev = state.view;
    const prevIdx = PRIMARY_TABS.indexOf(prev);
    const nextIdx = PRIMARY_TABS.indexOf(view);
    const pager = !!prev && prev !== view && prevIdx >= 0 && nextIdx >= 0;
    const sameView = view === prev;
    if (!sameView) finishPager();
    state.view = view;
    const incoming = $('view-' + view);
    const outgoing = pager ? $('view-' + prev) : null;
    if (!(sameView && pagerTimer)) {
      VIEWS.forEach((v) => {
        const el = $('view-' + v);
        if (el === outgoing) el.classList.add('active');
        else el.classList.toggle('active', v === view);
      });
    }
    if (pager && outgoing && incoming) {
      const dir = nextIdx > prevIdx ? 'next' : 'prev';
      const w = pagerWidth();
      /* Start offsets: from the swipe-release drag position when present,
         else the outgoing screen fully covers (0) and the incoming sits
         exactly one width off-canvas. Either way the two screens are
         edge-to-edge, so every frame is fully covered — never white. */
      const startOut = pagerStart ? pagerStart.out : 0;
      const startInc = pagerStart ? pagerStart.inc : (dir === 'next' ? w : -w);
      pagerStart = null;
      const main = $('main');
      const h = Math.max(outgoing.offsetHeight || 0, incoming.offsetHeight || 0);
      if (h > 0) main.style.height = h + 'px';
      incoming.classList.add(dir === 'next' ? 'pager-enter-next' : 'pager-enter-prev');
      outgoing.classList.add(dir === 'next' ? 'pager-leave-next' : 'pager-leave-prev');
      outgoing.style.transform = 'translate3d(' + startOut + 'px,0,0)';
      incoming.style.transform = 'translate3d(' + startInc + 'px,0,0)';
      main.classList.add('pager-animating');
      /* Indicator + screens are positioned in this same synchronous block,
         so their transitions start in the same frame. */
      void main.offsetWidth;
      requestAnimationFrame(() => {
        outgoing.classList.add('pager-run');
        incoming.classList.add('pager-run');
        outgoing.style.transform = 'translate3d(' + (dir === 'next' ? -w : w) + 'px,0,0)';
        incoming.style.transform = 'translate3d(0px,0,0)';
      });
      pagerTimer = setTimeout(() => {
        /* A new drag may already own these elements (fast re-swipe):
           never wipe a live drag's transform. */
        outgoing.classList.remove('active', 'pager-leave-next', 'pager-leave-prev', 'pager-run');
        if (!outgoing.classList.contains('dragging')) outgoing.style.transform = '';
        incoming.classList.remove('pager-enter-next', 'pager-enter-prev', 'pager-run');
        if (!incoming.classList.contains('dragging')) incoming.style.transform = '';
        if (!dragNeighbor) { main.classList.remove('pager-animating'); main.style.height = ''; }
        pagerTimer = null;
      }, 360);
    }
    $('top-subtitle').textContent = SUBTITLES[view] || 'হোম';
    $('back-home-btn').hidden = view === 'home';
    const idx = PRIMARY_TABS.indexOf(view);
    const indicator = $('nav-indicator');
    if (idx >= 0) {
      indicator.classList.remove('hidden');
      indicator.style.transform = `translateX(${idx * 100}%)`;
    } else {
      indicator.classList.add('hidden');
    }
    document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.getAttribute('data-view') === view));
    window.scrollTo(0, 0);
    if (view === 'abedon') renderAbedonList();
    if (view === 'abedon-form') ensureAbedonForm();
    if (view === 'emergency') { if (prev !== 'emergency') state.emergency.openUnit = null; renderEmergency(); syncEmergency(); }
  }
  function routeFromHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    if (h === 'emergency/unit') { showView('emergency'); return; }
    if (h === 'emergency' && state.emergency.openUnit) state.emergency.openUnit = null;
    if (h === 'gallery/category') { showView('gallery'); renderGallery(); return; }
    if (h === 'gallery') { if (state.gallery.openCategory) state.gallery.openCategory = null; showView('gallery'); renderGallery(); return; }
    showView(h || 'home');
  }
  function goto(view) { location.hash = '/' + view; }
  /* ----- swipe navigation (Android pager feel) ----- */
  const SWIPE_MIN = 55;
  let swipeState = null;
  let suppressClickUntil = 0;
  function swipeBlockedTarget(t) {
    if (!t || !t.closest) return true;
    return !!t.closest('input, textarea, select, [data-key], .keypad, .dialpad-panel, .filter-row, .chips, .shift-chips, .recent-wrap, [data-no-swipe]');
  }
  function anyOverlayOpen() {
    return ['officer-overlay', 'faq-overlay', 'dev-overlay', 'welcome-overlay', 'update-dialog'].some((id) => !$(id).hidden)
      || !$('lightbox').hidden || !$('maintenance-overlay').hidden;
  }
  function activeViewEl() { return $('view-' + state.view); }
  let dragRaf = 0;
  let dragResetTimer = 0;
  let dragNeighbor = null; /* {el, side} side: +1 neighbor on right, -1 on left */
  function clearDragNeighbor() {
    if (dragNeighbor) {
      dragNeighbor.el.classList.remove('pager-neighbor', 'dragging', 'drag-release');
      dragNeighbor.el.style.transform = '';
      dragNeighbor = null;
    }
    const m = $('main');
    if (m && !pagerTimer) { m.classList.remove('pager-animating'); m.style.height = ''; }
  }
  function ensureDragNeighbor(dx) {
    const idx = PRIMARY_TABS.indexOf(state.view);
    const side = dx < 0 ? 1 : -1;
    const nIdx = idx + side;
    if (nIdx < 0 || nIdx >= PRIMARY_TABS.length) { clearDragNeighbor(); return null; }
    if (dragNeighbor && dragNeighbor.side === side) return dragNeighbor;
    clearDragNeighbor();
    const el = $('view-' + PRIMARY_TABS[nIdx]);
    if (!el) return null;
    const main = $('main');
    const cur = activeViewEl();
    const h = Math.max((cur && cur.offsetHeight) || 0, el.offsetHeight || 0);
    if (h > 0) main.style.height = h + 'px';
    main.classList.add('pager-animating');
    el.classList.add('pager-neighbor');
    dragNeighbor = { el, side };
    return dragNeighbor;
  }
  function applyDrag() {
    dragRaf = 0;
    if (dragResetTimer) { clearTimeout(dragResetTimer); dragResetTimer = 0; }
    if (!swipeState || swipeState.lock !== 'h') return;
    const idx = PRIMARY_TABS.indexOf(state.view);
    const dx = swipeState.dx;
    /* 1:1 finger tracking; resistance only when pulling past the
       first/last tab edge. */
    let eff = dx;
    if ((idx === 0 && dx > 0) || (idx === PRIMARY_TABS.length - 1 && dx < 0)) {
      eff = Math.max(-90, Math.min(90, dx * 0.35));
    }
    swipeState.eff = eff;
    const el = activeViewEl();
    if (el) { el.classList.add('dragging'); el.style.transform = 'translate3d(' + eff + 'px,0,0)'; }
    const nb = ensureDragNeighbor(dx);
    if (nb) {
      const w = pagerWidth();
      nb.el.classList.add('dragging');
      nb.el.style.transform = 'translate3d(' + (eff + nb.side * w) + 'px,0,0)';
    }
  }
  function resetDrag(animate) {
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    const el = activeViewEl(); if (!el) { clearDragNeighbor(); return; }
    el.classList.remove('dragging');
    if (animate) {
      const nb = dragNeighbor;
      el.classList.add('drag-release');
      el.style.transform = 'translate3d(0px,0,0)';
      if (nb) {
        nb.el.classList.remove('dragging');
        nb.el.classList.add('drag-release');
        nb.el.style.transform = 'translate3d(' + (nb.side * pagerWidth()) + 'px,0,0)';
      }
      dragResetTimer = setTimeout(() => {
        dragResetTimer = 0;
        el.classList.remove('drag-release'); el.style.transform = '';
        clearDragNeighbor();
      }, 280);
    } else { el.style.transform = ''; clearDragNeighbor(); }
  }
  function onSwipeStart(e) {
    swipeState = null;
    if (!PRIMARY_TABS.includes(state.view)) return;
    if (anyOverlayOpen()) return;
    if (!e.touches || e.touches.length !== 1) return;
    if (swipeBlockedTarget(e.target)) return;
    const t = e.touches[0];
    swipeState = { x0: t.clientX, y0: t.clientY, dx: 0, dy: 0, lock: null };
  }
  function onSwipeMove(e) {
    if (!swipeState || !e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeState.dx = t.clientX - swipeState.x0;
    swipeState.dy = t.clientY - swipeState.y0;
    const dx = swipeState.dx, dy = swipeState.dy;
    if (!swipeState.lock) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      swipeState.lock = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'h' : 'v';
      if (swipeState.lock === 'v') { swipeState = null; return; }
    }
    if (swipeState.lock !== 'h') return;
    /* Coalesce moves into one rAF paint per frame: no stepping/jitter. */
    if (!dragRaf) dragRaf = requestAnimationFrame(applyDrag);
  }
  function onSwipeEnd() {
    if (!swipeState) return;
    const dx = swipeState.dx, dy = swipeState.dy, lock = swipeState.lock;
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; applyDrag(); }
    const eff = (swipeState && swipeState.eff) || 0;
    swipeState = null;
    if (lock !== 'h') { resetDrag(false); return; }
    const idx = PRIMARY_TABS.indexOf(state.view);
    let target = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && idx < PRIMARY_TABS.length - 1) target = PRIMARY_TABS[idx + 1];
      if (dx > 0 && idx > 0) target = PRIMARY_TABS[idx - 1];
    }
    if (target) {
      suppressClickUntil = Date.now() + 400;
      /* Continue the slide from the exact drag position — no snap to 0.
         showView re-applies these offsets in the same frame it runs. */
      const w = pagerWidth();
      pagerStart = { out: eff, inc: eff + (dx < 0 ? w : -w) };
      const el = activeViewEl();
      if (el) el.classList.remove('dragging');
      goto(target);
    } else {
      if (Math.abs(dx) > 12) suppressClickUntil = Date.now() + 250;
      resetDrag(true);
    }
  }
  let lbSwipe = null;
  let lbSuppressClickUntil = 0;
  function bindLightboxSwipe() {
    const lb = $('lightbox');
    lb.addEventListener('touchstart', (e) => {
      lbSwipe = null;
      if (!e.touches || e.touches.length !== 1) return;
      if (e.target.closest && e.target.closest('.lightbox-close')) return;
      const t = e.touches[0];
      lbSwipe = { x0: t.clientX, y0: t.clientY, dx: 0, dy: 0, lock: null };
    }, { passive: true });
    lb.addEventListener('touchmove', (e) => {
      if (!lbSwipe || !e.touches || e.touches.length !== 1) return;
      const t = e.touches[0];
      lbSwipe.dx = t.clientX - lbSwipe.x0;
      lbSwipe.dy = t.clientY - lbSwipe.y0;
      if (!lbSwipe.lock) {
        if (Math.abs(lbSwipe.dx) < 12 && Math.abs(lbSwipe.dy) < 12) return;
        lbSwipe.lock = Math.abs(lbSwipe.dx) > Math.abs(lbSwipe.dy) * 1.5 ? 'h' : 'v';
        if (lbSwipe.lock === 'v') { lbSwipe = null; return; }
      }
      if (!lbSwipe.raf) {
        lbSwipe.raf = requestAnimationFrame(() => {
          if (!lbSwipe) return;
          lbSwipe.raf = 0;
          const clamped = Math.max(-120, Math.min(120, lbSwipe.dx));
          $('lightbox-img').style.transform = 'translate3d(' + clamped + 'px,0,0)';
        });
      }
    }, { passive: true });
    const end = () => {
      if (!lbSwipe) return;
      const dx = lbSwipe.dx, dy = lbSwipe.dy, lock = lbSwipe.lock;
      lbSwipe = null;
      $('lightbox-img').style.transform = '';
      if (lock === 'h' && Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
        lbSuppressClickUntil = Date.now() + 400;
        stepLightbox(dx < 0 ? 1 : -1);
      }
    };
    lb.addEventListener('touchend', end, { passive: true });
    lb.addEventListener('touchcancel', end, { passive: true });
    lb.addEventListener('click', (e) => {
      const onClose = e.target.closest && e.target.closest('.lightbox-close');
      if (!onClose && Date.now() < lbSuppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }
  function bindSwipe() {
    const main = $('main');
    main.addEventListener('touchstart', onSwipeStart, { passive: true });
    main.addEventListener('touchmove', onSwipeMove, { passive: true });
    main.addEventListener('touchend', onSwipeEnd, { passive: true });
    main.addEventListener('touchcancel', () => { swipeState = null; resetDrag(true); }, { passive: true });
    main.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    bindLightboxSwipe();
  }
  /* ----- init ----- */
  function debounce(fn, ms) { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; }
  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((t) => {
      t.addEventListener('click', () => goto(t.getAttribute('data-view')));
    });
    bindSwipe();
    document.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => goto(el.getAttribute('data-goto')));
    });
    window.addEventListener('hashchange', routeFromHash);
    $('back-home-btn').addEventListener('click', () => {
      if (state.view === 'emergency' && state.emergency.openUnit) { history.back(); return; }
      if (state.view === 'gallery' && state.gallery.openCategory) { history.back(); return; }
      goto(state.view === 'abedon-form' ? 'abedon' : 'home');
    });
    $('abedon-fields').addEventListener('input', onAbedonFieldsInput);
    $('abedon-subject').addEventListener('input', onAbedonTextInput);
    $('abedon-body').addEventListener('input', onAbedonTextInput);
    $('abedon-reset').addEventListener('click', () => {
      const tpl = currentTemplate(); if (!tpl) return;
      state.abedon.manualEdit = false;
      clearAppEdit(tpl.id);
      regenerateAbedonText();
      updateAbedonResetBtn();
      scheduleLetterRender();
      toast('মূল লেখায় ফিরে গেছে');
    });
    $('emergency-search').addEventListener('input', debounce((e) => {
      state.emergency.query = e.target.value;
      $('emergency-search-clear').hidden = !e.target.value;
      renderEmergency();
    }, 120));
    $('emergency-search-clear').addEventListener('click', () => {
      $('emergency-search').value = ''; state.emergency.query = '';
      $('emergency-search-clear').hidden = true; renderEmergency();
    });
    $('abedon-pdf').addEventListener('click', downloadAbedonPdf);
    $('abedon-jpg').addEventListener('click', downloadAbedonJpg);
    $('abedon-print').addEventListener('click', printAbedon);
    $('share-btn').addEventListener('click', shareApp);
    $('dev-avatar-btn').addEventListener('click', openDeveloper);
    $('help-btn').addEventListener('click', () => openDialog('faq-overlay'));
    $('home-search-pill').addEventListener('click', () => { goto('search'); setTimeout(() => $('member-search').focus(), 60); });
    $('home-big-search').addEventListener('click', () => { goto('search'); setTimeout(() => $('member-search').focus(), 60); });
    $('welcome-dev-btn').addEventListener('click', openDeveloper);
    const loginDevBtn = $('login-dev-btn');
    if (loginDevBtn) loginDevBtn.addEventListener('click', openDeveloper);
    $('home-faq-card').addEventListener('click', () => openDialog('faq-overlay'));
    /* search */
    $('member-search').addEventListener('input', debounce((e) => {
      state.memberQuery = e.target.value; state.memberShown = 60;
      $('member-search-clear').hidden = !e.target.value; renderMembers();
    }, 120));
    $('member-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') pushRecent(e.target.value); });
    $('member-search').addEventListener('blur', (e) => { if (e.target.value.trim()) pushRecent(e.target.value); });
    $('member-search-clear').addEventListener('click', () => {
      $('member-search').value = ''; state.memberQuery = ''; state.memberShown = 60;
      $('member-search-clear').hidden = true; renderMembers();
    });
    $('member-more').addEventListener('click', () => { state.memberShown += 60; renderMembers(); });
    $('driver-search').addEventListener('input', debounce((e) => {
      state.driverQuery = e.target.value; $('driver-search-clear').hidden = !e.target.value; renderDrivers();
    }, 120));
    $('driver-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') pushRecent(e.target.value); });
    $('driver-search-clear').addEventListener('click', () => {
      $('driver-search').value = ''; state.driverQuery = ''; $('driver-search-clear').hidden = true; renderDrivers();
    });
    $('officer-search').addEventListener('input', debounce((e) => {
      state.officerQuery = e.target.value; $('officer-search-clear').hidden = !e.target.value; renderOfficers();
    }, 120));
    $('officer-search-clear').addEventListener('click', () => {
      $('officer-search').value = ''; state.officerQuery = ''; $('officer-search-clear').hidden = true; renderOfficers();
    });
    /* dialer */
    $('keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]'); if (!btn) return;
      const k = btn.getAttribute('data-key');
      if (k === 'back') state.dialerDigits = state.dialerDigits.slice(0, -1);
      else if (k === 'clear') state.dialerDigits = '';
      else if (state.dialerDigits.length < 15) state.dialerDigits += k;
      renderDialer();
    });
    $('dialer-clear').addEventListener('click', () => { state.dialerDigits = ''; renderDialer(); });
    /* standby */
    $('standby-input').addEventListener('input', debounce(() => renderStandby(), 150));
    document.querySelectorAll('.shift-chip').forEach((c) => {
      c.addEventListener('click', () => { state.standbyShift = c.getAttribute('data-shift'); renderStandby(); });
    });
    $('standby-minus').addEventListener('click', () => { state.standbyNumber = Math.max(1, state.standbyNumber - 1); renderStandby(); });
    $('standby-plus').addEventListener('click', () => { state.standbyNumber = Math.min(99, state.standbyNumber + 1); renderStandby(); });
    $('standby-generate').addEventListener('click', () => {
      state.standbyResults = generateStandbyList(extractBrushCodes($('standby-input').value), state.data.members);
      renderStandby();
    });
    $('standby-clear').addEventListener('click', () => {
      $('standby-input').value = ''; state.standbyResults = null; renderStandby();
    });
    /* dialogs: close via backdrop click, back button, or Escape (no close buttons) */
    window.addEventListener('popstate', handleDialogPopState);
    $('dev-copy').addEventListener('click', () => copyText($('dev-copy').getAttribute('data-copy') || '', 'নম্বর কপি হয়েছে'));
    $('welcome-close').addEventListener('click', () => closeDialog('welcome-overlay'));
    document.querySelectorAll('.faq-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-faq');
        const panel = $('faq-a-' + key);
        const willOpen = panel.hidden;
        document.querySelectorAll('.faq-a').forEach((p) => { p.hidden = true; });
        document.querySelectorAll('.faq-q').forEach((b) => b.classList.remove('open'));
        panel.hidden = !willOpen;
        btn.classList.toggle('open', willOpen);
      });
    });
    ['officer-overlay', 'faq-overlay', 'dev-overlay', 'welcome-overlay', 'update-dialog'].forEach((id) => {
      $(id).addEventListener('click', (e) => { if (e.target === $(id)) closeDialog(id); });
    });
    $('lightbox-close').addEventListener('click', closeLightbox);
    $('lightbox').addEventListener('click', (e) => { if (e.target === $('lightbox')) closeLightbox(); });
    document.addEventListener('keydown', (e) => {
      if (!$('lightbox').hidden && e.key === 'ArrowRight') stepLightbox(1);
      if (!$('lightbox').hidden && e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'Escape') closeTopDialog();
    });
    /* login gate */
    $('login-form').addEventListener('submit', submitLogin);
    $('logout-btn').addEventListener('click', doLogout);
    $('admin-logins-refresh').addEventListener('click', loadAdminLogins);
    $('login-eye').addEventListener('click', () => {
      const f = $('login-brush');
      f.type = f.type === 'password' ? 'text' : 'password';
      $('login-eye').classList.toggle('on', f.type === 'text');
    });
    /* manage */
    $('emergency-list').addEventListener('click', (ev) => {
      const back = ev.target.closest('[data-em-back]');
      if (back) { history.back(); return; }
      const btn = ev.target.closest('[data-em-unit]');
      if (btn) {
        const unitName = btn.getAttribute('data-em-unit');
        const group = groupEmergency(getEmergencyList()).find((g) => g.units.some((u) => u.unit === unitName));
        if (group) { state.emergency.openUnit = { category: group.category, unit: unitName }; location.hash = '/emergency/unit'; }
      }
    });
    $('sync-btn').addEventListener('click', () => syncNow(true));
    $('tile-sync').addEventListener('click', () => syncNow(true));
    $('tile-guide').addEventListener('click', () => openDialog('faq-overlay'));
    $('tile-developer').addEventListener('click', openDeveloper);
    $('tile-share').addEventListener('click', shareApp);
    $('tile-welcome').addEventListener('click', () => openDialog('welcome-overlay'));
    $('maintenance-retry').addEventListener('click', () => syncNow(true));
    $('notice-dismiss').addEventListener('click', () => {
      try { localStorage.setItem(NOTICE_DISMISS_KEY, fnvHash(state.control.notice_text || '')); } catch (e) {}
      $('notice-banner').hidden = true;
    });
    $('update-later').addEventListener('click', () => closeDialog('update-dialog'));
    $('update-reload-btn').addEventListener('click', () => location.reload());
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
      e.preventDefault(); deferredInstall = e;
    });
    $('install-btn').addEventListener('click', async () => {
      if (deferredInstall) {
        deferredInstall.prompt();
        try { await deferredInstall.userChoice; } catch (e) {}
        deferredInstall = null;
      } else {
        toast('ব্রাউজারের মেনু থেকে "Add to Home screen" / "Install app" বেছে নিন');
      }
    });
  }
  async function loadFallback() {
    const res = await fetch('fallback-data.json');
    if (!res.ok) throw new Error('fallback ' + res.status);
    return res.json();
  }
  async function init() {
    state.session = readSession();
    bindEvents();
    applyLoginGate();
    renderFilters();
    state.abedon.templates = readApplicationsCache();
    renderAbedonList();
    state.emergency.list = readEmergencyCache();
    renderEmergency();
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
        $('member-list').innerHTML = '<div class="empty-card"><p>ডাটা লোড করা যায়নি। ইন্টারনেট সংযোগ দিয়ে আবার খুলুন।</p></div>';
      }
    }
    let welcomed = '';
    try { welcomed = localStorage.getItem(WELCOME_KEY) || ''; } catch (e) {}
    if (!welcomed && state.session) openDialog('welcome-overlay');
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        let refreshing = false;
        const showSwBanner = (worker) => {
          if (!worker) return;
          $('sw-update-banner').hidden = false;
          toast('নতুন সংস্করণ এসেছে');
          $('sw-refresh-btn').onclick = () => worker.postMessage({ type: 'SKIP_WAITING' });
        };
        if (reg.waiting && navigator.serviceWorker.controller) showSwBanner(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) showSwBanner(nw);
          });
        });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (refreshing) return; refreshing = true; location.reload();
        });
        setInterval(() => { reg.update().catch(() => {}); }, 30 * 60 * 1000);
      }).catch(() => {});
    }
    syncNow(false);
    syncApplications();
    syncEmergency();
    applyTexts();
    syncTexts();
    pingStats();
    pingLoginDaily();
  }
  document.addEventListener('DOMContentLoaded', init);
}
