# BRIEF: Fio Diário

Puzzle diário de ligar pontos coloridos. Todo mundo recebe o mesmo puzzle no mesmo dia e compartilha o resultado como uma grade de emojis.

## 1. Objetivo e hipótese
Acreditamos que um puzzle diário curto (1 a 3 minutos), igual para todos e com resultado compartilhável, faz o jogador voltar no dia seguinte e trazer amigos pelo texto compartilhado. Este build existe para medir: retorno no dia seguinte, tempo médio por sessão e quantos jogadores clicam em "Compartilhar". As metas exatas serão definidas com os primeiros dados; registre os eventos desde o início.

**Ajuste para os portais:** o CrazyGames avalia o Basic Launch por tempo médio por partida (referência: 10 min ou mais) e conversão (visitas com pelo menos 1 minuto de jogo). Um único puzzle de 1 a 3 minutos fica muito abaixo disso, e um 5x5 resolvido em 40 segundos nem conta como conversão. Por isso o jogo tem dois modos: o **puzzle do dia** (o gancho de retorno e de compartilhamento) e o **modo livre**, uma sequência sem fim de puzzles que é onde o tempo de jogo acontece. Metas iniciais, vindas do painel do CrazyGames: tempo médio de 8 min ou mais, retorno no dia 1 de 10% ou mais, conversão de 80% ou mais.

## 2. Fora do escopo (não construa)
Contas, ranking online, servidor, multiplayer, loja, moedas, editor de fases, temas visuais alternativos, música, tutorial em vídeo.

## 3. Regras exatas
- O gênero é o Numberlink (puzzle clássico de domínio público). Use isso como referência de regra, nunca como referência visual de nenhum app existente.
- **O "dia" é a data do calendário local do jogador** (como no Wordle): todo mundo na mesma data recebe o mesmo puzzle, e a contagem regressiva vai até a meia-noite local. O número do puzzle conta a partir da data de lançamento (`LAUNCH_DATE` em `src/config.js`), de modo que o primeiro puzzle publicado é o #1.
- Tabuleiro quadrado N x N. Tamanho pelo dia da semana: seg 5, ter 6, qua 6, qui 7, sex 7, sáb 8, dom 9.
- O tabuleiro tem K pares de pontos, cada par de uma cor. K = N - 1 (mínimo 4).
- O jogador arrasta a partir de um ponto e desenha um caminho, uma célula por vez, só na horizontal e vertical.
- Caminhos não podem se cruzar nem passar por cima de outro ponto. Desenhar sobre um caminho existente corta esse caminho.
- **Vitória:** todos os pares ligados **e** todas as células do tabuleiro preenchidas.
- Não há derrota. O relógio conta o tempo desde o primeiro toque.
- Um puzzle por dia. Depois de resolver, a tela mostra o resultado e uma contagem regressiva até o próximo.
- "Arquivo": puzzles de dias anteriores, cada um liberado com um anúncio recompensado.
- **Modo livre:** depois do puzzle do dia (ou direto, se o jogador preferir), puzzles em sequência sem limite. O tamanho sobe de 5x5 a 9x9 conforme o jogador avança (3 puzzles por tamanho) e depois volta a variar entre 7 e 9. O progresso (nível atual) fica salvo. Os puzzles do modo livre vêm de um conjunto separado e nunca repetem um puzzle do dia.

## 4. Controles e sensação
- Arrastar com dedo ou mouse. Teclado: setas movem um cursor, espaço começa ou termina um caminho.
- Ao ligar um par: o caminho pulsa, um som curto subindo de tom (cada cor com uma nota diferente), vibração de 20 ms se o aparelho suportar.
- Ao resolver: todas as linhas "acendem" em sequência e o tabuleiro dá um pequeno salto. **Esse momento é o clipe de 3 segundos dos vídeos: capriche nele.**
- Cores: 10 cores bem distintas (o 9x9 chega a 10 pares), que também se diferenciem para daltônicos (adicione um símbolo pequeno em cada ponto).
- **Identidade visual própria:** o tema é linha de costura. Fundo claro com textura de tecido feita em código (trama de linhas finas), pontos como botões de roupa, caminhos como fios com leve pesponto tracejado. Isso afasta o jogo do visual clássico de pontos coloridos sobre fundo preto, que é a cara do app mais famoso do gênero, e dá uma capa reconhecível.

