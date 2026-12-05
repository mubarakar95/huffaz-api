// Boots the BUILT API and worker as two processes and follows one lesson from
// the request to the parent's webhook. Test runners transform imports, so only
// this proves that what ships actually starts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const port = 3300;
const base = `http://127.0.0.1:${port}`;
let delivered;
const hook = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    delivered = JSON.parse(body);
    res.writeHead(200).end();
  });
});
await new Promise((resolve) => hook.listen(0, '127.0.0.1', resolve));

const env = { ...process.env, PORT: String(port), NOTIFY_WEBHOOK_URL: `http://127.0.0.1:${hook.address().port}` };
const processes = ['dist/main.js', 'dist/worker.js'].map((file) => spawn('node', [file], { env, stdio: 'inherit' }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, check) {
  for (let i = 0; i < 150; i++) {
    if (processes.some((p) => p.exitCode !== null)) throw new Error('A process stopped');
    if (await check().catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${what}`);
}
async function post(path, body, token) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

try {
  await until('the API', async () => (await fetch(`${base}/health`)).ok);
  const run = Date.now();
  const password = 'test-only-password';
  const { token } = await post('/auth/register', { institutionName: 'Smoke', name: 'Admin', email: `s-${run}@example.com`, password });
  const parent = await post('/users', { name: 'Parent', email: `p-${run}@example.com`, password, role: 'parent' }, token);
  const student = await post('/students', { name: 'Sample Student', parentId: parent.id }, token);
  await post(`/students/${student.id}/logs`, { track: 'sabaq', pages: 1 }, token);
  await until('the notification', async () => delivered?.userId === parent.id);
  console.log('Smoke test passed:', delivered.message);
} finally {
  processes.forEach((p) => p.kill('SIGTERM'));
  hook.close();
}
