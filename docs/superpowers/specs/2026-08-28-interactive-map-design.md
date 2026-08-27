# 互動主介面（地圖、清單、篩選）設計文件

本文件是 UI 第二份計畫的設計依據，實作前置條件是 2026-08-27 已合併的 Astro 遷移與折抵試算器。

**Spec 上游**：[2026-08-22-frontend-design.md](2026-08-22-frontend-design.md)（§5.2、§6、§6.1、§7、§9.1、§9.2、§11、§13、§14、§15.2、§17）。該文件是本文件的授權來源，衝突時以它為準，除非本文件明確記載更正並附理由。

**相關文件**：[2026-08-27-astro-migration-design.md](2026-08-27-astro-migration-design.md)（島嶼架構、零 JS 斷言的來歷）、[2026-08-27-subsidy-calculator.md](../plans/2026-08-27-subsidy-calculator.md)（試算器已交付的範圍）、[2026-08-22-ui-routes-decisions.md](2026-08-22-ui-routes-decisions.md)（UI 第一份計畫的 21 條裁決）

---

## 1. 問題陳述

網站目前有 4,313 個靜態頁面，但沒有任何互動。使用者能做的只有從首頁的縣市清單點進某個縣市，再從那個縣市的卡片清單點進某一家。這正是官網強迫的流程形狀：先選縣市，再往下鑽。

前置文件 §3.1 論證過本站能做到官網做不到的事：`index.json` 一次載完全台 4,288 家，因此可以有全台地圖、跨縣市篩選、不需要先選縣市。那個論證的產物就是本文件要交付的介面。

---

## 2. 目標與非目標

### 目標

- 首頁與縣市頁成為同一個互動主介面：地圖、清單、篩選三者連動。
- 4,284 個有座標的旅宿上地圖，用 pin 群聚，點 pin 能連動到卡片。
- 17 項篩選條件在瀏覽器端記憶體篩選，範圍是全台。
- 篩選狀態、地圖中心點、縮放層級同步到網址，可分享、可回訪。
- 補齊前置文件 §15.2 列出的待補項目（見 §15）。

### 非目標（YAGNI）

- 視覺設計與 dark mode。本次只加地圖需要的最小結構 CSS，配色與整站視覺是獨立的一件事。
- 換圖磚供應商。圖磚設定集中成一個模組讓之後換得動，但不現在換。
- 卡片展開優惠原文、卡片顯示補助後估價。理由見 §7.3。
- 把 e2e 測試加進 CI。本 repo 仍無 git remote，也沒有 push 或 PR 觸發的 workflow。

---

## 3. 已量測的事實（2026-08-28，本次 session 實測）

**設計若與這些數字衝突，以數字為準。** 每一條都是在本 repo 上跑出來的，不是估計。

| 事實 | 結果 | 影響的設計 |
| --- | --- | --- |
| Leaflet 加 markercluster 能否在 Astro 島嶼裡運作 | **能**。`bun run build` 成功產出 4,315 頁，沒有在伺服端預先渲染階段碰 `window` 而失敗 | §4 |
| 島嶼的 JS 打包大小 | 183,904 bytes（gzip 51,796） | §12 |
| Leaflet 的 CSS 打包大小 | 12,582 bytes（gzip 2,960） | §12 |
| `astro check` 是否認得 `@types/leaflet` | **認得**，0 errors | §13 |
| `index.json` 現況 | raw 1,330,908 bytes、gzip 148,388 bytes（145.0 KB） | §10 |
| `index.json` 加 `thumbnail` 與 `totalRooms` 後 | raw 1,543,105 bytes、gzip 166,267 bytes（162.4 KB），**增加 17,879 bytes（17.5 KB gzip、+12.1%）** | §10 |
| `index.json` 能否從已 commit 的 `data/city/*.json` 重建 | **能**。`toIndexEntry` 吃的是 `HotelDetail`，而縣市檔就是 `HotelDetail[]`。**不需要重跑爬蟲打政府網站** | §10 |
| 保留現有順序重建的結果 | 與已 commit 的 `index.json` **逐字相同**（`JSON.stringify` 全等）。因此加欄位後的 diff 會是純粹的「每筆多兩個欄位」，不含重新排序 | §10 |
| 不保留順序（直接用 `readAllHotels()`）重建 | 內容 0 筆不同，但**順序從第 0 筆就不同**。`readAllHotels()` 依檔名排序縣市，pipeline 依首次出現順序 | §10 |

