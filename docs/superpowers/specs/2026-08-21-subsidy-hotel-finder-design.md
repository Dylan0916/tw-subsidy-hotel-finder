# 國旅補助旅宿搜尋站 設計文件

- 日期：2026-08-21（民國 115 年）
- 狀態：設計已核准，待寫 implementation plan
- 專案路徑：`/Users/dylan/projects/bun/tw-accommodation`

## 1. 問題陳述

交通部觀光署「115 年平日住宿及生日券獎助活動」的官方參與旅宿查詢頁
（`https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp`）難以使用：

1. **結果硬性截斷在 100 筆且沒有分頁。** 實測 `臺北市`、`臺南市`、`宜蘭縣`
   等 11 個縣市在「縣市 + 業別」層級查詢時都回傳剛好 100 筆，使用者看不到
   完整名單。
2. **沒有地圖。** 使用者無法用「我想去的區域」來找旅宿。
3. **地址殘缺（僅限官網未篩選鄉鎮的預設檢視）。** 官網不篩選鄉鎮時，列表只給
   類似「新城村中正路 23 巷 23 號」的片段，沒有縣市與鄉鎮。但本專案以
   「縣市 + 行政區 + 業別」為最小查詢粒度爬取，查詢條件本身就固定了縣市與
   鄉鎮，因此輸出的 `HotelDetail.address`（比對成功者取自 open data 的完整
   地址，未比對成功者由查詢條件的縣市鄉鎮補上前綴，見
   `buildFallbackAddress`）實測全部 4,105 筆都帶有完整縣市前綴，沒有殘缺
   地址流入本站。
4. **沒有房價、星等、設施、照片。** 無法判斷折抵後實付多少。
5. **加碼優惠欄是自由文字**，塞滿 emoji 與 `<br>`，無法篩選也難以閱讀。

本專案做一個免費的靜態網站，補上這些缺口。

## 2. 目標與非目標

### 目標

- 完整呈現全台參與旅宿（實測 **4,105 家**），不截斷。2,326 家是一般使用者
  不知道要用旅宿名稱關鍵字繼續切分時，官網最細可查詢粒度（縣市 + 業別，
  不使用 `TRA003002`）下實際能看到的家數上限，兩者相差 43%
  （`1 - 2326/4105`），這個落差正是本專案存在的理由。
- 地圖與卡片清單雙向連動。
- 用房價區間篩選，並試算折抵後實付金額。
- 把加碼優惠整理成可篩選的標籤，同時保留原文。
- 常用條件篩選：業別、星等、停車、離島。
- 每個縣市與每家旅宿都有靜態頁面，可被搜尋引擎索引。
- 零金錢成本：靜態託管、免費圖磚、建置時期就算好經緯度。

### 非目標（YAGNI）

使用者帳號、收藏、評論、比價、真實房間庫存、訂房功能。這些都需要後端或付費
API，與零成本衝突。

## 3. 資料來源

### 3.1 官方參與名單（必須自行爬取）

`POST https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp`

表單欄位：

| 欄位 | 說明 | 值 |
| --- | --- | --- |
| `CITY` | 縣市 | 中文縣市名，例如 `宜蘭縣` |
| `TOWN` | 行政區 | 中文鄉鎮市區名，例如 `礁溪鄉` |
| `CKIND` | 業別 | `0` = 旅館（觀光旅館與一般旅館）、`2` = 民宿 |
| `TRA003002` | 旅宿名稱 | 自由文字，最長 10 字 |

行政區清單來源：
`POST https://taiwantravel.tad.gov.tw/web_script/getCode.jsp`
（參數 `selkind=TOWN`、`selvalue1=<縣市>`、`outobj=form1.TOWN`），回傳 HTML
內含 `o.value = "三星鄉";` 形式的 option 清單。

**為何不能由瀏覽器直接呼叫：** 實測回應**沒有任何 `Access-Control-*`
header**，瀏覽器會被 CORS 擋下。回應是 server-rendered HTML 而非 API，且有
100 筆上限。因此必須在 CI 端爬取。

回應中每筆資料的 HTML 結構：

