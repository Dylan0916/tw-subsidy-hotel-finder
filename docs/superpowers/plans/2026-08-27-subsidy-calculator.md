# 折抵試算器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付折抵試算器，包含 `/subsidy` 的獨立試算器與 `/hotel/[id]` 帶入該家公告房價的試算器，並建立「島嶼怎麼寫、怎麼測、JS 成本怎麼守」這套模式供第二份計畫沿用。

**Architecture:** 試算器分兩層。`src/components/subsidy/form-model.ts` 是無 DOM 的純函式，把表單的原始字串轉成 `lib/subsidy/stay.ts` 的輸入，再把結果轉成要顯示的文字，可用 `bun test` 直接測。`src/components/subsidy/SubsidyCalculator.astro` 是唯一碰 DOM 的地方，它的 `<script>` 只做讀表單、呼叫純函式、寫回畫面三件事。金額邏輯完全不重寫，一律走 `calcStaySubsidy`。

**Tech Stack:** Astro static build、Tailwind CSS v4、TypeScript `^6.0.3`、vanilla TypeScript 島嶼（不用任何前端框架）、`bun test`、Playwright（本計畫首次引入）

**Spec:** [2026-08-22-frontend-design.md](../specs/2026-08-22-frontend-design.md)（§8 折抵試算、§8.4 標示、§9.3 詳細頁內容、§13 模組邊界、§14 測試策略、§15.2 第三項）

相關文件：[2026-08-27-astro-migration-design.md](../specs/2026-08-27-astro-migration-design.md)（TypeScript 版本鎖定原因、詳細頁零 JS 的來歷）、[2026-08-22-ui-routes-decisions.md](../specs/2026-08-22-ui-routes-decisions.md)（第一份 UI 計畫的 21 條裁決）

---

## Global Constraints

以下每一條都是全計畫適用，每個任務的要求都隱含包含這一節。

- TypeScript 版本鎖定 `^6.0.3`。不得升級到 7.x，`astro check` 在 TS 7 之下完全無法執行。
- `strict: true` 與 `noUncheckedIndexedAccess: true` 必須維持開啟。
- **不得修改 `lib/` 底下任何檔案。** 金額邏輯、資格判定、房價邊界都已備齊且有測試。
- **金額邏輯一律呼叫 `lib/subsidy/stay.ts` 的 `calcStaySubsidy`。** 不得自己組「有無合格平日」乘「生日券可否使用」的 2×2，也不得直接呼叫 `calcSubsidy` 或 `calcBirthdayOnly`。
- **使用者輸入的房價一律先過 `lib/subsidy/rate.ts` 的 `parseNightlyRate`。** 不得自己寫數字驗證。
- 既有 345 個 `bun test` 測試必須全綠。
- `bun run typecheck`（`tsc --noEmit && astro check`）必須 exit 0。
- **島嶼一律 vanilla TypeScript。** 不得引入 React、Preact、Vue、Svelte、Alpine 或任何前端框架，也不得引入狀態管理套件。
- 所有 import 走 `@/` alias，包含同目錄的 import。不得使用 `./` 或 `../` 相對路徑。（`lib/` 內部沿用它現有的相對路徑寫法，本計畫不動 `lib/`。）
- **不得使用破折號當句中停頓。** 包含「——」、「—」、「–」與半形的「 - 」。改用兩句話、逗號、冒號或括號。此條適用於程式註解、commit message、文件與畫面文案。
- 要清掉 `dist/` 重 build 時用 `mv` 搬走，不要用 `rm -rf`（本 repo 的權限系統會擋）。
- 畫面必須保留 spec §8.4 要求的標示：顯示公告房價的地方要有「以公告最低房價估算，實際房價依旅宿公告為準」這句話。
- 本站不對任何一家旅宿的補助資格做保證（spec §10.3）。試算器的文案不得寫成「你可以領到 X 元」，要寫成估算。

---

## 本計畫已預先裁決的八件事

實作時照做，不要重新討論。每條都附上理由，因為理由比結論更禁得起質疑。

**零、試算器放在 `src/components/subsidy/`。**
spec §13 的模組邊界表格指定這個路徑（「`src/components/subsidy/` 試算器，依賴 `lib/subsidy/`」）。不要另開 `src/islands/`。

**一、島嶼分成純函式層與 DOM 層兩個檔案。**
`form-model.ts` 不碰 DOM，所以可以用 `bun test` 測到每一條分支；`SubsidyCalculator.astro` 的 `<script>` 只剩讀表單、呼叫、寫回三件事。這是唯一能讓試算器的顯示邏輯有單元測試的切法。

**二、`astro.config.mjs` 要加 `vite.build.assetsInlineLimit: 0`。**
實測（見下節「已量測的事實」第一與第二條）：Astro 預設會把小的 `<script>` **內嵌進 HTML**，不產生獨立檔案。內嵌等於每頁複製一份，4,288 頁就是複製 4,288 份，而且瀏覽器無法跨頁快取。設成 0 之後變成 `dist/_astro/` 底下一個共用檔案，兩個不同頁面引用到同一個網址。

**三、日期字串一律用本地日曆日解析，不得用 `new Date('2026-09-06')`。**
`lib/subsidy/eligible-nights.ts` 的 `toDateKey` 讀的是 `getFullYear` / `getMonth` / `getDate`，也就是本地日期。而 `new Date('2026-09-06')` 會被解析成 UTC 午夜，使用者若在 UTC 以西的時區，整段住宿會往前挪一天，星期幾跟著錯，折抵金額就錯。這是會算錯金額的路徑，不是理論問題。

**四、地區（一般／離島）永遠是可切換的 radio，不做成唯讀。**
詳細頁會依該家旅宿的 `isOffshore` 預選，但使用者仍可切換。理由是只有一條程式路徑，沒有隱藏狀態。代價是使用者可以在非離島旅宿的頁面切到離島而得到不適用該家的數字，這由「這是估算」的文案承擔。

**五、詳細頁的零 JS 斷言改寫成三條可量測的界線，不再是「零個 JS」。**
spec §9.3 要求詳細頁有帶入該家房價的試算器，試算器要能輸入就一定要 JS，這與 Astro 遷移留下的「詳細頁零 JS」斷言直接衝突。改寫後擋的還是同一件事（有人讓 4,288 頁載入不該載入的東西）：外部 chunk 最多一個且檔名必須是試算器的、chunk 位元組數有上限、不得有內嵌的 module script。

**六、e2e 測試檔名用 `*.e2e.ts`，不用 `*.spec.ts`。**
`bun test` 預設會把 `*.spec.ts` 當成自己的測試檔抓進去跑，而 Playwright 的 test API 在 `bun test` 底下不存在，整批會失敗。`.e2e.ts` 不在 bun 的預設比對範圍內。

**七、不把 e2e 加進 CI。**
本 repo 目前沒有 git remote（`git remote -v` 無輸出），唯一的 workflow 是手動觸發的 `daily-pipeline.yml`，沒有任何 push 或 PR 觸發的 workflow。現在加進去不會執行。等有 remote 之後再補，這件事寫進本計畫的驗收表格當成已知缺口。

**八、日期欄位不預填，也不設 `min` / `max`。**
預填日期會被讀成推薦某個住宿日；`min` / `max` 在部分瀏覽器只是建議值，擋不住手動輸入，而 `form-model.ts` 本來就必須處理活動期間外的日期。把這條規則收在一個地方比分散在兩個地方可靠。

---

## 已量測的事實（2026-08-27，本次 session 實測）

**設計若與這些數字衝突，以數字為準。** 每一條都是在本 repo 上跑出來的，不是估計。

