# BRIEF: Porta Errada

Jogo de plataforma curto em que cada fase engana o jogador: o chão some, a porta foge, os controles invertem. O jogador morre muito, ri e compartilha o número de mortes.

## 1. Objetivo e hipótese
Acreditamos que fases de uma tela só, cada uma com uma pegadinha diferente, mais legendas zoando o jogador e um contador de mortes compartilhável, geram clipes engraçados e muito tempo de jogo. Este build existe para medir: tempo médio de sessão, em que fase os jogadores desistem e quantos chegam ao fim e compartilham.

Dos três jogos, é o que mais combina com as métricas do CrazyGames: 20 fases com muitas mortes rendem tempo de jogo naturalmente, e o progresso salvo puxa o retorno no dia seguinte. Metas iniciais, vindas do painel do CrazyGames: tempo médio de 10 min ou mais, retorno no dia 1 de 10% ou mais, conversão de 80% ou mais. A fase em que os jogadores desistem só aparece com analítica própria; sem ela, use o teste com amigos no itch.io para descobrir.

## 2. Fora do escopo (não construa)
Inimigos com IA, combate, chefes, mundo aberto, rolagem de câmera, editor de fases para jogadores, contas, ranking online, loja, skins, música.

## 3. Regras exatas
- 20 fases. Cada fase cabe numa tela só (grade lógica de 32 x 18 blocos).
- O jogador é um quadrado com olhos (12 x 12 px lógicos dentro de blocos de 16 px). Anda para os lados e pula.
- Física com passo fixo de 1/60 s: velocidade horizontal máxima 6 blocos/s, aceleração e desaceleração em 0,1 s; gravidade 60 blocos/s²; pulo de altura máxima 3,2 blocos; segurar o botão pula mais alto (soltar cedo corta o pulo pela metade). Coyote time de 0,08 s e buffer de pulo de 0,1 s.
- Objetivo: tocar a porta de saída.
- Morte: tocar espinho, cair para fora da tela ou ser esmagado. Ao morrer, a fase reinicia **na hora** (menos de 0,3 s), sem tela de carregamento.
- Cada fase tem exatamente **uma pegadinha principal**, ativada por gatilho (posição do jogador ou tempo). Catálogo de pegadinhas (implemente todas, reutilizáveis por dados):
  1. Bloco do chão que cai quando o jogador pisa.
  2. Porta que foge alguns blocos quando o jogador chega perto.
  3. Espinhos que surgem do chão de repente.
  4. Teto que desce.
  5. Controles esquerda e direita invertidos depois de um ponto.
  6. Porta falsa (mata) e porta verdadeira escondida.
  7. Plataforma que some depois de 0,5 s.
  8. Gravidade invertida por alguns segundos.
  9. Bloco invisível que só aparece quando o jogador bate nele.
  10. A própria legenda da fase vira uma plataforma (ou um obstáculo).
- Da fase 11 em diante, combinações de duas pegadinhas.

## 4. Controles e sensação
- Teclado: setas ou A/D para andar; espaço, W ou seta para cima para pular. Toque: dois botões de direção à esquerda e um botão de pulo à direita.
- **Celular só em paisagem.** Em retrato, a grade de 32 blocos numa tela de 390 px deixaria o jogador com uns 9 px e os botões em cima da fase. Em retrato, mostre "Gire o celular" e pause. Em paisagem, os botões de toque ficam nas faixas laterais que sobram da proporção 16:9, sem cobrir a área jogável.
- Morte: o jogador explode em 12 partículas quadradas, a tela treme 0,15 s, som curto de "plop". O contador de mortes no canto pisca e sobe.
- A cada morte, aparece uma legenda zoando, sorteada de uma lista por fase e genérica (por exemplo: "Sério?", "A porta estava ali...", "Confia."). Pelo menos 40 legendas genéricas e 2 por fase, em en e pt-BR, todas leves e sem palavrão.
- **O clipe de 3 segundos é: o jogador quase chega, a pegadinha acontece, explosão, contador sobe.** Garanta que isso fique legível num vídeo sem som e em tela de celular.

