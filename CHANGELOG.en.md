# Changelog

All notable changes to this suite.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.2] - 2026-11-30

### Added

- Package versions aligned with the suite (`0.1.2`).
- Plugin changelogs translated to English, and the code-security third-party notice in pt-BR.

- Full English documentation next to the Portuguese one: `README.en.md`,
  `docs/PORTING.en.md`, `examples/README.en.md` and one Skill per plugin
  (`skills/<plugin>-en`).

## [0.1.1] - 2026-11-30

### Fixed

- The Docker approval gate now tells the truth when the session defines no policy: the
  gate asks and the confirmation happens in the conversation. The ❌ that suggested a
  failure is gone from `docker_health`, and the "next step" text only shows up when the
  policy really is `never`.

## [0.1.0] - 2026-11-30

### Added

- First release of the suite: four local MiniMax Code plugins — SQL, Redis, Docker and
  Code Security — each with a stdio MCP server and a usage Skill.
- Shared runtime: simulated host (`runtime/src/host.ts`) and MCP server
  (`runtime/src/mcp.ts`) with protocol negotiation, `roots/list` and per-tool timeout.
- Self-contained packaging with esbuild, a MiniMax Plugin V1 conformance validator and
  an installed-package verifier.
- Configuration in `~/.mcode-suite/<plugin>.json`, with an importer for an existing
  profile (`scripts/migrate-profile-config.mjs`).
- Images: suite brand, per-plugin covers and banners, and SVG workflow diagrams
  (light/dark, desktop/mobile).