| 事實 | 結果 | 影響 |
| --- | --- | --- |
| Astro 預設如何處理 `<script>` | **內嵌進 HTML**。一個 import `lib/subsidy/stay.ts` 的 script 產出 3,116 bytes 壓縮後的 JS，直接寫在頁面裡，`dist/_astro/` 底下**沒有**任何 `.js` 檔 | 裁決二 |
| 加上 `vite.build.assetsInlineLimit: 0` | 變成 `dist/_astro/Probe.astro_astro_type_script_index_0_lang.<hash>.js`，3,106 bytes，頁面改成 `<script type="module" src="...">` | 裁決二、Task 2 |
| 兩個不同頁面用同一個含 `<script>` 的元件 | **共用同一個 chunk**，兩頁引用到完全相同的網址。每頁的邊際成本只有那個 `<script src>` 標籤，約 75 bytes | 裁決二、Task 5 |
| `astro check` 是否檢查 `<script>` 裡的 TypeScript | **會**。刻意塞一個不存在的欄位進 `StayInput`，回報 `ts(2353)` 並 exit 1 | Task 1、Task 2 |
| `assetsInlineLimit: 0` 對 CSS 的影響 | 無。CSS 仍是 `dist/_astro/BaseLayout.<hash>.css` 外部檔案，9,373 bytes | Task 2 |
| 現有量測腳本的零 JS 斷言 | 用 `/["'(]\/_astro\/([^"')\s\\]+)/g` 比對，**抓不到內嵌的 script**。內嵌 3,116 bytes 進頁面時它照樣回報「引用的 JS：0 個」 | 裁決五、Task 5 |
| `data/index.json` 大小 | 原始 1,330,908 bytes，gzip 148,388 bytes（145 KB） | 確認 spec §3 表格的 144KB 仍成立 |
| leaflet、leaflet.markercluster、@playwright/test | **都沒有安裝** | Task 6 |
| git remote | 無 | 裁決七 |

### `calcStaySubsidy` 的實測輸出（Task 1 的測試期望值來源）

以下每一組都是實際跑 `calcStaySubsidy` 得到的結果，**不是推算的**。2026 年的星期也一併實測：9/6 是週日、9/10 是週四、9/11 是週五、9/13 是週日、12/2 是週三。

| 輸入 | 輸出 |
| --- | --- |
| 一般地區、1800 元、9/13 入住 9/15 退房、無生日券 | `available: true`、`basis: 'weekday'`、`payableNights: 2`、第 1 晚折 800 自付 1000、第 2 晚折 1200 自付 600、`totalDiscount: 2000`、`totalPaid: 1600` |
| 同上但**有**生日券 | 生日券落在第 1 晚（餘裕 1000 比第 2 晚的 600 大），第 1 晚折 800+1000=1800 自付 0，`totalDiscount: 3000`、`totalPaid: 600` |
| 一般地區、1800 元、**9/6** 入住 9/8 退房、有生日券 | `totalDiscount: 2000`，**生日券沒有生效**。生日券活動 9/10 才開始，9/6 與 9/7 兩晚都在期間外 |
| 離島、3000 元、9/13 入住 9/15 退房、無生日券 | 第 1 晚折 1000、第 2 晚折 1500，`totalDiscount: 2500`、`totalPaid: 3500` |
| 一般地區、1800 元、9/11（週五）入住 9/12 退房 | `available: false`、`reason: 'no-eligible-night'` |
| 一般地區、1800 元、9/25 入住 9/27 退房 | `available: false`、`reason: 'no-eligible-night'`。落在 9/25 至 9/28 的中秋連假 |
| 一般地區、1800 元、12/2 入住 12/3 退房、有生日券 | `available: true`、`basis: 'birthday-only'`、`payableNights: 0`、`ineligibleNights: 1`、生日券折 1200、`totalDiscount: 1200`、`totalPaid: 600` |
| 一般地區、1800 元、9/6 入住 **9/10** 退房、無生日券 | `qualifyingNights: 4`、`payableNights: 2`、`unusedQualifyingNights: 2`、`totalDiscount: 2000` |
| 一般地區、**500** 元、9/13 入住 9/15 退房 | 每晚折抵被實際房價壓住，兩晚各折 500 自付 0，`totalDiscount: 1000`、`totalPaid: 0` |
| 一般地區、**`'1,800'`**（帶逗號的字串）、9/13 入住 9/15 退房 | 與 1800 相同，`totalDiscount: 2000`。`parseNightsRate` 會去掉逗號 |
| 一般地區、**`'0'`**、9/13 入住 9/15 退房 | `available: false`、`reason: 'invalid-rate'` |

### 既有介面（Task 1 與 Task 2 直接消費，不得改動）

```ts
// lib/subsidy/stay.ts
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
      basis: 'weekday' | 'birthday-only'
      nights: WeekdayNights
      breakdown: SubsidyBreakdown
    }

export function calcStaySubsidy(input: StayInput): StaySubsidy

// lib/subsidy/eligible-nights.ts
export type WeekdayNights = {
  qualifyingNights: number
  payableNights: 0 | 1 | 2
  ineligibleNights: number
  unusedQualifyingNights: number
}
export const WEEKDAY_WINDOW: { start: '2026-09-01'; end: '2026-11-30' }
export const BIRTHDAY_WINDOW: { start: '2026-09-10'; end: '2026-12-31' }
export const EXCLUDED_RANGES: ReadonlyArray<{ start: string; end: string; label: string }>

// lib/subsidy/calc.ts
export type NightBreakdown = {
  night: 1 | 2
  rate: number
  weekdayDiscount: number
  birthdayDiscount: number
  discount: number
  paid: number
}
export type SubsidyBreakdown = {
  nights: NightBreakdown[]
  totalDiscount: number
  totalPaid: number
}

// lib/subsidy/rate.ts
export function parseNightlyRate(input: unknown): number | null

// lib/subsidy/format-window.ts
export function formatDate(isoDate: string, includeYear: boolean): string
export function formatWindow(window: { readonly start: string; readonly end: string }): string
// formatWindow(WEEKDAY_WINDOW) === '2026/9/1 至 11/30'
// formatWindow(BIRTHDAY_WINDOW) === '2026/9/10 至 12/31'
```

---

## File Structure

| 檔案 | 動作 | 責任 |
| --- | --- | --- |
| `src/components/subsidy/format-excluded-range.ts` | 建立 | 把一筆 `EXCLUDED_RANGES` 格式化成顯示文字。從 `ProgrammeRules.astro` 抽出，讓它與試算器共用同一份格式化邏輯 |
| `src/components/subsidy/format-excluded-range.test.ts` | 建立 | 上者的測試 |
| `src/components/subsidy/form-model.ts` | 建立 | 無 DOM 的純函式：解析日期、組 `StayInput`、把 `StaySubsidy` 轉成要顯示的文字 |
| `src/components/subsidy/form-model.test.ts` | 建立 | 上者的測試，期望值來自本文件實測表格 |
| `src/components/subsidy/SubsidyCalculator.astro` | 建立 | 試算器島嶼。唯一碰 DOM 的檔案 |
| `src/components/ProgrammeRules.astro` | 修改 | 改用抽出的 `formatExcludedRange`，刪掉本地那份 |
| `src/pages/subsidy.astro` | 修改 | 掛上獨立試算器（不帶房價） |
| `src/components/HotelDetail.astro` | 修改 | 掛上帶該家房價與離島狀態的試算器 |
| `astro.config.mjs` | 修改 | 加 `vite.build.assetsInlineLimit: 0` |
| `scripts/measure-build-output.ts` | 修改 | 零 JS 斷言改寫成三條界線，另加 `/about` 的零 JS 斷言 |
| `package.json` | 修改 | 加 `preview` 與 `test:e2e` script、`@playwright/test` devDependency |
| `playwright.config.ts` | 建立 | Playwright 設定，`testMatch` 指向 `*.e2e.ts` |
| `tests/e2e/subsidy-calculator.e2e.ts` | 建立 | 兩條冒煙測試 |
| `.gitignore` | 修改 | 加 Playwright 的產出目錄 |
| `lib/**` | **不動** | 金額邏輯、資格判定、房價邊界已備齊 |

---

## Task 1: `form-model.ts` 純函式與測試

**Files:**
- Create: `src/components/subsidy/format-excluded-range.ts`
- Create: `src/components/subsidy/format-excluded-range.test.ts`
- Create: `src/components/subsidy/form-model.ts`
- Create: `src/components/subsidy/form-model.test.ts`
- Modify: `src/components/ProgrammeRules.astro`（刪掉本地的 `formatExcludedRange`，改 import）

