# NetBoost

NetBoost is an Android root module for Magisk, KernelSU, and APatch. It provides an in-manager WebUI for configuring private DNS and tuning TCP settings.

## Features

- Private DNS providers and custom DNS hosts
- TCP presets with kernel-aware previews
- Advanced TCP and congestion-control options
- Automatic settings restoration after reboot
- English and Spanish interface

## Requirements

- A rooted Android device
- Magisk, KernelSU, or APatch
- A manager that supports WebUI modules

## Installation

1. Download `NetBoost-v2.5.2.zip`.
2. Install it through your module manager.
3. Reboot the device.
4. Open NetBoost from the module list.

## Usage

- **DNS:** Select a provider or disable private DNS.
- **TCP:** Preview a preset, then confirm or cancel it.
- **Status:** View the current DNS and congestion algorithm.

Settings are stored in `/data/adb/modules/netboost/`. Original values are backed up for safe uninstall.

## Structure

```text
META-INF/          Magisk installer
webroot/           WebUI, configuration, styles, and JavaScript
backup.sh          Backup and restoration utilities
service.sh         Boot-time settings restoration
uninstall.sh       Uninstall restoration
module.prop        Module metadata
tests/             Configuration and shell tests
```

## Testing

```sh
npm test
```

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).
