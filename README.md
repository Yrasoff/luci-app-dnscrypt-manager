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

## Install on OpenWrt 25.12

Copy the APK to `/tmp` and install:

```sh
apk add --allow-untrusted /tmp/luci-app-dnscrypt-manager-0.1.0-r1.apk
```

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
GitHub Actions also builds and verifies the APK on main and version tags.

## Roadmap

0.2.0: structured TOML editing, backups, native validation, safe apply and rollback.
Subsequent versions: resolver selection, native monitoring API, cache, filtering, privacy settings, Stable/Beta updates.

## License

GPL-3.0-only. This application is independent of DNSCrypt Proxy and is not an official DNSCrypt or OpenWrt component.
