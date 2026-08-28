# 互動主介面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓首頁與 22 個縣市頁成為同一個互動主介面：全台地圖、跟著地圖範圍變動的卡片清單、17 項篩選條件，三者連動且狀態同步到網址。

**Architecture:** 一個 Astro 島嶼掛在首頁與縣市頁，內部拆成四個模組（`explore/` 狀態與orchestration、`map/` Leaflet、`list/` 卡片、`filters/` 篩選控件）。沒有前端框架，改完狀態直接呼叫 `render()`。可測的推導邏輯抽成純函式（`lib/filters/map-view.ts`、`explore/view-model.ts`、`list/card-view.ts`），碰 DOM 的部分是薄薄一層。金額與篩選邏輯完全不重寫，一律呼叫 `lib/` 現有的純函式。

**Tech Stack:** Astro static build、Tailwind CSS v4、TypeScript `^6.0.3`、vanilla TypeScript 島嶼、Leaflet `^1.9.4` 加 leaflet.markercluster `^1.5.3`、`bun test`、Playwright（系統 Chrome）

**Spec:** [2026-08-28-interactive-map-design.md](../specs/2026-08-28-interactive-map-design.md)

相關文件：[2026-08-22-frontend-design.md](../specs/2026-08-22-frontend-design.md)（上游 spec，§6 地圖、§7 篩選表格、§9 卡片、§11 錯誤處理、§14 測試策略）、[2026-08-27-astro-migration-design.md](../specs/2026-08-27-astro-migration-design.md)（島嶼架構與零 JS 斷言的來歷）、[2026-08-27-subsidy-calculator.md](2026-08-27-subsidy-calculator.md)（島嶼寫法與 Playwright 基礎設施的先例）

---

## Global Constraints

以下每一條都是全計畫適用，每個任務的要求都隱含包含這一節。

- TypeScript 版本鎖定 `^6.0.3`。不得升級到 7.x，`astro check` 在 TS 7 之下完全無法執行。
- `strict: true` 與 `noUncheckedIndexedAccess: true` 必須維持開啟。
- **`lib/` 一律無 IO 純函式。** 本計畫只新增 `lib/filters/map-view.ts` 與修改 `lib/types.ts` 的 `IndexEntry`，不得動 `lib/` 底下其他任何檔案。
- **篩選邏輯一律呼叫 `lib/filters/predicates.ts` 的 `applyFilters` 與 `lib/filters/bbox.ts` 的 `splitByBounds`。** 不得自己寫篩選判斷式或範圍判斷。
- **房價驗證一律走 `lib/subsidy/rate.ts` 的 `parseNightlyRate`。** 不得自己寫數字驗證。
- **島嶼一律 vanilla TypeScript。** 不得引入 React、Preact、Vue、Svelte、Alpine 或任何狀態管理套件。
- 所有 import 走 `@/` alias，包含同目錄的 import。不得使用 `./` 或 `../` 相對路徑。（`lib/` 與 `scripts/` 內部沿用它們現有的相對路徑寫法。）
- **不得使用破折號當句中停頓。** 包含「——」、「—」、「–」與半形的「 - 」。改用兩句話、逗號、冒號或括號。此條適用於程式註解、commit message、文件與畫面文案。
- 既有 366 個 `bun test` 測試必須全綠（本計畫會新增測試，總數只能增加）。
- `bun run typecheck`（`tsc --noEmit && astro check`）必須 exit 0。
- **地圖島嶼絕對不能出現在 `/hotel/[id]`。** 那是 4,288 頁，地圖 chunk 實測 183,904 bytes。`scripts/measure-build-output.ts` 現有的「詳細頁只能有前綴 `SubsidyCalculator.astro` 的 chunk」斷言不得放寬。
- `/about` 必須維持 0 個 JS。
- 使用者看到的數字一律加千分位（`toLocaleString('zh-TW')`）。
- 不得在畫面上對任何一家旅宿的補助資格做保證（上游 spec §10.3）。
- 要清掉 `dist/` 時用 `mv` 搬走，不要用 `rm -rf`（本 repo 的權限系統會擋）。實際上 `astro build` 會自己清空 `dist/`，通常不需要手動清。
- e2e 測試檔名一律用 `*.e2e.ts`，不用 `*.spec.ts`（`bun test` 預設會抓 `*.spec.ts`）。

---

## 本計畫已預先裁決的九件事

實作時照做，不要重新討論。每條都附理由，因為理由比結論更禁得起質疑。

**零、pin 用 `L.circleMarker`，不用 `L.marker`。**
實測（見下節）：Leaflet 打包後的 JS 裡是裸的 `marker-icon.png`、`marker-icon-2x.png`、`marker-shadow.png`，靠執行期的 `_detectIconPath()` 嗅探 CSS 去猜路徑。那條路徑在打包工具下很脆弱。`circleMarker` 完全不用圖檔，而且實測 4,284 個在真實 Chrome 裡 0 張破圖。

**一、加 pin 用 `cluster.addLayers(layers)` 的批次版本，不要在迴圈裡一個一個 `addLayer`。**
批次 API 是 markercluster 為大量圖層準備的，實測 4,284 個只花 32 到 36 毫秒。

**二、spec §5 表格裡的 `explore/store.ts` 拆成 `explore/view-model.ts` 與 `explore/app.ts`。**
`view-model.ts` 是純函式（把資料加篩選條件推導成畫面要的東西），可以用 `bun test` 測到每一條分支；`app.ts` 拿著可變狀態、做 boot、綁事件、呼叫 render。這與試算器計畫的 `form-model.ts` 加島嶼是同一個模式，也是本 repo 已經建立的慣例。合成一個檔案的話推導邏輯就測不到。

**三、首頁的縣市連結清單保留，當成島嶼的 no-JS 內容。**
首頁不做伺服器端卡片（使用者已決），但完全空白的清單容器對沒有 JS 的人是壞掉的頁面。現有的縣市連結清單正好是最合理的 fallback，島嶼準備好之後把整個容器換掉。這與縣市頁的伺服器端卡片是同一個模式，不需要 `<noscript>`。

**四、地圖與清單各自的資料來源不同。**
地圖放全部 `matched` 裡有座標的 pin；清單只放 `splitByBounds(matched, bounds).inView`。理由見 spec §6.1：若地圖也只餵 `inView`，縮到全台時群聚數字會少算，而那個錯誤看起來像資料錯而不是程式錯。

**五、`data/index.json` 的重建必須保留現有 id 順序。**
實測：保留順序重建的結果與已 commit 的檔案逐字相同，所以加兩個欄位後 diff 是純粹的「每筆多兩個欄位」。用 `readAllHotels()` 的順序會產生大規模重新排序 diff，而下次跑 pipeline 又排回來。

**六、篩選改變立即重算，地圖移動 debounce。**
篩選是使用者的直接操作，延遲會讓介面感覺壞掉。地圖移動要等 `moveend` 與 `zoomend`（上游 spec §6 明確要求）。

**七、寫網址一律用 `history.replaceState`。**
用 `pushState` 的話拖一次地圖就在瀏覽紀錄塞幾百筆，使用者按上一頁會回不到來源頁面。

**八、縣市頁鎖住縣市篩選。**
不渲染縣市篩選控件，`FilterState.cities` 固定是路徑那個縣市，另給「看全台」連結回首頁。理由見 spec §9：不鎖會出現標題寫花蓮縣而內容是台東縣的矛盾頁面。

---

## 已量測的事實（2026-08-28，本次 session 實測）

**設計若與這些數字衝突，以數字為準。** 每一條都是在本 repo 上跑出來的。

| 事實 | 結果 |
| --- | --- |
| Leaflet 加 markercluster 在 Astro 島嶼裡能否 build | **能**，產出 4,315 頁，沒有在伺服端預先渲染階段碰 `window` 而失敗 |
| 島嶼 JS 打包大小 | 183,904 bytes（gzip 51,796） |
| Leaflet CSS 打包大小 | 12,582 bytes（gzip 2,960） |
| `astro check` 是否認得 `@types/leaflet` 與 `@types/leaflet.markercluster` | **認得**，0 errors |
| **4,284 個 `circleMarker` 加進 `markerClusterGroup` 的耗時** | **32 到 36 毫秒**（真實 Chrome 151，viewport 1200x800，用 `addLayers` 批次 API） |
| 群聚是否接受 `circleMarker` | **接受**，`cluster.getLayers().length === 4284` |
| 全台視野（zoom 7）實際渲染量 | 0 個單獨 pin、**7 個群聚圖示** |
| 放大 7 級之後 | 29 個單獨 circleMarker、79 個群聚圖示、**0 張破圖**（15 張圖片全是地圖圖磚） |
| `L.marker` 預設圖示的打包結果 | JS 裡是裸檔名 `marker-icon.png`、`marker-icon-2x.png`、`marker-shadow.png`，靠 `_detectIconPath()` 執行期嗅探 CSS。裁決零因此改用 `circleMarker` |
| `index.json` 現況 | raw 1,330,908 bytes、gzip 148,388 bytes |
| `index.json` 加 `thumbnail` 與 `totalRooms` 後 | raw 1,543,105 bytes、gzip 166,267 bytes（**增加 17,879 bytes、+12.1%**） |
| 保留現有順序重建 `index.json` | 與已 commit 的檔案**逐字相同**（`JSON.stringify` 全等） |
| 不保留順序重建 | 內容 0 筆不同，但順序從第 0 筆就不同 |
| `data/index.json` 能否不重跑爬蟲而重建 | **能**。`toIndexEntry` 吃 `HotelDetail`，而 `data/city/*.json` 就是 `HotelDetail[]` |

gzip 一律用 `gzip -c FILE | wc -c`（預設等級）量。

### 既有介面（本計畫直接消費，不得改動）

```ts
// lib/filters/predicates.ts
export type FilterState = {
  cities: readonly string[]
  /** 鍵為 `${city}|${town}`，與 meta.townCounts 同格式。不能用裸鄉鎮名。 */
  towns: readonly string[]
  kinds: readonly Kind[]
  priceMin: number | null
  priceMax: number | null
  facilities: readonly FilterableFacility[]
  /** 停車讀 IndexEntry.hasParking，不讀 facilities */
  requiresParking: boolean
  promoTags: readonly PromoTag[]
  promoOnly: boolean
  offshoreOnly: boolean
  withImageOnly: boolean
  nameQuery: string
}
export const EMPTY_FILTERS: FilterState
export type FilterResult = { matched: IndexEntry[]; excludedForUnknownPrice: number }
export function applyFilters(entries: readonly IndexEntry[], filters: FilterState): FilterResult

// lib/filters/bbox.ts
export type Bounds = { south: number; west: number; north: number; east: number }
export type BboxSplit = { inView: IndexEntry[]; withoutCoordinates: IndexEntry[] }
export function splitByBounds(entries: readonly IndexEntry[], bounds: Bounds | null): BboxSplit

// lib/filters/url.ts（處理 12 個欄位，參數名 city/town/kind/pmin/pmax/fac/parking/promo/haspromo/offshore/photo/q）
export function filtersToSearchParams(filters: FilterState): URLSearchParams
export function searchParamsToFilters(params: URLSearchParams): FilterState

// lib/filters/facilities.ts
export const FILTERABLE_FACILITIES: readonly ['自行車友善旅宿','餐廳','無障礙客房','接送服務','寵物友善旅宿','兒童遊樂設施','健身房','游泳池','溫泉設施']
export type FilterableFacility = (typeof FILTERABLE_FACILITIES)[number]

// lib/promo/tags.ts
export const PROMO_TAGS: readonly PromoTag[]   // 11 種
export function hasRealPromo(promoRaw: string): boolean

// lib/data/client.ts
export function fetchIndex(fetcher?: typeof fetch): Promise<IndexEntry[]>
export function fetchMeta(fetcher?: typeof fetch): Promise<Meta>

// lib/types.ts（節錄）
export type Meta = {
  totalHotels: number
  cityCounts: Record<string, number>
  /** 鍵為 `${city}|${town}` */
  townCounts: Record<string, number>
  scrapedAt: string
  // 其餘欄位本計畫不用
}
```

---

## File Structure

| 檔案 | 動作 | 責任 |
| --- | --- | --- |
| `lib/filters/map-view.ts` | 建立 | 純函式：地圖中心點與縮放層級和 URL query string 的雙向轉換 |
| `lib/filters/map-view.test.ts` | 建立 | 上者的測試 |
| `lib/types.ts` | 修改 | `IndexEntry` 加 `totalRooms` 與 `thumbnail` |
| `scripts/output/build.ts` | 修改 | `toIndexEntry` 加兩行 |
| `scripts/output/build.test.ts` | 修改 | 更新逐字欄位清單斷言，加兩條新測試 |
| `scripts/regenerate-index.ts` | 建立 | 一次性重建 `data/index.json`，保留現有 id 順序 |
| `data/index.json` | 重建 | 每筆多兩個欄位 |
| `src/components/list/card-view.ts` | 建立 | 純函式：`CardSource` 轉成卡片要顯示的欄位 |
| `src/components/list/card-view.test.ts` | 建立 | 上者的測試 |
| `src/components/HotelSummary.astro` | 修改 | 改用 `card-view.ts`，補上設施標籤 |
| `src/components/map/tile-config.ts` | 建立 | 圖磚網址與 attribution，單一來源 |
| `src/components/map/leaflet-map.ts` | 建立 | Leaflet 初始化、pin 群聚、與清單的雙向連動 |
| `src/components/explore/view-model.ts` | 建立 | 純函式：資料加篩選條件推導成畫面要的東西 |
| `src/components/explore/view-model.test.ts` | 建立 | 上者的測試 |
| `src/components/explore/app.ts` | 建立 | 可變狀態、boot、綁事件、呼叫 render |
| `src/components/explore/ExploreApp.astro` | 建立 | 島嶼外殼：版面骨架加 `<script>` 入口 |
| `src/components/list/render-list.ts` | 建立 | 用 `card-view` 蓋出清單 DOM，含無座標區 |
| `src/components/filters/render-filters.ts` | 建立 | 17 項篩選控件的渲染與讀取 |
| `src/pages/index.astro` | 修改 | 掛上島嶼，縣市連結清單移進島嶼容器當 fallback |
| `src/pages/city/[city].astro` | 修改 | 掛上島嶼，傳入 `city` |
| `src/components/CityHotels.astro` | 修改 | 卡片放進島嶼的清單容器 |
| `scripts/measure-build-output.ts` | 修改 | 擴充第四條：首頁與縣市頁的地圖 chunk 預算 |
| `package.json` | 修改 | 加 Leaflet 相關 4 個套件 |
| `tests/e2e/explore.e2e.ts` | 建立 | 兩條冒煙測試 |
| `lib/` 其他檔案 | **不動** | 篩選、金額、資格判定已備齊 |

---

## Task 1: `lib/filters/map-view.ts` 純函式與測試

**Files:**
- Create: `lib/filters/map-view.ts`
- Create: `lib/filters/map-view.test.ts`

**Interfaces:**
- Consumes: 無（純函式，無依賴）
- Produces:
  ```ts
  export type MapView = { center: { lat: number; lng: number }; zoom: number }
  export function mapViewToSearchParams(view: MapView): URLSearchParams
  export function searchParamsToMapView(params: URLSearchParams): MapView | null
  ```

**背景。** 上游 spec §5.2 原文是「篩選狀態與**地圖範圍**同步到 URL」，本計畫改存中心點加縮放層級。地圖範圍會跟著螢幕寬度變，跨裝置無法重現；中心點加縮放是 3 個數字而不是 4 個，能精確重現，也正好對上 Leaflet 的 `map.setView([lat, lng], zoom)`。`splitByBounds` 要的 `Bounds` 改成執行時從 `map.getBounds()` 取得。

- [ ] **Step 1: 寫失敗的測試**

建立 `lib/filters/map-view.test.ts`。這個檔案在 `lib/` 底下，沿用 `lib/` 現有的相對路徑 import 慣例。

