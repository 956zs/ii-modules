---
description: 裝好模塊之後的日常指令:列出、更新、停用、移除,以及疑難排解。
---

# 日常使用與更新

## 模塊頁

設定（<kbd>Ctrl</kbd>+<kbd>Super</kbd>+<kbd>,</kbd>）→ **模塊**：

| 分頁 | 可以做什麼 |
| --- | --- |
| **探索** | 看圖挑模塊，點進去看它出現在哪、改哪些系統檔、需要什麼程式 |
| **已安裝** | 拖曳排列 bar 上的模塊、分頁、開關、改設定、移除 |
| **更新** | 逐個或一次全部更新，以及桌面更新後的提醒 |

安裝和移除之後幾秒內可以按**復原**。關掉設定視窗不會中斷正在跑的安裝。

更新一個剛才看過設定的模塊後，要重新開啟視窗才會看到新版的設定。

## 常用指令

```bash
iimod search [關鍵字]   # 有哪些模塊、裝了沒、有沒有新版
iimod install <id>      # 安裝
iimod list              # 已安裝模塊、版本與狀態
iimod info <id>         # 單一模塊詳細資訊
iimod enable <id>       # 啟用
iimod disable <id>      # 停用(不解除安裝)
iimod order <id> <n>    # bar 上的位置
iimod page <id> <n>     # bar 的第幾頁
iimod verify            # 核對安裝狀態與檔案完整性
iimod uninstall <id>    # 解除安裝
iimod restore <id>      # 裝回移除的模塊(保留最近 10 個)
```

寫腳本時加 `--json`:每行一個 JSON,最後一行是結果。加 `--wait` 會等另一個 `iimod` 跑完,不直接失敗。

電腦鎖著時,會改到 shell 的指令(安裝、更新、移除、開關、`repair`、`reapply` …)一律拒絕(exit `7`),解鎖後再跑一次就好。一次裝幾個模塊,裝到一半才鎖上時,`iimod` 會等你解鎖再繼續。

## 更新模塊

每個模塊在安裝時記住自己的來源(origin),更新就從那裡來。清單只是讓你找得到模塊。

```bash
iimod update --dry-run   # 只查有什麼新版,不動任何東西
iimod update             # 全部更新
```

更新走與安裝相同的交易性管線:

- 下載一律核對 `sha256`,不符即 exit `6`,檔案不落地
- 失敗自動回滾,模塊設定保留,origin 延續;一個失敗不影響其他模塊
- **Tier B 模塊**的更新需要重新 `--allow-patches`(新版補丁可能不同);改用 `--allow-patches-to <檔案,…>` 就只允許改你列出的檔案

### origin 是怎麼決定的?

來源是一個靜態 `index.json`,掛在任何 HTTPS 位置(GitHub Releases、raw、自架都可以)。優先序:

1. `--origin <url>` flag(永遠可顯式覆寫)
2. `.iimod` 內嵌的 origin(正式發佈的包都內嵌,`pack --origin` 產生)
3. 從 URL 安裝時,自動記同目錄的 `index.json`

傳輸使用系統 `curl`,僅允許 `https://` 與 `file://`(後者供區網分享與離線測試)。

## dots-hyprland 更新後:reapply

::: danger 必跑
dots-hyprland 更新會 `rsync --delete` 整個 shell 樹。更新完桌面後,執行:

```bash
iimod reapply
```

所有模塊與補丁會從母本庫(`~/.local/share/iimp/`)整批重建。`iimod guard on` 會在更新後主動問你。
:::

## 出錯時

`iimod` 的 exit code 是穩定契約,每個代碼有固定意義(探針失敗、依賴衝突、完整性不符……),方便腳本化與回報問題。完整對照見 [Exit codes](/reference/exit-codes)。
