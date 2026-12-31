/*
 * Runs on Cloudflare at data.snowdayprojects.com.
 * It keeps a copy of the closings for about a minute, so a crowd of visitors doesn't overload the Google script.
 * If Google is slow or down, it keeps handing out the last good copy.
 */
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzJ4bNFpB-r8CfEfoRYjOjZC-u3gbtumNR8YBzmqe8cDV8F3Hp6wSWcJ03mJaj3t7Pe/exec';
const FIRST_DAY = '2026-12-01'; // nothing was recorded before this

// fresh: use the copy as is. usable: hand out the copy now and update it in the background. After that, wait for a new one.
const FEEDS = {
  '/status': { query: 'data=status', fresh: 60, usable: 300, ok: d => Array.isArray(d.days) && d.days.length > 0 },
  '/day': { query: 'data=day&day=', fresh: 3600, usable: 86400, ok: d => Array.isArray(d.days) || d.missing || d.live },
  '/boundaries': { query: 'data=boundaries', fresh: 86400, usable: 604800, ok: d => Array.isArray(d.features) && d.features.length > 300 }
};

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(0) });
    if (request.method !== 'GET' && request.method !== 'HEAD') return problem(405, 'Only GET is supported.');
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '') || '/';
    const feed = FEEDS[path];
    if (!feed) return problem(404, 'Try /status. The map is at https://closings.snowdayprojects.com');

    let query = feed.query;
    if (path === '/day') {
      const day = url.searchParams.get('day') || '';
      if (!realDay(day) || day < FIRST_DAY || day > today()) return reply('{"missing":true}', 0, 300);
      query += day;
    }
    const cache = caches.default, key = url.origin + '/_copy/' + encodeURIComponent(query);
    const copy = await read(cache, key);
    if (copy && copy.age < (copy.short ? 60 : feed.fresh)) return reply(copy.text, copy.age);
    if (copy && copy.age < feed.usable) {
      ctx.waitUntil(update(cache, key, query, feed).catch(e => console.log(e.message)));
      return reply(copy.text, copy.age);
    }
    try {
      const text = await update(cache, key, query, feed);
      if (text) return reply(text, 0);
      // Another visitor is already fetching it. Wait for theirs.
      for (let i = 0; i < 16; i++) {
        await new Promise(r => setTimeout(r, 500));
        const theirs = await read(cache, key);
        if (theirs && (!copy || theirs.at > copy.at)) return reply(theirs.text, theirs.age);
      }
    } catch (e) { console.log(e.message); }
    return copy ? reply(copy.text, copy.age) : problem(503, 'The closings could not be loaded.');
  }
};

const busy = {};
/** Gets a new copy from the script. Returns '' if someone else is already doing that. */
async function update(cache, key, query, feed) {
  // Two marks: "busy" stops visitors handled by this same copy of the Worker, the cached one stops the others.
  if (Date.now() - (busy[key] || 0) < 20000) return '';
  busy[key] = Date.now();
  if (await cache.match(key + '/busy')) return '';
  await cache.put(key + '/busy', new Response('1', { headers: { 'Cache-Control': 'max-age=20' } }));
  // If this fails, the marks stay for up to 20 seconds, which gives a struggling script a rest.
  const res = await fetch(SCRIPT_URL + '?' + query, { signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { } // Google sends a web page when something is wrong
  if (!res.ok || !data || !feed.ok(data)) throw new Error('The script did not send ' + query + ' (HTTP ' + res.status + ')');
  await cache.put(key, new Response(text, { headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'max-age=604800', 'X-Saved': String(Date.now()), 'X-Short': data.missing || data.live ? '1' : '' } }));
  await cache.delete(key + '/busy');
  delete busy[key];
  return text;
}

async function read(cache, key) {
  const hit = await cache.match(key);
  if (!hit) return null;
  const at = Number(hit.headers.get('X-Saved'));
  return { text: await hit.text(), at: at, age: Math.max(0, Math.round((Date.now() - at) / 1000)), short: hit.headers.get('X-Short') === '1' };
}

const headers = (age, keep) => ({ 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'X-Copy-Age', 'Cache-Control': 'public, max-age=' + (keep || 30), 'X-Copy-Age': String(age), 'X-Content-Type-Options': 'nosniff' });
const reply = (text, age, keep) => new Response(text, { headers: headers(age, keep) });
const problem = (status, message) => new Response(JSON.stringify({ error: message }), { status: status,
  headers: Object.assign(headers(0), { 'Cache-Control': 'no-store' }) });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
const realDay = d => { const t = Date.parse(d + 'T12:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