```html
<tr>
  <td>
    <div class="fw-bold text-dark mb-1 h5">旅宿名稱</div>
    <div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>殘缺地址</div>
    <div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>市話</div>
    <div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i>手機</div>
  </td>
  <td class="fs-7 fw-bold">加碼優惠內容（自由文字，可含 br 與 emoji）</td>
</tr>
```

### 3.2 觀光署旅宿 open data（補齊經緯度與其他欄位）

`https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Hotel-json.zip`

- 4.8MB zip，解壓後 `HotelList.json` 37MB，含 **15,671** 筆全台旅宿。
- 每日更新，授權為政府資料開放授權條款第 1 版，免費。
- 回應含 `Access-Control-Allow-Origin: *`，但同時是 `Cache-Control: private,
  no-store`，因此**不能**當作前端直接讀取的 CDN 資料源。

本專案使用的欄位：

| 欄位 | 用途 |
| --- | --- |
| `HotelName` | join key |
| `PostalAddress.City` / `.Town` / 完整地址 | join key、顯示、離島判定 |
| `PositionLat` / `PositionLon` | 地圖 |
| `HotelClasses` / `HotelStars` | 業別、星等篩選 |
| `LowestPrice` / `CeilingPrice` | 房價篩選、折抵試算 |
| `TotalRooms` / `TotalCapacity` | 顯示 |
| `Facilities` / `ServiceInfo` / `ParkingSpaces` | 設施篩選 |
| `Images` | 卡片圖（稀疏，需 fallback） |
| `WebsiteURL` / `MapURLs` | 外連。`ReservationURLs` 實測 4,105 家全空，是死欄位，不使用 |
| `Telephones` | 補電話 |

### 3.3 Join 策略與實測命中率

Join key 為 `(normalize(HotelName), City, Town)`，`normalize` 移除空白、
全形空白、半形括號與連字號。

實測三個行政區共 202 家，命中 **202 / 202（100%）**：

| 行政區 | 參與家數 | 命中 |
| --- | --- | --- |
| 宜蘭縣礁溪鄉 | 75 | 75 |
| 臺北市中山區 | 55 | 55 |
| 連江縣南竿鄉 | 72 | 72 |

命中率高的原因是兩份資料都源自同一份政府旅宿登記檔，名稱字串一致。

**業別（`kind`）以爬取來源為準，不使用 open data 的 `HotelClasses`。** 一筆資料
是從 `CKIND=0` 的查詢抓到就是 `hotel`，從 `CKIND=2` 抓到就是 `bnb`。原因是
「哪些旅宿參與活動、屬於哪個業別」由官方活動名單定義，open data 的
`HotelClasses` 是另一套分類編碼，兩者不保證一致。

Fallback 順序：
1. `(normalize(name), city, town)`
2. `(normalize(name), city)`
3. 電話號碼正規化後比對（去除非數字）
4. 全部失敗則標記 `unmatched`，仍收錄但無經緯度，不出現在地圖上

## 4. 架構

```
GitHub Actions (每日 cron)
  │
  ├─ 1. scrape：縣市 × 行政區 × 業別 逐一 POST（約 700 次）
  ├─ 2. fetch：下載並解壓 open data zip
  ├─ 3. join：合併兩份資料，產生 enriched records
  ├─ 4. derive：離島判定、優惠標籤解析、折抵試算欄位
  ├─ 5. health check：不通過就 fail，不 commit
  └─ 6. 產出 JSON → commit 到 repo
        │
        └─ Vercel 偵測 push → 重新 build 靜態站 → CDN
```

爬蟲與前端解耦：爬蟲是獨立的 Bun script，輸出 JSON 到 `data/`；前端只讀 JSON，
不知道爬蟲存在。

### 4.1 爬取策略、100 筆守門員與名稱切分

以「縣市 × 行政區 × 業別」為最小查詢單位，約 370 個行政區 × 2 種業別 ≈ 740 次
基礎查詢。實測此粒度下多數查詢遠低於 100 筆（宜蘭礁溪 75、連江南竿 72、臺北中山
55）。

**守門員規則：任何一次查詢回傳筆數 `>= 100`，視為仍被截斷。** 不得靜默接受
截斷資料。