```ts
import { describe, expect, it } from 'bun:test'
import { mapViewToSearchParams, searchParamsToMapView } from './map-view'

describe('mapViewToSearchParams', () => {
  it('should write latitude, longitude and zoom', () => {
    const params = mapViewToSearchParams({ center: { lat: 23.5, lng: 121 }, zoom: 7 })

    expect(params.get('lat')).toBe('23.5')
    expect(params.get('lng')).toBe('121')
    expect(params.get('z')).toBe('7')
  })

  it('should round coordinates to five decimal places', () => {
    const params = mapViewToSearchParams({
      center: { lat: 25.123456789, lng: 121.987654321 },
      zoom: 12,
    })

    expect(params.get('lat')).toBe('25.12346')
    expect(params.get('lng')).toBe('121.98765')
  })

  it('should not keep trailing zeros', () => {
    const params = mapViewToSearchParams({ center: { lat: 25.1, lng: 121.5 }, zoom: 9 })

    expect(params.get('lat')).toBe('25.1')
    expect(params.get('lng')).toBe('121.5')
  })
})

describe('searchParamsToMapView', () => {
  it('should read a complete view back', () => {
    const result = searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=7'))

    expect(result).toEqual({ center: { lat: 23.5, lng: 121 }, zoom: 7 })
  })

  it('should round-trip a view without loss', () => {
    const view = { center: { lat: 24.83101, lng: 121.77545 }, zoom: 14 }

    const result = searchParamsToMapView(mapViewToSearchParams(view))

    expect(result).toEqual(view)
  })

  it('should return null when the latitude is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lng=121&z=7'))).toBeNull()
  })

  it('should return null when the longitude is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&z=7'))).toBeNull()
  })

  it('should return null when the zoom is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121'))).toBeNull()
  })

  it('should return null when a value is not a number', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=abc&lng=121&z=7'))).toBeNull()
  })

  it('should return null when the latitude is out of range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=91&lng=121&z=7'))).toBeNull()
  })

  it('should return null when the longitude is out of range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=181&z=7'))).toBeNull()
  })

  it('should return null when the zoom is not an integer', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=7.5'))).toBeNull()
  })

  it('should return null when the zoom is below the allowed range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=-1'))).toBeNull()
  })

  it('should return null when the zoom is above the allowed range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=25'))).toBeNull()
  })

  it('should accept the boundary values of the allowed ranges', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=-90&lng=-180&z=0'))).toEqual({
      center: { lat: -90, lng: -180 },
      zoom: 0,
    })
    expect(searchParamsToMapView(new URLSearchParams('lat=90&lng=180&z=22'))).toEqual({
      center: { lat: 90, lng: 180 },
      zoom: 22,
    })
  })
})
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/filters/map-view.test.ts`
Expected: FAIL，訊息類似 `Cannot find module './map-view'`

- [ ] **Step 3: 實作**

建立 `lib/filters/map-view.ts`：

```ts
/**
 * 地圖視野與 URL query string 的雙向轉換。
 *
 * 存中心點加縮放層級，不存地圖範圍。範圍會跟著螢幕寬度變：在寬螢幕分享一個
 * 帶範圍的網址，用手機打開時 Leaflet 沒辦法重現同一個範圍，只能挑一個湊得上
 * 的縮放，結果兩人看到的畫面不一樣。中心點加縮放是 3 個數字而不是 4 個，能
 * 精確重現，也正好對上 Leaflet 的 map.setView([lat, lng], zoom)。
 *
 * splitByBounds 需要的 Bounds 屬於衍生值，執行時從 map.getBounds() 取得，
 * 不存進網址。
 */

export type MapView = {
  center: { lat: number; lng: number }
  zoom: number
}

/**
 * 經緯度保留的小數位數。5 位約等於 1 公尺，再細只是雜訊，還會讓網址變醜。
 */
const COORDINATE_DECIMALS = 5

/**
 * 允許的縮放層級範圍。Leaflet 的圖磚圖層最大到 22，OSM 實際只到 19，
 * 這裡取寬鬆的上界，目的是擋掉手動改壞的網址而不是限制設計。
 */
const MIN_ZOOM = 0
const MAX_ZOOM = 22

const MIN_LATITUDE = -90
const MAX_LATITUDE = 90
const MIN_LONGITUDE = -180
const MAX_LONGITUDE = 180

/**
 * 四捨五入到指定小數位並去掉尾隨的零。
 * Number() 會把 '25.10000' 變成 25.1，字串化後就沒有尾隨零。
 */
function formatCoordinate(value: number): string {
  return `${Number(value.toFixed(COORDINATE_DECIMALS))}`
}

export function mapViewToSearchParams(view: MapView): URLSearchParams {
  const params = new URLSearchParams()

  params.set('lat', formatCoordinate(view.center.lat))
  params.set('lng', formatCoordinate(view.center.lng))
  params.set('z', `${view.zoom}`)

  return params
}

/** 有限的數字才通過。空字串、null、非數字一律回傳 null。 */
function parseFiniteNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null
  }

  const value = Number(raw)

  return Number.isFinite(value) ? value : null
}

function isWithin(value: number, min: number, max: number): boolean {
  return value >= min && value <= max
}

/**
 * 從 query string 取出地圖視野。
 *
 * 任一參數缺少、不是數字、或超出合理範圍時回傳 null，呼叫端改用預設視野。
 * 不合法的值一律回傳 null 而非拋錯：query string 來自使用者可編輯的網址，
 * 一個手動改壞的參數不該讓整個頁面爛掉。這與 lib/filters/url.ts 的既有
 * 立場一致。
 *
 * 縮放層級只接受整數。不啟用 Leaflet 的分數縮放，避免網址出現 z=7.3241
 * 這種值，也避免往返時的浮點誤差。
 */
export function searchParamsToMapView(params: URLSearchParams): MapView | null {
  const lat = parseFiniteNumber(params.get('lat'))
  const lng = parseFiniteNumber(params.get('lng'))
  const zoom = parseFiniteNumber(params.get('z'))

  if (lat === null || lng === null || zoom === null) {
    return null
  }

  if (!isWithin(lat, MIN_LATITUDE, MAX_LATITUDE)) {
    return null
  }

  if (!isWithin(lng, MIN_LONGITUDE, MAX_LONGITUDE)) {
    return null
  }

  if (!Number.isInteger(zoom) || !isWithin(zoom, MIN_ZOOM, MAX_ZOOM)) {
    return null
  }

  return { center: { lat, lng }, zoom }
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/filters/map-view.test.ts`
Expected: 15 pass

- [ ] **Step 5: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 381 pass / 0 fail（原本 366 加本任務 15）

Run: `bun run typecheck`
Expected: exit 0，0 errors

- [ ] **Step 6: Commit**

```bash
git add lib/filters/map-view.ts lib/filters/map-view.test.ts
git commit -m "feat: 加入地圖視野與網址參數的雙向轉換純函式"
```

---

## Task 2: `IndexEntry` 加兩個欄位並重建 `index.json`

**Files:**
- Modify: `lib/types.ts`
- Modify: `scripts/output/build.ts`
- Modify: `scripts/output/build.test.ts`
- Create: `scripts/regenerate-index.ts`
- Modify: `data/index.json`（由腳本重建）

**Interfaces:**
- Consumes: 無
- Produces: `IndexEntry` 多兩個欄位
  ```ts
  /** 房間數。open data 的 TotalRooms，卡片顯示用。 */
  totalRooms: number | null
  /** 第一張照片的網址，沒有照片時為 null。卡片縮圖用。 */
  thumbnail: string | null
  ```

**背景。** 首頁與地圖的卡片要顯示照片與房間數，但 `index.json`（瀏覽器一次載入的輕量索引）沒有這兩項。**不需要重跑爬蟲**：`toIndexEntry` 吃的是 `HotelDetail`，而 `data/city/*.json` 就是 `HotelDetail[]`，所以 `index.json` 是已 commit 資料的純函式。

- [ ] **Step 1: `lib/types.ts` 的 `IndexEntry` 加兩個欄位**

找到 `IndexEntry` 型別裡 `hasImage` 那一段：

```ts
  /** 是否有照片。實測（2026-08-22）1,274 家（29.7%）有，供「只看有照片」篩選。 */
  hasImage: boolean
}
```

改成（在 `hasImage` 之後加兩個欄位，`hasImage` 本身與它的註解不動）：

```ts
  /** 是否有照片。實測（2026-08-22）1,274 家（29.7%）有，供「只看有照片」篩選。 */
  hasImage: boolean
  /**
   * 房間數。open data 的 TotalRooms，卡片顯示用。
   *
   * 與 hasImage 一樣是顯示用而非篩選用的欄位，但放在索引裡是必要的：
   * 首頁與地圖的卡片來源只有這份索引，不會載入縣市詳細檔。
   */
  totalRooms: number | null
  /**
   * 第一張照片的網址，沒有照片時為 null。卡片縮圖用。
   *
   * hasImage 刻意保留不刪。「只看有照片」的篩選讀 hasImage，那是一個布林
   * 運算；改讀 thumbnail !== null 雖然等價，但會讓篩選邏輯依賴一個顯示用
   * 欄位，兩者的責任會糊在一起。
   */
  thumbnail: string | null
}
```

- [ ] **Step 2: 更新 `build.test.ts` 的逐字欄位清單（先讓它失敗）**

`scripts/output/build.test.ts` 有一條測試斷言 `toIndexEntry` 輸出的欄位清單逐字相符。把清單裡加上兩個新欄位：

找到：

```ts
        'promoTags',
        'stars',
        'town',
      ].sort(),
```

改成：

```ts
        'promoTags',
        'stars',
        'thumbnail',
        'totalRooms',
        'town',
      ].sort(),
```

同時在同一個 `describe('toIndexEntry', ...)` 區塊的最後（`should set hasParking false when there are no spaces and no parking facility` 那條測試之後）加兩條新測試：

```ts
  it('should take the first image as the thumbnail', () => {
    const result = toIndexEntry(
      buildHotel({ images: ['https://example.invalid/first.jpg', 'https://example.invalid/second.jpg'] }),
    )

    expect(result.thumbnail).toBe('https://example.invalid/first.jpg')
  })

  it('should set the thumbnail to null when there are no images', () => {
    const result = toIndexEntry(buildHotel({ images: [] }))

    expect(result.thumbnail).toBeNull()
  })

  it('should carry the room count into the index', () => {
    const result = toIndexEntry(buildHotel({ totalRooms: 229 }))

    expect(result.totalRooms).toBe(229)
  })

  it('should keep a null room count as null', () => {
    const result = toIndexEntry(buildHotel({ totalRooms: null }))

    expect(result.totalRooms).toBeNull()
  })
```

- [ ] **Step 3: 跑測試確認失敗**

Run: `bun test scripts/output/build.test.ts`
Expected: FAIL。欄位清單那條會說實際輸出少了 `thumbnail` 與 `totalRooms`，四條新測試會說收到 `undefined`。

- [ ] **Step 4: `toIndexEntry` 加兩行**

`scripts/output/build.ts` 的 `toIndexEntry`，找到最後一行：

```ts
    hasImage: hotel.images.length > 0,
  }
}
```

改成：

```ts
    hasImage: hotel.images.length > 0,
    totalRooms: hotel.totalRooms,
    thumbnail: hotel.images[0] ?? null,
  }
}
```

- [ ] **Step 5: 跑測試確認通過**

Run: `bun test scripts/output/build.test.ts`
Expected: 全部 pass

- [ ] **Step 6: 建立重建腳本**

建立 `scripts/regenerate-index.ts`。這個檔案在 `scripts/` 底下，沿用 `scripts/` 現有的相對路徑 import 慣例。

```ts
/**
 * 一次性重建 data/index.json，讓它帶上新增的欄位。
 *
 * 不需要重跑爬蟲：toIndexEntry 吃的是 HotelDetail，而 data/city/*.json 就是
 * HotelDetail[]，所以 index.json 是已 commit 資料的純函式。
 *
 * 刻意依照現有 index.json 的 id 順序輸出，不用 readAllHotels() 的順序。
 * 實測（2026-08-28）：保留順序重建的結果與已 commit 的檔案逐字相同，所以加了
 * 欄位之後的 diff 是純粹的「每筆多兩個欄位」，可以逐行審查。用 readAllHotels()
 * 的順序則內容 0 筆不同、順序卻從第 0 筆就不同（它依檔名排序縣市，pipeline
 * 依首次出現順序），會產生大規模重新排序 diff，而下一次真正跑 pipeline 又會
 * 排回來，兩次無意義的 churn。
 *
 * 本腳本用完即可留在 repo 裡：pipeline 之後每天跑都會自己產出帶新欄位的
 * index.json，但保留這個腳本讓「不重跑爬蟲就能重建索引」這件事有可執行的紀錄。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readAllHotels } from '../lib/data/build-time'
import type { IndexEntry } from '../lib/types'
import { toIndexEntry } from './output/build'

const DATA_DIR = join(process.cwd(), 'data')
const INDEX_PATH = join(DATA_DIR, 'index.json')

const hotels = readAllHotels()
const byId = new Map(hotels.map((hotel) => [hotel.id, hotel]))

const committed = JSON.parse(readFileSync(INDEX_PATH, 'utf-8')) as readonly IndexEntry[]

const missing: string[] = []
const rebuilt: IndexEntry[] = []

for (const entry of committed) {
  const hotel = byId.get(entry.id)

  if (hotel === undefined) {
    missing.push(entry.id)
    continue
  }

  rebuilt.push(toIndexEntry(hotel))
}

// 資料漂移要在這裡就爆，而不是靜靜產出一份不完整的索引。
if (missing.length > 0) {
  console.error(
    `以下 ${missing.length} 筆在 data/city/ 底下找不到：${missing.slice(0, 10).join('、')}` +
      `${missing.length > 10 ? ' 等' : ''}。` +
      `data/index.json 與 data/city/ 不同步，請先跑 bun run pipeline。`,
  )
  process.exit(1)
}

const extra = hotels.length - committed.length

if (extra !== 0) {
  console.error(
    `data/city/ 有 ${hotels.length.toLocaleString('zh-TW')} 家，` +
      `data/index.json 有 ${committed.length.toLocaleString('zh-TW')} 筆，相差 ${extra}。` +
      `兩者不同步，請先跑 bun run pipeline。`,
  )
  process.exit(1)
}

await Bun.write(INDEX_PATH, `${JSON.stringify(rebuilt)}\n`)

console.log(`已重建 data/index.json，共 ${rebuilt.length.toLocaleString('zh-TW')} 筆，順序與原檔一致`)
```

- [ ] **Step 7: 跑重建腳本**

```bash
bun run scripts/regenerate-index.ts
```

Expected: `已重建 data/index.json，共 4,288 筆，順序與原檔一致`

- [ ] **Step 8: 確認 diff 是純粹的加欄位**

```bash
git diff --stat data/index.json
```

`data/index.json` 是單行 JSON，所以 `git diff` 會顯示成一整行的替換，這是預期的。改用實質檢查：

```bash
bun -e '
import { readFileSync } from "node:fs"
const now = JSON.parse(readFileSync("data/index.json", "utf-8"))
console.log("筆數:", now.length)
console.log("第一筆的欄位:", Object.keys(now[0]).sort().join(","))
console.log("thumbnail 非 null 的筆數:", now.filter((e) => e.thumbnail !== null).length)
console.log("totalRooms 非 null 的筆數:", now.filter((e) => e.totalRooms !== null).length)
console.log("gzip 前 raw bytes:", readFileSync("data/index.json").length)
'
gzip -c data/index.json | wc -c
```

Expected: 4,288 筆；欄位清單含 `thumbnail` 與 `totalRooms`；`thumbnail` 非 null 約 1,274 筆（與 `hasImage` 為真的家數一致）；raw 約 1,543,105 bytes；gzip 約 166,267 bytes。

若 gzip 數字與 166,267 相差超過 5%，停下來回報，不要自己調整。

- [ ] **Step 9: 確認 `hasImage` 與 `thumbnail` 一致**

```bash
bun -e '
import { readFileSync } from "node:fs"
const now = JSON.parse(readFileSync("data/index.json", "utf-8"))
const mismatched = now.filter((e) => e.hasImage !== (e.thumbnail !== null))
console.log("hasImage 與 thumbnail 不一致的筆數:", mismatched.length)
'
```

Expected: `0`。兩者都從 `hotel.images` 推導，不一致代表實作寫錯。

- [ ] **Step 10: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 385 pass / 0 fail（Task 1 之後的 381 加本任務 4）

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 11: Commit**

```bash
git add lib/types.ts scripts/output/build.ts scripts/output/build.test.ts scripts/regenerate-index.ts data/index.json
git commit -m "feat: 索引加入縮圖網址與房間數，並重建 data/index.json"
```

---

## Task 3: `card-view.ts` 純函式，兩邊卡片共用

**Files:**
- Create: `src/components/list/card-view.ts`
- Create: `src/components/list/card-view.test.ts`
- Modify: `src/components/HotelSummary.astro`

**Interfaces:**
- Consumes: Task 2 的 `IndexEntry.thumbnail` 與 `IndexEntry.totalRooms`、`lib/promo/tags.ts` 的 `hasRealPromo`
- Produces:
  ```ts
  export type CardSource = {
    id: string
    name: string
    city: string
    town: string
    kind: Kind
    priceLow: number | null
    totalRooms: number | null
    thumbnail: string | null
    promoTags: readonly PromoTag[]
    hasPromo: boolean
    fac: readonly string[]
  }
  export type CardView = {
    id: string
    name: string
    href: string
    thumbnail: string | null
    /** 沒有縮圖時顯示的替代圖示字元 */
    fallbackIcon: string
    /** 業別加地點加房間數合成的一行 */
    meta: string
    /** 優惠標示。沒有優惠時是 null */
    promoLabel: string | null
    /** 設施標籤，最多 MAX_FACILITY_TAGS 個 */
    facilityTags: readonly string[]
    /** 房價那一行 */
    priceLabel: string
    /** 到官網查證連結的無障礙名稱 */
    officialLinkLabel: string
  }
  export function toCardView(source: CardSource): CardView
  /** HotelDetail 轉成 CardSource 的轉接器 */
  export function hotelToCardSource(hotel: HotelDetail): CardSource
  ```

