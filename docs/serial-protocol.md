# Serial 通訊協定（網站 ⇄ micro:bit）

本文件說明 CodePro AI Lab 網站與 micro:bit 之間的 USB Serial 通訊規則。五個專題共用同一套格式，只有指令內容不同。

## 1. 連線參數

| 項目 | 設定 |
| --- | --- |
| 介面 | USB Serial（瀏覽器 Web Serial API，限 Chrome / Edge 桌面版） |
| 鮑率（Baud Rate） | **115200**（網站預設值，可在 Serial Terminal 調整） |
| 資料格式 | 8 資料位元、無同位檢查、1 停止位元（8N1） |
| 文字編碼 | UTF-8（指令只使用英文字母、數字與冒號） |
| 分隔符號 | 每一則訊息以 **LF（`\n`）** 結尾；網站會自動忽略 CR（`\r`） |

micro:bit MakeCode 的 `serial.writeLine()` 會送出 `\r\n`，網站可以正確處理，不需要另外調整。

## 2. 訊息格式

```
指令[:參數1[:參數2]]\n
```

- 一行只放一則訊息，例如 `MOVE:UP`、`PAD:LEFT:DOWN`、`TOTAL:36`。
- 網站比對時會把整行轉成大寫並移除前後空白，所以 `move:up` 也能被接受；但建議一律使用大寫。
- 數字參數必須是整數，例如 `RADAR:7`、`TOTAL:120`。
- 一行最長 512 個字元；超過時網站會把目前緩衝區當成一行處理，避免記憶體無限增加。
- 不認得的訊息會顯示在 Serial Terminal，但不會觸發任何動作。

### 回覆確認 ACK

需要確認的專題（車牌閘門、教室燈光、硬幣存錢筒）建議 micro:bit 收到指令後回傳：

```
ACK:<收到的完整指令>
```

例如收到 `COIN:5` 時回傳 `ACK:COIN:5`。網站以 ACK 判斷「micro:bit 已收到」，但**狀態仍以後續的狀態回報為準**（例如燈光以 `LIGHT_STATUS` 為準、金額以 `TOTAL` 為準）。

## 3. 網站的傳送規則

為了避免 micro:bit 的接收緩衝區被灌爆，網站對 AI 觸發的指令做了以下保護：

| 機制 | 說明 |
| --- | --- |
| 去重複 | 同一個 AI 結果持續時只送一次，例如持續辨識到同一張車牌不會一直送 `ALLOW`。 |
| 穩定時間 | 辨識結果需維持一段時間（各專題可在 DEMO 設定調整）才會送出。 |
| 冷卻時間 | 觸發後一段時間內不再觸發相同動作。 |
| 速率限制 | 全站每秒最多送出 20 行，超過的指令會被略過並記錄在 Terminal。 |
| 序列化寫入 | 同一時間只有一筆寫入，不會發生兩則訊息交錯。 |

**不會每一個畫面都送一次指令。** 手動在 Terminal 送出的指令不受去重複限制，但仍受速率限制。

## 4. 連線狀態與錯誤處理

- 網站**不會自行編造 COM Port 名稱**，連接埠由瀏覽器的選擇視窗列出，網站只顯示瀏覽器提供的 USB VID / PID。
- 使用者在選擇視窗按「取消」不算錯誤。
- 連接埠被其他程式（例如 MakeCode 的序列埠監看視窗、Arduino IDE）佔用時，網站會提示「連接埠可能已被其他程式開啟」。
- 拔除 USB 時，網站會偵測到斷線、釋放讀寫鎖並顯示「已中斷」，**不會假裝仍然連線**。
- 切換到其他專題時，網站會自動中斷 Serial、關閉攝影機與麥克風、停止推論迴圈。

## 5. 各專題指令總表

> 箭頭方向：`網站 → micro:bit` 表示網站送出，`micro:bit → 網站` 表示 micro:bit 送出。

### 01 哈利波特 AI 聲控魔法迷宮

| 方向 | 指令 | 說明 |
| --- | --- | --- |
| micro:bit → 網站 | `MOVE:UP` / `MOVE:DOWN` / `MOVE:LEFT` / `MOVE:RIGHT` | 傾斜方向，移動一格 |
| 網站 → micro:bit | `COLLISION` | 撞牆提示音 |
| 網站 → micro:bit | `LUMOS:UP` / `DOWN` / `LEFT` / `RIGHT` | Lumos：下一步的方向（BFS 最短路徑） |
| 網站 → micro:bit | `RADAR:<步數>` | Revelio：到出口的最短步數 |
| 網站 → micro:bit | `WIN` | 抵達出口 |
| 網站 → micro:bit | `RESET` | 重新開始 |

