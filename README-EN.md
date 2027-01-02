# Labrador cassandra desktop

[中文](https://www.google.com/search?q=.%2FREADME.md)

A modern cross-platform desktop client for Apache Cassandra, offering cluster connection management, multi-tab CQL editing and querying, visual filtering, schema management, data export, and multi-axis curve analysis.

## Features

* **Connection Management**: Manage multiple Cassandra cluster connections with node addresses, datacenter, authentication, and SSL configuration, plus connection testing and local persistence.

* **`CQL` Editor**: Built on CodeMirror 6 with syntax highlighting, autocomplete, formatting, and multi-tab management. Execute all or selected statements and automatically save/restore query tabs.

* **Visual Filter**: Build and run queries quickly without writing `CQL` by selecting a `Keyspace`, table, and filter conditions.

* **Schema Management**: Browse `Keyspace`, table, and column structures, with dual visual/`CQL` table creation, schema editing, `DDL` viewing, and truncate/drop actions.

* **Result Analysis & Export**: Search, filter, sort, and export query results (CSV / Excel), with built-in multi-axis line and area charts supporting visual conditions and custom function filters.

* **Themes & Localization**: Switch between light/dark themes with customizable accent colors, and toggle between Simplified Chinese and English.

## Development

### Requirements

* Node.js 22 LTS (recommended; `>= 20` required)

* Yarn

### Commands

```bash
# Install dependencies
yarn install

# Start development server
yarn dev

# Type check
yarn typecheck

# Build renderer and main processes
yarn build

# Package desktop application installers
yarn build:electron
```

### Directory Structure

```bash
labrador-cassandra/
├── assets/                  # Application icons
├── src/
│   ├── main/
│   │   ├── cassandra/       # Cassandra session and metadata management
│   │   ├── ipc/             # Main process IPC handlers
│   │   ├── storage/         # Local SQLite storage
│   │   └── index.ts         # Electron main process entry
│   ├── preload/             # Preload bridge script
│   ├── renderer/
│   │   ├── components/      # UI components
│   │   ├── i18n/            # Localization (zh-CN / en-US)
│   │   ├── store/           # Global state management
│   │   └── utils/           # Shared utility functions
│   └── shared/              # Shared type definitions
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

## Notes

In certain domestic Linux environments (Xinchuang), running the app directly may fail due to `GPU` driver limitations. You can download the `Unpacked` archive, disable `GPU` acceleration, and launch it under `X11`:

```bash
# Extract the matching archive
mkdir labrador-cassandra-desktop && tar zxvf labrador-cassandra-desktop-linux-arm64-unpacked.tar.gz -C labrador-cassandra-desktop --strip-components=1
# Enter the extracted directory
cd labrador-cassandra-desktop
# Launch with GPU acceleration disabled under X11
./labrador-cassandra-desktop --no-sandbox --disable-gpu --disable-gpu-sandbox --disable-gpu-compositing --ozone-platform=x11
```

## Screenshots

![1](./img/1-en.png)

![2](./img/2-en.png)

![3](./img/3-en.png)

![4](./img/4-en.png)
