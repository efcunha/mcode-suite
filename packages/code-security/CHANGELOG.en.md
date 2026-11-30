# Changelog

[Português (Brasil)](CHANGELOG.md) · English

## 0.10.5 (2026-11-28)

- The updates detail page now preserves the most recent check result: a slow poll that returns later no longer reverts the version or the task status to older values.
- Keep newer update-check results and job status when an older background request finishes later.

## 0.10.4 (2026-11-25)

- Limits policy loading and glob sizes, fixes the false match of literal characters, enforces limits on diff/path parsing and verifies the identity of the files of the open scan states.
- Bound policy loading, compile literal-safe policy globs, cap diff/path parsing, and verify opened scan-state identity.


## 0.10.3 (2026-11-25)

- When scanning source code, dependency manifests and incremental reviews, verifies the file identity before and after reading them and the workspace boundaries, rejects external links substituted during the scan and explicitly reports incomplete coverage.
- The directory traversal is now done item by item, with a limit on visited items in very large directories; the dependency scan keeps returning incomplete coverage for non-existent targets.
- The compilation of the security policy globs now uses a bounded LRU cache, reducing the cost of repeated matches and applying the new rules as soon as the policy changes.
- Verify file identity and workspace boundaries before consuming source, dependency, and incremental-review documents; reject substituted external links and report incomplete coverage.
- Stream directory traversal with a visit budget, and retain incomplete results for missing dependency-scan targets.
- Cache compiled policy globs with a bounded LRU while applying policy edits immediately.

## 0.10.2 (2026-11-24)

- The workbench top bar gained the **"Remove from project list"** action with a confirmation dialog (`remove-workspace`): it removes the workspace entry from `workspaces.json`, stops the scans in progress and turns off the automatic checks, never deleting the source files from disk.
- After the removal or the external move of a workspace directory, the list update, the window return (`focus` / `visibilitychange`) and the lightweight 8-second sync hide the invalid directory and switch to an existing workspace; before the scan, a click returns the structured `404 workspace_missing` with the automatic cleanup, and the manual removal before the scan also works.
- Add a header **Remove from project list** action (`remove-workspace`) with confirmation dialog that removes the workbench catalog entry, stops active jobs, and disables auto-checks without deleting local source files.
- Auto-hide deleted or moved workspace folders on list refresh, window focus/visibility return, and lightweight 8s sync, returning structured `404 workspace_missing` on stale open and cleanly switching to remaining live workspaces.

## 0.10.1 (2026-11-23)

- Fixes the origin validation of the desktop workbench: it releases exactly the DSH Desktop origin `Origin: dsh-app://app` (with `Sec-Fetch-Site` exemption), while keeping the requirement of the dedicated header and of the JSON format and returning HTTP 403 for cross-origin or invalid origins.
- Unifies the construction of the request paths in the workbench frontend (`new URL(..., document.baseURI)`) and the clipboard copy fallback (`W.writeClipboardText`); fixes the contradiction in the description of the fail-closed behavior of `--attr-source` in old Git, lists the 8 plugin configuration keys in full in the documentation and in `cordis.patch.yml` and updates the reference and workbench documents.
- Fix DSH Desktop workbench compatibility by exempting exact `Origin: dsh-app://app` (both `Origin` and `Sec-Fetch-Site`) while keeping action-header/JSON checks and returning HTTP 403 for cross-origin or malformed origins.
- Standardize frontend fetch URL resolution via `new URL(..., document.baseURI)` and clipboard copy fallback via `W.writeClipboardText`; align `--attr-source` docs with fail-closed behavior, document all 8 `cordis.patch.yml` config keys, and update reference/workbench docs.

## 0.10.0 (2026-11-22)

- **New default workbench view "Precision Radar Instrument (OP-SEC Hardware Instrument Cockpit)"**:
  - The "Scan results" panel now displays by default an instrument cluster inspired by Braun / Teenage Engineering: warm ceramic bezel (that smoothly adapts to dark anodized slate on the dark host), recessed dark-olive OLED screen (security posture gauge on the left, total/new counts, scope and rule telemetry; on the right the **24-dot clickable LED radar matrix**, where clicking any lit LED takes you straight to the code microscopy bay below).
  - New control row with 3D mechanical keys with physical actuation (`Todos / Crítico / Alto / Médio / Baixo / Novos` filter keys with a per-LED indicator, `▶ Verificar código` in live red, `Reverificar correções`, `◀ Anterior / Próxima ▶` to navigate) and a **code microscopy bay** (`arquivo:linha` badge, code excerpts with the flaw highlighted, CWE remediation recommendations and mechanical action keys), with a toggle key to go back to the classic two-column view on top via **`Instrumento / Lista`**.
  - Fixes the overlap between the project selector and the tabs in the top bar in narrow medium windows of `1280×800`, fully preserving the narrow-screen adaptation and the dialogs from version `0.9.7`.
  - Full update of the 5-step `? Guia` guide (`CoachmarkTour`), of the usage flow documents in Portuguese and English, of the workflow SVGs and of the README artwork.