gzip 數字一律用 `gzip -c FILE | wc -c`（預設壓縮等級）量，與前置文件 §3 同一個方法。

### 3.1 一個尚未實測的項目

**4,284 個 pin 的實際渲染時間沒有量過。** 上表確認的是打包與 build 成功，不是執行期效能。`leaflet.markercluster` 正是為這個量級設計的，4 千個 pin 屬於保守用量，但這是推測而非實測。實作計畫必須把「在真實瀏覽器裡量一次 pin 渲染時間」排成一個任務，不能事後回填。

---

## 4. 架構：一個大島嶼

一個島嶼掛在首頁與每個縣市頁，內含地圖、清單、篩選三塊，共用一份狀態。

**為什麼是一個大島嶼而不是三個小島嶼。** 這三塊不是三個獨立功能，每一次互動都會動到兩塊以上：

- 地圖拖完，清單要重算
- 改一個篩選，地圖的 pin 與清單同時要變
- 滑過卡片，對應的 pin 要亮
- 點 pin，要捲到對應的卡片

切邊界只有在各塊大多時候各自獨立時才划算，這裡不是。而且本專案沒有前端框架（Astro 遷移的既定約束），沒有自動重新渲染這回事：一個島嶼的話改完狀態直接呼叫 `render()`，一條路；三個島嶼的話每塊都要訂閱狀態變化，等於手寫一套迷你狀態管理，而那是 bug 最愛住的地方。

**一個大島嶼不等於一個大檔案。** 它是一個 entry script，內部 import 一堆小模組（見 §5）。檔案還是小的，只是「誰擁有狀態」只有一個答案。

**沒有前端框架。** 不引入 React、Preact、Vue、Svelte、Alpine，也不引入狀態管理套件。純 TypeScript 操作 DOM 與 Leaflet 原生 API。

---

## 5. 模組邊界與檔案結構

前置文件 §13 的模組邊界表格指定了 `src/components/map/`、`src/components/list/`、`src/components/filters/` 三個資料夾。本文件照它切，另加一個 `src/components/explore/` 放島嶼外殼與狀態。

**為什麼多一個資料夾。** 「誰擁有狀態」不屬於 map、list、filters 三者裡任何一個，而三者都依賴它。把它塞進其中一個會讓另外兩個反向依賴那一個，邊界就假了。

| 檔案 | 責任 | 依賴 |
| --- | --- | --- |
| `src/components/explore/ExploreApp.astro` | 島嶼外殼：版面骨架加 `<script>` 入口 | 下列全部 |
| `src/components/explore/store.ts` | 擁有 `FilterState`、地圖中心點、縮放層級。提供讀取與更新，更新後呼叫訂閱者一次 | `lib/filters/predicates.ts` |
| `src/components/map/tile-config.ts` | 圖磚網址與 attribution，單一來源 | 無 |
| `src/components/map/leaflet-map.ts` | Leaflet 初始化、pin 群聚、與清單的雙向連動 | Leaflet、`tile-config.ts` |
| `src/components/list/card-view.ts` | 純函式：資料轉成卡片要顯示的欄位 | `lib/promo/tags.ts` |
| `src/components/list/render-list.ts` | 用 `card-view` 蓋出清單 DOM，含無座標區 | `card-view.ts`、`lib/filters/bbox.ts` |
| `src/components/filters/render-filters.ts` | 17 項篩選控件的渲染與讀取 | `lib/filters/facilities.ts`、`lib/promo/tags.ts` |
| `lib/filters/map-view.ts` | **新增純函式**：地圖中心點與縮放層級和 URL query string 的雙向轉換 | 無 IO |
| `src/components/HotelSummary.astro` | **修改**：改用 `card-view.ts`，並補上設施標籤 | `card-view.ts` |

`lib/` 一律無 IO 純函式，前端與 pipeline 皆可使用。`lib/filters/map-view.ts` 是本文件唯一要新增到 `lib/` 的檔案。