**背景。** 縣市頁已經有伺服器端渲染的卡片（`HotelSummary.astro`），島嶼又要在瀏覽器端蓋卡片。`.astro` 元件沒辦法在瀏覽器端呼叫，所以卡片的 HTML 結構必然有兩套。把「卡片要顯示什麼」抽成純函式，兩邊都用它，重複的就只剩 HTML 結構，顯示邏輯只有一份而且可以測。

`HotelSummary.astro` 目前沒有顯示設施標籤，但上游 spec §9.2 要求要有。本任務一併補上。

- [ ] **Step 1: 寫失敗的測試**

建立 `src/components/list/card-view.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { CardSource } from '@/src/components/list/card-view'
import { toCardView } from '@/src/components/list/card-view'

function buildSource(overrides: Partial<CardSource> = {}): CardSource {
  return {
    id: 'Hotel_A10007000H_000001',
    name: '長榮鳳凰酒店(礁溪)',
    city: '宜蘭縣',
    town: '礁溪鄉',
    kind: 'hotel',
    priceLow: 18260,
    totalRooms: 229,
    thumbnail: 'https://example.invalid/a.jpg',
    promoTags: [],
    hasPromo: false,
    fac: [],
    ...overrides,
  }
}

describe('toCardView', () => {
  it('should link to the hotel detail page', () => {
    const result = toCardView(buildSource())

    expect(result.href).toBe('/hotel/Hotel_A10007000H_000001')
  })

  it('should label a hotel as 旅館', () => {
    const result = toCardView(buildSource({ kind: 'hotel' }))

    expect(result.meta).toContain('旅館')
  })

  it('should label a bnb as 民宿', () => {
    const result = toCardView(buildSource({ kind: 'bnb' }))

    expect(result.meta).toContain('民宿')
  })

  it('should put the city and town in the meta line', () => {
    const result = toCardView(buildSource())

    expect(result.meta).toContain('宜蘭縣礁溪鄉')
  })

  it('should show the room count with a thousands separator', () => {
    const result = toCardView(buildSource({ totalRooms: 1229 }))

    expect(result.meta).toContain('1,229 間房')
  })

  it('should omit the room count when it is unknown', () => {
    const result = toCardView(buildSource({ totalRooms: null }))

    expect(result.meta).not.toContain('間房')
  })

  it('should show the price with a thousands separator', () => {
    const result = toCardView(buildSource({ priceLow: 18260 }))

    expect(result.priceLabel).toBe('18,260 元起')
  })

  it('should say the price is unpublished when it is null', () => {
    const result = toCardView(buildSource({ priceLow: null }))

    expect(result.priceLabel).toBe('房價未公告')
  })

  it('should treat a zero price as unpublished', () => {
    const result = toCardView(buildSource({ priceLow: 0 }))

    expect(result.priceLabel).toBe('房價未公告')
  })

  it('should keep the thumbnail when there is one', () => {
    const result = toCardView(buildSource({ thumbnail: 'https://example.invalid/a.jpg' }))

    expect(result.thumbnail).toBe('https://example.invalid/a.jpg')
  })

  it('should give a hotel fallback icon when there is no thumbnail', () => {
    const result = toCardView(buildSource({ thumbnail: null, kind: 'hotel' }))

    expect(result.thumbnail).toBeNull()
    expect(result.fallbackIcon).toBe('🏨')
  })

  it('should give a bnb fallback icon when there is no thumbnail', () => {
    const result = toCardView(buildSource({ thumbnail: null, kind: 'bnb' }))

    expect(result.fallbackIcon).toBe('🏠')
  })

  it('should join the promo tags when there are any', () => {
    const result = toCardView(buildSource({ promoTags: ['官網訂房限定', '贈餐'], hasPromo: true }))

    expect(result.promoLabel).toBe('官網訂房限定、贈餐')
  })

  it('should derive a generic promo label when there are no tags but a real promo', () => {
    const result = toCardView(buildSource({ promoTags: [], hasPromo: true }))

    expect(result.promoLabel).toBe('有加碼優惠')
  })

  it('should have no promo label when there is no promo', () => {
    const result = toCardView(buildSource({ promoTags: [], hasPromo: false }))

    expect(result.promoLabel).toBeNull()
  })

  it('should pass the facility tags through', () => {
    const result = toCardView(buildSource({ fac: ['餐廳', '游泳池'] }))

    expect(result.facilityTags).toEqual(['餐廳', '游泳池'])
  })

  it('should cap the facility tags so one card cannot dominate the list', () => {
    const result = toCardView(
      buildSource({
        fac: ['自行車友善旅宿', '餐廳', '無障礙客房', '接送服務', '寵物友善旅宿', '健身房'],
      }),
    )

    expect(result.facilityTags.length).toBe(4)
    expect(result.facilityTags).toEqual(['自行車友善旅宿', '餐廳', '無障礙客房', '接送服務'])
  })

  it('should name the hotel in the official link label so screen readers can tell links apart', () => {
    const result = toCardView(buildSource({ name: '長榮鳳凰酒店(礁溪)' }))

    expect(result.officialLinkLabel.startsWith('到官網查證')).toBe(true)
    expect(result.officialLinkLabel).toContain('長榮鳳凰酒店(礁溪)')
  })
})

describe('hotelToCardSource', () => {
  function buildHotel(overrides: Partial<HotelDetail> = {}): HotelDetail {
    return {
      id: 'Hotel_A10007000H_000001',
      name: '長榮鳳凰酒店(礁溪)',
      city: '宜蘭縣',
      town: '礁溪鄉',
      address: '宜蘭縣礁溪鄉健康路77號',
      addressFromOfficial: '健康路77號',
      tel: ['(03)9109988'],
      kind: 'hotel',
      stars: 0,
      lat: 24.8310015,
      lng: 121.7754478,
      priceLow: 18260,
      priceHigh: 40000,
      totalRooms: 229,
      facilities: ['無線網路'],
      images: ['https://example.invalid/a.jpg'],
      websiteUrl: null,
      reservationUrls: [],
      promoRaw: '',
      promoTags: [],
      isOffshore: false,
      parkingSpaces: 0,
      matched: true,
      matchLayer: 1,
      ...overrides,
    }
  }

  it('should take the first image as the thumbnail', () => {
    const result = hotelToCardSource(buildHotel({ images: ['https://example.invalid/first.jpg'] }))

    expect(result.thumbnail).toBe('https://example.invalid/first.jpg')
  })

  it('should give a null thumbnail when there are no images', () => {
    const result = hotelToCardSource(buildHotel({ images: [] }))

    expect(result.thumbnail).toBeNull()
  })

  it('should derive hasPromo from the promo raw text', () => {
    const result = hotelToCardSource(buildHotel({ promoRaw: '限官網訂房' }))

    expect(result.hasPromo).toBe(true)
  })

  it('should treat 無 as no real promo', () => {
    const result = hotelToCardSource(buildHotel({ promoRaw: '無' }))

    expect(result.hasPromo).toBe(false)
  })

  /**
   * 這條測試守著一個真實的漂移風險：HotelDetail.facilities 是完整的 44 種，
   * 直接傳進 CardSource 的話縣市頁的卡片會顯示「無線網路」這種不可篩選的
   * 設施，而島嶼的卡片顯示的是可篩選子集，同一家旅宿在兩個頁面看起來會
   * 不一樣。
   */
  it('should keep only the filterable facilities so both card renderings agree', () => {
    const result = hotelToCardSource(
      buildHotel({ facilities: ['無線網路', '餐廳', '游泳池', '會議室'] }),
    )

    expect(result.fac).toEqual(['餐廳', '游泳池'])
  })

  it('should order the facilities by the filterable constant, not by the hotel data', () => {
    const result = hotelToCardSource(buildHotel({ facilities: ['游泳池', '餐廳'] }))

    // FILTERABLE_FACILITIES 的順序是 自行車友善旅宿、餐廳、無障礙客房、接送服務、
    // 寵物友善旅宿、兒童遊樂設施、健身房、游泳池、溫泉設施，所以餐廳在游泳池之前。
    expect(result.fac).toEqual(['餐廳', '游泳池'])
  })
})
```

這個 `describe` 區塊需要多兩個 import，把測試檔頂端的 import 改成：

```ts
import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '@/lib/types'
import type { CardSource } from '@/src/components/list/card-view'
import { hotelToCardSource, toCardView } from '@/src/components/list/card-view'
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test src/components/list/card-view.test.ts`
Expected: FAIL，`Cannot find module '@/src/components/list/card-view'`

- [ ] **Step 3: 實作 `card-view.ts`**

建立 `src/components/list/card-view.ts`：

```ts
import { FILTERABLE_FACILITIES } from '@/lib/filters/facilities'
import { hasRealPromo } from '@/lib/promo/tags'
import type { HotelDetail, Kind, PromoTag } from '@/lib/types'

/**
 * 卡片顯示邏輯的單一來源。
 *
 * 縣市頁的卡片是伺服器端渲染的 .astro 元件，首頁與地圖的卡片是島嶼在瀏覽器端
 * 蓋的 DOM。.astro 元件沒辦法在瀏覽器端呼叫，所以卡片的 HTML 結構必然有兩套。
 * 把「要顯示什麼」收在這裡，重複的就只剩結構，顯示邏輯只有一份而且可以測。
 *
 * 輸入型別刻意窄，讓 IndexEntry 與 HotelDetail 都餵得進去。
 */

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

export type CardView = {
  id: string
  name: string
  href: string
  thumbnail: string | null
  /** 沒有縮圖時顯示的替代圖示字元 */
  fallbackIcon: string
  /** 業別加地點加房間數合成的一行 */
  meta: string
  /** 優惠標示。沒有優惠時是 null */
  promoLabel: string | null
  /** 設施標籤，最多 MAX_FACILITY_TAGS 個 */
  facilityTags: readonly string[]
  /** 房價那一行 */
  priceLabel: string
  /** 到官網查證連結的無障礙名稱 */
  officialLinkLabel: string
}

/**
 * 一張卡片最多顯示幾個設施標籤。設施最多 9 種，全放會讓設施多的旅宿在清單裡
 * 佔掉好幾行，視覺權重與資訊量不成比例。完整設施在詳細頁。
 */
const MAX_FACILITY_TAGS = 4

function kindLabel(kind: Kind): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

function fallbackIconFor(kind: Kind): string {
  return kind === 'hotel' ? '🏨' : '🏠'
}

function buildMeta(source: CardSource): string {
  const parts = [kindLabel(source.kind), `${source.city}${source.town}`]

  if (source.totalRooms !== null) {
    parts.push(`${source.totalRooms.toLocaleString('zh-TW')} 間房`)
  }

  return parts.join(' · ')
}

/**
 * 0 與 null 都當成未公告。理由與 lib/subsidy/rate.ts 相同：實測 4 家 priceLow
 * 是 null、另 4 家是 0，把 0 顯示成「0 元起」會讓使用者以為那是免費。
 */
function buildPriceLabel(priceLow: number | null): string {
  if (priceLow === null || priceLow <= 0) {
    return '房價未公告'
  }

  return `${priceLow.toLocaleString('zh-TW')} 元起`
}

/**
 * 「有加碼優惠」不是第 12 個 PromoTag，是從 hasPromo 與空標籤推導出來的。
 * PromoTag 是描述「解析器實際抽出了什麼優惠內容」的封閉聯集；加入一個語意為
 * 「解析器什麼都沒抽到」的成員，會讓這個型別同時描述內容與解析失敗。
 */
function buildPromoLabel(source: CardSource): string | null {
  if (source.promoTags.length > 0) {
    return source.promoTags.join('、')
  }

  if (source.hasPromo) {
    return '有加碼優惠'
  }

  return null
}

/**
 * 到官網查證連結的無障礙名稱。開頭必須逐字保留可見文字「到官網查證」，
 * 否則語音操控使用者說出可見文字時配不到這個連結（WCAG 2.5.3 label in name）。
 * 帶入旅宿名稱是為了讓輔助技術使用者能在同一頁大量相同連結裡分辨每一個指向
 * 哪一家（WCAG 2.4.4 link purpose）。
 */
function buildOfficialLinkLabel(name: string): string {
  return `到官網查證「${name}」是否參與活動`
}

export function toCardView(source: CardSource): CardView {
  return {
    id: source.id,
    name: source.name,
    href: `/hotel/${source.id}`,
    thumbnail: source.thumbnail,
    fallbackIcon: fallbackIconFor(source.kind),
    meta: buildMeta(source),
    promoLabel: buildPromoLabel(source),
    facilityTags: source.fac.slice(0, MAX_FACILITY_TAGS),
    priceLabel: buildPriceLabel(source.priceLow),
    officialLinkLabel: buildOfficialLinkLabel(source.name),
  }
}

/**
 * HotelDetail 轉成 CardSource。
 *
 * 縣市頁的伺服器端卡片拿到的是 HotelDetail，它有完整照片陣列與優惠原文，
 * 需要三處轉換：thumbnail 取第一張照片、hasPromo 用 hasRealPromo 判斷原文、
 * fac 篩成可篩選的設施子集。IndexEntry 不需要轉接，它的欄位已經就是
 * CardSource 的形狀。
 *
 * **fac 的篩法必須與 scripts/output/build.ts 的 toIndexEntry 逐字一致**，
 * 包含用 FILTERABLE_FACILITIES 的順序而不是 hotel.facilities 的順序。
 * HotelDetail.facilities 是完整的 44 種，直接傳進來的話縣市頁的卡片會顯示
 * 「無線網路」這種不可篩選的設施，而島嶼的卡片顯示的是可篩選子集，同一家
 * 旅宿在兩個頁面看起來會不一樣。
 */
export function hotelToCardSource(hotel: HotelDetail): CardSource {
  return {
    id: hotel.id,
    name: hotel.name,
    city: hotel.city,
    town: hotel.town,
    kind: hotel.kind,
    priceLow: hotel.priceLow,
    totalRooms: hotel.totalRooms,
    thumbnail: hotel.images[0] ?? null,
    promoTags: hotel.promoTags,
    hasPromo: hasRealPromo(hotel.promoRaw),
    fac: FILTERABLE_FACILITIES.filter((facility) => hotel.facilities.includes(facility)),
  }
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test src/components/list/card-view.test.ts`
Expected: 24 pass

- [ ] **Step 5: `HotelSummary.astro` 改用 `card-view.ts`**

整份 `src/components/HotelSummary.astro` 換成：

```astro
---
import CompactOfficialLink from '@/src/components/CompactOfficialLink.astro'
import { hotelToCardSource, toCardView } from '@/src/components/list/card-view'
import type { HotelDetail } from '@/lib/types'

/**
 * 旅宿摘要。有照片就用縮圖，沒有就用固定尺寸的替代圖示。
 *
 * 實測只有 29.7% 的旅宿有照片，所以不能讓縮圖位置在缺照片時消失：
 * 那會讓清單左緣參差，視覺上像壞掉。固定框加替代圖示是 spec §9.1 評估過
 * 三種版面後選定的做法。
 *
 * 顯示邏輯全部來自 card-view.ts，與島嶼在瀏覽器端蓋的卡片共用同一份。
 * 這裡只負責 HTML 結構。
 */
type Props = { hotel: HotelDetail }

const { hotel } = Astro.props
const card = toCardView(hotelToCardSource(hotel))
---

<article>
  {
    card.thumbnail !== null ? (
      <img src={card.thumbnail} alt={card.name} width={104} height={104} loading="lazy" />
    ) : (
      <div aria-hidden="true">
        <span>{card.fallbackIcon}</span>
        <span>{hotel.town}</span>
      </div>
    )
  }

  <div>
    {/* 這裡用 h2 是因為卡片預期直接位於頁面 h1 之下（例如 CityHotels 的
        縣市標題）。若之後把這個元件放進更深的區段（例如卡片牆裡再分類），
        要重新檢視這個階層假設，不能照抄 h2。 */}
    <h2>
      <a href={card.href}>{card.name}</a>
    </h2>
    <p>{card.meta}</p>
    {card.promoLabel !== null && <p>{card.promoLabel}</p>}
    {card.facilityTags.length > 0 && <p>{card.facilityTags.join('、')}</p>}
    <p>{card.priceLabel}</p>
    <CompactOfficialLink name={card.name} />
  </div>
</article>
```

注意 `hasRealPromo` 不再需要在這個檔案 import，它已經收進 `card-view.ts`。

- [ ] **Step 6: build 並確認縣市頁的卡片有設施標籤**

```bash
bun run build
python3 -c "
import re
html = open('dist/city/花蓮縣/index.html', encoding='utf-8').read()
first = html.split('<article>')[1].split('</article>')[0]
print(re.sub(r'\s+', ' ', first)[:600])
"
```

