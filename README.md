# CodePro AI Lab：五合一 AI × micro:bit 專題成果展示平台

一個純前端網站，用來展示五個「AI + micro:bit」學生專題。所有 AI 推論都在瀏覽器中執行，**不需要後端伺服器或資料庫**，影像與聲音不會上傳。

| # | 專題 | AI 類型 | 硬體重點 |
| --- | --- | --- | --- |
| 01 | 哈利波特 AI 聲控魔法迷宮 | 聲音（Speech Commands） | 加速度感測器、蜂鳴器 |
| 02 | AI 車牌辨識智慧閘門 | 影像分類 | SG90、紅綠 LED、蜂鳴器 |
| 03 | AI 無線智慧教室燈光 | 影像分類 | 兩塊 micro:bit 無線電、低電壓 LED |
| 04 | AI 智慧硬幣計數存錢筒 | 影像分類 | 紅外線感測器 |
| 05 | AI 體感姿態辨識跳舞機 | 姿勢（PoseNet） | 自製鋁箔踏板、LED、蜂鳴器 |

02 車牌與 04 硬幣另外提供**內建預訓練辨識器**（車牌 OCR、硬幣尺寸＋顏色），學生不用自己拍照訓練也能展示；01 迷宮可設定遮擋範圍，展示時不會先看到迷宮。

每個專題都有四個分頁：**專題介紹**、**模型測試**、**實際 DEMO**、**PPT 展示**，另外還有可收合的 **Serial Terminal**。

## 環境需求

- Node.js 20.19 以上（開發時使用 24）
- Chrome 或 Edge **桌面版**（Web Serial、攝影機、麥克風）
- Pose 專題需要網路（從 `storage.googleapis.com` 下載 PoseNet）

## 快速開始

```bash
npm install
npm run dev
```

開啟 `http://localhost:5173/`。

## 常用指令

| 指令 | 說明 |
| --- | --- |
| `npm run dev` | 開發伺服器（可讀取 `local-models/`、`local-presentations/`） |
| `npm run typecheck` | TypeScript / Vue 型別檢查 |
| `npm test` | 單元測試（Vitest，含 Web Serial 模擬） |
| `npm run test:e2e` | 瀏覽器端到端測試（Playwright，使用本機 Edge；`PW_CHANNEL=chrome` 可改用 Chrome） |
| `npm run build` | 型別檢查 → 建置 → 部署產物隱私檢查，輸出到 `dist/` |
| `npm run preview` | 預覽建置結果 |
| `npm run fixtures` | 產生測試用的假模型（隨機權重，只供自動化測試） |
| `npm run publish-models -- <專題 id…>` | 把 `local-models/` 的模型公開發佈到網站，部署後自動載入（見模型設定文件） |

## 技術與版本

Vue 3、TypeScript、Vite、Vue Router（Hash 模式）、TensorFlow.js 1.3.1、Teachable Machine Image 0.8.5 / Pose 0.8.6、Speech Commands 0.4.1、Tesseract.js 7（車牌 OCR，執行時從 jsDelivr 下載引擎與英文模型）、PDF.js、Web Serial API。

TensorFlow.js 固定在 1.3.1，因為 Teachable Machine 函式庫要求完全相同的版本；`package.json` 的 `overrides` 確保整個專案只有一份 tfjs，避免版本衝突。

## 專案結構

```
src/
  config/projects.ts     五個專題的文字內容與指令表（老師可直接修改）
  services/              Serial 連線服務、切換專題時的資源釋放
  ai/                    模型檔案解析與載入
  composables/           攝影機、麥克風、AI 推論迴圈
  components/            共用元件（Serial Terminal、模型載入、PDF 檢視器…）
  projects/<id>/         各專題 DEMO 與純邏輯（logic.ts 有單元測試）
docs/                    通訊協定、模型設定、部署、學生實作指南
local-models/            私人模型（已加入 .gitignore）
local-presentations/     私人簡報（已加入 .gitignore）
scripts/verify-dist.mjs  檢查部署產物不含模型、照片、聲音
```

## 文件

- [Serial 通訊協定](docs/serial-protocol.md)
- [AI 模型設定](docs/model-setup.md)
- [部署到 GitHub Pages](docs/deployment.md)
- 學生實作指南：[01 魔法迷宮](docs/student-guides/01-maze.md)、[02 車牌閘門](docs/student-guides/02-parking.md)、[03 教室燈光](docs/student-guides/03-lighting.md)、[04 硬幣存錢筒](docs/student-guides/04-coin.md)、[05 體感跳舞機](docs/student-guides/05-dance.md)

## 部署到 GitHub Pages（摘要）

1. 在 GitHub 建立儲存庫（例如 `CodePro-AI-Lab`）。
2. `git init` → `git add .` → **用 `git status` 確認沒有模型、照片、錄音、`.tm`、私人簡報** → `git commit`。
3. `git remote add origin …` → `git push -u origin main`。
4. 儲存庫 **Settings → Pages → Source** 選 **GitHub Actions**。
5. 推送到 `main` 後，`.github/workflows/deploy.yml` 會測試、建置、檢查並部署。

完整步驟見 [docs/deployment.md](docs/deployment.md)。

## 隱私與安全原則

- 學生模型、照片、錄音與 `.tm` 專案檔**不會**自動上傳或部署；`local-models/`、`local-presentations/`、`*.tm` 已加入 `.gitignore`，建置時 `verify-dist` 會再檢查一次。只有老師用 `npm run publish-models` 明確發佈的模型會公開（`public/published-models/`）。
- 模擬模式（模擬 AI、虛擬 micro:bit）一律清楚標示，**不得當成實際 AI 推論結果**。
- 「信心分數」是模型對單一畫面的把握程度，**不是準確率**。
- 網站不會編造 COM Port 名稱；連接埠一律由瀏覽器的選擇視窗提供。
- 教室燈光專題只使用低電壓 LED，**不可自行連接市電**。
- 學生指南只提供提示與驗收清單，不提供完整的 MakeCode 程式。
