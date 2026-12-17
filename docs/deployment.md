# 部署到 GitHub Pages

本網站是純前端靜態網站，`npm run build` 產生的 `dist/` 可以放在任何靜態主機。以下說明使用 GitHub Actions 自動部署到 GitHub Pages。

## 1. 部署前確認（隱私）

部署前請再次確認，以下內容**不會**出現在儲存庫或部署產物中：

| 內容 | 保護方式 |
| --- | --- |
| 學生模型 `local-models/` | `.gitignore` 排除；只有 dev server 會讀取 |
| 私人簡報 `local-presentations/` | `.gitignore` 排除；只有 dev server 會讀取 |
| Teachable Machine 專案檔 `*.tm` | `.gitignore` 排除；`verify-dist` 檢查 |
| `public/presentations/*.pdf` | `.gitignore` 預設排除（見第 5 節） |
| 部署產物中的模型、圖片、聲音、影片 | `scripts/verify-dist.mjs` 檢查，發現即中止建置 |
| 老師明確公開的模型 `public/published-models/` | 只允許 `npm run publish-models` 產生的模型檔；建置時列出，會被公開部署 |

執行 `git status` 時，若看到上述檔案出現在待 commit 清單中，請先停下來檢查 `.gitignore`。

## 2. 建立儲存庫並推送

> 建議先建立**私人（Private）**儲存庫，確認內容無誤再決定是否公開。注意：GitHub Free 方案的私人儲存庫無法使用 GitHub Pages，需要 Pro / Team / Education 方案，或改為公開儲存庫。

1. 在 GitHub 建立新的儲存庫，例如 `CodePro-AI-Lab`，**不要**勾選自動新增 README。
2. 在專案資料夾中執行：

   ```bash
   git init
   git add .
   git status          # 確認沒有模型、照片、錄音、.tm、私人簡報
   git commit -m "CodePro AI Lab 初版"
   git branch -M main
   git remote add origin https://github.com/<帳號>/CodePro-AI-Lab.git
   git push -u origin main
   ```

## 3. 啟用 GitHub Pages

1. 到儲存庫的 **Settings → Pages**。
2. 「Build and deployment」的 **Source** 選擇 **GitHub Actions**。
3. 回到 **Actions** 分頁，`Deploy to GitHub Pages` 工作流程會在每次推送到 `main` 時自動執行；也可以手動按「Run workflow」。
4. 完成後網址為：`https://<帳號>.github.io/CodePro-AI-Lab/`

工作流程（`.github/workflows/deploy.yml`）會依序執行：

1. `npm ci` 安裝固定版本的套件
2. `npm test` 單元測試
3. `npm run build`：型別檢查 → Vite 建置 → `verify-dist` 隱私檢查
4. 上傳 `dist/` 並部署

任何一步失敗都不會部署。

## 4. 路徑設定

- 網站使用**相對路徑**（Vite `base: './'`）與 **Hash 路由**（網址中的 `#/p/maze/demo`），放在任何子路徑都能正常運作，重新整理也不會出現 404。
- 如果需要絕對路徑，可在建置時設定環境變數，例如 `VITE_BASE=/CodePro-AI-Lab/ npm run build`。

## 5. 公開簡報 PDF

每個專題的「PPT 展示」分頁會依序尋找：

1. 使用者在頁面上選擇的本機 PDF（不會上傳）
2. （僅 `npm run dev`）`local-presentations/<專題 id>.pdf`
3. `public/presentations/<檔名>.pdf`，檔名為 `maze.pdf`、`parking.pdf`、`lighting.pdf`、`coin.pdf`、`dance.pdf`

`public/presentations/*.pdf` 預設被 `.gitignore` 排除，避免不小心公開學生簡報。**確認簡報可以公開**（沒有學生全名、照片、校內資訊）後，可以用下列指令強制加入：

```bash
git add -f public/presentations/maze.pdf
```

沒有簡報時，網站會顯示「這個專題的簡報尚未提供」的說明，不會顯示假的投影片。

## 6. 瀏覽器需求

| 功能 | 需求 |
| --- | --- |
| Web Serial | Chrome 或 Edge **桌面版**（89 版以上）；必須是 HTTPS 或 `localhost` |
| 攝影機／麥克風 | HTTPS 或 `localhost`，並允許瀏覽器權限 |
| Pose 模型 | 需要網路，從 `storage.googleapis.com` 下載 PoseNet |

GitHub Pages 預設提供 HTTPS，符合上述需求。

## 7. 本機預覽正式版

```bash
npm run build
npm run preview
```

開啟終端機顯示的網址（預設 `http://localhost:4173/`）。
