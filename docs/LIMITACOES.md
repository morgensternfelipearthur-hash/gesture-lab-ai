# Limitações

- **Profundidade é estimada.** Uma webcam não mede distância. O eixo da frente usa a variação do tamanho aparente da mão e tem alcance pequeno de propósito.
- **As cordas ficam presas à imagem**, não ao ambiente. Se a câmera se mover, elas não acompanham a sala.
- **Mãos sobrepostas** confundem o modelo. O rastreador segura a última posição por 280 ms; além disso, a mão sai de cena.
- **Movimento muito rápido com pouca luz** borra a imagem e a mão pode se perder. Luz de frente ajuda mais que qualquer ajuste.
- **Latência** depende da câmera (30 fps já somam até 33 ms) e da placa de vídeo. A meta de 50 ms não foi verificada em hardware adequado.
- **Som** tem ainda a latência da saída de áudio. Fones Bluetooth somam 100 a 200 ms; prefira cabo ou alto‑falante.
- **Primeira carga** baixa cerca de 22 MB (runtime de visão e modelos). Depois fica em cache.
- **Celular** não é o alvo: a interface se adapta, mas a experiência foi pensada para computador.
- **Gestos corporais** não são reconhecidos, só mãos.

## GENESIS

- **A inclinação da mão** gira a peça no plano da tela com boa resposta. Giros para frente e para os lados dependem da profundidade estimada e são menos precisos; use o eixo travado ou o mouse.
- **Escultura** funciona sobre a malha: puxar demais estica os triângulos, e a simetria só vale em relação ao centro da peça. Não há remalhamento automático.
- **Operações booleanas** pedem peças fechadas. Modelos importados com furos ou faces cruzadas podem ser recusados.
- **Solidificar** cria uma superfície em volta da densidade das partículas. É uma aproximação: detalhes menores que a grade somem.
- **Engrenagens** giram por relação de dentes calculada, não por contato entre dentes. Não há atrito, folga nem desgaste. Pistão e manivela também seguem a geometria exata. O restante (queda, pêndulo, limites, molas) usa o motor Rapier.
- **Unidades** são da cena, não milímetros. Ao abrir um STL num fatiador, ajuste a escala.
- **OBJ e STL** não guardam materiais; GLB guarda uma aproximação; os comportamentos só ficam no JSON.
- **Não há nível de detalhe automático.** Cenas com muitas peças de malha densa vão pesar.
- **O motor de física** soma cerca de 1,7 MB, baixados só ao ligar o primeiro mecanismo.
