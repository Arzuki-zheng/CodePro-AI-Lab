/**
 * 五個專題的內容設定檔。
 *
 * 老師可以直接修改這個檔案中的文字（專題動機、目標、元件、流程……），
 * 不需要改動任何 Vue 元件。
 *
 * 模型類別名稱「不要」寫死在程式中：roles.expected 只是用來自動配對的提示，
 * 實際對應可以在網站「模型測試」頁的「類別對應」中調整。
 */
import type { ProjectConfig, ProjectId } from '@/types/project'

export const PROJECTS: ProjectConfig[] = [
  {
    id: 'maze',
    no: '01',
    title: '哈利波特 AI 聲控魔法迷宮',
    shortTitle: '聲控魔法迷宮',
    summary: '傾斜 micro:bit 在黑暗迷宮中前進，念出咒語 Lumos 照亮道路、Revelio 啟動雷達，靠 AI 聲音辨識找到出口。',
    aiKind: 'audio',
    icon: 'wand',
    accent: '#7c5cff',
    accentContrast: '#ffffff',
    roles: [
      { key: 'lumos', label: 'Lumos（照明咒）', expected: ['Lumos', 'lumos', '路摸思'], description: '提示下一步方向並短暫照亮附近區域' },
      { key: 'revelio', label: 'Revelio（顯形咒）', expected: ['Revelio', 'revelio'], description: '啟動雷達，依出口距離讓蜂鳴器發出不同頻率' },
      { key: 'background', label: '背景聲音', expected: ['Background', 'Background Noise', '背景', '背景噪音', '_background_noise_'], multiple: true, description: '環境噪音，不觸發任何魔法' },
    ],
    intro: {
      motivation:
        '在《哈利波特》裡，巫師只要念出咒語就能讓魔杖發光。我們想知道：如果用 AI 聽懂我們念的咒語，再搭配 micro:bit 的傾斜感測器，能不能做出一個「看不見地圖、只能靠魔法找路」的迷宮遊戲？',
      goals: [
        '訓練能分辨 Lumos、Revelio 與背景聲音的 AI 聲音模型。',
        '用 micro:bit 的加速度感測器偵測傾斜方向，控制玩家上下左右移動。',
        '設計看不見完整地圖的迷宮，讓玩家必須使用魔法提示才能找到出口。',
        '用蜂鳴器與 LED 把遊戲狀態回饋到 micro:bit 上。',
      ],
      aiPrinciple: [
        '麥克風收到的聲音會先轉換成「頻譜圖」（聲音在不同頻率的強弱隨時間變化的圖）。',
        'Teachable Machine 的聲音模型把頻譜圖當成圖片來學習，分辨每一種咒語的特徵。',
        '模型每次輸出每個類別的「信心分數」，分數最高且超過門檻的咒語才會觸發魔法。',
        '為了避免蜂鳴器聲音被誤認為咒語，蜂鳴器響起後會暫停一小段時間不觸發魔法。',
      ],
      architecture: [
        { id: 'mic', label: '麥克風', detail: '收集玩家念出的咒語', kind: 'input' },
        { id: 'ai', label: 'AI 聲音辨識', detail: 'Speech Commands 在瀏覽器推論', kind: 'ai' },
        { id: 'web', label: '迷宮遊戲（網站）', detail: '迷宮、BFS 最短路徑、魔法邏輯', kind: 'web' },
        { id: 'serial', label: 'USB Serial', detail: '115200 baud，一行一個指令', kind: 'serial' },
        { id: 'mb', label: 'micro:bit', detail: '傾斜偵測、LED、蜂鳴器', kind: 'microbit' },
      ],
      components: [
        { name: 'micro:bit V2', purpose: '加速度感測器偵測傾斜、LED 顯示方向' },
        { name: '蜂鳴器（或 micro:bit V2 內建喇叭）', purpose: '撞牆提示、雷達掃描聲' },
        { name: 'USB 傳輸線', purpose: '電腦與 micro:bit 的 Serial 通訊' },
        { name: '電腦麥克風', purpose: '接收咒語聲音' },
      ],
      flow: [
        '玩家傾斜 micro:bit，micro:bit 傳送 MOVE:UP / DOWN / LEFT / RIGHT。',
        '網站移動玩家；撞到牆時回傳 COLLISION，micro:bit 發出提示音。',
        '玩家念出 Lumos：AI 辨識成功後，網站照亮附近區域，並傳送 LUMOS:方向。',
        '玩家念出 Revelio：網站用 BFS 計算到出口的步數，傳送 RADAR:距離。',
        '抵達出口時網站傳送 WIN，micro:bit 播放勝利音效。',
      ],
      division: {
        web: ['AI 聲音辨識與信心門檻', '迷宮產生與顯示', 'BFS 最短路徑距離計算', '魔法冷卻時間與使用次數', '撞牆判斷與通關判斷'],
        microbit: ['讀取加速度感測器判斷傾斜方向', '控制傳送 MOVE 指令的頻率', '依 LUMOS 方向顯示 LED 箭頭', '依 RADAR 距離改變蜂鳴器頻率', '撞牆與勝利音效'],
      },
      notes: ['蜂鳴器聲音可能被麥克風收到，網站預設在發送蜂鳴器相關指令後暫停咒語辨識 1.5 秒，可在 DEMO 頁調整。'],
    },
    serial: {
      fromMicrobit: [
        { command: 'MOVE:UP', description: '向上移動一格（micro:bit 向前傾）' },
        { command: 'MOVE:DOWN', description: '向下移動一格（micro:bit 向後傾）' },
        { command: 'MOVE:LEFT', description: '向左移動一格' },
        { command: 'MOVE:RIGHT', description: '向右移動一格' },
      ],
      toMicrobit: [
        { command: 'COLLISION', description: '撞到牆，請發出撞牆提示音' },
        { command: 'LUMOS:UP', description: 'Lumos 提示：下一步往上（另有 DOWN / LEFT / RIGHT）', example: 'LUMOS:LEFT' },
        { command: 'RADAR:距離', description: 'Revelio 雷達：到出口的最短步數，數字越小蜂鳴越快', example: 'RADAR:7' },
        { command: 'WIN', description: '抵達出口，播放勝利效果' },
        { command: 'RESET', description: '遊戲重新開始，清除 LED 與聲音' },
      ],
      quickCommands: ['COLLISION', 'LUMOS:UP', 'LUMOS:RIGHT', 'RADAR:3', 'RADAR:12', 'WIN', 'RESET'],
    },
    presentationFile: 'maze.pdf',
    studentGuide: 'docs/student-guides/01-maze.md',
  },
  {
    id: 'parking',
    no: '02',
    title: 'AI 車牌辨識智慧閘門',
    shortTitle: '車牌智慧閘門',
    summary: '用 AI 影像分類辨認登記過的車牌，允許的車輛自動開門、未登記的車輛拒絕通行，並記錄每一次通行。',
    aiKind: 'image',
    icon: 'gate',
    accent: '#2f80ed',
    accentContrast: '#ffffff',
    roles: [
      { key: 'background', label: '無車／背景', expected: ['Background', '背景', '無車', '空白', 'None', 'Nothing', 'Noise', '雜訊', '噪音', '無車牌'], multiple: true, optional: true, description: '沒有車牌時的畫面，不會觸發閘門' },
    ],
    intro: {
      motivation:
        '社區停車場常常需要警衛確認車牌才能開門。我們想讓 AI 認得「已登記的車牌」，自動決定要不要開門，並把通行紀錄保存下來。',
      goals: [
        '訓練能分辨數個固定車牌的 AI 影像分類模型。',
        '設定允許通行的車牌名單。',
        '辨識結果穩定後才觸發閘門，避免同一台車重複觸發馬達。',
        '用 SG90 伺服馬達、紅綠 LED 與蜂鳴器做出閘門。',
      ],
      aiPrinciple: [
        '攝影機畫面會被裁切成 224×224 的正方形影像，送進 MobileNet 擷取影像特徵。',
        'Teachable Machine 在 MobileNet 後面加上一層小型分類器，學會分辨每一張車牌的樣子。',
        '學生模型是「整張車牌影像分類」，只能認得訓練過的車牌；網站另外提供內建車牌 OCR（Tesseract.js 預訓練模型），可直接讀出車牌文字。',
        '同一個類別需要連續一段時間維持高信心分數，網站才會做出開門或拒絕的決定。',
      ],
      architecture: [
        { id: 'cam', label: '攝影機', detail: '拍攝車牌', kind: 'input' },
        { id: 'ai', label: 'AI 影像分類', detail: 'Teachable Machine Image', kind: 'ai' },
        { id: 'web', label: '閘門控制邏輯（網站）', detail: '允許名單、穩定時間、冷卻', kind: 'web' },
        { id: 'serial', label: 'USB Serial', detail: 'ALLOW / DENY / OPEN / CLOSE', kind: 'serial' },
        { id: 'mb', label: 'micro:bit', detail: 'SG90、紅綠 LED、蜂鳴器', kind: 'microbit' },
      ],
      components: [
        { name: 'micro:bit V2 + 擴充板', purpose: '控制馬達與 LED' },
        { name: 'SG90 伺服馬達', purpose: '帶動閘門柵欄升降' },
        { name: '紅色、綠色 LED', purpose: '顯示拒絕／允許' },
        { name: '蜂鳴器', purpose: '拒絕通行時發出警示' },
        { name: '列印的車牌卡片', purpose: '模擬車輛車牌' },
      ],
      flow: [
        '把車牌卡片放到攝影機前，AI 即時計算每個車牌類別的信心分數。',
        '同一個車牌連續穩定超過設定時間，網站判斷是否在允許名單內。',
        '允許：網站傳送 ALLOW；拒絕：網站傳送 DENY。',
        'micro:bit 控制馬達與燈號，並回傳 GATE:OPEN 或 GATE:CLOSED。',
        '網站依 micro:bit 回報更新閘門動畫，並記錄到通行紀錄。',
      ],
      division: {
        web: ['車牌影像分類', '辨識穩定時間與冷卻時間', '允許通行名單', '通行紀錄', '閘門狀態顯示（以 micro:bit 回報為準）'],
        microbit: ['收到 ALLOW 時亮綠燈並開門', '收到 DENY 時亮紅燈並發出警示音', '開門一段時間後自動關門', '回報 GATE:OPEN / GATE:CLOSED', '收到指令後回傳 ACK'],
      },
      notes: ['兩種辨識方式可在「模型測試」切換：學生訓練的影像分類模型，或內建車牌 OCR（輸入車牌號碼即可，不需拍照訓練；第一次使用需要網路下載 OCR 模型）。'],
    },
    serial: {
      toMicrobit: [
        { command: 'ALLOW', description: '允許通行：亮綠燈、開門' },
        { command: 'DENY', description: '拒絕通行：亮紅燈、警示音、不開門' },
        { command: 'OPEN', description: '手動開門（測試用）' },
        { command: 'CLOSE', description: '手動關門（測試用）' },
        { command: 'RESET', description: '回到初始狀態：關門、熄燈' },
      ],
      fromMicrobit: [
        { command: 'GATE:OPEN', description: '閘門已打開' },
        { command: 'GATE:CLOSED', description: '閘門已關閉' },
        { command: 'ACK:指令', description: '已收到指令', example: 'ACK:ALLOW' },
      ],
      quickCommands: ['ALLOW', 'DENY', 'OPEN', 'CLOSE', 'RESET'],
    },
    builtinRecognizer: {
      id: 'plate-ocr',
      title: '內建車牌 OCR（預訓練，不需訓練）',
      description: '使用 Tesseract.js 預訓練模型讀出車牌文字，再和登記的車牌號碼比對。只需輸入車牌號碼，不需要拍照訓練。第一次使用需要網路下載約 4 MB 的 OCR 模型。',
    },
    presentationFile: 'parking.pdf',
    studentGuide: 'docs/student-guides/02-parking.md',
  },
  {
    id: 'lighting',
    no: '03',
    title: 'AI 無線智慧教室燈光',
    shortTitle: '智慧教室燈光',
    summary: 'AI 判斷同學正在看書、用電腦或趴下休息；休息超過設定時間才透過兩塊 micro:bit 的無線電關燈，節省能源。',
    aiKind: 'image',
    icon: 'bulb',
    accent: '#e09b12',
    accentContrast: '#1d1503',
    roles: [
      { key: 'reading', label: '看書', expected: ['看書', 'Reading', 'Book'], description: '需要照明，維持開燈' },
      { key: 'computer', label: '使用電腦', expected: ['使用電腦', '用電腦', '玩電腦', '電腦', 'Computer', 'Laptop'], description: '需要照明，維持開燈' },
      { key: 'resting', label: '趴下休息', expected: ['趴下休息', '休息', '趴睡', '睡覺', 'Rest', 'Sleep', 'Sleeping'], description: '持續達指定秒數後關燈' },
      { key: 'empty', label: '無人', expected: ['無人', '沒人', 'Empty', 'Nobody', 'Background', '背景'], optional: true, description: '座位沒有人' },
    ],
    intro: {
      motivation:
        '午休或下課時，教室的燈常常一直開著。我們希望 AI 能看懂同學現在需不需要燈光，在大家趴下休息一段時間後，自動把燈關掉。',
      goals: [
        '訓練能分辨看書、使用電腦、趴下休息、無人的 AI 影像模型。',
        '休息狀態必須持續一段時間才關燈，避免誤判。',
        '用兩塊 micro:bit 的無線電（Radio）把指令送到燈光控制端。',
        '燈光狀態以接收端回報為準，手動控制永遠優先。',
      ],
      aiPrinciple: [
        '攝影機畫面經過 MobileNet 擷取特徵，再由學生訓練的分類器判斷目前的狀態。',
        '每一個畫面都會得到四個類別的信心分數；分數不夠高時網站不會自動關燈。',
        '「持續時間」的設計：連續辨識為趴下休息達指定秒數，才送出關燈指令。',
      ],
      architecture: [
        { id: 'cam', label: '攝影機', detail: '拍攝座位', kind: 'input' },
        { id: 'ai', label: 'AI 影像分類', detail: '看書／電腦／休息／無人', kind: 'ai' },
        { id: 'web', label: '燈光邏輯（網站）', detail: '休息倒數、自動／手動模式', kind: 'web' },
        { id: 'serial', label: 'USB Serial', detail: 'LIGHT:ON / LIGHT:OFF', kind: 'serial' },
        { id: 'mbA', label: 'micro:bit A', detail: '轉送指令（發射端）', kind: 'microbit' },
        { id: 'radio', label: 'Radio 無線電', detail: '同一個群組編號', kind: 'radio' },
        { id: 'mbB', label: 'micro:bit B', detail: '控制 LED 燈光（接收端）', kind: 'hardware' },
      ],
      components: [
        { name: 'micro:bit × 2', purpose: 'A 連接電腦、B 控制燈光' },
        { name: 'LED 燈條或多顆 LED（低電壓）', purpose: '模擬教室燈光' },
        { name: '電池盒', purpose: '供電給接收端 micro:bit B' },
        { name: 'USB 傳輸線', purpose: '電腦與 micro:bit A 的 Serial 通訊' },
      ],
      flow: [
        'AI 判斷目前狀態；看書或使用電腦時，網站送出 LIGHT:ON。',
        '辨識為趴下休息時開始倒數，持續達設定秒數才送出 LIGHT:OFF。',
        'micro:bit A 透過 Radio 把指令轉送給 micro:bit B。',
        'micro:bit B 控制燈光後回傳狀態，micro:bit A 再以 LIGHT_STATUS 回報網站。',
        '網站收到 LIGHT_STATUS 才把燈光動畫更新成「已確認」。',
      ],
      division: {
        web: ['AI 狀態辨識', '休息持續時間判斷與倒數', '自動／手動模式切換', '信心不足或斷線時停止自動關燈', '顯示「已送出」與「已確認」的差別'],
        microbit: ['micro:bit A：Serial 與 Radio 互相轉送', 'micro:bit B：依指令控制 LED 燈光', 'B 回傳燈光狀態給 A', 'A 回傳 LIGHT_STATUS 與 ACK 給網站'],
      },
      notes: [
        '安全規範：開發與展示一律使用低電壓 LED 模擬燈光，不可自行連接 110V 市電。',
        '若要控制真正的教室照明，必須由學校總務或合格人員採用校方允許的安全方式。',
      ],
    },
    serial: {
      toMicrobit: [
        { command: 'LIGHT:ON', description: '開燈' },
        { command: 'LIGHT:OFF', description: '關燈' },
      ],
      fromMicrobit: [
        { command: 'LIGHT_STATUS:ON', description: '接收端確認：燈已開' },
        { command: 'LIGHT_STATUS:OFF', description: '接收端確認：燈已關' },
        { command: 'ACK:指令', description: 'micro:bit A 已收到指令', example: 'ACK:LIGHT:OFF' },
      ],
      quickCommands: ['LIGHT:ON', 'LIGHT:OFF'],
    },
    presentationFile: 'lighting.pdf',
    studentGuide: 'docs/student-guides/03-lighting.md',
  },
  {
    id: 'coin',
    no: '04',
    title: 'AI 智慧硬幣計數存錢筒',
    shortTitle: '智慧硬幣存錢筒',
    summary: 'AI 先看出硬幣是 1 元、5 元、10 元（或 50 元），投入後由紅外線感測器確認，micro:bit 負責正式累計存款金額。',
    aiKind: 'image',
    icon: 'coin',
    accent: '#16a06a',
    accentContrast: '#ffffff',
    roles: [
      { key: 'coin1', label: '1 元', expected: ['1 元', '1元', '1', '1 塊', 'one', '一元', '一塊'], description: '面額 1' },
      { key: 'coin5', label: '5 元', expected: ['5 元', '5元', '5', '5 塊', 'five', '五元', '五塊'], description: '面額 5' },
      { key: 'coin10', label: '10 元', expected: ['10 元', '10元', '10', '10 塊', 'ten', '十元', '十塊'], description: '面額 10' },
      { key: 'coin50', label: '50 元', expected: ['50 元', '50元', '50', '50 塊', 'fifty', '五十元', '五十塊'], optional: true, description: '面額 50（模型有這個類別時才需要）' },
      { key: 'background', label: '背景／空白', expected: ['背景／空白', '背景/空白', '背景', '空白', 'Background', 'Empty', 'Noise', '雜訊', '噪音'], multiple: true, description: '沒有硬幣' },
    ],
    intro: {
      motivation:
        '存錢筒常常不知道裡面到底存了多少錢。我們想讓 AI 認出硬幣面額，再用紅外線感測器確認硬幣真的投進去了，讓存錢筒自己算錢。',
      goals: [
        '訓練能分辨 1 元、5 元、10 元（可加上 50 元）與空白背景的 AI 影像模型。',
        '辨識穩定後才把面額傳給 micro:bit，避免誤判。',
        '用紅外線感測器確認硬幣通過，避免同一枚硬幣重複計算。',
        '由 micro:bit 保存並顯示正式的累積金額。',
      ],
      aiPrinciple: [
        '硬幣放在攝影機前，畫面經過 MobileNet 擷取特徵，再由分類器判斷面額。',
        '信心分數超過門檻並維持一段時間，才算「辨識穩定」。',
        'AI 只負責「看出面額」，真正的金額累加要等紅外線感測器確認硬幣投入後，由 micro:bit 完成。',
      ],
      architecture: [
        { id: 'cam', label: '攝影機', detail: '拍攝待投入的硬幣', kind: 'input' },
        { id: 'ai', label: 'AI 影像分類', detail: '1／5／10／50 元與背景', kind: 'ai' },
        { id: 'web', label: '投幣流程（網站）', detail: '穩定判斷、逾時、防重複', kind: 'web' },
        { id: 'serial', label: 'USB Serial', detail: 'COIN:面額 → ACCEPTED / TOTAL', kind: 'serial' },
        { id: 'mb', label: 'micro:bit', detail: '保存待投面額、累計金額', kind: 'microbit' },
        { id: 'ir', label: '紅外線感測器', detail: '確認硬幣通過投幣口', kind: 'hardware' },
      ],
      components: [
        { name: 'micro:bit V2 + 擴充板', purpose: '保存面額、累計金額' },
        { name: '紅外線反射／遮斷感測器', purpose: '偵測硬幣通過投幣口' },
        { name: 'OLED 或 LED 顯示器', purpose: '顯示累積金額' },
        { name: '紙盒存錢筒', purpose: '投幣口與收集盒' },
      ],
      flow: [
        'AI 辨識硬幣面額，結果穩定後網站送出 COIN:面額。',
        'micro:bit 保存「待投入面額」，回傳 ACK。',
        '學生把硬幣投入存錢筒，紅外線感測器偵測到硬幣通過。',
        'micro:bit 累加金額，回傳 SENSOR:DETECTED、ACCEPTED:面額 與 TOTAL:累積金額。',
        '網站依 micro:bit 回傳的金額更新畫面；超過時間沒有投幣，網站送出 COIN:CANCEL。',
      ],
      division: {
        web: ['硬幣面額辨識與穩定判斷', '待投幣狀態、逾時取消', '同一枚硬幣不重複送出', '顯示投幣歷史與各面額數量'],
        microbit: ['保存待投入面額', '讀取紅外線感測器並去彈跳', '累加正式金額', '回傳 ACCEPTED 與 TOTAL', '在顯示器顯示累積金額'],
      },
      notes: ['本專題沒有硬幣分流功能，不使用 SG90，也不需要機械滑道。', '正式金額以 micro:bit 回傳的 TOTAL 為準，網站不會在 AI 辨識完成時直接加錢。'],
    },
    serial: {
      toMicrobit: [
        { command: 'COIN:1', description: '待投入面額為 1 元（另有 COIN:5、COIN:10、COIN:50）', example: 'COIN:10' },
        { command: 'COIN:CANCEL', description: '取消待投入面額（逾時或手動取消）' },
        { command: 'RESET', description: '金額歸零（micro:bit 應回傳 TOTAL:0）' },
      ],
      fromMicrobit: [
        { command: 'SENSOR:DETECTED', description: '紅外線感測器偵測到硬幣通過' },
        { command: 'ACCEPTED:面額', description: '已接受這枚硬幣', example: 'ACCEPTED:5' },
        { command: 'TOTAL:累積金額', description: '目前正式累積金額', example: 'TOTAL:36' },
        { command: 'ACK:指令', description: '已收到指令', example: 'ACK:COIN:5' },
      ],
      quickCommands: ['COIN:1', 'COIN:5', 'COIN:10', 'COIN:50', 'COIN:CANCEL', 'RESET'],
    },
    builtinRecognizer: {
      id: 'coin-vision',
      title: '內建硬幣尺寸＋顏色辨識（不需訓練）',
      description: '攝影機固定高度往下拍，依硬幣直徑（1 元 20 mm、5 元 22 mm、10 元 26 mm、50 元 28 mm）與顏色判斷面額。放一枚硬幣校正一次即可使用。',
    },
    presentationFile: 'coin.pdf',
    studentGuide: 'docs/student-guides/04-coin.md',
  },
  {
    id: 'dance',
    no: '05',
    title: 'AI 體感姿態辨識跳舞機',
    shortTitle: '體感跳舞機',
    summary: '跟著節奏擺出指定姿勢，同時踩下正確的踏板！AI 辨識身體姿態，micro:bit 偵測自製踏板，兩者都正確才得分。',
    aiKind: 'pose',
    icon: 'dance',
    accent: '#e0457b',
    accentContrast: '#ffffff',
    roles: [
      { key: 'raise', label: '舉手', expected: ['舉手', '雙手舉高', 'Raise', 'Hands Up'], description: '遊戲指定姿勢' },
      { key: 'tpose', label: '平舉', expected: ['平舉', '雙手平舉', 'T-Pose', 'TPose'], description: '遊戲指定姿勢' },
      { key: 'headhold', label: '抱頭', expected: ['抱頭', '雙手抱頭', 'Head'], description: '遊戲指定姿勢' },
      { key: 'neutral', label: '一般站姿', expected: ['一般站姿', '站姿', '站立', 'Stand', 'Idle', 'Neutral'], optional: true, description: '休息姿勢，不作為題目' },
    ],
    intro: {
      motivation:
        '跳舞機很好玩，但通常只偵測腳步。我們想加入 AI 姿態辨識，讓玩家要同時做對手部姿勢和腳步才能得分，變成全身運動的體感遊戲。',
      goals: [
        '訓練能分辨舉手、平舉、抱頭與一般站姿的 AI 姿態模型。',
        '用紙板、鋁箔與泡棉製作左右兩塊踩踏板。',
        '設計有倒數、分數、Combo 與難度的節奏遊戲。',
        '姿勢正確、踏板正確、時間內完成，三個條件同時成立才得分。',
      ],
      aiPrinciple: [
        'PoseNet 先在畫面中找出人體 17 個關鍵點（鼻子、肩膀、手肘、手腕……）。',
        'Teachable Machine 把這些關鍵點的位置資訊交給分類器，判斷目前是哪一種姿勢。',
        '因為只看關鍵點，不太受衣服顏色或背景影響，但需要拍到上半身。',
      ],
      architecture: [
        { id: 'cam', label: '攝影機', detail: '拍攝玩家全身或上半身', kind: 'input' },
        { id: 'ai', label: 'AI 姿態辨識', detail: 'PoseNet + Teachable Machine Pose', kind: 'ai' },
        { id: 'web', label: '節奏遊戲（網站）', detail: '題目、計時、計分、Combo', kind: 'web' },
        { id: 'serial', label: 'USB Serial', detail: 'PAD / TARGET / RESULT', kind: 'serial' },
        { id: 'mb', label: 'micro:bit', detail: '踏板輸入、LED、蜂鳴器', kind: 'microbit' },
        { id: 'pad', label: '自製踩踏板', detail: '鋁箔開關接 GPIO', kind: 'hardware' },
      ],
      components: [
        { name: 'micro:bit V2 + 擴充板', purpose: '讀取踏板、控制燈號與聲音' },
        { name: '紙板、鋁箔、泡棉、導線', purpose: '製作左右兩塊踩踏開關' },
        { name: 'LED', purpose: '提示要踩左邊或右邊' },
        { name: '蜂鳴器', purpose: '正確／錯誤音效' },
      ],
      flow: [
        '遊戲開始，網站送出 GAME:START 並倒數。',
        '每一拍網站指定一個姿勢與一個踏板，並送出 TARGET:LEFT 或 TARGET:RIGHT。',
        '玩家擺出姿勢並踩下踏板，micro:bit 傳送 PAD:LEFT:DOWN 等訊息。',
        '網站同時檢查 AI 姿勢、踏板與時間，判定正確或錯誤並送出 RESULT 與 SCORE。',
        '遊戲結束送出 GAME:STOP，顯示成績。',
      ],
      division: {
        web: ['人體骨架與姿態辨識', '題目產生與節奏計時', '三條件同時成立的判分', 'Combo 與分數、成績畫面'],
        microbit: ['讀取踏板 GPIO 並去彈跳', '踏板按下／放開時傳送 PAD 訊息', '依 TARGET 亮起對應 LED', '依 RESULT 播放音效', '顯示分數'],
      },
    },
    serial: {
      fromMicrobit: [
        { command: 'PAD:LEFT:DOWN', description: '左踏板被踩下' },
        { command: 'PAD:LEFT:UP', description: '左踏板放開' },
        { command: 'PAD:RIGHT:DOWN', description: '右踏板被踩下' },
        { command: 'PAD:RIGHT:UP', description: '右踏板放開' },
      ],
      toMicrobit: [
        { command: 'GAME:START', description: '遊戲開始' },
        { command: 'GAME:STOP', description: '遊戲結束' },
        { command: 'TARGET:LEFT', description: '這一拍要踩左踏板（另有 TARGET:RIGHT）' },
        { command: 'RESULT:CORRECT', description: '這一拍正確' },
        { command: 'RESULT:WRONG', description: '這一拍錯誤或超時' },
        { command: 'SCORE:分數', description: '目前分數', example: 'SCORE:1200' },
      ],
      quickCommands: ['GAME:START', 'TARGET:LEFT', 'TARGET:RIGHT', 'RESULT:CORRECT', 'RESULT:WRONG', 'SCORE:100', 'GAME:STOP'],
    },
    presentationFile: 'dance.pdf',
    studentGuide: 'docs/student-guides/05-dance.md',
  },
]

export const PROJECT_IDS = PROJECTS.map((p) => p.id)

export function getProject(id: string | undefined | null): ProjectConfig | undefined {
  return PROJECTS.find((p) => p.id === id)
}

export function isProjectId(id: unknown): id is ProjectId {
  return typeof id === 'string' && PROJECT_IDS.includes(id as ProjectId)
}
