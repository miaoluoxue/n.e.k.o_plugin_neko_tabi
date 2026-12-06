// Command registry: UI, host bridge and future builders share one entry point.
export function createCommands(G) {
  const map = new Map();
  return {
    register(name, handler, meta = {}) {
      if (typeof handler !== 'function') throw new Error(`command ${name} needs a handler`);
      map.set(name, { handler, owner: meta.owner || '', description: meta.description || '' });
      return () => map.delete(name);
    },

    unregister(name) {
      return map.delete(name);
    },

    has(name) {
      return map.has(name);
    },

    list() {
      return [...map.entries()].map(([name, entry]) => ({ name, owner: entry.owner, description: entry.description }));
    },

    async run(name, payload = {}) {
      const entry = map.get(name);
      if (!entry) return { ok: false, reason: `unknown command: ${name}` };
      try {
        const result = await entry.handler(payload, G);
        if (result && typeof result === 'object' && 'ok' in result) return result;
        if (result === false) return { ok: false };
        if (result === undefined || result === null || result === true) return { ok: true };
        return { ok: true, data: result };
      } catch (err) {
        G.reportError?.(`command:${name}`, err);
        return { ok: false, reason: 'error', error: String(err?.message || err) };
      }
    },
  };
}