網站每 150 ms 最多接受一次移動（可調整），micro:bit 也應自行控制傳送頻率。

### 02 AI 車牌辨識智慧閘門

| 方向 | 指令 | 說明 |
| --- | --- | --- |
| 網站 → micro:bit | `ALLOW` | 允許通行：綠燈、開門 |
| 網站 → micro:bit | `DENY` | 拒絕：紅燈、警示音 |
| 網站 → micro:bit | `OPEN` / `CLOSE` | 手動開／關門（測試用） |
| 網站 → micro:bit | `RESET` | 回到初始狀態 |
| micro:bit → 網站 | `GATE:OPEN` / `GATE:CLOSED` | 閘門實際狀態 |
| micro:bit → 網站 | `ACK:<指令>` | 已收到指令 |

### 03 AI 無線智慧教室燈光

| 方向 | 指令 | 說明 |
| --- | --- | --- |
| 網站 → micro:bit A | `LIGHT:ON` / `LIGHT:OFF` | 開燈／關燈 |
| micro:bit A → 網站 | `ACK:LIGHT:ON` / `ACK:LIGHT:OFF` | A 已收到（尚未代表燈已改變） |
| micro:bit A → 網站 | `LIGHT_STATUS:ON` / `LIGHT_STATUS:OFF` | 接收端 B 回報的實際燈光狀態 |

網站送出後顯示「指令已送出」，收到 `LIGHT_STATUS` 才顯示「已確認」。

### 04 AI 智慧硬幣計數存錢筒

| 方向 | 指令 | 說明 |
| --- | --- | --- |
| 網站 → micro:bit | `COIN:1` / `COIN:5` / `COIN:10` / `COIN:50` | 待投入面額（50 元只在模型有此類別時出現） |
| 網站 → micro:bit | `COIN:CANCEL` | 取消待投入面額 |
| 網站 → micro:bit | `RESET` | 金額歸零，micro:bit 應回傳 `TOTAL:0` |
| micro:bit → 網站 | `ACK:<指令>` | 已收到 |
| micro:bit → 網站 | `SENSOR:DETECTED` | 紅外線偵測到硬幣通過 |
| micro:bit → 網站 | `ACCEPTED:<面額>` | 已接受這枚硬幣 |
| micro:bit → 網站 | `TOTAL:<累積金額>` | **正式金額**，網站畫面以此為準 |

### 05 AI 體感姿態辨識跳舞機

| 方向 | 指令 | 說明 |
| --- | --- | --- |
| micro:bit → 網站 | `PAD:LEFT:DOWN` / `PAD:LEFT:UP` | 左踏板踩下／放開 |
| micro:bit → 網站 | `PAD:RIGHT:DOWN` / `PAD:RIGHT:UP` | 右踏板踩下／放開 |
| 網站 → micro:bit | `GAME:START` / `GAME:STOP` | 遊戲開始／結束 |
| 網站 → micro:bit | `TARGET:LEFT` / `TARGET:RIGHT` | 這一拍要踩的踏板 |
| 網站 → micro:bit | `RESULT:CORRECT` / `RESULT:WRONG` | 這一拍的結果 |
| 網站 → micro:bit | `SCORE:<分數>` | 目前分數 |

## 6. 用 Serial Terminal 測試

1. 點右上角的 Terminal 圖示（或頁面底部的「Serial Terminal」列）展開終端機。
2. 選擇鮑率（預設 115200），按「連線」並在瀏覽器視窗中選擇 micro:bit。
3. **測試 micro:bit 接收**：點快速指令按鈕或手動輸入指令後按 Enter，觀察 micro:bit 的反應。
4. **測試 micro:bit 傳送**：操作 micro:bit（傾斜、踩踏板、投幣），觀察 Terminal 的 RX 紀錄。
5. 每筆紀錄都有時間戳記；TX 為網站送出、RX 為 micro:bit 傳來。
6. 沒有硬體時，可以在 DEMO 頁開啟「虛擬 micro:bit」，或在 Terminal 使用「模擬「micro:bit 傳來」」按鈕。模擬訊息會明確標示為「模擬」，不代表真正的硬體回應。
