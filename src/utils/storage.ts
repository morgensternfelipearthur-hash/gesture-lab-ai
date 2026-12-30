/** localStorage pode faltar ou lançar erro (modo privado, página incorporada): a aplicação segue sem ele. */
export function readJson<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export function writeJson(key: string, value: unknown): void { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem persistência */ } }
