#!/usr/bin/env bash
set -euo pipefail

APP_NAME="visualizer-app"
INSTALL_DIR="${VISUALIZER_INSTALL_DIR:-$HOME/.local/opt/$APP_NAME}"
BIN_DIR="${VISUALIZER_BIN_DIR:-$HOME/.local/bin}"
rm -rf "$INSTALL_DIR"
rm -f "$BIN_DIR/$APP_NAME"
printf 'Visualizer App desinstalado del ámbito de usuario.\n'
