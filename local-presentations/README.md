# local-presentations（私人簡報資料夾）

把尚未確認可以公開的簡報 PDF 放在這裡，檔名使用專題 id：

```
local-presentations/
  maze.pdf  parking.pdf  lighting.pdf  coin.pdf  dance.pdf
```

- 執行 `npm run dev` 時，「PPT 展示」分頁會自動讀取對應的 PDF。
- 除了這個 README 之外，此資料夾的所有內容都已加入 `.gitignore`，**不會被 commit，也不會被部署**。
- 確認可以公開的簡報，請改放到 `public/presentations/` 並依 [docs/deployment.md](../docs/deployment.md) 第 5 節加入版本控制。
- 展示時也可以直接在「PPT 展示」分頁按「選擇本機 PDF」開啟，檔案不會上傳。
