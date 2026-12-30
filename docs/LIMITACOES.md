# Limitações

- **Profundidade é estimada.** Uma webcam não mede distância. O eixo da frente usa a variação do tamanho aparente da mão e tem alcance pequeno de propósito.
- **As cordas ficam presas à imagem**, não ao ambiente. Se a câmera se mover, elas não acompanham a sala.
- **Mãos sobrepostas** confundem o modelo. O rastreador segura a última posição por 280 ms; além disso, a mão sai de cena.
- **Movimento muito rápido com pouca luz** borra a imagem e a mão pode se perder. Luz de frente ajuda mais que qualquer ajuste.
- **Latência** depende da câmera (30 fps já somam até 33 ms) e da placa de vídeo. A meta de 50 ms não foi verificada em hardware adequado.
- **Som** tem ainda a latência da saída de áudio. Fones Bluetooth somam 100 a 200 ms; prefira cabo ou alto‑falante.
- **Biometric Vision é ilustração.** Ossos seguem 21 pontos da mão; carpo, antebraço e topo do crânio são extrapolados. Não é raio‑X, exame nem identificação.
- **Indicadores de rosto** (boca, olhos, sorriso) medem geometria, não emoção nem saúde.
- **Primeira carga** baixa cerca de 25 MB (runtime de visão e modelos). Depois fica em cache.
- **Celular** não é o alvo: a interface se adapta, mas a experiência foi pensada para computador.
- **Gestos corporais** não são reconhecidos, só mãos e rosto.
