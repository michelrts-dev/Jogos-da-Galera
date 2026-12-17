# BRIEF: Carreto Impossível

Empilhe móveis numa caminhonete pequena, amarre como der e atravesse uma rua cheia de quebra-molas. Ganha quem chegar com mais coisa em cima.

## 1. Objetivo e hipótese
Acreditamos que empilhar com física, seguido de um trajeto em que tudo balança e cai, gera clipes engraçados e um resultado fácil de compartilhar ("levei 14 móveis"). O tema de mudança improvisada é reconhecível no Brasil e entendido fora daqui. Este build existe para medir: quantas rodadas por sessão, retorno no dia seguinte e cliques em Compartilhar.

Metas iniciais, vindas do painel do CrazyGames: tempo médio de 8 min ou mais (umas 4 rodadas), retorno no dia 1 de 10% ou mais (a rodada do dia é o gancho), conversão de 80% ou mais. Rodadas por sessão não aparecem no painel; estime pelo tempo médio dividido pela duração de uma rodada.

## 2. Fora do escopo (não construa)
Direção controlada pelo jogador, múltiplos veículos, garagem ou upgrades, mapa ou campanha, multiplayer, contas, ranking online, loja, música.

## 3. Regras exatas
- Dependência permitida: **Matter.js** (licença MIT), copiada para `vendor/` com o arquivo de licença. Use passo fixo de 1/60 s. Empilhar muitos corpos é o ponto fraco conhecido desse motor (pilhas que tremem e escorregam sozinhas), por isso ele passa primeiro pelo teste de estabilidade do marco M-1. Se reprovar, a alternativa autorizada é **Planck.js** (porta do Box2D, licença MIT), e todas as menções a Matter.js neste brief passam a valer para ela. **Resultado do M-1 (15/12/2026): o Matter.js reprovou (tremor de 0,24 unidade parado sem o "sono" e móveis escorregando até 1,2 unidade no trajeto em linha reta), e o Planck.js passou (0,001 e 0,05). Dependência adotada: Planck.js 1.4, em `vendor/planck.js`. Números completos em `checks/m-1-fisica.md`.**
- Escala: 1 unidade = 50 px lógicos. Nenhum móvel menor que 0,3 nem maior que 3 unidades.
- Todo móvel é montado **só com partes convexas** (retângulos, círculos e polígonos convexos combinados num corpo composto). Nada de `fromVertices` com forma côncava, que exigiria a biblioteca de decomposição.
- Cena de carga: caminhonete parada à direita, com caçamba de 6 x 1,2 unidades. Os móveis aparecem no topo, um de cada vez.
- O jogador move o móvel para os lados, gira 90° com um toque e solta. Depois de solto, o próximo aparece quando o anterior parar (ou após 2 s).
- Uma rodada tem 20 móveis. A qualquer momento o jogador pode tocar em "Partiu!" para encerrar a carga.
- Móvel que cai no chão durante a carga é perdido.
- Trajeto: a caminhonete anda sozinha por 12 s numa rua com 3 quebra-molas e uma curva (inclinação leve da caçamba). Velocidade fixa. O jogador não controla nada; só assiste.
- Pontuação: soma dos pontos dos móveis que continuam na caçamba ao chegar. Cada móvel vale de 1 a 5 conforme o tamanho e a dificuldade.
- Catálogo de 15 móveis, desenhados em código com formas simples: sofá, geladeira, colchão, cadeira, mesa, TV, ventilador, máquina de lavar, bicicleta, vaso de planta, guarda-roupa, caixa de papelão, botijão, gaiola com passarinho, tanquinho. Cada um é um corpo composto com densidade e atrito próprios.
- **Rodada do dia:** a ordem dos 20 móveis vem de uma semente diária: o número de dias desde `LAUNCH_DATE` (em `src/config.js`), contado pela data do calendário local do jogador, de modo que o primeiro dia publicado é o #1. Todos na mesma data recebem a mesma ordem. Fora a rodada do dia, existe o modo livre com ordem aleatória.

## 4. Controles e sensação
- Mouse ou toque: arrastar para posicionar, toque rápido para girar, soltar o dedo (ou clique) para largar. Teclado: setas para mover, R para girar, espaço para soltar.
- No toque, o móvel fica cerca de 80 px acima do dedo enquanto é arrastado, com uma linha tracejada até o ponto onde vai cair, para o dedo não esconder onde ele vai parar.
- Durante o trajeto, a câmera acompanha a caminhonete; em retrato no celular, ela enquadra a pilha inteira, mesmo que a rua apareça menos.
- Quando um móvel cai da caçamba no trajeto: câmera dá um pequeno zoom, o móvel quica, som cômico. O contador "na caçamba" desce.
- Ao chegar: foto final congelada da caminhonete com a pilha, com o placar por cima.
- **O clipe de 3 segundos é: a caminhonete passa no quebra-molas, a pilha balança e a geladeira cai.** Garanta que isso leia bem sem som.