**Interfaces:**
- Consumes: `lib/subsidy/stay.ts` 的 `calcStaySubsidy`、`lib/subsidy/rate.ts` 的 `parseNightlyRate`、`lib/subsidy/eligible-nights.ts` 的 `WEEKDAY_WINDOW` / `BIRTHDAY_WINDOW` / `EXCLUDED_RANGES`、`lib/subsidy/format-window.ts` 的 `formatDate` / `formatWindow`
- Produces:
  ```ts
  // src/components/subsidy/format-excluded-range.ts
  export type ExcludedRange = { readonly start: string; readonly end: string; readonly label: string }
  export function formatExcludedRange(range: ExcludedRange): string

  // src/components/subsidy/form-model.ts
  export type CalculatorInput = {
    checkIn: string
    checkOut: string
    nightlyRate: string
    isOffshore: boolean
    hasBirthdayVoucher: boolean
  }
  export type CalculatorView =
    | { kind: 'incomplete'; message: string }
    | { kind: 'unavailable'; message: string }
    | { kind: 'result'; headline: string; lines: readonly string[]; note: string }
  export function parseLocalDate(value: string): Date | null
  export function buildCalculatorView(input: CalculatorInput): CalculatorView
  ```

- [ ] **Step 1: 建立 `format-excluded-range.ts`**

這一步先把 `ProgrammeRules.astro` 裡的私有函式抽出來，因為 `form-model.ts` 的錯誤訊息要用到同一份格式，複製一份就會出現第二個真實來源。

```ts
import { formatDate } from '@/lib/subsidy/format-window'

export type ExcludedRange = { readonly start: string; readonly end: string; readonly label: string }

/**
 * 把一筆排除連假格式化成頁面顯示用的文字，直接從 EXCLUDED_RANGES 推導。
 * EXCLUDED_RANGES 同時也是 isEligibleNight 判斷資格用的那份資料，官方調整
 * 連假日期時這裡會自動跟著變，不會出現頁面顯示與判斷邏輯各講各的情況。
 */
export function formatExcludedRange(range: ExcludedRange): string {
  return `${formatDate(range.start, false)} 至 ${formatDate(range.end, false)}（${range.label}）`
}
```

- [ ] **Step 2: 寫 `format-excluded-range.test.ts`**

```ts
import { describe, expect, it } from 'bun:test'
import { EXCLUDED_RANGES } from '@/lib/subsidy/eligible-nights'
import { formatExcludedRange } from '@/src/components/subsidy/format-excluded-range'

describe('formatExcludedRange', () => {
  it('should render a range as month/day pairs with the holiday label', () => {
    const result = formatExcludedRange({ start: '2026-09-25', end: '2026-09-28', label: '中秋' })

    expect(result).toBe('9/25 至 9/28（中秋）')
  })

  it('should format every officially excluded range without throwing', () => {
    const results = EXCLUDED_RANGES.map(formatExcludedRange)

    expect(results.length).toBe(EXCLUDED_RANGES.length)
    expect(results.every((line) => line.includes(' 至 '))).toBe(true)
  })
})
```

- [ ] **Step 3: 跑測試確認通過**

Run: `bun test src/components/subsidy/format-excluded-range.test.ts`
Expected: 2 pass

- [ ] **Step 4: `ProgrammeRules.astro` 改用抽出的函式**

把 frontmatter 裡的 `type ExcludedRange = ...` 與 `function formatExcludedRange(...) { ... }` 兩段整個刪掉，包含那段註解（註解隨函式搬到新檔案，不留兩份），改成 import。

改完之後 frontmatter 應該是這樣：

```astro
---
import { BIRTHDAY_WINDOW, EXCLUDED_RANGES, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatWindow } from '@/lib/subsidy/format-window'
import { formatExcludedRange } from '@/src/components/subsidy/format-excluded-range'

const excludedRanges = EXCLUDED_RANGES.map(formatExcludedRange).join('、')
---
```

注意 `formatDate` 不再需要 import，`formatWindow` 仍然需要。template 部分完全不動。

- [ ] **Step 5: 寫 `form-model.test.ts` 的日期解析測試（先失敗）**

```ts
import { describe, expect, it } from 'bun:test'
import { parseLocalDate } from '@/src/components/subsidy/form-model'

describe('parseLocalDate', () => {
  it('should build a date in the local calendar, not UTC midnight', () => {
    const result = parseLocalDate('2026-09-13')

    expect(result).not.toBeNull()
    expect(result!.getFullYear()).toBe(2026)
    expect(result!.getMonth()).toBe(8)
    expect(result!.getDate()).toBe(13)
  })

  it('should reject a calendar date that does not exist', () => {
    expect(parseLocalDate('2026-02-31')).toBeNull()
  })

  it('should reject an empty string', () => {
    expect(parseLocalDate('')).toBeNull()
  })

  it('should reject a date without zero padding', () => {
    expect(parseLocalDate('2026-9-6')).toBeNull()
  })
})
```

第三個測試的理由：`<input type="date">` 沒填時 `FormData` 拿到的是空字串，這是最常走到的分支。

- [ ] **Step 6: 跑測試確認失敗**

Run: `bun test src/components/subsidy/form-model.test.ts`
Expected: FAIL，訊息類似 `Cannot find module '@/src/components/subsidy/form-model'`

- [ ] **Step 7: 實作 `parseLocalDate`**

建立 `src/components/subsidy/form-model.ts`，先只寫這個函式：

```ts
/**
 * 把 YYYY-MM-DD 解析成本地日曆日的 Date。
 *
 * 不能用 new Date('2026-09-13')：那會被解析成 UTC 午夜，而
 * lib/subsidy/eligible-nights.ts 的 toDateKey 讀的是本地日期
 * （getFullYear、getMonth、getDate）。使用者若在 UTC 以西的時區，整段住宿會
 * 往前挪一天，星期幾跟著錯，折抵金額就錯。這是會算錯金額的路徑。
 */
export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value)

  if (match === null) {
    return null
  }

  const [, rawYear, rawMonth, rawDay] = match

  if (rawYear === undefined || rawMonth === undefined || rawDay === undefined) {
    return null
  }

  const year = Number(rawYear)
  const month = Number(rawMonth)
  const day = Number(rawDay)
  const date = new Date(year, month - 1, day)

  // 2026-02-31 這種不存在的日期會被 Date 靜靜滾到 3 月 3 日，這裡擋掉。
  // 靜靜滾動的後果是使用者選了一個不存在的日期卻拿到某個真實日期的金額。
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  return date
}
```

- [ ] **Step 8: 跑測試確認通過**

Run: `bun test src/components/subsidy/form-model.test.ts`
Expected: 4 pass

- [ ] **Step 9: 加上 `buildCalculatorView` 的測試（先失敗）**

把以下內容**追加**到 `src/components/subsidy/form-model.test.ts`。import 那行要改成同時帶入兩個函式。

```ts
import { buildCalculatorView } from '@/src/components/subsidy/form-model'

const BASE_INPUT = {
  checkIn: '2026-09-13',
  checkOut: '2026-09-15',
  nightlyRate: '1800',
  isOffshore: false,
  hasBirthdayVoucher: false,
}

describe('buildCalculatorView', () => {
  it('should ask for dates when either date is missing', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, checkIn: '' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('入住日')
  })

  it('should reject a checkout that is not after the checkin', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, checkOut: '2026-09-13' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('退房日')
  })

  it('should ask for a rate when the rate is zero', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '0' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('房價')
  })

  it('should accept a rate typed with a thousands separator', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '1,800' })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
  })

  it('should report two payable weekday nights for a Sunday to Tuesday stay', () => {
    const result = buildCalculatorView(BASE_INPUT)

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
    expect(result.kind === 'result' && result.headline).toContain('1,600 元')
  })

  it('should stack the birthday voucher on top of the weekday discount', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, hasBirthdayVoucher: true })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('3,000 元')
  })

  it('should not apply the birthday voucher before its programme window opens', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-06',
      checkOut: '2026-09-08',
      hasBirthdayVoucher: true,
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
  })

  it('should use the offshore caps when the stay is offshore', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '3000', isOffshore: true })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,500 元')
  })

  it('should report no payable night for a Friday stay', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-11',
      checkOut: '2026-09-12',
    })

    expect(result.kind).toBe('unavailable')
  })

  it('should report no payable night for a stay inside an excluded holiday', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-25',
      checkOut: '2026-09-27',
    })

    expect(result.kind).toBe('unavailable')
    expect(result.kind === 'unavailable' && result.message).toContain('中秋')
  })

  it('should fall back to the birthday voucher in December when weekday nights have ended', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-12-02',
      checkOut: '2026-12-03',
      hasBirthdayVoucher: true,
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('1,200 元')
    expect(result.kind === 'result' && result.lines.some((line) => line.includes('只用得到生日券'))).toBe(true)
  })

  it('should tell the user how many qualifying nights go unpaid', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-06',
      checkOut: '2026-09-10',
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.lines.some((line) => line.includes('2 晚符合平日資格但領不到'))).toBe(true)
  })

  it('should cap each night discount at the actual nightly rate', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '500' })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('1,000 元')
    expect(result.kind === 'result' && result.headline).toContain('自付 0 元')
  })

  it('should always state that the amount is an estimate', () => {
    const result = buildCalculatorView(BASE_INPUT)

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.note).toContain('估算')
  })
})
```

