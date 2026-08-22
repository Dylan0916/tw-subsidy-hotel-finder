# UI 路由與純函式層 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 補齊全部五類路由，並把互動介面需要的每一個純函式寫完測完，讓第二份計畫只剩元件。

**Architecture:** 這是 UI 的兩份計畫中的第一份。Task 1 把詳細頁補到 §9.3 的完整內容並重新量測輸出規模，因為基礎層那次量測用的是空殼頁。Task 2 補一個 spec 沒發現的金額缺口。Task 3 至 5 是互動介面需要但目前不存在的純函式。Task 6 至 8 補齊剩下三類路由。Task 9 在全部路由存在後才啟用頁數斷言。

**Tech Stack:** Bun、TypeScript（`strict` + `noUncheckedIndexedAccess`）、`bun test`、Next.js App Router（`output: 'export'`）、Tailwind CSS

**Spec:** [docs/superpowers/specs/2026-08-22-frontend-design.md](../specs/2026-08-22-frontend-design.md)

**前置決策紀錄:** [2026-08-22-frontend-foundation-decisions.md](../specs/2026-08-22-frontend-foundation-decisions.md)（25 條裁決，其中六條給 UI 計畫的重點在文件開頭）

---

## 為什麼再拆成兩份

Task 1 會把 4,288 個詳細頁從空殼補到含照片、44 種設施、地圖與試算器。基礎層量到的
86.9MB / 12.8 秒是**空殼頁**的數字，一頁約 24KB。內容變豐富後每頁重量會上升，而
`output: 'export'` 沒有動態路由的逃生門，退路是「詳細頁改成瀏覽器端從縣市檔渲染」，
那會改變路由、SEO 策略與資料載入方式。

上一份計畫用同樣的理由先拆一份，結果 Task 1 量出來可行、後面八個任務都不用重寫。
這次的風險更高，因為要量的是內容變重之後的規模。

先寫十幾個元件任務再發現要重寫，是可以避免的浪費。第二份計畫等 Task 1 的新數字。

---

## Global Constraints

以下對每一個任務都生效，不再逐任務重複。

- **TypeScript**：`strict: true`、`noUncheckedIndexedAccess: true`。`bun run typecheck` 必須 exit 0。
- **測試**：目前 **287 pass / 0 fail**。不得下降。
- **禁止 `any`**。不可信輸入用 `unknown`。
- **一律嚴格相等**（`===`、`!==`）。null 檢查寫 `x !== null && x !== undefined`，不寫 `x != null`。
- **數字轉換用 `Number(x)`**，不用 `parseInt` / `parseFloat`。
- **控制流與宣告相鄰必須空行**：`if`、`return`、`for`、`while`、`switch`、`try` 直接在 `const` / `let` / `var` 上方或下方時，中間必須空一行。MUST 級，雙向都算。
- **使用者可見的數字要有千分位**（例如 `4,288`、`2,000`）。先找專案既有的格式化函式再自己寫。
- **不可變**：所有轉換回傳新物件，不就地修改輸入。
- **大括號**：所有 `if` / `else` / `for` / `while` 一律加 `{}`，單行也要。
- **註解語言**：繁體中文（臺灣用語）或英文，不得簡體、不得粵語詞彙。
- **不寫變更歷程註解**。例外是「仍然成立且警告讀者不要做什麼」的約束，那是知識。
- **破折號**：commit message 與註解不得用「——」「—」「–」「 - 」當句中停頓。
- **測試標題描述行為**，不含歷史標記。AAA 三段以空行分隔。不得有重複測試。
- **函式 50 行內**、檔案 800 行內、巢狀不超過 4 層。
- **禁止讀取** `.env` 及其變體、`~/.ssh/`、任何 credentials / token / secrets 檔案。
- **allowed to commit**：本專案已授權自動 commit。每個任務結束都要 commit。
- **不得改動 `data/`，不得重跑 pipeline**（它會爬政府網站）。
- **不得取消註解** `.github/workflows/daily-pipeline.yml` 的 `schedule:` 區塊。

### 基礎層已提供的介面（本計畫的消費對象）

```ts
// lib/filters/predicates.ts
type FilterState = {
  cities: readonly string[]
  towns: readonly string[]        // 鍵為 `${city}|${town}`，不是裸鄉鎮名
  kinds: readonly Kind[]
  priceMin: number | null
  priceMax: number | null
  facilities: readonly FilterableFacility[]
  requiresParking: boolean
  promoTags: readonly PromoTag[]
  promoOnly: boolean
  offshoreOnly: boolean
  withImageOnly: boolean
  nameQuery: string
}
const EMPTY_FILTERS: FilterState
type FilterResult = { matched: IndexEntry[]; excludedForUnknownPrice: number }
function applyFilters(entries: readonly IndexEntry[], filters: FilterState): FilterResult

// lib/filters/facilities.ts
const FILTERABLE_FACILITIES  // 九個字面值的 tuple
type FilterableFacility = (typeof FILTERABLE_FACILITIES)[number]

// lib/subsidy/eligible-nights.ts
type Programme = 'weekday' | 'birthday'
function isEligibleNight(date: Date, programme: Programme): boolean
type WeekdayNights = { qualifyingNights: number; payableNights: 0|1|2; ineligibleNights: number; unusedQualifyingNights: number }
function countWeekdayNights(checkIn: Date, checkOut: Date): WeekdayNights
function hasBirthdayEligibleNight(checkIn: Date, checkOut: Date): boolean

// lib/subsidy/rate.ts
function parseNightlyRate(input: unknown): number | null

// lib/subsidy/calc.ts
type SubsidyInput = { nightlyRate: number; isOffshore: boolean; nights: 1|2; hasBirthdayVoucher: boolean }
type NightBreakdown = { night: 1|2; rate: number; weekdayDiscount: number; birthdayDiscount: number; discount: number; paid: number }
type SubsidyBreakdown = { nights: NightBreakdown[]; totalDiscount: number; totalPaid: number }
function calcSubsidy(input: SubsidyInput): SubsidyBreakdown   // 非正數 nightlyRate 會拋錯

// lib/data/build-time.ts（build 時用，走 node:fs）
function readMeta(): Meta
function readAllHotels(): HotelDetail[]
function readCityHotels(city: string): HotelDetail[]   // 其實是 readAllHotels().filter，不開縣市檔
function readIndex(): IndexEntry[]

// lib/data/client.ts（執行時用，走 fetch）
function fetchIndex(fetcher?: typeof fetch): Promise<IndexEntry[]>
function fetchMeta(fetcher?: typeof fetch): Promise<Meta>
function fetchCityHotels(city: string, fetcher?: typeof fetch): Promise<HotelDetail[]>  // 404 回 []
```

---

## Task 1: 詳細頁補到完整內容，並重新量測輸出規模

**Files:**
- Modify: `app/hotel/[id]/page.tsx`（目前是量測用的空殼，整頁重寫）
- Create: `app/hotel/[id]/HotelDetail.tsx`
- Create: `components/PromoRaw.tsx`
- Create: `components/OfficialLink.tsx`
- Create: `lib/data/hotel-index.ts`
- Create: `lib/data/hotel-index.test.ts`
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: `readAllHotels`、`readMeta`
- Produces: `lib/data/hotel-index.ts` 匯出 `buildHotelMap(hotels): Map<string, HotelDetail>` 與
  `getHotelById(id): HotelDetail | undefined`（模組層快取）。
  `components/PromoRaw.tsx` 匯出 `PromoRaw({ promoRaw }: { promoRaw: string })`。
  `components/OfficialLink.tsx` 匯出 `OfficialLink({ name }: { name: string })`。
  第二份計畫的卡片與 `/city/[city]` 都會用這兩個元件。

### ⚠️ 現在的詳細頁是量測用的空殼，不是起點

它把 `promoRaw` 直接丟進 `<pre>`，沒有 spec §12.2 要求的「自動整理，僅供參考」標示、
沒有 §17 要求的查證連結、沒有 §9.1 的替代圖示。**整頁重寫，不要延伸它。**

### 這個任務同時是風險探測

基礎層量到的 86.9MB / 12.8 秒是空殼頁的數字。補上照片、44 種設施與試算器容器之後
每頁會變重。量完再往上疊功能。

- [ ] **Step 1: 先寫 `hotel-index.ts` 的失敗測試**

現在的頁面對每一頁做一次 `readAllHotels().find(...)`，4,288 頁合計約 1,840 萬次比較。
內容變豐富後這一頁會做更多事，把查表換成 Map 是現在該做的。

建立 `lib/data/hotel-index.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '../types'
import { buildHotelMap } from './hotel-index'

function hotel(id: string): HotelDetail {
  return {
    id,
    name: `旅宿${id}`,
    city: '基隆市',
    town: '中山區',
    address: '基隆市中山區中山一路1號',
    addressFromOfficial: '基隆市中山區中山一路1號',
    tel: ['02-24282524'],
    kind: 'hotel',
    stars: 0,
    lat: 25.13,
    lng: 121.73,
    priceLow: 3000,
    priceHigh: 4000,
    totalRooms: 10,
    facilities: [],
    images: [],
    websiteUrl: null,
    reservationUrls: [],
    promoRaw: '',
    promoTags: [],
    isOffshore: false,
    parkingSpaces: 0,
    matched: true,
    matchLayer: 1,
  }
}

describe('buildHotelMap', () => {
  it('should key every hotel by its id', () => {
    const map = buildHotelMap([hotel('a'), hotel('b')])

    expect(map.size).toBe(2)
    expect(map.get('a')?.id).toBe('a')
  })

  it('should return undefined for an id that is not present', () => {
    const map = buildHotelMap([hotel('a')])

    expect(map.get('missing')).toBeUndefined()
  })

  it('should throw when two hotels share an id', () => {
    expect(() => buildHotelMap([hotel('a'), hotel('a')])).toThrow()
  })
})
```

第三個測試是刻意的：id 重複代表 pipeline 的去重壞了，靜靜覆蓋掉一家旅宿比拋錯難發現。

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/data/hotel-index.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作 `lib/data/hotel-index.ts`**

```ts
import { readAllHotels } from './build-time'
import type { HotelDetail } from '../types'

/**
 * 以 id 為鍵的查表。build 時 4,288 個詳細頁各查一次，線性搜尋會是
 * O(n²)（約 1,840 萬次比較）。
 */
export function buildHotelMap(hotels: readonly HotelDetail[]): Map<string, HotelDetail> {
  const map = new Map<string, HotelDetail>()

  for (const hotel of hotels) {
    if (map.has(hotel.id)) {
      throw new Error(`重複的旅宿 id：${hotel.id}`)
    }

    map.set(hotel.id, hotel)
  }

  return map
}

let cache: Map<string, HotelDetail> | null = null

/** 模組層快取是必要的而非最佳化：4,288 個頁面元件各呼叫一次 */
export function getHotelById(id: string): HotelDetail | undefined {
  if (cache === null) {
    cache = buildHotelMap(readAllHotels())
  }

  return cache.get(id)
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/data/hotel-index.test.ts`
Expected: PASS，3 個測試。

- [ ] **Step 5: 建立 `components/PromoRaw.tsx`**

spec §12.2 要求標籤標示為「自動整理，僅供參考」，原文永遠完整保留可展開。

