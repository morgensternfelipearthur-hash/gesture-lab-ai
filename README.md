# Gesture Lab AI

Laboratório de interação por gestos que roda no navegador com uma webcam comum. Todo o processamento é local.

| Experiência | O que faz |
| --- | --- |
| **Air Strings** | Cordas criadas no ar com duas pinças e tocadas com os dedos. Som por síntese Karplus‑Strong, sem amostras. |
| **Holographic Objects** | Objetos 3D de luz criados, girados, escalados, arremessados e combinados com as mãos. |
| **GENESIS** | Oficina 3D: construir peças, esculpir a malha, formar partículas e montar mecanismos que funcionam, na mesma cena. |

## Rodar no computador

Requisitos: Node.js 20.19 ou mais novo e uma webcam.

```bash
npm install
npm run dev        # abra o endereço http://localhost que aparecer
```

Build de produção:

```bash
npm run build
npm run preview    # http://localhost:4173
```

Abrir `dist/index.html` com dois cliques **não funciona**: o navegador só libera a câmera em `https://` ou `http://localhost`.

Use Chrome ou Edge atualizado no computador. Firefox e Safari têm caminhos de reserva no código, mas não foram testados.

## Gestos

| Gesto | Air Strings | Holographic Objects |
| --- | --- | --- |
| Pinça com as duas mãos | Cria uma corda entre elas | Cria um objeto; distância = tamanho, inclinação = rotação |
| Pinça com uma mão | Move a corda ou estica pela ponta | Move e gira o objeto |
| Fechar a mão | | Agarra o objeto |
| Passar o dedo esticado | Toca a corda | |
| Deslizar a palma aberta | | Troca a próxima forma |
| Um objeto em cada mão, sobrepostos | | Combina os dois |
| Soltar na faixa vermelha embaixo | Exclui | Exclui |

### GENESIS

| Ferramenta | Com as mãos | O que faz |
| --- | --- | --- |
| Construir | Pinça dupla no vazio cria; pinça move; pinça dupla na peça escala e gira | Biblioteca de peças, encaixe com prévia, espelho, séries, grupos, união, subtração e interseção |
| Esculpir | Uma mão pinça a superfície, a outra segura e gira a peça | Nove pincéis que deformam a malha de verdade, com raio, força e simetria |
| Partículas | Fechar as mãos concentra, abrir expande | Dez formações; "Solidificar" transforma a nuvem em peça editável |
| Mecanismos | Aproximar engrenagens encaixa e conecta | Relação por número de dentes, motores, limites, molas, pistão; ligar, pausar, avançar um passo e reiniciar |

Apontar com o dedo parado por cerca de um segundo abre o menu radial. Apontar escolhe, pinçar confirma. Mouse e teclado fazem tudo também: arrastar a peça, `Ctrl+Z`/`Ctrl+Y`, `Ctrl+D` duplica, `Ctrl+G` agrupa, `Ctrl+A` seleciona tudo, `Delete` exclui, `Espaço` liga ou pausa o mecanismo.

Projetos ficam salvos no navegador (IndexedDB), com salvamento automático. Exporta GLB, GLTF, OBJ, STL, JSON e PNG; importa GLB, GLTF, OBJ, STL e JSON.

Teclas gerais: `1` `2` `3` trocam de experiência, `C` modo cinema, `F` tela cheia, `S` configurações, `Esc` volta.

## Testes

```bash
npm test                     # lógica, física e áudio (Vitest)
npm run build
npx playwright install chromium
npm run test:e2e             # navegador, com câmera simulada
```

Com um Chrome já instalado: `CHROME_PATH=/caminho/do/chrome npm run test:e2e`.
Para usar um vídeo seu como webcam: `FAKE_CAMERA=/caminho/maos.mjpeg` (gere com `ffmpeg -i video.mp4 -an -c:v mjpeg -q:v 3 maos.mjpeg`).

## Publicar

É um site estático. Comando de build `npm run build`, pasta de saída `dist`.

- **Cloudflare Pages**: conecte o repositório ou rode `npx wrangler pages deploy dist`. O arquivo `_headers` já vai no build. Os arquivos ficam abaixo do limite de 25 MB por arquivo.
- **Vercel**: importe o repositório ou rode `npx vercel --prod`. Os cabeçalhos estão em `vercel.json`.
- **Netlify**: importe o repositório ou arraste a pasta `dist` para o painel. Configuração em `netlify.toml`.

As três oferecem HTTPS, que a câmera exige.

## Privacidade

- A imagem da câmera nunca sai do navegador, não é gravada e não há reconhecimento de identidade.
- O MediaPipe Tasks envia métricas de uso ao Google por padrão. Aqui isso é bloqueado em `src/utils/networkGuard.ts` e pela Content‑Security‑Policy.
- Ficam salvos só cordas, projetos e preferências, no próprio navegador. Limpar os dados do site apaga tudo: exporte em JSON o que importar.

## Mais

- [Arquitetura e decisões técnicas](docs/ARQUITETURA.md)
- [Limitações](docs/LIMITACOES.md)
- [Relatório de testes](docs/TESTES.md)

Modelos e constantes do MediaPipe: Google, licença Apache‑2.0. Fonte Saira: licença OFL.
