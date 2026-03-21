# Nit Sandbox Documentation

The `nit` CLI provides a `sandbox` command designed to create, configure, and manage a Docker-based development environment that mirrors the host user's permissions and provides a secure, extensible workspace.

## Architecture

The sandbox system is built around three core components:
1.  **Configuration (`nit.yaml`)**: A declarative file where users list extensions in the exact order they should be loaded.
2.  **Extension System**: A TypeScript-based plugin architecture with built-in extensions under `src/extensions/builtin/<name>/index.ts` and optional project-local extensions loaded from `from:` globs.
3.  **Orchestration**: Automated generation of Docker resources followed by container lifecycle management.

## Core Features

### 1. Identity Mapping
To ensure seamless file sharing between the host and the container, the sandbox automatically detects the host user's **UID** and **GID**. It then generates a `Dockerfile` that:
- Cleans up any conflicting system users/groups.
- Creates an `ubuntu` user matching the host's identity.
- Configures passwordless `sudo` for the container user.

### 2. Networking & Proxy
The sandbox supports a restricted egress model via the `squid` extension:
- **Allowed URLs/IPs**: Declared on the `builtin:squid` extension entry and compiled into Squid ACLs.
- **Automatic Routing**: The Squid extension provisions a proxy container and updates the agent service with standard `HTTP_PROXY` environment variables and a health-checked dependency.

### 3. TypeScript Extensions
Extensions are implemented as TypeScript objects that implement a shared `Extension` interface. Each extension can:
- Mutate the generated `docker-compose.yaml` object directly.
- Append Docker build steps to the `installation` or `configuration` phases.
- Append shell commands to the generated `start.sh` script via the `start` phase.
- Copy any supporting files from inside its own directory into `.nit/sandbox/`.

#### Available Extensions:
- **`builtin:nodejs`**: Installs Node.js LTS inside the image and prepares `pnpm`.
- **`builtin:kitty`**: Installs terminal support (`kitty`, `kitty-terminfo`) and sets the `TERM` variable.
- **`builtin:codex`**: Installs Codex during container startup.
- **`builtin:squid`**: Provisions the Squid proxy service and network configuration.

## Implementation Details

### File Generation
When `nit sandbox` is executed:
1.  **Parse `nit.yaml`**: Uses a real YAML parser and normalizes extension entries.
2.  **Load Extensions**: Resolves built-ins and expands any `from:` globs in config order.
3.  **Generate `.nit/sandbox/`**:
    - **`Dockerfile`**: Constructed from `installation` and `configuration` phases to keep slow layers stable.
    - **`start.sh`**: Composed from shared startup logic plus extension `start` blocks.
    - **`docker-compose.yaml`**: Configures services, volumes, networks, and build arguments.
    - **`.gitignore`**: Written to `.nit/.gitignore` so generated files stay untracked.
    - **Extension assets**: Written under `.nit/sandbox/` as needed, for example `.nit/sandbox/squid/`.

### Process Flow
The command follows a "Generate -> Build -> Enter" lifecycle:
1.  Writes all configuration files to `.nit/sandbox/`.
2.  Verifies Docker is running with Linux user namespaces enabled.
3.  Executes `docker compose up -d --build` to ensure the environment is fresh.
4.  Executes `docker compose exec agent bash` to drop the user directly into an interactive shell.

## Example `nit.yaml`

```yaml
extensions:
  - name: builtin:codex
  - name: builtin:kitty
  - name: builtin:squid
    allowed_ips:
      - 127.0.0.1
      - 10.0.0.0/8
    allowed_urls:
      - host.docker.internal
      - .chatgpt.com
      - .openai.com
      - .github.com
      - .githubusercontent.com
      - .npmjs.org
      - .registry.npmjs.org
      - .nodejs.org
      - .pypi.org
      - .pythonhosted.org
      - .mise.jdx.dev
      - .ubuntu.com
      - .archive.ubuntu.com
      - .security.ubuntu.com
  - from: ./extensions/*
```
