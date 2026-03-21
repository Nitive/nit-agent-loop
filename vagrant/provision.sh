#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

delta_version="0.18.2"
vagrant_home="/home/vagrant"
codex_dir="$vagrant_home/.codex"

install_base_packages() {
  apt-get update
  apt-get install -y --no-install-recommends \
    bash \
    bat \
    ca-certificates \
    curl \
    git \
    jq \
    less \
    openssh-client \
    openssh-server \
    openssl \
    ripgrep \
    socat \
    sudo \
    vim \
    xz-utils \
    yq
}

install_delta() {
  local arch
  arch="$(dpkg --print-architecture)"

  case "$arch" in
    amd64|arm64)
      ;;
    *)
      echo "Unsupported architecture for git-delta: $arch" >&2
      exit 1
      ;;
  esac

  curl -fsSL -o /tmp/git-delta.deb \
    "https://github.com/dandavison/delta/releases/download/${delta_version}/git-delta_${delta_version}_${arch}.deb"
  apt-get install -y /tmp/git-delta.deb
  rm -f /tmp/git-delta.deb
}

install_mise() {
  install -dm 755 /etc/apt/keyrings
  curl -fSs https://mise.jdx.dev/gpg-key.pub -o /etc/apt/keyrings/mise-archive-keyring.asc
  cat <<'EOF' > /etc/apt/sources.list.d/mise.list
deb [signed-by=/etc/apt/keyrings/mise-archive-keyring.asc] https://mise.jdx.dev/deb stable main
EOF
  apt-get update
  apt-get install -y mise
}

setup_codex_files() {
  mkdir -p "$codex_dir"

  if [ -f /workspace/agent/.codex/config.toml ] && [ ! -f "$codex_dir/config.toml" ]; then
    install -m 600 /workspace/agent/.codex/config.toml "$codex_dir/config.toml"
  fi

  if [ -f /mnt/host-codex/auth.json ] && [ ! -f "$codex_dir/auth.json" ]; then
    install -m 600 /mnt/host-codex/auth.json "$codex_dir/auth.json"
  fi

  chown -R vagrant:vagrant "$codex_dir"
}

setup_shell() {
  usermod --shell /bin/bash vagrant

  cat <<'EOF' > "$vagrant_home/.bash_aliases"
eval "$(mise activate bash)"

alias ll='ls -lA'
alias workspace='cd /workspace'

set -o vi
EOF
  chown vagrant:vagrant "$vagrant_home/.bash_aliases"
}

run_as_vagrant() {
  sudo -u vagrant -H bash -lc "$1"
}

install_base_packages
install_delta
install_mise
setup_codex_files
setup_shell

run_as_vagrant '
set -euo pipefail
cd /workspace

git config --global core.pager delta
git config --global interactive.diffFilter "delta --color-only"
git config --global delta.navigate true

echo "Installing mise dependencies"
mise trust
mise install
eval "$(mise activate bash)"

export COREPACK_DEFAULT_TO_LATEST=0
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
mkdir -p ~/.local/bin
corepack enable

echo "Installing pnpm..."
pnpm config set store-dir ~/.pnpm-store --global
pnpm config set global-bin-dir ~/.local/bin --global

echo "Installing codex..."
pnpm install -g @openai/codex@$(pnpm info @openai/codex --json | jq -r .version)
'

if [ -f "$codex_dir/auth.json" ]; then
  echo "Codex auth copied into the guest."
else
  echo "Codex installed, but no auth.json was found on the host."
  echo "Run \"codex login\" inside the VM if you need authenticated access."
fi

echo "Vagrant guest is ready. Use \"vagrant ssh\" and then \"cd /workspace\"."