**名稱切分（`scripts/scrape/subdivide.ts`）是 v1 的核心功能，不是延後範圍。**
一個 (city, town, kind) 組合被截斷時，用 open data 對應 (city, town) 的旅宿
名稱清單算出一組覆蓋詞（`buildCoverTerms`），逐詞帶入 `TRA003002` 重查再
union 起來；切分後仍有名稱找不回來但在容許範圍內（`MAX_MISSING_COVERAGE_NAMES
= 5`）就記錄成 `toleratedCoverageGaps`，超過範圍則視為覆蓋假設破裂並讓 job
失敗（`CoverageGapError`）。切分階段的併發固定為 1
（`SUBDIVISION_CONCURRENCY`），且不遞迴：子查詢若再被截斷即直接失敗，不再往
下切。

實測全國執行一次，432 個有查到參與者的 (鄉鎮市區, 業別) 組合中，恰好 6 組
在縣市 + 行政區 + 業別層級仍被截斷，全部是民宿：臺南市中西區、屏東縣恆春鎮、
臺東縣臺東市、花蓮縣吉安鄉、花蓮縣花蓮市、澎湖縣馬公市。6 組全部靠名稱切分
補齊，過程中沒有觸發 `CoverageGapError` 或 `SubdivisionUnavailableError`。

### 4.2 爬取禮節

- 併發上限 3
- 每次請求之間 delay 300ms
- User-Agent 明確標示專案用途與聯絡方式
- 每日僅一次，總請求量約 **1,560 次**（740 次基礎查詢 + 名稱切分對 6 個被
  截斷組合發出的子查詢，子查詢數視 open data 該 (city, town) 的名稱數量而定）

### 4.3 健康檢查（守門條件）

以下任一條件成立就 fail job 且不 commit：

1. 任一查詢回傳 `>= 100` 筆
2. join 失敗率 > 5%
3. 旅宿總數比上一次成功結果減少超過 20%
4. 解析出 0 筆
5. 比對成功的旅宿中，缺少經緯度的比例 > 5%
6. 任一縣市上次結果非零，本次卻掉到 0 家（縣市層級守門員）
7. 任一鄉鎮市區上次結果至少 3 家，本次卻掉到 0 家（鄉鎮層級守門員）

第 5 項的用意：`toNullableNumber` 只接受 JSON 數值型別，所以 open data 若把
`PositionLat` 改成字串，座標會靜靜變成 `null`。已實測目前 15,671 筆全部是數值
且座標齊全，因此這是防未來格式變更，而非現況缺陷。缺少座標的旅宿不會出現在
地圖上，而比對失敗率完全看不出這件事，所以需要單獨守一道。

第 6、7 項的用意：官網對單一 (city, town, kind) 回傳 200 但內容是錯誤頁或
空表格時，第 1、4 項守門員都不會發現，因為一個縣市或鄉鎮真的沒有參與旅宿
本來就合法。第 6 項守整個縣市無聲清空；但一個縣市裡單一鄉鎮無聲清空時，
縣市總數只是小幅下降，遠低於第 3、6 項的觸發門檻，`data/city/{city}.json`
仍會被覆寫成少了該鄉鎮的版本，所以第 7 項在鄉鎮層級單獨再守一道。第 7 項
設下限（至少 3 家）避免小型鄉鎮的正常變動（真的少了 1、2 家參與者）每天
觸發假警報。

用意是政府網站改版或暫時異常時，不要用壞資料覆蓋掉好資料。

## 5. 資料模型與輸出

### 5.1 `data/index.json`（首次載入，實測 4,105 筆 gzip 後約 128KB，估計為 120KB）

每筆只放地圖與篩選需要的欄位：

```ts
type IndexEntry = {
  id: string          // 來自 open data 的 HotelID，unmatched 者用 hash
  name: string
  city: string
  town: string
  kind: 'hotel' | 'bnb'
  lat: number | null
  lng: number | null
  stars: number
  priceLow: number | null
  priceHigh: number | null
  hasPromo: boolean
  isOffshore: boolean
  hasParking: boolean
}
```

