// A small client for the parts of the Sprites 2 API that Grin:)ch uses.
export function spritesClient({ token, api = 'https://api.sprites.dev/v1' }) {
  async function call(method, path, body, type = 'application/json') {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'sprites-api-version': '2026-12-01',
        ...(body === undefined ? {} : { 'content-type': type }),
      },
      body: body === undefined || type !== 'application/json' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    const events = (await response.text()).split('\n').filter((line) => line.trim()).map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return { error: line.slice(0, 200) };
      }
    });
    const last = events.at(-1) ?? {};
    // Streaming calls can report a failure after a 200, as an error event.
    if (!response.ok || last.type === 'error') {
      const reason = typeof last.error === 'string' ? last.error : last.message ?? JSON.stringify(last);
      throw Object.assign(new Error(`Sprites ${method} ${path.split('?')[0]}: ${response.status} ${reason}`), { status: response.status });
    }
    return last;
  }
  const at = (name) => `/sprites/${encodeURIComponent(name)}`;

  return {
    create: (name) => call('POST', '/sprites', { name }),
    blockNetwork: (name) => call('POST', `${at(name)}/policy/network`, { rules: [{ domain: '*', action: 'deny' }] }),
    checkpoint: (name, id) => call('POST', `${at(name)}/checkpoint`, { id }),
    fork: (source, checkpoint, name) => call('POST', `${at(source)}/fork`, { id: checkpoint, new_sprite_name: name }),
    networkRules: async (name) => (await call('GET', `${at(name)}/policy/network`)).rules,
    writeFile: (name, path, contents) =>
      call('PUT', `${at(name)}/fs/write?path=${encodeURIComponent(path)}`, contents, 'application/octet-stream'),
    async run(name, argv) {
      const result = await call('POST', `${at(name)}/exec`, { argv, stream: false });
      if (result.exit_status !== 0) throw new Error(`Command failed on ${name}: ${String(result.stderr).slice(0, 300)}`);
      return result.stdout;
    },
    destroy: (name) => call('DELETE', at(name)),
    async exists(name) {
      try {
        await call('GET', at(name));
        return true;
      } catch (error) {
        if (error.status === 404) return false;
        throw error;
      }
    },
  };
}
