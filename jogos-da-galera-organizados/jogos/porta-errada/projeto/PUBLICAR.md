# Regras comuns, empacotamento e publicação

Vale para os três jogos. Em caso de conflito, o BRIEF.md do jogo vence.

## 1. Stack técnica (não mude sem perguntar)

- HTML5 + JavaScript puro em módulos ES (`<script type="module">`). **Sem etapa de build**: o `index.html` da raiz precisa rodar direto de qualquer servidor estático.
- Renderização em `<canvas>` 2D. Gráficos desenhados em código (formas, cores sólidas, gradientes simples). Sem imagens de terceiros.
- Dependências: só as nomeadas no brief do jogo, sempre **copiadas para `vendor/`** com a licença junto. Nunca carregue nada de CDN ou URL externa: o jogo precisa funcionar offline dentro de um iframe HTTPS.
- Testes de lógica com `node --test` (Node 20+). Teste de fumaça no navegador com Playwright (dependência só de desenvolvimento, fora do zip).

## 2. Requisitos de todo jogo

- **Tela:** canvas responsivo, 16:9 no desktop, se ajustando ao retrato no celular sem cortar a área jogável. Nada de barra de rolagem. O brief pode exigir orientação fixa no celular (por exemplo, só paisagem, com aviso "Gire o celular") quando o retrato deixaria o jogo pequeno demais.
- **Primeira tela:** o jogo abre direto em algo jogável (o puzzle, a fase 1, a carga). Menu, idioma e mudo ficam num botão no canto, nunca numa tela que exige clique antes de jogar. Isso pesa na métrica de conversão do CrazyGames (seção 7).
- **Entrada:** mouse, teclado e toque funcionando. Botões de toque com pelo menos 48 px.
- **Carregamento:** primeira tela jogável em menos de 3 segundos numa conexão 4G. Zip final abaixo de 5 MB.
- **Desempenho:** 60 fps num celular Android barato. Loop com passo fixo de lógica (1/60 s) e renderização separada. Como o agente não tem um celular, a verificação automática usa o Playwright com a CPU desacelerada 4x (CDP `Emulation.setCPUThrottlingRate`) e mede o tempo dos quadros; o teste no aparelho real é seu.
- **Áudio:** sons gerados com WebAudio (osciladores e ruído), sem arquivos de música no MVP. Botão de mudo visível. Áudio só começa após o primeiro toque ou clique.
- **Pausa:** pausar e silenciar quando a aba perde o foco (`visibilitychange`).
- **Salvamento:** apenas `localStorage`, sempre dentro de `try/catch` (pode falhar em iframe). Nenhum dado pessoal coletado, nenhum login, nenhum servidor. Se o armazenamento falhar, o jogo continua funcionando sem salvar. "Sessão" é cada carregamento da página; o contador de sessões fica no `localStorage` e é ele que decide a regra "a partir da 3ª sessão".
- **Idioma:** todos os textos num único arquivo `src/strings.js` com `en` e `pt-BR`. Escolha automática por `navigator.language`, padrão `en`.
- **Classificação:** conteúdo livre para 12+. Sem violência gráfica, palavrão, apostas ou marcas reais.
- **Propriedade intelectual:** nomes, personagens, visual e sons 100% originais. Não imite o visual de nenhum jogo existente.

## 3. Camada de plataforma (anúncios e métricas)

Crie `src/platform.js` com esta interface, e o jogo só fala com ela:

```js
export async function init() {}                         // chamado uma vez no boot
export async function showRewarded(placement) {}        // resolve true se o jogador ganhou a recompensa
export async function showInterstitial(placement) {}    // resolve quando o anúncio fechar (ou na hora, se não houver)
export function gameplayStart() {}                      // jogador começou a jogar
export function gameplayStop() {}                       // pausa, menu, fim de fase
export function track(event, data = {}) {}              // eventos de métricas
```

Implementações em `src/platforms/`:

- `none.js` (padrão): com `SIMULATE_ADS = true` em `platform.config.js` (só no projeto, para teste local), `showRewarded` mostra um diálogo de teste "Anúncio simulado. Assistir?"; nos builds dos portais sem anúncio o empacotamento grava `SIMULATE_ADS = false`, e a recompensa sai na hora, sem diálogo e sem a palavra "anúncio" nos botões. `track` faz `console.debug`.
- `crazygames.js`: só no marco de lançamento. **Antes de escrever, leia a documentação atual do SDK HTML5 do CrazyGames** (use a versão mais recente indicada lá) e siga os requisitos de anúncios dela.

A plataforma ativa vem de `platform.config.js` na raiz (`export default 'none'`), que o script de empacotamento reescreve por destino.

Eventos mínimos de `track`: `session_start`, `session_end`, `level_start`, `level_complete`, `level_fail` (com id da fase e tempo em ms), `booster_used`, `ad_rewarded_shown`, `ad_interstitial_shown`, `share_clicked`.

Regras de anúncio: nenhum intersticial antes da 3ª sessão do jogador nem no meio de uma fase. Recompensados só quando o jogador clica num botão que diz claramente que vai assistir um anúncio.

### De onde vêm os números
Sem servidor, `track()` não guarda nada fora do navegador: com `none.js` os eventos só aparecem no console. Portanto as métricas da hipótese de cada jogo vêm do painel do portal, não do código:

- **CrazyGames (Basic Launch):** o painel de desenvolvedor mede sozinho, sem SDK, tempo médio por partida, retorno no dia 1, conversão (visitas que viram pelo menos 1 minuto de jogo) e taxa de clique na capa. É a fonte principal de verdade dos três jogos.
- **itch.io:** só visualizações, partidas e origem do tráfego. Serve para teste com amigos, não para validar a hipótese.
- Os eventos de `track()` continuam obrigatórios desde o início, porque o SDK do CrazyGames no Full Launch e qualquer analítica futura vão consumir exatamente esses eventos.
- Cliques em "Compartilhar" não são medidos por nenhum portal. Se essa métrica importar, a decisão de adicionar uma analítica externa é sua (fica fora do MVP).

## 4. Compartilhamento

Cada jogo tem um botão "Compartilhar" que:
1. Monta o texto do resultado (definido no brief).
2. Tenta, nesta ordem, cada passo dentro de `try/catch`: `navigator.share`; `navigator.clipboard.writeText` mostrando "Copiado!"; e, se os dois falharem, abre uma caixa com o texto já selecionado para o jogador copiar à mão. Dentro do iframe dos portais as duas primeiras APIs costumam ser bloqueadas por permissão, então o terceiro passo não é opcional.
3. Inclui o link do jogo vindo de `SHARE_URL` em `platform.config.js` (deixe vazio até publicar; vazio, a linha do link some).
4. `SHARE_URL` é **do próprio portal** em cada destino: o build do CrazyGames aponta para a página do jogo no CrazyGames, nunca para o itch.io. As regras de jogabilidade do CrazyGames proíbem promover outros sites ou versões jogáveis fora dele.

## 5. Empacotamento

Crie `scripts/package.sh <destino>` (`itch`, `newgrounds` ou `crazygames`) que:
1. Copia para `dist/<destino>/` apenas `index.html`, `src/`, `vendor/` e o `platform.config.js` do destino.
2. Gera `dist/<destino>.zip` com o `index.html` **na raiz do zip** (não dentro de uma pasta).
3. Confere: o zip abre, tem `index.html` na raiz, não contém `node_modules`, testes, `.git` nem arquivos `.env`, e está abaixo de 5 MB. Falha com mensagem clara se algo não bater.