- **New Default OP-SEC Hardware Instrument Cockpit View**:
  - **Findings** now defaults to a Braun / Teenage Engineering inspired hardware cockpit: warm ceramic bezel (auto-adapting to anodized dark slate in dark mode), recessed dark-olive OLED telemetry display (Security Posture gauge, live scope & active rule telemetry, plus an interactive **24-dot LED Scan Matrix** where clicking any lit LED selects that finding immediately), 3D mechanical severity filter & transport keycaps (`▶ Scan code`, `Recheck fixes`, `◀ Prev / Next ▶`), and a **Code Microscope Inspection Bay** with fault-highlighted code slices, CWE remediation guidance, and 1-click actions — with a compact **`Cockpit / List`** toggle to return to classic split view anytime.
  - Eliminated header tab / project-selector overlap at `1280×800` viewports while preserving `0.9.7` narrow-panel responsiveness.
  - Updated the 5-step `? Tour`, Portuguese/English usage flows, workflow SVGs, and README artwork.

## 0.9.7 (2026-11-21)

- Fixes the project selector squeezing the action buttons in the narrow workbench and cutting off the update/appearance controls of the visible area; the scan button wraps onto a new line in small windows and keeps a usable width.
- The confirmation dialog of the security workbench uses the viewport-width layout, avoiding the dependency buttons and the actions being cut off at the edges.
- Fix the security workbench header overflowing narrow host panels: project selection, scan actions and appearance controls now wrap into visible rows.
- Size the unsaved-settings confirmation dialog to the narrow viewport so its actions remain visible.

## 0.9.6 (2026-11-20)

- Updates the shared update component to 0.2.10, removing the floating reminder in the bottom-right corner between plugins and keeping the update control of the workbench and of the plugin detail page.

- When reading source code, dependencies and diffs in blocks, revalidates the real byte budget and the cancellation; external evidence and diagnostics are masked before being truncated, preserving the fingerprints of the already existing baselines.

## 0.9.5 (2026-11-20)

- Updates the shared update component to 0.2.9: a cancellation that arrives during the final idle check no longer starts the plugin update; the cleanup of the early cancellation and of the failure response flow was completed. The scan rules, the permissions and the data format remain compatible.


- Fixes the case in which an explicit scan/dependency target read files outside the workspace through parent directory junctions or out-of-bounds paths; the file read or the state write is refused before it happens, preserving the absolute paths inside the workspace and the normal path collapsing.

## 0.9.4 (2026-11-20)

- Updates the shared update component to `the shared update library@0.2.7`: the floating "new version" reminder card on the conversation page collapses on its own after 15s without interaction (with an automatic pause on hover, focus, opening the history or showing the confirmation dialog; the successful installation notice collapses in 6s, while installation in progress, failure or restart requirement stay visible).
- Upgrade `the shared update library` to `0.2.7`: auto-dismiss idle update reminder cards after 15s and silent complete cards after 6s while pausing on hover/focus/notes/dialogs and keeping active, failed, or restart-required cards pinned.

## 0.9.3 (2026-11-20)

- Updates the shared update component to `the shared update library@0.2.6`: end-to-end verified fixes for the overlap between the floating card and the calendar button, the immediate yield on the detail/workbench page mount and the error diagnostic text of `package-moved` / package manager, keeping the automatic refresh of expired checks and the `bundle-in-use` guidance.
- Upgrade `the shared update library` to `0.2.6`: E2E-verified fixes for floating Calendar FAB clearance, immediate reminder yield on native detail/workbench mount, and clearer `package-moved` / package-manager error messages, alongside auto-refresh and `bundle-in-use` guidance.

## 0.9.2 (2026-11-20)

- In fallback dialogs, the submenus consume the Escape key first, avoiding the accidental closing of the outer form.
- Let nested controls consume Escape before closing a fallback dialog.

## 0.9.1 (2026-11-19)