## 5. Pipeline de conteúdo (construa PRIMEIRO, como módulo separado com testes)
Arquivos: `src/puzzle/rng.js`, `src/puzzle/generator.js`, `src/puzzle/solver.js`.
- `rng.js`: gerador pseudoaleatório com semente (mulberry32). A semente do dia é o número do puzzle (dias desde `LAUNCH_DATE`). O modo livre usa sementes de outra faixa (por exemplo, `1_000_000 + n`), para nunca coincidir com o do dia.
- `generator.js`: cria o tabuleiro preenchendo a grade inteira com K caminhos que não se cruzam partindo de uma célula por caminho e fundindo caminhos vizinhos pelas pontas, o menor primeiro, sem nunca deixar um caminho encostar nele mesmo (cortar um caminho único que passa pela grade toda foi testado e quase nunca dá solução única). As pontas de cada caminho viram os pontos. Rejeite caminhos com menos de 3 células.
- `solver.js`: resolve só a partir dos pontos (busca com retrocesso e poda). Retorna: se tem solução, se a solução é **única**, e quantos nós explorou (essa é a métrica de dificuldade).
- O gerador só aceita um puzzle se o solver confirmar solução única. Se não, faz outra tentativa com a mesma sequência aleatória da semente (uma sequência por semente; derivar a semente da tentativa, como `semente * 31 + tentativa`, faz dias vizinhos repetirem o mesmo puzzle), no máximo 500 tentativas por valor de K. Ordem de K: N - 1 (mínimo 4), N, N + 1, N + 2. Na prática o 9x9 fecha com 9 ou 10 pares, perto do que os jogos do gênero usam. Puzzles que exigem mais de 50 mil nós no solver são rejeitados, porque o mesmo solver roda no celular para a dica.
- **Geração fora do jogo:** os puzzles não são gerados no navegador. `scripts/build-puzzles.js` gera, valida e grava `src/puzzle/data.js` com 3 anos de puzzles do dia a partir de `LAUNCH_DATE` mais 600 puzzles do modo livre, guardando só as pontas de cada par num texto compacto (meta: dados abaixo de 80 KB). Assim o celular nunca roda a busca de unicidade, e um puzzle ruim nunca chega ao jogador. No jogo, o solver roda apenas para a dica, em puzzles que já se sabe ter solução única.
- Script `scripts/gen-report.js`: lê os dados gerados e imprime, para os próximos 60 dias, tamanho, K, nós explorados e tempo do solver.

## 6. Sistemas, em ordem
1. Pipeline de conteúdo (seção 5).
2. Tabuleiro e desenho de caminhos com as regras da seção 3.
3. Relógio, detecção de vitória e tela de resultado.
4. Salvamento do progresso do dia e da sequência de dias seguidos (`streak`) no `localStorage`.
5. Compartilhamento: texto como
   ```
   Fio #12 🧵 1:42 ✂️0
   🟥🟦🟩🟨
   🔥 5 dias seguidos
   <SHARE_URL>
   ```
   A linha de quadrados mostra as cores **na ordem em que o jogador ligou cada par**, e `✂️n` conta quantas vezes ele cortou ou refez um caminho (`✂️0` é uma resolução limpa). Assim cada resultado é diferente e conta uma pequena história, sem revelar a solução. Uma linha só com as cores do dia seria igual para todo mundo e não daria motivo para comparar.
6. Dica (recompensado): revela por inteiro o caminho de uma cor ainda não ligada. Máximo 3 por puzzle. O resultado compartilhado mostra "💡x2" se dicas forem usadas.
7. Arquivo de dias anteriores (recompensado para abrir cada dia).
8. Modo livre (seção 3), com o nível salvo.
9. Sem tela inicial: o jogo abre direto no puzzle do dia (ou, se já foi resolvido hoje, no próximo do modo livre). Um botão de menu no canto dá acesso a Arquivo, modo livre, mudo e idioma.