- [ ] **Step 10: 跑測試確認失敗**

Run: `bun test src/components/subsidy/form-model.test.ts`
Expected: FAIL，`buildCalculatorView is not a function` 或 import 失敗

- [ ] **Step 11: 實作 `buildCalculatorView`**

把以下內容加到 `src/components/subsidy/form-model.ts`。**import 那五行要放在檔案最上方**，也就是 Step 7 寫的 `parseLocalDate` 註解之前，不要接在檔案末尾。其餘部分接在 `parseLocalDate` 之後。

```ts
import { BIRTHDAY_WINDOW, EXCLUDED_RANGES, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatWindow } from '@/lib/subsidy/format-window'
import { parseNightlyRate } from '@/lib/subsidy/rate'
import { calcStaySubsidy } from '@/lib/subsidy/stay'
import { formatExcludedRange } from '@/src/components/subsidy/format-excluded-range'

/** 表單的原始輸入。全部是字串或布林，因為它們直接來自 DOM。 */
export type CalculatorInput = {
  /** <input type="date"> 的值，格式為 YYYY-MM-DD。未填時是空字串。 */
  checkIn: string
  checkOut: string
  /** <input type="number"> 的值。使用者可能輸入 1,800 這種帶千分位的寫法。 */
  nightlyRate: string
  isOffshore: boolean
  hasBirthdayVoucher: boolean
}

/**
 * 要顯示的內容。三種而不是兩種：「還沒填完」與「填完了但這個區間領不到」
 * 對使用者是不同的意思，前者要他繼續填，後者要他換日期。合成一種會讓
 * 畫面在使用者剛打開頁面時就顯示「這個區間領不到」。
 */
export type CalculatorView =
  | { kind: 'incomplete'; message: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'result'; headline: string; lines: readonly string[]; note: string }

const MISSING_RATE_MESSAGE = '請填入每晚房價，要是大於 0 的整數。'
const ESTIMATE_NOTE =
  '折抵金額依你填入的每晚房價估算。實際房價，以及這家旅宿是否參與活動，一律以旅宿與交通部觀光署官網公告為準。'

function amount(value: number): string {
  return `${value.toLocaleString('zh-TW')} 元`
}

function noEligibleNightMessage(): string {
  const excluded = EXCLUDED_RANGES.map(formatExcludedRange).join('、')

  return (
    `這個住宿區間沒有可以折抵的晚數。平日住宿獎助只算週日至週四入住的晚數，` +
    `活動期間 ${formatWindow(WEEKDAY_WINDOW)}；生日券獎助的活動期間是 ` +
    `${formatWindow(BIRTHDAY_WINDOW)}。兩個獎助都排除這幾段連假：${excluded}。`
  )
}

function buildNightLine(night: {
  night: 1 | 2
  rate: number
  weekdayDiscount: number
  birthdayDiscount: number
  paid: number
}): string {
  const parts: string[] = []

  if (night.weekdayDiscount > 0) {
    parts.push(`平日折抵 ${amount(night.weekdayDiscount)}`)
  }

  if (night.birthdayDiscount > 0) {
    parts.push(`生日券折抵 ${amount(night.birthdayDiscount)}`)
  }

  return `第 ${night.night} 晚：房價 ${amount(night.rate)}，${parts.join('，')}，自付 ${amount(night.paid)}`
}

export function buildCalculatorView(input: CalculatorInput): CalculatorView {
  const checkIn = parseLocalDate(input.checkIn)
  const checkOut = parseLocalDate(input.checkOut)

  if (checkIn === null || checkOut === null) {
    return { kind: 'incomplete', message: '請選擇入住日與退房日。' }
  }

  if (checkOut.getTime() <= checkIn.getTime()) {
    return { kind: 'incomplete', message: '退房日必須晚於入住日。' }
  }

  if (parseNightlyRate(input.nightlyRate) === null) {
    return { kind: 'incomplete', message: MISSING_RATE_MESSAGE }
  }

  const stay = calcStaySubsidy({
    checkIn,
    checkOut,
    nightlyRate: input.nightlyRate,
    isOffshore: input.isOffshore,
    hasBirthdayVoucher: input.hasBirthdayVoucher,
  })

  if (!stay.available) {
    // invalid-rate 在這裡走不到，上面已經先用 parseNightlyRate 擋過。保留這個
    // 分支是因為 StaySubsidy 的聯集有兩個 reason，漏掉一個會在型別上被當成
    // 已處理，之後 lib 若新增 reason 也不會有任何提示。
    if (stay.reason === 'invalid-rate') {
      return { kind: 'incomplete', message: MISSING_RATE_MESSAGE }
    }

    return { kind: 'unavailable', message: noEligibleNightMessage() }
  }

  const lines: string[] = []

  if (stay.basis === 'birthday-only') {
    lines.push(
      `這個區間沒有可給付的平日晚數，只用得到生日券。平日住宿獎助 ${formatWindow(WEEKDAY_WINDOW)}，` +
        `生日券獎助 ${formatWindow(BIRTHDAY_WINDOW)}，所以 12 月只剩生日券。`,
    )
  }

  for (const night of stay.breakdown.nights) {
    lines.push(buildNightLine(night))
  }

  if (stay.nights.unusedQualifyingNights > 0) {
    lines.push(
      `另有 ${stay.nights.unusedQualifyingNights} 晚符合平日資格但領不到：` +
        `平日住宿獎助每人最多兩晚，而且那兩晚必須連續入住。`,
    )
  }

  if (stay.nights.ineligibleNights > 0) {
    lines.push(
      `這個區間有 ${stay.nights.ineligibleNights} 晚不符合平日資格，可能是週五、週六、連假，或落在活動期間外。`,
    )
  }

  return {
    kind: 'result',
    headline: `最多可折抵 ${amount(stay.breakdown.totalDiscount)}，自付 ${amount(stay.breakdown.totalPaid)}`,
    lines,
    note: ESTIMATE_NOTE,
  }
}
```

- [ ] **Step 12: 跑測試確認通過**

Run: `bun test src/components/subsidy/form-model.test.ts`
Expected: 18 pass（4 條 `parseLocalDate` 加 14 條 `buildCalculatorView`）

- [ ] **Step 13: 跑全部測試與 typecheck**

Run: `bun test`
Expected: 365 pass / 0 fail（原本 345 加上本任務的 20）

Run: `bun run typecheck`
Expected: exit 0，0 errors

- [ ] **Step 14: Commit**

```bash
git add src/components/subsidy/format-excluded-range.ts src/components/subsidy/format-excluded-range.test.ts src/components/subsidy/form-model.ts src/components/subsidy/form-model.test.ts src/components/ProgrammeRules.astro
git commit -m "feat: 加入折抵試算的純函式層與連假格式化共用模組"
```

---

## Task 2: 試算器島嶼與外部 chunk 設定

**Files:**
- Create: `src/components/subsidy/SubsidyCalculator.astro`
- Modify: `astro.config.mjs`

**Interfaces:**
- Consumes: Task 1 的 `buildCalculatorView`、`CalculatorView`、`CalculatorInput`
- Produces: `<SubsidyCalculator rate={number | null} isOffshore={boolean} />`。兩個 prop 都是選填，不給就是「沒有特定旅宿」，房價欄位留空、地區預選一般地區。

