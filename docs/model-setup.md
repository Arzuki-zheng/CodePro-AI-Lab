# AI 模型設定指南

網站預設**不附任何學生模型**（除非老師用方式 D 明確公開發佈）。每個專題都需要學生用 Teachable Machine 訓練自己的模型，再用以下其中一種方式載入。所有推論都在瀏覽器中執行，**影像與聲音不會上傳到任何伺服器**。

## 1. 各專題需要的模型類型

| 專題 | Teachable Machine 專案類型 | 建議類別 |
| --- | --- | --- |
| 01 聲控魔法迷宮 | Audio Project（聲音） | `Background Noise`（必備）、`Lumos`、`Revelio` |
| 02 車牌智慧閘門 | Image Project（影像） | 每張車牌一個類別，例如 `ABC-1234`；建議加一個 `無車` |
| 03 智慧教室燈光 | Image Project（影像） | `看書`、`使用電腦`、`趴下休息`、`無人`（可選） |
| 04 智慧硬幣存錢筒 | Image Project（影像） | `1 元`、`5 元`、`10 元`、`背景`；可另加 `50 元` |
| 05 體感跳舞機 | Pose Project（姿勢） | `舉手`、`平舉`、`抱頭`、`一般站姿`（可選） |

- 類別名稱**不需要**跟上表完全一樣，網站不會強制改名。載入後到「模型測試 → 類別對應」把模型的類別配對到網站的角色即可。網站會先依名稱自動配對，配不到的再手動選。
- 車牌專題的每一個車牌類別都可以在 DEMO 頁設定成「允許」或「拒絕」。

## 2. 匯出模型

在 Teachable Machine 訓練完成後：

1. 按「Export Model」。
2. 選「TensorFlow.js」分頁。
3. 選「Download」，按「Download my model」，會得到一個 ZIP（例如 `tm-my-image-model.zip`）。

ZIP 內應包含：

| 檔案 | 說明 |
| --- | --- |
| `model.json` | 模型結構 |
| `metadata.json` | 類別名稱與模型類型 |
| `weights.bin` | 模型權重 |

> ⚠️ `.tm` 檔是 Teachable Machine 的「專案存檔」（含訓練用照片或錄音），**不是可推論的模型**，網站會拒絕載入。請勿把 `.tm` 檔放到公開的地方。

## 3. 載入方式

到專題的「模型測試」分頁，在「模型載入」區塊選擇以下任一種：

### 方式 A：選擇 ZIP 或檔案（最推薦）

- 直接選擇下載的 ZIP；或同時選取 `model.json`、`metadata.json`、`weights.bin` 三個檔案。
- 檔案只在這台電腦的瀏覽器記憶體中使用，**重新整理頁面後需要再載入一次**。

### 方式 B：本機開發資料夾 `local-models/`（只在 `npm run dev` 時可用）

把解壓縮後的模型放到：

```
local-models/
  maze/       model.json  metadata.json  weights.bin
  parking/    model.json  metadata.json  weights.bin
  lighting/   ...
  coin/       ...
  dance/      ...
```

執行 `npm run dev` 後，「模型載入」區塊會列出偵測到的資料夾，點一下即可載入。

- `local-models/` 已加入 `.gitignore`，**不會被 commit，也不會被部署**。
- 這個功能由開發伺服器提供，`npm run build` 的正式網站沒有這個功能。

### 方式 C：模型網址

貼上 Teachable Machine 的分享連結（例如 `https://teachablemachine.withgoogle.com/models/xxxxxxx/`），或任何含有 `model.json` 與 `metadata.json` 的資料夾網址。

- 使用分享連結代表模型已經上傳到 Google 的伺服器，**任何拿到連結的人都能下載模型**。是否使用請由老師決定。
- 網址會記在這台電腦的瀏覽器中（localStorage），方便下次使用。

### 方式 D：公開發佈到網站（部署後自動載入）

老師確認模型**可以公開**後，可以把 `local-models/` 中的模型發佈到網站：

```bash
npm run publish-models -- maze parking lighting coin   # 發佈指定專題
npm run publish-models -- --list                        # 查看已發佈的模型
npm run publish-models -- --remove coin                 # 取消發佈
```

