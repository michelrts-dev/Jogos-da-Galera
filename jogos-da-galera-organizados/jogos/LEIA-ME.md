# Três jogos prontos para postar

| Pasta | Nome em português | Nome em inglês (nos portais) |
|---|---|---|
| `fio-diario` | Fio | Thread Link |
| `porta-errada` | Porta Errada | Wrong Door |
| `carreto` | Carreto Impossível | Impossible Move |

Cada pasta tem duas partes:

- `postar/`: o que você sobe nos portais.
  - `itch.zip`, `newgrounds.zip` e `crazygames.zip`: o jogo empacotado para cada portal (cada um abre direto no navegador).
  - `capas/`: imagens de capa no tamanho de cada portal (o nome do arquivo diz o portal e o tamanho).
  - `videos/`: vídeos de prévia do CrazyGames, em paisagem e em retrato, sem som.
  - `crazygames.md` e `newgrounds.md`: título, descrições em inglês e português, categoria e tags para colar nos formulários.
- `projeto/`: o código completo, com testes, briefs (`BRIEF.md`, `PUBLICAR.md`) e capturas de tela das verificações em `checks/`.

## Antes de postar o Fio ou o Carreto

Os dois têm rodada diária numerada a partir da data de lançamento, hoje marcada como 15/12/2026.
No dia em que for postar, dentro de `projeto/` (precisa do Node 20 ou mais novo):

    npm run launch

Isso põe o #1 no dia de hoje e refaz os zips em `projeto/dist/`. Para refazer capas e vídeos (precisa do Playwright e do ffmpeg):

    npm run media

O Porta Errada não tem rodada diária e pode ser postado como está.

## Ordem sugerida (do PUBLICAR.md)

1. itch.io com página restrita, para testar com amigos e no seu celular.
2. CrazyGames, Basic Launch (7 a 21 dias, até 500 partidas): é onde saem os números.
3. itch.io público e Newgrounds depois.