---

## 6. 資料流

島嶼開機的順序：

1. 讀根元素的 `data-city` 屬性（縣市頁才有）與 `location.search`。
2. `searchParamsToFilters(params)` 把網址變成 `FilterState`（現有函式，處理 12 個欄位）。
3. `searchParamsToMapView(params)` 取出地圖中心點與縮放層級（新增函式，見 §8）。缺少或不合法時回傳 null，島嶼使用預設的全台視野。
4. 縣市頁把 `data-city` 的值寫進 `FilterState.cities`，覆蓋網址上的 `city` 參數（見 §9）。
5. 平行抓 `index.json` 與 `meta.json`（`lib/data/client.ts` 現有的 `fetchIndex` 與 `fetchMeta`）。`meta.townCounts` 供篩選列出鄉鎮。
6. `applyFilters(entries, filters)` 回傳 `{ matched, excludedForUnknownPrice }`（現有函式）。
7. **地圖**放全部 `matched` 裡有座標的 pin。**清單**只放 `splitByBounds(matched, bounds).inView`。
8. `splitByBounds` 回傳的 `withoutCoordinates` 固定放在清單最底下一區，不受地圖範圍與地圖操作影響。

### 6.1 為什麼第 7 步要把地圖與清單分開餵

pin 要把全部符合條件的都加進群聚，縮到全台時群聚的數字才對；清單只顯示地圖當前範圍內的。若地圖也只餵 `inView`，縮放時群聚數字會少算，而那個錯誤看起來像資料錯而不是程式錯。

### 6.2 重算的時機

清單在**地圖停止移動後**才重算（`moveend` 與 `zoomend`），不是每一格都重算。前置文件 §6 明確要求。

篩選改變時立即重算，不 debounce：那是使用者的直接操作，延遲會讓介面感覺壞掉。

### 6.3 無座標的 4 家

台北板橋馥華艾美酒店、海洋渡假村、勝國大飯店、澎湖海悅飯店這 4 家在觀光署的旅宿登記檔裡查不到，沒有經緯度。

它們上不了地圖。**若清單完全由地圖範圍決定，這 4 家會從整個網站消失**，而它們恰好是最可能被追問「為什麼查不到」的幾家。`splitByBounds` 已經刻意把它們分開回傳而不是丟棄，呼叫端不可能忘記處理。

它們的詳細頁已經不渲染地圖並說明原因（Astro 遷移時已交付）。

---

## 7. 卡片：兩套渲染，一份顯示邏輯

### 7.1 重複躲不掉

縣市頁已經有伺服器端渲染的卡片（`HotelSummary.astro`），島嶼又要在瀏覽器端蓋卡片。`.astro` 元件沒辦法在瀏覽器端呼叫，所以卡片的 HTML 結構必然有兩套。

**解法：把「卡片要顯示什麼」抽成純函式 `card-view.ts`，兩邊都用它。** 重複的只剩 HTML 結構，顯示邏輯（業別怎麼講、房價怎麼寫、沒照片時放什麼、優惠標籤怎麼呈現）只有一份，而且可以測。

`card-view.ts` 的輸入型別刻意窄，讓兩種資料都餵得進去：

```ts
export type CardSource = {
  id: string
  name: string
  city: string
  town: string
  kind: Kind
  priceLow: number | null
  totalRooms: number | null
  /** 第一張照片的網址，沒有照片時是 null */
  thumbnail: string | null
  promoTags: readonly PromoTag[]
  /** 是否有真實的加碼優惠。HotelDetail 要用 hasRealPromo(promoRaw) 求得。 */
  hasPromo: boolean
  /** 可篩選的設施子集 */
  fac: readonly string[]
}
```

`IndexEntry`（加了 §10 的兩個欄位之後）可以直接當 `CardSource`。`HotelDetail` 需要一個小轉接：`thumbnail` 取 `images[0] ?? null`、`hasPromo` 取 `hasRealPromo(promoRaw)`。

### 7.2 伺服器端卡片不會被浪費