- Fixes the focus loss caused by the remounting of the workbench dialogs and fallback controls; the occlusion scenario reported in issue #2 still needs valid reproduction data, and this version is not declared as the confirmed fix for that problem.
- Preserve modal/control identity and focus. The separately reported occlusion scenario still needs reproduction details.

## 0.9.0 (2026-11-18)

- **Workbench UI v3 + 13 bright themes for the workbench + 8 dual-layer font pairings (Latin + CJK)**:
  - Unified 48px single-row header, sliding tab indicator, resizable and remembered split panes, theme-tinted shimmer skeletons and quick actions on row hover (copy location / open file).
  - Expansion to **13 bright themes** (`harness`, `cream`, `claude`, `pixel8bit`, `mint`, `glass`, `eink`, `blueprint`, `risograph`, `win98`, `songhui`, `frutiger`, `gazette`) and **8 dual-layer font pairings validated on Windows**, with `arcade` (YouYuan Mono) as default and an independent `[data-dsh-font]` selector, synced across the menus and dialogs in floating layers.
  - Safely escapes the colon-containing selectors generated by `React.useId()` in the `CoachmarkTour`.
- **Workbench UI v3 + 13 Bright Themes + 8 Dual-Layer Latin/CJK Font Pairings**:
  - Unified 48px single-row header, sliding tab indicator, persistent resizable split panes, theme-tinted shimmer skeletons, and row hover quick actions (Copy location / Open file).
  - Expanded to **13 bright presets** (`harness`, `cream`, `claude`, `pixel8bit`, `mint`, `glass`, `eink`, `blueprint`, `risograph`, `win98`, `songhui`, `frutiger`, `gazette`) and **8 Windows-verified dual-layer font pairings** with `arcade` (YouYuan Mono) as default and independent `[data-dsh-font]` switcher synced across portaled menus and dialogs.
  - Safely escape colon-containing `React.useId()` selectors in `CoachmarkTour`.

## 0.8.7 (2026-11-18)

- Updates the shared update component to `the shared update library@0.2.5`: removes the duplicates in the footer of the detail page of individually installed plugins (keeping the delegation of the bundle components and the hot update cards in the conversation), completes the `bundle-in-use` guidance for the bundle already in use and automatically updates the metadata when the check expires or the remote version changes, eliminating the `check-first` stalls for good.
- Upgrade `the shared update library` to `0.2.5`: deduplicate standalone native plugin detail footers while keeping Suite delegation and in-chat reminder cards, surface clear `bundle-in-use` guidance, and automatically refresh expired update checks without `check-first` stalls.

## 0.8.6 (2026-11-18)

- Updates the shared update component to `the shared update library@0.2.4`: new one-click hot update reminder card on the conversation page, automatic check every 6 hours and, after a manual hot update, the option to enable the idle automatic updates that include compatible minor versions.
- Upgrade `the shared update library` to `0.2.4`: add an actionable in-chat hot-update reminder card, 6-hour background update checks, compatible minor+patch idle auto-updates, and a post-update opt-in prompt.

## 0.8.5 (2026-11-18)

- **Coachmark tour with interactive spotlight + self-orienting arrow**: new `? Guia` button in the top bar, with a discreet guided visit on the first entry in the workbench (recorded in `localStorage` when skipped or completed, so it does not bother again), real spotlight over the button, arrow that flips automatically at the viewport edges, navigation with `←`/`→`/`Esc` and one-click copy of the conversation command inside the balloon; the static workflow block, which took up height, was removed.
- **Interactive Spotlight + Directional Arrow Coachmark Tour**: add a header **? Tour** trigger with one-time non-intrusive first-visit onboarding (`localStorage` persisted), live target spotlighting, auto-flipping directional arrows, keyboard `←`/`→`/`Esc` navigation, and inline 1-click prompt copy, replacing the static collapsible workflow box.

## 0.8.4 (2026-11-18)

- Syncs `the shared update library` 0.2.3: the update bar in the footer of the sidebar workbench stays hidden by default (zero height) and only shows a compact single-line strip when there is a new compatible version or an update in progress; the full update settings and the check point remain in the footer of the DSH "Plugins" detail page.
- Sync `the shared update library` 0.2.3: keep the sidebar workbench update footer hidden by default when up-to-date, surfacing a single-line compact strip only for actionable updates or active jobs while retaining full controls in native Plugin Details.

## 0.8.3 (2026-11-18)