- [ ] **Step 1: 先改 `astro.config.mjs`，讓 script 產出外部檔案**

沒有這一步的話島嶼會被內嵌進 4,288 頁的 HTML。整份檔案改成：

```js
import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

// output 預設就是 static，build.format 預設就是 'directory'（產出
// <路徑>/index.html），兩者都與原本 Next.js 的 output: 'export' 加
// trailingSlash: true 行為相同，因此刻意不寫，避免看起來像有選擇過。
export default defineConfig({
  vite: {
    plugins: [tailwindcss()],
    // Astro 預設會把小的 <script> 內嵌進 HTML。實測一個 3.1KB 的島嶼會被
    // 整份寫進每一頁，而詳細頁有 4,288 頁，等於複製 4,288 份且瀏覽器無法
    // 跨頁快取。設成 0 之後改成 dist/_astro/ 底下一個共用檔案，每頁只多
    // 一個約 75 bytes 的 <script src> 標籤。
    // 實測不影響 CSS，CSS 本來就是外部檔案。
    build: { assetsInlineLimit: 0 },
  },
})
```

- [ ] **Step 2: 建立 `SubsidyCalculator.astro`**

```astro
---
import { BIRTHDAY_WINDOW, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatWindow } from '@/lib/subsidy/format-window'

/**
 * 折抵試算器。
 *
 * rate 給了就預先填進房價欄位，isOffshore 給了就預選地區。兩個都選填，因為
 * /subsidy 的獨立試算器沒有特定旅宿。
 *
 * 地區的 radio 在詳細頁也保持可切換，不做成唯讀：只有一條程式路徑、沒有隱藏
 * 狀態。代價是使用者可以在非離島旅宿的頁面切到離島，這由「這是估算」的文案
 * 承擔。
 *
 * 日期欄位刻意不預填也不設 min 與 max。預填會被讀成推薦某個住宿日；min 與 max
 * 在部分瀏覽器只是建議值，而 form-model.ts 本來就必須處理活動期間外的日期，
 * 把這條規則收在一個地方比分散在兩處可靠。
 */
type Props = {
  rate?: number | null
  isOffshore?: boolean
}

const { rate = null, isOffshore = false } = Astro.props

// 0 與 null 都當成未公告，不預填。理由與 lib/subsidy/rate.ts 相同：
// 把 0 填進去會讓使用者以為那是這家的房價。
const prefilledRate = rate !== null && rate > 0 ? `${rate}` : ''
---

<section data-subsidy-calculator>
  <h2>折抵試算</h2>

  <form data-calc-form>
    <p>
      <label>
        入住日
        <input type="date" name="checkIn" />
      </label>
    </p>
    <p>
      <label>
        退房日
        <input type="date" name="checkOut" />
      </label>
    </p>
    <p>
      <label>
        每晚房價（元）
        <input
          type="number"
          name="nightlyRate"
          min="1"
          step="1"
          inputmode="numeric"
          value={prefilledRate}
        />
      </label>
    </p>
    <fieldset>
      <legend>地區</legend>
      <label>
        <input type="radio" name="isOffshore" value="0" checked={!isOffshore} />
        一般地區
      </label>
      <label>
        <input type="radio" name="isOffshore" value="1" checked={isOffshore} />
        離島
      </label>
    </fieldset>
    <p>
      <label>
        <input type="checkbox" name="hasBirthdayVoucher" />
        我有生日券（需中籤）
      </label>
    </p>
  </form>

  <output data-calc-output aria-live="polite">
    <p>請選擇入住日與退房日，並填入每晚房價。</p>
  </output>

  <noscript>
    <p>
      {`試算需要 JavaScript。平日住宿獎助活動期間 ${formatWindow(WEEKDAY_WINDOW)}，一般地區第 1 晚最多折 800 元、第 2 晚最多折 1,200 元，離島為 1,000 元與 1,500 元。生日券獎助活動期間 ${formatWindow(BIRTHDAY_WINDOW)}，每人限一晚、最多折 1,200 元。`}
    </p>
  </noscript>
</section>

<script>
  import {
    buildCalculatorView,
    type CalculatorView,
  } from '@/src/components/subsidy/form-model'

  const root = document.querySelector<HTMLElement>('[data-subsidy-calculator]')
  const form = root === null ? null : root.querySelector<HTMLFormElement>('[data-calc-form]')
  const output = root === null ? null : root.querySelector<HTMLElement>('[data-calc-output]')

  /** FormData 的值可能是 File，這裡只要字串，其餘一律視為未填。 */
  function readString(data: FormData, key: string): string {
    const value = data.get(key)

    return typeof value === 'string' ? value : ''
  }

  /**
   * 用 createElement 加 textContent 組畫面，不用 innerHTML。
   * 這些文字裡有使用者填進來的數字，innerHTML 會多開一條沒必要的注入路徑。
   */
  function renderNodes(view: CalculatorView): Node[] {
    if (view.kind !== 'result') {
      const paragraph = document.createElement('p')
      paragraph.textContent = view.message

      return [paragraph]
    }

    const headline = document.createElement('p')
    headline.textContent = view.headline

    const list = document.createElement('ul')

    for (const line of view.lines) {
      const item = document.createElement('li')
      item.textContent = line
      list.append(item)
    }

    const note = document.createElement('p')
    note.textContent = view.note

    return [headline, list, note]
  }

  function render(): void {
    if (form === null || output === null) {
      return
    }

    const data = new FormData(form)

    const view = buildCalculatorView({
      checkIn: readString(data, 'checkIn'),
      checkOut: readString(data, 'checkOut'),
      nightlyRate: readString(data, 'nightlyRate'),
      isOffshore: readString(data, 'isOffshore') === '1',
      hasBirthdayVoucher: data.get('hasBirthdayVoucher') !== null,
    })

    output.replaceChildren(...renderNodes(view))
  }

  if (form !== null) {
    // 只聽 input 事件。date、number、radio、checkbox 在現代瀏覽器都會發
    // input，再聽 change 只會讓同一次操作重畫兩次。
    form.addEventListener('input', render)

    // 表單沒有 submit 按鈕，但在文字欄位按 Enter 仍會送出並重新載入頁面，
    // 那會清掉使用者剛填的內容。
    form.addEventListener('submit', (event) => {
      event.preventDefault()
    })
  }
</script>
```

- [ ] **Step 3: 跑 typecheck 確認島嶼裡的 TypeScript 也被檢查**

Run: `bun run typecheck`
Expected: exit 0，0 errors

`astro check` 會檢查 `<script>` 裡的程式碼，這一點已實測確認。若這一步報錯，錯在島嶼而不是設定。

- [ ] **Step 4: Commit**

```bash
git add astro.config.mjs src/components/subsidy/SubsidyCalculator.astro
git commit -m "feat: 加入折抵試算器島嶼，並讓島嶼 JS 產出成共用外部檔案"
```

此時試算器還沒被任何頁面掛上，所以 build 產出不會有這個 chunk。這是預期狀態，Task 3 才會掛上去。

---

## Task 3: 把試算器掛上 `/subsidy`

**Files:**
- Modify: `src/pages/subsidy.astro`

**Interfaces:**
- Consumes: Task 2 的 `<SubsidyCalculator />`
- Produces: `/subsidy/` 頁面有一個可用的獨立試算器

- [ ] **Step 1: 加 import**

在 `src/pages/subsidy.astro` 的 frontmatter 裡，`ProgrammeRules` 那行之後加：

```astro
import SubsidyCalculator from '@/src/components/subsidy/SubsidyCalculator.astro'
```

import 順序照現有慣例排：`ApprovedPlatforms`、`OfficialAnnouncementLink`、`ProgrammeRules`、`SubsidyCalculator`。

- [ ] **Step 2: 掛上元件**

把 template 裡這一段：

```astro
    <ProgrammeRules />
    <ApprovedPlatforms />
```

改成：

```astro
    <ProgrammeRules />
    <SubsidyCalculator />
    <ApprovedPlatforms />
```

