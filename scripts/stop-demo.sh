#!/usr/bin/env bash
# Остановка демо Доступная поездка: bash scripts/stop-demo.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/stop-tunnel.sh >/dev/null 2>&1 || true
docker compose down
echo "«Доступная поездка» остановлена."