縣市頁的伺服器端卡片是**沒有 JavaScript 時的內容**，也是 SEO 的內容。前置文件 §5 把縣市頁定位為 SEO 入口，空殼容器會讓那個定位不成立。島嶼準備好之後把整個清單容器換掉。

### 7.3 兩項刻意不做

**卡片不展開優惠原文。** 前置文件 §9.2 要求「展開後顯示 `promoRaw` 全文」。`index.json` 沒有 `promoRaw`，要放進去等於塞 1,250 家的長文字，而 §3 的表格顯示光加兩個短欄位就已經是 +17.5 KB gzip。原文留在詳細頁（已交付），卡片只放標籤，標籤旁標示為自動整理。

**卡片不顯示補助後估價。** 前置文件 §9.2 要求「房價與補助後估價」。但同一份文件 §8.1 自己論證過：不輸入日期與實際房價的話，4,021 家（98.0%）會得到同一個常數，一般地區 2,000、離島 2,500，沒有資訊量。卡片只放房價，估算交給試算器（已交付，詳細頁與 `/subsidy` 都有）。

這兩項是對前置文件 §9.2 的更正，理由記在 §15 的更正表格。

### 7.4 順便補一個現在缺的

`HotelSummary.astro` 目前沒有顯示設施標籤，但前置文件 §9.2 要求要有。本次一併補上，因為兩邊卡片共用 `card-view.ts`，補一次兩邊都有。

### 7.5 照片載入失敗

照片是外連 `taiwan.taiwanstay.net.tw`，實測樣本網址如 `https://taiwan.taiwanstay.net.tw/twpic/62879.jpg?v=20260822`。

前置文件 §11 要求載入失敗時換成替代圖示。島嶼在瀏覽器端蓋卡片，掛 `error` 事件處理即可，這件事在 Astro 遷移當時做不到（那時詳細頁與縣市頁都是零 JS），現在做得到了。

**伺服器端渲染的卡片仍有破圖風險**，僅限「JavaScript 關閉且照片剛好掛掉」的情境。這個殘留風險本文件明確接受，不為它引入額外的 JS。

---

## 8. 網址同步

### 8.1 存中心點加縮放，不存地圖範圍

前置文件 §5.2 的原文是「篩選狀態與**地圖範圍**同步到 URL」。本文件改為存**中心點加縮放層級**。

理由：地圖範圍會跟著螢幕寬度變。在寬螢幕分享一個帶範圍的網址，用手機打開時 Leaflet 沒辦法重現同一個範圍，只能挑一個湊得上的縮放，結果兩人看到的不一樣。中心點加縮放是 3 個數字而不是 4 個，而且能精確重現，也正好對上 Leaflet 的 `map.setView([lat, lng], zoom)`。

`splitByBounds` 需要的 `Bounds` 改成執行時從 `map.getBounds()` 取得，屬於衍生值，不存進網址。

### 8.2 `lib/filters/map-view.ts` 的介面

```ts
export type MapView = {
  center: { lat: number; lng: number }
  zoom: number
}

/**
 * 把地圖視野寫成 query string 參數。經緯度取小數 5 位（約 1 公尺），
 * 再細只是雜訊，還會讓網址變醜。
 */
export function mapViewToSearchParams(view: MapView): URLSearchParams

/**
 * 從 query string 取出地圖視野。三個參數缺任何一個、或值不合法、
 * 或超出合理範圍時回傳 null，呼叫端改用預設視野。
 *
 * 不合法的值一律回傳 null 而非拋錯：query string 來自使用者可編輯的網址，
 * 一個手動改壞的參數不該讓整個頁面爛掉。這與 lib/filters/url.ts 的既有
 * 立場一致。
 */
export function searchParamsToMapView(params: URLSearchParams): MapView | null
```

參數名稱用 `lat`、`lng`、`z`。與現有 12 個篩選參數（`city`、`town`、`kind`、`pmin`、`pmax`、`fac`、`parking`、`promo`、`haspromo`、`offshore`、`photo`、`q`）不衝突。

`searchParamsToMapView` 必須擋掉超出範圍的值，不能把垃圾餵給 Leaflet：緯度在 -90 到 90 之間、經度在 -180 到 180 之間、縮放層級是正整數且在 Leaflet 的合理範圍內。

