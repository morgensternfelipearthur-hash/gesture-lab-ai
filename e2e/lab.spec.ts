import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const errors = (page: Page) => { const list: string[] = []; page.on('pageerror', (e) => list.push(e.message)); return list; };
const count = async (page: Page) => { await page.evaluate(() => { const w = window as any; w.__n = {}; w.__lab.bus.onAny((t: string) => (w.__n[t] = (w.__n[t] || 0) + 1)); }); return (k: string) => page.evaluate((x) => (window as any).__n[x] || 0, k); };

test('demonstração: gestos criam cordas, tocam notas e produzem áudio real', async ({ page }) => {
  const errs = errors(page); await page.goto('/');
  await page.getByRole('button', { name: 'Ver demonstração' }).click(); const n = await count(page);
  await expect(page.getByText('A câmera está desligada')).toBeVisible();
  await expect.poll(() => n('string:created'), { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
  await expect.poll(() => n('string:plucked'), { timeout: 20_000 }).toBeGreaterThan(3);
  await expect.poll(() => page.evaluate(() => (window as any).__lab.audio.peak()), { timeout: 8000, intervals: [50] }).toBeGreaterThan(0.02);
  expect(errs).toEqual([]);
});
test('demonstração: objetos são criados, escalados e movidos por gestos', async ({ page }) => {
  const errs = errors(page); await page.goto('/');
  await page.getByRole('button', { name: /Holographic/ }).click(); await page.getByRole('button', { name: 'Ver demonstração' }).click(); const n = await count(page);
  await expect.poll(() => n('object:created'), { timeout: 20_000 }).toBeGreaterThan(0);
  const pose = () => page.evaluate(() => { const o = [...(window as any).__lab.experience.objects.values()][0]; return { s: o.scale, q: [...o.body.quat], p: [...o.body.pos] }; });
  // Acompanha a manipulação inteira: comparar só dois instantes pode cair em poses parecidas do vaivém.
  const first = await pose(), sizes = [first.s]; let turned = 1;
  for (let i = 0; i < 20; i++) { await page.waitForTimeout(150); const p = await pose(); sizes.push(p.s); turned = Math.min(turned, Math.abs(first.q.reduce((s: number, v: number, k: number) => s + v * p.q[k], 0))); }
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.1); expect(turned).toBeLessThan(0.995);
  await expect.poll(() => n('object:grabbed'), { timeout: 20_000 }).toBeGreaterThan(0); expect(errs).toEqual([]);
});
test('demonstração: visão anatômica abre janela por pinça e arraste', async ({ page }) => {
  const errs = errors(page); await page.goto('/');
  await page.getByRole('button', { name: /Biometric/ }).click(); await page.getByRole('button', { name: 'Ver demonstração' }).click(); const n = await count(page);
  await expect.poll(() => n('window:created'), { timeout: 25_000 }).toBeGreaterThan(0); expect(errs).toEqual([]);
});
test('câmera: modelos carregam, inferência roda e nada sai para a rede', async ({ page }) => {
  const external: string[] = [], errs = errors(page);
  page.on('request', (r) => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) external.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('gesture-lab:settings', JSON.stringify({ delegate: 'CPU' })));
  await page.goto('/'); await page.getByRole('button', { name: /Biometric/ }).click(); await page.getByRole('button', { name: 'Ligar câmera' }).click();
  await expect(page.locator('.telemetry')).toBeVisible({ timeout: 60_000 });
  const snap = () => page.evaluate(() => ({ ...(window as any).__lab.perf.snapshot(), where: (window as any).__lab.vision.status }));
  await expect.poll(async () => (await snap()).handMs, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await snap()).faceMs, { timeout: 30_000 }).toBeGreaterThan(0);
  expect((await snap()).where).toEqual({ where: 'worker', delegate: 'CPU' });
  await page.waitForTimeout(3000); expect(external).toEqual([]); expect(errs).toEqual([]);
  await page.getByRole('button', { name: 'Pular' }).click(); await page.getByRole('button', { name: 'Encerrar câmera e som' }).click();
  await expect(page.getByRole('heading', { name: 'Gesture Lab AI' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__lab.camera.running)).toBe(false);
});
test('permissão negada mostra como resolver', async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); });
  await page.goto('/'); await page.getByRole('button', { name: 'Ligar câmera' }).click();
  await expect(page.getByText('A câmera está bloqueada para esta página')).toBeVisible(); await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
});
test('câmera desconectada preserva a cena e avisa', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gesture-lab:settings', JSON.stringify({ delegate: 'CPU', pinchOn: 0.33 })));
  await page.goto('/'); await page.getByRole('button', { name: 'Ligar câmera' }).click(); await expect(page.locator('.telemetry')).toBeVisible({ timeout: 60_000 });
  const n = await page.evaluate(() => { const l = (window as any).__lab; l.experience.add({ x: 0.4, y: 0.5 }, { x: 1.2, y: 0.5 }); l.camera.stream.getVideoTracks()[0].dispatchEvent(new Event('ended')); return l.experience.strings.length; });
  await expect(page.getByText('A câmera foi desconectada')).toBeVisible(); expect(await page.evaluate(() => (window as any).__lab.experience.strings.length)).toBe(n);
});
test('cordas são salvas e voltam ao reabrir', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('gesture-lab:settings', JSON.stringify({ delegate: 'CPU', pinchOn: 0.33 })); if (!localStorage.getItem('gesture-lab:strings')) localStorage.setItem('gesture-lab:strings', JSON.stringify([{ a: { x: 0.4, y: 0.4 }, b: { x: 1.3, y: 0.4 }, pinned: 9, hue: 318, width: 2 }])); });
  await page.goto('/'); await page.getByRole('button', { name: 'Ligar câmera' }).click(); await expect(page.getByText('1 corda.')).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => { const s = (window as any).__lab.experience.strings[0]; return [s.pinned, s.hue, s.width]; })).toEqual([9, 318, 2]);
});
test('modo cinema oculta controles; atalhos e configurações funcionam', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Ver demonstração' }).click(); await expect(page.locator('.dock')).toBeVisible();
  await page.keyboard.press('c'); await expect(page.locator('.dock,.top,.telemetry')).toHaveCount(0); await page.keyboard.press('Escape'); await expect(page.locator('.top')).toBeVisible();
  await page.keyboard.press('s'); await page.getByLabel('Escala').selectOption('chromatic'); expect(await page.evaluate(() => (window as any).__lab.experience.noteNames().slice(0, 3))).toEqual(['C4', 'C♯4', 'D4']);
});
test('sem WebGL 2 o módulo 3D avisa e o resto continua', async ({ page }) => {
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext as any; (HTMLCanvasElement.prototype as any).getContext = function (t: string, ...a: any[]) { return t.startsWith('webgl') ? null : g.call(this, t, ...a); }; });
  await page.goto('/'); await page.getByRole('button', { name: /Holographic/ }).click(); await expect(page.getByText('sem aceleração gráfica')).toBeVisible();
  await page.getByRole('button', { name: /Air Strings/ }).click(); await expect.poll(() => page.evaluate(() => (window as any).__lab.experience?.id)).toBe('air-strings');
});
