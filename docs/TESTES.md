# Relatório de testes

Executados em 29/12/2026, em um servidor Linux com 2 núcleos, **sem placa de vídeo e sem webcam física**, com Chromium.

## Automatizados

| Conjunto | Resultado |
| --- | --- |
| Vitest: rastreamento, gestos, áudio, física, cordas, rosto, modelos | 52 de 52 |
| Playwright: as três experiências, câmera simulada, permissão negada, desconexão, salvamento, modo cinema, sem WebGL | 9 de 9 |
| Verificação de tipos e build de produção | sem erros |

Entre os casos cobertos: uma nota por cruzamento, dedo que salta de um lado ao outro em um quadro, tremor sobre a corda, perda e retorno da mão, pinça em mãos de tamanhos diferentes, inferência a 12 Hz e afinação com erro menor que 3 cents entre C2 e G6.

Os testes de lógica usam mãos sintéticas.

## Mãos e rostos reais, em vídeo

Os três vídeos de referência foram usados como webcam (desaceleração de 2,5 a 3 vezes, por causa da falta de placa de vídeo). O caminho é o mesmo da câmera: captura, modelo, filtro, gestos, som e desenho.

| Vídeo | O que aconteceu |
| --- | --- |
| Cordas | 6 cordas criadas por pinça dupla, 95 notas, 5 cordas agarradas |
| Anatomia | Rosto e mãos acompanhados; janela criada por pinça e arraste |
| Objetos | Objeto colocado na cena, agarrado, movido e girado por uma mão real |

O vídeo das cordas tem linhas e pontos pintados sobre as mãos, que foram apagados antes. Isso degradou a imagem e fez as mãos sumirem e voltarem várias vezes; o número de cordas e notas não deve ser lido como precisão.

## Medições nesse ambiente

| Medida | Valor |
| --- | --- |
| Desenho, demonstração | 48 a 60 fps |
| Desenho, com vídeo e inferência na CPU | 25 a 45 fps |
| Inferência das mãos (CPU) | 80 a 120 ms |
| Inferência do rosto (CPU) | 13 a 14 ms |
| Captura até o desenho, mediana | 113 a 165 ms |
| Memória após 15 trocas de experiência em 3 minutos | estável, 7 a 9 MB |
| Requisições para fora do próprio site | nenhuma |

**A meta de 50 ms e 60 fps não foi atingida nem verificada aqui.** Ela depende de placa de vídeo. Os valores reais da sua máquina aparecem no painel de rastreamento e em Configurações.

## Não testado

- Webcam física e uso ao vivo por uma pessoa.
- Placa de vídeo real: a inferência em GPU só rodou emulada por software.
- Criação e escala de objeto com as duas mãos em vídeo real (coberto só com mãos sintéticas).
- Fluxo completo de calibração com mãos reais (o cálculo dos limiares tem teste).
- Qualidade do som ao ouvido: afinação, volume e timbre foram medidos, não ouvidos.
- Firefox, Safari e celulares reais.
- Sessões longas, acima de 3 minutos.

## Defeitos encontrados e corrigidos

- Punho fechado real não era reconhecido: a medida de dedo dobrado foi trocada.
- O segundo modelo falhava dentro do worker, por causa do cache de módulos.
- Arquivo do runtime faltava no build e derrubava o desenho para 11 fps.
- A biblioteca enviava métricas ao Google pelo worker.
- Dedos recolhidos tocavam cordas ao passar junto com a mão.
