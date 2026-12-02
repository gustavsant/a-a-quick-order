#!/usr/bin/env bash
# Inicia o servidor do restaurante (Linux/macOS). Na primeira vez instala e compila.
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "O Node.js não está instalado. Baixe a versão LTS em https://nodejs.org"
  exit 1
fi

if ! node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"; then
  echo "Este sistema precisa do Node.js 22.13 ou mais novo (instalado: $(node -v))."
  echo "Baixe a versão LTS em https://nodejs.org"
  exit 1
fi

if [ ! -f dist/server.mjs ]; then
  echo "Primeira execução: instalando e preparando o sistema (precisa de internet)..."
  [ -d node_modules ] || npm install --no-audit --no-fund
  npm run build
fi

exec node dist/server.mjs --port "${PORT:-3000}" --open