**縮放層級用整數。** 不啟用 Leaflet 的分數縮放，避免網址出現 `z=7.3241` 這種值，也避免往返時的浮點誤差。

### 8.3 用 `replaceState` 不用 `pushState`

寫網址一律用 `history.replaceState`。用 `pushState` 的話，拖一次地圖就在瀏覽紀錄塞幾百筆，使用者按上一頁會回不到來源頁面。

---

## 9. 縣市頁的鎖定行為

縣市頁的縣市篩選**鎖住**：不渲染縣市篩選控件，`FilterState.cities` 固定是網址路徑那個縣市，另外提供一個「看全台」連結回首頁。

**為什麼鎖。** 不鎖的話會出現矛盾的頁面：`/city/花蓮縣?city=臺東縣` 的標題寫花蓮縣而清單是台東縣；或使用者在 `/city/花蓮縣` 取消勾選花蓮縣，得到一個標題寫花蓮縣、內容是全台的頁面。兩者都不是任何人想要的結果，而擋掉它們的成本只是一個連結。

**代價**：從縣市頁沒辦法跨縣市篩選，要先回首頁。首頁的縣市篩選正常渲染，跨縣市篩選在那裡做。

**預選縣市用 data attribute 帶入**，不讓島嶼自己解析 `location.pathname`。理由：解析路徑會讓島嶼依賴網址長相，之後路由一改就默默壞掉，而且寫測試要假造 `location`。Astro 從伺服端傳值給客戶端的標準做法就是 data attribute。

首頁不放這個屬性，島嶼開機時篩選是空的，範圍是全台。

---

## 10. 夾帶的 pipeline 改動

前端無法在不動 pipeline 的情況下交付卡片照片。三項改動，都很小：

### 10.1 `IndexEntry` 新增兩個欄位

```ts
/** 房間數。open data 的 TotalRooms，卡片顯示用。 */
totalRooms: number | null
/** 第一張照片的網址，沒有照片時為 null。卡片縮圖用。 */
thumbnail: string | null
```

實測代價：`index.json` 從 gzip 148,388 bytes 變成 166,267 bytes，增加 17,879 bytes（17.5 KB、+12.1%）。前置文件 §3.1 的「全台一次載完」論證在這個大小下仍然成立。

**`hasImage` 保留不刪。** 「只看有照片」的篩選讀 `hasImage`，那是一個布林運算；改讀 `thumbnail !== null` 雖然等價，但會讓篩選邏輯依賴一個顯示用欄位，兩者的責任會糊在一起。

### 10.2 `toIndexEntry` 加兩行

`scripts/output/build.ts` 的 `toIndexEntry(hotel: HotelDetail)` 加上：

```ts
totalRooms: hotel.totalRooms,
thumbnail: hotel.images[0] ?? null,
```

### 10.3 一次性重建 `index.json`，不重跑爬蟲

**不需要打政府網站。** `toIndexEntry` 吃的是 `HotelDetail`，而 `data/city/*.json` 就是 `HotelDetail[]`，所以 `index.json` 是已 commit 資料的純函式。

重建腳本必須**依照現有 `index.json` 的 id 順序**輸出，不要用 `readAllHotels()` 的順序。實測：

- 保留現有順序重建，結果與已 commit 的檔案**逐字相同**。因此加了兩個欄位之後，diff 會是純粹的「每筆多兩個欄位」，可以逐行審查。
- 不保留順序（直接用 `readAllHotels()`）重建，內容 0 筆不同，但順序從第 0 筆就不同。`readAllHotels()` 依檔名排序縣市，pipeline 依首次出現順序。那會產生一個大規模的重新排序 diff，而下一次真正跑 pipeline 又會排回來，兩次無意義的 churn。

腳本要斷言「已 commit 的每個 id 都在縣市檔裡找得到，且沒有多出來的」，這樣資料漂移會在重建時就爆，而不是靜靜產出一份不完整的 index。

---

## 11. 錯誤處理

沿用前置文件 §11，並補上本次新增的路徑：