Expected: 印出的第一張卡片裡看得到設施標籤那一行（例如「餐廳、無障礙客房」之類）。若完全沒有設施文字，先確認那一家是否真的有可篩選設施，再排查。

- [ ] **Step 7: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 409 pass / 0 fail（Task 2 之後的 385 加本任務 24）

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 8: 確認詳細頁的 JS 沒有被污染**

```bash
bun run measure:build
```

Expected: 「可行性通過」，樣本旅宿頁仍是 1 個 chunk。`card-view.ts` 不該被拉進試算器島嶼。若 chunk 變大很多，停下來回報。

- [ ] **Step 9: Commit**

```bash
git add src/components/list/card-view.ts src/components/list/card-view.test.ts src/components/HotelSummary.astro
git commit -m "feat: 卡片顯示邏輯抽成共用純函式，並補上設施標籤"
```

---

## Task 4: `view-model.ts` 純函式

**Files:**
- Create: `src/components/explore/view-model.ts`
- Create: `src/components/explore/view-model.test.ts`

**Interfaces:**
- Consumes: `lib/filters/predicates.ts` 的 `applyFilters` 與 `FilterState`、`lib/filters/bbox.ts` 的 `splitByBounds` 與 `Bounds`
- Produces:
  ```ts
  export type ExploreView = {
    /** 符合篩選條件的全部旅宿，地圖的 pin 來源 */
    matched: readonly IndexEntry[]
    /** 地圖當前範圍內的旅宿，清單的主要來源 */
    inView: readonly IndexEntry[]
    /** 沒有座標的旅宿，清單底部固定區的來源 */
    withoutCoordinates: readonly IndexEntry[]
    /** 因為房價未公告而被房價區間排除的家數 */
    excludedForUnknownPrice: number
    /** 篩選前的總家數 */
    total: number
  }
  export function deriveExploreView(
    entries: readonly IndexEntry[],
    filters: FilterState,
    bounds: Bounds | null,
  ): ExploreView
  ```

**背景。** 這是島嶼裡唯一可以完全用 `bun test` 測到的推導邏輯。把它抽出來，`app.ts` 就只剩 boot、綁事件、呼叫 render 三件事。

**關鍵設計**（spec §6.1）：`matched` 給地圖，`inView` 給清單。地圖要放全部符合條件的 pin，縮到全台時群聚數字才對；清單只顯示地圖當前範圍內的。若地圖也只餵 `inView`，縮放時群聚數字會少算，而那個錯誤看起來像資料錯而不是程式錯。

- [ ] **Step 1: 寫失敗的測試**

建立 `src/components/explore/view-model.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { EMPTY_FILTERS } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'

function buildEntry(overrides: Partial<IndexEntry> = {}): IndexEntry {
  return {
    id: 'Hotel_A10007000H_000001',
    name: '長榮鳳凰酒店(礁溪)',
    city: '宜蘭縣',
    town: '礁溪鄉',
    kind: 'hotel',
    lat: 24.83,
    lng: 121.77,
    stars: 0,
    priceLow: 18260,
    priceHigh: 40000,
    hasPromo: false,
    isOffshore: false,
    hasParking: false,
    fac: [],
    promoTags: [],
    hasImage: true,
    totalRooms: 229,
    thumbnail: 'https://example.invalid/a.jpg',
    ...overrides,
  }
}

const TAIWAN_BOUNDS = { south: 21.5, west: 119.5, north: 25.5, east: 122.5 }

describe('deriveExploreView', () => {
  it('should report the unfiltered total', () => {
    const entries = [buildEntry({ id: 'a' }), buildEntry({ id: 'b' })]

    const result = deriveExploreView(entries, EMPTY_FILTERS, null)

    expect(result.total).toBe(2)
  })

  it('should feed every matched entry to the map, not only the ones in view', () => {
    const inside = buildEntry({ id: 'inside', lat: 24.83, lng: 121.77 })
    const outside = buildEntry({ id: 'outside', lat: 35, lng: 139 })

    const result = deriveExploreView([inside, outside], EMPTY_FILTERS, TAIWAN_BOUNDS)

    expect(result.matched.map((e) => e.id)).toEqual(['inside', 'outside'])
    expect(result.inView.map((e) => e.id)).toEqual(['inside'])
  })

  it('should separate entries with no coordinates from the in-view list', () => {
    const withCoords = buildEntry({ id: 'with', lat: 24.83, lng: 121.77 })
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null })

    const result = deriveExploreView([withCoords, noCoords], EMPTY_FILTERS, TAIWAN_BOUNDS)

    expect(result.inView.map((e) => e.id)).toEqual(['with'])
    expect(result.withoutCoordinates.map((e) => e.id)).toEqual(['without'])
  })

  it('should keep coordinate-less entries even when they fail no filter', () => {
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null, city: '新北市' })

    const result = deriveExploreView([noCoords], { ...EMPTY_FILTERS, cities: ['新北市'] }, TAIWAN_BOUNDS)

    expect(result.withoutCoordinates.map((e) => e.id)).toEqual(['without'])
  })

  it('should drop coordinate-less entries that fail a filter', () => {
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null, city: '新北市' })

    const result = deriveExploreView([noCoords], { ...EMPTY_FILTERS, cities: ['臺東縣'] }, TAIWAN_BOUNDS)

    expect(result.withoutCoordinates).toEqual([])
    expect(result.matched).toEqual([])
  })

  it('should apply the filters before splitting by bounds', () => {
    const hualien = buildEntry({ id: 'hualien', city: '花蓮縣', lat: 23.98, lng: 121.6 })
    const yilan = buildEntry({ id: 'yilan', city: '宜蘭縣', lat: 24.83, lng: 121.77 })

    const result = deriveExploreView(
      [hualien, yilan],
      { ...EMPTY_FILTERS, cities: ['花蓮縣'] },
      TAIWAN_BOUNDS,
    )

    expect(result.matched.map((e) => e.id)).toEqual(['hualien'])
    expect(result.inView.map((e) => e.id)).toEqual(['hualien'])
  })

  it('should surface how many entries the price range excluded for having no price', () => {
    const priced = buildEntry({ id: 'priced', priceLow: 3000 })
    const unpriced = buildEntry({ id: 'unpriced', priceLow: null })
    const zeroPriced = buildEntry({ id: 'zero', priceLow: 0 })

    const result = deriveExploreView(
      [priced, unpriced, zeroPriced],
      { ...EMPTY_FILTERS, priceMin: 1000 },
      null,
    )

    expect(result.excludedForUnknownPrice).toBe(2)
    expect(result.matched.map((e) => e.id)).toEqual(['priced'])
  })

  it('should report zero price exclusions when no price range is set', () => {
    const unpriced = buildEntry({ id: 'unpriced', priceLow: null })

    const result = deriveExploreView([unpriced], EMPTY_FILTERS, null)

    expect(result.excludedForUnknownPrice).toBe(0)
    expect(result.matched.map((e) => e.id)).toEqual(['unpriced'])
  })

  it('should put every matched entry in view when there are no bounds yet', () => {
    const far = buildEntry({ id: 'far', lat: 35, lng: 139 })

    const result = deriveExploreView([far], EMPTY_FILTERS, null)

    expect(result.inView.map((e) => e.id)).toEqual(['far'])
  })
})
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test src/components/explore/view-model.test.ts`
Expected: FAIL，`Cannot find module '@/src/components/explore/view-model'`

- [ ] **Step 3: 實作**

建立 `src/components/explore/view-model.ts`：

```ts
import type { Bounds } from '@/lib/filters/bbox'
import { splitByBounds } from '@/lib/filters/bbox'
import type { FilterState } from '@/lib/filters/predicates'
import { applyFilters } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'

/**
 * 把「全部資料加篩選條件加地圖範圍」推導成畫面要的四份清單與兩個數字。
 *
 * 這是島嶼裡唯一可以完全用 bun test 測到的推導邏輯，所以刻意抽出來。
 * app.ts 只剩 boot、綁事件、呼叫 render。
 */

export type ExploreView = {
  /** 符合篩選條件的全部旅宿，地圖的 pin 來源 */
  matched: readonly IndexEntry[]
  /** 地圖當前範圍內的旅宿，清單的主要來源 */
  inView: readonly IndexEntry[]
  /** 沒有座標的旅宿，清單底部固定區的來源 */
  withoutCoordinates: readonly IndexEntry[]
  /**
   * 因為房價未公告而被房價區間排除的家數。實測 8 家（4 家 null、4 家 0）。
   * UI 必須把這個數字顯示出來，使用者才有機會發現那是資料問題而不是真的
   * 沒有符合的旅宿。
   */
  excludedForUnknownPrice: number
  /** 篩選前的總家數 */
  total: number
}

/**
 * matched 給地圖、inView 給清單，兩者刻意不同。
 *
 * pin 要把全部符合條件的都加進群聚，縮到全台時群聚的數字才對；清單只顯示
 * 地圖當前範圍內的。若地圖也只餵 inView，縮放時群聚數字會少算，而那個錯誤
 * 看起來像資料錯而不是程式錯。
 *
 * bounds 為 null 時（島嶼剛開機、地圖還沒回報範圍）inView 是全部 matched。
 */
export function deriveExploreView(
  entries: readonly IndexEntry[],
  filters: FilterState,
  bounds: Bounds | null,
): ExploreView {
  const { matched, excludedForUnknownPrice } = applyFilters(entries, filters)
  const { inView, withoutCoordinates } = splitByBounds(matched, bounds)

  return {
    matched,
    inView,
    withoutCoordinates,
    excludedForUnknownPrice,
    total: entries.length,
  }
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test src/components/explore/view-model.test.ts`
Expected: 9 pass

- [ ] **Step 5: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 418 pass / 0 fail（Task 3 之後的 409 加本任務 9）

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 6: Commit**

```bash
git add src/components/explore/view-model.ts src/components/explore/view-model.test.ts
git commit -m "feat: 加入互動主介面的推導純函式"
```

---

## Task 5: 地圖上線並量 pin 渲染時間

**Files:**
- Modify: `package.json`（加 Leaflet 相關 4 個套件）
- Create: `src/components/map/tile-config.ts`
- Create: `src/components/map/leaflet-map.ts`
- Create: `src/components/explore/ExploreApp.astro`
- Create: `src/components/explore/app.ts`
- Modify: `src/pages/index.astro`

**Interfaces:**
- Consumes: Task 4 的 `deriveExploreView` 與 `ExploreView`、Task 1 的 `MapView`
- Produces:
  ```ts
  // src/components/map/tile-config.ts
  export const TILE_URL: string
  export const TILE_ATTRIBUTION: string
  export const MAX_TILE_ZOOM: number
  export const DEFAULT_VIEW: MapView

  // src/components/map/leaflet-map.ts
  export type MapHandle = {
    /** 用符合篩選條件的旅宿重畫 pin */
    setPins(entries: readonly IndexEntry[]): void
    /** 目前的地圖範圍，供 splitByBounds 使用 */
    getBounds(): Bounds
    /** 目前的中心點與縮放層級，供網址同步使用 */
    getView(): MapView
    /** 地圖停止移動後呼叫，已 debounce */
    onViewSettled(handler: () => void): void
    /** 點 pin 時呼叫，帶旅宿 id */
    onPinClick(handler: (id: string) => void): void
    /** 讓某個 id 的 pin 進入或離開強調狀態 */
    setHighlighted(id: string | null): void
  }
  export function createMap(container: HTMLElement, view: MapView): MapHandle

  // src/components/explore/app.ts
  export function start(root: HTMLElement): void
  ```

**背景。** 這是本計畫的整合骨幹，也是風險最高的一個任務。本任務結束時首頁應該看得到一張有 4,284 個 pin 的全台地圖，但還沒有清單與篩選（Task 6 與 Task 7 加）。

**上游 spec §3.1 要求的量測必須在本任務完成**，不能事後回填。

- [ ] **Step 1: 安裝 Leaflet 相關套件**

```bash
bun add leaflet leaflet.markercluster
bun add -d @types/leaflet @types/leaflet.markercluster
```

Expected: `leaflet@1.9.4`、`leaflet.markercluster@1.5.3`、`@types/leaflet@1.9.22`、`@types/leaflet.markercluster@1.5.6`

- [ ] **Step 2: 建立 `tile-config.ts`**

```ts
import type { MapView } from '@/lib/filters/map-view'

/**
 * 圖磚設定的單一來源。
 *
 * 上游 spec §6 要求集中在一個模組：OSM 有 Tile Usage Policy，流量成長後要能
 * 換到 MapTiler 或 Stadia 而不必動其他程式碼。
 */

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/**
 * OpenStreetMap 的 attribution。
 *
 * **這是法律標示，不可省。** 上游 spec §17 與 §6 都明確要求，OSM 的授權條款
 * 也要求標示來源。移除它不只是設計選擇，是授權違規。
 */
export const TILE_ATTRIBUTION =
  '地圖資料 &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> 貢獻者'

/** OSM 的圖磚實際只到 19 級，超過會回 404 */
export const MAX_TILE_ZOOM = 19

/** 預設視野：整個台灣本島加離島大致都看得到 */
export const DEFAULT_VIEW: MapView = {
  center: { lat: 23.7, lng: 120.9 },
  zoom: 7,
}
```

- [ ] **Step 3: 建立 `leaflet-map.ts`**

```ts
import L from 'leaflet'
import 'leaflet.markercluster'
import type { Bounds } from '@/lib/filters/bbox'
import type { MapView } from '@/lib/filters/map-view'
import type { IndexEntry } from '@/lib/types'
import { MAX_TILE_ZOOM, TILE_ATTRIBUTION, TILE_URL } from '@/src/components/map/tile-config'

/**
 * Leaflet 的封裝。這是唯一 import Leaflet 的檔案，其他模組只認識 MapHandle。
 *
 * pin 用 L.circleMarker 而不是 L.marker。實測（2026-08-28）：Leaflet 打包後的
 * JS 裡是裸的 marker-icon.png、marker-icon-2x.png、marker-shadow.png，靠執行期
 * 的 _detectIconPath() 嗅探 CSS 去猜路徑，那條路徑在打包工具下很脆弱。
 * circleMarker 完全不用圖檔，實測 4,284 個在真實 Chrome 裡 0 張破圖。
 */

export type MapHandle = {
  /** 用符合篩選條件的旅宿重畫 pin */
  setPins(entries: readonly IndexEntry[]): void
  /** 目前的地圖範圍，供 splitByBounds 使用 */
  getBounds(): Bounds
  /** 目前的中心點與縮放層級，供網址同步使用 */
  getView(): MapView
  /** 地圖停止移動後呼叫，已 debounce */
  onViewSettled(handler: () => void): void
  /** 點 pin 時呼叫，帶旅宿 id */
  onPinClick(handler: (id: string) => void): void
  /** 讓某個 id 的 pin 進入或離開強調狀態 */
  setHighlighted(id: string | null): void
}

const PIN_RADIUS = 6
const PIN_STYLE: L.CircleMarkerOptions = {
  radius: PIN_RADIUS,
  weight: 1,
  color: '#1d4ed8',
  fillColor: '#3b82f6',
  fillOpacity: 0.8,
}
const PIN_STYLE_HIGHLIGHTED: L.CircleMarkerOptions = {
  radius: PIN_RADIUS + 3,
  weight: 2,
  color: '#b91c1c',
  fillColor: '#ef4444',
  fillOpacity: 1,
}

/**
 * 地圖停止移動後才重算清單的延遲。上游 spec §6 要求 debounce，不是每一格都重算。
 * moveend 與 zoomend 本身已經是「停止後」的事件，但連續操作會連發，
 * 這個延遲把一串連發收斂成一次。
 */
const VIEW_SETTLED_DELAY_MS = 150

function toBounds(latLngBounds: L.LatLngBounds): Bounds {
  return {
    south: latLngBounds.getSouth(),
    west: latLngBounds.getWest(),
    north: latLngBounds.getNorth(),
    east: latLngBounds.getEast(),
  }
}

export function createMap(container: HTMLElement, view: MapView): MapHandle {
  const map = L.map(container, { maxZoom: MAX_TILE_ZOOM }).setView(
    [view.center.lat, view.center.lng],
    view.zoom,
  )

  L.tileLayer(TILE_URL, {
    attribution: TILE_ATTRIBUTION,
    maxZoom: MAX_TILE_ZOOM,
  }).addTo(map)

  const cluster = L.markerClusterGroup()
  map.addLayer(cluster)

  const pinsById = new Map<string, L.CircleMarker>()
  let highlightedId: string | null = null
  let pinClickHandler: ((id: string) => void) | null = null

  function setPins(entries: readonly IndexEntry[]): void {
    cluster.clearLayers()
    pinsById.clear()
    highlightedId = null

    const layers: L.CircleMarker[] = []

    for (const entry of entries) {
      if (entry.lat === null || entry.lng === null) {
        continue
      }

      const pin = L.circleMarker([entry.lat, entry.lng], PIN_STYLE)

      pin.on('click', () => {
        pinClickHandler?.(entry.id)
      })

      pinsById.set(entry.id, pin)
      layers.push(pin)
    }

    // 批次 API，不要在迴圈裡一個一個 addLayer。實測 4,284 個只花 32 到 36 毫秒。
    cluster.addLayers(layers)
  }

  return {
    setPins,

    getBounds(): Bounds {
      return toBounds(map.getBounds())
    },

    getView(): MapView {
      const center = map.getCenter()

      return { center: { lat: center.lat, lng: center.lng }, zoom: map.getZoom() }
    },

    onViewSettled(handler: () => void): void {
      let timer: ReturnType<typeof setTimeout> | null = null

      const schedule = (): void => {
        if (timer !== null) {
          clearTimeout(timer)
        }

        timer = setTimeout(handler, VIEW_SETTLED_DELAY_MS)
      }

      map.on('moveend', schedule)
      map.on('zoomend', schedule)
    },

    onPinClick(handler: (id: string) => void): void {
      pinClickHandler = handler
    },

    setHighlighted(id: string | null): void {
      if (highlightedId !== null) {
        pinsById.get(highlightedId)?.setStyle(PIN_STYLE)
      }

      highlightedId = id

      if (id !== null) {
        const pin = pinsById.get(id)

        if (pin !== undefined) {
          pin.setStyle(PIN_STYLE_HIGHLIGHTED)
          pin.bringToFront()
        }
      }
    },
  }
}
```