## 7. Pontos de monetização
- `showRewarded('hint')`, `showRewarded('archive_day')`.
- `showInterstitial('after_daily')`: depois da tela de resultado, só a partir da 3ª sessão.
- `showInterstitial('free_mode')`: no modo livre, a cada 3 puzzles resolvidos, só a partir da 3ª sessão, sempre entre um puzzle e outro.

## 8. Métricas
Os eventos de `PUBLICAR.md`, mais `hint_used` (com quantas já usou) e `archive_opened` (com o número do dia).

## 9. Restrições técnicas
Seguir `PUBLICAR.md`. Sem dependências externas. O jogo inteiro abaixo de 300 KB, contando os dados dos puzzles. Momento de pior desempenho para o teste com CPU lenta: a animação de vitória num 9x9.

## 10. Marcos e critérios de aceite
- **M0, conteúdo:** `node --test` passa; `src/puzzle/data.js` tem 3 anos de puzzles do dia e 600 do modo livre, todos com solução única e abaixo de 80 KB; o solver resolve cada um em menos de 500 ms; os dias de 9x9 exploram em média mais nós que os de 5x5.
- **M1, loop jogável:** dá para resolver o puzzle de hoje do começo ao fim no navegador, com detecção de vitória correta. Um teste automatizado aplica a solução do solver pela interface e confirma a tela de vitória.
- **M2, acabamento:** sons, animação de vitória, compartilhamento, dicas, arquivo e modo livre com o adaptador `none`. Uma gravação de 10 segundos sem som (o agente salva uma sequência de screenshots em `checks/`) mostra claramente o momento satisfatório.
- **M3, empacotamento:** `scripts/package.sh` gera os 3 zips; toda a verificação do `PUBLICAR.md` passa; screenshots de desktop e celular em `checks/`; capa e vídeo de prévia gerados.

## 11. Verificação
- Testes unitários: `rng` determinístico; gerador sempre cobre todas as células; solver encontra a solução conhecida de 5 tabuleiros fixos e detecta um tabuleiro com duas soluções; os dados cobrem pelo menos 365 dias a partir de hoje (o teste falha quando estiver na hora de gerar mais); nenhum puzzle do modo livre é igual a um do dia; a troca de data acontece na meia-noite local.
- Teste Playwright de vitória (M1) e de compartilhamento (texto copiado contém o número do puzzle e não contém coordenadas da solução).

## 12. Perguntas em aberto (use o padrão se ninguém responder)
- Nome final do jogo: padrão "Fio" (en: "Thread"). Evite qualquer nome parecido com jogos existentes de ligar pontos. **Decidido em 16/12/2026: en "Thread Link"** ("Thread" sozinho disputava a busca do CrazyGames com 5 jogos de fio; "Thread Link" não tinha nenhum igual).
- Fuso do "dia": decidido, data local do jogador (seção 3). O público do CrazyGames é global e o idioma padrão é inglês, então um dia fixo em UTC-3 viraria às 3h da manhã em Londres.
- `LAUNCH_DATE`: decidido no M3. Fica sempre numa data que já passou (uma data futura deixaria o puzzle do dia parado no #1, e o empacotamento recusa). No dia de postar, `npm run launch` troca para a data de hoje, refaz os puzzles e os zips, e o primeiro puzzle publicado vira o #1. Se mudar depois do lançamento, a numeração muda junto, então rode só antes do primeiro envio.
- Tabuleiros maiores que 9x9: fora do MVP.
- Emoji da 10ª cor no texto compartilhado: só existem 9 quadrados coloridos (🟥🟧🟨🟩🟦🟪🟫⬛⬜). Decidido no M2: as 8 primeiras cores casam com 🟥🟦🟩🟨🟪🟧🟫⬛, e a 9ª e a 10ª (que só aparecem no 9x9) usam ⬜.
