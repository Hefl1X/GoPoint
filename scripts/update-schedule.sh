#!/usr/bin/env bash
set -euo pipefail
# Относительные пути архивов указываются от каталога вызова.
root="$(cd "$(dirname "$0")/.." && pwd)"
exec uv run --project "$root/server" --locked --directory "$PWD" env PYTHONPATH="$root/server" python -m tools.update_schedule "$@"
