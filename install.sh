#!/bin/bash
# Install Repatch - Autonomous Bug Fixing Agent
# Usage: curl -fsSL https://raw.githubusercontent.com/Sagar-024/Repatch/main/install.sh | bash

set -e

VERSION="${1:-latest}"
INSTALL_DIR="${REPATCH_INSTALL_DIR:-$HOME/.repatch/bin}"

echo "Installing Repatch..."

mkdir -p "$INSTALL_DIR"

# Determine download URL
BASE_URL="https://github.com/Sagar-024/Repatch/releases/download"
if [ "$VERSION" = "latest" ]; then
    VERSION=$(curl -s https://api.github.com/repos/Sagar-024/Repatch/releases/latest | grep '"tag_name":' | sed -E 's/.*"([^"]+)".*/\1/')
fi

# Detect OS
OS=$(uname -s | tr '[:upper:]' '[:lower:]')
case "$OS" in
    linux)  BINARY="repatch-linux" ;;
    darwin) BINARY="repatch-macos" ;;
    *) echo "Unsupported OS: $OS"; exit 1 ;;
esac

DOWNLOAD_URL="$BASE_URL/$VERSION/$BINARY"
OUTPUT_PATH="$INSTALL_DIR/repatch"

echo "Downloading Repatch $VERSION for $OS..."
curl -fsSL "$DOWNLOAD_URL" -o "$OUTPUT_PATH"
chmod +x "$OUTPUT_PATH"

# Add to PATH
SHELL_RC=""
case "$SHELL" in
    */zsh) SHELL_RC="$HOME/.zshrc" ;;
    */bash) SHELL_RC="$HOME/.bashrc" ;;
    */fish) SHELL_RC="$HOME/.config/fish/config.fish" ;;
esac

if [ -n "$SHELL_RC" ] && ! grep -q "$INSTALL_DIR" "$SHELL_RC" 2>/dev/null; then
    echo "export PATH=\"$INSTALL_DIR:\$PATH\"" >> "$SHELL_RC"
    echo "Added $INSTALL_DIR to PATH in $SHELL_RC"
    echo "Run 'source $SHELL_RC' or restart your terminal"
else
    echo "$INSTALL_DIR already in PATH"
fi

echo ""
echo "Repatch installed successfully!"
echo "Run 'repatch --help' to get started."