```tsx
/**
 * 加碼優惠原文。標籤解析一定會有漏抓與誤判（實測 1,250 家有原文，其中 628 家
 * 抽不出任何標籤），所以原文必須完整顯示，標籤只是輔助掃視。
 */
export function PromoRaw({ promoRaw }: { promoRaw: string }) {
  if (promoRaw.trim() === '') {
    return null
  }

  return (
    <section>
      <h2>加碼優惠</h2>
      <p>以下為業者自行填寫的原文。標籤為自動整理，僅供參考，實際內容以旅宿公告為準。</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{promoRaw}</p>
    </section>
  )
}
```

用 `whiteSpace: 'pre-wrap'` 的 `<p>` 而不是 `<pre>`：原文含 emoji 與長行，`<pre>` 不換行
會把版面推寬。

- [ ] **Step 6: 建立 `components/OfficialLink.tsx`**

spec §17 要求每個詳細頁提供到官網查證的連結。§10.3 要求網站不對資格做保證。

```tsx
const OFFICIAL_URL = 'https://taiwantravel.tad.gov.tw/'

/**
 * 到官方查證的連結。本站不對任何一家旅宿的補助資格做保證：
 * 訂房資格規則只有二手來源（官方 Q&A 頁面實測回 HTTP 404），
 * 而規則寫錯的代價是使用者實際損失 2,000 元。
 */
export function OfficialLink({ name }: { name: string }) {
  return (
    <p>
      <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
        到交通部觀光署官網查證「{name}」是否參與活動
      </a>
    </p>
  )
}
```

- [ ] **Step 7: 建立 `app/hotel/[id]/HotelDetail.tsx`**

把內容拆出去，讓 `page.tsx` 只負責路由與靜態參數。此元件不含地圖與試算器容器，
那兩者在第二份計畫（它們是 client component）。

```tsx
import Image from 'next/image'
import { OfficialLink } from '@/components/OfficialLink'
import { PromoRaw } from '@/components/PromoRaw'
import type { HotelDetail as Hotel } from '@/lib/types'

function kindLabel(kind: Hotel['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

export function HotelDetail({ hotel }: { hotel: Hotel }) {
  return (
    <main>
      <h1>{hotel.name}</h1>
      <p>
        {kindLabel(hotel.kind)} · {hotel.city}
        {hotel.town}
        {hotel.isOffshore ? ' · 離島' : ''}
      </p>
      <p>{hotel.address}</p>

      {hotel.images.length > 0 ? (
        <section>
          <h2>照片</h2>
          {hotel.images.map((src) => (
            <Image key={src} src={src} alt={hotel.name} width={400} height={300} unoptimized />
          ))}
        </section>
      ) : null}

      <section>
        <h2>聯絡方式</h2>
        <ul>
          {hotel.tel.map((number) => (
            <li key={number}>
              <a href={`tel:${number.replace(/[^0-9+]/gu, '')}`}>{number}</a>
            </li>
          ))}
        </ul>
        {hotel.websiteUrl !== null ? (
          <p>
            <a href={hotel.websiteUrl} target="_blank" rel="noopener noreferrer">
              旅宿官網
            </a>
          </p>
        ) : null}
      </section>

      <section>
        <h2>房價</h2>
        {hotel.priceLow !== null && hotel.priceLow > 0 ? (
          <p>公告最低房價 {hotel.priceLow.toLocaleString('zh-TW')} 元起</p>
        ) : (
          <p>房價未公告</p>
        )}
        <p>以公告最低房價估算，實際房價依旅宿公告為準。</p>
      </section>

      {hotel.facilities.length > 0 ? (
        <section>
          <h2>設施</h2>
          <ul>
            {hotel.facilities.map((facility) => (
              <li key={facility}>{facility}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <PromoRaw promoRaw={hotel.promoRaw} />

      {hotel.lat === null || hotel.lng === null ? (
        <section>
          <h2>地圖</h2>
          <p>這家旅宿在觀光署的旅宿登記資料中查不到座標，因此不顯示地圖，也不會出現在地圖檢視裡。</p>
        </section>
      ) : null}

      <OfficialLink name={hotel.name} />
    </main>
  )
}
```

`Image` 加 `unoptimized`：`output: 'export'` 不能用 Next.js 的影像最佳化服務，
`next.config.ts` 已設 `images: { unoptimized: true }`，這裡加上是為了讓意圖在元件本身可見。

無座標的那 4 家在這裡明講原因，符合 spec §6.1 與 §11。

- [ ] **Step 8: 重寫 `app/hotel/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation'
import { HotelDetail } from './HotelDetail'
import { readAllHotels } from '@/lib/data/build-time'
import { getHotelById } from '@/lib/data/hotel-index'

export function generateStaticParams(): Array<{ id: string }> {
  return readAllHotels().map((hotel) => ({ id: hotel.id }))
}

export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const hotel = getHotelById(id)

  if (hotel === undefined) {
    notFound()
  }

  return <HotelDetail hotel={hotel} />
}
```

- [ ] **Step 9: 修 `measure-build-output.ts` 讓它印出每頁平均重量**

在現有輸出之外加一行。內容變豐富之後，「每頁多重」比「總共多大」更能看出趨勢。

在 `console.log` 的區塊加入：

```ts
const perPage = hotelHtml > 0 ? bytes / hotelHtml : 0
console.log(`每個旅宿頁平均：${(perPage / 1024).toFixed(1)}KB（含共用 chunk 攤提）`)
```

- [ ] **Step 10: build 並量測**

```bash
rm -rf .next out
time bun run build
bun run measure:build
```

Expected: build 成功；`可行性通過`；HTML 頁數等於 `meta.totalHotels`。

**把 build 時間、`out/` 大小、每頁平均重量記下來。** 這是第二份計畫的輸入。

**若 `out/` 超過 500MB 腳本會 exit 1。** 那代表要停下來找人，退路是架構改動。
不要為了通過而簡化頁面內容。

- [ ] **Step 11: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試從 287 增加到 290。

- [ ] **Step 12: Commit**

```bash
git add lib/data/hotel-index.ts lib/data/hotel-index.test.ts components/ app/hotel/ scripts/measure-build-output.ts
git commit -m "$(cat <<'MSG'
feat: 詳細頁補到完整內容，並重新量測輸出規模

原本的詳細頁是基礎層用來量測輸出規模的空殼，把 promoRaw 直接丟進 pre、沒有
「自動整理僅供參考」的標示、沒有到官網查證的連結。整頁重寫而非延伸。

這個任務同時是風險探測。基礎層量到的 86.9MB 與 12.8 秒是空殼頁的數字，每頁約
24KB。補上照片、設施與房價區塊後每頁會變重，而 output: 'export' 沒有動態路由的
逃生門，退路是把詳細頁改成瀏覽器端渲染，那是架構改動。所以先量再往上疊。

查表從 readAllHotels().find() 換成 Map。4,288 個頁面各做一次線性搜尋是
O(n²)，約 1,840 萬次比較。空殼頁下這不是瓶頸，內容變豐富後值得換掉。
buildHotelMap 對重複 id 拋錯，因為靜靜覆蓋掉一家旅宿比拋錯難發現。

無座標的那四家在詳細頁明講原因，而不是讓地圖區塊消失得沒有解釋。
MSG
)"
```

---

## Task 2: 補上「只有生日券」的金額情境

**Files:**
- Create: `lib/subsidy/stay.ts`
- Create: `lib/subsidy/stay.test.ts`
- Modify: `lib/subsidy/calc.ts`（新增 `calcBirthdayOnly`）
- Modify: `lib/subsidy/calc.test.ts`

**Interfaces:**
- Consumes: `calcSubsidy`、`countWeekdayNights`、`hasBirthdayEligibleNight`、`parseNightlyRate`
- Produces:
  ```ts
  // lib/subsidy/calc.ts
  export function calcBirthdayOnly(nightlyRate: number): SubsidyBreakdown

  // lib/subsidy/stay.ts
  export type StaySubsidy =
    | { available: false; reason: 'no-eligible-night' }
    | { available: true; basis: 'weekday' | 'birthday-only'; nights: WeekdayNights; breakdown: SubsidyBreakdown }
  export function calcStaySubsidy(input: StayInput): StaySubsidy
  ```
  第二份計畫的試算器與詳細頁只呼叫 `calcStaySubsidy`，不自己組 2×2。

### 這是 spec 沒發現的缺口，實測 22 個晚上受影響

兩個獎助的期間不同：平日住宿 9/1 至 11/30、生日券 9/10 至 12/31。逐日分類活動期間：

| 分類 | 晚數 |
| --- | --- |
| 兩者皆合格 | 53 |
| 只有平日住宿合格（9/1 至 9/9） | 7 |
| **只有生日券合格** | **22** |
| 都不合格 | 40 |

那 22 晚全部落在 12 月：12/1、12/2、12/3、12/6 至 12/10、12/13 至 12/17、
12/20 至 12/24、12/28 至 12/31。

`calcSubsidy` 的 `nights` 型別是 `1 | 2`，而 `buildWeekdayNights` 一定會為那幾晚算
平日折抵。所以「零個平日晚數、但有一張生日券」目前無法表達。實測 12/2 週三、
房價 3,000：

- 照 spec §8.2 短路（`payableNights === 0` 不呼叫 `calcSubsidy`）→ 顯示「沒有合格
  平日」，使用者損失他有資格領的 1,200。
- 硬傳 `nights: 1, hasBirthdayVoucher: true` → `totalDiscount` 得到 2,000，其中
  `weekdayDiscount: 800` 是 12 月領不到的錢。

**兩條路都錯，而正確答案是 1,200。**

- [ ] **Step 1: 先寫 `calcBirthdayOnly` 的失敗測試**

在 `lib/subsidy/calc.test.ts` 新增一個 describe：

```ts
describe('calcBirthdayOnly', () => {
  it('should discount the birthday cap when the rate exceeds it', () => {
    const result = calcBirthdayOnly(3000)

    expect(result.totalDiscount).toBe(1200)
    expect(result.totalPaid).toBe(1800)
  })

  it('should never discount more than the rate', () => {
    const result = calcBirthdayOnly(900)

    expect(result.totalDiscount).toBe(900)
    expect(result.totalPaid).toBe(0)
  })

  it('should report zero weekday discount, because the weekday programme has ended', () => {
    const result = calcBirthdayOnly(3000)

    expect(result.nights).toHaveLength(1)
    expect(result.nights[0]!.weekdayDiscount).toBe(0)
    expect(result.nights[0]!.birthdayDiscount).toBe(1200)
  })

  it('should throw on a non-positive rate', () => {
    expect(() => calcBirthdayOnly(0)).toThrow()
  })
})
```

第三個測試是這整個任務的重點：`weekdayDiscount` 必須是 0，那是 12 月領不到的錢。

