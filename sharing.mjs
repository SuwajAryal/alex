import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

const file = new URL('./history/.sharing.json', import.meta.url);
let settings;
try {
  settings = JSON.parse(await readFile(file, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  settings = { secret: randomBytes(32).toString('hex'), invite: randomBytes(24).toString('hex'), origin: '' };
}

function signature(value) {
  return createHmac('sha256', settings.secret).update(value).digest('hex');
}

function equal(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function sharingInfo() {
  return { origin: settings.origin, link: settings.origin ? `${settings.origin}/join/${settings.invite}` : '' };
}

export async function configureSharing(origin, rotate = false) {
  if (origin) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('Enter an HTTPS address, such as https://alex.example.com.');
    }
    origin = url.origin;
  }
  const next = { ...settings, origin, ...(rotate ? { invite: randomBytes(24).toString('hex'), secret: randomBytes(32).toString('hex') } : {}) };
  await mkdir(new URL('./history/', import.meta.url), { recursive: true });
  const pending = new URL('./history/.sharing-' + randomUUID(), import.meta.url);
  await writeFile(pending, JSON.stringify(next), { mode: 0o600 });
  await rename(pending, file);
  settings = next;
  return sharingInfo();
}

export function identifyVisitor(req, res, port) {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const owner = local && req.socket.localPort === port && req.headers.host === `127.0.0.1:${port}`;
  if (owner) return { owner: true, origin: `http://127.0.0.1:${port}`, scope: '' };
  if (!settings.origin || req.headers.host !== new URL(settings.origin).host) return null;
  const cookies = req.headers.cookie?.split(';').map(value => value.trim()) ?? [];
  const cookie = cookies.find(value => value.startsWith('alex_guest='))?.slice(11) ?? '';
  const [id, invite, mac] = cookie.split('.');
  const valid = /^[a-f0-9-]{36}$/.test(id ?? '') && invite === settings.invite && equal(mac ?? '', signature(`${id}.${invite}`));
  if (req.method === 'GET' && req.url === `/join/${settings.invite}`) {
    const visitor = valid ? id : randomUUID();
    const value = `${visitor}.${settings.invite}`;
    res.writeHead(303, {
      Location: '/', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Set-Cookie': `alex_guest=${value}.${signature(value)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=31536000`,
    });
    res.end();
    return { redirected: true };
  }
  return valid ? { owner: false, origin: settings.origin, scope: id } : null;
}