## 5. Pipeline de conteúdo (construa PRIMEIRO, com testes)
- Fases em `src/levels/NN.json`: mapa da grade (texto com um caractere por tipo de bloco), posição inicial, porta, lista de pegadinhas com gatilhos e parâmetros, e legendas da fase.
- `src/levels/validate.js`: confere formato, que existe início e porta, e que todos os gatilhos apontam para elementos existentes.
- **Replay de solução:** cada fase tem `src/levels/NN.solution.json` com a sequência de entradas por quadro que vence a fase. Como a física tem passo fixo e é determinística, um teste roda todas as soluções sem navegador e confirma que cada uma termina na porta. É isso que prova que a fase é possível.
- **Robô que encontra a solução:** o agente não consegue jogar, então as soluções vêm de `scripts/solve-level.js`. Ele roda a física sem navegador e faz uma busca (largura ou feixe) sobre ações agrupadas a cada 4 quadros (esquerda, direita ou parado, com ou sem pulo segurado), descartando estados repetidos pela posição e velocidade arredondadas e pelo estado das pegadinhas. Ao achar a porta, grava `NN.solution.json`. Se uma fase não for resolvida em 60 s de busca, o script avisa: ou a fase é impossível, ou ela precisa da gravação manual abaixo.
- Ferramenta de gravação (reserva): em modo de desenvolvimento (`?dev=1`), a tecla R grava as entradas da sua tentativa vencedora e baixa o arquivo `.solution.json`.
- **Constantes de física congeladas ao fim do M0.** Qualquer mudança nelas invalida todos os replays; se for inevitável, rode o robô de novo para as 20 fases no mesmo commit.

## 6. Sistemas, em ordem
1. Física e colisão determinísticas, com testes.
2. Carregador de fases e validador; replay de soluções.
3. Catálogo de pegadinhas, dirigido pelos dados das fases.
4. Morte, reinício instantâneo, partículas, tremor, legendas.
5. Contador de mortes por fase e total, salvo no `localStorage`; seleção de fases já liberadas.
6. Tela final: "Você venceu a Porta Errada com 213 mortes" e botão Compartilhar, com o texto:
   ```
   🚪 Porta Errada: venci com 213 mortes 💀
   Pior fase: 7 (58 mortes)
   <SHARE_URL>
   ```
   **Compartilhar também no meio do caminho:** a maioria dos jogadores não vai chegar à fase 20, e são eles que mais morreram. O menu de pausa e a seleção de fases têm Compartilhar com o texto:
   ```
   🚪 Porta Errada: cheguei à fase 9 com 87 mortes 💀
   Pior fase: 7 (31 mortes)
   <SHARE_URL>
   ```
7. Pular fase (recompensado): oferecido só depois de 10 mortes seguidas na mesma fase.
8. Checkpoint (recompensado): nas fases 15 a 20, um ponto de retorno no meio da fase.

## 7. Pontos de monetização
- `showRewarded('skip_level')`, `showRewarded('checkpoint')`.
- `showInterstitial('every_5_levels')`: ao terminar as fases 5, 10 e 15, só a partir da 3ª sessão. Nunca logo depois de uma morte.

## 8. Métricas
Os eventos de `PUBLICAR.md`, com `level_fail` enviando também o tipo de pegadinha que matou.

## 9. Restrições técnicas
Seguir `PUBLICAR.md`. Sem dependências externas. Jogo abaixo de 500 KB. Momento de pior desempenho para o teste com CPU lenta: explosão de partículas com tremor de tela numa fase com duas pegadinhas ativas.

## 10. Marcos e critérios de aceite
- **M0, conteúdo:** física determinística testada (a mesma entrada produz a mesma posição após 600 quadros); validador e replay funcionando com 3 fases de exemplo, com as soluções encontradas pelo robô.
- **M1, loop jogável:** fases 1 a 5 jogáveis no navegador, com morte, reinício e porta. Os replays das 5 passam.
- **M2, acabamento:** as 20 fases, com as 10 pegadinhas usadas pelo menos uma vez; partículas, sons, legendas, contador, tela final e compartilhamento. Os 20 replays passam. Sequência de screenshots em `checks/` mostrando uma pegadinha acontecendo.
- **M3, empacotamento:** zips gerados e toda a verificação do `PUBLICAR.md` passando; capa e vídeo de prévia gerados; aviso de "Gire o celular" confirmado no viewport de retrato.

## 11. Verificação
- `node --test`: física, validador e os 20 replays.
- Playwright: abre o jogo, simula a entrada da solução da fase 1 pelo teclado e confirma que a fase 2 carrega.

## 12. Perguntas em aberto (use o padrão se ninguém responder)
- Nome: padrão "Porta Errada" (en: "Wrong Door").
- Desenho das fases: o agente propõe as 20, a partir do catálogo, e você testa jogando. Ajustes de dificuldade vêm depois do primeiro teste com amigos.
- Visual: padrão formas simples, fundo de uma cor por grupo de 5 fases, sem texturas. Jogos "troll" de plataforma já fazem sucesso nos portais, então não copie fases, paleta nem personagem de nenhum deles. O diferencial próprio deste jogo é a legenda que zoa o jogador e às vezes vira parte da fase (pegadinha 10): use isso em pelo menos 3 fases e na capa.