檔案頂端的 import 加入 `calcBirthdayOnly`。

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/subsidy/calc.test.ts`
Expected: FAIL，`calcBirthdayOnly` 不存在。

- [ ] **Step 3: 實作 `calcBirthdayOnly`**

加到 `lib/subsidy/calc.ts`，放在 `calcSubsidy` 之後：

```ts
/**
 * 只有生日券可用的情境。實測活動期間有 22 個晚上屬於此類，全部落在 12 月，
 * 因為平日住宿 11/30 結束而生日券 12/31 才結束。
 *
 * 不能用 calcSubsidy 表達：它的 nights 型別是 1 | 2 且一定會算平日折抵，
 * 所以「零個平日晚數、但有一張生日券」在那個介面裡沒有寫法。硬傳 nights: 1
 * 會多算一筆 12 月領不到的平日折抵。
 */
export function calcBirthdayOnly(nightlyRate: number): SubsidyBreakdown {
  if (!Number.isFinite(nightlyRate) || nightlyRate <= 0) {
    throw new Error(`nightlyRate 必須是正數，收到 ${nightlyRate}`)
  }

  const birthdayDiscount = Math.min(nightlyRate, BIRTHDAY_CAP)

  const night: NightBreakdown = {
    night: 1,
    rate: nightlyRate,
    weekdayDiscount: 0,
    birthdayDiscount,
    discount: birthdayDiscount,
    paid: nightlyRate - birthdayDiscount,
  }

  return { nights: [night], totalDiscount: birthdayDiscount, totalPaid: night.paid }
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/subsidy/calc.test.ts`
Expected: PASS。

- [ ] **Step 5: 為 `calcStaySubsidy` 寫失敗測試**

建立 `lib/subsidy/stay.test.ts`。日期取自實測的 2026 年日曆：12/2 是週三（只有生日券）、
9/9 是週三（只有平日住宿）、9/16 是週三（兩者皆可）、12/5 是週六（都不可）。

```ts
import { describe, expect, it } from 'bun:test'
import { calcStaySubsidy } from './stay'

/** 以本地日曆日建立 Date，避免 UTC 位移讓星期判斷偏一天 */
function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('calcStaySubsidy', () => {
  it('should use the weekday basis when weekday nights are payable', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(true)
    expect(result.available && result.basis).toBe('weekday')
    expect(result.available && result.breakdown.totalDiscount).toBe(2000)
  })

  it('should add the birthday voucher on top of a weekday stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available && result.breakdown.totalDiscount).toBe(3200)
  })

  it('should use the birthday-only basis in December, when the weekday programme has ended', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available).toBe(true)
    expect(result.available && result.basis).toBe('birthday-only')
    expect(result.available && result.breakdown.totalDiscount).toBe(1200)
  })

  it('should not invent a weekday discount in the birthday-only case', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available && result.breakdown.nights[0]!.weekdayDiscount).toBe(0)
  })

  it('should report nothing available in December without a voucher', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(false)
  })

  it('should report nothing available for a weekend stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 5),
      checkOut: day(2026, 12, 6),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available).toBe(false)
  })

  it('should use the weekday basis on a day before the birthday programme opens', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 9),
      checkOut: day(2026, 9, 10),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available && result.basis).toBe('weekday')
    expect(result.available && result.breakdown.totalDiscount).toBe(800)
  })

  it('should apply the offshore caps', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: true,
      hasBirthdayVoucher: false,
    })

    expect(result.available && result.breakdown.totalDiscount).toBe(2500)
  })

  it('should surface the unused qualifying nights of a longer stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 13),
      checkOut: day(2026, 9, 17),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available && result.nights.qualifyingNights).toBe(4)
    expect(result.available && result.nights.payableNights).toBe(2)
    expect(result.available && result.nights.unusedQualifyingNights).toBe(2)
  })

  it('should reject a non-positive rate by reporting nothing available', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 0,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(false)
  })
})
```

「should report nothing available in December without a voucher」是這組測試裡最容易
被誤刪的一個：它斷言的是 12 月沒有生日券時什麼都領不到。少了它，`birthdayUsable`
若被寫成永遠為 true，其他測試都還會通過。

- [ ] **Step 6: 跑測試確認失敗**

Run: `bun test lib/subsidy/stay.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 7: 實作 `lib/subsidy/stay.ts`**

```ts
import { calcBirthdayOnly, calcSubsidy, type SubsidyBreakdown } from './calc'
import { countWeekdayNights, hasBirthdayEligibleNight, type WeekdayNights } from './eligible-nights'
import { parseNightlyRate } from './rate'

export type StayInput = {
  checkIn: Date
  checkOut: Date
  /** 使用者輸入或 IndexEntry.priceLow。非正數與 null 都會回報為無折抵可用。 */
  nightlyRate: unknown
  isOffshore: boolean
  hasBirthdayVoucher: boolean
}

export type StaySubsidy =
  | { available: false; reason: 'no-eligible-night' | 'invalid-rate' }
  | {
      available: true
      /**
       * weekday 代表這次住宿有可給付的平日晚數（生日券若可用會疊加在其上）。
       * birthday-only 代表平日住宿已結束或無合格平日，但生日券仍可用，
       * 實測活動期間有 22 個晚上屬於此類，全部在 12 月。
       */
      basis: 'weekday' | 'birthday-only'
      nights: WeekdayNights
      breakdown: SubsidyBreakdown
    }

/**
 * 住宿區間的折抵試算。這個函式存在的理由是「哪種折抵適用」有四種情況，
 * 而 calcSubsidy 只能表達其中兩種：
 *
 * | 有可給付平日 | 生日券可用 | 適用 |
 * | --- | --- | --- |
 * | 是 | 是 | calcSubsidy(nights, hasBirthdayVoucher: true) |
 * | 是 | 否 | calcSubsidy(nights, hasBirthdayVoucher: false) |
 * | 否 | 是 | calcBirthdayOnly（calcSubsidy 無法表達） |
 * | 否 | 否 | 無折抵 |
 *
 * 把這個 2×2 收在一個有測試的地方，呼叫端就不必各自組一次。
 */
export function calcStaySubsidy(input: StayInput): StaySubsidy {
  const rate = parseNightlyRate(input.nightlyRate)

  if (rate === null) {
    return { available: false, reason: 'invalid-rate' }
  }

  const nights = countWeekdayNights(input.checkIn, input.checkOut)
  const birthdayUsable =
    input.hasBirthdayVoucher && hasBirthdayEligibleNight(input.checkIn, input.checkOut)

  if (nights.payableNights === 0) {
    if (!birthdayUsable) {
      return { available: false, reason: 'no-eligible-night' }
    }

    return {
      available: true,
      basis: 'birthday-only',
      nights,
      breakdown: calcBirthdayOnly(rate),
    }
  }

  return {
    available: true,
    basis: 'weekday',
    nights,
    breakdown: calcSubsidy({
      nightlyRate: rate,
      isOffshore: input.isOffshore,
      nights: nights.payableNights,
      hasBirthdayVoucher: birthdayUsable,
    }),
  }
}
```

- [ ] **Step 8: 跑測試確認通過**

Run: `bun test lib/subsidy/`
Expected: PASS，全部。

**若「should use the weekday basis on a day before the birthday programme opens」失敗，
先確認 9/9 是週三且生日券 9/10 才開始，再看實作。** 那個測試斷言 800 而非 2,000，
因為 9/9 入住 9/10 退房只住一晚。

- [ ] **Step 9: 對真實日期抽驗那 22 個只有生日券的晚上**

```bash
bun -e '
import { calcStaySubsidy } from "./lib/subsidy/stay";
import { isEligibleNight } from "./lib/subsidy/eligible-nights";
let bdOnly = 0, ok = 0;
for (let d = new Date(2026, 8, 1); d < new Date(2027, 0, 1); d.setDate(d.getDate() + 1)) {
  const w = isEligibleNight(d, "weekday"), b = isEligibleNight(d, "birthday");
  if (w || !b) continue;
  bdOnly++;
  const co = new Date(d); co.setDate(co.getDate() + 1);
  const r = calcStaySubsidy({ checkIn: new Date(d), checkOut: co, nightlyRate: 3000, isOffshore: false, hasBirthdayVoucher: true });
  if (r.available && r.basis === "birthday-only" && r.breakdown.totalDiscount === 1200 && r.breakdown.nights[0].weekdayDiscount === 0) ok++;
  else console.error("  錯誤:", d.toDateString(), JSON.stringify(r));
}
console.log(`只有生日券的晚數 ${bdOnly}，其中 ${ok} 晚算出正確的 1,200 且平日折抵為 0`);
if (bdOnly !== ok) { process.exit(1); }
'
```

Expected: `只有生日券的晚數 22，其中 22 晚算出正確的 1,200 且平日折抵為 0`。

**若第一個數字不是 22，先回報再繼續。** 那代表 `isEligibleNight` 的期間或連假資料
與計畫寫的不一致，不是這個任務的實作問題。

- [ ] **Step 10: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試從 290 增加到 304。

- [ ] **Step 11: Commit**

```bash
git add lib/subsidy/stay.ts lib/subsidy/stay.test.ts lib/subsidy/calc.ts lib/subsidy/calc.test.ts
git commit -m "$(cat <<'MSG'
feat: 補上「只有生日券」的金額情境，spec 漏掉的 22 個晚上

兩個獎助的期間不同：平日住宿 9/1 至 11/30、生日券 9/10 至 12/31。逐日分類活動
期間得到 53 晚兩者皆合格、7 晚只有平日住宿、22 晚只有生日券、40 晚都不合格。
那 22 晚全部落在 12 月。

calcSubsidy 的 nights 型別是 1 | 2 而且一定會算平日折抵，所以「零個平日晚數、
但有一張生日券」在那個介面裡沒有寫法。實測 12/2 週三、房價 3,000 的兩條路都錯：
照 spec §8.2 短路會顯示「沒有合格平日」，使用者損失他有資格領的 1,200；硬傳
nights: 1 會算出 2,000，其中 800 是 12 月領不到的錢。正確答案是 1,200。

calcBirthdayOnly 補上第三種情況，並用測試釘住 weekdayDiscount 必須是 0。
calcStaySubsidy 把「哪種折抵適用」的 2×2 收在一個有測試的地方，呼叫端不必各自
組一次。它也吃 unknown 房價並在無效時回報而非拋錯，因為呼叫端是使用者輸入。

這個缺口 spec 沒有發現，是寫這份計畫時逐日分類活動期間才看到的。
MSG
)"
```

---

## Task 3: URL 與篩選狀態的雙向轉換

**Files:**
- Create: `lib/filters/url.ts`
- Create: `lib/filters/url.test.ts`

**Interfaces:**
- Consumes: `FilterState`、`EMPTY_FILTERS`、`FilterableFacility`、`PromoTag`、`Kind`
- Produces:
  ```ts
  export function filtersToSearchParams(filters: FilterState): URLSearchParams
  export function searchParamsToFilters(params: URLSearchParams): FilterState
  ```
  第二份計畫的篩選 UI 會用這兩個做 URL 同步。

### 為什麼這是獨立任務

spec §5.2 要求篩選狀態同步到 URL，§14 第 5 項要測「篩選 → URL → 重新載入能還原」。
`FilterState` 有 12 個欄位，其中 `towns` 的鍵含 `|` 需要編碼。這是純函式，
在任何元件消費它之前先寫完測完。

靜態匯出下這是純瀏覽器端行為，**不得使用 server 端的 `searchParams`**，
`output: 'export'` 沒有 server。

- [ ] **Step 1: 寫失敗測試**

