# Arquitetura

```
webcam ─ CameraSource ─ VisionEngine ──(ImageBitmap)──► vision.worker (MediaPipe)
                              ▲                               │ 21 pontos por mão, 478 do rosto
                              └────────────◄──────────────────┘
        HandTracker ─► GestureEngine ─► EventBus ─► experiência ativa ─► Canvas 2D / WebGL
        (identidade,    (estados e        │                 │
         One Euro)       histerese)       └► interface      └► AudioEngine ─► AudioWorklet
```

| Pasta | Responsabilidade |
| --- | --- |
| `core/vision` | Captura, inferência em worker, topologia do rosto |
| `core/tracking` | Espelhamento, identidade das mãos, filtro, perda temporária |
| `core/gestures` | Medidas da mão e máquinas de estado |
| `core/events` | Barramento tipado; é o contrato entre motor, experiências e interface |
| `core/calibration`, `core/performance` | Luz, distância, limiares pessoais, métricas e qualidade adaptativa |
| `audio` | Síntese, worklet, instrumentos, escalas, efeitos |
| `graphics` | Renderizador 3D, shaders, partículas, física |
| `experiences` | Os três módulos, todos com a interface `Experience` |
| `runtime/LabRuntime.ts` | Ciclo de vida e laço de quadros, fora do React |
| `demo` | Mãos e rosto sintéticos, para a demonstração e os testes |
| `stores`, `components`, `hooks` | Interface em React; recebe um resumo cinco vezes por segundo |

Para criar uma experiência nova: implemente `Experience`, registre em `LabRuntime.setExperience` e em `components/content.ts`.

## Decisões

**Um quadro em voo.** A inferência roda no próprio ritmo. Se a máquina é lenta, quadros são pulados, nunca enfileirados. O desenho continua na taxa da tela. Sem mãos em cena, a análise cai para cerca de 15 Hz.

**Mãos na placa de vídeo, rosto no processador.** Se a placa falhar no primeiro quadro, as mãos passam para o processador. O rosto fica no processador por ser leve e porque o grafo adaptado não foi validado em placas reais.

**Modelos.** Os `.task` são montados por `scripts/models/build_models.py` a partir do pacote oficial `mediapipe` 0.10.21 (PyPI). Os pesos não mudam. O modelo de rosto desse pacote tem seis saídas e a biblioteca atual espera uma; duas operações (concatenar e reordenar) fazem a adaptação pelo mapa oficial do Google. É possível trocar por `hand_landmarker.task` e `face_landmarker.task` baixados da página de modelos do MediaPipe: basta substituir os arquivos em `public/models`.

**Filtro One Euro.** Corta tremor com a mão parada e abre em movimento rápido. A velocidade é a do ponto inteiro, não por eixo.

**Dedo dobrado** é medido por distância ponta–punho sobre base–punho. A primeira versão media a flexão interna do dedo e falhava em punhos reais: nos vídeos de referência, punhos ficaram até ~1,1 e dedos esticados a partir de ~1,5.

**Cruzamento contínuo.** Intersecta o segmento percorrido pelo dedo entre duas medições com a corda. Depois de tocar, o par corda–dedo só rearma quando o dedo se afasta. Dedos recolhidos, em pinça ou recém‑recuperados não tocam.

**Som.** Karplus‑Strong com as extensões de Jaffe e Smith: excitação filtrada pela intensidade, pente pela posição do toque, perda calculada pelo tempo de decaimento e passa‑tudo para afinação fracionária. Mesma classe no worklet, na reserva e nos testes.

**Corda visual.** Equação de onda amortecida por diferenças finitas a 240 passos por segundo.

**Holograma.** O canvas 3D tem fundo preto e é somado à câmera em modo `screen`: o preto some, só a luz fica, e o bloom não precisa de canal alfa.

**Pose Landmarker** não foi incluído: nenhum gesto pedido depende do corpo, e ele somaria tempo de inferência.

**Escala da referência.** C, D, E♭, G, A♭ foi implementada exatamente como pedida, com 24 notas. O nome usual dessa escala é hirajoshi; a pentatônica menor de Dó tradicional (C, E♭, F, G, B♭) também está disponível.
