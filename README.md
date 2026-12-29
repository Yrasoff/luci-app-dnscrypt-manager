# DNSCrypt Manager for OpenWrt

Independent modern LuCI interface for the original [DNSCrypt Proxy](https://github.com/DNSCrypt/dnscrypt-proxy).
First target: OpenWrt 25.12.6 (APK; architecture-independent frontend).

## 0.1.0 — initial test version

- Services → DNSCrypt Manager → Overview, Configuration, System Log.
- Service status, installed DNSCrypt version, autostart and monitoring-section detection.
- Start, stop, restart and enable/disable autostart via the existing init script.
- Native `-check` validation with a bounded timeout.
- Read-only preview of active TOML and a detected `.apk-new`.
- Last 150 matching system log lines (bounded), refresh and scroll controls.
- English and Russian; theme-compatible layout.
- No replacement of DNSCrypt init scripts, firewall, dnsmasq, Tachyon or TOML.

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
Initial version 0.1.0 is a **test release**, not a production-stability guarantee.

Open LuCI → Services → DNSCrypt Manager.
If the menu is missing, refresh the browser and re-login after RPC restarts.

Remove the interface (the DNSCrypt daemon and its TOML remain untouched):

```sh
apk del luci-app-dnscrypt-manager
```

Required packages: luci-base, dnscrypt-proxy2, rpcd, jshn, coreutils-timeout.
OpenWrt 24.10/IPK support and visual configuration editing are planned, not present in 0.1.0.

## Build

Download the official OpenWrt 25.12.6 rockchip/armv8 ImageBuilder, verify its published
SHA256, and extract it. Run `./build.sh path/to/imagebuilder`. A pinned upstream
LuCI po2lmo compiler is built automatically; an existing po2lmo can be passed as the second argument.
GitHub Actions builds and verifies the APK on main and version tags. On a matching
version tag, or an explicitly requested publish workflow run from main, it publishes
the versioned APK, a consistent latest-release alias, its SHA256 file, and the versioned
SHA256SUMS. Existing releases are never overwritten by the workflow.

## Roadmap

0.2.0: structured TOML editing, backups, native validation, safe apply and rollback.
Subsequent versions: resolver selection, native monitoring API, cache, filtering, privacy settings, Stable/Beta updates.

## License

GPL-3.0-only. This application is independent of DNSCrypt Proxy and is not an official DNSCrypt or OpenWrt component.
