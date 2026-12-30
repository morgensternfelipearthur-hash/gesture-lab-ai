/**
 * Só permite requisições para a própria origem.
 * O MediaPipe Tasks envia métricas de uso ao Google por padrão; a política de segurança da página
 * não alcança o worker, então o bloqueio é feito aqui, antes de a biblioteca ser carregada.
 */
const own = (u: string | URL | Request): boolean => {
  const url = new URL(u instanceof Request ? u.url : String(u), self.location.href);
  return url.protocol === 'data:' || url.protocol === 'blob:' || url.origin === self.location.origin;
};
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => (own(input) ? realFetch(input, init) : Promise.resolve(new Response(null, { status: 204 })));
if (typeof XMLHttpRequest !== 'undefined') {
  const open = XMLHttpRequest.prototype.open as (...a: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (!own(url)) throw new DOMException('Requisição externa bloqueada', 'SecurityError');
    open.call(this, method, url, ...(rest.length ? rest : [true]));
  } as typeof XMLHttpRequest.prototype.open;
}
if (typeof navigator.sendBeacon === 'function') { const beacon = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => own(u) && beacon(u, d); }
export {};