- The unscanned project empty state now has the main "Scan code" / "Check changes" buttons, the finding cards gain the "Copy fix prompt" action with one click, and the collapsible four-step guide of the security inspection cycle was completed with scenario commands.
- Add inline **Scan code** and **Check changes** primary CTAs inside unscanned project states, contextual **Copy fix prompt** actions on finding cards, and a collapsible 4-step security workflow guide.

## 0.8.2 (2026-11-18)

- The update area gained subtle GitHub rating and issue feedback links in the footer, without getting in the way, and the search keywords in Portuguese and English were expanded.
- Add subtle, non-intrusive GitHub Star and issue feedback links in the update footer, and expand search keywords.

## 0.8.1 (2026-11-18)

- Syncs `the shared update library` 0.2.1: restores the unified update of the Suite package (removing the migration to separate packages), keeping the hot reload in place and the automatic rollback on failure for both the bundle and the individual plugins.
- Sync `the shared update library` to 0.2.1: restore unified Suite bundle updates (removing standalone conversion) while retaining in-place hot reload and automatic rollback.

## 0.8.0 (2026-11-18)

- Upgrade to Workbench UI v2 with deep adaptation to the original host `>=0.2.2-rc.3`: connects the host components on demand (`Button`, `Input`, `Checkbox`, `Menu`, `Modal`) keeping independent fallbacks for the tests, respects the clearances of the window chrome and of the sidebar and the drag exclusion areas of the floating layers, and supports the unload cleanup in hot reload via the Cordis 4 `ctx.effect`.
- New selector with five shared interface styles (native translucent, ivory paper, Claude in a warm book tone, 8-bit pixel, clean sky mint), with a light and translucent default, adaptation to a soft slate base in the dark mode of the host and real-time sync with the floating menus; micro-animations of small buttons and `prefers-reduced-motion` support.
- Upgrade to Workbench UI v2 for the original host `>=0.2.2-rc.3`: integrate lazy host UI primitives with standalone fallbacks, window-chrome clearances, overlay drag exclusions, and Cordis 4 `ctx.effect` unload cleanup.
- Add 5 synced `[data-dsh-style]` theme presets (`harness`, `cream`, `claude`, `pixel8bit`, `mint`) with airy daylight defaults, soft-slate dark mode adaptation, tactile button/icon micro-animations, and `prefers-reduced-motion` support.

## 0.7.14 (2026-11-17)

- The version and the updates scroll together with the active workbench content, so the expanded options leave room for the tool settings and the check results.
- Scroll the update controls with the active workbench tab so expanded options leave room for settings and findings.

## 0.7.13 (2026-11-17)

- Check and install compatible versions separately from the workbench. The automatic installation is off by default and can be enabled for this plugin to apply stable fixes while idle.
- Check and install compatible versions separately from the workbench. Automatic installation is off by default. Enable it for this plugin to apply stable patches while idle.

## 0.7.12 (2026-11-14)

- Compatibility with DSH 0.2.2-rc.3: the minimum host version declaration rises to 0.2.2-rc.3; the runtime code does not change.
- Support DSH 0.2.2-rc.3: raise the minimum host declaration to 0.2.2-rc.3; runtime code is unchanged.

## 0.7.11 (2026-11-06)

- The top of the results shows the time, the scope and the mode of the last check, explains the meaning of the saved records and of the "new" occurrences and prevents old reports from being read as newly discovered vulnerabilities after an update.
- The high entropy detection distinguishes SHA summaries with a digest field name, versioned usage identifiers and URL paths; the same content placed in credential fields or in unknown context still needs to be checked, and test directories are not automatically exempt.
- The private key baseline fingerprint is bound to the full material; replacing or adding a private key triggers a new warning and the report stays masked from beginning to end. The private key baselines of the old version, saved only by the BEGIN line, need to be checked once.
- Show saved scan time and scope, reduce structured public-metadata false positives, and bind private-key acceptance to full material without exposing it.

## 0.7.10 (2026-11-04)

- Syncs the shared interface: the embedded surfaces inherit the host background color, the input fields follow the theme, the empty states keep a readable width and the newer DSH versions can show the plugin settings icon.
- Align embedded surfaces, themed inputs, readable empty states and optional native settings icons.


## 0.7.9 (2026-11-03)

- The workbench shows the `secure_health` check items; switching projects shows a loading feedback; and the usage instructions get the troubleshooting section.
- The workbench shows secure_health checks, switching projects shows loading feedback, and troubleshooting docs are added.
- Syncs the shared workbench-ui v1.1: Empty / Dialog / Status now have their own styles and the `.dshw` theme scope outside Page, and Status gains a warn tone.
- Sync workbench-ui v1.1: Empty / Dialog / Status now carry their own styles and `.dshw` theme scope outside Page, and Status gains a warn tone.