放在規則之後、平台清單之前，因為使用者先看懂規則再試算，而平台清單是訂房時才需要的資訊。這裡不傳 `rate` 也不傳 `isOffshore`：`/subsidy` 沒有特定旅宿。

- [ ] **Step 3: build 並確認產出了外部 chunk**

```bash
bun run build
ls -l dist/_astro/
grep -o 'src="/_astro/[^"]*"' dist/subsidy/index.html
```

不需要先手動清 `dist/`。已實測 `astro build` 會在 build 前清空輸出目錄（放一個檔案進 `dist/` 再 build，它會消失）。手動 `mv dist dist.old` 反而會在 repo 根目錄留下一個未追蹤的目錄，那是上一份計畫踩過的坑。

Expected: `dist/_astro/` 裡有一個 `SubsidyCalculator.astro_astro_type_script_index_0_lang.<hash>.js`，且 `dist/subsidy/index.html` 引用它。

若 `dist/_astro/` 裡沒有 `.js` 檔而 `dist/subsidy/index.html` 裡出現 `<script type="module">` 後面直接跟著程式碼，代表 Task 2 Step 1 的 `assetsInlineLimit: 0` 沒生效，回頭檢查 `astro.config.mjs`。

- [ ] **Step 4: 確認詳細頁還沒被污染**

```bash
SAMPLE=$(ls dist/hotel | head -1)
grep -c '_astro/[^"]*\.js' "dist/hotel/$SAMPLE/index.html" || echo 0
```

Expected: `0`。此時試算器只掛在 `/subsidy`，詳細頁不該引用它。

- [ ] **Step 5: Commit**

```bash
git add src/pages/subsidy.astro
git commit -m "feat: 補助規則頁掛上獨立折抵試算器"
```

---

## Task 4: 把試算器掛上旅宿詳細頁

**Files:**
- Modify: `src/components/HotelDetail.astro`

**Interfaces:**
- Consumes: Task 2 的 `<SubsidyCalculator rate isOffshore />`
- Produces: `/hotel/[id]/` 頁面的房價區塊底下有帶入該家公告房價與離島狀態的試算器

- [ ] **Step 1: 加 import**

在 `src/components/HotelDetail.astro` 的 frontmatter 最上方，`OfficialLink` 那行之前加：

```astro
import SubsidyCalculator from '@/src/components/subsidy/SubsidyCalculator.astro'
```

改完之後 import 區塊是：

```astro
import OfficialLink from '@/src/components/OfficialLink.astro'
import PromoRaw from '@/src/components/PromoRaw.astro'
import SubsidyCalculator from '@/src/components/subsidy/SubsidyCalculator.astro'
import type { HotelDetail } from '@/lib/types'
```

- [ ] **Step 2: 在房價區塊之後掛上試算器**

把 template 裡的房價 `<section>` 整段：

```astro
  <section>
    <h2>房價</h2>
    {
      hasPrice ? (
        <p>公告最低房價 {hotel.priceLow!.toLocaleString('zh-TW')} 元起</p>
      ) : (
        <p>房價未公告</p>
      )
    }
    <p>以公告最低房價估算，實際房價依旅宿公告為準。</p>
  </section>
```

改成（原本那個 section 完全不動，只在它後面加一個元件）：

```astro
  <section>
    <h2>房價</h2>
    {
      hasPrice ? (
        <p>公告最低房價 {hotel.priceLow!.toLocaleString('zh-TW')} 元起</p>
      ) : (
        <p>房價未公告</p>
      )
    }
    <p>以公告最低房價估算，實際房價依旅宿公告為準。</p>
  </section>

  <SubsidyCalculator rate={hotel.priceLow} isOffshore={hotel.isOffshore} />
```

**不要**刪掉或改寫「以公告最低房價估算，實際房價依旅宿公告為準。」這句。它是 spec §8.4 要求的標示，而且講的是上面那個公告房價，不是試算器的輸入。試算器自己的說明由 `form-model.ts` 的 `ESTIMATE_NOTE` 負責。

`rate` 直接傳 `hotel.priceLow`（型別是 `number | null`），不要在這裡加 `hasPrice` 判斷。`SubsidyCalculator.astro` 內部已經處理 null 與 0，在兩個地方各判斷一次就會出現兩份規則。

- [ ] **Step 3: build 並確認詳細頁引用同一個 chunk**

```bash
bun run build
SAMPLE=$(ls dist/hotel | head -1)
echo "詳細頁："; grep -o 'src="/_astro/[^"]*"' "dist/hotel/$SAMPLE/index.html"
echo "補助頁："; grep -o 'src="/_astro/[^"]*"' dist/subsidy/index.html
echo "_astro 內容："; ls -l dist/_astro/
```

Expected: 兩個頁面印出**完全相同**的 `src`，且 `dist/_astro/` 底下只有一個 `.js` 檔。這證明 chunk 是共用的，不是每種頁面各一份。

若兩個 `src` 不同，代表 chunk 被拆開了，停下來回報，不要自己調 Vite 的 chunk 設定。

- [ ] **Step 4: 記下實測的 chunk 大小**

```bash
ls -l dist/_astro/*.js
```

把位元組數寫進實作報告，Task 5 的預算常數要對照它。

- [ ] **Step 5: 確認 `/about` 沒有 JS**

```bash
grep -c '_astro/[^"]*\.js' dist/about/index.html || echo 0
```

Expected: `0`。`/about` 沒有任何互動，不該有 JS。

- [ ] **Step 6: 確認沒有內嵌的 module script**

```bash
SAMPLE=$(ls dist/hotel | head -1)
grep -o '<script[^>]*>' "dist/hotel/$SAMPLE/index.html"
```

Expected: 只有帶 `src=` 的那一個。若出現不帶 `src` 的 `<script type="module">`，代表有內嵌發生，回頭檢查 `astro.config.mjs`。

- [ ] **Step 7: Commit**

```bash
git add src/components/HotelDetail.astro
git commit -m "feat: 旅宿詳細頁掛上帶入該家房價的折抵試算器"
```

---

## Task 5: 改寫量測腳本的 JS 斷言

**Files:**
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: Task 4 實測到的 chunk 位元組數
- Produces: `bun run measure:build` 會擋下三種退化：詳細頁引用超過一個外部 chunk、chunk 超過位元組上限、頁面出現內嵌的 module script

**背景：為什麼要改。** 現有的斷言是「抽樣的詳細頁引用 0 個 JS」，那是 Astro 遷移的驗收條件。spec §9.3 要求詳細頁有試算器，試算器要能輸入就一定要 JS，兩者直接衝突。而且實測發現現有的正則抓不到內嵌的 script，也就是說它連原本要擋的事都擋不完整。

- [ ] **Step 1: 加入常數與兩個輔助函式**

在 `scripts/measure-build-output.ts` 檔案上方、`const out = ...` 之後，加入：

```ts
/**
 * 詳細頁的 JS 預算。
 *
 * 這裡刻意不再是「零 JS」：spec §9.3 要求詳細頁有帶入該家房價的試算器，
 * 試算器要能輸入就一定要 JS。改成三條可量測的界線，擋的還是同一件事，
 * 也就是有人讓 4,288 頁載入不該載入的東西。
 *
 * 上限設成實測值的兩倍餘裕。超過代表有人把大東西 import 進試算器島嶼，
 * 例如整個 index.json 的型別以外的執行期資料，或第二份計畫的地圖程式庫。
 */
const DETAIL_JS_BUDGET_BYTES = 12 * 1024

/**
 * 允許出現在詳細頁的 chunk 檔名前綴。Astro 用元件檔名當 chunk 名稱，
 * 所以這個前綴等於「詳細頁只能載入試算器島嶼」。第二份計畫的地圖島嶼
 * 若被掛錯位置，檔名會是別的，這條就會擋下來。
 */
const DETAIL_JS_CHUNK_PREFIX = 'SubsidyCalculator.astro'

function listExternalJsAssets(html: string): string[] {
  return [...html.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)]
    .map((match) => match[1])
    .filter((asset): asset is string => asset !== undefined && asset.endsWith('.js'))
}

/**
 * 有內容的內嵌 module script。帶 src 的不算，那是外部 chunk 的引用。
 *
 * 這條要擋的是 Astro 的預設行為：小的 script 會被整份寫進 HTML，而詳細頁有
 * 4,288 頁，內嵌等於複製 4,288 份且瀏覽器無法跨頁快取。
 * astro.config.mjs 的 assetsInlineLimit: 0 關掉了它，這個函式負責確認它
 * 沒有被改回來。
 */
function countInlineModuleScripts(html: string): number {
  return [...html.matchAll(/<script\b([^>]*)>/gu)].filter((match) => {
    const attributes = match[1] ?? ''

    return attributes.includes('type="module"') && !attributes.includes('src=')
  }).length
}
```

