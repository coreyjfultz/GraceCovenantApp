/**
 * Just enough of the S3 API to put the live stream on Cloudflare R2 (docs/LIVE_STREAMING.md):
 * put, delete and list objects, signed with AWS Signature Version 4. No packages.
 */
import { createHash, createHmac } from 'node:crypto';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
// RFC 3986, as S3 expects in paths and query strings.
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * The Authorization and other headers for one request.
 * `now` is only given by the tests, to compare with other signers.
 */
export function signRequest({ method, url, headers = {}, body = '', accessKeyId, secretAccessKey, region = 'auto', service = 's3', now = new Date() }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const all = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host: u.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(all).sort();
  const canonicalHeaders = names.map((n) => `${n}:${all[n]}\n`).join('');
  const signedHeaders = names.join(';');
  const path = u.pathname.split('/').map((p) => enc(decodeURIComponent(p))).join('/');
  const query = [...u.searchParams].map(([k, v]) => [enc(k), enc(v)]).sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
  const canonical = [method, path, query, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), service), 'aws4_request');
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  return {
    ...Object.fromEntries(Object.entries(all).filter(([n]) => n !== 'host')),
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

/** A bucket: `endpoint` is https://<account id>.r2.cloudflarestorage.com for R2. */
export function bucket({ endpoint, bucket: name, accessKeyId, secretAccessKey, region = 'auto' }) {
  const base = `${endpoint.replace(/\/+$/, '')}/${name}`;
  const objectUrl = (key) => `${base}/${key.split('/').map(enc).join('/')}`;
  async function send(method, url, body = '', headers = {}) {
    const signed = signRequest({ method, url, headers, body, accessKeyId, secretAccessKey, region });
    const res = await fetch(url, { method, headers: signed, body: method === 'PUT' ? body : undefined, signal: AbortSignal.timeout(15000) });
    if (!res.ok && !(method === 'DELETE' && res.status === 404)) {
      const text = (await res.text()).replace(/\s+/g, ' ').slice(0, 200);
      throw new Error(`${method} ${new URL(url).pathname}: ${res.status} ${text}`);
    }
    return res;
  }
  return {
    put: (key, body, contentType, cacheControl) =>
      send('PUT', objectUrl(key), body, { 'content-type': contentType, ...(cacheControl ? { 'cache-control': cacheControl } : {}) }),
    del: (key) => send('DELETE', objectUrl(key)),
    /** Every key under a prefix (up to 1000 at a time; called again while there are more). */
    async list(prefix) {
      const keys = [];
      let token = '';
      for (;;) {
        const q = new URLSearchParams({ 'list-type': '2', prefix });
        if (token) q.set('continuation-token', token);
        const xml = await (await send('GET', `${base}?${q}`)).text();
        for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(m[1].replace(/&amp;/g, '&'));
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]*)</) || [])[1] || '' : '';
        if (!token) return keys;
      }
    },
  };
}