- [ ] **Step 4: 建立 `app.ts`（本任務只做地圖，清單與篩選留給後續任務）**

```ts
import { fetchIndex } from '@/lib/data/client'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'
import { createMap, type MapHandle } from '@/src/components/map/leaflet-map'
import { DEFAULT_VIEW } from '@/src/components/map/tile-config'

/**
 * 互動主介面的 orchestration。
 *
 * 這裡拿著可變狀態、做 boot、綁事件、呼叫 render。所有可測的推導邏輯都在
 * view-model.ts，所有 Leaflet 細節都在 leaflet-map.ts。
 *
 * 沒有前端框架，所以沒有自動重新渲染：改完狀態就直接呼叫 render()。
 */

type State = {
  entries: readonly IndexEntry[]
  filters: FilterState
  map: MapHandle | null
}

function findElement(root: HTMLElement, selector: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(selector)
}

function showError(root: HTMLElement, message: string, onRetry: () => void): void {
  const target = findElement(root, '[data-explore-status]')

  if (target === null) {
    return
  }

  const paragraph = document.createElement('p')
  paragraph.textContent = message

  const retry = document.createElement('button')
  retry.type = 'button'
  retry.textContent = '重試'
  retry.addEventListener('click', onRetry)

  target.replaceChildren(paragraph, retry)
}

export function start(root: HTMLElement): void {
  const state: State = { entries: [], filters: EMPTY_FILTERS, map: null }

  function render(): void {
    if (state.map === null) {
      return
    }

    const view = deriveExploreView(state.entries, state.filters, state.map.getBounds())

    state.map.setPins(view.matched)

    const status = findElement(root, '[data-explore-status]')

    if (status !== null) {
      status.textContent = `共 ${view.matched.length.toLocaleString('zh-TW')} 家符合條件`
    }
  }

  async function boot(): Promise<void> {
    const mapContainer = findElement(root, '[data-explore-map]')

    if (mapContainer === null) {
      return
    }

    if (state.map === null) {
      state.map = createMap(mapContainer, DEFAULT_VIEW)
      state.map.onViewSettled(render)
    }

    try {
      state.entries = await fetchIndex()
    } catch {
      // 抓取失敗顯示錯誤與重試，不是空白畫面（上游 spec §11）。
      // 刻意不把錯誤細節寫進畫面：對使用者沒有意義，而重試才是他要的動作。
      showError(root, '旅宿資料載入失敗，可能是網路問題。', () => {
        void boot()
      })

      return
    }

    render()
  }

  void boot()
}
```

- [ ] **Step 5: 建立 `ExploreApp.astro`**

```astro
---
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'

/**
 * 互動主介面的島嶼外殼。
 *
 * city 給了就代表這是縣市頁，島嶼開機時把它當初始篩選（Task 8 實作）。
 * 首頁不傳，篩選是空的，範圍是全台。
 *
 * slot 的內容是島嶼準備好之前的畫面，也是沒有 JavaScript 時的畫面。
 * 首頁放縣市連結清單，縣市頁放伺服器端渲染的卡片。島嶼準備好之後把整個
 * 清單容器換掉。
 */
type Props = { city?: string }

const { city } = Astro.props
---

<div data-explore-root data-city={city}>
  <div data-explore-map></div>
  <p data-explore-status>正在載入旅宿資料。</p>
  <div data-explore-list>
    <slot />
  </div>
</div>

<style>
  /* 地圖必須有明確高度，否則 Leaflet 會渲染成 0 像素高而完全看不見。
     這是本計畫唯一必要的視覺 CSS，配色與版面留給之後的整站視覺設計。 */
  [data-explore-map] {
    height: 60vh;
    min-height: 320px;
  }
</style>

<script>
  import { start } from '@/src/components/explore/app'

  const root = document.querySelector<HTMLElement>('[data-explore-root]')

  if (root !== null) {
    start(root)
  }
</script>
```

- [ ] **Step 6: 掛到首頁**

`src/pages/index.astro`。frontmatter 加一行 import：

```astro
import ExploreApp from '@/src/components/explore/ExploreApp.astro'
```

放在 `import BaseLayout ...` 之後。

template 部分，把現有的縣市清單那一段：

```astro
    <h2>依縣市瀏覽</h2>
    <ul>
      {
        cities.map(([city, count]) => (
          <li>
            <a href={`/city/${encodeURIComponent(city)}`}>
              {city}（{count.toLocaleString('zh-TW')} 家）
            </a>
          </li>
        ))
      }
    </ul>
```

改成把它包進島嶼的 slot（島嶼準備好之後會換掉這塊，沒有 JavaScript 時它就是首頁的內容）：

```astro
    <ExploreApp>
      <h2>依縣市瀏覽</h2>
      <ul>
        {
          cities.map(([city, count]) => (
            <li>
              <a href={`/city/${encodeURIComponent(city)}`}>
                {city}（{count.toLocaleString('zh-TW')} 家）
              </a>
            </li>
          ))
        }
      </ul>
    </ExploreApp>
```

其餘部分（`h1`、家數那行、活動階段提示、底部連結）完全不動。

- [ ] **Step 7: build 並確認地圖 chunk 產生**

```bash
bun run build
ls -l dist/_astro/
grep -o 'src="/_astro/[^"]*"' dist/index.html
echo "--- 詳細頁應該只有試算器 ---"
SAMPLE=$(ls dist/hotel | head -1)
grep -o 'src="/_astro/[^"]*"' "dist/hotel/$SAMPLE/index.html"
```

Expected: `dist/_astro/` 有兩個 `.js`（試算器與 ExploreApp）。首頁引用 ExploreApp 的那個。**詳細頁只引用試算器那個**，絕對不能出現 ExploreApp。

若詳細頁出現了 ExploreApp 的 chunk，停下來回報，不要自己調 chunk 設定。

- [ ] **Step 8: 量 pin 渲染時間**

這是上游 spec §3.1 要求的量測，本任務必須完成。

建立一個暫時的量測腳本（**不要 commit 它**，量完就刪）：

```bash
cat > /tmp/measure-pins.mjs <<'MJS'
import { chromium } from './node_modules/@playwright/test/index.mjs'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

const t0 = Date.now()
await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' })
await page.waitForFunction(
  () => document.querySelector('[data-explore-status]')?.textContent?.includes('符合條件') === true,
  { timeout: 30000 },
)
const readyMs = Date.now() - t0

const stats = await page.evaluate(() => {
  const el = document.querySelector('[data-explore-map]')
  return {
    clusterIcons: el.querySelectorAll('.marker-cluster').length,
    individualPins: el.querySelectorAll('path.leaflet-interactive').length,
    brokenImages: [...el.querySelectorAll('img')].filter((i) => i.naturalWidth === 0).length,
    attributionText: el.querySelector('.leaflet-control-attribution')?.textContent ?? '',
  }
})

console.log('從 goto 到清單就緒(ms):', readyMs)
console.log('地圖統計:', JSON.stringify(stats))
console.log('狀態文字:', await page.textContent('[data-explore-status]'))
console.log('錯誤:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 5)))

await browser.close()
MJS
ASTRO_PREVIEW_BACKGROUND=1 bun run preview > /tmp/preview.log 2>&1 &
sleep 4
node /tmp/measure-pins.mjs
kill %1 2>/dev/null || true
rm /tmp/measure-pins.mjs
```

Expected:
- 狀態文字顯示「共 4,288 家符合條件」
- `clusterIcons` 約 7 個（全台視野下的群聚數量）
- `individualPins` 是 0（全台視野下全部被群聚）
- `brokenImages` 是 0
- `attributionText` 包含 `OpenStreetMap`
- 沒有 JavaScript 錯誤

把 `readyMs` 與地圖統計數字寫進實作報告。參考基準：本計畫的探索階段實測 4,284 個 `circleMarker` 加進群聚只花 32 到 36 毫秒，所以 `readyMs` 的主要成本應該是下載 `index.json`（166 KB gzip）與 Leaflet chunk，不是 pin 本身。**若 `readyMs` 超過 5000，停下來回報**，那代表有預期外的瓶頸。

- [ ] **Step 9: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 418 pass / 0 fail（本任務沒有新增單元測試，島嶼的行為由 Task 11 的 e2e 測）

Run: `bun run typecheck`
Expected: exit 0，0 errors。`astro check` 會檢查 `<script>` 裡的 TypeScript，所以這一步真的會抓到島嶼的型別錯誤。

- [ ] **Step 10: Commit**

```bash
git add package.json bun.lock src/components/map/tile-config.ts src/components/map/leaflet-map.ts src/components/explore/app.ts src/components/explore/ExploreApp.astro src/pages/index.astro
git commit -m "feat: 首頁加入全台地圖島嶼，pin 用 circleMarker 群聚"
```

---

## Task 6: 清單與地圖範圍連動

**Files:**
- Create: `src/components/list/render-list.ts`
- Modify: `src/components/explore/app.ts`

**Interfaces:**
- Consumes: Task 3 的 `toCardView` 與 `CardSource`、Task 4 的 `ExploreView`、Task 5 的 `MapHandle`
- Produces:
  ```ts
  export type ListHandlers = {
    onCardHover(id: string | null): void
    onCardLeave(): void
  }
  export function renderList(container: HTMLElement, view: ExploreView, handlers: ListHandlers): void
  /** 把某個 id 的卡片捲進畫面並強調 */
  export function focusCard(container: HTMLElement, id: string): void
  ```

**背景。** 本任務讓清單顯示地圖當前範圍內的旅宿，並實作上游 spec §6 要求的雙向連動：滑過卡片強調對應的 pin，點 pin 捲到對應的卡片。

無座標的 4 家固定放在清單最底下一區，不受地圖範圍與地圖操作影響（上游 spec §6.1）。它們上不了地圖，若清單完全由地圖範圍決定就會從整個網站消失，而它們恰好是最可能被追問「為什麼查不到」的幾家。

- [ ] **Step 1: 建立 `render-list.ts`**

```ts
import { OFFICIAL_URL } from '@/src/components/official-url'
import type { CardSource, CardView } from '@/src/components/list/card-view'
import { toCardView } from '@/src/components/list/card-view'
import type { ExploreView } from '@/src/components/explore/view-model'

/**
 * 清單的 DOM 建構。
 *
 * 用 createElement 加 textContent 組畫面，不用 innerHTML：這些文字裡有旅宿
 * 名稱與使用者填進來的數字，innerHTML 會多開一條沒必要的注入路徑。
 *
 * 顯示邏輯全部來自 card-view.ts，與縣市頁的伺服器端卡片共用同一份。
 * 這裡只負責 HTML 結構。
 */

export type ListHandlers = {
  onCardHover(id: string | null): void
  onCardLeave(): void
}

/**
 * 一次渲染幾張卡片。清單只顯示地圖範圍內的旅宿，但縮到全台時那個數字會是
 * 四千多，一次蓋四千多張卡片會讓瀏覽器停住好幾秒。
 *
 * 超過上限時顯示「還有 N 家，放大地圖或加上篩選條件可以看到」，把「縮小範圍」
 * 這個動作交回使用者，而不是靜靜截斷。
 */
const MAX_RENDERED_CARDS = 60

const THUMBNAIL_SIZE = 104

function buildThumbnail(card: CardView): HTMLElement {
  if (card.thumbnail === null) {
    const placeholder = document.createElement('div')
    placeholder.setAttribute('aria-hidden', 'true')

    const icon = document.createElement('span')
    icon.textContent = card.fallbackIcon
    placeholder.append(icon)

    return placeholder
  }

  const image = document.createElement('img')
  image.src = card.thumbnail
  image.alt = card.name
  image.width = THUMBNAIL_SIZE
  image.height = THUMBNAIL_SIZE
  image.loading = 'lazy'

  // 照片是外連政府伺服器，載入失敗時換成替代圖示（上游 spec §11）。
  // 換掉整個節點而不是只改 src，這樣版面不會留一個破圖框。
  image.addEventListener('error', () => {
    const placeholder = document.createElement('div')
    placeholder.setAttribute('aria-hidden', 'true')

    const icon = document.createElement('span')
    icon.textContent = card.fallbackIcon
    placeholder.append(icon)

    image.replaceWith(placeholder)
  })

  return image
}

function buildCard(source: CardSource, handlers: ListHandlers): HTMLElement {
  const card = toCardView(source)

  const article = document.createElement('article')
  article.dataset.hotelId = card.id
  article.append(buildThumbnail(card))

  const body = document.createElement('div')

  const heading = document.createElement('h3')
  const link = document.createElement('a')
  link.href = card.href
  link.textContent = card.name
  heading.append(link)
  body.append(heading)

  const meta = document.createElement('p')
  meta.textContent = card.meta
  body.append(meta)

  if (card.promoLabel !== null) {
    const promo = document.createElement('p')
    promo.textContent = card.promoLabel
    body.append(promo)
  }

  if (card.facilityTags.length > 0) {
    const facilities = document.createElement('p')
    facilities.textContent = card.facilityTags.join('、')
    body.append(facilities)
  }

  const price = document.createElement('p')
  price.textContent = card.priceLabel
  body.append(price)

  const official = document.createElement('a')
  official.href = OFFICIAL_URL
  official.target = '_blank'
  official.rel = 'noopener noreferrer'
  official.setAttribute('aria-label', card.officialLinkLabel)
  official.textContent = '到官網查證'
  body.append(official)

  article.append(body)

  article.addEventListener('mouseenter', () => {
    handlers.onCardHover(card.id)
  })
  article.addEventListener('mouseleave', () => {
    handlers.onCardLeave()
  })

  return article
}

function buildCountLine(view: ExploreView): HTMLElement {
  const line = document.createElement('p')
  const shown = Math.min(view.inView.length, MAX_RENDERED_CARDS)

  const parts = [
    `地圖範圍內 ${view.inView.length.toLocaleString('zh-TW')} 家`,
    `共 ${view.matched.length.toLocaleString('zh-TW')} 家符合條件`,
  ]

  if (view.inView.length > shown) {
    parts.push(`目前顯示前 ${shown.toLocaleString('zh-TW')} 家，放大地圖或加上篩選條件可以看到其餘的`)
  }

  // 被房價區間排除的家數必須顯示出來，不得默默吃掉（上游 spec §7.2）。
  // 使用者看得到被排除的數量，才有機會發現那是資料問題而不是真的沒有符合的旅宿。
  if (view.excludedForUnknownPrice > 0) {
    parts.push(
      `另有 ${view.excludedForUnknownPrice.toLocaleString('zh-TW')} 家房價未公告，未列入房價區間`,
    )
  }

  line.textContent = `${parts.join('。')}。`

  return line
}

function buildEmptyState(): HTMLElement {
  const wrapper = document.createElement('div')

  const heading = document.createElement('p')
  heading.textContent = '這個範圍與條件下沒有符合的旅宿。'
  wrapper.append(heading)

  const hint = document.createElement('p')
  hint.textContent = '可以試著縮小地圖、放寬房價區間，或取消一些設施條件。'
  wrapper.append(hint)

  return wrapper
}

function buildWithoutCoordinatesSection(
  view: ExploreView,
  handlers: ListHandlers,
): HTMLElement | null {
  if (view.withoutCoordinates.length === 0) {
    return null
  }

  const section = document.createElement('section')

  const heading = document.createElement('h2')
  heading.textContent = `另有 ${view.withoutCoordinates.length.toLocaleString('zh-TW')} 家不在地圖上`
  section.append(heading)

  const reason = document.createElement('p')
  reason.textContent =
    '這幾家在觀光署的旅宿登記資料中查不到座標，所以不會出現在地圖上，但它們確實參與活動。'
  section.append(reason)

  for (const entry of view.withoutCoordinates) {
    section.append(buildCard(entry, handlers))
  }

  return section
}

export function renderList(
  container: HTMLElement,
  view: ExploreView,
  handlers: ListHandlers,
): void {
  const nodes: Node[] = [buildCountLine(view)]

  if (view.inView.length === 0 && view.withoutCoordinates.length === 0) {
    nodes.push(buildEmptyState())
  }

  for (const entry of view.inView.slice(0, MAX_RENDERED_CARDS)) {
    nodes.push(buildCard(entry, handlers))
  }

  const withoutCoordinates = buildWithoutCoordinatesSection(view, handlers)

  if (withoutCoordinates !== null) {
    nodes.push(withoutCoordinates)
  }

  container.replaceChildren(...nodes)
}

/**
 * 把某個 id 的卡片捲進畫面。點 pin 時呼叫。
 *
 * 那張卡片可能不在目前渲染的前 MAX_RENDERED_CARDS 張裡，那時什麼都不做而不是
 * 拋錯：使用者點的 pin 確實存在，只是清單沒渲染到它，而那個情況本身已經由
 * 「目前顯示前 N 家」那行文字說明了。
 */
export function focusCard(container: HTMLElement, id: string): void {
  const card = container.querySelector<HTMLElement>(`[data-hotel-id="${CSS.escape(id)}"]`)

  if (card === null) {
    return
  }

  card.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card.setAttribute('data-focused', 'true')

  window.setTimeout(() => {
    card.removeAttribute('data-focused')
  }, 2000)
}
```

