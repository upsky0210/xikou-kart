# M1：量測基礎完成報告

## 基底與範圍

使用 `C:/AI/Codex/Kart/xikou-kart`，基底 `c98fe96f0234eebba6933597338b8be3a89f689b`；已 fetch 核對與 origin/main 相同。上層 `C:/AI/Codex/Kart` 是舊版 `2fa6682`，未在該份修改。只完成 M1，未進入 M2/M3。未修改 site/campus/、物理參數、路線、道具或儲存格式；未部署。

## 修改檔案

- `site/perf-config.js`：更新頻率、容量與長幀門檻。
- `site/perf-stats.js`：加權 FPS、nearest-rank 百分位、長幀及各通道統計。
- `site/perf-scene.js`：僅 perf=1 載入的量測；記錄各車實際物理步數、CPU 耗時、環境、渲染量與既有自適應解析度事件。
- `site/perf-ui.js`：可收合面板、手填裝置、開始／停止、複製與手動複製備援。
- `site/play.html`：只把明確的 perf=1 傳入賽車 iframe。
- `site/race-ui.js`：perf=1 才動態載入面板。
- `site/drive-scene.js`：條件載入 instrumentation、埋點、相機數字取設定。正常模式不載入量測模組、不建立 collector、不 wrap simulation；埋點仍有極少量空值分支判斷，並非宣稱 CPU 指令絕對零成本。
- `site/speed-feedback-config.js`、`site/speed-feedback.js`：抽出現有速度呈現及線條繪製數字，預設完全保留。
- `tools/verify-perf.mjs`、`.github/workflows/pages.yml`：驗證統計、狀態生命週期、舊公式逐值相等，納入 CI。
- `tools/fixtures/courtyard-collisions.json`、`tools/fixtures/grand-collisions.json`：由本次實際瀏覽器 game-report 重新擷取，非自行改 hash；因 drive-scene 原始碼變更而更新證據。
- `tools/evidence/m1-perf-hud.png`、`tools/evidence/m1-perf-functional.json`：功能驗收，不可當裝置效能基準。

## 參數前後

| 項目 | 修改前 | M1 修改後 |
|---|---|---|
| 戶外 FOV | 60 + 15k，boost +5 | 相同 |
| 走廊 FOV | 68 + 6k | 相同 |
| 戶外距離／高度 | 5 − .9k／2.6 − .3k | 相同 |
| 走廊距離／高度 | 3.7／2.5 | 相同 |
| FOV 趨近速度 | dt × 4 | 相同 |
| 前視距離（戶外／走廊） | 2／1 m | 相同 |
| 速度線 | clamp((v−5)/8,0,.65)，boost ×1.25 | 相同 |
| 線條數／透明度係數 | 26／.55 | 相同 |
| 引擎 pitch | 65 + v×14，boost +25 | 相同 |
| 自適應畫質 | 每2秒，FPS<28，ratio−.25，下限.65 | 相同，只記錄事件 |
| 量測 HUD | 無 | perf=1 才載入，每秒彙整，最多60,000有效幀 |

k 為 clamp(max(0,v)/11,0,1)。既有 renderer.getPixelRatio() 作為真實解析度來源；drawing buffer 讀 WebGL 實際尺寸。GPU 讀不到時標 unavailable。

## 站主量測流程

1. 本機頁面：`http://127.0.0.1:5180/play.html?track=courtyard&laps=1&difficulty=normal&perf=1`。不要加 qa=1；使用預設四車競賽。
2. 辦公室 PC 與學校 iPad 各量一份，填入裝置型號。iPad 使用電腦版網站時 UA 可能顯示 Macintosh，以手填型號補足；瀏覽器／OS 為瀏覽器可揭露的值，不假稱能辨識被隱藏的版本。
3. 完整跑一場暖機，按再來一場；下一場 GO 後在安全直線按「開始量測」，然後收合面板繼續跑。若要量完整一圈，可選2圈並在第2圈開始按量測；對照實驗務必採相同流程與圈數。
4. 結束前按「停止量測」，或完賽時自動停止。按「複製結果」，將 JSON 整段貼回。剪貼簿被拒絕會選取文字供手動複製。
5. 不要在量測中切背景或開其他視窗。程式會排除可見性切換、暫停、選單、倒數等邊界；瀏覽器可能在仍回報可見的情況節流，這無法可靠當成真實裝置性能。
6. 辦公室 PC 與 iPad 必須使用同一版、同一賽道、模式、難度、圈數、對手數、視窗及日夜條件；如畫質自適應改變，檢查 startPixelRatio、environmentAtStart、environment 與 pixelRatioChanges。
7. 正常模式移除 perf=1，量測模組與面板不載入。面板可收合，收合不停止量測。

## 驗證結果

- `node tools/verify-perf.mjs`：通過；3,204組速度／boost／走廊組合與原公式逐值相同。統計門檻、重置、容量、每車步數、暫停邊界、停止、跨場與 GPU fallback 通過。
- `node tools/verify-racing-feedback.mjs`：通過；速度呈現、聲音靜音與白天設定相容。
- `node tools/verify-courtyard.mjs`：通過；兩圈全部光門、零碰撞、紀錄與幽靈相容。
- `node tools/verify-grand.mjs`：通過；各難度兩圈完成、零碰撞。
- `node tools/verify-race-features.mjs`：通過；起跑、方向與四條路線回歸。
- `python tools/verify-site.py`、`git diff --check`：通過。
- 瀏覽器：perf=1 顯示面板；預設無面板且 iframe 不帶 perf；四車 session 正確、各AI物理步數正確；開始／停止／複製已驗證，選單開始會拒絕量測。

## 風險與未驗證

- 尚無站主手動操作的辦公室 PC 與 iPad 基準。自動化分頁的 FPS 受節流影響，功能樣本即使 GPU 顯示 RTX 5070 Ti，也不是正式效能結論。
- CPU 分段耗時不是 GPU time；目前未將各次高度查詢拆開計時，也未將外層 DOM／minimap 單獨計時。frame time 包含這些及未分類瀏覽器工作，不能直接據此指定卡頓主因。
- perf=1 本身有儲存、排序與面板更新成本；同裝置前後比較都需相同量測開關。60,000幀達上限會停止保留結果。
- 只記錄量測期間既有 adaptive pixelRatio 的改變，暖機後起始值另存；不更改降畫質邏輯。
- iPad 剪貼簿 fallback、實機畫面及觸控效能仍待實機量測。本機服務只綁127.0.0.1，iPad 無法直接連此網址；跨裝置量測需後續發布測試版或另開可存取的測試服務。