`index.json` 只帶 `hasPromo` 布林值，不帶 `promoTags`。理由是標籤字串會讓索引
明顯變大，而**依標籤篩選只發生在縣市頁**，該頁已經載入了 `city/{city}.json`。
首頁的全台總覽只需要「有無加碼」這一層粒度。

### 5.2 `data/city/{city}.json`（點選縣市才載入）

```ts
type HotelDetail = {
  id: string
  name: string
  city: string
  town: string
  address: string          // open data 的完整地址，非官網殘缺地址
  addressFromOfficial: string  // 官網原始殘缺地址，保留供查證
  tel: string[]
  kind: 'hotel' | 'bnb'
  stars: number
  lat: number | null
  lng: number | null
  priceLow: number | null
  priceHigh: number | null
  totalRooms: number | null
  facilities: string[]
  images: string[]
  websiteUrl: string | null
  reservationUrls: string[]
  promoRaw: string         // 官網原文，永遠保留
  promoTags: PromoTag[]    // 正則抽出的標籤，僅供篩選
  isOffshore: boolean
  matched: boolean         // join 是否成功
  matchLayer: 1 | 2 | 3 | null  // 命中的比對層級，見 3.3；未命中為 null
}
```

`matchLayer` 供稽核比對強度：層級 2、3 命中時，`address`（因而地圖座標）
所在的鄉鎮可能與官網回報的 `town` 不一致（實測有 5 筆新莊區旅宿透過層級
2、3 命中到新店區地址）。

### 5.3 `data/meta.json`

```ts
type Meta = {
  scrapedAt: string        // ISO 8601
  openDataUpdateTime: string
  totalHotels: number
  matchedCount: number
  unmatchedCount: number
  cityCounts: Record<string, number>
  townCounts: Record<string, number>  // 鍵為 `${city}|${town}`，供鄉鎮層級守門員比對
  matchedByLayer: { nameCityTown: number; nameCity: number; phone: number }
  pipelineCommit: string   // 產出本次資料的 git commit hash，git 不可用時為空字串
  toleratedCoverageGaps?: ToleratedCoverageGap[]  // 名稱切分後容許範圍內的覆蓋率缺漏，沒有缺漏時省略
}
```

`scrapedAt` 要顯示在畫面上，讓使用者知道資料多新。

## 6. 離島判定

官方定義（Q1-5）：「離島地區（指金門縣、連江縣、澎湖縣、屏東縣琉球鄉、臺東縣
綠島鄉及蘭嶼鄉）」。

因此**必須用 (city, town) 判定，不能只看縣市**：

```ts
const OFFSHORE_CITIES = ['金門縣', '連江縣', '澎湖縣']
const OFFSHORE_TOWNS: Array<[string, string]> = [
  ['屏東縣', '琉球鄉'],
  ['臺東縣', '綠島鄉'],
  ['臺東縣', '蘭嶼鄉'],
]
```

屏東縣恆春鎮不是離島，臺東縣臺東市不是離島。判定錯誤會直接算錯折抵金額
（第一晚差 200 元、第二晚差 300 元），因此必須有單元測試覆蓋這些邊界。

## 7. 折抵試算

### 7.1 規則（來源：官方 Q1-5、Q1-4）

```
平日住宿獎助（活動期間 115/9/1 至 11/30）
  一般地區：第 1 晚 min(房價, 800)、第 2 晚 min(房價, 1200)
  離島地區：第 1 晚 min(房價, 1000)、第 2 晚 min(房價, 1500)
  每人最多兩晚，且須連續入住（兩晚可不同旅宿，日期須連續）
  未連續住第 2 晚視為自願放棄第 2 晚

生日券獎助（活動期間 115/9/10 至 12/31，須中獎）
  min(房價, 1200)，每人限一晚

硬上限
  同一房同一晚的折抵總額不得超過該晚實際房價

共同限制
  限平日（週日至週四），不含國定假日及其連續假期
  每人身分證號限參與各活動一次
  每房每晚各活動限折抵一次
```

排除的連假日期（官方公告）：9/25 至 9/28 中秋、10/9 至 10/11 國慶、
10/24 至 10/26 臺灣光復節、12/25 至 12/27 行憲紀念日。

### 7.2 試算元件