## 0.7.8 (2026-10-30)

- Reorganizes the landing pages in Portuguese and English: purpose, three-step flow diagram, installation entry point and usage examples; the detailed configuration and the limits stay in the full reference.
- Keeps the download statistics, the independent update choice, the issue feedback and the contribution entry; the original cover and the runtime functions are preserved.
- Refresh bilingual landing pages, workflow artwork, quick starts and reference navigation.


## 0.7.7 (2026-10-30)

- The native plugin list and the detail page gained a brand icon generated especially for CloudPilot: large avatar, distinct function emblem, transparent padding and readability at 30 / 36 px; the original cover was kept.
- Add purpose-made CloudPilot artwork with a distinct function emblem, transparent padding and small-size readability; preserve the original cover.


[Back to the introduction](README.md) · [Usage instructions](docs/USAGE.md) · [Validation record](docs/VALIDATION.md)

[English history](docs/CHANGELOG.en.md)

## 0.7.6 (2026-10-29)

- Completes the usage flows in Portuguese and English: preparation, entry, concrete operation and result checking; adds the npm lifetime download badge and keeps the monthly count.
- Add practical getting-started workflows and lifetime npm download badges alongside monthly counts.

## 0.7.5 (2026-10-29)

- Syncs the short descriptions of the repository and of npm, the READMEs in Portuguese and English and the feedback entries; this version is only about documentation and package metadata.
- Sync npm descriptions and both README guides with the repository, including issue and pull-request links.

## 0.7.4 (2026-10-28)

- Completes the isolation of Git attributes: blocks the global attributes file and the system attributes; when the `info/attributes` contains valid rules, the diff is interrupted with an incomplete-check warning, and the full file scan can be used instead.
- Prevents `clean` filters or `binary` attributes from hiding dangerous texts; linked worktrees also check the Git `common` directory; in case of failure, the previous scan record is preserved.

## 0.7.3 (2026-10-27)

- Fixes the mix between the old and the new update controls during batch updates: the original page, the drafts and the installation protection are preserved, and the old controller is taken over when the system goes idle, keeping compatibility with the old entries.

## 0.7.2 (2026-10-27)

- The update controls move to the footer of the existing workbench or of the native plugin detail page; the history and the update options are expanded in place, and the standalone menu and update page are removed.
- Keeps the operations and the drafts of the original page, with the automatic installation off by default; confirms before installing and pauses when there are unsaved changes or running tasks.

## 0.7.1 (2026-10-27)

- Keep this component's own update entry visible when installed transitively through Suite. Confirm whole-Suite update scope before opening its controls.
- Keep automatic installation off by default and preserve independent installation behavior.

## 0.7.0 (2026-10-26)

- Add this plugin's own update controls and independent preferences. Automatic installation stays off until explicitly enabled.
- Confirm manual installs, preserve local sources and disabled state, pause for tasks or unsaved changes, and use native DSH recovery without forced restarts.
- Require the public DSH 0.2.1-rc.3 update APIs; Suite components remain managed through Suite.

## 0.6.1（2026-10-26）

- Remove the unprotected retry when old Git does not support the attribute isolation; it explicitly returns "incomplete check" and recommends updating Git or using the full file scan, avoiding that running the repository filters still results in a false "passed".
- Windows regression: 82 tests passed and 3 skipped; the host and what remained unverified are in the [record of this round](docs/validation-0.6.1.md).

## 0.6.0（2026-10-25）

- The main workbench of the security check separates the issues, the evidence, the coverage and the tool configuration; switching projects preserves the unsaved settings and opening files goes through the native session.
- Offers an entry in the native DSH sidebar and keeps the settings page; unifies the languages, the light and dark themes, the narrow screen, the keyboard focus and the real empty/error states.
- The browser code moves to `templates/client.js`, `templates/panels/` and the shared components, with an independent build generating `lib/client.js`; the duplicated first-visit onboarding was removed.
- Operation-by-operation verification on the official DSH 0.2.1-rc.3 Web; the account simulations and what remained unverified are in the [workbench documentation](docs/WORKBENCH.md).

## 0.5.1（2026-10-20）

