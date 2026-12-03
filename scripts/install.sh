#!/usr/bin/env bash
set -euo pipefail

APP_NAME="visualizer-app"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL_DIR="${VISUALIZER_INSTALL_DIR:-$HOME/.local/opt/$APP_NAME}"
BIN_DIR="${VISUALIZER_BIN_DIR:-$HOME/.local/bin}"

mkdir -p "$INSTALL_DIR" "$BIN_DIR"
cp -a "$ROOT_DIR/dist" "$INSTALL_DIR/"
cp -a "$ROOT_DIR/src-tauri/target/release/visualizer-app" "$INSTALL_DIR/" 2>/dev/null || true
cat > "$BIN_DIR/$APP_NAME" <<EOF
#!/usr/bin/env bash
exec "$INSTALL_DIR/visualizer-app" "\$@"
EOF
chmod +x "$BIN_DIR/$APP_NAME"
printf 'Visualizer App instalado en %s\n' "$INSTALL_DIR"
printf 'Asegúrate de tener %s en PATH para ejecutarlo como: %s\n' "$BIN_DIR" "$APP_NAME"