- 腳本只會複製 `model.json`、`metadata.json` 與權重檔到 `public/published-models/<專題 id>/`，並產生 `index.json`；不會複製 `.tm`、照片或錄音。
- 部署後，進入「模型測試」或「實際 DEMO」分頁時會**自動載入**公開模型；按「卸載」後不會再自動載入，可按「載入公開模型」重新載入。
- 公開發佈代表**任何人都能從網站下載模型**，類別名稱也會公開。請確認已取得學生與家長同意。
- 學生重新訓練後，更新 `local-models/<專題 id>/` 再執行一次發佈指令即可。

### 方式 E：內建預訓練辨識器（車牌、硬幣，不需訓練）

學生自己拍照訓練的效果不理想時，02 車牌與 04 硬幣可以改用網站內建的辨識器，在「模型載入」按「使用內建辨識」：

| 專題 | 內建辨識器 | 需要準備 |
| --- | --- | --- |
| 02 車牌 | Tesseract.js 預訓練 OCR 讀出車牌文字，再與登記車牌比對 | 在「車牌 OCR 設定」輸入車牌號碼；**第一次使用需要網路**（從 jsDelivr 下載約 4 MB） |
| 04 硬幣 | 量測硬幣直徑與顏色（1 元 20 mm、5 元 22 mm、10 元 26 mm、50 元 28 mm） | 攝影機固定高度往下拍，用一枚硬幣校正 |

- 內建辨識器的結果一樣是「真的辨識」，不是模擬；類別會自動對應到專題角色。
- 網站會記住上次的選擇，下次進入時自動使用內建辨識器；按「卸載」或「載入公開模型」即可換回學生模型。
- 詳細操作請看學生指南 02、04。

## 4. 載入後的檢查

- **類型不符**：例如在聲音專題載入影像模型，網站會顯示「模型類型不符」並拒絕。
- **類別清單**：確認類別名稱都正確，並在「類別對應」完成配對；缺少必要角色時會顯示提醒。
- **信心分數**：每個類別的長條代表模型「對這個畫面的把握程度」，總和約為 100%。**信心分數不等於準確率**：準確率要用一組測試資料統計答對的比例才能得到。
- **門檻**：預設 80%。最高分的類別要超過門檻才算「辨識成立」。
- **推論速度**：顯示每次推論的毫秒數與每秒次數。Image 與 Pose 最多每秒 15 次，以降低電腦負擔。

## 5. 特別注意

### Pose（姿勢）模型需要網路

Teachable Machine Pose 會先用 PoseNet 找出人體關鍵點。PoseNet 的權重**不在學生模型內**，載入時會從 `storage.googleapis.com` 下載，所以展示時電腦必須能連上網路。

### Audio（聲音）模型

- 一定要有「Background Noise」類別，並錄製足夠的環境噪音。
- 盡量在展示現場錄製或補錄背景聲音。
- 蜂鳴器的聲音可能被誤認為咒語，迷宮 DEMO 預設在送出蜂鳴器相關指令後暫停辨識 1.5 秒。

### 攝影機鏡像

Teachable Machine 預設以鏡像畫面訓練，網站預設也是鏡像。如果訓練時關閉了鏡像（Flip），請在輸入區取消勾選「鏡像畫面」。

### 模擬模式

沒有模型時，DEMO 頁可以開啟「模擬 AI 結果」，用滑桿或按鈕手動產生分數。模擬結果一律以斜紋與「模擬」字樣標示，**不可以當成實際 AI 推論結果展示或報告**。

## 6. 隱私原則

- 不要把學生的模型、照片、錄音或 `.tm` 檔 commit 到公開的 GitHub 儲存庫。
- `npm run build` 最後會執行 `scripts/verify-dist.mjs`，若部署產物中出現 `model.json`、`weights.bin`、`.tm`、圖片、聲音或影片，建置會失敗。唯一例外是老師用 `npm run publish-models` 明確發佈到 `published-models/` 的模型檔，建置時會逐一列出。