建立 `lib/filters/url.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { EMPTY_FILTERS, type FilterState } from './predicates'
import { filtersToSearchParams, searchParamsToFilters } from './url'

function roundTrip(filters: FilterState): FilterState {
  return searchParamsToFilters(filtersToSearchParams(filters))
}

describe('filtersToSearchParams', () => {
  it('should produce no parameters for empty filters', () => {
    const params = filtersToSearchParams(EMPTY_FILTERS)

    expect([...params.keys()]).toEqual([])
  })

  it('should omit a field left at its default rather than writing an empty value', () => {
    const params = filtersToSearchParams({ ...EMPTY_FILTERS, offshoreOnly: true })

    expect([...params.keys()]).toEqual(['offshore'])
  })

  it('should join multiple values with a comma', () => {
    const params = filtersToSearchParams({ ...EMPTY_FILTERS, cities: ['基隆市', '花蓮縣'] })

    expect(params.get('city')).toBe('基隆市,花蓮縣')
  })
})

describe('searchParamsToFilters', () => {
  it('should return empty filters for empty parameters', () => {
    const result = searchParamsToFilters(new URLSearchParams())

    expect(result).toEqual(EMPTY_FILTERS)
  })

  it('should ignore an unknown parameter', () => {
    const result = searchParamsToFilters(new URLSearchParams('nonsense=1'))

    expect(result).toEqual(EMPTY_FILTERS)
  })

  it('should ignore a facility name that is not filterable', () => {
    // 溫泉 不在 44 種設施字彙裡，正確的值是 溫泉設施
    const result = searchParamsToFilters(new URLSearchParams('fac=溫泉,餐廳'))

    expect(result.facilities).toEqual(['餐廳'])
  })

  it('should ignore an unknown kind', () => {
    const result = searchParamsToFilters(new URLSearchParams('kind=hotel,castle'))

    expect(result.kinds).toEqual(['hotel'])
  })

  it('should ignore an unknown promo tag', () => {
    const result = searchParamsToFilters(new URLSearchParams('promo=贈餐,不存在的標籤'))

    expect(result.promoTags).toEqual(['贈餐'])
  })

  it('should ignore a non-numeric price', () => {
    const result = searchParamsToFilters(new URLSearchParams('pmin=abc'))

    expect(result.priceMin).toBeNull()
  })

  it('should ignore a non-positive price', () => {
    const result = searchParamsToFilters(new URLSearchParams('pmin=0&pmax=-5'))

    expect(result.priceMin).toBeNull()
    expect(result.priceMax).toBeNull()
  })
})

describe('round trip', () => {
  it('should preserve a town key containing a pipe', () => {
    const result = roundTrip({ ...EMPTY_FILTERS, towns: ['臺南市|東區', '臺中市|東區'] })

    expect(result.towns).toEqual(['臺南市|東區', '臺中市|東區'])
  })

  it('should preserve a name query containing a comma', () => {
    const result = roundTrip({ ...EMPTY_FILTERS, nameQuery: '海景,山景' })

    expect(result.nameQuery).toBe('海景,山景')
  })

  it('should preserve every field set at once', () => {
    const full: FilterState = {
      cities: ['臺南市'],
      towns: ['臺南市|東區'],
      kinds: ['bnb'],
      priceMin: 1500,
      priceMax: 6000,
      facilities: ['溫泉設施', '餐廳'],
      requiresParking: true,
      promoTags: ['贈餐', 'LINE訂房'],
      promoOnly: true,
      offshoreOnly: true,
      withImageOnly: true,
      nameQuery: '海景',
    }

    expect(roundTrip(full)).toEqual(full)
  })
})
```

「preserve a name query containing a comma」是關鍵測試：多值欄位用逗號分隔，
而 `nameQuery` 是自由文字也可能含逗號，兩者必須不互相干擾。

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/filters/url.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作 `lib/filters/url.ts`**

```ts
import { FILTERABLE_FACILITIES, type FilterableFacility } from './facilities'
import { EMPTY_FILTERS, type FilterState } from './predicates'
import type { Kind, PromoTag } from '../types'

/**
 * 篩選狀態與 URL query string 的雙向轉換。
 *
 * 靜態匯出沒有 server，所以這是純瀏覽器端行為，不能用 Next.js 的
 * server 端 searchParams。
 *
 * 未知或不合法的值一律忽略而非拋錯：query string 來自使用者可編輯的網址，
 * 一個手動改壞的參數不該讓整個頁面爛掉。
 */
const KINDS: readonly Kind[] = ['hotel', 'bnb']

const PROMO_TAGS: readonly PromoTag[] = [
  '官網訂房限定',
  '電話訂房限定',
  'LINE訂房',
  'OTA不適用',
  '第二晚加碼',
  '免費延退',
  '業者加碼補助',
  '贈餐',
  '會員點數',
  '贈禮',
  '體驗活動',
]

/** 多值欄位用逗號分隔。nameQuery 不走這裡，它是自由文字且可能含逗號。 */
function splitList(raw: string | null): string[] {
  if (raw === null || raw === '') {
    return []
  }

  return raw.split(',').filter((value) => value !== '')
}

function parsePositiveInt(raw: string | null): number | null {
  if (raw === null || raw === '') {
    return null
  }

  const value = Math.floor(Number(raw))

  if (!Number.isFinite(value) || value <= 0) {
    return null
  }

  return value
}

export function filtersToSearchParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams()

  if (filters.cities.length > 0) {
    params.set('city', filters.cities.join(','))
  }

  if (filters.towns.length > 0) {
    params.set('town', filters.towns.join(','))
  }

  if (filters.kinds.length > 0) {
    params.set('kind', filters.kinds.join(','))
  }

  if (filters.priceMin !== null) {
    params.set('pmin', `${filters.priceMin}`)
  }

  if (filters.priceMax !== null) {
    params.set('pmax', `${filters.priceMax}`)
  }

  if (filters.facilities.length > 0) {
    params.set('fac', filters.facilities.join(','))
  }

  if (filters.requiresParking) {
    params.set('parking', '1')
  }

  if (filters.promoTags.length > 0) {
    params.set('promo', filters.promoTags.join(','))
  }

  if (filters.promoOnly) {
    params.set('haspromo', '1')
  }

  if (filters.offshoreOnly) {
    params.set('offshore', '1')
  }

  if (filters.withImageOnly) {
    params.set('photo', '1')
  }

  if (filters.nameQuery.trim() !== '') {
    params.set('q', filters.nameQuery)
  }

  return params
}

export function searchParamsToFilters(params: URLSearchParams): FilterState {
  const facilities = splitList(params.get('fac')).filter((value): value is FilterableFacility =>
    (FILTERABLE_FACILITIES as readonly string[]).includes(value),
  )

  const kinds = splitList(params.get('kind')).filter((value): value is Kind =>
    (KINDS as readonly string[]).includes(value),
  )

  const promoTags = splitList(params.get('promo')).filter((value): value is PromoTag =>
    (PROMO_TAGS as readonly string[]).includes(value),
  )

  return {
    ...EMPTY_FILTERS,
    cities: splitList(params.get('city')),
    towns: splitList(params.get('town')),
    kinds,
    priceMin: parsePositiveInt(params.get('pmin')),
    priceMax: parsePositiveInt(params.get('pmax')),
    facilities,
    requiresParking: params.get('parking') === '1',
    promoTags,
    promoOnly: params.get('haspromo') === '1',
    offshoreOnly: params.get('offshore') === '1',
    withImageOnly: params.get('photo') === '1',
    nameQuery: params.get('q') ?? '',
  }
}
```

`towns` 的鍵含 `|`，`URLSearchParams` 會自動處理編碼與解碼，不需要手動 encode。
測試裡的 round trip 會證明這件事。

`PROMO_TAGS` 在這裡重列一次，是因為 `PromoTag` 是型別而非執行期的值，而驗證
query string 需要執行期的清單。**若 `lib/types.ts` 的 `PromoTag` 新增成員，這裡
必須同步。** 加一個測試把兩者釘在一起會更好，但那需要一份執行期的權威清單，
屬於 `lib/promo/` 的職責，本任務不擴張範圍。

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/filters/url.test.ts`
Expected: PASS，14 個測試。

- [ ] **Step 5: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試從 304 增加到 318。

- [ ] **Step 6: Commit**

```bash
git add lib/filters/url.ts lib/filters/url.test.ts
git commit -m "$(cat <<'MSG'
feat: 篩選狀態與 URL 的雙向轉換

spec §5.2 要求篩選狀態同步到 URL，§14 第 5 項要測「篩選到 URL 再重新載入能還原」。
FilterState 有 12 個欄位，先把純函式寫完測完，元件才有東西可用。

未知或不合法的值一律忽略而非拋錯。query string 來自使用者可編輯的網址，一個手動
改壞的參數不該讓整個頁面爛掉。所以設施名稱不在九種可篩選字彙裡就丟掉、業別不是
hotel 或 bnb 就丟掉、房價不是正整數就當沒設。

多值欄位用逗號分隔，但 nameQuery 走自己的參數，因為它是自由文字也可能含逗號。
round trip 測試把這個區別釘住。

towns 的鍵是 `${city}|${town}`，含一個 pipe。URLSearchParams 會處理編碼，不需要
手動 encode，round trip 測試證明這件事。用裸鄉鎮名會把七個跨縣市同名行政區混在
一起，涵蓋 287 家，那是基礎層唯一的實質 bug。
MSG
)"
```

---

## Task 4: 地圖範圍篩選，以及無座標旅宿的旁路

**Files:**
- Create: `lib/filters/bbox.ts`
- Create: `lib/filters/bbox.test.ts`

**Interfaces:**
- Consumes: `IndexEntry`
- Produces:
  ```ts
  export type Bounds = { south: number; west: number; north: number; east: number }
  export type BboxSplit = { inView: IndexEntry[]; withoutCoordinates: IndexEntry[] }
  export function splitByBounds(entries: readonly IndexEntry[], bounds: Bounds | null): BboxSplit
  ```
  第二份計畫的清單元件會用 `splitByBounds` 決定顯示什麼。

### 為什麼無座標的旁路是這個任務的重點

spec §6.1：台北板橋馥華艾美酒店、海洋渡假村、勝國大飯店、澎湖海悅飯店這 4 家在
註冊檔裡查不到，沒有經緯度。**若清單完全由地圖範圍決定，這 4 家會從整個網站消失。**
而它們恰好是最可能被追問「為什麼查不到」的幾家。

所以這個函式回傳兩個陣列而不是一個：範圍內的，以及沒有座標因此永遠列在底部的。
把它們分開回傳，呼叫端就不可能「忘記」處理第二組。

- [ ] **Step 1: 寫失敗測試**

建立 `lib/filters/bbox.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { IndexEntry } from '../types'
import { splitByBounds, type Bounds } from './bbox'

function entry(overrides: Partial<IndexEntry> = {}): IndexEntry {
  return {
    id: 'Hotel_TEST_000001',
    name: '測試旅宿',
    city: '基隆市',
    town: '中山區',
    kind: 'bnb',
    lat: 25.13,
    lng: 121.73,
    stars: 0,
    priceLow: 3000,
    priceHigh: 4000,
    hasPromo: false,
    isOffshore: false,
    hasParking: false,
    fac: [],
    promoTags: [],
    hasImage: false,
    ...overrides,
  }
}

