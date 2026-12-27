/* Shared binary asset fetch and gzip decompression helpers with timeout protection. */

const DEFAULT_TIMEOUT_MS = 20000;

export async function gunzipFetch(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error(`Failed to fetch binary asset: ${url} (${res.status})`);
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This portfolio needs a modern browser with DecompressionStream.');
    }
    if (!res.body) throw new Error(`Empty response body for binary asset: ${url}`);
    const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).arrayBuffer();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function unpack16(url, min, max, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const q = new Uint16Array(await gunzipFetch(url, timeoutMs));
  const f = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) {
    const j = i % 3;
    f[i] = min[j] + (q[i] * (max[j] - min[j])) / 65535;
  }
  return f;
}