| 情況 | 處理 |
| --- | --- |
| `index.json` 或 `meta.json` 抓取失敗 | 顯示錯誤與重試按鈕，不是空白畫面。兩者平行抓取，任一失敗走同一條路徑 |
| 照片載入失敗 | 換成替代圖示（§7.5） |
| 無座標的 4 家 | 不上地圖，固定列在清單底部（§6.3） |
| 房價 null 或 0 的 8 家 | 套房價區間時排除，並在筆數旁明確顯示「另有 N 家房價未公告，未列入」。`applyFilters` 已回傳 `excludedForUnknownPrice`，UI 必須把它顯示出來，不得默默吃掉 |
| 篩選結果 0 家 | 顯示空狀態並說明可以放寬哪些條件，不是空白清單 |
| 活動已結束 | 首頁已有既有處理（`src/pages/index.astro` 的 `bothEnded`） |
| 圖磚載入失敗 | 由 Leaflet 自行處理（顯示灰底），不額外攔截。圖磚是第三方服務，本站不對它的可用性做承諾 |

---

## 12. JS 預算與量測斷言

現在有四種頁面要分開守。`scripts/measure-build-output.ts` 已經有前三條的機制（試算器計畫建立），本次擴充第四條。

| 頁面 | 預期 | 為什麼 |
| --- | --- | --- |
| `/about` | 0 個 JS | 沒有互動 |
| `/subsidy` | 只有試算器 chunk | 有試算器，沒有地圖 |
| `/hotel/[id]`（4,288 頁） | **只有試算器 chunk，絕對不能有地圖** | 地圖 chunk 實測 183,904 bytes，乘 4,288 頁是災難 |
| `/` 與 `/city/[city]`（23 頁） | 試算器以外多一個地圖 chunk，有位元組上限 | 地圖的合理成本 |

實測 Leaflet 加 markercluster 打包後是 183,904 bytes（gzip 51,796）。加上應用程式碼的真實數字必須由實作計畫量出來再設上限，做法與試算器計畫一致：先量，再把常數設成實測值加合理餘裕，然後**故意把常數改小一次確認斷言真的會失敗**，再改回去。一個沒被看過失敗的斷言不算斷言。

詳細頁那條斷言的現有實作是「引用的 chunk 數剛好 1 個，且檔名前綴是 `SubsidyCalculator.astro`」。地圖島嶼若被誤掛到詳細頁，檔名前綴不符，這條就會擋下來。**這條斷言不得放寬。**

---

## 13. 測試策略

依風險排序，不是依模組排序。

1. **`lib/filters/map-view.ts` 先寫測試（TDD）。** 本次新增純函式裡風險最高的一個。要測：往返（`mapViewToSearchParams` 再 `searchParamsToMapView` 回到原值）、三個參數各自缺少、非數字、超出範圍的緯度與經度、負的與非整數的縮放層級、小數位數的截斷行為。
2. **`card-view.ts` 純函式測試。** 特別是 `priceLow` 為 null 與 0 的路徑、`thumbnail` 為 null 的路徑、`promoTags` 為空但 `hasPromo` 為真的路徑（那是「有加碼優惠」這個推導出來的標示，不是第 12 個 `PromoTag`）。
3. **`toIndexEntry` 新增兩欄位的測試。** 包含 `images` 為空陣列時 `thumbnail` 是 null，以及 `totalRooms` 為 null 的旅宿。
4. **Playwright 冒煙測試兩條**，前置文件 §14 第 7 項指定：篩選後的網址能分享並還原；點 pin 能連動到卡片。基礎設施已由試算器計畫建立（`playwright.config.ts`、`*.e2e.ts` 命名慣例、系統 Chrome）。
5. **pin 渲染時間實測。** §3.1 的未驗證項目，要有一個任務真的量它。
6. 現有 366 個測試保持全綠，`bun run typecheck` exit 0。

覆蓋率目標 80%，與專案既有標準一致。

---

## 14. 風險