- [ ] **Step 2: 修改 `app.ts` 接上清單**

整份 `src/components/explore/app.ts` 換成：

```ts
import { fetchIndex } from '@/lib/data/client'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'
import { focusCard, renderList } from '@/src/components/list/render-list'
import { createMap, type MapHandle } from '@/src/components/map/leaflet-map'
import { DEFAULT_VIEW } from '@/src/components/map/tile-config'

/**
 * 互動主介面的 orchestration。
 *
 * 這裡拿著可變狀態、做 boot、綁事件、呼叫 render。所有可測的推導邏輯都在
 * view-model.ts，所有 Leaflet 細節都在 leaflet-map.ts，所有卡片 DOM 都在
 * render-list.ts。
 *
 * 沒有前端框架，所以沒有自動重新渲染：改完狀態就直接呼叫 render()。
 */

type State = {
  entries: readonly IndexEntry[]
  filters: FilterState
  map: MapHandle | null
}

function findElement(root: HTMLElement, selector: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(selector)
}

function showError(root: HTMLElement, message: string, onRetry: () => void): void {
  const target = findElement(root, '[data-explore-status]')

  if (target === null) {
    return
  }

  const paragraph = document.createElement('p')
  paragraph.textContent = message

  const retry = document.createElement('button')
  retry.type = 'button'
  retry.textContent = '重試'
  retry.addEventListener('click', onRetry)

  target.replaceChildren(paragraph, retry)
}

export function start(root: HTMLElement): void {
  const state: State = { entries: [], filters: EMPTY_FILTERS, map: null }

  function render(): void {
    const map = state.map
    const listContainer = findElement(root, '[data-explore-list]')

    if (map === null || listContainer === null) {
      return
    }

    const view = deriveExploreView(state.entries, state.filters, map.getBounds())

    map.setPins(view.matched)

    renderList(listContainer, view, {
      onCardHover(id: string | null): void {
        map.setHighlighted(id)
      },
      onCardLeave(): void {
        map.setHighlighted(null)
      },
    })

    const status = findElement(root, '[data-explore-status]')

    if (status !== null) {
      status.textContent = ''
    }
  }

  async function boot(): Promise<void> {
    const mapContainer = findElement(root, '[data-explore-map]')

    if (mapContainer === null) {
      return
    }

    if (state.map === null) {
      const map = createMap(mapContainer, DEFAULT_VIEW)

      map.onViewSettled(render)

      map.onPinClick((id: string) => {
        const listContainer = findElement(root, '[data-explore-list]')

        if (listContainer !== null) {
          focusCard(listContainer, id)
        }
      })

      state.map = map
    }

    try {
      state.entries = await fetchIndex()
    } catch {
      // 抓取失敗顯示錯誤與重試，不是空白畫面（上游 spec §11）。
      // 刻意不把錯誤細節寫進畫面：對使用者沒有意義，而重試才是他要的動作。
      showError(root, '旅宿資料載入失敗，可能是網路問題。', () => {
        void boot()
      })

      return
    }

    render()
  }

  void boot()
}
```

注意 `render()` 現在把狀態列清空，因為家數資訊移進清單自己的第一行了。

- [ ] **Step 3: 加上被強調卡片的最小樣式**

`src/components/explore/ExploreApp.astro` 的 `<style>` 區塊，在地圖高度那條之後加：

```css
  /* 點 pin 時被捲到的卡片要看得出來是哪一張，否則使用者不知道畫面捲去哪了。
     用 outline 而不是 border，因為 outline 不佔版面空間，不會讓卡片跳動。 */
  [data-explore-list] [data-focused='true'] {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
```

- [ ] **Step 4: build 與 typecheck**

Run: `bun run build`
Expected: 成功

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 5: 在真實瀏覽器裡確認連動**

```bash
cat > /tmp/check-list.mjs <<'MJS'
import { chromium } from './node_modules/@playwright/test/index.mjs'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })

console.log('第一行文字:', await page.textContent('[data-explore-list] > p'))
console.log('渲染的卡片數:', await page.locator('[data-explore-list] article').count())
console.log('無座標區標題:', await page.locator('[data-explore-list] section h2').first().textContent().catch(() => '（無）'))
console.log('錯誤:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 5)))

await browser.close()
MJS
ASTRO_PREVIEW_BACKGROUND=1 bun run preview > /tmp/preview.log 2>&1 &
sleep 4
node /tmp/check-list.mjs
kill %1 2>/dev/null || true
rm /tmp/check-list.mjs
```

Expected:
- 第一行文字包含「地圖範圍內」與「共 4,288 家符合條件」
- 卡片數是 64（前 60 張加無座標的 4 張）
- 無座標區標題是「另有 4 家不在地圖上」
- 沒有 JavaScript 錯誤

把實際數字寫進實作報告。

- [ ] **Step 6: 跑全部測試**

Run: `bun test`
Expected: 418 pass / 0 fail

- [ ] **Step 7: Commit**

```bash
git add src/components/list/render-list.ts src/components/explore/app.ts src/components/explore/ExploreApp.astro
git commit -m "feat: 清單跟著地圖範圍變動，並與 pin 雙向連動"
```

---

## Task 7: 17 項篩選控件

**Files:**
- Create: `src/components/filters/render-filters.ts`
- Modify: `src/components/explore/app.ts`
- Modify: `src/components/explore/ExploreApp.astro`

**Interfaces:**
- Consumes: `lib/filters/predicates.ts` 的 `FilterState` 與 `EMPTY_FILTERS`、`lib/filters/facilities.ts` 的 `FILTERABLE_FACILITIES`、`lib/promo/tags.ts` 的 `PROMO_TAGS`、`lib/types.ts` 的 `Meta`
- Produces:
  ```ts
  export type FilterOptions = {
    /** 縣市清單與家數，來自 meta.cityCounts */
    cityCounts: Record<string, number>
    /** 鄉鎮清單，鍵為 `${city}|${town}`，來自 meta.townCounts */
    townCounts: Record<string, number>
    /** 縣市頁鎖住縣市篩選時傳入，首頁傳 null */
    lockedCity: string | null
  }
  export function renderFilters(
    container: HTMLElement,
    filters: FilterState,
    options: FilterOptions,
    onChange: (next: FilterState) => void,
  ): void
  ```

**背景。** 上游 spec §7 的表格列出 17 項篩選，全部來自 `index.json`，一次載入後在瀏覽器端記憶體篩選，範圍是全台。

**特別注意兩件會篩到 0 家的事**：
- 設施名稱一律使用 open data 的原始字串。「溫泉設施」不是「溫泉」，44 種字彙裡沒有「溫泉」這個值，寫錯會篩到 0 家。本任務直接用 `FILTERABLE_FACILITIES` 常數，不手寫字串。
- 鄉鎮的鍵是 `${city}|${town}`，不能用裸鄉鎮名。中山區、中正區、信義區、北區、西區、東區、南區這七個名稱橫跨多個縣市，裸名會把不同縣市的同名行政區混在一起。

**停車讀 `hasParking`，不讀設施字串**。實測 1,046 家只在 `facilities` 寫「停車場」、另有 562 家只有 `parkingSpaces > 0`，兩邊不重疊，只讀設施字串會漏掉那 562 家。`FilterState.requiresParking` 已經走 `hasParking`，本任務只要接上控件即可。

- [ ] **Step 1: 建立 `render-filters.ts`**

```ts
import { FILTERABLE_FACILITIES, type FilterableFacility } from '@/lib/filters/facilities'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import { PROMO_TAGS } from '@/lib/promo/tags'
import type { Kind, PromoTag } from '@/lib/types'

/**
 * 17 項篩選控件的渲染與讀取。上游 spec §7 的表格是這 17 項的來源。
 *
 * 設施名稱一律用 FILTERABLE_FACILITIES 常數，不手寫字串。特別注意
 * 「溫泉設施」不是「溫泉」，44 種字彙裡沒有「溫泉」這個值，寫錯會篩到 0 家。
 *
 * 鄉鎮的鍵是 `${city}|${town}`，不能用裸鄉鎮名：中山區、中正區、信義區、
 * 北區、西區、東區、南區這七個名稱橫跨多個縣市。
 */

export type FilterOptions = {
  /** 縣市清單與家數，來自 meta.cityCounts */
  cityCounts: Record<string, number>
  /** 鄉鎮清單，鍵為 `${city}|${town}`，來自 meta.townCounts */
  townCounts: Record<string, number>
  /** 縣市頁鎖住縣市篩選時傳入，首頁傳 null */
  lockedCity: string | null
}

const KIND_LABELS: ReadonlyArray<{ value: Kind; label: string }> = [
  { value: 'hotel', label: '旅館' },
  { value: 'bnb', label: '民宿' },
]

type FlagKey = 'requiresParking' | 'promoOnly' | 'offshoreOnly' | 'withImageOnly'

const FLAG_LABELS: ReadonlyArray<{ key: FlagKey; label: string }> = [
  { key: 'requiresParking', label: '有停車位' },
  { key: 'promoOnly', label: '有加碼優惠' },
  { key: 'offshoreOnly', label: '離島' },
  { key: 'withImageOnly', label: '只看有照片' },
]

function buildFieldset(legend: string): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset')
  const caption = document.createElement('legend')
  caption.textContent = legend
  fieldset.append(caption)

  return fieldset
}

function buildCheckbox(
  label: string,
  checked: boolean,
  onToggle: (next: boolean) => void,
): HTMLElement {
  const wrapper = document.createElement('label')

  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = checked
  input.addEventListener('change', () => {
    onToggle(input.checked)
  })

  wrapper.append(input, document.createTextNode(` ${label}`))

  return wrapper
}

function toggleInList<T>(list: readonly T[], value: T, include: boolean): T[] {
  if (include) {
    return list.includes(value) ? [...list] : [...list, value]
  }

  return list.filter((item) => item !== value)
}

/** 鄉鎮只列出目前已選縣市的。沒選縣市時不列，否則會是 300 多個選項的洪水。 */
function townsForCities(
  townCounts: Record<string, number>,
  cities: readonly string[],
): string[] {
  if (cities.length === 0) {
    return []
  }

  return Object.keys(townCounts)
    .filter((key) => {
      const city = key.split('|')[0]

      return city !== undefined && cities.includes(city)
    })
    .sort()
}

export function renderFilters(
  container: HTMLElement,
  filters: FilterState,
  options: FilterOptions,
  onChange: (next: FilterState) => void,
): void {
  const nodes: Node[] = []

  // 縣市。縣市頁鎖住時不渲染這一組，改顯示鎖住的說明與回首頁的連結。
  // 不鎖會出現標題寫花蓮縣而清單是台東縣的矛盾頁面（spec §9）。
  if (options.lockedCity === null) {
    const cityFieldset = buildFieldset('縣市')

    for (const [city, count] of Object.entries(options.cityCounts)) {
      cityFieldset.append(
        buildCheckbox(
          `${city}（${count.toLocaleString('zh-TW')} 家）`,
          filters.cities.includes(city),
          (next) => {
            const cities = toggleInList(filters.cities, city, next)
            // 縣市變了就把鄉鎮清空：留著別的縣市的鄉鎮會篩到 0 家，
            // 而使用者看不出原因。
            onChange({ ...filters, cities, towns: [] })
          },
        ),
      )
    }

    nodes.push(cityFieldset)
  } else {
    const locked = document.createElement('p')
    locked.textContent = `目前只看 ${options.lockedCity}。`
    nodes.push(locked)

    const allLink = document.createElement('a')
    allLink.href = '/'
    allLink.textContent = '看全台'
    nodes.push(allLink)
  }

  // 鄉鎮市區
  const towns = townsForCities(options.townCounts, filters.cities)

  if (towns.length > 0) {
    const townFieldset = buildFieldset('鄉鎮市區')

    for (const key of towns) {
      const town = key.split('|')[1] ?? key
      const count = options.townCounts[key] ?? 0

      townFieldset.append(
        buildCheckbox(
          `${town}（${count.toLocaleString('zh-TW')} 家）`,
          filters.towns.includes(key),
          (next) => {
            onChange({ ...filters, towns: toggleInList(filters.towns, key, next) })
          },
        ),
      )
    }

    nodes.push(townFieldset)
  }

  // 業別
  const kindFieldset = buildFieldset('類型')

  for (const { value, label } of KIND_LABELS) {
    kindFieldset.append(
      buildCheckbox(label, filters.kinds.includes(value), (next) => {
        onChange({ ...filters, kinds: toggleInList(filters.kinds, value, next) })
      }),
    )
  }

  nodes.push(kindFieldset)

  // 房價區間
  const priceFieldset = buildFieldset('每晚房價（元）')

  const priceMin = document.createElement('input')
  priceMin.type = 'number'
  priceMin.min = '1'
  priceMin.step = '1'
  priceMin.inputMode = 'numeric'
  priceMin.placeholder = '最低'
  priceMin.value = filters.priceMin === null ? '' : `${filters.priceMin}`
  priceMin.addEventListener('change', () => {
    const parsed = Number(priceMin.value)
    const next = priceMin.value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0 ? null : Math.floor(parsed)
    onChange({ ...filters, priceMin: next })
  })

  const priceMax = document.createElement('input')
  priceMax.type = 'number'
  priceMax.min = '1'
  priceMax.step = '1'
  priceMax.inputMode = 'numeric'
  priceMax.placeholder = '最高'
  priceMax.value = filters.priceMax === null ? '' : `${filters.priceMax}`
  priceMax.addEventListener('change', () => {
    const parsed = Number(priceMax.value)
    const next = priceMax.value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0 ? null : Math.floor(parsed)
    onChange({ ...filters, priceMax: next })
  })

  priceFieldset.append(priceMin, priceMax)
  nodes.push(priceFieldset)

  // 設施。名稱一律來自常數，不手寫字串。
  const facilityFieldset = buildFieldset('設施（全部具備）')

  for (const facility of FILTERABLE_FACILITIES) {
    facilityFieldset.append(
      buildCheckbox(facility, filters.facilities.includes(facility), (next) => {
        const facilities = toggleInList<FilterableFacility>(filters.facilities, facility, next)
        onChange({ ...filters, facilities })
      }),
    )
  }

  nodes.push(facilityFieldset)

  // 加碼優惠標籤
  const promoFieldset = buildFieldset('加碼優惠標籤（具備任一）')

  for (const tag of PROMO_TAGS) {
    promoFieldset.append(
      buildCheckbox(tag, filters.promoTags.includes(tag), (next) => {
        const promoTags = toggleInList<PromoTag>(filters.promoTags, tag, next)
        onChange({ ...filters, promoTags })
      }),
    )
  }

  const promoNote = document.createElement('p')
  promoNote.textContent = '標籤是自動整理的，僅供參考。完整優惠原文在旅宿詳細頁。'
  promoFieldset.append(promoNote)

  nodes.push(promoFieldset)

  // 常見條件。停車讀 hasParking，不讀設施字串。
  const flagFieldset = buildFieldset('常見條件')

  for (const { key, label } of FLAG_LABELS) {
    flagFieldset.append(
      buildCheckbox(label, filters[key], (next) => {
        onChange({ ...filters, [key]: next })
      }),
    )
  }

  nodes.push(flagFieldset)

  // 名稱搜尋
  const nameLabel = document.createElement('label')
  nameLabel.append(document.createTextNode('旅宿名稱 '))

  const nameInput = document.createElement('input')
  nameInput.type = 'search'
  nameInput.value = filters.nameQuery
  nameInput.placeholder = '輸入名稱的一部分'
  nameInput.addEventListener('input', () => {
    onChange({ ...filters, nameQuery: nameInput.value })
  })

  nameLabel.append(nameInput)
  nodes.push(nameLabel)

  // 清除全部
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.textContent = '清除全部條件'
  reset.addEventListener('click', () => {
    // 縣市頁的鎖定縣市不能被清掉，否則會出現標題與內容不符的頁面。
    const cities = options.lockedCity === null ? [] : [options.lockedCity]
    onChange({ ...EMPTY_FILTERS, cities })
  })

  nodes.push(reset)

  container.replaceChildren(...nodes)
}
```

