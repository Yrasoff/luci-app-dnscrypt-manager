# DNSCrypt Manager for OpenWrt

Independent modern LuCI interface for the original [DNSCrypt Proxy](https://github.com/DNSCrypt/dnscrypt-proxy).
First target: OpenWrt 25.12.6 (APK; architecture-independent frontend).

## 0.6.0-beta.1 — local DNS rule file editor

- **Configuration → Rule files** manages blocked/allowed domain names and IP addresses,
  forwarding rules and cloaking rules. Search every rule in a single scrollable list,
  add/edit/remove entries, or use the full-height raw text editor. Visual edits preserve
  unrelated comments and line endings, including repeated mappings and optional schedules.
- For an existing file, select its type and load it. For an unset path, start with an empty
  list. **Prepare rule revision** creates a content-addressed file under the protected
  configuration directory `dcm-rules/` and changes only the corresponding path in the
  shared TOML draft. **Check draft** and **Save and apply safely** activate the revision.
  Until then the installed configuration and original file remain untouched. Unprepared
  changes must be prepared or discarded before checking/saving any TOML draft.
- Previous revisions are never overwritten or automatically removed, so TOML backups and
  safe-apply rollback restore the earlier rule-file references. External modifications to
  the original files are not versioned by this app. Discarding a draft leaves its prepared
  revision on disk; identical content for the same type reuses the same revision.
- Import is limited to regular .txt, .list and .rules files inside the DNSCrypt configuration
  directory (no symlinks, hard links or traversal), 64 KiB per file. Generated revisions use
  private permissions (0600, directory 0700) for standard root-run DNSCrypt on OpenWrt.
  Existing larger or external lists remain untouched. No automatic download of rule feeds.
  Storage is capped at 96 revisions; this beta does not automatically garbage-collect them.
- There is a basic syntax check for common domain/glob, IP prefix, forwarding and cloaking
  entries. Advanced lines are preserved; confirm any advisory warnings before staging.
  DNSCrypt -check validates TOML, but certain erroneous rules are only logged by plugins
  during loading. A successful DNS health probe is not a test of every individual rule.
- The Beta channel offers 0.6.0-beta.1; Stable remains 0.5.0 pending real-router verification.
  Installation changes only the manager, not DNSCrypt settings or rule files.

## 0.5.0 — native DNS monitoring, diagnostics and field help

- Contextual information icons explain visual configuration parameters in English and Russian.
  Hover for a short description, or click/tap for keyboard and mobile-friendly help.
  Includes resolver selection, anonymized routes, sources, cache, filtering, privacy, logs and monitoring.
  Help does not change the draft; explanations follow DNSCrypt Proxy 2.1.15 semantics.

- **Configuration → Monitoring setup** prepares a compatible native DNSCrypt 2.1.15 profile in
  the draft. It binds only to 127.0.0.1:9085, generates a random 128-bit Basic Auth password,
  turns off individual query logging, selects aggregate-only privacy level 2, and disables
  Prometheus. Apply explicitly using the existing safe apply workflow. No automatic changes on
  installation. An enabled incompatible monitoring profile is preserved.
- **Monitoring** displays real total queries, QPS, cache hits/misses, cache hit ratio,
  blocked requests, average response time, uptime, query types and resolver health, with search,
  state filter, sorting and optional 15-second refresh. No client addresses or queried domains
  are returned by the RPC. Idle/stale is not synonymous with unavailable.
- The HTTP request is sent only to the fixed loopback endpoint via the default OpenWrt BusyBox
  nc applet, using a bounded response and timeout, with no redirects. Requires nc, timeout and
  jsonfilter. If 9085 is already occupied or the service does not support native monitoring,
  metrics will be unavailable. The dashboard reads the saved configuration, so apply and reload.
- Manual DNS diagnostics uses the daemon’s native -resolve command against the configured
  listener. It accepts DNS hostnames and reports real returned addresses, with a bounded timeout.
  It is also available with monitoring disabled. This is a DNS probe, not a test of every server.
- Upgrade using the Stable channel from 0.4.0 or 0.5.0-beta.1.

## 0.4.0 — filtering, privacy and logging

- **Filtering**: blocked DNS response and TTL, domain/IP block and allow list file paths and
  log formats, forwarding/cloaking file paths, cloak TTL/PTR and captive portal map.
- **Privacy and logging**: per-query DNSCrypt keys, TLS session tickets, EDNS client subnet
  list, application logging and log retention, query/NX logging and ignored DNS query types.
- Supported settings are based on the official DNSCrypt Proxy 2.1.15 example configuration.
  New fields update the shared draft on change. Clearing a nonempty field removes its assignment.
  Unsupported values/layouts are protected. Other settings and comments remain intact.
- Only TOML settings are edited. Referenced rules/log files are not created, fetched, edited
  or backed up. DNSCrypt remains the authoritative validator before saving and safe apply.
- Updating from 0.3.1 or 0.4.0-beta.1: open Services → DNSCrypt Manager → Updates, choose Stable, check and install.
  Keep local access before applying DNS changes. The first Beta updater was confirmed on OpenWrt 25.12.6.
  Native monitoring, rules-file editing and additional diagnostics remain future work.

## 0.3.1 — LuCI updates and long lists

- Search and scroll through all servers and routes. Collapse source, static and route editors.
- A successful apply stays visible for ten seconds. Opening the page hides previous successes. Errors remain visible.
- **Services → DNSCrypt Manager → Updates** checks Stable or Beta on demand. Stable is the default.
  Install 0.3.1 once using the SSH instructions below if upgrading from 0.3.0.
  Save open drafts before installation. The page reloads after the rpcd restart.
- The updater reads channels/stable.txt or channels/beta.txt from the project's channels branch over HTTPS.
  It rechecks the selected version and SHA-256 before installation and rejects downgrades.
  The APK is unsigned. The index and package share a GitHub trust boundary.
  Only this LuCI package is installed, using apk --no-network. Dependencies must already be present.
- Maintainers use X.Y.Z for Stable and X.Y.Z_betaN for a Beta APK (revision r1), with tag vX.Y.Z-beta.N
  and version X.Y.Z-beta.N in the UI and RPC scripts. Publishing a beta leaves Latest unchanged.

## 0.3.0 — resolvers, sources and anonymization (test release)

- DNS servers: search and paginated editing of `server_names` and `disabled_server_names`,
  with explicit/automatic selection and duplicate-list warnings.
- Optional catalog: uses the installed daemon's `-list-all -include-relays -json`,
  with protocol labels, search, add/exclude actions and route suggestions. This lists registered
  entries, not live health or latency, and may refresh configured source caches. The request
  is bounded to 15 seconds and the catalog is limited to 64 KiB of extracted name/protocol data.
- Sources: add, edit and remove explicit `[sources.name]` tables; manage URLs, cache file, Minisign
  key, refresh interval, prefix, format and legacy URL. Add/edit/remove `[static.name]` DNS stamps.
- Anonymization: search and paginate `routes`, add/remove/rename routes, add/remove relay names
  or stamps, set `skip_incompatible` and `direct_cert_fallback`.
- All tabs share one draft and the existing validate/save/apply/backup pipeline. Visual edits
  splice targeted values, preserving unrelated TOML text and comments. Explicit removal of a
  table or route removes that object; references in other lists/routes are not automatically cleaned up. Dotted assignments, inline parent tables, array-of-tables
  routes or other unsupported layouts must be edited in the raw TOML tab.
- The 64 KiB full-file limit remains. A synthetic config with 245 resolvers and 180 routes is
  covered by the structured-editor tests. Real router and Vantage integration still need testing.
- An explicit `server_names` list bypasses `require_*` filters. Anonymization choices may change
  privacy or connectivity; choose trusted sources, keys and independent relays. Use Check draft
  and retain local access before live apply.

## 0.2.1 — layout fix

- Align visual setting labels, TOML keys and inputs within each grid row, even when translated labels wrap.
- Preserve the 0.2.0 configuration editor, save/apply workflow and backups without functional changes.

## 0.2.0 — configuration editor (test release)

- Larger configuration and log fields, even with themes that previously limited textarea height.
- Visual editing of supported top-level protocol/filter, network and cache scalars; unknown keys, comments
  and complex resolver/relay tables are preserved. A separate raw TOML editor is available.
- Native candidate validation (up to 60 seconds) before save. No change on validation error.
- SHA256 conflict detection prevents overwriting edits made outside the app.
- Save without restart, or safe apply with baseline DNS test, backup, service restart and DNS probe.
  Live apply uses the daemon's configured listener via `-resolve example.org`; it checks for a real
  A/AAAA response and running service, not every upstream or downstream DNS route. A failed initial
  probe prevents application. After restart the worker allows around 3 minutes for a response, then
  restores the prior file and requests a restart. Interruption recovery at boot uses a protected
  pending marker and never replaces an unrelated external edit.
- Persistent mode-0600 backups under `/etc/dnscrypt-proxy2/.dnscrypt-manager-backups`,
  restore with validation or remove explicitly (maximum 20 copies).
- Test release: the visual editor covers selected simple parameters, not all TOML keys.
  Full-file preview/editing is limited to 64 KiB. Use the raw editor for complex settings.
  Keep a separate backup and local SSH access for live-apply tests. Do not uninstall or upgrade
  the app during an in-progress operation. Native validation may access resolver sources.
  Existing files referenced by the TOML (blocklists, logs, caches) are not backed up by this app.

### Base functionality

- Services → DNSCrypt Manager → Overview, Configuration, System Log.
- Service status, installed DNSCrypt version, autostart and monitoring-section detection.
- Start, stop, restart and enable/disable autostart via the existing init script.
- Native `-check` validation with a bounded timeout.
- TOML editor and read-only preview of a detected `.apk-new`.
- Last 150 matching system log lines (bounded), refresh and scroll controls.
- English and Russian; theme-compatible layout.
- Installation does not replace DNSCrypt init scripts, firewall, dnsmasq, Tachyon settings or TOML.

The monitoring section indicator only detects a section, not whether the dashboard is enabled.
The native check can read sources and perform network initialization; it never replaces the config.
Stopping or restarting DNSCrypt may disrupt client DNS. The UI requests confirmation.
The package refreshes LuCI/RPC registration by restarting **rpcd**, not DNSCrypt.
You may need to reload LuCI or log in again. Configuration/log previews may contain private data.
The test APK is unsigned; verify its SHA256 before deliberately installing it.

## Install or update directly on OpenWrt 25.12 (APK)

No PC download or file transfer is necessary. Run this in the router's SSH terminal (as root).
The command always downloads the latest published **stable** release and verifies its SHA256
before running APK. The temporary directory is removed on exit.

Не нужно скачивать пакет на компьютер: выполните этот блок команд по SSH на роутере.
Он автоматически скачает последний опубликованный релиз, проверит SHA256 и установит пакет.

```sh
(
  set -e
  dir=$(mktemp -d /tmp/dnscrypt-manager.XXXXXX)
  trap 'rm -rf "$dir"' EXIT
  cd "$dir"
  base="https://github.com/Yrasoff/luci-app-dnscrypt-manager/releases/latest/download"
  wget -O luci-app-dnscrypt-manager.apk "$base/luci-app-dnscrypt-manager.apk"
  wget -O luci-app-dnscrypt-manager.apk.sha256 "$base/luci-app-dnscrypt-manager.apk.sha256"
  sha256sum -c luci-app-dnscrypt-manager.apk.sha256
  apk add --allow-untrusted ./luci-app-dnscrypt-manager.apk
)
```

[Latest release and versioned assets](https://github.com/Yrasoff/luci-app-dnscrypt-manager/releases/latest).

The APK is unsigned; `--allow-untrusted` applies only to this installation command.
The checksum detects corruption or mismatches, not a compromised GitHub account or publisher.
If either download or verification fails, the package is not installed. Do not disable TLS checks.
This is a **test release**, not a production-stability guarantee.

Open LuCI → Services → DNSCrypt Manager.
If the menu is missing, refresh the browser and re-login after RPC restarts.

Remove the interface (the DNSCrypt daemon and its TOML remain untouched):

```sh
apk del luci-app-dnscrypt-manager
```

Required packages: luci-base, dnscrypt-proxy2, rpcd, jshn, jsonfilter, coreutils-timeout.
OpenWrt 24.10/IPK support is planned. The app uses the stock BusyBox flock/setsid commands on OpenWrt 25.12.

## Build

Download the official OpenWrt 25.12.6 rockchip/armv8 ImageBuilder, verify its published
SHA256, and extract it. Run `./build.sh path/to/imagebuilder`. A pinned upstream
LuCI po2lmo compiler is built automatically; an existing po2lmo can be passed as the second argument.
GitHub Actions builds and verifies the APK on main and version tags. On a matching
version tag, a main-branch commit with the exact message `release: vX.Y.Z` (or `release: vX.Y.Z-beta.N`), or an explicitly requested publish workflow run from main, it publishes
the versioned APK, a consistent latest-release alias, its SHA256 file, and the versioned
SHA256SUMS. Existing releases are never overwritten by the workflow.

Optional browser layout regression test (requires Playwright and Chromium):
```sh
CHROMIUM=/path/to/chromium node tests/test_layout.js
CHROMIUM=/path/to/chromium node tests/test_advanced_ui.js
```

## Roadmap

Next: rules-file management and additional diagnostics.

## License

GPL-3.0-only. This application is independent of DNSCrypt Proxy and is not an official DNSCrypt or OpenWrt component.
