/**
 * Fornece os modelos ao MediaPipe.
 * Normal: arquivos .task oficiais no formato. Com VITE_MODELS=json: pesos .tflite em base64 dentro de JSON,
 * para hospedagens que não servem .task; o pacote é montado aqui, em memória.
 */
export async function loadModel(base: string, name: string): Promise<Uint8Array> {
  const json = import.meta.env.VITE_MODELS === 'json', r = await fetch(`${base}models/${name}.${json ? 'json' : 'task'}`);
  if (!r.ok) throw new Error(`Modelo ${name}: HTTP ${r.status}`);
  if (!json) return new Uint8Array(await r.arrayBuffer());
  const files = (await r.json()) as { name: string; data: string }[];
  return bundle(files.map((f) => ({ name: f.name, data: decode(f.data) })));
}
function decode(b64: string): Uint8Array { const s = atob(b64), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }

const TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(d: Uint8Array): number { let c = ~0; for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

/** Zip sem compressão, dados alinhados em 16 bytes: o formato de um .task. */
export function bundle(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = []; let at = 0;
  const push = (l: Uint8Array[], b: Uint8Array) => { l.push(b); return b.length; };
  for (const f of files) {
    const n = enc.encode(f.name), pad = (16 - ((at + 34 + n.length) % 16)) % 16, crc = crc32(f.data), start = at;
    const fields = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 33, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, f.data.length, true); v.setUint32(o + 18, f.data.length, true); v.setUint16(o + 22, n.length, true); };
    const h = new Uint8Array(34 + n.length + pad), v = new DataView(h.buffer); v.setUint32(0, 0x04034b50, true); fields(v, 4); v.setUint16(28, 4 + pad, true); h.set(n, 30); v.setUint16(30 + n.length, 0xd935, true); v.setUint16(32 + n.length, pad, true);
    const c = new Uint8Array(46 + n.length), w = new DataView(c.buffer); w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); fields(w, 6); w.setUint32(42, start, true); c.set(n, 46);
    at += push(parts, h) + push(parts, f.data); push(central, c);
  }
  const size = central.reduce((s, c) => s + c.length, 0), e = new Uint8Array(22), v = new DataView(e.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22); let o = 0; for (const p of [...parts, ...central, e]) { out.set(p, o); o += p.length; } return out;
}