- [ ] **Step 2: `ExploreApp.astro` 加篩選容器**

把 template 的 `<div data-explore-root ...>` 內容改成（加一個 `data-explore-filters` 容器，其餘不動）：

```astro
<div data-explore-root data-city={city}>
  <div data-explore-filters></div>
  <div data-explore-map></div>
  <p data-explore-status>正在載入旅宿資料。</p>
  <div data-explore-list>
    <slot />
  </div>
</div>
```

- [ ] **Step 3: `app.ts` 接上篩選**

`src/components/explore/app.ts` 需要四處改動。

第一，import 區塊加三行（`fetchMeta`、`renderFilters`、`Meta` 型別）：

```ts
import { fetchIndex, fetchMeta } from '@/lib/data/client'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import type { IndexEntry, Meta } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'
import { renderFilters } from '@/src/components/filters/render-filters'
import { focusCard, renderList } from '@/src/components/list/render-list'
import { createMap, type MapHandle } from '@/src/components/map/leaflet-map'
import { DEFAULT_VIEW } from '@/src/components/map/tile-config'
```

第二，`State` 型別加 `meta`：

```ts
type State = {
  entries: readonly IndexEntry[]
  meta: Meta | null
  filters: FilterState
  map: MapHandle | null
}
```

第三，`start` 裡的初始 state 加 `meta: null`：

```ts
  const state: State = { entries: [], meta: null, filters: EMPTY_FILTERS, map: null }
```

第四，`render()` 裡在 `renderList(...)` 之後加篩選渲染：

```ts
    const filtersContainer = findElement(root, '[data-explore-filters]')

    if (filtersContainer !== null && state.meta !== null) {
      renderFilters(
        filtersContainer,
        state.filters,
        {
          cityCounts: state.meta.cityCounts,
          townCounts: state.meta.townCounts,
          lockedCity: null,
        },
        (next: FilterState) => {
          state.filters = next
          render()
        },
      )
    }
```

`lockedCity` 先固定傳 `null`，Task 9 才接上縣市頁。

第五，`boot()` 的抓取改成平行抓兩個：

```ts
    try {
      const [entries, meta] = await Promise.all([fetchIndex(), fetchMeta()])
      state.entries = entries
      state.meta = meta
    } catch {
      // 抓取失敗顯示錯誤與重試，不是空白畫面（上游 spec §11）。
      // index.json 與 meta.json 平行抓取，任一失敗走同一條路徑：缺 meta 時
      // 篩選列不出鄉鎮與縣市，那個介面比錯誤訊息更難理解。
      showError(root, '旅宿資料載入失敗，可能是網路問題。', () => {
        void boot()
      })

      return
    }
```

- [ ] **Step 4: build 與 typecheck**

Run: `bun run build`
Expected: 成功

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 5: 在真實瀏覽器裡確認篩選會動**

```bash
cat > /tmp/check-filters.mjs <<'MJS'
import { chromium } from './node_modules/@playwright/test/index.mjs'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })

console.log('篩選前:', await page.textContent('[data-explore-list] > p'))

// 勾「溫泉設施」，確認名稱正確、不是篩到 0 家
await page.getByLabel('溫泉設施').check()
await page.waitForTimeout(400)
console.log('勾溫泉設施後:', await page.textContent('[data-explore-list] > p'))

// 勾「離島」
await page.getByLabel('離島').check()
await page.waitForTimeout(400)
console.log('再勾離島後:', await page.textContent('[data-explore-list] > p'))

// 清除
await page.getByRole('button', { name: '清除全部條件' }).click()
await page.waitForTimeout(400)
console.log('清除後:', await page.textContent('[data-explore-list] > p'))

// 房價區間，確認排除筆數有顯示
await page.locator('input[placeholder="最低"]').fill('1000')
await page.locator('input[placeholder="最低"]').blur()
await page.waitForTimeout(400)
console.log('設房價下限後:', await page.textContent('[data-explore-list] > p'))

console.log('錯誤:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 5)))
await browser.close()
MJS
ASTRO_PREVIEW_BACKGROUND=1 bun run preview > /tmp/preview.log 2>&1 &
sleep 4
node /tmp/check-filters.mjs
kill %1 2>/dev/null || true
rm /tmp/check-filters.mjs
```

Expected:
- 勾「溫泉設施」後家數變成 100 出頭（實測基準 116 家），**不是 0**。若是 0，設施字串寫錯了。
- 再勾「離島」後家數更少。
- 清除後回到 4,288 家。
- 設房價下限後那一行包含「另有 8 家房價未公告，未列入房價區間」。**若沒有這句，`excludedForUnknownPrice` 沒有被顯示出來，那是上游 spec §7.2 明確禁止的默默吃掉。**
- 沒有 JavaScript 錯誤

把實際數字寫進實作報告。

- [ ] **Step 6: 跑全部測試**

Run: `bun test`
Expected: 418 pass / 0 fail

- [ ] **Step 7: Commit**

```bash
git add src/components/filters/render-filters.ts src/components/explore/app.ts src/components/explore/ExploreApp.astro
git commit -m "feat: 加入 17 項篩選控件與房價未公告的排除筆數提示"
```

---

## Task 8: 網址同步

**Files:**
- Modify: `src/components/explore/app.ts`

**Interfaces:**
- Consumes: Task 1 的 `mapViewToSearchParams` 與 `searchParamsToMapView`、`lib/filters/url.ts` 的 `filtersToSearchParams` 與 `searchParamsToFilters`
- Produces: 島嶼開機時從網址還原狀態，狀態改變時寫回網址

**背景。** 上游 spec §5.2 要求篩選狀態與地圖視野同步到網址，可分享、可回訪。靜態匯出下這是純瀏覽器端行為，沒有 server。

**寫網址一律用 `history.replaceState`。** 用 `pushState` 的話拖一次地圖就在瀏覽紀錄塞幾百筆，使用者按上一頁會回不到來源頁面。

- [ ] **Step 1: `app.ts` 加入網址讀寫**

import 區塊加兩行：

```ts
import { mapViewToSearchParams, searchParamsToMapView } from '@/lib/filters/map-view'
import { filtersToSearchParams, searchParamsToFilters } from '@/lib/filters/url'
```

在 `showError` 函式之後、`start` 之前，加兩個輔助函式：

```ts
/**
 * 把篩選狀態與地圖視野合併寫回網址。
 *
 * 用 replaceState 不用 pushState：拖一次地圖會連發多次，pushState 會在瀏覽
 * 紀錄塞幾百筆，使用者按上一頁會回不到來源頁面。
 *
 * 兩組參數名稱不衝突：篩選用 city/town/kind/pmin/pmax/fac/parking/promo/
 * haspromo/offshore/photo/q，地圖視野用 lat/lng/z。
 */
function writeUrl(filters: FilterState, view: MapView): void {
  const params = filtersToSearchParams(filters)

  for (const [key, value] of mapViewToSearchParams(view)) {
    params.set(key, value)
  }

  const query = params.toString()
  const next = query === '' ? window.location.pathname : `${window.location.pathname}?${query}`

  window.history.replaceState(null, '', next)
}

function readUrl(): { filters: FilterState; view: MapView | null } {
  const params = new URLSearchParams(window.location.search)

  return { filters: searchParamsToFilters(params), view: searchParamsToMapView(params) }
}
```

`MapView` 型別也要 import：

```ts
import { mapViewToSearchParams, searchParamsToMapView, type MapView } from '@/lib/filters/map-view'
```

- [ ] **Step 2: `start` 開機時讀網址**

`start` 函式開頭，把初始 state 那一行改成先讀網址：

```ts
export function start(root: HTMLElement): void {
  const fromUrl = readUrl()
  const state: State = {
    entries: [],
    meta: null,
    filters: fromUrl.filters,
    map: null,
  }
```

- [ ] **Step 3: `boot` 用網址裡的視野初始化地圖**

`boot()` 裡建立地圖那一段，把 `DEFAULT_VIEW` 改成網址優先：

```ts
    if (state.map === null) {
      const map = createMap(mapContainer, fromUrl.view ?? DEFAULT_VIEW)
```

- [ ] **Step 4: `render` 結尾寫回網址**

`render()` 函式最後，在狀態列那一段之後加：

```ts
    writeUrl(state.filters, map.getView())
```

這樣篩選改變與地圖停止移動都會寫回網址，因為兩者都會走到 `render()`。

- [ ] **Step 5: build 與 typecheck**

Run: `bun run build`
Expected: 成功

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 6: 在真實瀏覽器裡確認往返**

```bash
cat > /tmp/check-url.mjs <<'MJS'
import { chromium } from './node_modules/@playwright/test/index.mjs'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

await page.goto('http://localhost:4321/', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })

await page.getByLabel('溫泉設施').check()
await page.waitForTimeout(500)
const afterFilter = page.url()
console.log('勾溫泉設施後的網址:', afterFilter)
const countBefore = await page.textContent('[data-explore-list] > p')
console.log('家數:', countBefore)

// 直接用那個網址重新載入，看狀態有沒有還原
await page.goto(afterFilter, { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })
const countAfter = await page.textContent('[data-explore-list] > p')
console.log('重新載入後家數:', countAfter)
console.log('溫泉設施是否還勾著:', await page.getByLabel('溫泉設施').isChecked())
console.log('家數是否一致:', countBefore === countAfter)

// 瀏覽紀錄不該被地圖操作塞爆
const historyLength = await page.evaluate(() => window.history.length)
console.log('history.length:', historyLength)

console.log('錯誤:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 5)))
await browser.close()
MJS
ASTRO_PREVIEW_BACKGROUND=1 bun run preview > /tmp/preview.log 2>&1 &
sleep 4
node /tmp/check-url.mjs
kill %1 2>/dev/null || true
rm /tmp/check-url.mjs
```

Expected:
- 網址包含 `fac=%E6%BA%AB%E6%B3%89%E8%A8%AD%E6%96%BD`（溫泉設施的百分比編碼）以及 `lat`、`lng`、`z`
- 重新載入後家數與重新載入前一致
- 溫泉設施仍然勾著
- `history.length` 是小數字（個位數），不是幾百

把實際數字寫進實作報告。

- [ ] **Step 7: 跑全部測試**

Run: `bun test`
Expected: 418 pass / 0 fail

- [ ] **Step 8: Commit**

```bash
git add src/components/explore/app.ts
git commit -m "feat: 篩選狀態與地圖視野同步到網址"
```

---

## Task 9: 縣市頁掛上島嶼並鎖住縣市篩選

**Files:**
- Modify: `src/pages/city/[city].astro`
- Modify: `src/components/CityHotels.astro`
- Modify: `src/components/explore/app.ts`

**Interfaces:**
- Consumes: Task 5 的 `ExploreApp`、Task 7 的 `FilterOptions.lockedCity`
- Produces: 縣市頁的島嶼預先套用該縣市，縣市篩選鎖住

**背景。** 縣市頁的縣市篩選鎖住：不渲染縣市篩選控件，`FilterState.cities` 固定是路徑那個縣市，另給「看全台」連結回首頁。理由見 spec §9：不鎖會出現標題寫花蓮縣而清單是台東縣的矛盾頁面。

**預選縣市用 data attribute 帶入**，不讓島嶼自己解析 `location.pathname`。解析路徑會讓島嶼依賴網址長相，之後路由一改就默默壞掉，而且寫測試要假造 `location`。

縣市頁的伺服器端卡片是**沒有 JavaScript 時的內容**，也是 SEO 的內容。島嶼準備好之後把整個清單容器換掉。

- [ ] **Step 1: `CityHotels.astro` 的卡片包進島嶼**

整份 `src/components/CityHotels.astro` 換成：

```astro
---
import ExploreApp from '@/src/components/explore/ExploreApp.astro'
import HotelSummary from '@/src/components/HotelSummary.astro'
import type { HotelDetail } from '@/lib/types'

/**
 * 縣市頁的內容。
 *
 * 卡片清單放進島嶼的 slot：它是沒有 JavaScript 時的內容，也是 SEO 的內容
 * （上游 spec §5 把縣市頁定位為 SEO 入口，空殼容器會讓那個定位不成立）。
 * 島嶼準備好之後把整個清單容器換掉。
 *
 * 零家的縣市（目前是雲林縣）不掛島嶼：沒有旅宿可以顯示在地圖上，掛一張空地圖
 * 只會讓使用者以為載入失敗。
 */
type Props = { city: string; hotels: readonly HotelDetail[] }

const { city, hotels } = Astro.props
const isEmpty = hotels.length === 0
---

{
  isEmpty ? (
    <main>
      <h1>{city}</h1>
      <p>{city}目前沒有旅宿參與這次的平日住宿及生日券獎助活動。</p>
      <p>
        這不是查詢錯誤。本站每天重新抓取交通部觀光署公告的參與名單，
        {city}在最近一次抓取時確實是 0 家。
      </p>
      <p>
        <a href="/">回到全台地圖</a>
      </p>
    </main>
  ) : (
    <main>
      <h1>
        {city}（{hotels.length.toLocaleString('zh-TW')} 家）
      </h1>
      <ExploreApp city={city}>
        <ul>
          {hotels.map((hotel) => (
            <li>
              <HotelSummary hotel={hotel} />
            </li>
          ))}
        </ul>
      </ExploreApp>
      <p>
        <a href="/">回到全台地圖</a>
      </p>
    </main>
  )
}
```

`src/pages/city/[city].astro` 完全不動：它已經把 `city` 與 `hotels` 傳給 `CityHotels`。

- [ ] **Step 2: `app.ts` 讀 data attribute 並鎖住縣市**

`start` 函式開頭，讀網址那一段之後加讀 `data-city`：

```ts
export function start(root: HTMLElement): void {
  const fromUrl = readUrl()

  /**
   * 縣市頁的預選縣市。用 data attribute 帶入而不是解析 location.pathname：
   * 解析路徑會讓島嶼依賴網址長相，之後路由一改就默默壞掉，而且寫測試要
   * 假造 location。
   */
  const lockedCity = root.dataset.city ?? null

  const state: State = {
    entries: [],
    meta: null,
    // 鎖定縣市覆蓋網址上的 city 參數。不覆蓋的話
    // /city/花蓮縣?city=臺東縣 會是標題寫花蓮縣而清單是台東縣的矛盾頁面。
    filters:
      lockedCity === null ? fromUrl.filters : { ...fromUrl.filters, cities: [lockedCity] },
    map: null,
  }
```

`render()` 裡的 `renderFilters` 呼叫，把 `lockedCity: null` 改成 `lockedCity`：

```ts
      renderFilters(
        filtersContainer,
        state.filters,
        {
          cityCounts: state.meta.cityCounts,
          townCounts: state.meta.townCounts,
          lockedCity,
        },
        (next: FilterState) => {
          state.filters = next
          render()
        },
      )
```

- [ ] **Step 3: build 並確認縣市頁**

```bash
bun run build
echo "--- 縣市頁有沒有掛島嶼 ---"
grep -c 'data-explore-root' dist/city/花蓮縣/index.html
echo "--- data-city 帶對了嗎 ---"
grep -o 'data-city="[^"]*"' dist/city/花蓮縣/index.html
echo "--- 伺服器端卡片還在嗎（SEO 內容）---"
grep -c '<article>' dist/city/花蓮縣/index.html
echo "--- 雲林縣（0 家）不該掛島嶼 ---"
grep -c 'data-explore-root' dist/city/雲林縣/index.html || echo 0
echo "--- 詳細頁仍只有試算器 ---"
SAMPLE=$(ls dist/hotel | head -1)
grep -o 'src="/_astro/[^"]*"' "dist/hotel/$SAMPLE/index.html"
```

Expected:
- 花蓮縣頁有 1 個 `data-explore-root`
- `data-city="花蓮縣"`
- 花蓮縣頁有 632 個 `<article>`（伺服器端卡片還在）
- 雲林縣頁是 0（零家不掛島嶼）
- 詳細頁只有試算器 chunk

- [ ] **Step 4: 在真實瀏覽器裡確認鎖定行為**

