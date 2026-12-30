# Relatório de testes

Versão 2.0, executados em 30/12/2026, em um servidor Linux com 2 núcleos, **sem placa de vídeo e sem webcam física**, com Chromium.

## Automatizados

| Conjunto | Resultado |
| --- | --- |
| Vitest: rastreamento, gestos, áudio, física, cordas e GENESIS | 129 de 129 |
| Playwright: três experiências, câmera simulada, permissão negada, desconexão, salvamento, modo cinema, sem WebGL | 17 de 17 |
| Verificação de tipos e build de produção | sem erros |

Os testes de gesto usam mãos sintéticas entregues no mesmo ponto de entrada da câmera.

| GENESIS | O que foi verificado |
| --- | --- |
| Construir | Pinça dupla cria; duas pinças escalam e giram; volume das operações booleanas; malhas fechadas; desfazer |
| Esculpir | Os pincéis mudam os vértices; subdivisão; desfazer devolve a malha anterior |
| Partículas | Fechar as mãos reduz o raio da nuvem, abrir aumenta; Solidificar gera malha fechada |
| Mecanismos | Razão pelo número de dentes, sentido, trem travado, queda, pêndulo, limites, mola; parar devolve a construção original |
| Projetos | Volta após recarregar; exporta GLB, GLTF, OBJ, STL, JSON e PNG; reimporta os cinco primeiros com o mesmo tamanho |
| Menu radial | Abre com o dedo parado, navega e confirma por pinça |

## Mãos reais, em vídeo

Os vídeos de referência foram usados como webcam, desacelerados por causa da falta de placa de vídeo. O caminho é o mesmo da câmera.

| Ferramenta | O que aconteceu com mãos reais |
| --- | --- |
| Air Strings (versão 1.0) | 6 cordas criadas por pinça dupla, 95 notas |
| Holographic Objects (versão 1.0) | Objeto agarrado, movido e girado |
| GENESIS, construir | Engrenagens criadas por pinça dupla (uma ou duas, conforme a execução), movidas e escaladas; menu radial aberto |
| GENESIS, esculpir | A peça foi segurada, movida e escalada. **Nenhum traço de escultura aconteceu**: o vídeo não tem esse gesto |
| GENESIS, partículas e mecanismos | Rodaram sobre a imagem com as mãos rastreadas; interação não comprovada por esses vídeos |

Nenhuma pessoa usou o GENESIS ao vivo ainda.

## Medições do GENESIS nesse ambiente

O gráfico aqui é emulado no processador. Estes números **não representam** um computador com placa de vídeo.

| Medida | Valor |
| --- | --- |
| Demonstração, 1440 × 810 | 10 a 41 fps, conforme a ferramenta |
| Com vídeo e inferência na CPU, 1366 × 768 | cerca de 3 fps |
| Trabalho do programa por quadro, fora o gráfico | 0,7 a 7 ms na demonstração; até 27 ms com vídeo e física disputando os 2 núcleos |
| Memória ao longo de 24 trocas de experiência | de 16,2 a 17,0 MB, com leve alta; sessões longas não foram medidas |
| Requisições para fora do próprio site | nenhuma |

## Medições das outras experiências (versão 1.0)

| Medida | Valor |
| --- | --- |
| Desenho, demonstração | 48 a 60 fps |
| Desenho, com vídeo e inferência na CPU | 25 a 45 fps |
| Inferência das mãos (CPU) | 80 a 120 ms |
| Captura até o desenho, mediana | 113 a 165 ms |
| Memória após 15 trocas de experiência em 3 minutos | estável, 7 a 9 MB |
| Requisições para fora do próprio site | nenhuma |

**A meta de 50 ms e 60 fps não foi atingida nem verificada aqui.** Ela depende de placa de vídeo. Os valores reais da sua máquina aparecem no painel de rastreamento e em Configurações.

## Não testado

- Webcam física e uso ao vivo por uma pessoa, incluindo todas as ferramentas do GENESIS.
- Escultura, partículas e montagem de mecanismos com mãos reais.
- Abrir os arquivos exportados em outros programas (Blender, fatiadores).
- Placa de vídeo real: a inferência em GPU só rodou emulada por software.
- Criação e escala de objeto com as duas mãos em vídeo real (coberto só com mãos sintéticas).
- Fluxo completo de calibração com mãos reais (o cálculo dos limiares tem teste).
- Qualidade do som ao ouvido: afinação, volume e timbre foram medidos, não ouvidos.
- Firefox, Safari e celulares reais.
- Sessões longas, acima de 3 minutos.

## Defeitos encontrados e corrigidos

- Punho fechado real não era reconhecido: a medida de dedo dobrado foi trocada.
- Arquivo do runtime faltava no build e derrubava o desenho para 11 fps.
- A biblioteca enviava métricas ao Google pelo worker.
- Dedos recolhidos tocavam cordas ao passar junto com a mão.
- GENESIS: peças claras estouravam em branco sob o brilho; luz e limiar foram refeitos.
- GENESIS: galáxia nascia de perfil e a barra inferior era cortada.