- Fixes the risk of running the commands of another repository's `.git/config` during the review: all git calls receive `-c core.fsmonitor=false`, and the `includeUntracked` of `secure_diff` and `secure_scan` no longer triggers the fsmonitor command of the scanned repository
- Fixes the case in which `filter.<driver>.clean` erased the dangerous new lines from the diff and led the check to mark "passed": the diff now uses `--attr-source=<empty tree>` (Git 2.40+), the workspace `.gitattributes` no longer applies, and the `clean` filter is neither executed nor part of the content comparison; on older Git, the fallback only disables the fsmonitor
- 4 new regression tests: the fsmonitor is not executed, the `clean` filter is not executed and cannot hide `eval(input)`, the `--attr-source` parameter and the `ls-files` path of `includeUntracked`; the existing argv assertions were updated

## 0.5.0（2026-10-17）

- New step-by-step "first use" guide at the top of the settings panel: it presents one step at a time, with back/next/skip, and registers locally at the end so it does not appear again.
- The content of the guide matches the real use of the plugin; to see it again, just clear `dsh-first-run:mcode-code-security:v1` in the developer tools.
## 0.4.1 (2026-10-15)

- Fixes the case in which, on the same line, a high entropy key and another security rule are detected and the evidence of the other rule still exposed the original string; all the evidence now uses the same high entropy masking criterion, including for truncated strings.
- The regression checks the model returns, the history, the accepted baselines, the SARIF and the Markdown, preserving the fingerprints of the original evidence for traceability.

## 0.4.0 (2026-10-15)

- New DSH settings workbench in Portuguese and English: project selection, scan/incremental/recheck, coverage, issue filter, masked evidence, location copy and report download.
- Optional integration with Betterleaks 1.9.0, Semgrep CE 1.181.0 and OSV-Scanner 2.7.0. The scan uses isolated snapshots and does not run the project's install/build scripts; the online key check is off and the online OSV query requires an explicit choice.
- New own data flow rules under the MIT license and reliable detection of the tie to DOMPurify, separating data flow pattern hints from data flow evidence. The hardened diff scan reads the real content of the stage/worktree and only reports the issues that involve new lines.
- Unifies the masked output, the history, the baselines and the exports, preserving stable fingerprints in the migration of the old records. Fixes the resolution of Python dependencies as PEP 621: invalid or dynamic declarations are no longer treated as an empty security manifest.
- Allows, per project, a silent incremental check at the end of each turn, including the untracked files and cancelling the expired tasks, providing only the new high risk warnings for the following conversations; the manual results are saved separately.
- The recheck keeps the scope and the engines of the previous round, does not consider a closed issue when the check is incomplete and, when successful, updates the current report. Adds CI checks on Windows/Linux, Node 22/24 and with the native engines pinned.

## 0.3.8 (2026-10-12)

- Fixes the incremental scan that left out the file names with non-ASCII or escaped characters, the private keys, the sensitive items in `.env` and the dependency manifests with the audit disabled, reporting the real line number of the evidence.
- Uses limited context to recognize the already existing exemptions and the settings that span lines, reporting only the issues that involve new lines; validates the line count of the diff blocks and clearly flags the invalid or incomplete formats.
- The full, single-file and incremental scans now unify the exemption strategy and the workspace-relative paths, with compatibility with the baseline fingerprints that have the `./` prefix in the old records.
- Pins the Git output format and the scope of the current workspace, disables the external diff/textconv and refuses the baseline parameters that could be confused with Git options, as well as the `staged` parameter with the wrong type.
- Adds regression scenarios with isolated Git; the scope, the compatibility notes and the next steps were recorded in the iteration history of the repository.

## 0.3.7 (2026-10-05)

- The scan, the policy, the reports and the `git diff` use the workspace of the current session; there is support for cancellation and for ignored junction directories. The merge history and the baseline writes are blocked, and the corrupted records or the invalid policies generate an explicit error without overwriting the original file.

## 0.3.6 (2026-09-28)

- Updates the compatibility declaration with the official host 0.2.0-rc.1 and the joint load check; the runtime code does not change. The scope of the check is in the [validation record](docs/VALIDATION.md).

## 0.3.5 (2026-09-28)

Scan parameter errors are explicitly flagged, avoiding that `paths`, `files` or an empty target are interpreted as a scan of the whole workspace. Fixes the results card that, in the default mode, showed "0 files, failed"; the file count, the verdict and the issue list now use the actual scan result.

## Earlier changes

The complete history is in the [GitHub commit records](https://github.com/STARDUSTLC666/mcode-code-security/commits/master).