- [ ] **Step 2: 換掉舊的零 JS 斷言區塊**

找到現有的這一段（從註解開始，到 `console.log(\`樣本旅宿頁（${sampleHotelDir}）引用的 JS：0 個\`)` 結束）：

```ts
/**
 * 抽樣的旅宿詳細頁不可引用任何 JS。...
 */
const sampleHotelDir = readdirSync(hotelDir).sort()[0]

if (sampleHotelDir === undefined) {
  ...
}

const sampleHtml = readFileSync(join(hotelDir, sampleHotelDir, 'index.html'), 'utf-8')
const sampleJsAssets = [...sampleHtml.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)]
  ...
console.log(`樣本旅宿頁（${sampleHotelDir}）引用的 JS：0 個`)
```

整段換成：

```ts
/**
 * 抽樣的旅宿詳細頁的 JS 界線。刻意是逐頁而非全站的檢查：/subsidy 與第二份
 * 計畫的地圖頁都會合理地載入 JS，全站式的檢查會因為一個完全正確的理由而失敗。
 * 要防的是有人讓詳細頁載入不該載入的東西，那個成本要乘以 4,288 頁。
 */
const sampleHotelDir = readdirSync(hotelDir).sort()[0]

if (sampleHotelDir === undefined) {
  console.error('dist/hotel/ 底下沒有任何目錄，旅宿頁沒有產生')
  process.exit(1)
}

const sampleHtml = readFileSync(join(hotelDir, sampleHotelDir, 'index.html'), 'utf-8')
const inlineModuleScripts = countInlineModuleScripts(sampleHtml)

if (inlineModuleScripts > 0) {
  console.error(
    `旅宿詳細頁有 ${inlineModuleScripts} 個內嵌的 module script。內嵌的 JS 會被複製到` +
      `每一頁，${expectedHotelPages.toLocaleString('zh-TW')} 頁就是複製同樣多份，` +
      `而且瀏覽器無法跨頁快取。檢查 astro.config.mjs 的 vite.build.assetsInlineLimit 是否為 0。`,
  )
  process.exit(1)
}

const sampleJsAssets = listExternalJsAssets(sampleHtml)

if (sampleJsAssets.length > 1) {
  console.error(
    `旅宿詳細頁引用了 ${sampleJsAssets.length} 個 JS chunk：${sampleJsAssets.join('、')}。` +
      `詳細頁只該載入試算器島嶼一個。`,
  )
  process.exit(1)
}

const unexpectedChunks = sampleJsAssets.filter((asset) => !asset.startsWith(DETAIL_JS_CHUNK_PREFIX))

if (unexpectedChunks.length > 0) {
  console.error(
    `旅宿詳細頁引用了不該出現的 chunk：${unexpectedChunks.join('、')}。` +
      `詳細頁只允許前綴為 ${DETAIL_JS_CHUNK_PREFIX} 的 chunk，也就是試算器島嶼。`,
  )
  process.exit(1)
}

const sampleJsBytes = sampleJsAssets.reduce(
  (sum, asset) => sum + statSync(join(out, '_astro', asset)).size,
  0,
)

console.log(
  `樣本旅宿頁（${sampleHotelDir}）的 JS：${sampleJsAssets.length} 個 chunk，` +
    `共 ${(sampleJsBytes / 1024).toFixed(1)}KB（上限 ${(DETAIL_JS_BUDGET_BYTES / 1024).toFixed(0)}KB）`,
)

if (sampleJsBytes > DETAIL_JS_BUDGET_BYTES) {
  console.error(
    `旅宿詳細頁的 JS 共 ${sampleJsBytes.toLocaleString('zh-TW')} bytes，` +
      `超過上限 ${DETAIL_JS_BUDGET_BYTES.toLocaleString('zh-TW')} bytes。` +
      `這個成本要乘以 ${expectedHotelPages.toLocaleString('zh-TW')} 頁的下載與解析。`,
  )
  process.exit(1)
}

/**
 * /about 沒有任何互動，不該有 JS。這條與詳細頁那組分開檢查，因為它擋的是
 * 另一種退化：有人把島嶼掛進 BaseLayout，那會讓每一頁都載入 JS，而詳細頁
 * 那組檢查會因為前綴仍然相符而放過。
 */
const aboutHtml = readFileSync(join(out, 'about', 'index.html'), 'utf-8')
const aboutJsAssets = listExternalJsAssets(aboutHtml)
const aboutInlineScripts = countInlineModuleScripts(aboutHtml)

if (aboutJsAssets.length > 0 || aboutInlineScripts > 0) {
  console.error(
    `/about 引用了 ${aboutJsAssets.length} 個外部 chunk 與 ${aboutInlineScripts} 個內嵌 script。` +
      `這一頁沒有互動，應該是零 JS。島嶼可能被掛進了 BaseLayout。`,
  )
  process.exit(1)
}

console.log('/about 的 JS：0 個')
```

`statSync` 已經在檔案開頭 import 過，不需要再加。

- [ ] **Step 3: 跑量測腳本**

```bash
bun run build
bun run measure:build
```

Expected: 印出樣本旅宿頁的 chunk 數與 KB 數、`/about 的 JS：0 個`、`可行性通過`，exit 0。

把 `dist/ 部署總量` 的數字寫進實作報告。預期會比遷移後的 13.1 MB 略增：多了一個約 5KB 的 chunk，加上約 4,290 個頁面各多一個約 75 bytes 的 `<script src>` 標籤，合計約 0.4 MB。若成長遠超過這個量級，停下來回報。

- [ ] **Step 4: 驗證斷言真的會擋**

把 `DETAIL_JS_BUDGET_BYTES` 暫時改成 `1`，重跑 `bun run measure:build`，確認它 exit 1 並印出超過上限的訊息。然後改回 `12 * 1024`。

一個沒被看過失敗的斷言不算斷言。

- [ ] **Step 5: 跑 typecheck 與全部測試**

Run: `bun run typecheck`
Expected: exit 0

Run: `bun test`
Expected: 365 pass / 0 fail

- [ ] **Step 6: Commit**

```bash
git add scripts/measure-build-output.ts
git commit -m "test: 詳細頁的零 JS 斷言改成 chunk 數、位元組上限與禁止內嵌三條界線"
```

---

## Task 6: Playwright 設定與冒煙測試

**Files:**
- Modify: `package.json`
- Create: `playwright.config.ts`
- Create: `tests/e2e/subsidy-calculator.e2e.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: Task 3 的 `/subsidy` 試算器、Task 4 的詳細頁試算器
- Produces: `bun run test:e2e` 會 build、把 `dist/` 端出來，然後在真的瀏覽器裡驗證兩條路徑

**背景：為什麼檔名不用 `.spec.ts`。** `bun test` 預設會把 `*.spec.ts` 抓進去當自己的測試檔跑，而 Playwright 的 test API 在 `bun test` 底下不存在，整批會失敗。`.e2e.ts` 不在 bun 的預設比對範圍內。

- [ ] **Step 1: 安裝 Playwright 與 Chromium**

```bash
bun add -d @playwright/test
bunx playwright install chromium
```

`playwright install` 會下載瀏覽器（約 150MB），只需要 chromium，不要裝全部三種。

- [ ] **Step 2: 加 package.json 的 script**

在 `scripts` 區塊的 `build` 之後加兩行：

```json
    "preview": "astro preview --port 4321",
    "test:e2e": "playwright test",
```

`preview` 只是把已經 build 好的 `dist/` 端出來，它不會自己 build。port 寫死在 script 裡而不是靠 Playwright 傳參數，這樣人在終端機手動跑 `bun run preview` 時拿到的也是同一個 port。

- [ ] **Step 3: 建立 `playwright.config.ts`**

```ts
import { defineConfig, devices } from '@playwright/test'