/** 涵蓋基隆的範圍 */
const KEELUNG: Bounds = { south: 25.0, west: 121.6, north: 25.2, east: 121.8 }

describe('splitByBounds', () => {
  it('should keep an entry inside the bounds', () => {
    const result = splitByBounds([entry({ id: 'in' })], KEELUNG)

    expect(result.inView.map((item) => item.id)).toEqual(['in'])
    expect(result.withoutCoordinates).toEqual([])
  })

  it('should drop an entry outside the bounds', () => {
    const result = splitByBounds([entry({ id: 'out', lat: 22.6, lng: 120.3 })], KEELUNG)

    expect(result.inView).toEqual([])
  })

  it('should include an entry exactly on the boundary', () => {
    const result = splitByBounds([entry({ id: 'edge', lat: 25.0, lng: 121.6 })], KEELUNG)

    expect(result.inView.map((item) => item.id)).toEqual(['edge'])
  })

  it('should always report an entry with no latitude separately, never as out of view', () => {
    const result = splitByBounds([entry({ id: 'nocoord', lat: null })], KEELUNG)

    expect(result.inView).toEqual([])
    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should treat a missing longitude the same as a missing latitude', () => {
    const result = splitByBounds([entry({ id: 'nolng', lng: null })], KEELUNG)

    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nolng'])
  })

  it('should report an entry with no coordinates even when the bounds exclude everything', () => {
    const nowhere: Bounds = { south: 0, west: 0, north: 0.1, east: 0.1 }

    const result = splitByBounds([entry({ id: 'nocoord', lat: null })], nowhere)

    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should put every entry in view when bounds are null', () => {
    const result = splitByBounds([entry({ id: 'a' }), entry({ id: 'b', lat: 22.6, lng: 120.3 })], null)

    expect(result.inView.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('should still separate coordinate-less entries when bounds are null', () => {
    const result = splitByBounds([entry({ id: 'a' }), entry({ id: 'nocoord', lat: null })], null)

    expect(result.inView.map((item) => item.id)).toEqual(['a'])
    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should not mutate the input array', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'nocoord', lat: null })]
    const before = [...entries]

    splitByBounds(entries, KEELUNG)

    expect(entries).toEqual(before)
  })
})
```

第六個測試是核心：即使範圍排除一切，無座標的旅宿仍必須被回報。那是它們消失的
唯一可能路徑。

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/filters/bbox.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作 `lib/filters/bbox.ts`**

```ts
import type { IndexEntry } from '../types'

/** 地圖可見範圍。與 Leaflet 的 LatLngBounds 對應。 */
export type Bounds = {
  south: number
  west: number
  north: number
  east: number
}

export type BboxSplit = {
  /** 在地圖可見範圍內的旅宿。bounds 為 null 時是全部有座標的旅宿。 */
  inView: IndexEntry[]
  /**
   * 沒有經緯度的旅宿。實測 4 家，它們在觀光署的旅宿登記檔裡查不到。
   *
   * 這一組刻意與 inView 分開回傳而不是併入或丟棄。它們上不了地圖，
   * 若清單完全由地圖範圍決定就會從整個網站消失，而它們恰好是最可能被
   * 追問「為什麼查不到」的幾家。分開回傳讓呼叫端不可能忘記處理它們。
   */
  withoutCoordinates: IndexEntry[]
}

function isInside(lat: number, lng: number, bounds: Bounds): boolean {
  return lat >= bounds.south && lat <= bounds.north && lng >= bounds.west && lng <= bounds.east
}

export function splitByBounds(
  entries: readonly IndexEntry[],
  bounds: Bounds | null,
): BboxSplit {
  const inView: IndexEntry[] = []
  const withoutCoordinates: IndexEntry[] = []

  for (const entry of entries) {
    if (entry.lat === null || entry.lng === null) {
      withoutCoordinates.push(entry)
      continue
    }

    if (bounds === null || isInside(entry.lat, entry.lng, bounds)) {
      inView.push(entry)
    }
  }

  return { inView, withoutCoordinates }
}
```

邊界用 `>=` 與 `<=` 而非嚴格不等：Leaflet 的 `getBounds()` 回傳的是可見區域的
外框，剛好落在邊上的 pin 使用者看得到，所以清單也要有。

不處理跨換日線的範圍。臺灣全境經度在 118 至 122 之間，不會出現 `west > east`。

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/filters/bbox.test.ts`
Expected: PASS，9 個測試。

- [ ] **Step 5: 對真實資料驗證那 4 家**

```bash
bun -e '
import { splitByBounds } from "./lib/filters/bbox";
const idx = JSON.parse(await Bun.file("data/index.json").text());
const nowhere = { south: 0, west: 0, north: 0.1, east: 0.1 };
const r = splitByBounds(idx, nowhere);
console.log("範圍排除一切時：inView", r.inView.length, "| withoutCoordinates", r.withoutCoordinates.length);
console.log("無座標的旅宿:", r.withoutCoordinates.map((h) => h.name).join("、"));
const all = splitByBounds(idx, null);
console.log("bounds 為 null 時：inView", all.inView.length, "+ 無座標", all.withoutCoordinates.length, "=", all.inView.length + all.withoutCoordinates.length);
if (r.withoutCoordinates.length !== all.withoutCoordinates.length) { console.error("無座標家數不該隨範圍變動"); process.exit(1); }
'
```

Expected: 無座標 4 家，名稱為台北板橋馥華艾美酒店、海洋渡假村、勝國大飯店、
澎湖海悅飯店（順序依資料）。`inView + 無座標` 等於總數。

**若無座標家數不是 4，先回報。** 資料每天重跑，這個數字可能變動，但它應該等於
`meta.unmatchedCount`。

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試從 318 增加到 327。

- [ ] **Step 7: Commit**

```bash
git add lib/filters/bbox.ts lib/filters/bbox.test.ts
git commit -m "$(cat <<'MSG'
feat: 地圖範圍篩選，並讓無座標的旅宿有不會消失的旁路

splitByBounds 回傳兩個陣列而不是一個。第二個是沒有經緯度的旅宿，實測 4 家，
它們在觀光署的旅宿登記檔裡查不到。

分開回傳是刻意的。它們上不了地圖，若清單完全由地圖範圍決定就會從整個網站消失，
而它們恰好是最可能被使用者追問「為什麼查不到」的幾家。併入 inView 會讓它們出現
在錯誤的位置，丟棄會讓它們無聲消失，分開回傳讓呼叫端不可能忘記處理。

有一個測試專門釘住這件事：即使範圍排除一切，無座標的旅宿仍必須被回報。那是它們
消失的唯一可能路徑。

邊界用 >= 與 <= 而非嚴格不等，因為 Leaflet 的 getBounds() 回傳可見區域的外框，
剛好落在邊上的 pin 使用者看得到，清單也該有。
MSG
)"
```

---

## Task 5: 活動階段判定

**Files:**
- Create: `lib/subsidy/phase.ts`
- Create: `lib/subsidy/phase.test.ts`

**Interfaces:**
- Consumes: 無（期間常數從 `eligible-nights.ts` 匯出，見 Step 3）
- Modify: `lib/subsidy/eligible-nights.ts`（把兩個期間常數改為匯出）
- Produces:
  ```ts
  export type ProgrammePhase = 'not-started' | 'running' | 'ended'
  export function weekdayPhase(now: Date): ProgrammePhase
  export function birthdayPhase(now: Date): ProgrammePhase
  ```
  第二份計畫的首頁與試算器會用它決定顯示什麼。

### 為什麼需要這個

spec §11 要求活動結束後首頁顯示已結束。但**今天是 2026-08-22，兩個活動都還沒開始**，
所以有三個狀態而不是兩個。而期間的日期已經寫在 `eligible-nights.ts` 裡，不該再寫第二份。

- [ ] **Step 1: 寫失敗測試**

建立 `lib/subsidy/phase.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { birthdayPhase, weekdayPhase } from './phase'

function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('weekdayPhase', () => {
  it('should report not started before the opening day', () => {
    expect(weekdayPhase(day(2026, 8, 31))).toBe('not-started')
  })

  it('should report running on the opening day', () => {
    expect(weekdayPhase(day(2026, 9, 1))).toBe('running')
  })

  it('should report running on the closing day', () => {
    expect(weekdayPhase(day(2026, 11, 30))).toBe('running')
  })

  it('should report ended the day after closing', () => {
    expect(weekdayPhase(day(2026, 12, 1))).toBe('ended')
  })

  it('should report running on a weekend inside the window', () => {
    // 階段是關於活動期間，不是關於某一晚是否可領。9/5 是週六。
    expect(weekdayPhase(day(2026, 9, 5))).toBe('running')
  })
})

describe('birthdayPhase', () => {
  it('should report not started before its later opening day', () => {
    expect(birthdayPhase(day(2026, 9, 9))).toBe('not-started')
  })

  it('should report running on its opening day', () => {
    expect(birthdayPhase(day(2026, 9, 10))).toBe('running')
  })

  it('should report running after the weekday programme has ended', () => {
    expect(birthdayPhase(day(2026, 12, 15))).toBe('running')
  })

  it('should report running on the closing day', () => {
    expect(birthdayPhase(day(2026, 12, 31))).toBe('running')
  })

  it('should report ended the day after closing', () => {
    expect(birthdayPhase(day(2027, 1, 1))).toBe('ended')
  })
})
```

「should report running on a weekend inside the window」是刻意的：階段講的是活動
期間，不是某一晚能不能領。混淆這兩件事會讓首頁在每個週末顯示「活動已結束」。

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/subsidy/phase.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 把期間常數改為匯出**

`lib/subsidy/eligible-nights.ts` 目前的兩個常數是模組私有的。改成匯出，讓
`phase.ts` 使用同一份來源而不是抄第二份日期：

```ts
/** 平日住宿獎助：115/9/1 至 11/30 */
export const WEEKDAY_WINDOW = { start: '2026-09-01', end: '2026-11-30' } as const

/** 生日券獎助：115/9/10 至 12/31 */
export const BIRTHDAY_WINDOW = { start: '2026-09-10', end: '2026-12-31' } as const
```

同時把 `toDateKey` 也改成匯出，`phase.ts` 需要同樣的日期鍵格式：

```ts
/** 以本地日曆日產生可字典序比較的鍵 */
export function toDateKey(date: Date): string {
```

**這是簽章可見性的變更，不是簽章變更**，既有呼叫端不受影響。確認
`bun test lib/subsidy/eligible-nights.test.ts` 仍全綠。

- [ ] **Step 4: 實作 `lib/subsidy/phase.ts`**

```ts
import { BIRTHDAY_WINDOW, toDateKey, WEEKDAY_WINDOW } from './eligible-nights'

/**
 * 活動階段。有三個狀態而不是兩個：本站在活動開始之前就會上線
 * （平日住宿 2026-09-01 才開始），所以「還沒開始」是一個真實狀態。
 */
export type ProgrammePhase = 'not-started' | 'running' | 'ended'

/**
 * 階段講的是活動期間，不是某一晚能不能領補助。週六在活動期間內，
 * 階段是 running，只是那一晚不合資格。混淆這兩件事會讓首頁在每個週末
 * 顯示「活動已結束」。
 */
function phaseFor(now: Date, window: { start: string; end: string }): ProgrammePhase {
  const key = toDateKey(now)

  if (key < window.start) {
    return 'not-started'
  }

  if (key > window.end) {
    return 'ended'
  }

  return 'running'
}

export function weekdayPhase(now: Date): ProgrammePhase {
  return phaseFor(now, WEEKDAY_WINDOW)
}

export function birthdayPhase(now: Date): ProgrammePhase {
  return phaseFor(now, BIRTHDAY_WINDOW)
}
```

- [ ] **Step 5: 跑測試確認通過**

Run: `bun test lib/subsidy/`
Expected: PASS，全部。

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試從 327 增加到 337。

- [ ] **Step 7: Commit**

```bash
git add lib/subsidy/phase.ts lib/subsidy/phase.test.ts lib/subsidy/eligible-nights.ts
git commit -m "$(cat <<'MSG'
feat: 活動階段判定，三個狀態而不是兩個

spec §11 只要求活動結束後顯示已結束，但本站在活動開始之前就會上線（平日住宿
2026-09-01 才開始），所以「還沒開始」是一個真實狀態。

階段講的是活動期間，不是某一晚能不能領補助。有一個測試專門釘住這件事：週六在
活動期間內，階段是 running，只是那一晚不合資格。混淆這兩件事會讓首頁在每個週末
顯示「活動已結束」。

期間常數改為從 eligible-nights.ts 匯出而不是在 phase.ts 抄第二份日期。兩個獎助的
期間不同（平日住宿 9/1 至 11/30、生日券 9/10 至 12/31），抄第二份遲早會不一致，
而不一致的後果是金額算錯。
MSG
)"
```

---

## Task 6: `/city/[city]` 與雲林縣的空狀態

**Files:**
- Create: `app/city/[city]/page.tsx`
- Create: `app/city/[city]/CityHotels.tsx`
- Create: `components/HotelSummary.tsx`

**Interfaces:**
- Consumes: `readMeta`、`readCityHotels`、`OfficialLink`
- Produces: `components/HotelSummary.tsx` 匯出
  `HotelSummary({ hotel }: { hotel: HotelDetail })`，第二份計畫的卡片會沿用它的
  資訊排列。

### 靜態參數必須來自 `meta.cityCounts`

spec §5.1：**不得在前端硬寫一份 22 縣市常數。** 硬寫會與 pipeline 的
`districts.ts::CITIES` 形成第二個真實來源。`meta.cityCounts` 現在有 22 個 key
且雲林縣為 0，正是為此。

雲林縣沒有 `data/city/雲林縣.json`，而 `readCityHotels` 是
`readAllHotels().filter(...)`，所以它自然回傳空陣列，不會拋錯。

- [ ] **Step 1: 建立 `components/HotelSummary.tsx`**

```tsx
import Link from 'next/link'
import type { HotelDetail } from '@/lib/types'

function kindLabel(kind: HotelDetail['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

/**
 * 旅宿摘要。有照片就用縮圖，沒有就用固定尺寸的替代圖示。
 *
 * 實測只有 29.7% 的旅宿有照片，所以不能讓縮圖位置在缺照片時消失：
 * 那會讓清單左緣參差，視覺上像壞掉。固定框加替代圖示是 spec §9.1 評估過
 * 三種版面後選定的做法。
 */
export function HotelSummary({ hotel }: { hotel: HotelDetail }) {
  const thumbnail = hotel.images[0]

  return (
    <article>
      {thumbnail !== undefined ? (
        <img src={thumbnail} alt={hotel.name} width={104} height={104} loading="lazy" />
      ) : (
        <div aria-hidden="true">
          <span>{hotel.kind === 'hotel' ? '🏨' : '🏠'}</span>
          <span>{hotel.town}</span>
        </div>
      )}

      <div>
        <h3>
          <Link href={`/hotel/${hotel.id}`}>{hotel.name}</Link>
        </h3>
        <p>
          {kindLabel(hotel.kind)} · {hotel.city}
          {hotel.town}
          {hotel.totalRooms !== null ? ` · ${hotel.totalRooms} 間房` : ''}
        </p>
        {hotel.promoTags.length > 0 ? (
          <p>{hotel.promoTags.join('、')}</p>
        ) : hotel.promoRaw.trim() !== '' ? (
          <p>有加碼優惠</p>
        ) : null}
        <p>
          {hotel.priceLow !== null && hotel.priceLow > 0
            ? `${hotel.priceLow.toLocaleString('zh-TW')} 元起`
            : '房價未公告'}
        </p>
      </div>
    </article>
  )
}
```

「有加碼優惠」那個 chip 是從 `promoRaw` 非空但 `promoTags` 為空推導出來的，
不是第 12 個 `PromoTag`。基礎層的裁決明訂 `PromoTag` 描述「解析器抽出了什麼優惠
內容」，加入一個語意為「什麼都沒抽到」的成員會讓型別同時描述內容與解析失敗。
實測約 587 家需要這個 chip。

這裡用原生 `<img>` 而非 `next/image`：縮圖是外連政府伺服器的圖，
`next/image` 在 `unoptimized` 下也只是多包一層，而清單會有大量縮圖，
少一層元件對 4,288 頁的 build 有意義。第二份計畫的卡片若需要 `onError` 落回
替代圖示，那是 client component 的事。

- [ ] **Step 2: 建立 `app/city/[city]/CityHotels.tsx`**

```tsx
import Link from 'next/link'
import { HotelSummary } from '@/components/HotelSummary'
import type { HotelDetail } from '@/lib/types'

export function CityHotels({ city, hotels }: { city: string; hotels: readonly HotelDetail[] }) {
  if (hotels.length === 0) {
    return (
      <main>
        <h1>{city}</h1>
        <p>{city}目前沒有旅宿參與這次的平日住宿及生日券獎助活動。</p>
        <p>
          這不是查詢錯誤。本站每天重新抓取交通部觀光署公告的參與名單，
          {city}在最近一次抓取時確實是 0 家。
        </p>
        <p>
          <Link href="/">回到全台地圖</Link>
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>
        {city}（{hotels.length.toLocaleString('zh-TW')} 家）
      </h1>
      {hotels.map((hotel) => (
        <HotelSummary key={hotel.id} hotel={hotel} />
      ))}
      <p>
        <Link href="/">回到全台地圖</Link>
      </p>
    </main>
  )
}
```

空狀態明講「這不是查詢錯誤」。零家參與是真實狀態，而使用者看到空清單的第一個
假設會是網站壞了。

- [ ] **Step 3: 建立 `app/city/[city]/page.tsx`**

```tsx
import { CityHotels } from './CityHotels'
import { readCityHotels, readMeta } from '@/lib/data/build-time'

export function generateStaticParams(): Array<{ city: string }> {
  // 從 meta.cityCounts 取得，不硬寫 22 縣市常數。硬寫會與 pipeline 的
  // districts.ts::CITIES 形成第二個真實來源，兩份清單遲早不一致。
  return Object.keys(readMeta().cityCounts).map((city) => ({ city }))
}

export default async function CityPage({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params
  const decoded = decodeURIComponent(city)

  return <CityHotels city={decoded} hotels={readCityHotels(decoded)} />
}
```

縣市名稱是中文，會被 URL 編碼，所以要 `decodeURIComponent`。

- [ ] **Step 4: build 並確認 22 頁都產生了，含雲林縣**

```bash
rm -rf .next out
bun run build
echo "--- 縣市頁數 ---"
find out/city -name index.html | wc -l
echo "--- 雲林縣的頁面存在嗎 ---"
test -f "out/city/$(printf %s 雲林縣 | jq -sRr @uri)/index.html" && echo "存在" || ls out/city/ | head -25
echo "--- 雲林縣頁面的內容 ---"
grep -o "目前沒有旅宿參與" out/city/*/index.html | head -1
```

Expected: 22 個縣市頁；雲林縣的頁面存在且含空狀態文字。

**若縣市頁數不是 22，先確認 `meta.cityCounts` 的 key 數量。** 那是唯一的來源。

- [ ] **Step 5: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試數不變（本任務沒有單元測試，頁面在 Step 4 以 build 驗證）。

- [ ] **Step 6: Commit**

```bash
git add app/city/ components/HotelSummary.tsx
git commit -m "$(cat <<'MSG'
feat: 縣市頁與雲林縣的空狀態

generateStaticParams 從 meta.cityCounts 的 key 取得縣市清單，不在前端硬寫 22 縣市
常數。硬寫會與 pipeline 的 districts.ts::CITIES 形成第二個真實來源，兩份清單遲早
不一致。基礎層為此改過 buildMeta，讓零家參與的縣市也出現在 cityCounts 裡。

雲林縣沒有 data/city/雲林縣.json，因為該縣真的零家參與。readCityHotels 是
readAllHotels().filter(...)，所以它自然回傳空陣列而不會拋錯。

空狀態明講「這不是查詢錯誤」並說明資料每天重抓。零家參與是真實狀態，而使用者
看到空清單的第一個假設會是網站壞了。

HotelSummary 的縮圖位置在缺照片時不消失，改放固定尺寸的替代圖示。實測只有 29.7%
的旅宿有照片，讓位置消失會使清單左緣參差、視覺上像壞掉。「有加碼優惠」的 chip 由
promoRaw 非空但 promoTags 為空推導，不是第 12 個 PromoTag。
MSG
)"
```

---

## Task 7: `/subsidy` 規則說明頁

**Files:**
- Create: `app/subsidy/page.tsx`
- Create: `components/ProgrammeRules.tsx`
- Create: `components/ApprovedPlatforms.tsx`

**Interfaces:**
- Consumes: `readMeta`、`weekdayPhase`、`birthdayPhase`
- Produces: `components/ProgrammeRules.tsx` 匯出 `ProgrammeRules()`；
  `components/ApprovedPlatforms.tsx` 匯出 `ApprovedPlatforms()`。首頁會複用前者的摘要。

### 訂房資格的證據等級必須寫在頁面上

spec §10.2、§10.3：訂房規則來自兩份二手來源，官方 Q&A 頁面實測回 HTTP 404。
規則寫錯的代價是使用者實際損失 2,000 元。**網站不對任何一家旅宿的資格做保證。**

- [ ] **Step 1: 建立 `components/ApprovedPlatforms.tsx`**

```tsx
const PLATFORMS: readonly string[] = [
  '易遊網',
  '可樂旅遊',
  '奧丁丁',
  '東南旅遊',
  'AsiaYo',
  'GOMAJI',
  '雄獅旅遊',
  'HotelOnline',
]

/**
 * 核定訂房平台。本站不放這些平台的連結，也不放 Agoda 或 Booking.com 之類
 * 未參與平台的連結：透過未參與平台訂房不能領補助，而放上連結會被讀成推薦。
 */
export function ApprovedPlatforms() {
  return (
    <section>
      <h2>核定的訂房平台</h2>
      <ul>
        {PLATFORMS.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <p>
        直接向有參加活動的旅宿訂房（電話或旅宿官網）也符合資格，不限於上列平台。
        但透過未參與活動的平台訂房不適用，例如 Agoda、Booking.com。
      </p>
      <p>
        以上規則整理自二手來源，官方 Q&amp;A 頁面在本站抓取時回應 HTTP 404，
        因此未取得一手原文。訂房前請以交通部觀光署官網公告為準。
      </p>
    </section>
  )
}
```

- [ ] **Step 2: 建立 `components/ProgrammeRules.tsx`**

```tsx
const EXCLUDED_HOLIDAYS: readonly string[] = [
  '9/25 至 9/28（中秋）',
  '10/9 至 10/11（國慶）',
  '10/24 至 10/26（臺灣光復節）',
  '12/25 至 12/27（行憲紀念日）',
]

export function ProgrammeRules() {
  return (
    <section>
      <h2>補助規則</h2>

      <h3>平日住宿獎助</h3>
      <p>活動期間 2026/9/1 至 11/30。</p>
      <ul>
        <li>一般地區：第 1 晚最多折 800 元、第 2 晚最多折 1,200 元</li>
        <li>離島地區：第 1 晚最多折 1,000 元、第 2 晚最多折 1,500 元</li>
        <li>每人最多兩晚，且兩晚必須連續入住</li>
      </ul>

      <h3>生日券獎助</h3>
      <p>活動期間 2026/9/10 至 12/31，需中籤。</p>
      <ul>
        <li>每人限一晚，最多折 1,200 元</li>
        <li>不限生日當月使用</li>
        <li>
          活動期間比平日住宿長一個月，所以 12 月只有生日券可用，平日住宿已經結束
        </li>
      </ul>

      <h3>共同限制</h3>
      <ul>
        <li>限平日，也就是週日至週四入住的晚數</li>
        <li>不含以下連續假期：{EXCLUDED_HOLIDAYS.join('、')}</li>
        <li>每人身分證號限參與各活動一次</li>
        <li>同一房同一晚的折抵總額不得超過該晚實際房價</li>
      </ul>
    </section>
  )
}
```

生日券那一段明講「12 月只有生日券可用」。實測活動期間有 22 個晚上屬於此類，
而這件事不寫出來使用者不會知道。

- [ ] **Step 3: 建立 `app/subsidy/page.tsx`**

試算器本身是 client component，屬第二份計畫。這一頁先放規則與平台清單，
並預留試算器的位置。

```tsx
import Link from 'next/link'
import { ApprovedPlatforms } from '@/components/ApprovedPlatforms'
import { ProgrammeRules } from '@/components/ProgrammeRules'
import { readMeta } from '@/lib/data/build-time'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

export const metadata = {
  title: '補助規則與試算 | 平日住宿補助旅宿地圖',
  description: '2026 年平日住宿及生日券獎助活動的規則、核定訂房平台，以及折抵試算。',
}

function phaseLabel(phase: ReturnType<typeof weekdayPhase>): string {
  if (phase === 'not-started') {
    return '尚未開始'
  }

  if (phase === 'ended') {
    return '已結束'
  }

  return '進行中'
}

export default function SubsidyPage() {
  const meta = readMeta()
  const now = new Date()

  return (
    <main>
      <h1>補助規則</h1>
      <p>
        平日住宿獎助：{phaseLabel(weekdayPhase(now))}　生日券獎助：
        {phaseLabel(birthdayPhase(now))}
      </p>

      <ProgrammeRules />
      <ApprovedPlatforms />

      <p>
        目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。
        <Link href="/">到地圖上找旅宿</Link>
      </p>
    </main>
  )
}
```

`new Date()` 在靜態匯出下是 **build 時**的時間，不是使用者瀏覽的時間。因為
`data/` 每天 commit 會觸發重新 build，階段最多落後一天，這個精度足夠。
第二份計畫若需要以瀏覽時間為準，那是 client component 的事。

- [ ] **Step 4: build 並確認頁面產生**

```bash
rm -rf .next out
bun run build
test -f out/subsidy/index.html && echo "subsidy 頁存在" || echo "FAIL"
grep -o "尚未開始\|進行中\|已結束" out/subsidy/index.html | head -2
grep -c "HTTP 404" out/subsidy/index.html
```

Expected: 頁面存在；階段標示出現（今天是 2026-08-22，兩者都應是「尚未開始」）；
證據等級的說明出現一次。

- [ ] **Step 5: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0。

- [ ] **Step 6: Commit**

```bash
git add app/subsidy/ components/ProgrammeRules.tsx components/ApprovedPlatforms.tsx
git commit -m "$(cat <<'MSG'
feat: 補助規則頁，含核定平台與證據等級的說明

頁面上寫明訂房資格規則整理自二手來源，官方 Q&A 頁面在本站抓取時回應 HTTP 404。
規則寫錯的代價是使用者實際損失 2,000 元，所以本站不對任何一家旅宿的資格做保證，
立場是帶使用者去官方查證。

不放核定平台的連結，也不放 Agoda 或 Booking.com 之類未參與平台的連結。透過未參與
平台訂房不能領補助，而放上連結會被讀成推薦。

規則說明明講「12 月只有生日券可用，平日住宿已經結束」。實測活動期間有 22 個晚上
屬於此類，不寫出來使用者不會知道自己十二月還能領 1,200。

階段標示用 build 時的時間。靜態匯出沒有執行期的 server，而 data/ 每天 commit 會
觸發重新 build，所以階段最多落後一天，這個精度對「尚未開始／進行中／已結束」足夠。
MSG
)"
```

---

## Task 8: `/about` 與全站頁尾

**Files:**
- Create: `app/about/page.tsx`
- Create: `components/SiteFooter.tsx`
- Modify: `app/layout.tsx`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `readMeta`
- Produces: `components/SiteFooter.tsx` 匯出 `SiteFooter({ scrapedAt }: { scrapedAt: string })`

### spec §17 要求的四件事

- `/about` 註明資料來源為交通部觀光署，旅宿基本資料依政府資料開放授權條款第 1 版釋出
- 頁尾免責聲明：本站為非官方整理，一切以官網公告為準，資料每日更新可能有一日落差
- 顯示 `meta.scrapedAt`
- 地圖標註 OpenStreetMap attribution（地圖在第二份計畫）

- [ ] **Step 1: 建立 `components/SiteFooter.tsx`**

```tsx
import Link from 'next/link'

function formatScrapedAt(scrapedAt: string): string {
  const date = new Date(scrapedAt)

  if (Number.isNaN(date.getTime())) {
    return '時間不明'
  }

  return date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
}

export function SiteFooter({ scrapedAt }: { scrapedAt: string }) {
  return (
    <footer>
      <p>
        本站為非官方整理，一切以交通部觀光署官網公告為準。資料每日更新，可能與官網
        有一日落差。
      </p>
      <p>資料抓取時間：{formatScrapedAt(scrapedAt)}</p>
      <p>
        <Link href="/about">資料來源與授權</Link>　
        <Link href="/subsidy">補助規則</Link>
      </p>
    </footer>
  )
}
```

`scrapedAt` 是 ISO 字串，用 `Asia/Taipei` 顯示。無法解析時顯示「時間不明」而非
`Invalid Date`。

- [ ] **Step 2: 建立 `app/about/page.tsx`**

```tsx
import Link from 'next/link'
import { readMeta } from '@/lib/data/build-time'

export const metadata = {
  title: '資料來源與授權 | 平日住宿補助旅宿地圖',
  description: '本站的資料來源、授權條款與免責聲明。',
}

export default function AboutPage() {
  const meta = readMeta()

  return (
    <main>
      <h1>資料來源與授權</h1>

      <h2>資料來源</h2>
      <p>
        參與旅宿名單來自交通部觀光署公告的活動專區。旅宿的地址、座標、房價、設施與
        照片來自觀光署的旅宿基本資料開放資料集，依政府資料開放授權條款第 1 版釋出。
      </p>
      <p>
        目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿，其中{' '}
        {meta.matchedCount.toLocaleString('zh-TW')} 家比對到開放資料。
        另有 {meta.unmatchedCount.toLocaleString('zh-TW')} 家在開放資料集裡查不到，
        因此沒有座標，不會出現在地圖上，但仍收錄在清單中。
      </p>

      <h2>免責聲明</h2>
      <p>
        本站為非官方整理，一切以交通部觀光署官網公告為準。資料每日重新抓取，可能與
        官網有一日落差。
      </p>
      <p>
        本站不對任何一家旅宿的補助資格做保證。訂房資格的規則整理自二手來源，
        官方 Q&amp;A 頁面在本站抓取時回應 HTTP 404。訂房前請自行向旅宿與官方查證。
      </p>
      <p>
        折抵金額為估算。畫面上的估價以公告最低房價計算，實際房價依旅宿公告為準。
      </p>

      <h2>加碼優惠標籤</h2>
      <p>
        優惠標籤是以關鍵字自動整理業者自填的原文，一定會有漏抓與誤判，僅供快速掃視。
        原文在每個旅宿的詳細頁完整保留。
      </p>

      <p>
        <Link href="/">回到全台地圖</Link>
      </p>
    </main>
  )
}
```

那 4 家無座標的旅宿在這裡也交代一次，讓使用者有地方查到「為什麼有些旅宿不在
地圖上」。

- [ ] **Step 3: 把頁尾接到 `app/layout.tsx`**

```tsx
import type { ReactNode } from 'react'
import { SiteFooter } from '@/components/SiteFooter'
import { readMeta } from '@/lib/data/build-time'
import './globals.css'

export const metadata = {
  title: '平日住宿補助旅宿地圖',
  description: '交通部觀光署 115 年平日住宿及生日券獎助活動的參與旅宿，可用地圖與條件篩選。',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const meta = readMeta()

  return (
    <html lang="zh-Hant-TW">
      <body>
        {children}
        <SiteFooter scrapedAt={meta.scrapedAt} />
      </body>
    </html>
  )
}
```

- [ ] **Step 4: 把首頁接上導覽連結**

`app/page.tsx` 現在只印總家數。加上三個路由的入口，讓 build 出來的站可以走通。
地圖與清單是第二份計畫。

```tsx
import Link from 'next/link'
import { readMeta } from '@/lib/data/build-time'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

export default function HomePage() {
  const meta = readMeta()
  const now = new Date()
  const notStarted = weekdayPhase(now) === 'not-started' && birthdayPhase(now) === 'not-started'
  const bothEnded = weekdayPhase(now) === 'ended' && birthdayPhase(now) === 'ended'
  const cities = Object.entries(meta.cityCounts)

  return (
    <main>
      <h1>平日住宿補助旅宿</h1>
      <p>共 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。</p>

      {notStarted ? <p>活動尚未開始。平日住宿獎助 9/1 開始，生日券獎助 9/10 開始。</p> : null}
      {bothEnded ? <p>活動已結束。</p> : null}

      <h2>依縣市瀏覽</h2>
      <ul>
        {cities.map(([city, count]) => (
          <li key={city}>
            <Link href={`/city/${encodeURIComponent(city)}`}>
              {city}（{count.toLocaleString('zh-TW')} 家）
            </Link>
          </li>
        ))}
      </ul>

      <p>
        <Link href="/subsidy">補助規則與試算</Link>
      </p>
    </main>
  )
}
```

- [ ] **Step 5: build 並確認全站可走通**

```bash
rm -rf .next out
bun run build
for p in "" about/ subsidy/; do
  test -f "out/${p}index.html" && echo "out/${p}index.html 存在" || echo "FAIL: out/${p}"
done
echo "--- 頁尾出現在每一頁嗎 ---"
grep -lc "本站為非官方整理" out/index.html out/about/index.html out/subsidy/index.html
echo "--- 資料時間有顯示嗎 ---"
grep -o "資料抓取時間：[^<]*" out/index.html | head -1
```

Expected: 三頁都存在；頁尾出現在三頁；資料抓取時間顯示為臺北時間。

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0。

- [ ] **Step 7: Commit**

```bash
git add app/about/ app/layout.tsx app/page.tsx components/SiteFooter.tsx
git commit -m "$(cat <<'MSG'
feat: about 頁與全站頁尾，補齊 spec §17 的標示要求

頁尾出現在每一頁，含免責聲明與資料抓取時間。抓取時間用 Asia/Taipei 顯示，無法
解析時顯示「時間不明」而不是 Invalid Date。

about 頁交代那四家無座標旅宿的處境：它們在開放資料集裡查不到，所以沒有座標、
不會出現在地圖上，但仍收錄在清單中。使用者需要一個地方查到「為什麼有些旅宿不在
地圖上」，否則那看起來像網站漏了資料。

about 頁也寫明本站不對任何一家旅宿的補助資格做保證，以及折抵金額是以公告最低
房價估算。

首頁補上三類路由的入口，讓 build 出來的站可以走通。地圖與清單在第二份計畫。
MSG
)"
```

---

## Task 9: build 頁數斷言

**Files:**
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: `readMeta`
- Produces: 無新介面

### 為什麼這是最後一個任務

spec §14 第 6 項的關係式是
`總頁數 === 1 + Object.keys(meta.cityCounts).length + meta.totalHotels + 2`，
其中 `+ 2` 是 `/subsidy` 與 `/about`。**這個關係式只有在三類路由都存在後才成立。**
排在 Task 6 至 8 之前會因為一個完全正確的理由而失敗，那正是 spec §5 的註記警告的事。

- [ ] **Step 1: 加入關係式斷言**

在 `scripts/measure-build-output.ts` 現有的檢查之後加入。先算出真實路由的 HTML 數，
排除 Next.js 附帶的 404 檔案。

```ts
/**
 * Next.js 為靜態匯出附帶的 404 檔案。它們不是路由表裡的路由，
 * 所以算頁數時要排除。
 */
const NEXT_404_FILES: readonly string[] = [
  join(out, '404.html'),
  join(out, '404', 'index.html'),
  join(out, '_not-found', 'index.html'),
]

const realRoutePages = html - NEXT_404_FILES.filter((path) => existsSync(path)).length

// 1（首頁）+ 縣市頁 + 旅宿頁 + 2（/subsidy 與 /about）
const expectedRoutePages = 1 + Object.keys(meta.cityCounts).length + meta.totalHotels + 2

console.log(`真實路由頁數：${realRoutePages}（預期 ${expectedRoutePages}）`)

if (realRoutePages !== expectedRoutePages) {
  console.error(
    `真實路由頁數 ${realRoutePages} 與預期 ${expectedRoutePages} 不符。` +
      `預期值是關係式算出來的（1 + ${Object.keys(meta.cityCounts).length} 個縣市 + ` +
      `${meta.totalHotels} 家旅宿 + 2），不是寫死的數字。差額通常代表某類路由沒有產生。`,
  )
  process.exit(1)
}
```

**不可寫死任何字面頁數。** 資料每天重跑，寫死的斷言會因為一家旅宿加入或退出活動
而失敗，那是一個完全正確的理由。

- [ ] **Step 2: 加入縣市頁逐一存在的斷言**

spec §14 第 6 項還要求「`meta.cityCounts` 每個 key 都有對應的 `/city/[city]` 頁面」。
只比對總數會漏掉「多了一個頁面又少了一個頁面」的情況。

```ts
const missingCityPages = Object.keys(meta.cityCounts).filter(
  (city) => !existsSync(join(out, 'city', encodeURIComponent(city), 'index.html')),
)

if (missingCityPages.length > 0) {
  console.error(`以下縣市沒有產生頁面：${missingCityPages.join('、')}`)
  process.exit(1)
}

console.log(`縣市頁：${Object.keys(meta.cityCounts).length} 個全部存在`)
```

雲林縣是 0 家但必須有頁面，這個斷言會抓到它被遺漏。

- [ ] **Step 3: build 並確認斷言通過**

```bash
rm -rf .next out
time bun run build
bun run measure:build
```

Expected: `真實路由頁數：4,313（預期 4,313）`（實際數字依當日資料）、
`縣市頁：22 個全部存在`、`可行性通過`。

**若真實路由頁數比預期少 24，代表 Task 6 至 8 的路由沒有產生。** 先確認那三個
任務的 build 步驟都通過過。

- [ ] **Step 4: 記錄最終的量測數字**

把 build 時間、`out/` 大小、每頁平均重量、真實路由頁數記下來。這是第二份計畫的輸入，
也要回填 spec §15.1。

- [ ] **Step 5: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0。

- [ ] **Step 6: Commit**

```bash
git add scripts/measure-build-output.ts
git commit -m "$(cat <<'MSG'
feat: build 頁數斷言，用關係式而非寫死的數字

關係式是 1 + 縣市數 + 旅宿數 + 2。排在補齊三類路由之後才啟用，否則會因為一個
完全正確的理由失敗，那正是 spec §5 的註記警告的事。

不寫死任何字面頁數。資料每天重跑，寫死的斷言會因為一家旅宿加入或退出活動而失敗。

算頁數時排除 Next.js 為靜態匯出附帶的三個 404 檔案。它們不是路由表裡的路由，
把它們算進去會讓關係式永遠差 3。

另外逐一斷言每個縣市都有頁面，不只比對總數。只比總數會漏掉「多一個頁面又少一個
頁面」的情況，而雲林縣是 0 家但必須有頁面，最容易在這種情況下被遺漏。
MSG
)"
```

---

## 本計畫完成後

- 五類路由全部存在，`/` 到 `/city/[city]` 到 `/hotel/[id]` 走得通。
- 頁數斷言啟用，且用關係式而非寫死數字。
- 詳細頁補到 §9.3 的內容，且輸出規模重新量測過。
- 互動介面需要的純函式全部寫完測完：URL 轉換、地圖範圍、活動階段、住宿試算。
- spec 沒發現的「只有生日券」缺口補上，22 個晚上有正確答案。

接著寫第二份 UI 計畫（地圖、卡片、清單連動、篩選 UI、優惠原文搜尋、試算器、
Playwright），並把 Task 1 與 Task 9 量到的數字回填 spec §15.1。

---

## Self-Review

### Spec 覆蓋對照

| Spec 章節 | 對應任務 |
| --- | --- |
| §5 路由表（5 類） | Task 1（`/hotel/[id]`）、6（`/city/[city]`）、7（`/subsidy`）、8（`/about` 與 `/`） |
| §5.1 靜態參數來自 `meta.cityCounts` | Task 6 Step 3 |
| §5.2 篩選狀態同步 URL | Task 3 |
| §6 地圖範圍驅動清單 | Task 4（純函式部分；地圖元件在第二份計畫） |
| §6.1 無座標 4 家不得消失 | Task 4、Task 1 Step 7、Task 8 Step 2 |
| §7 篩選 | 基礎層已完成；URL 轉換在 Task 3 |
| §7.2 房價未公告的 8 家 | Task 1 Step 7（詳細頁顯示「房價未公告」） |
| §8.2 `calcSubsidy` 的前置條件 | **Task 2**（並補上 spec 漏掉的第三種情況） |
| §8.4 估算標示 | Task 1 Step 7、Task 8 Step 2 |
| §9.1 固定縮圖框加替代圖示 | Task 6 Step 1 |
| §9.2 卡片內容 | Task 6 Step 1（`HotelSummary`；完整卡片在第二份計畫） |
| §9.3 詳細頁內容 | Task 1（地圖與試算器容器在第二份計畫） |
| §10.3 訂房呈現與不做保證 | Task 1 Step 6、Task 7 |
| §11 活動已結束的顯示 | Task 5、Task 8 Step 4 |
| §12.2 標籤標示為自動整理 | Task 1 Step 5、Task 8 Step 2 |
| §14 第 6 項 build 斷言 | **Task 9**（刻意排最後） |
| §17 法律與標示 | Task 8 |

### 留給第二份 UI 計畫的章節

§6 的地圖元件（Leaflet、圖磚 config、markercluster、`dynamic(ssr:false)`）、
§6 的卡片與 pin 雙向連動、§7 的篩選 UI、§8 的試算器元件、§9.2 的完整卡片與
`onError` 落回替代圖示、§11 的抓取失敗與重試、§14 第 5 與第 7 項
（URL 還原測試、Playwright）、§17 的地圖 attribution。

### 型別與命名一致性

- `buildHotelMap` / `getHotelById`（Task 1）→ Task 1 Step 8 消費。
- `PromoRaw` / `OfficialLink`（Task 1）→ Task 1 Step 7、Task 7 消費。
- `calcBirthdayOnly`（Task 2，在 `calc.ts`）→ `calcStaySubsidy`（Task 2，在 `stay.ts`）消費。
- `StayInput` / `StaySubsidy` / `calcStaySubsidy`（Task 2）→ 第二份計畫消費。
- `filtersToSearchParams` / `searchParamsToFilters`（Task 3）→ 第二份計畫消費。
- `Bounds` / `BboxSplit` / `splitByBounds`（Task 4）→ 第二份計畫消費。
- `WEEKDAY_WINDOW` / `BIRTHDAY_WINDOW` / `toDateKey` 改為匯出（Task 5）→ `phase.ts` 消費。
- `ProgrammePhase` / `weekdayPhase` / `birthdayPhase`（Task 5）→ Task 7、Task 8 消費。
- `HotelSummary`（Task 6）→ Task 6 Step 2 消費，第二份計畫沿用。
- `ProgrammeRules` / `ApprovedPlatforms`（Task 7）→ Task 7 Step 3 消費。
- `SiteFooter`（Task 8）→ Task 8 Step 3 消費。

### 測試數量預期

現況 287 pass。本計畫預期增加約 50 個：Task 1 約 3、Task 2 約 14、Task 3 約 14、
Task 4 約 9、Task 5 約 10。Task 6 至 9 是頁面與 build 腳本，以 build 步驟驗證而非
單元測試。執行到 Task 9 結束時 `bun test` 應在 337 上下且 0 fail。

### 一個已知的脆弱處

Task 3 的 `PROMO_TAGS` 是把 `lib/types.ts` 的 `PromoTag` 成員在執行期重列一次，
因為型別在執行期不存在而驗證 query string 需要一份值。**若 `PromoTag` 新增成員，
Task 3 的清單必須同步。** 正解是在 `lib/promo/` 提供一份執行期的權威清單並讓型別
從它導出，但那會改動基礎層已 review 過的模組，本計畫不擴張範圍。第二份計畫若要
處理，這是接縫。
