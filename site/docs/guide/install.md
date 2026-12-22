---
description: 從零開始:安裝 iimod CLI,然後裝上你的第一個 IIMP 模塊。
---

# 安裝與快速開始

本頁帶你從零開始:裝好 `iimod` CLI,然後安裝第一個模塊。

## 前置需求

- 已安裝 [dots-hyprland](https://github.com/end-4/dots-hyprland) 的 **illogical-impulse** Quickshell 桌面
- Linux x86_64(其他架構請走[從原始碼建置](#從原始碼建置))

## 安裝 iimod CLI

透過網站提供的第一方安裝腳本，從穩定下載端點取得官方 binary 並核對 SHA256：

```bash
sh -c 'script=$(curl --fail --location --proto "=https" --tlsv1.2 --silent --show-error https://ii.n1cat.xyz/install-iimod.sh) && [ -n "$script" ] && sh -c "$script"'
```

腳本會先說明將安裝的內容、目標 `/usr/local/bin/iimod`、SHA256 驗證狀態，以及何時可能出現 `sudo` 密碼提示。binary 只會下載至受限的暫存目錄；checksum 不合法或不相符時會立即停止，不會執行 `sudo`，暫存檔也會自動清除。

這個單行指令會先透過 HTTPS 完整取得非空的安裝腳本；只有 `curl` 成功（含 HTTP 錯誤檢查）後才執行，因此傳輸失敗或截斷的內容不會執行。信任邊界仍包含 `ii.n1cat.xyz`、TLS，以及當下網站提供的完整腳本。若要先審查再執行，請開啟 [install-iimod.sh](https://ii.n1cat.xyz/install-iimod.sh)，或先下載到本機閱讀後執行。下載的 binary 不會直接 pipe 給 `sudo`；腳本會先完成 SHA256 驗證，再單獨呼叫 `sudo install`。

::: tip 穩定端點
網站會從最高版本的 `iimod/v<version>` Release 投影 binary 與 `.sha256`。CLI 與各模塊獨立發版，不依賴 repository-wide Latest Release。
:::

### 從原始碼建置

```bash
git clone https://github.com/956zs/ii-modules
cd ii-modules
cargo build --release --manifest-path tools/iimod/Cargo.toml
install -Dm755 tools/iimod/target/release/iimod ~/.local/bin/iimod
```

## 安裝第一個模塊

```bash
iimod install network_traffic
```

裝好之後，設定（<kbd>Ctrl</kbd>+<kbd>Super</kbd>+<kbd>,</kbd>）最下面會多一個**模塊**頁。其他模塊可以直接在那裡看圖挑選、安裝。

想留在終端機的話，`iimod search` 會列出所有模塊。安裝是**交易性**的：下載的檔案和清單上的 sha256 不符、桌面缺少模塊需要的東西，或任何一步失敗，都會自動回滾。

也可以直接給套件網址或 `.iimod` 檔，例如別人自己發佈的模塊：

```bash
iimod install https://example.com/my_widget-1.0.0.iimod
```

### 安裝本機模塊目錄

開發或手動下載時,也可以指向一個模塊資料夾,建議先跑驗證:

```bash
iimod validate  my_module/   # 驗證 manifest、佈局、權限 lint
iimod check     my_module/   # 相容性探針＋依賴＋錨點乾跑
iimod install   my_module/   # 交易性安裝
```

### 會改系統檔的模塊 {#tier-b}

這類模塊叫 **Tier B**。在模塊頁安裝時會先列出要改的檔案，按下安裝才算同意；用指令時要自己加上：

```bash
iimod install battery_trend --allow-patches
```

移除模塊時，這些檔案會還原。

::: warning
用指令更新時，每次都要重新加 `--allow-patches`，因為新版的補丁內容可能不同。模塊頁只在新版要改**新的**檔案時才再問你。
:::

## dots-hyprland 更新之後 {#reapply}

dots-hyprland 更新會 `rsync --delete` 整個 shell 樹,把已安裝模塊一併清掉。**更新後必跑**:

```bash
iimod reapply
```

完整狀態存在 `~/.local/share/iimp/`(rsync 清除區之外),`reapply` 一鍵把所有模塊、補丁重新套回。

怕忘記的話，在模塊頁的**更新**分頁打開提醒，或執行 `iimod guard on`。之後桌面更新清掉模塊時，會跳通知問你要不要裝回。
