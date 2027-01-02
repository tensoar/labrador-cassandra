# Labrador cassandra desktop

[Eglish](./README-EN.md)

面向Apache Cassandra的现代化跨平台桌面客户端，提供集群连接管理、多标签页CQL编辑与查询、可视化筛选、库表结构管理、数据导出以及多轴曲线分析功能。

## 特性

* 连接管理：支持管理多个 Cassandra 集群连接，配置节点地址、数据中心、身份认证与 SSL，并提供连接测试与本地持久化。

* `CQL`编辑器：基于CodeMirror 6，支持语法高亮、智能补全、代码格式化与多标签页管理，可执行全部或选中语句并自动保存/恢复查询标签页。

* 可视化筛选：无需手写`CQL`，通过选择`Keyspace`、表与筛选条件快速构建并执行查询。

* 库表管理：支持浏览`Keyspace`、表及字段结构，提供可视化与`CQL`双模式建表、表结构编辑、`DDL`查看以及清空/删除及操作。

* 结果分析与导出：支持查询结果搜索、筛选、排序与导出（CSV / Excel），内置多轴折线与面积图，并支持条件及自定义函数过滤。

* 主题与多语言：支持浅色/深色主题与自定义主题色，简体中文与英文语言切换。

## 开发

### 环境要求

* Node.js 22 LTS（推荐，需 >= 20）

* Yarn

### 命令

```bash
# 安装依赖
yarn install

# 启动开发环境
yarn dev

# 类型检查
yarn typecheck

# 构建渲染进程与主进程
yarn build

# 打包桌面应用安装包
yarn build:electron
```

### 目录结构

```bash
labrador-cassandra/
├── assets/                  # 应用图标资源
├── src/
│   ├── main/
│   │   ├── cassandra/       # Cassandra会话与元数据管理
│   │   ├── ipc/             # 主进程IPC通信处理器
│   │   ├── storage/         # 本地SQLite数据存储
│   │   └── index.ts         # Electron主进程入口
│   ├── preload/             # 预加载桥接脚本
│   ├── renderer/
│   │   ├── components/      # 界面组件
│   │   ├── i18n/            # 国际化文案(zh-CN/en-US)
│   │   ├── store/           # 全局状态管理
│   │   └── utils/           # 通用工具函数
│   └── shared/              # 共享类型定义
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

## 其他

在某些信创环境下，受`GPU`驱动影响，直接运行可能会报错，可下载`Unpacked`版本，禁用`GPU`加速并使用`X11`环境启动：

```bash
# 解压相应版本
mkdir labrador-cassandra-desktop && tar zxvf labrador-cassandra-desktop-linux-arm64-unpacked.tar.gz -C labrador-cassandra-desktop --strip-components=1
# 进入解压后目录
cd labrador-cassandra-desktop
# 禁用GPU加速并使用X11环境启动
./labrador-cassandra-desktop --no-sandbox --disable-gpu --disable-gpu-sandbox --disable-gpu-compositing --ozone-platform=x11
```

## 截图

![1](./img/1.png)

![2](./img/2.png)

![3](./img/3.png)

![4](./img/4.png)

![5](./img/5.png)