```bash
cat > /tmp/check-city.mjs <<'MJS'
import { chromium } from './node_modules/@playwright/test/index.mjs'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

await page.goto('http://localhost:4321/city/%E8%8A%B1%E8%93%AE%E7%B8%A3/', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })

console.log('家數行:', await page.textContent('[data-explore-list] > p'))
console.log('鎖定說明:', await page.locator('[data-explore-filters] p').first().textContent())
console.log('有沒有縣市 checkbox（應該沒有）:', await page.getByLabel(/花蓮縣（/).count())
console.log('有沒有「看全台」連結:', await page.getByRole('link', { name: '看全台' }).count())

// 矛盾網址：路徑是花蓮縣但參數寫臺東縣，鎖定應該勝出
await page.goto('http://localhost:4321/city/%E8%8A%B1%E8%93%AE%E7%B8%A3/?city=%E8%87%BA%E6%9D%B1%E7%B8%A3', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-explore-list] article', { timeout: 30000 })
console.log('矛盾網址下的家數行:', await page.textContent('[data-explore-list] > p'))

console.log('錯誤:', errors.length === 0 ? 'none' : JSON.stringify(errors.slice(0, 5)))
await browser.close()
MJS
ASTRO_PREVIEW_BACKGROUND=1 bun run preview > /tmp/preview.log 2>&1 &
sleep 4
node /tmp/check-city.mjs
kill %1 2>/dev/null || true
rm /tmp/check-city.mjs
```

Expected:
- 家數行顯示「共 632 家符合條件」（花蓮縣的家數，不是 4,288）
- 鎖定說明是「目前只看 花蓮縣。」
- 縣市 checkbox 數量是 0
- 「看全台」連結數量是 1
- 矛盾網址下家數仍是 632（鎖定勝出，不是臺東縣的 391）
- 沒有 JavaScript 錯誤

把實際數字寫進實作報告。

- [ ] **Step 5: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 418 pass / 0 fail

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 6: Commit**

```bash
git add src/components/CityHotels.astro src/components/explore/app.ts
git commit -m "feat: 縣市頁掛上島嶼並鎖住縣市篩選"
```

---

## Task 10: 量測腳本擴充第四條 JS 預算

**Files:**
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: Task 5 到 Task 9 產出的地圖 chunk
- Produces: `bun run measure:build` 會擋下地圖 chunk 誤掛到詳細頁、地圖 chunk 超出預算、`/about` 長出 JS 三種退化

**背景。** 現有腳本已經守住三條（`/about` 零 JS、詳細頁只能有試算器 chunk、詳細頁位元組上限）。本任務加第四條：首頁與縣市頁的地圖 chunk 有位元組上限。

**詳細頁那條斷言不得放寬。** 它的實作是「引用的 chunk 數剛好 1 個，且檔名前綴是 `SubsidyCalculator.astro`」。地圖島嶼若被誤掛到詳細頁，檔名前綴不符，這條就會擋下來，而那個錯誤要乘以 4,288 頁。

- [ ] **Step 1: 加入常數**

`scripts/measure-build-output.ts`，在既有的 `DETAIL_JS_CHUNK_PREFIX` 常數之後加：

```ts
/**
 * 首頁與縣市頁的 JS 預算。
 *
 * 這兩類頁面合理地載入地圖島嶼。實測（2026-08-28）Leaflet 加 markercluster
 * 打包後是 183,904 bytes，加上應用程式碼與試算器不會超過這個上限太多。
 * 上限設成實測值加餘裕，超過代表有人把大東西 import 進島嶼。
 *
 * 本常數必須在實作時依實際量測結果設定，不要照抄一個猜的數字。
 */
const EXPLORE_JS_BUDGET_BYTES = 320 * 1024

/**
 * 允許出現在首頁與縣市頁的 chunk 檔名前綴。
 * Astro 用元件檔名當 chunk 名稱，所以這是「這兩類頁面只能載入這兩個島嶼」。
 */
const EXPLORE_JS_CHUNK_PREFIXES: readonly string[] = ['ExploreApp.astro', 'SubsidyCalculator.astro']
```

- [ ] **Step 2: 加入檢查區塊**

在既有的 `/about` 零 JS 檢查之後（`console.log('/about 的 JS：0 個')` 那一行之後）加：

```ts
/**
 * 首頁與縣市頁的 JS 預算。這兩類頁面合理地載入地圖島嶼，所以不能用詳細頁
 * 那條「只能有試算器」的規則，但仍要有上限與白名單，否則島嶼會無聲長大。
 *
 * 取首頁與一個非空的縣市頁各一個樣本。縣市頁取檔名排序第一個有 index.html
 * 且掛了島嶼的，零家的縣市（雲林縣）刻意不掛島嶼，會被跳過。
 */
function measurePageJs(html: string, label: string): number {
  const inline = countInlineModuleScripts(html)

  if (inline > 0) {
    console.error(
      `${label} 有 ${inline} 個內嵌的 module script。內嵌的 JS 無法跨頁快取，` +
        `檢查 astro.config.mjs 的 vite.build.assetsInlineLimit 是否為 0。`,
    )
    process.exit(1)
  }

  const assets = listExternalJsAssets(html)
  const unexpected = assets.filter(
    (asset) => !EXPLORE_JS_CHUNK_PREFIXES.some((prefix) => asset.startsWith(prefix)),
  )

  if (unexpected.length > 0) {
    console.error(
      `${label} 引用了不該出現的 chunk：${unexpected.join('、')}。` +
        `這兩類頁面只允許前綴為 ${EXPLORE_JS_CHUNK_PREFIXES.join(' 或 ')} 的 chunk。`,
    )
    process.exit(1)
  }

  const bytes = assets.reduce(
    (sum, asset) => sum + statSync(join(out, '_astro', asset)).size,
    0,
  )

  console.log(
    `${label} 的 JS：${assets.length} 個 chunk，` +
      `共 ${(bytes / 1024).toFixed(1)}KB（上限 ${(EXPLORE_JS_BUDGET_BYTES / 1024).toFixed(0)}KB）`,
  )

  if (bytes > EXPLORE_JS_BUDGET_BYTES) {
    console.error(
      `${label} 的 JS 共 ${bytes.toLocaleString('zh-TW')} bytes，` +
        `超過上限 ${EXPLORE_JS_BUDGET_BYTES.toLocaleString('zh-TW')} bytes。`,
    )
    process.exit(1)
  }

  return bytes
}

const homeHtml = readFileSync(join(out, 'index.html'), 'utf-8')
measurePageJs(homeHtml, '首頁')

// 縣市頁取第一個掛了島嶼的樣本。零家的縣市刻意不掛島嶼，會被跳過。
const cityWithIsland = cityKeys
  .filter((city) => existsSync(join(out, 'city', city, 'index.html')))
  .find((city) =>
    readFileSync(join(out, 'city', city, 'index.html'), 'utf-8').includes('data-explore-root'),
  )

if (cityWithIsland === undefined) {
  console.error('沒有任何縣市頁掛上互動主介面，島嶼可能沒有被掛進 CityHotels')
  process.exit(1)
}

const cityHtml = readFileSync(join(out, 'city', cityWithIsland, 'index.html'), 'utf-8')
measurePageJs(cityHtml, `縣市頁（${cityWithIsland}）`)
```

- [ ] **Step 3: 跑量測腳本**

```bash
bun run build
bun run measure:build
```

Expected: 印出首頁與縣市頁的 chunk 數與 KB 數，以及既有的全部檢查，最後「可行性通過」，exit 0。

**把首頁的實際 KB 數寫進實作報告。** 若實際數字超過 320KB 或低於 150KB，回報實際值並說明，不要自己調整常數超過一次。

- [ ] **Step 4: 驗證斷言真的會擋**

把 `EXPLORE_JS_BUDGET_BYTES` 暫時改成 `1024`，重跑 `bun run measure:build`，確認它 exit 1 並印出超過上限的訊息。然後改回 `320 * 1024`。

一個沒被看過失敗的斷言不算斷言。

- [ ] **Step 5: 驗證白名單真的會擋**

把 `EXPLORE_JS_CHUNK_PREFIXES` 暫時改成 `['NoSuchComponent.astro']`，重跑，確認它 exit 1 並印出「引用了不該出現的 chunk」。然後改回原值。

- [ ] **Step 6: 確認詳細頁那條斷言仍然有效**

```bash
grep -n "DETAIL_JS_CHUNK_PREFIX\|sampleJsAssets.length !== 1" scripts/measure-build-output.ts
```

Expected: 兩者都還在，沒有被本任務改動或放寬。

- [ ] **Step 7: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 418 pass / 0 fail

Run: `bun run typecheck`
Expected: exit 0

- [ ] **Step 8: Commit**

```bash
git add scripts/measure-build-output.ts
git commit -m "test: 量測腳本加入首頁與縣市頁的地圖 chunk 預算"
```

---

## Task 11: 兩條 Playwright 冒煙測試

**Files:**
- Create: `tests/e2e/explore.e2e.ts`

**Interfaces:**
- Consumes: Task 5 到 Task 9 產出的完整島嶼
- Produces: `bun run test:e2e` 會跑 4 條測試（試算器 2 條加本任務 2 條）

**背景。** 上游 spec §14 第 7 項指定兩條冒煙測試：篩選後的網址能分享並還原；點 pin 能連動到卡片。Playwright 基礎設施已由試算器計畫建立（`playwright.config.ts`、`*.e2e.ts` 命名慣例、系統 Chrome、`ASTRO_PREVIEW_BACKGROUND` 環境變數）。

**檔名一定要用 `.e2e.ts`。** `bun test` 預設會抓 `*.spec.ts`，而 Playwright 的 test API 在 `bun test` 底下不存在，整批會失敗。

- [ ] **Step 1: 建立測試檔**

建立 `tests/e2e/explore.e2e.ts`：

```ts
import { expect, test } from '@playwright/test'

const COUNT_LINE = '[data-explore-list] > p'

/** 等到島嶼把清單蓋出來。伺服器端渲染的 fallback 沒有這個屬性。 */
async function waitForIsland(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })
}

test('篩選條件能透過網址分享並還原', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 溫泉設施是刻意挑的：open data 的原始字串是「溫泉設施」而不是「溫泉」，
  // 寫錯會篩到 0 家，所以這條測試同時守著那個字串。
  await page.getByLabel('溫泉設施').check()
  await expect(page.locator(COUNT_LINE)).not.toHaveText('')

  const sharedUrl = page.url()
  const countBeforeReload = await page.textContent(COUNT_LINE)

  expect(sharedUrl).toContain('fac=')

  await page.goto(sharedUrl)
  await waitForIsland(page)

  await expect(page.getByLabel('溫泉設施')).toBeChecked()
  await expect(page.locator(COUNT_LINE)).toHaveText(countBeforeReload ?? '')
})

test('點地圖上的 pin 會連動到對應的卡片', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 縮小到只剩少量 pin，否則全台視野下全部被群聚，點不到單獨的 pin。
  // 用名稱搜尋比用地圖操作穩定：它不依賴群聚在特定縮放層級的展開行為。
  await page.getByPlaceholder('輸入名稱的一部分').fill('長榮鳳凰')
  await page.waitForTimeout(500)

  const pins = page.locator('[data-explore-map] path.leaflet-interactive')
  await expect(pins.first()).toBeVisible({ timeout: 15_000 })

  await pins.first().click()

  await expect(page.locator('[data-explore-list] [data-focused="true"]')).toHaveCount(1, {
    timeout: 10_000,
  })
})
```

- [ ] **Step 2: 跑 e2e**

Run: `bun run test:e2e`
Expected: 4 passed（試算器 2 條加本任務 2 條）

若第二條測試找不到單獨的 pin，先確認名稱搜尋是否真的把家數縮到很少（用 Task 7 Step 5 的方式檢查），再回報。不要改成點群聚圖示：那測不到 pin 與卡片的連動。

- [ ] **Step 3: 確認 `bun test` 沒有把 e2e 檔抓進去**

Run: `bun test`
Expected: 418 pass / 0 fail，檔案數不包含 `tests/e2e/explore.e2e.ts`

若出現 `test is not a function` 之類的錯誤，代表檔名規則判斷錯誤，停下來回報。

- [ ] **Step 4: 跑 typecheck**

Run: `bun run typecheck`
Expected: exit 0。`tests` 在 tsconfig 的 `include` 裡，所以 e2e 檔也會被檢查。

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/explore.e2e.ts
git commit -m "test: 加入互動主介面的兩條冒煙測試"
```

---

## 驗收標準

| 項目 | 判準 | 怎麼驗 |
| --- | --- | --- |
| `lib/` 只動了預期的兩個檔案 | `git diff main --stat -- lib/` 只有 `lib/types.ts` 與新增的 `lib/filters/map-view.ts` 加測試 | 指令 |
| 篩選邏輯沒被重寫 | `src/` 底下沒有自己寫的篩選判斷式 | `grep -rn 'applyFilters\|splitByBounds' src/` 應該只出現在 `view-model.ts` |
| 金額邏輯沒被重寫 | `src/` 底下沒有 `calcSubsidy(` 或 `calcBirthdayOnly(` | `grep -rn 'calcSubsidy(\|calcBirthdayOnly(' src/` 應無輸出 |
| 沒有引入前端框架 | `package.json` 的 dependencies 只有 `@tailwindcss/vite`、`astro`、`fflate`、`leaflet`、`leaflet.markercluster` | 看檔案 |
| 測試全綠 | 418 pass / 0 fail | `bun test` |
| typecheck 乾淨 | exit 0、0 errors | `bun run typecheck` |
| 頁數沒變 | 真實路由頁數仍等於 `1 + 縣市數 + 旅宿數 + 2` | `bun run measure:build` |
| **詳細頁沒有地圖** | 抽樣詳細頁引用剛好 1 個 chunk，前綴 `SubsidyCalculator.astro` | `bun run measure:build` |
| `/about` 零 JS | 外部 chunk 0 個、內嵌 0 個 | `bun run measure:build` |
| 首頁與縣市頁的 JS 在預算內 | chunk 總位元組 ≤ 320KB，且只有白名單前綴 | `bun run measure:build` |
| 兩條新斷言真的會擋 | 故意改小預算與改壞白名單各看過一次失敗 | Task 10 Step 4 與 Step 5 |
| OSM attribution 存在 | 地圖上看得到 `OpenStreetMap` | Task 5 Step 8 |
| 設施字串正確 | 勾「溫泉設施」得到約 116 家，不是 0 | Task 7 Step 5 |
| 房價未公告的家數有顯示 | 設房價區間後那一行包含「另有 8 家房價未公告，未列入房價區間」 | Task 7 Step 5 |
| 無座標的 4 家沒消失 | 清單底部有「另有 4 家不在地圖上」 | Task 6 Step 5 |
| 網址能分享並還原 | 重新載入後家數與勾選狀態一致 | Task 8 Step 6、Task 11 |
| 瀏覽紀錄沒被塞爆 | `history.length` 是個位數 | Task 8 Step 6 |
| 縣市頁鎖定生效 | 矛盾網址下家數仍是該縣市的家數 | Task 9 Step 4 |
| 零家縣市不掛島嶼 | 雲林縣頁沒有 `data-explore-root` | Task 9 Step 3 |
| 縣市頁的 SEO 內容還在 | 花蓮縣頁有 632 個 `<article>` | Task 9 Step 3 |
| pin 渲染時間有量到 | 實作報告有 `readyMs` 與地圖統計數字 | Task 5 Step 8 |
| e2e 四條綠 | 4 passed | `bun run test:e2e` |
| e2e 沒污染 `bun test` | `bun test` 的檔案清單不含 `.e2e.ts` | Task 11 Step 3 |
| 沒有破折號 | `git diff main` 裡沒有「——」、「—」、「–」或半形「 - 」當句中停頓 | 看 diff |

---

## 不在本計畫範圍

以下每一項都是刻意排除，附上理由，這樣之後看到時不會誤以為是漏掉的。

- **視覺設計與 dark mode。** 使用者已決定與整站視覺設計一起做。本計畫只加地圖需要的最小結構 CSS（地圖高度、被強調卡片的 outline），不做配色、字體、兩欄版面。
- **換圖磚供應商。** `tile-config.ts` 讓之後換得動，但不現在換。
- **卡片展開優惠原文。** spec §7.3：`index.json` 沒有 `promoRaw`，加入的傳輸成本不划算。原文在詳細頁。
- **卡片顯示補助後估價。** spec §7.3：上游 spec §8.1 自己論證過不輸入日期時 98% 的旅宿會得到同一個常數。估算在試算器。
- **星等篩選。** 上游 spec §7.1 已評估並否決：4,288 家裡只有 100 家有星等。
- **把 e2e 加進 CI。** 本 repo 仍無 git remote，也沒有 push 或 PR 觸發的 workflow。
- **重跑爬蟲。** spec §10.3 確認 `index.json` 可從已 commit 的資料重建。
- **清單的虛擬滾動。** 目前用「最多渲染 60 張加提示」處理大量結果，那是一行 `slice`。虛擬滾動是一整套機制，等有人實際抱怨再說。
- **伺服器端卡片的破圖處理。** spec §7.5 明確接受這個殘留風險，僅限「JavaScript 關閉且照片剛好掛掉」的情境，不為它引入額外的 JS。
