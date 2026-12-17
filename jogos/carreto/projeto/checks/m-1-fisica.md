# M-1: teste de estabilidade da física (15/12/2026)

Mesma cena nos dois motores, rodando no Node com passo fixo de 1/60 s. Caçamba de 6 x 1,2 unidades, gravidade de 10 unidades/s², atrito 0,6.

1. **Parada:** 10 caixas de tamanhos variados soltas uma a cada 0,5 s; depois de assentar (2 s), mede quanto cada uma ainda se move em 5 s. Critério do brief: no máximo 0,05 unidade.
2. **Trajeto:** pilha arrumada de 8 móveis; a caçamba arranca até 4 unidades/s em 1 s e segue até o primeiro quebra-molas (2,5 s). Critério: balança sem desmontar. Depois, como informação, o trajeto completo de 12 s com 3 quebra-molas.

| Medida | Matter.js 0.20 (6/4) | Matter.js (10/10) | Matter.js (10/10, sem sono) | Planck.js 1.4 | Planck.js (sem sono) |
|---|---|---|---|---|---|
| Parada: maior movimento depois de assentar | 0,000 | 0,000 | **0,236** | 0,000 | 0,001 |
| Trajeto até o 1º quebra-molas: maior balanço | 0,331 | 0,312 | 0,147 | 0,013 | 0,008 |
| Caíram até o 1º quebra-molas | 0 | 0 | 0 | 0 | 0 |
| Trajeto de 12 s: maior escorregão de um móvel na caçamba | **1,20** | **1,10** | **1,19** | 0,05 | 0,05 |
| Tempo dos dois testes | 57 ms | 31 ms | 26 ms | 132 ms | 67 ms |

## Decisão: Planck.js

O Matter.js só passa no teste parado com o "sono" ligado, que congela os corpos. No trajeto todos os corpos precisam estar acordados para sentir a caçamba andar, e aí ele treme 0,24 unidade parado e deixa um móvel escorregar 1,2 unidade (um quinto da caçamba) andando em linha reta, sem motivo físico: com atrito 0,6 e arrancada de 4 unidades/s², nada deveria escorregar. No jogo, isso viraria móvel caindo da caçamba sem causa, que parece defeito e não pegadinha. O Planck.js segura a pilha (0,05 unidade em 12 s).

Custo: o Planck.js tem 402 KB (módulo ES sem minificar) contra 83 KB do Matter.js; cabe no limite de 1 MB do jogo. É mais lento, mas os dois testes inteiros (cerca de 20 s simulados) levam menos de 0,2 s no Node.

Detalhe de empacotamento: o arquivo do Planck foi renomeado de `planck.mjs` para `planck.js`, porque nem todo servidor de portal entrega `.mjs` como JavaScript e o módulo deixaria de carregar.

Observação para o M0: nenhum quebra-molas derrubou móveis nesse teste. A altura e a força dos quebra-molas vão ser calibradas pelo robô validador (faixa de 15% a 70% dos pontos).
