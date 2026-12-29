# 溪口卡丁車連線版

## 教室使用

在安裝 Node.js 的主機上開啟 `start-lan.cmd`，保持視窗開啟。主機可用 `http://127.0.0.1:5190/`。同學要使用視窗中列出的區網網址。先用兩台裝置確認能看到主選單，再用不同暱稱加入同一個六位數房號。選一圈操場，按準備，房主按全員出發。

- 看不到選單時，先確認裝置間的校園網路政策是否允許連線。請勿為此關閉防火牆。
- 加入時會自動載入房主的賽道。若瀏覽器禁止分頁儲存，請自行選擇相同設定再加入。
- 想換人時要按「退出」或「離開房間」。直接關閉視窗會保留車位 30 秒。
- 暱稱會顯示在房間內。使用代號，避免學生姓名。全員離房後成績清除。

## 公開主機

學生端不需要安裝軟體。請由管理員準備網域、受信任的 TLS 憑證和可長時間執行 Node.js 的主機。專案測試使用 Node 26。遊戲服務不需要 npm 依賴。用一個服務程序執行，房間只在記憶體中，重啟會清空。不要將區網的 HTTP 測試埠直接公開。

### 由 Node.js 處理 HTTPS

以下為 PowerShell 範例，請代入實際主機和憑證路徑，私鑰應保存在專案外。這個例子使用非預設連接埠，網址也要帶上連接埠。

```powershell
$env:KART_PUBLIC_HOST = "kart.example.org:8443"
$env:PORT = "8443"
$env:KART_TLS_CERT = "C:\certs\fullchain.pem"
$env:KART_TLS_KEY = "C:\certs\privkey.pem"
node server/start.mjs --public
```

### 由既有的反向代理處理 HTTPS

在主機上設定 `KART_PUBLIC_HOST=kart.example.org`，執行 `node server/start.mjs --public`。也可在專案根目錄建置容器，僅將 HTTP 發布在主機本地介面。

```sh
docker build -t xikou-kart .
docker run --rm --name xikou-kart -p 127.0.0.1:5190:5190 -e KART_PUBLIC_HOST=kart.example.org xikou-kart
```

讓代理將網域根路徑轉到遊戲，限制只有代理可存取後端。請允許 POST 與 OPTIONS，停用 /watch 回應緩衝與快取，允許長連線。主機的 /healthz 應回傳 ok。建議由代理限制大量建房、猜房號與重複請求。六位數房號適合熟人試玩，請勿公開張貼，成員到齊即可鎖房。

### 原本的 GitHub Pages 網址

主機本身的 HTTPS 網址就能開遊戲。若要同時支援原本的 GitHub Pages 網址，還需做以下設定。

1. 在伺服器設定 `KART_CLIENT_ORIGIN=https://upsky0210.github.io`，只填來源，不含專案路徑或結尾斜線。
2. 將 `site/online-config.js` 的 `ROOM_ORIGIN` 設為實際主機的 HTTPS 來源，例如 `https://kart.example.org`。只填信任的主機，請勿填憑證或金鑰。將相同版本的網頁部署至 Pages。
3. 兩邊的遊戲都要指向同一個房間服務。用校園網路與手機行動網路各連一次，確認能同時進房、移動、斷線恢復、衝線、換賽道。

## 自動測試

- `node tools/verify-lan.mjs` 檢查房主權限、換賽道、斷線、過期操作、HTTPS 來源限制、串流及四車四賽道各兩圈。
- `node tools/verify-online-browser.cjs` 需要測試環境已有 Playwright 和 Chromium，或用 `KART_PLAYWRIGHT` 指定 Playwright 模組位置。測試使用兩個瀏覽器環境，在本機操作鍵盤、重整、斷網、重連，由測試車手接手完賽，檢查頒獎台與換賽道。為了減少軟體繪圖負擔，測試限制 3D 畫面刷新，不能用來量幀率。
- 若設定測試用 `KART_TEST_CERT` 與 `KART_TEST_KEY` 兩個短期 PEM 字串，會改用兩個不同 HTTPS 來源，在測試瀏覽器接受本機測試憑證。只可使用臨時測試憑證。加上 `KART_TEST_POLLING=1` 可模擬其中一台裝置的即時串流被阻擋。
