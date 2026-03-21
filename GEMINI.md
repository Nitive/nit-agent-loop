# Gemini Instructions for nit-agent-loop

This file provides foundational mandates for Gemini CLI when working in this repository. These instructions take precedence over general defaults.

## Project Overview
`nit-agent-loop` is a TypeScript-based Terminal User Interface (TUI) application built with React and Ink. It serves as a management tool for Plane (project management platform) integrations, specifically focusing on webhook handling and configuration.

### Key Technologies
- **UI Framework:** React with [Ink](https://github.com/vadimdemedes/ink) for TUI components.
- **Database:** Local SQLite using `node:sqlite` (DatabaseSync) and [Kysely](https://kysely.dev/) for type-safe queries.
- **Runtime:** Node.js (ESM).
- **Tooling:** `tsx` for running source, `vitest` for testing, `pnpm` for package management.
- **Environment:** Docker-based development agent (see `agent/` directory).

## Foundational Mandates

### 1. Directional Precedence
- **Instructional Source:** Always refer to `AGENTS.md` for detailed coding standards, project structure, and development workflows. The guidelines in `AGENTS.md` are active mandates.
- **Task Verification:** A task is not complete until `make test` (or `make build` for non-logic changes) passes successfully.

### 2. Development & Build Commands
Use the `Makefile` as the primary interface for all development tasks:
- `make install`: Install dependencies via pnpm.
- `make start`: Run the application from source.
- `make build`: Compile TypeScript.
- `make test`: Run the full test suite.
- `make lint-fix` / `make format`: Automatically fix linting and formatting issues.
- `make agent`: Start the Dockerized development agent environment.

### 3. Architecture & Conventions
- **Asynchronous FS:** Use `node:fs/promises` exclusively. Avoid sync filesystem calls except for the initial SQLite database open if necessary.
- **Data Integrity:** Ensure the `data/` directory exists (`defaultDataDir` in `src/db/database.ts`) before database operations.
- **Reactivity:** Follow the established pattern in `src/db/reactivity.ts` for database-driven UI updates.
- **Naming:** Use `kebab-case` for files/directories. Use `PascalCase` for React components.

### 4. Testing Standards
- **Location:** Tests reside in `src/**/__tests__` or alongside source as `*.test.ts(x)`.
- **Helpers:** Use `src/test-helpers/` for app initialization and cleanup.
- **UI Testing:** Use `waitForStableFrame()` and `writeInput()` when testing Ink components to prevent race conditions.
- **Isolation:** Tests must use temporary paths for database files to ensure isolation.

### 5. Interaction Patterns
- **Terminal Diffs:** When providing diffs in chat, use `delta --color-only`. When inspecting files, prefer `batcat` if available in the environment.
- **Commit Style:** Use short, imperative subjects (e.g., "Add webhook validation logic").

## AGENTS.md Integration
If there is any conflict between this file and `AGENTS.md`, `AGENTS.md` contains the more granular technical specifications for the codebase and should be followed.