**已修正：改為由使用者輸入房價，預設帶入 `LowestPrice`。** 實測 4,021 家（98.0%）
的 `LowestPrice` 已達或超過兩晚補助上限，以牌價計算對 98% 的旅宿會得到同一個
常數，沒有資訊量。詳見 2026-08-22-frontend-design.md §8.1。輸入為「是否離島」、「住幾晚」、
「是否有生日券」，輸出為折抵金額與估計實付金額。

畫面上必須明確標示**這是以公告最低房價估算，實際房價依旅宿公告**。

## 8. 加碼優惠標籤解析

官網該欄是自由文字，含 emoji、`<br>`、網址。v1 用正則抽出以下標籤：

| 標籤 | 判斷依據（範例關鍵字） |
| --- | --- |
| `官網訂房限定` | 官網、官方網站 |
| `電話訂房限定` | 電話訂房、訂房專線 |
| `LINE 訂房` | LINE、@ 開頭帳號 |
| `OTA 不適用` | Agoda、Booking、Expedia、OTA、訂房平台不適用 |
| `第二晚加碼` | 第二晚、續住 |
| `免費延退` | 延後退房、延退 |
| `業者加碼補助` | 加碼補助、加碼折扣 |

**這個解析一定會有漏抓與誤判。** 因此設計上：

1. `promoRaw` 原文永遠保留且在 UI 可展開。
2. 標籤只用於篩選與快速掃視，不取代原文。
3. UI 明確標示標籤為「自動整理，僅供參考」。

## 9. 地圖

- Leaflet + OpenStreetMap raster 圖磚。免費，**必須標註 attribution**。
- 實測 4,101 個 pin（4,105 家中 4 家無座標）需要 `leaflet.markercluster`。
- 地圖範圍變動時以 bbox 重算清單。
- 滑過卡片時 highlight 對應 pin，點 pin 時捲動到對應卡片。
- 經緯度在 build 時就已存在 JSON 中，前端不呼叫任何 geocoding API。

**風險與抽換點：** OSM 有 Tile Usage Policy，小型網站可接受，但流量成長後應改用
MapTiler 或 Stadia 的免費額度。圖磚 URL 與 attribution 集中在單一 config
module，方便抽換。

## 10. 頁面結構（Next.js App Router，`output: 'export'`）

| 路徑 | 用途 | 頁數 |
| --- | --- | --- |
| `/` | 全台總覽、活動說明、折抵試算器 | 1 |
| `/city/[city]` | 主要介面：地圖 + 卡片清單 + 篩選 | 22（含雲林縣 0 家的空狀態頁） |
| `/hotel/[id]` | 旅宿詳細頁，供搜尋引擎索引 | 4,105 |
| `/about` | 資料來源、授權、免責聲明 | 1 |

篩選狀態同步到 URL query string，方便分享與回訪。

## 11. 技術棧

- Bun（package manager 與 script runtime）
- TypeScript
- Next.js App Router，`output: 'export'` 產生純靜態檔
- Tailwind CSS
- Leaflet + react-leaflet + leaflet.markercluster
- 部署：Vercel（靜態託管，零成本）
- CI：GitHub Actions（每日 cron 爬取 + commit）

模組邊界：

| 模組 | 職責 | 依賴 |
| --- | --- | --- |
| `scripts/scrape/` | 爬官網、解析 HTML | 無（純函式 + fetch） |
| `scripts/opendata/` | 下載解壓 open data | 無 |
| `scripts/join/` | 合併兩份資料 | 上述兩者的輸出型別 |
| `lib/subsidy/` | 折抵試算、離島判定 | 純函式，無 IO |
| `lib/promo/` | 優惠標籤解析 | 純函式，無 IO |
| `components/` | UI | 只讀 JSON |

`lib/subsidy/` 與 `lib/promo/` 刻意設計為無 IO 的純函式，前端與爬蟲皆可使用，
且容易測試。

## 12. 錯誤處理

