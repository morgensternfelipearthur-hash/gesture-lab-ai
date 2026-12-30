import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { syntheticHand, type HandPose } from '../src/demo/syntheticHand';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ASPECT = 16 / 9, CX = ASPECT / 2;
async function open(page: Page, prefs: object = {}): Promise<string[]> {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && /shader|THREE|WebGL: INVALID/i.test(m.text())) errs.push(m.text()); });
  await page.addInitScript((p) => { localStorage.setItem('gesture-lab:settings', JSON.stringify({ delegate: 'CPU', pinchOn: 0.33, quality: 'low', tutorialSeen: { genesis: true } })); if (!localStorage.getItem('gesture-lab:genesis')) localStorage.setItem('gesture-lab:genesis', JSON.stringify(p)); }, prefs);
  await start(page); return errs;
}
async function start(page: Page) { await page.goto('/'); await page.getByRole('button', { name: /GENESIS/ }).click(); await page.getByRole('button', { name: 'Ligar câmera' }).click(); await expect(page.locator('.rail')).toBeVisible({ timeout: 60_000 }); await page.evaluate(() => { const l = (window as any).__lab; l.vision.stop(); l.view.aspect = 16 / 9; l.resize(); (window as any).__x = () => l.experience; }); }
/** Entrega poses ao mesmo ponto de entrada usado pela câmera, a 30 Hz. */
async function hands(page: Page, seconds: number, f: (u: number) => HandPose[]) {
  const n = Math.round(seconds * 30), frames = Array.from({ length: n + 1 }, (_, i) => f(i / n).map((p) => { const h = syntheticHand(p, 16 / 9); return { side: h.side, score: 1, lm: [...h.lm] }; }));
  await page.evaluate((fr) => new Promise<void>((ok) => { let i = 0; const t = setInterval(() => { (window as any).__lab.ingest({ t: performance.now(), aspect: 16 / 9, handMs: 0, hands: fr[i].map((h) => ({ ...h, lm: new Float32Array(h.lm) })) }); if (++i >= fr.length) { clearInterval(t); ok(); } }, 33); }), frames);
}
const two = (g: number, pinch: number, y = 0.45, cx = CX): HandPose[] => [{ side: 'left', anchor: 'pinch', x: cx - g, y, pinch, size: 0.22 }, { side: 'right', anchor: 'pinch', x: cx + g, y, pinch, size: 0.22 }];
const one = (x: number, y: number, o: Partial<HandPose> = {}): HandPose[] => [{ side: 'right', anchor: 'pinch', x, y, size: 0.22, ...o }];
const nodes = (page: Page) => page.evaluate(() => (window as any).__x().studio.doc.state.nodes.map((n: any) => ({ id: n.id, name: n.name, kind: n.kind, pos: n.pos, scale: n.scale, quat: n.quat, verts: n.mesh ? n.mesh.pos.length / 3 : 0, material: n.material })));
/** Coordenada de cena → pixel da página. */
const px = (page: Page, x: number, y: number) => page.evaluate(([a, b]) => { const v = (window as any).__lab.view; return [v.ox + (a + v.aspect / 2) * v.unit, v.oy + (0.5 - b) * v.unit]; }, [x, y]);

