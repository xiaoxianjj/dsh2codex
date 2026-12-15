# DSH Codex MCP · 1.0.0

这是 DeepSeek Harness 桌面插件。DSH 启动时会在本机启动 MCP 服务，退出 DSH 时服务停止。Codex 直接连接该服务，无需安装 Codex 插件，也不需要额外安装 Node.js。

**[下载 Windows / macOS 通用安装包](https://github.com/xiaoxianjj/dsh2codex/releases/download/v1.0.0/DSH-Codex-MCP-1.0.0.zip)** · [版本与校验文件](https://github.com/xiaoxianjj/dsh2codex/releases/tag/v1.0.0)

## 安装

1. 安装 DSH 桌面版并至少启动一次，确保可以正常聊天。完整解压上方的安装包。GitHub 自动生成的 Source code 压缩包仅供开发使用。
2. macOS 双击 Install-Mac.command。Windows 双击 Install-Windows.cmd。安装器使用 DSH 自带环境，先备份桌面插件清单，再添加单个本地插件链接，不重新安装其他插件。
3. 重新打开 DSH，在左侧选择「Codex MCP」，若侧栏已满请查看「更多」。
4. 选择「注册到 Codex」，或选择「复制接入指令」并粘贴给同一台电脑的 Codex。两者选一个即可。前者会备份并更新 Codex 用户配置，遇到同名配置冲突会停止。后者只复制本机配置文件的路径及接入说明，不复制密钥。
5. 保持 DSH 运行，重启 Codex 并新建对话。试试「请调用 dsh_status 检查连接，然后让 DSH 只回复 OK」。

## 会话

在 Codex 中说「请和 DSH 讨论这个方案」即可发起讨论。对话使用 DSH 的模型和账号，可能产生相应费用。DSH 的 Codex 工作区里可以查看和继续这些对话。Codex 只能访问本插件创建的未归档对话。讨论时禁止模型使用工具。请提供需要讨论的上下文，不会自动传输项目文件或整段 Codex 聊天。不要发送敏感信息。

- dsh_status 检查连接。dsh_sessions 列出最近的专用会话。
- dsh_send 传入 message，可附 title 或传入 sessionId 续聊。若返回 running，用 dsh_read 和 requestId 继续等待，避免重复发送。
- dsh_read 也可用 sessionId 读取最近 16 条文本消息，包括 DSH 侧手动输入的内容。消息按需读取，无后台主动推送。
- dsh_cancel 使用 requestId 取消该轮。请求最多运行 5 分钟，结果保留 30 分钟。重启后通过 sessionId 查看历史和续聊。

## 断开与卸载

先在「Codex MCP」点击「断开连接」并确认，移除插件写入的配置和更换密钥，再运行压缩包中对应的 Uninstall 卸载脚本。保留已有会话。若手动更改过配置，请先核对自己的 dsh 条目。直接卸载插件不会替你编辑 Codex 的配置。

## 技术信息

插件使用只监听 127.0.0.1 的 Streamable HTTP 服务。端口在首次启动时分配并持久保存。DSH_HOME 下的 dsh-codex-mcp 文件夹和 Codex 用户配置中含本机密钥，请勿外发。默认使用用户目录下的 .dsh 和 .codex。若 Codex 单独设置了 CODEX_HOME，请使用复制接入指令的方式配置对应目录。

面向 macOS 和 Windows 的 DSH 桌面 0.3.0-rc.2。macOS 已完成真实 Codex 与 DSH 两轮对话验证。Windows 已验证模拟安装逻辑，尚未进行真机验收。

## 从源码验证

在 macOS 上使用 Node.js 22、npm 和 zip，在仓库根目录执行以下命令。

```sh
npm test
npm run pack:plugin
npm run test:host
```

打包结果位于 `dist/`。最后一项需要本机安装 DSH 桌面版和 Codex CLI，使用临时配置目录与本地模拟模型，覆盖安装、通信、重启续聊、断开和卸载。

发布页另附标准 DSH 插件包 `dsh-codex-mcp-1.0.0.tgz`，供熟悉 DSH 插件管理的用户使用。插件管理器可能会重新解析其他插件的依赖，已有本地定制插件时建议优先使用上方通用安装包。使用 TGZ 安装的用户请通过 DSH 插件管理器卸载。
