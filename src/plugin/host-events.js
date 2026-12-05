// Host event bridge with a small retry queue; game state stays local when not hosted.
let csrfPromise = null;
const queue = [];
const MAX_ATTEMPTS = 3;
const MAX_QUEUE = 20;
const RETRY_MS = 1200;
let flushing = false;

function inHost() {
  if (typeof window === 'undefined' || typeof location === 'undefined') return false;
  if (location.protocol === 'file:') return false;
  return location.pathname.includes('/plugin/neko_tabi/ui');
}

async function csrfHeaders() {
  if (!inHost()) return {};
  csrfPromise ??= fetch('/security/csrf-token', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .then((data) => (data?.csrf_token ? { 'X-CSRF-Token': String(data.csrf_token) } : {}))
    .catch(() => {
      csrfPromise = null;
      return {};
    });
  return csrfPromise;
}

async function post(payload) {
  const headers = await csrfHeaders();
  const res = await fetch('/runs', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
    keepalive: true,
  });
  if (res.status === 403) csrfPromise = null;
  return res.ok;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function flush() {
  if (flushing || !inHost()) return;
  flushing = true;
  while (queue.length && inHost()) {
    const job = queue[0];
    job.attempts += 1;
    let ok = false;
    try {
      ok = await post(job.payload);
    } catch {
      ok = false;
    }
    if (ok || job.attempts >= MAX_ATTEMPTS) {
      queue.shift();
      continue;
    }
    await wait(RETRY_MS * job.attempts);
  }
  flushing = false;
}

export function reportHostEvent(kind, text = '', tags = []) {
  if (!inHost() || !kind) return;
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push({
    attempts: 0,
    payload: {
      plugin_id: 'neko_tabi',
      entry_id: 'neko_tabi_event',
      args: { kind, text, tags },
    },
  });
  flush();
}
