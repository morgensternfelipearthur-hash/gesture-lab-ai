// Copia o runtime WebAssembly do MediaPipe para public/, para que o app não dependa de CDN.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
const from = 'node_modules/@mediapipe/tasks-vision/wasm';
mkdirSync('public/wasm', { recursive: true });
if (existsSync(from)) {
  // Versão em módulo para o worker; versão clássica para a reserva na thread principal. O navegador baixa só uma.
  for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(`${from}/${f}`, `public/wasm/${f}`);
  console.log('Runtime do MediaPipe copiado para public/wasm');
}