## 5. Pipeline de conteúdo (construa PRIMEIRO, com testes)
- `src/furniture/catalog.js`: os 15 móveis como dados (vértices, densidade, atrito, pontos, cor).
- `src/sim/headless.js`: roda a física sem navegador.
- **Robô validador:** `scripts/bot-report.js` gera as ordens dos próximos 30 dias e, para cada uma, um robô simples empilha (tenta 8 posições e 2 rotações por móvel, escolhe a que deixa a pilha mais baixa e estável) e roda o trajeto. Imprime a pontuação do robô por dia.
- A pontuação do robô é a métrica de dificuldade. Uma ordem diária só é aceita se o robô fizer pelo menos 15% dos pontos possíveis (senão é injusta) e no máximo 70% (senão é fácil demais). Se falhar, use a próxima semente derivada.

## 6. Sistemas, em ordem
1. Catálogo, física sem navegador e robô validador.
2. Cena de carga com os controles da seção 4.
3. Trajeto automático com quebra-molas e curva.
4. Pontuação, foto final e recorde salvo no `localStorage`.
5. Rodada do dia e modo livre.
6. Compartilhamento, com o texto:
   ```
   🛻 Carreto #12: cheguei com 14 de 20 móveis (52 pts)
   🛋️🧊📺🚲🪴 ... e a geladeira ficou na rua
   <SHARE_URL>
   ```
   (os emojis representam os móveis que chegaram; a última linha cita o móvel mais valioso que caiu). Em `strings.js`, cada móvel tem a frase pronta com artigo e concordância nos dois idiomas ("a geladeira ficou na rua", "o sofá ficou na rua", "the fridge stayed on the street"), em vez de montar a frase juntando palavras. Se nada caiu, a última linha vira "e não caiu nada!".
7. Corda (recompensado): uma vez por rodada, amarra os 3 móveis mais altos à caçamba com restrições do Matter.js.
8. Prévia (recompensado): mostra os próximos 3 móveis durante a carga.

## 7. Pontos de monetização
- `showRewarded('rope')`, `showRewarded('preview')`.
- `showInterstitial('between_runs')`: entre rodadas do modo livre, a partir da 3ª rodada da sessão e da 3ª sessão do jogador. Nunca na rodada do dia.

## 8. Métricas
Os eventos de `PUBLICAR.md`, com `level_complete` enviando pontos, móveis carregados e móveis que chegaram.

## 9. Restrições técnicas
Seguir `PUBLICAR.md`. Única dependência: Matter.js. No máximo 60 corpos simultâneos. Jogo abaixo de 1 MB. Ative o "sono" dos corpos parados e aumente as iterações de posição e velocidade só o necessário para passar no M-1. Momento de pior desempenho para o teste com CPU lenta: o quebra-molas com 20 móveis na caçamba.

## 10. Marcos e critérios de aceite
- **M-1, teste da física (meio dia, antes de tudo):** em Node, solte 10 caixas de tamanhos variados na caçamba parada e espere 5 s; depois rode só o trajeto com uma pilha de 8 móveis bem encaixados. Aprova se, parada, nenhuma caixa se mover mais de 0,05 unidade depois de assentar, e se no trajeto a pilha balançar sem desmontar sozinha antes do primeiro quebra-molas. Relate os números; se reprovar, refaça com Planck.js e escolha o que passar.
- **M0, conteúdo:** física sem navegador determinística (mesma ordem e mesmas jogadas dão o mesmo resultado); relatório do robô com 30 dias, todos dentro da faixa de 15% a 70%.
- **M1, loop jogável:** uma rodada completa no navegador, da carga à pontuação.
- **M2, acabamento:** os 15 móveis, foto final, sons, rodada do dia, compartilhamento e os dois recompensados com o adaptador `none`. Screenshots em `checks/` mostrando um móvel caindo no quebra-molas.
- **M3, empacotamento:** zips gerados, verificação do `PUBLICAR.md` passando, 60 fps confirmados no teste com CPU 4x mais lenta com a pilha cheia, capa e vídeo de prévia gerados.

## 11. Verificação
- `node --test`: determinismo, catálogo válido (todos os corpos convexos ou decompostos corretamente) e o relatório do robô dentro da faixa.
- Playwright: abre o jogo, solta 5 móveis em posições fixas, aperta "Partiu!" e confirma que a tela de pontuação aparece.

## 12. Perguntas em aberto (use o padrão se ninguém responder)
- Nome: padrão "Carreto Impossível" (en: "Impossible Move").
- Determinismo do Matter.js entre navegadores pode variar um pouco: aceitável, porque a validação roda no Node; a rodada do dia compara a pontuação do jogador, não a simulação exata.
- Se 60 fps não forem atingidos no celular, reduza o catálogo de corpos compostos antes de reduzir o número de móveis.
