# Changelog

[Português (Brasil)](CHANGELOG.md) · English

## 0.5.25 (2026-11-28)

- The updates details page now preserves the most recent check result: a slow polling that returns later no longer reverts the version or the job status to stale values.
- Keep newer update-check results and job status when an older background request finishes later.

## 0.5.24 (2026-11-25)

- Detects stdout/stderr truncated by the host and explicitly rejects incomplete Docker command results; malformed JSON lines in `docker ps` and `docker images` now report the line number, instead of silently omitting containers or images.
- Reject Docker command results when the host reports truncated stdout/stderr; report malformed `docker ps` / `docker images` JSON lines instead of silently omitting containers or images.

## 0.5.23 (2026-11-23)

- The `tools/pre-execute` approval listener now becomes part of the plugin uninstall cleanup (`disposers`), ensuring that `dispose` and `ctx.effect` leave no residue, with the corresponding unit tests.
- Fixes the wording of the Portuguese and English READMEs about the read-only inspection fields (removes the claim of unimplemented environment variables) and about the approval scope (only `exec` and `stop`/`restart`/`rm` require confirmation, `start` is released directly); adds the `graceMs` configuration example, updates the test count in `docs/USAGE.en.md` and fixes the language-switch links and the update notes in `docs/REFERENCE.{pt,en}.md`.
- Track the `tools/pre-execute` approval listener disposer in `disposers` for clean `dispose`/`ctx.effect` teardown (with regression tests); align README claims with actual read-only inspect fields and `stop`/`restart`/`rm` approval scope; document `graceMs` and refresh `docs/USAGE.en.md` and `docs/REFERENCE.{pt,en}.md`.

## 0.5.22 (2026-11-20)

- Updates the shared updates component to 0.2.10, removing the floating reminder in the bottom-right corner across plugins and keeping the update control of the workbench and of the plugin details page.

- Now correctly interprets the `NetworkSettings.Ports` object of `docker inspect`, displaying IPv4/IPv6 and multiple port mappings, with compatibility with the existing array entry.

## 0.5.21 (2026-11-20)

- Fixes `docker_logs`, which discarded the container stderr and reported empty logs; keeps stdout and stderr and adds regression coverage for both flows.
- Preserve container stderr in `docker_logs` alongside stdout so application errors are no longer silently omitted or reported as empty logs.
- Syncs the shared updates component 0.2.9, fixing the cleanup of the cancel window and of the failed responses and ensuring that the old running coordinator takes over the fix when the system goes idle.

## 0.5.20 (2026-11-20)

- Updates the shared updates component to `the shared update library@0.2.7`: the floating "new version" notice card on the conversation page auto-dismisses after 15s without interaction (with automatic pause on hover, focus, opening the history or displaying the confirmation dialog; the successful installation notice auto-dismisses in 6s, while installation in progress, failure or restart requirement stay visible).
- Upgrade `the shared update library` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.5.19 (2026-11-20)

- Updates the shared updates component to `the shared update library@0.2.6`: end-to-end verified fixes for the overlap between the floating card and the calendar button, the immediate yield on the details/workbench page mount and the diagnostic text for `package-moved` / package manager errors, keeping the automatic refresh of expired checks and the `bundle-in-use` guidance.
- Upgrade `the shared update library` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages, alongside auto-refresh and `bundle-in-use` guidance.

## 0.5.18 (2026-11-18)

- Updates the shared updates component to `the shared update library@0.2.5`: removes duplicates in the footer of the details page of standalone installed plugins (keeping the Suite component delegation and the hot update cards in the conversation), completes the `bundle-in-use` guidance for the Suite already in use and automatically updates the metadata when the check expires or the remote version changes, eliminating the `check-first` stalls for good.
- Upgrade `the shared update library` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks without `check-first` stalls.

## 0.5.17 (2026-11-18)

- Updates the shared updates component to `the shared update library@0.2.4`: new actionable hot update reminder card on the conversation page, automatic check every 6 hours and, after a manual hot update, the option to enable idle automatic updates that include compatible minor versions.
- Upgrade `the shared update library` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.5.16 (2026-11-18)

- Syncs `the shared update library` 0.2.3: the update bar in the sidebar workbench footer stays hidden by default (zero height occupancy) and only shows a compact one-line strip when there is a compatible new version or an update in progress; the full update settings and the check point remain in the footer of the DSH "Plugins" details page.
- Sync `the shared update library` 0.2.3: keep the sidebar workbench update footer hidden by default when up-to-date, surfacing a single-line compact strip only for actionable updates or active jobs while retaining full controls in native Plugin Details.

## 0.5.15 (2026-11-18)

- Refines the Portuguese and English usage workflows around "read-only inspection and log collection → root cause analysis with the code → restart with validation after the host approval", with the three-step cycle and copy-ready natural language examples.
- Refine bilingual usage workflows around safe read-first container diagnosis, log root-cause analysis, and approval-gated lifecycle actions with copy-ready prompts.

## 0.5.14 (2026-11-18)

- The updates area gained, in its footer, subtle GitHub Star and issue feedback links that do not get in the way, and the Portuguese and English search keywords were expanded.
- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.5.13 (2026-11-18)

