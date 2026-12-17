#!/usr/bin/env bash
# Empacota o jogo para um portal. Uso: scripts/package.sh itch|newgrounds|crazygames
# Link do jogo no portal (opcional, só depois de publicar): SHARE_URL=https://... scripts/package.sh itch
set -euo pipefail

dest="${1:-}"
case "$dest" in
  itch|newgrounds|crazygames) ;;
  *) echo "uso: $0 itch|newgrounds|crazygames" >&2; exit 1 ;;
esac

cd "$(dirname "$0")/.."

# Data de lançamento no futuro deixaria o puzzle do dia parado no #1 até ela chegar.
launch=$(sed -n "s/^export const LAUNCH_DATE = '\([0-9-]*\)'.*/\1/p" src/config.js)
[ -n "$launch" ] || { echo "ERRO: LAUNCH_DATE não encontrada em src/config.js" >&2; exit 1; }
if [[ "$launch" > "$(date +%F)" ]]; then
  echo "ERRO: LAUNCH_DATE ($launch) ainda não chegou; até lá o puzzle do dia ficaria parado no #1. Rode npm run launch no dia de postar." >&2
  exit 1
fi

out="dist/$dest"
zipfile="$PWD/dist/$dest.zip"
rm -rf "$out" "$zipfile"
mkdir -p "$out"

cp index.html "$out/"
cp -r src "$out/"
[ -d vendor ] && cp -r vendor "$out/"

# Todos os destinos rodam sem SDK por enquanto (CrazyGames entra no Basic Launch sem SDK).
share_url="${SHARE_URL:-}"
case "$share_url" in *\'*|*\\*) echo "SHARE_URL não pode ter aspas simples nem barra invertida" >&2; exit 1 ;; esac
cat > "$out/platform.config.js" <<EOF
// Gerado por scripts/package.sh para o destino $dest.
export default 'none';
export const SHARE_URL = '$share_url';
export const SIMULATE_ADS = false;
EOF

(cd "$out" && zip -qr "$zipfile" .)

# Conferências: falha com mensagem clara se algo não bater.
fail() { echo "ERRO ($dest): $1" >&2; exit 1; }
unzip -tq "$zipfile" > /dev/null || fail "o zip não abre"
listing="$(unzip -Z1 "$zipfile")"
grep -qx 'index.html' <<< "$listing" || fail "index.html não está na raiz do zip"
if grep -Eq '(^|/)(node_modules|test|tests|e2e|checks|\.git)(/|$)|(^|/)\.env' <<< "$listing"; then
  fail "o zip tem arquivo que não devia (node_modules, testes, .git ou .env)"
fi
grep -qx 'platform.config.js' <<< "$listing" || fail "platform.config.js não está na raiz do zip"
size=$(stat -c %s "$zipfile")
[ "$size" -lt $((5 * 1024 * 1024)) ] || fail "zip com $size bytes, acima de 5 MB"

echo "ok  dist/$dest.zip  $(( size / 1024 )) KB, $(wc -l <<< "$listing") arquivos"
