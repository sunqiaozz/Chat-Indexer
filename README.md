# 🚀 Chat-Indexer (通用会话索引助手)

![Version](https://img.shields.io/badge/version-1.0.0-blue) ![License](https://img.shields.io/badge/license-MIT-green) ![Platform](https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-orange)

**Chat-Indexer** 是一款提升 AI 对话效率的浏览器扩展。它能在页面右侧生成一个**液态玻璃质感**的智能索引侧边栏，帮助你在长会话中快速定位、搜索和跳转历史提问。

完美支持 **Gemini, ChatGPT, DeepSeek, 豆包, 通义千问, Grok** 等主流 AI 平台。


## ✨ 核心特性 (Features)

### 🧠 智能语义分析
- **内容分类图标**：自动分析提问内容：
    - `{}` 代码相关
    - `?` 疑问句
    - `📄` 普通文本

### ⌨️ 快捷键支持
- `Alt + I`：快速 展开/收起 侧边栏
- `Alt + S`：快速聚焦搜索框

---

## 🌍 支持平台 (Supported Platforms)

| 平台 | 域名 | 适配状态 |
| :--- | :--- | :---: |
| **Google Gemini** | `gemini.google.com` | ✅ |
| **OpenAI ChatGPT** | `chatgpt.com` | ✅ |
| **DeepSeek (深度求索)** | `chat.deepseek.com` | ✅ |
| **ByteDance Doubao (豆包)** | `www.doubao.com` | ✅ |
| **Aliyun Tongyi (通义千问)** | `www.qianwen.com` | ✅ |
| **xAI Grok** | `grok.com` | ✅ |

---

## 📦 安装说明 (Installation)

目前插件尚未发布到 Chrome 应用商店，你可以通过“开发者模式”手动安装：

1. **下载代码**：Clone 本仓库或下载 ZIP 包并解压。
2. **打开扩展管理**：在 Chrome 地址栏输入 `chrome://extensions/`。
3. **开启开发者模式**：点击右上角的“开发者模式 (Developer mode)”开关。
4. **加载扩展**：点击左上角的“加载已解压的扩展程序 (Load unpacked)”。
5. **选择目录**：选择包含 `manifest.json` 的文件夹。
6. **完成**：刷新任意 AI 聊天页面即可看到侧边栏！

---

## 🛠️ 项目结构

```text
Chat-Indexer/
├── screen/         # 运行截图
├── manifest.json   # 配置文件 (权限与注入规则)
├── content.js      # 核心逻辑 (DOM嗅探、Scroll Spy、UI渲染)
├── styles.css      # 样式表 (液态动画、暗黑模式、布局)
└── README.md       # 说明文档
```




## 💠 演示截图

|        Gemini-浅色              |           Gemini-暗黑           |
|:-----------------------------:|:-----------------------------:|
| ![演示截图](screen/gemini-浅色.png) | ![演示截图](screen/gemini-暗黑.png) |
|              折叠               |              过滤               |
| ![演示截图](screen/gemini-折叠.png) | ![演示截图](screen/gemini-过滤.png) |
|            ChatGPT            |             Grok              |
|  ![演示截图](screen/chatgpt.png)  |   ![演示截图](screen/grok.png)    |
|              千问               |           DeepSeek            |
|  ![演示截图](screen/qianwen.png)  | ![演示截图](screen/deepseek.png)  |
|              豆包               | 
|  ![演示截图](screen/doubao.png)   | 