test('mãos: materializar, mover, encaixar engrenagens e desfazer', async ({ page }) => {
  const errs = await open(page, { tool: 'kinetic', shape: 'gear' });
  await hands(page, 0.4, () => two(0.06, 0)); await hands(page, 0.4, () => two(0.06, 1)); await hands(page, 1.1, (u) => two(0.06 + 0.12 * u, 1)); await hands(page, 0.3, () => two(0.18, 0)); await hands(page, 0.6, () => []);
  let n = await nodes(page); expect(n).toHaveLength(1); expect(n[0].scale[0]).toBeCloseTo(0.36 * 0.95, 1);
  await hands(page, 0.4, () => two(0.06, 0, 0.8, 0.45)); await hands(page, 0.4, () => two(0.06, 1, 0.8, 0.45)); await hands(page, 1.1, (u) => two(0.06 + 0.07 * u, 1, 0.8, 0.45)); await hands(page, 0.3, () => two(0.13, 0, 0.8, 0.45)); await hands(page, 0.6, () => []);
  n = await nodes(page); expect(n).toHaveLength(2); const at = [n[1].pos[0] + CX, 0.5 - n[1].pos[1]];
  // Pinça na segunda engrenagem e aproxima da primeira: prévia, encaixe e conexão automática.
  const goal = [n[0].pos[0] + CX - 0.14 - 0.01, 0.5 - n[0].pos[1] + 0.02]; await hands(page, 0.3, () => one(at[0], at[1], { pinch: 0 })); await hands(page, 0.3, () => one(at[0], at[1], { pinch: 1 }));
  await hands(page, 0.9, (u) => one(at[0] + (goal[0] - 0.13 - at[0]) * u, at[1] + (goal[1] - at[1]) * u, { pinch: 1 })); await page.waitForTimeout(150);
  expect(await page.evaluate(() => (window as any).__x().holds[1]?.xf.snap?.link)).toBe('gear'); await hands(page, 0.3, () => one(goal[0] - 0.13, goal[1], { pinch: 0 })); await hands(page, 0.5, () => []);
  const r = await page.evaluate(() => { const s = (window as any).__x().studio.doc.state; return { l: s.links.map((l: any) => l.type), d: Math.hypot(s.nodes[0].pos[0] - s.nodes[1].pos[0], s.nodes[0].pos[1] - s.nodes[1].pos[1]), k: [s.nodes[0].scale[0], s.nodes[1].scale[0]] }; });
  expect(r.l).toEqual(['gear']); expect(r.k[1]).toBeCloseTo(r.k[0]); expect(r.d).toBeCloseTo(0.8 * r.k[0], 3);
  await page.getByRole('button', { name: 'Desfazer' }).click(); expect(await page.evaluate(() => (window as any).__x().studio.doc.state.links.length)).toBe(0); expect(errs).toEqual([]);
});
test('mãos: duas pinças na mesma peça escalam e giram; perder as mãos não exclui', async ({ page }) => {
  const errs = await open(page); await page.getByRole('button', { name: 'Criar cubo' }).click(); await page.evaluate(() => { const s = (window as any).__x().studio; s.edit('t', () => ({ pos: [0, 0.05, 0] })); });
  await hands(page, 0.3, () => two(0.08, 0)); await hands(page, 0.4, () => two(0.08, 1)); await hands(page, 0.8, (u) => { const a = 0.6 * u, g = 0.08 + 0.08 * u; return [{ side: 'left', anchor: 'pinch', x: CX - g * Math.cos(a), y: 0.45 + g * Math.sin(a), pinch: 1, size: 0.22 }, { side: 'right', anchor: 'pinch', x: CX + g * Math.cos(a), y: 0.45 - g * Math.sin(a), pinch: 1, size: 0.22 }]; }); await page.waitForTimeout(250); await hands(page, 0.8, () => []);
  const [n] = await nodes(page); expect(n.scale[0]).toBeGreaterThan(0.48); expect(2 * Math.asin(Math.abs(n.quat[2]))).toBeGreaterThan(0.4); expect(errs).toEqual([]);
});
test('mãos: apontar parado abre o menu radial e a pinça confirma', async ({ page }) => {
  await open(page); const at = (x: number, y: number, o: Partial<HandPose> = {}): HandPose[] => [{ side: 'right', anchor: 'index', x, y, size: 0.22, point: 1, ...o }], P = [1.0, 0.45];
  await hands(page, 0.4, () => at(P[0], P[1])); await hands(page, 1.1, () => at(P[0], P[1])); expect(await page.evaluate(() => (window as any).__x().menu.open)).toBe(true);
  const m = await page.evaluate(() => { const k = (window as any).__x().menu; return { x: k.x, y: k.y, n: k.items.length, l: k.items.map((i: any) => i.label) }; }), dir = (i: number, n: number) => [m.x + Math.cos((i / n) * Math.PI * 2 - Math.PI / 2) * 0.13, m.y + Math.sin((i / n) * Math.PI * 2 - Math.PI / 2) * 0.13];
  const choose = async (i: number, k: number) => { const [x, y] = dir(i, k); await hands(page, 0.15, () => at(m.x, m.y)); await hands(page, 0.3, (u) => at(m.x + (x - m.x) * u, m.y + (y - m.y) * u)); await hands(page, 0.25, () => at(x, y)); };
  await choose(m.l.indexOf('Ferramentas'), m.n); await hands(page, 0.3, () => { const [x, y] = dir(0, m.n); return at(x, y, { point: 0, pinch: 1, anchor: 'pinch' }); }); await hands(page, 0.3, () => at(...(dir(0, m.n) as [number, number])));
  expect(await page.evaluate(() => (window as any).__x().menu.title)).toBe('Ferramentas'); await choose(2, 4); await hands(page, 1.2, () => at(...(dir(2, 4) as [number, number])));
  expect(await page.evaluate(() => [(window as any).__x().menu.open, (window as any).__x().studio.prefs.tool])).toEqual([false, 'forge']);
});
test('mouse: selecionar, arrastar, combinar sólidos e esculpir de verdade', async ({ page }) => {
  const errs = await open(page, { snap: false }); await page.getByRole('button', { name: 'Criar cubo' }).click(); await page.getByLabel('Próxima peça').selectOption('sphere'); await page.getByRole('button', { name: 'Criar esfera' }).click();
  await page.evaluate(() => { const s = (window as any).__x().studio, [a, b] = s.doc.state.nodes; s.edit('t', () => ({ pos: [-0.3, 0.05, 0] }), [a.id]); s.edit('t', () => ({ pos: [0.2, 0.05, 0] }), [b.id]); s.selectOnly([]); });
  const a = await px(page, 0.2, 0.05), b = await px(page, -0.18, 0.12); await page.waitForTimeout(200); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 }); await page.mouse.move(b[0], b[1], { steps: 5 }); await page.waitForTimeout(400); await page.mouse.up();
  const moved = (await nodes(page))[1].pos; expect(moved[0]).toBeCloseTo(-0.18, 1); await page.keyboard.press('Control+a'); await page.getByRole('button', { name: 'Subtrair' }).click(); await expect.poll(async () => (await nodes(page)).map((n: any) => n.name), { timeout: 15_000 }).toEqual(['Diferença']);
  await page.getByRole('button', { name: 'Esculpir' }).click(); await page.getByRole('button', { name: 'Inflar' }).click(); const id = (await nodes(page))[0], c = await px(page, id.pos[0] - 0.03, id.pos[1] - 0.04); await page.mouse.move(c[0], c[1]); await page.mouse.down(); for (let i = 0; i < 12; i++) { await page.mouse.move(c[0] + i, c[1]); await page.waitForTimeout(60); } await page.mouse.up();
  const after = (await nodes(page))[0]; expect(after.verts).toBeGreaterThan(2000); expect(after.verts).not.toBe(id.verts); await page.keyboard.press('Control+z'); expect((await nodes(page))[0].verts).toBe(id.verts); expect(errs).toEqual([]);
});
test('partículas reagem às mãos e viram um sólido editável', async ({ page }) => {
  const errs = await open(page, { tool: 'forge', formation: 'sphere' }); await page.getByRole('button', { name: 'Criar formação' }).click(); await page.waitForTimeout(2500);
  const radius = () => page.evaluate(() => { const f = [...(window as any).__x().fields.values()][0], a = f.read(); let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.hypot(a[i], a[i + 1], a[i + 2]); return s / (a.length / 4); });
  const free = await radius(); expect(free).toBeGreaterThan(0.25); const palm = (curl: number): HandPose[] => [{ side: 'left', x: 0.5, y: 0.5, curl, size: 0.22 }, { side: 'right', x: 1.28, y: 0.5, curl, size: 0.22 }]; await hands(page, 2.2, () => palm(1)); const closed = await radius(); await hands(page, 2.2, () => palm(0)); const opened = await radius(); expect(closed).toBeLessThan(free * 0.65); expect(opened).toBeGreaterThan(closed * 1.6); await hands(page, 0.6, () => []); await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Solidificar' }).click(); await expect.poll(async () => (await nodes(page)).map((n: any) => [n.kind, n.verts > 300]), { timeout: 15_000 }).toEqual([['part', true]]); expect(errs).toEqual([]);
});
test('mecanismo: montar, ligar, pausar, avançar, parar e voltar ao estado construído', async ({ page }) => {
  const errs = await open(page, { tool: 'kinetic' }); await page.getByRole('button', { name: 'Pistão e manivela' }).click(); const before = JSON.stringify(await nodes(page)); await page.getByRole('button', { name: 'Ligar mecanismo' }).click(); await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 20_000 });
  const pose = () => page.evaluate(() => { const x = (window as any).__x(), p = x.studio.doc.state.nodes.find((n: any) => n.shape === 'piston'); return x.sim.poses.get(p.id).pos[0]; }), xs: number[] = []; for (let i = 0; i < 14; i++) { xs.push(await pose()); await page.waitForTimeout(110); } expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.05);
  await page.getByRole('button', { name: 'Pausar' }).click(); const p = await pose(); await page.waitForTimeout(300); expect(await pose()).toBe(p); await page.getByRole('button', { name: 'Avançar um passo' }).click(); expect(await pose()).not.toBe(p); await page.getByRole('button', { name: 'Parar e editar' }).click(); expect(JSON.stringify(await nodes(page))).toBe(before); expect(errs).toEqual([]);
});
test('projeto sobrevive ao recarregar e exporta em todos os formatos', async ({ page }) => {
  await open(page); await page.getByRole('button', { name: 'Criar cubo' }).click(); await page.getByLabel('Material').selectOption('carbon'); await page.getByRole('button', { name: 'Projetos e exportar' }).click(); await page.getByLabel('Nome do projeto').fill('Peça nº 1'); await page.getByLabel('Nome do projeto').press('Enter');
  for (const f of ['GLB', 'GLTF', 'OBJ', 'STL', 'JSON', 'PNG']) { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: f, exact: true }).click()]), b = readFileSync((await d.path())!); expect(b.length, f).toBeGreaterThan(200); if (f === 'GLB') expect(b.toString('latin1', 0, 4)).toBe('glTF'); if (f === 'PNG') expect(b.toString('latin1', 1, 4)).toBe('PNG'); if (f === 'OBJ') expect(b.toString().match(/^f /gm)).toHaveLength(12); if (f === 'STL') expect(b.readUInt32LE(80)).toBe(12); if (f === 'JSON') expect(JSON.parse(b.toString()).name).toBe('Peça nº 1'); }
  await expect.poll(() => page.evaluate(() => (window as any).__x().studio.saved), { timeout: 8000 }).toBe('saved'); await start(page); await expect(page.locator('.proj')).toHaveText('Peça nº 1'); expect((await nodes(page)).map((n: any) => n.material)).toEqual(['carbon']);
});
test('materiais e formações compilam e desenham sem erro', async ({ page }) => {
  const errs = await open(page); for (const m of ['liquid', 'crystal', 'glass', 'clay', 'carbon', 'plasma', 'hologram', 'emissive', 'brushed']) await page.evaluate((id) => { const s = (window as any).__x().studio; s.addShape('sphere'); s.setMaterial(id); }, m);
  await page.waitForTimeout(2500); await page.screenshot({ path: 'test-results/materiais.png' }); await page.evaluate(() => (window as any).__x().clear()); for (const f of ['cloud', 'vortex', 'nebula', 'magnetic', 'lattice', 'wave', 'procedural']) { await page.evaluate((id) => { const x = (window as any).__x(); x.clear(); x.studio.addField(id); }, f); await page.waitForTimeout(500); } expect(errs).toEqual([]);
});
test('demonstração percorre as quatro ferramentas sem vazar memória de vídeo', async ({ page }) => {
  test.setTimeout(150_000); const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message)); await page.goto('/'); await page.getByRole('button', { name: /GENESIS/ }).click(); await page.getByRole('button', { name: 'Ver demonstração' }).click(); const g = () => page.evaluate(() => (window as any).__lab.experience.stats.geometries), run = (i: number) => page.evaluate((k) => (window as any).__lab.experience.demo(k), i);
  await page.waitForTimeout(800); for (let i = 0; i < 4; i++) { await run(i); await page.waitForTimeout(1500); } await run(0); await page.waitForTimeout(900); const base = await g(); for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { await run(i); await page.waitForTimeout(700); } await run(0); await page.waitForTimeout(900); expect(await g()).toBeLessThanOrEqual(base + 2); expect(errs).toEqual([]);
});