- Syncs `the shared update library` 0.2.1: restores the unified Suite bundle update (removing the migration to separate packages), keeping the hot reload in place and the automatic rollback on failure both for the Suite and for the standalone plugins.
- Sync `the shared update library` 0.2.1: restore unified Suite bundle updates (removing standalone conversion) while retaining in-place hot reload and automatic rollback.

## 0.5.12 (2026-11-18)

- Deep adaptation to DSH 0.2.2: adds manifestVersion 1 and bilingual locale metadata; migrates the cleanup to the Cordis 4 `ctx.effect`, honors `effectivePolicy` in the approval checks, fast-paths the hooks of the non-Docker tools and marks the read-only tools as concurrency-safe.
- Deeply adapt to DSH 0.2.2: add manifestVersion 1 and bilingual locale metadata; migrate cleanup to Cordis 4 `ctx.effect`, honor `effectivePolicy` in approval checks, fast-path non-Docker tool hooks, and mark read-only tools concurrency-safe.

## 0.5.11 (2026-11-17)

- Check and install compatible versions separately on the native plugin details page. Automatic installation is off by default and can be enabled for this plugin to apply stable patches while idle.
- Check and install compatible versions separately from the native plugin details. Automatic installation is off by default. Enable it for this plugin to apply stable patches while idle.

## 0.5.10 (2026-11-14)

- Compatibility with DSH 0.2.2-rc.3: the minimum host version declaration is raised to 0.2.2-rc.3; the runtime code does not change.
- Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.5.9 (2026-11-04)

- Syncs the shared interface: the embedded surfaces inherit the host background color, the input fields follow the theme, the empty states keep a readable width and the newer DSH versions can display the plugin settings icon.
- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.


## 0.5.8 (2026-11-03)

- Failures distinguish daemon, permission, CLI, missing container, port conflict and timeout, each one with the next step; empty containers and logs gain an explanation.
- Failures distinguish daemon, permission, CLI, missing container, port conflict and timeout with next steps; empty containers and logs are explained.

## 0.5.7 (2026-10-30)

- Reorganizes the Portuguese and English landing pages: purpose, three-step flow diagram, installation entry point and operation examples; the detailed configuration and the limits stay in the full reference.
- Keeps the download statistics, the independent update choice, the issue feedback and the contribution entry point; the original cover and the execution functions are preserved.
- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.


## 0.5.6 (2026-10-30)

- The native plugin list and the details page gained a brand icon generated especially for CloudPilot: large avatar, distinct function emblem, transparent padding and readability at 30 / 36 px; the original cover was kept.
- Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.


[Back to the introduction](README.md) · [Usage instructions](docs/USAGE.md) · [Validation record](docs/VALIDATION.md)

## 0.5.5 (2026-10-29)

- Completes the Portuguese and English usage workflows: preparation, entry point, concrete operation and result checking; adds the lifetime npm download badge and keeps the monthly count.
- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.5.4 (2026-10-29)

- Syncs the short descriptions of the repository and of npm, the Portuguese and English READMEs and the feedback entries; this release is documentation and package metadata only.
- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.5.3 (2026-10-27)

- Fixes the mix between the old and the new update controls during batch updates: the original page, the drafts and the installation protection are preserved, and the old controller is taken over when the system goes idle, keeping compatibility with the old entries.

## 0.5.2 (2026-10-27)

- The update controls move to the footer of the existing workbench or of the native plugin details page; the history and the update options are expanded in place, and the menu and the standalone update page are removed.
- Keeps the operations and the drafts of the original page, with the automatic installation off by default; confirms before installing and pauses when there are unsaved changes or running tasks.

## 0.5.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite. Confirm whole-Suite update scope before opening its controls.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.5.0 (2026-10-26)

- Add this plugin’s own update controls and independent preferences. Automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.4.3（2026-10-26）

- The confirmation gates read the effective approval policy of the current host session; in never mode the execution is denied with actionable options instead of being reported as a user rejection, and the self-test shows the same state. The default gates stay enabled.
- Windows regression: 41 tests passed and 0 skipped; the host and what remained unverified are in [this round's record](docs/validation-0.4.3.md).

## 0.4.2（2026-10-17）

- Adds `publishConfig.access: "public"`: keeps the consistency with the other scoped packages and avoids the publish failure caused by the default `restricted` access level (no impact on the runtime behavior).
## 0.4.1 (2026-10-05)

- Fixes the PTC SDK generation on older DSH versions, which did not support array constraints; the argv remains limited to 128 items and to the total length before execution, preserving the exact arguments and the approval.

## 0.4.0 (2026-10-05)

- `docker_exec` gains the exact arguments array in argv, fixing empty arguments, adjacent quotes and escapes; it rejects unterminated commands and handles the cancellation before starting. The argv also displays the full approval content.

## 0.3.4 (2026-09-28)

- Updates the compatibility declaration with the official host 0.2.0-rc.1 and the joint loading check; the runtime code does not change. The scope of the check is in the [validation record](docs/VALIDATION.md).

## Earlier changes

The full history is in the [GitHub commit records](https://github.com/STARDUSTLC666/mcode-docker/commits/master).
