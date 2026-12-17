# local-models（私人模型資料夾）

把 Teachable Machine 匯出的模型解壓縮到這裡，執行 `npm run dev` 時網站的「模型載入」區塊會自動列出。

```
local-models/
  maze/       model.json  metadata.json  weights.bin
  parking/    model.json  metadata.json  weights.bin
  lighting/   model.json  metadata.json  weights.bin
  coin/       model.json  metadata.json  weights.bin
  dance/      model.json  metadata.json  weights.bin
```

- 除了這個 README 之外，此資料夾的所有內容都已加入 `.gitignore`，**不會被 commit**。
- 只有開發伺服器（`npm run dev`）會讀取這裡；`npm run build` 的正式網站不包含這些檔案，`verify-dist` 也會再檢查一次。
- 請勿放入 `.tm` 專案檔、訓練用照片或錄音。

詳細說明請看 [docs/model-setup.md](../docs/model-setup.md)。
