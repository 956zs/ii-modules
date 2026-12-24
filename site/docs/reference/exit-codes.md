---
description: iimod CLI 的穩定 exit code 契約,適合腳本化與問題回報。
---

# Exit codes

`iimod` 的 exit code 是**穩定契約**(stable API),適合腳本化與問題回報。

| Exit code | 意義 |
| --- | --- |
| `0` | 成功 |
| `3` | 驗證失敗(manifest、佈局、capabilities lint) |
| `4` | 探針失敗(相容性不符,**絕對擋**) |
| `5` | 依賴或衝突 |
| `6` | 完整性(sha256 不符,檔案不落地) |
| `7` | 狀態錯誤 |
| `8` | 錨點失敗(Tier B 補丁定位不到) |
| `9` | Tier B 需要 `--allow-patches` |
| `10` | 協議版本不支援(`protocolVersion` 超出工具範圍) |

## 常見情境

- **exit 4**:dots-hyprland 改了模塊依賴的 API 表面。等模塊作者發相容新版,或回報 issue。
- **exit 6**:下載內容與 index.json 宣告的 sha256 不符——可能是來源被竄改或發佈失誤,**不要**繞過。
- **exit 7**,訊息是 `host bundle manifest corrupt`:這份 `iimod`(1.2.0–1.5.1)比桌面上的模塊頁舊,升級它。不要刪檔。
- **exit 7**,訊息是 `the PC is locked`:鎖定畫面是 shell 畫的,而 shell 的檔案一變它就會重新載入,鎖著時重新載入會讓輸入密碼的地方消失。先解鎖,再跑一次。訊息是 `Hyprland does not say whether the PC is locked` 時再試一次;一直這樣的話,先關掉 shell。不是 Hyprland 就不檢查。
- **exit 9**:這是 Tier B 模塊,確認你理解它會修改 stock 檔後,加 `--allow-patches` 重跑。