| 情境 | 處理 |
| --- | --- |
| 官網某次查詢逾時 | 重試 3 次，仍失敗則整個 job fail |
| 官網 HTML 結構改變（解析出 0 筆） | job fail，保留舊資料 |
| open data 座標欄位型別改變 | 健康檢查第 5 項 job fail，保留舊資料 |
| 查詢回傳 >= 100 筆 | job fail，印出該組合 |
| open data zip 下載失敗 | job fail |
| join 失敗率 > 5% | job fail |
| 某家旅宿 join 失敗 | 仍收錄，`matched: false`，不上地圖，詳細頁顯示提示 |
| 旅宿無照片 | 使用 fallback 版面，不顯示破圖 |
| 前端載入 city JSON 失敗 | 顯示錯誤訊息與重試按鈕 |

## 13. 測試策略

依 `~/.claude/rules/common/testing.md`，TDD 且最低 80% coverage。優先順序：

1. **折抵試算**（`lib/subsidy/`）。邊界：房價低於折抵上限、只住一晚、離島、
   生日券疊加、同晚折抵總額超過房價。算錯就是誤導使用者，最高優先。
2. **離島判定**。邊界：屏東縣琉球鄉（是）、屏東縣恆春鎮（否）、臺東縣綠島鄉
   （是）、臺東縣臺東市（否）、金門縣任一鄉鎮（是）。
3. **HTML 解析器**。用已存下的官網回應當 fixture，測正常列、空優惠欄、優惠欄
   含 `<br>` 與 emoji、電話欄為 `-`。
4. **Join 邏輯**。測完全命中、名稱含括號、fallback 到電話比對、完全失敗。
5. **優惠標籤解析**。用真實優惠文字當 fixture。

## 14. 法律與標示

- `/about` 註明「資料來源：交通部觀光署。本站使用之旅宿基本資料依政府資料開放
  授權條款第 1 版釋出。」
- 全站頁尾放免責聲明：**本站為非官方整理，一切以交通部觀光署官網公告為準。**
  資料每日更新，可能與官網有一日落差。
- 每張卡片與每個詳細頁提供「到官網查證」連結。
- 顯示 `meta.scrapedAt`，讓使用者知道資料時間。

## 15. 已知風險

| 風險 | 影響 | 緩解 |
| --- | --- | --- |
| 官網 HTML 改版 | 爬蟲壞掉 | 健康檢查 fail-fast，保留舊資料 |
| 某行政區參與家數超過 100 | 資料不完整 | 守門員報錯後執行名稱切分（已上線，見 §4.1） |
| open data 名稱與官網不一致 | 少數旅宿無經緯度 | 多層 fallback，`matched: false` 仍收錄 |
| OSM 圖磚流量政策 | 地圖被限速 | 圖磚 config 集中，可抽換 |
| 照片稀疏 | 卡片不好看 | 無照片 fallback 版面 |
| 活動於 11/30 與 12/31 結束 | 網站失去用途 | 活動結束後首頁顯示已結束，不再爬取 |

## 16. 已解決的先前疑問

- 「每人限參與各活動一次」的「一次」是否含兩晚：官方 Q1-5 明訂「每人最多得折抵
  二晚住宿，且須連續入住使用」，未連住第二晚視為自願放棄。因此只住一晚只能拿
  第一晚金額。
- 生日券是否限生日當月使用：官方 Q1-12 明訂不需要。
- 訂房平台是否任一皆可：**原本的引用不完整。** 完整規則是「須入住活動專區公告參與
  獎助活動之旅宿，並向**參與本活動之旅宿業者或訂房平台**訂房；透過非參與平台訂房者，
  不適用本活動」。因此直接向有參加活動的旅宿訂房（電話、旅宿官網）也符合資格，
  不限於核定平台。此為二手來源，官方 Q&A 頁面實測回 HTTP 404。
  核定平台共 8 家（易遊網、可樂旅遊、奧丁丁、東南旅遊、AsiaYo、GOMAJI、雄獅
  旅遊、HotelOnline）。**旅宿本身也必須有參加活動**，兩個條件都要成立。

## 17. 觀察到的資料異常

`雲林縣` 在旅館與民宿兩種業別下皆回傳 0 家。這不是解析錯誤，而是該縣目前確實
沒有參與旅宿。UI 需要能正確呈現「此縣市目前無參與旅宿」的狀態。