Gere também, com código (canvas para PNG), as imagens de capa e ícone que cada portal pede. **Confira os tamanhos exigidos na página atual de cada portal** antes de gerar; não use tamanhos de memória. A capa tem um único foco, o nome do jogo em letra grossa e legível em tamanho pequeno, e deixa o gênero claro de relance: a taxa de clique na capa é uma das quatro métricas do Basic Launch.

**Vídeo de prévia:** o CrazyGames toca um vídeo quando o jogador passa o mouse na capa. Grave com o `recordVideo` do Playwright uma partida automatizada (a mesma dos testes) e monte um vídeo de 15 a 20 s que começa pela capa e mostra o clipe de 3 segundos do brief logo no início. Confira formato e tamanho na página atual de capas do CrazyGames.

## 6. Verificação antes de publicar (o agente roda tudo)

- `node --test` passa.
- Teste Playwright: abre `dist/itch/index.html` num servidor local, em viewport de desktop (1280x720) e de celular (390x844); confirma que não há erro no console, que o canvas renderiza e que um clique inicia o jogo. Salva screenshots em `checks/`.
- Bloqueador de anúncios não quebra o jogo (com `none.js` isso é automático; com o SDK, o jogo precisa seguir se o anúncio falhar).
- O jogo roda dentro de um `<iframe>` de outra origem sem permissões extras, com `localStorage` bloqueado: não quebra, e o Compartilhar cai na caixa de texto para copiar.
- Teste de desempenho com CPU 4x mais lenta: registra o tempo de quadro no pior momento do jogo (definido no brief) e falha se a média passar de 16,7 ms.

## 7. Publicação

### Ordem e papel de cada portal
1. **itch.io, página restrita** (com senha ou rascunho): teste com amigos e no seu celular. Corrija o que aparecer.
2. **CrazyGames, Basic Launch:** é o teste que valida a hipótese. Dura no mínimo 7 dias e termina quando o jogo atinge 500 partidas (ou, sem isso, depois de 21 dias). Atualizações podem ser enviadas a qualquer momento e entram no painel no dia seguinte, então não espere o jogo ficar perfeito para começar.
3. **itch.io público e Newgrounds:** depois que os números do Basic Launch estiverem saindo, para ganhar alcance extra.

Referências do próprio CrazyGames para jogos que se saem bem no Basic Launch (conferir de novo na documentação antes de cada lançamento, porque mudam): tempo médio por partida de 10 minutos ou mais, retorno no dia 1 de 10% a 15%, conversão de 80% ou mais e capa entre as 20% com mais cliques da categoria. Cada brief diz como o jogo pretende chegar perto desses números.

### itch.io (automatizável)
- Você cria a página do jogo uma vez no site, com tipo **HTML** e a opção de rodar no navegador.
- O agente usa a ferramenta oficial `butler` do itch.io para enviar `dist/itch/`. A chave vem da variável de ambiente `BUTLER_API_KEY`. **Nunca grave a chave em arquivo nem em commit.**
- Depois do primeiro envio, você confere na página do jogo se o arquivo está marcado como "played in browser" e se o tamanho da janela está certo.

### Newgrounds (manual, o agente prepara)
- O agente gera `dist/newgrounds.zip`, as imagens e um `checks/newgrounds.md` com título, descrição curta e longa (en e pt-BR) e tags sugeridas.
- Você sobe o zip no formulário de envio de jogos do Newgrounds.

### CrazyGames (manual, o agente prepara)
- Primeiro envio sem SDK (`none`), para o Basic Launch. O agente gera `dist/crazygames.zip`, as imagens e `checks/crazygames.md` com os textos.
- Só depois de o jogo ser convidado para o Full Launch: implemente `src/platforms/crazygames.js`, rode de novo toda a verificação e reenvie.
- **Não aceite exclusividade** em nenhum portal sem decisão sua.

## 8. O que o agente nunca faz sozinho
Criar contas, aceitar termos, publicar ou despublicar em portal, gastar dinheiro, ou commitar segredos. Para tudo isso, ele para e pede para você.