| 風險 | 影響 | 緩解 |
| --- | --- | --- |
| 4,284 個 pin 的渲染速度未實測 | 手機上可能卡頓 | §3.1 與 §13 第 5 項把量測排成任務，不事後回填 |
| OSM 圖磚使用政策 | 地圖被限速 | 圖磚設定集中在 `tile-config.ts`，可抽換到 MapTiler 或 Stadia 而不動其他程式碼 |
| 地圖 chunk 誤掛到 4,288 個詳細頁 | 部署量與載入成本爆增 | §12 的檔名前綴斷言 |
| `index.json` 重建順序錯誤 | 大規模無意義 diff，且下次 pipeline 又翻回來 | §10.3 明確要求保留現有順序，並附實測結果 |
| 卡片顯示邏輯在伺服器端與客戶端漂移 | 同一家旅宿在縣市頁與首頁看起來不一樣 | §7.1 的 `card-view.ts` 單一來源，加單元測試 |
| 篩選狀態與地圖視野的網址參數互相覆蓋 | 分享的網址還原不出原本畫面 | §8.2 確認參數名稱不衝突，§13 第 1 項與第 4 項測往返 |

---

## 15. 對前置文件的更正，以及 §15.2 三項的交代

### 15.1 前置文件 §15.2 的三項待補

| 項目 | 狀態 |
| --- | --- |
| 一、地圖範圍與縮放層級的 URL 同步 | **本文件 §8 交付**，但改為存中心點加縮放層級，理由見 §8.1。這是對 §5.2 原文的更正 |
| 二、地圖的 OpenStreetMap attribution | **本文件 §5 交付**，集中在 `tile-config.ts`，由 Leaflet 的 attribution 控件渲染。這是法律標示，不可省 |
| 三、房價區間與折後試算的介面 | **折後試算已於 2026-08-27 的試算器計畫交付。房價區間篩選是前置文件 §7 那張表格的 17 項之一，由本文件的篩選 UI 交付（`render-filters.ts`，見 §5）。** 此項至此完整結案 |

### 15.2 對前置文件的更正

| 位置 | 原文 | 更正 |
| --- | --- | --- |
| §5.2 | 「篩選狀態與**地圖範圍**同步到 URL」 | 改為中心點加縮放層級。範圍會隨螢幕寬度變，無法跨裝置重現。理由見 §8.1 |
| §9.2 | 卡片「展開後顯示 `promoRaw` 全文」 | 不做。`index.json` 沒有 `promoRaw`，加入的傳輸成本不划算。原文留在詳細頁。理由見 §7.3 |
| §9.2 | 卡片顯示「房價與補助後估價」 | 只顯示房價。§8.1 自己論證過不輸入日期時 98% 的旅宿會得到同一個常數，沒有資訊量。理由見 §7.3 |
| §6 | 「Leaflet 必須 `dynamic(..., { ssr: false })`」 | 該 API 已於 2026-08-27 的 Astro 遷移隨 React 一併移除。本文件 §3 實測確認 Leaflet 在 Astro 島嶼裡直接 import 即可，build 不會碰 `window` 而失敗 |
| §13 | 模組邊界表格列出 map、list、filters 三個資料夾 | 另加 `src/components/explore/` 放島嶼外殼與狀態。理由見 §5 |

### 15.3 本次 session 的使用者決定

以下由使用者在設計討論中直接決定，記錄於此以免日後被誤認為推導結果：

| 決定 | 內容 |
| --- | --- |
| 卡片渲染 | 縣市頁伺服器端渲染卡片，首頁不渲染 |
| 島嶼切法 | 一個大島嶼擁有 `FilterState` |
| 縣市帶入 | 用 data attribute，不解析 pathname |
| 卡片照片 | `index.json` 加欄位，互動清單也顯示照片 |
| 計畫切法 | 一份大計畫，不切成兩份 |
| dark mode | 延後，與整站視覺設計一起做，不在本文件範圍 |

---

## 16. 不在本文件範圍

- 視覺設計與 dark mode。本次只加地圖需要的最小結構 CSS（地圖要有高度才不會渲染成 0 像素、兩欄版面要存在），不做配色與字體。
- 換圖磚供應商。
- 卡片展開優惠原文、卡片顯示補助後估價（§7.3）。
- 星等篩選。前置文件 §7.1 已評估並否決：4,288 家裡只有 100 家有星等。
- 把 e2e 測試加進 CI。本 repo 仍無 git remote。
- 重跑爬蟲。§10.3 確認 `index.json` 可從已 commit 的資料重建。