/**
 * e2e 測試檔一律用 *.e2e.ts，不用 *.spec.ts：bun test 預設會把 *.spec.ts
 * 抓進去當自己的測試檔跑，而 Playwright 的 test API 在 bun test 底下不存在，
 * 整批會失敗。
 *
 * webServer 的 command 包含 build，因為 astro preview 只是把 dist/ 端出來，
 * 它不會自己 build。少了 build 就會測到上一次的產出，而那正是最難發現的
 * 一種綠燈。
 */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4321',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'bun run build && bun run preview',
    url: 'http://localhost:4321/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
```

`reuseExistingServer: false` 是刻意的：重用一個已經在跑的 server 會跳過 build，測到舊產出。

- [ ] **Step 4: 建立 `tests/e2e/subsidy-calculator.e2e.ts`**

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { IndexEntry } from '@/lib/types'

/**
 * 從 data/index.json 挑一家有公告房價的旅宿，不寫死 id 與房價。
 * data/ 每天由 pipeline 重新產生，寫死的 id 遲早會不存在，而那時的失敗
 * 原因會看起來像試算器壞了。
 */
function pickHotelWithPrice(): IndexEntry {
  const entries = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'index.json'), 'utf-8'),
  ) as IndexEntry[]

  const hotel = entries.find((entry) => entry.priceLow !== null && entry.priceLow > 0)

  if (hotel === undefined) {
    throw new Error('data/index.json 裡找不到任何有公告房價的旅宿')
  }

  return hotel
}

test('補助規則頁的試算器算出平日連住兩晚的折抵金額', async ({ page }) => {
  await page.goto('/subsidy/')

  await page.fill('input[name="nightlyRate"]', '1800')
  await page.fill('input[name="checkIn"]', '2026-09-13')
  await page.fill('input[name="checkOut"]', '2026-09-15')

  // 2026-09-13 是週日、09-14 是週一，兩晚都合格且連續。一般地區房價 1800
  // 的兩晚折抵是 800 加 1200。
  await expect(page.locator('[data-calc-output]')).toContainText('最多可折抵 2,000 元')
  await expect(page.locator('[data-calc-output]')).toContainText('自付 1,600 元')
})

test('旅宿詳細頁的試算器預先填入該家的公告房價', async ({ page }) => {
  const hotel = pickHotelWithPrice()

  await page.goto(`/hotel/${hotel.id}/`)

  await expect(page.locator('input[name="nightlyRate"]')).toHaveValue(`${hotel.priceLow}`)
})
```

若 `@/lib/types` 這個 alias 在 Playwright 底下無法解析，停下來回報，不要改成相對路徑（Global Constraints 要求走 alias）。Playwright 會讀 tsconfig 的 `paths`，理論上可用，但這一點未實測。

- [ ] **Step 5: 加 .gitignore**

在 `.astro/` 那行之後加：

```
test-results/
playwright-report/
blob-report/
/playwright/.cache/
```

- [ ] **Step 6: 跑 e2e**

Run: `bun run test:e2e`
Expected: 2 passed

第一次跑會慢，因為包含一次完整 build（約 5 秒）加上 server 啟動。

- [ ] **Step 7: 確認 `bun test` 沒有把 e2e 檔抓進去**

Run: `bun test`
Expected: 365 pass / 0 fail。檔案數不該包含 `tests/e2e/subsidy-calculator.e2e.ts`。

若 bun 把它抓進去了，會出現 `test is not a function` 之類的錯誤。那代表檔名規則判斷錯誤，停下來回報。

- [ ] **Step 8: 跑 typecheck**

Run: `bun run typecheck`
Expected: exit 0。`tests/` 在 tsconfig 的 `include` 裡，所以 e2e 檔也會被檢查。

- [ ] **Step 9: Commit**

```bash
git add package.json bun.lock playwright.config.ts tests/e2e/subsidy-calculator.e2e.ts .gitignore
git commit -m "test: 加入 Playwright 與折抵試算器的兩條冒煙測試"
```

---

## 驗收標準

| 項目 | 判準 | 怎麼驗 |
| --- | --- | --- |
| `lib/` 未被修改 | `git diff main --stat -- lib/` 無輸出 | 指令 |
| 既有測試全綠 | 365 pass / 0 fail（原 345 加新增 20） | `bun test` |
| typecheck 乾淨 | exit 0、0 errors | `bun run typecheck` |
| 沒有引入前端框架 | `package.json` 的 dependencies 只有 `@tailwindcss/vite`、`astro`、`fflate` | 看檔案 |
| 頁數沒變 | 真實路由頁數仍等於 `1 + 縣市數 + 旅宿數 + 2` | `bun run measure:build` |
| 詳細頁只載入試算器 | 抽樣詳細頁引用 1 個 chunk，前綴為 `SubsidyCalculator.astro` | `bun run measure:build` |
| 詳細頁 JS 在預算內 | chunk 總位元組 ≤ 12KB | `bun run measure:build` |
| 沒有內嵌 module script | 抽樣詳細頁的內嵌 module script 為 0 | `bun run measure:build` |
| `/about` 零 JS | 外部 chunk 0 個、內嵌 0 個 | `bun run measure:build` |
| chunk 是共用的 | `/subsidy/` 與抽樣詳細頁引用完全相同的 `src` | Task 4 Step 3 |
| 金額邏輯沒被重寫 | `src/` 底下沒有任何 `calcSubsidy(` 或 `calcBirthdayOnly(` 的呼叫 | `grep -rn 'calcSubsidy(\|calcBirthdayOnly(' src/` 應無輸出 |
| 房價邊界走 lib | `src/` 底下的數字驗證只透過 `parseNightlyRate` | 看 `form-model.ts` |
| spec §8.4 標示保留 | 詳細頁仍有「以公告最低房價估算，實際房價依旅宿公告為準。」 | `grep -rn '以公告最低房價估算' src/` |
| 試算結果標示為估算 | 每個 `kind: 'result'` 的畫面都帶 `note`，內含「估算」 | `form-model.test.ts` 最後一條 |
| e2e 兩條綠 | 2 passed | `bun run test:e2e` |
| e2e 沒污染 `bun test` | `bun test` 的檔案清單不含 `.e2e.ts` | Task 6 Step 7 |
| 沒有破折號 | `git diff main` 裡沒有「——」、「—」、「–」或半形「 - 」當句中停頓 | 看 diff |
| 已知缺口有記錄 | e2e 未進 CI 這件事寫在本文件裁決七 | 本文件 |

---

## 不在本計畫範圍

以下每一項都是刻意排除，附上理由，這樣之後看到時不會誤以為是漏掉的。

- **地圖、清單、篩選 UI。** 第二份計畫（地圖）的內容。本計畫只做試算器。
- **地圖範圍與縮放層級的 URL 同步（spec §5.2、§15.2 第一項）。** 沒有地圖就沒有範圍可以同步。
- **OpenStreetMap attribution（spec §17、§15.2 第二項）。** 沒有地圖就沒有圖磚，這是有地圖之後的法律標示。
- **日期預填。** 裁決八。預填會被讀成推薦某個住宿日。
- **試算結果同步到 URL。** 沒有人要求可分享試算結果，`lib/filters/url.ts` 也只處理 `FilterState`。YAGNI。
- **照片載入失敗的 `onError` 落回替代圖示（spec §11）。** 詳細頁現在有 JS 了，技術上做得到，但那會讓試算器的 chunk 多背一件無關的事。留給後續計畫單獨處理。
- **把 e2e 加進 CI。** 裁決七。本 repo 沒有 remote，也沒有 push 或 PR 觸發的 workflow，加了不會執行。
- **重跑 pipeline。** `data/` 目前的 `meta.json` 已含 `townCounts`、`matchedByLayer`、`pipelineCommit`，spec §12.4 要求的重跑已在第一份 UI 計畫完成。
- **試算器的視覺樣式。** 本計畫產出的是語意 HTML，Tailwind class 幾乎沒加。整站的視覺處理不在任何現有 spec 裡，是獨立的一件事。
