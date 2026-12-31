'use strict';
/* ============================================================
   DMP Web (PWA) — Google Sheet remote control + offline sync
   Owner: paste the 4 published CSV URLs below. Empty = sync off
   (app still works fully offline from bundled/cached data).
   ============================================================ */
const SheetConfig = {
  MEMBERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=2068280509',
  DRIVERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=2125270694',
  SENIOR_OFFICERS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=758346368',
  CONTROL_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=401381128',
  APPLICATIONS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=991012862',
  /* Law শিখুন (web v64): owner-editable law_categories /
     law_lessons / law_mcq tabs — headings, lessons and MCQs all
     live in the Sheet, so edits need no app update. */
  LAW_CATEGORIES_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=1695681658',
  LAW_LESSONS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=647202364',
  LAW_MCQ_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=431289070',
  EMERGENCY_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=509984878',
  TEXTS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=599147652',
  /* Owner notifications tab (read-only CSV; sending goes through the
     Apps Script endpoint whose URL lives in control.notifications_url). */
  NOTIFICATIONS_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=1663252477',
  /* Police phonebook tab: lazy-fetched only when the phonebook is first
     opened (7.5 MB CSV) — never at startup or during member sync. */
  PHONEBOOK_CSV_URL: 'https://docs.google.com/spreadsheets/d/1KZR-Xhe2F2MBMdIaENg2B0BQIpC21LfYVNgJegAiLKw/export?format=csv&gid=1612131966',
  STATS_URL: 'https://script.google.com/macros/s/AKfycbwMNpVXwLwr6gNbUVEqO2tmiLIW28RYSaV9fddmYUR5bWRfF1h3DC9Avty9Fp3CEOTBRg/exec'
};
/* Login-recording backend (Apps Script web app). Replace the placeholder
   with the deployed /exec URL to enable login pings + the admin list. */
const LOGINS_URL = 'https://script.google.com/macros/s/AKfycbyX-W1q8LFGJRB4iYAB4f_3q-qGETEttoaD6Qt-PuUa8HvtxHoe2ZvBmwVxTrHtrJZW/exec';
const LOGIN_ADMIN_NUMBERS = ['01847808803', '01610743272'];
/* v79 security: NO admin key in the client. Owner/admin actions
   carry only the server-issued session token (12h, revocable);
   the owner token is minted once at login from the password the
   owner typed (sent once over HTTPS, then discarded). Publish
   this bundle only after server v11 is live. */
/* Owner login hardening (web v44): the owner identity (brush 9561 /
   admin mobiles above) can only be claimed with an exact owner mobile
   plus a password whose SHA-256 equals this hash. Only the hash lives
   in code — never the plain password. Normal members keep the
   either-field (brush OR mobile) login unchanged. */
const OWNER_BRUSH = '9561';
const OWNER_PASSWORD_SHA256 = '2f2166d1bad4c6809904d51f877b71b78425f8c6748d1c6332c4c01ff775aae4';
/* Session version flag stamped on every new session. A stored session
   claiming the owner identity without this flag predates the password
   rule and is invalidated (forced re-login); normal members' older
   sessions without the flag stay valid. */
const SESSION_VERSION = 2;
const WEB_VERSION = 80; /* kept in sync with sw.js CACHE_NAME 'pomeast-v80' */
const CACHE_KEY = 'pomeast_cache_v1';
const LOCAL_MEMBERS_KEY = 'pomeast_local_members_v1';
const RECENT_KEY = 'pomeast_recent_v1';
const NOTICE_DISMISS_KEY = 'pomeast_notice_dismissed';
const WELCOME_KEY = 'pomeast_welcome_seen';
const APPLICANT_KEY = 'pomeast_applicant_v1';
const APP_EDITS_KEY = 'pomeast_app_edits_v1';
const APPLICATIONS_CACHE_KEY = 'pomeast_applications_v1';
const EMERGENCY_CACHE_KEY = 'pomeast_emergency_v1';
const PHONEBOOK_LS_KEY = 'pomeast_phonebook_csv_v1';
/* Cached phonebook CSV lives in Cache Storage under the service-worker
   cache name, so a web update (new CACHE_NAME) drops it cleanly and the
   SW runtime cache for the phonebook CSV shares the same entry. */
const PHONEBOOK_CACHE_NAME = 'pomeast-v' + WEB_VERSION; /* == sw.js CACHE_NAME */
const MIN_MEMBERS_FLOOR = 800;
const MIN_OFFICERS_FLOOR = 20;
const LANG_KEY = 'pomeast_lang_v1';
/* AI features (web v48): search history, intent cache and Q&A chat live
   ONLY on this device. The server receives just the current query text
   (plus brush/lang for rate limiting) — never member data or history. */
const SEARCH_HISTORY_KEY = 'pomeast_search_history_v1';
const AI_INTENT_CACHE_KEY = 'pomeast_ai_intent_cache_v1';
const AI_CHAT_KEY = 'pomeast_ai_chat_v1';
const THEME_KEY = 'pomeast_theme_v1';
/* Stage 10 motion settings (আপডেট tab), on-device only. */
const REDUCED_MOTION_KEY = 'pomeast_reduced_motion_v1';
const HAPTIC_KEY = 'pomeast_haptic_v1';
/* Sync safety: a fresh Sheet list must clear an absolute floor AND keep at
   least 80% of the on-device count, so an accidental mass deletion in the
   Sheet can never wipe the app's cache. */
function passesSyncFloor(newCount, prevCount, floor) {
  if (!(newCount >= floor)) return false;
  if (prevCount > 0 && newCount < Math.ceil(prevCount * 0.8)) return false;
  return true;
}
/* Web updates come from the service worker only. The Sheet `latest_version`
   is the Android versionCode and must never drive a web banner; only
   `min_version` (force update) is honoured on the web. */
function evaluateWebUpdate(control) {
  const minVersion = control && Number(control.min_version) ? Number(control.min_version) : 0;
  const forced = minVersion > WEB_VERSION;
  return { forced, needsUpdate: forced };
}

/* ---------------- Pure helpers (unit-tested) ---------------- */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function normalizeDigits(s) {
  return String(s == null ? '' : s).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}
function toBnDigits(s) {
  return String(s == null ? '' : s).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}
function normalizeLang(v) { return v === 'en' ? 'en' : 'bn'; } /* Bengali is the default; English only when explicitly chosen */
function normalizeTheme(v) { return (v === 'dark' || v === 'system') ? v : 'light'; } /* Light is the default; Dark/System only when explicitly chosen */
/* Resolve the stored choice to the palette actually shown: 'system'
   follows the device/browser dark-mode preference live. */
function resolveTheme(choice, prefersDark) {
  const c = normalizeTheme(choice);
  return c === 'system' ? (prefersDark ? 'dark' : 'light') : c;
}
function fmtDigits(v, lang) {
  return normalizeLang(lang) === 'bn' ? toBnDigits(v) : normalizeDigits(v);
}
function versionLabel(lang) {
  return normalizeLang(lang) === 'bn' ? 'ওয়েব সংস্করণ ' + toBnDigits(WEB_VERSION) : 'Web v' + WEB_VERSION;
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
/* RFC4180-style CSV parser: quoted commas, "" escapes, embedded newlines,
   CRLF/LF. Slice-based (no per-char concatenation) so the 7.5 MB phonebook
   CSV parses fast on a phone; semantics match the original parser. */
function parseCSV(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const rows = [];
  const n = src.length;
  let row = [], i = 0;
  for (;;) {
    let field;
    if (src[i] === '"') {
      i++;
      const parts = [];
      let start = i;
      for (;;) {
        const q = src.indexOf('"', i);
        if (q === -1) { parts.push(src.slice(start)); i = n; break; }
        if (src[q + 1] === '"') { parts.push(src.slice(start, q), '"'); i = q + 2; start = i; }
        else { parts.push(src.slice(start, q)); i = q + 1; break; }
      }
      field = parts.join('');
      let j = i;
      while (j < n && src[j] !== ',' && src[j] !== '\n' && src[j] !== '\r') j++;
      if (j > i) field += src.slice(i, j);
      i = j;
    } else {
      let j = i;
      while (j < n && src[j] !== ',' && src[j] !== '\n' && src[j] !== '\r') j++;
      field = src.slice(i, j);
      i = j;
    }
    row.push(field);
    if (i >= n) break;
    const c = src[i];
    if (c === ',') { i++; if (i > n) break; continue; }
    if (c === '\r' && src[i + 1] === '\n') i++;
    i++;
    rows.push(row); row = [];
    if (i > n) break;
  }
  if (row.length) rows.push(row);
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
const WELCOME_FALLBACK_TEXT = 'অ্যাপটি ব্যবহারের জন্য ধন্যবাদ। যেকোনো সমস্যা হলে ডেভেলপারকে জানান।';
const WELCOME_TEXT_EN = 'Thank you for using the app. If you face any problem, please let the developer know.';
function resolveWelcomeText(control, lang) {
  const t = control && control.welcome_text != null ? String(control.welcome_text).trim() : '';
  if (lang != null && normalizeLang(lang) === 'en') {
    /* English mode: the standard welcome line is translated; a custom
       Sheet welcome_text is the owner's announcement and stays as written. */
    return (t === '' || t === WELCOME_FALLBACK_TEXT) ? WELCOME_TEXT_EN : t;
  }
  return t !== '' ? t : WELCOME_FALLBACK_TEXT;
}
/* News items live in one Sheet cell separated by " | ". */
function parseNewsItems(text) {
  return String(text == null ? '' : text).split('|').map((s) => s.trim()).filter((s) => s !== '');
}
/* Owner news list lives in control notice_text as a JSON array
   [{id,title,body,at}] newest first. A legacy plain-text notice is
   read as a single item, so old Sheets keep working. The Apps
   Script caps control values at 1000 chars, so saves are checked. */
const NEWS_VALUE_MAX = 950;
function parseNewsList(raw) {
  let text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  /* Cached/double-encoded value: a quoted JSON string. */
  if (text.startsWith('"') && text.endsWith('"') && text.length > 2) {
    try {
      const inner = JSON.parse(text);
      if (typeof inner === 'string' && inner.trim().startsWith('[')) text = inner.trim();
    } catch (e) { /* keep original */ }
  }
  if (text.startsWith('[')) {
    /* Literal newlines inside JSON strings (hand-edited Sheet cell)
       break JSON.parse; escape them and retry. */
    const attempts = [text, text.replace(/\r\n|\r|\n/g, '\\n')];
    for (const attempt of attempts) {
      try {
        const arr = JSON.parse(attempt);
        if (Array.isArray(arr)) {
          return arr.map((it, i) => ({
            id: String((it && it.id) || ('n' + i)),
            title: String((it && it.title) || '').trim(),
            body: String((it && it.body) || '').trim(),
            at: String((it && it.at) || '')
          })).filter((it) => it.title || it.body);
        }
      } catch (e) { /* try next / salvage below */ }
    }
    /* Malformed JSON: never show raw JSON in the banner — pull
       title/body out directly. */
    const field = (name) => {
      const m = text.match(new RegExp('"' + name + '"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"'));
      return m ? m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim() : '';
    };
    const title = field('title'), body = field('body');
    if (title || body) return [{ id: field('id') || 'salvaged', title, body, at: field('at') }];
    return [];
  }
  return [{ id: 'legacy', title: '', body: text, at: '' }];
}
function serializeNewsList(list) {
  return JSON.stringify((list || []).map((it) => ({
    id: it.id, title: it.title || '', body: it.body || '', at: it.at || ''
  })));
}
function newsItemText(item) {
  if (!item) return '';
  return item.title && item.body ? item.title + ' — ' + item.body
    : (item.title || item.body || '');
}
function addNewsItem(list, title, body, id, at) {
  return [{ id, title: String(title || '').trim(), body: String(body || '').trim(), at },
    ...(list || [])];
}
function updateNewsItem(list, id, title, body) {
  return (list || []).map((it) => it.id === id
    ? Object.assign({}, it, { title: String(title || '').trim(), body: String(body || '').trim() })
    : it);
}
function deleteNewsItem(list, id) {
  return (list || []).filter((it) => it.id !== id);
}
/* Home news (loop) items: control welcome_text is the first item,
   control news_text (" | "-separated) holds the rest, in loop order.
   This is a separate Owner Control option from the notice list
   (notice_text), which shows in the banner / আপডেট tab only and no
   longer joins the home loop. Blank welcome_text shows the built-in
   fallback as the first item, exactly as the home card does. */
function parseHomeLoopItems(control) {
  const first = control && control.welcome_text != null
    ? String(control.welcome_text).trim() : '';
  return [first !== '' ? first : WELCOME_FALLBACK_TEXT,
    ...parseNewsItems(control && control.news_text)];
}
/* Validates a home-loop draft and splits it back into the two
   control values: first item -> welcome_text, the rest joined with
   " | " -> news_text. At least one item is required, "|" inside an
   item would break the separator, and each control value must stay
   within NEWS_VALUE_MAX (the Apps Script caps values at 1000). */
function validateHomeLoopItems(items) {
  const cleaned = (items || []).map((t) => String(t == null ? '' : t).trim())
    .filter((t) => t !== '');
  if (!cleaned.length) return { ok: false, error: 'empty' };
  if (cleaned.some((t) => t.includes('|'))) return { ok: false, error: 'pipe' };
  const welcomeText = cleaned[0];
  const newsText = cleaned.slice(1).join(' | ');
  if (welcomeText.length > NEWS_VALUE_MAX || newsText.length > NEWS_VALUE_MAX) {
    return { ok: false, error: 'too_long' };
  }
  return { ok: true, items: cleaned, welcome_text: welcomeText, news_text: newsText };
}
/* Rotation order: the home-loop list exactly as the owner arranged
   it (welcome_text first, then news_text items), then loop. */
function buildWelcomeItems(control, lang) {
  return [resolveWelcomeText(control, lang),
    ...parseNewsItems(control && control.news_text)];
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
    notifications_url: kv.notifications_url || '',
    blocked_brushes: parseBlockedBrushes(kv.blocked_brushes || '').join(','),
    /* AI flag/texts (optional Sheet rows; absent = defaults, AI on).
       Old published versions ignore these keys entirely. */
    ai_enabled: kv.ai_enabled == null ? '' : kv.ai_enabled,
    ai_title: kv.ai_title || '',
    ai_title_en: kv.ai_title_en || '',
    ai_sub: kv.ai_sub || '',
    ai_sub_en: kv.ai_sub_en || '',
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
/* ============================================================
   Offline-first sync strategy (stage 6) — pure decisions.
   Mirrors Android domain/OfflineSync.kt; keep both in step.
   1. Cache first: localStorage renders instantly; the Sheet
      refresh runs behind it and a failed/offline refresh NEVER
      blanks or wipes cached data.
   2. The Sheet wins for directory data (members/drivers/
      officers, control, templates, emergency, texts,
      phonebook): a validated remote dataset replaces the
      previous remote copy, guarded by hash-skip + size floors.
   3. Local-only data is never touched by a sync: locally added
      members, favourites, standby drafts/lists, আবেদন
      applicant + hand edits, search/AI history.
   4. Triggers: launch (auto), manual Sync / pull (forced),
      and reconnect (below). Reconnect syncs are debounced and
      de-duplicated so a flapping connection cannot fire a
      burst; the in-flight guard makes a reconnect during a
      manual sync a no-op. Re-applying the same Sheet data is
      idempotent (hash skip + replace), so no duplicates.
   5. Cached vs fresh is visible: last-sync time, an offline
      banner while there is no internet, and a stale marker
      when the cache is old or never synced.
   6. Permissions survive the cache: owner-only in-memory data
      (login rows, form rows, feedback reports) is dropped the
      moment the session stops being the owner session.
   ============================================================ */
const OFFLINE_SYNC = {
  RECONNECT_DEBOUNCE_MS: 2000,
  RECONNECT_MIN_INTERVAL_MS: 60000,
  FRESH_SYNC_WINDOW_MS: 60000,
  STALE_AFTER_MS: 24 * 60 * 60 * 1000
};
function offlineFreshness(lastSyncAt, now) {
  if (!lastSyncAt || lastSyncAt <= 0) return 'never';
  return now - lastSyncAt > OFFLINE_SYNC.STALE_AFTER_MS ? 'stale' : 'fresh';
}
function offlineIsStale(lastSyncAt, now) {
  return offlineFreshness(lastSyncAt, now) !== 'fresh';
}
function offlineShowBanner(online) { return !online; }
function offlineReconnectDecision(opts) {
  const o = opts || {};
  if (!o.online) return 'skip-offline';
  if (o.isSyncing) return 'skip-in-flight';
  if (o.lastReconnectSyncAt > 0 &&
      o.now - o.lastReconnectSyncAt < OFFLINE_SYNC.RECONNECT_MIN_INTERVAL_MS) {
    return 'skip-throttled';
  }
  if (o.lastSyncAt > 0 &&
      o.now - o.lastSyncAt < OFFLINE_SYNC.FRESH_SYNC_WINDOW_MS) {
    return 'skip-throttled';
  }
  return 'sync';
}
/* Debounce gate: each offline->online edge returns a token;
   going offline (or a newer edge) invalidates older tokens, so
   only the last stable reconnect can fire. Repeated "online"
   reports without an offline gap return null. */
function createReconnectDebouncer() {
  let generation = 0;
  let wasOnline = null;
  return {
    onConnectivity(online) {
      const previous = wasOnline;
      wasOnline = online;
      if (!online) { generation++; return null; }
      if (previous !== false) return null;
      return ++generation;
    },
    shouldFire(token, online) {
      return Boolean(online) && token === generation && wasOnline === true;
    }
  };
}
/* Stage 7 (optimized state management): in-flight de-duplication.
   run(key, fn) starts fn once per key; concurrent callers for the
   same key share the SAME promise (one network request, every
   caller still gets the result). The key frees when the promise
   settles — success or failure — so a later call retries normally.
   Different keys never block each other. Android mirror:
   domain/StateGuards.kt InFlightGate. */
function createInFlightDedupe() {
  const active = new Map();
  return {
    run(key, fn) {
      const existing = active.get(key);
      if (existing) return existing;
      let promise;
      try {
        promise = Promise.resolve(fn());
      } catch (e) {
        promise = Promise.reject(e);
      }
      active.set(key, promise);
      const clear = () => {
        if (active.get(key) === promise) active.delete(key);
      };
      promise.then(clear, clear);
      return promise;
    },
    isInFlight(key) { return active.has(key); }
  };
}
function offlineShouldClearOwnerData(wasOwner, isOwnerNow, sameBrush) {
  return Boolean(wasOwner) && (!isOwnerNow || !sameBrush);
}
/* Stage 8 (saved UI state & restoration): pure sanitize/decision
   for the sessionStorage snapshot that restores the previous
   screen after reload/return — view (hash route), search queries
   + member filter + shown count, drill-down ids (gallery
   category, আবেদন form), standby input/shift/number/codes,
   expanded panels and per-route scroll positions. Results are
   never stored; they recompute from cached data. Credentials,
   login fields, compose/editor drafts and owner-only lists are
   never saved. The snapshot is bound to the brush that saved it.
   Session rule: restore only behind a session passing
   savedUiSessionRestorable — the stage-13 expiry hook; today
   that is isValidSession, and an expired/invalid session (or a
   different member) restores nothing. The owner view additionally
   requires the protected owner session. Android mirror:
   domain/SavedUiState.kt. */
const SAVED_UI_KEY = 'pomeast_saved_ui_v1';
const SAVED_UI_VIEWS = ['home', 'phonebook', 'dialer', 'standby',
  'search', 'drivers', 'officers', 'gallery', 'manage', 'owner',
  'abedon', 'abedon-form', 'law'];
const SAVED_UI_FILTERS = ['ALL', 'OFFICERS', 'SI', 'ASI', 'NAYEK',
  'CONSTABLE'];
function savedUiSessionRestorable(sess, nowMs, knownRole) {
  if (nowMs != null && !(Number(nowMs) >= 0)) return false;
  /* Stage 13: revalidate expiry (member 30d, admin/owner 7d,
     legacy migration) — an expired session restores nothing. */
  return sessionUsable(sess, knownRole, nowMs);
}
function sanitizeSavedUiState(raw, sess, nowMs, knownRole) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  if (!savedUiSessionRestorable(sess, nowMs, knownRole)) return null;
  if (!raw.brush || raw.brush !== brushKey(sess.brush)) return null;
  const str = (v, max) => String(v == null ? '' : v).slice(0, max || 300);
  const opt = (v) => { const s = str(v).trim(); return s ? s : null; };
  let view = SAVED_UI_VIEWS.includes(raw.view) ? raw.view : 'home';
  if (view === 'owner' && !isOwnerSession(sess)) view = 'home';
  const scroll = {};
  if (raw.scroll && typeof raw.scroll === 'object') {
    for (const k of Object.keys(raw.scroll).slice(0, 40)) {
      const y = Number(raw.scroll[k]);
      if (k.length <= 200 && Number.isFinite(y) && y > 0) {
        scroll[k] = Math.min(Math.round(y), 1000000);
      }
    }
  }
  return {
    v: 1,
    brush: raw.brush,
    view,
    memberQuery: str(raw.memberQuery),
    memberFilter: SAVED_UI_FILTERS.includes(raw.memberFilter)
      ? raw.memberFilter : 'ALL',
    memberShown: Math.min(5000, Math.max(60,
      Number(raw.memberShown) || 60)),
    driverQuery: str(raw.driverQuery),
    officerQuery: str(raw.officerQuery),
    dialerQuery: str(raw.dialerQuery),
    phonebookQuery: str(raw.phonebookQuery),
    galleryCategory: opt(raw.galleryCategory),
    abedonId: opt(raw.abedonId),
    standbyInput: str(raw.standbyInput, 2000),
    standbyShift: raw.standbyShift === 'night' ? 'night' : 'day',
    standbyNumber: Math.min(99, Math.max(1,
      Number(raw.standbyNumber) || 1)),
    standbyCodes: (Array.isArray(raw.standbyCodes)
      ? raw.standbyCodes : [])
      .map((c) => digitsOnly(c)).filter(Boolean).slice(0, 200),
    favouritesOpen: raw.favouritesOpen === true,
    favouritesQuery: str(raw.favouritesQuery),
    aiQaOpen: raw.aiQaOpen === true,
    notificationsOpen: raw.notificationsOpen === true,
    scroll
  };
}
/* Hash route a restored view opens on when the URL carries no
   hash of its own (an existing hash/deep link always wins). */
function savedUiHashFor(snap) {
  if (!snap) return '#/home';
  if (snap.view === 'gallery' && snap.galleryCategory) {
    return galleryCategoryHash(snap.galleryCategory);
  }
  return '#/' + snap.view;
}
/* ----- navigation helpers (stage 9) -----
   Bottom-nav state on deep screens, gallery-category hash
   round-trip, and drill-down back safety. Pure + unit-tested;
   the DOM router below is the only caller. */
/* The primary tab the bottom pill should highlight: the view
   itself on a primary tab, otherwise the primary tab the member
   came from (deep screens: search/standby/drivers/officers/
   abedon/abedon-form) — never a wrong snap to Home, never hidden.
   A stale origin (Owner tab after the session ended) falls back
   to the first tab. */
function navTabForView(view, tabs, lastPrimary) {
  const list = Array.isArray(tabs) ? tabs : [];
  if (list.includes(view)) return view;
  if (list.includes(lastPrimary)) return lastPrimary;
  return list[0] || null;
}
/* Gallery category in the hash (encoded), so Back/Forward and
   deep links restore the exact category — the old bare
   '#/gallery/category' lost it on Forward. Legacy hashes still
   parse (category null = keep current state). */
function galleryCategoryHash(category) {
  return '#/gallery/category/' + encodeURIComponent(category);
}
function parseGalleryCategoryHash(hash) {
  const h = String(hash || '').replace(/^#\/?/, '');
  if (h === 'gallery/category') return { category: null, legacy: true };
  if (!h.startsWith('gallery/category/')) return null;
  try {
    const category = decodeURIComponent(
      h.slice('gallery/category/'.length));
    return category ? { category, legacy: false } : null;
  } catch (e) { return null; }
}
/* A drill-down back chip may use history.back() only when the
   previous routed hash is inside the same drill (the member
   really came from the parent level). On a deep link / reload
   straight into a drill hash there is no in-app parent entry —
   history.back() would leave the app — so the chip steps up
   manually instead. */
function drillBackIsSafe(prevHash, currentHash) {
  const prev = String(prevHash || '');
  const cur = String(currentHash || '');
  if (!prev || prev === cur) return false;
  if (cur.startsWith('#/gallery/category')) {
    return prev.startsWith('#/gallery');
  }
  if (cur.startsWith('#/phonebook/')) {
    return prev.startsWith('#/phonebook') || prev === '#/emergency';
  }
  /* Law category/lesson and Owner panel/editor are hash levels
     too (v66): the in-app back arrow pops exactly one level via
     browser history when the member really came from inside the
     same section — never straight to the first page. */
  if (cur.startsWith('#/law/')) {
    return prev === '#/law' || prev.startsWith('#/law/');
  }
  if (cur.startsWith('#/owner/')) {
    return prev === '#/owner' || prev.startsWith('#/owner/');
  }
  if (cur === '#/abedon-form') {
    return prev === '#/abedon';
  }
  return false;
}

/* ----- v78 history model (iPhone/Safari Back fix) -----
   Owner report 2026-12-28: ডায়ালার -> আপডেট -> Back returned to
   ডায়ালার, because every tab tap pushed a history entry. Model:
   history = [home base?] + [current primary tab] + drill chain.
   Primary tab switches REPLACE the current tab entry (never pile
   up), drill/secondary screens PUSH one level, and tapping a tab
   from inside a drill first unwinds to the tab root, then applies
   the switch — so Back never cycles through old tabs and never
   lands on a stale drill. Depth/rootDepth ride in history.state. */
const PRIMARY_ROOT_HASHES = ['#/home', '#/phonebook', '#/dialer',
  '#/gallery', '#/manage', '#/owner'];
const SECONDARY_ROOT_HASHES = ['#/standby', '#/search', '#/drivers',
  '#/officers', '#/abedon', '#/law'];
function navHashKind(hash) {
  const h = String(hash || '');
  if (PRIMARY_ROOT_HASHES.includes(h)) return 'primary';
  if (SECONDARY_ROOT_HASHES.includes(h)) return 'secondary';
  if (h.startsWith('#/')) return 'drill';
  return 'unknown';
}
function navInfoFromState(stateObj) {
  const n = stateObj && typeof stateObj === 'object'
    ? stateObj.__pomeastNav : null;
  if (!n || !Number.isFinite(n.depth) || !Number.isFinite(n.rootDepth)) {
    return null;
  }
  return { depth: n.depth, rootDepth: n.rootDepth };
}
/* Decide how a navigation writes history. Returns
   {action:'none'|'push'|'replace'|'back'|'unwind', depth, rootDepth,
    steps}. 'back' = target is the home base below the current tab;
   'unwind' = pop `steps` entries to the tab root, then re-apply. */
function navHistoryAction(currentHash, targetHash, currentState) {
  const cur = String(currentHash || '#/home');
  const target = String(targetHash || '#/home');
  if (cur === target) return { action: 'none', steps: 0 };
  const curKind = navHashKind(cur);
  const targetKind = navHashKind(target);
  const info = navInfoFromState(currentState);
  const depth = info ? info.depth
    : (curKind === 'primary' ? 0 : 1);
  const rootDepth = info ? info.rootDepth
    : (curKind === 'primary' ? 0 : 1);
  if (targetKind === 'primary') {
    if (curKind === 'primary') {
      if (cur === '#/home') {
        /* Keep the home base below the tab: Back from a tab lands
           Home, exactly like the Android app. */
        return { action: 'push', depth: depth + 1, rootDepth: depth, steps: 0 };
      }
      if (target === '#/home' && info && depth > rootDepth) {
        return { action: 'back', steps: depth - rootDepth };
      }
      /* Tab -> tab replaces in place: no old-tab pile for Back. */
      return { action: 'replace', depth, rootDepth, steps: 0 };
    }
    if (info && depth > rootDepth) {
      return { action: 'unwind', steps: depth - rootDepth };
    }
    /* Deep link / restored drill: no in-app root below, replace. */
    return { action: 'replace', depth: rootDepth, rootDepth, steps: 0 };
  }
  /* Secondary / drill screens push exactly one level. */
  return { action: 'push', depth: depth + 1, rootDepth, steps: 0 };
}
/* iOS detection for update links: an .apk Sheet update_link must
   never be offered on iPhone (it cannot install); the web/SW
   reload path is used instead. iPadOS reports as MacIntel+touch. */
function isIosLike(userAgent, platform, maxTouchPoints) {
  const ua = String(userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return platform === 'MacIntel' && Number(maxTouchPoints || 0) > 1;
}
function webUpdateLinkFor(link, ios) {
  const url = String(link || '');
  if (!url) return '';
  if (ios && /\.apk(\?|#|$)/i.test(url)) return '';
  return url;
}
/* Owner Control hash levels: '#/owner' is the tile menu,
   '#/owner/<panel>' one panel, '#/owner/forms/edit' the form
   editor inside the forms panel. Browser Back and the in-app
   back arrow both step up one level at a time. */
function parseOwnerHash(hash) {
  const h = String(hash || '').replace(/^#\/?/, '');
  if (h === 'owner') return { panel: null, editor: false };
  if (!h.startsWith('owner/')) return null;
  const parts = h.split('/');
  if (parts[1] === 'forms' && parts[2] === 'edit') {
    return { panel: 'forms', editor: true };
  }
  return parts[1] ? { panel: parts[1], editor: false } : null;
}
function ownerHashFor(panel, editor) {
  if (!panel) return '#/owner';
  if (panel === 'forms' && editor) return '#/owner/forms/edit';
  return '#/owner/' + panel;
}
/* Parent hash of a Law screen, for the deep-link fallback when
   there is no in-app history entry to pop. */
function lawParentHash(screen, catId, lessonCategoryId) {
  if (screen === 'lesson' && lessonCategoryId) {
    return '#/law/' + encodeURIComponent(lessonCategoryId);
  }
  return '#/law';
}
function memberMatchesDialer(member, digits) {
  if (!digits) return false;
  if (digitsOnly(member.brush).includes(digits)) return true;
  if (digits.length >= 3 && member.phones.some((p) => digitsOnly(p).includes(digits))) return true;
  if (digits.length >= 5 && digitsOnly(member.bp).includes(digits)) return true;
  return false;
}
/* Bengali spelling-variant folding for search matching only (stored data
   is never changed): য়/য, ি/ী, ু/ূ, ঈ/ই, ণ/ন and ছ/স fold together so a
   name typed in one spelling still finds the other. Applied to both the
   query and the haystack; normalized hits score below exact hits. */
function normalizeSearchText(s) {
  return String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, '')
    .replace(/\u09af\u09bc/g, '\u09af') /* য় (য + ়) -> য */
    .replace(/\u09df/g, '\u09af') /* য় -> য */
    .replace(/\u09c0/g, '\u09bf') /* ী -> ি */
    .replace(/\u09c2/g, '\u09c1') /* ূ -> ু */
    .replace(/\u0988/g, '\u0987') /* ঈ -> ই */
    .replace(/\u09a3/g, '\u09a8') /* ণ -> ন */
    .replace(/\u099b/g, '\u09b8'); /* ছ -> স */
}
/* ============================================================
   AI smart search + Q&A + standby parsing (web v49) — pure logic.
   Privacy architecture: only the current query / pasted standby
   text is ever sent to the server. Member data, mobiles, BP and
   search history stay on this device; the client searches its
   own synced data with the intent the server returns.
   ============================================================ */
function aiConfig(control, lang) {
  const c = control || {};
  const raw = c.ai_enabled == null ? '' : String(c.ai_enabled).trim().toLowerCase();
  const enabled = !(raw === 'false' || raw === '0' || raw === 'no' || raw === 'off');
  const en = normalizeLang(lang) === 'en';
  const title = en
    ? (String(c.ai_title_en || '').trim() || 'AI Help')
    : (String(c.ai_title || '').trim() || 'AI সাহায্য');
  const sub = en
    ? (String(c.ai_sub_en || '').trim() || 'Ask a question, get a short answer')
    : (String(c.ai_sub || '').trim() || 'প্রশ্ন করুন, ছোট করে উত্তর পাবেন');
  return { enabled, title, sub };
}
/* --- Banglish / romanisation helpers (matching only) --- */
const BN_ROMAN = {
  'অ': 'a', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri',
  'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
  'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'ch',
  'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n', 'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh',
  'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n', 'প': 'p',
  'ফ': 'f', 'ব': 'b', 'ভ': 'bh', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l',
  'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h', 'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y',
  'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e',
  'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', 'ং': 'ng', 'ঃ': 'h', 'ঁ': '', '্': ''
};
const BN_CONSONANTS = 'কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহড়ঢ়য়';
const BN_SIGNS = 'ািীুূৃেৈোৌংঃঁ্\u09bc';
function romanizeBn(s) {
  const chars = Array.from(normalizeDigits(String(s == null ? '' : s)).toLowerCase().replace(/\u099b/g, '\u09b8'));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (BN_ROMAN[ch] != null) {
      out += BN_ROMAN[ch];
      /* Inherent vowel: a consonant not followed by a sign/hasant and
         not word-final carries an implicit "o" (রহিম -> rohim). */
      if (BN_CONSONANTS.includes(ch)) {
        const next = chars[i + 1];
        if (next && !BN_SIGNS.includes(next) && /[\u0980-\u09ff]/.test(next)) out += 'o';
      }
    } else if (ch === '\u09bc') {
      /* য় = য + ়: romanises as y (আনোয়ার -> anoyar), not j. */
      if (out.endsWith('j')) out = out.slice(0, -1) + 'y';
      else if (out.endsWith('d')) out = out.slice(0, -1) + 'r';
    } else if (/[a-z0-9]/.test(ch)) out += ch;
    else if (/\s/.test(ch)) out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}
const LATIN_NAME_VARIANTS = {
  hassan: 'hasan', hossain: 'hossain', hossein: 'hossain', hussein: 'hossain',
  hosen: 'hossain', hossan: 'hossain', hosain: 'hossain',
  mohammad: 'md', mohammed: 'md', muhammad: 'md', mohd: 'md', mohamad: 'md', mohammod: 'md',
  ahmad: 'ahmed', rohman: 'rahman', rohim: 'rahim', korim: 'karim', kodir: 'kader',
  aktar: 'akter', chowdhury: 'chowdhury', chaudhury: 'chowdhury', choudhury: 'chowdhury',
  sarker: 'sarkar', sarcar: 'sarkar', shaikh: 'sheikh', shaik: 'sheikh',
  mullah: 'molla', mollah: 'molla', qazi: 'kazi', noor: 'nur', deen: 'din',
  miah: 'mia', talukdar: 'talukder', bhuiya: 'bhuiyan', patwari: 'patwary',
  shikder: 'sikder', hawlader: 'howlader', ghazi: 'gazi', mandal: 'mondal',
  bishwas: 'biswas', haldar: 'halder', mazumder: 'majumder', mojumder: 'majumder',
  khandaker: 'khondoker', sirajul: 'serajul', anwar: 'anowar', anoar: 'anowar',
  sakib: 'shakib', shakil: 'sakil', tanveer: 'tanvir', zabed: 'jabed',
  rashel: 'rasel', russell: 'rasel', shohel: 'sohel', suman: 'sumon',
  roni: 'rony', rabi: 'robi', nobi: 'nabi', mahmood: 'mahmud', farook: 'faruk',
  umar: 'omar', usman: 'osman', yousuf: 'yusuf', sulaiman: 'solaiman',
  munir: 'monir', jahid: 'zahid', parveen: 'parvin', zakir: 'jakir',
  jakaria: 'zakaria', jaman: 'zaman', jamal: 'zamal', jalal: 'zalal'
};
function canonicalLatinToken(tok) {
  let t = String(tok == null ? '' : tok).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!t) return '';
  if (LATIN_NAME_VARIANTS[t]) return LATIN_NAME_VARIANTS[t];
  t = t.replace(/ph/g, 'f').replace(/q/g, 'k').replace(/v/g, 'b');
  if (LATIN_NAME_VARIANTS[t]) return LATIN_NAME_VARIANTS[t];
  return t;
}
function editDistance(a, b, cap) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > cap) return cap + 1;
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[lb];
}
const _nameTokenCache = {};
function nameTokensOf(name) {
  const key = String(name || '');
  if (_nameTokenCache[key]) return _nameTokenCache[key];
  const raw = normalizeSearchText(key).split(/[\s.,;|/\\()\-]+/).filter(Boolean);
  const roman = romanizeBn(key).split(' ').filter(Boolean).map(canonicalLatinToken);
  const latin = key.toLowerCase().split(/[\s.,;|/\\()\-]+/).filter(Boolean)
    .map(canonicalLatinToken).filter(Boolean);
  const out = { raw, roman: Array.from(new Set([...roman, ...latin])) };
  if (Object.keys(_nameTokenCache).length > 6000) {
    for (const k of Object.keys(_nameTokenCache)) delete _nameTokenCache[k];
  }
  _nameTokenCache[key] = out;
  return out;
}
/* Consonant skeleton for spelling-tolerant matching: হাছান/Hasan/
   Hasn/হাসন all reduce to hsn; আনোয়ার/Anowar/Anwar to anwr.
   Vowels and common letter variants (ch/sh/s, y/w, v/b, z/j) are
   folded, doubles collapsed. */
function nameSkeletonRaw(tok) {
  return String(tok || '').toLowerCase()
    .replace(/ch/g, 's').replace(/sh/g, 's').replace(/ph/g, 'f')
    .replace(/y/g, 'w').replace(/v/g, 'b').replace(/z/g, 'j')
    .replace(/[aeiou]/g, '')
    .replace(/(.)\1+/g, '$1');
}
/* Stage 14: skeleton of a name token is pure; cache it (the
   fuzzy branch recomputed it per member per keystroke). */
const _nameSkeletonCache = {};
function nameSkeleton(t) {
  const key = String(t || '');
  let v = _nameSkeletonCache[key];
  if (v != null) return v;
  v = nameSkeletonRaw(key);
  if (Object.keys(_nameSkeletonCache).length > 6000) {
    for (const k of Object.keys(_nameSkeletonCache)) {
      delete _nameSkeletonCache[k];
    }
  }
  _nameSkeletonCache[key] = v;
  return v;
}
/* 3 exact, 2 prefix/canonical/skeleton, 1 fuzzy, 0 no match. */
/* Stage 14: the query-side prep (normalise, romanise, skeleton,
   vowels) is a pure function of the token but was recomputed
   for every member (1,315x per keystroke). Cache it per token,
   bounded like _nameTokenCache. */
const _nameQueryCache = {};
function nameQueryPrep(q) {
  let prep = _nameQueryCache[q];
  if (prep) return prep;
  const cq = canonicalLatinToken(/[\u0980-\u09ff]/.test(q) ? romanizeBn(q) : q);
  prep = {
    nq: normalizeSearchText(q),
    cq,
    skel: cq ? nameSkeleton(cq) : '',
    qVowels: cq ? cq.replace(/[^aeiou]/g, '') : ''
  };
  if (Object.keys(_nameQueryCache).length > 500) {
    for (const k of Object.keys(_nameQueryCache)) delete _nameQueryCache[k];
  }
  _nameQueryCache[q] = prep;
  return prep;
}
function nameTokenScore(queryTok, name) {
  const q = String(queryTok || '').trim().toLowerCase();
  if (!q) return 0;
  const toks = nameTokensOf(name);
  const prep = nameQueryPrep(q);
  const nq = prep.nq;
  if (toks.raw.includes(nq)) return 3;
  if (nq.length >= 2 && toks.raw.some((t) => t.startsWith(nq))) return 2;
  const cq = prep.cq;
  if (!cq) return 0;
  if (toks.roman.includes(cq)) return 3;
  if (cq.length >= 3 && toks.roman.some((t) => t.startsWith(cq) || cq.startsWith(t))) return 2;
  const skel = prep.skel;
  const qVowels = prep.qVowels;
  if (skel.length >= 3 && toks.roman.some((t) => {
    if (nameSkeleton(t) !== skel || t[0] !== cq[0]) return false;
    /* হাসান (a-a) must not skeleton-match হোসেন (o-e): when the query
       carries vowels, the first vowel must agree. Vowel-less queries
       (Hasn) match any. */
    const tVowels = t.replace(/[^aeiou]/g, '');
    return !qVowels || !tVowels || qVowels[0] === tVowels[0];
  })) return 2;
  if (cq.length >= 4) {
    const cap = cq.length >= 8 ? 2 : 1;
    if (toks.roman.some((t) => Math.abs(t.length - cq.length) <= cap &&
        editDistance(cq, t, cap) <= cap)) return 1;
  }
  return 0;
}
const SEARCH_STOPWORDS = new Set([
  'er', 'ar', 'ache', 'ase', 'chai', 'dao', 'den', 'din', 'ki', 'ke', 'kar',
  'kothay', 'please', 'the', 'of', 'find', 'search', 'show', 'me', 'give',
  'person', 'member', 'lok', 'manus', 'manush', 'jon', 'ekjon', 'karo',
  'number', 'nambar', 'nombor', 'mobile', 'phone', 'contact', 'khujo',
  'khujun', 'dekhao', 'bolo', 'bolun', 'lagbe', 'dorkar', 'proyojon',
  'blood', 'rokto', 'group', 'donor', 'company', 'kompani',
  'নম্বর', 'নাম্বার', 'মোবাইল', 'ফোন', 'খুঁজুন', 'খুজুন', 'দেখাও', 'বলুন', 'বলো',
  'আছে', 'চাই', 'দাও', 'দিন', 'কি', 'কে', 'কার', 'কারো', 'কোথায়', 'সদস্য',
  'লোক', 'মানুষ', 'জন', 'একজন', 'দরকার', 'লাগবে', 'প্রয়োজন', 'রক্ত', 'গ্রুপ',
  'দাতা', 'কোম্পানী', 'কোম্পানি', 'এর', 'আর', 'ও', 'এবং', 'থেকে', 'জন্য',
  'brush', 'ব্রাশ', 'কং', 'constable', 'কনস্টেবল', 'bp', 'বিপি', 'batch', 'ব্যাচ'
]);
const SEARCH_SYNONYMS = {
  mi: ['mi', 'এমআই', 'মেডিকেল', 'medical'],
  medical: ['medical', 'মেডিকেল', 'এমআই', 'mi'],
  'মেডিকেল': ['মেডিকেল', 'medical', 'এমআই', 'mi'],
  'এমআই': ['এমআই', 'mi', 'মেডিকেল', 'medical'],
  thana: ['thana', 'থানা'], 'থানা': ['থানা', 'thana'],
  oc: ['oc', 'ওসি'], 'ওসি': ['ওসি', 'oc'],
  hospital: ['hospital', 'হাসপাতাল'], 'হাসপাতাল': ['হাসপাতাল', 'hospital'],
  control: ['control', 'কন্ট্রোল'], 'কন্ট্রোল': ['কন্ট্রোল', 'control'],
  demra: ['demra', 'ডেমরা'], 'ডেমরা': ['ডেমরা', 'demra'],
  police: ['police', 'পুলিশ'], 'পুলিশ': ['পুলিশ', 'police'],
  driver: ['driver', 'ড্রাইভার'], 'ড্রাইভার': ['ড্রাইভার', 'driver'],
  fire: ['fire', 'ফায়ার'], 'ফায়ার': ['ফায়ার', 'fire'],
  ambulance: ['ambulance', 'অ্যাম্বুলেন্স'], 'অ্যাম্বুলেন্স': ['অ্যাম্বুলেন্স', 'ambulance'],
  rab: ['rab', 'র‍্যাব'], cid: ['cid', 'সিআইডি'],
  dmp: ['dmp', 'ডিএমপি'], 'ডিএমপি': ['ডিএমপি', 'dmp'],
  pom: ['pom', 'পিওএম'], 'পিওএম': ['পিওএম', 'pom'],
  headquarters: ['headquarters', 'হেডকোয়ার্টার্স'],
  emergency: ['emergency', 'জরুরি'], 'জরুরি': ['জরুরি', 'emergency']
};
function synonymAlternatives(tok) {
  const t = String(tok || '').toLowerCase();
  return SEARCH_SYNONYMS[t] || [t];
}
function textTokenHit(haystack, tok) {
  const hay = String(haystack || '').toLowerCase();
  const nhay = normalizeSearchText(hay);
  for (const alt of synonymAlternatives(tok)) {
    if (!alt) continue;
    if (/^[a-z]{1,2}$/.test(alt)) {
      /* Short latin tokens (mi/oc) must match as a word, not inside
         "admin"/"office". */
      if (new RegExp('(^|[^a-z])' + alt + '([^a-z]|$)').test(hay)) return true;
    } else if (hay.includes(alt) || nhay.includes(normalizeSearchText(alt))) return true;
  }
  return false;
}
function normalizeBloodValue(v) {
  let s = normalizeDigits(String(v == null ? '' : v)).trim().toUpperCase()
    .replace(/\s+/g, '');
  s = s.replace(/POSITIVE|পজিটিভ/g, '+').replace(/NEGATIVE|নেগেটিভ/g, '-');
  s = s.replace(/^এবি/, 'AB').replace(/^এ/, 'A').replace(/^বি/, 'B').replace(/^ও/, 'O');
  const m = s.match(/^(AB|A|B|O)(\+|-)$/);
  return m ? m[1] + m[2] : '';
}
function normalizeCompanyValue(v) {
  const s = normalizeDigits(String(v == null ? '' : v)).trim().toLowerCase();
  if (!s) return '';
  if (/^(hq|head|হেড)/.test(s) || s.includes('হেড')) return 'HQ';
  const bn = { 'এ': 'A', 'বি': 'B', 'সি': 'C', 'ডি': 'D', 'ই': 'E' };
  for (const k of Object.keys(bn)) if (s.startsWith(k)) return bn[k];
  const m = s.match(/^([abcde])\b/) || s.match(/^([abcde])[- ]/) || s.match(/^([abcde])$/);
  return m ? m[1].toUpperCase() : '';
}
function companyMatches(comp, company) {
  const want = normalizeCompanyValue(company);
  if (!want) return true;
  const c = String(comp || '').trim();
  if (!c) return false;
  if (want === 'HQ') return c.startsWith('হেড') || /^hq/i.test(c);
  const bn = { A: 'এ', B: 'বি', C: 'সি', D: 'ডি', E: 'ই' }[want];
  return c.startsWith(bn) || new RegExp('^' + want + '[- ]', 'i').test(c) ||
    c.toUpperCase() === want;
}
function normalizeRankValue(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return '';
  if (s.includes('এএসআই') || s === 'asi' || s.includes('assistant sub')) return 'ASI';
  if (s.includes('এসআই') || s === 'si' || s.includes('sub inspector') || s.includes('sub-inspector')) return 'SI';
  if (s.includes('নায়েক') || s === 'nayek' || s === 'naik' || s === 'nayak') return 'NAYEK';
  if (s.includes('পরিদর্শক') || s.includes('inspector')) return 'INSPECTOR';
  if (s === 'কং' || s.includes('কনস্টেবল') || s === 'constable' || s === 'kong') return 'CONSTABLE';
  if (s === 'এসপি' || s === 'sp') return 'SP';
  if (s === 'এএসপি' || s === 'asp') return 'ASP';
  return '';
}
function rankMatches(rank, want) {
  const w = normalizeRankValue(want) || want;
  if (!w) return true;
  const r = String(rank || '');
  if (w === 'ASI') return r.includes('এএসআই') || /\basi\b/i.test(r);
  if (w === 'SI') return (r.includes('এসআই') && !r.includes('এএসআই')) || /\bsi\b/i.test(r);
  if (w === 'NAYEK') return r.includes('নায়েক') || /nayek|naik/i.test(r);
  if (w === 'INSPECTOR') return r.includes('পরিদর্শক') || /inspector/i.test(r);
  if (w === 'CONSTABLE') return r.trim() === 'কং' || r.includes('কনস্টেবল') || /constable/i.test(r);
  if (w === 'SP') return r.trim() === 'এসপি' || /\bsp\b/i.test(r);
  if (w === 'ASP') return r.trim() === 'এএসপি' || /\basp\b/i.test(r);
  return r.toLowerCase().includes(String(w).toLowerCase());
}
/* Local natural-language parse: works offline, never blocks the
   instant search, and mirrors the server intent shape. */
function parseLocalSearchIntent(rawQuery) {
  const q = normalizeDigits(String(rawQuery || '')).trim().toLowerCase();
  const tokens = q.split(/[\s,;|/\\()[\]{}:!?'"“”‘’]+/).map((t) => t.trim()).filter(Boolean);
  const out = {
    intent: 'general_search', name: '', nameTokens: [], brush: '', blood: '',
    company: '', rank: '', keywords: [], driver: false, emergency: false,
    application: false, phoneDigits: '', tokens
  };
  const used = new Set();
  const bloodLetters = { a: 'A', b: 'B', o: 'O', ab: 'AB', 'এ': 'A', 'বি': 'B', 'ও': 'O', 'এবি': 'AB' };
  const companyLetters = { a: 'A', b: 'B', c: 'C', d: 'D', e: 'E', 'এ': 'A', 'বি': 'B', 'সি': 'C', 'ডি': 'D', 'ই': 'E' };
  tokens.forEach((tok, i) => {
    const next = tokens[i + 1] || '';
    const prev = tokens[i - 1] || '';
    const bloodDirect = tok.match(/^(ab|a|b|o|এবি|এ|বি|ও)(\+|-)$/);
    if (bloodDirect && !out.blood) {
      out.blood = bloodLetters[bloodDirect[1]] + bloodDirect[2];
      used.add(i); return;
    }
    if (bloodLetters[tok] && /^(positive|negative|pos|neg|পজিটিভ|নেগেটিভ|\+|-)$/.test(next) && !out.blood) {
      out.blood = bloodLetters[tok] + (/negative|neg|নেগেটিভ|-/.test(next) ? '-' : '+');
      used.add(i); used.add(i + 1); return;
    }
    if (/^(company|kompani|কোম্পানী|কোম্পানি)$/.test(tok)) {
      const letter = companyLetters[prev] || companyLetters[next];
      if (letter && !out.company) {
        out.company = letter;
        used.add(i);
        used.add(companyLetters[prev] ? i - 1 : i + 1);
        return;
      }
      if (/^(hq|head|হেড|হেডঃ)$/.test(prev) && !out.company) {
        out.company = 'HQ'; used.add(i); used.add(i - 1); return;
      }
      used.add(i); return;
    }
    if (/^(hq|headquarters?)$/.test(tok) && !out.company) { out.company = 'HQ'; used.add(i); return; }
    const rank = normalizeRankValue(tok);
    if (rank && tokens.length > 1 && !out.rank) { out.rank = rank; used.add(i); return; }
    if (/^(driver|ড্রাইভার|ড্রাইঃ)$/.test(tok)) { out.driver = true; used.add(i); return; }
    if (/^(mi|এমআই|medical|মেডিকেল|emergency|জরুরি|thana|থানা|oc|ওসি|hospital|হাসপাতাল|control|কন্ট্রোল|ambulance|অ্যাম্বুলেন্স|fire|ফায়ার)$/.test(tok)) {
      out.emergency = true; return; /* keep as keyword */
    }
    if (/^(abedon|আবেদন|ছুটি|leave|ration|রেশন|দাড়ি)$/.test(tok)) {
      out.application = true; return;
    }
    if (/^\d+$/.test(tok)) {
      if (tok.length >= 7) { out.phoneDigits = tok; used.add(i); return; }
      if (tok.length >= 3 && !out.brush) { out.brush = tok; used.add(i); return; }
    }
    if (/^(কং|kong)$/.test(tok)) { used.add(i); return; }
  });
  tokens.forEach((tok, i) => {
    if (used.has(i) || SEARCH_STOPWORDS.has(tok)) return;
    if (/^(positive|negative|pos|neg|পজিটিভ|নেগেটিভ)$/.test(tok)) return;
    out.keywords.push(tok);
  });
  out.nameTokens = out.keywords.filter((t) =>
    !/^(mi|এমআই|medical|মেডিকেল|emergency|জরুরি|thana|থানা|oc|ওসি|hospital|হাসপাতাল|control|কন্ট্রোল|ambulance|অ্যাম্বুলেন্স|fire|ফায়ার|abedon|আবেদন|ছুটি|leave|ration|রেশন|দাড়ি)$/.test(t));
  out.name = out.nameTokens.join(' ');
  if (out.blood) out.intent = 'blood_donor';
  else if (out.driver) out.intent = 'driver';
  else if (out.emergency) out.intent = 'emergency';
  else if (out.application) out.intent = 'application';
  else if (out.brush || out.nameTokens.length) out.intent = 'find_member';
  else if (out.phoneDigits) out.intent = 'find_number';
  return out;
}
function scoreMemberIntent(m, parsed, ix) {
  if (!m || !parsed) return -1;
  const brushDigits = ix ? ix.brush : digitsOnly(m.brush);
  const brushExact = parsed.brush && brushDigits === parsed.brush;
  const brushPrefix = parsed.brush && brushDigits.startsWith(parsed.brush);
  if (!brushExact) {
    if (parsed.blood &&
        (ix ? ix.bloodNorm : normalizeBloodValue(m.blood)) !== parsed.blood) return -1;
    if (parsed.company && !companyMatches(m.comp, parsed.company)) return -1;
    if (parsed.rank && !rankMatches(m.rank, parsed.rank)) return -1;
  }
  let score = 0;
  let nameMatched = 0;
  for (const tok of parsed.nameTokens || []) {
    let s = nameTokenScore(tok, m.fullName || '');
    if (!s && m.batchTag && normalizeDigits(m.batchTag).toLowerCase() === tok) s = 2;
    if (!s && /^\d{2}$/.test(tok) && brushDigits.includes(tok)) s = 1;
    if (s) { nameMatched++; score += s * 12; }
  }
  const nameCount = (parsed.nameTokens || []).length;
  if (nameCount && !nameMatched && !brushExact && !parsed.phoneDigits) return -1;
  if (nameCount > 1 && nameMatched < nameCount && !brushExact) {
    /* Partial multi-token match: keep, but below full matches. */
    score -= (nameCount - nameMatched) * 18;
    if (score <= 0 && !parsed.blood && !parsed.company) return -1;
  }
  if (brushExact) score += 90;
  else if (brushPrefix) score += 35;
  else if (parsed.brush && nameCount) score -= 10;
  if (parsed.blood) score += 25;
  if (parsed.company) score += 20;
  if (parsed.rank) score += 15;
  if (parsed.phoneDigits && (ix ? ix.phones : (m.phones || []).map((p) => digitsOnly(p))).some((d) => d.includes(parsed.phoneDigits))) score += 70;
  else if (parsed.phoneDigits && !nameMatched && !brushExact) return -1;
  if (!nameCount && !parsed.brush && !parsed.blood && !parsed.company &&
      !parsed.rank && !parsed.phoneDigits) return -1;
  return score;
}
function scoreDriverIntent(dr, parsed) {
  if (!dr || !parsed) return -1;
  if ((parsed.blood || parsed.company) && !parsed.driver) return -1;
  let score = parsed.driver ? 30 : 0;
  let matched = 0;
  for (const tok of parsed.nameTokens || []) {
    const s = Math.max(nameTokenScore(tok, dr.name || ''),
      textTokenHit(dr.type || '', tok) ? 2 : 0);
    if (s) { matched++; score += s * 12; }
  }
  const code = digitsOnly(dr.code);
  if (parsed.brush && code === parsed.brush) score += 90;
  else if (parsed.brush && code.startsWith(parsed.brush)) score += 35;
  if (parsed.phoneDigits && (dr.phones || []).some((p) => digitsOnly(p).includes(parsed.phoneDigits))) score += 70;
  if (!matched && !(parsed.brush && code.startsWith(parsed.brush)) &&
      !(parsed.phoneDigits && score >= 70)) return -1;
  return score;
}
/* Server intent -> same local shape (sanitised, capped). */
function normalizeAiIntent(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 80);
  const keywords = (Array.isArray(r.keywords) ? r.keywords : [])
    .map((k) => str(k, 40)).filter(Boolean).slice(0, 8);
  const name = str(r.name, 80);
  const parsed = parseLocalSearchIntent(
    [name, ...keywords].join(' ') || str(r.corrected_query, 120));
  return {
    intent: str(r.intent, 30) || parsed.intent,
    name,
    nameTokens: name ? name.toLowerCase().split(/\s+/).filter(Boolean) : parsed.nameTokens,
    brush: digitsOnly(r.brush || '') || parsed.brush,
    blood: normalizeBloodValue(r.blood || '') || parsed.blood,
    company: normalizeCompanyValue(r.company || '') || parsed.company,
    rank: normalizeRankValue(r.rank || '') || parsed.rank,
    keywords,
    corrected_query: str(r.corrected_query, 120),
    driver: r.intent === 'driver' || parsed.driver,
    emergency: r.intent === 'emergency' || parsed.emergency,
    application: r.intent === 'application' || parsed.application,
    phoneDigits: parsed.phoneDigits,
    tokens: parsed.tokens
  };
}
function aiResultKey(r) {
  if (!r) return '';
  if (r.kind === 'member') return 'm:' + (r.member.id || digitsOnly(r.member.brush) || r.member.fullName);
  if (r.kind === 'driver') return 'd:' + (r.driver.id || digitsOnly(r.driver.code) || r.driver.name);
  if (r.kind === 'phonebook') return 'p:' + (r.entry.titleBn || '') + ':' + ((r.entry.phones || [])[0] || '');
  if (r.kind === 'emergency') return 'e:' + (r.emergency.title || '') + ':' + (r.emergency.number || '');
  return '';
}
/* Client-side search of synced data using an AI intent. */
function searchByAiIntent(data, book, emergencyList, rawIntent, cap) {
  const intent = normalizeAiIntent(rawIntent);
  const limit = cap == null ? 8 : cap;
  const scored = [];
  const memberParsed = Object.assign({}, intent, {
    nameTokens: intent.nameTokens.length ? intent.nameTokens
      : intent.keywords.filter((k) => !SEARCH_STOPWORDS.has(k.toLowerCase()))
  });
  if (intent.intent !== 'emergency' && intent.intent !== 'application') {
    for (const m of (data && data.members) || []) {
      const s = scoreMemberIntent(m, memberParsed);
      if (s >= 0) scored.push({ kind: 'member', member: m, score: s + 10, ai: true });
    }
  }
  if (intent.intent === 'driver' || intent.driver ||
      (intent.intent !== 'blood_donor' && intent.intent !== 'emergency')) {
    for (const dr of (data && data.drivers) || []) {
      const s = scoreDriverIntent(dr, memberParsed);
      if (s >= 0) scored.push({ kind: 'driver', driver: dr, score: s + (intent.driver ? 25 : 0), ai: true });
    }
  }
  const kwTokens = (intent.keywords.length ? intent.keywords
    : (intent.corrected_query || intent.name || '').toLowerCase().split(/\s+/))
    .map((t) => normalizeDigits(t).toLowerCase()).filter((t) => t && !SEARCH_STOPWORDS.has(t));
  if (intent.intent !== 'blood_donor' && kwTokens.length) {
    if (book && Array.isArray(book.entries)) {
      for (const e of book.entries) {
        const hay = e.search || [e.titleBn, e.titleEn].join(' ').toLowerCase();
        const hits = kwTokens.filter((t) => textTokenHit(hay, t) ||
          (digitsOnly(t).length >= 3 && (e.digits || '').includes(digitsOnly(t)))).length;
        if (hits === kwTokens.length || (kwTokens.length > 1 && hits >= kwTokens.length - 1 && intent.emergency)) {
          scored.push({ kind: 'phonebook', entry: e, score: 30 + hits * 10, ai: true });
        }
      }
    }
    for (const e of emergencyList || []) {
      const hay = [e.title, e.category, e.note, e.unit || ''].join(' ');
      const hits = kwTokens.filter((t) => textTokenHit(hay, t) ||
        (digitsOnly(t).length >= 3 && digitsOnly(e.number).includes(digitsOnly(t)))).length;
      if (hits === kwTokens.length) {
        scored.push({ kind: 'emergency', emergency: e, score: 35 + hits * 10, ai: true });
      }
    }
  }
  const kindRank = { member: 0, driver: 1, emergency: 2, phonebook: 3 };
  const seen = new Set();
  return scored
    .sort((a, b) => (b.score - a.score) || (kindRank[a.kind] - kindRank[b.kind]))
    .filter((r) => { const k = aiResultKey(r); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}
function mergeAiSuggestions(localResults, aiResults, cap) {
  const seen = new Set((localResults || []).map(aiResultKey));
  const out = [];
  for (const r of aiResults || []) {
    const k = aiResultKey(r);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(Object.assign({}, r, { ai: true }));
    if (out.length >= (cap == null ? 6 : cap)) break;
  }
  return out;
}
/* One search box per view (web v49): typing always searches locally
   first; AI enhancement auto-runs only when the query looks natural-
   language / messy / Banglish / misspelled, or local results are weak.
   A neat brush/mobile/name that local search already matches strongly
   never spends an AI call. localResults (members, or dialer result
   objects) lets the decision tell an exact name hit from a merely
   fuzzy one; without it the count-based fallback below applies. */
function aiSearchCandidateNames(r) {
  if (!r) return [];
  if (r.kind === 'member' && r.member) return [r.member.fullName || ''];
  if (r.kind === 'driver' && r.driver) return [r.driver.name || ''];
  if (r.kind === 'phonebook' && r.entry) return [r.entry.titleBn || '', r.entry.titleEn || ''];
  if (r.kind === 'emergency' && r.emergency) return [r.emergency.title || ''];
  return [r.fullName || r.name || ''];
}
function aiSearchCandidateBrush(r) {
  if (!r) return '';
  if (r.kind === 'member' && r.member) return digitsOnly(r.member.brush);
  if (r.kind === 'driver' && r.driver) return digitsOnly(r.driver.code);
  return digitsOnly(r.brush || r.code || '');
}
function shouldUseAiSearch(rawQuery, localCount, localResults) {
  const q = String(rawQuery || '').trim();
  if (q.length < 3) return false;
  /* Pure brush/mobile/BP/batch: local is exact, never AI. */
  if (/^[0-9০-৯+\s-]+$/.test(q)) return false;
  if (/^(কং|kong|brush|ব্রাশ)[\s/:-]*[0-9০-৯]+$/i.test(q)) return false;
  if (/^[0-9০-৯]{2}[a-z]?$/i.test(normalizeDigits(q))) return false; /* batch */
  const parsed = parseLocalSearchIntent(q);
  const naturalTokens = new Set([
    'er', 'ache', 'ase', 'chai', 'dao', 'den', 'kothay', 'khujo', 'khujun',
    'dekhao', 'bolo', 'bolun', 'lagbe', 'dorkar', 'proyojon', 'number',
    'nambar', 'nombor', 'mobile', 'phone', 'contact', 'how', 'who', 'where',
    'find', 'search', 'show', 'please', 'ke', 'kar',
    'আছে', 'চাই', 'দাও', 'কোথায়', 'খুঁজুন', 'খুজুন', 'দেখাও', 'বলুন', 'বলো',
    'নম্বর', 'নাম্বার', 'মোবাইল', 'ফোন', 'কার', 'কে', 'কিভাবে', 'কীভাবে',
    'দরকার', 'লাগবে', 'প্রয়োজন'
  ]);
  const natural = parsed.tokens.some((t) => naturalTokens.has(t));
  if (localCount === 0) return true; /* local weak/none: AI may correct it */
  if (natural && localCount < 8) return true;
  /* Name strength against the best local candidates: every name token
     exact/prefix/canonical (>=2) on one candidate (brush matching too,
     when typed) is a neat name search — no AI. Only-fuzzy/partial
     tokens mean misspelled/Banglish/messy — AI enhancement helps. */
  const nameTokens = (parsed.nameTokens || []).filter((t) => !/^\d+$/.test(t));
  if (nameTokens.length && Array.isArray(localResults) && localResults.length) {
    const strong = localResults.slice(0, 8).some((r) => {
      if (parsed.brush && aiSearchCandidateBrush(r) !== parsed.brush) return false;
      const names = aiSearchCandidateNames(r).filter(Boolean);
      return names.length && nameTokens.every((tok) =>
        names.some((name) => nameTokenScore(tok, name) >= 2));
    });
    if (strong) return false;
    if (localCount < 8) return true;
    return false;
  }
  if (parsed.tokens.length >= 3 && localCount < 5) return true;
  if (parsed.tokens.length >= 2 && localCount < 3 && !parsed.blood && !parsed.company) return true;
  return false;
}
/* --- Search history (on-device only) --- */
function normalizeSearchHistory(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const q = typeof item === 'string' ? item.trim()
      : String((item && item.q) || '').trim();
    if (!q || seen.has(q.toLowerCase())) continue;
    seen.add(q.toLowerCase());
    out.push({
      q: q.slice(0, 120),
      count: Math.max(1, Number(item && item.count) || 1),
      last: Number(item && item.last) || 0
    });
  }
  return out.slice(0, 30);
}
function addSearchHistory(list, query, now) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return normalizeSearchHistory(list);
  const t = now == null ? Date.now() : now;
  const rest = normalizeSearchHistory(list)
    .filter((x) => x.q.toLowerCase() !== q.toLowerCase());
  const prev = normalizeSearchHistory(list)
    .find((x) => x.q.toLowerCase() === q.toLowerCase());
  return [{ q, count: (prev ? prev.count : 0) + 1, last: t }, ...rest].slice(0, 30);
}
function searchHistorySuggestions(list, limit) {
  const items = normalizeSearchHistory(list);
  const cap = limit == null ? 8 : limit;
  const recent = items.slice().sort((a, b) => b.last - a.last).slice(0, 4);
  const frequent = items.filter((x) => x.count >= 2)
    .sort((a, b) => (b.count - a.count) || (b.last - a.last));
  const out = [];
  const seen = new Set();
  for (const x of [...recent, ...frequent, ...items]) {
    if (seen.has(x.q.toLowerCase())) continue;
    seen.add(x.q.toLowerCase());
    out.push(Object.assign({}, x, { frequent: x.count >= 2 }));
    if (out.length >= cap) break;
  }
  return out;
}
/* --- AI Q&A: person-info questions stay local --- */
function detectPersonInfoQuery(rawQuery) {
  const q = normalizeDigits(String(rawQuery || '')).trim();
  const low = q.toLowerCase();
  const parsed = parseLocalSearchIntent(q);
  const numberIntent = /(নম্বর|নাম্বার|মোবাইল|ফোন|number|nambar|mobile|phone|contact|যোগাযোগ)/i.test(low);
  const whoIntent = /(কার|কে আছে|কে হবে|who|kar|ke ache)/i.test(low) ||
    parsed.tokens.includes('কে') || parsed.tokens.includes('ke');
  if (parsed.brush && (numberIntent || whoIntent || parsed.nameTokens.length)) {
    return { person: true, query: q };
  }
  if (parsed.blood && (whoIntent || numberIntent || /(দাতা|donor|আছে|ache)/i.test(low))) {
    return { person: true, query: q };
  }
  if (numberIntent && parsed.nameTokens.length &&
      !/^(mi|এমআই|medical|মেডিকেল|thana|থানা|oc|ওসি|hospital|হাসপাতাল|control|কন্ট্রোল|emergency|জরুরি|999)$/i
        .test(parsed.nameTokens[0] || '')) {
    return { person: true, query: q };
  }
  if (parsed.driver && parsed.nameTokens.length) return { person: true, query: q };
  if (whoIntent && parsed.nameTokens.length && !parsed.application) {
    return { person: true, query: q };
  }
  if (/^\d{3,6}$/.test(q)) return { person: true, query: q };
  return { person: false, query: q };
}
function normalizeAiChat(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.filter((m) => m && (m.role === 'user' || m.role === 'ai') &&
      String(m.text || '').trim())
    .map((m) => ({ role: m.role, text: String(m.text).trim().slice(0, 2800),
      error: Boolean(m.error), at: Number(m.at) || 0,
      sources: Array.isArray(m.sources)
        ? m.sources.map((x) => String(x).slice(0, 160)).slice(0, 6) : [] }))
    .slice(-40);
}
function addAiChatMessage(list, role, text, opts) {
  const o = opts || {};
  return normalizeAiChat([...normalizeAiChat(list),
    { role, text, error: Boolean(o.error),
      at: o.at == null ? Date.now() : o.at, sources: o.sources }]);
}
/* --- Voice search + favourites + AI application (web v51) --- */
/* Bengali first: bn-BD recognises Bengali and common English/Banglish
   words; English UI uses en-US. The recognised text goes into the
   same single search box, so neat/messy handling is unchanged. */
function voiceLangFor(lang) { return normalizeLang(lang) === 'en' ? 'en-US' : 'bn-BD'; }
function voiceTranscriptFromEvent(event) {
  const results = event && event.results ? Array.from(event.results) : [];
  let finalText = '';
  let interimText = '';
  results.forEach((r) => {
    const alt = r && r[0] ? String(r[0].transcript || '') : '';
    if (!alt) return;
    if (r.isFinal) finalText += alt; else interimText += alt;
  });
  return (finalText || interimText).replace(/\s+/g, ' ').trim();
}
/* Favourites: brush numbers only, on this device, keyed per logged-in
   brush so two members sharing a phone keep separate lists. */
const FAVOURITES_KEY = 'pomeast_favourites_v1';
function favouritesKey(brush) {
  const b = digitsOnly(brush || '');
  return b ? FAVOURITES_KEY + '_' + b : FAVOURITES_KEY;
}
function normalizeFavourites(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  list.forEach((v) => {
    const b = digitsOnly(v && typeof v === 'object' ? v.brush : v);
    if (b && !out.includes(b)) out.push(b);
  });
  return out.slice(0, 200);
}
function toggleFavourite(list, brush) {
  const b = digitsOnly(brush || '');
  const cur = normalizeFavourites(list);
  if (!b) return cur;
  return cur.includes(b) ? cur.filter((x) => x !== b) : [...cur, b];
}
function favouriteMembers(members, favBrushes, query) {
  const favs = normalizeFavourites(favBrushes);
  const byBrush = new Map((members || []).map((m) => [digitsOnly(m.brush), m]));
  const ordered = favs.map((b) => byBrush.get(b)).filter(Boolean);
  const q = String(query || '').trim();
  if (!q) return ordered;
  const qd = digitsOnly(q);
  const nq = normalizeSearchText(q);
  return ordered.filter((m) =>
    String(m.fullName || '').toLowerCase().includes(q.toLowerCase()) ||
    (nq && normalizeSearchText(m.fullName || '').includes(nq)) ||
    (qd && digitsOnly(m.brush).includes(qd)) ||
    String(m.comp || '').includes(q));
}
/* AI application draft response -> {subject, body} or null. Accepts
   {subject,body} and {draft:{subject,body}} so client/server can
   evolve independently; anything else is a graceful failure. */
function normalizeAiApplicationDraft(data) {
  if (!data || data.ok !== true) return null;
  const src = data.draft && typeof data.draft === 'object' ? data.draft : data;
  const subject = String(src.subject || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const body = String(src.body || '').trim().slice(0, 4000);
  if (!subject || !body) return null;
  return { subject, body };
}
/* --- Daily weather + kit (web v51) ---
   Fixed Dhaka/Demra coordinates, Open-Meteo free no-key forecast.
   No location permission, no tracking. Weekday/date always in
   Asia/Dhaka regardless of the phone's timezone. */
const WEATHER_LAT = 23.72;
const WEATHER_LON = 90.45;
const WEATHER_ENABLED_KEY = 'pomeast_weather_enabled_v1';
const WEATHER_DISMISS_KEY = 'pomeast_weather_dismissed_v1';
const WEATHER_CACHE_KEY = 'pomeast_weather_cache_v1';
const WEATHER_NOTIFIED_KEY = 'pomeast_weather_notified_v1';
const WEATHER_NOTIF_ASKED_KEY = 'pomeast_weather_notif_asked_v1';
const BN_WEEKDAYS = { Sunday: 'রবিবার', Monday: 'সোমবার', Tuesday: 'মঙ্গলবার',
  Wednesday: 'বুধবার', Thursday: 'বৃহস্পতিবার', Friday: 'শুক্রবার',
  Saturday: 'শনিবার' };
function dhakaParts(date) {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka', weekday: 'long',
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(d);
    const get = (type) => {
      const p = parts.find((x) => x.type === type);
      return p ? p.value : '';
    };
    return { weekdayEn: get('weekday'),
      dateKey: get('year') + '-' + get('month') + '-' + get('day') };
  } catch (e) {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
      'Thursday', 'Friday', 'Saturday'];
    return { weekdayEn: names[d.getDay()],
      dateKey: d.toISOString().slice(0, 10) };
  }
}
function dhakaWeekday(date, lang) {
  const en = dhakaParts(date).weekdayEn;
  return normalizeLang(lang) === 'en' ? en : (BN_WEEKDAYS[en] || en);
}
function weatherConditionLabel(code, lang) {
  const c = Number(code);
  const bn = normalizeLang(lang) !== 'en';
  if (c === 0) return bn ? 'রোদ' : 'Sunny';
  if (c === 1 || c === 2) return bn ? 'আংশিক মেঘলা' : 'Partly cloudy';
  if (c === 3) return bn ? 'মেঘলা' : 'Cloudy';
  if (c === 45 || c === 48) return bn ? 'কুয়াশা' : 'Fog';
  if (c >= 51 && c <= 57) return bn ? 'গুঁড়ি গুঁড়ি বৃষ্টি' : 'Drizzle';
  if (c >= 61 && c <= 67) return bn ? 'বৃষ্টি' : 'Rain';
  if (c >= 71 && c <= 77) return bn ? 'তুষারপাত' : 'Snow';
  if (c >= 80 && c <= 82) return bn ? 'বৃষ্টির ঝাপটা' : 'Rain showers';
  if (c >= 95 && c <= 99) return bn ? 'বজ্রসহ বৃষ্টি' : 'Thunderstorm';
  return bn ? 'স্বাভাবিক' : 'Normal';
}
/* Kit keys in priority order; labels live in UI_TEXTS (kit_*). */
function weatherKitKeys(weather) {
  const w = weather || {};
  const code = Number(w.code);
  const rainProb = Number(w.rainProb) || 0;
  const precip = Number(w.precipMm) || 0;
  const tempMax = Number(w.tempMax);
  const tempMin = Number(w.tempMin);
  const keys = [];
  const rainy = rainProb >= 50 || precip >= 1 ||
    (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99);
  const heavyRain = rainProb >= 80 || precip >= 10 ||
    code === 65 || code === 67 || code === 82 ||
    (code >= 95 && code <= 99);
  if (rainy) keys.push('raincoat', 'umbrella');
  if (heavyRain) keys.push('extra_socks');
  if (code === 45 || code === 48) keys.push('reflective_vest');
  if ((Number.isFinite(tempMin) && tempMin <= 16) ||
      (Number.isFinite(tempMax) && tempMax <= 20)) keys.push('warm_clothes');
  if (Number.isFinite(tempMax) && tempMax >= 34) keys.push('water_bottle');
  if (!keys.length) keys.push('normal_kit', 'water_bottle');
  return keys.slice(0, 4);
}
function parseOpenMeteo(json) {
  if (!json || typeof json !== 'object') return null;
  const cur = json.current || {};
  const daily = json.daily || {};
  const first = (arr) => (Array.isArray(arr) && arr.length ? arr[0] : null);
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v))
    ? null : Number(v));
  const weather = {
    code: num(first(daily.weather_code) != null
      ? first(daily.weather_code) : cur.weather_code),
    temp: num(cur.temperature_2m),
    tempMax: num(first(daily.temperature_2m_max)),
    tempMin: num(first(daily.temperature_2m_min)),
    rainProb: num(first(daily.precipitation_probability_max)),
    precipMm: num(first(daily.precipitation_sum)),
    windKmh: num(cur.wind_speed_10m)
  };
  if (weather.code == null && weather.tempMax == null) return null;
  return weather;
}
/* "স্যার, আজ বৃহস্পতিবার। আবহাওয়া: ...। সঙ্গে নিন: রেইনকোট, ছাতা।"
   weather=null is the offline fallback: weekday + generic kit. */
function weatherIconVariant(weather) {
  if (!weather) return 'cloud';
  const code = Number(weather.code);
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'thunder';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code === 0 || code === 1) return 'sun';
  return 'cloud';
}
function weatherIconHtml(variant) {
  const v = variant || 'cloud';
  if (v === 'sun') {
    return '<span class="wx wx-sun" aria-hidden="true"><span class="wx-rays"></span><span class="wx-core"></span></span>';
  }
  if (v === 'rain' || v === 'thunder') {
    return '<span class="wx wx-rain" aria-hidden="true"><span class="wx-cloud"></span>' +
      '<span class="wx-drop d1"></span><span class="wx-drop d2"></span><span class="wx-drop d3"></span>' +
      (v === 'thunder' ? '<span class="wx-bolt"></span>' : '') + '</span>';
  }
  if (v === 'fog') {
    return '<span class="wx wx-fog" aria-hidden="true"><span class="wx-cloud"></span>' +
      '<span class="wx-fogline f1"></span><span class="wx-fogline f2"></span></span>';
  }
  if (v === 'snow') {
    return '<span class="wx wx-snow" aria-hidden="true"><span class="wx-cloud"></span>' +
      '<span class="wx-flake d1"></span><span class="wx-flake d2"></span><span class="wx-flake d3"></span></span>';
  }
  return '<span class="wx wx-cloudonly" aria-hidden="true"><span class="wx-cloud"></span></span>';
}
function formatWeatherMessage(date, weather, lang) {
  const bn = normalizeLang(lang) !== 'en';
  const weekday = dhakaWeekday(date, lang);
  const kit = weatherKitKeys(weather)
    .map((k) => uiText(lang, 'kit_' + k)).join(', ');
  const fogAdvice = weather && (Number(weather.code) === 45 ||
    Number(weather.code) === 48)
    ? (bn ? ' কুয়াশায় সাবধানে চলাচল করুন।' : ' Move carefully in the fog.')
    : '';
  if (!weather) {
    return bn
      ? 'স্যার, আজ ' + weekday + '। আবহাওয়ার তথ্য এখন পাওয়া যাচ্ছে না। সঙ্গে নিন: ' + kit + '।'
      : 'Sir, today is ' + weekday + '. Weather information is unavailable right now. Please take: ' + kit + '.';
  }
  const cond = weatherConditionLabel(weather.code, lang);
  const fmt = (v) => (bn ? toBnDigits(Math.round(v)) : String(Math.round(v)));
  const tempPart = weather.tempMin != null && weather.tempMax != null
    ? (bn ? ', তাপমাত্রা ' + fmt(weather.tempMin) + '–' + fmt(weather.tempMax) + '°সে'
          : ', ' + fmt(weather.tempMin) + '–' + fmt(weather.tempMax) + '°C')
    : '';
  const rainPart = weather.rainProb != null
    ? (bn ? ', বৃষ্টির সম্ভাবনা ' + fmt(weather.rainProb) + '%'
          : ', rain chance ' + fmt(weather.rainProb) + '%')
    : '';
  return bn
    ? 'স্যার, আজ ' + weekday + '। আবহাওয়া: ' + cond + tempPart + rainPart +
      '। সঙ্গে নিন: ' + kit + '।' + fogAdvice
    : 'Sir, today is ' + weekday + '. Weather: ' + cond + tempPart +
      rainPart + '. Please take: ' + kit + '.' + fogAdvice;
}
/* --- Profile photos (web v51) ---
   A member may upload/change/remove ONLY their own photo; it then
   shows on everyone's phone. Member information itself stays
   locked (Owner Control only) — the profile card points to the
   developer for info changes. Photos are compressed on-device to
   max 320px JPEG, target <60KB, cached in localStorage, and fall
   back to the default police avatar offline / when none is set. */
const PROFILE_PHOTOS_KEY = 'pomeast_profile_photos_v1';
const PROFILE_PHOTO_MAX_PX = 320;
const PROFILE_PHOTO_TARGET_BYTES = 60 * 1024;
function normalizeProfilePhotos(raw) {
  const out = {};
  const put = (brush, url, updatedAt) => {
    const b = digitsOnly(brush || '').replace(/^0+/, '');
    const u = String(url || '').trim();
    if (b && (/^https:\/\//.test(u) ||
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u))) {
      out[b] = { url: u, updatedAt: String(updatedAt || '') };
    }
  };
  if (Array.isArray(raw)) {
    raw.forEach((r) => {
      if (r && typeof r === 'object') {
        put(r.brush, r.url, r.updated_at || r.updatedAt);
      }
    });
  } else if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach((b) => {
      const v = raw[b];
      if (typeof v === 'string') put(b, v, '');
      else if (v && typeof v === 'object') {
        put(b, v.url, v.updated_at || v.updatedAt);
      }
    });
  }
  return out;
}
function profilePhotoUrl(photos, brush) {
  const b = digitsOnly(brush || '').replace(/^0+/, '');
  const entry = photos && b ? photos[b] : null;
  return entry && entry.url ? entry.url : '';
}
function escapeAttrText(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
/* ---- Smart Profile Card (master upgrade stage 1) ----
   Pure presentation logic mirroring Android SmartProfileCard: only
   already-shown fields, blank fields omitted, batch labelled once.
   Rank/brush stays in the card header, never repeated in the grid. */
const PROFILE_HONORIFICS = new Set(['মোঃ', 'মো.', 'মো', 'মোহাম্মদ', 'মুহাম্মদ',
  'জনাব', 'মিস', 'মিসেস', 'ডা.', 'ডাঃ', 'md', 'md.', 'mohammad', 'muhammad',
  'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'dr', 'dr.']);
function profileInitials(name) {
  const words = String(name || '').trim().split(/[\s\-]+/)
    .map((w) => w.replace(/^[.,()]+|[.,()]+$/g, ''))
    .filter((w) => w && !PROFILE_HONORIFICS.has(w.toLowerCase()));
  return words.slice(0, 2).map((w) => {
    const m = w.match(/^[^\p{L}]*\p{L}\p{M}*/u);
    return m ? m[0].replace(/^[^\p{L}]+/u, '') : '';
  }).join('').toUpperCase();
}
function batchCoreText(tag) {
  let t = String(tag || '').trim();
  if (t.length >= 2 && t[0] === '(' && t[t.length - 1] === ')') {
    t = t.slice(1, -1).trim();
  }
  t = t.replace(/^(ব্যাচ|batch)\s*[:：-]?\s*/i, '');
  if (t.length >= 2 && t[0] === '(' && t[t.length - 1] === ')') {
    t = t.slice(1, -1).trim();
  }
  return t.replace(/^[()]+|[()]+$/g, '').trim();
}
function batchDisplayText(tag, lang) {
  const core = batchCoreText(tag);
  if (!core) return '';
  return (normalizeLang(lang) === 'en' ? 'Batch ' : 'ব্যাচ ') +
    fmtDigits(core, lang);
}
function profileCardFields(m) {
  const member = m || {};
  const out = [];
  const company = companyDisplay(member.comp);
  if (company) out.push({ key: 'company', value: company });
  const batch = batchCoreText(member.batchTag);
  if (batch) out.push({ key: 'batch', value: batch });
  const blood = String(member.blood || '').trim();
  if (blood) out.push({ key: 'blood', value: blood });
  const bp = digitsOnly(member.bp || '');
  if (bp) out.push({ key: 'bp', value: bp });
  const joined = String(member.joinDate || '').trim();
  if (joined) out.push({ key: 'joined', value: joined });
  return out;
}
/* Stage 1b subtitle (owner-approved demo): "কং/৯৫৬১ (২৬) ·
   ‘সি’ কোম্পানি" — rank/brush label passed in (it lives in the
   browser scope), batch in parentheses, company. Blank parts
   omitted, never a dangling separator. */
function batchChipText(tag, lang) {
  const core = batchCoreText(tag);
  if (!core) return '';
  return (normalizeLang(lang) === 'en' ? 'Batch (' : 'ব্যাচ (') +
    fmtDigits(core, lang) + ')';
}
function smartCompanyText(comp) {
  /* Mirror Android BengaliUtils.qcCompany: ‘সি’ কোম্পানি. */
  const c = companyDisplay(comp).replace(/কোম্পানী/g, 'কোম্পানি');
  const match = c.match(/^(বি|সি|ডি|এ|ই)\s/);
  return match ? '‘' + match[1] + '’' + c.slice(match[1].length) : c;
}
function smartCardSubtitle(rankBrush, m, lang) {
  const member = m || {};
  const rb = String(rankBrush || '').trim();
  const head0 = rb === '—' ? '' : rb;
  const batch = batchCoreText(member.batchTag);
  const head = head0 && batch
    ? head0 + ' (' + fmtDigits(batch, lang) + ')'
    : head0 || (batch ? '(' + fmtDigits(batch, lang) + ')' : '');
  return [head, smartCompanyText(member.comp)].filter(Boolean).join(' - ');
}
/* Stage 1c doctor-style badge pill: "কং/৯৫৬১ (২৬)" — rank/brush
   plus batch in parentheses, above the name; company becomes the
   subtitle line under the name. Blank parts omitted. */
function smartBadgeText(rankBrush, m, lang) {
  const member = m || {};
  const rb = String(rankBrush || '').trim();
  const head0 = rb === '—' ? '' : rb;
  const batch = batchCoreText(member.batchTag);
  if (head0 && batch) return head0 + ' (' + fmtDigits(batch, lang) + ')';
  return head0 || (batch ? '(' + fmtDigits(batch, lang) + ')' : '');
}
/* Member avatar: uploaded photo when present (rank insignia chip
   kept), otherwise the default police cartoon — or, on the Smart
   Profile Card (opts.initials), a graceful initials disc. */
function memberAvatarHtml(member, sizeClass, photos, opts) {
  const m = member || {};
  const url = profilePhotoUrl(photos, m.brush);
  if (!url && opts && opts.initials) {
    const kind = rankBadgeKind(m.rank);
    const chip = kind
      ? `<span class="rank-insignia" data-rank-badge="${kind}">${insigniaSvg(kind)}</span>`
      : '';
    const initials = profileInitials(m.fullName) || '?';
    return `<span class="police-avatar initials-avatar${sizeClass ? ' ' + sizeClass : ''}" aria-hidden="true">` +
      `<span class="initials-text">${escapeAttrText(initials)}</span>${chip}</span>`;
  }
  if (!url) return policeAvatarHtml(m.rank, sizeClass);
  const kind = rankBadgeKind(m.rank);
  const chip = kind
    ? `<span class="rank-insignia" data-rank-badge="${kind}">${insigniaSvg(kind)}</span>`
    : '';
  return `<span class="police-avatar has-photo${sizeClass ? ' ' + sizeClass : ''}" aria-hidden="true">` +
    `<img class="profile-photo-img" src="${escapeAttrText(url)}" alt="" loading="lazy" decoding="async" ` +
    `onerror="this.parentNode.classList.remove('has-photo');this.remove()">` +
    `${POLICE_CARTOON_SVG}${chip}</span>`;
}
/* Center-crop square target size for compression. */
function photoCropSize(width, height, maxPx) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const max = Number(maxPx) || PROFILE_PHOTO_MAX_PX;
  const side = Math.min(w, h);
  if (!side) return { sx: 0, sy: 0, side: 0, out: 0 };
  return {
    sx: Math.floor((w - side) / 2),
    sy: Math.floor((h - side) / 2),
    side,
    out: Math.min(side, max)
  };
}
function dataUrlBytes(dataUrl) {
  const s = String(dataUrl || '');
  const comma = s.indexOf(',');
  const b64 = comma === -1 ? s : s.slice(comma + 1);
  const padding = (b64.match(/=+$/) || [''])[0].length;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - padding);
}
/* Returns '' when acceptable, else a UI_TEXTS key for the error. */
function validatePhotoFile(file) {
  if (!file) return 'photo_wrong_type';
  const type = String(file.type || '');
  if (type && !type.startsWith('image/')) return 'photo_wrong_type';
  if (Number(file.size) > 15 * 1024 * 1024) return 'photo_too_large';
  return '';
}
/* ============================================================
   Long-press menu + back-to-top (web v51)
   Press-and-hold a member card / number -> small menu: copy info
   (existing copy-info format), copy number, call, WhatsApp.
   Plain tap is unchanged; no vibration.
   ============================================================ */
/* Search match highlighting: escape first, then wrap the matched
   substring in <mark>. Bengali digits and ছ/স-style variants are
   normalised 1:1 so indices map back to the original text. */
/* Expanded user manual Q&A (web v51): simple words, BN + EN.
   Public help only — no owner-control details. */
const MANUAL_QA = [
  { q: ['লগইন কিভাবে করবো?', 'How do I log in?'],
    a: ['নিজের মোবাইল নম্বর দিন, তারপর কং/ব্রাশ নম্বর দিয়ে লগইন বাটনে চাপ দিন।',
        'Type your mobile number, then your constable/brush number, and tap Login.'] },
  { q: ['কারো নম্বর কিভাবে খুঁজবো?', 'How do I find someone\'s number?'],
    a: ['হোমের সার্চ বাক্সে নাম, কং নম্বর বা মোবাইল নম্বর লিখুন। বানান একটু ভুল হলেও চলবে — যেমন হাসন বা Hasn লিখলেও হাছান আসবে।',
        'Type a name, brush or mobile number in the search box. Slight spelling mistakes are OK — Hasn still finds Hasan.'] },
  { q: ['মুখে বলে খোঁজা যায়?', 'Can I search by voice?'],
    a: ['সার্চ বাক্সের মাইক বাটনে চাপ দিয়ে নাম বলুন। লেখা বাক্সে এসে নিজে নিজে খুঁজবে। আবার চাপ দিলে বন্ধ হবে।',
        'Tap the mic in the search box and say the name. Tap again to cancel.'] },
  { q: ['ডায়ালার কিভাবে ব্যবহার করবো?', 'How do I use the dialer?'],
    a: ['ডায়ালার ট্যাবে নাম বা যেকোনো নম্বর লিখুন — সদস্য, ড্রাইভার, ফোনবুক সব একসাথে আসবে। নম্বরে চাপ দিলে কল হবে।',
        'In the Dialer tab type a name or any number — members, drivers and phonebook together. Tap a number to call.'] },
  { q: ['পুলিশ ফোনবুক কোথায়?', 'Where is the police phonebook?'],
    a: ['নিচের ফোনবুক ট্যাবে সব ইউনিটের নম্বর আছে। থানা, হাসপাতাল, MI লিখে খুঁজলেও আসবে।',
        'The Phonebook tab has every unit\'s numbers. Search thana, hospital or MI too.'] },
  { q: ['স্ট্যান্ডবাই লিস্ট কিভাবে বানাবো?', 'How do I make a standby list?'],
    a: ['এক বাক্সে কং নম্বর কমা দিয়ে বা এক লাইনে একজন করে লিখুন। নাম-নম্বর মেশানো এলোমেলো লেখা পেস্ট করলেও অ্যাপ বুঝে সাজিয়ে দেবে। তারপর দিন/রাত বেছে তালিকা তৈরি করুন, Save করুন, WhatsApp-এ শেয়ার করুন।',
        'Write brush numbers with commas or one per line in the one box. Messy pasted name+number text is understood too. Then create, Save, and share on WhatsApp.'] },
  { q: ['আবেদন কিভাবে করবো?', 'How do I make an application?'],
    a: ['আবেদন অংশে পছন্দের আবেদন (রেশন, দাড়ি, গরহাজির/অতিবাস হাজির…) বেছে তথ্য পূরণ করুন, তারপর PDF/JPG/প্রিন্ট করুন।',
        'Pick an application (ration, beard, গরহাজির/অতিবাস হাজির…), fill in your details, then PDF/JPG/print.'] },
  { q: ['AI আবেদন কি?', 'What is AI Application?'],
    a: ['আবেদন অংশে AI আবেদন বেছে সহজ কথায় কারণ লিখুন — AI সুন্দর ভাষায় আবেদন লিখে দেবে। লেখা বদলে নিতে পারবেন, তারপর PDF/JPG/প্রিন্ট।',
        'Choose AI Application, write your reason in simple words, and AI drafts it formally. Edit it, then PDF/JPG/print.'] },
  { q: ['নতুন আবেদন এলে আপডেট লাগবে?', 'Do new applications need an app update?'],
    a: ['না। নতুন আবেদন যোগ হলে আপডেট ছাড়াই আবেদনসমূহতে চলে আসবে — অ্যাপ খুললে বা Sync করলে দেখা যাবে। ইন্টারনেট না থাকলে আগের আবেদনগুলোই চলবে।',
        'No. When a new application is added it appears in Applications without an update — open the app or tap Sync to see it. Without internet, the previous applications keep working.'] },
  { q: ['পছন্দের মানুষ কিভাবে রাখবো (ফেভারিট)?', 'How do I keep favourites?'],
    a: ['কারো কার্ডে তারকা (★) চাপ দিন। পছন্দের তালিকা আপডেট ট্যাবে থাকবে — সেখান থেকে কল/কপি করা যাবে।',
        'Tap the star on a person\'s card. Your favourites live in the Update tab — call or copy from there.'] },
  { q: ['নিজের ছবি কিভাবে দেবো?', 'How do I add my photo?'],
    a: ['আপডেট ট্যাবে নিজের প্রোফাইলে ছবি আপলোড করুন। ছবি সবার ফোনে দেখাবে। বদলানো বা মুছে ফেলাও যাবে।',
        'Upload your photo from your profile in the Update tab. It shows on everyone\'s phone; you can change or remove it.'] },
  { q: ['আমার তথ্য ভুল আছে, বদলাবো কিভাবে?', 'My information is wrong — how do I fix it?'],
    a: ['নিজের তথ্য নিজে বদলানো যায় না। আপডেট ট্যাবে "তথ্য পরিবর্তনের জন্য ডেভেলপারকে জানান" চাপ দিয়ে জানান।',
        'You cannot edit your own information. Tap "Tell the developer to change information" in the Update tab.'] },
  { q: ['আবহাওয়ার খবর কোথায় পাবো?', 'Where is the weather news?'],
    a: ['প্রতিদিন হোমে স্যারের আবহাওয়া কার্ড আসবে — বার, আবহাওয়া আর কি মালামাল নেবেন। না চাইলে আপডেট ট্যাব থেকে বন্ধ করুন।',
        'A daily weather card on Home says the weekday, weather and what kit to take. Turn it off in the Update tab.'] },
  { q: ['নোটিফিকেশন কোথায় দেখবো?', 'Where do I see notifications?'],
    a: ['আপডেট ট্যাবে নোটিফিকেশন আছে। নতুন থাকলে আপডেট আইকনে লাল সংখ্যা দেখাবে।',
        'Notifications are in the Update tab. A red count on the Update icon means new ones.'] },
  { q: ['নতুন তথ্য কিভাবে আনবো?', 'How do I get new information?'],
    a: ['পেজটা আঙুল দিয়ে নিচে টেনে ছেড়ে দিন — নতুন তথ্য এসে যাবে।',
        'Pull the page down and release — new information will load.'] },
  { q: ['তথ্য কপি কিভাবে করবো?', 'How do I copy information?'],
    a: ['কারো কার্ড চেপে ধরে রাখুন — তথ্য কপি, নম্বর কপি, কল, WhatsApp আসবে। কপি বাটন দিয়েও পুরো তথ্য কপি হয়।',
        'Press and hold a card — copy info, copy number, call, WhatsApp. The copy button copies full info too.'] },
  { q: ['ইন্টারনেট না থাকলে চলবে?', 'Does it work without internet?'],
    a: ['হ্যাঁ। আগের তথ্য ফোনে থাকে, খোঁজা ও কল চলবে। নতুন তথ্য আনতে ইন্টারনেট লাগবে।',
        'Yes. Saved information stays on the phone for search and calls. Internet is needed for new information.'] },
  { q: ['অ্যাপ আপডেট কিভাবে করবো?', 'How do I update the app?'],
    a: ['আপডেট ট্যাবে নতুন সংস্করণ থাকলে জানাবে। ওয়েব অ্যাপ নিজে নিজে নতুন হয়ে যায় — পেজ আবার খুললেই হবে।',
        'The Update tab tells you about new versions. The web app refreshes itself when reopened.'] },
  { q: ['ভাষা আর থিম (রং) কিভাবে বদলাবো?', 'How do I change language and theme?'],
    a: ['আপডেট ট্যাবে বাংলা/English আর Light/Dark বেছে নিন।',
        'Choose Bengali/English and Light/Dark in the Update tab.'] },
  { q: ['সমস্যা হলে কাকে জানাবো?', 'Who do I tell if there is a problem?'],
    a: ['উপরে ডেভেলপারের ছবিতে চাপ দিয়ে মেসেজ বা WhatsApp করুন।',
        'Tap the developer photo at the top to message or WhatsApp.'] }
];
function manualQaFor(lang) {
  const i = normalizeLang(lang) === 'en' ? 1 : 0;
  return MANUAL_QA.map((item) => ({ q: item.q[i], a: item.a[i] }));
}
function highlightMatch(text, query) {
  const raw = String(text == null ? '' : text);
  const q = String(query == null ? '' : query).trim();
  if (!raw || q.length < 2) return escapeAttrText(raw);
  const norm = (s) => normalizeSearchText(normalizeDigits(s).toLowerCase());
  const hay = norm(raw);
  const needle = norm(q);
  if (!needle || hay.length !== raw.length) return escapeAttrText(raw);
  const idx = hay.indexOf(needle);
  if (idx < 0) return escapeAttrText(raw);
  return escapeAttrText(raw.slice(0, idx)) + '<mark class="match-hl">' +
    escapeAttrText(raw.slice(idx, idx + needle.length)) + '</mark>' +
    escapeAttrText(raw.slice(idx + needle.length));
}
function whatsappNumber(phone) {
  const d = digitsOnly(phone);
  if (!d) return '';
  if (d.startsWith('880')) return d;
  if (d.startsWith('01')) return '88' + d;
  if (d.startsWith('1') && d.length === 10) return '880' + d;
  return d;
}
function longPressAttrs(name, phone, info) {
  return ' data-lp-name="' + escapeAttrText(name || '') + '"' +
    ' data-lp-phone="' + escapeAttrText(phone || '') + '"' +
    ' data-lp-info="' + escapeAttrText(info || '') + '"';
}
function lpCopy(text) {
  const en = (() => {
    try { return localStorage.getItem('pomeast_lang_v1') === 'en'; }
    catch (e) { return false; }
  })();
  const done = () => {
    const toastEl = document.getElementById('toast');
    if (toastEl) {
      toastEl.textContent = en ? 'Copied' : 'কপি হয়েছে';
      toastEl.classList.add('show');
      setTimeout(() => toastEl.classList.remove('show'), 2200);
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => {});
  }
}
let lpTimer = null;
let lpTarget = null;
let lpFiredAt = 0;
function closeLongPressMenu() {
  const menu = document.getElementById('lp-menu');
  if (!menu || menu.hidden) return;
  menu.classList.add('closing');
  setTimeout(() => {
    menu.hidden = true;
    menu.classList.remove('closing');
  }, 160);
}
function openLongPressMenu(data) {
  const menu = document.getElementById('lp-menu');
  if (!menu) return;
  menu.dataset.lpPhone = data.phone || '';
  menu.dataset.lpInfo = data.info || '';
  const title = document.getElementById('lp-title');
  if (title) title.textContent = [data.name, data.phone].filter(Boolean).join(' · ');
  menu.querySelectorAll('[data-lp-action]').forEach((btn) => {
    const act = btn.dataset.lpAction;
    btn.disabled = (act !== 'copy-info' && !data.phone) ||
      (act === 'copy-info' && !data.info);
  });
  menu.hidden = false;
}
function bindLongPress() {
  const main = document.getElementById('main');
  if (!main || main.dataset.lpBound) return;
  main.dataset.lpBound = '1';
  const cancel = () => {
    if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    lpTarget = null;
  };
  const start = (e) => {
    const el = e.target && e.target.closest
      ? e.target.closest('[data-lp-phone],[data-lp-info]') : null;
    if (!el) return;
    if (e.target.closest('input, textarea, select')) return;
    cancel();
    lpTarget = el;
    const sx = e.touches ? e.touches[0].clientX : e.clientX;
    const sy = e.touches ? e.touches[0].clientY : e.clientY;
    lpTimer = setTimeout(() => {
      lpTimer = null;
      lpFiredAt = Date.now();
      openLongPressMenu({
        name: el.dataset.lpName || '',
        phone: el.dataset.lpPhone || '',
        info: el.dataset.lpInfo || ''
      });
    }, 550);
    lpTarget._lpStart = { x: sx, y: sy };
  };
  const move = (e) => {
    if (!lpTimer || !lpTarget || !lpTarget._lpStart) return;
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    if (Math.abs(cx - lpTarget._lpStart.x) > 12 ||
        Math.abs(cy - lpTarget._lpStart.y) > 12) cancel();
  };
  main.addEventListener('touchstart', start, { passive: true });
  main.addEventListener('touchmove', move, { passive: true });
  main.addEventListener('touchend', cancel);
  main.addEventListener('touchcancel', cancel);
  main.addEventListener('mousedown', start);
  main.addEventListener('mousemove', move);
  main.addEventListener('mouseup', cancel);
  main.addEventListener('contextmenu', (e) => {
    if (e.target.closest && e.target.closest('[data-lp-phone],[data-lp-info]')) {
      e.preventDefault();
    }
  });
  /* A fired long-press must not also trigger the plain tap. */
  main.addEventListener('click', (e) => {
    if (Date.now() - lpFiredAt < 700 &&
        !(e.target.closest && e.target.closest('#lp-menu'))) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  const menu = document.getElementById('lp-menu');
  if (menu && !menu.dataset.bound) {
    menu.dataset.bound = '1';
    menu.addEventListener('click', (e) => {
      if (e.target === menu) { closeLongPressMenu(); return; }
      const btn = e.target.closest('[data-lp-action]');
      if (!btn || btn.disabled) return;
      const phone = menu.dataset.lpPhone || '';
      const info = menu.dataset.lpInfo || '';
      const act = btn.dataset.lpAction;
      closeLongPressMenu();
      if (act === 'copy-info') lpCopy(info);
      else if (act === 'copy-number') lpCopy(phone);
      else if (act === 'call' && phone) window.location.href = 'tel:' + phone;
      else if (act === 'whatsapp' && phone) {
        window.open('https://wa.me/' + whatsappNumber(phone), '_blank');
      }
    });
  }
}
/* Stage 14: scroll handlers run at most once per frame
   (rAF-coalesced). Before, every scroll event read
   scrollHeight (forced layout) + toggled classes, several
   times per frame on a low-end phone. Thresholds unchanged. */
function rafScrollHandler(fn) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    const run = () => { queued = false; fn(); };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      run();
    }
  };
}
function bindListEndBounce() {
  if (document.body.dataset.endBounceBound) return;
  document.body.dataset.endBounceBound = '1';
  let lastY = window.scrollY || 0;
  let cooling = false;
  window.addEventListener('scroll', rafScrollHandler(() => {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const down = y > lastY;
    lastY = y;
    if (!down || cooling || max <= 0 || y < max - 2) return;
    cooling = true;
    const main = document.getElementById('main');
    if (main) {
      main.classList.remove('list-end-bounce');
      void main.offsetWidth;
      main.classList.add('list-end-bounce');
      setTimeout(() => main.classList.remove('list-end-bounce'), 500);
    }
    setTimeout(() => { cooling = false; }, 900);
  }), { passive: true });
}
function bindBackToTop() {
  const btn = document.getElementById('back-to-top');
  if (!btn || btn.dataset.bound) return;
  btn.dataset.bound = '1';
  const update = () => {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    btn.classList.toggle('show', y > 600);
  };
  window.addEventListener('scroll', rafScrollHandler(update),
    { passive: true });
  update();
  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}
/* Header shrink decision (web v51): scroll down past 90 compacts,
   scroll up or near top restores; hysteresis avoids jitter. */
function headerCompactState(scrollY, lastY, compact) {
  const y = Number(scrollY) || 0;
  const dy = y - (Number(lastY) || 0);
  if (y <= 40) return false;
  if (dy > 6 && y > 90) return true;
  if (dy < -6) return false;
  return Boolean(compact);
}
function bindHeaderShrink() {
  const bar = document.querySelector('.topbar');
  if (!bar || bar.dataset.shrinkBound) return;
  bar.dataset.shrinkBound = '1';
  let lastY = window.scrollY || 0;
  let compact = false;
  window.addEventListener('scroll', rafScrollHandler(() => {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    compact = headerCompactState(y, lastY, compact);
    lastY = y;
    bar.classList.toggle('compact', compact);
  }), { passive: true });
}
/* Pull-to-refresh decision (web v51): only a clearly vertical pull
   at the very top of a main screen arms a refresh; everything else
   is normal scroll / horizontal swipe. */
const PULL_REFRESH_THRESHOLD = 72;
function pullRefreshDecision(opts) {
  const o = opts || {};
  const views = ['home', 'phonebook', 'manage', 'standby', 'search',
    'gallery'];
  if (!views.includes(o.view)) return 'ignore';
  if ((Number(o.scrollTop) || 0) > 0) return 'ignore';
  const dy = Number(o.dy) || 0;
  const dx = Number(o.dx) || 0;
  if (dy <= 8 || dy < Math.abs(dx) * 1.5) return 'ignore';
  return dy >= PULL_REFRESH_THRESHOLD ? 'refresh' : 'pull';
}
/* --- Standby list parsing (AI entries + local fallback) --- */
const STANDBY_LABEL_WORDS = new Set([
  'কং', 'kong', 'constable', 'কনস্টেবল', 'brush', 'ব্রাশ', 'নম্বর', 'নাম্বার',
  'number', 'standby', 'স্ট্যান্ডবাই', 'list', 'লিস্ট', 'day', 'night', 'ডে',
  'নাইট', 'তারিখ', 'date', 'serial', 'সিরিয়াল', 'নং', 'no', 'name', 'নাম'
]);
function parseStandbyTextLocal(rawText) {
  const text = normalizeDigits(String(rawText || ''))
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ');
  const entries = [];
  const seen = new Set();
  const push = (brush, name, raw) => {
    const b = digitsOnly(brush || '');
    const n = String(name || '').replace(/\s+/g, ' ').trim();
    if (!b && !n) return;
    const key = b ? 'b:' + b : 'n:' + n.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ brush: b, name: n, raw: String(raw || '').trim() });
  };
  for (const lineRaw of text.split(/\n+/)) {
    const line = lineRaw.replace(/^\s*\d{1,3}\s*[.)]\s*/, ' ').trim();
    if (!line) continue;
    /* Segments (one person each) split on , ; | / and friends; any
       other sign (@ # * + = _ : . । - …) between numbers/names is a
       plain token separator, so a brush list in ANY neat separator
       style parses locally. Empty segments are ignored, so double
       commas / leading / trailing separators are harmless. */
    const segments = line.split(/[,;|/\\•·\t،؛]+/).map((s) => s.trim()).filter(Boolean);
    for (const segment of segments) {
      const isHeader = /(day|night|standby|ডে|নাইট|স্ট্যান্ডবাই)/i.test(segment);
      const seg = segment.replace(/^\s*\(?\d{1,3}\s*[.)]\s*/, ' ')
        .replace(/[-–—@#$%^*+=_~`<>?!&"':：.।()[\]{}]+/g, ' ');
      const tokens = seg.split(/\s+/).map((t) => t.replace(/^[()[\]{}:：]+|[()[\]{}:：]+$/g, ''))
        .filter((t) => t && !STANDBY_LABEL_WORDS.has(t.toLowerCase().replace(/\/$/, '')));
      let nameParts = [];
      let pendingBrush = '';
      const flush = () => {
        if (pendingBrush || nameParts.length) {
          push(pendingBrush, nameParts.join(' '), segment);
        }
        nameParts = []; pendingBrush = '';
      };
      for (const tok of tokens) {
        const clean = tok.replace(/^কং\//, '').replace(/\/$/, '');
        if (/^\d+$/.test(clean)) {
          if (clean.length < 3) {
            /* Serial / shift numbers (Day Standby 01) are not brushes,
               but a standalone short number in the list itself is kept
               (unmatched in preview) instead of silently dropped. */
            if (!isHeader && !nameParts.length && !pendingBrush) pendingBrush = clean;
            else if (!isHeader && (nameParts.length || pendingBrush)) {
              flush(); pendingBrush = clean;
            }
          } else if (clean.length >= 7) {
            /* Phone-like number: never silently drop it. */
            flush();
            push('', clean, segment);
          } else if (pendingBrush && !nameParts.length) {
            push(pendingBrush, '', segment);
            pendingBrush = clean;
          } else if (pendingBrush && nameParts.length) {
            flush();
            pendingBrush = clean;
          } else if (nameParts.length) {
            push(clean, nameParts.join(' '), segment);
            nameParts = [];
          } else {
            pendingBrush = clean;
          }
        } else if (/[a-zA-Z\u0980-\u09ff]/.test(clean)) {
          nameParts.push(clean);
        }
      }
      flush();
    }
  }
  return entries;
}
function normalizeStandbyEntries(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const e of list) {
    const brush = digitsOnly(e && e.brush || '');
    const name = String((e && e.name) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!brush && !name) continue;
    const key = brush ? 'b:' + brush : 'n:' + name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ brush, name, raw: String((e && e.raw) || '').trim() });
  }
  return out.slice(0, 200);
}
function matchStandbyEntries(entries, members) {
  const list = members || [];
  const byBrush = new Map();
  for (const m of list) {
    const k = brushKey(m.brush);
    if (k && !byBrush.has(k)) byBrush.set(k, m);
  }
  return normalizeStandbyEntries(entries).map((e) => {
    if (e.brush && byBrush.has(brushKey(e.brush))) {
      const member = byBrush.get(brushKey(e.brush));
      const nameOk = !e.name || e.name.toLowerCase().split(/\s+/)
        .some((t) => nameTokenScore(t, member.fullName || '') >= 2);
      return Object.assign({}, e, { member, matched: true, ambiguous: false,
        candidates: [], nameMismatch: !nameOk });
    }
    if (e.name) {
      const toks = e.name.toLowerCase().split(/\s+/).filter(Boolean);
      const scored = list.map((m) => {
        const scores = toks.map((t) => nameTokenScore(t, m.fullName || ''));
        const all = scores.every((s) => s >= 2);
        const total = scores.reduce((a, b) => a + b, 0);
        return { m, all, total };
      }).filter((x) => x.all && brushKey(x.m.brush))
        .sort((a, b) => b.total - a.total);
      if (scored.length === 1 ||
          (scored.length > 1 && scored[0].total > scored[1].total && toks.length > 1)) {
        return Object.assign({}, e, { member: scored[0].m, matched: true,
          ambiguous: false, candidates: [], nameMismatch: false });
      }
      if (scored.length > 1) {
        return Object.assign({}, e, { member: null, matched: false,
          ambiguous: true, candidates: scored.slice(0, 3).map((x) => x.m),
          nameMismatch: false });
      }
    }
    return Object.assign({}, e, { member: null, matched: false,
      ambiguous: false, candidates: [], nameMismatch: false });
  });
}

/* One standby input, one create button (web v50): a brush-number
   list in ANY neat separator style (commas incl. double commas,
   newlines, spaces, slashes, dashes, semicolons, pipes, other signs,
   Bengali digits, কং/ prefix, mixed/leading/trailing separators)
   builds 100% locally and instantly — NO AI call, NO processing UI,
   works offline. An unknown well-formed brush in such a list is NOT
   a reason to call AI: it shows in the local preview as unmatched
   (fix/remove/candidates). Names that local matching resolves
   uniquely are local too. AI is called only for genuinely messy
   input: unresolved / ambiguous / name-mismatched name entries, or
   words the local parser could not parse at all.
   allMatched = every entry cleanly resolved (typed brush, when
   given, is the matched member's brush) -> generate directly;
   otherwise (still local) -> show the local preview immediately.
   Pure + unit-tested; never invents or drops an entry. */
function analyzeStandbyInput(rawText, members) {
  const text = String(rawText || '').trim();
  const entries = parseStandbyTextLocal(text);
  const matched = matchStandbyEntries(entries, members);
  const codes = [];
  for (const e of matched) {
    if (!e.matched || !e.member) continue;
    const c = brushKey(e.member.brush);
    if (c && !codes.includes(c)) codes.push(c);
  }
  const allMatched = matched.length > 0 && matched.every((e) =>
    e.matched && e.member && !e.ambiguous && !e.nameMismatch &&
    (!e.brush || brushKey(e.brush) === brushKey(e.member.brush)));
  if (!text) {
    return { needsAi: false, reason: 'empty', entries, matched, codes: [], allMatched: false };
  }
  if (!entries.length) {
    const hasAlnum = /[0-9a-zA-Z\u0980-\u09ff]/.test(normalizeDigits(text));
    return { needsAi: hasAlnum, reason: 'unparsed', entries, matched, codes: [], allMatched: false };
  }
  /* A digit-only "name" is a phone-like number kept as an unmatched
     entry — still a numbers list, still local, never AI. */
  const needsAi = matched.some((e) => e.ambiguous || e.nameMismatch ||
    (!e.matched && Boolean(e.name) && !/^\d+$/.test(e.name)));
  return { needsAi, reason: needsAi ? 'messy' : (allMatched ? 'neat' : 'local-preview'),
    entries, matched, codes: needsAi ? [] : codes, allMatched };
}
/* Merge AI-matched entries with the local parse so a person the AI
   missed is never dropped: AI order wins, local-only entries are
   re-inserted at their original serial position. */
function mergeStandbyPreview(localMatched, aiMatched) {
  const result = (aiMatched || []).slice();
  const represented = (local) => result.some((e) =>
    (local.member && e.member &&
      brushKey(local.member.brush) === brushKey(e.member.brush)) ||
    (local.brush && e.brush && brushKey(local.brush) === brushKey(e.brush)) ||
    (local.name && e.name &&
      local.name.toLowerCase() === e.name.toLowerCase()));
  (localMatched || []).forEach((local, i) => {
    if (!represented(local)) result.splice(Math.min(i, result.length), 0, local);
  });
  return result;
}

/* Stage 14 (performance): per-member search fields (lowercase /
   normalised name+haystack, brush/BP/phone digits, blood) were
   rebuilt for all ~1,315 members on every debounced keystroke
   (~20-27ms/call measured on desktop; several frames on a
   low-end phone). Cache them per member object in a WeakMap:
   a sync replaces member objects, so stale entries vanish with
   them and results are byte-identical. */
const _memberIndexCache =
  typeof WeakMap !== 'undefined' ? new WeakMap() : null;
function memberSearchIndex(m) {
  if (!m || typeof m !== 'object') return null;
  let ix = _memberIndexCache ? _memberIndexCache.get(m) : null;
  if (ix) return ix;
  const hay = [m.fullName, m.rank, m.comp, m.batchTag, m.joinDate, m.blood]
    .join(' ').toLowerCase();
  ix = {
    name: String(m.fullName || '').toLowerCase(),
    hay,
    nName: normalizeSearchText(m.fullName || ''),
    nHay: normalizeSearchText(hay),
    brush: digitsOnly(m.brush),
    bp: digitsOnly(m.bp),
    phones: (m.phones || []).map((ph) => digitsOnly(ph)),
    bloodUpper: m.blood ? String(m.blood).toUpperCase() : '',
    bloodNorm: normalizeBloodValue(m.blood)
  };
  if (_memberIndexCache) _memberIndexCache.set(m, ix);
  return ix;
}
function searchMembers(members, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return members.slice();
  const qDigits = digitsOnly(q);
  const nq = normalizeSearchText(q);
  const parsed = parseLocalSearchIntent(q);
  const structured = Boolean(parsed.blood || parsed.company || parsed.rank ||
    parsed.brush || parsed.driver || parsed.tokens.length > 1);
  const scored = [];
  members.forEach((m, idx) => {
    const ix = memberSearchIndex(m);
    const name = ix.name;
    const hay = ix.hay;
    const nName = ix.nName;
    const nHay = ix.nHay;
    let score = -1;
    if (name.startsWith(q)) score = 100;
    else if (qDigits && ix.brush === qDigits) score = 90;
    else if (nq && nName.startsWith(nq)) score = 85;
    else if (name.includes(q)) score = 80;
    else if (qDigits && ix.brush.includes(qDigits)) score = 70;
    else if (nq && nName.includes(nq)) score = 65;
    else if (qDigits.length >= 3 && ix.phones.some((d) => d.includes(qDigits))) score = 60;
    else if (qDigits.length >= 5 && ix.bp.includes(qDigits)) score = 55;
    else if (ix.bloodUpper && ix.bloodUpper === q.toUpperCase()) score = 50;
    else if (hay.includes(q)) score = 40;
    else if (nq && nHay.includes(nq)) score = 35;
    /* Smart local layer: Banglish/Bengali normalisation, fuzzy name
       tokens and blood/company/rank/brush intent (offline). */
    const intentScore = scoreMemberIntent(m, parsed, ix);
    if (structured) {
      if (intentScore < 0) {
        /* A structured filter (blood/company/...) that this member
           fails excludes them even on a loose text hit, unless the
           brush matches exactly. */
        if (!(parsed.brush && digitsOnly(m.brush) === parsed.brush)) score = -1;
      } else {
        score = Math.max(score, 30 + intentScore);
      }
    } else if (intentScore >= 0) {
      score = Math.max(score, Math.min(64, 20 + intentScore));
    }
    if (score >= 0) scored.push({ m, score, idx });
  });
  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  return scored.map((x) => x.m);
}

/* Cross-source dialer search: members + drivers + police phonebook.
   Query may be a name (bn/en), brush/code number, or any phone number
   (Bengali digits normalised). Exact brush/code/phone hits rank first,
   then name hits. Returns at most `cap` results plus true total. */
const DIALER_SEARCH_CAP = 60;
function searchDialerAll(data, book, rawQuery, cap) {
  const limit = cap == null ? DIALER_SEARCH_CAP : cap;
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return { total: 0, results: [] };
  const qDigits = digitsOnly(q);
  const nq = normalizeSearchText(q);
  const parsed = parseLocalSearchIntent(q);
  const scored = [];
  const phoneScore = (phones, preDigited) => {
    if (qDigits.length < 3) return -1;
    let best = -1;
    for (const ph of phones || []) {
      const d = preDigited ? ph : digitsOnly(ph);
      if (d === qDigits) best = Math.max(best, 95);
      else if (d.startsWith(qDigits)) best = Math.max(best, 75);
      else if (d.includes(qDigits)) best = Math.max(best, 55);
    }
    return best;
  };
  for (const m of (data && data.members) || []) {
    const ix = memberSearchIndex(m);
    const name = ix.name;
    const brush = ix.brush;
    let score = phoneScore(ix.phones, true);
    if (qDigits && brush === qDigits) score = Math.max(score, 100);
    else if (qDigits && brush.startsWith(qDigits)) score = Math.max(score, 80);
    else if (qDigits && brush.includes(qDigits)) score = Math.max(score, 60);
    if (name.startsWith(q) || (nq && ix.nName.startsWith(nq))) score = Math.max(score, 85);
    else if (name.includes(q) || (nq && ix.nName.includes(nq))) score = Math.max(score, 65);
    if (qDigits.length >= 5 && ix.bp.includes(qDigits)) score = Math.max(score, 50);
    const intentScore = scoreMemberIntent(m, parsed, ix);
    if (parsed.blood || parsed.company || parsed.rank) {
      score = intentScore >= 0 ? Math.max(score, 30 + intentScore) : -1;
      if (parsed.brush && brush === parsed.brush) score = Math.max(score, 100);
    } else if (intentScore >= 0) {
      score = Math.max(score, Math.min(88, 25 + intentScore));
    }
    if (score >= 0) scored.push({ kind: 'member', member: m, score });
  }
  for (const dr of (data && data.drivers) || []) {
    const name = (dr.name || '').toLowerCase();
    const code = digitsOnly(dr.code);
    let score = phoneScore(dr.phones);
    if (qDigits && code === qDigits) score = Math.max(score, 100);
    else if (qDigits && code.startsWith(qDigits)) score = Math.max(score, 80);
    else if (qDigits && code.includes(qDigits)) score = Math.max(score, 60);
    if (name.startsWith(q) || (nq && normalizeSearchText(name).startsWith(nq))) score = Math.max(score, 85);
    else if (name.includes(q) || (nq && normalizeSearchText(name).includes(nq))) score = Math.max(score, 65);
    const intentScore = scoreDriverIntent(dr, parsed);
    if (intentScore >= 0) {
      score = Math.max(score, Math.min(96, 25 + intentScore + (parsed.driver ? 15 : 0)));
    } else if (parsed.blood || parsed.company) {
      score = -1;
    }
    if (score >= 0) scored.push({ kind: 'driver', driver: dr, score });
  }
  const kwTokens = parsed.keywords.length ? parsed.keywords : parsed.tokens;
  if (!parsed.blood && !parsed.company) {
    for (const e of (data && data.emergency) || []) {
      let score = -1;
      const d = digitsOnly(e.number);
      if (qDigits.length >= 3 && d === qDigits) score = 95;
      else if (qDigits.length >= 3 && d.includes(qDigits)) score = 55;
      const hay = [e.title, e.category, e.note, e.unit || ''].join(' ');
      if (kwTokens.length && kwTokens.every((t) => textTokenHit(hay, t))) {
        score = Math.max(score, parsed.emergency ? 82 : 60);
      }
      if (score >= 0) scored.push({ kind: 'emergency', emergency: e, score });
    }
    if (book && Array.isArray(book.entries)) {
      for (const e of book.entries) {
        let score = e.phoneDigits
          ? phoneScore(e.phoneDigits, true) : phoneScore(e.phones);
        const tBn = e.titleBnLower != null
          ? e.titleBnLower : e.titleBn.toLowerCase();
        const tEn = e.titleEnLower != null
          ? e.titleEnLower : e.titleEn.toLowerCase();
        if (tBn.startsWith(q) || tEn.startsWith(q)) score = Math.max(score, 85);
        else if (tBn.includes(q) || tEn.includes(q) ||
                 (nq && (e.titleBnNorm != null
                   ? e.titleBnNorm : normalizeSearchText(tBn)).includes(nq))) score = Math.max(score, 65);
        else if (e.search.includes(q) || (nq && e.searchNorm.includes(nq))) score = Math.max(score, 45);
        if (kwTokens.length && kwTokens.length !== parsed.tokens.length || parsed.emergency) {
          if (kwTokens.length && kwTokens.every((t) => textTokenHit(e.search, t))) {
            score = Math.max(score, parsed.emergency ? 80 : 62);
          }
        }
        if (score >= 0) scored.push({ kind: 'phonebook', entry: e, score });
      }
    }
  }
  const kindRank = { member: 0, driver: 1, emergency: 2, phonebook: 3 };
  scored.sort((a, b) => (b.score - a.score) || (kindRank[a.kind] - kindRank[b.kind]));
  return { total: scored.length, results: scored.slice(0, limit) };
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
  if (!c) return '';
  const bn = { 'এ': 'A', 'বি': 'B', 'সি': 'C', 'ডি': 'D', 'ই': 'E',
    'এফ': 'F', 'জি': 'G', 'এইচ': 'H' };
  for (const k of Object.keys(bn)) {
    if (c === k || c.startsWith(k + ' ') || c.startsWith(k + 'কোম্পানি') ||
        c.startsWith('‘' + k + '’') || c.startsWith("'" + k + "'")) {
      return bn[k] + '- Company';
    }
  }
  if (c.startsWith('হেড')) return 'HQ- Company';
  const en = c.match(/^['‘]?([A-Za-z])['’]?[\s-]*(company|কোম্পানি)/i) ||
    c.match(/^([A-Za-z])$/);
  if (en) return en[1].toUpperCase() + '- Company';
  if (/hq|head\s*quarter/i.test(c)) return 'HQ- Company';
  return c;
}
/* Owner's WhatsApp serial format (2026-12-20), used identically
   for preview, copy and share:
     1. এসআই(সঃ)/37356 মোঃ সেলিম রেজা -
     01731505729 ( C- Company )
   English digits, company letter in English, extra numbers each
   on their own line, no number -> company line only. */
function standbyEntryBody(member, brushDigits) {
  if (!member) return 'কং/' + brushDigits + ' -\nনম্বর নেই';
  const rank = String(member.rank || 'কং').trim() || 'কং';
  const brush = digitsOnly(member.brush) || digitsOnly(brushDigits);
  const head = rank + (brush ? '/' + brush : '') + ' ' +
    String(member.fullName || '').trim();
  const phones = (member.phones || []).map((ph) => digitsOnly(ph))
    .filter(Boolean);
  const label = standbyCompanyLabel(member.comp);
  const compPart = label ? '( ' + label + ' )' : '';
  if (!phones.length && !compPart) return head.trim();
  const lines = [head.trim() + ' -'];
  if (phones.length) {
    phones.forEach((ph, i) => {
      const last = i === phones.length - 1;
      lines.push(ph + (last
        ? (compPart ? ' ' + compPart : '')
        : ','));
    });
  } else {
    lines.push(compPart);
  }
  return lines.join('\n');
}
/* Preview entries -> WhatsApp copy lines. Unmatched entries are
   NEVER dropped: a wrong brush (or an unresolved name) stays in
   the list marked নম্বর নেই, so copy always copies the whole list
   (owner order 2026-12-30). */
function standbyPreviewEntryBody(entry) {
  const e = entry || {};
  if (e.matched && e.member) {
    return standbyEntryBody(e.member, brushKey(e.member.brush));
  }
  if (e.brush) return standbyEntryBody(null, digitsOnly(e.brush));
  const label = String(e.name || e.raw || '').trim();
  return (label || '—') + ' -\nনম্বর নেই';
}
function standbyPreviewCopyText(title, entries) {
  return formatStandbyText(title, (entries || []).map((e, i) =>
    (i + 1) + '. ' + standbyPreviewEntryBody(e)));
}
function formatStandbyText(title, entries) {
  const head = String(title || 'স্ট্যান্ডবাই লিস্ট').trim();
  return head + '\n\n' + (entries || []).join('\n\n');
}
function generateStandbyList(codes, members) {
  const byBrush = new Map();
  for (const m of members || []) {
    const key = digitsOnly(m.brush);
    if (key && !byBrush.has(key)) byBrush.set(key, m);
  }
  return (codes || []).map((brushDigits, index) => {
    const member = byBrush.get(brushDigits) || null;
    const formattedLineWithoutNumber = standbyEntryBody(member, brushDigits);
    return {
      orderOneBased: index + 1, brushDigits, member, formattedLineWithoutNumber,
      fullCopyLine: `${index + 1}. ${formattedLineWithoutNumber}`
    };
  });
}
/* ---- Saved standby lists (pure, unit-tested) ----
   Shared lists live in the Sheet tab standby_lists via the Apps
   Script endpoint; the client also keeps a local copy so Save works
   before the script redeploy / offline (shared:false until synced). */
function normalizeStandbyList(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const brushes = (Array.isArray(raw.brushes) ? raw.brushes : String(raw.brushes || '').split(/[,;\s]+/))
    .map((b) => brushKey(b)).filter((b, i, arr) => b && arr.indexOf(b) === i);
  const id = String(raw.id || '').trim();
  if (!id || !brushes.length) return null;
  return {
    id,
    title: String(raw.title || '').trim(),
    date: String(raw.date || '').trim(),
    brushes,
    createdByBrush: brushKey(raw.createdByBrush || raw.created_by_brush || ''),
    createdByName: String(raw.createdByName || raw.created_by_name || '').trim(),
    createdAt: String(raw.createdAt || raw.created_at || '').trim(),
    shared: raw.shared !== false && raw.shared !== 'false'
  };
}
function autoStandbyTitle(lists, date) {
  const sameDay = (lists || []).filter((l) => l && l.date === date).length;
  return 'স্ট্যান্ডবাই ' + toBnDigits(sameDay + 1);
}
function standbyMemberByBrush(members) {
  const map = new Map();
  for (const m of members || []) {
    const key = brushKey(m && m.brush);
    if (key && !map.has(key)) map.set(key, m);
  }
  return map;
}
function formatStandbyListText(list, members) {
  const byBrush = standbyMemberByBrush(members);
  const entries = ((list && list.brushes) || []).map((brush, i) => {
    const m = byBrush.get(brushKey(brush));
    return (i + 1) + '. ' + standbyEntryBody(m, brushKey(brush));
  });
  return formatStandbyText(
    String((list && list.title) || 'স্ট্যান্ডবাই লিস্ট').trim(), entries);
}
function standbyWhatsAppLink(list, members) {
  return 'https://wa.me/?text=' + encodeURIComponent(formatStandbyListText(list, members));
}
function searchStandbyLists(lists, query, members) {
  const q = normalizeSearchText(query || '');
  const sorted = (lists || []).filter(Boolean).slice().sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!q) return sorted;
  const byBrush = standbyMemberByBrush(members);
  return sorted.filter((l) => {
    const hay = [l.title, l.date, l.createdByName, l.createdByBrush,
      ...(l.brushes || []).map((b) => {
        const m = byBrush.get(brushKey(b));
        return b + ' ' + (m ? m.fullName : '');
      })].join(' ');
    return normalizeSearchText(hay).includes(q);
  });
}
function canDeleteStandbyList(list, sess, owner) {
  if (!list || !sess) return false;
  if (owner) return true;
  return brushKey(sess.brush) !== '' && brushKey(sess.brush) === brushKey(list.createdByBrush);
}
function mergeStandbyLists(serverLists, localLists) {
  const byId = new Map();
  for (const l of localLists || []) { const n = normalizeStandbyList(l); if (n) byId.set(n.id, n); }
  for (const l of serverLists || []) {
    const n = normalizeStandbyList(l);
    if (n) byId.set(n.id, Object.assign({}, n, { shared: true }));
  }
  return Array.from(byId.values());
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
/* ---- Police cartoon avatar + rank-badge overlay (owner request 2026-12-12) ----
   Same friendly police cartoon for everyone; small Bangladesh Police rank
   insignia chip at the bottom-right corner. Constables/drivers/unknown: plain.
   Order matters: longer rank names contain shorter ones (এএসআই contains এসআই,
   অ্যাডিশনাল এসপি contains এসপি, অতিরিক্ত উপ-পুলিশ কমিশনার contains উপ-...). */
function rankBadgeKind(rankOrDesignation) {
  const r = String(rankOrDesignation || '');
  if (!r) return null;
  const head = r.split(',')[0];
  const low = head.toLowerCase();
  if (head.includes('অতিরিক্ত মহাপরিদর্শক') || head.includes('অ্যাডিশনাল আইজিপি') ||
      /additional\s*(igp|inspector general)/.test(low)) return 'addl_igp';
  if ((head.includes('মহাপরিদর্শক') && !head.includes('উপ-মহাপরিদর্শক')) ||
      head.includes('মহাপুলিশ পরিদর্শক') || /\bigp\b/.test(low) ||
      low.includes('inspector general')) return 'igp';
  if (head.includes('অ্যাডিশনাল ডিআইজি') || head.includes('অতিরিক্ত উপ-মহাপরিদর্শক') ||
      /additional\s*dig/.test(low)) return 'addl_dig';
  if (head.includes('ডিআইজি') || head.includes('উপ-মহাপরিদর্শক') || /\bdig\b/.test(low)) return 'dig';
  if (head.includes('সিনিয়র এএসপি') || head.includes('সিনিয়র সহকারী পুলিশ কমিশনার') ||
      head.includes('সিনিয়র সহকারী পুলিশ সুপার') || /\b(sr\.?|senior)\s*asp\b/.test(low)) return 'sr_asp';
  if (head.includes('অ্যাডিশনাল এসপি') || head.includes('অতিরিক্ত উপ-পুলিশ কমিশনার') ||
      head.includes('অতিরিক্ত পুলিশ সুপার') || head.includes('এডিসি') || /\badc\b/.test(low)) return 'addl_sp';
  if (head.includes('এএসপি') || head.includes('সহকারী পুলিশ কমিশনার') ||
      head.includes('সহকারী পুলিশ সুপার') || /\basp\b/.test(low) || /\bac\b/.test(low)) return 'asp';
  if (head.includes('এসপি') || head.includes('উপ-পুলিশ কমিশনার') ||
      head.includes('পুলিশ সুপার') || /\b(sp|dc)\b/.test(low)) return 'sp';
  if (head.includes('সার্জেন্ট') || low.includes('sergeant')) return 'sergeant';
  if (head.includes('এএসআই') || head.includes('সহকারী উপ-পরিদর্শক') || /\basi\b/.test(low)) return 'asi';
  if (head.includes('এসআই') || head.includes('উপ-পরিদর্শক') || /\bsi\b/.test(low)) return 'si';
  if (head.includes('পুলিশ পরিদর্শক') || head.includes('ইন্সপেক্টর') || low.includes('inspector')) return 'inspector';
  if (head.includes('নায়েক') || low.includes('nayek') || low.includes('naik')) return 'nayek';
  if (head.includes('কং') || head.includes('কঙ') || head.includes('কনস্টেবল') ||
      low.includes('constable')) return 'constable';
  return null; // unknown/driver: plain cartoon, no badge
}
/* Rank badge redrawn 2026-12-14 from the owner's Bangladesh Police
   Rank Badge chart: black pointed-top shoulder epaulette, silver
   insignia stacked vertically exactly as the chart (lotus, diamond
   pips, crossed swords, four-point stars, blue/red bar). Naik is the
   blue sleeve patch with two red chevrons. Constable: plain epaulette. */
function insigniaSvg(kind) {
  const silver = '#E9EDF5';
  const pip = (cx, cy, s) =>
    `<path d="M${cx} ${cy - s} L${cx + s * 0.78} ${cy} L${cx} ${cy + s} L${cx - s * 0.78} ${cy} Z" fill="${silver}"/>` +
    `<path d="M${cx} ${cy - s * 0.52} L${cx + s * 0.4} ${cy} L${cx} ${cy + s * 0.52} L${cx - s * 0.4} ${cy} Z" fill="none" stroke="#8A93A8" stroke-width="0.45"/>`;
  const star = (cx, cy, s) =>
    `<path d="M${cx} ${cy - s} L${cx + s * 0.24} ${cy - s * 0.24} L${cx + s} ${cy} L${cx + s * 0.24} ${cy + s * 0.24} L${cx} ${cy + s} L${cx - s * 0.24} ${cy + s * 0.24} L${cx - s} ${cy} L${cx - s * 0.24} ${cy - s * 0.24} Z" fill="${silver}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${s * 0.2}" fill="#8A93A8"/>`;
  const lotus = (cx, cy, s) => `<g fill="${silver}">` +
    `<path d="M${cx} ${cy - s} C${cx + s * 0.34} ${cy - s * 0.42} ${cx + s * 0.36} ${cy + s * 0.28} ${cx} ${cy + s * 0.58} C${cx - s * 0.36} ${cy + s * 0.28} ${cx - s * 0.34} ${cy - s * 0.42} ${cx} ${cy - s} Z"/>` +
    `<path d="M${cx - s * 0.92} ${cy - s * 0.52} C${cx - s * 0.5} ${cy - s * 0.44} ${cx - s * 0.22} ${cy + s * 0.08} ${cx - s * 0.08} ${cy + s * 0.6} C${cx - s * 0.58} ${cy + s * 0.58} ${cx - s * 0.88} ${cy + s * 0.12} ${cx - s * 0.92} ${cy - s * 0.52} Z"/>` +
    `<path d="M${cx + s * 0.92} ${cy - s * 0.52} C${cx + s * 0.5} ${cy - s * 0.44} ${cx + s * 0.22} ${cy + s * 0.08} ${cx + s * 0.08} ${cy + s * 0.6} C${cx + s * 0.58} ${cy + s * 0.58} ${cx + s * 0.88} ${cy + s * 0.12} ${cx + s * 0.92} ${cy - s * 0.52} Z"/>` +
    `<path d="M${cx - s * 0.78} ${cy + s * 0.62} Q${cx} ${cy + s * 1.02} ${cx + s * 0.78} ${cy + s * 0.62} L${cx + s * 0.62} ${cy + s * 0.86} Q${cx} ${cy + s * 1.18} ${cx - s * 0.62} ${cy + s * 0.86} Z"/></g>`;
  const swords = (cy) => `<g stroke="${silver}" stroke-width="1.25" stroke-linecap="round">` +
    `<path d="M4.6 ${cy + 3.1} L15.4 ${cy - 3.1}"/><path d="M15.4 ${cy + 3.1} L4.6 ${cy - 3.1}"/>` +
    `<path d="M4.2 ${cy + 1.7} L6.1 ${cy + 3.6}" stroke-width="1"/><path d="M15.8 ${cy + 1.7} L13.9 ${cy + 3.6}" stroke-width="1"/></g>`;
  const bar = (color) => `<rect x="2.2" y="21.6" width="15.6" height="2.7" fill="${color}"/>`;
  let inner = '';
  switch (kind) {
    case 'igp': inner = lotus(10, 8.6, 3.1) + pip(10, 14.6, 2.5) + swords(21.6); break;
    case 'addl_igp': inner = lotus(10, 11.2, 3.4) + swords(20.6); break;
    case 'dig': inner = lotus(10, 8.6, 3.1) + pip(10, 14.8, 2.4) + pip(5.9, 20.8, 2.4) + pip(14.1, 20.8, 2.4); break;
    case 'addl_dig': inner = lotus(10, 8.8, 3.2) + pip(10, 15.2, 2.6) + pip(10, 21.2, 2.6); break;
    case 'sp': inner = lotus(10, 10.6, 3.6) + pip(10, 18.4, 2.9); break;
    case 'addl_sp': inner = lotus(10, 14.6, 4.4); break;
    case 'sr_asp': inner = pip(10, 8.8, 2.8) + pip(10, 14.8, 2.8) + pip(10, 20.8, 2.8); break;
    case 'asp': inner = pip(10, 11.4, 3.1) + pip(10, 18.6, 3.1); break;
    case 'inspector': inner = pip(10, 18.2, 3.3); break;
    case 'si': inner = star(10, 9.2, 3) + star(10, 16.2, 3) + bar('#2456C8'); break;
    case 'sergeant': inner = star(10, 9.2, 3) + star(10, 16.2, 3) + bar('#D92B2B'); break;
    case 'asi': inner = star(10, 14.2, 3.4) + bar('#2456C8'); break;
    case 'constable': inner = ''; break;
    case 'nayek':
      return '<svg viewBox="0 0 20 28" aria-hidden="true" focusable="false">' +
        '<rect x="1.6" y="4.5" width="16.8" height="19" rx="1.6" fill="#173A8F" stroke="#D7DEEE" stroke-width="0.9"/>' +
        '<g fill="none" stroke="#E0342C" stroke-width="2.9" stroke-linejoin="round">' +
        '<path d="M4.4 9.6 L10 14.4 L15.6 9.6"/><path d="M4.4 15.8 L10 20.6 L15.6 15.8"/></g></svg>';
    default: return '';
  }
  return '<svg viewBox="0 0 20 28" aria-hidden="true" focusable="false">' +
    '<path d="M10 1.2 L17.8 7.2 L17.8 26.8 L2.2 26.8 L2.2 7.2 Z" fill="#101014" stroke="#D7DEEE" stroke-width="0.9" stroke-linejoin="round"/>' +
    `<circle cx="10" cy="5.6" r="1.55" fill="${silver}"/>` + inner + '</svg>';
}
const POLICE_CARTOON_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">'
  + '<path d="M7 64 C9 50.5 19.5 45 32 45 C44.5 45 55 50.5 57 64 Z" fill="#1E2A5A"/>'
  + '<path d="M25.5 45.8 L32 54 L38.5 45.8 L35.8 44.6 L32 49.4 L28.2 44.6 Z" fill="#E8EEF9"/>'
  + '<path d="M25.5 45.8 L32 54 L29.4 56.4 L22.8 47.4 Z M38.5 45.8 L32 54 L34.6 56.4 L41.2 47.4 Z" fill="#11A886"/>'
  + '<circle cx="32" cy="58.6" r="1.5" fill="#FFD35A"/>'
  + '<rect x="27.5" y="40" width="9" height="7" rx="3" fill="#E8A97E"/>'
  + '<circle cx="18.6" cy="31.5" r="3.1" fill="#F4C48D"/><circle cx="45.4" cy="31.5" r="3.1" fill="#F4C48D"/>'
  + '<ellipse cx="32" cy="31" rx="13.4" ry="14.2" fill="#F4C48D"/>'
  + '<path d="M18.8 27 C18.4 34 19.4 38.5 21 41.5 L23.4 40.6 C21.8 36.8 21.4 32 21.8 27.6 Z M45.2 27 C45.6 34 44.6 38.5 43 41.5 L40.6 40.6 C42.2 36.8 42.6 32 42.2 27.6 Z" fill="#3A2A20"/>'
  + '<path d="M17.5 24.5 C17.5 13.5 23.5 7.5 32 7.5 C40.5 7.5 46.5 13.5 46.5 24.5 Z" fill="#16225C"/>'
  + '<path d="M17.5 21.8 L46.5 21.8 L46.5 24.5 L17.5 24.5 Z" fill="#11A886"/>'
  + '<ellipse cx="32" cy="26.4" rx="17.5" ry="3.4" fill="#101A45"/>'
  + '<circle cx="32" cy="15.4" r="3.6" fill="#FFD35A"/>'
  + '<path d="M32 12.9 L32.75 14.65 L34.5 15.4 L32.75 16.15 L32 17.9 L31.25 16.15 L29.5 15.4 L31.25 14.65 Z" fill="#16225C"/>'
  + '<path d="M24.2 30.2 Q27 28.9 29.8 30.2 M34.2 30.2 Q37 28.9 39.8 30.2" fill="none" stroke="#3A2A20" stroke-width="1.5" stroke-linecap="round"/>'
  + '<circle cx="27" cy="33" r="1.7" fill="#26303B"/><circle cx="37" cy="33" r="1.7" fill="#26303B"/>'
  + '<path d="M32 34.2 L31.2 37 Q32 37.8 32.9 37.2" fill="none" stroke="#D98F5F" stroke-width="1.4" stroke-linecap="round"/>'
  + '<path d="M27.2 39.6 Q32 43.2 36.8 39.6" fill="none" stroke="#8A4B2A" stroke-width="1.8" stroke-linecap="round"/>'
  + '<circle cx="23.4" cy="37.6" r="2.5" fill="#F49B8A" opacity=".55"/><circle cx="40.6" cy="37.6" r="2.5" fill="#F49B8A" opacity=".55"/>'
  + '</svg>';
function policeAvatarHtml(rankOrDesignation, sizeClass) {
  const kind = rankBadgeKind(rankOrDesignation);
  const chip = kind ? `<span class="rank-insignia" data-rank-badge="${kind}">${insigniaSvg(kind)}</span>` : '';
  return `<span class="police-avatar${sizeClass ? ' ' + sizeClass : ''}" aria-hidden="true">${POLICE_CARTOON_SVG}${chip}</span>`;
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
    /* Owner photo 2026-12-20: গরহাজির/অতিবাস হতে হাজির — exact paper
       format incl. মাধ্যম line (only this application), date at the
       bottom-left and the বিনীত signature block from the photo.
       Built-in only for now: getApplicationTemplates() appends it
       when the Sheet list does not carry it yet. */
    id: 'gorhajir-hazir', title: 'গরহাজির/অতিবাস হতে হাজিরের আবেদন',
    subject: '{absenceType} হতে হাজির হওয়ার আবেদন প্রসঙ্গে।',
    body: 'জনাব,\n\nযথাবিহীত সম্মান প্রদর্শন পূর্বক বিনীত নিবেদন এই যে, আমি কনস্টেবল/কং/{brush} {name} (বিপি:- {bp}) আপনার অধিনস্থ একজন পুলিশ কর্মচারী। আমি পিওএম-পূর্ব বিভাগের "{companyShort}" কোম্পানিতে কর্মরত থাকা অবস্থায় {absenceReason}জনিত সমস্যার কারণে গত {fromDate} হতে {toDate} তারিখ পর্যন্ত মোট {days} ({daysWord}) দিন কর্মস্থলে {absenceType} ছিলাম। অদ্য {joinDate}খ্রিঃ তারিখ {dayPart} {joinTime} ঘটিকায় অত্র বিভাগের রিজার্ভ অফিসে আসিয়া আবেদনমূলে {absenceType} হতে হাজির হইলাম।\n\nঅতএব, জনাবের নিকট আমার আকুল আবেদন এই যে, আমি যাহাতে {absenceType} হতে হাজির হইতে পারি তাহার সু-ব্যবস্থা দানে আপনার সদয় মর্জি কামনা করছি।',
    attachments: [], extra: ''
  }
];
const HAZIR_APP_ID = 'gorhajir-hazir';
const HAZIR_BORABOR = ['উপ-পুলিশ কমিশনার (পিওএম-পূর্ব)', 'ঢাকা মেট্রোপলিটন পুলিশ, ঢাকা।'];
const HAZIR_MEDIUM_LINE = 'মাধ্যমঃ- যথাযথ কর্তৃপক্ষ।';
/* AI আবেদন (web v51): a synthetic template living beside the Sheet
   Sheet applications. It reuses the same form/preview/PDF flow; the
   subject/body come from the ai_application server action and stay
   fully editable. Never written to the Sheet. */
const AI_APPLICATION_TEMPLATE = {
  id: 'ai-abedon', title: 'AI আবেদন', subject: '', body: '',
  attachments: [], extra: ''
};
const APPLICATION_SUBTITLES_EN = {
  'ration-uttolon': 'Permission to draw arrears ration',
  'strir-ration': 'Family ration including wife',
  'dari-onumoti': 'Permission to keep a beard',
  'gorhajir-hazir': 'Reporting back after absence/overstay'
};
const APPLICATION_TITLES_EN = {
  'ration-uttolon': 'Arrears Ration Application',
  'strir-ration': "Wife's Ration Inclusion Application",
  'dari-onumoti': 'Beard Permission Application',
  'gorhajir-hazir': 'Reporting After Absence/Overstay'
};
const APPLICATION_REQUIRED = {
  'ration-uttolon': ['arrearsMonth'],
  'strir-ration': ['wifeName', 'marriageDate'],
  'gorhajir-hazir': ['fromDate', 'toDate', 'joinDate', 'joinTime']
};
const APPLICATION_SUBTITLES = {
  'ration-uttolon': 'বকেয়া মাসের রেশন তোলার অনুমতি',
  'strir-ration': 'স্ত্রীসহ পারিবারিক রেশন বরাদ্দ',
  'dari-onumoti': 'ধর্মীয় কারণে দাড়ি রাখার অনুমতি',
  'gorhajir-hazir': 'গরহাজির/অতিবাস শেষে হাজির হওয়া'
};
/* Per-application extra form fields (common applicant + বরাবর fields are shared). */
const APPLICATION_FIELDS = {
  'ration-uttolon': [
    { key: 'arrearsMonth', label: 'বকেয়া মাস', labelEn: 'Arrears month', type: 'text', def: '', defaultRule: 'prevMonth', placeholder: 'যেমন: সেপ্টেম্বর ২০২৬', placeholderEn: 'e.g. September 2026' },
    { key: 'reason', label: 'কারণ (কীসে ব্যস্ত ছিলেন)', labelEn: 'Reason (what kept you busy)', type: 'text', def: 'ডিউটিতে', wide: true }
  ],
  'strir-ration': [
    { key: 'wifeName', label: 'স্ত্রীর নাম', labelEn: "Wife's name", type: 'text', def: '', wide: true },
    { key: 'marriageDate', label: 'বিয়ের তারিখ', labelEn: 'Date of marriage', type: 'date', def: '', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
    { key: 'members', label: 'সদস্য সংখ্যা', labelEn: 'Number of members', type: 'number', def: '2' }
  ],
  'dari-onumoti': [
    { key: 'reason', label: 'কারণ', labelEn: 'Reason', type: 'text', def: 'ধর্মীয় অনুশাসন পালনের নিমিত্তে', wide: true }
  ],
  'gorhajir-hazir': [
    { key: 'absenceType', label: 'গরহাজির নাকি অতিবাস', labelEn: 'Absence or overstay', type: 'choice', def: 'গরহাজির', wide: true,
      options: [{ value: 'গরহাজির', label: 'গরহাজির', labelEn: 'Absence (গরহাজির)' }, { value: 'অতিবাস', label: 'অতিবাস', labelEn: 'Overstay (অতিবাস)' }] },
    { key: 'absenceReasonType', label: 'কারণের ধরন', labelEn: 'Reason type', type: 'choice', def: 'পারিবারিক', wide: true,
      options: [{ value: 'পারিবারিক', label: 'পারিবারিক', labelEn: 'Family' }, { value: 'শারীরিক', label: 'শারীরিক', labelEn: 'Physical' }, { value: 'চিকিৎসা', label: 'চিকিৎসা', labelEn: 'Medical' }, { value: 'অন্যান্য', label: 'অন্যান্য', labelEn: 'Other' }] },
    { key: 'absenceReasonOther', label: 'অন্যান্য কারণ লিখুন', labelEn: 'Write the other reason', type: 'text', def: '', wide: true, showWhen: { key: 'absenceReasonType', value: 'অন্যান্য' } },
    { key: 'fromDate', label: 'শুরুর তারিখ', labelEn: 'Absence start date', type: 'date', def: '', defaultRule: 'yesterday', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
    { key: 'toDate', label: 'শেষের তারিখ', labelEn: 'Absence end date', type: 'date', def: '', defaultRule: 'yesterday', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
    { key: 'joinDate', label: 'হাজিরের তারিখ', labelEn: 'Reporting date', type: 'date', def: '', defaultRule: 'today', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
    { key: 'dayPart', label: 'সকাল/বিকাল', labelEn: 'Morning/Afternoon', type: 'choice', def: 'সকাল', defaultRule: 'dayPartNow',
      options: [{ value: 'সকাল', label: 'সকাল', labelEn: 'Morning' }, { value: 'বিকাল', label: 'বিকাল', labelEn: 'Afternoon' }] },
    { key: 'joinTime', label: 'সময় (ঘটিকা)', labelEn: 'Time', type: 'time', def: '', defaultRule: 'nowTime', placeholder: 'যেমন: ৯:০০', placeholderEn: 'e.g. 9:00' }
  ]
};
/* ---- Remote (Sheet-driven) application templates (web v56) ----
   A new application added as a Sheet row only (columns H-Q:
   title_en,subtitle,subtitle_en,medium,borabor,signature,
   date_position,fields,required,sort) shows its card, form and
   letter preview with no app update. Everything below is data
   only: field definitions and placeholders are text, never code,
   and malformed data is ignored safely instead of crashing. */
const APPLICATION_FIELD_TYPES = ['text', 'number', 'tel', 'date', 'time', 'choice'];
const APPLICATION_COMMON_KEYS = ['brush', 'name', 'rank', 'bp', 'rationId', 'company', 'mobile', 'date', 'borabor1', 'borabor2', 'borabor3'];
function isApplicationFieldKey(key) {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(String(key == null ? '' : key));
}
function parseApplicationFields(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try { list = JSON.parse(text); } catch (e) { return []; }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const key = String(item.key == null ? '' : item.key).trim();
    if (!isApplicationFieldKey(key) || APPLICATION_COMMON_KEYS.includes(key) || seen.has(key)) continue;
    const type = String(item.type == null ? 'text' : item.type).trim().toLowerCase();
    if (!APPLICATION_FIELD_TYPES.includes(type)) continue;
    const field = {
      key,
      label: String(item.label == null || item.label === '' ? key : item.label),
      type,
      def: item.def == null ? '' : String(item.def)
    };
    if (item.labelEn) field.labelEn = String(item.labelEn);
    if (item.placeholder) field.placeholder = String(item.placeholder);
    if (item.placeholderEn) field.placeholderEn = String(item.placeholderEn);
    if (item.wide) field.wide = true;
    if (item.format === 'bn') field.format = 'bn';
    if (item.defaultRule) field.defaultRule = String(item.defaultRule).trim();
    if (item.required === true || item.required === 1 ||
        String(item.required).trim().toLowerCase() === 'true') field.required = true;
    if (item.showWhen && typeof item.showWhen === 'object' &&
        isApplicationFieldKey(String(item.showWhen.key || '').trim()) &&
        item.showWhen.value != null) {
      field.showWhen = { key: String(item.showWhen.key).trim(), value: String(item.showWhen.value) };
    }
    if (type === 'choice') {
      const options = [];
      (Array.isArray(item.options) ? item.options : []).forEach((o) => {
        if (o == null) return;
        if (typeof o === 'string') {
          if (o.trim()) options.push({ value: o, label: o });
          return;
        }
        const value = String(o.value == null ? '' : o.value);
        if (!value) return;
        const opt = { value, label: String(o.label == null || o.label === '' ? value : o.label) };
        if (o.labelEn) opt.labelEn = String(o.labelEn);
        options.push(opt);
      });
      if (!options.length) continue; /* bad options: ignore the field safely */
      field.options = options;
    }
    seen.add(key);
    out.push(field);
  }
  return out;
}
function parseApplicationRequired(raw) {
  const list = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(',');
  const out = [];
  list.forEach((k) => {
    const key = String(k == null ? '' : k).trim();
    if (isApplicationFieldKey(key) && !out.includes(key)) out.push(key);
  });
  return out;
}
function splitApplicationLines(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
  return String(raw == null ? '' : raw).split('|').map((x) => x.trim()).filter(Boolean);
}
/* Fill a template (Sheet row, cached copy or built-in) out to the
   full shape, falling back to the built-in maps when the new Sheet
   columns are missing/empty. Hazir keeps its photo format. */
function enrichApplicationTemplate(t) {
  if (!t || typeof t !== 'object') return t;
  const id = String(t.id == null ? '' : t.id).trim();
  const isHazir = id === HAZIR_APP_ID;
  const fields = t.fields && t.fields === APPLICATION_FIELDS[id]
    ? t.fields : parseApplicationFields(t.fields);
  const required = parseApplicationRequired(t.required);
  const boraborLines = splitApplicationLines(
    Array.isArray(t.boraborLines) && t.boraborLines.length ? t.boraborLines : t.borabor);
  const signatureRaw = String(t.signature == null ? '' : t.signature).trim();
  const signature = !signatureRaw ? (isHazir ? 'hazir' : 'standard')
    : signatureRaw.toLowerCase() === 'hazir' ? 'hazir'
    : signatureRaw.toLowerCase() === 'standard' ? 'standard' : signatureRaw;
  const dateRaw = String(t.datePosition == null ? '' : t.datePosition).trim().toLowerCase();
  return Object.assign({}, t, {
    id,
    title: String(t.title == null ? '' : t.title).trim(),
    titleEn: String(t.titleEn == null ? '' : t.titleEn).trim() || APPLICATION_TITLES_EN[id] || '',
    subtitle: String(t.subtitle == null ? '' : t.subtitle).trim() || APPLICATION_SUBTITLES[id] || '',
    subtitleEn: String(t.subtitleEn == null ? '' : t.subtitleEn).trim() || APPLICATION_SUBTITLES_EN[id] || '',
    subject: String(t.subject == null ? '' : t.subject).trim(),
    body: String(t.body == null ? '' : t.body).trim(),
    attachments: Array.isArray(t.attachments)
      ? t.attachments.map((a) => String(a == null ? '' : a).trim()).filter(Boolean)
      : splitApplicationLines(t.attachments),
    extra: String(t.extra == null ? '' : t.extra).trim(),
    medium: String(t.medium == null ? '' : t.medium).trim() || (isHazir ? HAZIR_MEDIUM_LINE : ''),
    boraborLines: boraborLines.length ? boraborLines : (isHazir ? HAZIR_BORABOR.slice() : []),
    signature,
    datePosition: dateRaw === 'bottom' || dateRaw === 'top' ? dateRaw : (isHazir ? 'bottom' : 'top'),
    fields: fields.length ? fields : (APPLICATION_FIELDS[id] || []),
    required: required.length ? required : (APPLICATION_REQUIRED[id] || []).slice()
  });
}
function templateFields(tpl) {
  if (!tpl) return [];
  const fields = parseApplicationFields(tpl.fields);
  return fields.length ? fields : (APPLICATION_FIELDS[tpl.id] || []);
}
function templateRequired(tpl) {
  if (!tpl) return [];
  const out = parseApplicationRequired(tpl.required);
  templateFields(tpl).forEach((f) => { if (f.required && !out.includes(f.key)) out.push(f.key); });
  return out.length ? out : (APPLICATION_REQUIRED[tpl.id] || []).slice();
}
/* Cache shape: new {templates, inactiveIds}; the old plain-array
   cache (pre-v56) is still readable. */
function normalizeApplicationsCache(parsed) {
  const valid = (arr) => (Array.isArray(arr) ? arr : [])
    .filter((t) => t && t.id && t.title && t.subject && t.body);
  if (Array.isArray(parsed)) {
    const templates = valid(parsed);
    return templates.length ? { templates, inactiveIds: [] } : null;
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.templates)) {
    const templates = valid(parsed.templates);
    const inactiveIds = (Array.isArray(parsed.inactiveIds) ? parsed.inactiveIds : [])
      .map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
    return templates.length || inactiveIds.length ? { templates, inactiveIds } : null;
  }
  return null;
}
/* First missing required field, or a broken daysBetween/hazir date
   range (guarded on the to-date field). Null when the letter may go. */
function findApplicationRequiredMissing(template, fields) {
  if (!template) return null;
  const f = fields || {};
  const defs = templateFields(template);
  const byKey = {};
  defs.forEach((d) => { byKey[d.key] = d; });
  for (const key of templateRequired(template)) {
    if (!String(f[key] == null ? '' : f[key]).trim()) return { key, def: byKey[key] || null };
  }
  const text = [template.subject, template.body, template.extra]
    .concat(template.attachments || []).join('\n');
  const pairs = [];
  const re = /\{daysBetween(?:Word)?\(([A-Za-z][A-Za-z0-9_]*)\s*,\s*([A-Za-z][A-Za-z0-9_]*)\)\}/g;
  let m;
  while ((m = re.exec(text)) !== null) pairs.push([m[1], m[2]]);
  if (template.id === HAZIR_APP_ID) pairs.push(['fromDate', 'toDate']);
  for (const pair of pairs) {
    if (!byKey[pair[1]] && f[pair[1]] == null) continue;
    if (absenceDays(f[pair[0]], f[pair[1]]) == null) {
      return { key: pair[1], def: byKey[pair[1]] || null };
    }
  }
  return null;
}
/* Built-in six carry the full metadata too (fields reference the
   built-in definitions above), so offline letters match the Sheet. */
APPLICATIONS_FALLBACK.forEach((t, i) => {
  const enriched = enrichApplicationTemplate(t);
  if (!enriched.boraborLines.length) enriched.boraborLines = DEFAULT_BORABOR.slice();
  APPLICATIONS_FALLBACK[i] = enriched;
});
Object.assign(AI_APPLICATION_TEMPLATE, enrichApplicationTemplate(AI_APPLICATION_TEMPLATE));
const BN_MONTH_NAMES = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
function formatDateDMY(d) {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
}
function parseDateDMY(text) {
  const m = String(text == null ? '' : text).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getFullYear() !== Number(m[3]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[1])) return null;
  return d;
}
/* Inclusive day count, matching the leave applications
   (to = from + days - 1 there, so both end dates count). */
function absenceDays(fromText, toText) {
  const from = parseDateDMY(normalizeDigits(fromText || ''));
  const to = parseDateDMY(normalizeDigits(toText || ''));
  if (!from || !to) return null;
  const diff = Math.round((to - from) / 86400000);
  return diff >= 0 ? diff + 1 : null;
}
function companyShortName(company) {
  const c = String(company == null ? '' : company).trim();
  return c.replace(/\s*কোম্পানি\s*$/, '').trim();
}
/* Defaults from field definitions: def + defaultRule only (the
   Sheet seed encodes the legacy defaults this way). Rules:
   today|yesterday|tomorrow|prevMonth|nowTime|dayPartNow|
   plusDays:N|endFromStart:fromKey:daysKey. Unknown rules keep def. */
function applicationFieldDefaults(fields, today) {
  const now = today instanceof Date ? today : new Date();
  const out = {};
  const deferred = [];
  const datePlus = (n) => formatDateDMY(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  (fields || []).forEach((f) => {
    out[f.key] = f.def == null ? '' : String(f.def);
    const rule = String(f.defaultRule || '').trim();
    if (!rule) return;
    if (rule === 'today') out[f.key] = datePlus(0);
    else if (rule === 'yesterday') out[f.key] = datePlus(-1);
    else if (rule === 'tomorrow') out[f.key] = datePlus(1);
    else if (rule === 'prevMonth') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      out[f.key] = BN_MONTH_NAMES[prev.getMonth()] + ' ' + prev.getFullYear();
    } else if (rule === 'nowTime') {
      const h12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12;
      out[f.key] = h12 + ':' + String(now.getMinutes()).padStart(2, '0');
    } else if (rule === 'dayPartNow') {
      out[f.key] = now.getHours() >= 12 ? 'বিকাল' : 'সকাল';
    } else if (rule.startsWith('plusDays:')) {
      const n = parseInt(rule.slice('plusDays:'.length), 10);
      if (Number.isFinite(n)) out[f.key] = datePlus(n);
    } else if (rule.startsWith('endFromStart:')) {
      deferred.push({ key: f.key, parts: rule.split(':') });
    }
  });
  deferred.forEach(({ key, parts }) => {
    const from = parseDateDMY(normalizeDigits(out[parts[1]] || ''));
    const days = parseInt(normalizeDigits(out[parts[2]] || ''), 10);
    if (from && Number.isFinite(days) && days >= 1) {
      out[key] = formatDateDMY(new Date(from.getFullYear(), from.getMonth(), from.getDate() + days - 1));
    }
  });
  return out;
}
function defaultApplicationFields(appIdOrTemplate, today) {
  const now = today instanceof Date ? today : new Date();
  let appId = appIdOrTemplate;
  if (appIdOrTemplate && typeof appIdOrTemplate === 'object') {
    /* Remote template with its own fields: def + defaultRule only.
       Without fields, the legacy per-id defaults below apply. */
    const ownFields = parseApplicationFields(appIdOrTemplate.fields);
    if (ownFields.length) return applicationFieldDefaults(ownFields, now);
    appId = appIdOrTemplate.id;
  }
  const out = {};
  (APPLICATION_FIELDS[appId] || []).forEach((f) => { out[f.key] = f.def; });
  if (appId === 'ration-uttolon') {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    out.arrearsMonth = BN_MONTH_NAMES[prev.getMonth()] + ' ' + prev.getFullYear();
  }
  if (appId === HAZIR_APP_ID) {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    out.fromDate = formatDateDMY(yesterday);
    out.toDate = formatDateDMY(yesterday);
    out.joinDate = formatDateDMY(now);
    out.dayPart = now.getHours() >= 12 ? 'বিকাল' : 'সকাল';
    const h12 = now.getHours() % 12 === 0 ? 12 : now.getHours() % 12;
    out.joinTime = h12 + ':' + String(now.getMinutes()).padStart(2, '0');
  }
  return out;
}
/* Sheet "applications" rows -> templates. Columns A-G as before,
   H-Q remote metadata. active=FALSE ids ride along as
   list.inactiveIds (they hide even a built-in with the same id);
   duplicate ids: first row wins; stable sort by sort, then sheet
   order (empty sort keeps sheet order, after numbered rows). */
function mapApplications(objects) {
  const wrapped = [];
  const inactiveIds = [];
  const seen = new Set();
  (objects || []).forEach((o, index) => {
    if (!o) return;
    const id = String(o.id == null ? '' : o.id).trim();
    if (!id || seen.has(id)) return;
    if (!parseActive(o.active)) {
      seen.add(id);
      inactiveIds.push(id);
      return;
    }
    const title = String(o.title == null ? '' : o.title).trim();
    const subject = String(o.subject == null ? '' : o.subject).trim();
    const body = String(o.body == null ? '' : o.body).trim();
    if (!title || !subject || !body) return;
    seen.add(id);
    const sortText = String(o.sort == null ? '' : o.sort).trim();
    const sortNum = sortText === '' ? null : Number(normalizeDigits(sortText));
    wrapped.push({
      index,
      sort: Number.isFinite(sortNum) ? sortNum : null,
      template: enrichApplicationTemplate({
        id, title, subject, body,
        titleEn: o.title_en, subtitle: o.subtitle, subtitleEn: o.subtitle_en,
        attachments: String(o.attachments || '').split('|')
          .map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean),
        extra: o.extra, medium: o.medium, borabor: o.borabor,
        signature: o.signature, datePosition: o.date_position,
        fields: o.fields, required: o.required,
        sort: Number.isFinite(sortNum) ? sortNum : null
      })
    });
  });
  wrapped.sort((a, b) => {
    const ka = a.sort == null ? Infinity : a.sort;
    const kb = b.sort == null ? Infinity : b.sort;
    return ka !== kb ? ka - kb : a.index - b.index;
  });
  const out = wrapped.map((w) => w.template);
  out.inactiveIds = inactiveIds;
  return out;
}
/* Sheet templates first (sheet order, sort applied), then built-ins
   not in the Sheet and not inactive. The Sheet copy wins by id, so
   a new Sheet row appears with no app update; offline the cache
   (or the built-ins alone) keeps every letter working. */
function mergeApplicationTemplates(list, inactiveIds) {
  const inactive = new Set(
    (Array.isArray(inactiveIds) ? inactiveIds
      : (list && Array.isArray(list.inactiveIds) ? list.inactiveIds : []))
      .map((x) => String(x == null ? '' : x).trim()).filter(Boolean));
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach((t) => {
    if (!t || !t.id) return;
    const id = String(t.id).trim();
    if (!id || seen.has(id) || inactive.has(id)) return;
    seen.add(id);
    out.push(enrichApplicationTemplate(t));
  });
  APPLICATIONS_FALLBACK.forEach((t) => {
    if (!seen.has(t.id) && !inactive.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  });
  return out;
}
/* ---- Owner আবেদন ফর্ম manager core (2026-12-22) ----
   Owner adds/edits/hides forms from inside the app; saving writes
   the Sheet applications tab via the Apps Script backend, and the
   existing remote fetch shows/hides them for everyone with no app
   update. Fields are auto-derived from the placeholders used in
   subject/body/extra; common placeholders fill themselves from the
   logged-in member. Pure functions, unit-tested. */
const PLACEHOLDER_CATALOG = [
  { key: 'name', label: 'নাম', labelEn: 'Name', auto: true },
  { key: 'rank', label: 'পদবী', labelEn: 'Rank', auto: true },
  { key: 'brush', label: 'কং/নম্বর', labelEn: 'Constable no.', auto: true },
  { key: 'bp', label: 'বিপি নম্বর', labelEn: 'BP number', auto: true },
  { key: 'company', label: 'কোম্পানি', labelEn: 'Company', auto: true },
  { key: 'mobile', label: 'মোবাইল', labelEn: 'Mobile', auto: true },
  { key: 'date', label: 'তারিখ', labelEn: 'Date', auto: true },
  { key: 'reason', label: 'কারণ', labelEn: 'Reason', type: 'text', wide: true },
  { key: 'fromDate', label: 'তারিখ থেকে', labelEn: 'From date', type: 'date', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
  { key: 'toDate', label: 'তারিখ পর্যন্ত', labelEn: 'To date', type: 'date', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
  { key: 'days', label: 'কত দিন', labelEn: 'How many days', type: 'number' },
  { key: 'daysWord', label: 'দিন (কথায়)', labelEn: 'Days in words', auto: true },
  { key: 'leaveAddress', label: 'ছুটিকালীন ঠিকানা', labelEn: 'Address during leave', type: 'text', wide: true },
  { key: 'leaveMobile', label: 'ছুটিকালীন মোবাইল', labelEn: 'Mobile during leave', type: 'tel' },
  { key: 'arrearsMonth', label: 'বকেয়া মাস', labelEn: 'Arrears month', type: 'text', placeholder: 'যেমন: সেপ্টেম্বর ২০২৬', placeholderEn: 'e.g. September 2026' },
  { key: 'wifeName', label: 'স্ত্রীর নাম', labelEn: "Wife's name", type: 'text', wide: true },
  { key: 'marriageDate', label: 'বিয়ের তারিখ', labelEn: 'Marriage date', type: 'date', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
  { key: 'members', label: 'সদস্য সংখ্যা', labelEn: 'Number of members', type: 'number' },
  { key: 'joinDate', label: 'যোগদানের তারিখ', labelEn: 'Joining date', type: 'date', placeholder: 'দিন/মাস/বছর', placeholderEn: 'DD/MM/YYYY' },
  { key: 'joinTime', label: 'যোগদানের সময়', labelEn: 'Joining time', type: 'time' }
];
const PLACEHOLDER_BY_KEY = {};
PLACEHOLDER_CATALOG.forEach((p) => { PLACEHOLDER_BY_KEY[p.key] = p; });
const AUTO_PLACEHOLDER_KEYS = new Set(
  PLACEHOLDER_CATALOG.filter((p) => p.auto).map((p) => p.key)
    .concat(['companyShort', 'today', 'monthsWord', 'rationId', 'absenceReason', 'dayPart']));
function placeholdersInText(text) {
  const out = [];
  const seen = new Set();
  const re = /\{([A-Za-z][A-Za-z0-9_]*)(?:\([^)]*\))?\}/g;
  let m;
  while ((m = re.exec(String(text == null ? '' : text))) !== null) {
    if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
  }
  return out;
}
/* Fields for a form being saved: every non-auto placeholder used in
   subject/body/extra becomes an input (known keys get their proper
   label/type; unknown keys become a plain text input), plus the
   owner's custom fields. Existing field defs (labels/options/rules
   from the Sheet) are preserved for keys that stay. */
function deriveApplicationFields(form, existingFields) {
  const f = form || {};
  const existing = {};
  (Array.isArray(existingFields) ? existingFields : []).forEach((d) => {
    if (d && d.key) existing[d.key] = d;
  });
  const custom = {};
  (Array.isArray(f.customFields) ? f.customFields : []).forEach((d) => {
    if (d && d.key) custom[d.key] = d;
  });
  const keys = placeholdersInText([f.subject, f.body, f.extra].join('\n'))
    .filter((k) => !AUTO_PLACEHOLDER_KEYS.has(k));
  Object.keys(custom).forEach((k) => { if (!keys.includes(k)) keys.push(k); });
  return keys.map((key) => {
    if (custom[key]) {
      const c = custom[key];
      const def = { key, label: String(c.label || key), type: c.type || 'text' };
      if (c.labelEn) def.labelEn = String(c.labelEn);
      if (Array.isArray(c.options) && c.options.length) {
        def.options = c.options.map((o) => (typeof o === 'string'
          ? { value: o, label: o } : o));
      }
      if (c.wide) def.wide = true;
      return def;
    }
    if (existing[key]) return existing[key];
    const cat = PLACEHOLDER_BY_KEY[key];
    if (cat) {
      const def = { key, label: cat.label, type: cat.type || 'text', labelEn: cat.labelEn };
      if (cat.wide) def.wide = true;
      if (cat.placeholder) def.placeholder = cat.placeholder;
      if (cat.placeholderEn) def.placeholderEn = cat.placeholderEn;
      return def;
    }
    return { key, label: key, type: 'text' };
  });
}
/* Sheet-row payload for application_template_upsert. Returns
   {ok:true, template} or {ok:false, error}. New forms get an
   owner- id (hard-deletable later); built-ins keep their id. */
function buildTemplateUpsertPayload(form, existingFields, nowMs) {
  const f = form || {};
  const title = String(f.title == null ? '' : f.title).trim();
  const subject = String(f.subject == null ? '' : f.subject).trim();
  const body = String(f.body == null ? '' : f.body).trim();
  if (!title) return { ok: false, error: 'title' };
  if (!subject) return { ok: false, error: 'subject' };
  if (!body) return { ok: false, error: 'body' };
  let id = String(f.id == null ? '' : f.id).trim();
  if (id && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) return { ok: false, error: 'id' };
  if (!id) id = 'owner-' + (nowMs || Date.now()).toString(36);
  const fields = deriveApplicationFields(f, existingFields);
  const sortNum = Number(f.sort);
  return {
    ok: true,
    template: {
      id, title, subject, body,
      attachments: String(f.attachments == null ? '' : f.attachments),
      extra: String(f.extra == null ? '' : f.extra),
      active: f.active === false ? 'FALSE' : 'TRUE',
      title_en: String(f.title_en == null ? '' : f.title_en),
      subtitle: String(f.subtitle == null ? '' : f.subtitle).trim(),
      subtitle_en: String(f.subtitle_en == null ? '' : f.subtitle_en),
      medium: String(f.medium == null ? '' : f.medium),
      borabor: String(f.borabor == null ? '' : f.borabor),
      signature: String(f.signature || 'standard'),
      date_position: String(f.date_position || 'top'),
      fields: JSON.stringify(fields),
      required: String(f.required == null ? '' : f.required),
      sort: Number.isFinite(sortNum) && String(f.sort).trim() !== '' ? String(sortNum) : ''
    }
  };
}
/* Every form the Owner manager lists: Sheet rows (active + hidden)
   first, then built-ins not in the Sheet (active unless hidden).
   Each entry: {template(row shape), active, source, deletable}. */
function ownerFormList(sheetRows, inactiveIds) {
  const inactive = new Set((inactiveIds || []).map((x) => String(x).trim()).filter(Boolean));
  const seen = new Set();
  const out = [];
  (Array.isArray(sheetRows) ? sheetRows : []).forEach((row) => {
    if (!row || !String(row.id || '').trim()) return;
    const id = String(row.id).trim();
    if (seen.has(id)) return;
    seen.add(id);
    out.push({
      row, active: parseActive(row.active), source: 'sheet',
      deletable: id.startsWith('owner-')
    });
  });
  APPLICATIONS_FALLBACK.forEach((t) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    out.push({
      row: {
        id: t.id, title: t.title, subject: t.subject, body: t.body,
        attachments: (t.attachments || []).join(' | '), extra: t.extra || '',
        active: inactive.has(t.id) ? 'FALSE' : 'TRUE',
        title_en: t.titleEn || '', subtitle: t.subtitle || '',
        subtitle_en: t.subtitleEn || '', medium: t.medium || '',
        borabor: (t.boraborLines || []).join(' | '),
        signature: t.signature || 'standard',
        date_position: t.datePosition || 'top',
        fields: JSON.stringify(templateFields(t)),
        required: templateRequired(t).join(','),
        sort: t.sort == null ? '' : String(t.sort)
      },
      active: !inactive.has(t.id), source: 'builtin', deletable: false
    });
  });
  return out;
}
/* ============================================================
   Feedback & bug reports (stage 2, 2026-12-22) — pure core,
   mirrored from Android domain/Feedback.kt and the Apps Script
   backend (dmp-server-v8.txt feedback_* actions).
   NOT the developer message box: that stays for personal
   information changes / general messages. A feedback report is a
   tracked app problem or idea — category + description + optional
   screenshot — with a unique report ID the member keeps, and a
   status only the owner sees/changes. Members never see reports.
   One reportId per draft, reused on retry; the server stores it
   idempotently, so retries never duplicate a row.
   ============================================================ */
const FEEDBACK_CATEGORIES = ['Bug', 'UI Issue', 'Feature Request',
  'Performance', 'Other'];
const FEEDBACK_STATUSES = ['Pending', 'Reviewing', 'Resolved', 'Rejected'];
const FEEDBACK_DESC_MIN = 5;
const FEEDBACK_DESC_MAX = 2000;
const FEEDBACK_SCREENSHOT_MAX_BYTES = 90 * 1024;
const FEEDBACK_SCREENSHOT_MAX_PX = 1080;
const FEEDBACK_CATEGORY_BN = {
  'Bug': 'অ্যাপের সমস্যা (Bug)', 'UI Issue': 'দেখতে সমস্যা (UI)',
  'Feature Request': 'নতুন সুবিধা চাই',
  'Performance': 'ধীরগতি / আটকে যায়', 'Other': 'অন্যান্য'
};
const FEEDBACK_STATUS_BN = {
  'Pending': 'অপেক্ষমাণ', 'Reviewing': 'দেখা হচ্ছে',
  'Resolved': 'সমাধান হয়েছে', 'Rejected': 'গ্রহণ করা হয়নি'
};
function feedbackCategoryLabel(category, lang) {
  return normalizeLang(lang) === 'en'
    ? category : (FEEDBACK_CATEGORY_BN[category] || category);
}
function feedbackStatusLabel(status, lang) {
  return normalizeLang(lang) === 'en'
    ? status : (FEEDBACK_STATUS_BN[status] || status);
}
function isValidFeedbackReportId(reportId) {
  return /^FB-[A-Z0-9]{6,24}$/.test(String(reportId || '').trim());
}
/* Unique, human-copyable ID; random part injected for tests. */
function newFeedbackReportId(nowMs, random) {
  const timePart = Math.max(0, Number(nowMs) || 0).toString(36).toUpperCase();
  const randPart = (Math.abs(Math.floor(Number(random) || 0)) % 2176782336)
    .toString(36).toUpperCase().padStart(4, '0').slice(-6);
  return 'FB-' + (timePart + randPart).slice(-14);
}
/* Allowed status moves; same -> same is an idempotent no-op.
   Resolved/Rejected reopen to Reviewing only. */
function feedbackCanTransition(from, to) {
  if (!FEEDBACK_STATUSES.includes(from) ||
      !FEEDBACK_STATUSES.includes(to)) return false;
  if (from === to) return true;
  if (from === 'Pending') {
    return ['Reviewing', 'Resolved', 'Rejected'].includes(to);
  }
  if (from === 'Reviewing') {
    return ['Pending', 'Resolved', 'Rejected'].includes(to);
  }
  return to === 'Reviewing';
}
function feedbackNextStatuses(from) {
  return FEEDBACK_STATUSES.filter(
    (s) => s !== from && feedbackCanTransition(from, s));
}
/* Decoded byte size of a base64 string (data: prefix tolerated). */
function feedbackBase64Bytes(base64) {
  const clean = String(base64 || '').replace(/^data:[^,]*,/, '')
    .replace(/\s/g, '');
  if (!clean) return 0;
  const padding = (clean.match(/=+$/) || [''])[0].length;
  return Math.max(0, Math.floor(clean.length * 3 / 4) - padding);
}
/* Aspect-preserving downscale target for a screenshot. */
function feedbackScaledSize(width, height, maxPx) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const max = Number(maxPx) || FEEDBACK_SCREENSHOT_MAX_PX;
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale))
  };
}
/* Client validation mirroring the server; '' or an error code. */
function validateFeedbackDraft(draft) {
  const d = draft || {};
  if (!isValidFeedbackReportId(d.reportId)) return 'report_id';
  if (!FEEDBACK_CATEGORIES.includes(d.category)) return 'category';
  const desc = String(d.description || '').trim();
  if (desc.length < FEEDBACK_DESC_MIN) return 'description_short';
  if (desc.length > FEEDBACK_DESC_MAX) return 'description_long';
  const brush = digitsOnly(d.brush || '');
  if (!brush || brush.length > 7) return 'brush';
  if (!String(d.name || '').trim()) return 'name';
  if (d.screenshotBase64 &&
      feedbackBase64Bytes(d.screenshotBase64) >
        FEEDBACK_SCREENSHOT_MAX_BYTES) return 'screenshot_large';
  return '';
}
/* Double-submit guard: not while sending, not after confirmation;
   retrying the same reportId after a failure stays allowed. */
function feedbackCanSubmit(sending, confirmedReportId, draftReportId) {
  return !sending && confirmedReportId !== draftReportId;
}
/* feedback_submit payload (contract fields only — no admin key,
   no mobile). Returns {ok:true,payload} or {ok:false,error}. */
function buildFeedbackSubmitPayload(draft) {
  const error = validateFeedbackDraft(draft);
  if (error) return { ok: false, error };
  const payload = {
    action: 'feedback_submit',
    reportId: String(draft.reportId).trim(),
    category: draft.category,
    description: String(draft.description).trim(),
    brush: digitsOnly(draft.brush || ''),
    name: String(draft.name).trim().slice(0, 80),
    appVersion: String(draft.appVersion || '').trim().slice(0, 40),
    createdAt: String(draft.createdAt || '')
  };
  if (draft.screenshotBase64) {
    payload.screenshotBase64 = String(draft.screenshotBase64)
      .replace(/^data:[^,]*,/, '');
  }
  return { ok: true, payload };
}
const TEMPLATE_KEYS = ['name', 'rank', 'brush', 'bp', 'company', 'companyShort', 'mobile', 'date', 'today', 'months', 'monthsWord', 'fromMonth', 'arrearsMonth', 'reason', 'wifeName', 'marriageDate', 'members', 'days', 'daysWord', 'fromDate', 'toDate', 'leaveAddress', 'leaveMobile', 'usedCL', 'dueCL', 'dutyName', 'dueEL', 'rationId', 'absenceType', 'absenceReason', 'joinDate', 'dayPart', 'joinTime'];
function buildTemplateValues(fields, template) {
  const f = fields || {};
  const get = (k) => String(f[k] == null ? '' : f[k]).trim();
  /* গরহাজির/অতিবাস হাজির: total days auto-counted from the two dates
     (inclusive, like the leave applications); the chosen word and
     reason flow into subject/body. */
  const isHazir = get('absenceType') !== '';
  const hazirDays = isHazir ? absenceDays(get('fromDate'), get('toDate')) : null;
  const daysValue = isHazir ? (hazirDays == null ? '' : String(hazirDays)) : get('days');
  const reasonType = get('absenceReasonType');
  const absenceReason = reasonType
    ? (reasonType === 'অন্যান্য' && get('absenceReasonOther') ? get('absenceReasonOther') : reasonType)
    : get('absenceReason');
  const values = {
    name: get('name'), rank: get('rank'), brush: bnNum(get('brush')), bp: bnNum(get('bp')),
    company: get('company'), companyShort: companyShortName(get('company')) || '......',
    mobile: bnNum(get('mobile')), date: bnNum(get('date')),
    today: bnNum(get('today') || formatDateDMY(new Date())),
    months: bnNum(get('months')), monthsWord: bnNumberWords(get('months')),
    fromMonth: bnNum(get('fromMonth') || get('arrearsMonth')), arrearsMonth: bnNum(get('arrearsMonth')), reason: get('reason'),
    wifeName: get('wifeName'), marriageDate: bnNum(get('marriageDate')),
    members: bnNum(get('members')),
    days: bnNum(daysValue), daysWord: bnNumberWords(daysValue),
    fromDate: bnNum(get('fromDate')), toDate: bnNum(get('toDate')),
    leaveAddress: get('leaveAddress'), leaveMobile: bnNum(get('leaveMobile')),
    usedCL: bnNum(get('usedCL')), dueCL: bnNum(get('dueCL')),
    dutyName: get('dutyName'), dueEL: bnNum(get('dueEL')), rationId: bnNum(get('rationId')),
    absenceType: get('absenceType') || 'গরহাজির', absenceReason,
    joinDate: bnNum(get('joinDate')), dayPart: get('dayPart') || 'সকাল', joinTime: bnNum(get('joinTime'))
  };
  /* Generic remote fields: any field key is a placeholder.
     number/tel/date/time (or format:"bn") print Bengali digits,
     text/choice stay raw; {keyWord} is the Bengali number word. */
  const defs = template ? templateFields(template) : [];
  const defByKey = {};
  defs.forEach((d) => { defByKey[d.key] = d; });
  const keys = new Set(Object.keys(f).concat(defs.map((d) => d.key)));
  keys.forEach((key) => {
    const raw = get(key);
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      const def = defByKey[key];
      values[key] = def && (def.format === 'bn' ||
        ['number', 'tel', 'date', 'time'].includes(def.type)) ? bnNum(raw) : raw;
    }
    const wordKey = key + 'Word';
    if (!Object.prototype.hasOwnProperty.call(values, wordKey) &&
        (defByKey[key] || /^-?\d+(\.\d+)?$/.test(normalizeDigits(raw)))) {
      values[wordKey] = /^-?\d+(\.\d+)?$/.test(normalizeDigits(raw)) ? bnNumberWords(raw) : '';
    }
  });
  /* Raw (unformatted) values for {daysBetween(..)} / {choiceOther(..)}. */
  Object.defineProperty(values, '__raw', { value: Object.assign({}, f), enumerable: false });
  return values;
}
/* Blank BP / company must never leave broken fragments in a letter:
   "বিপি নং-," and ", -তে কর্মরত" are removed gracefully. */
function cleanupLetterText(text, values) {
  const v = values || {};
  let out = String(text == null ? '' : text);
  if (!String(v.bp == null ? '' : v.bp).trim()) {
    out = out.replace(/বিপি নং-\s*,\s*/g, '');
    out = out.replace(/,?\s*বিপি নং-\s*/g, '');
    out = out.replace(/\s*\(বিপি:-\s*\)/g, '');
  }
  if (!String(v.rationId == null ? '' : v.rationId).trim()) {
    /* Sheet template may carry a রেশন আইডি line with a blank value:
       show a fill-in blank instead of an empty gap. */
    out = out.replace(/রেশন আইডি নম্বর:\s*(?=\n|$)/g, 'রেশন আইডি নম্বর: ______');
  }
  if (!String(v.company == null ? '' : v.company).trim()) {
    out = out.replace(/,\s*-তে\s+/g, ' ');
    out = out.replace(/-তে\s+/g, '');
  }
  return out.replace(/\s+,/g, ',').replace(/,\s*,/g, ',').replace(/ {2,}/g, ' ').replace(/\s+।/g, '।');
}
function substituteTemplate(text, values) {
  const v = values || {};
  const raw = v.__raw || v;
  const rawGet = (k) => String(raw[k] == null ? '' : raw[k]).trim();
  /* Function placeholders (text only, no code):
     {daysBetween(from,to)} inclusive Bengali digits,
     {daysBetweenWord(from,to)} in words, invalid dates -> blank;
     {choiceOther(type,other)} other text when অন্যান্য is chosen. */
  let filled = String(text == null ? '' : text).replace(
    /\{(daysBetweenWord|daysBetween|choiceOther)\(([A-Za-z][A-Za-z0-9_]*)\s*,\s*([A-Za-z][A-Za-z0-9_]*)\)\}/g,
    (m, fn, a, b) => {
      if (fn === 'choiceOther') {
        return rawGet(a) === 'অন্যান্য' && rawGet(b) ? rawGet(b) : rawGet(a);
      }
      const days = absenceDays(rawGet(a), rawGet(b));
      if (days == null) return '';
      return fn === 'daysBetweenWord' ? bnNumberWords(days) : bnNum(days);
    });
  filled = filled.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, key) => {
    if (Object.prototype.hasOwnProperty.call(v, key)) return v[key] == null ? '' : String(v[key]);
    if (TEMPLATE_KEYS.includes(key)) return '';
    return m; /* unknown placeholder: leave as-is, never crash */
  });
  return cleanupLetterText(filled, v);
}
function splitParagraphs(text) {
  return String(text == null ? '' : text)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
function buildLetterModel(template, fields, overrides) {
  const f = fields || {};
  const values = buildTemplateValues(f, template);
  const ov = overrides || {};
  const subject = ov.subject != null ? String(ov.subject).trim() : substituteTemplate(template.subject, values).trim();
  const bodyText = ov.body != null ? String(ov.body) : substituteTemplate(template.body, values);
  const dateText = bnNum(f.date) || toBnDigits(formatDateDMY(new Date()));
  const isHazirId = template.id === HAZIR_APP_ID;
  /* Remote format metadata, with the hazir photo format as the
     fallback when a template carries none of it. */
  const signatureRaw = String(template.signature == null ? '' : template.signature).trim();
  const signatureType = !signatureRaw ? (isHazirId ? 'hazir' : 'standard')
    : signatureRaw.toLowerCase() === 'hazir' ? 'hazir'
    : signatureRaw.toLowerCase() === 'standard' ? 'standard' : 'custom';
  const dateRaw = String(template.datePosition == null ? '' : template.datePosition).trim().toLowerCase();
  const datePosition = dateRaw === 'bottom' || dateRaw === 'top'
    ? dateRaw : (isHazirId ? 'bottom' : 'top');
  const dateAtBottom = datePosition === 'bottom';
  const mediumLine = substituteTemplate(
    String(template.medium == null ? '' : template.medium).trim() ||
      (isHazirId ? HAZIR_MEDIUM_LINE : ''), values).trim();
  const formBorabor = [f.borabor1, f.borabor2, f.borabor3]
    .map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
  const templateBorabor = splitApplicationLines(
    Array.isArray(template.boraborLines) && template.boraborLines.length
      ? template.boraborLines : template.borabor)
    .map((line) => substituteTemplate(line, values).trim()).filter(Boolean);
  const boraborLines = formBorabor.length ? formBorabor
    : templateBorabor.length ? templateBorabor
    : (isHazirId ? HAZIR_BORABOR.slice() : DEFAULT_BORABOR.slice());
  const signatureLines = [];
  const rankBrush = digitsOnly(f.brush)
    ? [String(f.rank || '').trim(), bnNum(f.brush)].filter(Boolean).join('/')
    : String(f.rank || '').trim();
  if (rankBrush) signatureLines.push(rankBrush);
  if (digitsOnly(f.bp)) signatureLines.push('বিপি নং- ' + bnNum(f.bp));
  /* রেশন আইডি নম্বর: only বকেয়া রেশন উত্তোলন (never স্ত্রীর রেশন). The Sheet
     template wins when it carries the {rationId} token (or the user typed
     the line into a manual edit); otherwise insert the line right after
     the BP line, with a fill-in blank when the field is empty. */
  if (template.id === 'ration-uttolon' && signatureType === 'standard') {
    const tplText = [template.subject, template.body, template.extra].join('\n');
    const ovText = [ov.subject || '', ov.body || ''].join('\n');
    if (!tplText.includes('{rationId}') && !ovText.includes('রেশন আইডি')) {
      signatureLines.push('রেশন আইডি নম্বর: ' + (bnNum(f.rationId) || '______'));
    }
  }
  const company = String(f.company || '').trim();
  if (signatureType === 'hazir') {
    /* Photo signature block, replacing the standard one:
       কনস্টেবল/নম্বর, (নাম), বিপি নং, "কোম্পানি" কোম্পানি,
       পিওএম-পূর্ব বিভাগ, ঢাকা মেট্রোপলিটন পুলিশ, ঢাকা।। */
    signatureLines.length = 0;
    signatureLines.push('কনস্টেবল/' + (bnNum(f.brush) || '......'));
    if (String(f.name || '').trim()) signatureLines.push('(' + String(f.name).trim() + ')');
    if (digitsOnly(f.bp)) signatureLines.push('বিপি নং ' + bnNum(f.bp));
    signatureLines.push('"' + (companyShortName(company) || '......') + '" কোম্পানি');
    signatureLines.push('পিওএম-পূর্ব বিভাগ');
    signatureLines.push('ঢাকা মেট্রোপলিটন পুলিশ, ঢাকা।।');
  } else if (signatureType === 'custom') {
    /* Standard বিনীত নিবেদক heading + signer name (renderer), then
       these custom lines with placeholders filled. */
    signatureLines.length = 0;
    splitApplicationLines(signatureRaw).forEach((line) => {
      const filled = substituteTemplate(line, values).trim();
      if (filled) signatureLines.push(filled);
    });
  } else {
    signatureLines.push(company ? company + ', পিওএম (পূর্ব), ডেমরা, ঢাকা।' : 'পিওএম (পূর্ব), ডেমরা, ঢাকা।');
    if (digitsOnly(f.mobile)) signatureLines.push('মোবাইল: ' + bnNum(f.mobile));
  }
  return {
    dateLine: dateAtBottom
      ? 'তারিখঃ ' + dateText + (dateText.includes('খ্রি') ? '।' : 'খ্রিঃ।')
      : 'তারিখ: ' + dateText + (dateText.includes('খ্রি') ? '' : ' খ্রিঃ'),
    dateAtBottom,
    datePosition,
    mediumLine,
    signature: signatureType === 'custom' ? signatureRaw : signatureType,
    hazirSignature: signatureType === 'hazir',
    boraborLines,
    subject,
    paragraphs: splitParagraphs(bodyText),
    attachments: (template.attachments || []).map((a) => substituteTemplate(a, values)).filter(Boolean),
    extraLines: String(template.extra || '').split('\n').map((x) => substituteTemplate(x, values).trim()).filter(Boolean),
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
  const nq = normalizeSearchText(q);
  const parsed = parseLocalSearchIntent(q);
  const kwTokens = parsed.keywords.length ? parsed.keywords : parsed.tokens;
  return (list || []).filter((e) => {
    const hay = [e.title, e.category, e.note, e.unit || ''].join(' ').toLowerCase();
    if (hay.includes(q)) return true;
    if (nq && normalizeSearchText(hay).includes(nq)) return true;
    if (qDigits && digitsOnly(e.number).includes(qDigits)) return true;
    if (kwTokens.length > 1 || parsed.emergency) {
      if (kwTokens.length && kwTokens.every((t) => textTokenHit(hay, t))) return true;
    }
    return false;
  });
}

/* ---- Police phonebook (Sheet-driven, lazy-loaded) ----
   Source of truth is the Sheet "phonebook" tab (PHONEBOOK_CSV_URL), fetched
   only when the phonebook is first opened. The bundled phonebook.json.gz
   is ONLY an instant/offline fallback until the Sheet copy arrives.
   Dataset shape: {v, source, paths:[[path_bn,path_en,main_bn,main_en]...],
   entries:[[title_bn,title_en,path_idx,phones_csv,emails_csv?,header_bn?,header_en?]...]}.
   preparePhonebook precomputes grouping + lowercase search strings once. */
const PHONEBOOK_SEARCH_CAP = 100;
const PHONEBOOK_PATH_SEP = ' › ';
/* Path segments are separated by ' › ' in both languages (the English
   segment count matches the Bengali one in the dataset). */
function splitPhonebookPath(value) {
  return String(value == null ? '' : value).split(/\s*›\s*/)
    .map((x) => x.trim()).filter(Boolean);
}
/* A tree node is identified by its full Bengali segment prefix within its
   main category. The main key is part of the node key so the same path
   listed under two categories (or the merged uncategorised paths) can
   never collapse into one another or appear in two places. */
function phonebookNodeKey(mainKey, prefixBn) {
  return String(mainKey == null ? '' : mainKey) + '\u0000' + String(prefixBn == null ? '' : prefixBn);
}
function preparePhonebook(raw) {
  const rawPaths = (raw && Array.isArray(raw.paths)) ? raw.paths : [];
  const rawEntries = (raw && Array.isArray(raw.entries)) ? raw.entries : [];
  const paths = rawPaths.map((p, idx) => {
    const a = Array.isArray(p) ? p : [];
    const mainBn = String(a[2] == null ? '' : a[2]).trim();
    const bn = String(a[0] == null ? '' : a[0]).trim() || 'অন্যান্য';
    const en = String(a[1] == null ? '' : a[1]).trim();
    const segmentsBn = splitPhonebookPath(bn);
    const segmentsEn = splitPhonebookPath(en);
    return {
      idx,
      bn,
      en,
      mainBn,
      mainEn: String(a[3] == null ? '' : a[3]).trim(),
      mainKey: mainBn || '__other__',
      segmentsBn: segmentsBn.length ? segmentsBn : ['অন্যান্য'],
      /* English segment names line up 1:1 with the Bengali ones; when a
         Sheet edit breaks that, keep only the aligned prefix rather
         than guessing which English segment belongs where. */
      segmentsEn: segmentsEn.length === segmentsBn.length ? segmentsEn : [],
      count: 0,
      entryIdxs: [],
      nodeKey: null,
      nodeKeys: []
    };
  });
  const mains = [];
  const mainByKey = new Map();
  for (const path of paths) {
    if (!mainByKey.has(path.mainKey)) {
      const main = {
        key: path.mainKey,
        bn: path.mainBn || 'অন্যান্য',
        en: path.mainBn ? (path.mainEn || path.mainBn) : 'Other',
        count: 0,
        pathIdxs: [],
        rootKeys: []
      };
      mainByKey.set(path.mainKey, main);
      mains.push(main);
    }
    mainByKey.get(path.mainKey).pathIdxs.push(path.idx);
  }
  /* Hierarchical tree: one node per segment prefix. `children` holds
     child node keys in first-appearance order; `count` is the subtree
     entry count; `entryIdxs`/`pathIdx` are only for entries whose path
     ends exactly at this node (a node may have both exact entries and
     children). Identical paths under one main merge into a single node
     (pathIdx = first, pathIdxs = all, exact entries combined). */
  const nodes = new Map();
  const nodeList = [];
  for (const path of paths) {
    const main = mainByKey.get(path.mainKey);
    let parent = null;
    let prefixBn = '';
    let prefixEn = '';
    path.segmentsBn.forEach((segmentBn, depthIdx) => {
      prefixBn = depthIdx ? prefixBn + PHONEBOOK_PATH_SEP + segmentBn : segmentBn;
      const segmentEn = path.segmentsEn[depthIdx] || '';
      prefixEn = segmentEn
        ? (depthIdx && prefixEn ? prefixEn + PHONEBOOK_PATH_SEP + segmentEn : segmentEn)
        : prefixEn;
      const key = phonebookNodeKey(path.mainKey, prefixBn);
      let node = nodes.get(key);
      if (!node) {
        node = {
          id: nodeList.length,
          key,
          mainKey: path.mainKey,
          parentKey: parent ? parent.key : null,
          depth: depthIdx + 1,
          bn: segmentBn,
          en: segmentEn,
          prefixBn,
          prefixEn: segmentEn ? prefixEn : '',
          count: 0,
          exactCount: 0,
          entryIdxs: [],
          pathIdx: null,
          pathIdxs: [],
          children: []
        };
        nodes.set(key, node);
        nodeList.push(node);
        if (parent) parent.children.push(key);
        else main.rootKeys.push(key);
      } else if (!node.en && segmentEn) {
        node.en = segmentEn;
        node.prefixEn = prefixEn;
      }
      path.nodeKeys.push(key);
      parent = node;
    });
    path.nodeKey = parent ? parent.key : null;
    if (parent) {
      if (parent.pathIdx == null) parent.pathIdx = path.idx;
      parent.pathIdxs.push(path.idx);
    }
  }
  const entries = rawEntries.map((e, idx) => {
    const a = Array.isArray(e) ? e : [];
    const pathIdx = Number(a[2]);
    const path = paths[pathIdx] || { bn: 'অন্যান্য', en: '', mainBn: '', mainEn: '', mainKey: '__other__' };
    const phones = String(a[3] == null ? '' : a[3]).split(',').map((x) => x.trim()).filter(Boolean);
    const emails = String(a[4] == null ? '' : a[4]).split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    const entry = {
      idx,
      titleBn: String(a[0] == null ? '' : a[0]).trim(),
      titleEn: String(a[1] == null ? '' : a[1]).trim(),
      pathIdx: paths[pathIdx] ? pathIdx : -1,
      phones,
      emails,
      header: String(a[5] == null ? '' : a[5]).trim(),
      headerEn: String(a[6] == null ? '' : a[6]).trim()
    };
    const hay = [entry.titleBn, entry.titleEn, path.bn, path.en, path.mainBn, path.mainEn,
      entry.header, entry.headerEn, emails.join(' '), phones.join(' ')].join(' ').toLowerCase();
    entry.search = hay;
    entry.searchNorm = normalizeSearchText(hay);
    entry.digits = phones.map((ph) => digitsOnly(ph)).join(' ');
    /* Stage 14: dialer/phonebook search lowercased + normalised
       every title (14,127 entries) on each keystroke; compute
       once here, beside the existing search/searchNorm. */
    entry.titleBnLower = entry.titleBn.toLowerCase();
    entry.titleEnLower = entry.titleEn.toLowerCase();
    entry.titleBnNorm = normalizeSearchText(entry.titleBnLower);
    entry.phoneDigits = phones.map((ph) => digitsOnly(ph));
    if (paths[pathIdx]) {
      paths[pathIdx].count++;
      paths[pathIdx].entryIdxs.push(idx);
      mainByKey.get(path.mainKey).count++;
      for (const key of paths[pathIdx].nodeKeys) nodes.get(key).count++;
      const terminal = nodes.get(paths[pathIdx].nodeKey);
      if (terminal) terminal.entryIdxs.push(idx);
    }
    return entry;
  });
  for (const node of nodeList) node.exactCount = node.entryIdxs.length;
  return { total: entries.length, paths, mains, entries, nodes, nodeList };
}
/* Entries whose path ends exactly at a node (not its whole subtree). */
function phonebookNodeEntries(book, nodeOrKey) {
  if (!book || !book.nodes) return [];
  const node = typeof nodeOrKey === 'string' ? book.nodes.get(nodeOrKey) : nodeOrKey;
  if (!node) return [];
  return node.entryIdxs.map((i) => book.entries[i]);
}
/* Validate a drill-down trail against a (possibly swapped-in) dataset:
   keep the deepest prefix of the trail that still exists, so a Sheet
   edit never strands the user on a vanished group. `exact` (showing a
   node's own entries beside its sub-options) survives only when the
   full trail survives and the node still has both. */
function resolvePhonebookTrail(book, mainKey, trail, exact) {
  const cleared = { mainKey: null, trail: [], exact: false };
  if (!book || !mainKey) return cleared;
  const main = book.mains.find((m) => m.key === mainKey);
  if (!main) return cleared;
  const kept = [];
  for (const key of trail || []) {
    const node = book.nodes.get(key);
    if (!node || node.mainKey !== mainKey) break;
    if (!kept.length) {
      if (!main.rootKeys.includes(key)) break;
    } else if (node.parentKey !== kept[kept.length - 1]) break;
    kept.push(key);
  }
  const last = kept.length ? book.nodes.get(kept[kept.length - 1]) : null;
  const keepExact = Boolean(exact && last && kept.length === (trail || []).length &&
    last.children.length && last.entryIdxs.length);
  return { mainKey, trail: kept, exact: keepExact };
}
/* Global phonebook search: Bengali/English title, path, header, email and
   number digits (Bengali digits in the query work too). Multi-word queries
   match token-by-token (AND). Returns at most `cap` rendered results plus
   the true total so the UI can ask the user to refine. */
function searchPhonebook(book, rawQuery, cap) {
  const limit = cap == null ? PHONEBOOK_SEARCH_CAP : cap;
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!book || !q) return { total: 0, results: [] };
  const rawTokens = q.split(/\s+/).filter(Boolean);
  const keptTokens = rawTokens.filter((tok) =>
    !/^(number|nambar|nombor|mobile|phone|নম্বর|নাম্বার|মোবাইল|ফোন)$/.test(tok));
  const tokens = (keptTokens.length ? keptTokens : rawTokens)
    .map((tok) => ({ tok, norm: normalizeSearchText(tok), digits: digitsOnly(tok) }));
  const qDigits = digitsOnly(q);
  const scored = [];
  for (const e of book.entries) {
    let okAll = true;
    for (const t of tokens) {
      const textHit = e.search.includes(t.tok) || e.searchNorm.includes(t.norm) ||
        textTokenHit(e.search, t.tok);
      const digitHit = t.digits.length >= 2 && e.digits.includes(t.digits);
      if (!textHit && !digitHit) { okAll = false; break; }
    }
    if (!okAll) continue;
    const titleBn = e.titleBnLower != null
      ? e.titleBnLower : e.titleBn.toLowerCase();
    const titleEn = e.titleEnLower != null
      ? e.titleEnLower : e.titleEn.toLowerCase();
    let score = 10;
    if (titleBn.startsWith(q) || titleEn.startsWith(q)) score = 100;
    else if (titleBn.includes(q) || titleEn.includes(q)) score = 80;
    else if (qDigits.length >= 3 && e.digits.split(' ').some((d) => d === qDigits)) score = 70;
    else if (e.search.includes(q)) score = 50;
    scored.push({ e, score });
  }
  scored.sort((a, b) => (b.score - a.score) || (a.e.idx - b.e.idx));
  return { total: scored.length, results: scored.slice(0, limit).map((x) => x.e) };
}
function phonebookPathEntries(book, pathIdx) {
  if (!book || !book.paths[pathIdx]) return [];
  return book.paths[pathIdx].entryIdxs.map((i) => book.entries[i]);
}
/* Sheet "phonebook" tab columns:
   id,category_bn,category_en,path_bn,path_en,title_bn,title_en,
   header_bn,header_en,phones(;),emails(;),active
   Phones/emails are ';'-separated inside one cell. Phone strings are kept
   verbatim (leading zeros, 02- landline dashes) — never numericised. */
const PHONEBOOK_CSV_HEADERS = ['category_bn', 'path_bn', 'title_bn', 'phones', 'emails', 'active'];
function splitPhonebookPhones(v) {
  return String(v == null ? '' : v).split(';')
    .map((x) => normalizeDigits(x).trim())
    .filter((x) => digitsOnly(x).length >= 3);
}
function splitPhonebookEmails(v) {
  return String(v == null ? '' : v).split(/[;,]/)
    .map((x) => x.trim()).filter(Boolean);
}
/* Column order for the array form below (header order in the Sheet may
   differ; parsePhonebookCsv reorders by header name). */
const PHONEBOOK_COLUMNS = ['category_bn', 'category_en', 'path_bn', 'path_en',
  'title_bn', 'title_en', 'header_bn', 'header_en', 'phones', 'emails', 'active'];
function mapPhonebookArrays(arrays) {
  const paths = [];
  const pathIdxByKey = new Map();
  const entries = [];
  for (const a of arrays || []) {
    if (!a || !parseActive(a[10])) continue;
    const phones = splitPhonebookPhones(a[8]);
    const emails = splitPhonebookEmails(a[9]);
    if (!phones.length && !emails.length) continue;
    const catBn = String(a[0] || '').trim();
    const catEn = String(a[1] || '').trim();
    const pathBn = String(a[2] || '').trim() || catBn;
    const pathEn = String(a[3] || '').trim() || catEn;
    const key = [catBn, catEn, pathBn, pathEn].join('\u0000');
    let pathIdx = pathIdxByKey.get(key);
    if (pathIdx == null) {
      pathIdx = paths.length;
      pathIdxByKey.set(key, pathIdx);
      paths.push([pathBn, pathEn, catBn, catEn]);
    }
    const headerBn = String(a[6] || '').trim();
    const headerEn = String(a[7] || '').trim();
    entries.push([
      String(a[4] || '').trim() || String(a[5] || '').trim() || headerBn || pathBn,
      String(a[5] || '').trim(),
      pathIdx,
      phones.join(','),
      emails.join(','),
      headerBn || headerEn,
      headerEn
    ]);
  }
  return { v: 2, source: 'sheet-phonebook', paths, entries };
}
function mapPhonebookRows(objects) {
  return mapPhonebookArrays((objects || []).map((o) =>
    PHONEBOOK_COLUMNS.map((c) => (o ? o[c] : ''))));
}
/* Parse + validate the Sheet CSV. Returns the raw dataset for
   preparePhonebook, or null when the text is not the phonebook tab
   (error page, wrong gid, empty) so callers keep their fallback. */
function parsePhonebookCsv(text) {
  if (!text || String(text).trim() === '') return null;
  const rows = parseCSV(text);
  if (!rows.length) return null;
  const headers = rows[0].map((h) => String(h).trim());
  if (!hasHeaders(headers, PHONEBOOK_CSV_HEADERS)) return null;
  const colIdx = PHONEBOOK_COLUMNS.map((c) => headers.indexOf(c));
  const arrays = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    arrays.push(colIdx.map((idx) => (idx >= 0 && row[idx] != null ? row[idx] : '')));
  }
  const raw = mapPhonebookArrays(arrays);
  return raw.entries.length ? raw : null;
}

/* ---- Copy-information text (pure, unit-tested) ----
   Owner's exact member format; non-members keep the same block style
   (title / blank / unit-or-path / blank / detail block / blank /
   contact block) with only the fields their data actually has.
   Missing fields omit their line cleanly — never a blank gap.
   Note the trailing space after the quoted company line and after
   the Blood line: reproduced exactly from the owner's example. */
const COPY_INFO_UNIT = 'পিওএম পূর্ব বিভাগ, ডেমরা পুলিশ লাইন্স, ডিএমপি, ঢাকা।';
function copyInfoText(v) { return String(v == null ? '' : v).trim(); }
function copyInfoBlocks(blocks) {
  return (blocks || [])
    .map((b) => (b || []).filter((l) => l != null && String(l) !== ''))
    .filter((b) => b.length)
    .map((b) => b.join('\n'))
    .join('\n\n');
}
function copyInfoPhoneList(phones) {
  const list = Array.isArray(phones) ? phones : splitPhones(phones);
  return list.map((x) => copyInfoText(x)).filter(Boolean);
}
function copyInfoMobileLines(phones) {
  return copyInfoPhoneList(phones).map((ph) => 'মোবাইল -' + toBnDigits(ph));
}
/* "বি কোম্পানী" -> "\"বি\" কোম্পানি " (letter part quoted, কোম্পানি
   spelling + trailing space exactly as the owner's example). A bare
   letter ("বি") gets the same treatment; any other company text
   (e.g. "লাইন ওয়ার") is kept as written. */
function copyInfoCompanyLine(comp) {
  const c = copyInfoText(comp);
  if (!c) return '';
  const m = c.match(/^"?(.+?)"?\s+কোম্পান[ীি]$/);
  if (m) return '"' + m[1].trim() + '" কোম্পানি ';
  if (!c.includes('কোম্পান') && c.length <= 3) return '"' + c + '" কোম্পানি ';
  return c;
}
function copyInfoBloodLine(blood) {
  const b = copyInfoText(blood).replace(/^\(/, '').replace(/\)$/, '').trim();
  return b ? 'Blood- (' + b + ') ' : '';
}
function formatMemberCopyInfo(m) {
  const member = m || {};
  const rank = copyInfoText(member.rank);
  const brush = copyInfoText(member.brush);
  const head = (rank && brush) ? rank + '/' + toBnDigits(brush)
    : (brush ? toBnDigits(brush) : rank);
  const title = [head, copyInfoText(member.fullName || member.name)].filter(Boolean).join(' ');
  const bp = copyInfoText(member.bp);
  return copyInfoBlocks([
    [title],
    [COPY_INFO_UNIT],
    [copyInfoCompanyLine(member.comp || member.company), copyInfoBloodLine(member.blood)],
    [bp ? 'বিপি - ' + toBnDigits(bp) : '', ...copyInfoMobileLines(member.phones)]
  ]);
}
function formatDriverCopyInfo(dr) {
  const driver = dr || {};
  const type = copyInfoText(driver.type);
  const code = copyInfoText(driver.code);
  const detail = (type && code) ? type + ' · গাড়ির নম্বর ' + toBnDigits(code)
    : (code ? 'গাড়ির নম্বর ' + toBnDigits(code) : type);
  return copyInfoBlocks([
    [copyInfoText(driver.name)],
    [COPY_INFO_UNIT],
    [detail],
    copyInfoMobileLines(driver.phones)
  ]);
}
/* path: a path string, a prepared-phonebook path object ({bn}), or
   omitted to fall back to entry.pathBn / entry.path. */
function formatPhonebookCopyInfo(entry, path) {
  const e = entry || {};
  const pathText = copyInfoText(
    (path && typeof path === 'object') ? path.bn : (path || e.pathBn || e.path));
  const emails = (Array.isArray(e.emails) ? e.emails : splitPhonebookEmails(e.emails))
    .map((x) => copyInfoText(x)).filter(Boolean)
    .map((em) => 'ইমেইল - ' + em);
  return copyInfoBlocks([
    [copyInfoText(e.titleBn || e.titleEn)],
    [pathText],
    [...copyInfoMobileLines(e.phones), ...emails]
  ]);
}
function formatOfficerCopyInfo(o) {
  const officer = o || {};
  const bcs = copyInfoText(officer.bcsBatch);
  const bcsLine = !bcs ? ''
    : (bcs.includes('বিসিএস') ? toBnDigits(bcs) : toBnDigits(bcs) + ' তম বিসিএস');
  return copyInfoBlocks([
    [copyInfoText(officer.name)],
    [copyInfoText(officer.designationAndPosting || officer.designation)],
    [bcsLine]
  ]);
}
function formatEmergencyCopyInfo(e) {
  const em = e || {};
  const title = copyInfoText(em.title);
  let unit = copyInfoText(emergencyUnit(em));
  if (!unit || unit === title) unit = copyInfoText(em.category);
  if (unit === title) unit = '';
  const number = copyInfoText(em.number);
  const numberLine = !number ? ''
    : ((digitsOnly(number).length <= 6 ? 'নম্বর -' : 'মোবাইল -') + toBnDigits(number));
  return copyInfoBlocks([[title], [unit], [numberLine]]);
}

/* App texts live in the Sheet "texts" tab so wording can change without an
   app update; every key falls back to the built-in text below. */
const TEXTS_FALLBACK = {
  app_tagline: 'Dhaka Metropolitan Police',
  welcome_title: 'স্বাগতম',
  home_search_placeholder: 'খুঁজুন (নাম, ব্রাশ, বিপি, ব্যাচ, রক্ত)...',
  home_search_card_title: 'সদস্য ও সকল তথ্য সার্চ',
  home_search_card_sub: 'নাম, ব্রাশ, বিপি, মোবাইল, ব্যাচ ও রক্তের গ্রুপ একসাথে খুঁজুন',
  tile_standby_title: 'স্ট্যান্ডবাই',
  tile_standby_sub: 'সিরিয়াল লিস্ট',
  tile_drivers_title: 'ড্রাইভার',
  tile_drivers_sub: 'নম্বর ও কল',
  tile_officers_title: 'সিনিয়র অফিসার',
  tile_officers_sub: 'পদবী ও কর্মস্থল',
  tile_abedon_title: 'আবেদন',
  tile_abedon_sub: 'আবেদনপত্র তৈরি',
  emergency_button_title: 'পুলিশ ফোনবুক',
  emergency_button_sub: 'জরুরি নম্বরসহ সারা দেশের পুলিশ নম্বর',
  phonebook_button_title: 'পুলিশ ফোনবুক',
  phonebook_button_sub: 'জরুরি নম্বরসহ সারা দেশের পুলিশ নম্বর',
  emergency_search_placeholder: 'নাম, ইউনিট বা নম্বর খুঁজুন',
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
  help_body: 'হোম থেকে নাম, ব্রাশ বা বিপি নম্বর দিয়ে সদস্য খুঁজুন। ডায়ালারে নম্বর লিখলে মিলে যাওয়া সদস্য দেখাবে। পুলিশ ফোনবুকে জরুরি নম্বরসহ সারা দেশের পুলিশ নম্বর এক চাপে কল করা যাবে। আবেদন থেকে আবেদনপত্র PDF/JPG বানিয়ে প্রিন্ট করা যাবে। আপডেট পেজ থেকে তথ্য সিঙ্ক করা যাবে।',
  login_title: 'বাংলাদেশ পুলিশ',
  login_subtitle: 'আপনার সঠিক নম্বরটি ব্যবহার করুন',
  login_mobile_placeholder: 'মোবাইল নম্বর',
  login_brush_placeholder: 'কনস্টেবল/ব্রাশ নম্বর',
  login_brush_hint: 'পাসওয়ার্ড হিসেবে আপনার কনস্টেবল/ব্রাশ নম্বর ব্যবহার করুন',
  login_button: 'লগইন',
  login_footer: 'শুধুমাত্র বাংলাদেশ পুলিশের সদস্যদের জন্য',
  login_error: 'এই তথ্যে বাংলাদেশ পুলিশের কোনো তথ্য নেই। সঠিক নম্বর ব্যবহার করুন।',
  login_error_dev_hint: 'তথ্য যুক্ত করতে ডেভেলপারকে জানান।',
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
/* Built-in English for every Sheet-texts key. Bengali mode keeps the Sheet
   (owner-editable) wording; English mode uses these strings. Letter-address
   keys (borabor*) stay Bengali in both modes because the generated letter
   itself is Bengali. */
const TEXTS_EN = {
  app_tagline: 'Dhaka Metropolitan Police',
  welcome_title: 'Welcome',
  home_search_placeholder: 'Search (name, brush, BP, batch, blood)...',
  home_search_card_title: 'Search members & all information',
  home_search_card_sub: 'Search by name, brush, BP, mobile, batch and blood group together',
  tile_standby_title: 'Standby',
  tile_standby_sub: 'Serial list',
  tile_drivers_title: 'Drivers',
  tile_drivers_sub: 'Numbers & calls',
  tile_officers_title: 'Senior Officers',
  tile_officers_sub: 'Designation & posting',
  tile_abedon_title: 'Applications',
  tile_abedon_sub: 'Create application letters',
  emergency_button_title: 'Police Phonebook',
  emergency_button_sub: 'Emergency numbers & police numbers nationwide',
  phonebook_button_title: 'Police Phonebook',
  phonebook_button_sub: 'Emergency numbers & police numbers nationwide',
  emergency_search_placeholder: 'Search by name, unit or number',
  emergency_empty: 'No number found',
  gallery_title: 'Police Gallery',
  gallery_subtitle: 'Memorable stories and photos — arranged by category',
  abedon_list_title: 'Application Letters',
  abedon_list_sub: 'Choose an application, fill in your details, download the PDF/JPG and print it',
  borabor1: 'উপ-পুলিশ কমিশনার',
  borabor2: 'পিওএম পূর্ব',
  borabor3: 'ঢাকা মেট্রোপলিটন পুলিশ (ডিএমপি), ঢাকা।',
  dev_name: 'Anowar Hossain',
  dev_phone: '01847808803',
  help_title: 'How to use the app',
  help_body: 'From Home, search members by name, brush or BP number. In the Dialer, typing a number shows matching members. In the Police Phonebook, emergency numbers and police numbers nationwide can be called with one tap. From Applications, create application letters as PDF/JPG and print them. Data can be synced from the Update page.',
  login_title: 'Bangladesh Police',
  login_subtitle: 'Use your correct number',
  login_mobile_placeholder: 'Mobile number',
  login_brush_placeholder: 'Constable/brush number',
  login_brush_hint: 'Use your constable/brush number as your password',
  login_button: 'Login',
  login_footer: 'For Bangladesh Police members only',
  login_error: 'No Bangladesh Police information found for this. Please use the correct number.',
  login_error_dev_hint: 'To add your information, contact the developer.',
  login_error_mobile: 'Please use a correct 11-digit mobile number.',
  logout_button: 'Logout',
  login_list_title: 'Login List'
};
function resolveText(texts, key, lang) {
  if (lang != null && normalizeLang(lang) === 'en' && TEXTS_EN[key] != null) return TEXTS_EN[key];
  const v = texts && texts[key];
  return (typeof v === 'string' && v.trim()) ? v : (TEXTS_FALLBACK[key] || '');
}
/* Hardcoded UI chrome strings (everything outside the Sheet texts system).
   Sheet data (names, ranks, companies, letter text, gallery write-ups,
   emergency unit names) is never translated. */
const UI_TEXTS = {
  bn: {
    sub_home: 'হোম', sub_dialer: 'ডায়ালার', sub_standby: 'স্ট্যান্ডবাই লিস্ট', sub_search: 'সার্চ',
    sub_drivers: 'ড্রাইভার', sub_officers: 'সিনিয়র অফিসার', sub_gallery: 'গ্যালারি', sub_manage: 'তথ্য যোগ ও আপডেট',
    sub_abedon: 'আবেদন', sub_abedon_form: 'আবেদনপত্র', sub_law: 'Law শিখুন',
    law_search_placeholder: 'আইন, ধারা বা প্রশ্ন খুঁজুন… ৩০২ ধারা কী?', law_back: '← ফিরে যান', law_all_categories: '← সব বিভাগ',
    law_simple: 'সহজ বাংলা ব্যাখ্যা', law_main: 'মূল কথা', law_example: 'বাস্তব উদাহরণ', law_remember: 'মনে রাখুন',
    law_reference: 'রেফারেন্স', law_source: 'সরকারি source দেখুন', law_lessons_count: '{n}টি পাঠ',
    law_questions_count: '{n}টি প্রশ্ন', law_show_answer: 'উত্তর দেখুন', law_hide_answer: 'উত্তর লুকান',
    law_correct_answer: 'সঠিক উত্তর', law_explanation: 'ব্যাখ্যা', law_unknown_mark: 'অজানা হিসেবে রাখুন',
    law_unknown_marked: 'অজানা হিসেবে রাখা হয়েছে', law_submit: 'জমা দিন', law_result: 'ফলাফল',
    law_score: '{c}/{t} সঠিক ({p}%)', law_retry: 'আবার পরীক্ষা দিন', law_not_answered: 'উত্তর দেওয়া হয়নি',
    law_empty: 'এখানে এখনো কিছু যোগ হয়নি। Sheet-এ যোগ করলেই এখানে দেখা যাবে।',
    law_empty_wrong: 'এখনো কোনো ভুল উত্তর নেই। পরীক্ষা দিলে ভুলগুলো এখানে জমা হবে।',
    law_empty_unknown: 'অজানা হিসেবে রাখা কোনো প্রশ্ন নেই। পড়ার সময় “অজানা হিসেবে রাখুন” চাপলেই এখানে আসবে।',
    law_search_results: 'খোঁজার ফলাফল', law_no_result: 'কিছু পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন।',
    law_quiz_hint: 'প্রতিটি প্রশ্নের একটি উত্তর বেছে শেষে জমা দিন।', sub_emergency: 'জরুরি নম্বর', sub_phonebook: 'পুলিশ ফোনবুক', sub_owner: 'Owner Control',
    nav_home: 'হোম', nav_phonebook: 'ফোনবুক', nav_dialer: 'ডায়ালার', nav_gallery: 'গ্যালারি', nav_manage: 'আপডেট', nav_owner: 'Owner',
    filter_all: 'সব', filter_officers: 'অফিসার', filter_si: 'এসআই', filter_asi: 'এএসআই', filter_nayek: 'নায়েক', filter_constable: 'কং',
    mobile_label: 'মোবাইল', mobile_number_label: 'মোবাইল নম্বর', details_label: 'বিস্তারিত তথ্য', rank_number_label: 'পদবী ও নম্বর', smart_card_unit: 'পিওএম পূর্ব, ডেমরা', no_number: 'নম্বর নেই', copy: 'কপি', call: 'কল',
    batch_prefix: 'ব্যাচ {b}', batch_label: 'ব্যাচ', profile_photo_expand: 'ছবি বড় করে দেখুন', no_name: '(নাম নেই)', bp_label: 'বিপি নম্বর', blood_label: 'রক্তের গ্রুপ',
    company_label: 'কোম্পানী', joined_label: 'যোগদান', driver_badge: 'ড্রাইঃ', code_label: 'কোড {c}',
    profile4_unit: 'পিওএম পূর্ব', profile4_dmp: 'ঢাকা মেট্রোপলিটন পুলিশ', driver_type_label: 'ধরন', vehicle_label: 'গাড়ির নম্বর',
    members_drivers_counts: 'সদস্য {m} জন · ড্রাইভার {d} জন',
    found_count: '{n} জন পাওয়া গেছে', show_more: 'আরও দেখান ({n})', officers_count: '{n} জন অফিসার',
    numbers_count: '{n}টি নম্বর',
    bcs_badge: 'বিসিএস {b} তম', officer_details: 'বিস্তারিত দেখুন', officer_kicker: 'অফিসার #{n}',
    officer_bcs_suffix: ' · বিসিএস {b}', officer_batch_value: '{b} তম বিসিএস',
    view_large: 'বড় করে দেখুন', all_categories: '← সব বিভাগ', gallery_fallback_cat: 'গ্যালারি',
    dialer_placeholder: 'নাম, ব্রাশ বা যেকোনো নম্বর লিখুন', dialer_source_member: 'সদস্য', dialer_source_driver: 'ড্রাইভার', dialer_source_phonebook: 'ফোনবুক', dialer_loading_phonebook: 'ফোনবুক লোড হচ্ছে…', call_now: 'কল করুন', call_now_num: 'কল করুন ({d})',
    matched: 'মিলেছে', call_with_num: 'কল করুন · {n}', copy_number: 'নম্বর কপি করুন',
    copy_info: 'তথ্য কপি করুন', info_copied: 'তথ্য কপি হয়েছে',
    no_mobile_member: 'এই সদস্যের কোনো মোবাইল নম্বর সংরক্ষিত নেই', no_mobile_driver: 'এই ড্রাইভারের কোনো মোবাইল নম্বর সংরক্ষিত নেই',
    blood_prefix: 'রক্ত: {b}', driver_sub: 'ড্রাইভার · গাড়ির নম্বর {c}', compact_driver_sub: 'ড্রাইঃ · গাড়ি {c}',
    dialer_idle_title: 'সব নম্বর এক ডায়ালারে',
    dialer_idle_body: 'নাম, ব্রাশ নম্বর, গাড়ির নম্বর বা যেকোনো ফোন নম্বর লিখলেই সদস্য, ড্রাইভার ও পুলিশ ফোনবুক — সব জায়গা থেকে মিল দেখাবে এবং এক ট্যাপে কল করা যাবে।',
    no_match_badge: 'মিল পাওয়া যায়নি', no_match_body: 'এই নামে/নম্বরে কোথাও কোনো মিল পাওয়া যায়নি',
    other_matches: 'অন্যান্য মিল ({n})', aria_call: 'কল করুন',
    generate_btn: 'তালিকা তৈরি করুন ({n})', standby_people: '{n} জন', copy_list: 'কপি করুন · {h} ({n})',
    list_copied: 'পুরো লিস্ট কপি হয়েছে', add_missing: 'যোগ করুন', standby_empty: 'কোনো নম্বর পাওয়া যায়নি',
    standby_create_title: 'স্ট্যান্ডবাই লিস্ট তৈরি ও Save',
    standby_title_ph: 'লিস্টের নাম (খালি রাখলে স্ট্যান্ডবাই ১, ২… হবে)',
    standby_date_label: 'তারিখ',
    standby_pick_ph: 'সদস্যের নাম বা কং নম্বর খুঁজে যোগ করুন',
    standby_selected: 'বাছাই করা সদস্য: {n} জন',
    standby_save_btn: 'Save করুন',
    standby_need_members: 'আগে অন্তত একজন সদস্য যোগ করুন।',
    standby_saved_shared: 'স্ট্যান্ডবাই লিস্ট Save হয়েছে — সবাই দেখতে পাবে।',
    standby_saved_local: 'এই ফোনে Save হয়েছে। সার্ভার চালু হলে সবার কাছে যাবে।',
    standby_saved_title: 'Save করা স্ট্যান্ডবাই লিস্ট',
    standby_search_ph: 'লিস্ট, তারিখ, নাম বা কং নম্বর খুঁজুন',
    standby_saved_empty: 'এখনো কোনো স্ট্যান্ডবাই লিস্ট Save হয়নি।',
    standby_by: 'তৈরি করেছেন: {name}',
    standby_local_badge: 'এই ফোনে আছে',
    standby_share_btn: 'শেয়ার', standby_whatsapp_btn: 'WhatsApp',
    standby_delete_btn: 'মুছুন', standby_deleted: 'লিস্ট মুছে ফেলা হয়েছে',
    standby_delete_failed: 'মোছা যায়নি। আবার চেষ্টা করুন।',
    standby_remove: 'বাদ দিন',
    add_missing_toast: 'ওয়েবে নতুন সদস্য যোগ করা যায় না — অ্যাডমিন Sheet থেকে আপডেট করুন',
    data_sync: 'ডাটা সিঙ্ক', sync_now: 'সিঙ্ক করুন', online: 'অনলাইন', offline: 'অফলাইন',
    last_sync: 'সর্বশেষ সিঙ্ক: {t}', never_synced: 'এখনো হয়নি',
    data_version_line: 'ডাটা সংস্করণ: {v}', updated_suffix: ' · হালনাগাদ: {d}',
    sync_not_configured: 'Sync লিংক বসানো হয়নি — সেভ করা ডাটা চলছে',
    syncing: 'সিঙ্ক হচ্ছে…', data_updated: 'ডাটা আপডেট হয়েছে', data_current: 'ডাটা ইতিমধ্যে হালনাগাদ আছে',
    sync_failed: 'সিঙ্ক হয়নি — সেভ করা ডাটা দেখানো হচ্ছে',
    sync_link_missing: 'Sync লিংক এখনো বসানো হয়নি — সেভ করা ডাটা দেখানো হচ্ছে',
    offline_saved_shown: 'ইন্টারনেট নেই — সেভ করা ডাটা দেখানো হচ্ছে',
    data_info_title: 'ডাটা তথ্য', data_counts: 'সদস্য {m} জন · ড্রাইভার {d} জন · সিনিয়র অফিসার {o} জন',
    offline_saved_line: 'অফলাইনেও সেভ করা ডাটা চলবে',
    data_stale: 'তথ্য পুরনো হতে পারে',
    notice_title: 'নোটিশ', update_available_title: 'নতুন সংস্করণ এসেছে',
    update_available_msg: 'সর্বশেষ ডাটা ও সুবিধা পেতে অ্যাপটি আপডেট করুন।',
    update_now_btn: 'আপডেট করুন', later_btn: 'পরে', refresh_btn: 'রিফ্রেশ করুন',
    sw_banner_text: 'নতুন সংস্করণ এসেছে — রিফ্রেশ করে আপডেট করুন।', sw_toast: 'নতুন সংস্করণ এসেছে',
    tile_sync_sub: 'সর্বশেষ তথ্য আনুন', guide_tile: 'নির্দেশিকা', guide_tile_sub: 'ব্যবহারের নিয়ম',
    developer_tile: 'ডেভেলপার', share_tile: 'অ্যাপ শেয়ার করুন', share_tile_sub: 'লিংক পাঠান',
    install_tile: 'অ্যাপ ইনস্টল করুন', install_tile_sub: 'হোম স্ক্রিনে যোগ করুন',
    welcome_guide_tile: 'স্বাগতম গাইড', welcome_guide_sub: 'শুরুর নির্দেশনা',
    login_info_title: 'লগইন তথ্য', session_rank_brush: 'কং/{brush}',
    admin_not_connected: 'লগইন তালিকার সার্ভার এখনো যুক্ত হয়নি।', admin_loading: 'তালিকা লোড হচ্ছে…',
    admin_meta: 'মোট {r}টি লগইন রেকর্ড · মোট লগইন {t} বার', admin_login_times: 'লগইন {n} বার',
    admin_empty: 'এখনো কেউ লগইন করেনি।', admin_failed: 'তালিকা আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
    notif_title: 'নোটিফিকেশন', notif_sub: 'আপনার জন্য পাঠানো বার্তা',
    notif_empty: 'কোনো নোটিফিকেশন নেই।', notif_loading: 'নোটিফিকেশন লোড হচ্ছে…',
    notif_failed: 'নোটিফিকেশন আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
    notif_enable: 'নোটিফিকেশন চালু করুন', notif_enabled: 'নোটিফিকেশন চালু আছে',
    notif_unread: '{n}টি অপঠিত', notif_from: 'প্রেরক: {name}', notif_to_all: 'সবার কাছে',
    notif_compose_title: 'নোটিফিকেশন পাঠান (শুধু Owner)',
    notif_recipient_ph: 'সদস্যের নাম বা কং নম্বর খুঁজুন',
    notif_all_btn: 'সবার কাছে পাঠান', notif_selected: 'প্রাপক: {name}',
    notif_title_ph: 'শিরোনাম', notif_body_ph: 'বার্তা লিখুন',
    notif_send: 'পাঠান', notif_sending: 'পাঠানো হচ্ছে…', notif_sent: 'নোটিফিকেশন পাঠানো হয়েছে',
    notif_send_failed: 'পাঠানো যায়নি। আবার চেষ্টা করুন।',
    notif_not_connected: 'নোটিফিকেশন সার্ভার এখনো যুক্ত হয়নি।',
    notif_need_recipient: 'আগে প্রাপক বাছুন বা "সবার কাছে" চাপুন।',
    notif_need_text: 'শিরোনাম ও বার্তা লিখুন।',
    dev_message_title: 'ডেভেলপারকে বার্তা পাঠান', dev_message_ph: 'আপনার বার্তা লিখুন',
    feedback_tile: 'সমস্যা / মতামত জানান', feedback_tile_sub: 'অ্যাপের সমস্যা বা নতুন আইডিয়া',
    feedback_title: 'সমস্যা / মতামত জানান',
    feedback_intro: 'অ্যাপে কোনো সমস্যা পেলে বা নতুন সুবিধা চাইলে এখানে জানান। নিজের তথ্য বদলাতে হলে ডেভেলপার টাইল থেকে বার্তা পাঠান।',
    feedback_category: 'কী ধরনের সমস্যা?', feedback_desc_label: 'বিস্তারিত লিখুন',
    feedback_desc_ph: 'কী সমস্যা হচ্ছে, কোন পেজে — সহজ করে লিখুন',
    feedback_desc_short: 'আরেকটু বিস্তারিত লিখুন (কমপক্ষে ৫ অক্ষর)।',
    feedback_screenshot_add: 'স্ক্রিনশট যোগ করুন (ইচ্ছা হলে)',
    feedback_screenshot_remove: 'স্ক্রিনশট বাদ দিন',
    feedback_screenshot_bad: 'ছবিটা নেওয়া যায়নি। অন্য ছবি বেছে নিন।',
    feedback_submit: 'রিপোর্ট পাঠান', feedback_retry: 'আবার পাঠান',
    feedback_sent_title: 'রিপোর্ট পাঠানো হয়েছে ✓',
    feedback_sent_line: 'আপনার রিপোর্ট নম্বর: {id} — এটি রেখে দিন।',
    feedback_failed: 'পাঠানো যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন। আপনার লেখা রয়ে গেছে।',
    feedback_server_pending: 'এই সুবিধাটি এখনো চালু হয়নি (সার্ভার আপডেট বাকি)। আপনার লেখা রয়ে গেছে — পরে আবার চেষ্টা করুন।',
    feedback_new_report: 'আরেকটি রিপোর্ট',
    owner_feedback_title: 'সমস্যা / মতামত রিপোর্ট',
    owner_feedback_sub: 'সদস্যদের রিপোর্ট দেখুন ও স্ট্যাটাস বদলান',
    owner_feedback_loading: 'রিপোর্ট আসছে… না এলে সার্ভার আপডেট (v8 redeploy) বাকি আছে।',
    owner_feedback_empty: 'এখনো কোনো রিপোর্ট আসেনি',
    owner_feedback_screenshot: 'স্ক্রিনশট দেখুন',
    owner_feedback_screenshot_failed: 'স্ক্রিনশট আনা যায়নি',
    dev_message_sent: 'বার্তা পাঠানো হয়েছে', dev_message_empty: 'আগে বার্তা লিখুন।',
    admin_see_more: 'আরও দেখুন', admin_see_less: 'কম দেখুন',
    admin_profile_missing: 'এই সদস্যের প্রোফাইল পাওয়া যায়নি।',
    notif_user_message: 'ব্যবহারকারীর বার্তা',
    login_blocked: 'আপনার অ্যাকাউন্টটি বন্ধ করা হয়েছে। ডেভেলপারকে জানান।',
    owner_control_title: 'Owner Control',
    owner_control_sub: 'শুধু Owner-এর জন্য — অন্য কেউ এই অংশ দেখতে পাবে না।',
    nav_admin: 'Admin', sub_admin: 'Admin Control',
    admin_control_title: 'Admin Control',
    admin_control_sub: 'সদস্য, নোটিস ও রিপোর্ট — শুধু Admin-এর জন্য।',
    owner_admins_title: 'Admin ব্যবস্থাপনা',
    owner_admins_sub: 'Admin বানান বা সরিয়ে দিন',
    owner_admins_note: 'কে Admin হবে আর সে কি কি করতে পারবে — সব আপনি ঠিক করবেন। যেটা OFF থাকবে, সে সেটা করতে পারবে না। সবার কাছে নোটিফিকেশন পাঠানো ও আবেদন ফর্ম শুধু আপনারই থাকবে।',
    owner_admins_empty: 'এখনো কোনো Admin নেই।',
    owner_admins_appoint: 'নতুন Admin বানান',
    owner_admins_make: 'Admin বানান', owner_admins_remove: 'সরিয়ে দিন',
    owner_admins_perm_title: 'কি কি করতে পারবে',
    owner_admins_perm_edit: 'Permission বদলান',
    owner_admins_perm_save: 'সেভ করুন',
    owner_admins_perm_cancel: 'বাতিল',
    owner_admins_perm_none: 'কোনো permission নেই',
    owner_admins_made: 'Admin বানানো হয়েছে ✓',
    owner_admins_perm_saved: 'Permission সেভ হয়েছে ✓',
    owner_admins_removed: 'Admin সরিয়ে দেওয়া হয়েছে ✓',
    owner_admins_perm_server: 'Admin হয়েছে, কিন্তু permission সেভ হয়নি — server update (v10) লাগবে।',
    owner_admins_not_owner: 'হয়নি — Owner হিসেবে লগইন আছে কিনা দেখে আবার চেষ্টা করুন।',
    owner_admins_failed: 'হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    perm_denied: 'এই কাজের permission Owner বন্ধ করে রেখেছেন।',
    owner_audit_title: 'অডিট লগ', owner_audit_sub: 'কে কখন কী বদলেছে',
    owner_audit_empty: 'এখনো কোনো বদলের রেকর্ড নেই।',
    rbac_loading: 'লোড হচ্ছে…',
    rbac_server_pending: 'আনা যায়নি — সার্ভার আপডেট (redeploy) বাকি থাকলে পরে আবার চেষ্টা করুন।',
    owner_menu_sub: 'কন্ট্রোল বেছে নিতে চাপ দিন', owner_back: '← ফিরে যান',
        owner_dashboard_sub: 'আজকের লগইন ও মোট হিসাব',
    owner_member_sub: 'যেকোনো সদস্যের তথ্য বদলান',
    owner_notice_sub: 'নোটিস ব্যানার ও আপডেট ট্যাবের নিউজ',
    owner_homeloop_sub: 'স্বাগতম কার্ডে ঘূর্ণায়মান নিউজ বদলান',
    owner_duty_sub: 'একসাথে সবার কাছে পাঠান',
    owner_block_sub: 'সদস্য বন্ধ বা খুলে দিন',
    owner_maintenance_sub: 'সবার জন্য অ্যাপ বন্ধ রাখুন',
    owner_applications_sub: 'জমা দেওয়া আবেদন দেখুন',
    owner_stats_sub: 'সদস্য ও লগইনের হিসাব',
    owner_logins_sub: 'কে লগইন করেছে দেখুন',
owner_dashboard_title: 'Live Dashboard',
    owner_dash_today: 'আজ লগইন', owner_dash_total: 'মোট সদস্য',
    owner_dash_logged: 'লগইন করেছেন', owner_dash_online: '২৪ ঘণ্টায় সক্রিয়',
    owner_dash_recent: 'সাম্প্রতিক লগইন', owner_dash_company: 'কোম্পানি অনুযায়ী সদস্য',
    owner_dash_empty: 'লগইন তথ্য লোড হচ্ছে…',
    owner_stats_title: 'পরিসংখ্যান',
    owner_stats_line: 'মোট সদস্য {m} জন · লগইন করেছেন {l} জন · মোট লগইন {t} বার',
    owner_stats_online: 'গত ২৪ ঘণ্টায় সক্রিয় {o} জন · সর্বশেষ লগইন: {last}',
    owner_stats_company: '{comp}: মোট {total} জন, লগইন {logged} জন',
    owner_unknown_company: 'কোম্পানি জানা নেই',
    owner_stats_empty: 'লগইন তথ্য এখনো লোড হয়নি — রিফ্রেশ চাপুন।',
    owner_member_title: 'সদস্য যোগ / সম্পাদনা',
    owner_member_search_ph: 'সদস্যের নাম বা কং নম্বর খুঁজুন',
    owner_member_new: 'নতুন সদস্য',
    owner_member_save: 'সদস্য সেভ করুন',
    member_add_title: 'নতুন সদস্য যোগ করুন',
    member_add_save: 'যোগ করুন',
    member_add_done: 'সদস্য যোগ হয়েছে।',
    member_add_exists: 'এই কং নম্বরের সদস্য আগেই আছে। তথ্য বদলাতে হলে ডেভেলপারকে জানান।',
    aria_add_member: 'নতুন সদস্য যোগ করুন',
    owner_f_brush: 'কং/ব্রাশ নম্বর', owner_f_name: 'পুরো নাম', owner_f_rank: 'পদবি',
    owner_f_phones: 'মোবাইল নম্বর (একাধিক হলে ; দিয়ে আলাদা করুন)',
    owner_f_blood: 'রক্তের গ্রুপ', owner_f_comp: 'কোম্পানি', owner_f_bp: 'BP নম্বর',
    owner_f_join: 'যোগদানের তারিখ', owner_f_batch: 'ব্যাচ',
    owner_member_need_brush: 'সঠিক কং/ব্রাশ নম্বর দিন।',
    owner_member_need_name: 'সদস্যের পুরো নাম দিন।',
    owner_member_bad_phones: 'মোবাইল নম্বর সঠিক ১১ ডিজিটের হতে হবে।',
    owner_notice_title: 'নিউজ/নোটিস বদলান',
    owner_notice_ph: 'নোটিশের লেখা — খালি রাখলে নোটিশ মুছে যাবে',
    owner_notice_save: 'নোটিশ সেভ করুন',
    owner_notice_preview: 'প্রিভিউ — সবার ফোনে এভাবে দেখাবে', owner_notice_clear: 'নিউজ/নোটিস মুছুন', owner_notice_none: '(কোনো নিউজ/নোটিস নেই)',
    owner_news_count: 'মোট নিউজ: {n}টি', owner_news_title_ph: 'নিউজের শিরোনাম', owner_news_add: 'নতুন নিউজ যোগ করুন', owner_news_edit: 'সম্পাদনা', owner_news_delete: 'মুছুন', owner_news_need: 'শিরোনাম বা লেখা দিন।', owner_news_too_long: 'নিউজ অনেক বড় হয়ে গেছে — পুরনো নিউজ মুছে ছোট করুন।',
    owner_homeloop_title: 'হোম নিউজ (লুপ)',
    owner_homeloop_count: 'মোট হোম নিউজ: {n}টি',
    owner_homeloop_ph: 'নিউজের লেখা লিখুন',
    owner_homeloop_add: 'নতুন নিউজ যোগ করুন',
    owner_homeloop_preview: 'প্রিভিউ — হোম স্ক্রিনে এই ক্রমেই ঘুরবে',
    owner_homeloop_save: 'সেভ করুন — সবার ফোনে যাবে',
    owner_homeloop_need_text: 'আগে নিউজের লেখা লিখুন।',
    owner_homeloop_need_one: 'কমপক্ষে একটা নিউজ রাখতে হবে।',
    owner_homeloop_pipe: '"|" চিহ্ন দেওয়া যাবে না — ওটা নিউজ আলাদা করার চিহ্ন।',
    owner_homeloop_too_long: 'নিউজ অনেক বড় হয়ে গেছে — ছোট করে লিখুন।',
    owner_homeloop_partial_first: 'প্রথম নিউজটা সেভ হয়েছে, বাকিগুলো হয়নি। আবার সেভ চাপুন।',
    owner_homeloop_partial_rest: 'বাকি নিউজগুলো সেভ হয়েছে, প্রথমটা হয়নি। আবার সেভ চাপুন।',
    owner_block_title: 'অ্যাকাউন্ট বন্ধ (Block)',
    owner_block_list: 'বন্ধ আছে: {list}', owner_block_none: 'কোনো অ্যাকাউন্ট বন্ধ নেই।',
    owner_block_ph: 'কং/ব্রাশ নম্বর',
    owner_block_btn: 'বন্ধ করুন', owner_unblock_btn: 'খুলে দিন',
    owner_block_need_brush: 'সঠিক কং/ব্রাশ নম্বর দিন।',
    owner_maintenance_title: 'রক্ষণাবেক্ষণ (Maintenance)',
    owner_maintenance_on: 'রক্ষণাবেক্ষণ এখন চালু আছে — আপনি ছাড়া সবাই বন্ধ পর্দা দেখবে।',
    owner_maintenance_off: 'রক্ষণাবেক্ষণ এখন বন্ধ আছে — অ্যাপ সবার জন্য খোলা।',
    owner_maintenance_enable: 'রক্ষণাবেক্ষণ চালু করুন',
    owner_maintenance_disable: 'রক্ষণাবেক্ষণ বন্ধ করুন',
    owner_duty_title: 'ডিউটি লিস্ট পাঠান (সবার কাছে)',
    owner_duty_ph: 'ডিউটি লিস্ট এখানে লিখুন বা পেস্ট করুন',
    owner_duty_send: 'ডিউটি লিস্ট পাঠান',
    owner_duty_need_text: 'আগে ডিউটি লিস্ট লিখুন।',
    owner_forms_title: 'আবেদন ফর্ম', owner_forms_sub: 'ফর্ম যোগ / বদল / লুকান — আপডেট ছাড়াই',
    owner_forms_new: 'নতুন ফর্ম যোগ করুন', owner_forms_edit: 'সম্পাদনা',
    owner_forms_hide: 'লুকান', owner_forms_show: 'আবার দেখান',
    owner_forms_delete: 'মুছে ফেলুন', owner_forms_hidden: 'লুকানো আছে',
    owner_forms_visible: 'সবাই দেখতে পাচ্ছে',
    owner_forms_delete_confirm: 'এই ফর্মটি একেবারে মুছে যাবে। নিশ্চিত?',
    owner_form_name: 'ফর্মের নাম', owner_form_subtitle: 'ছোট বর্ণনা',
    owner_form_subject: 'বিষয়', owner_form_body: 'মূল লেখা',
    owner_form_extra: 'নিচের অতিরিক্ত লাইন (ঐচ্ছিক)',
    owner_form_chips: 'নিচের বোতাম চাপলে লেখায় বসবে — সদস্যের তথ্য নিজে নিজে আসবে',
    owner_form_custom: 'নিজের ঘর যোগ করুন', owner_form_custom_label: 'ঘরের নাম',
    owner_form_custom_type: 'ধরন', owner_form_custom_add: 'ঘর যোগ করুন',
    owner_form_preview: 'প্রিভিউ — সদস্যরা এমন দেখবে',
    owner_form_save: 'সেভ করুন — সবার কাছে যাবে', owner_form_back: 'ফর্মের তালিকায় ফিরুন',
    owner_form_need: 'ফর্মের নাম, বিষয় আর মূল লেখা — তিনটাই লাগবে।',
    owner_form_loading: 'ফর্মের তালিকা আসছে…',
    owner_form_type_text: 'লেখা', owner_form_type_date: 'তারিখ',
    owner_form_type_number: 'সংখ্যা', owner_form_type_choice: 'পছন্দ',
    owner_form_choice_options: 'পছন্দগুলো কমা দিয়ে লিখুন',
    owner_applications_title: 'আবেদনসমূহ',
    owner_applications_empty: 'এখনো কোনো আবেদনের রেকর্ড আসেনি।',
    owner_saved: 'সেভ হয়েছে',
    owner_save_failed: 'সেভ হয়নি। আবার চেষ্টা করুন।',
    owner_backend_update_needed: 'সার্ভার আপডেট দরকার — নতুন Apps Script deploy করতে হবে।',
    refresh: 'রিফ্রেশ',
    verifying: 'যাচাই হচ্ছে…', welcome_toast: 'স্বাগতম, {name}', logged_out: 'লগআউট হয়েছে',
    session_expired: 'নিরাপত্তার জন্য আপনার লগইনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।',
    confirm_admin_appoint: '{name}-কে Admin বানাবেন? তিনি সদস্যের তথ্য, নোটিস ও রিপোর্ট দেখতে/বদলাতে পারবেন।',
    confirm_admin_remove: '{name}-কে Admin থেকে সরিয়ে দেবেন?',
    confirm_maintenance_on: 'রক্ষণাবেক্ষণ চালু করলে আপনি ছাড়া সবাই বন্ধ পর্দা দেখবে। চালু করবেন?',
    confirm_maintenance_off: 'রক্ষণাবেক্ষণ বন্ধ করলে অ্যাপ সবার জন্য খুলে যাবে। বন্ধ করবেন?',
    login_wait: 'অনেকবার ভুল চেষ্টা হয়েছে। {s} সেকেন্ড পর আবার চেষ্টা করুন।',
    login_welcome_title: 'ওয়েলকাম',
    login_welcome_text: 'এই অ্যাপটি বাংলাদেশ পুলিশের ডিএমপি-এর বিভিন্ন কাজের সুবিধার জন্য তৈরি করা হয়েছে।',
    login_dev_help: 'যেকোনো সমস্যার জন্য ডেভেলপারকে জানান', welcome_dev_btn: 'ডেভেলপারকে জানান', welcome_update_btn: 'আপডেট',
    abedon_note: 'আবেদনপত্র এই ফোনেই তৈরি হয়। ডাউনলোড/প্রিন্ট করলে আবেদনের ধরন ও আপনার নাম-কং নম্বর ডেভেলপারের কাছে রেকর্ড হিসেবে যাবে।',
    abedon_form_sub: 'তথ্য পূরণ করুন — নিচে আবেদনপত্র তৈরি হচ্ছে',
    subject_label: 'বিষয়', body_label: 'আবেদনের লেখা — চাইলে বদলে নিন',
    reset_btn: 'মূল লেখায় ফিরুন', preview_label: 'প্রিভিউ',
    pdf_btn: 'PDF ডাউনলোড', jpg_btn: 'JPG ডাউনলোড', print_btn: 'প্রিন্ট',
    applicant_info: 'আবেদনকারীর তথ্য', borabor_title: 'বরাবর', application_info: 'আবেদনের তথ্য',
    line_label: 'লাইন {n}', member_found: 'সদস্য পাওয়া গেছে: {name}',
    required_toast: 'আগে "{label}" ঘরটি পূরণ করুন',
    image_failed: 'ছবি তৈরি করা যায়নি', pdf_failed: 'PDF তৈরি করা যায়নি', print_failed: 'প্রিন্ট করা যায়নি',
    restored_toast: 'মূল লেখায় ফিরে গেছে', abedon_default_sub: 'আবেদনপত্র তৈরি করুন',
    field_brush: 'ব্রাশ নং', field_name: 'আবেদনকারীর নাম', field_rank: 'পদবী', field_bp: 'বিপি নং',
    field_company: 'কোম্পানি', field_mobile: 'মোবাইল নং', field_date: 'তারিখ', date_placeholder: 'দিন/মাস/বছর',
    em_back: '← সব ইউনিট', em_call_aria: '{title} নম্বরে কল করুন',
    emergency_section: 'জরুরি নম্বর', phonebook_section: 'সারা দেশের পুলিশ ফোনবুক',
    phonebook_search_placeholder: 'নাম, ইউনিট বা নম্বর খুঁজুন',
    phonebook_total: 'মোট {n}টি এন্ট্রি', phonebook_entries_count: '{n}টি এন্ট্রি',
    phonebook_results: '{n}টি ফলাফল', phonebook_refine: 'আরও {n}টি আছে — সার্চ আরও নির্দিষ্ট করুন',
    phonebook_empty: 'কোনো নম্বর পাওয়া যায়নি',
    phonebook_loading: 'ফোনবুক লোড হচ্ছে… প্রথমবার প্রায় ৭.৫ MB ডাউনলোড হতে পারে, একটু অপেক্ষা করুন।',
    phonebook_updating: 'সর্বশেষ ফোনবুক আনা হচ্ছে… (প্রায় ৭.৫ MB)',
    phonebook_error: 'ফোনবুক লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
    phonebook_unsupported: 'এই ব্রাউজারে ফোনবুক খোলা যাচ্ছে না। নতুন ব্রাউজারে চেষ্টা করুন।',
    phonebook_back_categories: '← সব বিভাগ', phonebook_back_list: '← আগের তালিকা',
    phonebook_own_numbers: 'এই গ্রুপের নম্বর',
    phonebook_email: 'ইমেইল', field_ration_id: 'রেশন আইডি নম্বর',
    faq_sub: 'প্রশ্নে ক্লিক করলে উত্তর দেখতে পাবেন',
    faq_q1: 'Q- কিভাবে Standby পার্টির লিস্ট তৈরী করবেন?',
    faq_a1: 'একই বক্সে যেকোনোভাবে লিখুন — কমা দিয়ে ব্রাশ নম্বর, প্রতি লাইনে একজন, বা নাম-কং মিশিয়ে পেস্ট করুন। Day/Night ও নম্বর বেছে "তালিকা তৈরি করুন" বাটনে চাপ দিন; এলোমেলো লেখা নিজে বুঝে সাজিয়ে দেবে। নিচের ছবিতে উদাহরণ দেখানো হলো:',
    faq_q2: 'Q- Apps টি দিয়ে কি কি করা যাবে?',
    faq_a2_1: 'যেকোনো Force-এর নাম্বার খুঁজতে পারবেন।',
    faq_a2_2: 'যেকোনো ড্রাইভারের নাম্বার খুঁজতে পারবেন।',
    faq_a2_3: 'ডেমরা পুলিশ লাইনে কর্মরত যেকোনো পুলিশ সদস্যের BP নাম্বার খুঁজতে পারবেন।',
    faq_a2_4: 'যেকোনো ব্যক্তির রক্তের গ্রুপ খুঁজতে পারবেন।',
    welcome_dialog_title: 'স্বাগতম! DMP',
    welcome_dialog_body: 'এই অ্যাপটি ঢাকা মেট্রোপলিটন পুলিশ (ডিএমপি), ঢাকা-এর দাপ্তরিক কাজের সুবিধার্থে তৈরি করা হয়েছে।',
    welcome_dialog_h1: 'অ্যাপটির প্রধান সুবিধাসমূহ:',
    welcome_dialog_li1: 'যেকোনো ফোর্সের মোবাইল নম্বর ও তথ্য দ্রুত খুঁজে বের করা।',
    welcome_dialog_li2: 'প্রয়োজনীয় ড্রাইভারদের মোবাইল নম্বর সহজেই সংগ্রহ করা।',
    welcome_dialog_li3: 'মুহূর্তের মধ্যেই নির্ভুলভাবে স্ট্যান্ডবাই পার্টির সিরিয়াল লিস্ট তৈরি করা।',
    welcome_dialog_li4: 'পুলিশ ফোনবুক থেকে সারা দেশের পুলিশ ইউনিটের নম্বর খুঁজে এক চাপে কল করা।',
    welcome_dialog_h2: 'লিস্ট জেনারেট করার নিয়ম:',
    welcome_dialog_caption: 'উদাহরণ: কমা দিয়ে ব্রাশ নম্বর লিখে জেনারেট করুন',
    welcome_dialog_btn: 'ঠিক আছে / শুরু করুন',
    name_label: 'নাম', bcs_batch_label: 'বিসিএস ব্যাচ', post_label: 'পদবী ও বর্তমান কর্মস্থল',
    dev_line1: 'কং/{brush} - মোবাঃ {phone}', dev_line2: '{comp}, BP- {bp}', dev_blood: 'Blood. {b}',
    maintenance_title: 'রক্ষণাবেক্ষণ চলছে',
    maintenance_default: 'অ্যাপটি সাময়িকভাবে রক্ষণাবেক্ষণে আছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    retry_btn: 'আবার চেষ্টা করুন',
    share_title: 'DMP ডিরেক্টরি', share_text: 'DMP ডিরেক্টরি অ্যাপ',
    share_dialog_title: 'অ্যাপ শেয়ার করুন',
    share_link_option: 'Link share করুন', share_link_sub: 'অ্যাপের web link পাঠান',
    share_full_option: 'পুরো app share করুন', share_full_sub: 'পুরো অ্যাপের ডাউনলোড লিংক পাঠান',
    apk_link_copied: 'অ্যাপ ডাউনলোডের লিংক কপি হয়েছে',
    link_copied: 'অ্যাপের লিংক কপি হয়েছে', copy_failed: 'কপি করা যায়নি', number_copied: 'নম্বর কপি হয়েছে',
    install_hint: 'ব্রাউজারের মেনু থেকে "Add to Home screen" / "Install app" বেছে নিন',
    data_load_failed: 'ডাটা লোড করা যায়নি। ইন্টারনেট সংযোগ দিয়ে আবার খুলুন।', loading_info: 'তথ্য লোড হচ্ছে...',
    faq_card_title: 'অ্যাপটি কিভাবে ব্যবহার করবেন?', faq_card_sub: 'প্রশ্ন ও উত্তর দেখতে এখানে ক্লিক করুন',
    member_search_placeholder: 'নাম, ব্রাশ/বিপি, ব্যাচ (23A/25/26), মোবাইল, রক্ত',
    driver_search_placeholder: 'নাম, কোড বা মোবাইল খুঁজুন',
    officer_search_placeholder: 'নাম বা পদবি দিয়ে সার্চ করুন...',
    standby_placeholder: 'যেকোনোভাবে লিখুন বা পেস্ট করুন — কমা, লাইন, নাম, কং সব চলবে\nযেমন: 38382, 37966, 9561 অথবা কং/৯৫৬১ আনোয়ার, হাসান ৯৪৫২',
    standby_help: 'কমা দিয়ে, প্রতি লাইনে একজন, বা নাম-কং মিশিয়ে — যেভাবেই লিখুন, এক বাটনেই তালিকা তৈরি হবে।',
    standby_ai_fallback: 'AI পাওয়া যায়নি — এই ফোনেই বুঝে সাজানো হয়েছে। মেলেনি এমনগুলো দেখে ঠিক করুন বা বাদ দিন।',
    dialpad_hint: 'ব্রাশ, গাড়ির বা মোবাইল নম্বর ডায়াল করুন', key_clear: 'মুছুন',
    empty_member: 'কোনো সদস্য পাওয়া যায়নি।', empty_driver: 'কোনো ড্রাইভার পাওয়া যায়নি।', empty_officer: 'কোনো অফিসার পাওয়া যায়নি।',
    empty_search_hint: 'বানানটা দেখে আবার খুঁজুন, অথবা সার্চ মুছে পুরো তালিকা দেখুন।',
    empty_clear_search: 'সার্চ মুছুন',
    empty_records_hint: 'ইন্টারনেট চালু করে Sync করুন — নতুন তথ্য এসে যাবে।',
    empty_notif_hint: 'নতুন নোটিফিকেশন এলে এখানেই দেখাবে।',
    empty_favourites_title: 'এখনো কোনো ফেভারিট নেই',
    empty_favourites_hint: 'সদস্যের কার্ডে তারকা (★) চাপ দিলে তিনি এখানে যোগ হবেন।',
    empty_phonebook_hint: 'অন্য নাম বা নম্বর দিয়ে খুঁজুন, অথবা সার্চ মুছে সব বিভাগ দেখুন।',
    empty_standby_hint: 'লেখা নম্বর/নামগুলো দেখে ঠিক করুন — আপনার লেখা রয়ে গেছে।',
    empty_standby_saved_title: 'কোনো লিস্ট নেই',
    empty_standby_saved_hint: 'উপরে সদস্য বেছে লিস্ট সেভ করলে এখানে থাকবে।',
    empty_feedback_title: 'এখনো কোনো রিপোর্ট আসেনি',
    empty_feedback_hint: 'সদস্যরা সমস্যা/মতামত পাঠালে এখানে দেখাবে।',
    empty_forms_title: 'কোনো ফর্ম নেই',
    empty_forms_hint: 'নিচের বাটনে নতুন আবেদন ফর্ম যোগ করুন।',
    empty_gallery_title: 'কোনো ছবি নেই',
    empty_gallery_hint: 'এই বিভাগে এখনো ছবি যোগ হয়নি। সব বিভাগে ফিরে যান।',
    empty_abedon_title: 'কোনো আবেদন ফর্ম নেই',
    empty_abedon_hint: 'ইন্টারনেট চালু করে Sync করুন — ফর্মগুলো এসে যাবে।',
    empty_offline_title: 'ইন্টারনেট নেই',
    empty_offline_hint: 'ইন্টারনেট চালু করে আবার চেষ্টা করুন। সেভ করা তথ্য আগের মতোই আছে।',
    empty_generic_hint: 'একটু পরে আবার দেখুন।',
    empty_go_home: 'হোমে যান',
    empty_cached_note: 'আগের সেভ করা তথ্যই দেখানো হচ্ছে।',
    error_offline: 'ইন্টারনেট নেই। ইন্টারনেট চালু করে আবার চেষ্টা করুন।',
    error_timeout: 'সময় বেশি লাগছে — সংযোগ ধীর। একটু পরে আবার চেষ্টা করুন।',
    error_server: 'সার্ভারে সমস্যা হচ্ছে। একটু পরে আবার চেষ্টা করুন।',
    error_auth: 'অনুমতি মেলেনি। সঠিক অ্যাকাউন্টে লগইন করে আবার চেষ্টা করুন।',
    error_network: 'মাঝপথে সংযোগ কেটে গেছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    error_bad_response: 'সার্ভারের উত্তর বোঝা যায়নি। আবার চেষ্টা করুন।',
    error_unknown: 'কাজটা হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    aria_back_home: 'হোমে ফিরুন', aria_share: 'অ্যাপ শেয়ার করুন', aria_dev: 'ডেভেলপার পরিচিতি',
    aria_help: 'অ্যাপ ব্যবহারবিধি', aria_close: 'বন্ধ করুন', aria_clear_number: 'নম্বর মুছুন',
    aria_clear_search: 'সার্চ মুছুন', aria_backspace: 'একটি অক্ষর মুছুন', aria_shift: 'শিফট নির্বাচন',
    aria_standby_number: 'স্ট্যান্ডবাই নম্বর', aria_minus: 'নম্বর কমান', aria_plus: 'নম্বর বাড়ান',
    aria_eye: 'নম্বর দেখুন বা লুকান', aria_nav: 'প্রধান নেভিগেশন', aria_filter: 'পদবি ফিল্টার',
    aria_developer_img: 'ডেভেলপার', aria_standby_img: 'স্ট্যান্ডবাই লিস্টের উদাহরণ', aria_mobile: 'মোবাইল নম্বর', aria_brush: 'কনস্টেবল/ব্রাশ নম্বর', aria_police_logo: 'বাংলাদেশ পুলিশ',
    aria_welcome_img: 'উদাহরণ: যেকোনোভাবে লিখে তালিকা তৈরি করুন',
    settings_language: 'Language / ভাষা', settings_theme: 'Theme / থিম',
    theme_dark: 'ডার্ক', theme_light: 'লাইট', theme_system: 'সিস্টেম',
    settings_reduced_motion: 'কম অ্যানিমেশন',
    settings_haptic: 'স্পর্শ কম্পন',
    settings_on: 'চালু', settings_off: 'বন্ধ',
    guide_title: 'কীভাবে ইনস্টল করবেন?',
    guide_banner_btn: 'ইনস্টল করতে সমস্যা হলে এখানে দেখুন',
    guide_card_title: 'ইনস্টল গাইড', guide_card_sub: 'Play Protect সতর্কবার্তা এলে কী করবেন',
    guide_close: 'ঠিক আছে',
    guide_step1: 'আপডেট বাটনে চাপ দিয়ে নতুন সংস্করণ ডাউনলোড করুন।',
    guide_step2: 'ইনস্টলের সময় Play Protect-এর সতর্কবার্তা আসতে পারে — ভয় পাবেন না, এটা Google-এর সাধারণ যাচাই।',
    guide_step3: '"আরও বিবরণ" (More details) লেখাটিতে চাপ দিন।',
    guide_step4: '"তবুও ইনস্টল করুন" (Install anyway) বাটনে চাপ দিন।',
    guide_step5: 'ইনস্টল শেষ হলে অ্যাপ খুলুন — আগের ডাটা ঠিক থাকবে।',
    guide_svg_update: 'আপডেট', guide_svg_more: 'আরও বিবরণ', guide_svg_install: 'তবুও ইনস্টল করুন',
    guide_svg_open: 'খুলুন', guide_svg_cancel: 'বাতিল',
    ai_searching: 'AI খুঁজছে…',
    ai_suggestion: 'AI সাজেশন', ai_understood: 'AI বুঝেছে: {q}',
    ai_search_failed: 'AI এখন পাওয়া যাচ্ছে না — সাধারণ সার্চের ফলাফল দেখানো হচ্ছে।',
    ai_quota: 'আজকের AI সীমা শেষ — সাধারণ সার্চ ব্যবহার করুন।',
    ai_offline: 'ইন্টারনেট নেই — এই ফোনের তথ্য থেকে খোঁজা হচ্ছে।',
    ai_timeout: 'AI উত্তর দিতে দেরি হচ্ছে — আবার চেষ্টা করুন।',
    ai_history_title: 'আগের সার্চ', ai_history_clear: 'হিস্ট্রি মুছুন',
    ai_history_cleared: 'সার্চ হিস্ট্রি মুছে ফেলা হয়েছে',
    ai_qa_title: 'AI সাহায্য', ai_qa_sub: 'প্রশ্ন করুন, ছোট করে উত্তর পাবেন',
    ai_qa_placeholder: 'আপনার প্রশ্ন লিখুন…', ai_qa_send: 'পাঠান',
    ai_qa_thinking: 'AI উত্তর দিচ্ছে…', ai_qa_retry: 'আবার চেষ্টা করুন',
    ai_qa_clear: 'কথোপকথন মুছুন', ai_qa_cleared: 'কথোপকথন মুছে ফেলা হয়েছে',
    ai_qa_empty: 'আসসালামু আলাইকুম! অ্যাপ ব্যবহার বা সাধারণ প্রশ্ন করুন।',
    ai_qa_person: 'কারো নম্বর বা তথ্য AI-কে পাঠানো হয় না। এই ফোনের তথ্য থেকে খুঁজে দেখুন:',
    ai_qa_open_search: 'সার্চে দেখুন',
    ai_qa_failed: 'AI এখন উত্তর দিতে পারছে না। একটু পরে আবার চেষ্টা করুন।',
    ai_qa_bad: 'প্রশ্নটা আরেকটু স্পষ্ট করে লিখুন।',
    ai_starter1: 'আবেদন কিভাবে করবো?', ai_starter2: 'স্ট্যান্ডবাই লিস্ট কিভাবে বানাবো?',
    ai_starter3: 'অ্যাপ আপডেট কিভাবে করবো?', ai_starter4: 'রক্তের গ্রুপ দিয়ে কিভাবে খুঁজবো?',
    ai_standby_working: 'লিস্ট বুঝে সাজানো হচ্ছে…',
    ai_standby_preview: 'লিস্টের প্রিভিউ', ai_standby_ready: 'তৈরি: {n} জন',
    ai_standby_unmatched: 'মেলেনি — ঠিক করুন বা বাদ দিন',
    ai_standby_confirm: 'এই লিস্ট ব্যবহার করুন', ai_standby_remove: 'বাদ দিন',
    ai_standby_source_ai: 'AI দিয়ে সাজানো হয়েছে',
    ai_standby_source_local: 'ইন্টারনেট/AI ছাড়া এই ফোনেই সাজানো হয়েছে',
    ai_standby_source_local_neat: 'এই ফোনেই সাজানো হয়েছে',
    ai_standby_empty: 'আগে লিস্টটা লিখুন বা পেস্ট করুন।',
    ai_standby_none: 'কোনো নাম/নম্বর বোঝা যায়নি। লিস্টটা আবার লিখে চেষ্টা করুন।',
    ai_standby_done: 'স্ট্যান্ডবাই লিস্টে যোগ হয়েছে — এখন Save করতে পারবেন।',
    ai_standby_mismatch: 'নাম মেলেনি, কং নম্বর ধরে নেওয়া হয়েছে',
    ai_standby_ambiguous: 'একই নামে একাধিক জন — সঠিক জন বেছে নিন',
    voice_search: 'ভয়েস সার্চ', voice_listening: 'শুনছি… বলুন',
    voice_unsupported: 'এই ব্রাউজারে ভয়েস সার্চ চলবে না। লিখে খুঁজুন।',
    voice_denied: 'মাইক্রোফোনের অনুমতি পাওয়া যায়নি। লিখে খুঁজুন।',
    voice_no_speech: 'কিছু শোনা যায়নি। আবার বলুন বা লিখে খুঁজুন।',
    ai_abedon_title: 'AI আবেদন',
    ai_abedon_sub: 'সহজ কথায় কারণ লিখুন, AI আনুষ্ঠানিক আবেদন সাজিয়ে দেবে',
    ai_abedon_type: 'আবেদনের ধরন', ai_abedon_general: 'সাধারণ আবেদন',
    ai_abedon_reason: 'কারণটা সহজ কথায় লিখুন',
    ai_abedon_reason_ph: 'যেমন: গত মাসে ডিউটিতে ব্যস্ত থাকায় রেশন তুলতে পারিনি',
    ai_abedon_draft_btn: 'AI দিয়ে আবেদন সাজান',
    ai_abedon_working: 'AI আবেদন সাজাচ্ছে…',
    ai_abedon_retry: 'আবার চেষ্টা করুন',
    ai_abedon_need_reason: 'আগে কারণটা সহজ কথায় লিখুন।',
    ai_abedon_failed: 'AI এখন আবেদন সাজাতে পারছে না। একটু পরে আবার চেষ্টা করুন — সাধারণ আবেদনগুলো আগের মতোই চলবে।',
    ai_abedon_done: 'আবেদন সাজানো হয়েছে — দেখে ঠিক করে নিন, তারপর PDF/JPG/প্রিন্ট করুন।',
    favourites_title: 'ফেভারিট', favourites_sub: 'তারকা দেওয়া সদস্যরা এখানে থাকবেন',
    favourites_empty: 'এখনো কোনো ফেভারিট নেই। সদস্যের কার্ডে তারকা (★) চাপ দিলে তিনি এখানে যোগ হবেন।',
    favourites_search_ph: 'ফেভারিটের মধ্যে খুঁজুন',
    favourites_count: 'ফেভারিট: {n} জন',
    favourite_add: 'ফেভারিটে যোগ করুন', favourite_remove: 'ফেভারিট থেকে বাদ দিন',
    favourite_added: 'ফেভারিটে যোগ হয়েছে', favourite_removed: 'ফেভারিট থেকে বাদ দেওয়া হয়েছে',
    weather_title: 'আজকের আবহাওয়া ও মালামাল',
    weather_toggle_title: 'প্রতিদিনের আবহাওয়া',
    weather_toggle_sub: 'সকালে আবহাওয়া ও সঙ্গে নেওয়ার মালামাল জানাবে',
    weather_on: 'চালু', weather_off: 'বন্ধ',
    weather_dismiss: 'আজকের জন্য বন্ধ করুন',
    weather_notif_title: 'প্রতিদিন সকালে আবহাওয়ার খবর পান',
    weather_notif_sub: 'নোটিফিকেশন চালু করলে প্রতিদিন সকালে আবহাওয়া ও সঙ্গে নেওয়ার মালামালের পরামর্শ (রেইনকোট/ছাতা, শীতের পোশাক) নোটিফিকেশনে পাবেন।',
    weather_notif_enable: 'নোটিফিকেশন চালু করুন', weather_notif_later: 'পরে',
    kit_raincoat: 'রেইনকোট', kit_umbrella: 'ছাতা',
    kit_extra_socks: 'অতিরিক্ত মোজা', kit_reflective_vest: 'রিফ্লেক্টিভ ভেস্ট',
    kit_warm_clothes: 'গরম কাপড়/জ্যাকেট', kit_water_bottle: 'পানির বোতল',
    kit_normal_kit: 'স্বাভাবিক মালামাল',
    profile_title: 'আমার প্রোফাইল',
    profile_photo_upload: 'প্রোফাইল ছবি দিন',
    profile_photo_change: 'ছবি বদলান',
    profile_photo_remove: 'ছবি মুছুন',
    profile_photo_confirm: 'এই ছবিটাই সবার ফোনে দেখাবে — নিশ্চিত করুন',
    profile_photo_cancel: 'বাতিল',
    profile_photo_working: 'ছবি পাঠানো হচ্ছে…',
    profile_photo_done: 'প্রোফাইল ছবি সবার ফোনে দেখাবে।',
    profile_photo_removed: 'প্রোফাইল ছবি মুছে ফেলা হয়েছে।',
    profile_photo_failed: 'ছবি পাঠানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
    profile_photo_not_live: 'ছবি আপলোড এখনো চালু হয়নি। একটু পরে আবার চেষ্টা করুন।',
    profile_photo_offline: 'ইন্টারনেট নেই। ইন্টারনেট চালু করে আবার ছবি দিন।',
    photo_wrong_type: 'এটা ছবির ফাইল নয়। একটি ছবি বেছে নিন।',
    photo_too_large: 'ছবিটা অনেক বড়। ছোট একটি ছবি বেছে নিন।',
    profile_info_lock: 'নাম, নম্বরসহ তথ্য নিজে বদলানো যাবে না।',
    profile_info_dev: 'তথ্য পরিবর্তনের জন্য ডেভেলপারকে জানান',
    owner_photos_title: 'প্রোফাইল ছবি',
    owner_photos_sub: 'কারো ছবি মুছুন',
    owner_photos_empty: 'কেউ এখনো প্রোফাইল ছবি দেননি।',
    owner_photo_remove: 'ছবি মুছুন',
    pull_refreshing: 'নতুন তথ্য আনা হচ্ছে…',
    pull_release: 'ছেড়ে দিন, নতুন তথ্য আসবে',
    pull_done: 'নতুন তথ্য এসেছে',
    pull_offline: 'ইন্টারনেট নেই — আগের তথ্যই দেখানো হচ্ছে',
    back_to_top: 'উপরে যান',
  },
  en: {
    sub_home: 'Home', sub_dialer: 'Dialer', sub_standby: 'Standby List', sub_search: 'Search',
    sub_drivers: 'Drivers', sub_officers: 'Senior Officers', sub_gallery: 'Gallery', sub_manage: 'Data & Updates',
    sub_abedon: 'Applications', sub_abedon_form: 'Application Letter', sub_law: 'Learn Law',
    law_search_placeholder: 'Search law, section or question… e.g. section 302?', law_back: '← Back', law_all_categories: '← All categories',
    law_simple: 'Simple explanation', law_main: 'Main points', law_example: 'Real example', law_remember: 'Remember',
    law_reference: 'Reference', law_source: 'See official source', law_lessons_count: '{n} lessons',
    law_questions_count: '{n} questions', law_show_answer: 'Show answer', law_hide_answer: 'Hide answer',
    law_correct_answer: 'Correct answer', law_explanation: 'Explanation', law_unknown_mark: 'Mark as unknown',
    law_unknown_marked: 'Marked as unknown', law_submit: 'Submit', law_result: 'Result',
    law_score: '{c}/{t} correct ({p}%)', law_retry: 'Take the test again', law_not_answered: 'Not answered',
    law_empty: 'Nothing added here yet. It will appear once added in the Sheet.',
    law_empty_wrong: 'No wrong answers yet. Wrong answers from tests will collect here.',
    law_empty_unknown: 'No questions marked unknown yet. Tap “Mark as unknown” while studying.',
    law_search_results: 'Search results', law_no_result: 'Nothing found. Try another word.',
    law_quiz_hint: 'Pick one answer per question, then submit at the end.', sub_emergency: 'Emergency Numbers', sub_phonebook: 'Police Phonebook', sub_owner: 'Owner Control',
    nav_home: 'Home', nav_phonebook: 'Phonebook', nav_dialer: 'Dialer', nav_gallery: 'Gallery', nav_manage: 'Update', nav_owner: 'Owner',
    filter_all: 'All', filter_officers: 'Officers', filter_si: 'SI', filter_asi: 'ASI', filter_nayek: 'Nayek', filter_constable: 'Constable',
    mobile_label: 'Mobile', mobile_number_label: 'Mobile Number', details_label: 'Details', rank_number_label: 'Rank & No', smart_card_unit: 'POM East, Demra', no_number: 'No number', copy: 'Copy', call: 'Call',
    batch_prefix: 'Batch {b}', batch_label: 'Batch', profile_photo_expand: 'View photo larger', no_name: '(No name)', bp_label: 'BP Number', blood_label: 'Blood Group',
    company_label: 'Company', joined_label: 'Joined', driver_badge: 'Driver', code_label: 'Code {c}',
    profile4_unit: 'POM East', profile4_dmp: 'Dhaka Metropolitan Police', driver_type_label: 'Type', vehicle_label: 'Vehicle No.',
    members_drivers_counts: '{m} members · {d} drivers',
    found_count: '{n} found', show_more: 'Show more ({n})', officers_count: '{n} officers',
    numbers_count: '{n} numbers',
    bcs_badge: '{b}th BCS', officer_details: 'View details', officer_kicker: 'Officer #{n}',
    officer_bcs_suffix: ' · {b}th BCS', officer_batch_value: '{b}th BCS',
    view_large: 'View larger', all_categories: '← All categories', gallery_fallback_cat: 'Gallery',
    dialer_placeholder: 'Type a name, brush or any number', dialer_source_member: 'Member', dialer_source_driver: 'Driver', dialer_source_phonebook: 'Phonebook', dialer_loading_phonebook: 'Loading phonebook…', call_now: 'Call', call_now_num: 'Call ({d})',
    matched: 'Matched', call_with_num: 'Call · {n}', copy_number: 'Copy number',
    copy_info: 'Copy Information', info_copied: 'Information copied',
    no_mobile_member: 'No mobile number is saved for this member', no_mobile_driver: 'No mobile number is saved for this driver',
    blood_prefix: 'Blood: {b}', driver_sub: 'Driver · Vehicle no. {c}', compact_driver_sub: 'Driver · Vehicle {c}',
    dialer_idle_title: 'Every number, one dialer',
    dialer_idle_body: 'Type a name, brush number, vehicle number or any phone number to search members, drivers and the Police Phonebook together, then call with one tap.',
    no_match_badge: 'No match', no_match_body: 'No match anywhere for this name/number',
    other_matches: 'Other matches ({n})', aria_call: 'Call',
    generate_btn: 'Create list ({n})', standby_people: '{n} people', copy_list: 'Copy · {h} ({n})',
    list_copied: 'Full list copied', add_missing: 'Add', standby_empty: 'No numbers found',
    standby_create_title: 'Create & save standby list',
    standby_title_ph: 'List title (blank = স্ট্যান্ডবাই ১, ২…)',
    standby_date_label: 'Date',
    standby_pick_ph: 'Search member name or constable number to add',
    standby_selected: 'Selected members: {n}',
    standby_save_btn: 'Save',
    standby_need_members: 'Add at least one member first.',
    standby_saved_shared: 'Standby list saved — everyone can see it.',
    standby_saved_local: 'Saved on this phone. It will be shared once the server is ready.',
    standby_saved_title: 'Saved standby lists',
    standby_search_ph: 'Search list, date, name or constable number',
    standby_saved_empty: 'No standby list saved yet.',
    standby_by: 'Created by: {name}',
    standby_local_badge: 'On this phone',
    standby_share_btn: 'Share', standby_whatsapp_btn: 'WhatsApp',
    standby_delete_btn: 'Delete', standby_deleted: 'List deleted',
    standby_delete_failed: 'Could not delete. Please try again.',
    standby_remove: 'Remove',
    add_missing_toast: 'New members cannot be added on the web — please update from the admin Sheet',
    data_sync: 'Data Sync', sync_now: 'Sync now', online: 'Online', offline: 'Offline',
    last_sync: 'Last sync: {t}', never_synced: 'Not yet',
    data_version_line: 'Data version: {v}', updated_suffix: ' · Updated: {d}',
    sync_not_configured: 'Sync link is not set — showing saved data',
    syncing: 'Syncing…', data_updated: 'Data updated', data_current: 'Data is already up to date',
    sync_failed: 'Sync failed — showing saved data',
    sync_link_missing: 'Sync link is not set yet — showing saved data',
    offline_saved_shown: 'No internet — showing saved data',
    data_info_title: 'Data information', data_counts: '{m} members · {d} drivers · {o} senior officers',
    offline_saved_line: 'Saved data also works offline',
    data_stale: 'Data may be out of date',
    notice_title: 'Notice', update_available_title: 'A new version is available',
    update_available_msg: 'Please update the app to get the latest data and features.',
    update_now_btn: 'Update', later_btn: 'Later', refresh_btn: 'Refresh',
    sw_banner_text: 'A new version is available — refresh to update.', sw_toast: 'A new version is available',
    tile_sync_sub: 'Get the latest information', guide_tile: 'Guide', guide_tile_sub: 'How to use',
    developer_tile: 'Developer', share_tile: 'Share the app', share_tile_sub: 'Send the link',
    install_tile: 'Install the app', install_tile_sub: 'Add to Home screen',
    welcome_guide_tile: 'Welcome guide', welcome_guide_sub: 'Getting started',
    login_info_title: 'Login information', session_rank_brush: 'Constable/{brush}',
    admin_not_connected: 'The login-list server is not connected yet.', admin_loading: 'Loading list…',
    admin_meta: '{r} login records · {t} logins in total', admin_login_times: '{n} logins',
    admin_empty: 'Nobody has logged in yet.', admin_failed: 'Could not load the list. Check your internet connection and try again.',
    notif_title: 'Notifications', notif_sub: 'Messages sent to you',
    notif_empty: 'No notifications.', notif_loading: 'Loading notifications…',
    notif_failed: 'Could not load notifications. Check your internet connection and try again.',
    notif_enable: 'Enable notifications', notif_enabled: 'Notifications are on',
    notif_unread: '{n} unread', notif_from: 'From: {name}', notif_to_all: 'To everyone',
    notif_compose_title: 'Send notification (Owner only)',
    notif_recipient_ph: 'Search member name or constable number',
    notif_all_btn: 'Send to everyone', notif_selected: 'Recipient: {name}',
    notif_title_ph: 'Title', notif_body_ph: 'Write the message',
    notif_send: 'Send', notif_sending: 'Sending…', notif_sent: 'Notification sent',
    notif_send_failed: 'Could not send. Please try again.',
    notif_not_connected: 'The notification server is not connected yet.',
    notif_need_recipient: 'Pick a recipient or tap "Send to everyone" first.',
    notif_need_text: 'Write a title and a message.',
    dev_message_title: 'Message the developer', dev_message_ph: 'Write your message',
    feedback_tile: 'Report a problem / feedback', feedback_tile_sub: 'App problem or a new idea',
    feedback_title: 'Report a problem / feedback',
    feedback_intro: 'Tell us about an app problem or a feature you want. To change your own information, message from the Developer tile instead.',
    feedback_category: 'What kind of problem?', feedback_desc_label: 'Describe it',
    feedback_desc_ph: 'What happens, and on which page — in simple words',
    feedback_desc_short: 'Please write a little more (at least 5 characters).',
    feedback_screenshot_add: 'Add a screenshot (optional)',
    feedback_screenshot_remove: 'Remove screenshot',
    feedback_screenshot_bad: 'That image could not be used. Pick another one.',
    feedback_submit: 'Send report', feedback_retry: 'Send again',
    feedback_sent_title: 'Report sent ✓',
    feedback_sent_line: 'Your report number: {id} — keep it safe.',
    feedback_failed: 'Could not send — check the internet and try again. Your writing is kept.',
    feedback_server_pending: 'This is not live yet (server update pending). Your writing is kept — try again later.',
    feedback_new_report: 'Another report',
    owner_feedback_title: 'Feedback & bug reports',
    owner_feedback_sub: 'See member reports & change status',
    owner_feedback_loading: 'Loading reports… if none arrive, the server update (v8 redeploy) is still pending.',
    owner_feedback_empty: 'No reports yet',
    owner_feedback_screenshot: 'View screenshot',
    owner_feedback_screenshot_failed: 'Screenshot could not be loaded',
    dev_message_sent: 'Message sent', dev_message_empty: 'Write a message first.',
    admin_see_more: 'See more', admin_see_less: 'See less',
    admin_profile_missing: 'This member profile was not found.',
    notif_user_message: 'User message',
    login_blocked: 'Your account has been blocked. Please contact the developer.',
    owner_control_title: 'Owner Control',
    owner_control_sub: 'Owner only — nobody else can see this section.',
    nav_admin: 'Admin', sub_admin: 'Admin Control',
    admin_control_title: 'Admin Control',
    admin_control_sub: 'Members, notice & reports — Admin only.',
    owner_admins_title: 'Manage admins',
    owner_admins_sub: 'Appoint or remove admins',
    owner_admins_note: 'You decide who is an admin and what they can do. Anything OFF is blocked for them. Sending notifications and application forms stay Owner-only.',
    owner_admins_empty: 'No admins yet.',
    owner_admins_appoint: 'Appoint an admin',
    owner_admins_make: 'Make admin', owner_admins_remove: 'Remove',
    owner_admins_perm_title: 'What they can do',
    owner_admins_perm_edit: 'Edit permissions',
    owner_admins_perm_save: 'Save',
    owner_admins_perm_cancel: 'Cancel',
    owner_admins_perm_none: 'No permissions',
    owner_admins_made: 'Admin appointed ✓',
    owner_admins_perm_saved: 'Permissions saved ✓',
    owner_admins_removed: 'Admin removed ✓',
    owner_admins_perm_server: 'Admin appointed, but permissions were not saved — server update (v10) needed.',
    owner_admins_not_owner: 'Failed — check you are logged in as Owner and try again.',
    owner_admins_failed: 'Failed — check the internet and try again.',
    perm_denied: 'The Owner has turned off permission for this.',
    owner_audit_title: 'Audit log', owner_audit_sub: 'Who changed what, when',
    owner_audit_empty: 'No changes recorded yet.',
    rbac_loading: 'Loading…',
    rbac_server_pending: 'Could not load — if the server update (redeploy) is pending, try again later.',
    owner_menu_sub: 'Tap to choose a control', owner_back: '← Back',
        owner_dashboard_sub: "Today's logins & totals",
    owner_member_sub: "Change any member's data",
    owner_notice_sub: 'Notice banner & Update-tab news',
    owner_homeloop_sub: 'Change the rotating home-card news',
    owner_duty_sub: 'Send to everyone at once',
    owner_block_sub: 'Block or unblock a member',
    owner_maintenance_sub: 'Pause the app for everyone',
    owner_applications_sub: 'See submitted applications',
    owner_stats_sub: 'Members & login totals',
    owner_logins_sub: 'Who logged in',
owner_dashboard_title: 'Live Dashboard',
    owner_dash_today: 'Logins today', owner_dash_total: 'Total members',
    owner_dash_logged: 'Have logged in', owner_dash_online: 'Active in 24h',
    owner_dash_recent: 'Recent logins', owner_dash_company: 'Members by company',
    owner_dash_empty: 'Loading login data…',
    owner_stats_title: 'Statistics',
    owner_stats_line: '{m} members in total · {l} have logged in · {t} logins in total',
    owner_stats_online: '{o} active in the last 24 hours · last login: {last}',
    owner_stats_company: '{comp}: {total} members, {logged} logged in',
    owner_unknown_company: 'Company unknown',
    owner_stats_empty: 'Login data has not loaded yet — tap Refresh.',
    owner_member_title: 'Add / edit member',
    owner_member_search_ph: 'Search member name or constable number',
    owner_member_new: 'New member',
    owner_member_save: 'Save member',
    member_add_title: 'Add new member',
    member_add_save: 'Add',
    member_add_done: 'Member added.',
    member_add_exists: 'A member with this constable number already exists. To change information, contact the developer.',
    aria_add_member: 'Add new member',
    owner_f_brush: 'Constable/brush number', owner_f_name: 'Full name', owner_f_rank: 'Rank',
    owner_f_phones: 'Mobile number(s), separated by ;',
    owner_f_blood: 'Blood group', owner_f_comp: 'Company', owner_f_bp: 'BP number',
    owner_f_join: 'Join date', owner_f_batch: 'Batch',
    owner_member_need_brush: 'Enter a correct constable/brush number.',
    owner_member_need_name: 'Enter the member full name.',
    owner_member_bad_phones: 'Mobile numbers must be correct 11-digit numbers.',
    owner_notice_title: 'Change news / notice',
    owner_notice_ph: 'Notice text — leave empty to remove the notice',
    owner_notice_save: 'Save notice',
    owner_notice_preview: 'Preview — how everyone will see it', owner_notice_clear: 'Clear news / notice', owner_notice_none: '(No news / notice)',
    owner_news_count: 'Total news: {n}', owner_news_title_ph: 'News title', owner_news_add: 'Add new news', owner_news_edit: 'Edit', owner_news_delete: 'Delete', owner_news_need: 'Write a title or text.', owner_news_too_long: 'News list is too large — delete old news and keep it short.',
    owner_homeloop_title: 'Home news (loop)',
    owner_homeloop_count: 'Total home news: {n}',
    owner_homeloop_ph: 'Write the news text',
    owner_homeloop_add: 'Add new news',
    owner_homeloop_preview: 'Preview — loops on Home in this order',
    owner_homeloop_save: 'Save — goes to everyone',
    owner_homeloop_need_text: 'Write the news text first.',
    owner_homeloop_need_one: 'Keep at least one news item.',
    owner_homeloop_pipe: 'The "|" character cannot be used — it separates news items.',
    owner_homeloop_too_long: 'The news is too long — please keep it shorter.',
    owner_homeloop_partial_first: 'The first news saved, the rest did not. Tap Save again.',
    owner_homeloop_partial_rest: 'The rest saved, the first news did not. Tap Save again.',
    owner_block_title: 'Block account',
    owner_block_list: 'Blocked: {list}', owner_block_none: 'No account is blocked.',
    owner_block_ph: 'Constable/brush number',
    owner_block_btn: 'Block', owner_unblock_btn: 'Unblock',
    owner_block_need_brush: 'Enter a correct constable/brush number.',
    owner_maintenance_title: 'Maintenance',
    owner_maintenance_on: 'Maintenance is ON — everyone except you sees the maintenance screen.',
    owner_maintenance_off: 'Maintenance is OFF — the app is open for everyone.',
    owner_maintenance_enable: 'Turn maintenance on',
    owner_maintenance_disable: 'Turn maintenance off',
    owner_duty_title: 'Send duty list (to everyone)',
    owner_duty_ph: 'Write or paste the duty list here',
    owner_duty_send: 'Send duty list',
    owner_duty_need_text: 'Write the duty list first.',
    owner_forms_title: 'Application forms', owner_forms_sub: 'Add / edit / hide forms — no update needed',
    owner_forms_new: 'Add new form', owner_forms_edit: 'Edit',
    owner_forms_hide: 'Hide', owner_forms_show: 'Show again',
    owner_forms_delete: 'Delete', owner_forms_hidden: 'Hidden',
    owner_forms_visible: 'Visible to everyone',
    owner_forms_delete_confirm: 'This form will be deleted permanently. Sure?',
    owner_form_name: 'Form name', owner_form_subtitle: 'Short description',
    owner_form_subject: 'Subject', owner_form_body: 'Main text',
    owner_form_extra: 'Extra lines at the bottom (optional)',
    owner_form_chips: 'Tap a button to insert it — member info fills in automatically',
    owner_form_custom: 'Add your own field', owner_form_custom_label: 'Field label',
    owner_form_custom_type: 'Type', owner_form_custom_add: 'Add field',
    owner_form_preview: 'Preview — how members will see it',
    owner_form_save: 'Save — goes to everyone', owner_form_back: 'Back to form list',
    owner_form_need: 'Form name, subject and main text are all needed.',
    owner_form_loading: 'Loading forms…',
    owner_form_type_text: 'Text', owner_form_type_date: 'Date',
    owner_form_type_number: 'Number', owner_form_type_choice: 'Choice',
    owner_form_choice_options: 'Write the choices separated by commas',
    owner_applications_title: 'Applications',
    owner_applications_empty: 'No application records yet.',
    owner_saved: 'Saved',
    owner_save_failed: 'Could not save. Please try again.',
    owner_backend_update_needed: 'Server update needed — deploy the new Apps Script.',
    refresh: 'Refresh',
    verifying: 'Verifying…', welcome_toast: 'Welcome, {name}', logged_out: 'Logged out',
    session_expired: 'For your security, your login session has expired. Please log in again.',
    confirm_admin_appoint: 'Make {name} an admin? They will be able to view/change member records, the notice and reports.',
    confirm_admin_remove: 'Remove {name} as admin?',
    confirm_maintenance_on: 'Turning maintenance on shows everyone except you a closed screen. Turn it on?',
    confirm_maintenance_off: 'Turning maintenance off opens the app for everyone. Turn it off?',
    login_wait: 'Too many failed attempts. Please try again in {s} seconds.',
    login_welcome_title: 'Welcome',
    login_welcome_text: 'This app is made for the convenience of Bangladesh Police DMP work.',
    login_dev_help: 'For any problem, contact the developer', welcome_dev_btn: 'Contact the developer', welcome_update_btn: 'Update',
    abedon_note: 'The letter is prepared on this phone. When you download/print, the application type and your name/brush number are recorded with the developer.',
    abedon_form_sub: 'Fill in your details — the application is being prepared below',
    subject_label: 'Subject', body_label: 'Application text — edit if you wish',
    reset_btn: 'Restore original text', preview_label: 'Preview',
    pdf_btn: 'Download PDF', jpg_btn: 'Download JPG', print_btn: 'Print',
    applicant_info: 'Applicant information', borabor_title: 'To', application_info: 'Application details',
    line_label: 'Line {n}', member_found: 'Member found: {name}',
    required_toast: 'Please fill in the "{label}" field first',
    image_failed: 'Could not create the image', pdf_failed: 'Could not create the PDF', print_failed: 'Could not print',
    restored_toast: 'Restored to the original text', abedon_default_sub: 'Create an application letter',
    field_brush: 'Brush No.', field_name: 'Applicant name', field_rank: 'Designation', field_bp: 'BP No.',
    field_company: 'Company', field_mobile: 'Mobile No.', field_date: 'Date', date_placeholder: 'DD/MM/YYYY',
    em_back: '← All units', em_call_aria: 'Call {title}',
    emergency_section: 'Emergency Numbers', phonebook_section: 'Police Phonebook — Nationwide',
    phonebook_search_placeholder: 'Search by name, unit or number',
    phonebook_total: '{n} entries in total', phonebook_entries_count: '{n} entries',
    phonebook_results: '{n} results', phonebook_refine: '{n} more — please refine your search',
    phonebook_empty: 'No number found',
    phonebook_loading: 'Loading phonebook… The first download is about 7.5 MB, please wait.',
    phonebook_updating: 'Fetching the latest phonebook… (about 7.5 MB)',
    phonebook_error: 'Could not load the phonebook. Check your internet connection and try again.',
    phonebook_unsupported: 'This browser cannot open the phonebook. Please try a newer browser.',
    phonebook_back_categories: '← All categories', phonebook_back_list: '← Back to list',
    phonebook_own_numbers: 'Numbers in this group',
    phonebook_email: 'Email', field_ration_id: 'Ration ID No.',
    faq_sub: 'Tap a question to see the answer',
    faq_q1: 'Q- How do I create a Standby party list?',
    faq_a1: 'Write in the one box any way you like — brush numbers separated by commas, one person per line, or paste names and constable numbers mixed together. Choose Day/Night and the number, then tap "Create list"; messy writing is understood and arranged for you. See the example below:',
    faq_q2: 'Q- What can I do with this app?',
    faq_a2_1: 'Find any force member\'s number.',
    faq_a2_2: 'Find any driver\'s number.',
    faq_a2_3: 'Find the BP number of any police member serving at Demra Police Lines.',
    faq_a2_4: 'Find anyone\'s blood group.',
    welcome_dialog_title: 'Welcome! DMP',
    welcome_dialog_body: 'This app was made for the official work of Dhaka Metropolitan Police (DMP), Dhaka.',
    welcome_dialog_h1: 'Main benefits of the app:',
    welcome_dialog_li1: 'Quickly find any force member\'s mobile number and information.',
    welcome_dialog_li2: 'Easily get the mobile numbers of drivers you need.',
    welcome_dialog_li3: 'Create an accurate standby party serial list in moments.',
    welcome_dialog_li4: 'Find police unit numbers nationwide in the Police Phonebook and call with one tap.',
    welcome_dialog_h2: 'How to generate a list:',
    welcome_dialog_caption: 'Example: write brush numbers separated by commas, then generate',
    welcome_dialog_btn: 'OK / Get started',
    name_label: 'Name', bcs_batch_label: 'BCS Batch', post_label: 'Designation & current posting',
    dev_line1: 'Constable/{brush} · Mobile: {phone}', dev_line2: '{comp}, BP- {bp}', dev_blood: 'Blood. {b}',
    maintenance_title: 'Maintenance in progress',
    maintenance_default: 'The app is temporarily under maintenance. Please try again in a little while.',
    retry_btn: 'Try again',
    share_title: 'DMP Directory', share_text: 'DMP Directory app',
    share_dialog_title: 'Share the app',
    share_link_option: 'Share link', share_link_sub: 'Send the app web link',
    share_full_option: 'Share full app', share_full_sub: 'Send the full app download link',
    apk_link_copied: 'App download link copied',
    link_copied: 'App link copied', copy_failed: 'Could not copy', number_copied: 'Number copied',
    install_hint: 'Choose "Add to Home screen" / "Install app" from your browser menu',
    data_load_failed: 'Could not load data. Please open again with an internet connection.', loading_info: 'Loading information...',
    faq_card_title: 'How do you use the app?', faq_card_sub: 'Tap here to see questions & answers',
    member_search_placeholder: 'Name, brush/BP, batch (23A/25/26), mobile, blood',
    driver_search_placeholder: 'Search by name, code or mobile',
    officer_search_placeholder: 'Search by name or designation...',
    standby_placeholder: 'Write or paste any way — commas, lines, names, constable numbers all work\ne.g. 38382, 37966, 9561 or কং/9561 Anowar, Hasan 9452',
    standby_help: 'Commas, one person per line, or names and constable numbers mixed — however you write it, one button makes the list.',
    standby_ai_fallback: 'AI was unavailable — arranged on this phone instead. Please check the unmatched ones, fix or remove them.',
    dialpad_hint: 'Dial a brush, vehicle or mobile number', key_clear: 'Clear',
    empty_member: 'No member found.', empty_driver: 'No driver found.', empty_officer: 'No officer found.',
    empty_search_hint: 'Check the spelling and search again, or clear the search to see the full list.',
    empty_clear_search: 'Clear search',
    empty_records_hint: 'Turn on the internet and Sync — the latest information will arrive.',
    empty_notif_hint: 'New notifications will appear here.',
    empty_favourites_title: 'No favourites yet',
    empty_favourites_hint: 'Tap the star (★) on a member card and they will be added here.',
    empty_phonebook_hint: 'Try another name or number, or clear the search to see all categories.',
    empty_standby_hint: 'Check the numbers/names you wrote and fix them — your writing is kept.',
    empty_standby_saved_title: 'No lists yet',
    empty_standby_saved_hint: 'Pick members above and save a list; it will stay here.',
    empty_feedback_title: 'No reports yet',
    empty_feedback_hint: 'When members send a problem or idea, it will appear here.',
    empty_forms_title: 'No forms yet',
    empty_forms_hint: 'Add a new application form with the button below.',
    empty_gallery_title: 'No photos yet',
    empty_gallery_hint: 'No photos have been added to this category yet. Go back to all categories.',
    empty_abedon_title: 'No application forms',
    empty_abedon_hint: 'Turn on the internet and Sync — the forms will arrive.',
    empty_offline_title: 'No internet',
    empty_offline_hint: 'Turn on the internet and try again. Your saved information is unchanged.',
    empty_generic_hint: 'Please check again a little later.',
    empty_go_home: 'Go home',
    empty_cached_note: 'Showing the previously saved information.',
    error_offline: 'No internet. Turn on the internet and try again.',
    error_timeout: 'This is taking too long — the connection is slow. Please try again a little later.',
    error_server: 'There is a problem on the server. Please try again a little later.',
    error_auth: 'Permission did not match. Log in with the correct account and try again.',
    error_network: 'The connection dropped midway. Check the internet and try again.',
    error_bad_response: 'The server reply could not be understood. Please try again.',
    error_unknown: 'That did not work. Check the internet and try again.',
    aria_back_home: 'Back to home', aria_share: 'Share the app', aria_dev: 'Developer profile',
    aria_help: 'How to use the app', aria_close: 'Close', aria_clear_number: 'Clear number',
    aria_clear_search: 'Clear search', aria_backspace: 'Delete one character', aria_shift: 'Choose shift',
    aria_standby_number: 'Standby number', aria_minus: 'Decrease number', aria_plus: 'Increase number',
    aria_eye: 'Show or hide the number', aria_nav: 'Main navigation', aria_filter: 'Designation filter',
    aria_developer_img: 'Developer', aria_standby_img: 'Standby list example', aria_mobile: 'Mobile number', aria_brush: 'Constable/brush number', aria_police_logo: 'Bangladesh Police',
    aria_welcome_img: 'Example: write any way, then create the list',
    settings_language: 'Language / ভাষা', settings_theme: 'Theme / থিম',
    theme_dark: 'Dark', theme_light: 'Light', theme_system: 'System',
    settings_reduced_motion: 'Reduced motion',
    settings_haptic: 'Touch vibration',
    settings_on: 'On', settings_off: 'Off',
    guide_title: 'How to install?',
    guide_banner_btn: 'Having trouble installing? See how',
    guide_card_title: 'Install guide', guide_card_sub: 'What to do if a Play Protect warning appears',
    guide_close: 'Got it',
    guide_step1: 'Tap the Update button to download the new version.',
    guide_step2: 'During installation, a Play Protect warning may appear — do not worry, it is a normal Google check.',
    guide_step3: 'Tap "More details".',
    guide_step4: 'Tap the "Install anyway" button.',
    guide_step5: 'When installation finishes, open the app — your previous data will remain intact.',
    guide_svg_update: 'Update', guide_svg_more: 'More details', guide_svg_install: 'Install anyway',
    guide_svg_open: 'Open', guide_svg_cancel: 'Cancel',
    ai_searching: 'AI is searching…',
    ai_suggestion: 'AI suggestion', ai_understood: 'AI understood: {q}',
    ai_search_failed: 'AI is unavailable right now — showing normal search results.',
    ai_quota: "Today's AI limit is finished — please use normal search.",
    ai_offline: 'No internet — searching from data on this phone.',
    ai_timeout: 'AI is taking too long — please try again.',
    ai_history_title: 'Previous searches', ai_history_clear: 'Clear history',
    ai_history_cleared: 'Search history cleared',
    ai_qa_title: 'AI Help', ai_qa_sub: 'Ask a question, get a short answer',
    ai_qa_placeholder: 'Write your question…', ai_qa_send: 'Send',
    ai_qa_thinking: 'AI is answering…', ai_qa_retry: 'Try again',
    ai_qa_clear: 'Clear conversation', ai_qa_cleared: 'Conversation cleared',
    ai_qa_empty: 'Assalamu alaikum! Ask about using the app or a general question.',
    ai_qa_person: "A person's number or information is not sent to AI. Search from data on this phone:",
    ai_qa_open_search: 'View in search',
    ai_qa_failed: 'AI cannot answer right now. Please try again a little later.',
    ai_qa_bad: 'Please write the question a little more clearly.',
    ai_starter1: 'How do I make an application?', ai_starter2: 'How do I make a standby list?',
    ai_starter3: 'How do I update the app?', ai_starter4: 'How do I search by blood group?',
    ai_standby_working: 'Understanding and arranging the list…',
    ai_standby_preview: 'List preview', ai_standby_ready: 'Ready: {n} people',
    ai_standby_unmatched: 'Not matched — fix or remove',
    ai_standby_confirm: 'Use this list', ai_standby_remove: 'Remove',
    ai_standby_source_ai: 'Arranged with AI',
    ai_standby_source_local: 'Arranged on this phone without internet/AI',
    ai_standby_source_local_neat: 'Arranged on this phone',
    ai_standby_empty: 'Write or paste the list first.',
    ai_standby_none: 'No name/number could be understood. Please write the list again.',
    ai_standby_done: 'Added to the standby list — you can Save it now.',
    ai_standby_mismatch: 'Name did not match; taken by constable number',
    ai_standby_ambiguous: 'More than one person with this name — pick the right one',
    voice_search: 'Voice search', voice_listening: 'Listening… speak now',
    voice_unsupported: 'Voice search does not work in this browser. Please type to search.',
    voice_denied: 'Microphone permission was not given. Please type to search.',
    voice_no_speech: 'Nothing was heard. Please speak again or type to search.',
    ai_abedon_title: 'AI Application',
    ai_abedon_sub: 'Write the reason in simple words; AI drafts the formal application',
    ai_abedon_type: 'Application type', ai_abedon_general: 'General application',
    ai_abedon_reason: 'Write the reason in simple words',
    ai_abedon_reason_ph: 'e.g. I could not draw ration last month due to duty',
    ai_abedon_draft_btn: 'Draft with AI',
    ai_abedon_working: 'AI is drafting the application…',
    ai_abedon_retry: 'Try again',
    ai_abedon_need_reason: 'Please write the reason in simple words first.',
    ai_abedon_failed: 'AI cannot draft the application right now. Please try again a little later — the normal applications still work as before.',
    ai_abedon_done: 'Draft ready — check and edit it, then download PDF/JPG or print.',
    favourites_title: 'Favourites', favourites_sub: 'Members you starred will stay here',
    favourites_empty: 'No favourites yet. Tap the star (★) on a member card and they will be added here.',
    favourites_search_ph: 'Search within favourites',
    favourites_count: 'Favourites: {n}',
    favourite_add: 'Add to favourites', favourite_remove: 'Remove from favourites',
    favourite_added: 'Added to favourites', favourite_removed: 'Removed from favourites',
    weather_title: "Today's weather & kit",
    weather_toggle_title: 'Daily weather',
    weather_toggle_sub: 'Morning weather and what kit to take',
    weather_on: 'On', weather_off: 'Off',
    weather_dismiss: 'Dismiss for today',
    weather_notif_title: 'Get the morning weather',
    weather_notif_sub: 'Turn on notifications to get the weather and kit advice (raincoat/umbrella, warm clothes) every morning.',
    weather_notif_enable: 'Turn on notifications', weather_notif_later: 'Later',
    kit_raincoat: 'raincoat', kit_umbrella: 'umbrella',
    kit_extra_socks: 'extra socks', kit_reflective_vest: 'reflective vest',
    kit_warm_clothes: 'warm clothes/jacket', kit_water_bottle: 'water bottle',
    kit_normal_kit: 'normal kit',
    profile_title: 'My profile',
    profile_photo_upload: 'Add profile photo',
    profile_photo_change: 'Change photo',
    profile_photo_remove: 'Remove photo',
    profile_photo_confirm: 'This photo will show on everyone\'s phone — confirm',
    profile_photo_cancel: 'Cancel',
    profile_photo_working: 'Sending photo…',
    profile_photo_done: 'Your profile photo will now show on everyone\'s phone.',
    profile_photo_removed: 'Profile photo removed.',
    profile_photo_failed: 'Photo could not be sent. Check internet and try again.',
    profile_photo_not_live: 'Photo upload is not live yet. Please try again a little later.',
    profile_photo_offline: 'No internet. Turn internet on and add the photo again.',
    photo_wrong_type: 'That is not an image file. Please choose a photo.',
    photo_too_large: 'That photo is too large. Please choose a smaller photo.',
    profile_info_lock: 'Name, numbers and other information cannot be changed by yourself.',
    profile_info_dev: 'To change information, contact the developer',
    owner_photos_title: 'Profile photos',
    owner_photos_sub: 'Remove someone\'s photo',
    owner_photos_empty: 'Nobody has added a profile photo yet.',
    owner_photo_remove: 'Remove photo',
    pull_refreshing: 'Fetching new information…',
    pull_release: 'Release to refresh',
    pull_done: 'New information arrived',
    pull_offline: 'No internet — showing previous information',
    back_to_top: 'Back to top',
  }
};
const EMERGENCY_CATEGORY_EN = {
  'জরুরি সেবা': 'Emergency Services', 'স্বাস্থ্য': 'Health', 'সরকারি সেবা': 'Government Services',
  'পুলিশ কন্ট্রোল রুম': 'Police Control Rooms', 'ডিএমপি কন্ট্রোল রুম': 'DMP Control Room',
  'ডেমরা থানা': 'Demra Police Station', 'POM': 'POM', 'থানার ওসি (ডিএমপি)': 'Police Station OCs (DMP)',
  'পুলিশ হাসপাতাল': 'Police Hospital', 'পুলিশ ইউনিট': 'Police Units', 'অন্যান্য': 'Other'
};
const GALLERY_CATEGORY_SUB_EN = {
  'DMP': 'Dhaka Metropolitan Police, Dhaka', 'POM EAST': 'Dhaka Metropolitan Police',
  'PHQ': 'Police Headquarters, Dhaka', 'SRB': 'Special Response Battalion',
  'CID': 'Criminal Investigation Department, Bangladesh Police', 'SB': 'Special Branch, Bangladesh Police',
  'APBn': 'Armed Police Battalion, Bangladesh Police', 'PBI': 'Police Bureau of Investigation',
  'ATU': 'Anti Terrorism Unit', 'Tourist Police': 'Tourist Police',
  'Highway Police': 'Highway Police — Bangladesh Police', 'River Police': 'River Police — Bangladesh Police',
  'Railway Police': 'Railway Police — Bangladesh Police', 'BPA': 'Bangladesh Police Academy, Sardah',
  'RAJARBAG': 'Rajarbag Police Lines, Dhaka'
};
function uiText(lang, key, vars) {
  const l = lang == null ? 'bn' : normalizeLang(lang);
  let s = (UI_TEXTS[l] && UI_TEXTS[l][key]) || UI_TEXTS.bn[key] || key;
  if (vars) {
    for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  }
  return s;
}
function emergencyCategoryLabel(category, lang) {
  if (lang != null && normalizeLang(lang) === 'en' && EMERGENCY_CATEGORY_EN[category]) return EMERGENCY_CATEGORY_EN[category];
  return category;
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
function isOwnerMember(member) {
  return Boolean(member) && brushKey(member.brush) === OWNER_BRUSH;
}
/* Hex hash comparison without early exit on the first difference. */
function hashEquals(a, b) {
  const x = String(a == null ? '' : a).trim().toLowerCase();
  const y = String(b == null ? '' : b).trim().toLowerCase();
  if (!x || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
/* SHA-256 (hex) of the exact password-field value. Uses WebCrypto
   when available, with a pure-JS fallback so the owner login also
   works where crypto.subtle is missing (non-secure context). The
   plain value is never stored or logged. */
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];
function sha256HexSync(text) {
  const bytes = new TextEncoder().encode(String(text == null ? '' : text));
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + SHA256_K[i] + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
async function sha256Hex(text) {
  const value = String(text == null ? '' : text);
  try {
    const subtle = typeof crypto !== 'undefined' && crypto && crypto.subtle;
    if (subtle && typeof subtle.digest === 'function') {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(value));
      return Array.from(new Uint8Array(digest))
        .map((x) => x.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fall through to the pure-JS hash */ }
  return sha256HexSync(value);
}
/* Normal members: login succeeds when EITHER field matches the
   members list — the constable/brush number matches a member's
   brush, OR the mobile number matches a member's listed phone. The
   mobile must still be a valid Bangladeshi format (11 digits, 01,
   third digit 3-9) and the brush field non-empty digits. Identity:
   the brush-matched member when the brush matched, otherwise the
   member whose listed number matched.
   Owner exception (web v44): the owner identity is never granted by
   the either-field rule. An exact owner mobile logs in ONLY when
   passwordHashHex (SHA-256 of the password field, computed by the
   caller; injected in tests) equals the expected owner hash — the
   brush number in the password field, another member's brush, or a
   wrong password all fail. A non-owner mobile with the owner brush
   in the password field also fails, and no either-field match may
   resolve to the owner member. Every failure returns the same null,
   so the UI shows the same generic mismatch message. */
function findLoginMember(members, rawMobile, rawBrush, passwordHashHex, expectedPasswordHashHex) {
  const mobile = normalizeMobileInput(rawMobile);
  if (!isValidBdMobile(mobile)) return null;
  if (isAdminNumber(mobile)) {
    const expected = expectedPasswordHashHex == null ? OWNER_PASSWORD_SHA256 : expectedPasswordHashHex;
    if (!hashEquals(passwordHashHex, expected)) return null;
    for (const m of members || []) if (isOwnerMember(m)) return m;
    return null;
  }
  const bk = brushKey(rawBrush);
  if (!bk || bk === OWNER_BRUSH) return null;
  let brushMatch = null;
  let mobileMatch = null;
  for (const m of members || []) {
    if (!m || isOwnerMember(m)) continue;
    if (brushKey(m.brush) === bk) {
      if (memberPhoneKeys(m).includes(mobile)) return m;
      if (!brushMatch) brushMatch = m;
    } else if (!mobileMatch && memberPhoneKeys(m).includes(mobile)) {
      mobileMatch = m;
    }
  }
  return brushMatch || mobileMatch;
}
/* A stored session claims the owner identity by brush or by an owner
   (admin) mobile. Such a session is only valid with the current
   session-version flag, which only the password login path can mint
   for the owner; older owner sessions are invalidated. Normal
   members' sessions are valid with or without the flag. */
function isOwnerClaimSession(sess) {
  return Boolean(sess) && (brushKey(sess.brush) === OWNER_BRUSH || isAdminNumber(sess.number));
}
function isValidSession(sess) {
  if (!sess || typeof sess !== 'object' || !sess.number || !sess.memberId) return false;
  if (isOwnerClaimSession(sess) && sess.sv !== SESSION_VERSION) return false;
  return true;
}
function isAdminNumber(raw) {
  return LOGIN_ADMIN_NUMBERS.includes(normalizeMobileInput(raw));
}
const ADMIN_LOGIN_PREVIEW = 4;
function findMemberForLogin(members, row) {
  if (!row) return null;
  const bk = brushKey(row.brush);
  const mobile = normalizeMobileInput(row.number);
  let mobileMatch = null;
  for (const m of members || []) {
    if (!m) continue;
    if (bk && brushKey(m.brush) === bk) return m;
    if (!mobileMatch && mobile && memberPhoneKeys(m).includes(mobile)) mobileMatch = m;
  }
  return mobileMatch;
}
function sortLoginRows(rows) {
  return (rows || []).slice().sort((a, b) => {
    const ta = Date.parse(a && a.last_seen) || 0;
    const tb = Date.parse(b && b.last_seen) || 0;
    return tb - ta;
  });
}
/* Soft login attempt limiting: 5 consecutive failures -> 30-second wait.
   The record ({fails, lockUntil}) is persisted on-device; a successful
   login resets it. Failed owner-password attempts count the same. */
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 30000;
function loginLockRemainingMs(record, now) {
  const lockUntil = record && Number(record.lockUntil) ? Number(record.lockUntil) : 0;
  return Math.max(0, lockUntil - (now == null ? Date.now() : now));
}
function recordLoginFailure(record, now) {
  const t = now == null ? Date.now() : now;
  const fails = ((record && Number(record.fails)) || 0) + 1;
  return {
    fails,
    lockUntil: fails >= LOGIN_MAX_FAILURES ? t + LOGIN_LOCK_MS : ((record && Number(record.lockUntil)) || 0)
  };
}
function recordLoginSuccess() { return { fails: 0, lockUntil: 0 }; }
function loginWaitMessage(lang, remainingMs) {
  const s = Math.max(1, Math.ceil((remainingMs || 0) / 1000));
  return uiText(lang, 'login_wait', { s: fmtDigits(s, lang) });
}

/* ---------------- Owner notifications (pure, unit-tested) ----------------
   Rows live in the Sheet "notifications" tab. recipient_brush is a brush
   number for a personal message or ALL for everyone. Only the Owner
   may compose; the Apps Script send endpoint re-checks server-side.
   Owner session = password-path session only: current session-version
   flag, owner brush AND an exact owner mobile together. A brush-only
   or mobile-only claim (or a pre-v44 session) is never the owner. */
function isOwnerSession(sess) {
  if (!sess || sess.sv !== SESSION_VERSION) return false;
  return brushKey(sess.brush) === OWNER_BRUSH && isAdminNumber(sess.number);
}

/* ---------------- RBAC (stage 11, pure, unit-tested) ----------------
   MEMBER / ADMIN / OWNER. The server is the authority (Sheet roles
   tab; admin = listed brush + mobile matching that member's Sheet
   phones; owner = admin key + owner mobile) and re-checks every
   action — the client role only gates what is shown, and no admin
   request carries the admin key. Hard owner-only, never ADMIN:
   notification compose to anyone/everyone, আবেদন ফর্ম manager,
   system settings, admin appointment, audit log. Admin panels:
   member records, authorized notice, feedback reports. */
const ADMIN_PANELS = ['member', 'notice', 'feedback'];
const OWNER_EXTRA_PANELS = ['admins', 'audit'];
const ADMIN_CONTROL_KEYS = ['notice_text'];
/* Per-admin permissions (2026-12-26, owner order): only REAL
   admin capabilities are grantable. Owner-only areas (compose to
   all, আবেদন ফর্ম manager, admin appointment, audit, system
   settings) are never in this list. Missing/empty/invalid stored
   flags = ALL ON, so admins appointed before this (Rakib) keep
   every ability until the owner turns something OFF. The server
   (v10) enforces the same flags; the client only hides sections. */
const ADMIN_PERMISSION_KEYS = ['member_add', 'member_edit',
  'notice', 'feedback_view', 'feedback_status'];
const ADMIN_PERMISSION_LABELS = {
  member_add: { bn: 'নতুন সদস্য যোগ করা', en: 'Add new members' },
  member_edit: { bn: 'সদস্যের তথ্য বদলানো', en: 'Edit member info' },
  notice: { bn: 'নোটিস বদলানো', en: 'Change the notice' },
  feedback_view: { bn: 'রিপোর্ট দেখা', en: 'View reports' },
  feedback_status: { bn: 'রিপোর্টের স্ট্যাটাস বদলানো',
    en: 'Change report status' }
};
function defaultAdminPermissions() {
  const out = {};
  ADMIN_PERMISSION_KEYS.forEach((k) => { out[k] = true; });
  return out;
}
function normalizeAdminPermissions(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return defaultAdminPermissions();
    try { obj = JSON.parse(raw); } catch (e) {
      return defaultAdminPermissions();
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return defaultAdminPermissions();
  }
  const out = {};
  ADMIN_PERMISSION_KEYS.forEach((k) => {
    out[k] = Object.prototype.hasOwnProperty.call(obj, k)
      ? obj[k] === true : true;
  });
  return out;
}
function adminPermissionAllowed(role, permissions, key) {
  if (role === 'OWNER') return true;
  if (role !== 'ADMIN') return false;
  return normalizeAdminPermissions(permissions)[key] === true;
}
function adminPermissionsSummary(permissions, lang) {
  const p = normalizeAdminPermissions(permissions);
  const on = ADMIN_PERMISSION_KEYS.filter((k) => p[k])
    .map((k) => ADMIN_PERMISSION_LABELS[k][lang === 'en' ? 'en' : 'bn']);
  return on.length ? on.join(' · ')
    : (lang === 'en' ? 'No permissions' : 'কোনো permission নেই');
}
/* True when a role_set reply proves the live server did not store
   the owner's OFF switches (old server ignores the field and
   returns admins without permissions) — client then tells the
   owner a server update is needed instead of claiming success. */
function roleSetNeedsServerUpdate(admins, brush, wanted) {
  const w = normalizeAdminPermissions(wanted);
  if (ADMIN_PERMISSION_KEYS.every((k) => w[k])) return false;
  const entry = (admins || []).find(
    (a) => brushKey(a.brush) === brushKey(brush));
  if (!entry || !entry.permissions) return true;
  const got = normalizeAdminPermissions(entry.permissions);
  return ADMIN_PERMISSION_KEYS.some((k) => got[k] !== w[k]);
}
function parseRole(raw) {
  const r = String(raw == null ? '' : raw).trim().toUpperCase();
  return (r === 'OWNER' || r === 'ADMIN') ? r : 'MEMBER';
}
function roleCan(role, permission, permissions) {
  if (role === 'OWNER') return true;
  if (role !== 'ADMIN') return false;
  if (ADMIN_PERMISSION_KEYS.includes(permission)) {
    return adminPermissionAllowed(role, permissions, permission);
  }
  if (permission === 'MANAGE_MEMBERS') {
    return adminPermissionAllowed(role, permissions, 'member_add') ||
      adminPermissionAllowed(role, permissions, 'member_edit');
  }
  if (permission === 'MANAGE_NOTICE') {
    return adminPermissionAllowed(role, permissions, 'notice');
  }
  if (permission === 'MANAGE_FEEDBACK') {
    return adminPermissionAllowed(role, permissions, 'feedback_view');
  }
  return false;
}
function panelAllowedForRole(role, panel, permissions) {
  if (role === 'OWNER') return true;
  if (role !== 'ADMIN') return false;
  if (panel === 'member') return roleCan(role, 'MANAGE_MEMBERS', permissions);
  if (panel === 'notice') return roleCan(role, 'MANAGE_NOTICE', permissions);
  if (panel === 'feedback') {
    return roleCan(role, 'MANAGE_FEEDBACK', permissions);
  }
  return false;
}
function controlKeyAllowedForRole(role, key, permissions) {
  if (role === 'OWNER') return true;
  if (role === 'ADMIN') {
    return ADMIN_CONTROL_KEYS.includes(key) &&
      adminPermissionAllowed(role, permissions, 'notice');
  }
  return false;
}
/* Role before/without a server answer: owner session is OWNER,
   everyone else MEMBER (a cached ADMIN may be restored by the
   caller, then whoami confirms or revokes it). */
function localRole(sess) {
  return isOwnerSession(sess) ? 'OWNER' : 'MEMBER';
}
/* A whoami answer can never demote the owner session, and never
   promotes a non-owner session to OWNER. */
function reconcileRole(sess, serverRole) {
  if (isOwnerSession(sess)) return 'OWNER';
  return parseRole(serverRole) === 'ADMIN' ? 'ADMIN' : 'MEMBER';
}
/* Admin request identity: brush only. Privilege comes from the
   session token alone (server v11); no key, no actor mobile. */
function actorFields(sess) {
  return { actor_brush: brushKey(sess && sess.brush) };
}
function auditActionLabel(action, lang) {
  if (lang === 'en') return action;
  return {
    role_set: 'Admin বদল', feedback_status: 'রিপোর্টের স্ট্যাটাস',
    member_edit: 'সদস্য সম্পাদনা', member_add: 'সদস্য যোগ',
    notice_set: 'নোটিস বদল', control_set: 'সেটিংস বদল'
  }[action] || action;
}

/* ---------------- Stage 12 sensitive data (pure) ----------------
   Web storage honesty: localStorage/sessionStorage are NOT
   encrypted and cannot be made so from page JS — any script on
   this origin (or anyone with the unlocked device/browser
   profile) can read them. Obfuscation/base64 would not change
   that, so none is used or claimed. What the web app does:
   (1) minimise what is stored (session = 5 fields, applicant =
   whitelisted capped fields, edits capped, histories capped);
   (2) keep the server session token in sessionStorage only
   (tab-scoped, gone when the tab closes) — never localStorage;
   (3) HTTPS-only for every Sheet-supplied URL, fail closed;
   (4) no console logging of member/session data anywhere.
   The Android app seals the same data with a Keystore key;
   the web cannot, and that limit is stated, not hidden. */
function isHttpsUrl(raw) {
  const url = String(raw == null ? '' : raw).trim();
  if (url.length < 10 || /\s/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && Boolean(u.hostname) &&
      !u.username && !u.password;
  } catch (e) { return false; }
}
function httpsOrEmpty(raw) {
  return isHttpsUrl(raw) ? String(raw).trim() : '';
}
const SESSION_TOKEN_STORAGE_KEY = 'pomeast_session_token_v1';
const TOKEN_ACTIONS = ['whoami', 'role_list', 'role_set',
  'audit_list', 'feedback_list', 'feedback_update_status',
  'member_edit', 'notice_set', 'application_template_list',
  'application_template_upsert', 'application_template_set_active',
  'application_template_delete', 'send', 'control', 'member',
  'standby_delete', 'profile_photo_remove', 'session_revoke',
  'law_progress_get', 'law_progress_set', 'login_list'];
function sessionTokenUsable(rec, brush, now) {
  if (!rec || typeof rec !== 'object') return false;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(String(rec.token || ''))) {
    return false;
  }
  /* MEMBER tokens exist for law-progress sync only; the server
     never accepts them for privileged actions. */
  if (rec.role !== 'OWNER' && rec.role !== 'ADMIN' &&
      rec.role !== 'MEMBER') return false;
  const bk = brushKey(brush);
  if (!bk || brushKey(rec.brush) !== bk) return false;
  return Number(rec.expiresAtMs) > (now == null ? Date.now() : now);
}
/* Validates a session_issue reply into a storable record. */
function parseSessionIssue(data, brush, now) {
  if (!data || data.ok !== true) return null;
  const rec = {
    token: String(data.session_token || ''),
    brush: brushKey(data.brush),
    role: parseRole(data.role),
    expiresAtMs: Number(data.expiresAtMs) || 0
  };
  return sessionTokenUsable(rec, brush, now) ? rec : null;
}
function buildSessionIssueBody(sess, credentialProof, currentToken) {
  const body = {
    action: 'session_issue',
    brush: brushKey(sess && sess.brush),
    credentialProof: String(credentialProof || ''),
    mobile: normalizeMobileInput(sess && sess.number)
  };
  /* Stage 13 rotation: presenting the still-valid old token on
     refresh makes the server revoke it when the new one mints. */
  if (/^[A-Za-z0-9_-]{32,128}$/.test(String(currentToken || ''))) {
    body.session_token = String(currentToken);
  }
  return body;
}
/* Returns a copy of body carrying the session token INSTEAD of
   any legacy identity. Legacy fields (k/n/actor_mobile) are
   stripped on token actions even when no token is usable, so a
   key or actor mobile can never leave the client (server v11
   would refuse them anyway). */
function withSessionToken(body, rec, brush, now) {
  if (!body || typeof body !== 'object') return body;
  if (!TOKEN_ACTIONS.includes(body.action)) return body;
  const out = Object.assign({}, body);
  delete out.k; delete out.n; delete out.actor_mobile;
  if (sessionTokenUsable(rec, brush, now)) {
    out.session_token = rec.token;
  }
  return out;
}
function isSessionAuthRefusal(data) {
  return Boolean(data) && data.ok !== true &&
    ['bad_action', 'not_owner', 'forbidden', 'session_expired',
     'bad_session'].includes(String(data.error || ''));
}
/* ---------------- Stage 13 session expiry (pure) ----------------
   Absolute lifetime from the login stamp (activity does NOT
   extend it): MEMBER 30 days, ADMIN/OWNER 7 days. At/after the
   boundary the session signs out automatically, clears the
   sensitive cache and shows the session_expired prompt on the
   login screen. Revalidated on restore (savedUiSessionRestorable),
   at init, when whoami confirms ADMIN, and on a once-a-minute
   tick + tab-visible check while open. Role: owner session is
   always OWNER; otherwise the best-known role (cached ADMIN,
   then whoami). Promotion to ADMIN therefore applies the 7-day
   rule from the original login stamp.
   Migration (pre-stage-13 sessions have no stamp, at = 0):
   member/admin are granted a FRESH full period from the first
   launch after the upgrade (stamped then — nobody is
   mass-logged-out for an update); the OWNER logs in once more
   via the password path (one person, highest privilege, age
   unknown). Device clock is the only offline time source; a
   stamp over a day in the future counts as corrupt/expired.
   Android mirror: domain/SessionExpiry.kt. */
const SESSION_MEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_PRIVILEGED_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const SESSION_TOKEN_REFRESH_BEFORE_MS = 60 * 60 * 1000;
function sessionTtlMs(role) {
  return parseRole(role) === 'MEMBER'
    ? SESSION_MEMBER_TTL_MS : SESSION_PRIVILEGED_TTL_MS;
}
function sessionEffectiveRole(sess, knownRole) {
  if (isOwnerSession(sess)) return 'OWNER';
  return parseRole(knownRole) === 'ADMIN' ? 'ADMIN' : 'MEMBER';
}
/* 'valid' | 'expired' | 'legacy_stamp' | 'legacy_owner_relogin'
   | 'invalid' — same statuses as Android SessionExpiry. */
function sessionExpiryStatus(sess, knownRole, now) {
  const t = now == null ? Date.now() : Number(now);
  if (!sess || !(t >= 0)) return 'invalid';
  if (!isValidSession(sess)) return 'invalid';
  const at = Number(sess.at) || 0;
  if (at <= 0) {
    return isOwnerSession(sess)
      ? 'legacy_owner_relogin' : 'legacy_stamp';
  }
  if (at > t + SESSION_MAX_FUTURE_SKEW_MS) return 'expired';
  const role = sessionEffectiveRole(sess, knownRole);
  return t >= at + sessionTtlMs(role) ? 'expired' : 'valid';
}
function sessionUsable(sess, knownRole, now) {
  const st = sessionExpiryStatus(sess, knownRole, now);
  return st === 'valid' || st === 'legacy_stamp';
}
function sessionMustSignOut(sess, knownRole, now) {
  const st = sessionExpiryStatus(sess, knownRole, now);
  return st === 'expired' || st === 'legacy_owner_relogin';
}
function sessionExpiresAtMs(sess, knownRole) {
  const at = Number(sess && sess.at) || 0;
  if (at <= 0) return 0;
  return at + sessionTtlMs(sessionEffectiveRole(sess, knownRole));
}
/* Silent 12h-token re-issue due (still usable, last hour)? */
function sessionTokenNeedsRefresh(rec, brush, now) {
  const t = now == null ? Date.now() : Number(now);
  return sessionTokenUsable(rec, brush, t) &&
    Number(rec.expiresAtMs) - t <=
      SESSION_TOKEN_REFRESH_BEFORE_MS;
}
/* Owner operations that ask once more before running (existing
   confirm style, no password re-entry): role changes and the
   maintenance system setting. */
const SESSION_RECONFIRM_OPS = ['role_set', 'maintenance'];
function sessionNeedsReconfirm(op) {
  return SESSION_RECONFIRM_OPS.includes(op);
}
/* localStorage keys wiped on logout / expiry sign-out: session,
   role cache and the personal unkeyed caches (search history,
   AI chat/intent, আবেদন applicant + edits, recents) so the
   next member on this device cannot see them. Brush-keyed
   favourites and shared directory caches stay. The server
   token lives in sessionStorage and is cleared separately. */
const LOGOUT_CLEAR_KEYS = [
  'pomeast_session_v1', 'pomeast_role_cache_v1',
  'pomeast_search_history_v1', 'pomeast_recent_v1',
  'pomeast_ai_chat_v1', 'pomeast_ai_intent_cache_v1',
  'pomeast_applicant_v1', 'pomeast_app_edits_v1',
  'pomeast_standby_lists_v1'
];
/* Stored session: only the fields the gate needs, capped.
   Stage 13 adds the login stamp (at) for session expiry. */
function minimizeSession(sess) {
  if (!sess || typeof sess !== 'object') return null;
  return {
    number: normalizeMobileInput(sess.number),
    name: String(sess.name || '').slice(0, 120),
    brush: digitsOnly(sess.brush).slice(0, 10),
    memberId: String(sess.memberId || '').slice(0, 60),
    sv: Number(sess.sv) || 0,
    at: Number(sess.at) || 0
  };
}
const APPLICANT_FIELDS = ['name', 'rank', 'brush', 'bp',
  'rationId', 'company', 'mobile', 'borabor1', 'borabor2',
  'borabor3'];
function sanitizeApplicant(fields) {
  const keep = {};
  APPLICANT_FIELDS.forEach((k) => {
    keep[k] = String((fields && fields[k]) || '').slice(0, 200);
  });
  return keep;
}
function sanitizeAppEdits(edits) {
  const out = {};
  if (!edits || typeof edits !== 'object') return out;
  Object.keys(edits).slice(0, 50).forEach((id) => {
    const e = edits[id] || {};
    out[String(id).slice(0, 80)] = {
      subject: String(e.subject || '').slice(0, 500),
      body: String(e.body || '').slice(0, 8000)
    };
  });
  return out;
}

/* ---------------- Owner Control (pure, unit-tested) ----------------
   Every controller/owner feature is gated by the single
   isOwnerSession check above: the browser layer marks owner-only
   blocks with data-owner-only and toggles them from that one check,
   and each owner action re-checks it before any backend call. The
   Apps Script backend re-checks the session token server-side.
   Future controllers only need the attribute + the same re-check. */
/* control.blocked_brushes: comma/space/semicolon separated brush
   numbers. The owner brush can never be blocked. */
function parseBlockedBrushes(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[,;\s]+/);
  const out = [];
  for (const part of parts) {
    const bk = brushKey(part);
    if (bk && bk !== OWNER_BRUSH && !out.includes(bk)) out.push(bk);
  }
  return out;
}
function isBlockedBrush(blocked, brush) {
  const bk = brushKey(brush);
  return bk !== '' && bk !== OWNER_BRUSH && parseBlockedBrushes(blocked).includes(bk);
}
function toggleBlockedBrush(blocked, brush, block) {
  const bk = brushKey(brush);
  const list = parseBlockedBrushes(blocked).filter((x) => x !== bk);
  if (block && bk && bk !== OWNER_BRUSH) list.push(bk);
  return list;
}
/* Client-side owner stats from the member list + login records.
   "Online" is approximate: login pings are daily, so it counts
   records seen within the last 24 hours. */
const OWNER_ONLINE_WINDOW_MS = 24 * 60 * 60 * 1000;
function ownerStats(members, loginRows, now) {
  const list = (members || []).filter(Boolean);
  const rows = (loginRows || []).filter(Boolean);
  const t = now == null ? Date.now() : now;
  const loggedBrushes = new Set();
  let totalLogins = 0;
  let onlineCount = 0;
  let lastLoginAt = 0;
  for (const r of rows) {
    const bk = brushKey(r.brush);
    if (bk) loggedBrushes.add(bk);
    else if (r.number) loggedBrushes.add('n:' + normalizeMobileInput(r.number));
    totalLogins += Number(r.logins) || 0;
    const seen = Date.parse(r.last_seen) || 0;
    if (seen > lastLoginAt) lastLoginAt = seen;
    if (seen && t - seen <= OWNER_ONLINE_WINDOW_MS) onlineCount++;
  }
  const byCompany = new Map();
  for (const m of list) {
    const comp = String(m.comp || '').trim();
    if (!byCompany.has(comp)) byCompany.set(comp, { comp, total: 0, loggedIn: 0 });
    const entry = byCompany.get(comp);
    entry.total++;
    if (loggedBrushes.has(brushKey(m.brush))) entry.loggedIn++;
  }
  return {
    totalMembers: list.length,
    loggedInCount: loggedBrushes.size,
    totalLogins,
    onlineCount,
    lastLoginAt,
    perCompany: Array.from(byCompany.values()).sort((a, b) => b.total - a.total || a.comp.localeCompare(b.comp))
  };
}
/* Live Dashboard summary for Owner Control: today's logins, totals,
   recent logins and per-company counts with bar percentages. */
function ownerDashboard(members, loginRows, now) {
  const stats = ownerStats(members, loginRows, now);
  const t = now == null ? Date.now() : now;
  const today = new Date(t).toDateString();
  const rows = sortLoginRows((loginRows || []).filter(Boolean));
  let todayLogins = 0;
  for (const r of rows) {
    const seen = Date.parse(r.last_seen) || 0;
    if (seen && new Date(seen).toDateString() === today) todayLogins++;
  }
  const maxCompany = stats.perCompany.reduce((m, c) => Math.max(m, c.total), 0);
  return {
    totalMembers: stats.totalMembers,
    loggedInCount: stats.loggedInCount,
    totalLogins: stats.totalLogins,
    onlineCount: stats.onlineCount,
    lastLoginAt: stats.lastLoginAt,
    todayLogins,
    recentLogins: rows.slice(0, 5).map((r) => ({
      name: r.name || '', brush: brushKey(r.brush), number: r.number || '',
      lastSeen: r.last_seen || '', logins: Number(r.logins) || 0
    })),
    perCompany: stats.perCompany.map((c) => ({
      comp: c.comp, total: c.total, loggedIn: c.loggedIn,
      pct: maxCompany ? Math.round((c.total / maxCompany) * 100) : 0,
      loggedPct: c.total ? Math.round((c.loggedIn / c.total) * 100) : 0
    }))
  };
}
/* Application records arrive in the owner inbox as notifications
   titled আবেদন (older backend: title forced to the user-message
   title, body still starts with the আবেদন marker). */
const APPLICATION_RECORD_TITLE = 'আবেদন';
function isApplicationRecord(n) {
  if (!n) return false;
  return String(n.title || '').trim() === APPLICATION_RECORD_TITLE ||
    String(n.body || '').trim().startsWith(APPLICATION_RECORD_TITLE + ':');
}
function applicationRecords(list) {
  return (list || []).filter(isApplicationRecord);
}
function applicationRecordBody(templateTitle, format) {
  return APPLICATION_RECORD_TITLE + ': ' + String(templateTitle || '').trim() +
    (format ? ' (' + String(format).trim() + ')' : '');
}
/* Member edit/add form validation. Phones are stored in the Sheet
   separated by ';'. Returns { ok, member } or { ok:false, error }
   where error is a UI-text key suffix: 'brush' | 'name' | 'phones'. */
function validateMemberForm(fields) {
  const f = fields || {};
  const brush = brushKey(f.brush);
  if (!brush) return { ok: false, error: 'brush' };
  const fullName = String(f.fullName || '').trim();
  if (!fullName) return { ok: false, error: 'name' };
  const phones = String(f.phones || '')
    .split(/[;,\n]+/)
    .map((p) => normalizeMobileInput(p))
    .filter((p) => p !== '');
  if (phones.some((p) => !isValidBdMobile(p))) return { ok: false, error: 'phones' };
  return {
    ok: true,
    member: {
      brush,
      fullName,
      rank: String(f.rank || '').trim(),
      phones: phones.join(';'),
      blood: String(f.blood || '').trim(),
      comp: String(f.comp || '').trim(),
      bp: digitsOnly(f.bp || ''),
      joinDate: String(f.joinDate || '').trim(),
      batchTag: String(f.batchTag || '').trim()
    }
  };
}
/* Locally added members (the + button, for everyone): stored only on
   this device, never sent to the Sheet. Existing information is the
   owner's true data — nobody can edit or delete a member here; a
   local row whose brush already exists in the Sheet data is dropped
   (the Sheet row wins), so adding can never overwrite true data. */
function normalizeLocalMembers(list) {
  const out = [];
  for (const m of list || []) {
    if (!m || typeof m !== 'object') continue;
    const brush = brushKey(m.brush);
    const fullName = String(m.fullName || '').trim();
    if (!brush || !fullName) continue;
    out.push({
      id: String(m.id || ('user_' + brush)).trim(),
      rank: String(m.rank || '').trim(), brush, fullName,
      phones: Array.isArray(m.phones) ? m.phones.filter(Boolean)
        : splitPhones(m.phones),
      blood: String(m.blood || '').trim(), comp: String(m.comp || '').trim(),
      bp: digitsOnly(m.bp || ''), joinDate: String(m.joinDate || '').trim(),
      batchTag: String(m.batchTag || '').trim(), local: true
    });
  }
  return out;
}
function mergeLocalMembers(members, local) {
  const base = (members || []).filter((m) => !m.local);
  const seenBrush = new Set(base.map((m) => brushKey(m.brush)).filter(Boolean));
  const seenId = new Set(base.map((m) => m.id));
  const extra = normalizeLocalMembers(local).filter((m) =>
    !seenId.has(m.id) && !seenBrush.has(brushKey(m.brush)));
  return base.concat(extra);
}
function mapNotifications(objects) {
  const out = [];
  for (const o of objects || []) {
    if (!o || !parseActive(o.active)) continue;
    const id = String(o.id || '').trim();
    const title = String(o.title || '').trim();
    const body = String(o.body || '').trim();
    if (!id || (!title && !body)) continue;
    const to = String(o.recipient_brush || '').trim();
    out.push({
      id,
      createdAt: String(o.created_at || '').trim(),
      sender: String(o.sender || '').trim(),
      recipientBrush: to.toUpperCase() === 'ALL' ? 'ALL' : brushKey(to),
      recipientName: String(o.recipient_name || '').trim(),
      title, body
    });
  }
  return out.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}
function notificationsForMember(list, brush) {
  const bk = brushKey(brush);
  return (list || []).filter((n) => n.recipientBrush === 'ALL' || (bk !== '' && n.recipientBrush === bk));
}
const OWNER_WHATSAPP = '8801847808803';
function ownerWhatsappLink(sess) {
  const who = sess && sess.name
    ? 'আমি ' + sess.name + ' (কং/' + toBnDigits(digitsOnly(sess.brush || '')) + ')। '
    : '';
  const text = 'আসসালামু আলাইকুম। ' + who + 'DMP অ্যাপ সম্পর্কে কথা বলতে চাই।';
  return 'https://wa.me/' + OWNER_WHATSAPP + '?text=' + encodeURIComponent(text);
}
function unreadNotificationCount(list, readIds) {
  const read = new Set(readIds || []);
  return (list || []).filter((n) => !read.has(n.id)).length;
}
/* ----- app share options (owner request 2026-12-18) -----
   Share icon opens exactly two options: link share (web link) and
   full-app share. Web cannot hand over an APK file from the browser,
   so full-app share on web sends the APK download link instead. */
const SHARE_WEB_URL = 'https://shakibanowar23-dev.github.io/pomeast/';
const SHARE_APK_URL = 'https://github.com/shakibanowar23-dev/pomeast/releases/latest/download/PomEast.apk';
function buildSharePayload(kind, lang) {
  const en = normalizeLang(lang) === 'en';
  if (kind === 'full') {
    return {
      title: en ? 'DMP Directory' : 'DMP ডিরেক্টরি',
      text: en ? 'DMP app — download the full app from this link:'
               : 'DMP অ্যাপ — পুরো অ্যাপটি এই লিংক থেকে ডাউনলোড করুন:',
      url: SHARE_APK_URL
    };
  }
  return {
    title: en ? 'DMP Directory' : 'DMP ডিরেক্টরি',
    text: en ? 'DMP app:' : 'DMP অ্যাপ:',
    url: SHARE_WEB_URL
  };
}

/* ----- skeleton loading (stage 4, master upgrade) -----
   One decision rule, Android parity (domain/Skeleton.kt):
   cached/already-shown content ALWAYS wins (a refresh behind it
   never flashes a skeleton), a skeleton is first-load only
   (loading + nothing on screen), and a finished empty load shows
   the real empty state, never an endless shimmer. */
function skeletonDecision(loading, hasContent) {
  if (hasContent) return 'content';
  return loading ? 'skeleton' : 'empty';
}

/* ----- micro-animations (stage 10, master upgrade) -----
   Pure decision logic, Android parity (domain/MicroAnimations.kt,
   same caps). Smoothness bar (Redmi 12): result entrances are
   capped to the first few rows, stagger is short, and rapid
   query updates never re-animate — scrolling/loading/search/
   navigation are never slowed by motion. */
const MOTION_MAX_ENTRANCE_ITEMS = 8;
const MOTION_ENTRANCE_MS = 180;
const MOTION_STAGGER_MS = 24;
const MOTION_RAPID_WINDOW_MS = 350;
const MOTION_PROFILE_CLOSE_MS = 180;
/* Reduced motion = in-app আপডেট toggle OR the system/browser
   prefers-reduced-motion setting. */
function reducedMotionDecision(inAppToggle, systemPrefersReduced) {
  return Boolean(inAppToggle) || Boolean(systemPrefersReduced);
}
/* Entrance delay for row index, or -1 = no entrance (reduced
   motion or beyond the cap). Max stagger 7*24 = 168ms. */
function entranceDelayMs(index, reducedMotion) {
  if (reducedMotion || !(index >= 0) ||
      index >= MOTION_MAX_ENTRANCE_ITEMS) return -1;
  return index * MOTION_STAGGER_MS;
}
/* Optional touch haptic: only when switched on in আপডেট, never
   under reduced motion. */
function hapticAllowed(enabledInApp, reducedMotion) {
  return Boolean(enabledInApp) && !reducedMotion;
}
/* Caps search-result entrances across rapid updates: one batch
   (same key = one query) animates once; a new key inside the
   rapid window shows instantly, so fast typing never flickers.
   Rows past the cap never consume the batch. */
function createSearchEntranceGate() {
  let lastKey = null;
  let lastDecision = false;
  let lastAnimatedAt = -Infinity;
  return {
    decide(key, nowMs, reducedMotion, index) {
      if (entranceDelayMs(index, reducedMotion) < 0) return false;
      if (key === lastKey) {
        return lastDecision &&
          nowMs - lastAnimatedAt <= MOTION_RAPID_WINDOW_MS;
      }
      if (nowMs - lastAnimatedAt < MOTION_RAPID_WINDOW_MS) {
        lastKey = key; lastDecision = false; return false;
      }
      lastKey = key; lastDecision = true; lastAnimatedAt = nowMs;
      return true;
    }
  };
}
function skeletonEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/* Placeholder HTML mirroring the real layout it stands in for
   (same card radius/padding/avatar/line sizes in styles.css), so
   arriving content causes no layout jump. Decorative spans are
   aria-hidden; the container carries the loading label. Kinds:
   member (member/driver card), row (compact search/AI row),
   notif (notification item), admin (admin/feedback/form row),
   phonebook (category grid), profile (profile card), line. */
function skeletonHtml(kind, count, label) {
  const n = Math.max(1, Math.min(6, count == null ? 3 : Number(count) || 1));
  const line = (cls) => '<span class="skel skel-line ' + cls + '"></span>';
  const card = {
    member: '<div class="card skel-card"><div class="card-top">' +
      '<span class="skel skel-avatar"></span>' + line('skel-w38') +
      '</div>' + line('skel-name skel-w58') +
      '<div class="info-grid"><span class="skel skel-cell"></span>' +
      '<span class="skel skel-cell"></span></div>' +
      '<span class="skel skel-phone"></span></div>',
    row: '<div class="compact-row skel-row">' +
      '<span class="skel skel-avatar-sm"></span>' +
      '<span class="compact-main">' + line('skel-w52') +
      line('skel-sub skel-w70') + '</span>' +
      '<span class="skel skel-circle"></span></div>',
    notif: '<div class="notif-item skel-notif">' + line('skel-w52') +
      line('skel-sub skel-w86') + line('skel-meta skel-w38') + '</div>',
    admin: '<div class="admin-login-row skel-admin">' + line('skel-w52') +
      line('skel-sub skel-w86') + line('skel-meta skel-w38') + '</div>',
    phonebook: '<div class="card pb-cat-card skel-pb">' +
      '<span class="skel skel-pb-icon"></span>' + line('skel-w80') +
      line('skel-sub skel-w55') +
      '<span class="skel skel-badge"></span></div>',
    profile: '<div class="skel-profile"><div class="profile-head">' +
      '<span class="skel skel-avatar-lg"></span>' +
      '<span class="profile-head-text">' + line('skel-name skel-w55') +
      line('skel-sub skel-w70') + line('skel-sub skel-w62') +
      '</span></div><div class="profile-actions">' +
      '<span class="skel skel-btn"></span>' +
      '<span class="skel skel-btn"></span></div></div>',
    line: line('skel-w62')
  }[kind] || '';
  if (!card) return '';
  const items = kind === 'phonebook'
    ? '<div class="pb-cat-grid">' + card.repeat(n * 2) + '</div>'
    : card.repeat(n);
  return '<div class="skel-list skel-kind-' + kind + '" role="status" aria-label="' +
    skeletonEsc(label || '') + '"><div aria-hidden="true">' +
    items + '</div></div>';
}


/* ----- empty states & error handling (stage 5, master upgrade) -----
   One decision rule, Android parity (domain/EmptyStates.kt):
   visible content ALWAYS wins (a failed refresh behind cached
   rows never replaces them), first load = skeleton, a finished
   load with nothing + a known failure = error state (plain
   Bengali reason + Retry, never a misleading "no records"), and
   a finished empty load = empty state (icon + short message +
   helpful next step + ONE action reusing an existing flow:
   clear search / sync / retry / go home). Errors are
   distinguished — offline / timeout / server / auth / network
   interruption / unreadable reply — never a bare "Failed".
   A failure never clears what the user typed. */
function emptyStateDecision(loading, itemCount, error) {
  if (itemCount > 0) return 'content';
  if (loading) return 'skeleton';
  return error ? 'error' : 'empty';
}
function emptyStateAction(kind, hasQuery) {
  if (kind === 'search' || kind === 'standby' || kind === 'favourites') {
    return hasQuery ? 'clear-search' : 'none';
  }
  if (kind === 'phonebook') return hasQuery ? 'clear-search' : 'retry';
  if (kind === 'members' || kind === 'drivers' ||
      kind === 'officers' || kind === 'abedon') {
    return hasQuery ? 'clear-search' : 'sync';
  }
  if (kind === 'offline' || kind === 'feedback' || kind === 'forms') {
    return 'retry';
  }
  return 'none';
}
function emptyStateHintKey(kind, hasQuery) {
  switch (kind) {
    case 'search': return 'empty_search_hint';
    case 'favourites':
      return hasQuery ? 'empty_search_hint' : 'empty_favourites_hint';
    case 'notifications': return 'empty_notif_hint';
    case 'offline': return 'empty_offline_hint';
    case 'members': case 'drivers': case 'officers':
      return hasQuery ? 'empty_search_hint' : 'empty_records_hint';
    case 'phonebook': return 'empty_phonebook_hint';
    case 'standby': return 'empty_standby_hint';
    case 'feedback': return 'empty_feedback_hint';
    case 'forms': return 'empty_forms_hint';
    case 'gallery': return 'empty_gallery_hint';
    case 'abedon': return 'empty_abedon_hint';
    default: return 'empty_generic_hint';
  }
}
function emptyActionLabelKey(action) {
  switch (action) {
    case 'clear-search': return 'empty_clear_search';
    case 'retry': return 'retry_btn';
    case 'sync': return 'sync_now';
    case 'go-home': return 'empty_go_home';
    default: return null;
  }
}
function errorMessageKey(error) {
  return {
    offline: 'error_offline', timeout: 'error_timeout',
    server: 'error_server', auth: 'error_auth',
    network: 'error_network', bad_response: 'error_bad_response',
    unknown: 'error_unknown'
  }[error] || 'error_unknown';
}
function errorRetryable(error) { return error !== 'auth'; }
/* Classify a server/transport code, an HTTP status, or a thrown
   fetch error into the plain-language classes above. */
function classifyError(input, online) {
  if (online === false) return 'offline';
  if (input == null || input === '') return 'unknown';
  if (typeof input === 'number') {
    if (input === 401 || input === 403) return 'auth';
    if (input === 408 || input === 504) return 'timeout';
    if (input >= 500 && input <= 599) return 'server';
    if (input >= 400 && input <= 499) return 'bad_response';
    return 'unknown';
  }
  if (typeof input === 'object') {
    if (input.online === false) return 'offline';
    if (typeof input.status === 'number') {
      return classifyError(input.status, online);
    }
    const name = String(input.name || '');
    const msg = String(input.message || input.error || '');
    if (name === 'AbortError' || /timeout|timed out/i.test(msg)) {
      return 'timeout';
    }
    const http = msg.match(/HTTP\s+(\d{3})/i);
    if (http) return classifyError(Number(http[1]), online);
    if (/headers|floor|parse|json/i.test(msg)) return 'bad_response';
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      return 'network';
    }
    if (input.error) return classifyError(String(input.error), online);
    return 'unknown';
  }
  switch (String(input).trim().toLowerCase()) {
    case 'offline': case 'no_internet': return 'offline';
    case 'timeout': case 'timed_out': case 'deadline': return 'timeout';
    case 'unauthorized': case 'forbidden': case 'auth':
    case 'not_owner': case 'bad_key': case 'permission':
    case 'blocked': return 'auth';
    case 'bad_action': case 'unavailable': case 'not_connected':
    case 'server': case 'quota': case 'rate':
    case 'rate_limited': return 'server';
    case 'network': case 'connection': case 'interrupted':
      return 'network';
    case 'bad_response': case 'parse': case 'invalid_response':
      return 'bad_response';
    default: return 'unknown';
  }
}
const EMPTY_STATE_ICONS = {
  search: 'M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z',
  favourites: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  notifications: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5S10.5 3.17 10.5 4v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  offline: 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM4.27 3L3 4.27 7.73 9H6c-2.76 0-5 2.24-5 5 0 1.38.56 2.64 1.46 3.54l1.42-1.42C3.54 15.78 3.5 15.39 3.5 15c0-1.38 1.12-2.5 2.5-2.5h1.73L19.73 23 21 21.73 4.27 3zM12 6c1.01 0 1.96.25 2.8.69l2.1 2.1c.37.93.6 1.94.6 3.21 0 .27-.03.53-.08.78l2.54 2.54c.03-.44.04-.88.04-1.32 0-4.42-3.58-8-8-8-1.14 0-2.22.24-3.2.67l1.54 1.54C11.03 6.13 11.51 6 12 6z',
  members: 'M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  drivers: 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z',
  officers: 'M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-2 .89-2 2v11c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z',
  phonebook: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  standby: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  feedback: 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z',
  forms: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  abedon: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  gallery: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  generic: 'M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z',
  error: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z'
};
/* Reusable empty/error card HTML. opts: {kind, title, lang,
   hasQuery, error, compact}. The action button carries
   data-empty-action; the caller binds it to the existing flow
   (clear search / sync / retry / go home). */
function emptyStateHtml(opts) {
  const o = opts || {};
  const kind = o.kind || 'generic';
  const lang = o.lang == null ? 'bn' : o.lang;
  const isError = Boolean(o.error);
  const title = isError
    ? uiText(lang, errorMessageKey(o.error))
    : String(o.title || '');
  const hint = isError
    ? (o.showCachedNote ? uiText(lang, 'empty_cached_note') : '')
    : uiText(lang, emptyStateHintKey(kind, Boolean(o.hasQuery)));
  const action = isError
    ? (errorRetryable(o.error) ? 'retry' : 'none')
    : emptyStateAction(kind, Boolean(o.hasQuery));
  const labelKey = emptyActionLabelKey(action);
  const icon = EMPTY_STATE_ICONS[isError
    ? (o.error === 'offline' ? 'offline' : 'error')
    : kind] || EMPTY_STATE_ICONS.generic;
  return '<div class="empty-card empty-state' +
    (o.compact ? ' empty-compact' : '') +
    (isError ? ' empty-error' : '') + '" role="status">' +
    '<span class="empty-icon" aria-hidden="true">' +
    '<svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">' +
    '<path d="' + icon + '"/></svg></span>' +
    '<p class="empty-title">' + skeletonEsc(title) + '</p>' +
    (hint ? '<p class="empty-hint">' + skeletonEsc(hint) + '</p>' : '') +
    (labelKey && o.action !== false
      ? '<button type="button" class="empty-action" data-empty-action="' +
        action + '">' + skeletonEsc(uiText(lang, labelKey)) + '</button>'
      : '') +
    '</div>';
}

/* ---------------- Law শিখুন (web v64) ----------------
   Sheet-driven law learning: headings, categories, lessons and
   MCQs all come from the law_categories / law_lessons / law_mcq
   Sheet tabs (active=FALSE hides a row), cached on the phone for
   offline reading. The bundled fallback below only carries the
   category headings so the screen never blanks before first sync;
   lesson/MCQ text itself lives in the Sheet. Content rule: simple
   own-language summaries with an act+section reference and an
   official source link on every lesson/MCQ. */
const LAW_CACHE_KEY = 'dmp_law_cache_v1';
const LAW_HISTORY_KEY = 'dmp_law_history_v1';
const LAW_UNKNOWN_KEY = 'dmp_law_unknown_v1';
const LAW_FALLBACK_META = {
  home: { titleBn: 'Law শিখুন', titleEn: 'Learn Law',
    subtitleBn: 'আইন শিখুন, পরীক্ষা দিন', subtitleEn: 'Learn law, take tests' },
  disclaimer: {
    titleBn: 'এগুলো সহজ ভাষায় সারসংক্ষেপ। মূল আইনের জন্য প্রতিটি পাঠের নিচে দেওয়া রেফারেন্সের ধারা ও সরকারি source দেখুন।',
    titleEn: 'These are plain-language summaries. For the original law, see the section reference and official source under each lesson.' }
};
const LAW_FALLBACK_CATEGORIES = [
  ['law-index','lessons','আইনের সূচি','Law Index','list'],
  ['mcq-study','mcq_study','এমসিকিউ স্টাডি','MCQ Study','book'],
  ['mcq-exam','quiz','এমসিকিউ পরীক্ষা','MCQ Exam','exam'],
  ['model-test','quiz','মডেল টেস্ট','Model Test','target'],
  ['past-exam','mcq_filter','বিগত পরীক্ষা','Past Exams','history'],
  ['definition','lessons','সংজ্ঞা','Definitions','definition'],
  ['definition-exam','quiz','সংজ্ঞা পরীক্ষা','Definition Exam','exam'],
  ['difference','lessons','পার্থক্য','Differences','difference'],
  ['real-problem','lessons','বাস্তব সমস্যা','Real Problems','problem'],
  ['crpc','lessons','ফৌজদারী কার্যবিধি','Code of Criminal Procedure','gavel'],
  ['penal','lessons','দণ্ডবিধি','Penal Code','scale'],
  ['police-act','lessons','পুলিশ আইন','Police Act','shield'],
  ['prb','lessons','পিআরবি','PRB','book'],
  ['evidence','lessons','সাক্ষ্য আইন','Evidence Act','evidence'],
  ['minor-act','lessons','মাইনর অ্যাক্ট','Minor Acts','list'],
  ['duty','lessons','দায়িত্ব ও কর্তব্য','Duties','duty'],
  ['power','lessons','ক্ষমতা সম্পর্কিত','Powers','power'],
  ['procedure','lessons','কার্যপদ্ধতি','Procedure','procedure'],
  ['investigation','lessons','তদন্ত সম্পর্কিত','Investigation','search'],
  ['possible','mcq_filter','সম্ভাব্য প্রশ্ন','Likely Questions','star'],
  ['question-bank','mcq_filter','প্রশ্ন ব্যাংক','Question Bank','bank'],
  ['wrong','history_wrong','ভুল উত্তর','Wrong Answers','wrong'],
  ['unknown','history_unknown','অজানা এমসিকিউ','Unknown MCQs','unknown'],
  ['advice','lessons','পরামর্শ','Advice','advice']
].map((r, i) => ({ id: r[0], kind: r[1], titleBn: r[2], titleEn: r[3],
  subtitleBn: '', subtitleEn: '', icon: r[4], sort: i + 1 }));
function lawNum(v, dflt) { const n = Number(v); return Number.isFinite(n) ? n : (dflt || 0); }
function lawTags(v) {
  return String(v || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}
function mapLawCategories(rows) {
  const meta = { home: null, disclaimer: null };
  const categories = [];
  (rows || []).forEach((r) => {
    if (!r || !String(r.id || '').trim() || !parseActive(r.active)) return;
    const row = {
      id: String(r.id).trim(), kind: String(r.kind || 'lessons').trim(),
      titleBn: String(r.title_bn || '').trim(), titleEn: String(r.title_en || '').trim(),
      subtitleBn: String(r.subtitle_bn || '').trim(), subtitleEn: String(r.subtitle_en || '').trim(),
      icon: String(r.icon || 'book').trim(), sort: lawNum(r.sort, 999)
    };
    if (row.kind === 'meta') {
      if (row.id === 'law-home') meta.home = row;
      else if (row.id === 'law-disclaimer') meta.disclaimer = row;
      return;
    }
    if (row.titleBn || row.titleEn) categories.push(row);
  });
  categories.sort((a, b) => a.sort - b.sort);
  return { meta, categories };
}
function mapLawLessons(rows) {
  return (rows || []).filter((r) => r && String(r.id || '').trim() &&
      String(r.category_id || '').trim() && parseActive(r.active) &&
      (String(r.title_bn || '').trim() || String(r.title_en || '').trim()))
    .map((r) => ({
      id: String(r.id).trim(), categoryId: String(r.category_id).trim(),
      titleBn: String(r.title_bn || '').trim(), titleEn: String(r.title_en || '').trim(),
      simpleBn: String(r.simple_bn || '').trim(), mainBn: String(r.main_bn || '').trim(),
      exampleBn: String(r.example_bn || '').trim(), rememberBn: String(r.remember_bn || '').trim(),
      simpleEn: String(r.simple_en || '').trim(), mainEn: String(r.main_en || '').trim(),
      exampleEn: String(r.example_en || '').trim(), rememberEn: String(r.remember_en || '').trim(),
      penaltyBn: String(r.penalty_bn || '').trim(), policeBn: String(r.police_bn || '').trim(),
      penaltyEn: String(r.penalty_en || '').trim(), policeEn: String(r.police_en || '').trim(),
      reference: String(r.reference || '').trim(),
      sourceLabel: String(r.source_label || '').trim(),
      sourceUrl: httpsOrEmpty(String(r.source_url || '').trim()),
      tags: lawTags(r.tags), sort: lawNum(r.sort, 999)
    })).sort((a, b) => a.sort - b.sort);
}
function mapLawMcq(rows) {
  const out = [];
  (rows || []).forEach((r) => {
    if (!r || !String(r.id || '').trim() || !parseActive(r.active)) return;
    const options = String(r.options_bn || '').split('|')
      .map((o) => o.trim()).filter(Boolean);
    const questionBn = String(r.question_bn || '').trim();
    if (!questionBn || options.length < 2) return;
    let answerIndex = lawNum(r.answer_index, 1) - 1;
    if (answerIndex < 0 || answerIndex >= options.length) answerIndex = 0;
    out.push({
      id: String(r.id).trim(), categoryId: String(r.category_id || '').trim(),
      questionBn, options,
      questionEn: String(r.question_en || '').trim(),
      answerIndex,
      explanationBn: String(r.explanation_bn || '').trim(),
      explanationEn: String(r.explanation_en || '').trim(),
      reference: String(r.reference || '').trim(),
      act: String(r.act || '').trim(), tags: lawTags(r.tags),
      sort: lawNum(r.sort, 999)
    });
  });
  return out.sort((a, b) => a.sort - b.sort);
}
function lawLessonsFor(categoryId, lessons) {
  return (lessons || []).filter((l) => l.categoryId === categoryId);
}
/* Which MCQs a category shows. Quiz kinds get a shuffled set;
   filter kinds use Sheet tags; history kinds use local records. */
function lawMcqFor(category, mcqs, history, unknownIds) {
  const all = mcqs || [];
  if (!category) return [];
  if (category.kind === 'history_wrong') {
    const wrong = new Set((history && history.wrong) || []);
    return all.filter((m) => wrong.has(m.id));
  }
  if (category.kind === 'history_unknown') {
    const unknown = new Set(unknownIds || []);
    return all.filter((m) => unknown.has(m.id));
  }
  if (category.id === 'definition-exam') {
    return all.filter((m) => m.tags.includes('definition'));
  }
  if (category.kind === 'mcq_filter') {
    if (category.id === 'past-exam') return all.filter((m) => m.tags.includes('past'));
    if (category.id === 'possible') return all.filter((m) => m.tags.includes('possible'));
    return all.slice();
  }
  return all.slice();
}
function lawQuizLimit(categoryId) {
  if (categoryId === 'model-test') return 25;
  if (categoryId === 'mcq-exam') return 20;
  return 15;
}
function lawShuffle(arr, rand) {
  const out = (arr || []).slice();
  const rnd = typeof rand === 'function' ? rand : Math.random;
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}
function lawScore(answers, mcqs) {
  const list = mcqs || [];
  let correct = 0;
  const wrongIds = [];
  list.forEach((m) => {
    if (answers && answers[m.id] === m.answerIndex) correct++;
    else wrongIds.push(m.id);
  });
  return { correct, total: list.length,
    percent: list.length ? Math.round((correct / list.length) * 100) : 0,
    wrongIds };
}
function normalizeLawHistory(raw) {
  const wrong = raw && Array.isArray(raw.wrong)
    ? raw.wrong.map(String).filter(Boolean) : [];
  return { wrong: [...new Set(wrong)] };
}
/* A correct answer clears the question from ভুল উত্তর; a wrong
   (or blank) answer keeps/adds it there. */
function recordLawResult(history, mcqId, correct) {
  const h = normalizeLawHistory(history);
  const id = String(mcqId || '');
  if (!id) return h;
  h.wrong = correct ? h.wrong.filter((x) => x !== id)
    : [...new Set([...h.wrong, id])];
  return h;
}
function toggleLawUnknown(list, mcqId) {
  const id = String(mcqId || '');
  const cur = [...new Set((list || []).map(String).filter(Boolean))];
  if (!id) return cur;
  return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
}
function searchLaw(query, categories, lessons, mcqs) {
  const q = normalizeSearchText(query || '');
  if (!q) return { categories: [], lessons: [], mcqs: [] };
  const hit = (parts) => normalizeSearchText(parts.join(' ')).includes(q);
  return {
    categories: (categories || []).filter((c) =>
      hit([c.titleBn, c.titleEn, c.subtitleBn, c.subtitleEn])),
    lessons: (lessons || []).filter((l) =>
      hit([l.titleBn, l.titleEn, l.simpleBn, l.mainBn, l.simpleEn, l.mainEn,
        l.penaltyBn, l.policeBn, l.penaltyEn, l.policeEn, l.reference, l.tags.join(' ')])),
    mcqs: (mcqs || []).filter((m) =>
      hit([m.questionBn, m.questionEn, m.options.join(' '), m.reference, m.tags.join(' ')]))
  };
}
function lawCategoryCount(category, lessons, mcqs, history, unknownIds) {
  if (!category) return 0;
  if (category.kind === 'lessons') return lawLessonsFor(category.id, lessons).length;
  return lawMcqFor(category, mcqs, history, unknownIds).length;
}

/* ---- Law rearrangement (web v67): grouped categories ----
   The Sheet keeps its original category_ids; the dashboard groups
   them for reading (owner-approved demo, existing DMP colours).
   A দণ্ডবিধি 35 · B ফৌজদারি কার্যবিধি 40 (crpc+investigation+
   procedure) · C সাক্ষ্য 18 · D পুলিশ আইন ও PRB 35 (police-act+
   prb+duty+power) · E বিশেষ আইন 111 (minor-act) · F সংবিধান 3
   (constitution/rights lessons inside law-index) · G অন্যান্য 44
   (definition+difference+real-problem+advice+rest of law-index).
   Every lesson lands in exactly one group; counts are always
   computed from the live Sheet data, never hardcoded in the UI. */
const LAW_PROGRESS_KEY = 'dmp_law_progress_v1';
const LAW_CONSTITUTION_IDS = ['hb-constitution', 'hb-udhr', 'hb-uncrc'];
const LAW_GROUPS = [
  { id: 'penal', icon: 'scale', grad: 'grad-indigo', accent: '#5D6BFF',
    titleBn: 'বাংলাদেশ দণ্ডবিধি', titleEn: 'Penal Code',
    subBn: 'Penal Code, 1860', subEn: 'Penal Code, 1860',
    cats: ['penal'],
    subs: [
      ['offence', 'অপরাধ ও শাস্তি', 'Offences & punishment'],
      ['hurt', 'হত্যা ও আঘাত', 'Homicide & hurt'],
      ['theft', 'চুরি ও ডাকাতি', 'Theft & robbery'],
      ['cheating', 'প্রতারণা', 'Cheating'],
      ['trust', 'বিশ্বাসভঙ্গ', 'Criminal breach of trust'],
      ['conspiracy', 'ষড়যন্ত্র', 'Conspiracy'],
      ['other', 'অন্যান্য', 'Other']] },
  { id: 'crpc', icon: 'gavel', grad: 'grad-cyan', accent: '#0EA5C6',
    titleBn: 'ফৌজদারি কার্যবিধি', titleEn: 'Criminal Procedure',
    subBn: 'CrPC, 1898 • গ্রেফতার, তদন্ত, বিচার', subEn: 'CrPC, 1898',
    cats: ['crpc', 'investigation', 'procedure'],
    subs: [
      ['arrest', 'গ্রেফতার', 'Arrest'],
      ['search', 'তল্লাশি', 'Search'],
      ['seizure', 'জব্দ', 'Seizure'],
      ['investigation', 'তদন্ত', 'Investigation'],
      ['bail', 'জামিন', 'Bail'],
      ['power', 'পুলিশি ক্ষমতা', 'Police powers'],
      ['court', 'আদালত', 'Court'],
      ['other', 'অন্যান্য', 'Other']] },
  { id: 'evidence', icon: 'evidence', grad: 'grad-purple', accent: '#8B5CF6',
    titleBn: 'সাক্ষ্য আইন', titleEn: 'Evidence Act',
    subBn: 'Evidence Act, 1872 • প্রমাণের নিয়ম', subEn: 'Evidence Act, 1872',
    cats: ['evidence'],
    subs: [
      ['basics', 'সংজ্ঞা ও প্রাসঙ্গিকতা', 'Basics & relevancy'],
      ['confession', 'স্বীকারোক্তি', 'Confession'],
      ['document', 'দালিলিক ও ডিজিটাল', 'Documentary & digital'],
      ['burden', 'প্রমাণের দায়', 'Burden of proof'],
      ['witness', 'সাক্ষী ও জেরা', 'Witness & cross-examination'],
      ['other', 'অন্যান্য', 'Other']] },
  { id: 'police', icon: 'shield', grad: 'grad-emerald', accent: '#10B981',
    titleBn: 'পুলিশ আইন ও PRB', titleEn: 'Police Act & PRB',
    subBn: 'Police Act, 1861 • PRB, 1943', subEn: 'Police Act, 1861 • PRB, 1943',
    cats: ['police-act', 'prb', 'duty', 'power'],
    subs: [
      ['police-act', 'পুলিশ আইন', 'Police Act'],
      ['prb', 'পিআরবি', 'PRB'],
      ['duty', 'দায়িত্ব ও কর্তব্য', 'Duties'],
      ['power', 'ক্ষমতা', 'Powers']] },
  { id: 'special', icon: 'layers', grad: 'grad-red', accent: '#E5484D',
    titleBn: 'বিশেষ আইন', titleEn: 'Special Acts',
    subBn: 'মাদক, নারী ও শিশু, সাইবারসহ বিশেষ আইনসমূহ', subEn: 'Special acts',
    cats: ['minor-act'],
    subs: [
      ['drugs', 'মাদক', 'Narcotics'],
      ['women-children', 'নারী ও শিশু', 'Women & children'],
      ['cyber', 'সাইবার', 'Cyber'],
      ['trafficking', 'মানব পাচার', 'Human trafficking'],
      ['road', 'সড়ক পরিবহন', 'Road transport'],
      ['arms', 'অস্ত্র ও বিস্ফোরক', 'Arms & explosives'],
      ['other', 'অন্যান্য', 'Other']] },
  { id: 'constitution', icon: 'book', grad: 'grad-amber', accent: '#F59E0B',
    titleBn: 'সংবিধান', titleEn: 'Constitution',
    subBn: 'সংবিধান ও মৌলিক অধিকার', subEn: 'Constitution & fundamental rights',
    cats: [],
    subs: [
      ['constitution', 'সংবিধান', 'Constitution'],
      ['rights', 'মানবাধিকার', 'Human rights'],
      ['child-rights', 'শিশু অধিকার', 'Child rights']] },
  { id: 'other', icon: 'list', grad: 'grad-indigo', accent: '#5D6BFF',
    titleBn: 'অন্যান্য গুরুত্বপূর্ণ আইন', titleEn: 'Other Important Law',
    subBn: 'সংজ্ঞা • পার্থক্য • বাস্তব সমস্যা', subEn: 'Definitions • differences • real problems',
    cats: ['definition', 'difference', 'real-problem', 'advice', 'law-index'],
    subs: [
      ['definition', 'সংজ্ঞা', 'Definitions'],
      ['difference', 'পার্থক্য', 'Differences'],
      ['real-problem', 'বাস্তব সমস্যা', 'Real problems'],
      ['advice', 'পরামর্শ', 'Guidance'],
      ['law-index', 'আইনের সূচি', 'Index of laws']] }
];
function lawGroupById(id) {
  return LAW_GROUPS.find((g) => g.id === id) || null;
}
function lawIsConstitutionLesson(lesson) {
  if (!lesson) return false;
  if (LAW_CONSTITUTION_IDS.includes(lesson.id)) return true;
  return lesson.categoryId === 'law-index' &&
    /সংবিধান|মানবাধিকার সনদ|শিশু অধিকার সনদ/.test(lesson.titleBn || '');
}
function lawGroupForLesson(lesson) {
  if (!lesson) return 'other';
  if (lawIsConstitutionLesson(lesson)) return 'constitution';
  const g = LAW_GROUPS.find((x) => x.cats.includes(lesson.categoryId));
  return g ? g.id : 'other';
}
/* Subtopic by title keywords (Sheet text itself is untouched).
   Order matters: specific topics are checked before broad ones. */
function lawSubtopicForLesson(lesson) {
  if (!lesson) return 'other';
  const group = lawGroupForLesson(lesson);
  const t = String(lesson.titleBn || '');
  const has = (re) => re.test(t);
  if (group === 'penal') {
    if (has(/ষড়যন্ত্র|প্ররোচনা|সাধারণ অভিপ্রায়|যৌথ দায়/)) return 'conspiracy';
    if (has(/বিশ্বাসভঙ্গ|আত্মসাৎ/)) return 'trust';
    if (has(/প্রতারণা|জালিয়াতি|জাল মুদ্রা/)) return 'cheating';
    if (has(/খুন|নরহত্যা|আঘাত|অপহরণ|হরণ|ধর্ষণ|অন্যায় বাধা|অন্যায় আটক|অপরাধমূলক বল|আক্রমণ/)) return 'hurt';
    if (has(/চুরি|ডাকাতি|দস্যুতা|চাঁদাবাজি|অপকর্ম|অনধিকার প্রবেশ/)) return 'theft';
    if (has(/দণ্ডবিধি কী|শাস্তির প্রকার|তথ্যের ভুল|অপ্রকৃতিস্থ|সম্মতি|আত্মরক্ষা|অপরাধের চেষ্টা|বর্ধিত শাস্তি/)) return 'offence';
    return 'other';
  }
  if (group === 'crpc') {
    if (has(/জামিন/)) return 'bail';
    if (has(/তল্লাশি/)) return 'search';
    if (has(/জব্দ|ক্রোক|সম্পত্তির নিষ্পত্তি|উদ্ধার/)) return 'seizure';
    if (has(/তদন্ত|এজাহার|সুরতহাল|সাক্ষী পরীক্ষা|শনাক্তকরণ|অভিযোগপত্র|পুলিশ প্রতিবেদন|ঘটনাস্থল|বক্তব্যের ব্যবহার|ডাক্তারি পরীক্ষা|মামলার ধাপ/)) return 'investigation';
    if (has(/গ্রেপ্তার|গ্রেফতার|রিমান্ড|হাজত|পরোয়ানা|ওয়ারেন্ট|হাজির/)) return 'arrest';
    if (has(/ক্ষমতা|ছত্রভঙ্গ|বেআইনি সমাবেশ|মুচলেকা|জনউপদ্রব/)) return 'power';
    if (has(/আদালত|প্রসিকিউটর|চার্জ|আপিল|আপস|প্রত্যাহার|সমন|মুচলেকা|জনউপদ্রব|আমল|অভিযোগ|হাইকোর্ট/)) return 'court';
    return 'other';
  }
  if (group === 'evidence') {
    if (has(/স্বীকারোক্তি|দোষস্বীকার|স্বীকৃতি|মৃত্যুকালীন/)) return 'confession';
    if (has(/দালিলিক|ডিজিটাল|সরকারি দলিল|অনুমান/)) return 'document';
    if (has(/প্রমাণের দা|প্রমাণের ভার/)) return 'burden';
    if (has(/জেরা|সাক্ষী|ইস্টপেল|বিশেষজ্ঞ|চরিত্র/)) return 'witness';
    if (has(/সাক্ষ্য আইন কী|সংজ্ঞা|প্রাসঙ্গিক|মৌখিক|প্রমাণ করতে হয় না|সাক্ষ্য নেওয়া/)) return 'basics';
    return 'other';
  }
  if (group === 'police') return lesson.categoryId;
  if (group === 'special') {
    if (has(/মাদকদ্রব্য/)) return 'drugs';
    if (has(/মানব পাচার/)) return 'trafficking';
    if (has(/সাইবার|তথ্য ও যোগাযোগ প্রযুক্তি/)) return 'cyber';
    if (has(/সড়ক পরিবহন|মেট্রোরেল/)) return 'road';
    if (has(/অস্ত্র আইন|বিস্ফোরক/)) return 'arms';
    if (has(/নারী ও শিশু|যৌতুক|বাল্যবিবাহ|শিশু আইন|পারিবারিক সহিংসতা|পর্নোগ্রাফি|এসিড অপরাধ/)) return 'women-children';
    return 'other';
  }
  if (group === 'constitution') {
    if (has(/শিশু অধিকার/)) return 'child-rights';
    if (has(/মানবাধিকার/)) return 'rights';
    return 'constitution';
  }
  return ['definition', 'difference', 'real-problem', 'advice', 'law-index']
    .includes(lesson.categoryId) ? lesson.categoryId : 'law-index';
}
function lawLessonsForGroup(lessons, groupId, subId) {
  return (lessons || []).filter((l) => lawGroupForLesson(l) === groupId &&
    (!subId || lawSubtopicForLesson(l) === subId));
}
function lawGroupCounts(lessons) {
  const counts = {};
  LAW_GROUPS.forEach((g) => { counts[g.id] = 0; });
  (lessons || []).forEach((l) => { counts[lawGroupForLesson(l)]++; });
  counts.total = (lessons || []).length;
  return counts;
}
function lawSubtopicCounts(lessons, groupId) {
  const counts = {};
  lawLessonsForGroup(lessons, groupId).forEach((l) => {
    const s = lawSubtopicForLesson(l);
    counts[s] = (counts[s] || 0) + 1;
  });
  return counts;
}
function lawOneLine(lesson, lang) {
  const en = lang === 'en';
  const text = String((lesson && (en
    ? (lesson.simpleEn || lesson.mainEn || lesson.simpleBn || lesson.mainBn)
    : (lesson.simpleBn || lesson.mainBn))) || '')
    .replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const first = (text.match(/^[^।.!?]+[।.!?]?/) || [text])[0].trim() || text;
  return first.length > 110 ? first.slice(0, 107).trim() + '…' : first;
}
/* Deterministic day rotation (same lesson all day, changes daily). */
function lawDayNumber(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return 0;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
}
function lawTodayLesson(lessons, dateStr) {
  const pool = (lessons || []).filter((l) =>
    !['advice', 'law-index'].includes(l.categoryId) && l.reference);
  if (!pool.length) return null;
  return pool[Math.abs(lawDayNumber(dateStr)) % pool.length];
}
function lawSeededShuffle(arr, seed) {
  const out = (arr || []).slice();
  let s = (Number(seed) || 1) >>> 0 || 1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}
function lawDailyChallenge(mcqs, dateStr) {
  return lawSeededShuffle(mcqs || [], lawDayNumber(dateStr) * 7 + 11).slice(0, 5);
}
/* Section-identification questions built only from Sheet lessons:
   the correct option is the lesson's own reference. */
function lawSectionQuestions(lessons, seed, limit) {
  const pool = (lessons || []).filter((l) => l.titleBn && l.reference);
  const picked = lawSeededShuffle(pool, seed).slice(0, limit || 10);
  return picked.map((lesson, i) => {
    const sameGroup = pool.filter((l) => l.id !== lesson.id &&
      lawGroupForLesson(l) === lawGroupForLesson(lesson) &&
      l.reference !== lesson.reference);
    const others = lawSeededShuffle(
      sameGroup.length >= 3 ? sameGroup : pool.filter((l) => l.id !== lesson.id),
      (Number(seed) || 1) + i * 13).slice(0, 3);
    const options = lawSeededShuffle(
      [lesson.reference, ...others.map((l) => l.reference)],
      (Number(seed) || 1) + i * 29);
    return {
      id: 'sec-' + lesson.id,
      questionBn: '“' + lesson.titleBn.replace(/\s*—.*$/, '') + '” — কোন ধারা/রেফারেন্স?',
      options, answerIndex: options.indexOf(lesson.reference),
      explanationBn: lawOneLine(lesson), reference: lesson.reference
    };
  }).filter((q) => q.options.length >= 2 && q.answerIndex >= 0);
}
/* True/false statements built only from the MCQ bank itself. */
function lawTrueFalseQuestions(mcqs, seed, limit) {
  const pool = (mcqs || []).filter((m) => m.options && m.options.length >= 2);
  return lawSeededShuffle(pool, seed).slice(0, limit || 10).map((m, i) => {
    const truthful = i % 2 === 0;
    const shown = truthful ? m.options[m.answerIndex]
      : m.options[(m.answerIndex + 1) % m.options.length];
    return {
      id: 'tf-' + m.id,
      questionBn: m.questionBn + ' উত্তর: ' + shown + ' — এই উত্তরটি কি সঠিক?',
      options: ['সত্য (সঠিক)', 'মিথ্যা (ভুল)'],
      answerIndex: truthful ? 0 : 1,
      explanationBn: (m.explanationBn || '') +
        (m.explanationBn ? ' ' : '') + 'সঠিক উত্তর: ' + m.options[m.answerIndex],
      reference: m.reference || ''
    };
  });
}
function lawRelatedLessons(lesson, lessons, limit) {
  if (!lesson) return [];
  const group = lawGroupForLesson(lesson);
  const sub = lawSubtopicForLesson(lesson);
  const score = (l) => (lawSubtopicForLesson(l) === sub ? 2 : 0) +
    (l.tags || []).filter((t) => (lesson.tags || []).includes(t) &&
      !['possible', 'past'].includes(t)).length;
  return (lessons || [])
    .filter((l) => l.id !== lesson.id && lawGroupForLesson(l) === group)
    .map((l) => ({ l, s: score(l) }))
    .sort((a, b) => b.s - a.s || a.l.sort - b.l.sort)
    .slice(0, limit || 4).map((x) => x.l);
}
/* Penalty / police-action lines are only ever quoted from the
   lesson's own Sheet text; nothing is invented. Exam info comes
   from the Sheet tags. Missing pieces stay "যাচাই প্রয়োজন". */
function lawLessonBody(lesson, lang) {
  const l = lesson || {};
  const en = lang === 'en';
  const pick = (bn, enText) => en ? (enText || bn || '') : (bn || enText || '');
  return {
    simple: pick(l.simpleBn, l.simpleEn), main: pick(l.mainBn, l.mainEn),
    example: pick(l.exampleBn, l.exampleEn),
    remember: pick(l.rememberBn, l.rememberEn)
  };
}
function lawVerifiedBits(lesson, lang) {
  const l = lesson || {};
  const en = lang === 'en';
  const text = [l.mainBn, l.simpleBn].filter(Boolean).join(' ');
  const sentences = text.split('।').map((s) => s.trim()).filter(Boolean)
    .map((s) => s + '।');
  const pick = (re) => sentences.find((s) => re.test(s) && s.length <= 220) || '';
  const tags = l.tags || [];
  /* Sheet verified fields first (quoted from the lesson's own text
     when the Sheet was filled); regex over the lesson text is only
     a fallback for rows without them. Blank stays blank so the UI
     shows যাচাই প্রয়োজন + the official source link. */
  return {
    penalty: (en ? (l.penaltyEn || l.penaltyBn) : (l.penaltyBn || l.penaltyEn)) ||
      pick(/শাস্তি|কারাদণ্ড|জরিমানা|মৃত্যুদণ্ড|যাবজ্জীবন/),
    police: (en ? (l.policeEn || l.policeBn) : (l.policeBn || l.policeEn)) ||
      pick(/পুলিশ.{0,40}(করবে|করণীয়|দায়িত্ব|ক্ষমতা|পারবে|পারে)/),
    exam: tags.includes('past')
      ? 'বিগত পরীক্ষার ধরনের বিষয় (Sheet-এ past tag দেওয়া)।'
      : tags.includes('possible')
        ? 'সম্ভাব্য পরীক্ষার বিষয় (Sheet-এ possible tag দেওয়া)।' : ''
  };
}
/* ---- personal progress (this phone only) ---- */
function normalizeLawProgress(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const arr = (v, max) => Array.isArray(v)
    ? [...new Set(v.map(String).filter(Boolean))].slice(0, max || 500) : [];
  const studied = {};
  if (r.studied && typeof r.studied === 'object') {
    Object.keys(r.studied).slice(0, 1000).forEach((k) => {
      if (k) studied[k] = String(r.studied[k] || '');
    });
  }
  const cards = {};
  if (r.cards && typeof r.cards === 'object') {
    Object.keys(r.cards).slice(0, 1000).forEach((k) => {
      const c = r.cards[k] || {};
      cards[k] = { level: Math.min(5, Math.max(0, Number(c.level) || 0)),
        due: String(c.due || '') };
    });
  }
  const scores = Array.isArray(r.scores) ? r.scores.slice(-50)
    .filter((s) => s && Number.isFinite(Number(s.total)))
    .map((s) => ({ mode: String(s.mode || ''), correct: Number(s.correct) || 0,
      total: Number(s.total) || 0, at: String(s.at || '') })) : [];
  return { studied, recent: arr(r.recent, 30), days: arr(r.days, 400),
    bookmarks: arr(r.bookmarks, 500), scores, cards,
    searches: arr(r.searches, 12) };
}
/* Progress sync merge (server v11 law_progress_get/set): more
   progress wins — studied/bookmarks/days union, cards keep the
   higher level, scores/searches/recent keep the longer list.
   Nothing is ever dropped by merging. */
function mergeLawProgress(a, b) {
  const x = normalizeLawProgress(a); const y = normalizeLawProgress(b);
  const studied = Object.assign({}, x.studied);
  Object.keys(y.studied).forEach((k) => {
    if (!studied[k] || String(y.studied[k]) > String(studied[k])) {
      studied[k] = y.studied[k];
    }
  });
  const cards = Object.assign({}, x.cards);
  Object.keys(y.cards).forEach((k) => {
    if (!cards[k] || y.cards[k].level > cards[k].level) cards[k] = y.cards[k];
  });
  const longer = (u, v) => (v.length > u.length ? v : u);
  const recent = [...new Set([...x.recent, ...y.recent])].slice(0, 30);
  return normalizeLawProgress({
    studied, cards, recent,
    days: [...new Set([...x.days, ...y.days])].sort(),
    bookmarks: [...new Set([...x.bookmarks, ...y.bookmarks])],
    scores: longer(x.scores, y.scores),
    searches: longer(x.searches, y.searches)
  });
}
function lawProgressSyncPayload(progress, history, unknown, nowIso, android) {
  const payload = { v: 1, progress: normalizeLawProgress(progress),
    wrong: normalizeLawHistory(history).wrong,
    unknown: [...new Set((unknown || []).map(String).filter(Boolean))],
    updatedAt: String(nowIso || '') };
  /* Preserve the Android totals block untouched so quiz totals
     survive a web push (same server record, both clients). */
  if (android && typeof android === 'object' && !Array.isArray(android)) {
    payload.android = android;
  }
  return payload;
}
function lawProgressFromSync(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.progress && typeof raw.progress === 'object') {
    return { progress: normalizeLawProgress(raw.progress),
      wrong: normalizeLawHistory({ wrong: raw.wrong }).wrong,
      unknown: Array.isArray(raw.unknown)
        ? [...new Set(raw.unknown.map(String).filter(Boolean))] : [],
      updatedAt: String(raw.updatedAt || ''),
      android: raw.android && typeof raw.android === 'object' &&
        !Array.isArray(raw.android) ? raw.android : null };
  }
  /* A bare progress object (other client shape) still merges. */
  if (raw.studied || raw.bookmarks || raw.days) {
    return { progress: normalizeLawProgress(raw), wrong: [],
      unknown: [], updatedAt: '' };
  }
  return null;
}
function lawAddDay(progress, dateStr) {
  const p = normalizeLawProgress(progress);
  if (dateStr && !p.days.includes(dateStr)) p.days.push(dateStr);
  p.days.sort();
  return p;
}
function lawRecordView(progress, lessonId, dateStr) {
  let p = lawAddDay(progress, dateStr);
  if (!lessonId) return p;
  p.studied[lessonId] = dateStr || p.studied[lessonId] || '';
  p.recent = [lessonId, ...p.recent.filter((x) => x !== lessonId)].slice(0, 30);
  return p;
}
function lawStreak(progress, todayStr) {
  const days = new Set(normalizeLawProgress(progress).days);
  let cursor = lawDayNumber(todayStr);
  const fmt = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
  if (!days.has(fmt(cursor))) cursor -= 1; /* streak survives until today ends */
  let streak = 0;
  while (days.has(fmt(cursor))) { streak++; cursor -= 1; }
  return streak;
}
function lawToggleBookmark(progress, lessonId) {
  const p = normalizeLawProgress(progress);
  if (!lessonId) return p;
  p.bookmarks = p.bookmarks.includes(lessonId)
    ? p.bookmarks.filter((x) => x !== lessonId)
    : [lessonId, ...p.bookmarks];
  return p;
}
function lawRecordScore(progress, mode, correct, total, dateStr) {
  const p = lawAddDay(progress, dateStr);
  p.scores = [...p.scores, { mode: String(mode || ''),
    correct: Number(correct) || 0, total: Number(total) || 0,
    at: dateStr || '' }].slice(-50);
  return p;
}
const LAW_CARD_INTERVALS = [1, 3, 7, 14, 30, 60];
function lawRecordCard(progress, mcqId, known, dateStr) {
  const p = lawAddDay(progress, dateStr);
  if (!mcqId) return p;
  const cur = p.cards[mcqId] || { level: 0, due: '' };
  const level = known ? Math.min(5, cur.level + 1) : 0;
  const dueDay = lawDayNumber(dateStr) +
    (known ? LAW_CARD_INTERVALS[level] : 1);
  p.cards[mcqId] = { level,
    due: new Date(dueDay * 86400000).toISOString().slice(0, 10) };
  return p;
}
function lawRevisionDue(progress, todayStr) {
  const p = normalizeLawProgress(progress);
  return Object.keys(p.cards).filter((id) =>
    p.cards[id].due && p.cards[id].due <= String(todayStr || ''));
}
function lawRecordSearch(progress, query) {
  const p = normalizeLawProgress(progress);
  const q = String(query || '').trim();
  if (q.length < 2) return p;
  p.searches = [q, ...p.searches.filter((x) => x !== q)].slice(0, 12);
  return p;
}
function lawWeakTopics(history, mcqs) {
  const wrong = new Set((history && history.wrong) || []);
  const counts = {};
  (mcqs || []).forEach((m) => {
    if (wrong.has(m.id)) counts[m.categoryId] = (counts[m.categoryId] || 0) + 1;
  });
  return Object.keys(counts).map((id) => ({ id, count: counts[id] }))
    .sort((a, b) => b.count - a.count);
}
/* Smart search: local first; AI only for weak results or a
   natural-language question. */
function lawSearchNeedsAi(query, resultCount) {
  const q = String(query || '').trim();
  if (!q) return false;
  if ((resultCount || 0) < 3) return true;
  return q.length >= 12 && /কী|কেন|কীভাবে|কিভাবে|what|how|why|\?/i.test(q);
}
function lawSearchSuggestions(query, lessons, mcqs) {
  const q = normalizeSearchText(query || '');
  if (q.length < 2) return [];
  const out = [];
  (lessons || []).forEach((l) => {
    if (out.length < 6 && normalizeSearchText(l.titleBn).includes(q)) {
      out.push({ kind: 'lesson', id: l.id, label: l.titleBn });
    }
  });
  return out;
}
/* ---- AI Tutor grounding + local-first answering (web v68) ----
   HARD BOUNDARY: member/driver mobiles, BP and personal data are
   NEVER sent to Gemini/external AI. Person/number/emergency/
   phonebook questions are answered locally from data already on
   this phone (lawLocalAnswer). Only law-lesson text + app facts
   (counts/features/how-to, role-aware) leave the phone as context
   for ai_law_tutor, defensively phone/BP-stripped here and again
   on the server. */
const LAW_AI_CONTEXT_MAX = 6000;
function lawStripPersonal(text) {
  let s = String(text == null ? '' : text)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/(BP|বিপি|মোবাইল|mobile|phone|ফোন)\s*(নম্বর|নাম্বার|number|no\.?)?\s*[:：]?\s*[+০-৯0-9][০-৯0-9\s-]{4,}[০-৯0-9]/gi,
    '$1: [গোপন]');
  s = s.replace(/\+?880[\s-]?1[3-9][০-৯0-9\s-]{7,}[০-৯0-9]/g, '[নম্বর গোপন]');
  s = s.replace(/(^|[^\d০-৯])01[3-9][০-৯0-9\s-]{7,}[০-৯0-9]/g, '$1[নম্বর গোপন]');
  s = s.replace(/(^|[^\d০-৯])০১[৩-৯][০-৯0-9\s-]{7,}[০-৯0-9]/g, '$1[নম্বর গোপন]');
  s = s.replace(/[0-9]{9,}/g, '[নম্বর গোপন]');
  s = s.replace(/[০-৯]{9,}/g, '[নম্বর গোপন]');
  return s;
}
const LAW_AI_STOP = new Set(['কী', 'কি', 'কেন', 'কখন', 'কীভাবে', 'কিভাবে',
  'বুঝিয়ে', 'বুঝিয়ে', 'দিন', 'দাও', 'বলুন', 'বলো', 'এই', 'পাঠটি', 'পাঠ',
  'সহজ', 'বাংলায়', 'বাংলায়', 'মানে', 'সম্পর্কে', 'জানতে', 'চাই', 'হয়',
  'হয়', 'করা', 'করতে', 'যায়', 'যায়', 'আছে', 'the', 'what', 'how', 'why',
  'when', 'explain', 'please', 'this', 'lesson', 'section', 'ধারা']);
function lawAiTokens(query) {
  const raw = normalizeSearchText(normalizeDigits(String(query || '')))
    .split(/[\s,;|/\\()[\]{}:!?'"“”‘’।-]+/).filter(Boolean);
  const out = [];
  raw.forEach((t) => {
    if (LAW_AI_STOP.has(t) || t.length < 2) return;
    out.push(t);
    if (t === 'গ্রেপ্তার') out.push('গ্রেফতার');
    if (t === 'গ্রেফতার') out.push('গ্রেপ্তার');
    if (t === 'arrest') out.push('গ্রেফতার', 'গ্রেপ্তার');
    if (t === 'bail') out.push('জামিন');
    if (t === 'warrant') out.push('পরোয়ানা');
  });
  return [...new Set(out)];
}
/* Local retrieval over the loaded Sheet lessons: title/reference/
   category/tags/body token scoring. The Ask-AI lesson always ranks
   first so "এই পাঠটি বুঝিয়ে দিন" is grounded in that lesson. */
function lawRetrieveLessons(query, lessons, categories, lesson, limit) {
  const cap = limit == null ? 5 : limit;
  const tokens = lawAiTokens(query);
  const catTitle = {};
  (categories || []).forEach((c) => { catTitle[c.id] = c.titleBn || c.titleEn || ''; });
  const scored = (lessons || []).map((l, idx) => {
    let score = 0;
    const title = normalizeSearchText(l.titleBn + ' ' + (l.titleEn || ''));
    const ref = normalizeSearchText(normalizeDigits(l.reference || ''));
    const cat = normalizeSearchText(catTitle[l.categoryId] || l.categoryId || '');
    const tags = normalizeSearchText((l.tags || []).join(' '));
    const body = normalizeSearchText([l.simpleBn, l.mainBn,
      l.exampleBn, l.rememberBn, l.simpleEn, l.mainEn,
      l.penaltyBn, l.policeBn].join(' '));
    tokens.forEach((t) => {
      const nt = normalizeSearchText(t);
      if (title.includes(nt)) score += 6;
      if (ref.includes(nt)) score += /^\d+$/.test(nt) ? 8 : 4;
      if (cat.includes(nt)) score += 3;
      if (tags.includes(nt)) score += 3;
      if (body.includes(nt)) score += 1;
    });
    if (lesson && l.id === lesson.id) score += 1000;
    return { l, score, idx };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
  let out = scored.slice(0, cap).map((x) => x.l);
  if (lesson && !out.some((l) => l.id === lesson.id)) {
    out = [lesson, ...out].slice(0, cap);
  }
  return out;
}
function lawLessonContextText(lesson, categories) {
  if (!lesson) return '';
  const cat = (categories || []).find((c) => c.id === lesson.categoryId);
  const lines = [
    'পাঠ: ' + (lesson.titleBn || lesson.titleEn || ''),
    lesson.titleEn && lesson.titleBn ? 'Title: ' + lesson.titleEn : '',
    'বিভাগ: ' + ((cat && (cat.titleBn || cat.titleEn)) || lesson.categoryId || ''),
    lesson.reference ? 'রেফারেন্স: ' + lesson.reference : '',
    lesson.simpleBn ? 'সহজ মানে: ' + lesson.simpleBn : '',
    lesson.mainBn ? 'মূল কথা: ' + lesson.mainBn : '',
    lesson.exampleBn ? 'উদাহরণ: ' + lesson.exampleBn : '',
    lesson.rememberBn ? 'মনে রাখুন: ' + lesson.rememberBn : '',
    lesson.penaltyBn ? 'শাস্তি: ' + lesson.penaltyBn : '',
    lesson.policeBn ? 'পুলিশের করণীয়: ' + lesson.policeBn : '',
    lesson.mainEn ? 'Main (EN): ' + lesson.mainEn : '',
    (lesson.tags || []).length ? 'ট্যাগ: ' + lesson.tags.join(', ') : '',
    lesson.sourceLabel || lesson.sourceUrl
      ? 'সরকারি source: ' + [lesson.sourceLabel, lesson.sourceUrl].filter(Boolean).join(' ')
      : ''
  ].filter(Boolean);
  return lines.join('\n');
}
/* App knowledge base for the support tutor: computed counts (never
   hardcoded), features, how-to and common-problem fixes. Role-aware:
   owner/admin basics only for those roles; never passwords/keys. */
function lawAppFactsText(data, role, counts) {
  const lessons = (data && data.lessons) || [];
  const mcqs = (data && data.mcqs) || [];
  const groups = lawGroupCounts(lessons);
  const groupLine = LAW_GROUPS.map((g) =>
    g.titleBn + ' ' + (groups[g.id] || 0)).join(', ');
  const c = counts || {};
  const lines = [
    'অ্যাপ-তথ্য (DMP, পিওএম পূর্ব ডেমরা): Law শিখুন-এ মোট পাঠ ' +
      lessons.length + 'টি, এমসিকিউ ' + mcqs.length + 'টি। বিভাগ অনুযায়ী পাঠ: ' +
      groupLine + '।',
    (c.members || c.drivers || c.officers)
      ? 'অ্যাপে সদস্য ' + (c.members || 0) + ' জন, ড্রাইভার ' +
        (c.drivers || 0) + ' জন, সিনিয়র অফিসার ' + (c.officers || 0) +
        ' জন (সংখ্যা শুধু; কারো নম্বর AI-কে দেওয়া হয় না, ফোনেই খুঁজতে হয়)।'
      : '',
    'ফিচার: হোম সার্চ/ডায়ালার (নাম/কং/নম্বর দিয়ে সদস্য-ড্রাইভার খোঁজা), ' +
      'পুলিশ ফোনবুক, জরুরি নম্বর, সিনিয়র অফিসার, স্ট্যান্ডবাই লিস্ট, ' +
      'আবেদন (বকেয়া রেশন উত্তোলন, স্ত্রীর রেশন অন্তর্ভুক্তি, দাড়ি রাখার ' +
      'অনুমতি, গরহাজির/অতিবাস হতে হাজির, AI আবেদন), Law শিখুন (পাঠ, ' +
      'এমসিকিউ/মডেল টেস্ট, AI টিউটর), নোটিফিকেশন/আপডেট, প্রোফাইল ছবি।',
    'কীভাবে: লগইন নিজের সঠিক কং/মোবাইল নম্বর দিয়ে; তথ্য হালনাগাদে ' +
      'হোমে টেনে সিঙ্ক; আবেদন ট্যাবে ধরন বেছে তথ্য পূরণ করলে চিঠি তৈরি, ' +
      'PDF/JPG/প্রিন্ট হয়; স্ট্যান্ডবাই হোম থেকে নাম/কং বেছে বা লেখা ' +
      'পেস্ট করে তৈরি; ফোনবুকে বিভাগ ধরে বা সার্চে নম্বর পাওয়া যায়।',
    'সাধারণ সমস্যা: লগইন না হলে সঠিক নম্বর ও ইন্টারনেট দেখে আবার ' +
      'চেষ্টা, বারবার ভুল হলে কিছুক্ষণ অপেক্ষা; তথ্য পুরনো হলে সিঙ্ক; ' +
      'আপডেট বার্তা এলে আপডেট করুন; ছবি আপলোড না হলে ইন্টারনেট ও ' +
      'ছোট ছবি দিয়ে আবার; নোটিফিকেশন না এলে ফোনের Settings-এ ' +
      'অ্যাপের notification permission Allow; অফলাইনে আগের সিঙ্ক করা ' +
      'তথ্য ও Law পাঠ পড়া যায়; ব্যাক বাটনে এক ধাপ করে পেছনে যাওয়া যায়। ' +
      'সমাধান না হলে "ডেভেলপারকে জানান"/feedback দিয়ে জানাতে হবে।'
  ];
  if (role === 'OWNER') {
    lines.push('ভূমিকা OWNER: Owner Control-এ সদস্য যোগ/সম্পাদনা, ' +
      'নোটিশ/নিউজ, আবেদন ফর্ম ম্যানেজার, Admin নিয়োগ/বাদ, feedback ' +
      'দেখা যায় (সাধারণ ব্যবহার বোঝানো যাবে; গোপন তথ্য নয়)।');
  } else if (role === 'ADMIN') {
    lines.push('ভূমিকা ADMIN: সদস্য সম্পাদনা, feedback ও নোটিশের ' +
      'সাধারণ কাজ করা যায়; Admin নিয়োগ/বাদ, আবেদন ফর্ম ম্যানেজার, ' +
      'সবার কাছে বার্তা ও সিস্টেম সেটিংস Owner-only।');
  } else {
    lines.push('ভূমিকা MEMBER: Owner/Admin নিয়ন্ত্রণের বিস্তারিত ' +
      'বলা যাবে না।');
  }
  return lines.filter(Boolean).join('\n');
}
/* Grounded context: app facts first, then retrieved lessons (the
   Ask-AI lesson with its full Sheet fields first), capped and
   phone/BP-stripped. Returns the sources actually used. */
function lawBuildAiContext(query, data, lesson, role, counts) {
  const d = data || { categories: [], lessons: [], mcqs: [] };
  const retrieved = lawRetrieveLessons(query, d.lessons, d.categories, lesson, 5);
  let context = lawAppFactsText(d, role, counts);
  const sources = [];
  retrieved.forEach((l) => {
    const text = lawLessonContextText(l, d.categories);
    if (!text) return;
    const room = LAW_AI_CONTEXT_MAX - context.length - 2;
    if (room < 120) return;
    context += '\n\n' + text.slice(0, room);
    sources.push({ id: l.id, title: l.titleBn || l.titleEn || '',
      reference: l.reference || '' });
  });
  return { context: lawStripPersonal(context).slice(0, LAW_AI_CONTEXT_MAX),
    sources };
}
function lawQuestionLikely(query) {
  const q = String(query || '');
  return /আইন|ধারা|অনুচ্ছেদ|দণ্ডবিধি|ফৌজদার|CrPC|সাক্ষ্য|পিআরবি|\bPRB\b|গ্রেপ্তার|গ্রেফতার|পরোয়ানা|জামিন|শাস্তি|পাঠ|এমসিকিউ|law|section|arrest|bail|penal/i
    .test(q);
}
/* Fallback for an old server (bad_action on ai_law_tutor): embed a
   short instruction + excerpt in the ai_qa query. The old server
   caps ai_qa at 500 chars and may still refuse law until server
   v9 is redeployed — the UI says so honestly via the answer. */
function lawAiFallbackQuery(query, lesson, context, lang) {
  const en = normalizeLang(lang) === 'en';
  const head = (en
    ? 'You are the Law Tutor of a Bangladesh Police app. Answer the law/app question in simple English with act+section reference; never invent; if unsure write "যাচাই প্রয়োজন" (bdlaws). '
    : 'তুমি বাংলাদেশ পুলিশ অ্যাপের Law টিউটর। আইন/অ্যাপের প্রশ্নের উত্তর সহজ বাংলায় আইনের নাম ও ধারা রেফারেন্সসহ দাও; বানিয়ে বলবে না; নিশ্চিত না হলে "যাচাই প্রয়োজন" লিখবে (bdlaws)। ') +
    (lesson && lesson.titleBn
      ? 'পাঠ: ' + lesson.titleBn +
        (lesson.reference ? ' (' + lesson.reference + ')' : '') + '। '
      : '') +
    'প্রশ্ন: ' + String(query || '').trim() + ' ';
  const room = Math.max(0, 490 - head.length);
  return (head + String(context || '').slice(0, room)).slice(0, 490);
}
function lawAiPrompt(query, lesson, lang, context) {
  return lawAiFallbackQuery(query, lesson, context, lang);
}
/* Local-first answering: member/driver/officer/emergency/phonebook
   and app-count/feature questions are answered on-device from the
   loaded Sheet data. Returns {text, kind:'local'} or null when the
   question should go to the AI tutor (law/support/general). */
function lawLocalCleanQuery(query) {
  return normalizeDigits(String(query || ''))
    .replace(/কং\s*\//g, ' ')
    .replace(/(নম্বর|নাম্বার|মোবাইল|ফোন|যোগাযোগ|দাও|দিন|বলুন|বলো|কত|কী|কি|কার|কে|আছে|number|mobile|phone|contact|please)/gi, ' ')
    .replace(/[-–—]?এর(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function lawLocalAnswer(query, bundle, lang) {
  const q = String(query || '').trim();
  if (!q) return null;
  const b = bundle || {};
  const en = normalizeLang(lang) === 'en';
  const lessons = b.lessons || [];
  const mcqs = b.mcqs || [];
  /* App-data counts / feature list: computed locally, exact. */
  if (/(কয়টা|কতগুলো|কতটি|মোট|how many|count)/i.test(q) &&
      /(পাঠ|আইন|এমসিকিউ|সদস্য|ড্রাইভার|অফিসার|বিভাগ|lesson|member|driver|officer)/i.test(q)) {
    const groups = lawGroupCounts(lessons);
    const lines = [en ? 'From the app data on this phone:' : 'অ্যাপের তথ্য থেকে:'];
    if (/(পাঠ|আইন|বিভাগ|lesson)/i.test(q)) {
      lines.push((en ? 'Total law lessons: ' : 'Law শিখুন-এ মোট পাঠ: ') + lessons.length);
      LAW_GROUPS.forEach((g) => lines.push('• ' +
        (en ? g.titleEn : g.titleBn) + ': ' + (groups[g.id] || 0)));
    }
    if (/(এমসিকিউ|mcq)/i.test(q)) lines.push((en ? 'MCQs: ' : 'এমসিকিউ: ') + mcqs.length);
    if (/(সদস্য|member)/i.test(q)) lines.push((en ? 'Members: ' : 'সদস্য: ') + (b.members || []).length);
    if (/(ড্রাইভার|driver)/i.test(q)) lines.push((en ? 'Drivers: ' : 'ড্রাইভার: ') + (b.drivers || []).length);
    if (/(অফিসার|officer)/i.test(q)) lines.push((en ? 'Senior officers: ' : 'সিনিয়র অফিসার: ') + (b.officers || []).length);
    return { kind: 'local', text: lines.join('\n') };
  }
  if (/(কী কী আছে|কি কি আছে|ফিচার|কী করা যায়|what.*features)/i.test(q)) {
    return { kind: 'local', text: lawAppFactsText(
      { lessons, mcqs }, 'MEMBER',
      { members: (b.members || []).length, drivers: (b.drivers || []).length,
        officers: (b.officers || []).length }) };
  }
  const lawQ = lawQuestionLikely(q) &&
    !/(নম্বর|মোবাইল|ফোন|যোগাযোগ|number|mobile|phone)/i.test(q);
  if (lawQ) return null;
  const person = detectPersonInfoQuery(q);
  const parsed = parseLocalSearchIntent(q);
  const wantsNumber = /(নম্বর|নাম্বার|মোবাইল|ফোন|যোগাযোগ|number|mobile|phone|contact)/i.test(q);
  const wantsOfficer = /(সিনিয়র অফিসার|অফিসার|officer|designation|পদবী)/i.test(q);
  const wantsEmergency = parsed.emergency ||
    /(জরুরি|থানা|হাসপাতাল|কন্ট্রোল রুম|emergency|999)/i.test(q);
  const wantsDriver = parsed.driver || /ড্রাইভার|driver/i.test(q);
  const structured = Boolean(parsed.brush || parsed.blood ||
    parsed.company || parsed.rank);
  if (!person.person && !wantsNumber && !wantsOfficer &&
      !wantsEmergency && !wantsDriver && !structured) return null;
  const cleaned = lawLocalCleanQuery(q) || q;
  const lines = [];
  if (wantsOfficer) {
    const tokens = lawAiTokens(cleaned.replace(/অফিসার|সিনিয়র|officer/gi, ' '));
    (b.officers || []).filter((o) => {
      if (!tokens.length) return true;
      const hay = normalizeSearchText(o.name + ' ' + o.designationAndPosting);
      return tokens.some((t) => hay.includes(normalizeSearchText(t)));
    }).slice(0, 5).forEach((o) => lines.push('• ' + o.name +
      (o.designationAndPosting ? ' — ' + o.designationAndPosting : '') +
      (o.bcsBatch ? ' (' + o.bcsBatch + ')' : '')));
  }
  /* Try cleaned variants (কং/৯৪৫২-এর -> 9452, হাসানের -> হাসান) and
     merge, reusing the existing dialer search structures. */
  const variants = [...new Set([cleaned,
    cleaned.replace(/এর(?=\s|$)/g, '').trim(),
    digitsOnly(cleaned)].filter(Boolean))];
  const merged = [];
  const seenKey = new Set();
  variants.forEach((v) => {
    const found = searchDialerAll(
      { members: b.members || [], drivers: b.drivers || [],
        emergency: b.emergency || [] },
      b.phonebook || null, v, 8);
    (found.results || []).forEach((r) => {
      const key = r.kind + ':' + ((r.member && r.member.id) ||
        (r.driver && r.driver.id) || (r.emergency && r.emergency.id) ||
        (r.entry && (r.entry.titleBn + r.entry.phones.join(','))) || '');
      if (!seenKey.has(key)) { seenKey.add(key); merged.push(r); }
    });
  });
  merged.slice(0, 6).forEach((r) => {
    if (r.kind === 'member' && r.member) {
      const m = r.member;
      lines.push('• ' + m.fullName +
        (m.brush ? ' · কং/' + m.brush : '') +
        (m.comp ? ' · ' + m.comp : '') +
        ((m.phones || []).length ? ' · ' + m.phones.join(', ') : ''));
    } else if (r.kind === 'driver' && r.driver) {
      const d = r.driver;
      lines.push('• ' + d.name + (d.code ? ' · ' + d.code : '') +
        ' · ' + (en ? 'Driver' : 'ড্রাইভার') +
        ((d.phones || []).length ? ' · ' + d.phones.join(', ') : ''));
    } else if (r.kind === 'emergency' && r.emergency) {
      lines.push('• ' + r.emergency.title +
        (r.emergency.number ? ' · ' + r.emergency.number : ''));
    } else if (r.entry) {
      const e = r.entry;
      lines.push('• ' + (e.titleBn || e.titleEn || '') +
        ((e.phones || []).length ? ' · ' + e.phones.join(', ') : ''));
    }
  });
  const head = en
    ? 'Found in the app data on this phone (not sent to AI):'
    : 'অ্যাপের তথ্য থেকে পাওয়া গেছে (ফোনের ভেতরেই খোঁজা, AI-কে পাঠানো হয়নি):';
  if (!lines.length) {
    return { kind: 'local', text: (en
      ? 'Not found in the app data on this phone. Try the home search/dialer or phonebook with the name or কং number, and sync once if data looks old.'
      : 'এই ফোনের অ্যাপ-তথ্যে পাওয়া যায়নি। হোম সার্চ/ডায়ালার বা ফোনবুকে নাম বা কং নম্বর দিয়ে খুঁজুন; তথ্য পুরনো মনে হলে একবার সিঙ্ক করুন।') };
  }
  return { kind: 'local', text: head + '\n' + [...new Set(lines)].join('\n') };
}
function lawRouteParent(screen, opts) {
  const o = opts || {};
  if (screen === 'subtopic' && o.groupId) return '#/law/group/' + o.groupId;
  if (screen === 'lesson' && o.lesson) {
    return '#/law/group/' + lawGroupForLesson(o.lesson) + '/' +
      lawSubtopicForLesson(o.lesson);
  }
  if (screen === 'ai' && o.lessonId) {
    return '#/law/lesson/' + encodeURIComponent(o.lessonId);
  }
  if (screen === 'practice') return '#/law/exam';
  if (screen === 'category' && o.catId) {
    return ['mcq-study', 'mcq-exam', 'model-test', 'past-exam',
      'definition-exam', 'possible', 'question-bank', 'wrong',
      'unknown', 'advice'].includes(o.catId)
      ? '#/law/exam' : '#/law';
  }
  return '#/law';
}



if (typeof module !== 'undefined' && module.exports) {
  module.exports = { skeletonDecision, skeletonHtml, REDUCED_MOTION_KEY, HAPTIC_KEY, MOTION_MAX_ENTRANCE_ITEMS, MOTION_ENTRANCE_MS, MOTION_STAGGER_MS, MOTION_RAPID_WINDOW_MS, MOTION_PROFILE_CLOSE_MS, reducedMotionDecision, entranceDelayMs, hapticAllowed, createSearchEntranceGate, emptyStateDecision, emptyStateAction, emptyStateHintKey, emptyActionLabelKey, errorMessageKey, errorRetryable, classifyError, emptyStateHtml, SheetConfig, WEB_VERSION, LANG_KEY, THEME_KEY, normalizeLang, normalizeTheme, resolveTheme, fmtDigits, versionLabel, passesSyncFloor, evaluateWebUpdate, normalizeSearchText, cleanupLetterText, WELCOME_TEXT_EN, TEXTS_EN, UI_TEXTS, uiText, emergencyCategoryLabel, EMERGENCY_CATEGORY_EN, GALLERY_CATEGORY_SUB_EN, APPLICATION_SUBTITLES_EN, LOGIN_MAX_FAILURES, LOGIN_LOCK_MS, loginLockRemainingMs, recordLoginFailure, recordLoginSuccess, loginWaitMessage, normalizeDigits, toBnDigits, digitsOnly, cacheBust, parseActive, splitPhones, parseCSV, rowsToObjects, hasHeaders, mapMembers, mapDrivers, mapOfficers, mapControl, WELCOME_FALLBACK_TEXT, resolveWelcomeText, parseNewsItems, parseNewsList, serializeNewsList, newsItemText, addNewsItem, updateNewsItem, deleteNewsItem, NEWS_VALUE_MAX, parseHomeLoopItems, validateHomeLoopItems, buildWelcomeItems, nextWelcomeIndex, fnvHash, shouldSkipSync, OFFLINE_SYNC, offlineFreshness, offlineIsStale, offlineShowBanner, offlineReconnectDecision, createReconnectDebouncer, createInFlightDedupe, offlineShouldClearOwnerData, SAVED_UI_KEY, SAVED_UI_VIEWS, savedUiSessionRestorable, sanitizeSavedUiState, savedUiHashFor, navTabForView, galleryCategoryHash, parseGalleryCategoryHash, drillBackIsSafe, navHashKind, navInfoFromState, navHistoryAction, isIosLike, webUpdateLinkFor, parseOwnerHash, ownerHashFor, lawParentHash, memberMatchesDialer, searchMembers, memberSearchIndex, searchDialerAll, DIALER_SEARCH_CAP, extractBrushCodes, standbyCompanyLabel, standbyEntryBody,
    standbyPreviewEntryBody, standbyPreviewCopyText, formatStandbyText, generateStandbyList, normalizeStandbyList, autoStandbyTitle, formatStandbyListText, standbyWhatsAppLink, searchStandbyLists, canDeleteStandbyList, mergeStandbyLists, rankOrder, rankAccentPair, rankBadgeKind, insigniaSvg, policeAvatarHtml, filterMembersByRank, MIN_MEMBERS_FLOOR, MIN_OFFICERS_FLOOR, BN_NUMBER_WORDS, bnNumberWords, bnNum, DEFAULT_BORABOR, APPLICATIONS_FALLBACK, HAZIR_APP_ID, HAZIR_BORABOR, HAZIR_MEDIUM_LINE, APPLICATION_SUBTITLES, APPLICATION_SUBTITLES_EN, APPLICATION_TITLES_EN, APPLICATION_REQUIRED, APPLICATION_FIELDS, parseApplicationFields, parseApplicationRequired, enrichApplicationTemplate, templateFields, templateRequired, normalizeApplicationsCache, findApplicationRequiredMissing, BN_MONTH_NAMES, formatDateDMY, parseDateDMY, absenceDays, companyShortName, defaultApplicationFields, mapApplications, mergeApplicationTemplates, PLACEHOLDER_CATALOG, placeholdersInText, deriveApplicationFields, buildTemplateUpsertPayload, ownerFormList, TEMPLATE_KEYS, buildTemplateValues, substituteTemplate, splitParagraphs, buildLetterModel, companyDisplay, findMemberByBrush, applicationFileName, buildPdfFromJpeg, EMERGENCY_FALLBACK, EMERGENCY_CATEGORY_ORDER, mapEmergency, groupEmergency, searchEmergency, emergencyUnit, emergencyLabel, PHONEBOOK_SEARCH_CAP, PHONEBOOK_CSV_HEADERS, PHONEBOOK_LS_KEY, PHONEBOOK_CACHE_NAME, preparePhonebook, splitPhonebookPath, phonebookNodeKey, phonebookNodeEntries, resolvePhonebookTrail, searchPhonebook, phonebookPathEntries, splitPhonebookPhones, splitPhonebookEmails, mapPhonebookRows, parsePhonebookCsv, TEXTS_FALLBACK, mapTexts, resolveText, LOGINS_URL, LOGIN_ADMIN_NUMBERS, normalizeMobileInput, isValidBdMobile, brushKey, memberPhoneKeys, findLoginMember, isAdminNumber, sortLoginRows, ADMIN_LOGIN_PREVIEW, findMemberForLogin, COPY_INFO_UNIT, formatMemberCopyInfo, formatDriverCopyInfo, formatPhonebookCopyInfo, formatOfficerCopyInfo, formatEmergencyCopyInfo, OWNER_BRUSH, OWNER_PASSWORD_SHA256, SESSION_VERSION, isOwnerMember, hashEquals, sha256Hex, sha256HexSync, isOwnerClaimSession, isValidSession, isOwnerSession, ADMIN_PANELS, OWNER_EXTRA_PANELS, ADMIN_CONTROL_KEYS, ADMIN_PERMISSION_KEYS, ADMIN_PERMISSION_LABELS, defaultAdminPermissions, normalizeAdminPermissions, adminPermissionAllowed, adminPermissionsSummary, roleSetNeedsServerUpdate, parseRole, roleCan, panelAllowedForRole, controlKeyAllowedForRole, localRole, reconcileRole, actorFields, auditActionLabel, isHttpsUrl, httpsOrEmpty, SESSION_TOKEN_STORAGE_KEY, TOKEN_ACTIONS, sessionTokenUsable, parseSessionIssue, buildSessionIssueBody, withSessionToken, isSessionAuthRefusal, SESSION_MEMBER_TTL_MS, SESSION_PRIVILEGED_TTL_MS, SESSION_TOKEN_REFRESH_BEFORE_MS, sessionTtlMs, sessionEffectiveRole, sessionExpiryStatus, sessionUsable, sessionMustSignOut, sessionExpiresAtMs, sessionTokenNeedsRefresh, SESSION_RECONFIRM_OPS, sessionNeedsReconfirm, LOGOUT_CLEAR_KEYS, minimizeSession, APPLICANT_FIELDS, sanitizeApplicant, sanitizeAppEdits, parseBlockedBrushes, isBlockedBrush, toggleBlockedBrush, OWNER_ONLINE_WINDOW_MS, ownerStats, ownerDashboard, APPLICATION_RECORD_TITLE, isApplicationRecord, applicationRecords, applicationRecordBody, validateMemberForm, normalizeLocalMembers, mergeLocalMembers, mapNotifications, notificationsForMember, unreadNotificationCount, OWNER_WHATSAPP, ownerWhatsappLink,
    SEARCH_HISTORY_KEY, AI_INTENT_CACHE_KEY, AI_CHAT_KEY, RECENT_KEY, APPLICANT_KEY, APP_EDITS_KEY, aiConfig,
    romanizeBn, canonicalLatinToken, nameTokenScore, parseLocalSearchIntent,
    normalizeBloodValue, normalizeCompanyValue, companyMatches,
    normalizeRankValue, rankMatches, scoreMemberIntent, scoreDriverIntent,
    normalizeAiIntent, searchByAiIntent, mergeAiSuggestions, aiResultKey,
    shouldUseAiSearch, normalizeSearchHistory, addSearchHistory,
    searchHistorySuggestions, detectPersonInfoQuery, normalizeAiChat,
    addAiChatMessage, parseStandbyTextLocal, normalizeStandbyEntries,
    voiceLangFor, voiceTranscriptFromEvent, FAVOURITES_KEY, favouritesKey,
    normalizeFavourites, toggleFavourite, favouriteMembers,
    normalizeAiApplicationDraft, AI_APPLICATION_TEMPLATE,
    WEATHER_LAT, WEATHER_LON, WEATHER_ENABLED_KEY, WEATHER_DISMISS_KEY,
    WEATHER_NOTIF_ASKED_KEY,
    dhakaParts, dhakaWeekday, weatherConditionLabel, weatherKitKeys,
    parseOpenMeteo, formatWeatherMessage, weatherIconVariant, weatherIconHtml,
    PROFILE_PHOTOS_KEY, PROFILE_PHOTO_MAX_PX, PROFILE_PHOTO_TARGET_BYTES,
    normalizeProfilePhotos, profilePhotoUrl, memberAvatarHtml,
    profileInitials, batchCoreText, batchDisplayText, profileCardFields, smartCardSubtitle, batchChipText, smartBadgeText,
    photoCropSize, dataUrlBytes, validatePhotoFile,
    SHARE_WEB_URL, SHARE_APK_URL, buildSharePayload,
    PULL_REFRESH_THRESHOLD, pullRefreshDecision, nameSkeleton, whatsappNumber, headerCompactState, highlightMatch, MANUAL_QA, manualQaFor,
    matchStandbyEntries, analyzeStandbyInput, mergeStandbyPreview, textTokenHit,
    FEEDBACK_CATEGORIES, FEEDBACK_STATUSES, FEEDBACK_DESC_MIN, FEEDBACK_DESC_MAX,
    FEEDBACK_SCREENSHOT_MAX_BYTES, FEEDBACK_SCREENSHOT_MAX_PX,
    feedbackCategoryLabel, feedbackStatusLabel, isValidFeedbackReportId,
    newFeedbackReportId, feedbackCanTransition, feedbackNextStatuses,
    feedbackBase64Bytes, feedbackScaledSize, validateFeedbackDraft,
    feedbackCanSubmit,     buildFeedbackSubmitPayload,
    LAW_CACHE_KEY, LAW_HISTORY_KEY, LAW_UNKNOWN_KEY, LAW_FALLBACK_META,
    LAW_FALLBACK_CATEGORIES, mapLawCategories, mapLawLessons, mapLawMcq,
    lawLessonsFor, lawMcqFor, lawQuizLimit, lawShuffle, lawScore,
    normalizeLawHistory, recordLawResult, toggleLawUnknown, searchLaw,
    lawCategoryCount, LAW_GROUPS, LAW_PROGRESS_KEY, lawGroupById,
    lawIsConstitutionLesson, lawGroupForLesson, lawSubtopicForLesson,
    lawLessonsForGroup, lawGroupCounts, lawSubtopicCounts, lawOneLine,
    lawDayNumber, lawTodayLesson, lawSeededShuffle, lawDailyChallenge,
    lawSectionQuestions, lawTrueFalseQuestions, lawRelatedLessons,
    lawLessonBody, lawVerifiedBits, normalizeLawProgress,
    mergeLawProgress, lawProgressSyncPayload, lawProgressFromSync,
    lawRecordView, lawStreak,
    lawToggleBookmark, lawRecordScore, lawRecordCard, lawRevisionDue,
    lawRecordSearch, lawWeakTopics, lawSearchNeedsAi,
    lawSearchSuggestions, lawAiPrompt, lawRouteParent,
    LAW_AI_CONTEXT_MAX, lawStripPersonal, lawAiTokens,
    lawRetrieveLessons, lawLessonContextText, lawAppFactsText,
    lawBuildAiContext, lawQuestionLikely, lawAiFallbackQuery,
    lawLocalCleanQuery, lawLocalAnswer };
}

/* ---------------- Browser app ---------------- */
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const state = {
    data: { members: [], drivers: [], officers: [] },
    control: { data_version: 0, app_status: 'active', notice_text: '', min_version: 0, latest_version: 0, update_text: '', welcome_text: '', news_text: '', update_link: '', notifications_url: '', blocked_brushes: '', ai_enabled: '', ai_title: '', ai_title_en: '', ai_sub: '', ai_sub_en: '', updated_at: '' },
    hash: '', lastSyncAt: 0, source: 'fallback',
    view: 'home', memberShown: 60, memberQuery: '', memberFilter: 'ALL',
    driverQuery: '', officerQuery: '', dialerDigits: '', dialerQuery: '',
    standbyShift: 'day', standbyNumber: 1, standbyResults: null,
    standbySaved: { lists: [], selected: [], loaded: false, error: '' },
    syncing: false, lightboxIndex: 0,
    /* Skeleton (stage 4): false until cache/fallback/remote data
       first lands; lists show placeholders only before that and
       only while empty — cached content never flashes skeleton. */
    dataReady: false,
    abedon: { templates: null, inactiveIds: [], currentId: null, manualEdit: false, lastAutoBrush: '', fieldValues: {}, fontsReady: false },
    emergency: { list: null, openUnit: null },
    law: { data: null, screen: 'home', catId: null, lessonId: null,
      groupId: null, subId: null, practiceMode: null, practice: null,
      aiLessonId: null, aiChat: [], aiLoading: false, aiLastQuestion: '',
      pendingAiQuestion: null, progress: null, syncError: false, timer: null,
      query: '', quiz: null, revealed: {}, history: { wrong: [] }, unknown: [] },
    phonebook: { data: null, loading: false, refreshing: false, error: '', query: '', mainKey: null, trail: [], exact: false, source: '', stale: true, promise: null },
    gallery: { openCategory: null },
    notifications: { list: [], loaded: false, loading: false, error: '', open: false, recipient: null, toAll: false, knownIds: null },
    ownerLoginRows: null,
    /* Stage 11 RBAC: server-decided role (cached per brush until
       whoami confirms). Gates panels only; server re-checks acts. */
    role: 'MEMBER', admins: null, auditEntries: null,
    adminPermissions: defaultAdminPermissions(),
    ai: {
      member: { query: '', intent: null, results: [], note: '', loading: false, timer: null, localResults: [], failed: false },
      dialer: { query: '', intent: null, results: [], note: '', loading: false, timer: null, localResults: [], failed: false },
      qa: { open: false, loading: false, chat: [] },
      standby: { loading: false, preview: null }
    },
    favourites: { list: [], open: false, query: '' },
    welcomeUpdate: { control: false, sw: false, worker: null },
    voice: { recognition: null, kind: null },
    weather: { loaded: false, data: null },
    profilePhotos: { map: {}, loaded: false },
    photoUpload: { dataUrl: '', busy: false },
    refreshing: false,
    session: null
  };
  /* Stage 6 reconnect sync: debounce gate + last fire time. */
  const reconnectDebouncer = createReconnectDebouncer();
  /* Stage 7: shared in-flight dedupe for the unguarded loaders
     below (syncNow/syncNotifications already had busy flags). */
  const inFlight = createInFlightDedupe();
  let reconnectTimer = null;
  let lastReconnectSyncAt = 0;
  function readPref(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
  state.lang = normalizeLang(readPref(LANG_KEY)); /* Bengali default on first open; a stored choice wins */
  state.theme = normalizeTheme(readPref(THEME_KEY)); /* Light default on first open; a stored choice wins */
  /* Stage 10 motion settings: both off unless switched on. */
  state.reducedMotion = readPref(REDUCED_MOTION_KEY) === '1';
  state.haptic = readPref(HAPTIC_KEY) === '1';
  function L(key, vars) { return uiText(state.lang, key, vars); }
  /* Stage 5: bind an empty/error card's one action button to the
     existing flow the caller names (clear search / sync / retry /
     go home) — never a duplicate option. */
  function bindEmptyAction(root, handlers) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('[data-empty-action]').forEach((el) => {
      el.addEventListener('click', () => {
        const fn = handlers && handlers[el.getAttribute('data-empty-action')];
        if (fn) fn();
      });
    });
  }
  function emptyCard(kind, titleKey, opts) {
    return emptyStateHtml(Object.assign(
      { kind, title: L(titleKey), lang: state.lang }, opts || {}));
  }
  function D(v) { return fmtDigits(v, state.lang); }
  const systemDarkQuery = (typeof window !== 'undefined' && window.matchMedia)
    ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    const resolved = resolveTheme(state.theme, !!(systemDarkQuery && systemDarkQuery.matches));
    document.documentElement.setAttribute('data-theme', resolved);
    document.querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-theme-choice') === state.theme);
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-choice') === state.theme ? 'true' : 'false');
    });
    const mc = document.querySelector('meta[name="theme-color"]');
    if (mc) mc.setAttribute('content', resolved === 'light' ? '#F7F9FF' : '#151730');
  }
  function setTheme(th) {
    const next = normalizeTheme(th);
    const changed = next !== state.theme;
    state.theme = next;
    try { localStorage.setItem(THEME_KEY, state.theme); } catch (e) {}
    if (changed && !reducedMotion()) {
      document.documentElement.classList.add('theme-anim');
      setTimeout(() => document.documentElement.classList.remove('theme-anim'), 380);
    }
    applyTheme();
  }
  /* System choice follows the device live when it flips dark/light. */
  if (systemDarkQuery && systemDarkQuery.addEventListener) {
    systemDarkQuery.addEventListener('change', () => {
      if (state.theme === 'system') applyTheme();
    });
  }
  /* ----- stage 10 micro-animations -----
     Reduced motion = in-app toggle OR prefers-reduced-motion;
     the html.reduced-motion class drives the CSS kill-switch,
     this helper drives the JS animations. */
  const systemMotionQuery = (typeof window !== 'undefined' && window.matchMedia)
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reducedMotion() {
    return reducedMotionDecision(state.reducedMotion,
      !!(systemMotionQuery && systemMotionQuery.matches));
  }
  function applyMotion() {
    document.documentElement.classList.toggle(
      'reduced-motion', reducedMotion());
    document.querySelectorAll('[data-motion-choice]').forEach((b) => {
      const on = b.getAttribute('data-motion-choice') === 'on';
      b.classList.toggle('active', on === state.reducedMotion);
      b.setAttribute('aria-pressed',
        on === state.reducedMotion ? 'true' : 'false');
    });
    document.querySelectorAll('[data-haptic-choice]').forEach((b) => {
      const on = b.getAttribute('data-haptic-choice') === 'on';
      b.classList.toggle('active', on === state.haptic);
      b.setAttribute('aria-pressed',
        on === state.haptic ? 'true' : 'false');
    });
  }
  function setReducedMotion(on) {
    state.reducedMotion = Boolean(on);
    try {
      localStorage.setItem(REDUCED_MOTION_KEY,
        state.reducedMotion ? '1' : '0');
    } catch (e) {}
    applyMotion();
  }
  function setHaptic(on) {
    state.haptic = Boolean(on);
    try {
      localStorage.setItem(HAPTIC_KEY, state.haptic ? '1' : '0');
    } catch (e) {}
    applyMotion();
  }
  /* System reduced-motion flips live, like the theme does. */
  if (systemMotionQuery && systemMotionQuery.addEventListener) {
    systemMotionQuery.addEventListener('change', applyMotion);
  }
  /* Optional touch haptic (off by default): one light 8ms buzz
     on nav/button taps, never under reduced motion. Browsers
     without vibrate simply do nothing. */
  function touchHaptic() {
    if (!hapticAllowed(state.haptic, reducedMotion())) return;
    try {
      if (navigator.vibrate) navigator.vibrate(8);
    } catch (e) {}
  }
  /* Search-result entrance: first capped rows of one batch get a
     subtle fade/rise (CSS .search-in), staggered; the gate keeps
     rapid typing flicker-free. Transform/opacity only. */
  const searchEntranceGate = createSearchEntranceGate();
  function applySearchEntrance(container, key) {
    if (!container || !container.children) return;
    const reduced = reducedMotion();
    const now = Date.now();
    const kids = container.children;
    for (let i = 0; i < kids.length &&
         i < MOTION_MAX_ENTRANCE_ITEMS; i++) {
      if (searchEntranceGate.decide(key, now, reduced, i)) {
        kids[i].classList.add('search-in');
        kids[i].style.animationDelay =
          entranceDelayMs(i, reduced) + 'ms';
      }
    }
  }
  function subtitleFor(view) {
    if (view === 'owner' && state.role === 'ADMIN') return L('sub_admin');
    return L('sub_' + String(view || 'home').replace('-', '_'));
  }
  function applyLanguage() {
    document.documentElement.lang = state.lang;
    document.title = L('share_title');
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = L(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = L(el.getAttribute('data-i18n-ph')); });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', L(el.getAttribute('data-i18n-aria'))); });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.setAttribute('title', L(el.getAttribute('data-i18n-title'))); });
    document.querySelectorAll('[data-i18n-alt]').forEach((el) => { el.setAttribute('alt', L(el.getAttribute('data-i18n-alt'))); });
    document.querySelectorAll('[data-lang-choice]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-lang-choice') === state.lang);
      b.setAttribute('aria-pressed', b.getAttribute('data-lang-choice') === state.lang ? 'true' : 'false');
    });
    const netLabel = $('net-label');
    if (netLabel) netLabel.textContent = (typeof navigator === 'undefined' || navigator.onLine !== false) ? L('online') : L('offline');
    renderOfflineBanner();
    applyTexts();
    if (typeof renderManual === 'function') renderManual();
    renderFilters();
    renderAll();
    renderPhonebook();
    renderSessionArea();
    renderAiChrome();
    renderWeatherCard();
    renderAiQa();
    renderAiStandbyPreview();
    renderAiSuggestions('member');
    renderAiSuggestions('dialer');
    renderRecent();
    renderNotifications();
    renderNotifRecipientState();
    applyControl();
    renderInstallGuide();
    applyLawHomeTile();
    if (state.view === 'law') renderLaw();
    const sub = $('top-subtitle'); if (sub) sub.textContent = subtitleFor(state.view);
    if (state.abedon.currentId && $('abedon-fields') && $('abedon-fields').children.length) {
      state.abedon.fieldValues[state.abedon.currentId] = collectAbedonFields();
      buildAbedonForm();
    }
    refreshLoginLockUi();
  }
  function setLang(l) {
    state.lang = normalizeLang(l);
    try { localStorage.setItem(LANG_KEY, state.lang); } catch (e) {}
    applyLanguage();
  }
  /* Bottom pill nav tabs: five for everyone; the Owner tab is added
     (sixth, after আপডেট) only for the protected owner session, so the
     swipe pager, nav indicator and tab order all follow the session. */
  const BASE_PRIMARY_TABS = ['home', 'phonebook', 'dialer', 'gallery', 'manage'];
  let PRIMARY_TABS = BASE_PRIMARY_TABS.slice();
  function primaryTabs() {
    /* Stage 11: panel tab for OWNER (Owner) and ADMIN (Admin). */
    return state.role !== 'MEMBER'
      ? BASE_PRIMARY_TABS.concat('owner') : BASE_PRIMARY_TABS.slice();
  }
  function syncPrimaryTabs() {
    PRIMARY_TABS = primaryTabs();
    const nav = document.querySelector('.pill-nav');
    if (nav) {
      nav.style.setProperty('--nav-tab-count', String(PRIMARY_TABS.length));
      nav.classList.toggle('has-owner-tab', PRIMARY_TABS.includes('owner'));
    }
    return PRIMARY_TABS;
  }
  /* Primary tab the member last stood on; deep screens keep it
     highlighted (stage 9, Android parity). */
  let lastPrimaryView = 'home';
  function updateNavIndicator(view) {
    const tabs = syncPrimaryTabs();
    const idx = tabs.indexOf(
      navTabForView(view || state.view, tabs, lastPrimaryView));
    const indicator = $('nav-indicator');
    if (!indicator) return;
    indicator.style.width = 'calc((100% - 10px)/' + tabs.length + ')';
    if (idx >= 0) {
      indicator.classList.remove('hidden');
      indicator.style.transform = 'translateX(' + (idx * 100) + '%)';
    } else {
      indicator.classList.add('hidden');
    }
  }
  const VIEWS = ['home', 'phonebook', 'dialer', 'standby', 'search', 'drivers', 'officers', 'gallery', 'manage', 'owner', 'abedon', 'abedon-form', 'law'];
  function memberFilters() {
    return [
      { key: 'ALL', label: L('filter_all') }, { key: 'OFFICERS', label: L('filter_officers') }, { key: 'SI', label: L('filter_si') },
      { key: 'ASI', label: L('filter_asi') }, { key: 'NAYEK', label: L('filter_nayek') }, { key: 'CONSTABLE', label: L('filter_constable') }
    ];
  }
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
    },
    {
          "id": "dmp_5",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_5.jpg",
          "desc": "SWAT সদস্যের লক্ষ্যভেদ অনুশীলন",
          "ratio": "1.333",
          "headline": "SWAT প্রশিক্ষণ",
          "overlay": "লক্ষ্যভেদ অনুশীলনে ডিএমপি SWAT",
          "chips": [
                "SWAT",
                "প্রশিক্ষণ"
          ],
          "lead": "মাঠে লক্ষ্যবস্তুর দিকে অনুশীলন করছেন ডিএমপির SWAT দলের এক সদস্য।",
          "body": [
                "SWAT (স্পেশাল ওয়েপনস অ্যান্ড ট্যাকটিকস) ডিএমপির বিশেষায়িত দল। কঠিন ও ঝুঁকিপূর্ণ অভিযানের জন্য এই দলের সদস্যদের নিয়মিত প্রশিক্ষণ ও লক্ষ্যভেদ অনুশীলন করতে হয়।"
          ],
          "quote": "ছবি: Mashroof, Wikimedia Commons (CC BY-SA 3.0)"
    },
    {
          "id": "dmp_6",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_6.jpg",
          "desc": "মঙ্গল শোভাযাত্রায় SWAT সদস্যরা",
          "ratio": "1.309",
          "headline": "উৎসবে নিরাপত্তা",
          "overlay": "মঙ্গল শোভাযাত্রায় SWAT-এর সারি",
          "chips": [
                "SWAT",
                "নিরাপত্তা"
          ],
          "lead": "মঙ্গল শোভাযাত্রায় সারিবদ্ধভাবে দাঁড়িয়ে আছেন SWAT সদস্যরা।",
          "body": [
                "পহেলা বৈশাখের মঙ্গল শোভাযাত্রাসহ বড় জনসমাগমে নিরাপত্তা দিতে ডিএমপির বিশেষ দলও মোতায়েন থাকে।"
          ],
          "quote": "ছবি: Nahid Sultan, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "dmp_7",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_7.jpg",
          "desc": "ডিএমপির টহল পিকআপ",
          "ratio": "1.499",
          "headline": "টহল যান",
          "overlay": "সড়কে ডিএমপির পিকআপ",
          "chips": [
                "টহল যান"
          ],
          "lead": "ঢাকার সড়কে ডিএমপির একটি টহল পিকআপ ভ্যান।",
          "body": [
                "থানা ও টহল কাজে পিকআপ ভ্যান ডিএমপির বহুল ব্যবহৃত যান। ছবিটি ২০১৬ সালের দিকে তোলা।"
          ],
          "quote": "ছবি: Shadman Samee from Dhaka, Bangladesh, Wikimedia Commons (CC BY-SA 2.0)"
    },
    {
          "id": "dmp_8",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_8.jpg",
          "desc": "ডিএমপিকে PPE হস্তান্তর, ২০২০",
          "ratio": "1.778",
          "headline": "করোনাকালে সহায়তা",
          "overlay": "ডিপ্লোম্যাটিক সিকিউরিটি ডিভিশনে PPE হস্তান্তর",
          "chips": [
                "২০২০",
                "PPE"
          ],
          "lead": "২০২০ সালের আগস্টে ডিএমপির ডিপ্লোম্যাটিক সিকিউরিটি ডিভিশনকে PPE দেওয়া হচ্ছে।",
          "body": [
                "করোনা মহামারির সময় ২০২০ সালের ২৩ আগস্ট যুক্তরাষ্ট্র দূতাবাস ডিএমপির ডিপ্লোম্যাটিক সিকিউরিটি ডিভিশনকে মাস্ক, হ্যান্ড স্যানিটাইজার ও ফেস শিল্ডসহ সুরক্ষা সরঞ্জাম দেয়।"
          ],
          "quote": "ছবি: যুক্তরাষ্ট্র দূতাবাস, ঢাকা, Wikimedia Commons (Public domain)"
    },
    {
          "id": "dmp_9",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_9.jpg",
          "desc": "ডিএমপিকে ২০টি নতুন যান হস্তান্তর, ২০২৫",
          "ratio": "1.445",
          "headline": "নতুন যানবহর",
          "overlay": "২০২৫ সালে ডিএমপিকে ২০টি নতুন যান",
          "chips": [
                "২০২৫",
                "যানবহর"
          ],
          "lead": "স্বরাষ্ট্র উপদেষ্টা ডিএমপির কাছে নতুন যানের চাবি হস্তান্তর করছেন।",
          "body": [
                "২০২৫ সালের ৮ অক্টোবর ডিএমপি সদর দপ্তরে রাজস্ব খাতে কেনা ২০টি নতুন যান ডিএমপির কাছে হস্তান্তর করেন স্বরাষ্ট্র উপদেষ্টা লেফটেন্যান্ট জেনারেল মো. জাহাঙ্গীর আলম চৌধুরী (অব.)।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "dmp_10",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_10.jpg",
          "desc": "ঢাকেশ্বরী মন্দিরে দুর্গাপূজার নিরাপত্তা ব্রিফিং, ২০২৪",
          "ratio": "1.637",
          "headline": "পূজায় নিরাপত্তা",
          "overlay": "ঢাকেশ্বরী মন্দিরে নিরাপত্তা ব্রিফিং",
          "chips": [
                "২০২৪",
                "দুর্গাপূজা"
          ],
          "lead": "ঢাকেশ্বরী জাতীয় মন্দিরে দুর্গাপূজার নিরাপত্তা নিয়ে সংবাদ ব্রিফিং।",
          "body": [
                "২০২৪ সালের ৮ অক্টোবর শারদীয় দুর্গাপূজা উপলক্ষে ঢাকেশ্বরী জাতীয় মন্দিরে ডিএমপির নেওয়া নিরাপত্তা ব্যবস্থা নিয়ে ব্রিফিং করা হয়।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "dmp_11",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_11.jpg",
          "desc": "তেজগাঁও থানা পরিদর্শন, ২০২৬",
          "ratio": "1.572",
          "headline": "থানা পরিদর্শন",
          "overlay": "তেজগাঁও থানায় স্বরাষ্ট্রমন্ত্রী",
          "chips": [
                "২০২৬",
                "তেজগাঁও থানা"
          ],
          "lead": "তেজগাঁও থানা পরিদর্শনে এসে পুলিশ সদস্যদের সঙ্গে কথা বলছেন স্বরাষ্ট্রমন্ত্রী।",
          "body": [
                "২০২৬ সালের ২২ আগস্ট স্বরাষ্ট্রমন্ত্রী সালাহউদ্দিন আহমেদ ডিএমপির তেজগাঁও থানা আকস্মিক পরিদর্শন করেন।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "dmp_12",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_12.jpg",
          "desc": "হেলমেট-ঢালসহ ডিএমপি সদস্যদের সারি",
          "ratio": "1.333",
          "headline": "জনশৃঙ্খলা রক্ষা",
          "overlay": "ঢাল-হেলমেটে প্রস্তুত সদস্যরা",
          "chips": [
                "জনশৃঙ্খলা"
          ],
          "lead": "হেলমেট ও ঢাল হাতে সারিবদ্ধ ডিএমপি পুলিশ সদস্যরা।",
          "body": [
                "জনশৃঙ্খলা রক্ষার ডিউটিতে হেলমেট, ঢালসহ সুরক্ষা সরঞ্জাম নিয়ে প্রস্তুত থাকেন ডিএমপি সদস্যরা।"
          ],
          "quote": "ছবি: FahimHP, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "dmp_13",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_13.jpg",
          "desc": "ডিএমপি সদর দপ্তরে সংবাদ ব্রিফিং, ২০২৬",
          "ratio": "1.641",
          "headline": "সদর দপ্তরে ব্রিফিং",
          "overlay": "সাংবাদিকদের ব্রিফ করছেন স্বরাষ্ট্রমন্ত্রী",
          "chips": [
                "২০২৬",
                "সদর দপ্তর"
          ],
          "lead": "ডিএমপি সদর দপ্তরের সম্মেলন কক্ষে সংবাদ ব্রিফিং।",
          "body": [
                "২০২৬ সালের ৪ মার্চ ডিএমপি সদর দপ্তরে কর্মকর্তাদের সঙ্গে মতবিনিময় সভা শেষে সাংবাদিকদের ব্রিফ করেন স্বরাষ্ট্রমন্ত্রী সালাহউদ্দিন আহমেদ।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "dmp_14",
          "category": "DMP",
          "badge": "ঢাকা মেট্রোপলিটন পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_dmp_14.jpg",
          "desc": "SWAT প্রশিক্ষকদের সনদ প্রদান অনুষ্ঠান",
          "ratio": "1.818",
          "headline": "প্রশিক্ষকদের সমাপনী",
          "overlay": "SWAT প্রশিক্ষক কোর্সের সমাপনী অনুষ্ঠান",
          "chips": [
                "SWAT",
                "প্রশিক্ষণ"
          ],
          "lead": "SWAT প্রশিক্ষকদের প্রশিক্ষণ কোর্সের সমাপনীতে দলগত ছবি।",
          "body": [
                "স্থানীয় SWAT প্রশিক্ষকদের জন্য আয়োজিত ‘ট্রেন-দ্য-ট্রেইনার’ কোর্সের সমাপনী অনুষ্ঠানে অংশ নেন প্রশিক্ষণার্থীরা।"
          ],
          "quote": "ছবি: যুক্তরাষ্ট্র দূতাবাস, ঢাকা, Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_5",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_5.jpg",
          "desc": "পুলিশ হেডকোয়ার্টার্সে ডিআইজি হাবিবুর রহমান",
          "ratio": "1.500",
          "headline": "হেডকোয়ার্টার্সে ডিআইজি",
          "overlay": "সাংবাদিকদের সঙ্গে কথা বলছেন ডিআইজি",
          "chips": [
                "PHQ",
                "ঢাকা"
          ],
          "lead": "পুলিশ হেডকোয়ার্টার্সে ইউনিফর্মে ডিআইজি হাবিবুর রহমান।",
          "body": [
                "পুলিশ হেডকোয়ার্টার্স (PHQ) থেকে সারা দেশের পুলিশ ইউনিটের নীতি, প্রশাসন ও সমন্বয়ের কাজ পরিচালিত হয়। ছবিতে হেডকোয়ার্টার্সে সাংবাদিকদের সঙ্গে কথা বলছেন ডিআইজি হাবিবুর রহমান।"
          ],
          "quote": "ছবি: Ajairapara, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "phq_6",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_6.jpg",
          "desc": "জাতীয় স্মৃতিসৌধে আইজিপির শ্রদ্ধা, ২০২৫",
          "ratio": "1.495",
          "headline": "বিজয় দিবসে শ্রদ্ধা",
          "overlay": "সাভারে জাতীয় স্মৃতিসৌধে পুষ্পস্তবক",
          "chips": [
                "২০২৫",
                "আইজিপি"
          ],
          "lead": "সাভারে জাতীয় স্মৃতিসৌধে পুষ্পস্তবক অর্পণ করছেন আইজিপি বাহারুল আলম।",
          "body": [
                "মহান বিজয় দিবসে ২০২৫ সালের ১৬ ডিসেম্বর সাভারে জাতীয় স্মৃতিসৌধে শহীদদের প্রতি শ্রদ্ধা জানান পুলিশ মহাপরিদর্শক বাহারুল আলম।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_7",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_7.jpg",
          "desc": "পুলিশ সপ্তাহ উপলক্ষে আইজিপির সংবাদ সম্মেলন, ২০২৫",
          "ratio": "2.526",
          "headline": "পুলিশ সপ্তাহের ব্রিফিং",
          "overlay": "সংবাদ সম্মেলনে আইজিপি বাহারুল আলম",
          "chips": [
                "২০২৫",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "পুলিশ সপ্তাহ উপলক্ষে সংবাদ সম্মেলনে আইজিপি বাহারুল আলম।",
          "body": [
                "২০২৫ সালের ২৮ এপ্রিল ঢাকায় পুলিশ সপ্তাহ উপলক্ষে আয়োজিত সংবাদ সম্মেলনে বক্তব্য রাখেন পুলিশ মহাপরিদর্শক বাহারুল আলম।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_8",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_8.jpg",
          "desc": "কেন্দ্রীয় শহীদ মিনারে আইজিপির শ্রদ্ধা, ২০২১",
          "ratio": "1.252",
          "headline": "শহীদ দিবসে শ্রদ্ধা",
          "overlay": "কেন্দ্রীয় শহীদ মিনারে পুষ্পস্তবক",
          "chips": [
                "২০২১",
                "আইজিপি"
          ],
          "lead": "কেন্দ্রীয় শহীদ মিনারে শ্রদ্ধা জানাচ্ছেন তৎকালীন আইজিপি বেনজীর আহমেদ।",
          "body": [
                "মহান শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবসে ২০২১ সালের ২১ ফেব্রুয়ারি ঢাকার কেন্দ্রীয় শহীদ মিনারে পুষ্পস্তবক অর্পণ করেন তৎকালীন পুলিশ মহাপরিদর্শক বেনজীর আহমেদ।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_9",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_9.jpg",
          "desc": "পুলিশ সপ্তাহ ২০২৬-এর কল্যাণ সভা",
          "ratio": "1.527",
          "headline": "কল্যাণ সভা ২০২৬",
          "overlay": "প্রধানমন্ত্রীকে চিত্রকর্ম উপহার দিচ্ছেন আইজিপি",
          "chips": [
                "২০২৬",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "পুলিশ সপ্তাহের বিশেষ কল্যাণ সভায় প্রধানমন্ত্রীকে চিত্রকর্ম উপহার দিচ্ছেন আইজিপি।",
          "body": [
                "২০২৬ সালের ১০ মে পুলিশ সপ্তাহ উপলক্ষে আয়োজিত বিশেষ কল্যাণ সভায় প্রধানমন্ত্রী তারেক রহমানকে চিত্রকর্ম উপহার দেন পুলিশ মহাপরিদর্শক মো. আলী হোসেন ফকির।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_10",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_10.jpg",
          "desc": "পুলিশ সপ্তাহে প্রধানমন্ত্রীকে ফুলেল শুভেচ্ছা, ২০২৪",
          "ratio": "1.257",
          "headline": "ফুলেল শুভেচ্ছা",
          "overlay": "প্রধানমন্ত্রীকে ফুল দিয়ে শুভেচ্ছা জানাচ্ছেন আইজিপি",
          "chips": [
                "২০২৪",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "পুলিশ সপ্তাহ উপলক্ষে প্রধানমন্ত্রীকে ফুলেল শুভেচ্ছা জানাচ্ছেন তৎকালীন আইজিপি।",
          "body": [
                "২০২৪ সালের ২৯ ফেব্রুয়ারি পুলিশ সপ্তাহ উপলক্ষে প্রধানমন্ত্রী শেখ হাসিনাকে ফুল দিয়ে শুভেচ্ছা জানান তৎকালীন পুলিশ মহাপরিদর্শক চৌধুরী আবদুল্লাহ আল-মামুন।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_11",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_11.jpg",
          "desc": "আইজিপিকে র‌্যাংক ব্যাজ পরানো, ২০১৮",
          "ratio": "1.342",
          "headline": "র‌্যাংক ব্যাজ পরানো",
          "overlay": "গণভবনে আইজিপির র‌্যাংক ব্যাজ",
          "chips": [
                "২০১৮",
                "আইজিপি"
          ],
          "lead": "গণভবনে নবনিযুক্ত আইজিপিকে র‌্যাংক ব্যাজ পরিয়ে দেওয়া হচ্ছে।",
          "body": [
                "২০১৮ সালের ৩১ জানুয়ারি ঢাকার গণভবনে নবনিযুক্ত পুলিশ মহাপরিদর্শক ড. মোহাম্মদ জাবেদ পাটোয়ারীকে র‌্যাংক ব্যাজ পরিয়ে দেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_12",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_12.jpg",
          "desc": "পুলিশ সপ্তাহের কুচকাওয়াজ পরিদর্শন, ১৯৭৫",
          "ratio": "1.707",
          "headline": "ঐতিহাসিক কুচকাওয়াজ",
          "overlay": "১৯৭৫ সালে পুলিশ সপ্তাহের প্যারেড",
          "chips": [
                "১৯৭৫",
                "ইতিহাস"
          ],
          "lead": "১৯৭৫ সালে রাজারবাগে পুলিশ সপ্তাহের কুচকাওয়াজ পরিদর্শনের ঐতিহাসিক ছবি।",
          "body": [
                "১৯৭৫ সালের জুলাইয়ে রাজারবাগ পুলিশ লাইন্সে পুলিশ সপ্তাহ উদ্বোধনী কুচকাওয়াজ পরিদর্শন করেন বঙ্গবন্ধু শেখ মুজিবুর রহমান।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_13",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_13.jpg",
          "desc": "পুলিশ সদস্যদের পদক প্রদান, ২০১৬",
          "ratio": "1.270",
          "headline": "পদক প্রদান",
          "overlay": "পুলিশ সপ্তাহে কৃতী সদস্যদের পদক",
          "chips": [
                "২০১৬",
                "পদক"
          ],
          "lead": "পুলিশ সপ্তাহের বার্ষিক কুচকাওয়াজে পুলিশ সদস্যকে পদক পরিয়ে দেওয়া হচ্ছে।",
          "body": [
                "২০১৬ সালের ২৬ জানুয়ারি রাজারবাগ পুলিশ লাইন্সে পুলিশ সপ্তাহের বার্ষিক কুচকাওয়াজে কৃতী পুলিশ সদস্যদের পদক দেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "phq_14",
          "category": "PHQ",
          "badge": "পুলিশ হেডকোয়ার্টার্স",
          "tag": "ঢাকা",
          "src": "images/gallery_phq_14.jpg",
          "desc": "জাতিসংঘ পুলিশ প্রধানের সঙ্গে আইজিপির সাক্ষাৎ, ২০২২",
          "ratio": "1.356",
          "headline": "জাতিসংঘে সাক্ষাৎ",
          "overlay": "নিউইয়র্কে জাতিসংঘ পুলিশ প্রধানের সঙ্গে বৈঠক",
          "chips": [
                "২০২২",
                "জাতিসংঘ"
          ],
          "lead": "নিউইয়র্কে জাতিসংঘ সদর দপ্তরে পুলিশ প্রধানের সঙ্গে বৈঠকে তৎকালীন আইজিপি।",
          "body": [
                "২০২২ সালের ২ সেপ্টেম্বর নিউইয়র্কে জাতিসংঘ সদর দপ্তরে জাতিসংঘ পুলিশ প্রধান লুইস কারিলহোর সঙ্গে সাক্ষাৎ করেন তৎকালীন পুলিশ মহাপরিদর্শক ড. বেনজীর আহমেদ।",
                "জাতিসংঘ শান্তিরক্ষা মিশনে বাংলাদেশ পুলিশের সদস্য পাঠানোর সমন্বয় পুলিশ হেডকোয়ার্টার্স থেকে করা হয়।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "srb_5",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_5.jpg",
          "desc": "RAB ডগ স্কোয়াডের ভ্যান",
          "ratio": "1.499",
          "headline": "ডগ স্কোয়াডের যান",
          "overlay": "RAB আমলের ডগ স্কোয়াড ভ্যান",
          "chips": [
                "RAB আমল",
                "ডগ স্কোয়াড"
          ],
          "lead": "সড়কে RAB লেখা ডগ স্কোয়াডের সাদা ভ্যান।",
          "body": [
                "ছবিটি RAB (র‌্যাপিড অ্যাকশন ব্যাটালিয়ন) আমলের। প্রশিক্ষিত কুকুর ও তাদের হ্যান্ডলারদের বহনে ডগ স্কোয়াডের আলাদা যান ব্যবহার হতো। ২০২৬ সালে RAB বিলুপ্ত করে বাংলাদেশ পুলিশের অধীনে SRB গঠন করা হয়।"
          ],
          "quote": "ছবি: Shadman Samee from Dhaka, Bangladesh, Wikimedia Commons (CC BY-SA 2.0)"
    },
    {
          "id": "srb_6",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_6.jpg",
          "desc": "RAB সদর দপ্তরের পিকআপ",
          "ratio": "1.382",
          "headline": "সদর দপ্তরের যান",
          "overlay": "RAB-HQ লেখা পিকআপ",
          "chips": [
                "RAB আমল",
                "যান"
          ],
          "lead": "ঢাকার সড়কে RAB-HQ লেখা কালো পিকআপ।",
          "body": [
                "ছবিটি RAB আমলের, ২০১৬ সালের দিকে ঢাকা সেনানিবাস এলাকায় তোলা। ২০২৬ সালে RAB-এর সদস্য ও সম্পদ নতুন বাহিনী SRB-তে হস্তান্তরিত হয়।"
          ],
          "quote": "ছবি: Shadman Samee from Dhaka, Bangladesh, Wikimedia Commons (CC BY-SA 2.0)"
    },
    {
          "id": "srb_7",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_7.jpg",
          "desc": "RAB-১-এর টহল পিকআপ",
          "ratio": "1.500",
          "headline": "টহল পিকআপ",
          "overlay": "RAB-১ লেখা পিকআপে সদস্যরা",
          "chips": [
                "RAB আমল",
                "টহল"
          ],
          "lead": "সড়কে RAB-১ লেখা টহল পিকআপে সদস্যরা।",
          "body": [
                "ছবিটি RAB আমলের, ২০১৭ সালে বিমানবন্দর সড়কে তোলা। ব্যাটালিয়নভিত্তিক ইউনিটের মাধ্যমে সারা দেশে কাজ করত RAB; ২০২৬ সালে এর জায়গায় SRB গঠিত হয়।"
          ],
          "quote": "ছবি: Shadman Samee from Dhaka, Bangladesh, Wikimedia Commons (CC BY-SA 2.0)"
    },
    {
          "id": "srb_8",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_8.jpg",
          "desc": "RAB-এর বেল ৪০৭ হেলিকপ্টার",
          "ratio": "1.333",
          "headline": "হেলিকপ্টার",
          "overlay": "আকাশে বেল ৪০৭ হেলিকপ্টার",
          "chips": [
                "RAB আমল",
                "হেলিকপ্টার"
          ],
          "lead": "নীল আকাশে উড়ছে বাংলাদেশ পুলিশের বেল ৪০৭ হেলিকপ্টার।",
          "body": [
                "RAB আমলে ব্যবহৃত বেল ৪০৭জিএক্স হেলিকপ্টার। আকাশ থেকে নজরদারি ও দ্রুত সাড়া দেওয়ার কাজে হেলিকপ্টার ব্যবহার হতো।"
          ],
          "quote": "ছবি: Md Shaifuzzaman Ayon, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "srb_9",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_9.jpg",
          "desc": "RAB-৩ সদর দপ্তর ভবন",
          "ratio": "0.667",
          "headline": "RAB-৩ সদর দপ্তর",
          "overlay": "RAB আমলের ব্যাটালিয়ন সদর দপ্তর",
          "chips": [
                "RAB আমল",
                "সদর দপ্তর"
          ],
          "lead": "RAB-৩-এর সদর দপ্তর ভবনের সামনের দৃশ্য।",
          "body": [
                "ছবিটি RAB আমলের RAB-৩ ব্যাটালিয়ন সদর দপ্তরের। ২০২৬ সালে RAB বিলুপ্ত হয়ে বাংলাদেশ পুলিশের অধীনে SRB গঠিত হয়।"
          ],
          "quote": "ছবি: Wasiul Bahar, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "srb_10",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_10.jpg",
          "desc": "শহীদ মিনারে RAB-এর যান, ২০২৩",
          "ratio": "0.667",
          "headline": "একুশে ফেব্রুয়ারির ডিউটি",
          "overlay": "শহীদ মিনার এলাকায় RAB-এর যান",
          "chips": [
                "RAB আমল",
                "২০২৩"
          ],
          "lead": "২০২৩ সালের ২১ ফেব্রুয়ারি শহীদ মিনার এলাকায় RAB-এর যান।",
          "body": [
                "ছবিটি RAB আমলের। একুশে ফেব্রুয়ারিসহ জাতীয় দিবসে শহীদ মিনার এলাকায় নিরাপত্তা ডিউটিতে থাকত বিভিন্ন বাহিনী।"
          ],
          "quote": "ছবি: Wasiul Bahar, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "srb_11",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_11.jpg",
          "desc": "যানের পাশে RAB সদস্যরা",
          "ratio": "1.111",
          "headline": "সদস্যদের প্রস্তুতি",
          "overlay": "RAB-৩ যানের পাশে কালো পোশাকের সদস্যরা",
          "chips": [
                "RAB আমল"
          ],
          "lead": "RAB-৩ লেখা যানের পাশে দাঁড়িয়ে আছেন কালো পোশাকের সদস্যরা।",
          "body": [
                "ছবিটি RAB আমলের। কালো পোশাক ছিল RAB সদস্যদের পরিচিত পোশাক; ২০২৬ সালে বাহিনীটি SRB নামে পুনর্গঠিত হয়।"
          ],
          "quote": "ছবি: Nahid Sultan, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "srb_12",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_12.jpg",
          "desc": "সারিবদ্ধ RAB সদস্যরা",
          "ratio": "1.250",
          "headline": "সদস্যদের সারি",
          "overlay": "কালো পোশাকে সারিবদ্ধ সদস্যরা",
          "chips": [
                "RAB আমল"
          ],
          "lead": "খোলা জায়গায় সারিবদ্ধভাবে দাঁড়িয়ে আছেন RAB সদস্যরা।",
          "body": [
                "ছবিটি RAB আমলের। সংগঠিত অপরাধ, সন্ত্রাসবাদ ও মাদক পাচারের বিরুদ্ধে অভিযান ছিল RAB-এর প্রধান কাজ।"
          ],
          "quote": "ছবি: Nahid Sultan, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "srb_13",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_13.jpg",
          "desc": "RAB সদর দপ্তরে প্রতিষ্ঠাবার্ষিকীর দলগত ছবি, ২০২৫",
          "ratio": "2.126",
          "headline": "প্রতিষ্ঠাবার্ষিকী ২০২৫",
          "overlay": "RAB সদর দপ্তরে দলগত ছবি",
          "chips": [
                "RAB আমল",
                "২০২৫"
          ],
          "lead": "RAB সদর দপ্তরে প্রতিষ্ঠাবার্ষিকীর অনুষ্ঠানে সদস্যদের দলগত ছবি।",
          "body": [
                "২০২৫ সালের ২১ মে ঢাকায় RAB সদর দপ্তরে প্রতিষ্ঠাবার্ষিকীর অনুষ্ঠানে সদস্যদের সঙ্গে ছবি তোলেন স্বরাষ্ট্র উপদেষ্টা লেফটেন্যান্ট জেনারেল (অব.) মো. জাহাঙ্গীর আলম চৌধুরী। এটি RAB আমলের ছবি; ২০২৬ সালে বাহিনীটি SRB নামে পুনর্গঠিত হয়।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "srb_14",
          "category": "SRB",
          "badge": "স্পেশাল রেসপন্স ব্যাটালিয়ন",
          "tag": "ঢাকা",
          "src": "images/gallery_srb_14.jpg",
          "desc": "RAB-৯ সদর দপ্তর কমপ্লেক্স উদ্বোধন, ২০১৭",
          "ratio": "2.520",
          "headline": "RAB-৯ কমপ্লেক্স উদ্বোধন",
          "overlay": "২০১৭ সালে RAB-৯ সদর দপ্তর উদ্বোধন",
          "chips": [
                "RAB আমল",
                "২০১৭"
          ],
          "lead": "RAB-৯ ব্যাটালিয়নের সদর দপ্তর কমপ্লেক্স উদ্বোধন অনুষ্ঠান।",
          "body": [
                "২০১৭ সালের ২৬ এপ্রিল ঢাকায় RAB-৯ ব্যাটালিয়নের সদর দপ্তর কমপ্লেক্স উদ্বোধন করেন প্রধানমন্ত্রী শেখ হাসিনা। ছবিটি RAB আমলের।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_5",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_5.jpg",
          "desc": "রাতে আলোকসজ্জায় রাজারবাগ পুলিশ লাইন্স",
          "ratio": "1.328",
          "headline": "রাতের রাজারবাগ",
          "overlay": "আলোকসজ্জায় পুলিশ লাইন্সের ফটক",
          "chips": [
                "রাত",
                "ফটক"
          ],
          "lead": "রাতে রঙিন আলোয় সাজানো রাজারবাগ পুলিশ লাইন্সের ফটক।",
          "body": [
                "ঢাকার প্রাণকেন্দ্রে অবস্থিত রাজারবাগ পুলিশ লাইন্স রিজার্ভ ফোর্স, বিশেষ ডিউটি ও পুলিশ সপ্তাহের কুচকাওয়াজের প্রধান কেন্দ্র।"
          ],
          "quote": "ছবি: Wasiul Bahar, Wikimedia Commons (CC BY-SA 4.0)"
    },
    {
          "id": "rajarbag_6",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_6.jpg",
          "desc": "শহীদ পুলিশ স্মৃতিস্তম্ভে শ্রদ্ধা, ২০২৪",
          "ratio": "1.410",
          "headline": "শহীদদের প্রতি শ্রদ্ধা",
          "overlay": "স্মৃতিস্তম্ভে পুষ্পস্তবক অর্পণ",
          "chips": [
                "২০২৪",
                "স্মৃতিস্তম্ভ"
          ],
          "lead": "রাজারবাগের স্মৃতিস্তম্ভে বড় পুষ্পস্তবক নিয়ে দাঁড়িয়ে আছেন পুলিশ সদস্যরা।",
          "body": [
                "২০২৪ সালের ১৯ আগস্ট রাজারবাগ পুলিশ লাইন্সের স্মৃতিস্তম্ভে মুক্তিযুদ্ধে শহীদ পুলিশ সদস্যদের প্রতি শ্রদ্ধা জানান স্বরাষ্ট্র উপদেষ্টা লেফটেন্যান্ট জেনারেল মো. জাহাঙ্গীর আলম চৌধুরী (অব.)।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_7",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_7.jpg",
          "desc": "পুলিশ সপ্তাহ ২০২৬-এর বার্ষিক কুচকাওয়াজ",
          "ratio": "1.502",
          "headline": "কুচকাওয়াজ ২০২৬",
          "overlay": "রাজারবাগ মাঠে বার্ষিক প্যারেড পরিদর্শন",
          "chips": [
                "২০২৬",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "রাজারবাগ পুলিশ লাইন্স মাঠে পুলিশ সপ্তাহ ২০২৬-এর বার্ষিক কুচকাওয়াজ।",
          "body": [
                "২০২৬ সালের ১০ মে রাজারবাগ পুলিশ লাইন্স মাঠে পুলিশ সপ্তাহের বার্ষিক কুচকাওয়াজ পরিদর্শন করেন প্রধানমন্ত্রী তারেক রহমান।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_8",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_8.jpg",
          "desc": "বাংলাদেশ পুলিশ অডিটোরিয়ামে কল্যাণ সভা, ২০২৬",
          "ratio": "1.488",
          "headline": "পুলিশ অডিটোরিয়াম",
          "overlay": "কল্যাণ সভায় সম্মাননা স্মারক প্রদান",
          "chips": [
                "২০২৬",
                "অডিটোরিয়াম"
          ],
          "lead": "রাজারবাগে বাংলাদেশ পুলিশ অডিটোরিয়ামে বিশেষ কল্যাণ সভা।",
          "body": [
                "২০২৬ সালের ১০ মে রাজারবাগের বাংলাদেশ পুলিশ অডিটোরিয়ামে পুলিশ সপ্তাহের বিশেষ কল্যাণ সভায় প্রধানমন্ত্রী তারেক রহমানকে সম্মাননা স্মারক দেন আইজিপি মো. আলী হোসেন ফকির।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_9",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_9.jpg",
          "desc": "পুলিশ সপ্তাহ ২০২৪-এর উদ্বোধনী কুচকাওয়াজ",
          "ratio": "2.591",
          "headline": "কুচকাওয়াজ ২০২৪",
          "overlay": "পতাকাসহ কুচকাওয়াজের সারি",
          "chips": [
                "২০২৪",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "রাজারবাগে পুলিশ সপ্তাহ ২০২৪-এর উদ্বোধনী কুচকাওয়াজে পতাকাবাহী দল।",
          "body": [
                "২০২৪ সালের ২৭ ফেব্রুয়ারি রাজারবাগ পুলিশ লাইন্সে পুলিশ সপ্তাহ ২০২৪-এর উদ্বোধনী কুচকাওয়াজে সালাম গ্রহণ করেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_10",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_10.jpg",
          "desc": "পুলিশ সপ্তাহ ২০২০-এর কুচকাওয়াজ",
          "ratio": "2.494",
          "headline": "কুচকাওয়াজ ২০২০",
          "overlay": "রাজারবাগ মাঠে প্যারেডের সারি",
          "chips": [
                "২০২০",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "রাজারবাগ মাঠে পুলিশ সপ্তাহ ২০২০-এর কুচকাওয়াজ।",
          "body": [
                "২০২০ সালের ৫ জানুয়ারি রাজারবাগ পুলিশ লাইন্সে পুলিশ সপ্তাহ ২০২০-এর কুচকাওয়াজে সালাম গ্রহণ করেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_11",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_11.jpg",
          "desc": "পুলিশ সপ্তাহ ২০২৩-এর কুচকাওয়াজ পরিদর্শন",
          "ratio": "1.808",
          "headline": "কুচকাওয়াজ ২০২৩",
          "overlay": "খোলা যানে প্যারেড পরিদর্শন",
          "chips": [
                "২০২৩",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "রাজারবাগ মাঠে খোলা যানে পুলিশ সপ্তাহ ২০২৩-এর কুচকাওয়াজ পরিদর্শন।",
          "body": [
                "২০২৩ সালের ৩ জানুয়ারি রাজারবাগ পুলিশ লাইন্সে পুলিশ সপ্তাহ ২০২৩-এর উদ্বোধনী কুচকাওয়াজ পরিদর্শন করেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_12",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_12.jpg",
          "desc": "পুলিশ সপ্তাহ ২০১৯-এর বার্ষিক কুচকাওয়াজ",
          "ratio": "1.333",
          "headline": "কুচকাওয়াজ ২০১৯",
          "overlay": "বার্ষিক প্যারেড পরিদর্শন",
          "chips": [
                "২০১৯",
                "পুলিশ সপ্তাহ"
          ],
          "lead": "রাজারবাগ মাঠে পুলিশ সপ্তাহ ২০১৯-এর বার্ষিক কুচকাওয়াজ পরিদর্শন।",
          "body": [
                "২০১৯ সালের ৪ ফেব্রুয়ারি রাজারবাগ পুলিশ লাইন্স মাঠে পুলিশ সপ্তাহের বার্ষিক কুচকাওয়াজ পরিদর্শন করেন প্রধানমন্ত্রী শেখ হাসিনা।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_13",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_13.jpg",
          "desc": "‘রাজারবাগ-৭১’ ভাস্কর্য উদ্বোধন, ২০১৭",
          "ratio": "1.203",
          "headline": "রাজারবাগ-৭১ ভাস্কর্য",
          "overlay": "মুক্তিযুদ্ধের স্মরণে ভাস্কর্য",
          "chips": [
                "২০১৭",
                "মুক্তিযুদ্ধ"
          ],
          "lead": "রাজারবাগ পুলিশ লাইন্সে ‘রাজারবাগ-৭১’ ভাস্কর্য উদ্বোধন অনুষ্ঠান।",
          "body": [
                "২০১৭ সালের ২৩ জানুয়ারি রাজারবাগ পুলিশ লাইন্সে বঙ্গবন্ধু ও ১৯৭১ সালের বীর শহীদদের স্মরণে নির্মিত ‘রাজারবাগ-৭১’ ভাস্কর্য উদ্বোধন করেন প্রধানমন্ত্রী শেখ হাসিনা।",
                "১৯৭১ সালের ২৫ মার্চ কালরাতে রাজারবাগের বাঙালি পুলিশ সদস্যরাই দেশের প্রথম সশস্ত্র প্রতিরোধ গড়ে তুলেছিলেন।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "rajarbag_14",
          "category": "RAJARBAG",
          "badge": "রাজারবাগ পুলিশ লাইন্স",
          "tag": "ঢাকা",
          "src": "images/gallery_rajarbag_14.jpg",
          "desc": "রাজারবাগ পুলিশ হাসপাতালে টিকাদান, ২০২১",
          "ratio": "2.083",
          "headline": "পুলিশ হাসপাতালে টিকাদান",
          "overlay": "করোনা টিকার দ্বিতীয় ডোজ কর্মসূচি",
          "chips": [
                "২০২১",
                "হাসপাতাল"
          ],
          "lead": "রাজারবাগ পুলিশ হাসপাতালে করোনা টিকা নিতে আসা মানুষের সারি।",
          "body": [
                "২০২১ সালের ৭ সেপ্টেম্বর রাজারবাগ পুলিশ হাসপাতালে করোনা টিকার দ্বিতীয় ডোজের গণটিকাদান কর্মসূচি চলে। রাজারবাগেই রয়েছে কেন্দ্রীয় পুলিশ হাসপাতাল।"
          ],
          "quote": "ছবি: প্রেস ইনফরমেশন ডিপার্টমেন্ট (PID), Wikimedia Commons (Public domain)"
    },
    {
          "id": "apbn_5",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_apbn_5.jpg",
          "desc": "এপিবিএনের বাহু-প্রতীক",
          "ratio": "1.000",
          "headline": "এপিবিএনের প্রতীক",
          "overlay": "অপরাজেয়",
          "chips": [
                "এপিবিএনের প্রতীক"
          ],
          "lead": "ক্রস করা রাইফেল ও “অপরাজেয়” লেখাসহ আর্মড পুলিশ ব্যাটালিয়নের বাহু-প্রতীক।",
          "body": [
                "“অপরাজেয়” আর্মড পুলিশ ব্যাটালিয়নের (এপিবিএন) মূলমন্ত্র। ১৯৭৫ সালে যাত্রা শুরু করা এই বিশেষায়িত সশস্ত্র ইউনিট অভ্যন্তরীণ নিরাপত্তা ও গুরুত্বপূর্ণ স্থাপনা রক্ষায় কাজ করে।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "apbn_6",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_6.jpg",
          "desc": "টার্মিনালে কেনাইন দলের তল্লাশি",
          "ratio": "1.501",
          "headline": "কেনাইন (ডগ স্কোয়াড)",
          "overlay": "বিমানবন্দরে কুকুরসহ তল্লাশি",
          "chips": [
                "কেনাইন",
                "বিমানবন্দর"
          ],
          "lead": "হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের টার্মিনাল-২ আগমন এলাকায় প্রশিক্ষিত কুকুরসহ কেনাইন সদস্যরা।",
          "body": [
                "এয়ারপোর্ট (১৩) আর্মড পুলিশ ব্যাটালিয়ন ২০১৭ সাল থেকে কেনাইন ইউনিট (ডগ স্কোয়াড) পরিচালনা করছে। প্রশিক্ষিত কুকুর বিস্ফোরক, মাদক ও মুদ্রা শনাক্তে সহায়তা করে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_7",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_7.jpg",
          "desc": "কেনাইন কুকুরের প্রশিক্ষণ",
          "ratio": "1.501",
          "headline": "কেনাইন প্রশিক্ষণ",
          "overlay": "প্রশিক্ষণ মাঠে ডগ স্কোয়াড",
          "chips": [
                "কেনাইন প্রশিক্ষণ"
          ],
          "lead": "প্রশিক্ষণ মাঠে হ্যান্ডলারের নির্দেশে লাফ দিচ্ছে কেনাইন ইউনিটের কালো কুকুর।",
          "body": [
                "কেনাইন কুকুরদের নিয়মিত প্রশিক্ষণ দেওয়া হয়, যাতে তারা বিমানবন্দরে তল্লাশি ও নিরাপত্তা কাজে দক্ষভাবে অংশ নিতে পারে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_8",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_8.jpg",
          "desc": "ফায়ারিং রেঞ্জে অস্ত্র প্রশিক্ষণ",
          "ratio": "1.501",
          "headline": "ফায়ারিং প্রশিক্ষণ",
          "overlay": "লক্ষ্যভেদের অনুশীলন",
          "chips": [
                "ফায়ারিং প্রশিক্ষণ"
          ],
          "lead": "ফায়ারিং রেঞ্জে সারিবদ্ধভাবে অস্ত্র চালনার অনুশীলন করছেন এপিবিএন সদস্যরা।",
          "body": [
                "বিমানবন্দরের জরুরি পরিস্থিতি মোকাবিলায় বিশেষভাবে প্রশিক্ষিত ক্রাইসিস রেসপন্স টিমের (সিআরটি) সদস্যদের নিয়মিত অস্ত্র প্রশিক্ষণ দেওয়া হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_9",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_9.jpg",
          "desc": "নারী সিআরটি সদস্যদের কৌশলগত অবস্থান",
          "ratio": "1.499",
          "headline": "নারী সিআরটি",
          "overlay": "নারী সদস্যদের বিশেষ দল",
          "chips": [
                "নারী সিআরটি"
          ],
          "lead": "ঢাল ও অস্ত্রসহ কৌশলগত সারিতে দাঁড়িয়ে নারী সিআরটি সদস্যরা।",
          "body": [
                "এয়ারপোর্ট আর্মড পুলিশ ব্যাটালিয়নে নারী সদস্যদের নিয়ে গঠিত সিআরটি দল বিমানবন্দরের নিরাপত্তায় দায়িত্ব পালন করে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_10",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_10.jpg",
          "desc": "যানসহ সিআরটি দলের মোতায়েন",
          "ratio": "1.544",
          "headline": "সিআরটি মোতায়েন",
          "overlay": "দ্রুত সাড়া দেওয়ার প্রস্তুতি",
          "chips": [
                "সিআরটি"
          ],
          "lead": "পুলিশ যানের চারপাশে অবস্থান নিয়ে সিআরটি সদস্যদের মোতায়েন অনুশীলন।",
          "body": [
                "২০১৪ সালে গঠিত ক্রাইসিস রেসপন্স টিম (সিআরটি) বিমানবন্দরে যেকোনো জরুরি পরিস্থিতি মোকাবিলায় বিশেষভাবে প্রশিক্ষিত।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_11",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_11.jpg",
          "desc": "ঢালসহ সিআরটির কৌশলগত সারি",
          "ratio": "1.498",
          "headline": "কৌশলগত সারি",
          "overlay": "ঢালের আড়ালে অগ্রসর",
          "chips": [
                "সিআরটি প্রশিক্ষণ"
          ],
          "lead": "ঢালের আড়ালে সারিবদ্ধভাবে অগ্রসর হচ্ছেন সিআরটি সদস্যরা।",
          "body": [
                "সিআরটি সদস্যরা দলগত কৌশল ও সমন্বিত অভিযানের নিয়মিত প্রশিক্ষণ নেন।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_12",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_12.jpg",
          "desc": "টার্মিনাল-২ এর সামনে সশস্ত্র পাহারা",
          "ratio": "1.498",
          "headline": "টার্মিনাল পাহারা",
          "overlay": "বিমানবন্দরের প্রবেশপথে পাহারা",
          "chips": [
                "টার্মিনাল পাহারা"
          ],
          "lead": "হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের টার্মিনাল-২ এর সামনে সশস্ত্র অবস্থানে এয়ারপোর্ট আর্মড পুলিশ সদস্যরা।",
          "body": [
                "২০১০ সাল থেকে এয়ারপোর্ট আর্মড পুলিশ হযরত শাহজালাল আন্তর্জাতিক বিমানবন্দরের নিরাপত্তায় দায়িত্ব পালন করছে; ২০১৮ সাল থেকে এটি ১৩ আর্মড পুলিশ ব্যাটালিয়ন হিসেবে কাজ করছে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_13",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_13.jpg",
          "desc": "যাত্রীদের নিরাপত্তা তল্লাশি",
          "ratio": "1.498",
          "headline": "নিরাপত্তা তল্লাশি",
          "overlay": "যাত্রী যাচাইয়ে সতর্কতা",
          "chips": [
                "নিরাপত্তা তল্লাশি"
          ],
          "lead": "বিমানবন্দর এলাকায় যাত্রীদের কাগজপত্র ও নিরাপত্তা যাচাই করছেন সদস্যরা।",
          "body": [
                "চোরাচালান ও মাদক পাচার প্রতিরোধে বিমানবন্দরে নিয়মিত তল্লাশি ও যাচাই কার্যক্রম চালায় এয়ারপোর্ট আর্মড পুলিশ।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "apbn_14",
          "category": "APBn",
          "badge": "আর্মড পুলিশ ব্যাটালিয়ন",
          "tag": "বিমানবন্দর, ঢাকা",
          "src": "images/gallery_apbn_14.jpg",
          "desc": "মেটাল ডিটেক্টর দিয়ে এলাকা তল্লাশি",
          "ratio": "1.499",
          "headline": "এলাকা তল্লাশি",
          "overlay": "মেটাল ডিটেক্টরে সুইপ",
          "chips": [
                "এলাকা তল্লাশি"
          ],
          "lead": "বিমানবন্দর এলাকার ঘাসে মেটাল ডিটেক্টর দিয়ে তল্লাশি চালাচ্ছেন সদস্যরা।",
          "body": [
                "গুরুত্বপূর্ণ এলাকায় বিস্ফোরক বা সন্দেহজনক বস্তু শনাক্তে মেটাল ডিটেক্টর দিয়ে নিয়মিত সুইপ করা হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_5",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_5.jpg",
          "desc": "নদীতে নৌ পুলিশের টহল নৌকার বহর",
          "ratio": "1.499",
          "headline": "নৌপথে টহল",
          "overlay": "নদীপথে নিরাপত্তা ডিউটি",
          "chips": [
                "নৌপথে টহল"
          ],
          "lead": "প্রশস্ত নদীতে সারিবদ্ধভাবে চলছে নৌ পুলিশের টহল নৌকার বহর।",
          "body": [
                "নৌ পুলিশ দেশের অভ্যন্তরীণ নদীপথে টহল দিয়ে যাত্রী, পণ্য ও নৌযানের নিরাপত্তা নিশ্চিত করে। সারা দেশে ১১টি অঞ্চলের অধীনে শতাধিক ফাঁড়ি থেকে এই কার্যক্রম চলে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_6",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "সদরঘাট, ঢাকা",
          "src": "images/gallery_river_6.jpg",
          "desc": "ঈদে সদরঘাট লঞ্চঘাট পরিদর্শন",
          "ratio": "1.501",
          "headline": "ঈদে লঞ্চঘাট পরিদর্শন",
          "overlay": "যাত্রীদের নিরাপদ ঈদযাত্রা",
          "chips": [
                "সদরঘাট",
                "ঈদ"
          ],
          "lead": "ঈদ উপলক্ষ্যে সদরঘাট লঞ্চঘাট পরিদর্শন করছেন কর্মকর্তারা।",
          "body": [
                "ঈদের সময় নৌপথে যাত্রীচাপ বেড়ে যায়। নিরাপদ যাত্রা নিশ্চিত করতে লঞ্চঘাট ও টার্মিনালে বিশেষ দায়িত্ব পালন করে নৌ পুলিশ।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_7",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_7.jpg",
          "desc": "বাংলাদেশ পুলিশ পদক গ্রহণ",
          "ratio": "1.192",
          "headline": "পুলিশ পদক",
          "overlay": "কৃতিত্বের স্বীকৃতি",
          "chips": [
                "বাংলাদেশ পুলিশ পদক"
          ],
          "lead": "স্বরাষ্ট্রমন্ত্রীর কাছ থেকে বাংলাদেশ পুলিশ পদক (বিপিএম-সেবা) গ্রহণ করছেন নৌ পুলিশের অতিরিক্ত আইজিপি।",
          "body": [
                "কর্মক্ষেত্রে কৃতিত্বপূর্ণ অবদানের স্বীকৃতি হিসেবে পুলিশ সদস্যদের বাংলাদেশ পুলিশ পদক দেওয়া হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_8",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_8.jpg",
          "desc": "নৌ পুলিশ সদর দপ্তরে সভা",
          "ratio": "1.501",
          "headline": "সদর দপ্তরের সভা",
          "overlay": "কার্যক্রম পর্যালোচনা",
          "chips": [
                "সভা"
          ],
          "lead": "নৌ পুলিশ সদর দপ্তরের সম্মেলন কক্ষে কর্মকর্তাদের সভা।",
          "body": [
                "নৌ পুলিশের সদর দপ্তর ঢাকায়। এখান থেকে সারা দেশের অঞ্চল ও ফাঁড়িগুলোর কার্যক্রম সমন্বয় করা হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_9",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_9.jpg",
          "desc": "মেধাবৃত্তির ক্রেস্ট প্রদান",
          "ratio": "1.501",
          "headline": "মেধাবৃত্তি প্রদান",
          "overlay": "সদস্যদের সন্তানদের সম্মাননা",
          "chips": [
                "মেধাবৃত্তি"
          ],
          "lead": "নৌ পুলিশ সদস্যদের মেধাবী সন্তানদের বাংলাদেশ পুলিশের মেধাবৃত্তির ক্রেস্ট তুলে দিচ্ছেন অতিরিক্ত আইজিপি।",
          "body": [
                "পুলিশ সদস্যদের মেধাবী সন্তানদের উৎসাহ দিতে বাংলাদেশ পুলিশের পক্ষ থেকে মেধাবৃত্তি দেওয়া হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_10",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_10.jpg",
          "desc": "বদলিজনিত বিদায় সংবর্ধনা",
          "ratio": "1.499",
          "headline": "বিদায় সংবর্ধনা",
          "overlay": "সহকর্মীকে বিদায় জানানো",
          "chips": [
                "বিদায় সংবর্ধনা"
          ],
          "lead": "বদলি হওয়া সহকারী পুলিশ সুপারকে বিদায় সংবর্ধনা দিচ্ছেন নৌ পুলিশের কর্মকর্তারা।",
          "body": [
                "বদলিজনিত কারণে বিদায়ী কর্মকর্তাকে সংবর্ধনা দেওয়া পুলিশ বাহিনীর একটি পরিচিত রীতি।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "river_11",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_11.jpg",
          "desc": "সদর দপ্তরে মতবিনিময় সভা",
          "ratio": "2.093",
          "headline": "মতবিনিময় সভা",
          "overlay": "স্বরাষ্ট্র উপদেষ্টার সফর",
          "chips": [
                "মতবিনিময়"
          ],
          "lead": "নৌ পুলিশ সদর দপ্তরে কর্মকর্তাদের সঙ্গে মতবিনিময় করছেন স্বরাষ্ট্র উপদেষ্টা।",
          "body": [
                "২০২৫ সালের ৫ ফেব্রুয়ারি স্বরাষ্ট্র উপদেষ্টা লেফটেন্যান্ট জেনারেল (অব.) মো. জাহাঙ্গীর আলম চৌধুরী নৌ পুলিশ সদর দপ্তরে কর্মকর্তাদের সঙ্গে মতবিনিময় করেন।"
          ],
          "quote": "ছবি: Press Information Department, Wikimedia Commons (Public domain)"
    },
    {
          "id": "river_12",
          "category": "River Police",
          "badge": "নৌ পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_river_12.jpg",
          "desc": "সাংবাদিকদের ব্রিফিং",
          "ratio": "1.556",
          "headline": "সংবাদ ব্রিফিং",
          "overlay": "গণমাধ্যমকে তথ্য জানানো",
          "chips": [
                "সংবাদ ব্রিফিং"
          ],
          "lead": "নৌ পুলিশ সদর দপ্তরে সাংবাদিকদের ব্রিফ করছেন স্বরাষ্ট্র উপদেষ্টা, পাশে নৌ পুলিশ কর্মকর্তারা।",
          "body": [
                "নৌপথের নিরাপত্তা ও নৌ পুলিশের কার্যক্রম সম্পর্কে গণমাধ্যমকে জানাতে সংবাদ ব্রিফিং করা হয়।"
          ],
          "quote": "ছবি: Press Information Department, Wikimedia Commons (Public domain)"
    },
    {
          "id": "tourist_5",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_5.jpg",
          "desc": "সৈকত পরিচ্ছন্নতা কর্মসূচি",
          "ratio": "1.495",
          "headline": "বীচ ক্লিন-আপ",
          "overlay": "পরিচ্ছন্ন সৈকত, নিরাপদ পর্যটন",
          "chips": [
                "কক্সবাজার",
                "পরিচ্ছন্নতা"
          ],
          "lead": "কক্সবাজার সৈকতে পরিচ্ছন্নতা কর্মসূচিতে অংশ নিচ্ছেন ট্যুরিস্ট পুলিশ সদস্য ও অংশগ্রহণকারীরা।",
          "body": [
                "সৈকত পরিচ্ছন্ন রাখতে বিভিন্ন সংগঠনের উদ্যোগে আয়োজিত কর্মসূচিতে ট্যুরিস্ট পুলিশ অংশ নেয় ও পর্যটকদের সচেতন করে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_6",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "সেন্টমার্টিন",
          "src": "images/gallery_tourist_6.jpg",
          "desc": "জাহাজে যাত্রীদের ওঠানামায় সহায়তা",
          "ratio": "1.329",
          "headline": "সেন্টমার্টিনে দায়িত্ব",
          "overlay": "দ্বীপে পর্যটকদের নিরাপত্তা",
          "chips": [
                "সেন্টমার্টিন"
          ],
          "lead": "সেন্টমার্টিনে জাহাজ থেকে যাত্রীদের ওঠানামার সময় দায়িত্ব পালন করছেন ট্যুরিস্ট পুলিশ সদস্য।",
          "body": [
                "প্রবালদ্বীপ সেন্টমার্টিনে পর্যটকদের নিরাপত্তা ও শৃঙ্খলায় ট্যুরিস্ট পুলিশ দায়িত্ব পালন করে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_7",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_7.jpg",
          "desc": "সৈকতে ট্যুরিস্ট পুলিশের ওয়াচ টাওয়ার",
          "ratio": "1.135",
          "headline": "ওয়াচ টাওয়ার",
          "overlay": "উঁচু থেকে সৈকত পর্যবেক্ষণ",
          "chips": [
                "ওয়াচ টাওয়ার"
          ],
          "lead": "কক্সবাজার সৈকতে ট্যুরিস্ট পুলিশের ওয়াচ টাওয়ার থেকে চারপাশ পর্যবেক্ষণ করছেন সদস্য।",
          "body": [
                "ওয়াচ টাওয়ার থেকে সৈকতের বড় এলাকা পর্যবেক্ষণ করা যায়, ফলে বিপদে পড়া পর্যটককে দ্রুত শনাক্ত করা সহজ হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_8",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_8.jpg",
          "desc": "লাইফগার্ড চেয়ার থেকে পর্যবেক্ষণ",
          "ratio": "1.499",
          "headline": "সৈকত পর্যবেক্ষণ",
          "overlay": "সাঁতারুদের দিকে নজর",
          "chips": [
                "কক্সবাজার"
          ],
          "lead": "উঁচু চেয়ারে বসে লাইফগার্ডের সঙ্গে সৈকত পর্যবেক্ষণ করছেন ট্যুরিস্ট পুলিশ সদস্য।",
          "body": [
                "সৈকতে গোসল করতে নামা পর্যটকদের নিরাপত্তায় ট্যুরিস্ট পুলিশ ও লাইফগার্ড একসঙ্গে কাজ করে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_9",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_9.jpg",
          "desc": "পর্যটকদের দিকনির্দেশনা দিচ্ছেন সদস্যরা",
          "ratio": "0.666",
          "headline": "দিকনির্দেশনা",
          "overlay": "পর্যটকদের পথ দেখানো",
          "chips": [
                "কক্সবাজার"
          ],
          "lead": "সৈকতে পর্যটকদের দিকনির্দেশনা দিচ্ছেন ট্যুরিস্ট পুলিশের দুই সদস্য।",
          "body": [
                "নিরাপত্তার পাশাপাশি পর্যটকদের তথ্য ও দিকনির্দেশনা দেওয়াও ট্যুরিস্ট পুলিশের কাজ।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_10",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_10.jpg",
          "desc": "সৈকতের ডিউটি পোস্টে সদস্যরা",
          "ratio": "1.333",
          "headline": "ডিউটি পোস্ট",
          "overlay": "সৈকতে স্থায়ী উপস্থিতি",
          "chips": [
                "ডিউটি পোস্ট"
          ],
          "lead": "কক্সবাজার সৈকতের ডিউটি পোস্টের সামনে ট্যুরিস্ট পুলিশের দুই সদস্য।",
          "body": [
                "পর্যটন এলাকায় স্থায়ী ডিউটি পোস্ট থেকে পর্যটকরা সহজে সহায়তা পেতে পারেন।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_11",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "কক্সবাজার",
          "src": "images/gallery_tourist_11.jpg",
          "desc": "পর্যটকদের সঙ্গে কথা বলছেন সদস্য",
          "ratio": "1.333",
          "headline": "পর্যটকদের সঙ্গে আলাপ",
          "overlay": "বন্ধুসুলভ পুলিশিং",
          "chips": [
                "কক্সবাজার"
          ],
          "lead": "সৈকতে পর্যটকদের সঙ্গে কথা বলছেন ট্যুরিস্ট পুলিশ সদস্য।",
          "body": [
                "পর্যটকদের সমস্যা শুনে তাৎক্ষণিক সহায়তা দেওয়া ট্যুরিস্ট পুলিশের দৈনন্দিন কাজের অংশ।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_12",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "শ্রীমঙ্গল",
          "src": "images/gallery_tourist_12.jpg",
          "desc": "লাউয়াছড়া জাতীয় উদ্যানে ট্যুরিস্ট পুলিশ",
          "ratio": "1.333",
          "headline": "লাউয়াছড়ায় দায়িত্ব",
          "overlay": "বনাঞ্চলে পর্যটক নিরাপত্তা",
          "chips": [
                "লাউয়াছড়া",
                "শ্রীমঙ্গল"
          ],
          "lead": "শ্রীমঙ্গলের লাউয়াছড়া জাতীয় উদ্যানের প্রবেশপথে ট্যুরিস্ট পুলিশ সদস্যরা।",
          "body": [
                "চা-বাগান ও বনাঞ্চলের জন্য পরিচিত শ্রীমঙ্গলে পর্যটকদের নিরাপত্তায় ট্যুরিস্ট পুলিশের জোন রয়েছে।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_13",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "সিলেট",
          "src": "images/gallery_tourist_13.jpg",
          "desc": "সিলেটে মহান বিজয় দিবসের আয়োজন",
          "ratio": "1.501",
          "headline": "বিজয় দিবস, সিলেট",
          "overlay": "জাতীয় দিবসে অংশগ্রহণ",
          "chips": [
                "সিলেট",
                "বিজয় দিবস"
          ],
          "lead": "সিলেটে মহান বিজয় দিবসের আয়োজনে সারিবদ্ধ ট্যুরিস্ট পুলিশ সদস্যরা।",
          "body": [
                "জাতীয় দিবসগুলোতে ট্যুরিস্ট পুলিশের আঞ্চলিক ইউনিটগুলো শ্রদ্ধা নিবেদন ও বিভিন্ন আয়োজনে অংশ নেয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "tourist_14",
          "category": "Tourist Police",
          "badge": "ট্যুরিস্ট পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_tourist_14.jpg",
          "desc": "ট্যুরিস্ট পুলিশের পিকআপ যান",
          "ratio": "1.501",
          "headline": "টহল যান",
          "overlay": "পর্যটন এলাকায় টহল",
          "chips": [
                "টহল যান"
          ],
          "lead": "ট্যুরিস্ট পুলিশের নীল রঙের পিকআপ টহল যান।",
          "body": [
                "পর্যটন এলাকায় দ্রুত চলাচল ও টহলের জন্য ট্যুরিস্ট পুলিশ পিকআপসহ বিভিন্ন যান ব্যবহার করে।"
          ],
          "quote": "ছবি: Shadman Samee, Wikimedia Commons (CC BY-SA 2.0)"
    },
    {
          "id": "bpa_1",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_1.jpg",
          "desc": "মাঠে ঘোড়সওয়ারি প্রশিক্ষণ",
          "ratio": "1.400",
          "headline": "ঘোড়সওয়ারি প্রশিক্ষণ",
          "overlay": "অশ্বারোহণে দক্ষতা",
          "chips": [
                "প্রশিক্ষণ"
          ],
          "lead": "একাডেমির মাঠে ঘোড়া ছুটিয়ে প্রশিক্ষণ নিচ্ছেন প্রশিক্ষণার্থীরা।",
          "body": [
                "বাংলাদেশ পুলিশ একাডেমিতে অশ্বারোহণ প্রশিক্ষণের ব্যবস্থা রয়েছে। মাঠে নিয়মিত ঘোড়সওয়ারির অনুশীলন হয়।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_2",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_2.jpg",
          "desc": "শ্রেণিকক্ষে প্রশিক্ষণার্থীদের পাঠ",
          "ratio": "1.855",
          "headline": "শ্রেণিকক্ষে পাঠ",
          "overlay": "তত্ত্বীয় প্রশিক্ষণ",
          "chips": [
                "শ্রেণিকক্ষ"
          ],
          "lead": "শ্রেণিকক্ষে সারিবদ্ধ বসে পাঠ নিচ্ছেন প্রশিক্ষণার্থীরা।",
          "body": [
                "মাঠের প্রশিক্ষণের পাশাপাশি একাডেমিতে আইন, তদন্ত ও প্রশাসন বিষয়ে শ্রেণিকক্ষে তত্ত্বীয় পাঠ দেওয়া হয়।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_3",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_3.jpg",
          "desc": "একাডেমি প্রাঙ্গণে ছবির দেয়াল ও বাগান",
          "ratio": "1.778",
          "headline": "প্রাঙ্গণের বাগান",
          "overlay": "সবুজে ঘেরা ক্যাম্পাস",
          "chips": [
                "ক্যাম্পাস"
          ],
          "lead": "একাডেমি প্রাঙ্গণে ফুলের বাগান ও পেছনে ছবি সাজানো লাল দেয়াল।",
          "body": [
                "পদ্মার পাড়ে সারদায় অবস্থিত একাডেমির প্রাঙ্গণ সবুজ ও সাজানো বাগানে ঘেরা।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_4",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_4.jpg",
          "desc": "মোটরসাইকেল ও ঘোড়সওয়ার দলের মহড়া",
          "ratio": "1.499",
          "headline": "মোটরসাইকেল মহড়া",
          "overlay": "ক্যাম্পাস সড়কে মহড়া",
          "chips": [
                "মহড়া"
          ],
          "lead": "একাডেমির সড়কে মোটরসাইকেল ও পেছনে ঘোড়সওয়ার দলের মহড়া।",
          "body": [
                "কুচকাওয়াজ ও বিশেষ অনুষ্ঠানে মোটরসাইকেল ও ঘোড়সওয়ার দল অংশ নেয়; এজন্য নিয়মিত মহড়া হয়।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_5",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_5.jpg",
          "desc": "শ্রেণিকক্ষে নারী প্রশিক্ষণার্থীরা",
          "ratio": "1.499",
          "headline": "নারী প্রশিক্ষণার্থী",
          "overlay": "শ্রেণিকক্ষে পাঠরত",
          "chips": [
                "নারী প্রশিক্ষণার্থী"
          ],
          "lead": "শ্রেণিকক্ষে পাঠ নিচ্ছেন নারী প্রশিক্ষণার্থীসহ সদস্যরা।",
          "body": [
                "বাংলাদেশ পুলিশ একাডেমিতে নারী ও পুরুষ উভয় প্রশিক্ষণার্থীই মৌলিক প্রশিক্ষণ গ্রহণ করেন।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_6",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_6.jpg",
          "desc": "মাঠে সাদা পোশাকে প্রশিক্ষণার্থীদের সারি",
          "ratio": "1.400",
          "headline": "শারীরিক প্রশিক্ষণ",
          "overlay": "মাঠে সারিবদ্ধ প্রশিক্ষণার্থী",
          "chips": [
                "শারীরিক প্রশিক্ষণ"
          ],
          "lead": "মাঠে সাদা পোশাকে সারিবদ্ধ দাঁড়িয়ে প্রশিক্ষণার্থীরা।",
          "body": [
                "শারীরিক সক্ষমতা বাড়াতে প্রশিক্ষণার্থীদের নিয়মিত পিটি ও মাঠের অনুশীলন করতে হয়।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "bpa_7",
          "category": "BPA",
          "badge": "বাংলাদেশ পুলিশ একাডেমি",
          "tag": "সারদা, রাজশাহী",
          "src": "images/gallery_bpa_7.jpg",
          "desc": "একাডেমি প্রাঙ্গণের প্যাভিলিয়ন",
          "ratio": "1.399",
          "headline": "প্রাঙ্গণের প্যাভিলিয়ন",
          "overlay": "পদ্মার দিকে মুখ করা ছাউনি",
          "chips": [
                "ক্যাম্পাস"
          ],
          "lead": "একাডেমি প্রাঙ্গণে সবুজ ছাদের প্যাভিলিয়ন, সামনে অতিথি ও কর্মকর্তারা।",
          "body": [
                "১৯১২ সালে প্রতিষ্ঠিত বাংলাদেশ পুলিশ একাডেমি সারদায় পদ্মা নদীর পাড়ে অবস্থিত। ছবিটি ২০২২ সালে মার্কিন রাষ্ট্রদূতের একাডেমি সফরের সময় তোলা।"
          ],
          "quote": "ছবি: U.S. Embassy Dhaka, Wikimedia Commons (Public domain)"
    },
    {
          "id": "cid_5",
          "category": "CID",
          "badge": "অপরাধ তদন্ত বিভাগ",
          "tag": "মালিবাগ, ঢাকা",
          "src": "images/gallery_cid_5.jpg",
          "desc": "সিআইডির কাঁধের ব্যাজ (প্যাচ)",
          "ratio": "1.000",
          "headline": "সিআইডির ব্যাজ",
          "overlay": "পরিচয়ের প্রতীক",
          "chips": [
                "সিআইডি",
                "ব্যাজ"
          ],
          "lead": "সেলাই করা গোল ব্যাজে মাঝখানে শাপলা, চারপাশে লেখা Criminal Investigation Department ও Bangladesh Police।",
          "body": [
                "অপরাধ তদন্ত বিভাগ (সিআইডি) বাংলাদেশ পুলিশের বিশেষায়িত তদন্ত শাখা। গুরুতর ও জটিল অপরাধের তদন্তে বিজ্ঞানভিত্তিক পদ্ধতি ব্যবহার করাই এর মূল শক্তি।",
                "সিআইডির ফরেনসিক বিভাগে হাতের লেখা, জাল নোট, আঙুলের ছাপ, ব্যালিস্টিক, রাসায়নিক পরীক্ষা ও ডিএনএ পরীক্ষার মতো আলাদা আলাদা শাখা রয়েছে। ঘটনাস্থল থেকে সংগৃহীত আলামত এসব ল্যাবে পরীক্ষা করে তদন্তে সহায়তা দেওয়া হয়।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "cid_6",
          "category": "CID",
          "badge": "অপরাধ তদন্ত বিভাগ",
          "tag": "মালিবাগ, ঢাকা",
          "src": "images/gallery_cid_6.jpg",
          "desc": "সিআইডির পতাকা",
          "ratio": "1.783",
          "headline": "সিআইডির পতাকা",
          "overlay": "গাঢ় নীলে সোনালি পরিচয়",
          "chips": [
                "সিআইডি",
                "পতাকা"
          ],
          "lead": "গাঢ় নীল পতাকার মাঝখানে সিআইডির প্রতীক, নিচে বড় করে লেখা CID।",
          "body": [
                "সিআইডির পতাকায় মাঝখানে শাপলা ফুলের প্রতীক, চারপাশে ইংরেজিতে বিভাগের নাম ও Bangladesh Police লেখা। নিচে হলুদ রঙে বড় অক্ষরে CID লেখা আছে।",
                "ঢাকার মালিবাগে সিআইডির প্রধান কার্যালয়। বিভাগটির প্রধান অতিরিক্ত আইজিপি পদমর্যাদার কর্মকর্তা; ১৯৯১ সালে এই পদ অতিরিক্ত আইজিপি পর্যায়ে উন্নীত করা হয়।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "cid_7",
          "category": "CID",
          "badge": "অপরাধ তদন্ত বিভাগ",
          "tag": "মালিবাগ, ঢাকা",
          "src": "images/gallery_cid_7.jpg",
          "desc": "সিআইডির পুরনো পতাকা",
          "ratio": "1.667",
          "headline": "পুরনো পতাকা",
          "overlay": "ইতিহাসের ছোঁয়া",
          "chips": [
                "সিআইডি",
                "ইতিহাস"
          ],
          "lead": "নীল পতাকায় সাদা রঙে পুরনো প্রতীক, নিচে বাংলায় লেখা সি আই ডি।",
          "body": [
                "এটি সিআইডির পুরনো পতাকার নকশা। মাঝখানে পুরনো প্রতীক, চারপাশে বাংলায় বিভাগের নাম এবং নিচে আলাদা আলাদা ঘরে সি, আই, ডি লেখা।",
                "বাংলায় সিআইডির কার্যক্রম শুরু হয় ১৯০৬ সালের ১ এপ্রিল, তখন প্রধান কার্যালয় ছিল কলকাতায়। ১৯৪৭ সালে পূর্ব পাকিস্তানের সিআইডি ঢাকায় গঠিত হয়।"
          ],
          "quote": "ছবি: Wikimedia Commons (পাবলিক ডোমেইন)"
    },
    {
          "id": "cid_8",
          "category": "CID",
          "badge": "অপরাধ তদন্ত বিভাগ",
          "tag": "মালিবাগ, ঢাকা",
          "src": "images/gallery_cid_8.jpg",
          "desc": "সিআইডির মোবাইল ফরেনসিক ইউনিটের ছবিসহ ব্যানার",
          "ratio": "3.339",
          "headline": "মোবাইল ফরেনসিক ইউনিট",
          "overlay": "ঘটনাস্থলেই পরীক্ষা-নিরীক্ষা",
          "chips": [
                "সিআইডি",
                "ফরেনসিক"
          ],
          "lead": "ব্যানারের বামে সিআইডির মোবাইল ইউনিটের গাড়ি, পাশে লেখা Criminal Investigation Department।",
          "body": [
                "অফিসিয়াল ব্যানারে সিআইডির একটি মোবাইল ইউনিটের গাড়ি দেখা যাচ্ছে। এমন ইউনিট ঘটনাস্থলে গিয়ে আলামত সংগ্রহ ও প্রাথমিক পরীক্ষায় সহায়তা করে।",
                "সিআইডির অধীনে ডিটেকটিভ ট্রেনিং স্কুল ১৯৬৩ সালে প্রতিষ্ঠিত হয়। পরে ২০১২ সালের ১৬ জানুয়ারি ফরেনসিক ট্রেনিং ইনস্টিটিউট চালু হয়, যেখানে তদন্তকারীদের বিজ্ঞানভিত্তিক তদন্তের প্রশিক্ষণ দেওয়া হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "sb_5",
          "category": "SB",
          "badge": "স্পেশাল ব্রাঞ্চ",
          "tag": "মালিবাগ, ঢাকা",
          "src": "images/gallery_sb_5.jpg",
          "desc": "স্পেশাল ব্রাঞ্চের কাঁধের ব্যাজ (প্যাচ)",
          "ratio": "1.000",
          "headline": "স্পেশাল ব্রাঞ্চের ব্যাজ",
          "overlay": "সবুজ-লাল পরিচয়",
          "chips": [
                "স্পেশাল ব্রাঞ্চ",
                "ব্যাজ"
          ],
          "lead": "সেলাই করা গোল ব্যাজে সাদা পায়রা, চারপাশে লেখা Bangladesh Police ও Special Branch।",
          "body": [
                "স্পেশাল ব্রাঞ্চ (এসবি) বাংলাদেশ পুলিশের গোয়েন্দা শাখা। এর প্রধান কার্যালয় ঢাকার মালিবাগে।",
                "ইমিগ্রেশন পুলিশের কাজ এসবির অধীনে পরিচালিত হয় — বিমানবন্দর ও স্থলবন্দরে যাত্রীদের কাগজপত্র যাচাই, ভিসা অন অ্যারাইভালসহ নানা সেবা দেওয়া হয়। পাসপোর্ট যাচাই ও নিরাপত্তা ছাড়পত্রের কাজেও এসবি ভূমিকা রাখে।",
                "জনগণের সেবা সহজ করতে এসবির 'Hello SB' অ্যাপ চালু হয় ২০২২ সালের ১৬ নভেম্বর। পাসপোর্ট যাচাই, ইমিগ্রেশন, দ্বৈত নাগরিকত্ব ও ভিসা সংক্রান্ত তথ্য এই অ্যাপে পাওয়া যায়।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "atu_5",
          "category": "ATU",
          "badge": "অ্যান্টি টেররিজম ইউনিট",
          "tag": "বারিধারা, ঢাকা",
          "src": "images/gallery_atu_5.jpg",
          "desc": "এটিইউর সাংগঠনিক কাঠামোর চিত্র",
          "ratio": "1.500",
          "headline": "সাংগঠনিক কাঠামো",
          "overlay": "এটিইউ থেকে এসআরইউ",
          "chips": [
                "এটিইউ",
                "এসআরইউ"
          ],
          "lead": "চিত্রে এটিইউর প্রধান থেকে শুরু করে প্রশাসন ও অপারেশন শাখার কাঠামো দেখানো হয়েছে।",
          "body": [
                "অ্যান্টি টেররিজম ইউনিট (এটিইউ) ২০১৭ সালের সেপ্টেম্বরে গঠনের অনুমোদন পায়। জঙ্গিবাদ দমন, উগ্রবাদ প্রতিরোধ, সন্ত্রাসী অপরাধের তদন্ত এবং বোমা-বিস্ফোরক নিষ্ক্রিয় করা এর প্রধান কাজ।",
                "২০২৬ সালের ডিসেম্বরে গেজেটের মাধ্যমে এটিইউর নাম বদলে স্পেশাল রেসপন্স ইউনিট (এসআরইউ) করা হয়েছে। স্বরাষ্ট্র মন্ত্রণালয়ের জননিরাপত্তা বিভাগ ৬ ডিসেম্বর প্রজ্ঞাপন জারি করে, ১৪ ডিসেম্বর তা গেজেটে প্রকাশিত হয় এবং ১৭ সেপ্টেম্বর থেকে কার্যকর ধরা হয়েছে।",
                "ইউনিটটির প্রধান অতিরিক্ত আইজিপি পদমর্যাদার কর্মকর্তা। সাধারণ মানুষ তথ্য দিতে 'Inform SRU' অ্যাপ ব্যবহার করতে পারেন; তথ্যদাতার পরিচয় গোপন রাখার কথা অ্যাপে বলা আছে।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "pbi_4",
          "category": "PBI",
          "badge": "পুলিশ ব্যুরো অব ইনভেস্টিগেশন",
          "tag": "ধানমন্ডি, ঢাকা",
          "src": "images/gallery_pbi_4.jpg",
          "desc": "পিবিআইয়ের কাঁধের ব্যাজ (প্যাচ)",
          "ratio": "1.000",
          "headline": "পিবিআইয়ের ব্যাজ",
          "overlay": "তদন্তে উৎকর্ষের অঙ্গীকার",
          "chips": [
                "পিবিআই",
                "ব্যাজ"
          ],
          "lead": "কালো ঢাল আকৃতির ব্যাজে লেখা Police Bureau of Investigation ও বড় করে PBI।",
          "body": [
                "পুলিশ ব্যুরো অব ইনভেস্টিগেশন (পিবিআই) বাংলাদেশ পুলিশের বিশেষায়িত তদন্ত সংস্থা। এর সদর দপ্তর ঢাকার ধানমন্ডিতে।",
                "পিবিআইয়ের মূলমন্ত্র হলো অপরাধ তদন্তে উৎকর্ষের মাধ্যমে ন্যায়বিচারের অঙ্গীকার। প্রযুক্তিনির্ভর ও বিজ্ঞানভিত্তিক তদন্তে জোর দেওয়া হয় এখানে।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "pbi_5",
          "category": "PBI",
          "badge": "পুলিশ ব্যুরো অব ইনভেস্টিগেশন",
          "tag": "ধানমন্ডি, ঢাকা",
          "src": "images/gallery_pbi_5.jpg",
          "desc": "পিবিআইয়ের অফিসিয়াল ব্যানার",
          "ratio": "3.339",
          "headline": "পিবিআই ব্যানার",
          "overlay": "প্রযুক্তিনির্ভর তদন্ত",
          "chips": [
                "পিবিআই"
          ],
          "lead": "ব্যানারের বামে পিবিআইয়ের গাড়ি, পাশে লেখা Police Bureau of Investigation।",
          "body": [
                "অফিসিয়াল ব্যানারে পিবিআইয়ের গাড়ি ও সংস্থার নাম দেখা যাচ্ছে।",
                "পিবিআই গুরুত্বপূর্ণ ও জটিল মামলার তদন্ত করে এবং ভুক্তভোগীদের মামলার অগ্রগতি জানানোর ওপর জোর দেয়। তদন্তকারীদের দক্ষতা বাড়াতে ফরেনসিক বিজ্ঞান বিষয়ে প্রশিক্ষণের আয়োজনও করা হয়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "highway_5",
          "category": "Highway Police",
          "badge": "হাইওয়ে পুলিশ",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_highway_5.jpg",
          "desc": "হাইওয়ে পুলিশের কাঁধের ব্যাজ (প্যাচ)",
          "ratio": "1.000",
          "headline": "হাইওয়ে পুলিশের ব্যাজ",
          "overlay": "সবুজ মাঠে মহাসড়ক",
          "chips": [
                "হাইওয়ে পুলিশ",
                "ব্যাজ"
          ],
          "lead": "ঢাল আকৃতির ব্যাজে মহাসড়ক ও গাড়ির ছবি, ওপরে বাংলায় লেখা হাইওয়ে পুলিশ।",
          "body": [
                "হাইওয়ে পুলিশ ২০০৫ সালের ১১ জুন যাত্রা শুরু করে। এর সদর দপ্তর ঢাকার উত্তরা সেক্টর-৪, শাহজালাল অ্যাভিনিউতে।",
                "মহাসড়কে শৃঙ্খলা ও নিরাপত্তা নিশ্চিত করাই এই ইউনিটের কাজ — টহল, দুর্ঘটনার তদন্ত, মহাসড়কে অপরাধ প্রতিরোধ ও যান চলাচল স্বাভাবিক রাখা।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "highway_6",
          "category": "Highway Police",
          "badge": "হাইওয়ে পুলিশ",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_highway_6.jpg",
          "desc": "হাইওয়ে পুলিশের অফিসিয়াল ব্যানার",
          "ratio": "2.905",
          "headline": "সদর দপ্তর ও মহাসড়ক",
          "overlay": "টহলে সারাক্ষণ",
          "chips": [
                "হাইওয়ে পুলিশ"
          ],
          "lead": "ব্যানারের বামে হাইওয়ে পুলিশের ভবন ও গাড়ি, ডানে মহাসড়কে চলন্ত ট্রাক।",
          "body": [
                "অফিসিয়াল ব্যানারে একদিকে হাইওয়ে পুলিশের ভবন, অন্যদিকে মহাসড়কের দৃশ্য দেখা যাচ্ছে।",
                "সারা দেশে প্রায় ১১,৮০৬ কিলোমিটার মহাসড়ক হাইওয়ে পুলিশের আওতায় রয়েছে। মহাসড়কে জরুরি সাহায্যের জন্য 'Hello HP' অ্যাপে লাইভ লোকেশন পাঠিয়ে কাছের ইউনিটের সহায়তা চাওয়া যায়।"
          ],
          "quote": "ছবি: সংশ্লিষ্ট ইউনিটের অফিসিয়াল পেজ"
    },
    {
          "id": "highway_7",
          "category": "Highway Police",
          "badge": "হাইওয়ে পুলিশ",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_highway_7.jpg",
          "desc": "কুমিল্লা অংশে ঢাকা–চট্টগ্রাম মহাসড়ক",
          "ratio": "1.333",
          "headline": "ঢাকা–চট্টগ্রাম মহাসড়ক",
          "overlay": "টহলের প্রধান সড়ক",
          "chips": [
                "মহাসড়ক",
                "কুমিল্লা"
          ],
          "lead": "কুমিল্লা অংশে চার লেনের ঢাকা–চট্টগ্রাম মহাসড়ক, দুই পাশে চলছে যানবাহন।",
          "body": [
                "ঢাকা–চট্টগ্রাম মহাসড়ক দেশের প্রধান সড়কপথ, যা রাজধানীকে বন্দরনগরী চট্টগ্রামের সঙ্গে যুক্ত করেছে। এই সড়কে হাইওয়ে পুলিশ নিয়মিত টহল দেয়।",
                "২০২৬ সালের আগস্টে এই মহাসড়কে কৃত্রিম বুদ্ধিমত্তা (এআই) ভিত্তিক স্বয়ংক্রিয় জরিমানা ব্যবস্থা চালু হয়, যাতে গতিসীমা লঙ্ঘনসহ ট্রাফিক আইন ভঙ্গ শনাক্ত করা সহজ হয়।"
          ],
          "quote": "ছবি: Masum-al-hasan / Wikimedia Commons"
    },
    {
          "id": "highway_8",
          "category": "Highway Police",
          "badge": "হাইওয়ে পুলিশ",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_highway_8.jpg",
          "desc": "সবুজে ঘেরা ঢাকা–চট্টগ্রাম সড়ক",
          "ratio": "1.501",
          "headline": "সবুজ মহাসড়ক",
          "overlay": "নিরাপদ যাত্রা সবার কাম্য",
          "chips": [
                "মহাসড়ক"
          ],
          "lead": "দুই পাশে সবুজ গাছপালার মাঝ দিয়ে এগিয়ে গেছে ঢাকা–চট্টগ্রাম সড়ক।",
          "body": [
                "মহাসড়কে দুর্ঘটনা কমাতে হাইওয়ে পুলিশ যানবাহন তল্লাশি, গতিনিয়ন্ত্রণ ও সচেতনতামূলক কার্যক্রম পরিচালনা করে।",
                "২০২৪ সালে হাইওয়ে পুলিশ সদস্যদের জন্য ৩০০টি বডি-ওর্ন ক্যামেরা চালু করা হয়, যাতে দায়িত্ব পালনের স্বচ্ছতা বাড়ে।"
          ],
          "quote": "ছবি: Naimul Huq / Wikimedia Commons"
    },
    {
          "id": "highway_9",
          "category": "Highway Police",
          "badge": "হাইওয়ে পুলিশ",
          "tag": "উত্তরা, ঢাকা",
          "src": "images/gallery_highway_9.jpg",
          "desc": "চকরিয়ার দিকে জাতীয় মহাসড়ক এন১",
          "ratio": "1.781",
          "headline": "এন১ মহাসড়ক",
          "overlay": "দক্ষিণের পথে টহল",
          "chips": [
                "মহাসড়ক",
                "চকরিয়া"
          ],
          "lead": "কক্সবাজারের চকরিয়ার দিকে বাঁক নেওয়া জাতীয় মহাসড়ক এন১, পাশে সবুজ প্রকৃতি।",
          "body": [
                "জাতীয় মহাসড়ক এন১ ঢাকা থেকে চট্টগ্রাম হয়ে কক্সবাজার পর্যন্ত গেছে। দীর্ঘ এই পথের বিভিন্ন অংশে হাইওয়ে পুলিশের থানা ও ফাঁড়ি রয়েছে।",
                "মহাসড়কে কোনো দুর্ঘটনা বা অপরাধ ঘটলে হাইওয়ে পুলিশ ঘটনাস্থলে পৌঁছে ব্যবস্থা নেয় এবং আহতদের হাসপাতালে পাঠাতে সহায়তা করে।"
          ],
          "quote": "ছবি: TawsifSalam / Wikimedia Commons"
    },
    {
          "id": "railway_5",
          "category": "Railway Police",
          "badge": "রেলওয়ে পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_railway_5.jpg",
          "desc": "রেলওয়ে পুলিশের কাঁধের ব্যাজ (প্যাচ)",
          "ratio": "1.000",
          "headline": "রেলওয়ে পুলিশের ব্যাজ",
          "overlay": "রেললাইনের পাহারায়",
          "chips": [
                "রেলওয়ে পুলিশ",
                "ব্যাজ"
          ],
          "lead": "ঢাল আকৃতির ব্যাজে ট্রেন ও স্টেশনের ছবি, ওপরে বাংলায় লেখা রেলওয়ে পুলিশ।",
          "body": [
                "রেলওয়ে পুলিশ বাংলাদেশ রেলওয়ের সম্পত্তি ও যাত্রীদের নিরাপত্তা নিশ্চিত করে। রেলওয়ে এলাকায় সংঘটিত অপরাধের তদন্তও এই ইউনিট করে।",
                "এর সদর দপ্তর ঢাকার গুলশান-২ এলাকায়। সারা দেশে ছয়টি রেলওয়ে জেলায় মোট ২৪টি রেলওয়ে থানা রয়েছে।"
          ],
          "quote": "ছবি: Wikimedia Commons (CC0)"
    },
    {
          "id": "railway_6",
          "category": "Railway Police",
          "badge": "রেলওয়ে পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_railway_6.jpg",
          "desc": "কমলাপুর রেলস্টেশনের প্ল্যাটফর্ম",
          "ratio": "1.501",
          "headline": "কমলাপুর স্টেশন",
          "overlay": "যাত্রীদের ভিড়ে নিরাপত্তা",
          "chips": [
                "কমলাপুর",
                "স্টেশন"
          ],
          "lead": "কমলাপুর রেলস্টেশনের খিলানওয়ালা প্ল্যাটফর্ম, দুই পাশে দাঁড়িয়ে আছে ট্রেন।",
          "body": [
                "ঢাকার কমলাপুর দেশের প্রধান রেলস্টেশন। এখানে ঢাকা রেলওয়ে থানা যাত্রীদের নিরাপত্তা ও আইনশৃঙ্খলা রক্ষায় কাজ করে।",
                "২০২৫ সালের সেপ্টেম্বর থেকে সব রেলওয়ে থানায় অনলাইনে জিডি করার সেবা চালু হয়েছে; 'Online GD' অ্যাপে ঘরে বসেই জিডি করা যায়।"
          ],
          "quote": "ছবি: Ehsanul Siddiq Aranya / Wikimedia Commons"
    },
    {
          "id": "railway_7",
          "category": "Railway Police",
          "badge": "রেলওয়ে পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_railway_7.jpg",
          "desc": "কমলাপুর স্টেশনে যমুনা এক্সপ্রেস",
          "ratio": "1.333",
          "headline": "যমুনা এক্সপ্রেস",
          "overlay": "ট্রেনের নিরাপত্তায়",
          "chips": [
                "কমলাপুর",
                "ট্রেন"
          ],
          "lead": "কমলাপুর স্টেশনের প্ল্যাটফর্মে দাঁড়িয়ে যমুনা এক্সপ্রেস ট্রেনের ইঞ্জিন।",
          "body": [
                "প্রতিদিন হাজারো যাত্রী কমলাপুর থেকে দেশের নানা প্রান্তে যাতায়াত করেন। যাত্রীদের মালামাল ও জানমালের নিরাপত্তায় রেলওয়ে পুলিশ স্টেশন ও ট্রেনে দায়িত্ব পালন করে।",
                "ঢাকা, চট্টগ্রাম, সৈয়দপুর, পাকশী, খুলনা ও সিলেট — এই ছয় রেলওয়ে জেলায় রেলওয়ে পুলিশের কার্যক্রম বিস্তৃত।"
          ],
          "quote": "ছবি: Tash avenger / Wikimedia Commons"
    },
    {
          "id": "railway_8",
          "category": "Railway Police",
          "badge": "রেলওয়ে পুলিশ",
          "tag": "ঢাকা",
          "src": "images/gallery_railway_8.jpg",
          "desc": "কমলাপুর স্টেশনের ৭ নম্বর প্ল্যাটফর্ম",
          "ratio": "1.501",
          "headline": "৭ নম্বর প্ল্যাটফর্ম",
          "overlay": "রেলপথের প্রহরী",
          "chips": [
                "কমলাপুর",
                "প্ল্যাটফর্ম"
          ],
          "lead": "কমলাপুর স্টেশনের ৭ নম্বর প্ল্যাটফর্ম ও পাশের রেললাইন।",
          "body": [
                "স্টেশনের প্ল্যাটফর্ম, রেললাইন ও রেলওয়ের স্থাপনা পাহারা দেওয়া রেলওয়ে পুলিশের নিয়মিত দায়িত্ব।",
                "রেলওয়ে সম্পত্তিতে চুরি, ছিনতাই বা অন্য কোনো অপরাধ ঘটলে রেলওয়ে থানায় মামলা ও তদন্ত হয়। জরুরি প্রয়োজনে যাত্রীরা স্টেশনে দায়িত্বরত পুলিশের সহায়তা নিতে পারেন।"
          ],
          "quote": "ছবি: Ehsanul Siddiq Aranya / Wikimedia Commons"
    },
    {
          "id": "pom_east_1",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_1.jpg",
          "desc": "ডেমরা পুলিশ লাইন্স উদ্বোধন, ২০১৭",
          "ratio": "1.499",
          "headline": "ডেমরা পুলিশ লাইন্সের যাত্রা শুরু",
          "overlay": "২০১৭ সালের উদ্বোধনী দিন",
          "chips": [
                "পিওএম-পূর্ব",
                "ডেমরা"
          ],
          "lead": "উদ্বোধনী ফলকের সামনে দোয়ায় অংশ নিয়েছেন ডিএমপি কমিশনার ও পুলিশ সদস্যরা।",
          "body": [
                "২০১৭ সালের ২৭ জুলাই বিকেলে ডেমরার রাজাখালী কায়েতপাড়ায় পুলিশ লাইন্স ডেমরার উদ্বোধন করেন তৎকালীন ডিএমপি কমিশনার মো. আসাদুজ্জামান মিয়া।",
                "প্রায় ১০ একর জমির ওপর গড়ে ওঠা এই লাইন্স ঢাকার চারপাশের চারটি আঞ্চলিক পুলিশ লাইন্সের একটি। এখানেই অবস্থান করে পিওএম-পূর্ব বিভাগ। উদ্বোধনের দিন সবুজায়ন কর্মসূচিরও সূচনা হয়।"
          ],
          "quote": "ছবি: ডিএমপি নিউজ"
    },
    {
          "id": "pom_east_2",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_2.jpg",
          "desc": "খোলা মাঠে সদস্যদের পরিদর্শন",
          "ratio": "1.502",
          "headline": "মাঠ পরিদর্শন",
          "overlay": "শৃঙ্খলাই শক্তি",
          "chips": [
                "পিওএম-পূর্ব"
          ],
          "lead": "গাছের ছায়ায় সারিবদ্ধ সদস্যদের সামনে পরিদর্শনে কর্মকর্তারা।",
          "body": [
                "পিওএম-পূর্ব বিভাগের সদস্যরা ডেমরা পুলিশ লাইন্সে অবস্থান করে ঢাকা মহানগরীর বিভিন্ন দায়িত্বে নিয়োজিত থাকেন।",
                "নিয়মিত প্যারেড, পরিদর্শন ও প্রশিক্ষণের মাধ্যমে সদস্যদের শৃঙ্খলা ও প্রস্তুতি বজায় রাখা হয়।"
          ],
          "quote": "ছবি: পিওএম-পূর্ব বিভাগ"
    },
    {
          "id": "pom_east_3",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_3.jpg",
          "desc": "পুলিশ লাইন্স স্কুল ডেমরার ফলক উন্মোচন",
          "ratio": "1.502",
          "headline": "পুলিশ লাইন্স স্কুল ডেমরা",
          "overlay": "শিক্ষার আলো লাইন্সে",
          "chips": [
                "পিওএম-পূর্ব",
                "স্কুল"
          ],
          "lead": "লাল পর্দা সরিয়ে পুলিশ লাইন্স স্কুল ডেমরার ফলক উন্মোচন করছেন কর্মকর্তারা।",
          "body": [
                "ডেমরা পুলিশ লাইন্সে পুলিশ সদস্যদের সন্তানদের পড়াশোনার জন্য পুলিশ লাইন্স স্কুল রয়েছে।",
                "ফলক উন্মোচনের মুহূর্তে উপস্থিত ছিলেন বিভাগের কর্মকর্তা ও সদস্যরা।"
          ],
          "quote": "ছবি: পিওএম-পূর্ব বিভাগ"
    },
    {
          "id": "pom_east_4",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_4.jpg",
          "desc": "লাইন্সের বাগান ও গেজেবো",
          "ratio": "0.750",
          "headline": "সবুজ বাগান",
          "overlay": "প্রকৃতির ছোঁয়া",
          "chips": [
                "পিওএম-পূর্ব",
                "বাগান"
          ],
          "lead": "নীল আকাশের নিচে সবুজ লন ও ছাউনি দেওয়া বসার জায়গা (গেজেবো)।",
          "body": [
                "ডেমরা পুলিশ লাইন্সের ভেতরে সাজানো বাগান ও খোলা সবুজ জায়গা সদস্যদের বিশ্রাম ও অবসরের পরিবেশ দেয়।",
                "উদ্বোধনের দিন থেকেই লাইন্সে সবুজায়নের ওপর জোর দেওয়া হয়েছে।"
          ],
          "quote": "ছবি: পিওএম-পূর্ব বিভাগ"
    },
    {
          "id": "pom_east_5",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_5.jpg",
          "desc": "পতাকা চত্বর ও খোলা মাঠ",
          "ratio": "0.562",
          "headline": "পতাকা চত্বর",
          "overlay": "আকাশের নিচে মাঠ",
          "chips": [
                "পিওএম-পূর্ব"
          ],
          "lead": "খোলা মাঠের পাশে পতাকা চত্বর, ওপরে নীল আকাশে সাদা মেঘ।",
          "body": [
                "লাইন্সের খোলা মাঠে প্যারেড ও বিভিন্ন আনুষ্ঠানিক কার্যক্রম হয়। পতাকা চত্বর এই মাঠের পরিচিত দৃশ্য।",
                "সকাল-বিকেল সদস্যদের শরীরচর্চা ও খেলাধুলার জন্যও মাঠটি ব্যবহৃত হয়।"
          ],
          "quote": "ছবি: পিওএম-পূর্ব বিভাগ"
    },
    {
          "id": "pom_east_6",
          "category": "POM EAST",
          "badge": "পিওএম-পূর্ব বিভাগ",
          "tag": "ডেমরা, ঢাকা",
          "src": "images/gallery_pom_east_6.jpg",
          "desc": "রাতে পূর্বাঞ্চল আঞ্চলিক পুলিশ লাইন্সের গেট",
          "ratio": "1.923",
          "headline": "রাতের গেট",
          "overlay": "আলোয় ঝলমলে প্রবেশদ্বার",
          "chips": [
                "পিওএম-পূর্ব",
                "ডেমরা"
          ],
          "lead": "রাতের আলোয় পূর্বাঞ্চল আঞ্চলিক পুলিশ লাইন্সের প্রধান গেট, ওপরে ডিএমপির নাম।",
          "body": [
                "ডেমরায় অবস্থিত পূর্বাঞ্চল আঞ্চলিক পুলিশ লাইন্সের প্রধান প্রবেশদ্বার রাতে আলোয় ঝলমল করে।",
                "এই লাইন্স থেকেই পিওএম-পূর্ব বিভাগের সদস্যরা প্রতিদিনের দায়িত্বে বের হন এবং দায়িত্ব শেষে ফিরে আসেন।"
          ],
          "quote": "ছবি: পিওএম-পূর্ব বিভাগ"
    }
  ];
  const callSvg = '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.4 11.4 0 0 0 3.57.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>';
  const copySvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z"/></svg>';
  const whatsappSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.5 0 1.47 1.07 2.9 1.22 3.1.15.2 2.11 3.22 5.1 4.51.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.58-.09 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.13-.27-.2-.57-.35zM12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.82 9.82 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.9 7c0 5.45-4.44 9.87-9.9 9.87zm8.42-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.9 11.9 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.9 0-3.18-1.24-6.16-3.47-8.41z"/></svg>';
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
    try { return new Date(ts).toLocaleString(state.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return new Date(ts).toLocaleString(); }
  }
  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || L('number_copied')); }
    catch (e) { toast(L('copy_failed')); }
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
  /* ----- search history (on-device only, never sent anywhere) ----- */
  function readSearchHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || 'null');
      if (Array.isArray(raw)) return normalizeSearchHistory(raw);
      /* Migrate the pre-v48 recent list (plain strings). */
      const legacy = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(legacy) && legacy.length) {
        const migrated = normalizeSearchHistory(
          legacy.map((q, i) => ({ q, count: 1, last: legacy.length - i })));
        try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(migrated)); } catch (e) {}
        return migrated;
      }
    } catch (e) { /* storage unavailable */ }
    return [];
  }
  function saveSearchHistory(list) {
    try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(normalizeSearchHistory(list))); } catch (e) {}
  }
  function pushRecent(q) {
    const query = String(q || '').trim(); if (!query) return;
    saveSearchHistory(addSearchHistory(readSearchHistory(), query));
    renderRecent();
  }
  function clearSearchHistory() {
    try {
      localStorage.removeItem(SEARCH_HISTORY_KEY);
      localStorage.removeItem(RECENT_KEY);
    } catch (e) {}
    renderRecent();
    toast(L('ai_history_cleared'));
  }
  function renderRecent() {
    const suggestions = searchHistorySuggestions(readSearchHistory());
    const memberInput = $('member-search');
    const driverInput = $('driver-search');
    const memberEmpty = !memberInput || !memberInput.value.trim();
    const driverEmpty = !driverInput || !driverInput.value.trim();
    const html = suggestions.map((x) =>
      `<button type="button" class="chip" data-q="${esc(x.q)}">${esc(x.q)}</button>`).join('');
    if ($('recent-wrap')) {
      $('recent-wrap').hidden = suggestions.length === 0 || !memberEmpty;
      $('recent-chips').innerHTML = html;
    }
    if ($('driver-recent-wrap')) {
      $('driver-recent-wrap').hidden = suggestions.length === 0 || !driverEmpty;
      $('driver-recent-chips').innerHTML = html;
    }
    document.querySelectorAll('#recent-chips [data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q');
        $('member-search').value = q; state.memberQuery = q; state.memberShown = 60;
        $('member-search-clear').hidden = !q; renderMembers(); pushRecent(q);
      });
    });
    const dialerHistory = $('dialer-history');
    if (dialerHistory) {
      dialerHistory.hidden = suggestions.length === 0 || Boolean(state.dialerQuery.trim());
      dialerHistory.innerHTML = html;
      dialerHistory.querySelectorAll('[data-q]').forEach((el) => {
        el.addEventListener('click', () => {
          const q = el.getAttribute('data-q');
          state.dialerQuery = q;
          ensurePhonebookData();
          renderDialer();
          pushRecent(q);
        });
      });
    }
    document.querySelectorAll('#driver-recent-chips [data-q]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-q');
        $('driver-search').value = q; state.driverQuery = q;
        $('driver-search-clear').hidden = !q; renderDrivers(); pushRecent(q);
      });
    });
  }
  /* ----- profile photos (web v51) -----
     Own photo only: upload/change/remove from the আপডেট-tab profile
     card; it then shows everywhere a member avatar fits. Member
     information stays locked — the card points to the existing
     Developer message flow. Compressed on-device (max 320px JPEG,
     target <60KB), preview + confirm, cached for offline. */
  function memberAvatar(m, sizeClass, opts) {
    return memberAvatarHtml(m, sizeClass, state.profilePhotos.map, opts);
  }
  /* Tap-to-expand profile photo/initials (Smart Profile Card):
     a real button wrapping the avatar; one delegated handler opens
     the overlay. Photo URL/initials travel in data attributes. */
  function profileAvatarButton(m, sizeClass) {
    const url = profilePhotoUrl(state.profilePhotos.map, m.brush);
    return `<button type="button" class="profile-avatar-btn" data-profile-expand` +
      ` data-photo-url="${esc(url)}"` +
      ` data-initials="${esc(profileInitials(m.fullName) || '?')}"` +
      ` data-name="${esc(m.fullName || L('no_name'))}"` +
      ` data-sub="${esc(rankBrushLabel(m))}"` +
      ` aria-label="${esc(L('profile_photo_expand'))}">` +
      memberAvatar(m, sizeClass, { initials: true }) + '</button>';
  }
  /* Profile card option 4 (owner-chosen 2026-12-26): centred
     circular photo / initials avatar over the profile background
     image (v71, .profile4-main in styles.css).
     Same tap-to-expand overlay as before. */
  function profile4Avatar(m) {
    const url = profilePhotoUrl(state.profilePhotos.map, m.brush);
    const inner = url
      ? `<img class="profile4-avatar-img" src="${esc(url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
      : `<span class="profile4-avatar-initials" aria-hidden="true">${esc(profileInitials(m.fullName) || '?')}</span>`;
    return `<button type="button" class="profile-avatar-btn profile4-avatar-btn" data-profile-expand` +
      ` data-photo-url="${esc(url)}"` +
      ` data-initials="${esc(profileInitials(m.fullName) || '?')}"` +
      ` data-name="${esc(m.fullName || L('no_name'))}"` +
      ` data-sub="${esc(rankBrushLabel(m))}"` +
      ` aria-label="${esc(L('profile_photo_expand'))}">${inner}</button>`;
  }
  function profile4Circles() {
    /* v71: pastel circles removed — the profile background image
       on .profile4-main replaces them (officer modal's static
       circle spans are hidden by the same CSS). */
    return '';
  }
  function profile4Tiles(list) {
    const tiles = list.filter(Boolean);
    if (tiles.length % 2 === 1) {
      tiles[tiles.length - 1] = tiles[tiles.length - 1]
        .replace('profile4-tile ', 'profile4-tile wide ');
    }
    return tiles.join('');
  }
  function profile4Tile(label, value, cls) {
    return `<div class="profile4-tile ${cls}"><div class="profile4-tile-label">${esc(label)}</div>` +
      `<div class="profile4-tile-value">${esc(value)}</div></div>`;
  }
  /* Mobile-number card (owner order 2026-12-27, demo
     dmp-number-card-demo4.jpg): profile card above stays exactly
     as before; each number gets ONE card like the previous app —
     mint phone circle + full number (same font as before) on the
     left, right side three round buttons in order: WhatsApp
     (real WhatsApp icon), Call, Copy (copies the formatted info as before). */
  function profile4NumberCards(phones, info) {
    if (!phones.length) {
      return '<div class="profile4-actions">' + copyInfoButton(info, 'profile4-btn profile4-copy') + '</div>';
    }
    return phones.map((ph) =>
      '<div class="profile4-number-card">' +
      '<span class="profile4-number-icon" aria-hidden="true">' + callSvg + '</span>' +
      '<span class="profile4-number-num">' + esc(ph) + '</span>' +
      whatsappChip(ph) +
      '<a class="profile4-number-btn profile4-number-call" href="tel:' + esc(ph) +
        '" aria-label="' + esc(L('aria_call')) + '" title="' + esc(L('call')) + '">' + callSvg + '</a>' +
      '<button type="button" class="profile4-number-btn profile4-number-copy copy-info-btn" data-copy-info="' + esc(info) +
        '" aria-label="' + esc(L('copy_info')) + '" title="' + esc(L('copy_info')) + '">' + copySvg + '</button>' +
      '</div>').join('');
  }
  function profile4Bottom(head) {
    return `<div class="profile4-bottom"><p class="profile4-bottom-head">${esc(head)}</p>` +
      `<p class="profile4-bottom-sub">${esc(L('profile4_dmp'))}</p></div>`;
  }
  function openProfilePhoto(btn) {
    const overlay = $('profile-photo-overlay');
    if (!overlay) return;
    const url = btn.getAttribute('data-photo-url') || '';
    const img = $('profile-photo-big-img');
    const initials = $('profile-photo-big-initials');
    if (url) {
      img.src = url; img.hidden = false; initials.hidden = true;
    } else {
      img.removeAttribute('src'); img.hidden = true;
      initials.textContent = btn.getAttribute('data-initials') || '?';
      initials.hidden = false;
    }
    $('profile-photo-big-name').textContent =
      btn.getAttribute('data-name') || '';
    $('profile-photo-big-sub').textContent =
      btn.getAttribute('data-sub') || '';
    /* Dialog history (stage 9): Android/browser Back closes the
       photo instead of leaving the tab, like every other dialog.
       openDialog guards duplicates — a double-tap pushes once. */
    openDialog('profile-photo-overlay');
    const close = $('profile-photo-close');
    if (close) close.focus();
  }
  function closeProfilePhoto() {
    const overlay = $('profile-photo-overlay');
    if (!overlay || overlay.hidden) return;
    /* Stage 10: collapse animates out (scale+fade) instead of
       vanishing; reduced motion / Back close instantly. */
    if (reducedMotion() || overlay.classList.contains('closing')) {
      overlay.classList.remove('closing');
      closeDialog('profile-photo-overlay');
      return;
    }
    overlay.classList.add('closing');
    setTimeout(() => {
      overlay.classList.remove('closing');
      if (!overlay.hidden) closeDialog('profile-photo-overlay');
    }, MOTION_PROFILE_CLOSE_MS);
  }
  function loadCachedProfilePhotos() {
    try {
      state.profilePhotos.map = normalizeProfilePhotos(
        JSON.parse(localStorage.getItem(PROFILE_PHOTOS_KEY) || '{}'));
    } catch (e) { state.profilePhotos.map = {}; }
  }
  function cacheProfilePhotos() {
    try {
      localStorage.setItem(PROFILE_PHOTOS_KEY,
        JSON.stringify(state.profilePhotos.map));
    } catch (e) {}
  }
  function refreshPhotoSurfaces() {
    renderMembers();
    renderDialer();
    renderFavourites();
    renderStandby();
    renderSavedStandbyLists();
    renderProfileCard();
    renderOwnerPhotos();
  }
  function syncProfilePhotos() {
    return inFlight.run('profile-photos', () => syncProfilePhotosOnce());
  }
  async function syncProfilePhotosOnce() {
    const url = ownerBackendUrl();
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const res = await fetch(url + '?a=profile_photo_list',
        { cache: 'no-store' });
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.photos)) {
        /* Permanence guard (web v74): an ok-but-EMPTY list must
           never replace a non-empty cached map/localStorage —
           a transient empty reply made everyone's photo vanish.
           Individual removal still applies on a non-empty list. */
        if (data.photos.length === 0 &&
            Object.keys(state.profilePhotos.map || {}).length > 0) return;
        state.profilePhotos.map = normalizeProfilePhotos(data.photos);
        state.profilePhotos.loaded = true;
        cacheProfilePhotos();
        refreshPhotoSurfaces();
      }
      /* Endpoint not live yet: cached/default avatars stay, no error. */
    } catch (e) { /* offline: cached/default avatars stay */ }
  }
  function ownMember() {
    if (!state.session) return null;
    return findMemberByBrush(state.data.members, state.session.brush) || {
      brush: state.session.brush, fullName: state.session.name || '',
      rank: 'কং', comp: '', phones: []
    };
  }
  function renderProfileCard() {
    const card = $('profile-card');
    if (!card) return;
    const sess = state.session;
    card.hidden = !sess;
    if (!sess) {
      const tb = $('notif-tab-badge');
      if (tb) tb.hidden = true;
      return;
    }
    const me = ownMember();
    $('profile-avatar').innerHTML = profileAvatarButton(me, 'avatar-lg');
    $('profile-name').textContent = me.fullName || sess.name || '';
    const mobile = (me.phones && me.phones[0]) || sess.number || '';
    $('profile-sub').textContent = [
      L('session_rank_brush', { brush: D(sess.brush) }),
      mobile
    ].filter(Boolean).join(' · ');
    const profileInfo = [
      me.comp ? companyDisplay(me.comp) : '',
      batchDisplayText(me.batchTag, state.lang),
      me.blood ? (state.lang === 'en' ? 'Blood ' : 'রক্ত ') + me.blood : '',
      me.bp ? (state.lang === 'en' ? 'BP ' : 'বিপি ') + D(me.bp) : ''
    ].filter(Boolean).join(' · ');
    if (profileInfo ||
        skeletonDecision(!state.dataReady, Boolean(profileInfo)) !== 'skeleton') {
      $('profile-info').textContent = profileInfo;
    } else {
      /* Session name/avatar are instant; only this info line waits
         for member data, so only it gets a placeholder. */
      $('profile-info').innerHTML = skeletonHtml('line', 1, L('loading_info'));
    }
    const hasPhoto = Boolean(profilePhotoUrl(
      state.profilePhotos.map, sess.brush));
    $('profile-photo-upload').textContent =
      L(hasPhoto ? 'profile_photo_change' : 'profile_photo_upload');
    $('profile-photo-remove').hidden = !hasPhoto;
  }
  function profilePhotoStatus(text, isError) {
    const el = $('profile-photo-status');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', Boolean(isError));
  }
  /* Resize/center-crop to max 320px JPEG, stepping quality down
     until under the 60KB target (best effort, never throws). */
  async function compressProfilePhoto(file) {
    const bitmap = typeof createImageBitmap === 'function'
      ? await createImageBitmap(file)
      : await new Promise((resolve, reject) => {
          const img = new Image();
          const objectUrl = URL.createObjectURL(file);
          img.onload = () => { URL.revokeObjectURL(objectUrl); resolve(img); };
          img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('bad image'));
          };
          img.src = objectUrl;
        });
    const width = bitmap.width || bitmap.naturalWidth;
    const height = bitmap.height || bitmap.naturalHeight;
    const crop = photoCropSize(width, height, PROFILE_PHOTO_MAX_PX);
    if (!crop.out) throw new Error('bad image');
    const canvas = document.createElement('canvas');
    canvas.width = crop.out;
    canvas.height = crop.out;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.side, crop.side,
      0, 0, crop.out, crop.out);
    if (bitmap.close) bitmap.close();
    let dataUrl = '';
    for (const quality of [0.82, 0.7, 0.55, 0.42]) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrlBytes(dataUrl) <= PROFILE_PHOTO_TARGET_BYTES) break;
    }
    return dataUrl;
  }
  async function onProfilePhotoChosen(file) {
    const invalid = validatePhotoFile(file);
    if (invalid) { profilePhotoStatus(L(invalid), true); return; }
    try {
      const dataUrl = await compressProfilePhoto(file);
      state.photoUpload.dataUrl = dataUrl;
      $('profile-photo-preview-img').src = dataUrl;
      $('profile-photo-preview').hidden = false;
      profilePhotoStatus('', false);
    } catch (e) {
      profilePhotoStatus(L('photo_wrong_type'), true);
    }
  }
  async function profilePhotoRequest(body) {
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: 'offline' };
    }
    try {
      return await backendPost(url, body);
    } catch (e) { return { ok: false, error: 'network' }; }
  }
  function profilePhotoErrorText(data) {
    if (data && data.error === 'offline') {
      return L('profile_photo_offline');
    }
    if (data && (data.error === 'bad_action' ||
        data.error === 'not_connected')) {
      return L('profile_photo_not_live');
    }
    if (data && data.error === 'unavailable') {
      return L('profile_photo_failed');
    }
    if (data && data.message_bn && state.lang === 'bn') {
      return String(data.message_bn);
    }
    return L('profile_photo_failed');
  }
  /* Server checks the mobile against the member's recorded
     phones; the login mobile need not be the member's own, so
     send a recorded phone when we have one. */
  function profilePhotoMobile() {
    const me = ownMember();
    const phones = (me && me.phones) || [];
    for (const ph of phones) {
      const d = digitsOnly(ph);
      if (d) return d;
    }
    return digitsOnly((state.session && state.session.number) || '');
  }
  async function confirmProfilePhoto() {
    const sess = state.session;
    const dataUrl = state.photoUpload.dataUrl;
    if (!sess || !dataUrl || state.photoUpload.busy) return;
    state.photoUpload.busy = true;
    const btn = $('profile-photo-confirm');
    if (btn) btn.disabled = true;
    profilePhotoStatus(L('profile_photo_working'), false);
    const data = await profilePhotoRequest({
      action: 'profile_photo_set',
      brush: digitsOnly(sess.brush),
      mobile: profilePhotoMobile(),
      image: dataUrl
    });
    state.photoUpload.busy = false;
    if (btn) btn.disabled = false;
    if (data && data.ok && data.url) {
      const brush = digitsOnly(sess.brush).replace(/^0+/, '');
      state.profilePhotos.map[brush] = {
        url: data.url, updatedAt: data.updated_at || ''
      };
      cacheProfilePhotos();
      state.photoUpload.dataUrl = '';
      $('profile-photo-preview').hidden = true;
      profilePhotoStatus(L('profile_photo_done'), false);
      refreshPhotoSurfaces();
      return;
    }
    /* Preview stays so the member can simply retry. */
    profilePhotoStatus(profilePhotoErrorText(data), true);
  }
  async function removeProfilePhoto(targetBrush, asOwner) {
    const sess = state.session;
    if (!sess) return;
    const body = asOwner
      ? { action: 'profile_photo_remove', brush: digitsOnly(targetBrush) }
      : { action: 'profile_photo_remove',
          brush: digitsOnly(sess.brush),
          mobile: profilePhotoMobile() };
    const data = await profilePhotoRequest(body);
    if (data && data.ok) {
      const brush = digitsOnly(targetBrush || sess.brush).replace(/^0+/, '');
      delete state.profilePhotos.map[brush];
      cacheProfilePhotos();
      profilePhotoStatus(L('profile_photo_removed'), false);
      refreshPhotoSurfaces();
      return;
    }
    profilePhotoStatus(profilePhotoErrorText(data), true);
    if (asOwner) toast(profilePhotoErrorText(data));
  }
  function renderOwnerPhotos() {
    const box = $('owner-photos-list');
    if (!box || !isOwnerSession(state.session)) return;
    const brushes = Object.keys(state.profilePhotos.map);
    if (!brushes.length) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('owner_photos_empty')) + '</p>';
      return;
    }
    box.innerHTML = brushes.map((brush) => {
      const m = findMemberByBrush(state.data.members, brush) ||
        { brush, fullName: '', rank: 'কং' };
      return '<div class="owner-photo-row">' + memberAvatar(m) +
        '<span class="compact-main"><span class="compact-name">' +
        esc(m.fullName || L('no_name')) + '</span>' +
        '<span class="compact-sub">' +
        esc(L('session_rank_brush', { brush: D(brush) })) +
        '</span></span>' +
        '<button type="button" class="owner-news-btn danger" ' +
        'data-owner-photo-remove="' + esc(brush) + '">' +
        esc(L('owner_photo_remove')) + '</button></div>';
    }).join('');
    box.querySelectorAll('[data-owner-photo-remove]').forEach((el) => {
      el.addEventListener('click', () =>
        removeProfilePhoto(el.getAttribute('data-owner-photo-remove'), true));
    });
  }
  /* ----- daily weather card (web v51) -----
     On app open: today's Dhaka/Demra weather + kit on Home,
     dismissible per day, toggle in the আপডেট tab. Open-Meteo free
     no-key forecast at fixed coordinates — no location permission.
     Offline/fetch failure still shows weekday + generic kit.
     If notification permission is already granted, one system
     notification per day may show while the page is open; a closed
     browser cannot be pushed reliably from a static web app. */
  function weatherEnabled() {
    try { return localStorage.getItem(WEATHER_ENABLED_KEY) !== '0'; }
    catch (e) { return true; }
  }
  function weatherDismissedToday() {
    try {
      return localStorage.getItem(WEATHER_DISMISS_KEY) ===
        dhakaParts(new Date()).dateKey;
    } catch (e) { return false; }
  }
  function renderWeatherToggle() {
    const btn = $('weather-toggle');
    if (!btn) return;
    const on = weatherEnabled();
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = L(on ? 'weather_on' : 'weather_off');
  }
  function renderWeatherCard() {
    renderWeatherNotifBanner();
    const card = $('weather-card');
    if (!card) return;
    renderWeatherToggle();
    if (!weatherEnabled() || weatherDismissedToday() ||
        !state.weather.loaded) {
      card.hidden = true;
      return;
    }
    $('weather-message').textContent =
      formatWeatherMessage(new Date(), state.weather.data, state.lang);
    const icon = card.querySelector('.weather-icon');
    if (icon) {
      const variant = weatherIconVariant(state.weather.data);
      icon.dataset.variant = variant;
      icon.innerHTML = weatherIconHtml(variant);
      if (typeof IntersectionObserver !== 'undefined' && !icon.__wxObserved) {
        icon.__wxObserved = true;
        new IntersectionObserver((entries) => {
          entries.forEach((en) => icon.classList.toggle('wx-paused', !en.isIntersecting));
        }).observe(icon);
      }
    }
    card.hidden = false;
  }
  /* First-open notification permission ask (web v59): a Home banner,
     shown once after login while permission is still 'default' and we
     have never asked. The request only fires from the banner button
     tap (user gesture); allow, deny and পরে all set the asked flag so
     it never nags again — the আপডেট tab toggle / notif enable button
     can still turn it on later. Owner and normal members alike. */
  function weatherNotifAsked() {
    try { return localStorage.getItem(WEATHER_NOTIF_ASKED_KEY) === '1'; }
    catch (e) { return false; }
  }
  function markWeatherNotifAsked() {
    try { localStorage.setItem(WEATHER_NOTIF_ASKED_KEY, '1'); } catch (e) {}
  }
  function renderWeatherNotifBanner() {
    const banner = $('weather-notif-banner');
    if (!banner) return;
    banner.hidden = !(state.session &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default' && !weatherNotifAsked());
  }
  async function enableWeatherNotifications() {
    markWeatherNotifAsked();
    let result = '';
    try {
      if (typeof Notification !== 'undefined' &&
          Notification.permission === 'default') {
        result = await Notification.requestPermission();
      }
    } catch (e) { /* denied/dismissed: banner stays gone, no nag */ }
    renderWeatherNotifBanner();
    const granted = result === 'granted' ||
      (typeof Notification !== 'undefined' &&
        Notification.permission === 'granted');
    if (!granted) return;
    try {
      localStorage.setItem(WEATHER_ENABLED_KEY, '1');
      localStorage.removeItem(WEATHER_DISMISS_KEY);
    } catch (e) {}
    renderWeatherToggle();
    if (state.weather.loaded) {
      renderWeatherCard();
      maybeWeatherNotification();
    } else {
      loadWeatherCard(true);
    }
  }
  function dismissWeatherNotifBanner() {
    markWeatherNotifAsked();
    renderWeatherNotifBanner();
  }
  function maybeWeatherNotification() {
    try {
      if (!weatherEnabled() || weatherDismissedToday()) return;
      if (typeof Notification === 'undefined' ||
          Notification.permission !== 'granted') return;
      const today = dhakaParts(new Date()).dateKey;
      if (localStorage.getItem(WEATHER_NOTIFIED_KEY) === today) return;
      new Notification(L('weather_title'), {
        body: formatWeatherMessage(new Date(), state.weather.data, state.lang)
      });
      localStorage.setItem(WEATHER_NOTIFIED_KEY, today);
    } catch (e) { /* notification is a bonus, never a crash */ }
  }
  function loadWeatherCard(force) {
    return inFlight.run('weather', () => loadWeatherCardOnce(force));
  }
  async function loadWeatherCardOnce(force) {
    renderWeatherToggle();
    if (!weatherEnabled() || weatherDismissedToday()) {
      renderWeatherCard();
      return;
    }
    const today = dhakaParts(new Date()).dateKey;
    try {
      const cached = JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY) || 'null');
      if (!force && cached && cached.dateKey === today && cached.weather) {
        state.weather.data = cached.weather;
        state.weather.loaded = true;
        renderWeatherCard();
        maybeWeatherNotification();
        return;
      }
    } catch (e) {}
    let weather = null;
    try {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        const url = 'https://api.open-meteo.com/v1/forecast?latitude=' +
          WEATHER_LAT + '&longitude=' + WEATHER_LON +
          '&current=temperature_2m,weather_code,wind_speed_10m' +
          '&daily=weather_code,temperature_2m_max,temperature_2m_min,' +
          'precipitation_probability_max,precipitation_sum' +
          '&timezone=Asia%2FDhaka&forecast_days=1';
        const res = await fetch(url, { cache: 'no-store' });
        if (res && res.ok) weather = parseOpenMeteo(await res.json());
      }
    } catch (e) { weather = null; }
    state.weather.data = weather; /* null = offline fallback message */
    state.weather.loaded = true;
    if (weather) {
      try {
        localStorage.setItem(WEATHER_CACHE_KEY,
          JSON.stringify({ dateKey: today, weather }));
      } catch (e) {}
    }
    renderWeatherCard();
    maybeWeatherNotification();
  }
  /* ----- pull-to-refresh (web v51) -----
     Pull down at the very top of a main list/home screen to sync
     Sheet data + profile photos + notifications + weather. Normal
     scroll is untouched: the gesture only arms at scrollTop 0 with
     a clearly vertical pull, and horizontal tab swipe keeps its
     own lock. No extra sync button is added. Cached data is kept
     on failure/offline — the screen never blanks. */
  const PULL_REFRESH_VIEWS = ['home', 'phonebook', 'manage', 'standby',
    'search', 'gallery'];
  let pullState = null;
  function pullIndicator(show, text, spinning) {
    const el = $('pull-refresh-indicator');
    if (!el) return;
    el.hidden = !show;
    if (show) {
      $('pull-refresh-text').textContent = text || '';
      el.classList.toggle('spinning', Boolean(spinning));
    }
  }
  async function refreshAllData() {
    if (state.refreshing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast(L('pull_offline'), 3500);
      return;
    }
    state.refreshing = true;
    pullIndicator(true, L('pull_refreshing'), true);
    let outcome = 'failed';
    try {
      const results = await Promise.allSettled([
        syncNow(true, { quiet: true }),
        syncProfilePhotos(),
        syncNotifications(),
        loadWeatherCard(true),
        loadStandbyLists()
      ]);
      outcome = results[0] && results[0].status === 'fulfilled'
        ? results[0].value : 'failed';
    } catch (e) { outcome = 'failed'; }
    state.refreshing = false;
    pullIndicator(false);
    if (outcome === 'updated') toast(L('pull_done'));
    else if (outcome === 'current') toast(L('data_current'));
    else if (outcome === 'offline') toast(L('pull_offline'), 3500);
    else toast(L(errorMessageKey(classifyError(
      String(outcome).replace(/^failed:?/, '')))) +
      (state.data.members.length
        ? ' ' + L('empty_cached_note') : ''), 4000);
  }
  function pullStart(x, y, target) {
    pullState = null;
    if (!PULL_REFRESH_VIEWS.includes(state.view)) return;
    if (anyOverlayOpen() || state.refreshing) return;
    if (swipeBlockedTarget(target)) return;
    if (target && target.closest &&
        target.closest('button, a, input, textarea, select')) return;
    const scrollTop = window.scrollY ||
      document.documentElement.scrollTop || 0;
    if (scrollTop > 0) return;
    pullState = { x0: x, y0: y, dy: 0, armed: false };
  }
  function pullMove(x, y, event) {
    if (!pullState) return;
    const dx = x - pullState.x0;
    const dy = y - pullState.y0;
    pullState.dy = dy;
    const decision = pullRefreshDecision({
      dy, dx, scrollTop: window.scrollY ||
        document.documentElement.scrollTop || 0,
      view: state.view
    });
    if (decision === 'ignore') {
      if (dy < -8 || Math.abs(dx) > 24) {
        pullState = null;
        pullIndicator(false);
      }
      return;
    }
    pullState.armed = decision === 'refresh';
    if (event && event.preventDefault) event.preventDefault();
    pullIndicator(true,
      L(pullState.armed ? 'pull_release' : 'pull_refreshing'),
      pullState.armed);
  }
  function pullEnd() {
    if (!pullState) return;
    const armed = pullState.armed;
    pullState = null;
    if (armed) refreshAllData();
    else pullIndicator(false);
  }
  function bindPullRefresh() {
    const main = $('main');
    if (!main) return;
    main.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 1) {
        pullStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
      }
    }, { passive: true });
    main.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length === 1) {
        pullMove(e.touches[0].clientX, e.touches[0].clientY, e);
      }
    }, { passive: false });
    main.addEventListener('touchend', pullEnd, { passive: true });
    main.addEventListener('touchcancel', () => {
      pullState = null;
      pullIndicator(false);
    }, { passive: true });
    /* Desktop: mouse drag down from the top works the same way. */
    main.addEventListener('mousedown', (e) => {
      if (e.button === 0) pullStart(e.clientX, e.clientY, e.target);
    });
    main.addEventListener('mousemove', (e) => {
      if (pullState && e.buttons === 1) pullMove(e.clientX, e.clientY, e);
    });
    main.addEventListener('mouseup', pullEnd);
  }
  /* ----- voice search (web v51) -----
     Mic inside the same single search box (member + dialer). Web
     Speech API, bn-BD first; recognised text lands in the box and
     runs the exact same unified search (neat local instant, messy
     auto-AI). Tap again cancels. Unsupported browsers keep a dimmed
     mic that explains plainly on tap — never a crash. */
  function voiceRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }
  function micButton(kind) { return $(kind === 'dialer' ? 'dialer-mic' : 'member-mic'); }
  function setVoiceListening(kind, on) {
    const btn = micButton(kind);
    if (btn) {
      btn.classList.toggle('listening', Boolean(on));
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? L('voice_listening') : L('voice_search'));
    }
    if (on) toast(L('voice_listening'), 2500);
  }
  function applyVoiceQuery(kind, text) {
    const q = String(text || '').trim();
    if (!q) return;
    if (kind === 'dialer') {
      state.dialerQuery = q;
      $('dialer-digits').value = q;
      renderDialer();
    } else {
      state.memberQuery = q; state.memberShown = 60;
      $('member-search').value = q;
      $('member-search-clear').hidden = false;
      renderMembers(); renderRecent();
    }
    pushRecent(q);
  }
  function stopVoiceSearch() {
    const rec = state.voice.recognition;
    const kind = state.voice.kind;
    state.voice.recognition = null;
    state.voice.kind = null;
    if (kind) setVoiceListening(kind, false);
    if (rec) { try { rec.stop(); } catch (e) {} }
  }
  function startVoiceSearch(kind) {
    if (state.voice.recognition) { stopVoiceSearch(); return; }
    const Ctor = voiceRecognitionCtor();
    if (!Ctor) { toast(L('voice_unsupported'), 3500); return; }
    let rec;
    try { rec = new Ctor(); } catch (e) { toast(L('voice_unsupported'), 3500); return; }
    rec.lang = voiceLangFor(state.lang);
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    state.voice.recognition = rec;
    state.voice.kind = kind;
    rec.onresult = (event) => {
      const text = voiceTranscriptFromEvent(event);
      if (text) applyVoiceQuery(kind, text);
    };
    rec.onerror = (event) => {
      const err = event && event.error ? String(event.error) : '';
      if (err === 'not-allowed' || err === 'service-not-allowed') toast(L('voice_denied'), 3500);
      else if (err !== 'aborted') toast(L('voice_no_speech'), 3000);
    };
    rec.onend = () => {
      if (state.voice.recognition === rec) {
        state.voice.recognition = null;
        state.voice.kind = null;
        setVoiceListening(kind, false);
      }
    };
    setVoiceListening(kind, true);
    try { rec.start(); } catch (e) {
      state.voice.recognition = null; state.voice.kind = null;
      setVoiceListening(kind, false);
      toast(L('voice_unsupported'), 3500);
    }
  }
  function refreshMicSupport() {
    const supported = Boolean(voiceRecognitionCtor());
    ['member', 'dialer'].forEach((kind) => {
      const btn = micButton(kind);
      if (btn) btn.classList.toggle('unsupported', !supported);
    });
  }
  /* ----- favourites (web v51, আপডেট tab) -----
     Brush numbers on this device only (localStorage), keyed per
     logged-in brush; works offline. Star on member card / dialer
     result toggles; the list lives in the আপডেট tab. */
  function loadFavourites() {
    try {
      const raw = localStorage.getItem(favouritesKey(state.session && state.session.brush));
      state.favourites.list = normalizeFavourites(JSON.parse(raw || '[]'));
    } catch (e) { state.favourites.list = []; }
    return state.favourites.list;
  }
  function saveFavourites() {
    try {
      localStorage.setItem(favouritesKey(state.session && state.session.brush),
        JSON.stringify(normalizeFavourites(state.favourites.list)));
    } catch (e) {}
  }
  function isFavourite(brush) {
    return state.favourites.list.includes(digitsOnly(brush || ''));
  }
  function favStarButton(m) {
    if (!m || !digitsOnly(m.brush)) return '';
    const active = isFavourite(m.brush);
    return `<button type="button" class="fav-star-btn${active ? ' active' : ''}" data-fav-brush="${esc(digitsOnly(m.brush))}" aria-pressed="${active ? 'true' : 'false'}" aria-label="${esc(L(active ? 'favourite_remove' : 'favourite_add'))}"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg></button>`;
  }
  function toggleFavouriteBrush(brush, el) {
    const was = isFavourite(brush);
    state.favourites.list = toggleFavourite(state.favourites.list, brush);
    saveFavourites();
    toast(L(was ? 'favourite_removed' : 'favourite_added'));
    renderFavourites();
    if (el) {
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
      setTimeout(() => el.classList.remove('pop'), 500);
    }
    /* Refresh star states in place without losing scroll/search. */
    document.querySelectorAll('[data-fav-brush]').forEach((el) => {
      const active = isFavourite(el.getAttribute('data-fav-brush'));
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
      el.setAttribute('aria-label', L(active ? 'favourite_remove' : 'favourite_add'));
    });
  }
  function bindFavStars(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('[data-fav-brush]').forEach((el) => {
      if (el.__favBound) return;
      el.__favBound = true;
      el.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        toggleFavouriteBrush(el.getAttribute('data-fav-brush'), el);
      });
    });
  }
  function renderFavourites() {
    const list = $('favourites-list');
    if (!list) return;
    const members = favouriteMembers(state.data.members, state.favourites.list,
      state.favourites.query);
    const sub = $('favourites-sub');
    if (sub) sub.textContent = state.favourites.list.length
      ? L('favourites_count', { n: D(state.favourites.list.length) })
      : L('favourites_sub');
    const search = $('favourites-search');
    if (search) search.hidden = state.favourites.list.length <= 6;
    const empty = $('favourites-empty');
    if (empty) {
      empty.hidden = members.length !== 0;
      if (!members.length) {
        const hasQuery = Boolean(state.favourites.query &&
          state.favourites.query.trim());
        empty.innerHTML = emptyCard('favourites',
          hasQuery ? 'no_match_badge' : 'empty_favourites_title',
          { hasQuery, compact: true });
        bindEmptyAction(empty, {
          'clear-search': () => {
            state.favourites.query = '';
            const fs = $('favourites-search');
            if (fs) fs.value = '';
            renderFavourites();
          }
        });
      }
    }
    list.innerHTML = members.map((m) => {
      const sub2 = [rankBrushLabel(m), m.comp, (m.phones || [])[0] || '']
        .filter(Boolean).join(' · ');
      const call = m.phones && m.phones.length
        ? `<a class="call-circle" href="tel:${esc(m.phones[0])}" aria-label="${esc(L('aria_call'))}">${callSvg}</a>` : '';
      return `<div class="fav-row"${longPressAttrs(m.fullName, (m.phones || [])[0] || '', formatMemberCopyInfo(m))}>${memberAvatar(m)}` +
        `<button type="button" class="fav-row-main" data-fav-open="${esc(digitsOnly(m.brush))}">` +
        `<span class="compact-name">${esc(m.fullName || L('no_name'))}</span>` +
        `<span class="compact-sub">${esc(sub2)}</span></button>` +
        `${copyInfoCircle(formatMemberCopyInfo(m))}${call}${favStarButton(m)}</div>`;
    }).join('');
    bindCopyButtons(list);
    list.querySelectorAll('[data-fav-open]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-fav-open');
        $('member-search').value = q;
        state.memberQuery = q; state.memberShown = 60; state.memberFilter = 'ALL';
        $('member-search-clear').hidden = !q;
        renderFilters(); renderMembers();
        goto('search');
      });
    });
  }
  /* ----- AI transport (web v49) -----
     POST JSON as text/plain: Apps Script cannot answer a CORS
     preflight, so application/json would fail in the browser.
     Body carries ONLY the current query/pasted text plus brush/lang
     for rate limiting (anonymous device id only if brush absent).
     Member data and search history are never sent. */
  async function aiRequest(action, query, extra) {
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'unavailable' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: 'offline' };
    }
    const brush = state.session ? digitsOnly(state.session.brush || '') : '';
    const body = { action, query: String(query || ''), brush, lang: state.lang };
    /* Extra fields are whitelisted by the caller (ai_application sends
       only type + applicant name/company — never mobile/BP;
       ai_law_tutor sends law/app-facts context + claimed role).
       Member mobiles/BP/personal data are never sent to AI. */
    if (extra && typeof extra === 'object') {
      ['type', 'name', 'company'].forEach((k) => {
        if (extra[k] != null) body[k] = String(extra[k]).slice(0, 120);
      });
      if (extra.context != null) {
        body.context = lawStripPersonal(String(extra.context))
          .slice(0, LAW_AI_CONTEXT_MAX);
      }
      if (extra.mode != null) body.mode = String(extra.mode).slice(0, 20);
      if (extra.role != null) body.role = String(extra.role).slice(0, 20);
    }
    /* Owner/admin session token (if usable) lets the server verify
       the role; a claimed role alone is never trusted server-side. */
    try {
      if (typeof sessionTokenRec !== 'undefined' && sessionTokenRec &&
          state.session &&
          sessionTokenUsable(sessionTokenRec, state.session.brush)) {
        body.session_token = sessionTokenRec.token;
      }
    } catch (e) {}
    if (!brush) body.device = statsDeviceId();
    /* Hard timeout: a hung network must never leave the UI loading
       forever (owner: AI কাজ করছে না). 25s, then a plain Bengali
       timeout message with the local results still on screen. */
    const ctrl = typeof AbortController !== 'undefined'
      ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 25000) : null;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined
      });
      const data = await res.json();
      return data && typeof data === 'object' ? data : { ok: false, error: 'unavailable' };
    } catch (e) {
      return { ok: false,
        error: e && e.name === 'AbortError' ? 'timeout' : 'unavailable' };
    } finally { if (timer) clearTimeout(timer); }
  }
  function aiErrorText(data) {
    if (data && data.error === 'quota') return L('ai_quota');
    if (data && data.error === 'offline') return L('ai_offline');
    if (data && data.error === 'timeout') return L('ai_timeout');
    if (data && data.error === 'bad_query') return L('ai_qa_bad');
    if (data && data.message_bn && state.lang === 'bn') return String(data.message_bn);
    return L('ai_search_failed');
  }
  function readAiIntentCache() {
    try {
      const v = JSON.parse(localStorage.getItem(AI_INTENT_CACHE_KEY) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (e) { return {}; }
  }
  function cacheAiIntent(query, intent) {
    try {
      const cache = readAiIntentCache();
      cache[query.toLowerCase()] = intent;
      const keys = Object.keys(cache);
      if (keys.length > 40) keys.slice(0, keys.length - 40).forEach((k) => delete cache[k]);
      localStorage.setItem(AI_INTENT_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}
  }
  function aiEnabledNow() { return aiConfig(state.control, state.lang).enabled; }
  function renderAiChrome() {
    const cfg = aiConfig(state.control, state.lang);
    const card = $('ai-qa-card');
    if (card) card.hidden = !cfg.enabled;
    if ($('ai-qa-title')) $('ai-qa-title').textContent = cfg.title;
    if ($('ai-qa-sub')) $('ai-qa-sub').textContent = cfg.sub;
    if (!cfg.enabled) {
      if ($('ai-member-suggest')) $('ai-member-suggest').innerHTML = '';
      if ($('ai-dialer-suggest')) $('ai-dialer-suggest').innerHTML = '';
    }
  }
  function aiSuggestionRow(r) {
    if (r.kind === 'emergency') {
      const e = r.emergency;
      const call = e.number
        ? `<a class="call-circle" href="tel:${esc(e.number)}" aria-label="${L('aria_call')}">${callSvg}</a>` : '';
      return `<div class="compact-row">${policeAvatarHtml(null)}<span class="compact-main"><span class="compact-name">${esc(e.title || '')}</span><span class="compact-sub">${esc([L('emergency_section'), e.number || ''].filter(Boolean).join(' · '))}</span></span>${copyInfoCircle(formatEmergencyCopyInfo(e))}${call}</div>`;
    }
    return compactRow(r);
  }
  /* Suggestions merge into the same result list area, labelled
     "AI সাজেশন", deduped against the local results already shown.
     A small plain note (searching / offline / quota) sits in the same
     place — no separate bar, button or retry. */
  function renderAiSuggestions(kind) {
    const slot = state.ai[kind];
    const box = $(kind === 'member' ? 'ai-member-suggest' : 'ai-dialer-suggest');
    if (!box) return;
    const note = slot.note
      ? `<p class="ai-search-note" role="status">${esc(slot.note)}</p>` : '';
    if (!slot.results.length) {
      box.innerHTML = note + (skeletonDecision(slot.loading, false) === 'skeleton'
        ? skeletonHtml('row', 2, L('ai_searching')) : '');
      return;
    }
    const understood = slot.intent && slot.intent.corrected_query &&
        slot.intent.corrected_query.toLowerCase() !== slot.query.toLowerCase()
      ? `<span class="ai-suggest-understood">${esc(L('ai_understood', { q: slot.intent.corrected_query }))}</span>` : '';
    box.innerHTML = note + `<div class="ai-suggest"><div class="ai-suggest-head">` +
      `<span class="ai-suggest-badge">${esc(L('ai_suggestion'))}</span>${understood}</div>` +
      `<div class="card-list">${slot.results.map(aiSuggestionRow).join('')}</div></div>`;
    bindCopyButtons(box);
  }
  function aiMergedResults(slot, intent) {
    return mergeAiSuggestions(slot.localResults || [],
      searchByAiIntent(
        Object.assign({}, state.data, { emergency: getEmergencyList() }),
        state.phonebook.data, getEmergencyList(), intent, 12), 6);
  }
  async function runAiSearch(kind, query) {
    const slot = state.ai[kind];
    const q = String(query || '').trim();
    if (!q || !aiEnabledNow()) return;
    if (slot.loading && slot.query === q) return;
    slot.query = q;
    slot.failed = false;
    const cached = readAiIntentCache()[q.toLowerCase()];
    if (cached) {
      slot.intent = normalizeAiIntent(cached);
      slot.results = aiMergedResults(slot, cached);
      slot.note = '';
      renderAiSuggestions(kind);
      return;
    }
    slot.loading = true;
    slot.note = L('ai_searching');
    renderAiSuggestions(kind);
    const data = await aiRequest('ai_search', q);
    slot.loading = false;
    if (slot.query !== q) return; /* query moved on meanwhile */
    if (data && data.ok && data.intent) {
      cacheAiIntent(q, data.intent);
      slot.intent = normalizeAiIntent(data.intent);
      if (slot.intent.emergency && !state.phonebook.data) ensurePhonebookData();
      slot.results = aiMergedResults(slot, data.intent);
      slot.note = '';
    } else {
      /* Offline/quota/error: local results stay, one small plain note,
         no retry button. The same query is not retried on re-render. */
      slot.results = [];
      slot.failed = true;
      slot.note = aiErrorText(data);
    }
    renderAiSuggestions(kind);
  }
  /* Called on every typing render, after local results are already on
     screen (local search is never slowed). Debounced 800ms, intent
     cached on-device, so quota is spent only on a settled messy query. */
  function scheduleAiSearch(kind, query, localCount, localResults) {
    const slot = state.ai[kind];
    if (slot.timer) { clearTimeout(slot.timer); slot.timer = null; }
    slot.localResults = Array.isArray(localResults) ? localResults : [];
    const q = String(query || '').trim();
    if (!q || !aiEnabledNow()) {
      slot.query = ''; slot.intent = null; slot.results = []; slot.note = '';
      slot.failed = false;
      renderAiSuggestions(kind);
      return;
    }
    if (slot.query === q && slot.intent) {
      slot.results = aiMergedResults(slot, slot.intent);
      renderAiSuggestions(kind);
      return;
    }
    if (slot.query === q && (slot.loading || slot.failed)) return;
    if (!shouldUseAiSearch(q, localCount, slot.localResults)) {
      if (slot.query !== q) {
        slot.query = q; slot.intent = null; slot.failed = false;
        slot.results = []; slot.note = ''; renderAiSuggestions(kind);
      }
      return;
    }
    slot.timer = setTimeout(() => runAiSearch(kind, q), 800);
  }
  /* ----- AI Q&A (আপডেট tab, one entry) ----- */
  function readAiChat() {
    try { return normalizeAiChat(JSON.parse(localStorage.getItem(AI_CHAT_KEY) || '[]')); }
    catch (e) { return []; }
  }
  function saveAiChat(list) {
    try { localStorage.setItem(AI_CHAT_KEY, JSON.stringify(normalizeAiChat(list))); } catch (e) {}
  }
  function renderAiQa() {
    const box = $('ai-qa-messages');
    if (!box) return;
    const chat = state.ai.qa.chat;
    const starters = $('ai-qa-starters');
    if (starters) {
      starters.innerHTML = [1, 2, 3, 4].map((n) =>
        `<button type="button" class="chip" data-ai-starter="${esc(L('ai_starter' + n))}">${esc(L('ai_starter' + n))}</button>`).join('');
      starters.querySelectorAll('[data-ai-starter]').forEach((el) => {
        el.addEventListener('click', () => askAiQa(el.getAttribute('data-ai-starter')));
      });
    }
    if (!chat.length && !state.ai.qa.loading) {
      box.innerHTML = `<div class="ai-qa-msg ai">${esc(L('ai_qa_empty'))}</div>`;
      return;
    }
    box.innerHTML = chat.map((m, i) => {
      let extra = '';
      if (m.error) {
        extra = `<button type="button" class="ai-qa-retry" data-ai-retry="${i}">${esc(L('ai_qa_retry'))}</button>`;
      } else if (m.localQuery) {
        extra = `<button type="button" class="ai-qa-open-search" data-ai-open-search="${esc(m.localQuery)}">${esc(L('ai_qa_open_search'))}</button>`;
      }
      const tw = m.role === 'ai' && state.ai.qa.twIndex === i &&
        state.ai.qa.twCount < m.text.length;
      const shown = tw ? m.text.slice(0, state.ai.qa.twCount) : m.text;
      const src = (m.sources && m.sources.length && !tw)
        ? `<div class="law-ai-sources">${esc(state.lang === 'en' ? 'Sources (app lessons): ' : 'সূত্র (অ্যাপের পাঠ): ')}${m.sources.map((x) => esc(x)).join(' · ')}</div>`
        : '';
      return `<div class="ai-qa-msg ${m.role}${m.error ? ' error' : ''}${tw ? ' typewriting' : ''}"${tw ? ` data-tw="1" aria-label="${esc(m.text)}" title="${esc(m.text)}"` : ''}>${esc(shown)}${tw ? '<span class="tw-caret" aria-hidden="true"></span>' : ''}${src}${extra}</div>`;
    }).join('') + (state.ai.qa.loading
      ? `<div class="ai-qa-msg ai">${esc(L('ai_qa_thinking'))}</div>` : '');
    box.querySelectorAll('[data-ai-retry]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-ai-retry'));
        for (let i = idx - 1; i >= 0; i--) {
          if (chat[i].role === 'user') { askAiQa(chat[i].text, true); return; }
        }
      });
    });
    box.querySelectorAll('[data-ai-open-search]').forEach((el) => {
      el.addEventListener('click', () => {
        const q = el.getAttribute('data-ai-open-search');
        $('member-search').value = q; state.memberQuery = q; state.memberShown = 60;
        $('member-search-clear').hidden = !q;
        goto('search');
        renderMembers();
      });
    });
    box.querySelectorAll('[data-tw]').forEach((el) => {
      el.addEventListener('click', () => finishTypewriter());
    });
    box.scrollTop = box.scrollHeight;
  }
  function finishTypewriter() {
    if (state.ai.qa.twTimer) clearInterval(state.ai.qa.twTimer);
    state.ai.qa.twTimer = null;
    state.ai.qa.twIndex = -1;
    state.ai.qa.twCount = 0;
    renderAiQa();
  }
  function startTypewriter(index, text) {
    if (reducedMotion() || !text || text.length < 24) return;
    state.ai.qa.twIndex = index;
    state.ai.qa.twCount = 0;
    const step = Math.max(3, Math.ceil(text.length / 28)); /* done in ~0.7s */
    state.ai.qa.twTimer = setInterval(() => {
      state.ai.qa.twCount += step;
      if (state.ai.qa.twCount >= text.length) { finishTypewriter(); return; }
      renderAiQa();
    }, 24);
    renderAiQa();
  }
  function aiRoleNow() {
    if (isOwnerSession(state.session)) return 'OWNER';
    return state.role === 'ADMIN' ? 'ADMIN' : 'MEMBER';
  }
  function lawLocalBundle() {
    const data = lawData();
    return { members: state.data.members || [],
      drivers: state.data.drivers || [],
      officers: state.data.officers || [],
      emergency: getEmergencyList(),
      phonebook: state.phonebook.data || null,
      lessons: data.lessons || [], mcqs: data.mcqs || [],
      categories: data.categories || [] };
  }
  /* Law/support question -> ai_law_tutor with grounded context;
     old server (bad_action) -> ai_qa fallback with embedded excerpt
     (honest: may still refuse law until server v9 is redeployed). */
  async function askLawTutor(q, lesson) {
    const data = lawData();
    const built = lawBuildAiContext(q, data, lesson, aiRoleNow(), {
      members: (state.data.members || []).length,
      drivers: (state.data.drivers || []).length,
      officers: (state.data.officers || []).length });
    let res = await aiRequest('ai_law_tutor', q,
      { context: built.context, mode: 'law', role: aiRoleNow() });
    if (res && res.error === 'bad_action') {
      res = await aiRequest('ai_qa',
        lawAiFallbackQuery(q, lesson, built.context, state.lang),
        { mode: 'law', role: aiRoleNow() });
    }
    return { data: res, sources: built.sources };
  }
  function lawSourcesText(sources) {
    return (sources || []).map((x) =>
      x.title + (x.reference ? ' — ' + x.reference : '')).filter(Boolean);
  }
  async function askAiQa(rawQuestion, isRetry) {
    const q = String(rawQuestion || '').trim();
    if (!q || state.ai.qa.loading || !aiEnabledNow()) return;
    if (!isRetry) {
      state.ai.qa.chat = addAiChatMessage(state.ai.qa.chat, 'user', q);
      saveAiChat(state.ai.qa.chat);
    }
    /* Local-first: person/number/emergency/phonebook/app-count
       questions are answered from this phone's data, never sent
       to AI (member mobiles/BP stay on-device). */
    const local = lawLocalAnswer(q, lawLocalBundle(), state.lang);
    if (local) {
      state.ai.qa.chat = addAiChatMessage(state.ai.qa.chat, 'ai', local.text);
      state.ai.qa.chat[state.ai.qa.chat.length - 1].localQuery = q;
      saveAiChat(state.ai.qa.chat);
      renderAiQa();
      return;
    }
    state.ai.qa.loading = true;
    renderAiQa();
    /* Law + app-support questions go to the grounded tutor;
       plain app-use questions keep ai_qa. */
    let data; let sources = [];
    if (lawQuestionLikely(q) ||
        /(সমস্যা|হচ্ছে না|পারছি না|লগইন|সিঙ্ক|আপডেট|ছবি|নোটিফিকেশন|অফলাইন|ব্যাক|problem|login|sync|update)/i.test(q)) {
      const r = await askLawTutor(q, null);
      data = r.data; sources = lawSourcesText(r.sources);
    } else {
      data = await aiRequest('ai_qa', q);
    }
    state.ai.qa.loading = false;
    if (data && data.ok && String(data.answer || '').trim()) {
      state.ai.qa.chat = addAiChatMessage(state.ai.qa.chat, 'ai',
        String(data.answer).trim(), { sources });
    } else {
      const text = data && data.error === 'quota' ? L('ai_quota')
        : data && data.error === 'offline' ? L('ai_offline')
        : data && data.error === 'timeout' ? L('ai_timeout')
        : data && data.error === 'bad_query' ? L('ai_qa_bad')
        : (data && data.message_bn && state.lang === 'bn')
          ? String(data.message_bn) : L('ai_qa_failed');
      state.ai.qa.chat = addAiChatMessage(state.ai.qa.chat, 'ai', text, { error: true });
    }
    saveAiChat(state.ai.qa.chat);
    renderAiQa();
    if (data && data.ok && String(data.answer || '').trim()) {
      startTypewriter(state.ai.qa.chat.length - 1, String(data.answer).trim());
    }
  }
  /* ----- AI standby list parsing ----- */
  function renderAiStandbyPreview() {
    const box = $('ai-standby-preview');
    if (!box) return;
    const preview = state.ai.standby.preview;
    if (!preview) { box.innerHTML = ''; return; }
    const ready = preview.entries.filter((e) => e.matched).length;
    const rows = preview.entries.map((e, i) => {
      if (e.matched && e.member) {
        const sub = [L('session_rank_brush', { brush: D(brushKey(e.member.brush)) }),
          e.member.comp || '', e.nameMismatch ? L('ai_standby_mismatch') : '']
          .filter(Boolean).join(' · ');
        return `<div class="ai-standby-row"><span class="standby-serial">${esc(D(i + 1))}</span>${memberAvatar(e.member)}` +
          `<span class="ai-standby-main"><span class="ai-standby-name">${esc(e.member.fullName || '')}</span>` +
          `<span class="ai-standby-sub">${esc(sub)}</span></span>` +
          `<button type="button" class="ai-standby-remove" data-ai-sb-remove="${i}">${esc(L('ai_standby_remove'))}</button></div>`;
      }
      const label = [e.brush ? L('session_rank_brush', { brush: D(e.brush) }) : '', e.name]
        .filter(Boolean).join(' ') || e.raw || '—';
      const candidates = (e.candidates || []).length
        ? `<span class="ai-standby-candidates">${e.candidates.map((m) =>
            `<button type="button" class="chip" data-ai-sb-pick="${i}" data-brush="${esc(brushKey(m.brush))}">${esc(m.fullName || '')} · ${esc(L('session_rank_brush', { brush: D(brushKey(m.brush)) }))}</button>`).join('')}</span>`
        : '';
      return `<div class="ai-standby-row unmatched"><span class="standby-serial">${esc(D(i + 1))}</span>` +
        `<span class="ai-standby-main"><span class="ai-standby-name">${esc(label)}</span>` +
        `<span class="ai-standby-unmatched-label">${esc(L(e.ambiguous ? 'ai_standby_ambiguous' : 'ai_standby_unmatched'))}</span>${candidates}</span>` +
        `<button type="button" class="ai-standby-remove" data-ai-sb-remove="${i}">${esc(L('ai_standby_remove'))}</button></div>`;
    }).join('');
    /* Neat local preview (no note) gets a plain on-phone label with
       no internet/AI wording; the fallback label is only for when
       AI was actually needed but unavailable (note present). While
       an AI call is in flight the local preview shows at once with
       the working line, and confirm/remove/pick wait for it. */
    const sourceKey = preview.pending ? 'ai_standby_working'
      : preview.source === 'ai' ? 'ai_standby_source_ai'
      : preview.note ? 'ai_standby_source_local' : 'ai_standby_source_local_neat';
    box.innerHTML = `<div class="info-card ai-standby-card">` +
      `<h3>${esc(L('ai_standby_preview'))} · ${esc(L('ai_standby_ready', { n: D(ready) }))}</h3>` +
      `<p class="ai-standby-source">${esc(L(sourceKey))}</p>` +
      (preview.note ? `<p class="ai-standby-source">${esc(preview.note)}</p>` : '') +
      rows +
      `<button type="button" id="ai-standby-copy" class="copy-all-btn ai-standby-copy">${copySvg}${esc(L('copy_list', { h: standbyHeaderText(), n: D(preview.entries.length) }))}</button>` +
      `<button type="button" id="ai-standby-confirm" class="gradient-btn grad-indigo ai-standby-confirm" ${preview.entries.length && !preview.pending ? '' : 'disabled'}>${esc(L('ai_standby_confirm'))}</button></div>`;
    box.querySelectorAll('[data-ai-sb-remove]').forEach((el) => {
      el.addEventListener('click', () => {
        if (preview.pending) return;
        preview.entries.splice(Number(el.getAttribute('data-ai-sb-remove')), 1);
        if (!preview.entries.length) state.ai.standby.preview = null;
        renderAiStandbyPreview();
      });
    });
    box.querySelectorAll('[data-ai-sb-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        if (preview.pending) return;
        const idx = Number(el.getAttribute('data-ai-sb-pick'));
        const member = state.data.members.find((m) => brushKey(m.brush) === el.getAttribute('data-brush'));
        if (member && preview.entries[idx]) {
          preview.entries[idx] = Object.assign({}, preview.entries[idx],
            { member, matched: true, ambiguous: false, candidates: [] });
          renderAiStandbyPreview();
        }
      });
    });
    const copyBtn = $('ai-standby-copy');
    if (copyBtn) copyBtn.addEventListener('click', () => {
      copyText(standbyPreviewCopyText(standbyHeaderText(), preview.entries),
        L('list_copied'));
    });
    const confirm = $('ai-standby-confirm');
    if (confirm) confirm.addEventListener('click', confirmAiStandby);
  }
  function confirmAiStandby() {
    const preview = state.ai.standby.preview;
    if (!preview || preview.pending) return;
    const brushes = [];
    for (const e of preview.entries) {
      const b = e.matched && e.member
        ? brushKey(e.member.brush) : digitsOnly(e.brush || '');
      if (b && !brushes.includes(b)) brushes.push(b);
    }
    if (!preview.entries.length) return;
    /* Fill the existing builder: Save-for-all selection + the brush
       input, so Save/WhatsApp share work exactly as before.
       Unmatched entries stay in the result marked নম্বর নেই —
       never dropped, copy always copies the whole list. */
    state.standbySaved.selected = brushes;
    $('standby-input').value = brushes.join(', ');
    state.standbyResults = preview.entries.map((e, i) => {
      const bodyText = standbyPreviewEntryBody(e);
      return { orderOneBased: i + 1,
        brushDigits: e.matched && e.member
          ? brushKey(e.member.brush) : digitsOnly(e.brush || ''),
        member: e.matched ? e.member : null,
        formattedLineWithoutNumber: bodyText,
        fullCopyLine: (i + 1) + '. ' + bodyText };
    });
    state.ai.standby.preview = null;
    renderAiStandbyPreview();
    renderStandby();
    toast(L('ai_standby_done'));
    const saveCard = document.querySelector('.standby-save-card');
    if (saveCard && saveCard.scrollIntoView) saveCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  /* One input, one create button (web v50): a neat brush list in
     any separator style builds locally and instantly — no AI call,
     no processing label, works offline. All matched -> generate
     directly; some unknown -> local preview immediately (unmatched
     marked, fix/remove), still no AI/net. Only genuinely messy
     input (unresolved/ambiguous/mismatched names, unparsed words)
     auto-calls AI; the local-matched preview shows at once and the
     processing label appears only while that AI call is in flight.
     Offline/quota/error falls back to the local parse with a plain
     note. Input is never blanked or dropped. */
  async function createStandbyList() {
    const text = $('standby-input').value.trim();
    if (!text) { toast(L('ai_standby_empty')); return; }
    if (state.ai.standby.loading) return;
    const analysis = analyzeStandbyInput(text, state.data.members);
    if (!analysis.needsAi) {
      if (!analysis.entries.length) { toast(L('ai_standby_none')); return; }
      /* Direct result with the copy button ALWAYS present: a wrong
         brush stays in the list marked নম্বর নেই instead of forcing
         a preview without copy (owner order 2026-12-30). */
      state.ai.standby.preview = null;
      renderAiStandbyPreview();
      state.standbySaved.selected = analysis.codes.slice();
      state.standbyResults = analysis.matched.map((e, i) => {
        const bodyText = standbyPreviewEntryBody(e);
        return { orderOneBased: i + 1,
          brushDigits: e.matched && e.member
            ? brushKey(e.member.brush) : digitsOnly(e.brush || ''),
          member: e.matched ? e.member : null,
          formattedLineWithoutNumber: bodyText,
          fullCopyLine: (i + 1) + '. ' + bodyText };
      });
      renderStandby();
      return;
    }
    const btn = $('standby-generate');
    const willCallAi = aiEnabledNow() &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);
    state.ai.standby.loading = true;
    if (btn) {
      btn.disabled = true;
      if (willCallAi) btn.textContent = L('ai_standby_working');
    }
    if (analysis.matched.length) {
      state.ai.standby.preview = { source: 'local', note: '', text,
        entries: analysis.matched, pending: willCallAi };
      renderAiStandbyPreview();
    }
    let entries = null;
    let source = 'local';
    let note = '';
    if (aiEnabledNow()) {
      const data = await aiRequest('ai_standby_parse', text);
      if (data && data.ok && Array.isArray(data.entries) && data.entries.length) {
        entries = matchStandbyEntries(
          normalizeStandbyEntries(data.entries), state.data.members);
        source = 'ai';
      } else {
        note = (data && !data.ok && data.error && data.error !== 'unavailable')
          ? aiErrorText(data) : L('standby_ai_fallback');
      }
    } else {
      note = L('standby_ai_fallback');
    }
    /* Merge with the local parse (or use it alone on fallback) so
       nobody the AI missed is silently dropped. */
    entries = entries
      ? mergeStandbyPreview(analysis.matched, entries)
      : analysis.matched;
    state.ai.standby.loading = false;
    if (btn) btn.disabled = false;
    renderStandby();
    if (!entries.length) {
      state.ai.standby.preview = null;
      renderAiStandbyPreview();
      toast(L('ai_standby_none'));
      return;
    }
    state.ai.standby.preview = { source, note, text, entries };
    renderAiStandbyPreview();
    const box = $('ai-standby-preview');
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  /* ----- shared card pieces ----- */
  /* Copy-information: the copy chip beside a number copies the whole
     formatted info block (data-copy-info), not just the number.
     Plain data-copy stays for raw numbers / e-mail-only chips. */
  function copyInfoChip(infoText) {
    return `<button type="button" class="mini-chip" data-copy-info="${esc(infoText)}" aria-label="${esc(L('copy_info'))}" title="${esc(L('copy_info'))}">${copySvg}${L('copy')}</button>`;
  }
  function copyInfoButton(infoText, cls) {
    return `<button type="button" class="${cls || 'copy-info-btn'}" data-copy-info="${esc(infoText)}">${copySvg}${L('copy_info')}</button>`;
  }
  function copyInfoCircle(infoText) {
    return `<button type="button" class="copy-circle" data-copy-info="${esc(infoText)}" aria-label="${esc(L('copy_info'))}" title="${esc(L('copy_info'))}">${copySvg}</button>`;
  }
  /* Green WhatsApp icon beside the copy chip on a phone row;
     opens the WhatsApp chat for that exact number (BD mobiles only). */
  function whatsappChip(phone) {
    const d = digitsOnly(phone);
    const local = d.startsWith('880') ? '0' + d.slice(3) : d;
    if (!/^01\d{9}$/.test(local)) return '';
    return `<a class="mini-chip whatsapp-chip" href="https://wa.me/${whatsappNumber(phone)}" target="_blank" rel="noopener" aria-label="WhatsApp" title="WhatsApp">${whatsappSvg}</a>`;
  }
  function phoneBox(phones, infoText) {
    if (!phones || phones.length === 0) {
      return '<div class="phone-box"><div class="phone-box-label">' + L('mobile_label') + '</div><span class="no-phone">' + L('no_number') + '</span></div>';
    }
    const rows = phones.map((p) =>
      `<div class="phone-row"><span class="phone-num">${esc(p)}</span>` +
      whatsappChip(p) +
      (infoText ? copyInfoChip(infoText)
        : `<button type="button" class="mini-chip" data-copy="${esc(p)}">${copySvg}${L('copy')}</button>`) +
      `<a class="mini-chip call" href="tel:${esc(p)}">${callSvg}${L('call')}</a></div>`
    ).join('');
    return `<div class="phone-box"><div class="phone-box-label">${L('mobile_label')}</div>${rows}</div>`;
  }
  function bindCopyButtons(root) {
    bindFavStars(root);
    root.querySelectorAll('[data-copy]').forEach((b) => {
      b.addEventListener('click', () => copyText(b.getAttribute('data-copy'), L('number_copied')));
    });
    root.querySelectorAll('[data-copy-info]').forEach((b) => {
      b.addEventListener('click', () => copyText(b.getAttribute('data-copy-info'), L('info_copied')));
    });
  }
  function rankBrushLabel(m) {
    // The constable number IS the brush number — always shown combined, e.g. কং/৯৪৫২.
    if (m.brush) return m.rank ? m.rank + '/' + D(m.brush) : D(m.brush);
    return m.rank || '—';
  }
  function memberCard(m) {
    /* Profile card option 4 (owner-chosen 2026-12-26, demo
       dmp-profile-phone-demos.jpg rightmost phone; v71 profile
       background image): centred circular photo/initials avatar, big
       name, কং line in indigo, four soft pastel info tiles
       (কোম্পানী lavender / রক্তের গ্রুপ soft pink / মোবাইল soft
       mint / যোগদান soft cream; বিপি নম্বর soft blue tile when
       present, as it was shown before), কল করুন / WhatsApp /
       কপি buttons, soft company card at the bottom. Every field
       and action of the previous card is kept: photo/initials,
       name, rank/কং + batch, company, blood, BP, join date, ALL
       phone numbers (first in the tile + buttons, each extra
       number its own call/WhatsApp/copy row), favourite star,
       long-press menu, copy-info. */
    const info = formatMemberCopyInfo(m);
    const phones = (m.phones || []).filter(Boolean);
    const firstPhone = phones[0] || '';
    const rankLine = smartBadgeText(rankBrushLabel(m), m, state.lang);
    const company = companyDisplay(m.comp);
    const blood = String(m.blood || '').trim();
    const bpDigits = digitsOnly(m.bp || '');
    const joined = String(m.joinDate || '').trim();
    const batchCore = batchCoreText(m.batchTag);
    const tiles = profile4Tiles([
      company ? profile4Tile(L('company_label'), company, 't-lav') : '',
      blood ? profile4Tile(L('blood_label'), blood, 't-pink') : '',
      profile4Tile(L('mobile_label'), firstPhone || L('no_number'), 't-mint'),
      joined ? profile4Tile(L('joined_label'), D(joined), 't-cream')
        : batchCore ? profile4Tile(L('batch_label'),
            '(' + D(batchCore) + ')', 't-cream') : '',
      bpDigits ? profile4Tile(L('bp_label'), D(bpDigits), 't-blue') : ''
    ]);
    const bottomHead = [company, L('profile4_unit')]
      .filter(Boolean).join(' | ');
    return `<article class="card profile4-card"${longPressAttrs(m.fullName, firstPhone, info)}>
      <div class="profile4-main">${favStarButton(m)}
        <div class="profile4-hero">${profile4Circles()}${profile4Avatar(m)}</div>
        <h3 class="profile4-name">${highlightMatch(m.fullName || L('no_name'), state.memberQuery)}</h3>
        ${rankLine ? `<p class="profile4-rank">${esc(rankLine)}</p>` : ''}
        <div class="profile4-tiles">${tiles}</div>
      </div>
      ${profile4NumberCards(phones, info)}
      ${profile4Bottom(bottomHead)}
    </article>`;
  }
  function driverCard(dr) {
    /* Same option-4 design for drivers: initials avatar, name,
       ড্রাইঃ · কোড line in indigo, pastel tiles (ধরন / গাড়ির
       নম্বর / মোবাইল), কল করুন / WhatsApp / কপি, bottom card.
       All numbers keep call/WhatsApp/copy. */
    const info = formatDriverCopyInfo(dr);
    const phones = (dr.phones || []).filter(Boolean);
    const firstPhone = phones[0] || '';
    const rankLine = [L('driver_badge'),
      dr.code ? L('code_label', { c: D(dr.code) }) : '']
      .filter(Boolean).join(' · ');
    const tiles = profile4Tiles([
      dr.type ? profile4Tile(L('driver_type_label'), dr.type, 't-lav') : '',
      dr.code ? profile4Tile(L('vehicle_label'), D(dr.code), 't-pink') : '',
      profile4Tile(L('mobile_label'), firstPhone || L('no_number'), 't-mint')
    ]);
    return `<article class="card profile4-card">
      <div class="profile4-main">
        <div class="profile4-hero">${profile4Circles()}<span class="profile4-avatar-btn profile4-avatar-static" aria-hidden="true"><span class="profile4-avatar-initials">${esc(profileInitials(dr.name) || '?')}</span></span></div>
        <h3 class="profile4-name">${highlightMatch(dr.name || L('no_name'), state.driverQuery)}</h3>
        <p class="profile4-rank">${esc(rankLine)}</p>
        <div class="profile4-tiles">${tiles}</div>
      </div>
      ${profile4NumberCards(phones, info)}
      ${profile4Bottom(L('driver_badge') + ' | ' + L('profile4_unit'))}
    </article>`;
  }
  /* ----- home ----- */
  function renderHome() {
    if (skeletonDecision(!state.dataReady, state.data.members.length > 0) === 'skeleton') {
      $('welcome-counts').innerHTML = skeletonHtml('line', 1, L('loading_info'));
    } else {
      $('welcome-counts').textContent = L('members_drivers_counts', { m: D(state.data.members.length), d: D(state.data.drivers.length) });
    }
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
    return ['lightbox', 'update-dialog', 'welcome-overlay', 'dev-overlay', 'feedback-overlay', 'faq-overlay', 'officer-overlay', 'maintenance-overlay', 'install-guide-overlay']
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
    const reduced = reducedMotion();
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
    const items = buildWelcomeItems(state.control, state.lang);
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
    $('member-filters').innerHTML = memberFilters().map((f) =>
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
    if (skeletonDecision(!state.dataReady, results.length > 0) === 'skeleton') {
      $('member-list').innerHTML = skeletonHtml('member', 3, L('loading_info'));
      $('member-count').textContent = '';
      $('member-more').hidden = true;
      $('member-empty').hidden = true;
      return;
    }
    const shown = results.slice(0, state.memberShown);
    $('member-list').innerHTML = shown.map(memberCard).join('');
    applySearchEntrance($('member-list'),
      'member:' + state.memberQuery + ':' + state.memberFilter);
    bindCopyButtons($('member-list'));
    $('member-count').textContent = L('found_count', { n: D(results.length) });
    const more = $('member-more');
    more.hidden = results.length <= state.memberShown;
    if (!more.hidden) more.textContent = L('show_more', { n: D(results.length - state.memberShown) });
    const memberEmpty = $('member-empty');
    memberEmpty.hidden = results.length !== 0;
    if (!results.length) {
      const hasQuery = Boolean(state.memberQuery.trim()) ||
        state.memberFilter !== 'ALL';
      memberEmpty.innerHTML = emptyCard('members', 'empty_member',
        { hasQuery });
      bindEmptyAction(memberEmpty, {
        'clear-search': () => {
          state.memberQuery = ''; state.memberFilter = 'ALL';
          state.memberShown = 60;
          $('member-search').value = '';
          $('member-search-clear').hidden = true;
          renderFilters(); renderMembers(); renderRecent();
        },
        sync: () => syncNow(true)
      });
    }
    scheduleAiSearch('member', state.memberQuery, results.length,
      results.map((m) => ({ kind: 'member', member: m })));
  }
  /* ----- drivers ----- */
  function renderDrivers() {
    const q = state.driverQuery.trim().toLowerCase();
    const qd = digitsOnly(q);
    const nq = normalizeSearchText(q);
    const list = state.data.drivers.filter((dr) => {
      if (!q) return true;
      return dr.name.toLowerCase().includes(q) || dr.type.toLowerCase().includes(q) ||
        (nq && (normalizeSearchText(dr.name).includes(nq) || normalizeSearchText(dr.type).includes(nq))) ||
        (qd && (digitsOnly(dr.code).includes(qd) || dr.phones.some((p) => digitsOnly(p).includes(qd))));
    });
    if (skeletonDecision(!state.dataReady, list.length > 0) === 'skeleton') {
      $('driver-list').innerHTML = skeletonHtml('member', 3, L('loading_info'));
      $('driver-count').textContent = '';
      $('driver-empty').hidden = true;
      return;
    }
    $('driver-list').innerHTML = list.map(driverCard).join('');
    bindCopyButtons($('driver-list'));
    $('driver-count').textContent = L('found_count', { n: D(list.length) });
    const driverEmpty = $('driver-empty');
    driverEmpty.hidden = list.length !== 0;
    if (!list.length) {
      const hasQuery = Boolean(state.driverQuery.trim());
      driverEmpty.innerHTML = emptyCard('drivers', 'empty_driver',
        { hasQuery });
      bindEmptyAction(driverEmpty, {
        'clear-search': () => {
          state.driverQuery = '';
          $('driver-search').value = '';
          $('driver-search-clear').hidden = true;
          renderDrivers(); renderRecent();
        },
        sync: () => syncNow(true)
      });
    }
  }
  /* ----- officers ----- */
  function renderOfficers() {
    const q = state.officerQuery.trim().toLowerCase();
    const qd = digitsOnly(q);
    const nq = normalizeSearchText(q);
    const list = state.data.officers.filter((o) => {
      if (!q) return true;
      return o.name.toLowerCase().includes(q) || o.designationAndPosting.toLowerCase().includes(q) ||
        (nq && (normalizeSearchText(o.name).includes(nq) || normalizeSearchText(o.designationAndPosting).includes(nq))) ||
        o.bcsBatch.includes(q) || (qd && normalizeDigits(o.bcsBatch).includes(qd));
    });
    if (skeletonDecision(!state.dataReady, list.length > 0) === 'skeleton') {
      $('officer-list').innerHTML = skeletonHtml('row', 5, L('loading_info'));
      $('officer-count').textContent = '';
      $('officer-empty').hidden = true;
      return;
    }
    $('officer-list').innerHTML = list.map((o) =>
      `<button type="button" class="card officer-card" data-officer="${esc(o.id)}">
        ${policeAvatarHtml(o.designationAndPosting, 'avatar-md')}
        <span class="officer-main">
          <span class="officer-name">${esc(o.name)}</span> <span class="officer-serial-num">#${esc(D(o.serial))}</span><br>
          ${o.bcsBatch ? `<span class="officer-badge">${esc(L('bcs_badge', { b: D(o.bcsBatch) }))}</span>` : ''}
          <span class="officer-post">${esc(o.designationAndPosting)}</span>
          <span class="officer-details-link">${L('officer_details')}</span>
        </span>
      </button>`
    ).join('');
    $('officer-list').querySelectorAll('[data-officer]').forEach((el) => {
      el.addEventListener('click', () => openOfficer(el.getAttribute('data-officer')));
    });
    $('officer-count').textContent = L('officers_count', { n: D(list.length) });
    const officerEmpty = $('officer-empty');
    officerEmpty.hidden = list.length !== 0;
    if (!list.length) {
      const hasQuery = Boolean(state.officerQuery.trim());
      officerEmpty.innerHTML = emptyCard('officers', 'empty_officer',
        { hasQuery });
      bindEmptyAction(officerEmpty, {
        'clear-search': () => {
          state.officerQuery = '';
          $('officer-search').value = '';
          $('officer-search-clear').hidden = true;
          renderOfficers();
        },
        sync: () => syncNow(true)
      });
    }
  }
  function openOfficer(id) {
    const o = state.data.officers.find((x) => x.id === id);
    if (!o) return;
    $('officer-modal-serial').innerHTML = '<span class="profile4-avatar-btn profile4-avatar-static" aria-hidden="true"><span class="profile4-avatar-initials">' + esc(profileInitials(o.name) || '?') + '</span></span>';
    $('officer-modal-kicker').textContent = L('officer_kicker', { n: D(o.serial) }) + (o.bcsBatch ? L('officer_bcs_suffix', { b: D(o.bcsBatch) }) : '');
    $('officer-modal-name').textContent = o.name;
    $('officer-modal-name2').textContent = o.name;
    $('officer-modal-batch').textContent = o.bcsBatch ? L('officer_batch_value', { b: D(o.bcsBatch) }) : '—';
    $('officer-modal-post').textContent = o.designationAndPosting || '—';
    const officerCopyBtn = $('officer-copy-info');
    if (officerCopyBtn) {
      officerCopyBtn.setAttribute('data-copy-info', formatOfficerCopyInfo(o));
      /* onclick (not addEventListener): this static button is re-wired
         on every open and must never stack duplicate handlers. */
      officerCopyBtn.onclick = () => copyText(officerCopyBtn.getAttribute('data-copy-info'), L('info_copied'));
    }
    openDialog('officer-overlay');
  }
  /* ----- gallery ----- */
  function openLightbox(i) {
    const g = GALLERY[i]; if (!g) return;
    /* Double-tap on the already-open photo: no second instance. */
    if (!$('lightbox').hidden && state.lightboxIndex === i) return;
    state.lightboxIndex = i;
    $('lightbox-img').src = g.src; $('lightbox-img').alt = g.desc; $('lightbox-cap').textContent = g.headline;
    resetLightboxZoom();
    openDialog('lightbox');
  }
  function closeLightbox() { resetLightboxZoom(); closeDialog('lightbox'); }
  let lbZoom = { scale: 1, x: 0, y: 0 };
  function applyLightboxZoom() {
    const img = $('lightbox-img');
    img.style.transform = lbZoom.scale > 1
      ? 'translate3d(' + lbZoom.x + 'px,' + lbZoom.y + 'px,0) scale(' + lbZoom.scale + ')'
      : '';
    img.classList.toggle('lb-zoomed', lbZoom.scale > 1);
  }
  function resetLightboxZoom() {
    lbZoom = { scale: 1, x: 0, y: 0 };
    const img = $('lightbox-img');
    if (img) { img.style.transform = ''; img.classList.remove('lb-zoomed'); }
  }
  function stepLightbox(dir) {
    const cur = GALLERY[state.lightboxIndex]; if (!cur) return;
    const sameCat = GALLERY.map((g, i) => i).filter((i) => (GALLERY[i].category || 'গ্যালারি') === (cur.category || 'গ্যালারি'));
    const pos = sameCat.indexOf(state.lightboxIndex);
    const next = sameCat[((pos + dir) % sameCat.length + sameCat.length) % sameCat.length];
    state.lightboxIndex = next;
    const g = GALLERY[next];
    const img = $('lightbox-img');
    img.src = g.src; img.alt = g.desc; $('lightbox-cap').textContent = g.headline;
    resetLightboxZoom();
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
          <img src="${g.src}" alt="${esc(g.desc)}" loading="lazy" decoding="async" style="aspect-ratio:${g.ratio}">
          <div class="mag-photo-overlay"><h3 class="mag-headline">${esc(g.headline)}</h3><p class="mag-overlay-sub">${esc(g.overlay)}</p></div>
        </div>
        <div class="mag-chips">${g.chips.map((c) => `<span class="mag-chip">${esc(c)}</span>`).join('')}</div>
        <p class="mag-lead">${esc(g.lead)}</p>
        <div class="mag-body">${g.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        ${g.quote ? `<div class="mag-quote">${esc(g.quote)}</div>` : ''}
        <button type="button" class="mag-zoom-btn" data-gal="${i}">${zoomSvg}${L('view_large')}</button>
      </article>`;
    const open = state.gallery.openCategory;
    if (!GALLERY.length || !galleryCategories().length) {
      $('gallery-list').innerHTML =
        emptyCard('gallery', 'empty_gallery_title', {});
      return;
    }
    if (open && galleryCategories().includes(open)) {
      $('gallery-list').innerHTML =
        `<button type="button" class="em-back-chip" data-gal-back="1">${L('all_categories')}</button>` +
        `<h3 class="gallery-cat-title">${esc(open)}</h3>` +
        GALLERY.map((g, i) => ((g.category || 'গ্যালারি') === open ? card(g, i) : '')).join('');
    } else {
      state.gallery.openCategory = null;
      const CAT_SUB_BN = { "DMP": "ঢাকা মেট্রোপলিটন পুলিশ, ঢাকা", "POM EAST": "ঢাকা মেট্রোপলিটন পুলিশ", "PHQ": "পুলিশ হেডকোয়ার্টার্স, ঢাকা", "SRB": "স্পেশাল রেসপন্স ব্যাটালিয়ন", "CID": "অপরাধ তদন্ত বিভাগ, বাংলাদেশ পুলিশ", "SB": "স্পেশাল ব্রাঞ্চ, বাংলাদেশ পুলিশ", "APBn": "আর্মড পুলিশ ব্যাটালিয়ন, বাংলাদেশ পুলিশ", "PBI": "পুলিশ ব্যুরো অব ইনভেস্টিগেশন", "ATU": "অ্যান্টি টেররিজম ইউনিট (সন্ত্রাসবিরোধী ইউনিট)", "Tourist Police": "ট্যুরিস্ট পুলিশ", "Highway Police": "হাইওয়ে পুলিশ — বাংলাদেশ পুলিশ", "River Police": "নৌ পুলিশ — বাংলাদেশ পুলিশ", "Railway Police": "রেলওয়ে পুলিশ — বাংলাদেশ পুলিশ", "BPA": "বাংলাদেশ পুলিশ একাডেমি, সারদা", "RAJARBAG": "রাজারবাগ পুলিশ লাইন্স, ঢাকা" };
      const CAT_SUB = state.lang === 'en' ? GALLERY_CATEGORY_SUB_EN : CAT_SUB_BN;
      $('gallery-list').innerHTML = '<div class="gal-cat-list">' + galleryCategories().map((cat) => {
        const items = GALLERY.filter((g) => (g.category || 'গ্যালারি') === cat);
        const cover = items[0];
        return `<button type="button" class="gal-cat-card" data-gal-cat="${esc(cat)}">
          <img src="${cover.src}" alt="${esc(cover.desc)}" loading="lazy" decoding="async">
          <span class="gal-cat-shade"></span>
          <span class="gal-cat-text"><span class="gal-cat-name">${esc(cat)}</span>${CAT_SUB[cat] ? `<span class="gal-cat-sub">${esc(CAT_SUB[cat])}</span>` : ''}</span>
        </button>`;
      }).join('') + '</div>';
    }
    $('gallery-list').querySelectorAll('[data-gal]').forEach((el) => {
      el.addEventListener('click', () => openLightbox(Number(el.getAttribute('data-gal'))));
    });
    $('gallery-list').querySelectorAll('[data-gal-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        const cat = el.getAttribute('data-gal-cat');
        if (state.gallery.openCategory === cat &&
            location.hash === galleryCategoryHash(cat)) return;
        state.gallery.openCategory = cat;
        setHash(galleryCategoryHash(cat));
      });
    });
    $('gallery-list').querySelectorAll('[data-gal-back]').forEach((el) => {
      el.addEventListener('click', galleryBack);
    });
  }
  /* ----- dialer ----- */
  function dialerMatches(query) {
    return searchDialerAll(
      Object.assign({}, state.data, { emergency: getEmergencyList() }),
      state.phonebook.data, query);
  }
  function dialerSourceLabel(kind) {
    return L(kind === 'member' ? 'dialer_source_member'
      : kind === 'driver' ? 'dialer_source_driver'
      : kind === 'emergency' ? 'emergency_section' : 'dialer_source_phonebook');
  }
  function matchHeroCard(match, digits) {
    if (match.kind === 'member') {
      const m = match.member;
      const pair = rankAccentPair(m.rank);
      const sub = [rankBrushLabel(m), m.blood ? L('blood_prefix', { b: m.blood }) : '', m.comp].filter(Boolean).join(' · ');
      const info = formatMemberCopyInfo(m);
      const callRow = m.phones.length
        ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(m.phones[0])}">${callSvg}${L('call_with_num', { n: esc(m.phones[0]) })}</a>${copyInfoButton(info, 'match-copy-btn')}</div>`
        : '<p class="no-phone-note">' + L('no_mobile_member') + '</p>' + `<div class="match-call-row">${copyInfoButton(info, 'match-copy-btn')}</div>`;
      return `<article class="card match-hero"${longPressAttrs(m.fullName, (m.phones || [])[0] || '', info)}>
        <div class="card-top">${memberAvatar(m, 'avatar-md')}<span class="match-badge">${starSvg}${dialerSourceLabel(match.kind)}</span>${favStarButton(m)}</div>
        <h3 class="card-name">${highlightMatch(m.fullName || L('no_name'), state.dialerQuery)}</h3>
        <p class="match-sub">${esc(sub)}</p>
        ${phoneBox(m.phones, info)}${callRow}
      </article>`;
    }
    if (match.kind === 'emergency') {
      const e = match.emergency;
      const info = formatEmergencyCopyInfo(e);
      const callRow = e.number
        ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(e.number)}">${callSvg}${L('call_with_num', { n: esc(e.number) })}</a>${copyInfoButton(info, 'match-copy-btn')}</div>`
        : `<div class="match-call-row">${copyInfoButton(info, 'match-copy-btn')}</div>`;
      return `<article class="card match-hero">
        <div class="card-top">${policeAvatarHtml(null, 'avatar-md')}<span class="match-badge">${starSvg}${dialerSourceLabel(match.kind)}</span></div>
        <h3 class="card-name">${esc(e.title || '')}</h3>
        <p class="match-sub">${esc(e.category || '')}</p>
        ${phoneBox(e.number ? [e.number] : [], info)}${callRow}
      </article>`;
    }
    if (match.kind === 'phonebook') {
      const e = match.entry;
      const path = state.phonebook.data && state.phonebook.data.paths[e.pathIdx];
      const sub = path ? (state.lang === 'en' ? (path.en || path.bn) : path.bn) : '';
      const info = formatPhonebookCopyInfo(e, path);
      const callRow = e.phones.length
        ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(e.phones[0])}">${callSvg}${L('call_with_num', { n: esc(e.phones[0]) })}</a>${copyInfoButton(info, 'match-copy-btn')}</div>`
        : `<div class="match-call-row">${copyInfoButton(info, 'match-copy-btn')}</div>`;
      return `<article class="card match-hero">
        <div class="card-top">${policeAvatarHtml(null, 'avatar-md')}<span class="match-badge">${starSvg}${dialerSourceLabel(match.kind)}</span></div>
        <h3 class="card-name">${esc(state.lang === 'en' ? (e.titleEn || e.titleBn) : e.titleBn)}</h3>
        <p class="match-sub">${esc(sub)}</p>
        ${phoneBox(e.phones, info)}${callRow}
      </article>`;
    }
    const dr = match.driver;
    const info = formatDriverCopyInfo(dr);
    const callRow = dr.phones.length
      ? `<div class="match-call-row"><a class="match-call-btn" href="tel:${esc(dr.phones[0])}">${callSvg}${L('call_with_num', { n: esc(dr.phones[0]) })}</a>${copyInfoButton(info, 'match-copy-btn')}</div>`
      : '<p class="no-phone-note">' + L('no_mobile_driver') + '</p>' + `<div class="match-call-row">${copyInfoButton(info, 'match-copy-btn')}</div>`;
    return `<article class="card match-hero">
      <div class="card-top">${policeAvatarHtml(null, 'avatar-md')}<span class="match-badge">${starSvg}${dialerSourceLabel(match.kind)}</span></div>
      <h3 class="card-name">${esc(dr.name || L('no_name'))}</h3>
      <p class="match-sub">${esc(L('driver_sub', { c: D(dr.code) }))}${dr.type ? ' · ' + esc(dr.type) : ''}</p>
      ${phoneBox(dr.phones, info)}${callRow}
    </article>`;
  }
  function compactRow(match) {
    if (match.kind === 'emergency') return aiSuggestionRow(match);
    if (match.kind === 'member') {
      const m = match.member;
      const pair = rankAccentPair(m.rank);
      const sub = [dialerSourceLabel('member'), rankBrushLabel(m), m.comp].filter(Boolean).join(' · ');
      const call = m.phones.length ? `<a class="call-circle" href="tel:${esc(m.phones[0])}" aria-label="${L('aria_call')}">${callSvg}</a>` : '';
      return `<div class="compact-row"${longPressAttrs(m.fullName, (m.phones || [])[0] || '', formatMemberCopyInfo(m))}>${memberAvatar(m)}<span class="compact-main"><span class="compact-name">${highlightMatch(m.fullName || L('no_name'), state.dialerQuery)}</span><span class="compact-sub">${esc(sub)}</span></span>${favStarButton(m)}${copyInfoCircle(formatMemberCopyInfo(m))}${call}</div>`;
    }
    if (match.kind === 'phonebook') {
      const e = match.entry;
      const path = state.phonebook.data && state.phonebook.data.paths[e.pathIdx];
      const sub = [dialerSourceLabel('phonebook'), path ? (state.lang === 'en' ? (path.en || path.bn) : path.bn) : '', e.phones[0] || ''].filter(Boolean).join(' · ');
      const call = e.phones.length ? `<a class="call-circle" href="tel:${esc(e.phones[0])}" aria-label="${L('aria_call')}">${callSvg}</a>` : '';
      return `<div class="compact-row">${policeAvatarHtml(null)}<span class="compact-main"><span class="compact-name">${esc(state.lang === 'en' ? (e.titleEn || e.titleBn) : e.titleBn)}</span><span class="compact-sub">${esc(sub)}</span></span>${copyInfoCircle(formatPhonebookCopyInfo(e, path))}${call}</div>`;
    }
    const dr = match.driver;
    const call = dr.phones.length ? `<a class="call-circle" href="tel:${esc(dr.phones[0])}" aria-label="${L('aria_call')}">${callSvg}</a>` : '';
    return `<div class="compact-row">${policeAvatarHtml(null)}<span class="compact-main"><span class="compact-name">${esc(dr.name || L('no_name'))}</span><span class="compact-sub">${esc(dialerSourceLabel('driver') + ' · ' + L('compact_driver_sub', { c: D(dr.code) }))}</span></span>${copyInfoCircle(formatDriverCopyInfo(dr))}${call}</div>`;
  }
  function renderDialer() {
    const q = state.dialerQuery;
    const d = digitsOnly(q);
    state.dialerDigits = d;
    const input = $('dialer-digits');
    if (input && input.value !== q) input.value = q;
    $('dialer-clear').hidden = !q;
    const callBtn = $('dialer-call');
    if (d) {
      callBtn.classList.remove('disabled'); callBtn.removeAttribute('aria-disabled');
      callBtn.href = 'tel:' + d;
      $('dialer-call-label').textContent = L('call_now_num', { d });
    } else {
      callBtn.classList.add('disabled'); callBtn.setAttribute('aria-disabled', 'true');
      callBtn.href = '#'; $('dialer-call-label').textContent = L('call_now');
    }
    const box = $('dialer-results');
    renderRecent();
    if (!q.trim()) {
      box.innerHTML = `<article class="card idle-card"><span class="idle-card-icon" aria-hidden="true">${callSvg}</span><div class="idle-card-text"><h3>${L('dialer_idle_title')}</h3><p>${L('dialer_idle_body')}</p></div></article>`;
      box.scrollTop = 0;
      scheduleAiSearch('dialer', '', 0);
      return;
    }
    const found = dialerMatches(q);
    const matches = found.results;
    scheduleAiSearch('dialer', q, found.total, found.results);
    const loadingNote = (!state.phonebook.data && state.phonebook.loading)
      ? `<p class="other-matches-head">${L('dialer_loading_phonebook')}</p>` +
        skeletonHtml('row', matches.length ? 1 : 3, L('dialer_loading_phonebook'))
      : '';
    if (matches.length === 0) {
      box.innerHTML = loadingNote + `<article class="card raw-card"><span class="match-badge" style="background:linear-gradient(135deg,var(--amber),var(--orange))">${L('no_match_badge')}</span><p class="match-sub" style="margin-top:10px">${L('no_match_body')}</p><p class="match-sub">${L('empty_search_hint')}</p>${d ? `<p class="raw-digits">${esc(d)}</p><div class="match-call-row"><a class="match-call-btn" href="tel:${esc(d)}">${callSvg}${L('call_with_num', { n: esc(d) })}</a><button type="button" class="match-copy-btn" data-copy="${esc(d)}">${copySvg}${L('copy_number')}</button></div>` : ''}</article>`;
      box.scrollTop = 0;
      bindCopyButtons(box);
      return;
    }
    const [top, ...rest] = matches;
    let html = loadingNote + matchHeroCard(top, d);
    if (rest.length) {
      html += `<p class="other-matches-head">${L('other_matches', { n: D(found.total - 1) })}</p><div class="card-list">${rest.map(compactRow).join('')}</div>`;
      if (found.total > matches.length) {
        html += `<p class="pb-refine">${esc(L('phonebook_refine', { n: D(found.total - matches.length) }))}</p>`;
      }
    }
    box.innerHTML = html;
    applySearchEntrance(box.querySelector('.card-list') || box,
      'dialer:' + q);
    box.scrollTop = 0;
    bindCopyButtons(box);
  }
  /* ----- standby ----- */
  function standbyHeaderText() {
    const label = state.standbyShift === 'night' ? 'NIGHT STANDBY' : 'DAY STANDBY';
    return label + ' - ' + String(state.standbyNumber).padStart(2, '0');
  }
  function renderStandby() {
    renderStandbySelected();
    renderSavedStandbyLists();
    const input = $('standby-input').value;
    const count = parseStandbyTextLocal(input).length;
    $('standby-generate').textContent = state.ai.standby.loading
      ? L('ai_standby_working') : L('generate_btn', { n: D(count) });
    $('standby-number').textContent = D(state.standbyNumber);
    document.querySelectorAll('.shift-chip').forEach((c) => c.classList.toggle('active', c.getAttribute('data-shift') === state.standbyShift));
    const box = $('standby-results');
    if (state.standbyResults == null) { box.innerHTML = ''; return; }
    if (state.standbyResults.length === 0) {
      box.innerHTML = emptyCard('standby', 'standby_empty', {});
      return;
    }
    const pairs = [['#38BDF8', '#3B6EFF'], ['#FFA93B', '#FF6B4A'], ['#33D185', '#11A886'], ['#5D6BFF', '#8B6BFF']];
    const rows = state.standbyResults.map((r, i) => {
      const pair = pairs[i % pairs.length];
      const missing = !r.member;
      const addBtn = missing ? `<button type="button" class="add-missing-btn" data-missing="${esc(r.brushDigits)}">${L('add_missing')}</button>` : '';
      return `<div class="standby-row${missing ? ' missing' : ''}"><span class="standby-serial" style="background:linear-gradient(135deg,${pair[0]},${pair[1]})">${esc(D(r.orderOneBased))}</span><span class="standby-line">${esc(r.formattedLineWithoutNumber).replace(/\n/g, '<br>')}</span>${addBtn}</div>`;
    }).join('');
    box.innerHTML = `<div class="standby-header-card"><div class="standby-header-text"><h3>${esc(standbyHeaderText())}</h3><p>${L('standby_people', { n: D(state.standbyResults.length) })}</p></div><button type="button" class="copy-all-btn" id="standby-copy-all">${copySvg}${esc(L('copy_list', { h: standbyHeaderText(), n: D(state.standbyResults.length) }))}</button></div>${rows}`;
    $('standby-copy-all').addEventListener('click', () => {
      const text = formatStandbyText(standbyHeaderText(), state.standbyResults.map((r) => r.fullCopyLine));
      copyText(text, L('list_copied'));
    });
    box.querySelectorAll('[data-missing]').forEach((b) => {
      b.addEventListener('click', () => {
        const brush = b.getAttribute('data-missing');
        $('member-search').value = brush; state.memberQuery = brush; state.memberShown = 60;
        $('member-search-clear').hidden = false;
        goto('search');
        renderMembers();
        toast(L('add_missing_toast'));
      });
    });
  }
  /* ----- saved standby lists (shared via Apps Script, local fallback) ----- */
  const STANDBY_LOCAL_KEY = 'pomeast_standby_lists_v1';
  function readLocalStandbyLists() {
    try {
      const v = JSON.parse(localStorage.getItem(STANDBY_LOCAL_KEY) || '[]');
      return Array.isArray(v) ? v.map(normalizeStandbyList).filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function persistLocalStandbyLists() {
    try {
      localStorage.setItem(STANDBY_LOCAL_KEY,
        JSON.stringify(state.standbySaved.lists.filter((l) => !l.shared)));
    } catch (e) {}
  }
  function loadStandbyLists() {
    return inFlight.run('standby-lists', () => loadStandbyListsOnce());
  }
  async function loadStandbyListsOnce() {
    state.standbySaved.lists = mergeStandbyLists([], readLocalStandbyLists());
    renderSavedStandbyLists();
    const url = ownerBackendUrl();
    if (!url || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      /* Attempt finished with local lists only: show the real
         empty/error state instead of an endless skeleton. */
      state.standbySaved.loaded = true;
      state.standbySaved.error = url ? 'offline' : 'server';
      renderSavedStandbyLists();
      return;
    }
    try {
      const res = await fetch(url + '?a=standby_list', { cache: 'no-store' });
      if (!res.ok) throw Object.assign(new Error('http'), { status: res.status });
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.lists)) {
        state.standbySaved.lists = mergeStandbyLists(data.lists, readLocalStandbyLists());
        state.standbySaved.loaded = true;
        state.standbySaved.error = '';
        renderSavedStandbyLists();
      } else {
        state.standbySaved.loaded = true;
        state.standbySaved.error = classifyError(data && data.error);
        renderSavedStandbyLists();
      }
    } catch (e) {
      /* Local lists stay on screen; the attempt is over, so an
         empty list shows its error state, not a skeleton. */
      state.standbySaved.loaded = true;
      state.standbySaved.error = classifyError(e,
        typeof navigator === 'undefined' || navigator.onLine !== false);
      renderSavedStandbyLists();
    }
  }
  function renderStandbyPickResults() {
    const box = $('standby-pick-results');
    if (!box) return;
    const q = $('standby-pick-search').value.trim();
    if (!q) { box.innerHTML = ''; box.hidden = true; return; }
    const hits = searchMembers(state.data.members, q)
      .filter((m) => !state.standbySaved.selected.includes(brushKey(m.brush))).slice(0, 8);
    box.hidden = !hits.length;
    box.innerHTML = hits.map((m) =>
      '<button type="button" class="notif-recipient-row" data-standby-add="' + esc(brushKey(m.brush)) + '">' +
        '<span class="notif-recipient-name">' + esc(m.fullName || '') + '</span>' +
        '<span class="notif-recipient-sub">' + esc(L('session_rank_brush', { brush: D(brushKey(m.brush)) })) +
        (m.comp ? ' · ' + esc(m.comp) : '') + '</span></button>').join('');
    box.querySelectorAll('[data-standby-add]').forEach((el) => {
      el.addEventListener('click', () => {
        const brush = el.getAttribute('data-standby-add');
        if (brush && !state.standbySaved.selected.includes(brush)) {
          state.standbySaved.selected.push(brush);
        }
        $('standby-pick-search').value = '';
        box.innerHTML = ''; box.hidden = true;
        renderStandbySelected();
      });
    });
  }
  function renderStandbySelected() {
    const box = $('standby-selected');
    const count = $('standby-selected-count');
    if (!box || !count) return;
    const selected = state.standbySaved.selected;
    count.textContent = L('standby_selected', { n: D(selected.length) });
    const dateInput = $('standby-save-date');
    if (dateInput && !dateInput.value) {
      const now = new Date();
      dateInput.value = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    }
    box.innerHTML = selected.map((brush, i) => {
      const m = state.data.members.find((x) => brushKey(x.brush) === brush);
      return '<div class="standby-row"><span class="standby-serial">' + esc(D(i + 1)) + '</span>' +
        (m ? memberAvatar(m) : '') +
        '<span class="standby-line">' + esc(L('session_rank_brush', { brush: D(brush) })) +
        (m ? ' ' + esc(m.fullName || '') : '') + '</span>' +
        '<button type="button" class="add-missing-btn" data-standby-remove="' + esc(brush) + '">' +
        esc(L('standby_remove')) + '</button></div>';
    }).join('');
    box.querySelectorAll('[data-standby-remove]').forEach((el) => {
      el.addEventListener('click', () => {
        const row = el.closest('.standby-row');
        const brush = el.getAttribute('data-standby-remove');
        const remove = () => {
          state.standbySaved.selected = state.standbySaved.selected
            .filter((b) => b !== brush);
          renderStandbySelected();
        };
        if (row && !reducedMotion()) {
          row.classList.add('row-removing');
          setTimeout(remove, 220);
        } else remove();
      });
    });
  }
  async function saveStandbyList() {
    const sess = state.session;
    if (!sess) return;
    const selected = state.standbySaved.selected.slice();
    if (!selected.length) { toast(L('standby_need_members')); return; }
    const date = $('standby-save-date').value || new Date().toISOString().slice(0, 10);
    const title = $('standby-save-title').value.trim() ||
      autoStandbyTitle(state.standbySaved.lists, date);
    const list = {
      id: 'sb' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      title, date, brushes: selected,
      createdByBrush: brushKey(sess.brush), createdByName: sess.name || '',
      createdAt: new Date().toISOString(), shared: false
    };
    const btn = $('standby-save-btn');
    btn.disabled = true;
    try {
      const url = ownerBackendUrl();
      if (url && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
        const q = new URLSearchParams({
          a: 'standby_save', title: list.title, date: list.date,
          brushes: list.brushes.join(','),
          by_brush: list.createdByBrush, by_name: list.createdByName
        });
        const res = await fetch(url + '?' + q.toString(), { cache: 'no-store' });
        const data = await res.json();
        if (data && data.ok) {
          list.shared = true;
          if (data.id) list.id = String(data.id);
        }
      }
    } catch (e) { /* local fallback below */ } finally { btn.disabled = false; }
    state.standbySaved.lists = mergeStandbyLists(
      list.shared ? [list] : [], [...readLocalStandbyLists(), list]);
    persistLocalStandbyLists();
    state.standbySaved.selected = [];
    $('standby-save-title').value = '';
    renderStandbySelected();
    renderSavedStandbyLists();
    toast(L(list.shared ? 'standby_saved_shared' : 'standby_saved_local'));
  }
  async function deleteStandbyList(id) {
    const list = state.standbySaved.lists.find((l) => l.id === id);
    if (!list || !canDeleteStandbyList(list, state.session, isOwnerSession(state.session))) return;
    if (list.shared) {
      const url = ownerBackendUrl();
      let done = false;
      if (url) {
        try {
          /* Token POST only: owner token deletes anyone's list,
             the creator brush deletes their own (server checks). */
          const data = await backendPost(url, {
            action: 'standby_delete', id: list.id,
            by_brush: brushKey(state.session.brush)
          });
          done = Boolean(data && data.ok);
        } catch (e) { done = false; }
      }
      if (!done) { toast(L('standby_delete_failed')); return; }
    }
    state.standbySaved.lists = state.standbySaved.lists.filter((l) => l.id !== id);
    persistLocalStandbyLists();
    renderSavedStandbyLists();
    toast(L('standby_deleted'));
  }
  function paperFly(fromEl) {
    try {
      if (reducedMotion()) return;
      const rect = fromEl ? fromEl.getBoundingClientRect() : null;
      const paper = document.createElement('div');
      paper.className = 'paper-fly';
      paper.innerHTML = '<span></span><span></span><span></span>';
      paper.style.left = ((rect ? rect.left + rect.width / 2 : innerWidth / 2) - 22) + 'px';
      paper.style.top = ((rect ? rect.top : innerHeight / 2) - 28) + 'px';
      document.body.appendChild(paper);
      requestAnimationFrame(() => paper.classList.add('fly'));
      setTimeout(() => paper.remove(), 900);
    } catch (e) { /* decorative only */ }
  }
  async function shareStandbyList(list, fromEl) {
    paperFly(fromEl);
    const text = formatStandbyListText(list, state.data.members);
    if (navigator.share) {
      try { await navigator.share({ title: list.title, text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(text, L('list_copied'));
  }
  function renderSavedStandbyLists() {
    const box = $('standby-saved-list');
    if (!box) return;
    const query = $('standby-saved-search') ? $('standby-saved-search').value : '';
    const lists = searchStandbyLists(state.standbySaved.lists, query, state.data.members);
    if (!lists.length) {
      const decision = emptyStateDecision(
        !state.standbySaved.loaded, 0,
        query.trim() ? '' : state.standbySaved.error);
      box.innerHTML = decision === 'skeleton'
        ? skeletonHtml('admin', 2, L('loading_info'))
        : decision === 'error'
          ? emptyCard('standby', 'standby_saved_empty',
              { error: state.standbySaved.error, compact: true })
          : emptyCard('standby',
              query.trim() ? 'no_match_badge' : 'empty_standby_saved_title',
              { hasQuery: Boolean(query.trim()), compact: true });
      bindEmptyAction(box, {
        'clear-search': () => {
          const q = $('standby-saved-search');
          if (q) q.value = '';
          renderSavedStandbyLists();
        },
        retry: () => loadStandbyLists()
      });
      return;
    }
    box.innerHTML = lists.map((list) => {
      const membersHtml = list.brushes.map((brush, i) => {
        const m = state.data.members.find((x) => brushKey(x.brush) === brush);
        const phone = m && m.phones && m.phones[0] ? m.phones[0] : '';
        return '<div class="standby-row"><span class="standby-serial">' + esc(D(i + 1)) + '</span>' +
          (m ? memberAvatar(m) : '') +
          '<button type="button" class="standby-member-btn" data-standby-profile="' + esc(brush) + '">' +
            '<span class="standby-line">' +
            esc(standbyEntryBody(m, brush)).replace(/\n/g, '<br>') + '</span>' +
          '</button>' +
          (m ? copyInfoChip(formatMemberCopyInfo(m)) : '') +
          (phone ? '<a class="mini-chip call" href="tel:' + esc(phone) + '">' + callSvg + esc(L('call')) + '</a>' : '') +
          '</div>';
      }).join('');
      const canDelete = canDeleteStandbyList(list, state.session, isOwnerSession(state.session));
      return '<div class="standby-saved-item" data-standby-id="' + esc(list.id) + '">' +
        '<div class="standby-saved-head"><span class="standby-saved-title">' + esc(list.title) + '</span>' +
        (list.shared ? '' : '<span class="standby-local-badge">' + esc(L('standby_local_badge')) + '</span>') + '</div>' +
        '<p class="info-muted">' + esc(D(list.date)) + ' · ' + esc(L('standby_people', { n: D(list.brushes.length) })) +
        (list.createdByName ? ' · ' + esc(L('standby_by', { name: list.createdByName })) : '') + '</p>' +
        membersHtml +
        '<div class="standby-saved-actions">' +
          '<a class="gradient-btn grad-emerald standby-wa-btn" href="' + esc(standbyWhatsAppLink(list, state.data.members)) +
            '" target="_blank" rel="noopener">' + esc(L('standby_whatsapp_btn')) + '</a>' +
          '<button type="button" class="dark-outline-btn" data-standby-share="' + esc(list.id) + '">' + esc(L('standby_share_btn')) + '</button>' +
          '<button type="button" class="dark-outline-btn" data-standby-copy="' + esc(list.id) + '">' + esc(L('copy')) + '</button>' +
          (canDelete ? '<button type="button" class="dark-outline-btn standby-delete-btn" data-standby-delete="' +
            esc(list.id) + '">' + esc(L('standby_delete_btn')) + '</button>' : '') +
        '</div></div>';
    }).join('');
    bindCopyButtons(box);
    box.querySelectorAll('[data-standby-profile]').forEach((el) => {
      el.addEventListener('click', () => {
        const brush = el.getAttribute('data-standby-profile');
        $('member-search').value = brush;
        state.memberQuery = brush;
        state.memberShown = 60;
        $('member-search-clear').hidden = false;
        goto('search');
        renderMembers();
      });
    });
    box.querySelectorAll('[data-standby-share]').forEach((el) => {
      el.addEventListener('click', () => {
        const list = state.standbySaved.lists.find((l) => l.id === el.getAttribute('data-standby-share'));
        if (list) shareStandbyList(list, el);
      });
    });
    box.querySelectorAll('.standby-wa-btn').forEach((el) => {
      el.addEventListener('click', () => paperFly(el));
    });
    box.querySelectorAll('[data-standby-copy]').forEach((el) => {
      el.addEventListener('click', () => {
        const list = state.standbySaved.lists.find((l) => l.id === el.getAttribute('data-standby-copy'));
        if (list) copyText(formatStandbyListText(list, state.data.members), L('list_copied'));
      });
    });
    box.querySelectorAll('[data-standby-delete]').forEach((el) => {
      el.addEventListener('click', () => deleteStandbyList(el.getAttribute('data-standby-delete')));
    });
  }
  /* ----- manage / counts ----- */
  /* Offline banner (stage 6): on every view while there is no
     internet, gone the moment it returns; cached data keeps
     working underneath. Shows the last-sync time too. */
  function renderOfflineBanner() {
    /* Both the app banner and the login-gate copy (login works
       from cache offline, but the user should see that). */
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const show = offlineShowBanner(online);
    const text = L('offline_saved_shown') + ' · ' +
      L('last_sync', { t: state.lastSyncAt ? fmtTime(state.lastSyncAt) : L('never_synced') });
    [['offline-banner', 'offline-banner-text'],
     ['offline-banner-login', 'offline-banner-login-text']].forEach(([bannerId, textId]) => {
      const banner = $(bannerId);
      if (!banner) return;
      banner.hidden = !show;
      if (show) $(textId).textContent = text;
    });
  }
  function renderCounts() {
    $('data-counts').textContent = L('data_counts', { m: D(state.data.members.length), d: D(state.data.drivers.length), o: D(state.data.officers.length) });
    /* Cached vs fresh: old / never-synced cache is labelled. */
    $('last-sync').textContent = L('last_sync', { t: state.lastSyncAt ? fmtTime(state.lastSyncAt) : L('never_synced') }) +
      (offlineIsStale(state.lastSyncAt, Date.now()) ? ' · ' + L('data_stale') : '');
    renderOfflineBanner();
    const c = state.control;
    $('sync-version-line').textContent = syncConfigured()
      ? L('data_version_line', { v: D(c.data_version || 0) }) + (c.updated_at ? L('updated_suffix', { d: D(c.updated_at) }) : '')
      : L('sync_not_configured');
    const ver = $('app-version'); if (ver) ver.textContent = versionLabel(state.lang);
    renderHome();
  }
  function renderAll() {
    renderHome(); renderMembers(); renderDialer(); renderDrivers(); renderOfficers(); renderGallery(); renderStandby(); renderCounts(); renderRecent(); renderAbedonList(); renderFavourites();
  }
  /* ----- abedon (application letters) ----- */
  const ABEDON_GRADS = ['grad-indigo', 'grad-emerald', 'grad-amber', 'grad-purple', 'grad-cyan'];
  const ABEDON_DOC_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>';
  const ABEDON_ARROW = '<svg class="ab-list-arrow" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/></svg>';
  function getApplicationTemplates() {
    return mergeApplicationTemplates(state.abedon.templates, state.abedon.inactiveIds);
  }
  function applicationCardTitle(t) {
    return state.lang === 'en' && t.titleEn ? t.titleEn : t.title;
  }
  function currentTemplate() {
    if (state.abedon.currentId === AI_APPLICATION_TEMPLATE.id) {
      return AI_APPLICATION_TEMPLATE;
    }
    const list = getApplicationTemplates();
    return list.find((t) => t.id === state.abedon.currentId) || list[0] || null;
  }
  function readApplicationsCache() {
    try {
      const raw = localStorage.getItem(APPLICATIONS_CACHE_KEY);
      if (!raw) return null;
      return normalizeApplicationsCache(JSON.parse(raw));
    } catch (e) { return null; }
  }
  function saveApplicationsCache(list, inactiveIds) {
    try {
      localStorage.setItem(APPLICATIONS_CACHE_KEY,
        JSON.stringify({ templates: list, inactiveIds: inactiveIds || [] }));
    } catch (e) {}
  }
  /* Stage 14 (network/battery, Android parity): side downloads
     (applications/texts hourly, emergency 5-min like Android's
     refreshEmergency) instead of three CSV fetches on every app
     open / phonebook visit. Cached copies show instantly;
     manual sync and owner form saves force a refresh. The
     timestamp is marked only on a successful fetch, so a
     failed/offline attempt retries on the next open. */
  const SIDE_SYNC_KEY = 'pomeast_side_sync_v1';
  const SIDE_SYNC_MS = {
    applications: 3600000, texts: 3600000, emergency: 300000, law: 300000
  };
  function sideSyncDue(kind, force) {
    if (force) return true;
    try {
      const raw = JSON.parse(localStorage.getItem(SIDE_SYNC_KEY) || '{}');
      return Date.now() - (Number(raw[kind]) || 0) >= SIDE_SYNC_MS[kind];
    } catch (e) { return true; }
  }
  function markSideSync(kind) {
    try {
      const raw = JSON.parse(localStorage.getItem(SIDE_SYNC_KEY) || '{}');
      raw[kind] = Date.now();
      localStorage.setItem(SIDE_SYNC_KEY, JSON.stringify(raw));
    } catch (e) {}
  }
  function syncApplications(force) {
    if (!sideSyncDue('applications', force)) return Promise.resolve();
    return inFlight.run('applications', () => syncApplicationsOnce());
  }
  async function syncApplicationsOnce() {
    if (!SheetConfig.APPLICATIONS_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.APPLICATIONS_CSV_URL)));
      if (!hasHeaders(headers, ['id', 'title', 'subject', 'body'])) return;
      const parsed = mapApplications(objects);
      const inactiveIds = parsed.inactiveIds || [];
      if (!parsed.length && !inactiveIds.length) return;
      state.abedon.templates = parsed;
      state.abedon.inactiveIds = inactiveIds;
      saveApplicationsCache(parsed, inactiveIds);
      markSideSync('applications');
      renderAbedonList();
      if (state.view === 'abedon-form' && state.abedon.currentId) refreshAbedonForm(false);
    } catch (e) { /* keep cache/fallback templates */ }
  }
  function renderAbedonList() {
    const box = $('abedon-list'); if (!box) return;
    const list = getApplicationTemplates();
    box.innerHTML = (list.length ? '' :
      emptyCard('abedon', 'empty_abedon_title', {})) + list.map((t, i) => `
      <button type="button" class="ab-list-item" data-abedon="${esc(t.id)}">
        <span class="tile-icon ${ABEDON_GRADS[i % ABEDON_GRADS.length]}">${ABEDON_DOC_ICON}</span>
        <span class="ab-list-text">
          <span class="ab-list-title">${esc(applicationCardTitle(t))}</span>
          <span class="ab-list-sub">${esc((state.lang === 'en'
            ? (t.subtitleEn || APPLICATION_SUBTITLES_EN[t.id])
            : (t.subtitle || APPLICATION_SUBTITLES[t.id])) || L('abedon_default_sub'))}</span>
        </span>
        ${ABEDON_ARROW}
      </button>`).join('');
    box.innerHTML += `
      <button type="button" class="ab-list-item ai-abedon-card" data-ai-abedon="1">
        <span class="tile-icon grad-purple">${ABEDON_DOC_ICON}</span>
        <span class="ab-list-text">
          <span class="ab-list-title">${esc(L('ai_abedon_title'))}</span>
          <span class="ab-list-sub">${esc(L('ai_abedon_sub'))}</span>
        </span>
        ${ABEDON_ARROW}
      </button>`;
    box.querySelectorAll('[data-abedon]').forEach((el) => {
      el.addEventListener('click', () => openApplication(el.getAttribute('data-abedon')));
    });
    const aiCard = box.querySelector('[data-ai-abedon]');
    if (aiCard) aiCard.addEventListener('click', openAiApplication);
    bindEmptyAction(box, { sync: () => syncNow(true) });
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
  function t(key) { return resolveText(state.texts, key, state.lang); }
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
  /* Stage 13: set when a stored session is found expired (or a
     pre-stage-13 owner session) at load, so init shows the
     expiry prompt on the login screen once. */
  let sessionExpiredNotice = false;
  /* Wipes session + role + personal unkeyed caches from
     localStorage (LOGOUT_CLEAR_KEYS). Brush-keyed favourites
     and shared directory caches stay. */
  function clearSensitiveStorage() {
    LOGOUT_CLEAR_KEYS.forEach((key) => {
      try { localStorage.removeItem(key); } catch (e) {}
    });
  }
  function readSession() {
    try {
      const v = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (isValidSession(v)) {
        /* Stage 13 expiry revalidation on restore, with the
           best-known (cached) role — an expired session never
           reaches the UI or the saved-screen restore. */
        const status = sessionExpiryStatus(
          v, readCachedRole(v), Date.now());
        if (status === 'valid') return v;
        if (status === 'legacy_stamp') {
          /* Migration: fresh full period from this launch. */
          v.at = Date.now();
          try {
            localStorage.setItem(
              SESSION_KEY, JSON.stringify(minimizeSession(v)));
          } catch (e) {}
          return v;
        }
        /* expired / legacy owner: sign out + prompt. */
        sessionExpiredNotice = true;
        clearSensitiveStorage();
        try {
          sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
        } catch (e) {}
        return null;
      }
      /* Pre-v44 owner-claiming session (no session-version flag):
         drop it so the owner must log in again via the password
         path. Normal members' old sessions pass isValidSession. */
      if (v && typeof v === 'object' && v.number && v.memberId) {
        try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
      }
    } catch (e) {}
    return null;
  }
  const ROLE_CACHE_KEY = 'pomeast_role_cache_v1';
  function readCachedRole(sess) {
    if (!sess) return 'MEMBER';
    if (isOwnerSession(sess)) return 'OWNER';
    try {
      const v = JSON.parse(localStorage.getItem(ROLE_CACHE_KEY) || 'null');
      if (v && v.brush === brushKey(sess.brush)) {
        return reconcileRole(sess, v.role);
      }
    } catch (e) {}
    return 'MEMBER';
  }
  function saveCachedRole(sess, role, permissions) {
    try {
      localStorage.setItem(ROLE_CACHE_KEY, JSON.stringify(
        { brush: brushKey(sess && sess.brush), role,
          permissions: normalizeAdminPermissions(permissions) }));
    } catch (e) {}
  }
  function readCachedPermissions(sess) {
    if (!sess || isOwnerSession(sess)) {
      return defaultAdminPermissions();
    }
    try {
      const v = JSON.parse(localStorage.getItem(ROLE_CACHE_KEY) || 'null');
      if (v && v.brush === brushKey(sess.brush)) {
        return normalizeAdminPermissions(v.permissions);
      }
    } catch (e) {}
    return defaultAdminPermissions();
  }
  /* Stage 12: server session token. sessionStorage ONLY
     (tab-scoped) — see the pure-section honesty note. */
  let sessionTokenRec = null;
  let sessionTokenAttemptedFor = '';
  function loadSessionToken() {
    try {
      const v = JSON.parse(
        sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) || 'null');
      sessionTokenRec = (v && typeof v === 'object') ? v : null;
    } catch (e) { sessionTokenRec = null; }
    return sessionTokenRec;
  }
  function storeSessionToken(rec) {
    sessionTokenRec = rec;
    try {
      if (rec) {
        sessionStorage.setItem(
          SESSION_TOKEN_STORAGE_KEY, JSON.stringify(rec));
      } else {
        sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      }
    } catch (e) { /* in-memory copy still works this tab */ }
  }
  function clearSessionToken() {
    storeSessionToken(null);
    sessionTokenAttemptedFor = '';
  }
  function revokeSessionToken() {
    const rec = sessionTokenRec;
    const url = ownerBackendUrl();
    clearSessionToken();
    if (rec && url && sessionTokenUsable(rec, rec.brush)) {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'session_revoke',
          session_token: rec.token }),
        cache: 'no-store'
      }).catch(() => {});
    }
  }
  loadSessionToken();
  /* Mint/restore the token for an owner/admin session. Stage
     13: inside the token's last hour it is silently re-issued
     (rotation — old token presented so the server revokes it)
     while the session is still valid; a failed refresh keeps
     the still-usable old token. An expired session never mints.
     Silent failure (offline / server not redeployed) keeps
     legacy. */
  async function ensureSessionToken(ownerPassword) {
    const sess = state.session;
    if (!sess) return;
    const role = isOwnerSession(sess) ? 'OWNER' : state.role;
    /* MEMBER tokens exist for law-progress sync only (server v11);
       the server never accepts them for privileged actions. */
    if (role !== 'OWNER' && role !== 'ADMIN' && role !== 'MEMBER') return;
    if (sessionMustSignOut(sess, role, Date.now())) {
      expireSession();
      return;
    }
    const usable = sessionTokenUsable(sessionTokenRec, sess.brush) &&
      sessionTokenRec.role === role;
    if (usable &&
        !sessionTokenNeedsRefresh(sessionTokenRec, sess.brush)) {
      return;
    }
    /* Owner without a usable token can only mint from the login
       password (never stored); a restored owner session with no
       token must log in again for panel actions. Rotation with a
       usable token needs no password. Admin proof is the mobile
       matching the member record (server re-checks roles tab). */
    if (role === 'OWNER' && !usable && !ownerPassword) return;
    const attemptKey = brushKey(sess.brush) + ':' + role + ':' +
      (usable ? Number(sessionTokenRec.expiresAtMs) : 0) + ':' +
      (ownerPassword ? 'pw' : 'rot');
    if (sessionTokenAttemptedFor === attemptKey) return;
    const url = ownerBackendUrl();
    if (!url) return;
    sessionTokenAttemptedFor = attemptKey;
    try {
      const proof = role === 'OWNER'
        ? (usable ? '' : String(ownerPassword || ''))
        : sess.number;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(buildSessionIssueBody(
          sess, proof, usable ? sessionTokenRec.token : null)),
        cache: 'no-store'
      });
      const rec = parseSessionIssue(await res.json(), sess.brush);
      if (rec && state.session &&
          brushKey(state.session.brush) === brushKey(sess.brush)) {
        storeSessionToken(rec);
      }
    } catch (e) { /* panel actions fail plainly; member use fine */ }
  }
  /* POST a backend body with the session token (legacy identity
     stripped by withSessionToken). No legacy retry: server v11
     accepts tokens only, so an auth refusal clears the token and
     the caller shows its plain failure message. */
  async function backendPost(url, body) {
    const sess = state.session;
    const tokenBody = withSessionToken(
      body, sessionTokenRec, sess && sess.brush);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(tokenBody),
      cache: 'no-store'
    });
    const data = await res.json();
    const out = data && typeof data === 'object'
      ? data : { ok: false, error: 'bad_response' };
    if (tokenBody.session_token && isSessionAuthRefusal(out)) {
      clearSessionToken();
    }
    return out;
  }
  function saveSession(sess) {
    state.session = sess;
    state.role = readCachedRole(sess);
    state.adminPermissions = readCachedPermissions(sess);
    roleAttemptedBrush = null;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(minimizeSession(sess))); } catch (e) {}
  }
  function clearSession() {
    revokeSessionToken(); /* stage 12, best effort */
    state.session = null;
    state.role = 'MEMBER';
    state.adminPermissions = defaultAdminPermissions();
    state.admins = null; state.auditEntries = null;
    roleAttemptedBrush = null;
    /* Stage 13: personal caches die with the session (search
       history, AI chat/intent, আবেদন applicant + edits, local
       standby lists, role cache) — in storage and in memory —
       so the next member on this device cannot see them.
       Brush-keyed favourites and shared caches stay. */
    clearSensitiveStorage();
    state.ai.qa.chat = [];
    state.ai.qa.open = false;
    state.abedon.fieldValues = {};
    state.favourites.list = [];
    state.notifications.list = [];
    state.notifications.knownIds = null;
    state.standbySaved.lists = [];
    state.standbySaved.selected = [];
    state.standbySaved.loaded = false;
    /* Stage 8: the saved screen dies with the session — the
       next member starts at Home, never on the previous
       member's screen/queries/scroll (in-page state included,
       so a fresh login cannot rebind them to a new brush). */
    clearSavedUi();
    resetSavedUiFields();
  }
  /* Stage 13: automatic sign-out when the session lifetime is
     over, with the plain expiry prompt on the login screen
     (existing login-error style, Bengali/English). */
  function expireSession() {
    if (!state.session) return;
    sessionExpiredNotice = true;
    clearSession();
    $('login-mobile').value = '';
    $('login-brush').value = '';
    applyLoginGate();
    showSessionExpiredNotice();
    refreshLoginLockUi();
  }
  function showSessionExpiredNotice() {
    const err = $('login-error');
    if (!err) return;
    err.textContent = L('session_expired');
    err.hidden = false;
    const devHint = $('login-error-dev');
    if (devHint) devHint.hidden = true;
  }
  /* Stage 13 tick: revalidate once a minute (and when the tab
     becomes visible again) so an expiry that passes with the
     app open signs out at once; silently refresh the server
     token inside its last hour while the session is valid. */
  function sessionExpiryTick() {
    const sess = state.session;
    if (!sess) return;
    if (sessionMustSignOut(sess, state.role, Date.now())) {
      expireSession();
    } else if (state.role === 'OWNER' || state.role === 'ADMIN') {
      ensureSessionToken();
    }
  }
  setInterval(sessionExpiryTick, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sessionExpiryTick();
    }
  });
  function resetSavedUiFields() {
    state.memberQuery = ''; state.memberFilter = 'ALL';
    state.memberShown = 60; state.driverQuery = '';
    state.officerQuery = ''; state.dialerQuery = '';
    state.phonebook.query = ''; state.phonebook.mainKey = null;
    state.phonebook.trail = []; state.phonebook.exact = false;
    state.emergency.openUnit = null;
    state.gallery.openCategory = null;
    state.abedon.currentId = null;
    state.standbyShift = 'day'; state.standbyNumber = 1;
    state.standbyResults = null;
    state.favourites.open = false; state.favourites.query = '';
    state.ai.qa.open = false; state.notifications.open = false;
    ['member-search', 'driver-search', 'officer-search',
     'dialer-digits', 'phonebook-search', 'standby-input',
     'favourites-search'].forEach((id) => {
      const el = $(id); if (el) el.value = '';
    });
    const favPanel = $('favourites-panel');
    if (favPanel) favPanel.hidden = true;
    const qaPanel = $('ai-qa-panel');
    if (qaPanel) qaPanel.hidden = true;
    currentScrollKey = '#/home';
    replaceHashInPlace('#/home', { depth: 0, rootDepth: 0 });
    showView('home');
    savedScrollMap = {};
    window.scrollTo(0, 0);
  }
  /* ----- saved UI state (stage 8) ----- */
  let savedScrollMap = {};
  let currentScrollKey = '#/home';
  let savedUiTimer = null;
  let pendingStandbyCodes = null;
  function scrollKeyNow() { return location.hash || '#/home'; }
  function captureScroll() {
    const y = window.scrollY ||
      document.documentElement.scrollTop || 0;
    if (y > 0) savedScrollMap[currentScrollKey] = Math.round(y);
    else if (scrollKeyNow() === currentScrollKey) {
      delete savedScrollMap[currentScrollKey];
    }
    /* Route already changed + explicit scroll-to-top (drill-down
       handlers): keep the outgoing route's saved position. */
  }
  function restoreSavedScroll() {
    const y = savedScrollMap[currentScrollKey] || 0;
    window.scrollTo(0, y);
    if (y > 0 && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }
  function saveSavedUi() {
    if (!savedUiSessionRestorable(
      state.session, Date.now(), state.role)) return;
    captureScroll();
    const snap = {
      v: 1,
      brush: brushKey(state.session.brush),
      view: state.view,
      memberQuery: state.memberQuery,
      memberFilter: state.memberFilter,
      memberShown: state.memberShown,
      driverQuery: state.driverQuery,
      officerQuery: state.officerQuery,
      dialerQuery: state.dialerQuery,
      phonebookQuery: state.phonebook.query,
      galleryCategory: state.gallery.openCategory,
      abedonId: state.abedon.currentId,
      standbyInput: $('standby-input') ? $('standby-input').value : '',
      standbyShift: state.standbyShift,
      standbyNumber: state.standbyNumber,
      standbyCodes: state.standbyResults
        ? state.standbyResults.map((r) => r.brushDigits) : [],
      favouritesOpen: state.favourites.open,
      favouritesQuery: state.favourites.query,
      aiQaOpen: state.ai.qa.open,
      notificationsOpen: state.notifications.open,
      scroll: savedScrollMap
    };
    try { sessionStorage.setItem(SAVED_UI_KEY, JSON.stringify(snap)); }
    catch (e) {}
  }
  function scheduleSaveSavedUi() {
    if (savedUiTimer) clearTimeout(savedUiTimer);
    savedUiTimer = setTimeout(saveSavedUi, 350);
  }
  function clearSavedUi() {
    savedScrollMap = {};
    pendingStandbyCodes = null;
    if (savedUiTimer) { clearTimeout(savedUiTimer); savedUiTimer = null; }
    try { sessionStorage.removeItem(SAVED_UI_KEY); } catch (e) {}
  }
  /* Applies the snapshot behind a valid same-brush session only;
     anything else is dropped. Returns the snapshot or null. */
  function restoreSavedUi() {
    let raw = null;
    try {
      raw = JSON.parse(sessionStorage.getItem(SAVED_UI_KEY) || 'null');
    } catch (e) { raw = null; }
    const snap = sanitizeSavedUiState(
      raw, state.session, Date.now(), state.role);
    if (!snap) { clearSavedUi(); return null; }
    state.memberQuery = snap.memberQuery;
    state.memberFilter = snap.memberFilter;
    state.memberShown = snap.memberShown;
    state.driverQuery = snap.driverQuery;
    state.officerQuery = snap.officerQuery;
    state.dialerQuery = snap.dialerQuery;
    state.phonebook.query = snap.phonebookQuery;
    state.gallery.openCategory = snap.galleryCategory;
    state.abedon.currentId = snap.abedonId;
    state.standbyShift = snap.standbyShift;
    state.standbyNumber = snap.standbyNumber;
    pendingStandbyCodes = snap.standbyCodes.length
      ? snap.standbyCodes : null;
    state.favourites.open = snap.favouritesOpen;
    state.favourites.query = snap.favouritesQuery;
    state.ai.qa.open = snap.aiQaOpen;
    state.notifications.open = snap.notificationsOpen;
    savedScrollMap = snap.scroll || {};
    const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
    const setClear = (id, v) => {
      const el = $(id); if (el) el.hidden = !v;
    };
    setVal('member-search', snap.memberQuery);
    setClear('member-search-clear', snap.memberQuery);
    setVal('driver-search', snap.driverQuery);
    setClear('driver-search-clear', snap.driverQuery);
    setVal('officer-search', snap.officerQuery);
    setClear('officer-search-clear', snap.officerQuery);
    setVal('dialer-digits', snap.dialerQuery);
    setVal('phonebook-search', snap.phonebookQuery);
    setClear('phonebook-search-clear', snap.phonebookQuery);
    setVal('standby-input', snap.standbyInput);
    setVal('favourites-search', snap.favouritesQuery);
    const favPanel = $('favourites-panel');
    if (favPanel) favPanel.hidden = !snap.favouritesOpen;
    const favEntry = $('favourites-entry');
    if (favEntry) {
      favEntry.setAttribute('aria-expanded',
        snap.favouritesOpen ? 'true' : 'false');
    }
    const qaPanel = $('ai-qa-panel');
    if (qaPanel) qaPanel.hidden = !snap.aiQaOpen;
    const qaEntry = $('ai-qa-entry');
    if (qaEntry) {
      qaEntry.setAttribute('aria-expanded',
        snap.aiQaOpen ? 'true' : 'false');
    }
    return snap;
  }
  /* Standby results recompute from saved codes once data lands
     (never stored as rows, no AI call on restore). */
  function applyPendingStandbyRestore() {
    if (!pendingStandbyCodes) return;
    const codes = pendingStandbyCodes;
    pendingStandbyCodes = null;
    state.standbySaved.selected = codes.slice();
    state.standbyResults = generateStandbyList(codes, state.data.members);
    renderStandby();
  }
  function bindSavedUi() {
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    const watched = ['member-search', 'driver-search', 'officer-search',
      'dialer-digits', 'phonebook-search', 'standby-input',
      'favourites-search'];
    document.addEventListener('input', (e) => {
      if (e.target && watched.includes(e.target.id)) {
        scheduleSaveSavedUi();
      }
    });
    document.addEventListener('click', scheduleSaveSavedUi);
    window.addEventListener('scroll', () => {
      /* Steady state only: during a route change the outgoing
         position is captured by showView, not overwritten by
         drill-down scroll-to-top handlers. */
      if (scrollKeyNow() === currentScrollKey) {
        captureScroll();
        scheduleSaveSavedUi();
      }
    }, { passive: true });
    window.addEventListener('pagehide', saveSavedUi);
    window.addEventListener('beforeunload', saveSavedUi);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveSavedUi();
    });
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
    err.textContent = mobileBad === 'blocked' ? L('login_blocked')
      : mobileBad ? t('login_error_mobile') : t('login_error');
    err.hidden = false;
    const devHint = $('login-error-dev');
    if (devHint) devHint.hidden = mobileBad === true;
    const card = $('login-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }
  const LOGIN_ATTEMPTS_KEY = 'pomeast_login_attempts_v1';
  function readLoginAttempts() {
    try {
      const v = JSON.parse(localStorage.getItem(LOGIN_ATTEMPTS_KEY) || 'null');
      if (v && typeof v === 'object') return { fails: Number(v.fails) || 0, lockUntil: Number(v.lockUntil) || 0 };
    } catch (e) {}
    return { fails: 0, lockUntil: 0 };
  }
  function saveLoginAttempts(rec) {
    try { localStorage.setItem(LOGIN_ATTEMPTS_KEY, JSON.stringify(rec)); } catch (e) {}
  }
  let loginLockTimer = null;
  function refreshLoginLockUi() {
    const btn = $('login-submit'); if (!btn) return;
    const remaining = loginLockRemainingMs(readLoginAttempts());
    if (loginLockTimer) { clearTimeout(loginLockTimer); loginLockTimer = null; }
    if (remaining > 0) {
      btn.disabled = true;
      const err = $('login-error');
      if (err) { err.textContent = loginWaitMessage(state.lang, remaining); err.hidden = false; }
      const devHint = $('login-error-dev'); if (devHint) devHint.hidden = true;
      loginLockTimer = setTimeout(refreshLoginLockUi, Math.min(1000, remaining));
    } else if (!state.session) {
      btn.disabled = false;
      btn.textContent = t('login_button');
    }
  }
  function noteLoginFailure() {
    const rec = recordLoginFailure(readLoginAttempts());
    saveLoginAttempts(rec);
    if (loginLockRemainingMs(rec) > 0) refreshLoginLockUi();
    return rec;
  }
  function applyLoginGate() {
    $('login-screen').hidden = Boolean(state.session);
    if (!state.session) {
      /* Stage 13: keep the expiry prompt visible until the
         member logs in again (or a login error replaces it). */
      if (sessionExpiredNotice) {
        showSessionExpiredNotice();
      } else {
        const err = $('login-error');
        if (err) err.hidden = true;
        const devHint = $('login-error-dev');
        if (devHint) devHint.hidden = true;
      }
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
      applyLocalMembers();
      return;
    }
    try {
      const fb = await loadFallback();
      if (fb && fb.members && fb.members.length) {
        state.data.members = fb.members;
        applyLocalMembers();
        if (fb.drivers) state.data.drivers = fb.drivers;
        if (fb.officers) state.data.officers = fb.officers;
      }
    } catch (e) {}
  }
  async function submitLogin(ev) {
    ev.preventDefault();
    const btn = $('login-submit');
    if (loginLockRemainingMs(readLoginAttempts()) > 0) { refreshLoginLockUi(); return; }
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = L('verifying');
    try {
      await ensureLocalMembers();
      if (!isValidBdMobile(normalizeMobileInput($('login-mobile').value))) { showLoginError(true); noteLoginFailure(); return; }
      /* Hash the password field for the owner check; normal members
         never need it, and the plain value is never stored. Every
         rejection below shows the same generic mismatch message. */
      const passwordHashHex = await sha256Hex($('login-brush').value);
      const member = findLoginMember(state.data.members, $('login-mobile').value, $('login-brush').value, passwordHashHex);
      /* Owner only: the typed password mints the server token
         once (HTTPS) and is then discarded — never stored. */
      let ownerPassword = member && isAdminNumber($('login-mobile').value)
        ? $('login-brush').value : '';
      if (!member) { showLoginError(false); noteLoginFailure(); return; }
      if (isBlockedBrush(state.control.blocked_brushes, member.brush)) {
        showLoginError('blocked'); noteLoginFailure(); return;
      }
      saveLoginAttempts(recordLoginSuccess());
      const sess = {
        number: normalizeMobileInput($('login-mobile').value),
        name: member.fullName || '',
        brush: digitsOnly(member.brush || ''),
        memberId: member.id,
        sv: SESSION_VERSION,
        at: Date.now()
      };
      sessionExpiredNotice = false;
      saveSession(sess);
      $('login-error').hidden = true;
      $('login-brush').value = '';
      if (ownerPassword) {
        const pw = ownerPassword;
        ownerPassword = '';
        ensureSessionToken(pw);
      }
      applyLoginGate();
      renderNotifications();
      syncNotifications();
      pingLogin(sess);
      showLoginWelcome(sess.name);
      let welcomed = '';
      try { welcomed = localStorage.getItem(WELCOME_KEY) || ''; } catch (e) {}
      if (!welcomed) openDialog('welcome-overlay');
    } finally {
      if (loginLockRemainingMs(readLoginAttempts()) > 0) refreshLoginLockUi();
      else { btn.disabled = false; btn.textContent = t('login_button'); }
    }
  }
  function showLoginWelcome(name) {
    const box = $('login-welcome');
    if (!box) { toast(L('welcome_toast', { name })); return; }
    $('login-welcome-name').textContent = L('welcome_toast', { name });
    box.hidden = false;
    box.classList.remove('show');
    void box.offsetWidth;
    box.classList.add('show');
    const hide = () => { box.hidden = true; box.classList.remove('show'); };
    box.onclick = hide;
    clearTimeout(box._hideTimer);
    box._hideTimer = setTimeout(hide, 1800);
  }
  function doLogout() {
    sessionExpiredNotice = false;
    clearSession();
    $('login-mobile').value = '';
    $('login-brush').value = '';
    applyLoginGate();
    refreshLoginLockUi();
    toast(L('logged_out'));
  }
  function renderSessionArea() {
    const sess = state.session;
    applyOwnerGating();
    renderWeatherNotifBanner();
    loadFavourites(); renderFavourites(); renderMembers(); renderProfileCard();
    if (!sess) { renderNotifications(); return; }
    if (isOwnerSession(sess)) { loadAdminLogins(); renderOwnerControl(); }
    renderNotifications();
  }
  function fmtLoginTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return d.toLocaleString(state.lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return D(d.toLocaleString('en-GB')); }
  }

  let adminLoginsExpanded = false;
  function renderAdminLoginRows(rows) {
    const list = $('admin-logins-list');
    if (!list) return;
    if (!rows.length) {
      list.innerHTML = '<p class="info-muted">' + L('admin_empty') + '</p>';
      return;
    }
    const shown = adminLoginsExpanded ? rows : rows.slice(0, ADMIN_LOGIN_PREVIEW);
    list.innerHTML = shown.map((r, i) =>
      '<button type="button" class="admin-login-row" data-login-idx="' + i + '">' +
        '<span class="admin-login-main"><span class="admin-login-name">' + esc(r.name || '—') + '</span>' +
        '<span class="admin-login-sub">' + esc(L('session_rank_brush', { brush: D(r.brush || '—') })) + ' · ' + esc(r.number || '') + '</span></span>' +
        '<span class="admin-login-meta">' + esc(r.platform || '') + ' · ' + esc(fmtLoginTime(r.last_seen)) + ' · ' + esc(L('admin_login_times', { n: D(r.logins || 0) })) + '</span>' +
      '</button>').join('') +
      (rows.length > ADMIN_LOGIN_PREVIEW
        ? '<button type="button" class="admin-login-more" id="admin-logins-toggle">' +
          esc(adminLoginsExpanded ? L('admin_see_less') : L('admin_see_more') + ' (' + D(rows.length - ADMIN_LOGIN_PREVIEW) + ')') +
          '</button>'
        : '');
    list.querySelectorAll('[data-login-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const row = shown[Number(el.getAttribute('data-login-idx'))];
        const member = findMemberForLogin(state.data.members, row);
        if (!member) { toast(L('admin_profile_missing')); return; }
        const q = digitsOnly(member.brush) || row.number || '';
        $('member-search').value = q;
        state.memberQuery = q;
        state.memberShown = 60;
        state.memberFilter = 'ALL';
        $('member-search-clear').hidden = !q;
        goto('search');
        renderMembers();
      });
    });
    const toggle = $('admin-logins-toggle');
    if (toggle) toggle.addEventListener('click', () => {
      adminLoginsExpanded = !adminLoginsExpanded;
      renderAdminLoginRows(rows);
    });
  }
  function loadAdminLogins() {
    return inFlight.run('admin-logins', () => loadAdminLoginsOnce());
  }
  async function loadAdminLoginsOnce() {
    const meta = $('admin-logins-meta');
    const list = $('admin-logins-list');
    if (!meta || !list || !isOwnerSession(state.session)) return;
    if (!ownerBackendUrl()) {
      meta.textContent = L('admin_not_connected');
      list.innerHTML = '';
      return;
    }
    meta.textContent = L('admin_loading');
    if (skeletonDecision(true,
        Boolean(state.ownerLoginRows && state.ownerLoginRows.length)) === 'skeleton') {
      list.innerHTML = skeletonHtml('admin', 3, L('admin_loading'));
    }
    try {
      /* Server v11 login_list (owner token only) replaces the old
         key-based list on the separate logins backend. */
      const data = await backendPost(ownerBackendUrl(),
        { action: 'login_list' });
      if (!data || !data.ok || !Array.isArray(data.rows)) throw new Error('bad list');
      const rows = sortLoginRows(data.rows);
      state.ownerLoginRows = rows;
      renderOwnerStats();
      const totalLogins = rows.reduce((sum, r) => sum + (Number(r.logins) || 0), 0);
      meta.textContent = L('admin_meta', { r: D(rows.length), t: D(totalLogins) });
      renderAdminLoginRows(rows);
    } catch (e) {
      meta.textContent = L('admin_failed');
      /* Cache-first: a failed refresh keeps the rows on screen. */
      if (state.ownerLoginRows && state.ownerLoginRows.length) {
        renderAdminLoginRows(state.ownerLoginRows);
      } else {
        list.innerHTML = '';
      }
    }
  }

  /* ----- Owner Control (protected owner session only) -----
     Single gating structure: every owner-only block in the markup
     carries data-owner-only and is shown/hidden here from the one
     isOwnerSession check. Each owner action below re-checks the same
     function before touching the backend, and the Apps Script
     re-checks the session token server-side. Future
     controllers only add the attribute + an action with the re-check. */
  let roleAttemptedBrush = null;
  /* Stage 11: ask the server for this session's role (whoami).
     Cached role shows first; the answer confirms or revokes it.
     No answer (offline / server update pending) keeps the cache —
     actions are re-checked server-side, so this only gates display.
     One attempt per brush per page load (login resets it). */
  async function fetchRole() {
    const sess = state.session;
    if (!sess || isOwnerSession(sess)) return;
    const brush = brushKey(sess.brush);
    if (roleAttemptedBrush === brush) return;
    const url = ownerBackendUrl();
    if (!url) return;
    roleAttemptedBrush = brush;
    try {
      const data = await backendPost(url, { action: 'whoami', brush,
        mobile: normalizeMobileInput(sess.number) });
      if (!data || !data.ok) return; /* keep cache */
      if (!state.session || brushKey(state.session.brush) !== brush) return;
      state.role = reconcileRole(sess, data.role);
      /* Old server: no permissions field = all ON (today's caps). */
      state.adminPermissions = normalizeAdminPermissions(
        data.permissions);
      saveCachedRole(sess, state.role, state.adminPermissions);
      /* Stage 13: confirmed ADMIN = 7-day privileged lifetime
         from the login stamp; an older member session signs
         out with the expiry prompt instead of gaining the
         Admin tab on a stale login. */
      if (sessionMustSignOut(sess, state.role, Date.now())) {
        expireSession();
        return;
      }
      if (state.role === 'ADMIN') ensureSessionToken();
      else clearSessionToken();
      applyOwnerGating();
      /* A permission just turned OFF closes its open panel. */
      if (ownerView !== 'closed' && ownerView !== 'menu' &&
          !panelAllowedForRole(state.role, ownerView,
            state.adminPermissions)) {
        showOwnerView('menu', { scroll: false });
      }
      renderOwnerControl();
    } catch (e) { /* offline: keep cached role */ }
  }
  /* POST to the backend; privilege is the session token only. */
  async function rbacRequest(action, payload, asOwner) {
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    const auth = asOwner ? {} : actorFields(state.session);
    try {
      return await backendPost(url,
        Object.assign({ action }, auth, payload || {}));
    } catch (e) { return { ok: false, error: 'network' }; }
  }
  function applyOwnerGating() {
    const owner = isOwnerSession(state.session);
    if (owner) state.role = 'OWNER';
    const panel = state.role !== 'MEMBER';
    if (!owner) {
      /* Stage 6: owner-only cached/in-memory data must not survive
         into a member/admin session (logout or account switch).
         The shared directory cache and local-only data stay. */
      state.ownerLoginRows = null;
      ownerFormRows = null; ownerFormError = ''; ownerFormEditing = null;
      state.admins = null; state.auditEntries = null;
    }
    if (!panel) { ownerFeedbackReports = null; ownerFeedbackError = ''; }
    syncPrimaryTabs();
    /* data-owner-only: Owner alone (notification compose). The
       panel container/nav are data-panel-only (Admin + Owner);
       tiles inside are filtered per panel below. */
    document.querySelectorAll('[data-owner-only]').forEach((el) => { el.hidden = !owner; });
    document.querySelectorAll('[data-panel-only]').forEach((el) => { el.hidden = !panel; });
    document.querySelectorAll('[data-owner-menu]').forEach((el) => {
      el.hidden = !panelAllowedForRole(
        state.role, el.getAttribute('data-owner-menu'),
        state.adminPermissions);
    });
    const admin = state.role === 'ADMIN';
    const navLabel = $('nav-panel-label');
    if (navLabel) navLabel.textContent = L(admin ? 'nav_admin' : 'nav_owner');
    document.querySelectorAll('[data-i18n="owner_control_title"]')
      .forEach((el) => {
        el.textContent = L(admin ? 'admin_control_title' : 'owner_control_title');
      });
    document.querySelectorAll('[data-i18n="owner_control_sub"]')
      .forEach((el) => {
        el.textContent = L(admin ? 'admin_control_sub' : 'owner_control_sub');
      });
    if (state.session && !owner) fetchRole();
    if (state.session && (owner || state.role === 'ADMIN')) {
      ensureSessionToken();
    }
    if (!panel && ownerView !== 'closed') showOwnerView('closed');
    if (!panel && state.view === 'owner') {
      /* Session changed under the Owner view (logout / normal login):
         leave at once — Owner Control must not stay on screen. */
      replaceHashInPlace('#/home', { depth: 0, rootDepth: 0 });
      showView('home');
    } else {
      updateNavIndicator(state.view);
    }
    return owner;
  }

  /* Owner Control navigation: entry -> menu of separate controls ->
     one panel at a time, back returns to the menu. */
  let ownerView = 'closed'; /* closed | menu | panel key */
  function showOwnerView(view, opts) {
    if (view !== 'closed' && view !== 'menu' &&
        !panelAllowedForRole(state.role, view, state.adminPermissions)) view = 'closed';
    if (view === 'menu' && state.role === 'MEMBER') view = 'closed';
    ownerView = view;
    const menu = $('owner-menu');
    if (menu) menu.hidden = view !== 'menu';
    document.querySelectorAll('[data-owner-panel]').forEach((el) => {
      el.hidden = el.getAttribute('data-owner-panel') !== view;
    });
    const entry = $('owner-entry');
    if (entry) entry.setAttribute('aria-expanded', view === 'closed' ? 'false' : 'true');
    if (view !== 'closed') {
      const target = view === 'menu' ? menu
        : document.querySelector('[data-owner-panel="' + view + '"]');
      if (target && target.scrollIntoView && !(opts && opts.scroll === false)) {
        try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {}
      }
    }
    if (view === 'homeloop') {
      homeLoopDraft = parseHomeLoopItems(state.control);
      editingHomeLoopIndex = null;
    }
    if (view === 'dashboard' || view === 'stats' || view === 'logins') {
      loadAdminLogins(); renderOwnerControl();
    } else if (view === 'applications') {
      syncNotifications(); renderOwnerApplications();
    } else if (view === 'forms') {
      loadOwnerForms();
    } else if (view === 'feedback') {
      loadOwnerFeedback();
    } else if (view === 'admins') {
      loadAdmins();
    } else if (view === 'audit') {
      loadAudit();
    } else if (view !== 'closed' && view !== 'menu') {
      renderOwnerControl();
    }
  }
  /* Apply an Owner hash level (menu / panel / form editor)
     without pushing a new history entry — routeFromHash owns
     the entry, this only renders it. A deep link straight to
     the editor has no form loaded, so it lands on the list. */
  function applyOwnerRoute(parsed) {
    if (!parsed || !parsed.panel ||
        !panelAllowedForRole(state.role, parsed.panel, state.adminPermissions)) {
      closeOwnerFormEditor();
      showOwnerView('menu', { scroll: false });
      return;
    }
    if (parsed.editor) {
      const ed = $('owner-form-editor');
      if (!ed || ed.hidden) {
        replaceHashInPlace('#/owner/forms', { delta: -1 });
        prevRoutedHash = location.hash;
        drillBackSafe = false;
        closeOwnerFormEditor();
        showOwnerView('forms', { scroll: false });
        return;
      }
      showOwnerView('forms', { scroll: false });
      return;
    }
    closeOwnerFormEditor();
    showOwnerView(parsed.panel, { scroll: false });
  }
  /* In-app back from an Owner panel: one level up to the tile
     menu (browser history when the member came from there,
     manual replace on a deep link — same rule as pbBack). */
  function ownerBack() {
    if (drillBackSafe) { history.back(); return; }
    replaceHashInPlace('#/owner');
    prevRoutedHash = location.hash;
    drillBackSafe = false;
    applyOwnerRoute({ panel: null, editor: false });
  }
  /* Back from the form editor: one level up to the form list,
     never straight to the Owner menu. */
  function ownerFormBack() {
    if (drillBackSafe) { history.back(); return; }
    replaceHashInPlace('#/owner/forms', { delta: -1 });
    prevRoutedHash = location.hash;
    drillBackSafe = false;
    applyOwnerRoute({ panel: 'forms', editor: false });
  }
  function ownerBackendUrl() {
    /* Stage 12: HTTPS only; a poisoned Sheet value fails closed. */
    return httpsOrEmpty(state.control.notifications_url);
  }
  async function ownerAdminRequest(action, params) {
    if (!isOwnerSession(state.session)) return { ok: false, error: 'not_owner' };
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    /* Token POST only (server v11); no key, nothing in a URL. */
    try {
      return await backendPost(url,
        Object.assign({ action }, params || {}));
    } catch (e) { return { ok: false, error: 'network' }; }
  }
  function ownerSaveToast(data) {
    if (data && data.ok) { toast(L('owner_saved')); return true; }
    if (data && data.error === 'permission_denied') toast(L('perm_denied'));
    else if (data && data.error === 'not_connected') toast(L('notif_not_connected'));
    else if (data && data.error === 'bad_action') toast(L('owner_backend_update_needed'));
    else toast(L(errorMessageKey(classifyError(data && data.error))) +
      ' ' + (state.lang === 'en'
        ? 'Your writing is kept.' : 'আপনার লেখা রয়ে গেছে।'));
    return false;
  }
  async function postOwnerNotification(to, name, title, body) {
    if (!isOwnerSession(state.session)) return { ok: false, error: 'not_owner' };
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    if (!String(title || '').trim() || !String(body || '').trim()) {
      return { ok: false, error: 'missing_fields' };
    }
    try {
      return await backendPost(url, {
        action: 'send',
        sender: state.session.name || 'Owner', to,
        name: name || '', title, body
      });
    } catch (e) { return { ok: false, error: 'network' }; }
  }
  function renderOwnerControl() {
    if (state.role === 'ADMIN') { renderOwnerNewsList(); return; }
    if (!isOwnerSession(state.session)) return;
    renderOwnerStats();
    renderOwnerBlocked();
    renderOwnerMaintenance();
    renderOwnerApplications();
    renderOwnerNewsList();
    renderOwnerHomeLoop();
    renderOwnerPhotos();
  }
  function renderOwnerDashboard() {
    const box = $('owner-dashboard');
    if (!box || !isOwnerSession(state.session)) return;
    const dash = ownerDashboard(state.data.members, state.ownerLoginRows || []);
    const tile = (value, label) =>
      '<div class="owner-dash-tile"><span class="owner-dash-value">' + esc(D(value)) +
      '</span><span class="owner-dash-label">' + esc(label) + '</span></div>';
    let html = '<div class="owner-dash-grid">' +
      tile(dash.todayLogins, L('owner_dash_today')) +
      tile(dash.totalMembers, L('owner_dash_total')) +
      tile(dash.loggedInCount, L('owner_dash_logged')) +
      tile(dash.onlineCount, L('owner_dash_online')) + '</div>';
    if (!state.ownerLoginRows) {
      html += '<p class="info-muted">' + esc(L('owner_dash_empty')) + '</p>';
    } else if (dash.recentLogins.length) {
      html += '<h5 class="owner-dash-h">' + esc(L('owner_dash_recent')) + '</h5>' +
        dash.recentLogins.map((r) =>
          '<div class="admin-login-row owner-application-row">' +
            '<span class="admin-login-main">' +
              '<span class="admin-login-name">' + esc(r.name || '—') + '</span>' +
              '<span class="admin-login-sub">' +
                esc(L('session_rank_brush', { brush: D(r.brush || '—') })) +
                (r.number ? ' · ' + esc(r.number) : '') + '</span>' +
            '</span>' +
            '<span class="admin-login-meta">' + esc(fmtLoginTime(r.lastSeen)) + '</span>' +
          '</div>').join('');
    }
    if (dash.perCompany.length) {
      html += '<h5 class="owner-dash-h">' + esc(L('owner_dash_company')) + '</h5>' +
        dash.perCompany.map((c) =>
          '<div class="owner-bar-row">' +
            '<span class="owner-bar-label">' + esc(c.comp || L('owner_unknown_company')) + '</span>' +
            '<span class="owner-bar-track"><span class="owner-bar-fill" style="width:' + c.pct + '%"></span></span>' +
            '<span class="owner-bar-value">' + esc(D(c.total)) + ' · ' + esc(D(c.loggedIn)) + '</span>' +
          '</div>').join('');
    }
    box.innerHTML = html;
  }
  function renderOwnerStats() {
    const box = $('owner-stats');
    if (!box || !isOwnerSession(state.session)) return;
    renderOwnerDashboard();
    const stats = ownerStats(state.data.members, state.ownerLoginRows || []);
    const last = stats.lastLoginAt ? fmtLoginTime(new Date(stats.lastLoginAt).toISOString()) : '—';
    let html = '<p>' + esc(L('owner_stats_line', {
      m: D(stats.totalMembers), l: D(stats.loggedInCount), t: D(stats.totalLogins)
    })) + '</p><p>' + esc(L('owner_stats_online', { o: D(stats.onlineCount), last })) + '</p>';
    if (!state.ownerLoginRows) html += '<p class="info-muted">' + esc(L('owner_stats_empty')) + '</p>';
    box.innerHTML = html;
  }
  function renderOwnerBlocked() {
    const el = $('owner-blocked-list');
    if (!el || !isOwnerSession(state.session)) return;
    const list = parseBlockedBrushes(state.control.blocked_brushes);
    el.textContent = list.length
      ? L('owner_block_list', { list: list.map((b) => L('session_rank_brush', { brush: D(b) })).join(', ') })
      : L('owner_block_none');
  }
  function renderOwnerMaintenance() {
    const stateEl = $('owner-maintenance-state');
    const btn = $('owner-maintenance-btn');
    if (!stateEl || !btn || !isOwnerSession(state.session)) return;
    const on = state.control.app_status === 'maintenance';
    stateEl.textContent = L(on ? 'owner_maintenance_on' : 'owner_maintenance_off');
    btn.textContent = L(on ? 'owner_maintenance_disable' : 'owner_maintenance_enable');
  }
  function renderOwnerApplications() {
    const box = $('owner-applications');
    if (!box || !isOwnerSession(state.session)) return;
    const records = applicationRecords(state.notifications.list).slice(0, 30);
    if (!records.length) {
      box.innerHTML = emptyCard('abedon', 'owner_applications_empty',
        { compact: true, action: false });
      return;
    }
    box.innerHTML = records.map((n) =>
      '<div class="admin-login-row owner-application-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' + esc(n.body || n.title || '') + '</span>' +
          '<span class="admin-login-sub">' + esc(n.sender || '') + '</span>' +
        '</span>' +
        '<span class="admin-login-meta">' + esc(fmtLoginTime(n.createdAt)) + '</span>' +
      '</div>').join('');
  }
  /* ----- Admin management + audit log (Owner only, stage 11) -----
     Appoint/remove admins by searching a member; the server
     (role_set/role_list/audit_list) re-checks Owner. Until the
     server redeploy these reply bad_action and the panel shows the
     plain server-update message — the admin list stays empty. */
  /* Per-admin permission editor state (owner only): the member
     being appointed / edited + the ON/OFF draft. Null = closed. */
  let adminPermDraft = null;
  async function loadAdmins() {
    if (!isOwnerSession(state.session)) return;
    const box = $('owner-admins-list');
    if (box && !state.admins) {
      box.innerHTML = '<p class="info-muted">' + esc(L('rbac_loading')) + '</p>';
    }
    const data = await rbacRequest('role_list', {}, true);
    state.admins = (data && data.ok && Array.isArray(data.admins))
      ? data.admins : null;
    renderAdmins();
  }
  function renderAdminPermEditor() {
    const box = $('owner-admin-perm-editor');
    if (!box) return;
    if (!adminPermDraft || !isOwnerSession(state.session)) {
      box.innerHTML = ''; box.hidden = true; return;
    }
    const d = adminPermDraft;
    box.hidden = false;
    box.innerHTML =
      '<div class="admin-perm-card">' +
        '<p class="admin-perm-name">' + esc(d.name || '—') +
          ' <span class="admin-login-sub">' +
          esc(L('session_rank_brush', { brush: D(d.brush) })) +
          '</span></p>' +
        '<p class="admin-perm-title">' +
          esc(L('owner_admins_perm_title')) + '</p>' +
        ADMIN_PERMISSION_KEYS.map((k) =>
          '<label class="admin-perm-row">' +
            '<span>' + esc(ADMIN_PERMISSION_LABELS[k][
              state.lang === 'en' ? 'en' : 'bn']) + '</span>' +
            '<input type="checkbox" class="admin-perm-switch" ' +
              'data-admin-perm="' + k + '"' +
              (d.permissions[k] ? ' checked' : '') + '>' +
          '</label>').join('') +
        '<div class="admin-perm-actions">' +
          '<button type="button" class="owner-news-btn" ' +
            'id="owner-admin-perm-cancel">' +
            esc(L('owner_admins_perm_cancel')) + '</button>' +
          '<button type="button" class="owner-news-btn admin-perm-save" ' +
            'id="owner-admin-perm-save">' +
            esc(L('owner_admins_perm_save')) + '</button>' +
        '</div>' +
      '</div>';
    box.querySelectorAll('[data-admin-perm]').forEach((el) => {
      el.addEventListener('change', () => {
        adminPermDraft.permissions[el.getAttribute('data-admin-perm')] =
          el.checked;
      });
    });
    $('owner-admin-perm-cancel').addEventListener('click', () => {
      adminPermDraft = null; renderAdminPermEditor();
    });
    $('owner-admin-perm-save').addEventListener('click', async () => {
      const draft = adminPermDraft;
      const ok = await setAdmin(draft.brush, draft.name, true,
        draft.permissions, draft.isNew);
      if (ok) { adminPermDraft = null; renderAdminPermEditor(); }
    });
    if (box.scrollIntoView) {
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  function openAdminPermEditor(brush, name, permissions, isNew) {
    adminPermDraft = { brush: digitsOnly(brush), name: name || '',
      permissions: normalizeAdminPermissions(permissions),
      isNew: Boolean(isNew) };
    renderAdminPermEditor();
  }
  function renderAdmins() {
    const box = $('owner-admins-list');
    if (!box || !isOwnerSession(state.session)) return;
    if (!state.admins) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('rbac_server_pending')) + '</p>' +
        '<button type="button" class="owner-news-btn" ' +
          'id="owner-admins-retry">' + esc(L('refresh')) + '</button>';
      const retry = $('owner-admins-retry');
      if (retry) retry.addEventListener('click', loadAdmins);
      return;
    }
    if (!state.admins.length) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('owner_admins_empty')) + '</p>';
      return;
    }
    box.innerHTML = state.admins.map((a) =>
      '<div class="admin-login-row owner-application-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' + esc(a.name || '—') + '</span>' +
          '<span class="admin-login-sub">' +
            esc(L('session_rank_brush', { brush: D(a.brush || '') })) +
          '</span>' +
          '<span class="admin-login-sub">' +
            esc(adminPermissionsSummary(a.permissions, state.lang)) +
          '</span>' +
        '</span>' +
        '<button type="button" class="owner-news-btn" ' +
          'data-admin-perm-edit="' + esc(a.brush) + '">' +
          esc(L('owner_admins_perm_edit')) + '</button>' +
        '<button type="button" class="owner-news-btn danger" ' +
          'data-admin-remove="' + esc(a.brush) + '">' +
          esc(L('owner_admins_remove')) + '</button>' +
      '</div>').join('');
    box.querySelectorAll('[data-admin-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = state.admins.find(
          (x) => x.brush === btn.getAttribute('data-admin-remove'));
        if (a) setAdmin(a.brush, a.name, false);
      });
    });
    box.querySelectorAll('[data-admin-perm-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = state.admins.find(
          (x) => x.brush === btn.getAttribute('data-admin-perm-edit'));
        if (a) openAdminPermEditor(a.brush, a.name, a.permissions, false);
      });
    });
  }
  function renderAdminCandidates() {
    const box = $('owner-admin-results');
    if (!box || !isOwnerSession(state.session)) return;
    const q = ($('owner-admin-search').value || '').trim();
    if (!q) { box.innerHTML = ''; box.hidden = true; return; }
    const current = new Set((state.admins || []).map((a) => a.brush));
    const hits = searchMembers(state.data.members, q)
      .filter((m) => brushKey(m.brush) !== OWNER_BRUSH &&
        !current.has(brushKey(m.brush)))
      .slice(0, 8);
    box.hidden = !hits.length;
    box.innerHTML = hits.map((m) =>
      '<div class="admin-login-row owner-application-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' + esc(m.fullName || '') + '</span>' +
          '<span class="admin-login-sub">' +
            esc(L('session_rank_brush', { brush: D(digitsOnly(m.brush)) })) +
            (m.comp ? ' · ' + esc(m.comp) : '') + '</span>' +
        '</span>' +
        '<button type="button" class="owner-news-btn" ' +
          'data-admin-make="' + esc(digitsOnly(m.brush)) + '">' +
          esc(L('owner_admins_make')) + '</button>' +
      '</div>').join('');
    box.querySelectorAll('[data-admin-make]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = state.data.members.find(
          (x) => digitsOnly(x.brush) === btn.getAttribute('data-admin-make'));
        /* "Admin বানান" opens the permission switches first;
           Save appoints with exactly those ON/OFF choices. */
        if (m) openAdminPermEditor(m.brush, m.fullName,
          defaultAdminPermissions(), true);
      });
    });
  }
  async function setAdmin(brush, name, appoint, permissions, isNew) {
    if (!isOwnerSession(state.session)) return false;
    /* Stage 13 re-confirm (role change), existing confirm
       style as the form-delete flow — no password re-entry.
       Appointing/editing already went through the permission
       editor + Save, so only removal asks once more. */
    if (!appoint && sessionNeedsReconfirm('role_set') &&
        typeof confirm === 'function' &&
        !confirm(L('confirm_admin_remove',
          { name: name || brush }))) return false;
    const payload = { brush, name: name || '',
      role: appoint ? 'ADMIN' : 'MEMBER' };
    if (appoint && permissions) {
      payload.permissions = normalizeAdminPermissions(permissions);
    }
    const data = await rbacRequest('role_set', payload, true);
    if (data && data.ok && Array.isArray(data.admins)) {
      state.admins = data.admins;
      const search = $('owner-admin-search');
      if (search) search.value = '';
      const box = $('owner-admin-results');
      if (box) { box.innerHTML = ''; box.hidden = true; }
      renderAdmins();
      if (!appoint) toast(L('owner_admins_removed'));
      else if (roleSetNeedsServerUpdate(data.admins, brush,
          payload.permissions)) {
        /* Old server stored the admin but not the OFF switches. */
        toast(L('owner_admins_perm_server'));
      } else {
        toast(L(isNew ? 'owner_admins_made'
          : 'owner_admins_perm_saved'));
      }
      return true;
    }
    if (data && data.error === 'bad_action') {
      toast(L('owner_backend_update_needed'));
    } else if (data && data.error === 'not_owner') {
      toast(L('owner_admins_not_owner'));
    } else {
      toast(L('owner_admins_failed'));
    }
    return false;
  }

  async function loadAudit() {
    if (!isOwnerSession(state.session)) return;
    const box = $('owner-audit-list');
    if (box && !state.auditEntries) {
      box.innerHTML = '<p class="info-muted">' + esc(L('rbac_loading')) + '</p>';
    }
    const data = await rbacRequest('audit_list', { limit: 100 }, true);
    state.auditEntries = (data && data.ok && Array.isArray(data.entries))
      ? data.entries : null;
    renderAudit();
  }
  function renderAudit() {
    const box = $('owner-audit-list');
    if (!box || !isOwnerSession(state.session)) return;
    if (!state.auditEntries) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('rbac_server_pending')) + '</p>';
      return;
    }
    if (!state.auditEntries.length) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('owner_audit_empty')) + '</p>';
      return;
    }
    box.innerHTML = state.auditEntries.map((e) =>
      '<div class="admin-login-row owner-application-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' +
            esc(auditActionLabel(e.action, state.lang)) +
            (e.target ? ' · ' + esc(e.target) : '') + '</span>' +
          '<span class="admin-login-sub">' +
            esc([e.actorRole,
              e.actorBrush
                ? L('session_rank_brush', { brush: D(e.actorBrush) }) : '',
              e.detail || '',
              String(e.at || '').slice(0, 16).replace('T', ' ')
            ].filter(Boolean).join(' · ')) + '</span>' +
        '</span>' +
      '</div>').join('');
  }
  /* ----- Owner আবেদন ফর্ম manager (owner session only) -----
     List/add/edit/hide/show/delete application forms. Saves go to
     the Apps Script backend (application_template_*); the Sheet
     applications tab is the store, and the normal remote fetch
     shows/hides forms for everyone with no app update. Until the
     server v7 redeploy, saves reply bad_action and the owner sees
     the plain "server update needed" message — nothing crashes. */
  let ownerFormRows = null;      /* raw Sheet rows (active + hidden) */
  let ownerFormError = '';       /* stage 5 failure class, '' = ok */
  let ownerFormEditing = null;   /* row being edited, or null = new */
  let ownerFormCustom = [];      /* custom fields of the open editor */
  async function ownerTemplateRequest(action, payload) {
    if (!isOwnerSession(state.session)) return { ok: false, error: 'not_owner' };
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    try {
      return await backendPost(url, Object.assign(
        { action }, payload || {}));
    } catch (e) { return { ok: false, error: 'network' }; }
  }
  async function loadOwnerForms() {
    if (!isOwnerSession(state.session)) return;
    const box = $('owner-forms-list');
    if (box && !ownerFormRows) {
      box.innerHTML = '<p class="info-muted">' + esc(L('owner_form_loading')) + '</p>' +
        skeletonHtml('admin', 3, L('owner_form_loading'));
    }
    const data = await ownerTemplateRequest('application_template_list', {});
    if (data && data.ok && Array.isArray(data.templates)) {
      ownerFormRows = data.templates;
      ownerFormError = '';
    } else {
      /* Server not updated yet / offline: read the Sheet tab CSV
         directly so the list still shows (saves will ask for the
         server update). */
      try {
        const { objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.APPLICATIONS_CSV_URL)));
        ownerFormRows = objects.filter((o) => o && String(o.id || '').trim());
        ownerFormError = '';
      } catch (e) {
        ownerFormRows = ownerFormRows || [];
        ownerFormError = classifyError(e,
          typeof navigator === 'undefined' || navigator.onLine !== false);
      }
    }
    renderOwnerForms();
  }
  function renderOwnerForms() {
    const box = $('owner-forms-list');
    if (!box || !isOwnerSession(state.session)) return;
    const entries = ownerFormList(ownerFormRows || [], state.abedon.inactiveIds);
    if (!entries.length) {
      box.innerHTML = ownerFormError
        ? emptyCard('forms', 'empty_forms_title',
            { error: ownerFormError, compact: true })
        : emptyCard('forms', 'empty_forms_title', { compact: true });
      bindEmptyAction(box, { retry: () => loadOwnerForms() });
      return;
    }
    box.innerHTML = (ownerFormError
      ? '<p class="info-muted">' +
        esc(L(errorMessageKey(ownerFormError))) + '</p>' : '') +
      entries.map((e, i) =>
      '<div class="admin-login-row owner-form-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' + esc(e.row.title || e.row.id) + '</span>' +
          '<span class="admin-login-sub">' +
            esc(L(e.active ? 'owner_forms_visible' : 'owner_forms_hidden')) +
          '</span>' +
        '</span>' +
        '<span class="owner-form-actions">' +
          '<button type="button" class="ab-reset-btn" data-form-edit="' + i + '">' + esc(L('owner_forms_edit')) + '</button>' +
          (e.active
            ? '<button type="button" class="ab-reset-btn" data-form-hide="' + i + '">' + esc(L('owner_forms_hide')) + '</button>'
            : '<button type="button" class="ab-reset-btn" data-form-show="' + i + '">' + esc(L('owner_forms_show')) + '</button>') +
          (e.deletable
            ? '<button type="button" class="ab-reset-btn" data-form-delete="' + i + '">' + esc(L('owner_forms_delete')) + '</button>'
            : '') +
        '</span>' +
      '</div>').join('');
    const bind = (attr, fn) => box.querySelectorAll('[' + attr + ']').forEach((el) => {
      el.addEventListener('click', () => fn(entries[Number(el.getAttribute(attr))]));
    });
    bind('data-form-edit', (e) => openOwnerFormEditor(e.row));
    bind('data-form-hide', (e) => setOwnerFormActive(e, false));
    bind('data-form-show', (e) => setOwnerFormActive(e, true));
    bind('data-form-delete', (e) => deleteOwnerForm(e));
  }
  async function afterOwnerFormSave(data) {
    if (!ownerSaveToast(data)) return false;
    ownerFormRows = null;
    await loadOwnerForms();
    syncApplications(true);
    return true;
  }
  async function setOwnerFormActive(entry, active) {
    if (!entry) return;
    let data = await ownerTemplateRequest('application_template_set_active',
      { id: entry.row.id, active });
    if (data && data.error === 'not_found') {
      /* Built-in with no Sheet row yet: write the full row hidden/shown. */
      const built = buildTemplateUpsertPayload(
        Object.assign({}, entry.row, { active }), parseApplicationFields(entry.row.fields));
      if (built.ok) {
        data = await ownerTemplateRequest('application_template_upsert', { template: built.template });
      }
    }
    await afterOwnerFormSave(data);
  }
  async function deleteOwnerForm(entry) {
    if (!entry || !entry.deletable) return;
    if (typeof confirm === 'function' && !confirm(L('owner_forms_delete_confirm'))) return;
    const data = await ownerTemplateRequest('application_template_delete', { id: entry.row.id });
    await afterOwnerFormSave(data);
  }
  function ownerFormField(id) { const el = $(id); return el ? el.value : ''; }
  function openOwnerFormEditor(row) {
    if (!isOwnerSession(state.session)) return;
    ownerFormEditing = row || null;
    ownerFormCustom = [];
    if (row) {
      const known = new Set(PLACEHOLDER_CATALOG.map((p) => p.key));
      parseApplicationFields(row.fields).forEach((d) => {
        if (!known.has(d.key)) ownerFormCustom.push(d);
      });
    }
    const set = (id, v) => { const el = $(id); if (el) el.value = v == null ? '' : v; };
    set('owner-form-title', row ? row.title : '');
    set('owner-form-subtitle', row ? row.subtitle : '');
    set('owner-form-subject', row ? row.subject : '');
    set('owner-form-body', row ? row.body :
      'জনাব,\n\nবিনীত নিবেদন এই যে, আমি {rank}/{brush} {name}, বিপি নং-{bp}, {company}-তে কর্মরত আছি। {reason}\n\nঅতএব, মহোদয়ের নিকট বিনীত প্রার্থনা এই যে, আমার আবেদনটি মঞ্জুর করিতে মর্জি হয়।');
    set('owner-form-extra', row ? row.extra : '');
    const list = $('owner-forms-list-wrap'); if (list) list.hidden = true;
    const ed = $('owner-form-editor'); if (ed) ed.hidden = false;
    renderOwnerFormChips();
    renderOwnerFormCustom();
    renderOwnerFormPreview();
    setHash(ownerHashFor('forms', true));
  }
  function closeOwnerFormEditor() {
    ownerFormEditing = null;
    const list = $('owner-forms-list-wrap'); if (list) list.hidden = false;
    const ed = $('owner-form-editor'); if (ed) ed.hidden = true;
  }
  function insertOwnerFormPlaceholder(key) {
    const body = $('owner-form-body');
    if (!body) return;
    const text = '{' + key + '}';
    const start = body.selectionStart == null ? body.value.length : body.selectionStart;
    const end = body.selectionEnd == null ? start : body.selectionEnd;
    body.value = body.value.slice(0, start) + text + body.value.slice(end);
    body.focus();
    try { body.setSelectionRange(start + text.length, start + text.length); } catch (e) {}
    renderOwnerFormPreview();
  }
  function renderOwnerFormChips() {
    const box = $('owner-form-chips');
    if (!box) return;
    box.innerHTML = PLACEHOLDER_CATALOG.map((p) =>
      '<button type="button" class="ab-reset-btn owner-form-chip" data-form-chip="' +
        esc(p.key) + '">' + esc(state.lang === 'en' ? p.labelEn : p.label) + '</button>').join('');
    box.querySelectorAll('[data-form-chip]').forEach((el) => {
      el.addEventListener('click', () => insertOwnerFormPlaceholder(el.getAttribute('data-form-chip')));
    });
  }
  function renderOwnerFormCustom() {
    const box = $('owner-form-custom-list');
    if (!box) return;
    box.innerHTML = ownerFormCustom.map((d, i) =>
      '<span class="owner-form-custom-item">' + esc(d.label || d.key) +
      ' <button type="button" class="ab-reset-btn" data-form-custom-del="' + i + '">×</button></span>').join('');
    box.querySelectorAll('[data-form-custom-del]').forEach((el) => {
      el.addEventListener('click', () => {
        ownerFormCustom.splice(Number(el.getAttribute('data-form-custom-del')), 1);
        renderOwnerFormCustom();
        renderOwnerFormPreview();
      });
    });
  }
  function addOwnerFormCustom() {
    const label = ownerFormField('owner-form-custom-label').trim();
    if (!label) return;
    const type = ownerFormField('owner-form-custom-type') || 'text';
    let n = ownerFormCustom.length + 1;
    let key = 'custom' + n;
    const used = new Set(ownerFormCustom.map((d) => d.key));
    while (used.has(key)) { n += 1; key = 'custom' + n; }
    const def = { key, label, type, wide: type === 'text' };
    if (type === 'choice') {
      def.options = ownerFormField('owner-form-custom-options')
        .split(',').map((x) => x.trim()).filter(Boolean)
        .map((x) => ({ value: x, label: x }));
    }
    ownerFormCustom.push(def);
    const labelEl = $('owner-form-custom-label'); if (labelEl) labelEl.value = '';
    const optEl = $('owner-form-custom-options'); if (optEl) optEl.value = '';
    renderOwnerFormCustom();
    insertOwnerFormPlaceholder(key);
  }
  function ownerFormDraft() {
    const row = ownerFormEditing || {};
    return Object.assign({}, row, {
      id: row.id || '',
      title: ownerFormField('owner-form-title'),
      subtitle: ownerFormField('owner-form-subtitle'),
      subject: ownerFormField('owner-form-subject'),
      body: ownerFormField('owner-form-body'),
      extra: ownerFormField('owner-form-extra'),
      customFields: ownerFormCustom
    });
  }
  function renderOwnerFormPreview() {
    const canvas = $('owner-form-canvas');
    if (!canvas || !isOwnerSession(state.session)) return;
    const draft = ownerFormDraft();
    const built = buildTemplateUpsertPayload(draft,
      ownerFormEditing ? parseApplicationFields(ownerFormEditing.fields) : []);
    if (!built.ok) return;
    const t = built.template;
    const tpl = enrichApplicationTemplate({
      id: t.id, title: t.title, subject: t.subject, body: t.body,
      extra: t.extra, medium: t.medium, borabor: t.borabor,
      signature: t.signature, datePosition: t.date_position,
      fields: t.fields, required: t.required,
      attachments: String(t.attachments || '').split('|').map((x) => x.trim()).filter(Boolean)
    });
    const sess = state.session || {};
    const me = findMemberByBrush(state.data.members, sess.brush || '');
    const applicant = readApplicant();
    const fields = Object.assign({}, defaultApplicationFields(tpl, new Date()), {
      name: sess.name || (me && me.fullName) || applicant.name || '',
      rank: (me && me.rank) || applicant.rank || 'কং',
      brush: sess.brush || applicant.brush || '',
      bp: applicant.bp || '', mobile: sess.number || applicant.mobile || '',
      company: (me && me.comp ? companyDisplay(me.comp) : '') ||
        applicant.company || 'সি কোম্পানি',
      date: formatDateDMY(new Date())
    });
    templateFields(tpl).forEach((d) => {
      if (!String(fields[d.key] || '').trim()) {
        fields[d.key] = d.type === 'date' ? formatDateDMY(new Date())
          : d.type === 'number' ? '3' : (d.label || d.key);
      }
    });
    let ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
    if (!ctx) return;
    const draw = () => drawLetterPage(ctx, buildLetterModel(tpl, fields), canvas.width, canvas.height);
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('400 34px "Noto Serif Bengali"'),
        document.fonts.load('700 34px "Noto Serif Bengali"')
      ]).then(draw).catch(draw);
    } else draw();
  }
  async function saveOwnerForm() {
    const draft = ownerFormDraft();
    const built = buildTemplateUpsertPayload(draft,
      ownerFormEditing ? parseApplicationFields(ownerFormEditing.fields) : []);
    if (!built.ok) { toast(L('owner_form_need')); return; }
    const data = await ownerTemplateRequest('application_template_upsert',
      { template: built.template });
    if (await afterOwnerFormSave(data)) ownerFormBack();
  }
  function ownerMemberField(id) { const el = $(id); return el ? el.value : ''; }
  function fillOwnerMemberForm(m) {
    const set = (id, v) => { const el = $(id); if (el) el.value = v == null ? '' : v; };
    set('owner-m-brush', m ? digitsOnly(m.brush) : '');
    set('owner-m-name', m ? m.fullName : '');
    set('owner-m-rank', m ? m.rank : '');
    set('owner-m-phones', m ? (m.phones || []).join('; ') : '');
    set('owner-m-blood', m ? m.blood : '');
    set('owner-m-comp', m ? m.comp : '');
    set('owner-m-bp', m ? m.bp : '');
    set('owner-m-join', m ? m.joinDate : '');
    set('owner-m-batch', m ? m.batchTag : '');
  }
  function renderOwnerMemberResults() {
    const box = $('owner-member-results');
    if (!box || !roleCan(state.role, 'MANAGE_MEMBERS', state.adminPermissions)) return;
    /* Search-to-edit needs member_edit; add-only admins use the
       blank form (server enforces the same split). */
    if (state.role === 'ADMIN' && !adminPermissionAllowed(
        state.role, state.adminPermissions, 'member_edit')) {
      box.innerHTML = ''; box.hidden = true; return;
    }
    const q = ownerMemberField('owner-member-search').trim();
    if (!q) { box.innerHTML = ''; box.hidden = true; return; }
    const hits = searchMembers(state.data.members, q).slice(0, 8);
    box.hidden = !hits.length;
    box.innerHTML = hits.map((m) =>
      '<button type="button" class="notif-recipient-row" data-owner-brush="' + esc(digitsOnly(m.brush)) + '">' +
        '<span class="notif-recipient-name">' + esc(m.fullName || '') + '</span>' +
        '<span class="notif-recipient-sub">' + esc(L('session_rank_brush', { brush: D(digitsOnly(m.brush)) })) +
        (m.comp ? ' · ' + esc(m.comp) : '') + '</span></button>').join('');
    box.querySelectorAll('[data-owner-brush]').forEach((el) => {
      el.addEventListener('click', () => {
        const m = state.data.members.find((x) => digitsOnly(x.brush) === el.getAttribute('data-owner-brush'));
        if (!m) return;
        fillOwnerMemberForm(m);
        $('owner-member-search').value = '';
        box.innerHTML = ''; box.hidden = true;
      });
    });
  }
  /* ----- add member (+ button, everyone; local device only) ----- */
  function readLocalMembers() {
    try { return normalizeLocalMembers(JSON.parse(localStorage.getItem(LOCAL_MEMBERS_KEY) || '[]')); }
    catch (e) { return []; }
  }
  function applyLocalMembers() {
    state.data.members = mergeLocalMembers(state.data.members, readLocalMembers());
  }
  function memberAddSave() {
    const val = (id) => { const el = $(id); return el ? el.value : ''; };
    const result = validateMemberForm({
      brush: val('add-m-brush'), fullName: val('add-m-name'),
      rank: val('add-m-rank'), phones: val('add-m-phones'),
      blood: val('add-m-blood'), comp: val('add-m-comp'),
      bp: val('add-m-bp'), joinDate: val('add-m-join'),
      batchTag: val('add-m-batch')
    });
    if (!result.ok) {
      toast(L(result.error === 'brush' ? 'owner_member_need_brush'
        : result.error === 'name' ? 'owner_member_need_name' : 'owner_member_bad_phones'));
      return;
    }
    const m = result.member;
    /* True data wins: an existing brush can never be overwritten or
       duplicated by adding — changes go through the developer. */
    if (state.data.members.some((x) => brushKey(x.brush) === brushKey(m.brush))) {
      toast(L('member_add_exists'));
      return;
    }
    const local = readLocalMembers();
    local.push({
      id: 'user_' + Date.now(), rank: m.rank, brush: m.brush,
      fullName: m.fullName, phones: splitPhones(m.phones), blood: m.blood,
      comp: m.comp, bp: m.bp, joinDate: m.joinDate, batchTag: m.batchTag
    });
    try { localStorage.setItem(LOCAL_MEMBERS_KEY, JSON.stringify(local)); } catch (e) {}
    applyLocalMembers();
    closeDialog('member-add-overlay');
    renderMembers(); renderCounts();
    toast(L('member_add_done'));
  }
  async function ownerMemberSave() {
    if (!roleCan(state.role, 'MANAGE_MEMBERS', state.adminPermissions)) return;
    const result = validateMemberForm({
      brush: ownerMemberField('owner-m-brush'), fullName: ownerMemberField('owner-m-name'),
      rank: ownerMemberField('owner-m-rank'), phones: ownerMemberField('owner-m-phones'),
      blood: ownerMemberField('owner-m-blood'), comp: ownerMemberField('owner-m-comp'),
      bp: ownerMemberField('owner-m-bp'), joinDate: ownerMemberField('owner-m-join'),
      batchTag: ownerMemberField('owner-m-batch')
    });
    if (!result.ok) {
      toast(L(result.error === 'brush' ? 'owner_member_need_brush'
        : result.error === 'name' ? 'owner_member_need_name' : 'owner_member_bad_phones'));
      return;
    }
    const btn = $('owner-member-save');
    btn.disabled = true;
    try {
      const m = result.member;
      /* Admin manages member records, never the Owner's own. */
      if (state.role === 'ADMIN' && brushKey(m.brush) === OWNER_BRUSH) {
        toast(L('perm_denied'));
        return;
      }
      if (state.role === 'ADMIN') {
        const exists = state.data.members.some(
          (x) => brushKey(x.brush) === brushKey(m.brush));
        if (!adminPermissionAllowed(state.role,
            state.adminPermissions,
            exists ? 'member_edit' : 'member_add')) {
          toast(L('perm_denied'));
          return;
        }
      }
      const fields = {
        brush: m.brush, name: m.fullName, rank: m.rank, phones: m.phones,
        blood: m.blood, comp: m.comp, bp: m.bp, join: m.joinDate, batch: m.batchTag
      };
      const data = state.role === 'ADMIN'
        ? await rbacRequest('member_edit', fields, false)
        : await ownerAdminRequest('member', fields);
      if (ownerSaveToast(data)) syncNow(false);
    } finally { btn.disabled = false; }
  }
  async function ownerSetControl(key, value) {
    if (!controlKeyAllowedForRole(state.role, key, state.adminPermissions)) {
      toast(L('owner_backend_update_needed'));
      return false;
    }
    const data = state.role === 'ADMIN'
      ? await rbacRequest('notice_set', { key, value }, false)
      : await ownerAdminRequest('control', { key, value });
    if (ownerSaveToast(data)) {
      state.control[key] = value;
      saveCache();
      applyControl();
      renderOwnerControl();
      syncNow(false);
      return true;
    }
    return false;
  }
  let editingNewsId = null;
  function renderOwnerNoticePreview() {
    const box = $('owner-notice-preview');
    if (!box) return;
    const list = parseNewsList(state.control.notice_text);
    box.textContent = list.length
      ? list.map(newsItemText).join('\n')
      : L('owner_notice_none');
  }
  function renderOwnerNewsList() {
    const count = $('owner-news-count');
    const box = $('owner-news-list');
    if (!count || !box) return;
    const list = parseNewsList(state.control.notice_text);
    count.textContent = L('owner_news_count', { n: D(list.length) });
    box.innerHTML = list.map((it) =>
      '<div class="owner-news-row">' +
        '<span class="owner-news-main">' +
          (it.title ? '<span class="owner-news-title">' + esc(it.title) + '</span>' : '') +
          (it.body ? '<span class="owner-news-body">' + esc(it.body) + '</span>' : '') +
        '</span>' +
        '<button type="button" class="owner-news-btn" data-news-edit="' + esc(it.id) + '">' +
          esc(L('owner_news_edit')) + '</button>' +
        '<button type="button" class="owner-news-btn danger" data-news-delete="' + esc(it.id) + '">' +
          esc(L('owner_news_delete')) + '</button>' +
      '</div>').join('');
    box.querySelectorAll('[data-news-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = parseNewsList(state.control.notice_text)
          .find((it) => it.id === btn.getAttribute('data-news-edit'));
        if (!item) return;
        editingNewsId = item.id;
        $('owner-news-title').value = item.title;
        $('owner-notice-input').value = item.body;
        $('owner-notice-save').textContent = L('owner_notice_save');
      });
    });
    box.querySelectorAll('[data-news-delete]').forEach((btn) => {
      btn.addEventListener('click', () => ownerNewsDelete(btn.getAttribute('data-news-delete')));
    });
    renderOwnerNoticePreview();
  }
  async function ownerNewsWrite(list) {
    const value = list.length ? serializeNewsList(list) : '';
    if (value.length > NEWS_VALUE_MAX) { toast(L('owner_news_too_long')); return false; }
    const ok = await ownerSetControl('notice_text', value);
    if (ok) renderOwnerNewsList();
    return ok;
  }
  async function ownerNewsDelete(id) {
    if (!roleCan(state.role, 'MANAGE_NOTICE', state.adminPermissions)) return;
    if (editingNewsId === id) editingNewsId = null;
    await ownerNewsWrite(deleteNewsItem(parseNewsList(state.control.notice_text), id));
  }
  async function ownerNoticeClear() {
    if (!roleCan(state.role, 'MANAGE_NOTICE', state.adminPermissions)) return;
    const btn = $('owner-notice-clear');
    btn.disabled = true;
    try {
      editingNewsId = null;
      $('owner-news-title').value = '';
      $('owner-notice-input').value = '';
      await ownerNewsWrite([]);
    } finally { btn.disabled = false; }
  }
  async function ownerNoticeSave() {
    if (!roleCan(state.role, 'MANAGE_NOTICE', state.adminPermissions)) return;
    const title = $('owner-news-title').value.trim();
    const body = $('owner-notice-input').value.trim();
    if (!title && !body) { toast(L('owner_news_need')); return; }
    const btn = $('owner-notice-save');
    btn.disabled = true;
    try {
      const current = parseNewsList(state.control.notice_text);
      const list = editingNewsId
        ? updateNewsItem(current, editingNewsId, title, body)
        : addNewsItem(current, title, body,
            'n' + Date.now().toString(36), new Date().toISOString());
      if (await ownerNewsWrite(list)) {
        editingNewsId = null;
        $('owner-news-title').value = '';
        $('owner-notice-input').value = '';
        btn.textContent = L('owner_news_add');
      }
    } finally { btn.disabled = false; }
  }
  /* ----- Home news (loop): separate from the notice list ----- */
  let homeLoopDraft = null;
  let editingHomeLoopIndex = null;
  function renderOwnerHomeLoop() {
    const count = $('owner-homeloop-count');
    const box = $('owner-homeloop-list');
    if (!count || !box) return;
    if (!homeLoopDraft) homeLoopDraft = parseHomeLoopItems(state.control);
    count.textContent = L('owner_homeloop_count', { n: D(homeLoopDraft.length) });
    box.innerHTML = homeLoopDraft.map((text, i) =>
      '<div class="owner-news-row">' +
        '<span class="owner-news-main">' +
          '<span class="owner-news-title">' + esc(D(i + 1)) + '. ' + esc(text) + '</span>' +
        '</span>' +
        '<button type="button" class="owner-news-btn" data-homeloop-edit="' + i + '">' +
          esc(L('owner_news_edit')) + '</button>' +
        '<button type="button" class="owner-news-btn danger" data-homeloop-delete="' + i + '">' +
          esc(L('owner_news_delete')) + '</button>' +
      '</div>').join('');
    box.querySelectorAll('[data-homeloop-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-homeloop-edit'));
        if (!homeLoopDraft[i]) return;
        editingHomeLoopIndex = i;
        $('owner-homeloop-input').value = homeLoopDraft[i];
        $('owner-homeloop-add').textContent = L('owner_notice_save');
      });
    });
    box.querySelectorAll('[data-homeloop-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!isOwnerSession(state.session)) return;
        const i = Number(btn.getAttribute('data-homeloop-delete'));
        homeLoopDraft.splice(i, 1);
        if (editingHomeLoopIndex === i) {
          editingHomeLoopIndex = null;
          $('owner-homeloop-input').value = '';
          $('owner-homeloop-add').textContent = L('owner_homeloop_add');
        }
        renderOwnerHomeLoop();
      });
    });
  }
  function ownerHomeLoopAdd() {
    if (!isOwnerSession(state.session)) return;
    const text = $('owner-homeloop-input').value.trim();
    if (!text) { toast(L('owner_homeloop_need_text')); return; }
    if (!homeLoopDraft) homeLoopDraft = parseHomeLoopItems(state.control);
    if (editingHomeLoopIndex != null && homeLoopDraft[editingHomeLoopIndex] != null) {
      homeLoopDraft[editingHomeLoopIndex] = text;
    } else {
      homeLoopDraft.push(text);
    }
    editingHomeLoopIndex = null;
    $('owner-homeloop-input').value = '';
    $('owner-homeloop-add').textContent = L('owner_homeloop_add');
    renderOwnerHomeLoop();
  }
  async function ownerHomeLoopSave() {
    if (!isOwnerSession(state.session)) return;
    const result = validateHomeLoopItems(homeLoopDraft || parseHomeLoopItems(state.control));
    if (!result.ok) {
      toast(L(result.error === 'empty' ? 'owner_homeloop_need_one'
        : result.error === 'pipe' ? 'owner_homeloop_pipe' : 'owner_homeloop_too_long'));
      return;
    }
    const btn = $('owner-homeloop-save');
    btn.disabled = true;
    try {
      const first = await ownerAdminRequest('control',
        { key: 'welcome_text', value: result.welcome_text });
      const rest = await ownerAdminRequest('control',
        { key: 'news_text', value: result.news_text });
      const firstOk = !!(first && first.ok);
      const restOk = !!(rest && rest.ok);
      if (firstOk) state.control.welcome_text = result.welcome_text;
      if (restOk) state.control.news_text = result.news_text;
      if (firstOk || restOk) {
        saveCache();
        applyControl();
        setupWelcomeRotation();
      }
      if (firstOk && restOk) {
        homeLoopDraft = result.items.slice();
        editingHomeLoopIndex = null;
        renderOwnerHomeLoop();
        toast(L('owner_saved'));
        syncNow(false);
      } else if (firstOk) {
        toast(L('owner_homeloop_partial_first'));
      } else if (restOk) {
        toast(L('owner_homeloop_partial_rest'));
      } else if ((first && first.error === 'bad_key') || (rest && rest.error === 'bad_key')) {
        toast(L('owner_backend_update_needed'));
      } else if ((first && first.error === 'not_connected') ||
          (rest && rest.error === 'not_connected')) {
        toast(L('notif_not_connected'));
      } else {
        toast(L(errorMessageKey(classifyError(
          (first && first.error) || (rest && rest.error)))) +
          ' ' + (state.lang === 'en'
            ? 'Your writing is kept.' : 'আপনার লেখা রয়ে গেছে।'));
      }
    } finally { btn.disabled = false; }
  }
  async function ownerBlockToggle(block) {
    if (!isOwnerSession(state.session)) return;
    const brush = brushKey(ownerMemberField('owner-block-brush'));
    if (!brush || brush === OWNER_BRUSH) { toast(L('owner_block_need_brush')); return; }
    const list = toggleBlockedBrush(state.control.blocked_brushes, brush, block);
    if (await ownerSetControl('blocked_brushes', list.join(','))) $('owner-block-brush').value = '';
  }
  async function ownerMaintenanceToggle() {
    if (!isOwnerSession(state.session)) return;
    const next = state.control.app_status === 'maintenance' ? 'active' : 'maintenance';
    /* Stage 13 re-confirm (system setting). */
    if (sessionNeedsReconfirm('maintenance') &&
        typeof confirm === 'function' &&
        !confirm(L(next === 'maintenance'
          ? 'confirm_maintenance_on'
          : 'confirm_maintenance_off'))) return;
    const btn = $('owner-maintenance-btn');
    btn.disabled = true;
    try { await ownerSetControl('app_status', next); } finally { btn.disabled = false; }
  }
  async function ownerDutySend() {
    if (!isOwnerSession(state.session)) return;
    const input = $('owner-duty-input');
    const body = input.value.trim();
    if (!body) { toast(L('owner_duty_need_text')); return; }
    const btn = $('owner-duty-send');
    btn.disabled = true;
    btn.textContent = L('notif_sending');
    try {
      const data = await postOwnerNotification('ALL', '', 'ডিউটি লিস্ট', body);
      if (data && data.ok) {
        input.value = '';
        toast(L('notif_sent'));
        setTimeout(syncNotifications, 1500);
      } else if (data && data.error === 'not_connected') toast(L('notif_not_connected'));
      else toast(L('notif_send_failed'));
    } finally {
      btn.disabled = false;
      btn.textContent = L('owner_duty_send');
    }
  }
  /* Record a generated application in the owner inbox (metadata
     only — type + sender info, never the letter text). Fire and
     forget: recording must never block the download/print. */
  function recordApplication(tpl, format) {
    const url = ownerBackendUrl();
    if (!url || !tpl) return;
    const sess = state.session || {};
    const fields = collectAbedonFields();
    const q = '?a=message' +
      '&title=' + encodeURIComponent(APPLICATION_RECORD_TITLE) +
      '&sender=' + encodeURIComponent(fields.name || sess.name || '') +
      '&brush=' + encodeURIComponent(digitsOnly(fields.brush || sess.brush || '')) +
      '&mobile=' + encodeURIComponent(fields.mobile || sess.number || '') +
      '&body=' + encodeURIComponent(applicationRecordBody(tpl.title || tpl.id, format));
    try { fetch(url + q, { cache: 'no-store' }).catch(() => {}); } catch (e) {}
  }

  /* ----- owner notifications inbox + compose ----- */
  const NOTIF_READ_KEY = 'pomeast_notif_read_v1';
  const NOTIF_CACHE_KEY = 'pomeast_notif_cache_v1';
  function notifReadIds() {
    if (!state.session) return [];
    try {
      const all = JSON.parse(localStorage.getItem(NOTIF_READ_KEY) || '{}');
      const ids = all[brushKey(state.session.brush)];
      return Array.isArray(ids) ? ids : [];
    } catch (e) { return []; }
  }
  function saveNotifReadIds(ids) {
    if (!state.session) return;
    try {
      const all = JSON.parse(localStorage.getItem(NOTIF_READ_KEY) || '{}');
      all[brushKey(state.session.brush)] = ids.slice(-300);
      localStorage.setItem(NOTIF_READ_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  function myNotifications() {
    if (!state.session) return [];
    return notificationsForMember(state.notifications.list, state.session.brush);
  }
  function renderNotifications() {
    const card = $('notif-card');
    if (!card) return;
    const sess = state.session;
    card.hidden = !sess;
    if (!sess) {
      const tb = $('notif-tab-badge');
      if (tb) tb.hidden = true;
      return;
    }
    const mine = myNotifications();
    const read = notifReadIds();
    const unread = unreadNotificationCount(mine, read);
    const badge = $('notif-badge');
    badge.hidden = true; /* one clear badge: on the আপডেট tab icon */
    badge.textContent = D(unread);
    const tabBadge = $('notif-tab-badge');
    if (tabBadge) {
      tabBadge.hidden = unread === 0;
      tabBadge.textContent = unread > 99 ? D(99) + '+' : D(unread);
    }
    if (state.notifications.prevUnread != null &&
        unread > state.notifications.prevUnread) {
      document.querySelectorAll('.notif-entry-icon, [data-view="manage"] svg')
        .forEach((el) => {
          el.classList.remove('bell-swing');
          void el.getBoundingClientRect();
          el.classList.add('bell-swing');
          setTimeout(() => el.classList.remove('bell-swing'), 1000);
        });
    }
    state.notifications.prevUnread = unread;
    $('notif-entry-sub').textContent = unread > 0 ? L('notif_unread', { n: D(unread) }) : L('notif_sub');
    const panel = $('notif-panel');
    panel.hidden = !state.notifications.open;
    if (!state.notifications.open) return;
    const enableBtn = $('notif-enable-btn');
    if ('Notification' in window && Notification.permission === 'granted') {
      enableBtn.textContent = L('notif_enabled');
      enableBtn.disabled = true;
    } else {
      enableBtn.textContent = L('notif_enable');
      enableBtn.disabled = false;
    }
    const list = $('notif-list');
    if (skeletonDecision(
          state.notifications.loading && !state.notifications.loaded,
          mine.length > 0) === 'skeleton') {
      list.innerHTML = skeletonHtml('notif', 3, L('notif_loading'));
    } else if (!mine.length) {
      list.innerHTML = state.notifications.error
        ? emptyCard('notifications', 'notif_empty',
            { error: state.notifications.error, compact: true })
        : emptyCard('notifications', 'notif_empty', { compact: true });
      bindEmptyAction(list, { retry: () => syncNotifications() });
    } else {
      const readSet = new Set(read);
      list.innerHTML = mine.map((n) =>
        '<button type="button" class="notif-item' + (readSet.has(n.id) ? '' : ' unread') + '" data-notif-id="' + esc(n.id) + '">' +
          '<span class="notif-item-head"><span class="notif-item-title">' + esc(n.title || L('notif_title')) + '</span>' +
          (readSet.has(n.id) ? '' : '<span class="notif-dot" aria-hidden="true"></span>') + '</span>' +
          (n.body ? '<span class="notif-item-body">' + esc(n.body) + '</span>' : '') +
          '<span class="notif-item-meta">' + esc(L('notif_from', { name: n.sender || 'Owner' })) +
            (n.recipientBrush === 'ALL' ? ' · ' + esc(L('notif_to_all')) : '') +
            ' · ' + esc(fmtLoginTime(n.createdAt)) + '</span>' +
        '</button>').join('');
      list.querySelectorAll('[data-notif-id]').forEach((el) => {
        el.addEventListener('click', () => {
          const ids = notifReadIds();
          if (!ids.includes(el.getAttribute('data-notif-id'))) {
            ids.push(el.getAttribute('data-notif-id'));
            saveNotifReadIds(ids);
          }
          renderNotifications();
        });
      });
    }
    applyOwnerGating();
    renderOwnerApplications();
  }
  async function syncNotifications() {
    if (!SheetConfig.NOTIFICATIONS_CSV_URL || state.notifications.loading) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      state.notifications.error = 'offline';
      renderNotifications();
      return;
    }
    state.notifications.loading = true;
    state.notifications.error = '';
    renderNotifications();
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.NOTIFICATIONS_CSV_URL)));
      if (!hasHeaders(headers, ['id', 'created_at', 'recipient_brush', 'title', 'body'])) {
        state.notifications.error = 'bad_response';
        return;
      }
      const parsed = mapNotifications(objects);
      const prevKnown = state.notifications.knownIds;
      state.notifications.list = parsed;
      state.notifications.loaded = true;
      try { localStorage.setItem(NOTIF_CACHE_KEY, JSON.stringify(parsed.slice(0, 200))); } catch (e) {}
      /* System notification only for items arriving after the first load
         in this session, and only if the user enabled it by tapping. */
      if (prevKnown && state.session && 'Notification' in window && Notification.permission === 'granted') {
        const read = new Set(notifReadIds());
        for (const n of notificationsForMember(parsed, state.session.brush)) {
          if (!prevKnown.has(n.id) && !read.has(n.id)) {
            try { new Notification(n.title || L('notif_title'), { body: n.body || '', icon: 'icons/icon-192.png' }); } catch (e) {}
          }
        }
      }
      state.notifications.knownIds = new Set(parsed.map((n) => n.id));
    } catch (e) {
      /* Keep cache (content wins); with nothing cached the inbox
         shows the plain reason + Retry, not "no notifications". */
      state.notifications.error = classifyError(e,
        typeof navigator === 'undefined' || navigator.onLine !== false);
    }
    finally {
      state.notifications.loading = false;
      renderNotifications();
    }
  }
  function renderNotifRecipientResults() {
    const box = $('notif-recipient-results');
    const q = $('notif-recipient-search').value.trim();
    if (!q || state.notifications.toAll) { box.innerHTML = ''; box.hidden = true; return; }
    const hits = searchMembers(state.data.members, q).slice(0, 8);
    box.hidden = !hits.length;
    box.innerHTML = hits.map((m) =>
      '<button type="button" class="notif-recipient-row" data-brush="' + esc(digitsOnly(m.brush)) + '">' +
        '<span class="notif-recipient-name">' + esc(m.fullName || '') + '</span>' +
        '<span class="notif-recipient-sub">' + esc(L('session_rank_brush', { brush: D(digitsOnly(m.brush)) })) +
        (m.comp ? ' · ' + esc(m.comp) : '') + '</span></button>').join('');
    box.querySelectorAll('[data-brush]').forEach((el) => {
      el.addEventListener('click', () => {
        const m = state.data.members.find((x) => digitsOnly(x.brush) === el.getAttribute('data-brush'));
        if (!m) return;
        state.notifications.recipient = { brush: digitsOnly(m.brush), name: m.fullName || '' };
        state.notifications.toAll = false;
        $('notif-recipient-search').value = '';
        box.innerHTML = ''; box.hidden = true;
        renderNotifRecipientState();
      });
    });
  }
  function renderNotifRecipientState() {
    const st = state.notifications;
    const label = $('notif-recipient-state');
    $('notif-all-btn').classList.toggle('active', st.toAll);
    if (st.toAll) label.textContent = L('notif_selected', { name: L('notif_to_all') });
    else if (st.recipient) label.textContent = L('notif_selected', { name: st.recipient.name + ' (' + L('session_rank_brush', { brush: D(st.recipient.brush) }) + ')' });
    else label.textContent = '';
  }
  async function sendNotification() {
    const sess = state.session;
    if (!isOwnerSession(sess)) return;
    const st = state.notifications;
    const title = $('notif-title-input').value.trim();
    const body = $('notif-body-input').value.trim();
    if (!st.toAll && !st.recipient) { toast(L('notif_need_recipient')); return; }
    if (!title || !body) { toast(L('notif_need_text')); return; }
    if (!ownerBackendUrl()) { toast(L('notif_not_connected')); return; }
    const btn = $('notif-send-btn');
    btn.disabled = true;
    btn.textContent = L('notif_sending');
    try {
      const data = await postOwnerNotification(
        st.toAll ? 'ALL' : st.recipient.brush,
        st.toAll ? '' : st.recipient.name, title, body);
      if (!data || !data.ok) throw new Error('send failed');
      $('notif-title-input').value = '';
      $('notif-body-input').value = '';
      toast(L('notif_sent'));
      setTimeout(syncNotifications, 1500);
    } catch (e) {
      toast(L('notif_send_failed'));
    } finally {
      btn.disabled = false;
      btn.textContent = L('notif_send');
    }
  }

  async function sendDevMessage() {
    const input = $('dev-message-input');
    const body = input.value.trim();
    if (!body) { toast(L('dev_message_empty')); return; }
    const url = ownerBackendUrl();
    if (!url) { toast(L('notif_not_connected')); return; }
    const sess = state.session || {};
    const btn = $('dev-message-send');
    btn.disabled = true;
    btn.textContent = L('notif_sending');
    try {
      const q = '?a=message' +
        '&sender=' + encodeURIComponent(sess.name || '') +
        '&brush=' + encodeURIComponent(digitsOnly(sess.brush || '')) +
        '&mobile=' + encodeURIComponent(sess.number || '') +
        '&body=' + encodeURIComponent(body);
      const res = await fetch(url + q, { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok) throw new Error('send failed');
      input.value = '';
      toast(L('dev_message_sent'));
    } catch (e) {
      toast(L('notif_send_failed'));
    } finally {
      btn.disabled = false;
      btn.textContent = L('notif_send');
    }
  }
  /* ----- Feedback & bug reports (stage 2) -----
     Own clear entry (আপডেট tab tile) next to Developer: the
     developer message box stays for personal information / general
     messages; this is the tracked app-problem report (category +
     description + optional screenshot, confirmed with a report ID).
     Members never see any report list. One reportId per draft,
     reused on retry — the server dedupes — and on failure the
     dialog stays open with every input preserved. Until server v8
     is redeployed, submit/list reply bad_action and the member sees
     the plain Bengali server-update message. */
  const feedbackDraft = {
    category: FEEDBACK_CATEGORIES[0], reportId: '', screenshotBase64: '',
    sending: false, confirmedId: null, attempted: false
  };
  function feedbackResetDraft() {
    feedbackDraft.category = FEEDBACK_CATEGORIES[0];
    feedbackDraft.reportId = newFeedbackReportId(
      Date.now(), Math.floor(Math.random() * 1e9));
    feedbackDraft.screenshotBase64 = '';
    feedbackDraft.confirmedId = null;
    feedbackDraft.attempted = false;
    const desc = $('feedback-desc');
    if (desc) desc.value = '';
    renderFeedbackCategories();
    renderFeedbackScreenshot();
    feedbackShowError('');
    $('feedback-form').hidden = false;
    $('feedback-done').hidden = true;
    const btn = $('feedback-submit');
    if (btn) { btn.disabled = false; btn.textContent = L('feedback_submit'); }
  }
  function renderFeedbackCategories() {
    const box = $('feedback-categories');
    if (!box) return;
    box.innerHTML = FEEDBACK_CATEGORIES.map((cat) =>
      '<button type="button" class="feedback-chip' +
      (feedbackDraft.category === cat ? ' active' : '') +
      '" data-feedback-category="' + esc(cat) + '">' +
      esc(feedbackCategoryLabel(cat, state.lang)) + '</button>').join('');
    box.querySelectorAll('[data-feedback-category]').forEach((el) => {
      el.addEventListener('click', () => {
        feedbackDraft.category = el.getAttribute('data-feedback-category');
        renderFeedbackCategories();
      });
    });
  }
  function renderFeedbackScreenshot() {
    const img = $('feedback-screenshot-preview');
    const add = $('feedback-screenshot-add');
    const remove = $('feedback-screenshot-remove');
    if (!img) return;
    if (feedbackDraft.screenshotBase64) {
      img.src = 'data:image/jpeg;base64,' + feedbackDraft.screenshotBase64;
      img.hidden = false;
      if (add) add.hidden = true;
      if (remove) remove.hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      if (add) add.hidden = false;
      if (remove) remove.hidden = true;
    }
  }
  function feedbackShowError(text) {
    const el = $('feedback-error');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }
  function openFeedback() {
    if (!state.session) return;
    if (!feedbackDraft.reportId || feedbackDraft.confirmedId) {
      feedbackResetDraft();
    } else {
      renderFeedbackCategories();
      renderFeedbackScreenshot();
    }
    openDialog('feedback-overlay');
  }
  /* Resize (aspect kept, max 1080px) + JPEG quality/downscale steps
     until under the 90KB cap; returns base64 or throws. */
  async function compressFeedbackScreenshot(file) {
    const bitmap = typeof createImageBitmap === 'function'
      ? await createImageBitmap(file)
      : await new Promise((resolve, reject) => {
          const img = new Image();
          const objectUrl = URL.createObjectURL(file);
          img.onload = () => { URL.revokeObjectURL(objectUrl); resolve(img); };
          img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('bad image'));
          };
          img.src = objectUrl;
        });
    const width = bitmap.width || bitmap.naturalWidth;
    const height = bitmap.height || bitmap.naturalHeight;
    if (!width || !height) throw new Error('bad image');
    let maxPx = FEEDBACK_SCREENSHOT_MAX_PX;
    let dataUrl = '';
    for (let step = 0; step < 4; step++) {
      const size = feedbackScaledSize(width, height, maxPx);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      canvas.getContext('2d').drawImage(
        bitmap, 0, 0, size.width, size.height);
      for (const quality of [0.78, 0.64, 0.5, 0.38, 0.28]) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrlBytes(dataUrl) <= FEEDBACK_SCREENSHOT_MAX_BYTES) break;
      }
      if (dataUrlBytes(dataUrl) <= FEEDBACK_SCREENSHOT_MAX_BYTES) break;
      maxPx = Math.floor(maxPx * 3 / 4);
    }
    if (bitmap.close) bitmap.close();
    if (!dataUrl ||
        dataUrlBytes(dataUrl) > FEEDBACK_SCREENSHOT_MAX_BYTES) {
      throw new Error('too large');
    }
    return dataUrl.replace(/^data:[^,]*,/, '');
  }
  async function onFeedbackScreenshotChosen(file) {
    if (!file) return;
    const invalid = validatePhotoFile(file);
    if (invalid) { feedbackShowError(L('feedback_screenshot_bad')); return; }
    try {
      feedbackDraft.screenshotBase64 =
        await compressFeedbackScreenshot(file);
      feedbackShowError('');
      renderFeedbackScreenshot();
    } catch (e) {
      feedbackShowError(L('feedback_screenshot_bad'));
    }
  }
  async function feedbackRequest(payload) {
    const url = ownerBackendUrl();
    if (!url) return { ok: false, error: 'not_connected' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: 'offline' };
    }
    try {
      return await backendPost(url, payload);
    } catch (e) {
      return { ok: false, error: classifyError(e,
        typeof navigator === 'undefined' || navigator.onLine !== false) };
    }
  }
  async function submitFeedback() {
    const sess = state.session;
    if (!sess) return;
    if (!feedbackCanSubmit(feedbackDraft.sending,
        feedbackDraft.confirmedId, feedbackDraft.reportId)) return;
    const built = buildFeedbackSubmitPayload({
      reportId: feedbackDraft.reportId,
      category: feedbackDraft.category,
      description: $('feedback-desc').value,
      screenshotBase64: feedbackDraft.screenshotBase64 || undefined,
      brush: digitsOnly(sess.brush || ''),
      name: sess.name || '',
      appVersion: 'Web v' + WEB_VERSION,
      createdAt: new Date().toISOString()
    });
    if (!built.ok) {
      feedbackShowError(built.error === 'description_short'
        ? L('feedback_desc_short') : L('feedback_failed'));
      return;
    }
    feedbackDraft.sending = true;
    feedbackDraft.attempted = true;
    feedbackShowError('');
    const btn = $('feedback-submit');
    btn.disabled = true;
    btn.textContent = L('notif_sending');
    const data = await feedbackRequest(built.payload);
    feedbackDraft.sending = false;
    btn.disabled = false;
    if (data && data.ok && data.reportId) {
      feedbackDraft.confirmedId = data.reportId;
      $('feedback-form').hidden = true;
      $('feedback-done').hidden = false;
      $('feedback-sent-line').textContent =
        L('feedback_sent_line', { id: data.reportId });
      return;
    }
    /* Input stays exactly as written for an immediate retry with
       the same reportId (server dedupes if it actually arrived). */
    btn.textContent = L('feedback_retry');
    feedbackShowError(
      data && (data.error === 'bad_action' ||
        data.error === 'not_connected')
        ? L('feedback_server_pending')
        : L(errorMessageKey(classifyError(data && data.error))) +
          ' ' + (state.lang === 'en'
            ? 'Your writing is kept.' : 'আপনার লেখা রয়ে গেছে।'));
  }
  /* Who may see/change feedback reports (stage 11 RBAC): owner or
     admin; the server re-checks the same rule per request. */
  function canManageFeedback() {
    return roleCan(state.role, 'MANAGE_FEEDBACK', state.adminPermissions);
  }
  function feedbackAuthFields() {
    return state.role === 'ADMIN'
      ? actorFields(state.session) : {};
  }
  let ownerFeedbackReports = null; /* null = not loaded / v8 pending */
  let ownerFeedbackError = '';    /* stage 5 failure class */
  function loadOwnerFeedback() {
    return inFlight.run('owner-feedback', () => loadOwnerFeedbackOnce());
  }
  async function loadOwnerFeedbackOnce() {
    if (!canManageFeedback()) return;
    const box = $('owner-feedback-list');
    if (box && !ownerFeedbackReports) {
      box.innerHTML = '<p class="info-muted">' +
        esc(L('owner_feedback_loading')) + '</p>' +
        skeletonHtml('admin', 3, L('owner_feedback_loading'));
    }
    const data = await feedbackRequest(Object.assign(
      { action: 'feedback_list' }, feedbackAuthFields()));
    if (data && data.ok && Array.isArray(data.reports)) {
      ownerFeedbackReports = data.reports;
      ownerFeedbackError = '';
    } else {
      /* Keep cached reports on screen; error only replaces an
         empty/never-loaded list. */
      ownerFeedbackError = classifyError(data && data.error);
      if (!ownerFeedbackReports) ownerFeedbackReports = null;
    }
    renderOwnerFeedback();
  }
  function renderOwnerFeedback() {
    const box = $('owner-feedback-list');
    if (!box || !canManageFeedback()) return;
    if (!ownerFeedbackReports) {
      box.innerHTML = ownerFeedbackError
        ? emptyCard('feedback', 'empty_feedback_title',
            { error: ownerFeedbackError, compact: true })
        : '<p class="info-muted">' +
          esc(L('owner_feedback_loading')) + '</p>' +
          skeletonHtml('admin', 3, L('owner_feedback_loading'));
      bindEmptyAction(box, { retry: () => loadOwnerFeedback() });
      return;
    }
    if (!ownerFeedbackReports.length) {
      box.innerHTML = emptyCard('feedback', 'empty_feedback_title',
        { compact: true });
      bindEmptyAction(box, { retry: () => loadOwnerFeedback() });
      return;
    }
    box.innerHTML = ownerFeedbackReports.map((r, i) =>
      '<div class="admin-login-row owner-feedback-row">' +
        '<span class="admin-login-main">' +
          '<span class="admin-login-name">' +
            esc(feedbackCategoryLabel(r.category, state.lang)) +
            ' · ' + esc(feedbackStatusLabel(r.status, state.lang)) +
          '</span>' +
          '<span class="admin-login-sub">' + esc(r.description || '') +
          '</span>' +
          '<span class="admin-login-sub">' +
            esc([r.reportId,
              (r.name || '—') + ' (' +
                L('session_rank_brush', { brush: D(r.brush || '') }) + ')',
              r.appVersion || '',
              String(r.createdAt || '').slice(0, 16).replace('T', ' ')
            ].filter(Boolean).join(' · ')) +
          '</span>' +
          (r.hasScreenshot
            ? '<span class="owner-feedback-shot" data-feedback-shot="' +
              i + '"><button type="button" class="ab-reset-btn" ' +
              'data-feedback-shot-btn="' + i + '">' +
              esc(L('owner_feedback_screenshot')) + '</button></span>'
            : '') +
          '<span class="owner-form-actions">' +
            (adminPermissionAllowed(state.role,
                state.adminPermissions, 'feedback_status')
              ? feedbackNextStatuses(r.status) : []).map((next) =>
              '<button type="button" class="ab-reset-btn" ' +
              'data-feedback-status="' + i + ':' + esc(next) + '">' +
              esc(feedbackStatusLabel(next, state.lang)) +
              '</button>').join('') +
          '</span>' +
        '</span>' +
      '</div>').join('');
    box.querySelectorAll('[data-feedback-status]').forEach((el) => {
      el.addEventListener('click', () => {
        const parts = el.getAttribute('data-feedback-status').split(':');
        const report = ownerFeedbackReports[Number(parts[0])];
        if (report) updateOwnerFeedbackStatus(report, parts[1]);
      });
    });
    box.querySelectorAll('[data-feedback-shot-btn]').forEach((el) => {
      el.addEventListener('click', () => {
        const report =
          ownerFeedbackReports[Number(
            el.getAttribute('data-feedback-shot-btn'))];
        if (report) loadOwnerFeedbackScreenshot(report, el);
      });
    });
  }
  async function loadOwnerFeedbackScreenshot(report, btn) {
    if (!canManageFeedback()) return;
    btn.disabled = true;
    const data = await feedbackRequest(Object.assign(
      { action: 'feedback_list', reportId: report.reportId },
      feedbackAuthFields()));
    const full = data && data.ok && Array.isArray(data.reports)
      ? data.reports[0] : null;
    const holder = btn.parentNode;
    if (full && full.screenshotBase64) {
      holder.innerHTML = '<img class="feedback-screenshot-preview" alt="" ' +
        'src="data:image/jpeg;base64,' + esc(full.screenshotBase64) + '">';
    } else {
      btn.disabled = false;
      toast(L('owner_feedback_screenshot_failed'));
    }
  }
  async function updateOwnerFeedbackStatus(report, status) {
    if (!canManageFeedback()) return;
    if (!adminPermissionAllowed(state.role, state.adminPermissions,
        'feedback_status')) { toast(L('perm_denied')); return; }
    if (!feedbackCanTransition(report.status, status)) return;
    const data = await feedbackRequest(Object.assign(
      { action: 'feedback_update_status',
        reportId: report.reportId, status }, feedbackAuthFields()));
    if (data && data.ok) {
      report.status = status;
      renderOwnerFeedback();
      toast(L('owner_saved'));
    } else if (data && data.error === 'permission_denied') {
      toast(L('perm_denied'));
    } else if (data && data.error === 'bad_action') {
      toast(L('owner_backend_update_needed'));
    } else {
      toast(L(errorMessageKey(classifyError(data && data.error))));
    }
  }
  function syncTexts(force) {
    if (!sideSyncDue('texts', force)) return Promise.resolve();
    return inFlight.run('texts', () => syncTextsOnce());
  }
  async function syncTextsOnce() {
    if (!SheetConfig.TEXTS_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.TEXTS_CSV_URL)));
      if (!hasHeaders(headers, ['key', 'value'])) return;
      const parsed = mapTexts(objects);
      if (!Object.keys(parsed).length) return;
      state.texts = parsed;
      markSideSync('texts');
      try { localStorage.setItem(TEXTS_KEY, JSON.stringify(parsed)); } catch (e) {}
      applyTexts();
    } catch (e) { /* keep cache/fallback texts */ }
  }
  function syncEmergency(force) {
    if (!sideSyncDue('emergency', force)) return Promise.resolve();
    return inFlight.run('emergency', () => syncEmergencyOnce());
  }
  async function syncEmergencyOnce() {
    if (!SheetConfig.EMERGENCY_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const { headers, objects } = rowsToObjects(parseCSV(await fetchText(SheetConfig.EMERGENCY_CSV_URL)));
      if (!hasHeaders(headers, ['id', 'title', 'number'])) return;
      const parsed = mapEmergency(objects);
      if (!parsed.length) return;
      state.emergency.list = parsed;
      saveEmergencyCache(parsed);
      markSideSync('emergency');
      if (state.view === 'phonebook') renderPhonebook();
    } catch (e) { /* keep cache/fallback numbers */ }
  }
  /* ----- police phonebook (Sheet-driven, lazy + drill-down) -----
     First open in a session: show the cached Sheet CSV (Cache Storage /
     localStorage) or the bundled phonebook.json.gz instantly, then fetch
     the Sheet CSV fresh (cache-busted) and swap it in — Sheet edits need
     no app update. Later opens in the same session reuse memory (no
     7.5 MB re-download); a manual Sync marks it stale so the next open
     refetches. The bundled file is only a fallback: if the Sheet fetch
     fails/offline and nothing is cached, it stays on screen. */
  function swapPhonebookData(book, source) {
    const pb = state.phonebook;
    pb.data = book;
    pb.source = source;
    pb.error = '';
    /* Keep the user's drill-down place across a data swap when the
       groups still exist; otherwise trim to the deepest existing one. */
    const kept = resolvePhonebookTrail(book, pb.mainKey, pb.trail, pb.exact);
    pb.mainKey = kept.mainKey;
    pb.trail = kept.trail;
    pb.exact = kept.exact;
  }
  async function readPhonebookCacheCsv() {
    try {
      if (typeof caches !== 'undefined' && caches && caches.open) {
        const cache = await caches.open(PHONEBOOK_CACHE_NAME);
        const hit = await cache.match(SheetConfig.PHONEBOOK_CSV_URL);
        if (hit) { const t = await hit.text(); if (t) return t; }
      }
    } catch (e) { /* fall through to localStorage */ }
    try { return localStorage.getItem(PHONEBOOK_LS_KEY) || ''; } catch (e) { return ''; }
  }
  async function savePhonebookCacheCsv(text) {
    let stored = false;
    try {
      if (typeof caches !== 'undefined' && caches && caches.open && typeof Response !== 'undefined') {
        const cache = await caches.open(PHONEBOOK_CACHE_NAME);
        await cache.put(SheetConfig.PHONEBOOK_CSV_URL,
          new Response(text, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }));
        stored = true;
      }
    } catch (e) { /* quota / unsupported: try localStorage below */ }
    if (stored) {
      try { localStorage.removeItem(PHONEBOOK_LS_KEY); } catch (e) {}
      return;
    }
    /* 7.5 MB usually exceeds the ~5 MB localStorage quota; only attempt
       when it plausibly fits, and never let a quota error break loading. */
    if (text.length <= 4500000) {
      try { localStorage.setItem(PHONEBOOK_LS_KEY, text); } catch (e) {}
    }
  }
  async function loadBundledPhonebook() {
    const res = await fetch('phonebook.json.gz');
    if (!res || !res.ok) throw new Error('phonebook ' + (res && res.status));
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let text;
    if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') {
        state.phonebook.error = 'unsupported';
        throw new Error('no DecompressionStream');
      }
      const source = (typeof Blob !== 'undefined' && Blob.prototype.stream)
        ? new Blob([buf]).stream()
        : new Response(buf).body;
      if (!source || typeof source.pipeThrough !== 'function') {
        state.phonebook.error = 'unsupported';
        throw new Error('no readable stream');
      }
      const stream = source.pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } else {
      /* Server already decompressed it (Content-Encoding): plain JSON. */
      text = new TextDecoder().decode(buf);
    }
    return preparePhonebook(JSON.parse(text));
  }
  function ensurePhonebookData(force) {
    const pb = state.phonebook;
    if (pb.promise) return pb.promise;
    if (pb.data && pb.source === 'sheet' && !pb.stale && !force) return Promise.resolve();
    pb.loading = !pb.data;
    pb.refreshing = true;
    pb.error = '';
    renderPhonebook();
    pb.promise = (async () => {
      try {
        /* Start the Sheet download immediately, in parallel with the
           instant cached/bundled paint below. */
        const online = typeof navigator === 'undefined' || navigator.onLine !== false;
        const sheetPromise = (SheetConfig.PHONEBOOK_CSV_URL && online)
          ? (async () => {
              const res = await fetch(cacheBust(SheetConfig.PHONEBOOK_CSV_URL), { cache: 'no-store' });
              if (!res || !res.ok) throw new Error('phonebook csv ' + (res && res.status));
              return res.text();
            })().then((text) => ({ text }), (error) => ({ error }))
          : null;
        if (!pb.data) {
          /* Instant paint: last Sheet copy from cache, else bundled. */
          const cachedCsv = await readPhonebookCacheCsv();
          const cachedRaw = cachedCsv ? parsePhonebookCsv(cachedCsv) : null;
          if (cachedRaw) {
            swapPhonebookData(preparePhonebook(cachedRaw), 'cache');
            pb.loading = false;
            renderPhonebook();
          } else {
            try {
              swapPhonebookData(await loadBundledPhonebook(), 'bundled');
              pb.loading = false;
              renderPhonebook();
            } catch (e) { /* Sheet fetch below may still succeed */ }
          }
        }
        if (sheetPromise) {
          try {
            const sheet = await sheetPromise;
            if (sheet.error) throw sheet.error;
            const csvText = sheet.text;
            /* Let the instant (cached/bundled) UI paint before the
               7.5 MB parse blocks the main thread briefly. */
            await new Promise((r) => setTimeout(r, 0));
            const raw = parsePhonebookCsv(csvText);
            if (!raw) throw new Error('phonebook csv invalid');
            swapPhonebookData(preparePhonebook(raw), 'sheet');
            pb.stale = false;
            savePhonebookCacheCsv(csvText); /* fire-and-forget */
          } catch (e) {
            /* Keep cached/bundled data on screen; retry next open. */
            pb.stale = true;
            if (!pb.data) throw e;
          }
        } else if (!pb.data) {
          throw new Error('phonebook offline, no fallback');
        }
      } catch (e) {
        if (!pb.data && !pb.error) pb.error = 'load';
        pb.stale = true;
      } finally {
        pb.loading = false;
        pb.refreshing = false;
        pb.promise = null;
        renderPhonebook();
        if (state.view === 'dialer') renderDialer();
      }
    })();
    return pb.promise;
  }
  const PB_GRADS = ['grad-indigo', 'grad-emerald', 'grad-amber', 'grad-purple', 'grad-cyan', 'grad-red', 'grad-gold'];
  const PB_BOOK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M18 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM9 4h2v6l-1-.75L9 10zm9 16H6V4h1v9l3-2.25L13 13V4h5z"/></svg>';
  function pbEntryCard(e, showHeader) {
    const book = state.phonebook.data;
    const path = (book && book.paths[e.pathIdx]) || null;
    const info = formatPhonebookCopyInfo(e, path);
    const phones = e.phones.map((ph) => {
      const tel = ph.replace(/[^0-9+]/g, '');
      return `<div class="pb-phone-row">
        <span class="em-number pb-number">${esc(D(ph))}</span>
        <span class="pb-row-actions">
          <a class="em-call-btn pb-call-btn" href="tel:${esc(tel)}" aria-label="${esc(L('em_call_aria', { title: e.titleBn }))}">${callSvg}${L('call')}</a>
          ${whatsappChip(ph)}
          ${copyInfoChip(info)}
        </span>
      </div>`;
    }).join('');
    const emails = e.emails.map((em) =>
      `<div class="pb-email-row">
        <span class="pb-email-label">${L('phonebook_email')}</span>
        <a class="pb-email" href="mailto:${esc(em)}">${esc(em)}</a>
        <button type="button" class="mini-chip" data-copy="${esc(em)}">${copySvg}${L('copy')}</button>
      </div>`).join('');
    return `<article class="card pb-entry">
      <h3 class="pb-entry-title">${esc(e.titleBn)}</h3>
      ${e.titleEn ? `<p class="pb-entry-en">${esc(e.titleEn)}</p>` : ''}
      ${path ? `<p class="pb-entry-path">${esc(path.bn)}</p>` : ''}
      ${showHeader && e.header ? `<p class="pb-entry-header">${esc(e.header)}</p>` : ''}
      ${phones}${emails}
      ${copyInfoButton(info)}
    </article>`;
  }
  /* Drill-down state: pb.mainKey (category) + pb.trail (node keys from
     the category root down to the open group) + pb.exact (showing the
     open group's own entries beside its sub-options). The trail is
     encoded in the hash so browser Back steps up exactly one level. */
  function pbHashForState() {
    const pb = state.phonebook;
    if (!pb.mainKey) return '/phonebook';
    if (!pb.trail.length) return '/phonebook/category/' + encodeURIComponent(pb.mainKey);
    const prefix = pb.trail[pb.trail.length - 1].split('\u0000').slice(1).join('\u0000');
    const segments = splitPhonebookPath(prefix);
    return '/phonebook/node/' + encodeURIComponent(pb.mainKey) + '/' + segments.length +
      '/' + segments.map((x) => encodeURIComponent(x)).join('/') + '/' + (pb.exact ? '1' : '0');
  }
  function pbBreadcrumb(main, nodes) {
    const bnParts = nodes.map((n) => n.bn);
    const enParts = nodes.map((n) => n.en).filter(Boolean);
    /* Show the category first unless the root group already is it
       (the usual case: first path segment == main category). */
    if (!nodes.length || nodes[0].bn !== main.bn) bnParts.unshift(main.bn);
    if (main.en && (!nodes.length || nodes[0].en !== main.en)) enParts.unshift(main.en);
    return { bn: bnParts.join(PHONEBOOK_PATH_SEP), en: enParts.join(PHONEBOOK_PATH_SEP) };
  }
  function pbNodeOption(node) {
    return `<button type="button" class="card pb-path-btn" data-pb-node="${node.id}">
      <span class="pb-path-text">
        <span class="pb-path-name">${esc(node.bn)}</span>
        ${node.en && node.en !== node.bn ? `<span class="pb-path-en">${esc(node.en)}</span>` : ''}
      </span>
      <span class="pb-count-badge">${esc(L('phonebook_entries_count', { n: D(node.count) }))}</span>
      <span class="pb-chevron" aria-hidden="true">›</span>
    </button>`;
  }
  function renderPhonebook() {
    const box = $('phonebook-body'); if (!box) return;
    const pb = state.phonebook;
    const query = pb.query;
    /* One merged phonebook: the previous emergency numbers live inside
       the imported categories (Sheet phonebook tab prev-* rows + merged
       entries), so there is no separate emergency section. */
    const countEl = $('phonebook-count');
    const statusEl = $('phonebook-status');
    if (statusEl) {
      const showStatus = Boolean(pb.refreshing && pb.data);
      statusEl.hidden = !showStatus;
      statusEl.textContent = showStatus ? L('phonebook_updating') : '';
    }
    if (!pb.data) {
      if (countEl) countEl.textContent = '';
      box.innerHTML = pb.error
        ? (pb.error === 'unsupported'
            ? `<div class="empty-card pb-state"><p>${L('phonebook_unsupported')}</p></div>`
            : emptyCard('phonebook', 'phonebook_empty',
                { error: classifyError(pb.error === 'load' ? 'network' : pb.error) })
              .replace('data-empty-action="retry"',
                'data-empty-action="retry" data-pb-retry="1"'))
        : skeletonHtml('phonebook', 3, L('phonebook_loading')) +
          `<p class="pb-loading skel-note">${L('phonebook_loading')}</p>`;
      return;
    }
    const book = pb.data;
    if (query) {
      const found = searchPhonebook(book, query);
      if (countEl) countEl.textContent = found.total ? L('phonebook_results', { n: D(found.total) }) : '';
      if (!found.total) {
        box.innerHTML = emptyCard('phonebook', 'phonebook_empty',
          { hasQuery: true });
        bindEmptyAction(box, {
          'clear-search': () => {
            pb.query = '';
            const input = $('phonebook-search');
            if (input) input.value = '';
            const clearBtn = $('phonebook-search-clear');
            if (clearBtn) clearBtn.hidden = true;
            renderPhonebook();
          }
        });
      } else {
        box.innerHTML = '<div class="card-list">' + found.results.map((e) => pbEntryCard(e, true)).join('') + '</div>' +
          (found.total > found.results.length
            ? `<p class="pb-refine">${esc(L('phonebook_refine', { n: D(found.total - found.results.length) }))}</p>` : '');
        applySearchEntrance(box.querySelector('.card-list'),
          'phonebook:' + query);
      }
      bindCopyButtons(box);
      return;
    }
    /* Defensive trim: state may name groups a data swap removed. */
    if (pb.mainKey) {
      const kept = resolvePhonebookTrail(book, pb.mainKey, pb.trail, pb.exact);
      pb.mainKey = kept.mainKey; pb.trail = kept.trail; pb.exact = kept.exact;
    }
    if (pb.mainKey) {
      const main = book.mains.find((m) => m.key === pb.mainKey);
      const nodes = pb.trail.map((k) => book.nodes.get(k));
      const current = nodes.length ? nodes[nodes.length - 1] : null;
      const crumb = pbBreadcrumb(main, nodes);
      const atTop = !current || (pb.trail.length === 1 && main.rootKeys.length === 1);
      const backChip = `<button type="button" class="em-back-chip" data-pb-back="node">${L(atTop && !pb.exact ? 'phonebook_back_categories' : 'phonebook_back_list')}</button>`;
      const heading = `<h3 class="pb-drill-title pb-breadcrumb">${esc(crumb.bn)}</h3>` +
        (crumb.en && crumb.en !== crumb.bn ? `<p class="pb-drill-sub">${esc(crumb.en)}</p>` : '');
      /* Leaf group (or a group's own entries): numbers together,
         grouped under their header (শাখা) when the data has one. */
      if (current && (pb.exact || !current.children.length)) {
        const list = phonebookNodeEntries(book, current);
        if (countEl) countEl.textContent = L('phonebook_entries_count', { n: D(list.length) });
        const groups = [];
        const byHeader = new Map();
        for (const e of list) {
          const h = e.header || '';
          if (!byHeader.has(h)) { const g = { header: h, items: [] }; byHeader.set(h, g); groups.push(g); }
          byHeader.get(h).items.push(e);
        }
        box.innerHTML = backChip + heading + (list.length
          ? groups.map((g) =>
              (g.header ? `<h4 class="pb-group-title">${esc(g.header)}</h4>` : '') +
              '<div class="card-list">' + g.items.map((e) => pbEntryCard(e, false)).join('') + '</div>'
            ).join('')
          : emptyCard('phonebook', 'phonebook_empty', { compact: true }));
        bindCopyButtons(box);
        return;
      }
      /* Group with sub-options: nested options only, never a flat list
         of every descendant group. A group that also has its own
         entries gets them as the first option. */
      if (countEl) countEl.textContent = L('phonebook_entries_count', { n: D(current ? current.count : main.count) });
      const childKeys = current ? current.children : main.rootKeys;
      const ownOption = (current && current.entryIdxs.length)
        ? `<button type="button" class="card pb-path-btn" data-pb-exact="1">
            <span class="pb-path-text">
              <span class="pb-path-name">${esc(L('phonebook_own_numbers'))}</span>
              ${(state.lang === 'en' ? current.bn : current.en) && (state.lang === 'en' ? current.bn : current.en) !== L('phonebook_own_numbers')
                ? `<span class="pb-path-en">${esc(state.lang === 'en' ? current.bn : current.en)}</span>` : ''}
            </span>
            <span class="pb-count-badge">${esc(L('phonebook_entries_count', { n: D(current.entryIdxs.length) }))}</span>
            <span class="pb-chevron" aria-hidden="true">›</span>
          </button>`
        : '';
      box.innerHTML = backChip + heading +
        '<div class="pb-path-list">' + ownOption +
        childKeys.map((k) => pbNodeOption(book.nodes.get(k))).join('') + '</div>';
      return;
    }
    if (countEl) countEl.textContent = L('phonebook_total', { n: D(book.total) });
    if (!book.mains.length) {
      box.innerHTML = emptyCard('phonebook', 'phonebook_empty', {});
      bindEmptyAction(box, {
        retry: () => { pb.error = ''; ensurePhonebookData(true); }
      });
      return;
    }
    box.innerHTML = '<div class="pb-cat-grid">' + book.mains.map((m, i) =>
      `<button type="button" class="card pb-cat-card" data-pb-main="${esc(m.key)}">
        <span class="pb-cat-icon ${PB_GRADS[i % PB_GRADS.length]}">${PB_BOOK_SVG}</span>
        <span class="pb-cat-name">${esc(m.bn)}</span>
        ${m.en && m.en !== m.bn ? `<span class="pb-cat-en">${esc(m.en)}</span>` : ''}
        <span class="pb-count-badge">${esc(L('phonebook_entries_count', { n: D(m.count) }))}</span>
      </button>`).join('') + '</div>';
  }
  /* One level up: own-entries -> its group options -> parent group ->
     category root list (multi-root categories only) -> category grid.
     With a drill hash present, browser history does this so Back and
     the back chip agree; the manual path covers hash-less state. */
  function pbBack() {
    const pb = state.phonebook;
    const h = (location.hash || '').replace(/^#\/?/, '');
    /* In-app drill: browser history steps up exactly one level
       and restores that level's scroll. Deep link / reload into
       a drill hash has no in-app parent entry — history.back()
       would leave the app — so step up manually and replace the
       hash (no duplicate entry) instead (stage 9). */
    if (h.startsWith('phonebook/') && drillBackSafe) {
      history.back(); return;
    }
    if (pb.exact) pb.exact = false;
    else if (pb.trail.length > 1) pb.trail = pb.trail.slice(0, -1);
    else if (pb.trail.length === 1) {
      const main = pb.data && pb.data.mains.find((m) => m.key === pb.mainKey);
      pb.trail = [];
      if (!main || main.rootKeys.length === 1) pb.mainKey = null;
    } else pb.mainKey = null;
    replaceHashInPlace('#' + pbHashForState(), { delta: -1 });
    prevRoutedHash = location.hash;
    drillBackSafe = false;
    currentScrollKey = scrollKeyNow();
    renderPhonebook();
  }
  /* Gallery category back, same deep-link rule as pbBack. */
  function galleryBack() {
    if (drillBackSafe) { history.back(); return; }
    state.gallery.openCategory = null;
    replaceHashInPlace('#/gallery');
    prevRoutedHash = location.hash;
    drillBackSafe = false;
    showView('gallery');
    renderGallery();
  }
  function readApplicant() {
    try { const a = JSON.parse(localStorage.getItem(APPLICANT_KEY) || 'null'); return a && typeof a === 'object' ? a : {}; }
    catch (e) { return {}; }
  }
  function saveApplicant(fields) {
    const keep = {};
    Object.assign(keep, sanitizeApplicant(fields));
    /* A per-application বরাবর block (হাজির photo block, or a remote
       template's own borabor) must never overwrite the shared
       applicant borabor other letters use. */
    const tpl = currentTemplate();
    const ownBorabor = tpl && Array.isArray(tpl.boraborLines) && tpl.boraborLines.length &&
      tpl.boraborLines.join('|') !== DEFAULT_BORABOR.join('|');
    if (tpl && (tpl.id === HAZIR_APP_ID || ownBorabor)) {
      const prev = readApplicant();
      ['borabor1', 'borabor2', 'borabor3'].forEach((k) => { keep[k] = prev[k] || ''; });
    }
    try { localStorage.setItem(APPLICANT_KEY, JSON.stringify(keep)); } catch (e) {}
  }
  function readAppEdits() {
    try { const a = JSON.parse(localStorage.getItem(APP_EDITS_KEY) || 'null'); return a && typeof a === 'object' ? a : {}; }
    catch (e) { return {}; }
  }
  function saveAppEdit(id, subject, body) {
    const edits = readAppEdits();
    edits[id] = { subject, body };
    try { localStorage.setItem(APP_EDITS_KEY, JSON.stringify(sanitizeAppEdits(edits))); } catch (e) {}
  }
  function clearAppEdit(id) {
    const edits = readAppEdits();
    delete edits[id];
    try { localStorage.setItem(APP_EDITS_KEY, JSON.stringify(edits)); } catch (e) {}
  }
  function fieldLabel(f) { return state.lang === 'en' && f.labelEn ? f.labelEn : f.label; }
  function abFieldHtml(f, value) {
    const phFallback = f.type === 'date' ? (state.lang === 'en' ? 'DD/MM/YYYY' : 'দিন/মাস/বছর')
      : f.type === 'time' ? (state.lang === 'en' ? 'e.g. 9:00' : 'যেমন: ৯:০০') : '';
    const phText = (state.lang === 'en' && f.placeholderEn ? f.placeholderEn : f.placeholder) || phFallback;
    const ph = phText ? ` placeholder="${esc(phText)}"` : '';
    const mode = ['number', 'tel', 'date', 'time'].includes(f.type) ? ' inputmode="numeric"' : '';
    const inputType = f.type === 'date' || f.type === 'time' ? 'text' : (f.type || 'text');
    if (f.type === 'choice' && Array.isArray(f.options)) {
      const opts = f.options.map((o) =>
        `<option value="${esc(o.value)}"${o.value === value ? ' selected' : ''}>${esc(state.lang === 'en' && o.labelEn ? o.labelEn : o.label)}</option>`).join('');
      return `<div class="ab-field${f.wide ? ' wide' : ''}" data-ab-wrap="${f.key}"><label for="ab-f-${f.key}">${esc(fieldLabel(f))}</label><select id="ab-f-${f.key}" class="ab-input ab-select" data-ab-field="${f.key}">${opts}</select></div>`;
    }
    return `<div class="ab-field${f.wide ? ' wide' : ''}" data-ab-wrap="${f.key}"><label for="ab-f-${f.key}">${esc(fieldLabel(f))}</label><input id="ab-f-${f.key}" class="ab-input" type="${inputType}" data-ab-field="${f.key}" value="${esc(value == null ? '' : value)}"${ph}${mode} autocomplete="off"></div>`;
  }
  /* showWhen fields (e.g. the hazir অন্যান্য reason box) show only
     while their controlling field holds the named value. */
  function syncShowWhenFields() {
    const tpl = currentTemplate();
    templateFields(tpl).forEach((f) => {
      if (!f.showWhen) return;
      const wrap = document.querySelector('[data-ab-wrap="' + f.key + '"]');
      const control = $('ab-f-' + f.showWhen.key);
      if (!wrap || !control) return;
      wrap.style.display = control.value === f.showWhen.value ? '' : 'none';
    });
  }
  /* ----- AI আবেদন (web v51) -----
     New option beside the five Sheet applications. The user picks a
     type (existing types + সাধারণ আবেদন) or just writes the reason
     in simple words; the ai_application server action drafts the
     formal Bengali subject/body, which lands in the same editable
     subject/body + preview + PDF/JPG/print flow. Only reason + type
     + applicant name/কং/company are sent — never mobile/BP. If the
     endpoint is not live yet, a plain Bengali error + retry shows
     and the manual applications are unaffected. */
  function openAiApplication() {
    state.abedon.currentId = AI_APPLICATION_TEMPLATE.id;
    buildAbedonForm();
    goto('abedon-form');
  }
  function aiAbedonStatus(text, isError) {
    const el = $('ai-abedon-status');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', Boolean(isError));
  }
  async function draftAiApplication() {
    const reasonEl = $('ai-abedon-reason');
    const typeEl = $('ai-abedon-type');
    const btn = $('ai-abedon-draft');
    const reason = reasonEl ? reasonEl.value.trim() : '';
    state.abedon.aiReason = reason;
    state.abedon.aiType = typeEl ? typeEl.value : '';
    if (!reason) { aiAbedonStatus(L('ai_abedon_need_reason'), true); return; }
    const fields = collectAbedonFields();
    if (btn) { btn.disabled = true; btn.textContent = L('ai_abedon_working'); }
    aiAbedonStatus(L('ai_abedon_working'), false);
    const data = await aiRequest('ai_application', reason, {
      type: state.abedon.aiType || L('ai_abedon_general'),
      name: fields.name || '',
      company: fields.company || ''
    });
    const draft = normalizeAiApplicationDraft(data);
    if (btn) btn.disabled = false;
    if (draft) {
      $('abedon-subject').value = draft.subject;
      $('abedon-body').value = draft.body;
      state.abedon.manualEdit = true;
      saveAppEdit(AI_APPLICATION_TEMPLATE.id, draft.subject, draft.body);
      updateAbedonResetBtn();
      scheduleLetterRender();
      aiAbedonStatus(L('ai_abedon_done'), false);
      if (btn) btn.textContent = L('ai_abedon_draft_btn');
      return;
    }
    const text = data && data.error === 'quota' ? L('ai_quota')
      : data && data.error === 'offline' ? L('ai_offline')
      : data && data.error === 'timeout' ? L('ai_timeout')
      : data && data.error === 'bad_query' ? L('ai_abedon_need_reason')
      : (data && data.message_bn && state.lang === 'bn')
        ? String(data.message_bn) : L('ai_abedon_failed');
    aiAbedonStatus(text, true);
    if (btn) btn.textContent = L('ai_abedon_retry');
  }
  function buildAbedonForm() {
    const tpl = currentTemplate(); if (!tpl) return;
    const applicant = readApplicant();
    const saved = state.abedon.fieldValues[tpl.id] || {};
    const defaults = defaultApplicationFields(tpl, new Date());
    const val = (k, d) => (saved[k] != null ? saved[k] : (applicant[k] != null && applicant[k] !== '' ? applicant[k] : (d == null ? '' : d)));
    const common = [
      { key: 'brush', label: L('field_brush'), type: 'text' },
      { key: 'name', label: L('field_name'), type: 'text' },
      { key: 'rank', label: L('field_rank'), type: 'text' },
      { key: 'bp', label: L('field_bp'), type: 'text' },
      { key: 'company', label: L('field_company'), type: 'text' },
      { key: 'mobile', label: L('field_mobile'), type: 'tel' },
      { key: 'date', label: L('field_date'), type: 'text', placeholder: L('date_placeholder') }
    ];
    if (tpl.id === 'ration-uttolon') {
      /* রেশন আইডি নম্বর sits right after BP — only in বকেয়া রেশন উত্তোলন. */
      common.splice(4, 0, { key: 'rationId', label: L('field_ration_id'), type: 'text' });
    }
    const commonVals = {
      brush: val('brush', ''), name: val('name', ''), rank: val('rank', 'কং'),
      bp: val('bp', ''), rationId: val('rationId', ''), company: val('company', 'সি কোম্পানি'), mobile: val('mobile', ''),
      date: saved.date != null ? saved.date : formatDateDMY(new Date())
    };
    if (state.session) {
      if (!commonVals.brush) commonVals.brush = state.session.brush || '';
      if (!commonVals.name) commonVals.name = state.session.name || '';
      const me = findMemberByBrush(state.data.members, commonVals.brush);
      if (me) {
        if (!commonVals.name) commonVals.name = me.fullName || '';
        if (me.rank) commonVals.rank = me.rank;
        if (me.comp) commonVals.company = companyDisplay(me.comp);
      }
    }
    /* বরাবর: template lines when the template carries its own
       (remote borabor / hazir photo block); saved edits win. A
       template carrying only the default block still respects a
       member's own saved applicant borabor. */
    const tplBorabor = Array.isArray(tpl.boraborLines) ? tpl.boraborLines : [];
    const applicantBorabor = [applicant.borabor1, applicant.borabor2, applicant.borabor3]
      .map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
    const useTplBorabor = tplBorabor.length > 0 &&
      (tplBorabor.join('|') !== DEFAULT_BORABOR.join('|') ||
        !applicantBorabor.length ||
        applicantBorabor.join('|') === DEFAULT_BORABOR.join('|'));
    const boraborVals = useTplBorabor ? {
      borabor1: saved.borabor1 != null ? saved.borabor1 : (tplBorabor[0] || ''),
      borabor2: saved.borabor2 != null ? saved.borabor2 : (tplBorabor[1] || ''),
      borabor3: saved.borabor3 != null ? saved.borabor3 : (tplBorabor[2] || '')
    } : {
      borabor1: val('borabor1', t('borabor1') || DEFAULT_BORABOR[0]),
      borabor2: val('borabor2', t('borabor2') || DEFAULT_BORABOR[1]),
      borabor3: val('borabor3', t('borabor3') || DEFAULT_BORABOR[2])
    };
    const extraFields = templateFields(tpl);
    const extraHtml = extraFields.map((f) => abFieldHtml(f, saved[f.key] != null ? saved[f.key] : defaults[f.key])).join('');
    const isAiAbedon = tpl.id === AI_APPLICATION_TEMPLATE.id;
    const aiTypeOptions = [L('ai_abedon_general')]
      .concat(getApplicationTemplates().map((x) => x.title));
    const aiHtml = isAiAbedon ? `
      <div class="ab-card ai-abedon-card">
        <h3 class="ab-card-title">${esc(L('ai_abedon_title'))}</h3>
        <div class="ai-abedon-fields">
          <label for="ai-abedon-type">${esc(L('ai_abedon_type'))}</label>
          <select id="ai-abedon-type" class="ai-abedon-select">
            ${aiTypeOptions.map((o) => `<option value="${esc(o)}"${o === state.abedon.aiType ? ' selected' : ''}>${esc(o)}</option>`).join('')}
          </select>
          <label for="ai-abedon-reason">${esc(L('ai_abedon_reason'))}</label>
          <textarea id="ai-abedon-reason" class="ai-abedon-reason" rows="3" maxlength="1000" placeholder="${esc(L('ai_abedon_reason_ph'))}">${esc(state.abedon.aiReason || '')}</textarea>
          <button id="ai-abedon-draft" type="button" class="gradient-btn grad-purple ai-abedon-draft-btn">${esc(L('ai_abedon_draft_btn'))}</button>
          <p id="ai-abedon-status" class="ai-abedon-status" role="status"></p>
        </div>
      </div>` : '';
    $('abedon-fields').innerHTML = `
      <div class="ab-card">
        <h3 class="ab-card-title">${L('applicant_info')}</h3>
        <div class="ab-grid">${common.map((f) => abFieldHtml(f, commonVals[f.key])).join('')}</div>
        <p id="abedon-hint" class="ab-hint"></p>
      </div>
      <div class="ab-card">
        <h3 class="ab-card-title">${L('borabor_title')}</h3>
        <div class="ab-grid">
          ${abFieldHtml({ key: 'borabor1', label: L('line_label', { n: D(1) }), type: 'text', wide: true }, boraborVals.borabor1)}
          ${abFieldHtml({ key: 'borabor2', label: L('line_label', { n: D(2) }), type: 'text', wide: true }, boraborVals.borabor2)}
          ${abFieldHtml({ key: 'borabor3', label: L('line_label', { n: D(3) }), type: 'text', wide: true }, boraborVals.borabor3)}
        </div>
      </div>
      ${isAiAbedon ? aiHtml : (extraFields.length ? `<div class="ab-card"><h3 class="ab-card-title">${L('application_info')}</h3><div class="ab-grid">${extraHtml}</div></div>` : '')}`;
    $('abedon-form-title').textContent = isAiAbedon ? L('ai_abedon_title') : applicationCardTitle(tpl);
    if (isAiAbedon) {
      const draftBtn = $('ai-abedon-draft');
      if (draftBtn) draftBtn.addEventListener('click', draftAiApplication);
      const reasonEl = $('ai-abedon-reason');
      if (reasonEl) reasonEl.addEventListener('input', () => {
        state.abedon.aiReason = reasonEl.value;
      });
      const typeEl = $('ai-abedon-type');
      if (typeEl) typeEl.addEventListener('change', () => {
        state.abedon.aiType = typeEl.value;
      });
    }
    syncShowWhenFields();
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
    const values = buildTemplateValues(collectAbedonFields(), tpl);
    $('abedon-subject').value = substituteTemplate(tpl.subject, values);
    $('abedon-body').value = substituteTemplate(tpl.body, values);
  }
  function refreshAbedonForm(rebuild) {
    if (rebuild) { buildAbedonForm(); return; }
    const tpl = currentTemplate(); if (!tpl) return;
    $('abedon-form-title').textContent = applicationCardTitle(tpl);
    if (!state.abedon.manualEdit) regenerateAbedonText();
    scheduleLetterRender();
  }
  function updateAbedonResetBtn() {
    const tpl = currentTemplate();
    $('abedon-reset').hidden = !state.abedon.manualEdit ||
      (tpl && tpl.id === AI_APPLICATION_TEMPLATE.id);
  }
  function openApplication(id) {
    const list = getApplicationTemplates();
    if (!list.some((t) => t.id === id)) return;
    /* Double-tap on the already-open form keeps its edits. */
    if (state.view === 'abedon-form' &&
        state.abedon.currentId === id) return;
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
    syncShowWhenFields();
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
          if (hint) hint.textContent = L('member_found', { name: m.fullName });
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
        document.fonts.load('400 34px "Noto Serif Bengali"'),
        document.fonts.load('700 34px "Noto Serif Bengali"')
      ]).then(finish).catch(finish);
      if (document.fonts.ready && typeof document.fonts.ready.then === 'function') document.fonts.ready.then(finish).catch(() => {});
      setTimeout(finish, 1500);
    } else {
      state.abedon.fontsReady = true;
      draw();
    }
  }
  /* A4 canvas renderer (~200dpi). One renderer for preview + JPG/PDF/print. */
  /* Traditional Bangladeshi আবেদন look: serif Bengali (Noto Serif
     Bengali, OFL) on the letter page only — app UI font unchanged.
     Preview, JPG, PDF and print all share this one renderer. */
  function letterFont(px, bold) { return (bold ? '700 ' : '400 ') + px + 'px "Noto Serif Bengali", "Noto Sans Bengali", serif'; }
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
    const indent = o.firstLineIndent || 0;
    let lines;
    if (indent > 0) {
      const words = String(text || '').split(/\s+/).filter(Boolean);
      lines = [];
      let cur = '';
      let limit = w - indent;
      for (const word of words) {
        const test = cur ? cur + ' ' + word : word;
        if (ctx.measureText(test).width <= limit || !cur) { cur = test; continue; }
        lines.push(cur); cur = word; limit = w;
      }
      if (cur) lines.push(cur);
      if (!lines.length) lines = [''];
    } else {
      lines = wrapTextLines(ctx, text, w);
    }
    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      const lineX = idx === 0 ? x + indent : x;
      const lineW2 = idx === 0 ? w - indent : w;
      const isLast = idx === lines.length - 1;
      const words = line.split(' ').filter(Boolean);
      if (o.justify && !isLast && words.length > 1) {
        const lineW = ctx.measureText(line).width;
        const extra = (lineW2 - lineW) / (words.length - 1);
        let cx = lineX;
        words.forEach((word, wi) => {
          ctx.fillText(word, cx, y);
          cx += ctx.measureText(word).width + ctx.measureText(' ').width + extra;
          if (wi === words.length - 1) return;
        });
      } else {
        ctx.fillText(line, lineX, y);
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
    const lineH = fontPx * 1.65;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111111';
    ctx.textBaseline = 'alphabetic';
    let y = T + fontPx;
    ctx.font = letterFont(fontPx, false);
    if (!model.dateAtBottom) {
      ctx.textAlign = 'right';
      ctx.fillText(model.dateLine, L + contentW, y);
      y += lineH * 1.3;
    }
    ctx.textAlign = 'left';
    ctx.font = letterFont(fontPx, true);
    ctx.fillText('বরাবর', L, y);
    y += lineH;
    ctx.font = letterFont(fontPx, false);
    const boraborIndent = model.hazirSignature ? Math.round(18 * mm) : 0;
    model.boraborLines.forEach((line) => { y = drawWrapped(ctx, line, L + boraborIndent, y, contentW - boraborIndent, lineH, {}); });
    y += lineH * 0.5;
    if (model.mediumLine) {
      y = drawWrapped(ctx, model.mediumLine, L, y, contentW, lineH, {});
      y += lineH * 0.5;
    }
    ctx.font = letterFont(fontPx, true);
    const subjLabel = model.hazirSignature ? 'বিষয় :- ' : 'বিষয়: ';
    const subjLabelW = ctx.measureText(subjLabel).width;
    ctx.fillText(subjLabel, L, y);
    const subjLines = wrapTextLines(ctx, model.subject, Math.max(60, contentW - subjLabelW));
    const underlineSubj = (text, x, yy) => {
      if (!text) return;
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = Math.max(1, fontPx * 0.03);
      ctx.beginPath();
      ctx.moveTo(x, yy + fontPx * 0.18);
      ctx.lineTo(x + ctx.measureText(text).width, yy + fontPx * 0.18);
      ctx.stroke();
    };
    ctx.fillText(subjLines[0] || '', L + subjLabelW, y);
    underlineSubj(subjLines[0] || '', L + subjLabelW, y);
    y += lineH;
    subjLines.slice(1).forEach((line) => { ctx.fillText(line, L, y); underlineSubj(line, L, y); y += lineH; });
    y += lineH * 0.6;
    ctx.font = letterFont(fontPx, false);
    model.paragraphs.forEach((p, i) => {
      y = drawWrapped(ctx, p, L, y, contentW, lineH,
        { justify: true, firstLineIndent: i === 0 ? 0 : Math.round(12 * mm) });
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
    if (model.hazirSignature) {
      /* Photo block: বিনীত (underlined) + signature lines; the
         তারিখ sits at the bottom-left, level with the block. */
      const sigTopY = y;
      ctx.fillText('বিনীত', bx, y);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = Math.max(1, fontPx * 0.03);
      ctx.beginPath();
      ctx.moveTo(bx, y + fontPx * 0.18);
      ctx.lineTo(bx + ctx.measureText('বিনীত').width, y + fontPx * 0.18);
      ctx.stroke();
      if (model.dateAtBottom) ctx.fillText(model.dateLine, L, sigTopY + lineH * 2.2);
      y += lineH * 1.6;
      sigLines.forEach((line) => { y = drawWrapped(ctx, line, bx, y, blockW, lineH, {}); });
    } else {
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
    }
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
    if (!canvas || typeof canvas.toBlob !== 'function') { toast(L('image_failed')); return; }
    renderLetterPreview();
    canvas.toBlob((blob) => {
      if (!blob) { toast(L('image_failed')); return; }
      cb(blob, canvas);
    }, 'image/jpeg', 0.92);
  }
  function abedonRequiredMissing() {
    // Returns the first empty required field, or '' when all filled / body hand-edited.
    const tpl = currentTemplate(); if (!tpl) return '';
    if (state.abedon.manualEdit) return '';
    const missing = findApplicationRequiredMissing(tpl, collectAbedonFields());
    if (!missing) return '';
    return { key: missing.key, label: missing.def ? fieldLabel(missing.def) : missing.key };
  }
  function abedonGuard() {
    const missing = abedonRequiredMissing();
    if (!missing) return true;
    toast(L('required_toast', { label: missing.label }));
    const el = $('ab-f-' + missing.key);
    if (el) { try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} try { el.focus(); } catch (e) {} }
    return false;
  }
  function downloadAbedonJpg() {
    const tpl = currentTemplate(); if (!tpl) return;
    if (!abedonGuard()) return;
    recordApplication(tpl, 'JPG');
    const brush = collectAbedonFields().brush;
    abedonCanvasBlob((blob) => saveBlob(blob, applicationFileName(tpl.id, brush, 'jpg')));
  }
  async function downloadAbedonPdf() {
    const tpl = currentTemplate(); if (!tpl) return;
    if (!abedonGuard()) return;
    recordApplication(tpl, 'PDF');
    const brush = collectAbedonFields().brush;
    abedonCanvasBlob(async (blob, canvas) => {
      try {
        const buf = await blob.arrayBuffer();
        const pdf = buildPdfFromJpeg(new Uint8Array(buf), canvas.width, canvas.height);
        saveBlob(new Blob([pdf], { type: 'application/pdf' }), applicationFileName(tpl.id, brush, 'pdf'));
      } catch (e) { toast(L('pdf_failed')); }
    });
  }
  function printAbedon() {
    if (!abedonGuard()) return;
    recordApplication(currentTemplate(), 'Print');
    const canvas = $('abedon-canvas');
    if (!canvas || typeof canvas.toDataURL !== 'function') { toast(L('print_failed')); return; }
    renderLetterPreview();
    try {
      $('abedon-print-img').src = canvas.toDataURL('image/jpeg', 0.92);
    } catch (e) { toast(L('print_failed')); return; }
    setTimeout(() => window.print(), 60);
  }
  /* Welcome-box update button (owner, v53): visible only while an
     update is available (forced min_version or a waiting service
     worker); the developer button then shrinks/shifts left and the
     same-style আপডেট box sits on its right. Tap reuses the existing
     update flow (update_link download, else SW skip-waiting/reload). */
  function renderWelcomeUpdate() {
    const btn = $('welcome-update-btn');
    const row = document.querySelector('.welcome-actions');
    if (!btn || !row) return;
    const available = !!(state.welcomeUpdate.control || state.welcomeUpdate.sw);
    btn.hidden = !available;
    row.classList.toggle('has-update', available);
  }
  function onWelcomeUpdateTap() {
    if (state.welcomeUpdate.worker) {
      state.welcomeUpdate.worker.postMessage({ type: 'SKIP_WAITING' });
    } else if (state.control &&
        isHttpsUrl(webUpdateLinkFor(state.control.update_link,
          isIosLike(navigator.userAgent, navigator.platform,
            navigator.maxTouchPoints)))) {
      window.open(webUpdateLinkFor(state.control.update_link,
        isIosLike(navigator.userAgent, navigator.platform,
          navigator.maxTouchPoints)), '_blank', 'noopener');
    } else {
      location.reload();
    }
  }
  /* ----- admin controls ----- */
  function applyControl() {
    const c = state.control;
    /* A member blocked while logged in is signed out on next sync;
       the owner can never be blocked. */
    if (state.session && !isOwnerSession(state.session) &&
        isBlockedBrush(c.blocked_brushes, state.session.brush)) {
      clearSession();
      applyLoginGate();
      toast(L('login_blocked'));
    }
    /* Maintenance blocks everyone except the protected owner
       session, so the owner can always turn it back off. */
    const maintenance = c.app_status === 'maintenance' && !isOwnerSession(state.session);
    $('maintenance-overlay').hidden = !maintenance;
    if (maintenance) {
      $('maintenance-text').textContent = newsItemText(parseNewsList(c.notice_text)[0]) || L('maintenance_default');
    }
    const notice = c.notice_text || '';
    const newsList = parseNewsList(notice);
    let dismissed = '';
    try { dismissed = localStorage.getItem(NOTICE_DISMISS_KEY) || ''; } catch (e) {}
    const showNotice = !maintenance && newsList.length > 0 && dismissed !== fnvHash(notice);
    $('notice-banner').hidden = !showNotice;
    if (showNotice) $('notice-text').textContent = newsItemText(newsList[0]);
    $('manage-notice').hidden = newsList.length === 0;
    if (newsList.length) {
      $('manage-notice-text').innerHTML = newsList.map((it) =>
        '<span class="manage-news-item">' +
        (it.title ? '<strong>' + esc(it.title) + '</strong>' : '') +
        (it.body ? '<span>' + esc(it.body) + '</span>' : '') +
        '</span>').join('');
    }
    /* Web: latest_version is the Android versionCode and update_text is
       stale Android copy — neither may drive a web banner. Only the
       service-worker flow (soft) and min_version (force) apply here. */
    const { forced: forcedUpdate, needsUpdate } = evaluateWebUpdate(c);
    state.welcomeUpdate.control = needsUpdate;
    renderWelcomeUpdate();
    const updateMsg = L('update_available_msg');
    $('update-banner').hidden = !needsUpdate;
    $('manage-update').hidden = !needsUpdate;
    if (needsUpdate) {
      $('update-banner-text').textContent = updateMsg;
      $('manage-update-text').textContent = updateMsg;
      $('update-dialog-text').textContent = updateMsg;
      const linkBtn = $('update-link-btn');
      const reloadBtn = $('update-reload-btn');
      /* iPhone can never install an .apk update_link: hide it and
         keep the reload/SW path there. */
      const updateLink = webUpdateLinkFor(c.update_link,
        isIosLike(navigator.userAgent, navigator.platform,
          navigator.maxTouchPoints));
      if (isHttpsUrl(updateLink)) { linkBtn.href = updateLink; linkBtn.hidden = false; reloadBtn.hidden = true; }
      else { linkBtn.hidden = true; reloadBtn.hidden = false; }
      const nowBtn = $('update-now');
      if (isHttpsUrl(updateLink)) { nowBtn.href = updateLink; nowBtn.hidden = false; } else nowBtn.hidden = true;
      const mLink = $('manage-update-link');
      if (isHttpsUrl(updateLink)) { mLink.href = updateLink; mLink.hidden = false; } else mLink.hidden = true;
      if (forcedUpdate && !applyControl._dialogShown) { openDialog('update-dialog'); applyControl._dialogShown = true; }
    } else {
      closeDialog('update-dialog');
    }
    renderCounts();
    renderAiChrome();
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
  async function syncNow(manual, opts) {
    const quiet = Boolean(opts && opts.quiet);
    if (manual) state.phonebook.stale = true; /* refetch on next phonebook open */
    if (state.syncing) return 'busy';
    if (!syncConfigured()) {
      if (manual && !quiet) toast(L('sync_link_missing'));
      return 'failed';
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (manual && !quiet) toast(L('offline_saved_shown'));
      return 'offline';
    }
    state.syncing = true;
    $('sync-btn').classList.add('spinning');
    $('sync-status').textContent = L('syncing');
    syncApplications(manual); /* independent: template refresh never blocks data sync */
    syncProfilePhotos(); /* profile photos refresh with sync */
    syncEmergency(manual); /* independent: emergency-number refresh never blocks data sync */
    syncTexts(manual); /* independent: text refresh never blocks data sync */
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
        if (!passesSyncFloor(newMembers.length, state.data.members.length, MIN_MEMBERS_FLOOR)) throw new Error('members floor');
      }
      if (SheetConfig.DRIVERS_CSV_URL) {
        driversBody = await fetchText(SheetConfig.DRIVERS_CSV_URL);
        const { headers, objects } = rowsToObjects(parseCSV(driversBody));
        if (!hasHeaders(headers, ['id', 'name'])) throw new Error('drivers headers');
        const parsed = mapDrivers(objects);
        if (passesSyncFloor(parsed.length, state.data.drivers.length, 1)) newDrivers = parsed;
      }
      if (SheetConfig.SENIOR_OFFICERS_CSV_URL) {
        officersBody = await fetchText(SheetConfig.SENIOR_OFFICERS_CSV_URL);
        const { headers, objects } = rowsToObjects(parseCSV(officersBody));
        if (hasHeaders(headers, ['id', 'name'])) {
          const parsed = mapOfficers(objects);
          if (passesSyncFloor(parsed.length, state.data.officers.length, MIN_OFFICERS_FLOOR)) newOfficers = parsed;
        }
      }
      const newHash = await sha256Hex(membersBody + '\n' + driversBody + '\n' + officersBody);
      const unchanged = shouldSkipSync(state.control.data_version || 0, state.hash, newControl.data_version || 0, newHash);
      state.control = newControl;
      state.dataReady = true;
      state.lastSyncAt = Date.now();
      if (!unchanged) {
        if (newMembers) { state.data.members = newMembers; applyLocalMembers(); }
        if (newDrivers) state.data.drivers = newDrivers;
        if (newOfficers) state.data.officers = newOfficers;
        state.hash = newHash;
        state.source = 'remote';
        state.memberShown = 60;
        if (state.standbyResults != null) {
          state.standbyResults = generateStandbyList(state.standbyResults.map((r) => r.brushDigits), state.data.members);
        }
        renderAll();
        if (manual && !quiet) toast(L('data_updated'));
      } else if (manual && !quiet) {
        toast(L('data_current'));
      }
      saveCache();
      applyControl();
      renderCounts();
      $('sync-status').textContent = '';
      return unchanged ? 'current' : 'updated';
    } catch (e) {
      $('sync-status').textContent = '';
      const kind = classifyError(e,
        typeof navigator === 'undefined' || navigator.onLine !== false);
      if (manual && !quiet) {
        toast(L(errorMessageKey(kind)) +
          (state.data.members.length
            ? ' ' + L('empty_cached_note') : ''), 4000);
      }
      return 'failed:' + kind;
    } finally {
      state.syncing = false;
      $('sync-btn').classList.remove('spinning');
    }
  }
  /* ----- install guide (Play Protect) -----
     Inline-SVG phone illustrations drawn in code: works fully offline,
     no external assets. Steps 3-4 highlight the button to tap with a
     red ring + arrow; button labels follow the current language. */
  function guideSvg(step) {
    const ink = '#22304A', muted = '#8494B0', accent = '#2389AC', red = '#E5484D', soft = '#EAF2F8';
    const phone = (inner) =>
      '<svg viewBox="0 0 150 250" width="118" height="197" role="img" aria-hidden="true">' +
      '<rect x="8" y="4" width="134" height="242" rx="18" fill="#FFFFFF" stroke="' + ink + '" stroke-width="3"/>' +
      '<rect x="58" y="12" width="34" height="5" rx="2.5" fill="' + muted + '"/>' + inner + '</svg>';
    const dialog = (inner) =>
      '<rect x="24" y="70" width="102" height="110" rx="10" fill="#FFFFFF" stroke="' + muted + '" stroke-width="1.6"/>' + inner;
    const lines = (y) =>
      '<rect x="36" y="' + y + '" width="78" height="7" rx="3.5" fill="' + soft + '"/>' +
      '<rect x="36" y="' + (y + 13) + '" width="60" height="7" rx="3.5" fill="' + soft + '"/>';
    const btn = (x, y, w, label, fill, color, fs) =>
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="22" rx="11" fill="' + fill + '"/>' +
      '<text x="' + (x + w / 2) + '" y="' + (y + 15) + '" text-anchor="middle" font-size="' + (fs || 10.5) + '" font-weight="700" fill="' + color + '">' + esc(label) + '</text>';
    const ring = (cx, cy, rx, ry) =>
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="' + red + '" stroke-width="3"/>' +
      '<path d="M' + (cx + rx + 6) + ' ' + (cy - 16) + ' L' + (cx + rx - 6) + ' ' + (cy - 4) + '" stroke="' + red + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M' + (cx + rx - 13) + ' ' + (cy - 6) + ' L' + (cx + rx - 6) + ' ' + (cy - 4) + ' L' + (cx + rx - 4) + ' ' + (cy - 12) + '" fill="none" stroke="' + red + '" stroke-width="3" stroke-linecap="round"/>';
    if (step === 1) {
      return phone(
        '<rect x="52" y="42" width="46" height="46" rx="12" fill="' + accent + '"/>' +
        '<path d="M75 52 v22 M65 65 l10 10 10-10" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        lines(104) + btn(38, 140, 74, L('guide_svg_update'), accent, '#FFFFFF') +
        '<rect x="52" y="182" width="46" height="6" rx="3" fill="' + soft + '"/>'
      );
    }
    if (step === 2) {
      return phone(dialog(
        '<path d="M75 84 L94 116 H56 Z" fill="#FFC53D" stroke="' + ink + '" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<text x="75" y="112" text-anchor="middle" font-size="17" font-weight="800" fill="' + ink + '">!</text>' +
        '<text x="75" y="132" text-anchor="middle" font-size="10.5" font-weight="700" fill="' + ink + '">Play Protect</text>' +
        lines(140) + btn(46, 196, 58, L('guide_svg_cancel'), soft, ink)
      ));
    }
    if (step === 3) {
      return phone(dialog(
        lines(84) +
        btn(40, 118, 70, L('guide_svg_more'), '#FFFFFF', accent, 9.5) + ring(75, 129, 44, 16) +
        btn(46, 152, 58, L('guide_svg_cancel'), soft, ink)
      ));
    }
    if (step === 4) {
      return phone(dialog(
        lines(84) +
        btn(34, 118, 82, L('guide_svg_install'), accent, '#FFFFFF', state.lang === 'bn' ? 9 : 9.5) + ring(75, 129, 50, 16) +
        btn(46, 152, 58, L('guide_svg_cancel'), soft, ink)
      ));
    }
    return phone(
      '<circle cx="75" cy="78" r="24" fill="#33D185"/>' +
      '<path d="M64 78 l8 8 15-16" stroke="#FFFFFF" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<rect x="52" y="118" width="46" height="46" rx="12" fill="' + accent + '"/>' +
      '<text x="75" y="148" text-anchor="middle" font-size="15" font-weight="800" fill="#FFFFFF">DMP</text>' +
      btn(45, 182, 60, L('guide_svg_open'), accent, '#FFFFFF')
    );
  }
  function renderInstallGuide() {
    const box = $('install-guide-steps'); if (!box) return;
    box.innerHTML = [1, 2, 3, 4, 5].map((n) =>
      '<div class="guide-step"><span class="guide-step-num">' + D(n) + '</span>' +
      '<div class="guide-step-body"><p class="guide-step-text">' + esc(L('guide_step' + n)) + '</p>' +
      '<div class="guide-step-art">' + guideSvg(n) + '</div></div></div>'
    ).join('');
  }
  function openInstallGuide() {
    renderInstallGuide();
    openDialog('install-guide-overlay');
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
    const ids = ['lightbox', 'profile-photo-overlay', 'member-add-overlay', 'update-dialog', 'welcome-overlay', 'dev-overlay', 'feedback-overlay', 'faq-overlay', 'officer-overlay', 'install-guide-overlay', 'share-overlay'];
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
    $('dev-line1').textContent = L('dev_line1', { brush: D('9561'), phone });
    $('dev-line2').textContent = L('dev_line2', { comp, bp });
    $('dev-blood').textContent = L('dev_blood', { b: blood });
    $('dev-phone').textContent = phone;
    $('dev-call').href = 'tel:' + phone;
    $('dev-whatsapp').href = ownerWhatsappLink(state.session);
    $('dev-copy').setAttribute('data-copy', phone);
    openDialog('dev-overlay');
  }
  async function sharePayload(data, copiedMsg) {
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(data.text + ' ' + data.url, copiedMsg);
  }
  function openShareOptions() { openDialog('share-overlay'); }
  function shareLinkOption() {
    closeDialog('share-overlay');
    sharePayload(buildSharePayload('link', state.lang), L('link_copied'));
  }
  function shareFullOption() {
    closeDialog('share-overlay');
    sharePayload(buildSharePayload('full', state.lang), L('apk_link_copied'));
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
    if (view === 'owner' && state.role === 'MEMBER') {
      /* #/owner for a normal member (or logged out) never opens
         the Owner/Admin panel — fall back Home, clean the hash. */
      replaceHashInPlace('#/home', { depth: 0, rootDepth: 0 });
      view = 'home';
    }
    if (!VIEWS.includes(view)) view = 'home';
    /* Stage 8: remember the outgoing route's scroll, then the
       incoming route restores its own (fresh routes start top). */
    captureScroll();
    currentScrollKey = scrollKeyNow();
    const tabs = syncPrimaryTabs();
    if (tabs.includes(view)) lastPrimaryView = view;
    const prev = state.view;
    const prevIdx = tabs.indexOf(prev);
    const nextIdx = tabs.indexOf(view);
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
    $('top-subtitle').textContent = subtitleFor(view);
    $('back-home-btn').hidden = view === 'home';
    updateNavIndicator(view);
    const navTab = navTabForView(view, tabs, lastPrimaryView);
    document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.getAttribute('data-view') === navTab));
    if (view === 'manage') {
      renderNotifications();
      /* Return to আপডেট keeps the loaded inbox — no refetch
         (stage 9). First entry / failed load still syncs; the
         60s interval and inbox-open refresh keep it current. */
      if (!state.notifications.loaded) syncNotifications();
    }
    if (view === 'owner') {
      /* Owner tab tap lands straight on the Owner Control tile
         grid; returning via Back/Forward keeps the open panel. */
      if (prev !== 'owner') showOwnerView('menu', { scroll: false });
      renderOwnerControl();
    }
    if (view === 'dialer') {
      if (prev !== 'dialer') renderDialer();
      ensurePhonebookData();
    }
    if (view === 'abedon') renderAbedonList();
    if (view === 'law') { renderLaw(); syncLawData(); lawProgressSyncPull(); }
    if (view === 'abedon-form') ensureAbedonForm();
    if (view === 'phonebook') {
      if (prev !== 'phonebook') {
        state.emergency.openUnit = null;
        state.phonebook.mainKey = null;
        state.phonebook.trail = [];
        state.phonebook.exact = false;
      }
      renderPhonebook();
      ensurePhonebookData();
      syncEmergency();
    }
    /* Stage 8: returning to a route restores its scroll;
       a fresh route has none saved and starts at the top. */
    restoreSavedScroll();
    scheduleSaveSavedUi();
  }

  /* ---------------- Law শিখুন (web v64) ----------------
     Public section for every member. All headings/lessons/MCQs
     come from the Sheet law_* tabs; cached for offline reading,
     bundled category fallback so the screen never blanks. */
  const LAW_ICONS = {
    scale: 'M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z',
    list: 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
    book: 'M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z',
    exam: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
    target: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-14c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm0 8c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
    history: 'M13 3a9 9 0 0 0-9 9H1l4 4 4-4H5a8 8 0 1 1 8 8 8 8 0 0 1-8-8H3a10 10 0 1 0 10-10zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
    definition: 'M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z',
    difference: 'M9.01 14H2v2h7.01v3L13 15l-3.99-4v3zm5.98-1v-3H22V8h-7.01V5L11 9l3.99 4z',
    problem: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.57 4 3.5c0 .88-.35 1.68-.93 2.25z',
    gavel: 'M1 21h12v2H1v-2zM5.24 8.07l2.83-2.83 7.07 7.07-2.83 2.83-7.07-7.07zM12.32 1l2.83 2.83-2.12 2.12-2.83-2.83L12.32 1zM3.83 9.49l2.83-2.83 7.07 7.07-2.83 2.83-7.07-7.07zM16.73 8.24l1.41-1.41 4.24 4.24-1.41 1.41-4.24-4.24zM21.54 13.88l-2.83 2.83-7.07-7.07 2.83-2.83 7.07 7.07z',
    shield: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z',
    evidence: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
    duty: 'M12 2l2.4 2.4 3.4-.5 1 3.3 3 1.8-1.4 3.1 1.4 3.1-3 1.8-1 3.3-3.4-.5L12 22l-2.4-2.4-3.4.5-1-3.3-3-1.8L3.6 12 2.2 8.9l3-1.8 1-3.3 3.4.5L12 2z',
    power: 'M7 2v11h3v9l7-12h-4l4-8z',
    procedure: 'M3 3h6v6H3V3zm12 0h6v6h-6V3zM9 15h6v6H9v-6zM6 9v3h12V9h-2v1H8V9H6zm5 3v3h2v-3h-2z',
    search: 'M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z',
    star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
    bank: 'M2 20h20v-4H2v4zm2-3h2v2H4v-2zM2 4v4h20V4H2zm4 3H4V5h2v2zm-4 7h20v-4H2v4zm2-1h2v2H4v-2z',
    wrong: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z',
    unknown: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.57 4 3.5c0 .88-.35 1.68-.93 2.25z',
    advice: 'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z',
    info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-8h-2v6h2V9z',
    /* aliases matching the Sheet icon keys */
    question: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.57 4 3.5c0 .88-.35 1.68-.93 2.25z',
    check: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z',
    timer: 'M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-1.84-1.49-4.16-2.38-6.45-2.45V4h-2v1.52c-4.74.34-8.5 4.29-8.5 9.11C3.5 19.7 7.55 23.75 12.5 23.75s9-4.05 9-9.12c0-2.45-.97-4.67-2.47-6.24zM12.5 21.75c-3.94 0-7-3.06-7-7.12 0-3.94 3.06-7.13 7-7.13s7 3.19 7 7.13c0 4.06-3.06 7.12-7 7.12z',
    swap: 'M9.01 14H2v2h7.01v3L13 15l-3.99-4v3zm5.98-1v-3H22V8h-7.01V5L11 9l3.99 4z',
    alert: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
    eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z',
    layers: 'M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z',
    hand: 'M23 5.5V20c0 2.2-1.8 4-4 4h-7.3c-1.08 0-2.1-.43-2.85-1.19L1 14.83V12.5L6.5 18V4c0-.83.67-1.5 1.5-1.5S9.5 3.17 9.5 4v7.5h1V2.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V11h1V3.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V11h1V5.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5z',
    gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94L14.4 2.81c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
    cross: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z',
    chat: 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z'
  };
  const LAW_GRADS = ['grad-indigo', 'grad-emerald', 'grad-amber',
    'grad-purple', 'grad-cyan', 'grad-gold', 'grad-red'];
  function lawIconSvg(key, size) {
    const d = LAW_ICONS[key] || LAW_ICONS.book;
    return '<svg viewBox="0 0 24 24" width="' + (size || 22) +
      '" height="' + (size || 22) + '" fill="currentColor" aria-hidden="true">' +
      '<path d="' + d + '"/></svg>';
  }
  function lawData() {
    if (!state.law.data) {
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(LAW_CACHE_KEY) || 'null'); } catch (e) {}
      if (cached && Array.isArray(cached.categories) && cached.categories.length) {
        state.law.data = cached;
      } else {
        state.law.data = { meta: LAW_FALLBACK_META,
          categories: LAW_FALLBACK_CATEGORIES, lessons: [], mcqs: [] };
      }
      try {
        state.law.history = normalizeLawHistory(
          JSON.parse(localStorage.getItem(LAW_HISTORY_KEY) || 'null'));
        const unk = JSON.parse(localStorage.getItem(LAW_UNKNOWN_KEY) || '[]');
        state.law.unknown = Array.isArray(unk) ? unk.map(String) : [];
      } catch (e) {}
    }
    return state.law.data;
  }
  function lawMeta() {
    const m = (lawData().meta || {});
    return {
      home: m.home || LAW_FALLBACK_META.home,
      disclaimer: m.disclaimer || LAW_FALLBACK_META.disclaimer
    };
  }
  function lawTitle(row) {
    if (!row) return '';
    return state.lang === 'en'
      ? (row.titleEn || row.titleBn || '')
      : (row.titleBn || row.titleEn || '');
  }
  function lawSubtitle(row) {
    if (!row) return '';
    return state.lang === 'en'
      ? (row.subtitleEn || row.subtitleBn || '')
      : (row.subtitleBn || row.subtitleEn || '');
  }
  function applyLawHomeTile() {
    const t = $('law-tile-title'); const sub = $('law-tile-sub');
    if (!t || !sub) return;
    const home = lawMeta().home;
    t.textContent = lawTitle(home) || 'Law শিখুন';
    sub.textContent = lawSubtitle(home);
  }
  function syncLawData(force) {
    if (!sideSyncDue('law', force)) return Promise.resolve();
    return inFlight.run('law', () => syncLawDataOnce());
  }
  async function syncLawDataOnce() {
    if (!SheetConfig.LAW_CATEGORIES_CSV_URL) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (!lawData().lessons.length) state.law.syncError = true;
      return;
    }
    try {
      const [catCsv, lesCsv, mcqCsv] = await Promise.all([
        fetchText(SheetConfig.LAW_CATEGORIES_CSV_URL),
        fetchText(SheetConfig.LAW_LESSONS_CSV_URL),
        fetchText(SheetConfig.LAW_MCQ_CSV_URL)
      ]);
      const cat = rowsToObjects(parseCSV(catCsv));
      const les = rowsToObjects(parseCSV(lesCsv));
      const mcq = rowsToObjects(parseCSV(mcqCsv));
      if (!hasHeaders(cat.headers, ['id', 'kind', 'title_bn'])) return;
      const mapped = mapLawCategories(cat.objects);
      if (!mapped.categories.length) return;
      const data = {
        meta: {
          home: mapped.meta.home || LAW_FALLBACK_META.home,
          disclaimer: mapped.meta.disclaimer || LAW_FALLBACK_META.disclaimer
        },
        categories: mapped.categories,
        lessons: hasHeaders(les.headers, ['id', 'category_id'])
          ? mapLawLessons(les.objects) : [],
        mcqs: hasHeaders(mcq.headers, ['id', 'question_bn'])
          ? mapLawMcq(mcq.objects) : []
      };
      state.law.data = data;
      state.law.syncError = false;
      markSideSync('law');
      try { localStorage.setItem(LAW_CACHE_KEY, JSON.stringify(data)); } catch (e) {}
      applyLawHomeTile();
      if (state.view === 'law') renderLaw();
    } catch (e) {
      /* keep cache/fallback law data; surface the failure honestly */
      state.law.syncError = true;
      if (state.view === 'law') renderLaw();
    }
  }
  function lawSaveHistory() {
    try { localStorage.setItem(LAW_HISTORY_KEY, JSON.stringify(state.law.history)); } catch (e) {}
    if (typeof scheduleLawProgressPush === 'function') scheduleLawProgressPush();
  }
  function lawSaveUnknown() {
    try { localStorage.setItem(LAW_UNKNOWN_KEY, JSON.stringify(state.law.unknown)); } catch (e) {}
    if (typeof scheduleLawProgressPush === 'function') scheduleLawProgressPush();
  }
  function lawCountLabel(cat) {
    const data = lawData();
    const n = lawCategoryCount(cat, data.lessons, data.mcqs,
      state.law.history, state.law.unknown);
    const key = cat.kind === 'lessons' ? 'law_lessons_count' : 'law_questions_count';
    return L(key).replace('{n}', fmtDigits(n, state.lang));
  }
  function lawDisclaimerHtml() {
    const d = lawMeta().disclaimer;
    const text = lawTitle(d);
    return text ? '<div class="law-disclaimer">' + lawIconSvg('info', 16) +
      '<p>' + esc(text) + '</p></div>' : '';
  }
  function lawRefHtml(reference, sourceLabel, sourceUrl) {
    if (!reference && !sourceUrl) return '';
    let html = '<div class="law-ref">';
    if (reference) html += '<span><strong>' + esc(L('law_reference')) +
      ':</strong> ' + esc(reference) + '</span>';
    if (sourceUrl) html += '<a href="' + esc(sourceUrl) +
      '" target="_blank" rel="noopener">' +
      esc(sourceLabel || L('law_source')) + '</a>';
    return html + '</div>';
  }
  /* ---- Law rearrangement (web v67) UI ----
     Dashboard / grouped categories / lesson detail / exam hub /
     AI Tutor / practice, in the existing DMP light UI. Every
     screen is a hash level, so Back pops exactly one level. */
  function lawT(bn, en) { return state.lang === 'en' ? en : bn; }
  function lawToday() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function lawProgress() {
    if (!state.law.progress) {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(LAW_PROGRESS_KEY) || 'null'); } catch (e) {}
      state.law.progress = normalizeLawProgress(raw);
    }
    return state.law.progress;
  }
  function lawSaveProgress() {
    try {
      localStorage.setItem(LAW_PROGRESS_KEY, JSON.stringify(state.law.progress));
    } catch (e) {}
    scheduleLawProgressPush();
  }
  /* ---- Law progress sync (server v11 law_progress_get/set) ----
     Local-first: progress always works offline on this phone.
     When logged in with a usable session token, opening Law pulls
     the server copy and merges (more progress wins, nothing
     dropped), and every local change pushes debounced. Any
     failure (offline, server v11 not live yet, bad token) is
     silent — local progress simply keeps working. */
  let lawSyncPulledFor = '';
  let lawSyncPushTimer = null;
  let lawSyncPushing = false;
  function lawSyncReady() {
    return Boolean(state.session && ownerBackendUrl() &&
      sessionTokenUsable(sessionTokenRec, state.session.brush) &&
      (typeof navigator === 'undefined' || navigator.onLine !== false));
  }
  async function lawProgressSyncPull() {
    if (!state.session) return;
    const brush = brushKey(state.session.brush);
    if (!brush || lawSyncPulledFor === brush) return;
    await ensureSessionToken();
    if (!lawSyncReady()) return;
    lawSyncPulledFor = brush;
    try {
      const data = await backendPost(ownerBackendUrl(),
        { action: 'law_progress_get', brush });
      if (!data || data.ok !== true) return;
      const remote = lawProgressFromSync(data.progress);
      if (remote && remote.android) {
        state.law.syncAndroid = remote.android;
        try {
          localStorage.setItem('dmp_law_sync_android_v1',
            JSON.stringify(remote.android));
        } catch (e) {}
      }
      if (remote) {
        state.law.progress = mergeLawProgress(lawProgress(), remote.progress);
        /* wrong/unknown: latest writer wins (a cleared wrong answer
           must not come back from an old server copy). */
        const localAt = state.law.progressUpdatedAt || '';
        if (remote.updatedAt && remote.updatedAt > localAt) {
          state.law.history = { wrong: remote.wrong };
          state.law.unknown = remote.unknown;
          lawSaveHistory(); lawSaveUnknown();
        }
        try {
          localStorage.setItem(LAW_PROGRESS_KEY,
            JSON.stringify(state.law.progress));
        } catch (e) {}
        if (state.view === 'law') renderLaw();
      }
      scheduleLawProgressPush();
    } catch (e) { /* local progress keeps working */ }
  }
  function scheduleLawProgressPush() {
    if (!state.session || lawSyncPushTimer) return;
    lawSyncPushTimer = setTimeout(() => {
      lawSyncPushTimer = null;
      lawProgressSyncPush();
    }, 4000);
  }
  async function lawProgressSyncPush() {
    if (lawSyncPushing || !state.session) return;
    await ensureSessionToken();
    if (!lawSyncReady()) return;
    lawSyncPushing = true;
    try {
      const nowIso = new Date().toISOString();
      let androidBlock = state.law.syncAndroid || null;
      if (!androidBlock) {
        try {
          androidBlock = JSON.parse(
            localStorage.getItem('dmp_law_sync_android_v1') || 'null');
        } catch (e) {}
      }
      const payload = lawProgressSyncPayload(lawProgress(),
        state.law.history, state.law.unknown, nowIso, androidBlock);
      if (JSON.stringify(payload).length > 19000) {
        payload.progress.searches = [];
        payload.progress.scores = payload.progress.scores.slice(-10);
      }
      const data = await backendPost(ownerBackendUrl(), {
        action: 'law_progress_set',
        brush: brushKey(state.session.brush), progress: payload });
      if (data && data.ok === true) {
        state.law.progressUpdatedAt = nowIso;
      }
    } catch (e) { /* retry on next change / next Law open */ }
    lawSyncPushing = false;
  }
  function lawNumLabel(n) { return fmtDigits(n, state.lang); }
  function lawGroupTitle(g) { return lawT(g.titleBn, g.titleEn); }
  function lawGroupSub(g) { return lawT(g.subBn, g.subEn); }
  function lawSubTitle(group, subId) {
    const s = (group.subs || []).find((x) => x[0] === subId);
    return s ? lawT(s[1], s[2]) : subId;
  }
  function lawLessonById(id) {
    return lawData().lessons.find((l) => l.id === id) || null;
  }
  function lawCurrentParentHash() {
    const s = state.law;
    if (s.screen === 'lesson') {
      const lesson = lawLessonById(s.lessonId);
      if (lesson) return lawRouteParent('lesson', { lesson });
      return '#/law';
    }
    if (s.screen === 'ai') {
      return lawRouteParent('ai', { lessonId: s.aiLessonId });
    }
    return lawRouteParent(s.screen,
      { groupId: s.groupId, catId: s.catId });
  }
  function lawBackButtonHtml(label) {
    return '<button type="button" class="law-back" data-law-back="1">' +
      esc(label || L('law_back')) + '</button>';
  }
  function lawLoadingHtml() {
    return '<div class="law-empty law-loading" role="status">' +
      esc(lawT('আইনের পাঠ লোড হচ্ছে…', 'Loading law lessons…')) + '</div>';
  }
  function lawErrorHtml() {
    return '<div class="law-empty law-error" role="alert"><p>' +
      esc(lawT('পাঠ লোড করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন। আগের সেভ করা পাঠ থাকলে তা-ই দেখানো হচ্ছে।',
        'Could not load lessons. Check your connection and retry. Saved lessons are shown if available.')) +
      '</p><button type="button" class="law-chip-btn" data-law-retry-sync="1">' +
      esc(lawT('আবার চেষ্টা করুন', 'Retry')) + '</button></div>';
  }

  function renderLaw() {
    const body = $('law-body');
    if (!body) return;
    const data = lawData();
    lawProgress();
    const meta = lawMeta();
    const titleEl = $('law-hero-title');
    const subEl = $('law-hero-sub');
    if (titleEl) titleEl.textContent = lawTitle(meta.home) || L('sub_law');
    if (subEl) subEl.textContent = lawSubtitle(meta.home);
    applyLawHomeTile();
    const searchInput = $('law-search');
    if (searchInput && searchInput.value !== state.law.query) {
      searchInput.value = state.law.query;
    }
    const clearBtn = $('law-search-clear');
    if (clearBtn) clearBtn.hidden = !state.law.query;
    if (state.law.query && state.law.screen === 'home') {
      body.innerHTML = lawSearchHtml();
      return;
    }
    switch (state.law.screen) {
      case 'lesson': body.innerHTML = lawLessonHtml(); return;
      case 'group':
      case 'subtopic': body.innerHTML = lawGroupHtml(); return;
      case 'category': body.innerHTML = lawCategoryHtml(); return;
      case 'exam': body.innerHTML = lawExamHubHtml(); return;
      case 'ai': body.innerHTML = lawAiHtml(); return;
      case 'practice': body.innerHTML = lawPracticeHtml(); return;
      case 'progress': body.innerHTML = lawProgressHtml(); return;
      case 'saved': body.innerHTML = lawSavedHtml(); return;
      default: body.innerHTML = lawDashboardHtml();
    }
  }

  /* ---------- dashboard ---------- */
  function lawDashboardHtml() {
    const data = lawData();
    const progress = lawProgress();
    const today = lawToday();
    const counts = lawGroupCounts(data.lessons);
    let html = '<div class="law-dash-head"><h3>' +
      esc(lawT('স্বাগতম, আইন শিখুন', 'Welcome, learn law')) + '</h3><p>' +
      esc(lawT('পুলিশ সদস্যদের জন্য সহজ বাংলায় আইন',
        'Law in simple language for police members')) + '</p></div>';
    if (state.law.syncError && !data.lessons.length) html += lawErrorHtml();
    else if (!data.lessons.length) html += lawLoadingHtml();
    /* আজকের আইন */
    const todayLesson = lawTodayLesson(data.lessons, today);
    if (todayLesson) {
      html += '<div class="law-today"><div class="law-today-main">' +
        '<span class="law-today-kicker">★ ' +
        esc(lawT('আজকের আইন', "Today's law")) + '</span>' +
        '<strong>' + esc(lawTitle(todayLesson)) + '</strong>' +
        '<span>' + esc(todayLesson.reference || '') + '</span></div>' +
        '<button type="button" class="law-today-btn" data-law-lesson="' +
        esc(todayLesson.id) + '">' + esc(lawT('পড়ুন', 'Read')) +
        '</button></div>';
    }
    /* continue + streak */
    const last = progress.recent.map(lawLessonById).find(Boolean);
    const studiedCount = Object.keys(progress.studied)
      .filter((id) => lawLessonById(id)).length;
    const total = data.lessons.length;
    const pct = total ? Math.round((studiedCount / total) * 100) : 0;
    const streak = lawStreak(progress, today);
    html += '<div class="law-dash-row">' +
      '<button type="button" class="law-mini-card"' +
      (last ? ' data-law-lesson="' + esc(last.id) + '"' : ' data-law-goto="group/penal"') + '>' +
      '<span class="law-mini-kicker indigo">' +
      esc(lawT('যেখানে থেমেছিলেন', 'Continue learning')) + '</span>' +
      '<strong>' + esc(last ? lawTitle(last)
        : lawT('এখনো পড়া শুরু হয়নি', 'Not started yet')) + '</strong>' +
      '<span class="law-mini-sub">' + esc(last
        ? lawNumLabel(studiedCount) + '/' + lawNumLabel(total) + ' ' +
          lawT('পাঠ পড়া হয়েছে', 'lessons studied')
        : lawT('একটি পাঠ খুললেই এখানে আসবে', 'Open a lesson and it will appear here')) +
      '</span><span class="law-progress-bar"><span style="width:' + pct +
      '%"></span></span></button>' +
      '<button type="button" class="law-mini-card" data-law-goto="progress">' +
      '<span class="law-mini-kicker orange">' +
      esc(lawT('টানা শেখা (Streak)', 'Learning streak')) + '</span>' +
      '<strong>' + esc(lawNumLabel(streak) + ' ' + lawT('দিন', 'days')) + '</strong>' +
      '<span class="law-mini-sub">' +
      esc(streak ? lawT('প্রতিদিন একটু করে শিখুন', 'Learn a little every day')
        : lawT('আজ একটি পাঠ পড়লেই শুরু হবে', 'Read one lesson today to start')) +
      '</span></button></div>';
    /* recent searches */
    let recentHtml = '';
    if (progress.searches.length) {
      recentHtml += '<div class="law-recent-search"><span>' +
        esc(lawT('সাম্প্রতিক খোঁজ', 'Recent searches')) + '</span>' +
        progress.searches.slice(0, 6).map((q) =>
          '<button type="button" class="law-chip-btn" data-law-search-q="' +
          esc(q) + '">' + esc(q) + '</button>').join('') + '</div>';
    }
    /* recently viewed */
    const recent = progress.recent.map(lawLessonById).filter(Boolean).slice(0, 5);
    recentHtml += '<h3 class="law-section-title law-dash-title">' +
      esc(lawT('সম্প্রতি দেখা', 'Recently viewed')) + '</h3>';
    recentHtml += recent.length
      ? '<div class="law-list">' + recent.map(lawLessonCardHtml).join('') + '</div>'
      : '<div class="law-empty law-empty-small">' +
        esc(lawT('এখনো কোনো পাঠ দেখা হয়নি।', 'No lessons viewed yet.')) + '</div>';
    /* বিভাগসমূহ */
    html += '<h3 class="law-section-title law-dash-title">' +
      esc(lawT('বিভাগসমূহ', 'Categories')) + '</h3><div class="law-group-grid">' +
      LAW_GROUPS.map((g) => {
        const wide = g.id === 'other' ? ' wide' : '';
        return '<button type="button" class="law-group-card' + wide +
          '" data-law-goto="group/' + g.id + '">' +
          '<span class="law-tile-icon ' + g.grad + '">' +
          lawIconSvg(g.icon, 22) + '</span><span class="law-group-main">' +
          '<strong>' + esc(lawGroupTitle(g)) + '</strong><span>' +
          esc(g.id === 'other'
            ? lawGroupSub(g) + ' — ' + lawNumLabel(counts[g.id]) + lawT('টি পাঠ', ' lessons')
            : lawNumLabel(counts[g.id]) + lawT('টি পাঠ', ' lessons')) +
          '</span></span><span class="law-row-chev" aria-hidden="true">›</span></button>';
      }).join('') + '</div>';
    /* পরীক্ষা ও অনুশীলন: proper prominent dashboard card (owner
       request) — same card language as the group/AI cards, inner
       exam hub design unchanged, back pops one level to here. */
    html += '<button type="button" class="law-ai-card law-exam-card" data-law-goto="exam">' +
      '<span class="law-tile-icon law-exam-icon">' + lawIconSvg('exam', 24) +
      '</span><span class="law-group-main"><strong>' +
      esc(lawT('পরীক্ষা ও অনুশীলন', 'Exams & practice')) +
      '</strong><span>' +
      esc(lawT('এমসিকিউ · মডেল টেস্ট · বিগত পরীক্ষা · ফ্ল্যাশকার্ড',
        'MCQ · Model test · Past exams · Flashcards')) +
      (data.mcqs.length
        ? ' · ' + esc(lawNumLabel(data.mcqs.length)) +
          esc(lawT('টি প্রশ্ন', ' questions'))
        : '') +
      '</span></span><span class="law-row-chev" aria-hidden="true">›</span></button>';
    /* AI টিউটর */
    html += '<button type="button" class="law-ai-card" data-law-goto="ai">' +
      '<span class="law-tile-icon grad-indigo">' + lawIconSvg('star', 22) +
      '</span><span class="law-group-main"><strong>' +
      esc(lawT('AI টিউটরকে জিজ্ঞেস করুন', 'Ask the AI Tutor')) +
      '</strong><span>' +
      esc(lawT('আইন, সদস্য, জরুরি নম্বর, অ্যাপের সমস্যা — সব জিজ্ঞেস করুন',
        'Law, members, emergency numbers, app problems — ask anything')) +
      '</span></span><span class="law-row-chev" aria-hidden="true">›</span></button>';
    return html + recentHtml + lawDisclaimerHtml();
  }

  /* ---------- grouped category page ---------- */
  function lawLessonCardHtml(lesson) {
    const group = lawGroupById(lawGroupForLesson(lesson));
    const accent = group ? group.accent : '#5D6BFF';
    const one = lawOneLine(lesson, state.lang);
    return '<button type="button" class="law-row law-lesson-row" data-law-lesson="' +
      esc(lesson.id) + '"><span class="law-row-accent" style="background:' +
      accent + '"></span><span class="law-row-main"><span class="law-row-title">' +
      esc(lawTitle(lesson)) + '</span>' +
      (lesson.reference ? '<span class="law-ref-chip">' +
        esc(lesson.reference) + '</span>' : '') +
      (one ? '<span class="law-row-sub law-one-line">' + esc(one) + '</span>' : '') +
      '</span><span class="law-row-chev" aria-hidden="true">›</span></button>';
  }
  function lawGroupHtml() {
    const data = lawData();
    const group = lawGroupById(state.law.groupId);
    if (!group) return lawBackButtonHtml() +
      '<div class="law-empty">' + esc(L('law_empty')) + '</div>';
    const subId = state.law.screen === 'subtopic' ? state.law.subId : null;
    const all = lawLessonsForGroup(data.lessons, group.id);
    const subCounts = lawSubtopicCounts(data.lessons, group.id);
    let html = lawBackButtonHtml(lawT('← সব বিভাগ', '← All categories')) +
      '<div class="law-cat-head"><span class="law-tile-icon ' + group.grad + '">' +
      lawIconSvg(group.icon, 22) + '</span><div><h3>' +
      esc(lawGroupTitle(group)) + '</h3><p>' + esc(lawGroupSub(group)) +
      ' • ' + esc(lawNumLabel(all.length)) + esc(lawT('টি পাঠ', ' lessons')) + '</p></div></div>';
    html += '<div class="law-sub-chips">' +
      '<button type="button" class="law-sub-chip' + (!subId ? ' on' : '') +
      '" data-law-goto="group/' + group.id + '">' +
      esc(lawT('সব', 'All')) + '</button>' +
      group.subs.filter((s) => subCounts[s[0]])
        .map((s) => '<button type="button" class="law-sub-chip' +
          (subId === s[0] ? ' on' : '') + '" data-law-goto="group/' +
          group.id + '/' + s[0] + '">' + esc(lawT(s[1], s[2])) +
          '</button>').join('') + '</div>';
    if (!all.length) {
      return html + (state.law.syncError ? lawErrorHtml() : lawLoadingHtml()) +
        lawDisclaimerHtml();
    }
    const sections = subId ? [[subId, lawSubTitle(group, subId)]]
      : group.subs.filter((s) => subCounts[s[0]])
          .map((s) => [s[0], lawT(s[1], s[2])]);
    sections.forEach(([sid, title]) => {
      const lessons = lawLessonsForGroup(data.lessons, group.id, sid);
      if (!lessons.length) return;
      html += '<div class="law-dash-head-row"><h3 class="law-section-title">' +
        esc(title) + '</h3><span class="law-count-note">' +
        esc(lawNumLabel(lessons.length)) + esc(lawT('টি পাঠ', ' lessons')) + '</span></div>' +
        '<div class="law-list">' + lessons.map(lawLessonCardHtml).join('') +
        '</div>';
    });
    return html + lawDisclaimerHtml();
  }

  /* ---------- lesson detail ---------- */
  function lawLessonHtml() {
    const lesson = lawLessonById(state.law.lessonId);
    if (!lesson) {
      return lawBackButtonHtml() + (lawData().lessons.length
        ? '<div class="law-empty">' + esc(L('law_empty')) + '</div>'
        : lawLoadingHtml());
    }
    const group = lawGroupById(lawGroupForLesson(lesson));
    const progress = lawProgress();
    const bookmarked = progress.bookmarks.includes(lesson.id);
    const bits = lawVerifiedBits(lesson, state.lang);
    const body = lawLessonBody(lesson, state.lang);
    const section = (label, text, cls) => text
      ? '<div class="law-detail-card ' + (cls || '') + '"><h4>' +
        esc(label) + '</h4>' + String(text).split('\n').filter(Boolean)
          .map((line) => '<p>' + esc(line) + '</p>').join('') + '</div>'
      : '';
    const verifyLine = '<span class="law-verify">' +
      esc(lawT('যাচাই প্রয়োজন', 'Verification needed')) + '</span>' +
      (lesson.sourceUrl ? ' <a href="' + esc(lesson.sourceUrl) +
        '" target="_blank" rel="noopener">' +
        esc(lesson.sourceLabel || L('law_source')) + '</a>' : '');
    const bitRow = (label, value) =>
      '<div class="law-bit-row"><strong>' + esc(label) + '</strong><span>' +
      (value ? esc(value) : verifyLine) + '</span></div>';
    const related = lawRelatedLessons(lesson, lawData().lessons, 4);
    let html = lawBackButtonHtml() +
      '<article class="law-detail">' +
      '<div class="law-detail-head"><span class="law-ref-chip big">' +
      esc((group ? lawGroupTitle(group) : '') +
        (lesson.reference ? ' • ' + lesson.reference : '')) + '</span>' +
      '<h3>' + esc(lawTitle(lesson)) + '</h3>' +
      (lesson.reference ? '<p>' + esc(lesson.reference) + ' — ' +
        esc(lawT('ধাপে ধাপে সহজ করে', 'step by step, made simple')) +
        '</p>' : '') + '</div>' +
      '<div class="law-action-row">' +
      '<button type="button" class="law-action' + (bookmarked ? ' on' : '') +
      '" data-law-bookmark="' + esc(lesson.id) + '">' +
      esc(bookmarked ? lawT('সেভ করা', 'Saved')
        : lawT('বুকমার্ক', 'Bookmark')) + '</button>' +
      '<button type="button" class="law-action" data-law-share="' +
      esc(lesson.id) + '">' + esc(lawT('শেয়ার', 'Share')) + '</button>' +
      '<button type="button" class="law-action" data-law-listen="' +
      esc(lesson.id) + '">' + esc(lawT('শুনুন', 'Listen')) + '</button>' +
      '<button type="button" class="law-action primary" data-law-goto="ai/' +
      esc(encodeURIComponent(lesson.id)) + '">Ask AI</button></div>' +
      section(lawT('সহজ বাংলা ব্যাখ্যা', 'Simple explanation'),
        body.simple, 'accent-cyan') +
      section(L('law_main'), body.main, 'accent-indigo') +
      section(lawT('বাস্তব উদাহরণ', 'Real example'),
        body.example, 'accent-emerald') +
      section(L('law_remember'), body.remember, 'accent-amber') +
      '<div class="law-detail-card accent-red"><h4>' +
      esc(lawT('শাস্তি • পুলিশের করণীয় • পরীক্ষার তথ্য',
        'Penalty • police action • exam info')) + '</h4>' +
      bitRow(lawT('শাস্তি', 'Penalty'), bits.penalty) +
      bitRow(lawT('পুলিশের করণীয়', 'Police action'), bits.police) +
      bitRow(lawT('পরীক্ষার তথ্য', 'Exam info'), bits.exam) + '</div>';
    if (related.length) {
      html += '<h3 class="law-section-title law-dash-title">' +
        esc(lawT('সম্পর্কিত পাঠ', 'Related lessons')) + '</h3>' +
        '<div class="law-list">' + related.map(lawLessonCardHtml).join('') +
        '</div>';
    }
    html += '<div class="law-source-line">' +
      esc(lawT('সূত্র: ', 'Source: ')) +
      esc(lesson.sourceLabel || lawT('আইন মন্ত্রণালয় (bdlaws)', 'Ministry of Law (bdlaws)')) +
      (lesson.sourceUrl ? ' • <a href="' + esc(lesson.sourceUrl) +
        '" target="_blank" rel="noopener">' +
        esc(lawT('মূল পাঠ সরকারি source-এ', 'Original text at the official source')) +
        '</a>' : '') + '</div></article>';
    return html + lawDisclaimerHtml();
  }

  /* ---------- legacy categories (exam hub entries) ---------- */
  function lawCategoryTileHtml(cat) {
    const idx = Math.max(0, (cat.sort || 1) - 1) % LAW_GRADS.length;
    const sub = lawSubtitle(cat) || lawCountLabel(cat);
    return '<button type="button" class="law-tile" data-law-cat="' + esc(cat.id) + '">' +
      '<span class="law-tile-icon ' + LAW_GRADS[idx] + '">' + lawIconSvg(cat.icon, 22) + '</span>' +
      '<span class="law-tile-title">' + esc(lawTitle(cat)) + '</span>' +
      '<span class="law-tile-sub">' + esc(sub) + '</span></button>';
  }
  function lawCategoryById(id) {
    return lawData().categories.find((c) => c.id === id) ||
      LAW_FALLBACK_CATEGORIES.find((c) => c.id === id) || null;
  }
  function lawCategoryHtml() {
    const data = lawData();
    const cat = lawCategoryById(state.law.catId);
    if (!cat) return lawBackButtonHtml() +
      '<div class="law-empty">' + esc(L('law_empty')) + '</div>';
    let html = lawBackButtonHtml() +
      '<div class="law-cat-head"><span class="law-tile-icon ' +
      LAW_GRADS[Math.max(0, (cat.sort || 1) - 1) % LAW_GRADS.length] + '">' +
      lawIconSvg(cat.icon, 22) + '</span><div><h3>' + esc(lawTitle(cat)) +
      '</h3><p>' + esc(lawSubtitle(cat) || lawCountLabel(cat)) +
      ' • ' + esc(lawCountLabel(cat)) + '</p></div></div>';
    if (cat.kind === 'lessons') {
      const lessons = lawLessonsFor(cat.id, data.lessons);
      html += lessons.length
        ? '<div class="law-list">' + lessons.map(lawLessonCardHtml).join('') + '</div>'
        : '<div class="law-empty">' + esc(L('law_empty')) + '</div>';
      return html + lawDisclaimerHtml();
    }
    if (cat.kind === 'quiz') return html + lawQuizHtml(cat);
    const mcqs = lawMcqFor(cat, data.mcqs, state.law.history, state.law.unknown);
    if (!mcqs.length) {
      const key = cat.kind === 'history_wrong' ? 'law_empty_wrong'
        : cat.kind === 'history_unknown' ? 'law_empty_unknown' : 'law_empty';
      return html + '<div class="law-empty">' + esc(L(key)) + '</div>' +
        lawDisclaimerHtml();
    }
    return html + mcqs.map((m) =>
      lawMcqCardHtml(m, { revealed: Boolean(state.law.revealed[m.id]) })).join('') +
      lawDisclaimerHtml();
  }
  function lawMcqCardHtml(m, opts) {
    const o = opts || {};
    const revealed = Boolean(o.revealed);
    const unknown = state.law.unknown.includes(m.id);
    let html = '<div class="law-card"><p class="law-q">' + esc(m.questionBn) + '</p>';
    html += '<div class="law-options">' + m.options.map((opt, i) => {
      let cls = 'law-option';
      if (revealed && i === m.answerIndex) cls += ' correct';
      return '<div class="' + cls + '"><span class="law-opt-mark">' +
        esc(fmtDigits(i + 1, state.lang)) + '</span><span>' + esc(opt) + '</span></div>';
    }).join('') + '</div>';
    if (revealed) {
      html += '<p class="law-answer-line"><strong>' + esc(L('law_correct_answer')) +
        ':</strong> ' + esc(m.options[m.answerIndex] || '') + '</p>';
      if (m.explanationBn) html += '<p class="law-explain"><strong>' +
        esc(L('law_explanation')) + ':</strong> ' + esc(m.explanationBn) + '</p>';
      html += lawRefHtml(m.reference, '', '');
    }
    html += '<div class="law-card-actions">' +
      '<button type="button" class="law-chip-btn" data-law-reveal="' + esc(m.id) + '">' +
      esc(revealed ? L('law_hide_answer') : L('law_show_answer')) + '</button>' +
      '<button type="button" class="law-chip-btn' + (unknown ? ' on' : '') +
      '" data-law-unknown="' + esc(m.id) + '">' +
      esc(unknown ? L('law_unknown_marked') : L('law_unknown_mark')) + '</button></div>';
    return html + '</div>';
  }

  /* ---------- exam & practice hub ---------- */
  function lawExamHubHtml() {
    const data = lawData();
    const progress = lawProgress();
    const due = lawRevisionDue(progress, lawToday()).length;
    const catRow = (id) => {
      const cat = lawCategoryById(id);
      if (!cat) return '';
      return '<button type="button" class="law-row" data-law-cat="' + id + '">' +
        '<span class="law-tile-icon small ' +
        LAW_GRADS[Math.max(0, (cat.sort || 1) - 1) % LAW_GRADS.length] + '">' +
        lawIconSvg(cat.icon, 20) + '</span><span class="law-row-main">' +
        '<span class="law-row-title">' + esc(lawTitle(cat)) + '</span>' +
        '<span class="law-row-sub">' + esc(lawSubtitle(cat)) + ' • ' +
        esc(lawCountLabel(cat)) + '</span></span>' +
        '<span class="law-row-chev" aria-hidden="true">›</span></button>';
    };
    const modeRow = (route, icon, grad, title, sub) =>
      '<button type="button" class="law-row" data-law-goto="' + route + '">' +
      '<span class="law-tile-icon small ' + grad + '">' +
      lawIconSvg(icon, 20) + '</span><span class="law-row-main">' +
      '<span class="law-row-title">' + esc(title) + '</span>' +
      '<span class="law-row-sub">' + esc(sub) + '</span></span>' +
      '<span class="law-row-chev" aria-hidden="true">›</span></button>';
    let html = lawBackButtonHtml() +
      '<div class="law-dash-head"><h3>' +
      esc(lawT('পরীক্ষা ও অনুশীলন', 'Exams & practice')) + '</h3><p>' +
      esc(lawT('প্রশ্ন ব্যাংক থেকে অনুশীলন করুন — উত্তর ও রেফারেন্সসহ',
        'Practise from the question bank, with answers and references')) +
      '</p></div><div class="law-list">' +
      modeRow('practice/daily', 'star', 'grad-amber',
        lawT('আজকের চ্যালেঞ্জ', 'Daily challenge'),
        lawT('প্রতিদিন ৫টি প্রশ্ন', '5 questions every day')) +
      catRow('mcq-study') + catRow('mcq-exam') + catRow('model-test') +
      catRow('past-exam') + catRow('definition-exam') +
      catRow('possible') + catRow('question-bank') +
      modeRow('practice/section', 'scale', 'grad-indigo',
        lawT('ধারা চেনা', 'Section identification'),
        lawT('পাঠ দেখে সঠিক ধারা বাছুন', 'Pick the right section for a lesson')) +
      modeRow('practice/truefalse', 'check', 'grad-emerald',
        lawT('সত্য / মিথ্যা', 'True / false'),
        lawT('উত্তরটি সঠিক কি না বলুন', 'Say whether the answer is correct')) +
      modeRow('practice/timed', 'timer', 'grad-cyan',
        lawT('সময় বেঁধে পরীক্ষা', 'Timed test'),
        lawT('১৫টি প্রশ্ন, ১০ মিনিট', '15 questions, 10 minutes')) +
      modeRow('practice/flashcards', 'book', 'grad-purple',
        lawT('ফ্ল্যাশকার্ড', 'Flashcards'),
        lawT('প্রশ্ন দেখে উত্তর মনে করুন', 'Recall the answer from the question')) +
      modeRow('practice/revision', 'history', 'grad-amber',
        lawT('রিভিশন', 'Revision'),
        due ? lawNumLabel(due) + lawT('টি কার্ড আজ রিভিশনের জন্য তৈরি', ' cards due for revision today')
          : lawT('ভুল ও বাকি কার্ড আবার পড়ুন', 'Revisit wrong and due cards')) +
      catRow('wrong') + catRow('unknown') + catRow('advice') +
      modeRow('saved', 'star', 'grad-indigo',
        lawT('সেভ করা পাঠ', 'Saved lessons'),
        lawNumLabel(progress.bookmarks.length) + lawT('টি বুকমার্ক', ' bookmarks')) +
      modeRow('progress', 'target', 'grad-emerald',
        lawT('আমার অগ্রগতি', 'My progress'),
        lawT('পড়া, স্কোর, স্ট্রিক ও দুর্বল বিষয়',
          'Studied, scores, streak and weak topics')) +
      '</div>';
    if (!data.mcqs.length && !data.lessons.length) {
      html += state.law.syncError ? lawErrorHtml() : lawLoadingHtml();
    }
    return html + lawDisclaimerHtml();
  }

  /* ---------- quiz (legacy categories) ---------- */
  function lawQuizHtml(cat) {
    const data = lawData();
    if (!state.law.quiz || state.law.quiz.catId !== cat.id) {
      const pool = lawMcqFor(cat, data.mcqs, state.law.history, state.law.unknown);
      const picked = lawShuffle(pool).slice(0, lawQuizLimit(cat.id));
      state.law.quiz = { catId: cat.id, ids: picked.map((m) => m.id),
        answers: {}, submitted: false, result: null };
    }
    return lawQuestionSetHtml(state.law.quiz, data.mcqs, 'quiz');
  }
  function lawQuestionSetHtml(session, bank, kind) {
    const byId = {};
    (bank || []).forEach((m) => { byId[m.id] = m; });
    const items = session.items ||
      session.ids.map((id) => byId[id]).filter(Boolean);
    if (!items.length) {
      return '<div class="law-empty">' + esc(L('law_empty')) + '</div>' +
        lawDisclaimerHtml();
    }
    let html = '<p class="law-quiz-hint">' + esc(L('law_quiz_hint')) + ' · ' +
      esc(L('law_questions_count').replace('{n}', fmtDigits(items.length, state.lang))) +
      (session.deadline && !session.submitted
        ? ' · <span id="law-timer" class="law-timer"></span>' : '') + '</p>';
    if (session.submitted && session.result) {
      html += '<div class="law-result"><h4>' + esc(L('law_result')) + '</h4><p>' +
        esc(L('law_score')
          .replace('{c}', fmtDigits(session.result.correct, state.lang))
          .replace('{t}', fmtDigits(session.result.total, state.lang))
          .replace('{p}', fmtDigits(session.result.percent, state.lang))) +
        '</p><button type="button" class="law-chip-btn" data-law-retry="1">' +
        esc(L('law_retry')) + '</button></div>';
    }
    html += items.map((m, qi) => {
      const picked = session.answers[m.id];
      const unknown = state.law.unknown.includes(m.id);
      let card = '<div class="law-card"><p class="law-q">' +
        esc(fmtDigits(qi + 1, state.lang)) + '. ' + esc(m.questionBn) + '</p>' +
        '<div class="law-options">' + m.options.map((opt, i) => {
          let cls = 'law-option law-option-btn';
          if (picked === i) cls += ' picked';
          if (session.submitted && i === m.answerIndex) cls += ' correct';
          if (session.submitted && picked === i && i !== m.answerIndex) cls += ' wrong';
          return '<button type="button" class="' + cls + '" data-law-opt="' +
            esc(m.id) + '" data-law-idx="' + i + '"' +
            (session.submitted ? ' disabled' : '') + '>' +
            '<span class="law-opt-mark">' + esc(fmtDigits(i + 1, state.lang)) +
            '</span><span>' + esc(opt) + '</span></button>';
        }).join('') + '</div>';
      if (session.submitted) {
        if (picked == null) card += '<p class="law-answer-line">' +
          esc(L('law_not_answered')) + '</p>';
        card += '<p class="law-answer-line"><strong>' + esc(L('law_correct_answer')) +
          ':</strong> ' + esc(m.options[m.answerIndex] || '') + '</p>';
        if (m.explanationBn) card += '<p class="law-explain"><strong>' +
          esc(L('law_explanation')) + ':</strong> ' + esc(m.explanationBn) + '</p>';
        card += lawRefHtml(m.reference, '', '');
      }
      if (kind === 'quiz') {
        card += '<div class="law-card-actions">' +
          '<button type="button" class="law-chip-btn' + (unknown ? ' on' : '') +
          '" data-law-unknown="' + esc(m.id) + '">' +
          esc(unknown ? L('law_unknown_marked') : L('law_unknown_mark')) +
          '</button></div>';
      }
      return card + '</div>';
    }).join('');
    if (!session.submitted) {
      html += '<button type="button" class="gradient-btn grad-indigo law-submit" ' +
        'data-law-submit="1">' + esc(L('law_submit')) + '</button>';
    }
    return html + lawDisclaimerHtml();
  }
  function lawFinishSession(session, items, mode) {
    session.result = lawScore(session.answers, items);
    session.submitted = true;
    const bankIds = new Set(lawData().mcqs.map((m) => m.id));
    items.forEach((m) => {
      if (bankIds.has(m.id)) {
        state.law.history = recordLawResult(state.law.history, m.id,
          session.answers[m.id] === m.answerIndex);
      }
    });
    lawSaveHistory();
    state.law.progress = lawRecordScore(lawProgress(), mode,
      session.result.correct, session.result.total, lawToday());
    lawSaveProgress();
  }
  function lawSubmitQuiz() {
    const session = state.law.screen === 'practice'
      ? state.law.practice : state.law.quiz;
    if (!session || session.submitted) return;
    const byId = {};
    lawData().mcqs.forEach((m) => { byId[m.id] = m; });
    const items = session.items ||
      session.ids.map((id) => byId[id]).filter(Boolean);
    lawFinishSession(session, items,
      state.law.screen === 'practice' ? session.mode : session.catId);
    lawStopTimer();
    renderLaw();
    if (state.view === 'law') {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
    }
  }

  /* ---------- practice modes ---------- */
  const LAW_PRACTICE_TITLES = {
    daily: ['আজকের চ্যালেঞ্জ', 'Daily challenge'],
    section: ['ধারা চেনা', 'Section identification'],
    truefalse: ['সত্য / মিথ্যা', 'True / false'],
    timed: ['সময় বেঁধে পরীক্ষা', 'Timed test'],
    flashcards: ['ফ্ল্যাশকার্ড', 'Flashcards'],
    revision: ['রিভিশন', 'Revision']
  };
  function lawStartPractice(mode) {
    const data = lawData();
    const today = lawToday();
    const seed = lawDayNumber(today) * 31 + mode.length * 101 +
      Math.floor(Math.random() * 100000);
    let items = null;
    let ids = null;
    if (mode === 'daily') ids = lawDailyChallenge(data.mcqs, today).map((m) => m.id);
    else if (mode === 'timed') ids = lawShuffle(data.mcqs).slice(0, 15).map((m) => m.id);
    else if (mode === 'section') items = lawSectionQuestions(data.lessons, seed, 10);
    else if (mode === 'truefalse') items = lawTrueFalseQuestions(data.mcqs, seed, 10);
    else if (mode === 'flashcards') {
      ids = lawShuffle(data.mcqs).slice(0, 20).map((m) => m.id);
    } else if (mode === 'revision') {
      const due = lawRevisionDue(lawProgress(), today);
      const wrong = state.law.history.wrong || [];
      const pool = [...new Set([...due, ...wrong,
        ...state.law.unknown])].filter((id) =>
          data.mcqs.some((m) => m.id === id));
      ids = pool.slice(0, 20);
    }
    state.law.practice = { mode, ids: ids || [], items,
      answers: {}, submitted: false, result: null,
      idx: 0, flipped: false,
      deadline: mode === 'timed' ? Date.now() + 10 * 60 * 1000 : null };
    if (mode === 'timed') lawStartTimer();
  }
  function lawStartTimer() {
    lawStopTimer();
    const tick = () => {
      const p = state.law.practice;
      if (!p || !p.deadline || p.submitted ||
          state.law.screen !== 'practice') { lawStopTimer(); return; }
      const left = Math.max(0, p.deadline - Date.now());
      const el = $('law-timer');
      if (el) {
        const mm = Math.floor(left / 60000);
        const ss = Math.floor((left % 60000) / 1000);
        el.textContent = lawT('বাকি সময় ', 'Time left ') +
          fmtDigits(mm + ':' + String(ss).padStart(2, '0'), state.lang);
      }
      if (left <= 0) lawSubmitQuiz();
    };
    state.law.timer = setInterval(tick, 1000);
    setTimeout(tick, 50);
  }
  function lawStopTimer() {
    if (state.law.timer) { clearInterval(state.law.timer); state.law.timer = null; }
  }
  function lawPracticeHtml() {
    const mode = state.law.practiceMode || 'daily';
    if (!state.law.practice || state.law.practice.mode !== mode) {
      lawStartPractice(mode);
    }
    const title = LAW_PRACTICE_TITLES[mode] || [mode, mode];
    let html = lawBackButtonHtml(lawT('← পরীক্ষা ও অনুশীলন', '← Exams & practice')) +
      '<div class="law-dash-head"><h3>' + esc(lawT(title[0], title[1])) +
      '</h3></div>';
    if (mode === 'flashcards' || mode === 'revision') {
      return html + lawFlashcardHtml();
    }
    return html + lawQuestionSetHtml(state.law.practice, lawData().mcqs, 'practice');
  }
  function lawFlashcardHtml() {
    const p = state.law.practice;
    const byId = {};
    lawData().mcqs.forEach((m) => { byId[m.id] = m; });
    const cards = p.ids.map((id) => byId[id]).filter(Boolean);
    if (!cards.length) {
      return '<div class="law-empty">' + esc(p.mode === 'revision'
        ? lawT('আজ রিভিশনের কিছু বাকি নেই। ফ্ল্যাশকার্ড পড়লে এখানে রিভিশন আসবে।',
            'Nothing due for revision today. Study flashcards and revision will appear here.')
        : L('law_empty')) + '</div>' + lawDisclaimerHtml();
    }
    if (p.idx >= cards.length) {
      return '<div class="law-result"><h4>' +
        esc(lawT('শেষ হয়েছে', 'Done')) + '</h4><p>' +
        esc(lawNumLabel(cards.length)) + esc(lawT('টি কার্ড পড়া হয়েছে', ' cards studied')) + '</p>' +
        '<button type="button" class="law-chip-btn" data-law-retry="1">' +
        esc(lawT('আবার শুরু করুন', 'Start again')) + '</button></div>' +
        lawDisclaimerHtml();
    }
    const m = cards[p.idx];
    let html = '<p class="law-quiz-hint">' +
      esc(lawNumLabel(p.idx + 1)) + ' / ' + esc(lawNumLabel(cards.length)) +
      '</p><div class="law-card law-flashcard"><p class="law-q">' +
      esc(m.questionBn) + '</p>';
    if (p.flipped) {
      html += '<p class="law-answer-line"><strong>' +
        esc(L('law_correct_answer')) + ':</strong> ' +
        esc(m.options[m.answerIndex] || '') + '</p>';
      if (m.explanationBn) html += '<p class="law-explain"><strong>' +
        esc(L('law_explanation')) + ':</strong> ' + esc(m.explanationBn) + '</p>';
      html += lawRefHtml(m.reference, '', '') +
        '<div class="law-card-actions">' +
        '<button type="button" class="law-chip-btn" data-law-card="again">' +
        esc(lawT('আবার পড়ব', 'Study again')) + '</button>' +
        '<button type="button" class="law-chip-btn on" data-law-card="known">' +
        esc(lawT('জানি', 'I know this')) + '</button></div>';
    } else {
      html += '<div class="law-options">' + m.options.map((opt, i) =>
        '<div class="law-option"><span class="law-opt-mark">' +
        esc(fmtDigits(i + 1, state.lang)) + '</span><span>' + esc(opt) +
        '</span></div>').join('') + '</div>' +
        '<div class="law-card-actions">' +
        '<button type="button" class="law-chip-btn on" data-law-flip="1">' +
        esc(L('law_show_answer')) + '</button></div>';
    }
    return html + '</div>' + lawDisclaimerHtml();
  }

  /* ---------- saved + progress ---------- */
  function lawSavedHtml() {
    const progress = lawProgress();
    const lessons = progress.bookmarks.map(lawLessonById).filter(Boolean);
    return lawBackButtonHtml() +
      '<div class="law-dash-head"><h3>' +
      esc(lawT('সেভ করা পাঠ', 'Saved lessons')) + '</h3><p>' +
      esc(lawNumLabel(lessons.length)) + esc(lawT('টি বুকমার্ক', ' bookmarks')) + '</p></div>' +
      (lessons.length
        ? '<div class="law-list">' + lessons.map(lawLessonCardHtml).join('') + '</div>'
        : '<div class="law-empty">' +
          esc(lawT('এখনো কোনো পাঠ সেভ করা হয়নি। পাঠ খুলে “বুকমার্ক” চাপলেই এখানে আসবে।',
            'No saved lessons yet. Open a lesson and tap Bookmark.')) + '</div>') +
      lawDisclaimerHtml();
  }
  function lawProgressHtml() {
    const data = lawData();
    const progress = lawProgress();
    const today = lawToday();
    const studied = Object.keys(progress.studied)
      .filter((id) => lawLessonById(id)).length;
    const total = data.lessons.length;
    const pct = total ? Math.round((studied / total) * 100) : 0;
    const streak = lawStreak(progress, today);
    const due = lawRevisionDue(progress, today).length;
    const weak = lawWeakTopics(state.law.history, data.mcqs).slice(0, 5);
    const catTitle = (id) => {
      const c = lawCategoryById(id);
      return c ? lawTitle(c) : id;
    };
    const stat = (label, value) =>
      '<div class="law-stat"><strong>' + esc(value) + '</strong><span>' +
      esc(label) + '</span></div>';
    let html = lawBackButtonHtml() +
      '<div class="law-dash-head"><h3>' +
      esc(lawT('আমার অগ্রগতি', 'My progress')) + '</h3><p>' +
      esc(lawT('সব হিসাব এই ফোনেই থাকে', 'Everything is kept on this phone')) +
      '</p></div><div class="law-stat-grid">' +
      stat(lawT('পাঠ পড়া হয়েছে', 'Lessons studied'),
        lawNumLabel(studied) + '/' + lawNumLabel(total)) +
      stat(lawT('টানা শেখা (Streak)', 'Streak'),
        lawNumLabel(streak) + ' ' + lawT('দিন', 'days')) +
      stat(lawT('বুকমার্ক', 'Bookmarks'), lawNumLabel(progress.bookmarks.length)) +
      stat(lawT('রিভিশন বাকি', 'Revision due'), lawNumLabel(due)) +
      '</div><div class="law-progress-bar big"><span style="width:' + pct +
      '%"></span></div><p class="law-count-note">' +
      esc(lawNumLabel(pct)) + '% ' +
      esc(lawT('পাঠ পড়া হয়েছে', 'of lessons studied')) + '</p>';
    html += '<h3 class="law-section-title law-dash-title">' +
      esc(lawT('সাম্প্রতিক স্কোর', 'Recent scores')) + '</h3>';
    html += progress.scores.length
      ? '<div class="law-list">' + progress.scores.slice(-8).reverse()
          .map((s) => '<div class="law-row law-static-row"><span class="law-row-main">' +
            '<span class="law-row-title">' +
            esc(lawNumLabel(s.correct)) + '/' + esc(lawNumLabel(s.total)) +
            '</span><span class="law-row-sub">' + esc(
              LAW_PRACTICE_TITLES[s.mode]
                ? lawT(LAW_PRACTICE_TITLES[s.mode][0], LAW_PRACTICE_TITLES[s.mode][1])
                : catTitle(s.mode)) +
            (s.at ? ' • ' + esc(fmtDigits(s.at, state.lang)) : '') +
            '</span></span></div>').join('') + '</div>'
      : '<div class="law-empty law-empty-small">' +
        esc(lawT('এখনো কোনো পরীক্ষা দেওয়া হয়নি।', 'No tests taken yet.')) + '</div>';
    html += '<h3 class="law-section-title law-dash-title">' +
      esc(lawT('দুর্বল বিষয়', 'Weak topics')) + '</h3>';
    html += weak.length
      ? '<div class="law-list">' + weak.map((w) =>
          '<div class="law-row law-static-row"><span class="law-row-main">' +
          '<span class="law-row-title">' + esc(catTitle(w.id)) + '</span>' +
          '<span class="law-row-sub">' + esc(lawNumLabel(w.count)) + ' ' +
          esc(lawT('টি ভুল উত্তর', 'wrong answers')) +
          '</span></span></div>').join('') + '</div>' +
        '<button type="button" class="law-chip-btn" data-law-goto="wrong">' +
        esc(lawT('ভুল উত্তরগুলো আবার পড়ুন', 'Review wrong answers')) + '</button>'
      : '<div class="law-empty law-empty-small">' +
        esc(lawT('ভুল উত্তরের হিসাব থেকে দুর্বল বিষয় দেখানো হবে — এখনো কোনো ভুল নেই।',
          'Weak topics come from your wrong answers — none yet.')) + '</div>';
    if (due) {
      html += '<button type="button" class="gradient-btn grad-indigo law-submit" ' +
        'data-law-goto="practice/revision">' +
        esc(lawT('রিভিশন শুরু করুন', 'Start revision')) + '</button>';
    }
    return html + lawDisclaimerHtml();
  }

  /* ---------- smart search ---------- */
  function lawSearchHtml() {
    const data = lawData();
    const q = state.law.query;
    const found = searchLaw(q, data.categories, data.lessons, data.mcqs);
    const suggestions = lawSearchSuggestions(q, data.lessons, data.mcqs);
    const totalFound = found.categories.length + found.lessons.length +
      found.mcqs.length;
    let html = '<h3 class="law-section-title">' +
      esc(L('law_search_results')) + '</h3>';
    if (suggestions.length) {
      html += '<div class="law-chip-row">' + suggestions.map((s) =>
        '<button type="button" class="law-practice-chip" data-law-lesson="' +
        esc(s.id) + '">' + esc(s.label) + '</button>').join('') + '</div>';
    }
    if (!totalFound) {
      html += '<div class="law-empty">' + esc(L('law_no_result')) + '</div>';
    }
    if (found.categories.length) {
      html += '<h3 class="law-section-title law-dash-title">' +
        esc(lawT('বিভাগ', 'Categories')) + '</h3><div class="law-grid">' +
        found.categories.map((c) => lawCategoryTileHtml(c)).join('') + '</div>';
    }
    if (found.lessons.length) {
      html += '<h3 class="law-section-title law-dash-title">' +
        esc(lawT('পাঠ', 'Lessons')) + ' (' +
        esc(lawNumLabel(found.lessons.length)) + ')</h3>' +
        '<div class="law-list">' +
        found.lessons.slice(0, 30).map(lawLessonCardHtml).join('') + '</div>';
    }
    if (found.mcqs.length) {
      html += '<h3 class="law-section-title law-dash-title">' +
        esc(lawT('প্রশ্ন', 'Questions')) + ' (' +
        esc(lawNumLabel(found.mcqs.length)) + ')</h3>' +
        found.mcqs.slice(0, 20).map((m) =>
          lawMcqCardHtml(m, { revealed: Boolean(state.law.revealed[m.id]) })).join('');
    }
    if (lawSearchNeedsAi(q, totalFound)) {
      html += '<button type="button" class="law-ai-card" data-law-ask-ai="1">' +
        '<span class="law-tile-icon grad-indigo">' + lawIconSvg('star', 22) +
        '</span><span class="law-group-main"><strong>' +
        esc(lawT('AI টিউটরকে জিজ্ঞেস করুন', 'Ask the AI Tutor')) +
        '</strong><span>“' + esc(q) + '”</span></span>' +
        '<span class="law-row-chev" aria-hidden="true">›</span></button>';
    }
    return html + lawDisclaimerHtml();
  }

  /* ---------- AI Tutor ---------- */
  function lawAiHtml() {
    const lesson = state.law.aiLessonId
      ? lawLessonById(state.law.aiLessonId) : null;
    const chat = state.law.aiChat || [];
    let html = lawBackButtonHtml() +
      '<div class="law-dash-head"><h3>' +
      esc(lawT('AI টিউটর', 'AI Tutor')) + '</h3><p>' +
      esc(lawT('আইন, সদস্য, জরুরি নম্বর, অ্যাপ ব্যবহার — সব জিজ্ঞেস করুন',
        'Ask about law, members, emergency numbers, using the app')) +
      '</p></div>';
    if (lesson) {
      html += '<div class="law-ai-context"><span class="law-ref-chip">' +
        esc(lawTitle(lesson)) +
        (lesson.reference ? ' • ' + esc(lesson.reference) : '') +
        '</span></div>';
    }
    html += '<div class="law-chip-row">' +
      [lesson ? lawT('এই পাঠটি সহজ বাংলায় বুঝিয়ে দিন', 'Explain this lesson simply')
         : lawT('পরোয়ানা ছাড়া গ্রেফতার কখন করা যায়?', 'When can police arrest without a warrant?'),
       lawT('কং/৯৪৫২-এর নম্বর', 'Number of কং/9452'),
       lawT('জরুরি নম্বর', 'Emergency numbers'),
       lawT('অ্যাপে লগইন হচ্ছে না, কী করব?', 'I cannot log in to the app, what should I do?'),
       lawT('Law শিখুন-এ মোট কয়টা পাঠ আছে?', 'How many lessons are in Law শিখুন?')]
        .map((s) => '<button type="button" class="law-practice-chip" ' +
          'data-law-ai-starter="' + esc(s) + '">' + esc(s) + '</button>').join('') +
      '</div><div class="law-ai-chat" id="law-ai-chat">';
    if (!chat.length && !state.law.aiLoading) {
      html += '<div class="law-empty law-empty-small">' +
        esc(lawT('আইন (ধারা ও রেফারেন্সসহ), সদস্য/ড্রাইভারের নম্বর, জরুরি নম্বর, অ্যাপের সমস্যা — সব জিজ্ঞেস করুন। সদস্যের নম্বর ফোনের তথ্য থেকেই দেখানো হয়, AI-কে পাঠানো হয় না।',
          'Ask about law (with references), member/driver numbers, emergency numbers, or app problems. Member numbers are shown from data on this phone, never sent to AI.')) +
        '</div>';
    }
    html += chat.map((m) =>
      '<div class="law-ai-msg ' + m.role + (m.error ? ' error' : '') + '">' +
      esc(m.text).replace(/\n/g, '<br>') +
      ((m.sources && m.sources.length)
        ? '<div class="law-ai-sources">' +
          esc(lawT('সূত্র (অ্যাপের পাঠ): ', 'Sources (app lessons): ')) +
          m.sources.map((x) => esc(x)).join(' · ') + '</div>'
        : '') +
      (m.error ? '<button type="button" class="law-chip-btn" data-law-ai-retry="1">' +
        esc(lawT('আবার চেষ্টা করুন', 'Retry')) + '</button>' : '') +
      '</div>').join('');
    if (state.law.aiLoading) {
      html += '<div class="law-ai-msg ai loading" role="status">' +
        esc(lawT('AI উত্তর দিচ্ছে…', 'AI is answering…')) + '</div>';
    }
    html += '</div><div class="law-ai-input-row">' +
      '<input id="law-ai-input" type="text" autocomplete="off" placeholder="' +
      esc(lawT('আইন, সদস্য, জরুরি নম্বর বা অ্যাপের সমস্যা লিখুন…', 'Ask about law, a member, emergency numbers or an app problem…')) +
      '"><button type="button" class="law-ai-send" data-law-ai-send="1">' +
      esc(lawT('পাঠান', 'Send')) + '</button></div>' +
      '<p class="law-ai-disclaimer">' +
      esc(lawT('আইনের উত্তর পড়ার সাহায্যের জন্য — মূল আইনের জন্য রেফারেন্সের ধারা ও সরকারি source (bdlaws) মিলিয়ে নিন। নিশ্চিত না হলে AI “যাচাই প্রয়োজন” লিখবে। সদস্যের নম্বর/BP কখনো AI-কে পাঠানো হয় না।',
        'Law answers are study help — check the cited section at the official source (bdlaws). If unsure, the AI says “যাচাই প্রয়োজন”. Member numbers/BP are never sent to AI.')) +
      '</p>';
    return html;
  }
  async function lawAskAi(rawQuestion, isRetry) {
    const q = String(rawQuestion || '').trim();
    if (!q || state.law.aiLoading) return;
    if (!isRetry) {
      state.law.aiChat = [...(state.law.aiChat || []),
        { role: 'user', text: q }];
    }
    state.law.aiLastQuestion = q;
    const lesson = state.law.aiLessonId
      ? lawLessonById(state.law.aiLessonId) : null;
    /* Local-first: member/driver/officer/emergency/phonebook and
       app-count questions never leave this phone. A lesson Ask AI
       ("এই পাঠটি…") always goes to the tutor with that lesson. */
    if (!lesson) {
      const local = lawLocalAnswer(q, lawLocalBundle(), state.lang);
      if (local) {
        state.law.aiChat = [...state.law.aiChat,
          { role: 'ai', text: local.text, local: true }];
        if (state.law.screen === 'ai' && state.view === 'law') renderLaw();
        return;
      }
    }
    state.law.aiLoading = true;
    if (state.law.screen === 'ai') renderLaw();
    const tutor = await askLawTutor(q, lesson);
    const data = tutor.data;
    state.law.aiLoading = false;
    if (data && data.ok && String(data.answer || '').trim()) {
      state.law.aiChat = [...state.law.aiChat,
        { role: 'ai', text: String(data.answer).trim(),
          sources: lawSourcesText(tutor.sources) }];
    } else {
      const text = data && data.error === 'quota' ? L('ai_quota')
        : data && data.error === 'offline' ? L('ai_offline')
        : data && data.error === 'timeout' ? L('ai_timeout')
        : data && data.error === 'bad_query' ? L('ai_qa_bad')
        : (data && data.message_bn && state.lang === 'bn')
          ? String(data.message_bn) : L('ai_qa_failed');
      state.law.aiChat = [...state.law.aiChat,
        { role: 'ai', text, error: true }];
    }
    if (state.law.screen === 'ai' && state.view === 'law') renderLaw();
  }

  /* In-app Law back: exactly one level up. Browser history does
     the pop when the member came from inside Law; a deep link
     steps up to the computed parent instead. */
  function lawBack(parentHash) {
    lawStopTimer();
    if (drillBackSafe) { history.back(); return; }
    replaceHashInPlace(parentHash, { delta: -1 });
    prevRoutedHash = location.hash;
    drillBackSafe = false;
    routeFromHash();
  }
  function bindLaw() {
    const body = $('law-body');
    if (body) body.addEventListener('click', (ev) => {
      const el = ev.target.closest(
        '[data-law-cat],[data-law-lesson],[data-law-back],[data-law-goto],' +
        '[data-law-reveal],[data-law-unknown],[data-law-opt],[data-law-submit],' +
        '[data-law-retry],[data-law-bookmark],[data-law-share],[data-law-listen],' +
        '[data-law-search-q],[data-law-ask-ai],[data-law-ai-starter],' +
        '[data-law-ai-send],[data-law-ai-retry],[data-law-flip],[data-law-card],' +
        '[data-law-retry-sync]');
      if (!el) return;
      if (el.hasAttribute('data-law-goto')) {
        state.law.query = '';
        setHash('#/law/' + el.getAttribute('data-law-goto'));
      } else if (el.hasAttribute('data-law-cat')) {
        state.law.query = '';
        setHash('#/law/' + encodeURIComponent(el.getAttribute('data-law-cat')));
      } else if (el.hasAttribute('data-law-lesson')) {
        if (state.law.query) {
          state.law.progress = lawRecordSearch(lawProgress(), state.law.query);
          lawSaveProgress();
          state.law.query = '';
        }
        setHash('#/law/lesson/' + encodeURIComponent(el.getAttribute('data-law-lesson')));
      } else if (el.hasAttribute('data-law-back')) {
        lawBack(lawCurrentParentHash());
      } else if (el.hasAttribute('data-law-bookmark')) {
        state.law.progress = lawToggleBookmark(lawProgress(),
          el.getAttribute('data-law-bookmark'));
        lawSaveProgress();
        renderLaw();
      } else if (el.hasAttribute('data-law-share')) {
        lawShareLesson(el.getAttribute('data-law-share'));
      } else if (el.hasAttribute('data-law-listen')) {
        lawListenLesson(el.getAttribute('data-law-listen'));
      } else if (el.hasAttribute('data-law-search-q')) {
        state.law.query = el.getAttribute('data-law-search-q');
        renderLaw();
      } else if (el.hasAttribute('data-law-ask-ai')) {
        const q = state.law.query;
        state.law.query = '';
        state.law.pendingAiQuestion = q;
        setHash('#/law/ai');
      } else if (el.hasAttribute('data-law-ai-starter')) {
        lawAskAi(el.getAttribute('data-law-ai-starter'));
      } else if (el.hasAttribute('data-law-ai-send')) {
        const input = $('law-ai-input');
        const q = input ? input.value.trim() : '';
        if (input) input.value = '';
        lawAskAi(q);
      } else if (el.hasAttribute('data-law-ai-retry')) {
        lawAskAi(state.law.aiLastQuestion || '', true);
      } else if (el.hasAttribute('data-law-flip')) {
        if (state.law.practice) { state.law.practice.flipped = true; renderLaw(); }
      } else if (el.hasAttribute('data-law-card')) {
        lawAnswerCard(el.getAttribute('data-law-card') === 'known');
      } else if (el.hasAttribute('data-law-retry-sync')) {
        state.law.syncError = false;
        syncLawData(true);
        renderLaw();
      } else if (el.hasAttribute('data-law-reveal')) {
        const id = el.getAttribute('data-law-reveal');
        state.law.revealed[id] = !state.law.revealed[id];
        renderLaw();
      } else if (el.hasAttribute('data-law-unknown')) {
        state.law.unknown = toggleLawUnknown(state.law.unknown,
          el.getAttribute('data-law-unknown'));
        lawSaveUnknown();
        renderLaw();
      } else if (el.hasAttribute('data-law-opt')) {
        const session = state.law.screen === 'practice'
          ? state.law.practice : state.law.quiz;
        if (session && !session.submitted) {
          session.answers[el.getAttribute('data-law-opt')] =
            Number(el.getAttribute('data-law-idx'));
          renderLaw();
        }
      } else if (el.hasAttribute('data-law-submit')) {
        lawSubmitQuiz();
      } else if (el.hasAttribute('data-law-retry')) {
        if (state.law.screen === 'practice') {
          lawStartPractice(state.law.practiceMode || 'daily');
        } else {
          state.law.quiz = null;
        }
        renderLaw();
      }
    });
    if (body) body.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && ev.target && ev.target.id === 'law-ai-input') {
        const q = ev.target.value.trim();
        ev.target.value = '';
        lawAskAi(q);
      }
    });
    const input = $('law-search');
    if (input) input.addEventListener('input', () => {
      state.law.query = input.value;
      if (state.law.screen !== 'home') {
        state.law.screen = 'home';
        replaceHashInPlace('#/law', { delta: -1 });
      }
      renderLaw();
      const again = $('law-search');
      if (again && document.activeElement !== again) again.focus();
    });
    if (input) input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && input.value.trim()) {
        state.law.progress = lawRecordSearch(lawProgress(), input.value);
        lawSaveProgress();
      }
    });
    const clear = $('law-search-clear');
    if (clear) clear.addEventListener('click', () => {
      state.law.query = '';
      renderLaw();
    });
    const aiBtn = $('law-search-ai');
    if (aiBtn) aiBtn.addEventListener('click', () => {
      const q = state.law.query.trim();
      state.law.query = '';
      state.law.pendingAiQuestion = q || null;
      setHash('#/law/ai');
    });
  }
  function lawAnswerCard(known) {
    const p = state.law.practice;
    if (!p) return;
    const byId = {};
    lawData().mcqs.forEach((m) => { byId[m.id] = m; });
    const cards = p.ids.map((id) => byId[id]).filter(Boolean);
    const m = cards[p.idx];
    if (m) {
      state.law.progress = lawRecordCard(lawProgress(), m.id, known, lawToday());
      lawSaveProgress();
      state.law.history = recordLawResult(state.law.history, m.id, known);
      lawSaveHistory();
    }
    p.idx += 1;
    p.flipped = false;
    renderLaw();
  }
  async function lawShareLesson(id) {
    const lesson = lawLessonById(id);
    if (!lesson) return;
    const text = lawTitle(lesson) +
      (lesson.reference ? '\n' + lesson.reference : '') +
      (lawOneLine(lesson, state.lang) ? '\n' + lawOneLine(lesson, state.lang) : '') +
      (lesson.sourceUrl ? '\n' + lesson.sourceUrl : '');
    if (navigator.share) {
      try { await navigator.share({ title: lawTitle(lesson), text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast(lawT('কপি করা হয়েছে', 'Copied'));
    } catch (e) {
      toast(lawT('শেয়ার করা যায়নি', 'Could not share'));
    }
  }
  function lawListenLesson(id) {
    const lesson = lawLessonById(id);
    if (!lesson) return;
    if (!('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined') {
      toast(lawT('এই ফোনে শোনার সুবিধা নেই', 'Listening is not available on this phone'));
      return;
    }
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      toast(lawT('শোনা বন্ধ করা হয়েছে', 'Stopped'));
      return;
    }
    const body = lawLessonBody(lesson, state.lang);
    const text = [lawTitle(lesson), body.simple, body.main,
      body.remember].filter(Boolean).join(state.lang === 'en' ? '. ' : '। ');
    /* Chunked utterances: one very long utterance is silently
       dropped by some Android WebViews/TTS engines. */
    const chunks = [];
    let rest = text;
    while (rest.length > 220) {
      let cut = rest.lastIndexOf(state.lang === 'en' ? '. ' : '।', 220);
      if (cut < 60) cut = rest.lastIndexOf(' ', 220);
      if (cut < 60) cut = 220;
      chunks.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) chunks.push(rest);
    const langTag = state.lang === 'en' ? 'en-US' : 'bn-BD';
    let voice = null;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      voice = voices.find((v) => v.lang === langTag) ||
        voices.find((v) => String(v.lang || '').toLowerCase()
          .startsWith(langTag.slice(0, 2))) || null;
    } catch (e) {}
    chunks.forEach((chunk, i) => {
      const utter = new SpeechSynthesisUtterance(chunk);
      utter.lang = langTag;
      if (voice) utter.voice = voice;
      utter.rate = 0.95;
      if (i === 0) {
        utter.onerror = (ev) => {
          if (ev && (ev.error === 'canceled' || ev.error === 'interrupted')) return;
          toast(lawT('শোনা যায়নি — ফোনে বাংলা/English voice আছে কিনা দেখুন',
            'Could not play — check the phone voice'));
        };
      }
      window.speechSynthesis.speak(utter);
    });
  }

  /* Routed-hash tracking for drill back safety (stage 9). */
  let prevRoutedHash = null;
  let drillBackSafe = false;
  function routeFromHash() {
    if (pendingPrimaryTarget &&
        navHashKind(location.hash) === 'primary') {
      const target = pendingPrimaryTarget;
      pendingPrimaryTarget = null;
      if (location.hash !== target) { setHash(target); return; }
      /* Landed on the tapped tab root itself: route it below. */
    }
    const h = (location.hash || '').replace(/^#\/?/, '');
    const pb = state.phonebook;
    drillBackSafe = drillBackIsSafe(prevRoutedHash, location.hash);
    prevRoutedHash = location.hash || '#/home';
    if (!h) {
      /* No hash: land on Home without adding a history entry, so
         hash, view, nav state and scroll key all agree. */
      replaceHashInPlace('#/home', { depth: 0, rootDepth: 0 });
      prevRoutedHash = '#/home';
      showView('home');
      return;
    }
    if (h === 'emergency/unit' || h === 'phonebook/unit' || h === 'phonebook/path') {
      showView('phonebook'); return;
    }
    /* Drill hashes carry the trail (see pbHashForState) so Back/Forward
       and deep links land on the exact group. State is applied after
       showView, whose fresh-entry reset would otherwise clear it. */
    if (h.startsWith('phonebook/node/') || h.startsWith('phonebook/category/')) {
      const parts = h.split('/');
      let mainKey = null;
      let trail = [];
      let exact = false;
      try {
        mainKey = decodeURIComponent(parts[2] || '');
        if (parts[1] === 'node') {
          const depth = Number(parts[3]);
          const segments = parts.slice(4, 4 + depth).map((x) => decodeURIComponent(x));
          if (!mainKey || !(depth >= 1) || segments.length !== depth || segments.some((x) => !x)) {
            mainKey = null;
          } else {
            trail = segments.map((unused, i) =>
              phonebookNodeKey(mainKey, segments.slice(0, i + 1).join(PHONEBOOK_PATH_SEP)));
            exact = parts[4 + depth] === '1';
          }
        }
      } catch (e) { mainKey = null; trail = []; exact = false; }
      showView('phonebook');
      pb.mainKey = mainKey;
      pb.trail = trail;
      pb.exact = exact;
      renderPhonebook(); /* trims against loaded data; swap trims later */
      return;
    }
    if (h === 'phonebook/category') { /* legacy hash from older builds */
      showView('phonebook');
      const main = pb.data && pb.mainKey && pb.data.mains.find((m) => m.key === pb.mainKey);
      pb.exact = false;
      pb.trail = main && main.rootKeys.length === 1 ? [main.rootKeys[0]] : [];
      if (!main) pb.mainKey = null;
      renderPhonebook();
      return;
    }
    if (h === 'phonebook' || h === 'emergency') {
      state.emergency.openUnit = null;
      pb.mainKey = null;
      pb.trail = [];
      pb.exact = false;
      showView('phonebook');
      return;
    }
    const galCat = parseGalleryCategoryHash(location.hash);
    if (galCat) {
      /* Encoded category restores exactly (Forward/deep link);
         the legacy bare hash keeps the current/saved category. */
      if (galCat.category) state.gallery.openCategory = galCat.category;
      showView('gallery'); renderGallery(); return;
    }
    if (h === 'gallery') { if (state.gallery.openCategory) state.gallery.openCategory = null; showView('gallery'); renderGallery(); return; }
    if (h === 'law' || h.startsWith('law/')) {
      const parts = h.split('/');
      const dec = (s) => {
        try { return decodeURIComponent(s || ''); } catch (e) { return s || ''; }
      };
      const law = state.law;
      if (parts[1] !== 'practice') lawStopTimer();
      if (parts[1] === 'lesson' && parts[2]) {
        law.screen = 'lesson';
        law.lessonId = dec(parts[2]);
        law.progress = lawRecordView(lawProgress(), law.lessonId, lawToday());
        lawSaveProgress();
      } else if (parts[1] === 'group' && parts[2]) {
        law.groupId = dec(parts[2]);
        law.subId = parts[3] ? dec(parts[3]) : null;
        law.screen = law.subId ? 'subtopic' : 'group';
      } else if (parts[1] === 'exam' || parts[1] === 'progress' ||
          parts[1] === 'saved') {
        law.screen = parts[1];
      } else if (parts[1] === 'ai') {
        law.screen = 'ai';
        law.aiLessonId = parts[2] ? dec(parts[2]) : null;
      } else if (parts[1] === 'practice' && parts[2]) {
        law.screen = 'practice';
        law.practiceMode = dec(parts[2]);
      } else if (parts[1]) {
        law.screen = 'category';
        law.catId = dec(parts[1]);
        law.quiz = null; law.revealed = {};
      } else {
        law.screen = 'home'; law.catId = null;
        law.lessonId = null; law.quiz = null;
        law.groupId = null; law.subId = null;
      }
      if (law.screen !== 'home') law.query = '';
      showView('law');
      if (law.screen === 'practice' && law.practiceMode === 'timed' &&
          law.practice && !law.practice.submitted) lawStartTimer();
      if (law.screen === 'ai' && law.pendingAiQuestion) {
        const pending = law.pendingAiQuestion;
        law.pendingAiQuestion = null;
        lawAskAi(pending);
      }
      return;
    }
    const ownerRoute = parseOwnerHash(location.hash);
    if (ownerRoute) {
      showView('owner');
      if (state.view === 'owner') applyOwnerRoute(ownerRoute);
      return;
    }
    if (!VIEWS.includes(h)) {
      /* Unknown hash: Home, with the hash cleaned in place — no
         duplicate entry, no view/hash mismatch. */
      replaceHashInPlace('#/home', { depth: 0, rootDepth: 0 });
      prevRoutedHash = '#/home';
      showView('home');
      return;
    }
    showView(h);
  }
  /* Same-hash guard (stage 9): tapping the current view/tab/tile
     again adds no duplicate history entry and triggers no reload.
     A drill hash ('#/phonebook/node/…') differs from its tab hash
     ('#/phonebook'), so tab taps still reset the drill as before. */
  /* Write a hash in place keeping the v78 nav depth tags coherent.
     delta -1 = stepping up to a parent level (deep-link fallback);
     explicit info wins (home resets, restored UI). */
  function replaceHashInPlace(hash, opts) {
    const target = hash.startsWith('#') ? hash : '#' + hash;
    const cur = navInfoFromState(history.state);
    let depth = cur ? cur.depth : 0;
    let rootDepth = cur ? cur.rootDepth : 0;
    if (opts && Number.isFinite(opts.depth)) depth = opts.depth;
    if (opts && Number.isFinite(opts.rootDepth)) rootDepth = opts.rootDepth;
    if (opts && Number.isFinite(opts.delta)) {
      depth = Math.max(rootDepth, depth + opts.delta);
    }
    if (navHashKind(target) === 'primary' &&
        !(opts && Number.isFinite(opts.depth))) depth = rootDepth;
    try {
      history.replaceState(
        { __pomeastNav: { depth, rootDepth } }, '', target);
    } catch (e) {}
    return target;
  }
  let pendingPrimaryTarget = null;
  function setHash(hash) {
    const target = hash.startsWith('#') ? hash : '#' + hash;
    if (location.hash === target) return false;
    const info = navHistoryAction(location.hash, target, history.state);
    if (info.action === 'none') return false;
    if (info.action === 'back') {
      pendingPrimaryTarget = null;
      history.go(-info.steps);
      return true;
    }
    if (info.action === 'unwind') {
      /* Pop the drill chain to the tab root; routeFromHash then
         applies the pending tab switch on the root entry. */
      pendingPrimaryTarget = target;
      history.go(-info.steps);
      return true;
    }
    const navState = { __pomeastNav: {
      depth: info.depth, rootDepth: info.rootDepth } };
    try {
      if (info.action === 'push') history.pushState(navState, '', target);
      else history.replaceState(navState, '', target);
    } catch (e) {
      location.hash = target;
      return true;
    }
    routeFromHash();
    return true;
  }
  function goto(view) { return setHash('#/' + view); }
  /* ----- swipe navigation (Android pager feel) ----- */
  const SWIPE_MIN = 55;
  let swipeState = null;
  let suppressClickUntil = 0;
  function swipeBlockedTarget(t) {
    if (!t || !t.closest) return true;
    return !!t.closest('input, textarea, select, [data-key], .keypad, .dialpad-panel, .filter-row, .chips, .shift-chips, .recent-wrap, [data-no-swipe]');
  }
  function anyOverlayOpen() {
    return ['officer-overlay', 'faq-overlay', 'dev-overlay', 'feedback-overlay', 'welcome-overlay', 'update-dialog', 'install-guide-overlay', 'share-overlay', 'profile-photo-overlay', 'member-add-overlay'].some((id) => !$(id).hidden)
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
    const idx = syncPrimaryTabs().indexOf(state.view);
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
    const idx = syncPrimaryTabs().indexOf(state.view);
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
    if (!syncPrimaryTabs().includes(state.view)) return;
    if (anyOverlayOpen()) return;
    if (!e.touches || e.touches.length !== 1) return;
    if (swipeBlockedTarget(e.target)) return;
    const t = e.touches[0];
    /* iOS Safari edge-swipe Back/Forward starts at the screen edge;
       the tab pager must not fight it (double navigation). */
    if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;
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
    const idx = syncPrimaryTabs().indexOf(state.view);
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
    let lbPinch = null;
    let lbLastTap = null;
    let lbTapStart = null;
    lb.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 2) {
        const [a, b] = e.touches;
        lbPinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          s0: lbZoom.scale };
        lbSwipe = null;
        return;
      }
      lbSwipe = null;
      if (!e.touches || e.touches.length !== 1) return;
      const now = Date.now();
      const tap0 = e.touches[0];
      if (lbLastTap && now - lbLastTap.t < 320 &&
          Math.abs(tap0.clientX - lbLastTap.x) < 40 &&
          Math.abs(tap0.clientY - lbLastTap.y) < 40 &&
          !(e.target.closest && e.target.closest('.lightbox-close'))) {
        lbLastTap = null;
        lbZoom = lbZoom.scale > 1 ? { scale: 1, x: 0, y: 0 }
          : { scale: 2.5, x: 0, y: 0 };
        applyLightboxZoom();
        lbSuppressClickUntil = Date.now() + 400;
        return;
      }
      lbTapStart = { t: now, x: tap0.clientX, y: tap0.clientY };
      if (e.target.closest && e.target.closest('.lightbox-close')) return;
      const t = e.touches[0];
      lbSwipe = { x0: t.clientX, y0: t.clientY, dx: 0, dy: 0, lock: null };
    }, { passive: true });
    lb.addEventListener('touchmove', (e) => {
      if (lbPinch && e.touches && e.touches.length === 2) {
        const [a, b] = e.touches;
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (lbPinch.d0 > 0) {
          lbZoom.scale = Math.max(1, Math.min(4, lbPinch.s0 * d / lbPinch.d0));
          if (lbZoom.scale === 1) { lbZoom.x = 0; lbZoom.y = 0; }
          applyLightboxZoom();
        }
        return;
      }
      if (!lbSwipe || !e.touches || e.touches.length !== 1) return;
      if (lbZoom.scale > 1) {
        lbZoom.x += (e.touches[0].clientX - (lbSwipe.px ?? e.touches[0].clientX));
        lbZoom.y += (e.touches[0].clientY - (lbSwipe.py ?? e.touches[0].clientY));
        lbSwipe.px = e.touches[0].clientX;
        lbSwipe.py = e.touches[0].clientY;
        applyLightboxZoom();
        return;
      }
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
    const end = (e) => {
      if (lbPinch && (!e.touches || e.touches.length < 2)) lbPinch = null;
      if (lbTapStart && lbSwipe && Math.abs(lbSwipe.dx) < 12 &&
          Math.abs(lbSwipe.dy) < 12) {
        lbLastTap = lbTapStart;
      }
      lbTapStart = null;
      if (!lbSwipe) return;
      if (lbZoom.scale > 1) { lbSwipe = null; return; }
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
  function renderManual(filter) {
    const box = $('faq-manual-list');
    if (!box) return;
    const f = String(filter || '').trim().toLowerCase();
    const items = manualQaFor(state.lang).filter((item) =>
      !f || item.q.toLowerCase().includes(f) || item.a.toLowerCase().includes(f));
    box.innerHTML = items.map((item, i) =>
      '<div class="faq-item"><button class="faq-q manual-q" type="button" data-manual="' + i + '">' +
      '<span>' + esc(item.q) + '</span><span class="faq-chev">▾</span></button>' +
      '<div class="faq-a manual-a" hidden><p>' + esc(item.a) + '</p></div></div>').join('') ||
      '<p class="info-muted">' + esc(L('no_match_badge')) + '</p>';
    box.querySelectorAll('.manual-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = btn.nextElementSibling;
        const willOpen = panel.hidden;
        box.querySelectorAll('.manual-a').forEach((p) => { p.hidden = true; });
        box.querySelectorAll('.manual-q').forEach((b) => b.classList.remove('open'));
        panel.hidden = !willOpen;
        btn.classList.toggle('open', willOpen);
      });
    });
  }
  function bindEvents() {
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest && e.target.closest('button');
      if (!btn || btn.disabled || btn.closest('#keypad')) return;
      touchHaptic();
      if (reducedMotion()) return;
      const rect = btn.getBoundingClientRect();
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      const size = Math.max(rect.width, rect.height, 40);
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = ((e.clientX || rect.left + rect.width / 2) - rect.left - size / 2) + 'px';
      ripple.style.top = ((e.clientY || rect.top + rect.height / 2) - rect.top - size / 2) + 'px';
      btn.appendChild(ripple);
      setTimeout(() => ripple.remove(), 550);
    });
    document.querySelectorAll('.nav-tab').forEach((t) => {
      t.addEventListener('click', () => {
        const icon = t.querySelector('svg');
        if (icon && !reducedMotion()) {
          icon.classList.remove('tab-bounce');
          void icon.getBoundingClientRect();
          icon.classList.add('tab-bounce');
          setTimeout(() => icon.classList.remove('tab-bounce'), 500);
        }
        goto(t.getAttribute('data-view'));
      });
    });
    bindSwipe();
    bindPullRefresh();
  bindLongPress();
  bindBackToTop();
  bindListEndBounce();
  bindHeaderShrink();
    document.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => goto(el.getAttribute('data-goto')));
    });
    bindLaw();
    applyLawHomeTile();
    window.addEventListener('hashchange', routeFromHash);
    /* iOS Safari BFCache: returning via swipe-back can resurrect a
       stale view/dialog state; re-route from the hash so view, tab
       highlight and hash agree again. */
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) routeFromHash();
    });
    $('back-home-btn').addEventListener('click', () => {
      if (state.view === 'phonebook' &&
          (state.emergency.openUnit || state.phonebook.mainKey)) { pbBack(); return; }
      if (state.view === 'gallery' && state.gallery.openCategory) { galleryBack(); return; }
      if (state.view === 'law' && state.law.screen !== 'home') {
        lawBack(lawCurrentParentHash());
        return;
      }
      if (state.view === 'owner' && ownerView !== 'menu' &&
          ownerView !== 'closed') {
        const ed = $('owner-form-editor');
        if (ownerView === 'forms' && ed && !ed.hidden) ownerFormBack();
        else ownerBack();
        return;
      }
      if (state.view === 'abedon-form') {
        if (drillBackSafe) { history.back(); return; }
        replaceHashInPlace('#/abedon', { delta: -1 });
        prevRoutedHash = location.hash;
        drillBackSafe = false;
        showView('abedon');
        return;
      }
      goto('home');
    });
    $('abedon-fields').addEventListener('input', onAbedonFieldsInput);
    $('abedon-fields').addEventListener('change', onAbedonFieldsInput);
    $('abedon-subject').addEventListener('input', onAbedonTextInput);
    $('abedon-body').addEventListener('input', onAbedonTextInput);
    $('abedon-reset').addEventListener('click', () => {
      const tpl = currentTemplate(); if (!tpl) return;
      state.abedon.manualEdit = false;
      clearAppEdit(tpl.id);
      regenerateAbedonText();
      updateAbedonResetBtn();
      scheduleLetterRender();
      toast(L('restored_toast'));
    });
    $('phonebook-search').addEventListener('input', debounce((e) => {
      state.phonebook.query = e.target.value;
      $('phonebook-search-clear').hidden = !e.target.value;
      renderPhonebook();
      if (e.target.value) ensurePhonebookData();
    }, 120));
    $('phonebook-search-clear').addEventListener('click', () => {
      $('phonebook-search').value = ''; state.phonebook.query = '';
      $('phonebook-search-clear').hidden = true; renderPhonebook();
    });
    $('phonebook-body').addEventListener('click', (ev) => {
      const pb = state.phonebook;
      const retry = ev.target.closest('[data-pb-retry]');
      if (retry) { pb.error = ''; ensurePhonebookData(true); return; }
      const back = ev.target.closest('[data-pb-back]');
      if (back) { pbBack(); window.scrollTo(0, 0); return; }
      const mainBtn = ev.target.closest('[data-pb-main]');
      if (mainBtn) {
        pb.mainKey = mainBtn.getAttribute('data-pb-main');
        pb.exact = false;
        const main = pb.data && pb.data.mains.find((m) => m.key === pb.mainKey);
        /* One root group: open it directly (its sub-options, or its
           numbers when it is a leaf). Several roots: list them first. */
        pb.trail = main && main.rootKeys.length === 1 ? [main.rootKeys[0]] : [];
        setHash(pbHashForState());
        renderPhonebook();
        window.scrollTo(0, 0);
        return;
      }
      const exactBtn = ev.target.closest('[data-pb-exact]');
      if (exactBtn) {
        pb.exact = true;
        setHash(pbHashForState());
        renderPhonebook();
        window.scrollTo(0, 0);
        return;
      }
      const nodeBtn = ev.target.closest('[data-pb-node]');
      if (nodeBtn && pb.data) {
        const node = pb.data.nodeList[Number(nodeBtn.getAttribute('data-pb-node'))];
        if (!node || node.mainKey !== pb.mainKey) return;
        const parentKey = pb.trail.length ? pb.trail[pb.trail.length - 1] : null;
        if (node.parentKey !== parentKey) return;
        pb.trail = pb.trail.concat(node.key);
        pb.exact = false;
        setHash(pbHashForState());
        renderPhonebook();
        window.scrollTo(0, 0);
      }
    });
    $('abedon-pdf').addEventListener('click', downloadAbedonPdf);
    $('abedon-jpg').addEventListener('click', downloadAbedonJpg);
    $('abedon-print').addEventListener('click', printAbedon);
    $('share-btn').addEventListener('click', openShareOptions);
    $('dev-avatar-btn').addEventListener('click', openDeveloper);
    $('help-btn').addEventListener('click', () => openDialog('faq-overlay'));
    $('home-search-pill').addEventListener('click', () => { goto('search'); setTimeout(() => $('member-search').focus(), 60); });
    $('home-big-search').addEventListener('click', () => { goto('search'); setTimeout(() => $('member-search').focus(), 60); });
    $('welcome-dev-btn').addEventListener('click', openDeveloper);
    $('welcome-update-btn').addEventListener('click', onWelcomeUpdateTap);
    const loginErrorDev = $('login-error-dev');
    if (loginErrorDev) loginErrorDev.addEventListener('click', openDeveloper);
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
      $('member-search-clear').hidden = true; renderMembers(); renderRecent();
    });
    $('member-more').addEventListener('click', () => { state.memberShown += 60; renderMembers(); });
    /* One search box per view (web v49): typing searches locally at
       once and AI enhancement auto-runs when needed — there is no
       separate AI search button. History chips live in the same
       search and are recorded on Enter/blur, on-device only. */
    $('dialer-digits').addEventListener('keydown', (e) => { if (e.key === 'Enter') pushRecent(e.target.value); });
    $('dialer-digits').addEventListener('blur', (e) => { if (e.target.value.trim()) pushRecent(e.target.value); });
    const historyClear = $('search-history-clear');
    if (historyClear) historyClear.addEventListener('click', clearSearchHistory);
    $('member-search').addEventListener('focus', renderRecent);
    $('driver-search').addEventListener('focus', renderRecent);
    $('member-search').addEventListener('input', () => renderRecent());
    $('driver-search').addEventListener('input', () => renderRecent());
    /* own profile photo (আপডেট tab) */
    const photoInput = $('profile-photo-input');
    const photoUploadBtn = $('profile-photo-upload');
    if (photoUploadBtn && photoInput) {
      photoUploadBtn.addEventListener('click', () => photoInput.click());
      photoInput.addEventListener('change', () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = '';
        if (file) onProfilePhotoChosen(file);
      });
    }
    const photoConfirm = $('profile-photo-confirm');
    if (photoConfirm) photoConfirm.addEventListener('click', confirmProfilePhoto);
    const photoCancel = $('profile-photo-cancel');
    if (photoCancel) photoCancel.addEventListener('click', () => {
      state.photoUpload.dataUrl = '';
      $('profile-photo-preview').hidden = true;
      profilePhotoStatus('', false);
    });
    const photoRemove = $('profile-photo-remove');
    if (photoRemove) photoRemove.addEventListener('click', () =>
      removeProfilePhoto(state.session && state.session.brush, false));
    const profileInfoDev = $('profile-info-dev');
    if (profileInfoDev) profileInfoDev.addEventListener('click', openDeveloper);
    /* daily weather card + আপডেট toggle */
    const weatherDismiss = $('weather-dismiss');
    if (weatherDismiss) weatherDismiss.addEventListener('click', () => {
      try {
        localStorage.setItem(WEATHER_DISMISS_KEY, dhakaParts(new Date()).dateKey);
      } catch (e) {}
      renderWeatherCard();
    });
    const weatherToggle = $('weather-toggle');
    if (weatherToggle) weatherToggle.addEventListener('click', () => {
      const next = !weatherEnabled();
      try { localStorage.setItem(WEATHER_ENABLED_KEY, next ? '1' : '0'); } catch (e) {}
      renderWeatherToggle();
      if (next) {
        loadWeatherCard();
        /* Turning weather on here is also a way to grant the
           notification permission later (this tap is the gesture). */
        if (typeof Notification !== 'undefined' &&
            Notification.permission === 'default') {
          enableWeatherNotifications();
        }
      } else renderWeatherCard();
    });
    const weatherNotifEnable = $('weather-notif-enable');
    if (weatherNotifEnable) weatherNotifEnable.addEventListener('click',
      enableWeatherNotifications);
    const weatherNotifLater = $('weather-notif-later');
    if (weatherNotifLater) weatherNotifLater.addEventListener('click',
      dismissWeatherNotifBanner);
    /* voice search mics (same single search boxes) */
    refreshMicSupport();
    const memberMic = $('member-mic');
    if (memberMic) memberMic.addEventListener('click', () => startVoiceSearch('member'));
    const dialerMic = $('dialer-mic');
    if (dialerMic) dialerMic.addEventListener('click', () => startVoiceSearch('dialer'));
    /* favourites (আপডেট tab) */
    const favEntry = $('favourites-entry');
    if (favEntry) favEntry.addEventListener('click', () => {
      state.favourites.open = !state.favourites.open;
      $('favourites-panel').hidden = !state.favourites.open;
      favEntry.setAttribute('aria-expanded', state.favourites.open ? 'true' : 'false');
      if (state.favourites.open) renderFavourites();
    });
    const favSearch = $('favourites-search');
    if (favSearch) favSearch.addEventListener('input', (e) => {
      state.favourites.query = e.target.value;
      renderFavourites();
    });
    /* AI Q&A panel */
    $('ai-qa-entry').addEventListener('click', () => {
      state.ai.qa.open = !state.ai.qa.open;
      $('ai-qa-panel').hidden = !state.ai.qa.open;
      $('ai-qa-entry').setAttribute('aria-expanded', state.ai.qa.open ? 'true' : 'false');
      if (state.ai.qa.open) { renderAiQa(); $('ai-qa-input').focus(); }
    });
    $('ai-qa-send').addEventListener('click', () => {
      const q = $('ai-qa-input').value.trim();
      if (!q) return;
      $('ai-qa-input').value = '';
      askAiQa(q);
    });
    $('ai-qa-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('ai-qa-send').click();
    });
    $('ai-qa-clear').addEventListener('click', () => {
      state.ai.qa.chat = [];
      saveAiChat([]);
      renderAiQa();
      toast(L('ai_qa_cleared'));
    });
    $('driver-search').addEventListener('input', debounce((e) => {
      state.driverQuery = e.target.value; $('driver-search-clear').hidden = !e.target.value; renderDrivers();
    }, 120));
    $('driver-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') pushRecent(e.target.value); });
    $('driver-search-clear').addEventListener('click', () => {
      $('driver-search').value = ''; state.driverQuery = ''; $('driver-search-clear').hidden = true; renderDrivers(); renderRecent();
    });
    $('officer-search').addEventListener('input', debounce((e) => {
      state.officerQuery = e.target.value; $('officer-search-clear').hidden = !e.target.value; renderOfficers();
    }, 120));
    $('officer-search-clear').addEventListener('click', () => {
      $('officer-search').value = ''; state.officerQuery = ''; $('officer-search-clear').hidden = true; renderOfficers();
    });
    /* dialer */
    $('keypad').addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const ripple = document.createElement('span');
      ripple.className = 'key-ripple';
      const size = Math.max(rect.width, rect.height);
      ripple.style.width = ripple.style.height = size + 'px';
      ripple.style.left = ((e.clientX || rect.left + rect.width / 2) - rect.left - size / 2) + 'px';
      ripple.style.top = ((e.clientY || rect.top + rect.height / 2) - rect.top - size / 2) + 'px';
      btn.appendChild(ripple);
      setTimeout(() => ripple.remove(), 550);
    });
    $('keypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]'); if (!btn) return;
      const k = btn.getAttribute('data-key');
      if (k === 'back') state.dialerQuery = state.dialerQuery.slice(0, -1);
      else if (k === 'clear') state.dialerQuery = '';
      else if (state.dialerQuery.length < 40) state.dialerQuery += k;
      ensurePhonebookData();
      renderDialer();
    });
    $('dialer-clear').addEventListener('click', () => { state.dialerQuery = ''; renderDialer(); });
    $('dialer-digits').addEventListener('input', debounce((e) => {
      state.dialerQuery = e.target.value;
      ensurePhonebookData();
      renderDialer();
    }, 120));
    /* standby */
    $('standby-input').addEventListener('input', debounce(() => {
      const preview = state.ai.standby.preview;
      if (preview && preview.text !== $('standby-input').value.trim()) {
        state.ai.standby.preview = null; renderAiStandbyPreview();
      }
      renderStandby();
    }, 150));
    document.querySelectorAll('.shift-chip').forEach((c) => {
      c.addEventListener('click', () => { state.standbyShift = c.getAttribute('data-shift'); renderStandby(); });
    });
    $('standby-minus').addEventListener('click', () => { state.standbyNumber = Math.max(1, state.standbyNumber - 1); renderStandby(); });
    $('standby-plus').addEventListener('click', () => { state.standbyNumber = Math.min(99, state.standbyNumber + 1); renderStandby(); });
    $('standby-generate').addEventListener('click', createStandbyList);
    $('standby-clear').addEventListener('click', () => {
      $('standby-input').value = ''; state.standbyResults = null;
      state.ai.standby.preview = null; renderAiStandbyPreview(); renderStandby();
    });
    $('standby-pick-search').addEventListener('input', renderStandbyPickResults);
    $('standby-save-btn').addEventListener('click', saveStandbyList);
    $('standby-saved-search').addEventListener('input', renderSavedStandbyLists);
    /* dialogs: close via backdrop click, back button, or Escape (no close buttons) */
    window.addEventListener('popstate', handleDialogPopState);
    $('dev-copy').addEventListener('click', () => copyText($('dev-copy').getAttribute('data-copy') || '', L('number_copied')));
    $('welcome-close').addEventListener('click', () => closeDialog('welcome-overlay'));
    $('share-link-btn').addEventListener('click', shareLinkOption);
    $('share-full-btn').addEventListener('click', shareFullOption);
    renderManual();
    const faqSearch = $('faq-search');
    if (faqSearch) faqSearch.addEventListener('input', () => renderManual(faqSearch.value));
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
    ['officer-overlay', 'faq-overlay', 'dev-overlay', 'feedback-overlay', 'welcome-overlay', 'update-dialog', 'install-guide-overlay'].forEach((id) => {
      $(id).addEventListener('click', (e) => { if (e.target === $(id)) closeDialog(id); });
    });
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-profile-expand]');
      if (btn) { openProfilePhoto(btn); return; }
      const overlay = $('profile-photo-overlay');
      if (overlay && !overlay.hidden &&
          (e.target === overlay || e.target.id === 'profile-photo-close' ||
           e.target.closest && e.target.closest('#profile-photo-close'))) {
        closeProfilePhoto();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeProfilePhoto();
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
    $('notif-entry').addEventListener('click', () => {
      state.notifications.open = !state.notifications.open;
      renderNotifications();
      if (state.notifications.open) syncNotifications();
    });
    $('notif-enable-btn').addEventListener('click', async () => {
      if ('Notification' in window && Notification.permission === 'default') {
        markWeatherNotifAsked();
        try { await Notification.requestPermission(); } catch (e) {}
      }
      renderWeatherNotifBanner();
      if (typeof Notification !== 'undefined' &&
          Notification.permission === 'granted') maybeWeatherNotification();
      renderNotifications();
    });
    $('notif-recipient-search').addEventListener('input', renderNotifRecipientResults);
    $('notif-all-btn').addEventListener('click', () => {
      state.notifications.toAll = !state.notifications.toAll;
      if (state.notifications.toAll) state.notifications.recipient = null;
      renderNotifRecipientResults();
      renderNotifRecipientState();
    });
    $('notif-send-btn').addEventListener('click', sendNotification);
    $('dev-message-send').addEventListener('click', sendDevMessage);
    $('tile-feedback').addEventListener('click', openFeedback);
    $('feedback-submit').addEventListener('click', submitFeedback);
    $('feedback-cancel').addEventListener('click', () => closeDialog('feedback-overlay'));
    $('feedback-close').addEventListener('click', () => closeDialog('feedback-overlay'));
    $('feedback-new').addEventListener('click', feedbackResetDraft);
    $('feedback-screenshot-add').addEventListener('click', () => $('feedback-screenshot-file').click());
    $('feedback-screenshot-file').addEventListener('change', (e) => {
      onFeedbackScreenshotChosen(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    $('feedback-screenshot-remove').addEventListener('click', () => {
      feedbackDraft.screenshotBase64 = '';
      renderFeedbackScreenshot();
    });
    $('owner-feedback-refresh').addEventListener('click', loadOwnerFeedback);
    /* Owner Control (buttons re-check isOwnerSession in handlers) */
    document.querySelectorAll('[data-owner-panel]').forEach((panel) => {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'owner-back-btn';
      back.setAttribute('data-owner-back', '');
      back.setAttribute('data-i18n', 'owner_back');
      back.textContent = L('owner_back');
      back.addEventListener('click', () => ownerBack());
      panel.insertBefore(back, panel.firstChild);
    });
    $('owner-entry').addEventListener('click', () => {
      showOwnerView(ownerView === 'closed' ? 'menu' : 'closed');
    });
    document.querySelectorAll('[data-owner-menu]').forEach((row) => {
      row.addEventListener('click', () => setHash(ownerHashFor(row.getAttribute('data-owner-menu'))));
    });
    $('owner-stats-refresh').addEventListener('click', () => { loadAdminLogins(); renderOwnerControl(); });
    $('owner-member-search').addEventListener('input', renderOwnerMemberResults);
    $('owner-admin-search').addEventListener('input', renderAdminCandidates);
    $('owner-audit-refresh').addEventListener('click', loadAudit);
    $('owner-member-new').addEventListener('click', () => fillOwnerMemberForm(null));
    $('owner-member-save').addEventListener('click', ownerMemberSave);
    $('member-add-fab').addEventListener('click', () => openDialog('member-add-overlay'));
    $('member-add-save').addEventListener('click', memberAddSave);
    $('member-add-cancel').addEventListener('click', () => closeDialog('member-add-overlay'));
    
    $('owner-notice-save').addEventListener('click', ownerNoticeSave);
    $('owner-homeloop-add').addEventListener('click', ownerHomeLoopAdd);
    $('owner-homeloop-save').addEventListener('click', ownerHomeLoopSave);
    $('owner-notice-clear').addEventListener('click', ownerNoticeClear);
    $('owner-block-btn').addEventListener('click', () => ownerBlockToggle(true));
    $('owner-unblock-btn').addEventListener('click', () => ownerBlockToggle(false));
    $('owner-maintenance-btn').addEventListener('click', ownerMaintenanceToggle);
    $('owner-duty-send').addEventListener('click', ownerDutySend);
    $('owner-applications-refresh').addEventListener('click', () => { syncNotifications(); renderOwnerApplications(); });
    $('owner-forms-new').addEventListener('click', () => openOwnerFormEditor(null));
    $('owner-form-save').addEventListener('click', saveOwnerForm);
    $('owner-form-back').addEventListener('click', ownerFormBack);
    $('owner-form-custom-add').addEventListener('click', addOwnerFormCustom);
    ['owner-form-title', 'owner-form-subtitle', 'owner-form-subject',
     'owner-form-body', 'owner-form-extra'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', renderOwnerFormPreview);
    });
    $('login-eye').addEventListener('click', () => {
      const f = $('login-brush');
      f.type = f.type === 'password' ? 'text' : 'password';
      $('login-eye').classList.toggle('on', f.type === 'text');
    });
    /* manage */
    $('sync-btn').addEventListener('click', () => syncNow(true));
    $('tile-sync').addEventListener('click', () => syncNow(true));
    $('tile-guide').addEventListener('click', () => openDialog('faq-overlay'));
    $('tile-developer').addEventListener('click', openDeveloper);
    $('tile-share').addEventListener('click', openShareOptions);
    $('tile-welcome').addEventListener('click', () => openDialog('welcome-overlay'));
    $('maintenance-retry').addEventListener('click', () => syncNow(true));
    $('notice-dismiss').addEventListener('click', () => {
      try { localStorage.setItem(NOTICE_DISMISS_KEY, fnvHash(state.control.notice_text || '')); } catch (e) {}
      $('notice-banner').hidden = true;
    });
    $('update-later').addEventListener('click', () => closeDialog('update-dialog'));
    ['sw-guide-btn', 'update-guide-btn', 'update-dialog-guide', 'install-guide-card', 'manage-guide-btn'].forEach((id) => {
      const b = $(id); if (b) b.addEventListener('click', openInstallGuide);
    });
    const guideClose = $('install-guide-close');
    if (guideClose) guideClose.addEventListener('click', () => closeDialog('install-guide-overlay'));
    document.querySelectorAll('[data-lang-choice]').forEach((b) => {
      b.addEventListener('click', () => setLang(b.getAttribute('data-lang-choice')));
    });
    document.querySelectorAll('[data-theme-choice]').forEach((b) => {
      b.addEventListener('click', () => setTheme(b.getAttribute('data-theme-choice')));
    });
    document.querySelectorAll('[data-motion-choice]').forEach((b) => {
      b.addEventListener('click', () =>
        setReducedMotion(b.getAttribute('data-motion-choice') === 'on'));
    });
    document.querySelectorAll('[data-haptic-choice]').forEach((b) => {
      b.addEventListener('click', () =>
        setHaptic(b.getAttribute('data-haptic-choice') === 'on'));
    });
    $('update-reload-btn').addEventListener('click', () => location.reload());
    const setNet = () => {
      const on = navigator.onLine !== false;
      $('net-indicator').classList.toggle('offline', !on);
      $('net-label').textContent = on ? L('online') : L('offline');
      renderOfflineBanner();
      return on;
    };
    /* Reconnect auto-sync (stage 6): debounced, throttled and
       de-duplicated by the pure OfflineSync rules; a flap back
       offline cancels the pending sync. Manual Sync always
       forces and is never blocked by this throttle. */
    window.addEventListener('online', () => {
      setNet();
      const token = reconnectDebouncer.onConnectivity(true);
      if (token == null) return;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (!reconnectDebouncer.shouldFire(token, navigator.onLine !== false)) return;
        const now = Date.now();
        const decision = offlineReconnectDecision({
          online: navigator.onLine !== false,
          isSyncing: state.syncing,
          now, lastReconnectSyncAt, lastSyncAt: state.lastSyncAt
        });
        if (decision === 'sync') {
          lastReconnectSyncAt = now;
          syncNow(false);
          syncNotifications();
        }
      }, OFFLINE_SYNC.RECONNECT_DEBOUNCE_MS);
    });
    window.addEventListener('offline', () => {
      setNet();
      reconnectDebouncer.onConnectivity(false);
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    });
    reconnectDebouncer.onConnectivity(setNet());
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
        toast(L('install_hint'));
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
    state.role = readCachedRole(state.session);
    state.ai.qa.chat = readAiChat();
    /* Stage 8: restore queries/filter/expanded/scroll behind a
       valid same-brush session only. An existing hash (reload /
       deep link) wins; with no hash, the saved view's hash is
       restored without adding a history entry. */
    const restoredUi = restoreSavedUi();
    if (restoredUi && !location.hash) {
      const restoredHash = savedUiHashFor(restoredUi);
      const restoredDepth =
        navHashKind(restoredHash) === 'primary' ? 0 : 1;
      replaceHashInPlace(restoredHash,
        { depth: restoredDepth, rootDepth: restoredDepth });
    }
    currentScrollKey = scrollKeyNow();
    bindEvents();
    bindSavedUi();
    applyTheme();
    applyMotion();
    applyLanguage();
    applyLoginGate();
    refreshLoginLockUi();
    renderFilters();
    const appsCache = readApplicationsCache();
    if (appsCache) {
      state.abedon.templates = appsCache.templates;
      state.abedon.inactiveIds = appsCache.inactiveIds;
    }
    renderAbedonList();
    state.emergency.list = readEmergencyCache();
    renderPhonebook();
    routeFromHash();
    const cache = readCache();
    if (cache) {
      state.dataReady = true;
      state.data = { members: cache.members, drivers: cache.drivers || [], officers: cache.officers || [] };
      applyLocalMembers();
      state.control = cache.control || state.control;
      state.hash = cache.hash || ''; state.lastSyncAt = cache.lastSyncAt || 0; state.source = 'cache';
      renderAll(); applyControl();
    } else {
      try {
        const fb = await loadFallback();
        state.dataReady = true;
        state.data = { members: fb.members || [], drivers: fb.drivers || [], officers: fb.officers || [] };
        applyLocalMembers();
        if (fb.control) state.control = fb.control;
        state.source = 'fallback';
        renderAll(); applyControl(); saveCache();
      } catch (e) {
        state.dataReady = true; /* stop skeletons; show the failure */
        renderDrivers(); renderOfficers(); renderHome();
        const memberList = $('member-list');
        memberList.innerHTML = emptyCard('members', 'data_load_failed',
          { error: classifyError(e,
              typeof navigator === 'undefined' ||
                navigator.onLine !== false) });
        bindEmptyAction(memberList, { retry: () => syncNow(true) });
      }
    }
    /* Stage 8: standby results + scroll need real content
       height/data, so both land after the first data render. */
    applyPendingStandbyRestore();
    restoreSavedScroll();
    let welcomed = '';
    try { welcomed = localStorage.getItem(WELCOME_KEY) || ''; } catch (e) {}
    if (!welcomed && state.session) openDialog('welcome-overlay');
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        let refreshing = false;
        const showSwBanner = (worker) => {
          if (!worker) return;
          state.welcomeUpdate.sw = true;
          state.welcomeUpdate.worker = worker;
          renderWelcomeUpdate();
          $('sw-update-banner').hidden = false;
          toast(L('sw_toast'));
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
        setInterval(() => {
          if (!document.hidden) reg.update().catch(() => {});
        }, 30 * 60 * 1000);
        /* iOS keeps PWAs/Safari tabs alive for days: check for a
           new version whenever the app returns to the front, so a
           stale cached build does not linger. */
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
        window.addEventListener('pageshow', () => {
          reg.update().catch(() => {});
        });
      }).catch(() => {});
    }
    syncNow(false);
    syncApplications();
    syncEmergency();
    syncLawData();
    applyTexts();
    syncTexts();
    try {
      const cachedNotifs = JSON.parse(localStorage.getItem(NOTIF_CACHE_KEY) || '[]');
      if (Array.isArray(cachedNotifs)) state.notifications.list = cachedNotifs;
    } catch (e) {}
    renderNotifications();
    syncNotifications();
    loadStandbyLists();
    /* Stage 14 (battery/data): the minute polls pause while
       the tab/app is hidden and refresh once on return, instead
       of waking the radio every minute in the background. */
    setInterval(() => {
      if (!document.hidden) syncNotifications();
    }, 60000);
    /* Live Dashboard auto-refresh (owner session only). */
    setInterval(() => {
      if (!document.hidden && isOwnerSession(state.session)) {
        loadAdminLogins();
      }
    }, 60000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      syncNotifications();
      if (isOwnerSession(state.session)) loadAdminLogins();
    });
    pingStats();
    pingLoginDaily();
    loadCachedProfilePhotos();
    renderProfileCard();
    syncProfilePhotos();
    loadWeatherCard();
  }
  document.addEventListener('DOMContentLoaded', init);
}
