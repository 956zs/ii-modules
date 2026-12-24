<div align="center">

# ii-modules

[illogical-impulse](https://github.com/end-4/dots-hyprland) 桌面的模塊：在設定裡瀏覽、安裝、更新、移除。

[網站](https://ii.n1cat.xyz/) · [English](README.en.md) · [文件](https://ii.n1cat.xyz/docs/)

[![CI](https://github.com/956zs/ii-modules/actions/workflows/ci.yml/badge.svg)](https://github.com/956zs/ii-modules/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/956zs/ii-modules)](LICENSE)

![設定裡的模塊頁](docs/images/store-browse-zh.webp)

</div>

## 目錄

- [安裝](#安裝)
- [使用](#使用)
- [用指令操作](#用指令操作)
- [為什麼需要協議](#為什麼需要協議)
- [快速開始（模塊作者）](#快速開始模塊作者)
- [模塊國際化](#模塊國際化)
- [核心概念](#核心概念)
- [AI Agent Skills](#ai-agent-skills)
- [Release workflow（獨立產品版本）](#release-workflow獨立產品版本)
- [更新來源](#更新來源)
- [Exit codes（穩定契約）](#exit-codes穩定契約)
- [Repo 佈局](#repo-佈局)

## 安裝

需要 illogical-impulse 桌面和 Linux x86_64。先裝 `iimod`，再裝第一個模塊：

```bash
sh -c 'script=$(curl --fail --location --proto "=https" --tlsv1.2 --silent --show-error https://ii.n1cat.xyz/install-iimod.sh) && [ -n "$script" ] && sh -c "$script"'
iimod install network_traffic
```

之後設定（`Ctrl+Super+,`）最下面會多一個**模塊**頁，其他模塊在那裡裝就好。

<details>
<summary>從原始碼建置</summary>

```bash
cargo build --release --manifest-path tools/iimod/Cargo.toml
install -Dm755 tools/iimod/target/release/iimod ~/.local/bin/iimod
```

</details>

## 使用

![已安裝的模塊](docs/images/store-installed-zh.webp)

| 分頁 | 可以做什麼 |
|---|---|
| **探索** | 看圖挑模塊，點進去看它會出現在哪、改哪些系統檔、需要什麼程式 |
| **已安裝** | 拖曳排列 bar 上的模塊、分頁、開關、改設定、移除 |
| **更新** | 逐個或一次全部更新 |

- 會改系統檔的模塊，安裝前會列出檔案讓你確認，移除時還原。
- 安裝和移除都可以復原。關掉設定視窗不會中斷安裝。
- dots-hyprland 更新會清掉所有模塊。在**更新**分頁打開提醒，更新完會問你要不要一鍵裝回；
  也可以自己跑 `iimod reapply`。
- bar 模塊可以分成好幾頁，bar 右側的「1/2」按鈕切換，滑鼠離開 5 秒後回到第一頁。
  直向 bar 不分頁。

## 用指令操作

```bash
iimod search [關鍵字]        # 有哪些模塊、裝了沒、有沒有新版
iimod install <id>           # 會改系統檔的模塊要加 --allow-patches
iimod update                 # 更新全部；--dry-run 只檢查
iimod uninstall <id>
iimod restore <id>           # 把移除的模塊裝回來，不用網路
iimod reapply                # dots-hyprland 更新後全部裝回
iimod guard on               # dots-hyprland 更新後提醒重新套用
iimod list / info / enable / disable / order / page / verify / repair
```

要寫腳本時，每個指令都可以加 `--json`（一行一個 JSON，最後一行是結果）和
`--wait`（另一個 `iimod` 在跑時排隊，不直接失敗）。

> [!NOTE]
> `iimod` 1.6.0 起，頁面的檔案也收在 host bundle 裡。1.2.0–1.5.1 讀不懂新的 bundle，
> 會拒絕任何變更並回報 `host bundle manifest corrupt`；升級那份 `iimod` 就好。
> 顯示 `another iimod is running (pid 1)` 的是更舊的版本，同樣是升級，
> **不要刪除 `~/.local/share/iimp/lock`**。

## 為什麼需要協議

dots-hyprland 更新會 `rsync --delete` 整個 shell，ii 也沒有版本標記，手工補丁會互相打架、
更新就消失。IIMP（illogical-impulse Module Protocol）用三件事解決：

- **特徵探針**：安裝前直接檢查 shell 有沒有模塊需要的東西。
- **圍欄重組**：補丁只插入、不覆寫，每次從乾淨的原檔重算，所以裝的順序不影響結果。
- **母本庫**：所有狀態存在 shell 外面，隨時可以整批重建。

## 快速開始（模塊作者）

```bash
iimod init my_widget          # 腳手架
# …寫 QML（bar.qml 根必須是視覺 Item；main.qml 根必須是 Scope/PanelWindow）
iimod suggest my_widget/      # 自動推導 probes 與 capabilities 建議
iimod i18n extract my_widget/ # 列出 Translation.tr 英文來源
iimod i18n check my_widget/   # 可攜式最低要求：完整 zh_TW catalog
iimod validate my_widget/ && iimod check my_widget/ && iimod install my_widget/
iimod pack my_widget/ --no-origin  # 產出 my_widget-0.1.0.iimod 分享給朋友
```

參考實作：[`modules/network_traffic/`](modules/network_traffic/)（含逐檔說明）、
最小視窗範例 [`examples/hello_window/`](examples/hello_window/)。

## 模塊國際化

IIMP v1 不引入第二套翻譯 runtime。QML/JS 直接使用
`Translation.tr("English source")`，模塊以
`translations/<locale>.json` 提供平坦的英文來源到譯文字典；找不到目前語系或
key 時，shell 顯示傳入的英文來源。這些字典由 `iimod` 安裝流程合併到 shell
產生的語系字典，既有同值貢獻者會共同保留 reference，不同值維持可預測的
first-value-wins runtime 行為。

`iimod i18n` 是開發期工具，不改變 `protocolVersion: 1` 或 `module.json`
schema：

```bash
# 單一 payload 或 .iimod；extract 為唯讀
iimod i18n extract modules/my_widget
iimod i18n check modules/my_widget                 # 預設要求 zh_TW
iimod i18n check modules/my_widget --locale zh_CN  # 重複 flag 可指定其他集合

# 本 repository 的一等模塊政策：zh_TW + zh_CN，且 catalog 必須完全精確
iimod i18n extract --all
iimod i18n check --all --deny-orphans
```

`extract` 以確定性順序掃描 payload 的 `.qml`、`.js` 與
`module.json` 的 `patches[].content`。若 `Translation.tr(...)` 不是單一字面量，
必須在 payload 根的 `i18n.sources.json` 宣告可證明的有限來源集合；此檔僅是
開發 metadata，不參與 runtime lookup，也不是 manifest 欄位。未宣告的動態
呼叫、插值／串接、重複或失效宣告、無法證明的來源都會失敗。

可攜式模塊至少提供完整且格式正規的 `zh_TW`；本 repository 的一等模塊同時
要求 `zh_TW` 與 `zh_CN`，並禁止兩個 catalog 出現 orphan。英文 key 與譯文
不可為空或含控制字元，catalog 必須依 Unicode codepoint 排序、使用兩空格
JSON 並只有一個結尾換行。`%1` 到 `%99`
必須連續，譯文保留相同 placeholder multiset，呼叫端緊接的 `.arg()` 數量必須
一致；目前 runtime 沒有 plural API，因此禁止 `%n`。一般 check 對 orphan
提出警告，`--deny-orphans` 使其失敗；repository check 允許同 locale/key 的
同值共享，但不同譯文是衝突錯誤。

功能 owner 先凍結英文來源與動態來源 provenance，再把翻譯交給獨立 i18n
subagent。該 subagent 只可修改目標模塊的 `translations/*.json` 與
`i18n.sources.json`；不得改 QML/JS、manifest、版本、README 或測試來消除
檢查錯誤，任何語意或來源歧義都必須退回功能 owner。

## 核心概念

| 概念 | 一句話 |
|---|---|
| **Tier A 插槽模塊** | 純資料夾，載入到 bar / window 插槽，零 stock 修改，壞掉只有該格空白 |
| **Tier B 補丁模塊** | 以結構化 insert-only 補丁修改 stock 檔；安裝需 `--allow-patches` 明確同意 |
| **探針（probe）** | ii 沒有版本號——相容性用「檔案存在／包含字面字串」直接驗證 API 表面 |
| **圍欄重組引擎** | 所有補丁包在 `// >>> iimp id/n >>>` 圍欄內；每次變更從乾淨基底重算全部，安裝順序不影響結果 |
| **母本庫（store）** | 完整模塊狀態存在 `~/.local/share/iimp/`（rsync 清除區之外）；`reapply` 隨時可整批重建 |
| **Host generation** | 頁面、插槽與 host 圍欄存成不可變的 generation bundle（`~/.local/share/iimp/host/`），只升不降；1.1.x 被永久 legacy lock fence 阻擋，1.2.0–1.5.1 遇到第 7 代會拒絕寫入 |
| **Catalog** | `https://ii.n1cat.xyz/catalog.json`：網站與設定頁共用的模塊清單，附圖片與每個套件的 sha256；快取 6 小時，沒網路也能看 |
| **capabilities** | 模塊必須誠實宣告 exec/network/filesystem-write/dbus；靜態 lint 交叉查核，不符拒裝 |

完整規格：[`spec/SPEC-1.0.md`](spec/SPEC-1.0.md)。

> [!WARNING]
> capabilities 是知情同意，不是沙箱；裝前請審查程式碼。

## AI Agent Skills

`.claude/skills/` 內含三個 Claude Code project skills，讓這個專案裡的
agent 受協議約束：

- **ii-module-author** — 開發紀律：命名規則、自包含、探針宣告、semver、發佈清單
- **ii-module-i18n** — 翻譯隔離：只寫 catalog／動態來源 metadata，執行
  target extract/check，歧義退回功能 owner
- **ii-module-manage** — 安裝紀律：必跑 validate+check、Tier B 同意流程、exit code 對照、更新後 reapply

> [!TIP]
> 若要帶到別的模塊專案，複製到該專案的 `.claude/skills/`，不要裝進全域 `~/.claude/skills/`。

## Release workflow（獨立產品版本）

CLI 與每個模塊都是獨立產品，不共用版本號或 GitHub Release。日常發布只需使用單一入口；它會從 manifest/Cargo 自動推導版本與 tag，先完整建置、驗證，再於明確指定 `--push` 時建立 annotated tag 並推送以觸發 GitHub Actions：

```bash
# 本機完整 dry-run，不建 tag
tools/release/publish.sh module animation_tuner
tools/release/publish.sh cli

# 已合併至乾淨且同步的 main 後正式發布
tools/release/publish.sh module animation_tuner --push
tools/release/publish.sh cli --push
```

`--push` 要求工作樹乾淨、目前分支為 `main`，且 `HEAD` 精確等於 `origin/main`；本地或遠端已有同名 tag 也會拒絕。只需在 dirty 開發樹試跑時使用 `--allow-dirty`，它不能與 `--push` 並用。

| 產品 | Tag | Release 內容 |
|---|---|---|
| 模塊 | `module/<id>/v<semver>` | `<id>-<semver>.iimod`、`SHA256SUMS` |
| iimod CLI | `iimod/v<semver>` | `iimod-linux-x86_64`、`SHA256SUMS` |

每個 namespaced tag 只建置並發布對應產品，Release 一律不取代 repository-wide Latest。正式 Release 由 `publish.sh --push` 處理。底層機制是建立一個已存在且指向目前 commit 的 namespaced tag；以下手動 tag 指令只供維護／故障排查，不是日常發布流程：

```bash
git tag module/network_traffic/v1.5.0
git push origin module/network_traffic/v1.5.0

# CLI 有自己的版本生命週期
git tag iimod/v0.2.0
git push origin iimod/v0.2.0
```

Pages 會在 Release 變更後掃描所有 namespaced Releases，驗證精確資產名稱並重算 SHA256，再輸出：

- `https://ii.n1cat.xyz/index.json`：所有模塊各自最高 semver 的 `indexVersion: 1` 聚合索引
- `https://ii.n1cat.xyz/downloads/iimod/linux-x86_64`：最高 CLI semver 的穩定下載
- `https://ii.n1cat.xyz/downloads/iimod/linux-x86_64.sha256`：對應 checksum

因此合併模塊版本 bump 只會更新原始碼 catalog；對應的 `module/<id>/v<version>` Release 成功後，網站才會啟用下載。

首次啟用此流程時，建議先以 `tools/release/publish.sh cli --push` 發布目前 Cargo 版本的 CLI，再以 `tools/release/publish.sh module <id> --push` 發布模塊。Pages projection 會按目前存在的穩定 Releases 完整重建輸出：尚無 CLI 時不提供穩定 binary，尚無模塊時則輸出合法的空索引；刪除 Release 也會在下一次部署移除對應產品。

### Legacy `v1.4.0` 更新來源遷移

既有 `network_traffic 1.4.0` 安裝記住的是 `v1.4.0/index.json`。新 `module/network_traffic/v1.5.0` 發布且 Pages index 更新後，產生一次性 bridge：

```bash
curl --fail --location --output /tmp/iimp-index.json https://ii.n1cat.xyz/index.json
npm --prefix site run legacy:index -- \
  --index /tmp/iimp-index.json \
  --module network_traffic \
  --output /tmp/network-traffic-legacy-index.json
```

核對輸出的 version、GitHub HTTPS 資產 URL 與 SHA256 後，將它**取代**舊 `v1.4.0` Release 的 `index.json` 資產。不要向 legacy Release 加入新產品 artifact；它只作為舊 origin 到新不可變模塊資產的相容橋。

<details>
<summary>本機 dry-run（開發用）</summary>

```bash
# 模塊
tools/release/build-module.sh --allow-dirty modules/network_traffic module/network_traffic/v1.5.0
tools/release/verify-module.sh dist/release/module/network_traffic/v1.5.0

# CLI
tools/release/build-cli.sh --allow-dirty iimod/v1.1.0
tools/release/verify-cli.sh dist/release/iimod/v1.1.0
```

建置腳本預設要求 git tree 乾淨；`--allow-dirty` 只給本機試包用，正式 CI 不使用。

</details>

## 更新來源

每個模塊在安裝時記住自己的來源（存在 registry v2，協議零改動），清單只是讓人找得到模塊。**本 repository 發佈的 `.iimod` 內嵌穩定的 Pages origin**
（`https://ii.n1cat.xyz/index.json`）；Pages 會從各自獨立的 namespaced Releases 投影最高 semver。拿到檔案就能裝、
裝了就能 `iimod update`。其他發佈者仍可在 pack 時內嵌自己的 index；沒內嵌時，從 URL 安裝自動記同目錄的 `index.json`；
`--origin` 永遠可顯式覆寫（優先序：flag ＞ 內嵌 ＞ URL 同目錄）。來源是一個靜態 `index.json`，掛在任何
HTTPS 位置（GitHub raw / Releases / 自架皆可）：

<details>
<summary>index.json 範例</summary>

```json
{"indexVersion": 1,
 "modules": {
   "network_traffic": {
     "version": "1.5.0",
     "url": "network_traffic-1.5.0.iimod",
     "sha256": "…"}}}
```

</details>

- `url` 可相對於 index 位置；傳輸用系統 `curl`（僅 `https://` 與 `file://`，
  後者供區網分享與離線測試）
- 下載一律驗 `sha256`，不符即 exit 6，不落地
- Tier B 模塊的更新必須重新 `--allow-patches`（新版補丁可能不同），或用 `--allow-patches-to <檔案,…>` 只允許列出的檔案
- 更新走既有的交易性 install 管線：失敗回滾、設定保留、origin 延續；一個失敗不影響其他模塊
- `iimod pack` 強制要求 `--origin`（或明確 `--no-origin` 退出，僅供本機/開發用途）——
  沒帶任一 flag 會直接拒絕打包

## Exit codes（穩定契約）

| Exit code | 意義 |
|---|---|
| `0` | ok |
| `3` | 驗證失敗 |
| `4` | 探針失敗（絕對擋） |
| `5` | 依賴/衝突 |
| `6` | 完整性 |
| `7` | 狀態錯誤，包括電腦鎖著時（`--json` 的 `kind` 是 `locked`） |
| `8` | 錨點失敗 |
| `9` | Tier B 需 `--allow-patches` |
| `10` | 協議版本 |

## Repo 佈局

```text
spec/            SPEC-1.0.md＋fixtures（規範與測試語料）
tools/iimod/     Rust CLI（含單元與整合測試，涵蓋翻譯、交易、host generation 與 lock 回歸）
tools/release/   獨立 module / iimod CLI release build、verify 腳本
.github/         namespaced tag release workflows 與 Pages release projection
.claude/skills/  Claude Code project skills ×3
skills/          portable skill copies ×3
lib/             共用基礎設施母本（vendored golden masters）
tools/lib-sync/  母本副本檢查（ConfigLoader 規則＋白名單、SettingsKit 逐字相同）
tools/previews/  重畫網站上的模塊圖片（demo 資料、離屏執行）
site/            網站與文件（Vite＋React、VitePress）
docs/            模塊開發踩坑手冊（module-dev-gotchas.md）、README 圖片
modules/         第一方模塊
examples/        最小範例（hello_window）
```

---

License: MIT（工具/規格/host QML；各模塊依其 manifest 自訂）。
