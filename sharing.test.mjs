import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

test('guest histories and host controls stay private across sharing and restarts', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'alex-sharing-'));
  const ownerPort = await freePort();
  let guestPort = await freePort();
  while (guestPort === ownerPort) guestPort = await freePort();
  const localOrigin = `http://127.0.0.1:${ownerPort}`;
  const publicOrigin = 'https://practice.example.com';
  for (const name of await readdir(new URL('./', import.meta.url))) {
    if (/\.(mjs|js|html)$/.test(name)) await copyFile(new URL(name, import.meta.url), join(folder, name));
  }
  let child;
  t.after(async () => {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    await rm(folder, { recursive: true, force: true });
  });

  async function http(path, { guest = false, cookie, method = 'GET', body, type, origin, host } = {}) {
    const port = guest ? guestPort : ownerPort;
    const headers = { Host: host ?? (guest ? 'practice.example.com' : `127.0.0.1:${ownerPort}`) };
    if (cookie) headers.Cookie = cookie;
    if (method === 'POST') headers.Origin = origin ?? (guest ? publicOrigin : localOrigin);
    if (type) headers['Content-Type'] = type;
    return new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, method, headers }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject);
      req.end(body);
    });
  }

  async function start() {
    let output = '';
    child = spawn(process.execPath, [join(folder, 'server.mjs')], {
      env: { ...process.env, PORT: String(ownerPort), PUBLIC_PORT: String(guestPort), HOST: '127.0.0.1', GEMINI_API_KEY: 'test-key-never-sent-to-provider', OPENAI_API_KEY: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const owner = await http('/status');
        const guest = await http('/status', { guest: true });
        if (owner.status === 200 && guest.status !== 500) return;
        output = `Owner ${owner.status}, guest ${guest.status}. `;
      } catch (error) { output = error.message; }
      if (child.exitCode !== null) throw new Error('Test server exited.');
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error('Test server did not start. ' + output);
  }

  async function share(origin, rotate = false) {
    const response = await http('/sharing', { method: 'POST', type: 'application/json', body: JSON.stringify({ origin, rotate }) });
    assert.equal(response.status, 200);
    return JSON.parse(response.text);
  }

  async function joinGuest(link) {
    const response = await http(new URL(link).pathname, { guest: true });
    assert.equal(response.status, 303);
    assert.match(response.headers['set-cookie'][0], /HttpOnly; Secure; SameSite=Lax/);
    assert.equal(response.headers.location, '/');
    return response.headers['set-cookie'][0].split(';')[0];
  }

  async function save(options = {}, label = 'owner') {
    const form = new FormData();
    form.set('audio', new Blob(['test recording'], { type: 'audio/webm' }), 'audio.webm');
    form.set('metadata', JSON.stringify({ mode: 'mock', startedAt: new Date().toISOString(), duration: 4, turns: [
      { speaker: 'you', text: 'Private transcript', at: 0 },
      { speaker: 'alex', text: `Private ${label} prompt`, at: 1 },
    ] }));
    const encoded = new Response(form);
    const response = await http('/history', { ...options, method: 'POST', type: encoded.headers.get('content-type'), body: Buffer.from(await encoded.arrayBuffer()) });
    assert.equal(response.status, 201);
    return JSON.parse(response.text);
  }

  await start();
  assert.equal((await http('/', { guest: true })).status, 403);
  assert.equal((await http('/sharing', { method: 'POST', type: 'application/json', body: '{"origin":"http://unsafe.example.com"}' })).status, 400);
  const ownerLog = await save();
  const info = await share(publicOrigin);
  const alice = { guest: true, cookie: await joinGuest(info.link) };
  const bob = { guest: true, cookie: await joinGuest(info.link) };
  assert.notEqual(alice.cookie, bob.cookie);
  const aliceLog = await save(alice, 'alice');
  const bobLog = await save(bob, 'bob');
  const history = await import(pathToFileURL(join(folder, 'history.mjs')).href);
  const aliceScope = alice.cookie.split('=')[1].split('.')[0];
  const bobScope = bob.cookie.split('=')[1].split('.')[0];
  assert.deepEqual(await history.recentPrompts('mock'), [['Private owner prompt']]);
  assert.deepEqual(await history.recentPrompts('mock', undefined, aliceScope), [['Private alice prompt']]);
  assert.deepEqual(await history.recentPrompts('mock', undefined, bobScope), [['Private bob prompt']]);
  await history.saveFeedback(aliceLog.id, { version: 2, notes: 'Private Alice feedback' }, aliceScope);
  assert.equal(JSON.parse((await http(`/history/${aliceLog.id}/feedback`, alice)).text).notes, 'Private Alice feedback');
  for (const [client, ownLog, others] of [[{}, ownerLog, [aliceLog, bobLog]], [alice, aliceLog, [ownerLog, bobLog]], [bob, bobLog, [ownerLog, aliceLog]]]) {
    const logs = JSON.parse((await http('/history', client)).text);
    assert.deepEqual(logs.map(log => log.id), [ownLog.id]);
    assert.equal((await http(`/history/${ownLog.id}`, client)).status, 200);
    assert.equal((await http(`/history/${ownLog.id}/audio`, client)).text, 'test recording');
    for (const other of others) {
      for (const suffix of ['', '/audio', '/feedback']) assert.equal((await http(`/history/${other.id}${suffix}`, client)).status, 404);
      assert.equal((await http(`/history/${other.id}/feedback`, { ...client, method: 'POST' })).status, 404);
      assert.equal((await http(`/call/gemini/mock?continue=${other.id}`, { ...client, method: 'POST' })).status, 404);
    }
  }
  assert.equal(JSON.parse((await http('/status', alice)).text).owner, false);
  assert.ok(!(await http('/status', alice)).text.includes('test-key'));
  for (const path of ['/sharing', '/setup/gemini']) assert.equal((await http(path, { ...alice, method: 'POST' })).status, 403);
  assert.equal((await http('/sharing', alice)).status, 403);
  assert.equal((await http('/history', { ...alice, method: 'POST', origin: 'https://elsewhere.example.com' })).status, 403);
  assert.equal((await http('/history', { guest: true, cookie: alice.cookie + 'tampered' })).status, 403);
  assert.equal((await http('/status', { guest: true, host: `127.0.0.1:${ownerPort}` })).status, 403);
  assert.equal((await http('/history/.sharing.json', alice)).status, 404);
  child.kill();
  await once(child, 'exit');
  await start();
  assert.equal((await http(`/history/${aliceLog.id}`, alice)).status, 200);
  assert.equal(JSON.parse((await http('/sharing')).text).link, info.link);
  const rotated = await share(publicOrigin, true);
  assert.notEqual(rotated.link, info.link);
  assert.equal((await http(new URL(info.link).pathname, { guest: true })).status, 403);
  assert.equal((await http('/history', alice)).status, 403);
  const newGuest = { guest: true, cookie: await joinGuest(rotated.link) };
  assert.deepEqual(JSON.parse((await http('/history', newGuest)).text), []);
  await share('', true);
  assert.equal((await http('/status', newGuest)).status, 403);
  assert.equal((await http(`/history/${ownerLog.id}`)).status, 200);
});
