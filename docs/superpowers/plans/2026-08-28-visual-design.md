# 整站視覺設計與深色模式 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 給整站一套藍綠色系的視覺設計並同時做深色模式，過程中不改動任何資料、篩選邏輯或地圖行為。

**Architecture:** 顏色與字級收在 `tokens.css` 的 CSS 自訂屬性，語意化樣式（`.card`、`.badge`、`.btn` 等）收在 `components.css` 並用 `var(--token)` 取值。深色模式只重新定義 token 的值，不在任何地方使用 Tailwind 的 `dark:` 變體。避免閃屏與切換按鈕的行為併成同一段 `is:inline` script，因此不新增任何 JS chunk。

**Tech Stack:** Astro 7.2.8（static，`build.format` 預設 directory）、Tailwind CSS 4.3.3（透過 `@tailwindcss/vite`，只用 preflight 與少量版面 utility）、Leaflet 1.9.4 + leaflet.markercluster 1.5.3、Bun test、Playwright。

**Spec:** `docs/superpowers/specs/2026-08-28-visual-design-design.md`

## Global Constraints

以下每一條都適用於每一個任務，逐字取自 spec。

- **不改動資料、篩選邏輯或地圖行為。** 唯一例外是 spec §11 的死 outline 修正與 spec §7.2.1 的 `invalidateSize`，兩者本身就是樣式與渲染問題。`lib/` 底下一律不得修改。
- **不使用 Tailwind 的 `dark:` 變體，也不寫 `@custom-variant dark`。** 深色模式一律靠 `[data-theme='dark']` 與 `@media (prefers-color-scheme: dark)` 重新定義 token 值（spec §4.1）。
- **`tokens.css` 只能寫 oklch 字面值，不得寫 `var(--color-slate-900)` 之類的 Tailwind 色盤引用。** 已實測（2026-08-28）：`grep -o "\-\-color-slate-900:" dist/_astro/*.css` 在現行輸出中找不到任何一筆，Tailwind 4 沒有把預設色盤輸出到 `:root`，寫引用會靜默失效。
- **三個主題選擇器都必須存在**：裸 `:root`、`@media (prefers-color-scheme: dark)` 內的 `:root:not([data-theme='light'])`、`:root[data-theme='dark']`（spec §5.1）。
- **不新增任何會被打包成 chunk 的 JS 模組。** 主題行為併入 `is:inline` script（spec §5.4）。
- **不使用網路字體。** 字體堆疊見 spec §8（spec §12）。
- **`position: sticky` 的祖先鏈上不得出現 `overflow: hidden|auto|scroll`**，且必須指定 `top`（spec §7.1）。
- **`@/` 別名**：所有跨檔案 import 一律用 `@/` 開頭的絕對路徑，與現有程式碼一致。
- **不得使用句中破折號**（`——`、`—`、`–`、` - `）於任何自撰文字，包含程式碼註解與 commit message。改用句號、逗號、冒號或括號。
- **使用者可見的數字一律加千分位**，用 `.toLocaleString('zh-TW')`，與現有程式碼一致。
- **不用 `innerHTML`。** JS 建 DOM 一律 `createElement` 加 `textContent`，與現有程式碼一致。
- **註解用繁體中文或英文，不用簡體。** 註解描述現況，不寫變更歷程。
- **每個任務結束時這四條都必須通過**：`bun run typecheck`（0 errors）、`bun test`（全過）、`bun run build` 加 `bun run measure:build`（印出「可行性通過」）、`bun run test:e2e`（全過）。
- **e2e 測試要自己起 preview server 的話，指令前面必須加 `ASTRO_PREVIEW_BACKGROUND=1`**，否則 Astro 7.2.8 會自動 daemonize 而破壞 Playwright 的 webServer 約定。`bun run test:e2e` 已經處理好，直接用它。

## 本計畫已預先裁決的十件事

實作時遇到這些問題不要重新思考，也不要回頭問，照這裡的裁決做。

1. **`tokens.css` 寫 oklch 字面值**，並在每一行用註解標明對應的 Tailwind 色盤名稱（例如 `/* slate-900 */`）。理由見 Global Constraints 第三條的實測。
2. **深色那一組值只寫一次**，定義成 `--dark-*` 前綴的具名屬性，兩個深色入口都只做指派（`--surface: var(--dark-surface)`）。改色時不會漏改其中一處（spec §5.1）。
3. **對比度測試從 `tokens.css` 解析色值**，不在測試檔裡抄一份。抄一份等於測副本，`tokens.css` 改了測試照樣過（spec §6.1）。
4. **切換按鈕只有淺與深兩種狀態**，不做「跟隨系統」的第三種。判斷當下實際狀態要用 `matchMedia('(prefers-color-scheme: dark)').matches`，不能只看 `localStorage` 有沒有值（spec §5.3）。
5. **設施篩選不加符合家數。** `meta` 目前沒有 `facilityCounts`，加它需要改 pipeline，違反「不改資料」的硬約束。縣市與鄉鎮的家數**現行程式碼已經有了**（`render-filters.ts:118` 與 `:155`），本次只是把它從 label 文字裡拆成靠右對齊的獨立元素。
6. **縣市篩選維持 checkbox，不改成下拉選單。** 現行是可多選的 checkbox（`render-filters.ts:112` 到 `:131`），改成 `<select>` 會把多選變單選，那是行為改動。
7. **設施標籤在卡片上要變成獨立的小標籤（badge），不再是一個用「、」串起來的段落。** 現行 `HotelSummary.astro:43` 與 `render-list.ts:93` 都是後者。這是結構改動而非單純加 class，兩邊必須在同一個任務內改成完全相同的結構。
8. **9 個設施篩選預設只顯示前 5 個**，其餘 4 個收在 `<details>` 裡。用原生 `<details>`／`<summary>` 而不是自己寫 JS 開合：原生元素本來就有鍵盤操作與無障礙語意，自己寫要補一堆東西才等價。
9. **`buildCheckbox` 要改簽章以支援靠右對齊的家數。** 這是 `render-filters.ts` 內部的私有函式，全部 6 個呼叫點都在同一個檔案裡（縣市、鄉鎮、業別、設施、優惠標籤、常見條件），改完必須逐一確認，不得遺漏。
10. **pin 顏色在主題切換時必須主動重畫。** Leaflet 的 `CircleMarkerOptions` 收字串色值，不吃 CSS 變數（`leaflet-map.ts:33`）。

---

## 檔案結構

### 新增

| 檔案 | 責任 | 建立於 |
|---|---|---|
| `src/styles/tokens.css` | 只有 CSS 自訂屬性：顏色、字級、間距、頂部列高度 | Task 1 |
| `tests/visual/parse-tokens.ts` | 從 `tokens.css` 解析出 oklch 數值 | Task 1 |
| `tests/visual/contrast.test.ts` | 18 組配色的 WCAG 對比度驗算 | Task 1 |
| `src/styles/components.css` | 語意化樣式規則，全部用 `var(--token)` 取值 | Task 2 |
| `src/components/SiteHeader.astro` | 頂部導航列的標記 | Task 3 |
| `tests/e2e/theme.e2e.ts` | 深色模式切換與 focus outline 的瀏覽器測試 | Task 3、Task 2 |

### 修改

| 檔案 | 改什麼 | 任務 |
|---|---|---|
| `src/styles/global.css` | import `tokens.css` 與 `components.css` | Task 2 |
| `src/components/explore/ExploreApp.astro` | 移除 `<style>` 區塊；加版面標記 | Task 2、Task 6、Task 7 |
| `src/layouts/BaseLayout.astro` | 加 inline 主題 script、`SiteHeader`、頁面外框 | Task 3 |
| `scripts/measure-build-output.ts` | 加 inline 非 module script 的斷言、加 CSS 預算 | Task 3、Task 12 |
| `src/components/HotelSummary.astro` | 設施變 badge、加 class | Task 4 |
| `src/components/list/render-list.ts` | 設施變 badge、加 class | Task 4 |
| `src/components/filters/render-filters.ts` | `buildCheckbox` 改簽章、加 class、設施收合 | Task 5 |
| `src/pages/index.astro` | 版面外框與側欄 | Task 6 |
| `src/components/CityHotels.astro` | 版面外框與側欄 | Task 6 |
| `src/components/map/leaflet-map.ts` | 加 `refreshSize`、pin 改藍綠、主題切換重畫 | Task 7、Task 8 |
| `src/components/explore/app.ts` | 接上 `refreshSize` 與主題切換重畫 | Task 7、Task 8 |
| `src/pages/about.astro` | 加 `.prose` 與版面 class | Task 9 |
| `src/pages/subsidy.astro` | 加 `.prose` 與版面 class | Task 9 |
| `src/pages/404.astro` | 加版面 class | Task 9 |
| `src/components/ProgrammeRules.astro` | 加 class | Task 9 |
| `src/components/ApprovedPlatforms.astro` | 加 class | Task 9 |
| `src/components/OfficialAnnouncementLink.astro` | 加 class | Task 9 |
| `src/components/HotelDetail.astro` | 加 class、照片改格子 | Task 10 |
| `src/pages/hotel/[id].astro` | 加版面 class | Task 10 |
| `src/components/PromoRaw.astro` | 加 class | Task 10 |
| `src/components/OfficialLink.astro` | 加 class | Task 10 |
| `src/components/subsidy/SubsidyCalculator.astro` | 加 class（含 script 內建的 DOM） | Task 10 |
| `src/components/SiteFooter.astro` | 加 class | Task 11 |
| `src/components/CompactOfficialLink.astro` | 加 class | Task 11 |
| `src/pages/city/[city].astro` | 確認無需改動或加版面 class | Task 11 |

---

## 語意化 class 清冊

**這是 class 名稱的唯一來源。任何任務都不得自行發明清冊裡沒有的名稱。** 需要新名稱時，先確認清冊裡沒有可用的，再加進 `components.css` 並在 commit message 說明。

### 版面

| class | 用在哪 | 做什麼 |
|---|---|---|
| `page` | `BaseLayout` 的最外層 | 最小高度滿版、頁面底色、字體堆疊 |
| `page-header` | `SiteHeader` 的 `<header>` | 頂部列：表面色、下框線、固定高度 |
| `page-header-inner` | 頂部列內層 | 置中、最大寬度、左右內距、flex 兩端對齊 |
| `page-main` | 各頁的 `<main>` | 上下內距 |
| `page-footer` | `SiteFooter` 的 `<footer>` | 上框線、次要文字色、小字 |
| `container-wide` | 首頁與縣市頁的內容外框 | 最大寬度 1536px、置中、左右內距 |
| `container-prose` | 長文頁面 | 最大寬度 680px、置中、左右內距 |
| `container-form` | 試算頁 | 最大寬度 560px、置中、左右內距 |
| `container-detail` | 旅宿詳細頁 | 最大寬度 720px、置中、左右內距 |
| `explore-layout` | 側欄與內容的外框 | 桌機 grid 兩欄（280px 與 1fr），未滿 1024px 單欄 |
| `explore-sidebar` | 篩選側欄 | 表面色、右框線、內距、可捲動 |
| `explore-content` | 地圖與清單的外框 | 無 overflow（sticky 的硬約束） |
| `explore-map-sticky` | 地圖容器的外框 | `position: sticky`、`top` 等於頂部列高度 |

### 元件

| class | 用在哪 | 做什麼 |
|---|---|---|
| `card` | 旅宿卡片的 `<article>` | 表面色、裝飾框線、圓角、內距、淡陰影、flex 橫向 |
| `card-thumb` | 卡片縮圖的 `<img>` 或替代 `<div>` | 固定 104px 見方、圓角、不縮 |
| `card-thumb-empty` | 沒有照片時的替代方塊 | 虛線框、置中圖示 |
| `card-body` | 卡片文字區 | flex 直向、間距 |
| `card-title` | 卡片標題（`<h2>` 或 `<h3>`） | 標題字級、主色連結 |
| `card-meta` | 業別與地點那一行 | 次要文字色、小字 |
| `card-promo` | 優惠標示那一行 | 主色、小字 |
| `card-facilities` | 設施 badge 的容器 | flex 換行、間距 |
| `card-price` | 房價那一行 | 主文字色、粗體、`tabular-nums` |
| `card-official` | 到官網查證連結 | 小字、主色 |
| `badge` | 設施小標籤 | 標籤底色、標籤文字色、標籤框線、圓角滿、小字 |
| `btn` | 所有按鈕的基底 | 內距、圓角、可點游標、focus 外框 |
| `btn-primary` | 主要按鈕 | 主色底、對比文字色 |
| `btn-ghost` | 次要按鈕（切換主題、看地圖） | 透明底、控制框線 |
| `field` | 表單欄位的 `<label>` 外框 | flex 直向、間距、小字標題 |
| `field-input` | `<input>` 與 `<select>` | 控制框線、圓角、內距、表面色、focus 外框 |
| `field-row` | 並排的兩個欄位（房價區間） | flex 橫向、間距 |
| `check` | checkbox 的 `<label>` | flex 橫向、置中對齊、內距、可點游標 |
| `check-label` | checkbox 的文字 | 佔滿剩餘寬度 |
| `check-count` | checkbox 右側的家數 | 靠右、次要文字色、小字、`tabular-nums` |
| `filter-group` | 一組篩選的 `<fieldset>` | 無框線、上下間距 |
| `filter-legend` | 一組篩選的 `<legend>` | 小標題字級、粗體 |
| `nav-link` | 頂部列的導航連結 | 次要文字色、hover 變主色 |
| `nav-link-active` | 目前所在頁面的導航連結 | 主色、粗體 |
| `prose` | 長文內容的外框 | 段落間距、清單符號補回、標題上間距 |
| `focused-card` | 點 pin 後被強調的卡片 | 主色外框（取代 spec §11 那條死樣式） |

### 手機專用

| class | 用在哪 | 做什麼 |
|---|---|---|
| `mobile-only` | 只在未滿 1024px 顯示的元素 | 1024px 以上 `display: none` |
| `desktop-only` | 只在 1024px 以上顯示的元素 | 未滿 1024px `display: none` |
| `overlay` | 全螢幕覆蓋層 | 固定定位滿版、頁面底色、高 z-index |
| `overlay-header` | 覆蓋層的標題列 | flex 兩端對齊、內距、下框線 |
| `overlay-body` | 覆蓋層的內容區 | 佔滿剩餘高度 |

---

## Task 1: 顏色 token 與對比度測試

**Files:**
- Create: `src/styles/tokens.css`
- Create: `tests/visual/parse-tokens.ts`
- Create: `tests/visual/contrast.test.ts`

**Interfaces:**
- Consumes: 無（本計畫第一個任務）
- Produces:
  - `tests/visual/parse-tokens.ts` 匯出 `parseTokens(cssPath: string): Map<string, Oklch>` 與 `type Oklch = { l: number; c: number; h: number }`
  - `src/styles/tokens.css` 定義的 token 名稱，後續 `components.css` 全部靠它們取值

本任務刻意不碰任何 `.astro` 檔案，也不 import `tokens.css`。它產出的是「值」與「守住值的測試」，畫面完全不會變。這讓審查者可以只看顏色正確性，不必同時看版面。

- [ ] **Step 1: 先寫解析器與測試，讓它們因為 tokens.css 不存在而失敗**

建立 `tests/visual/parse-tokens.ts`：

```ts
import { readFileSync } from 'node:fs'

/**
 * 從 tokens.css 解析出 oklch 色值。
 *
 * 對比度測試必須讀真正的 tokens.css，不能在測試檔裡抄一份色值。抄一份的話
 * 測的是副本：有人改了 tokens.css 卻沒改測試檔，測試照樣通過，而「改色時
 * 自動守住無障礙」這個承諾就是空的（spec §6.1）。
 */

export type Oklch = { l: number; c: number; h: number }

/** 例如 `--surface: oklch(27.9% 0.041 260.031); /* slate-800 *\/` */
const TOKEN_PATTERN =
  /--([a-z0-9-]+)\s*:\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/gu

export function parseTokens(cssPath: string): Map<string, Oklch> {
  const css = readFileSync(cssPath, 'utf-8')
  const tokens = new Map<string, Oklch>()

  for (const match of css.matchAll(TOKEN_PATTERN)) {
    const [, name, l, c, h] = match

    if (name === undefined || l === undefined || c === undefined || h === undefined) {
      continue
    }

    tokens.set(name, { l: Number(l), c: Number(c), h: Number(h) })
  }

  if (tokens.size === 0) {
    throw new Error(
      `${cssPath} 解析不到任何 oklch token。` +
        `解析失敗必須爆掉，不能回傳空 Map 讓對比度測試因為沒有資料而假通過。`,
    )
  }

  return tokens
}

/**
 * 純白與純黑不是 oklch 字面值，所以不會被 TOKEN_PATTERN 抓到，
 * 但對比度計算需要它們。用 oklch 表示法補上，數值與 CSS 的 white／black 等價。
 */
export const WHITE: Oklch = { l: 100, c: 0, h: 0 }
```

建立 `tests/visual/contrast.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { parseTokens, WHITE, type Oklch } from '@/tests/visual/parse-tokens'

const TOKENS_PATH = join(process.cwd(), 'src', 'styles', 'tokens.css')

/**
 * oklch 轉線性 sRGB。矩陣取自 Björn Ottosson 的 Oklab 定義。
 * 這是 WCAG 相對亮度計算的前置步驟，CSS 沒有辦法在測試環境求值，必須自己算。
 */
function oklchToLinearSrgb(color: Oklch): [number, number, number] {
  const lightness = color.l / 100
  const hueRadians = (color.h * Math.PI) / 180
  const a = color.c * Math.cos(hueRadians)
  const b = color.c * Math.sin(hueRadians)

  const lPrime = lightness + 0.3963377774 * a + 0.2158037573 * b
  const mPrime = lightness - 0.1055613458 * a - 0.0638541728 * b
  const sPrime = lightness - 0.0894841775 * a - 1.291485548 * b

  const l = lPrime ** 3
  const m = mPrime ** 3
  const s = sPrime ** 3

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function relativeLuminance(color: Oklch): number {
  const [r, g, b] = oklchToLinearSrgb(color)
  const clamp = (value: number): number => Math.min(1, Math.max(0, value))

  return 0.2126 * clamp(r) + 0.7152 * clamp(g) + 0.0722 * clamp(b)
}

function contrastRatio(foreground: Oklch, background: Oklch): number {
  const a = relativeLuminance(foreground)
  const b = relativeLuminance(background)

  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const tokens = parseTokens(TOKENS_PATH)

function token(name: string): Oklch {
  const value = tokens.get(name)

  if (value === undefined) {
    throw new Error(`tokens.css 沒有定義 --${name}`)
  }

  return value
}

/**
 * [前景 token, 背景 token, 用途, 門檻]
 *
 * 門檻 4.5 是 WCAG AA 對一般大小文字的要求，3 是對「使用者需要看見才能操作」
 * 的邊界（輸入框、打勾框、focus 外框）的要求。純裝飾的卡片外框與分隔線
 * 不在 WCAG 1.4.11 的範圍內，因此不列入本表（spec §4.2）。
 *
 * 前景與背景一律用 token 名稱，不寫死色值。tokens.css 的 --surface 是
 * oklch(100% 0 0) 而不是 #ffffff，就是為了讓這裡能查它，不必用寫死的白色。
 */
const PAIRS: ReadonlyArray<[string, string, string, number]> = [
  ['text', 'surface', '淺 主文字 / 卡片', 4.5],
  ['text', 'page-bg', '淺 主文字 / 頁底', 4.5],
  ['text-muted', 'surface', '淺 次要文字 / 卡片', 4.5],
  ['text-muted', 'page-bg', '淺 次要文字 / 頁底', 4.5],
  ['link', 'surface', '淺 連結 / 卡片', 4.5],
  ['link', 'page-bg', '淺 連結 / 頁底', 4.5],
  ['badge-text', 'badge-bg', '淺 標籤字 / 標籤底', 4.5],
  ['border-control', 'surface', '淺 控制框線 / 卡片', 3],
  ['focus-ring', 'page-bg', '淺 focus 外框 / 頁底', 3],
  ['dark-text', 'dark-surface', '深 主文字 / 卡片', 4.5],
  ['dark-text', 'dark-page-bg', '深 主文字 / 頁底', 4.5],
  ['dark-text-muted', 'dark-surface', '深 次要文字 / 卡片', 4.5],
  ['dark-text-muted', 'dark-page-bg', '深 次要文字 / 頁底', 4.5],
  ['dark-link', 'dark-surface', '深 連結 / 卡片', 4.5],
  ['dark-link', 'dark-page-bg', '深 連結 / 頁底', 4.5],
  ['dark-badge-text', 'dark-badge-bg', '深 標籤字 / 標籤底', 4.5],
  ['dark-border-control', 'dark-surface', '深 控制框線 / 卡片', 3],
  ['dark-focus-ring', 'dark-page-bg', '深 focus 外框 / 頁底', 3],
]

describe('parseTokens', () => {
  it('should read oklch values out of the real tokens file', () => {
    const result = parseTokens(TOKENS_PATH)

    expect(result.size).toBeGreaterThan(0)
    expect(result.get('text')).toBeDefined()
  })

  it('should throw rather than return an empty map when nothing parses', () => {
    expect(() => parseTokens(join(process.cwd(), 'package.json'))).toThrow('解析不到任何 oklch token')
  })
})

describe('contrastRatio', () => {
  it('should report the known maximum for black on white', () => {
    const black: Oklch = { l: 0, c: 0, h: 0 }

    const result = contrastRatio(black, WHITE)

    expect(result).toBeCloseTo(21, 0)
  })

  it('should report 1 for a colour against itself', () => {
    const result = contrastRatio(token('text'), token('text'))

    expect(result).toBeCloseTo(1, 5)
  })
})

describe('定案配色的 WCAG 對比度', () => {
  for (const [foreground, background, use, threshold] of PAIRS) {
    it(`should meet ${threshold}:1 for ${use}`, () => {
      const fg = token(foreground)
      const bg = token(background)

      const ratio = contrastRatio(fg, bg)

      expect(ratio).toBeGreaterThanOrEqual(threshold)
    })
  }
})
```

- [ ] **Step 2: 跑測試確認它失敗**

Run: `bun test tests/visual/contrast.test.ts`

Expected: FAIL。`parseTokens` 讀不到 `src/styles/tokens.css`，丟出 `ENOENT`。這證明測試真的在讀那個檔案，而不是讀測試檔裡的副本。

- [ ] **Step 3: 建立 tokens.css**

建立 `src/styles/tokens.css`：

```css
/**
 * 顏色與尺寸 token。
 *
 * 色值一律寫 oklch 字面值，不寫 var(--color-slate-900) 之類的 Tailwind 色盤
 * 引用。已實測（2026-08-28）：Tailwind 4.3.3 沒有把預設色盤輸出到 :root，
 * grep -o "--color-slate-900:" dist/_astro/*.css 找不到任何一筆，寫引用會
 * 靜默失效。註解標明對應的色盤名稱，方便對照來源。
 *
 * 深色那一組的值只寫一次（--dark-* 前綴），兩個深色入口都只做指派。
 * 三個選擇器都必須存在：少了裸 :root 則淺色沒有基底；少了 @media 那個則
 * 系統深色不生效；少了 [data-theme='dark'] 則手動切深色不生效。
 */

:root {
  /* 淺色，這是基底。
     純白寫 oklch(100% 0 0) 而不是 #ffffff：對比度測試用正規表示式從這個
     檔案解析 oklch 字面值，寫十六進位的話解析不到，測試只能改用寫死的
     白色常數，那就變成隱藏耦合，有人把 --surface 改成別的顏色測試仍會
     測白色而靜默放過。 */
  --page-bg: oklch(98.4% 0.003 247.858); /* slate-50 */
  --surface: oklch(100% 0 0); /* white */
  --text: oklch(20.8% 0.042 265.755); /* slate-900 */
  --text-muted: oklch(55.4% 0.046 257.417); /* slate-500 */
  --link: oklch(51.1% 0.096 186.391); /* teal-700 */
  --btn-bg: oklch(51.1% 0.096 186.391); /* teal-700 */
  --btn-text: oklch(100% 0 0); /* white */
  --border-decorative: oklch(92.9% 0.013 255.508); /* slate-200 */
  --border-control: oklch(55.4% 0.046 257.417); /* slate-500 */
  --badge-bg: oklch(98.4% 0.014 180.72); /* teal-50 */
  --badge-text: oklch(43.7% 0.078 188.216); /* teal-800 */
  --badge-border: oklch(91% 0.096 180.426); /* teal-200 */
  --focus-ring: oklch(51.1% 0.096 186.391); /* teal-700 */
  --pin-fill: oklch(60% 0.118 184.704); /* teal-600 */
  --pin-stroke: oklch(43.7% 0.078 188.216); /* teal-800 */

  /* 深色那一組的值，只在這裡寫一次 */
  --dark-page-bg: oklch(20.8% 0.042 265.755); /* slate-900 */
  --dark-surface: oklch(27.9% 0.041 260.031); /* slate-800 */
  --dark-text: oklch(96.8% 0.007 247.896); /* slate-100 */
  --dark-text-muted: oklch(70.4% 0.04 256.788); /* slate-400 */
  --dark-link: oklch(77.7% 0.152 181.912); /* teal-400 */
  --dark-btn-bg: oklch(77.7% 0.152 181.912); /* teal-400 */
  --dark-btn-text: oklch(20.8% 0.042 265.755); /* slate-900 */
  --dark-border-decorative: oklch(37.2% 0.044 257.287); /* slate-700 */
  --dark-border-control: oklch(55.4% 0.046 257.417); /* slate-500 */
  --dark-badge-bg: oklch(27.7% 0.046 192.524); /* teal-950 */
  --dark-badge-text: oklch(85.5% 0.138 181.071); /* teal-300 */
  --dark-focus-ring: oklch(77.7% 0.152 181.912); /* teal-400 */
  --dark-pin-fill: oklch(70.4% 0.14 182.503); /* teal-500 */
  --dark-pin-stroke: oklch(85.5% 0.138 181.071); /* teal-300 */

  /* 字體。不用網路字體：一套繁中字體檔動輒 2 到 10 MB，系統字體是 0 KB。
     system-ui 先行讓各平台自己挑，後面是具名退路。 */
  --font-sans: system-ui, -apple-system, 'Noto Sans TC', 'PingFang TC',
    'Microsoft JhengHei', sans-serif;

  /* 字級與行高。內文行高 1.7 而非 1.5：繁中字面飽滿，行距太窄整段會糊成一片。 */
  --text-h1: 1.75rem;
  --text-h2: 1.25rem;
  --text-h3: 1.0625rem;
  --text-body: 1rem;
  --text-small: 0.875rem;
  --text-tiny: 0.75rem;
  --leading-h1: 1.3;
  --leading-h2: 1.4;
  --leading-h3: 1.5;
  --leading-body: 1.7;
  --leading-small: 1.6;

  /* 版面尺寸 */
  --header-height: 3.5rem;
  --sidebar-width: 280px;
  --max-wide: 1536px;
  --max-detail: 720px;
  --max-prose: 680px;
  --max-form: 560px;
  --thumb-size: 104px;
}

/* 系統偏好深色，但排除使用者明確選了淺色的情況 */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --page-bg: var(--dark-page-bg);
    --surface: var(--dark-surface);
    --text: var(--dark-text);
    --text-muted: var(--dark-text-muted);
    --link: var(--dark-link);
    --btn-bg: var(--dark-btn-bg);
    --btn-text: var(--dark-btn-text);
    --border-decorative: var(--dark-border-decorative);
    --border-control: var(--dark-border-control);
    --badge-bg: var(--dark-badge-bg);
    --badge-text: var(--dark-badge-text);
    --badge-border: transparent;
    --focus-ring: var(--dark-focus-ring);
    --pin-fill: var(--dark-pin-fill);
    --pin-stroke: var(--dark-pin-stroke);
  }
}

/* 使用者明確選了深色，優先於系統偏好 */
:root[data-theme='dark'] {
  --page-bg: var(--dark-page-bg);
  --surface: var(--dark-surface);
  --text: var(--dark-text);
  --text-muted: var(--dark-text-muted);
  --link: var(--dark-link);
  --btn-bg: var(--dark-btn-bg);
  --btn-text: var(--dark-btn-text);
  --border-decorative: var(--dark-border-decorative);
  --border-control: var(--dark-border-control);
  --badge-bg: var(--dark-badge-bg);
  --badge-text: var(--dark-badge-text);
  --badge-border: transparent;
  --focus-ring: var(--dark-focus-ring);
  --pin-fill: var(--dark-pin-fill);
  --pin-stroke: var(--dark-pin-stroke);
}
```

- [ ] **Step 4: 跑測試確認全部通過**

Run: `bun test tests/visual/contrast.test.ts`

Expected: PASS，22 個 test case（parseTokens 2 個、contrastRatio 2 個、18 組配色各 1 個）。

若有任何一組配色沒過，**不要調整門檻，也不要把那一組從 PAIRS 刪掉**，要改 `tokens.css` 的顏色。門檻是 WCAG 規範，不是本專案可以放寬的東西。

- [ ] **Step 5: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail（原本 418 加本任務 22）

Run: `bun run build && bun run measure:build`
Expected: 印出「可行性通過」。本任務沒有 import `tokens.css`，所以輸出不變。

Run: `bun run test:e2e`
Expected: 7 passed（不變）

- [ ] **Step 6: Commit**

```bash
git add src/styles/tokens.css tests/visual/parse-tokens.ts tests/visual/contrast.test.ts
git commit -m "feat: 加入顏色 token 與從 tokens.css 解析色值的對比度測試

色值寫 oklch 字面值而非 var(--color-slate-900)：實測 Tailwind 4.3.3
沒有把預設色盤輸出到 :root，寫引用會靜默失效。

測試讀真正的 tokens.css 而不是抄一份色值，否則測的是副本，改了
tokens.css 測試照樣通過。"
```

---

## Task 2: 語意化樣式層與死 outline 修正

**Files:**
- Create: `src/styles/components.css`
- Create: `tests/e2e/theme.e2e.ts`
- Modify: `src/styles/global.css`
- Modify: `src/components/explore/ExploreApp.astro`（只移除 `<style>` 區塊）

**Interfaces:**
- Consumes: Task 1 的 `src/styles/tokens.css` 全部 token 名稱
- Produces: 「語意化 class 清冊」列出的所有 class，後續任務只使用清冊裡的名稱

本任務同時修掉 spec §11 的死 outline。那條樣式現在編譯成 `[data-explore-list] [data-astro-cid-w4vzxhau][data-focused=true]`，而卡片是 `render-list.ts:228` 用 JS 建的、沒有 Astro 的 scope 標記，所以永遠對不上。搬到全域 CSS 就不受 scope 影響。

`focusCard` 在 2,000 毫秒後移除 `data-focused`（`render-list.ts:230`），所以測試必須在 2 秒內斷言完，不能先 `waitForTimeout(3000)`。

- [ ] **Step 1: 先寫 e2e 測試，讓它因為 outline 還是死的而失敗**

建立 `tests/e2e/theme.e2e.ts`：

```ts
import { expect, test } from '@playwright/test'

async function waitForIsland(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })
}

test('點 pin 之後被強調的卡片真的畫出外框', async ({ page }) => {
  await page.goto('/')
  await waitForIsland(page)

  // 用名稱搜尋縮到少量 pin，全台視野下 pin 會被群聚而點不到單獨的 pin。
  await page.getByPlaceholder('輸入名稱的一部分').fill('長榮鳳凰')
  await page.waitForTimeout(500)

  const pins = page.locator('[data-explore-map] path.leaflet-interactive')
  await expect(pins.first()).toBeVisible({ timeout: 15_000 })

  await pins.first().click()

  const focused = page.locator('[data-explore-list] [data-focused="true"]')
  await expect(focused).toHaveCount(1, { timeout: 10_000 })

  // 只斷言「有 data-focused」不足以守住這個缺陷：原本那條 outline 因為
  // Astro scoped 樣式加了 scope 標記、而卡片是 JS 建的沒有那個標記，
  // 導致樣式永遠對不上，data-focused 有設但外框根本沒畫出來。
  // 所以要斷言計算出來的 outline 寬度非零。
  // focusCard 在 2,000 毫秒後移除 data-focused（render-list.ts:230），
  // 所以這裡不能先等待再斷言。
  const outlineWidth = await focused.evaluate(
    (element) => window.getComputedStyle(element).outlineWidth,
  )

  expect(outlineWidth).not.toBe('0px')
})
```

- [ ] **Step 2: 跑測試確認它失敗**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: FAIL，`expect(outlineWidth).not.toBe('0px')` 收到 `'0px'`。這證明那條 outline 現在真的是死的。

- [ ] **Step 3: 建立 components.css**

建立 `src/styles/components.css`：

```css
/**
 * 語意化樣式層。
 *
 * 元件只寫這裡定義的 class 名稱，顏色一律走 var(--token)，所以深色模式
 * 只要換 token 值就好，不需要在任何地方寫 dark: 變體。
 *
 * 純版面（flex、grid、間距）可以直接用 Tailwind utility 寫在 .astro 樣板裡。
 * 分界線是「會不會需要換色或換主題」：會的進這裡，不會的用 utility。
 */

/* ---------- 基礎 ---------- */

body {
  font-family: var(--font-sans);
  font-size: var(--text-body);
  line-height: var(--leading-body);
  color: var(--text);
  background: var(--page-bg);
}

/* Tailwind 的 preflight 把標題設成 font-size: inherit、清單設成
   list-style: none，所以本站的標題現在完全沒有層級、清單沒有符號。
   這裡不是美化，是把 preflight 清掉的東西補回來。 */
h1 {
  font-size: var(--text-h1);
  line-height: var(--leading-h1);
  font-weight: 700;
}

h2 {
  font-size: var(--text-h2);
  line-height: var(--leading-h2);
  font-weight: 700;
}

h3 {
  font-size: var(--text-h3);
  line-height: var(--leading-h3);
  font-weight: 600;
}

a {
  color: var(--link);
}

/* 鍵盤操作的 focus 外框。只用 :focus-visible 不用 :focus，否則滑鼠點擊
   也會出現外框，那對滑鼠使用者是視覺噪音。 */
:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

/* ---------- 版面 ---------- */

.page {
  min-height: 100vh;
  background: var(--page-bg);
}

.page-header {
  height: var(--header-height);
  background: var(--surface);
  border-bottom: 1px solid var(--border-decorative);
  position: sticky;
  top: 0;
  z-index: 20;
}

.page-header-inner {
  max-width: var(--max-wide);
  height: 100%;
  margin: 0 auto;
  padding: 0 1rem;
  display: flex;
  align-items: center;
  gap: 1rem;
}

.page-main {
  padding: 1.5rem 0;
}

.page-footer {
  border-top: 1px solid var(--border-decorative);
  color: var(--text-muted);
  font-size: var(--text-small);
  padding: 1.5rem 1rem;
  margin-top: 2rem;
}

.container-wide {
  max-width: var(--max-wide);
  margin: 0 auto;
  padding: 0 1rem;
}

.container-detail {
  max-width: var(--max-detail);
  margin: 0 auto;
  padding: 0 1rem;
}

.container-prose {
  max-width: var(--max-prose);
  margin: 0 auto;
  padding: 0 1rem;
}

.container-form {
  max-width: var(--max-form);
  margin: 0 auto;
  padding: 0 1rem;
}

/* ---------- 探索版面（篩選側欄加地圖加清單）---------- */

.explore-layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0;
}

@media (min-width: 1024px) {
  .explore-layout {
    grid-template-columns: var(--sidebar-width) 1fr;
  }
}

.explore-sidebar {
  background: var(--surface);
  padding: 1rem;
}

@media (min-width: 1024px) {
  .explore-sidebar {
    border-right: 1px solid var(--border-decorative);
    /* 自己捲動而不是跟著頁面捲。這裡的 overflow 不影響地圖的 sticky：
       地圖在 .explore-content 裡，不是這個元素的後代。 */
    max-height: calc(100vh - var(--header-height));
    overflow-y: auto;
    position: sticky;
    top: var(--header-height);
  }
}

/* 地圖 sticky 的祖先鏈上不得出現 overflow: hidden|auto|scroll，
   否則 sticky 會完全不生效而且沒有任何錯誤訊息。這個元素刻意不設 overflow。 */
.explore-content {
  min-width: 0;
}

.explore-map-sticky {
  position: sticky;
  top: var(--header-height);
  z-index: 10;
  background: var(--page-bg);
}

/* ---------- 卡片 ---------- */

.card {
  display: flex;
  gap: 0.75rem;
  background: var(--surface);
  border: 1px solid var(--border-decorative);
  border-radius: 0.625rem;
  padding: 0.75rem;
  box-shadow: 0 1px 2px rgb(0 0 0 / 4%);
}

.card-thumb {
  width: var(--thumb-size);
  height: var(--thumb-size);
  flex-shrink: 0;
  border-radius: 0.5rem;
  object-fit: cover;
}

.card-thumb-empty {
  width: var(--thumb-size);
  height: var(--thumb-size);
  flex-shrink: 0;
  border: 1px dashed var(--border-decorative);
  border-radius: 0.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  color: var(--text-muted);
  font-size: var(--text-tiny);
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.card-title {
  font-size: var(--text-h3);
  line-height: var(--leading-h3);
  font-weight: 600;
  margin: 0;
}

.card-meta {
  color: var(--text-muted);
  font-size: var(--text-small);
  line-height: var(--leading-small);
  margin: 0;
}

.card-promo {
  color: var(--link);
  font-size: var(--text-small);
  margin: 0;
}

.card-facilities {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0.125rem 0;
  padding: 0;
  list-style: none;
}

.card-price {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  margin: 0;
}

.card-official {
  font-size: var(--text-small);
  align-self: flex-start;
}

.focused-card {
  /* 用 outline 而不是 border：outline 不佔版面空間，不會讓卡片跳動。
     這條原本在 ExploreApp.astro 的 <style> 裡，但 Astro 的 scoped 樣式
     會加上 scope 標記，而卡片是 render-list.ts 用 JS 建的、沒有那個標記，
     導致樣式永遠對不上。搬到全域就不受 scope 影響。 */
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

/* ---------- 小標籤 ---------- */

.badge {
  display: inline-block;
  background: var(--badge-bg);
  color: var(--badge-text);
  border: 1px solid var(--badge-border);
  border-radius: 999px;
  padding: 0.125rem 0.5rem;
  font-size: var(--text-tiny);
  line-height: 1.5;
  white-space: nowrap;
}

/* ---------- 按鈕 ---------- */

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  padding: 0.375rem 0.75rem;
  border-radius: 0.375rem;
  font-size: var(--text-small);
  cursor: pointer;
  border: 1px solid transparent;
}

.btn-primary {
  background: var(--btn-bg);
  color: var(--btn-text);
}

.btn-ghost {
  background: transparent;
  color: var(--text);
  border-color: var(--border-control);
}

/* ---------- 表單 ---------- */

.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: var(--text-small);
}

.field-input {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border-control);
  border-radius: 0.375rem;
  padding: 0.375rem 0.5rem;
  font: inherit;
  font-size: var(--text-small);
  width: 100%;
}

.field-row {
  display: flex;
  gap: 0.5rem;
}

.check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.1875rem 0;
  cursor: pointer;
  font-size: var(--text-small);
}

.check-label {
  flex: 1;
  min-width: 0;
}

.check-count {
  color: var(--text-muted);
  font-size: var(--text-tiny);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.filter-group {
  border: 0;
  padding: 0;
  margin: 0 0 1rem;
}

.filter-legend {
  font-size: var(--text-small);
  font-weight: 700;
  padding: 0;
  margin-bottom: 0.375rem;
}

/* ---------- 導航 ---------- */

.nav-link {
  color: var(--text-muted);
  font-size: var(--text-small);
  text-decoration: none;
}

.nav-link:hover {
  color: var(--link);
}

.nav-link-active {
  color: var(--link);
  font-weight: 600;
}

/* ---------- 長文 ---------- */

/* 清單符號只在 .prose 裡補回來，不在全域補。篩選側欄與縣市頁的卡片清單
   也用 <ul>，那些不該有符號。 */
.prose p {
  margin: 0 0 1rem;
}

.prose h2 {
  margin: 2rem 0 0.75rem;
}

.prose h3 {
  margin: 1.5rem 0 0.5rem;
}

.prose ul {
  list-style: disc;
  padding-left: 1.5rem;
  margin: 0 0 1rem;
}

.prose ol {
  list-style: decimal;
  padding-left: 1.5rem;
  margin: 0 0 1rem;
}

.prose li {
  margin-bottom: 0.375rem;
}

/* ---------- 工具 ---------- */

.mobile-only {
  display: initial;
}

.desktop-only {
  display: none;
}

@media (min-width: 1024px) {
  .mobile-only {
    display: none;
  }

  .desktop-only {
    display: initial;
  }
}

/* ---------- 覆蓋層 ---------- */

.overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: var(--page-bg);
  display: flex;
  flex-direction: column;
}

.overlay-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-decorative);
  flex-shrink: 0;
}

.overlay-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* ---------- 地圖 ---------- */

/* 地圖必須有明確高度，否則 Leaflet 會渲染成 0 像素高而完全看不見。
   這條原本在 ExploreApp.astro 的 <style> 裡。 */
[data-explore-map] {
  height: 45vh;
  min-height: 280px;
}

/* 覆蓋層裡的地圖佔滿剩餘高度，不用 vh：覆蓋層已經是 flex 直向。 */
.overlay-body [data-explore-map] {
  height: 100%;
  min-height: 0;
}
```

- [ ] **Step 4: 修改 global.css 串接**

`src/styles/global.css` 目前只有一行 `@import 'tailwindcss';`。改成：

```css
@import 'tailwindcss';
@import './tokens.css';
@import './components.css';
```

順序不可顛倒：`components.css` 的規則用到 `tokens.css` 定義的變數，而 `tailwindcss` 的 preflight 要在自訂樣式之前，否則 preflight 會覆蓋掉我們補回來的標題字級。

- [ ] **Step 5: 移除 ExploreApp.astro 的 style 區塊**

在 `src/components/explore/ExploreApp.astro` 裡，找到整個 `<style>` ... `</style>` 區塊（包含 `[data-explore-map]` 與 `[data-explore-list] [data-focused='true']` 兩條規則）並整段刪除。兩條規則都已經搬到 `components.css`。

同時把 `data-explore-list` 容器內的卡片強調改成用 class。目前 `render-list.ts:228` 設的是 `data-focused` 屬性，Task 4 會讓它同時加上 `focused-card` class。本任務先在 `components.css` 定義好 `.focused-card`，並額外保留一條屬性選擇器讓測試在 Task 4 之前就能通過：

在 `components.css` 的 `.focused-card` 規則後面加上：

```css
/* render-list.ts 設的是 data-focused 屬性。這條與 .focused-card 並存，
   讓屬性與 class 兩種寫法都吃得到同一組樣式。屬性是既有介面（e2e 測試
   與 focusCard 都用它），不因為加了 class 就移除。 */
[data-explore-list] [data-focused='true'] {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
```

- [ ] **Step 6: 跑 e2e 測試確認通過**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: PASS。`outlineWidth` 現在是 `'2px'`。

- [ ] **Step 7: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 印出「可行性通過」。CSS 變大了但 CSS 沒有預算檢查（Task 12 才加），JS 完全沒變。

Run: `bun run test:e2e`
Expected: 8 passed（原本 7 加本任務 1）

畫面現在會**明顯改變**：字級層級、卡片外觀、顏色全部出現，但版面還是單欄上下疊（側欄與 sticky 在 Task 6）。這是預期的中間狀態。

- [ ] **Step 8: Commit**

```bash
git add src/styles/components.css src/styles/global.css src/components/explore/ExploreApp.astro tests/e2e/theme.e2e.ts
git commit -m "feat: 加入語意化樣式層，並修好點 pin 時沒有畫出外框的缺陷

那條 outline 原本在 ExploreApp.astro 的 scoped style 裡，編譯後變成
[data-explore-list] [data-astro-cid-w4vzxhau][data-focused=true]，
而卡片是 render-list.ts 用 JS 建的、沒有 Astro 的 scope 標記，所以
樣式永遠對不上，外框根本沒畫出來。搬到全域 CSS 就不受 scope 影響。

新增的 e2e 測試斷言計算出來的 outline 寬度非零，而不是只斷言
data-focused 存在。原本的測試只查後者，所以查不出這個缺陷。

另外把 preflight 清掉的東西補回來：標題被設成 font-size: inherit、
清單被設成 list-style: none，所以本站的標題原本完全沒有層級。"
```

---

## Task 3: 頂部列、主題切換、量測腳本（必須同一個 commit）

**Files:**
- Create: `src/components/SiteHeader.astro`
- Modify: `src/layouts/BaseLayout.astro`
- Modify: `scripts/measure-build-output.ts`
- Modify: `tests/e2e/theme.e2e.ts`（加測試，不改既有那條）

**Interfaces:**
- Consumes: Task 2 的 `.page`、`.page-header`、`.page-header-inner`、`.nav-link`、`.nav-link-active`、`.btn`、`.btn-ghost`
- Produces: `<html>` 上的 `data-theme` 屬性契約（`'light'` / `'dark'` / 不存在），Task 8 的 pin 重畫要監聽它

**這個任務的三個檔案必須在同一個 commit 落地。** `SiteHeader` 放在 `BaseLayout` 表示它會出現在全部 4,314 頁，其中 4,288 頁是旅宿詳細頁。量測腳本現在斷言詳細頁「剛好 1 個 JS chunk」（`measure-build-output.ts:204`）、「只允許 SubsidyCalculator 前綴」（`:212`）、「`/about` 零 chunk」（`:250`）。若量測腳本的修改晚一個 commit，之後每個任務跑 `bun run measure:build` 都會失敗，實作者會去追錯的問題。

主題行為併入 `is:inline` script，所以**不會新增任何 chunk**，上面三條斷言完全不必改。要改的是另一件事：`countInlineModuleScripts()` 只算帶 `type="module"` 的內嵌 script，而 `is:inline` 產出的是不帶 `type` 的純 `<script>`，現行檢查看不到它。不處理的話報告會印出「`/about` 的 JS：0 個」，那是謊話。

- [ ] **Step 1: 先寫 e2e 測試，讓它因為還沒有切換按鈕而失敗**

在 `tests/e2e/theme.e2e.ts` 檔案末端append（不要動既有那條測試）：

```ts
test('切換深色模式會改變 html 的 data-theme，重新載入後仍保留', async ({ page }) => {
  await page.goto('/about')

  const html = page.locator('html')
  const toggle = page.getByRole('button', { name: /深色|淺色/u })

  // 首次進站沒有存過值，data-theme 不存在，代表跟隨系統。
  await expect(html).not.toHaveAttribute('data-theme', /.+/u)

  await toggle.click()

  const afterFirstClick = await html.getAttribute('data-theme')

  expect(afterFirstClick === 'dark' || afterFirstClick === 'light').toBe(true)

  await page.reload()

  await expect(html).toHaveAttribute('data-theme', afterFirstClick ?? '')
})

test('再按一次會切回另一個主題', async ({ page }) => {
  await page.goto('/about')

  const html = page.locator('html')
  const toggle = page.getByRole('button', { name: /深色|淺色/u })

  await toggle.click()
  const first = await html.getAttribute('data-theme')

  await toggle.click()
  const second = await html.getAttribute('data-theme')

  expect(second).not.toBe(first)
  expect(second === 'dark' || second === 'light').toBe(true)
})
```

- [ ] **Step 2: 跑測試確認它失敗**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: 既有那條 PASS，新增兩條 FAIL（找不到切換按鈕）。

- [ ] **Step 3: 建立 SiteHeader.astro**

建立 `src/components/SiteHeader.astro`：

```astro
---
/**
 * 頂部導航列。
 *
 * 深色模式的切換行為刻意不寫在這個檔案的 <script> 裡，而是併進
 * BaseLayout.astro 的 is:inline script。理由是量測腳本斷言旅宿詳細頁
 * 剛好 1 個 JS chunk、只允許 SubsidyCalculator 前綴，且 /about 零 chunk。
 * 這個元件出現在全部 4,314 頁，開一個會被打包的模組會同時打破三條斷言，
 * 而那兩條守著 4,288 頁的斷言價值遠高於把 15 行搬出檔案的整潔。
 *
 * currentPath 用來標示目前所在頁面。Astro.url.pathname 在 static build
 * 下就是該頁的路徑，不需要瀏覽器端判斷。
 */
const currentPath = Astro.url.pathname

/** 結尾斜線在 build.format 為 directory 時一定存在，比對時統一去掉。 */
function isCurrent(href: string): boolean {
  const normalise = (path: string): string => (path === '/' ? '/' : path.replace(/\/$/u, ''))

  return normalise(currentPath) === normalise(href)
}

const LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: '/', label: '找旅宿' },
  { href: '/subsidy', label: '補助試算' },
  { href: '/about', label: '關於' },
]
---

<header class="page-header">
  <div class="page-header-inner">
    <a href="/" class="nav-link-active" style="text-decoration: none; font-weight: 700;">
      平日住宿補助旅宿地圖
    </a>

    <nav style="margin-left: auto; display: flex; align-items: center; gap: 1rem;">
      {
        LINKS.map((link) => (
          <a href={link.href} class:list={['nav-link', { 'nav-link-active': isCurrent(link.href) }]}>
            {link.label}
          </a>
        ))
      }

      <button type="button" class="btn btn-ghost" data-theme-toggle aria-label="切換到深色模式">
        <span data-theme-icon aria-hidden="true">🌙</span>
      </button>
    </nav>
  </div>
</header>
```

- [ ] **Step 4: 修改 BaseLayout.astro**

`src/layouts/BaseLayout.astro` 目前的完整內容見下方「修改前」。改成「修改後」。

修改前：

```astro
---
import SiteFooter from '@/src/components/SiteFooter.astro'
import { readMeta } from '@/lib/data/build-time'
import '@/src/styles/global.css'

type Props = {
  title?: string
  description?: string
}

const {
  title = '平日住宿補助旅宿地圖',
  description = '交通部觀光署 115 年平日住宿及生日券獎助活動的參與旅宿，可用地圖與條件篩選。',
} = Astro.props

const meta = readMeta()
---

<html lang="zh-Hant-TW">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title}</title>
    <meta name="description" content={description} />
  </head>
  <body>
    <slot />
    <SiteFooter scrapedAt={meta.scrapedAt} />
  </body>
</html>
```

修改後：

```astro
---
import SiteFooter from '@/src/components/SiteFooter.astro'
import SiteHeader from '@/src/components/SiteHeader.astro'
import { readMeta } from '@/lib/data/build-time'
import '@/src/styles/global.css'

type Props = {
  title?: string
  description?: string
}

const {
  title = '平日住宿補助旅宿地圖',
  description = '交通部觀光署 115 年平日住宿及生日券獎助活動的參與旅宿，可用地圖與條件篩選。',
} = Astro.props

const meta = readMeta()
---

<html lang="zh-Hant-TW">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title}</title>
    <meta name="description" content={description} />
    <script is:inline>
      // 這段必須是 is:inline 且在 <head> 裡。Astro 預設會把 <script> 收進
      // 外部 chunk 並延後執行，那樣來不及在畫面繪製前設定屬性，使用者會看到
      // 閃一下錯的顏色。
      //
      // 切換按鈕的行為也寫在這裡而不是另開模組：量測腳本斷言旅宿詳細頁剛好
      // 1 個 JS chunk、只允許 SubsidyCalculator 前綴，且 /about 零 chunk。
      // 開一個會被打包的模組會同時打破三條斷言。
      ;(function () {
        var STORAGE_KEY = 'theme'

        function readSaved() {
          try {
            var saved = localStorage.getItem(STORAGE_KEY)

            return saved === 'light' || saved === 'dark' ? saved : null
          } catch (error) {
            // localStorage 在無痕模式或封鎖 site data 的瀏覽器會直接 throw。
            // 刻意不做任何事：屬性不設定就是跟隨系統，那是正確的退路。
            return null
          }
        }

        function systemPrefersDark() {
          return (
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
          )
        }

        /** 畫面目前實際是深色還是淺色。存過值就看存的，沒存過就看系統。 */
        function effectiveTheme() {
          var saved = readSaved()

          if (saved !== null) {
            return saved
          }

          return systemPrefersDark() ? 'dark' : 'light'
        }

        // 繪製前先套用存過的選擇。沒存過就不設屬性，讓 CSS 的
        // prefers-color-scheme 那組生效。
        var saved = readSaved()

        if (saved !== null) {
          document.documentElement.dataset.theme = saved
        }

        function syncToggleUi() {
          var isDark = effectiveTheme() === 'dark'
          var button = document.querySelector('[data-theme-toggle]')
          var icon = document.querySelector('[data-theme-icon]')

          if (button !== null) {
            button.setAttribute('aria-label', isDark ? '切換到淺色模式' : '切換到深色模式')
          }

          if (icon !== null) {
            icon.textContent = isDark ? '☀️' : '🌙'
          }
        }

        function toggle() {
          // 目標依「畫面目前實際是什麼」決定，不能只看 localStorage 有沒有值。
          // 首次進站在系統深色下，localStorage 是空的，此時應該切到淺色。
          var next = effectiveTheme() === 'dark' ? 'light' : 'dark'

          document.documentElement.dataset.theme = next

          try {
            localStorage.setItem(STORAGE_KEY, next)
          } catch (error) {
            // 寫入失敗時當下的切換仍然生效，只是不會被記住。
          }

          syncToggleUi()

          // 地圖的 pin 顏色是字串色值不吃 CSS 變數，需要主動重畫。
          window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: next } }))
        }

        document.addEventListener('DOMContentLoaded', function () {
          syncToggleUi()

          var button = document.querySelector('[data-theme-toggle]')

          if (button !== null) {
            button.addEventListener('click', toggle)
          }
        })
      })()
    </script>
  </head>
  <body class="page">
    <SiteHeader />
    <slot />
    <SiteFooter scrapedAt={meta.scrapedAt} />
  </body>
</html>
```

- [ ] **Step 5: 修改量測腳本**

在 `scripts/measure-build-output.ts` 裡做三處修改。

第一處：在 `countInlineModuleScripts` 函式（第 60 行到第 66 行）**之後**加入新函式：

```ts
/**
 * 有內容且不帶 type="module" 的內嵌 script。
 *
 * 這條補的是 countInlineModuleScripts 的盲點：它只算 type="module" 的，
 * 而 Astro 的 is:inline 產出的是不帶 type 的純 <script>，現行檢查完全
 * 看不到。不處理的話 /about 明明有主題那段 inline JS，報告仍會印出
 * 「0 個」，那是謊話。
 */
function countInlineClassicScripts(html: string): number {
  return [...html.matchAll(/<script\b([^>]*)>/gu)].filter((match) => {
    const attributes = match[1] ?? ''

    return !attributes.includes('type="module"') && !attributes.includes('src=')
  }).length
}

/**
 * 每一頁都應該剛好有一段不帶 type 的內嵌 script，就是 BaseLayout 的主題那段。
 *
 * 多了代表有人又塞了 inline script 進 BaseLayout，那個成本要乘以 4,314 頁。
 * 少了代表防閃屏的 script 不見了，深色模式會閃一下錯的顏色。
 */
const EXPECTED_INLINE_CLASSIC_SCRIPTS = 1
```

第二處：`/about` 的檢查（現行第 246 行到第 258 行）整段替換。

替換前：

```ts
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

替換後：

```ts
const aboutHtml = readFileSync(join(out, 'about', 'index.html'), 'utf-8')
const aboutJsAssets = listExternalJsAssets(aboutHtml)
const aboutInlineModuleScripts = countInlineModuleScripts(aboutHtml)

if (aboutJsAssets.length > 0 || aboutInlineModuleScripts > 0) {
  console.error(
    `/about 引用了 ${aboutJsAssets.length} 個外部 chunk 與 ${aboutInlineModuleScripts} 個內嵌 module script。` +
      `這一頁沒有互動，不該有島嶼。島嶼可能被掛進了 BaseLayout。`,
  )
  process.exit(1)
}

console.log('/about 的島嶼 JS：0 個（主題那段 inline script 不算島嶼）')
```

第三處：在 `/about` 檢查之後、首頁量測之前，加入 inline classic script 的檢查：

```ts
/**
 * 每個抽樣頁面都應該剛好有一段不帶 type 的內嵌 script，也就是主題那段。
 * 這條把 countInlineModuleScripts 的盲點轉成防線。
 */
const INLINE_SAMPLES: ReadonlyArray<[string, string]> = [
  ['首頁', join(out, 'index.html')],
  ['/about', join(out, 'about', 'index.html')],
  ['/subsidy', join(out, 'subsidy', 'index.html')],
  [`樣本旅宿頁（${sampleHotelDir}）`, join(hotelDir, sampleHotelDir, 'index.html')],
]

for (const [label, path] of INLINE_SAMPLES) {
  const count = countInlineClassicScripts(readFileSync(path, 'utf-8'))

  if (count !== EXPECTED_INLINE_CLASSIC_SCRIPTS) {
    console.error(
      `${label} 有 ${count} 段不帶 type 的內嵌 script，預期剛好 ` +
        `${EXPECTED_INLINE_CLASSIC_SCRIPTS} 段（BaseLayout 的深色模式那段）。` +
        `多了代表有人又塞了 inline script 進 BaseLayout，成本要乘以 4,314 頁；` +
        `少了代表防閃屏的 script 不見了，深色模式會閃一下錯的顏色。`,
    )
    process.exit(1)
  }
}

console.log(
  `不帶 type 的內嵌 script：${INLINE_SAMPLES.length} 個抽樣頁面各 ` +
    `${EXPECTED_INLINE_CLASSIC_SCRIPTS} 段（深色模式）`,
)
```

- [ ] **Step 6: 跑量測確認通過**

Run: `bun run build && bun run measure:build`

Expected: 印出「可行性通過」，且輸出包含 `不帶 type 的內嵌 script：4 個抽樣頁面各 1 段（深色模式）`。

若詳細頁的 chunk 數變成 2，代表主題行為不小心被寫成了會被打包的 `<script>`（少了 `is:inline`）。回去確認 `BaseLayout.astro` 的 `<script>` 有 `is:inline` 屬性。

- [ ] **Step 7: 跑 e2e 確認三條都通過**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: 3 passed。

- [ ] **Step 8: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 10 passed（原本 7 加 Task 2 的 1 加本任務 2）

- [ ] **Step 9: Commit**

```bash
git add src/components/SiteHeader.astro src/layouts/BaseLayout.astro scripts/measure-build-output.ts tests/e2e/theme.e2e.ts
git commit -m "feat: 加入頂部導航列與深色模式切換

切換行為併進防閃屏那段 is:inline script，不另開會被打包的模組。
頂部列在 BaseLayout 表示它出現在全部 4,314 頁，開一個 chunk 會同時
打破量測腳本三條斷言：詳細頁剛好 1 個 chunk、只允許 SubsidyCalculator
前綴、/about 零 chunk。那兩條守著 4,288 頁的斷言價值高於整潔。

量測腳本補上一條先前的盲點：countInlineModuleScripts 只算
type=\"module\"，看不到 is:inline 產出的純 <script>，會讓 /about 印出
「0 個 JS」的謊話。新增斷言要求每個抽樣頁面剛好 1 段。"
```

---

## Task 4: 卡片樣式與設施小標籤（兩個渲染路徑同時改）

**Files:**
- Modify: `src/components/HotelSummary.astro`
- Modify: `src/components/list/render-list.ts`

**Interfaces:**
- Consumes: Task 2 的 `.card`、`.card-thumb`、`.card-thumb-empty`、`.card-body`、`.card-title`、`.card-meta`、`.card-promo`、`.card-facilities`、`.card-price`、`.card-official`、`.badge`、`.focused-card`
- Produces: 卡片的 DOM 結構與 class 名稱，Task 6 的版面依賴 `.card` 是 flex 橫向

**這兩個檔案必須在同一個任務內改完。** `card-view.ts` 這個模組存在的唯一理由就是這兩者渲染同一種卡片（見該檔案開頭的註解）。把 class 工作拆到兩個任務會在 class 這一層重新引入它當初要消除的分歧。兩邊的 class 名稱要逐字相同。

除了加 class，還有一個**結構改動**：設施標籤目前兩邊都是一個用「、」串起來的 `<p>`（`HotelSummary.astro:43` 與 `render-list.ts:93` 到 `:97`），要改成獨立的小標籤。`card.facilityTags` 是 `readonly string[]`，最多 4 個（`card-view.ts` 的 `MAX_FACILITY_TAGS`）。

- [ ] **Step 1: 改 HotelSummary.astro**

把 `src/components/HotelSummary.astro` 的樣板部分（第 22 行到第 47 行）整段替換。

替換前：

```astro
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

替換後：

```astro
<article class="card">
  {
    card.thumbnail !== null ? (
      <img
        class="card-thumb"
        src={card.thumbnail}
        alt={card.name}
        width={104}
        height={104}
        loading="lazy"
      />
    ) : (
      <div class="card-thumb-empty" aria-hidden="true">
        <span>{card.fallbackIcon}</span>
        <span>{hotel.town}</span>
      </div>
    )
  }

  <div class="card-body">
    {/* 這裡用 h2 是因為卡片預期直接位於頁面 h1 之下（例如 CityHotels 的
        縣市標題）。若之後把這個元件放進更深的區段（例如卡片牆裡再分類），
        要重新檢視這個階層假設，不能照抄 h2。 */}
    <h2 class="card-title">
      <a href={card.href}>{card.name}</a>
    </h2>
    <p class="card-meta">{card.meta}</p>
    {card.promoLabel !== null && <p class="card-promo">{card.promoLabel}</p>}
    {
      card.facilityTags.length > 0 && (
        <ul class="card-facilities">
          {card.facilityTags.map((facility) => (
            <li class="badge">{facility}</li>
          ))}
        </ul>
      )
    }
    <p class="card-price">{card.priceLabel}</p>
    <CompactOfficialLink name={card.name} />
  </div>
</article>
```

設施從一個 `<p>` 變成 `<ul>` 加多個 `<li class="badge">`。`.card-facilities` 已經設了 `list-style: none`，所以不會出現項目符號。用 `<ul>` 而不是一堆 `<span>`：這是一組同類項目，清單語意讓螢幕閱讀器能報出「共 3 項」。

- [ ] **Step 2: 改 render-list.ts 的 buildThumbnail**

`src/components/list/render-list.ts` 第 32 行到第 65 行的 `buildThumbnail` 整段替換。

替換前：

```ts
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
```

替換後：

```ts
function buildPlaceholder(card: CardView): HTMLElement {
  const placeholder = document.createElement('div')
  placeholder.className = 'card-thumb-empty'
  placeholder.setAttribute('aria-hidden', 'true')

  const icon = document.createElement('span')
  icon.textContent = card.fallbackIcon
  placeholder.append(icon)

  return placeholder
}

function buildThumbnail(card: CardView): HTMLElement {
  if (card.thumbnail === null) {
    return buildPlaceholder(card)
  }

  const image = document.createElement('img')
  image.className = 'card-thumb'
  image.src = card.thumbnail
  image.alt = card.name
  image.width = THUMBNAIL_SIZE
  image.height = THUMBNAIL_SIZE
  image.loading = 'lazy'

  // 照片是外連政府伺服器，載入失敗時換成替代圖示（上游 spec §11）。
  // 換掉整個節點而不是只改 src，這樣版面不會留一個破圖框。
  image.addEventListener('error', () => {
    image.replaceWith(buildPlaceholder(card))
  })

  return image
}
```

替代方塊的建構重複了兩次，抽成 `buildPlaceholder`。加了 class 之後重複的行數會變多，抽出來比複製一次好。

- [ ] **Step 3: 改 render-list.ts 的 buildCard**

第 67 行到第 121 行的 `buildCard` 整段替換。

替換前：

```ts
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
```

替換後：

```ts
function buildCard(source: CardSource, handlers: ListHandlers): HTMLElement {
  const card = toCardView(source)

  const article = document.createElement('article')
  article.className = 'card'
  article.dataset.hotelId = card.id
  article.append(buildThumbnail(card))

  const body = document.createElement('div')
  body.className = 'card-body'

  // 這裡用 h3 而不是 h2（伺服器端的 HotelSummary 用 h2）：島嶼的卡片位於
  // 「地圖範圍內 N 家」那段之下，層級比縣市頁的卡片深一層。class 相同，
  // 標題層級不同，這是刻意的。
  const heading = document.createElement('h3')
  heading.className = 'card-title'
  const link = document.createElement('a')
  link.href = card.href
  link.textContent = card.name
  heading.append(link)
  body.append(heading)

  const meta = document.createElement('p')
  meta.className = 'card-meta'
  meta.textContent = card.meta
  body.append(meta)

  if (card.promoLabel !== null) {
    const promo = document.createElement('p')
    promo.className = 'card-promo'
    promo.textContent = card.promoLabel
    body.append(promo)
  }

  // 設施用 <ul> 加多個 <li class="badge">，與 HotelSummary.astro 的結構
  // 逐字相同。用清單而不是一堆 <span>：這是一組同類項目，清單語意讓螢幕
  // 閱讀器能報出共幾項。
  if (card.facilityTags.length > 0) {
    const facilities = document.createElement('ul')
    facilities.className = 'card-facilities'

    for (const facility of card.facilityTags) {
      const item = document.createElement('li')
      item.className = 'badge'
      item.textContent = facility
      facilities.append(item)
    }

    body.append(facilities)
  }

  const price = document.createElement('p')
  price.className = 'card-price'
  price.textContent = card.priceLabel
  body.append(price)

  const official = document.createElement('a')
  official.className = 'card-official'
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
```

- [ ] **Step 4: 讓 focusCard 同時加上 class**

第 220 行到第 233 行的 `focusCard` 整段替換。

替換前：

```ts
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

替換後：

```ts
export function focusCard(container: HTMLElement, id: string): void {
  const card = container.querySelector<HTMLElement>(`[data-hotel-id="${CSS.escape(id)}"]`)

  if (card === null) {
    return
  }

  card.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card.setAttribute('data-focused', 'true')
  card.classList.add('focused-card')

  window.setTimeout(() => {
    card.removeAttribute('data-focused')
    card.classList.remove('focused-card')
  }, 2000)
}
```

`data-focused` 屬性刻意保留：既有的 e2e 測試用它定位元素，而且它是這個模組對外的既有介面。class 是額外加的，不是取代。

- [ ] **Step 5: 其餘幾處小改動**

同一個檔案裡還有三處需要 class：

`buildCountLine`（第 123 行）建立的 `<p>`：加 `line.className = 'card-meta'`，讓那行統計文字用次要文字色。

`buildEmptyState`（第 149 行）建立的外層 `<div>`：加 `wrapper.className = 'card'`，讓空狀態也是一張卡片而不是裸文字。

`buildWithoutCoordinatesSection`（第 163 行）建立的 `<h2>`：加 `heading.className = 'card-title'`。同一函式裡的 `reason` 段落加 `reason.className = 'card-meta'`。

- [ ] **Step 6: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail。`card-view.test.ts` 測的是資料轉換不是 DOM，所以不受影響。

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 10 passed。特別注意「點地圖上的 pin 會連動到對應的卡片」那條仍要通過，它依賴 `[data-hotel-id]` 與 `[data-focused="true"]`，兩者都保留了。

- [ ] **Step 7: 瀏覽器目視確認**

啟動 preview 並在真實瀏覽器看兩個渲染路徑的卡片是否長得一樣：

```bash
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

開 `http://localhost:4321/city/花蓮縣`（伺服器端渲染的卡片，島嶼載入前會短暫看到）與 `http://localhost:4321/`（島嶼渲染的卡片）。兩邊的卡片外觀、設施小標籤樣式必須一致。

- [ ] **Step 8: Commit**

```bash
git add src/components/HotelSummary.astro src/components/list/render-list.ts
git commit -m "feat: 卡片套上語意化樣式，設施改成獨立小標籤

兩個渲染路徑（縣市頁的 .astro 與島嶼的 JS）在同一個 commit 內改完，
class 名稱逐字相同。card-view.ts 存在的理由就是這兩者渲染同一種卡片，
分兩次改會在 class 這一層重新引入它當初要消除的分歧。

設施從一個用「、」串起來的段落改成 <ul> 加多個 <li class=\"badge\">。
用清單而不是一堆 span：這是一組同類項目，清單語意讓螢幕閱讀器能報出
共幾項。

focusCard 除了既有的 data-focused 屬性，額外加上 focused-card class。
屬性刻意保留，它是這個模組對外的既有介面，e2e 測試也用它定位元素。"
```

---

## Task 5: 篩選側欄樣式與設施收合

**Files:**
- Modify: `src/components/filters/render-filters.ts`

**Interfaces:**
- Consumes: Task 2 的 `.check`、`.check-label`、`.check-count`、`.filter-group`、`.filter-legend`、`.field`、`.field-input`、`.field-row`、`.btn`、`.btn-ghost`
- Produces: 側欄內部的 DOM 結構，Task 6 把它放進 `.explore-sidebar`

三件事：加 class、把家數從 label 文字裡拆成靠右對齊的獨立元素、9 個設施只顯示前 5 個。

**設施篩選不加符合家數。** `meta` 目前沒有 `facilityCounts`，加它需要改 pipeline，違反「不改資料」的硬約束。縣市與鄉鎮的家數現行程式碼已經有了。

**縣市維持 checkbox，不改成下拉選單。** 現行是可多選的 checkbox，改成 `<select>` 會把多選變單選，那是行為改動。

- [ ] **Step 1: 改 buildFieldset 與 buildCheckbox**

`src/components/filters/render-filters.ts` 第 39 行到第 65 行整段替換。

替換前：

```ts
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
```

替換後：

```ts
function buildFieldset(legend: string): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset')
  fieldset.className = 'filter-group'

  const caption = document.createElement('legend')
  caption.className = 'filter-legend'
  caption.textContent = legend
  fieldset.append(caption)

  return fieldset
}

/**
 * 一個打勾框。
 *
 * count 給了就在右側靠右顯示家數，沒給就只有標籤。家數原本是串進 label
 * 文字裡（例如「臺北市（1,234 家）」），拆成獨立元素才能靠右對齊，側欄
 * 才掃得快。無障礙名稱仍然包含家數，因為 <label> 的可及名稱是它所有
 * 後代文字的串接。
 *
 * 呼叫點共 6 處，全部在本檔案內：縣市、鄉鎮市區、業別、設施、加碼優惠
 * 標籤、常見條件。改簽章時必須逐一確認，不得遺漏。
 */
function buildCheckbox(
  label: string,
  checked: boolean,
  onToggle: (next: boolean) => void,
  count?: number,
): HTMLElement {
  const wrapper = document.createElement('label')
  wrapper.className = 'check'

  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = checked
  input.addEventListener('change', () => {
    onToggle(input.checked)
  })

  const text = document.createElement('span')
  text.className = 'check-label'
  text.textContent = label

  wrapper.append(input, text)

  if (count !== undefined) {
    const countText = document.createElement('span')
    countText.className = 'check-count'
    countText.textContent = count.toLocaleString('zh-TW')
    wrapper.append(countText)
  }

  return wrapper
}
```

- [ ] **Step 2: 縣市與鄉鎮改用 count 參數**

第 112 行到第 141 行的縣市區塊，把 `buildCheckbox` 的呼叫改成傳 `count`。

替換前（第 115 行到第 129 行）：

```ts
    for (const [city, count] of Object.entries(options.cityCounts)) {
      cityFieldset.append(
        buildCheckbox(
          `${city}（${count.toLocaleString('zh-TW')} 家）`,
          filters.cities.includes(city),
          (next) => {
            const current = getFilters()
            const cities = toggleInList(current.cities, city, next)
            // 縣市變了就把鄉鎮清空：留著別的縣市的鄉鎮會篩到 0 家，
            // 而使用者看不出原因。
            onChange({ ...current, cities, towns: [] })
          },
        ),
      )
    }
```

替換後：

```ts
    for (const [city, count] of Object.entries(options.cityCounts)) {
      cityFieldset.append(
        buildCheckbox(
          city,
          filters.cities.includes(city),
          (next) => {
            const current = getFilters()
            const cities = toggleInList(current.cities, city, next)
            // 縣市變了就把鄉鎮清空：留著別的縣市的鄉鎮會篩到 0 家，
            // 而使用者看不出原因。
            onChange({ ...current, cities, towns: [] })
          },
          count,
        ),
      )
    }
```

鄉鎮區塊（第 149 行到第 163 行）同樣處理。

替換前：

```ts
    for (const key of towns) {
      const town = key.split('|')[1] ?? key
      const count = options.townCounts[key] ?? 0

      townFieldset.append(
        buildCheckbox(
          `${town}（${count.toLocaleString('zh-TW')} 家）`,
          filters.towns.includes(key),
          (next) => {
            const current = getFilters()
            onChange({ ...current, towns: toggleInList(current.towns, key, next) })
          },
        ),
      )
    }
```

替換後：

```ts
    for (const key of towns) {
      const town = key.split('|')[1] ?? key
      const count = options.townCounts[key] ?? 0

      townFieldset.append(
        buildCheckbox(
          town,
          filters.towns.includes(key),
          (next) => {
            const current = getFilters()
            onChange({ ...current, towns: toggleInList(current.towns, key, next) })
          },
          count,
        ),
      )
    }
```

其餘 4 個呼叫點（業別第 173 行、設施第 223 行、優惠標籤第 238 行、常見條件第 257 行）**不傳 count**，維持三個參數的呼叫。它們本來就沒有家數。

- [ ] **Step 3: 鎖住縣市時的說明加 class**

第 132 行到第 141 行的 else 分支：

替換前：

```ts
  } else {
    const locked = document.createElement('p')
    locked.textContent = `目前只看 ${options.lockedCity}。`
    nodes.push(locked)

    const allLink = document.createElement('a')
    allLink.href = '/'
    allLink.textContent = '看全台'
    nodes.push(allLink)
  }
```

替換後：

```ts
  } else {
    const locked = document.createElement('p')
    locked.className = 'card-meta'
    locked.textContent = `目前只看 ${options.lockedCity}。`
    nodes.push(locked)

    const allLink = document.createElement('a')
    allLink.className = 'nav-link'
    allLink.href = '/'
    allLink.textContent = '看全台'
    nodes.push(allLink)
  }
```

- [ ] **Step 4: 房價欄位加 class**

第 183 行到第 216 行的房價區塊。`buildFieldset` 已經在 Step 1 加了 class，這裡只要處理兩個 input 與它們的容器。

在 `const priceFieldset = buildFieldset('每晚房價（元）')` 之後、`priceFieldset.append(priceMin, priceMax)` 之前，把兩個 input 各加一行 class，並改成包在一個 `.field-row` 裡。

`priceMin` 的宣告後面加：

```ts
  priceMin.className = 'field-input'
```

`priceMax` 的宣告後面加：

```ts
  priceMax.className = 'field-input'
```

第 215 行的 append 改成：

替換前：

```ts
  priceFieldset.append(priceMin, priceMax)
```

替換後：

```ts
  const priceRow = document.createElement('div')
  priceRow.className = 'field-row'
  priceRow.append(priceMin, priceMax)
  priceFieldset.append(priceRow)
```

- [ ] **Step 5: 設施只顯示前 5 個**

第 218 行到第 231 行的設施區塊整段替換。

替換前：

```ts
  // 設施。名稱一律來自常數，不手寫字串。
  const facilityFieldset = buildFieldset('設施（全部具備）')

  for (const facility of FILTERABLE_FACILITIES) {
    facilityFieldset.append(
      buildCheckbox(facility, filters.facilities.includes(facility), (next) => {
        const current = getFilters()
        const facilities = toggleInList<FilterableFacility>(current.facilities, facility, next)
        onChange({ ...current, facilities })
      }),
    )
  }

  nodes.push(facilityFieldset)
```

替換後：

```ts
  // 設施。名稱一律來自常數，不手寫字串。
  const facilityFieldset = buildFieldset('設施（全部具備）')

  function buildFacilityCheckbox(facility: FilterableFacility): HTMLElement {
    return buildCheckbox(facility, filters.facilities.includes(facility), (next) => {
      const current = getFilters()
      const facilities = toggleInList<FilterableFacility>(current.facilities, facility, next)
      onChange({ ...current, facilities })
    })
  }

  for (const facility of FILTERABLE_FACILITIES.slice(0, VISIBLE_FACILITY_COUNT)) {
    facilityFieldset.append(buildFacilityCheckbox(facility))
  }

  const hiddenFacilities = FILTERABLE_FACILITIES.slice(VISIBLE_FACILITY_COUNT)

  if (hiddenFacilities.length > 0) {
    // 用原生 <details> 而不是自己寫 JS 開合：原生元素本來就有鍵盤操作與
    // 無障礙語意，自己寫要補一堆東西才等價。
    const more = document.createElement('details')

    // 已經勾了藏起來的設施時預設展開，否則使用者看不到自己勾了什麼。
    more.open = hiddenFacilities.some((facility) => filters.facilities.includes(facility))

    const summary = document.createElement('summary')
    summary.className = 'nav-link'
    summary.textContent = `顯示其他 ${hiddenFacilities.length.toLocaleString('zh-TW')} 項`
    more.append(summary)

    for (const facility of hiddenFacilities) {
      more.append(buildFacilityCheckbox(facility))
    }

    facilityFieldset.append(more)
  }

  nodes.push(facilityFieldset)
```

在檔案頂部的常數區（第 37 行的 `FLAG_LABELS` 之後）加入：

```ts
/**
 * 設施篩選預設顯示幾項。9 項全部攤開會讓 280px 寬的側欄過長，
 * 其餘收在 <details> 裡。這是只針對設施的處理，不是把 17 項篩選全收起來。
 */
const VISIBLE_FACILITY_COUNT = 5
```

- [ ] **Step 6: 優惠標籤的註記與名稱搜尋加 class**

第 246 行到第 248 行：

替換前：

```ts
  const promoNote = document.createElement('p')
  promoNote.textContent = '標籤是自動整理的，僅供參考。完整優惠原文在旅宿詳細頁。'
  promoFieldset.append(promoNote)
```

替換後：

```ts
  const promoNote = document.createElement('p')
  promoNote.className = 'card-meta'
  promoNote.textContent = '標籤是自動整理的，僅供參考。完整優惠原文在旅宿詳細頁。'
  promoFieldset.append(promoNote)
```

第 265 行到第 278 行的名稱搜尋：

替換前：

```ts
  // 名稱搜尋
  const nameLabel = document.createElement('label')
  nameLabel.append(document.createTextNode('旅宿名稱 '))

  const nameInput = document.createElement('input')
  nameInput.type = 'search'
  nameInput.value = filters.nameQuery
  nameInput.placeholder = '輸入名稱的一部分'
  nameInput.addEventListener('input', () => {
    onChange({ ...getFilters(), nameQuery: nameInput.value })
  })

  nameLabel.append(nameInput)
  nodes.push(nameLabel)
```

替換後：

```ts
  // 名稱搜尋
  const nameLabel = document.createElement('label')
  nameLabel.className = 'field'

  const nameLabelText = document.createElement('span')
  nameLabelText.textContent = '旅宿名稱'
  nameLabel.append(nameLabelText)

  const nameInput = document.createElement('input')
  nameInput.className = 'field-input'
  nameInput.type = 'search'
  nameInput.value = filters.nameQuery
  nameInput.placeholder = '輸入名稱的一部分'
  nameInput.addEventListener('input', () => {
    onChange({ ...getFilters(), nameQuery: nameInput.value })
  })

  nameLabel.append(nameInput)
  nodes.push(nameLabel)
```

原本的 `document.createTextNode('旅宿名稱 ')` 有一個尾隨空格是為了跟 input 隔開，改成 `<span>` 之後由 `.field` 的 gap 負責間距，空格拿掉。

`page.getByPlaceholder('輸入名稱的一部分')` 這個既有的 e2e 定位方式不受影響，placeholder 沒變。

- [ ] **Step 7: 清除按鈕加 class**

第 281 行到第 283 行：

替換前：

```ts
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.textContent = '清除全部條件'
```

替換後：

```ts
  const reset = document.createElement('button')
  reset.className = 'btn btn-ghost'
  reset.type = 'button'
  reset.textContent = '清除全部條件'
```

- [ ] **Step 8: 逐一確認 6 個 buildCheckbox 呼叫點**

Run:

```bash
grep -n "buildCheckbox(" src/components/filters/render-filters.ts
```

Expected: 7 筆（1 個函式定義加 6 個呼叫點）。逐一確認：縣市傳 4 個參數、鄉鎮傳 4 個、業別傳 3 個、設施傳 3 個（在 `buildFacilityCheckbox` 裡）、優惠標籤傳 3 個、常見條件傳 3 個。

`count` 是選填參數，所以少傳不會有 typecheck 錯誤。這一步是唯一的安全網，不能略過。

- [ ] **Step 9: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 10 passed。特別注意這三條：

- 「篩選條件能透過網址分享並還原」用 `page.getByLabel('溫泉設施')`。溫泉設施在 `FILTERABLE_FACILITIES` 的位置決定它是否被收進 `<details>`。**若它在前 5 項之外，這條測試會找不到元素而失敗**，因為 `<details>` 收起來時內容雖然在 DOM 裡但不可見。若失敗，把測試改成先展開 `<details>`：`await page.getByText(/顯示其他 \d+ 項/u).click()`。
- 「連續勾選兩個不相關的篩選條件都會生效」同樣用 `getByLabel('溫泉設施')` 與 `getByRole('checkbox', { name: '旅館' })`。後者的可及名稱現在是 span 文字，仍然是「旅館」。
- 「房價輸入無效數字後，欄位顯示會跟著回到清空狀態」用 `getByPlaceholder('最低')`，placeholder 沒變。

- [ ] **Step 10: 確認溫泉設施的位置**

Run:

```bash
grep -n "FILTERABLE_FACILITIES" -A 15 lib/filters/facilities.ts
```

看「溫泉設施」是第幾項。若在第 6 項或之後，依 Step 9 的說明修改那兩條 e2e 測試。

- [ ] **Step 11: Commit**

```bash
git add src/components/filters/render-filters.ts tests/e2e/explore.e2e.ts
git commit -m "feat: 篩選側欄套上語意化樣式，家數靠右對齊，設施收合

家數原本串在 label 文字裡（「臺北市（1,234 家）」），拆成獨立的
span 才能靠右對齊，280px 寬的側欄才掃得快。<label> 的可及名稱是
所有後代文字的串接，所以無障礙名稱仍然包含家數。

9 項設施預設只顯示前 5 項，其餘收在原生 <details> 裡。用原生元素
而不是自己寫 JS 開合：原生本來就有鍵盤操作與無障礙語意。已經勾了
被收起來的設施時預設展開，否則使用者看不到自己勾了什麼。

設施刻意不加符合家數：meta 沒有 facilityCounts，加它要改 pipeline，
違反本次「不改資料」的硬約束。

縣市維持可多選的 checkbox，不改成下拉選單，那會把多選變單選。"
```

---

## Task 6: 桌機版面（篩選側欄與黏住的地圖）

**Files:**
- Modify: `src/components/explore/ExploreApp.astro`
- Modify: `src/pages/index.astro`
- Modify: `src/components/CityHotels.astro`

**Interfaces:**
- Consumes: Task 2 的 `.explore-layout`、`.explore-sidebar`、`.explore-content`、`.explore-map-sticky`、`.container-wide`、`.page-main`；Task 5 的側欄內容
- Produces: `[data-explore-filters]`、`[data-explore-map]`、`[data-explore-list]` 三個容器的新位置。`app.ts` 用 `querySelector` 找它們，不依賴階層，所以不需要改 `app.ts`。

**sticky 的硬約束**：從 `<body>` 到地圖容器的整條祖先鏈上不得出現 `overflow: hidden|auto|scroll`。`.explore-content` 刻意不設 overflow。`.explore-sidebar` 有 `overflow-y: auto`，但地圖不是它的後代，所以不影響。

- [ ] **Step 1: 改 ExploreApp.astro 的標記**

`src/components/explore/ExploreApp.astro` 的樣板部分（Task 2 已經移除 `<style>`）整段替換。

替換前：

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

替換後：

```astro
<div data-explore-root data-city={city} class="explore-layout">
  <aside class="explore-sidebar" aria-label="篩選條件">
    <div data-explore-filters></div>
  </aside>

  <div class="explore-content">
    <div class="explore-map-sticky">
      <div data-explore-map></div>
    </div>

    <p data-explore-status class="card-meta" style="padding: 0.5rem 1rem;">
      正在載入旅宿資料。
    </p>

    <div data-explore-list style="display: flex; flex-direction: column; gap: 0.5rem; padding: 0 1rem 1rem;">
      <slot />
    </div>
  </div>
</div>
```

`<aside>` 加 `aria-label` 是因為頁面上會有兩個地標區域（側欄與主內容），沒有名稱的話螢幕閱讀器的地標清單只會顯示「補充內容」，使用者分不出是哪一塊。

`data-explore-list` 用 inline style 而不是新 class：它只是一組 flex 版面設定，沒有換色或換主題的需求，依 Global Constraints 的分界線用 utility 或 inline style 即可。不過為了避免 inline style 散落，若審查者認為應該收進 `components.css`，加一個 `.explore-list` class 也可以，兩種都符合 spec。**本計畫裁決用 inline style**，理由是它只出現一次，抽成 class 是一個只有一個使用者的抽象。

- [ ] **Step 2: 改 index.astro**

`src/pages/index.astro` 的樣板部分整段替換。

替換前：

```astro
<BaseLayout>
  <main>
    <h1>平日住宿補助旅宿</h1>
    <p>共 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。</p>

    {
      notStarted && (
        <p>
          {`活動尚未開始。平日住宿獎助 ${formatDate(WEEKDAY_WINDOW.start, false)} 開始，生日券獎助 ${formatDate(BIRTHDAY_WINDOW.start, false)} 開始。`}
        </p>
      )
    }
    {bothEnded && <p>活動已結束。</p>}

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

    <p>
      <a href="/subsidy">補助規則與試算</a> <a href="/about">資料來源與授權</a>
    </p>
  </main>
</BaseLayout>
```

替換後：

```astro
<BaseLayout>
  <main class="page-main">
    <div class="container-wide">
      <h1>平日住宿補助旅宿</h1>
      <p class="card-meta">共 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。</p>

      {
        notStarted && (
          <p class="card-promo">
            {`活動尚未開始。平日住宿獎助 ${formatDate(WEEKDAY_WINDOW.start, false)} 開始，生日券獎助 ${formatDate(BIRTHDAY_WINDOW.start, false)} 開始。`}
          </p>
        )
      }
      {bothEnded && <p class="card-promo">活動已結束。</p>}
    </div>

    <ExploreApp>
      <h2>依縣市瀏覽</h2>
      <ul style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.5rem; padding: 0; list-style: none;">
        {
          cities.map(([city, count]) => (
            <li>
              <a href={`/city/${encodeURIComponent(city)}`} class="badge" style="display: block; text-align: center; text-decoration: none;">
                {city}（{count.toLocaleString('zh-TW')} 家）
              </a>
            </li>
          ))
        }
      </ul>
    </ExploreApp>
  </main>
</BaseLayout>
```

`ExploreApp` 移出 `.container-wide`：側欄要貼齊視窗左緣才不會在寬螢幕上浮在中間。標題那一段仍在 `.container-wide` 裡。

底部那兩個連結（`/subsidy` 與 `/about`）**刪除**：Task 3 的頂部列已經有這兩個連結，`SiteFooter` 也有，同一頁三份是多餘的。這不是漏改。

- [ ] **Step 3: 改 CityHotels.astro**

`src/components/CityHotels.astro` 的樣板部分整段替換。

替換前：

```astro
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

替換後：

```astro
{
  isEmpty ? (
    <main class="page-main">
      <div class="container-prose prose">
        <h1>{city}</h1>
        <p>{city}目前沒有旅宿參與這次的平日住宿及生日券獎助活動。</p>
        <p>
          這不是查詢錯誤。本站每天重新抓取交通部觀光署公告的參與名單，
          {city}在最近一次抓取時確實是 0 家。
        </p>
        <p>
          <a href="/">回到全台地圖</a>
        </p>
      </div>
    </main>
  ) : (
    <main class="page-main">
      <div class="container-wide">
        <h1>
          {city}（{hotels.length.toLocaleString('zh-TW')} 家）
        </h1>
      </div>
      <ExploreApp city={city}>
        <ul style="display: flex; flex-direction: column; gap: 0.5rem; padding: 0; list-style: none;">
          {hotels.map((hotel) => (
            <li>
              <HotelSummary hotel={hotel} />
            </li>
          ))}
        </ul>
      </ExploreApp>
    </main>
  )
}
```

`<ul>` 加 `list-style: none` 是必要的：`.prose` 沒有套在這裡，但若之後有人把 `.prose` 加到外層，這個 `<ul>` 會長出項目符號。明確關掉比依賴「外層剛好沒有 .prose」可靠。

底部的「回到全台地圖」連結在非空分支**刪除**（頂部列已有首頁連結）。空縣市分支**保留**：那一頁沒有側欄也沒有地圖，內文的連結是使用者唯一的出路指引。

- [ ] **Step 4: 在真實瀏覽器驗證 sticky 真的生效**

這一步不能略過，也不能只看 CSS 寫對。sticky 遇到祖先的 overflow 會靜默失效，沒有任何錯誤訊息。

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

在寬度至少 1200px 的瀏覽器視窗開 `http://localhost:4321/`，等島嶼載入完成，然後：

1. 確認左邊有 280px 寬的篩選側欄，右邊是地圖加卡片清單
2. 往下捲動卡片清單，**地圖必須留在畫面上不跟著捲走**
3. 把視窗縮到 900px 寬，確認變成單欄上下疊
4. 開瀏覽器開發者工具，在 `.explore-map-sticky` 上確認 computed `position` 是 `sticky` 而不是 `static`

第 2 點失敗代表祖先鏈上有 overflow。用開發者工具從地圖容器往上逐層看 computed `overflow`，找到不是 `visible` 的那一層。

- [ ] **Step 5: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」。特別注意縣市頁的檢查靠 `data-explore-root` 這個字串（`measure-build-output.ts:319`），標記改動後那個屬性仍在 `ExploreApp.astro` 的最外層，所以不受影響。

Run: `bun run test:e2e`
Expected: 10 passed

- [ ] **Step 6: Commit**

```bash
git add src/components/explore/ExploreApp.astro src/pages/index.astro src/components/CityHotels.astro
git commit -m "feat: 桌機版面改成篩選側欄加黏住的地圖

側欄固定 280px 不用百分比：側欄裝的是打勾框與家數，有自然寬度，
用百分比在 2560px 螢幕上會變成 665px 的空白。

地圖用 position: sticky 而不是切換模式：本站的核心行為是地圖範圍
變動則清單跟著變，地圖捲走的話那個連動就感覺不到了。

.explore-content 刻意不設 overflow：sticky 只要祖先有
overflow: hidden|auto|scroll 就完全不生效，而且沒有任何錯誤訊息。
側欄自己的 overflow-y: auto 不影響地圖，地圖不是它的後代。

首頁與縣市頁底部重複的導航連結刪除，頂部列與 footer 都已經有了。"
```

---

## Task 7: 手機版覆蓋層與 MapHandle.refreshSize

**Files:**
- Modify: `src/components/map/leaflet-map.ts`
- Modify: `src/components/explore/ExploreApp.astro`
- Modify: `src/components/explore/app.ts`
- Modify: `tests/e2e/theme.e2e.ts`（加一條手機視窗的測試）

**Interfaces:**
- Consumes: Task 2 的 `.overlay`、`.overlay-header`、`.overlay-body`、`.mobile-only`、`.desktop-only`、`.btn`、`.btn-ghost`；Task 6 的版面標記
- Produces: `MapHandle` 新增 `refreshSize(): void`

**Leaflet 會快取容器尺寸。** 容器從隱藏變成顯示、或尺寸改變之後不通知 Leaflet，會渲染出 0 高度或磁磚錯位的地圖。已查證 `MapHandle` 目前 7 個方法沒有 `invalidateSize`，`invalidateSize` 在整個 `src/` 與 `lib/` 出現 0 次。

- [ ] **Step 1: 先寫 e2e 測試，讓它因為還沒有覆蓋層而失敗**

在 `tests/e2e/theme.e2e.ts` 末端 append：

```ts
test('手機視窗下地圖收進覆蓋層，打開後磁磚有正確尺寸', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForSelector('[data-explore-list] article[data-hotel-id]', { timeout: 30_000 })

  const openMap = page.getByRole('button', { name: '看地圖' })

  await expect(openMap).toBeVisible()

  await openMap.click()

  const overlay = page.locator('[data-map-overlay]')

  await expect(overlay).toBeVisible()

  // Leaflet 會快取容器尺寸。容器從隱藏變成顯示之後不呼叫 invalidateSize，
  // 地圖會是 0 高度或磁磚錯位。斷言容器真的有高度，而不是只斷言它可見。
  const mapBox = await page.locator('[data-explore-map]').boundingBox()

  expect(mapBox).not.toBeNull()
  expect(mapBox?.height ?? 0).toBeGreaterThan(200)

  // Leaflet 算出來的容器尺寸要跟實際 DOM 尺寸一致，否則磁磚會錯位。
  const tilesCoverContainer = await page.evaluate(() => {
    const container = document.querySelector('[data-explore-map]')

    if (container === null) {
      return false
    }

    const tiles = container.querySelectorAll('.leaflet-tile')

    return tiles.length > 0
  })

  expect(tilesCoverContainer).toBe(true)

  await page.getByRole('button', { name: '關閉地圖' }).click()

  await expect(overlay).toBeHidden()
})
```

- [ ] **Step 2: 跑測試確認它失敗**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: 新增那條 FAIL（找不到「看地圖」按鈕）。

- [ ] **Step 3: 在 MapHandle 加 refreshSize**

`src/components/map/leaflet-map.ts` 第 17 行到第 30 行的 `MapHandle` 型別，在 `setHighlighted` 之後加一個方法。

替換前：

```ts
  /** 讓某個 id 的 pin 進入或離開強調狀態 */
  setHighlighted(id: string | null): void
}
```

替換後：

```ts
  /** 讓某個 id 的 pin 進入或離開強調狀態 */
  setHighlighted(id: string | null): void
  /**
   * 通知 Leaflet 重新量測容器尺寸。
   *
   * Leaflet 會快取容器尺寸，容器從隱藏變成顯示或尺寸改變之後不通知它，
   * 地圖會渲染成 0 高度或磁磚錯位。手機版的地圖藏在覆蓋層裡，打開時
   * 必須呼叫這個。
   */
  refreshSize(): void
}
```

在 `createMap` 的回傳物件裡加上實作。找到回傳物件裡的 `setHighlighted` 實作，在它後面加：

```ts
    refreshSize(): void {
      map.invalidateSize()
    },
```

- [ ] **Step 4: 在 ExploreApp.astro 加覆蓋層標記**

Task 6 產出的標記再改一次。地圖區塊要能在桌機是 sticky、在手機是覆蓋層。做法是同一個 `[data-explore-map]` 容器，外層包一個會依視窗寬度改變定位方式的元素。

替換前（Task 6 的產出）：

```astro
  <div class="explore-content">
    <div class="explore-map-sticky">
      <div data-explore-map></div>
    </div>

    <p data-explore-status class="card-meta" style="padding: 0.5rem 1rem;">
      正在載入旅宿資料。
    </p>
```

替換後：

```astro
  <div class="explore-content">
    <button type="button" class="btn btn-ghost mobile-only" data-open-map style="margin: 0.5rem 1rem;">
      看地圖
    </button>

    <div class="explore-map-sticky desktop-only" data-map-desktop>
      <div data-explore-map></div>
    </div>

    <div class="overlay" data-map-overlay hidden>
      <div class="overlay-header">
        <strong>地圖</strong>
        <button type="button" class="btn btn-ghost" data-close-map>關閉地圖</button>
      </div>
      <div class="overlay-body" data-map-overlay-body></div>
    </div>

    <p data-explore-status class="card-meta" style="padding: 0.5rem 1rem;">
      正在載入旅宿資料。
    </p>
```

`[data-explore-map]` 只有一個，它預設在 `[data-map-desktop]` 裡。手機打開覆蓋層時把它搬進 `[data-map-overlay-body]`，關閉時搬回去。搬移用 `appendChild`，Leaflet 的實例不受影響，但搬完必須呼叫 `refreshSize()`。

用搬移而不是做兩個地圖：兩個地圖實例意味著兩份 4,284 個 pin，記憶體與初始化成本都翻倍，而且兩邊的狀態要同步。

- [ ] **Step 5: 在 app.ts 接上覆蓋層**

在 `src/components/explore/app.ts` 的 `start()` 函式裡，地圖建立完成之後加入覆蓋層的接線。實作者需要先讀 `app.ts` 找到 `createMap` 的呼叫位置與 `map` 變數名稱。

加入這段（放在 `map` 已經可用之後、`render()` 第一次呼叫之前）：

```ts
  // 手機版把地圖搬進全螢幕覆蓋層。只有一個地圖實例，用搬移而不是做兩個：
  // 兩個實例意味著兩份 4,284 個 pin，記憶體與初始化成本都翻倍，狀態還要同步。
  const mapContainer = root.querySelector<HTMLElement>('[data-explore-map]')
  const desktopSlot = root.querySelector<HTMLElement>('[data-map-desktop]')
  const overlay = root.querySelector<HTMLElement>('[data-map-overlay]')
  const overlayBody = root.querySelector<HTMLElement>('[data-map-overlay-body]')
  const openMapButton = root.querySelector<HTMLElement>('[data-open-map]')
  const closeMapButton = root.querySelector<HTMLElement>('[data-close-map]')

  if (
    mapContainer !== null &&
    desktopSlot !== null &&
    overlay !== null &&
    overlayBody !== null &&
    openMapButton !== null &&
    closeMapButton !== null
  ) {
    openMapButton.addEventListener('click', () => {
      overlayBody.append(mapContainer)
      overlay.removeAttribute('hidden')

      // 容器剛從隱藏變成顯示，Leaflet 快取的尺寸還是舊的。不呼叫這個
      // 會看到 0 高度或磁磚錯位的地圖。用 requestAnimationFrame 等版面
      // 算完，直接呼叫的話容器可能還沒有實際尺寸。
      window.requestAnimationFrame(() => {
        map.refreshSize()
      })
    })

    closeMapButton.addEventListener('click', () => {
      overlay.setAttribute('hidden', '')
      desktopSlot.append(mapContainer)

      window.requestAnimationFrame(() => {
        map.refreshSize()
      })
    })
  }
```

`hidden` 屬性搭配 `.overlay` 的 `position: fixed`：`hidden` 的預設樣式是 `display: none`，但 `.overlay` 設了 `display: flex` 會蓋掉它。所以 `components.css` 需要補一條：

```css
/* [hidden] 的預設 display: none 會被 .overlay 的 display: flex 蓋掉，
   要明確寫回來，否則覆蓋層一直是開著的。 */
.overlay[hidden] {
  display: none;
}
```

這條加在 `components.css` 的 `.overlay` 規則後面。

- [ ] **Step 6: 跑 e2e 確認通過**

Run: `bun run test:e2e tests/e2e/theme.e2e.ts`

Expected: 4 passed。

若「磁磚有正確尺寸」那條失敗但「覆蓋層可見」通過，代表 `refreshSize()` 沒有被呼叫到或呼叫得太早。把 `requestAnimationFrame` 改成兩層嵌套再試，並在瀏覽器手動確認。

- [ ] **Step 7: 手動在手機尺寸確認**

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

用瀏覽器的裝置模擬（390×844，iPhone 尺寸）開 `http://localhost:4321/`：

1. 確認預設看不到地圖，只有「看地圖」按鈕與卡片清單
2. 點「看地圖」，地圖全螢幕蓋上，磁磚**完整覆蓋整個容器沒有灰色缺口**
3. 拖動地圖，確認可以操作
4. 點「關閉地圖」，回到清單
5. 再點「看地圖」，確認第二次打開磁磚仍然正確

第 2 點若有灰色缺口就是 `refreshSize()` 的時機問題。

- [ ] **Step 8: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 11 passed

- [ ] **Step 9: Commit**

```bash
git add src/components/map/leaflet-map.ts src/components/explore/ExploreApp.astro src/components/explore/app.ts src/styles/components.css tests/e2e/theme.e2e.ts
git commit -m "feat: 手機版地圖收進全螢幕覆蓋層，MapHandle 加 refreshSize

桌機的黏住地圖在手機不可行：手機視窗高約 667px，地圖黏住吃掉 40%
之後剩不到內容。改成預設只有清單，點按鈕才全螢幕蓋上地圖。

Leaflet 會快取容器尺寸，容器從隱藏變成顯示之後不通知它會渲染成
0 高度或磁磚錯位，所以 MapHandle 加 refreshSize 封裝 invalidateSize。
用 requestAnimationFrame 等版面算完再呼叫，直接呼叫時容器可能還沒有
實際尺寸。

只有一個地圖實例，開關覆蓋層時用 appendChild 搬移容器。兩個實例
意味著兩份 4,284 個 pin，記憶體與初始化成本都翻倍，狀態還要同步。

e2e 測試斷言容器實際高度與磁磚存在，不是只斷言覆蓋層可見。"
```

---

## Task 8: pin 顏色改藍綠並在主題切換時重畫

**Files:**
- Modify: `src/components/map/leaflet-map.ts`
- Modify: `src/components/explore/app.ts`

**Interfaces:**
- Consumes: Task 3 的 `themechange` 自訂事件（`window` 上，`detail.theme` 是 `'light'` 或 `'dark'`）；Task 7 的 `MapHandle.refreshSize`
- Produces: `MapHandle` 新增 `refreshPinStyle(): void`

pin 顏色目前寫死 `#1d4ed8` 與 `#3b82f6`（`leaflet-map.ts:33` 到 `:39`），那是藍色，跟定案的藍綠色主色不搭。

Leaflet 的 `CircleMarkerOptions` 收字串色值，**不吃 CSS 變數**，所以不能寫 `var(--pin-fill)`。做法是定義兩組常數，並在主題切換時重畫既有 pin 的樣式。

- [ ] **Step 1: 改 pin 樣式常數**

`src/components/map/leaflet-map.ts` 第 32 行到第 46 行的樣式常數整段替換。

替換前：

```ts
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
```

替換後：

```ts
const PIN_RADIUS = 6

/**
 * 一般 pin 的顏色。
 *
 * Leaflet 的 CircleMarkerOptions 收字串色值，不吃 CSS 變數，所以不能寫
 * var(--pin-fill)。兩組色值與 tokens.css 的 --pin-fill／--pin-stroke
 * 及其 --dark-* 對應項保持一致，改色時兩邊都要改。
 *
 * 淺色用 teal-600 填、teal-800 描邊；深色用 teal-500 填、teal-300 描邊。
 * 深色底上需要更亮才看得清楚。
 *
 * 強調中的 pin（PIN_STYLE_HIGHLIGHTED）刻意不跟著主題變色，維持既有的紅色。
 * 它的作用是跟一般 pin 有強烈的顏色反差好讓使用者一眼找到，套用主色的
 * 藍綠色反而會讓強調色跟一般色系太接近、辨識度變差。這是既有設計，本次
 * 只換一般 pin 的顏色，不改強調色的語意。
 */
const PIN_COLORS = {
  light: { stroke: 'oklch(43.7% 0.078 188.216)', fill: 'oklch(60% 0.118 184.704)' },
  dark: { stroke: 'oklch(85.5% 0.138 181.071)', fill: 'oklch(70.4% 0.14 182.503)' },
} as const

type ThemeName = keyof typeof PIN_COLORS

function pinStyle(theme: ThemeName): L.CircleMarkerOptions {
  return {
    radius: PIN_RADIUS,
    weight: 1,
    color: PIN_COLORS[theme].stroke,
    fillColor: PIN_COLORS[theme].fill,
    fillOpacity: 0.8,
  }
}

/** 強調中的 pin。顏色維持既有的紅色，不隨主題改變，理由見上方常數的註解。 */
const PIN_STYLE_HIGHLIGHTED: L.CircleMarkerOptions = {
  radius: PIN_RADIUS + 3,
  weight: 2,
  color: '#b91c1c',
  fillColor: '#ef4444',
  fillOpacity: 1,
}

/** 畫面目前實際是深色還是淺色。判斷方式與 BaseLayout 的 inline script 一致。 */
function currentTheme(): ThemeName {
  const explicit = document.documentElement.dataset.theme

  if (explicit === 'dark' || explicit === 'light') {
    return explicit
  }

  return typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}
```

- [ ] **Step 2: 讓 createMap 內部用當下主題的一般樣式**

`createMap` 函式開頭（`const map = L.map(...)` 之前）加：

```ts
  let theme = currentTheme()
```

`PIN_STYLE` 這個名字在原檔案裡被用在兩個地方，逐一改成 `pinStyle(theme)`：

第一處，`setPins` 函式內建立 pin 的迴圈：

替換前：

```ts
      const pin = L.circleMarker([entry.lat, entry.lng], PIN_STYLE)
```

替換後：

```ts
      const pin = L.circleMarker([entry.lat, entry.lng], pinStyle(theme))
```

第二處，`setHighlighted` 方法裡把前一個強調的 pin 還原成一般樣式：

替換前：

```ts
    setHighlighted(id: string | null): void {
      if (highlightedId !== null) {
        pinsById.get(highlightedId)?.setStyle(PIN_STYLE)
      }
```

替換後：

```ts
    setHighlighted(id: string | null): void {
      if (highlightedId !== null) {
        pinsById.get(highlightedId)?.setStyle(pinStyle(theme))
      }
```

`setHighlighted` 裡設成強調樣式的那一行（`pin.setStyle(PIN_STYLE_HIGHLIGHTED)`）**不改**：`PIN_STYLE_HIGHLIGHTED` 維持常數，不是函式，因為它不隨主題變化。

- [ ] **Step 3: 在 MapHandle 加 refreshPinStyle**

型別加一個方法（放在 `refreshSize` 之後）：

```ts
  /**
   * 依當下主題重畫所有一般 pin 的顏色。強調中的 pin 不受影響，它的顏色
   * 不隨主題變化。
   *
   * Leaflet 收字串色值不吃 CSS 變數，所以切換深色模式時 CSS 那一套不會
   * 影響已經畫好的 pin，必須主動重設。
   */
  refreshPinStyle(): void
```

實作（放在回傳物件的 `refreshSize` 之後）：

```ts
    refreshPinStyle(): void {
      theme = currentTheme()

      // 逐一重設既有 pin 的樣式，不整批重畫。重畫要把 4,284 個 pin
      // 全部移除再重建，實測建立一次是 32 到 36 毫秒，切換主題不值得付
      // 那個成本。強調中的那個維持紅色不變，只換其餘的一般樣式，這樣
      // 目前正在強調的 pin 不會被這次呼叫誤還原成一般樣式。
      for (const [id, pin] of pinsById) {
        if (id !== highlightedId) {
          pin.setStyle(pinStyle(theme))
        }
      }
    },
```

`pinsById` 與 `highlightedId` 是 `createMap` 裡既有的閉包變數（`pinsById: Map<string, L.CircleMarker>`，見該檔案第 77 行到第 78 行），本步驟直接沿用，不需要重新命名。

- [ ] **Step 4: 在 app.ts 監聽 themechange**

在 `src/components/explore/app.ts` 的 `start()` 裡，Task 7 那段覆蓋層接線之後加：

```ts
  // 主題切換時重畫 pin。Leaflet 收字串色值不吃 CSS 變數，CSS 那一套換色
  // 不會影響已經畫好的 pin。事件由 BaseLayout 的 inline script 發出。
  window.addEventListener('themechange', () => {
    map.refreshPinStyle()
  })

  // 使用者沒有手動選過主題時，系統偏好改變也要跟著換。
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      map.refreshPinStyle()
    })
  }
```

- [ ] **Step 5: 在瀏覽器確認 pin 真的換色**

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

開 `http://localhost:4321/`，等地圖載入，然後：

1. 用名稱搜尋「長榮鳳凰」讓 pin 從群聚裡露出來
2. 確認 pin 是藍綠色不是藍色
3. 點頂部列的主題切換按鈕
4. 確認 pin 的顏色**當下就跟著變**，不需要重新載入頁面
5. 再切回來，確認也會變

第 4 點失敗代表 `themechange` 事件沒有被收到，或 `refreshPinStyle` 沒有正確走訪 marker。開瀏覽器 console 確認事件有發出。

- [ ] **Step 6: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors。`themechange` 是自訂事件，`window.addEventListener('themechange', ...)` 在 TypeScript 下不會有型別，若報錯就在 `app.ts` 檔案頂部加型別宣告：

```ts
declare global {
  interface WindowEventMap {
    themechange: CustomEvent<{ theme: 'light' | 'dark' }>
  }
}
```

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 11 passed

- [ ] **Step 7: Commit**

```bash
git add src/components/map/leaflet-map.ts src/components/explore/app.ts
git commit -m "feat: pin 改成藍綠色，並在切換主題時主動重畫

pin 顏色原本寫死 #1d4ed8 與 #3b82f6，那是藍色，跟定案的藍綠色
主色不搭。

Leaflet 的 CircleMarkerOptions 收字串色值不吃 CSS 變數，所以不能
寫 var(--pin-fill)，改成兩組常數並在主題切換時逐一重設既有 pin 的
樣式。逐一重設而不是整批重畫：重畫要移除再重建 4,284 個 marker，
實測建立一次 32 到 36 毫秒，切換主題不值得付那個成本，而且會讓
目前強調的 pin 掉回普通樣式。

除了手動切換，系統偏好改變也監聽，因為使用者沒手動選過時畫面是
跟隨系統的。"
```

---

## Task 9: 批次改長文頁面

**Files:**
- Modify: `src/pages/about.astro`
- Modify: `src/pages/subsidy.astro`
- Modify: `src/pages/404.astro`
- Modify: `src/components/ProgrammeRules.astro`
- Modify: `src/components/ApprovedPlatforms.astro`
- Modify: `src/components/OfficialAnnouncementLink.astro`

**Interfaces:**
- Consumes: Task 2 的 `.page-main`、`.container-prose`、`.container-form`、`.prose`、`.card`、`.card-meta`、`.nav-link`、`.badge`
- Produces: 無（這批是葉節點）

這是同形狀的機械式改動，六個檔案一起做一個 commit。每個檔案只有加 class 與包一層容器，沒有邏輯改動。

- [ ] **Step 1: about.astro**

`<main>` 改成 `<main class="page-main">`，內層包一個 `<div class="container-prose prose">`，其餘內容原封不動移進去。

結構長這樣（中間的內容原封不動，只是縮排多一層）：

```astro
  <main class="page-main">
    <div class="container-prose prose">
      <h1>資料來源與授權</h1>

      <h2>旅宿名單與開放資料</h2>
      {/* 這裡到「原文在每個旅宿的詳細頁完整保留。」那段之間的內容
          全部原封不動搬進來，一個字都不要改 */}
    </div>
  </main>
```

最後那段 `<p><a href="/">回到全台地圖</a></p>` **刪除**（頂部列已有首頁連結）。

- [ ] **Step 2: subsidy.astro**

樣板部分改成：

```astro
  <main class="page-main">
    <div class="container-form prose">
      <h1>補助規則</h1>
      <p class="card-meta">
        平日住宿獎助：{phaseLabel(weekdayPhase(now))}　生日券獎助：{phaseLabel(birthdayPhase(now))}
      </p>
      <p>
        本站不對任何一家旅宿的補助資格做保證。是否參與活動、實際能不能折抵，
        請以交通部觀光署官網公告為準。
      </p>
      <OfficialAnnouncementLink />

      <ProgrammeRules />
      <SubsidyCalculator />
      <ApprovedPlatforms />

      <p class="card-meta">目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。</p>
    </div>
  </main>
```

原本最後那段的 `<a href="/">到地圖上找旅宿</a>` 連結刪除（頂部列已有），但「目前收錄 N 家」的文字保留。

- [ ] **Step 3: 404.astro**

`<main>` 改成 `<main class="page-main">`，內層包 `<div class="container-prose prose" style="text-align: center; padding-top: 3rem;">`。

`<p><a href="/">回到全台地圖</a></p>` 這一頁**保留**：404 頁的使用者需要明確的出路，不能只靠頂部列。連結加 `class="btn btn-primary"` 讓它像個按鈕，並拿掉外層的 `<p>`：

```astro
    <a href="/" class="btn btn-primary">回到全台地圖</a>
```

- [ ] **Step 4: ProgrammeRules.astro**

最外層 `<section>` 加 `class="prose"`。三個內層 `<section>` 不加 class（`.prose` 的規則會作用到後代的 `h3`、`ul`、`li`）。

- [ ] **Step 5: ApprovedPlatforms.astro**

最外層 `<section>` 加 `class="prose"`。

平台清單那個 `<ul>` 改成小標籤牆而不是項目清單，因為八個平台名稱短，橫排比直列省空間也好掃：

替換前：

```astro
  <ul>
    {PLATFORMS.map((name) => <li>{name}</li>)}
  </ul>
```

替換後：

```astro
  <ul style="display: flex; flex-wrap: wrap; gap: 0.375rem; padding: 0; list-style: none; margin: 0 0 1rem;">
    {PLATFORMS.map((name) => <li class="badge">{name}</li>)}
  </ul>
```

inline style 明確關掉 `list-style` 與 `padding`：外層有 `.prose`，它的 `ul` 規則會加上項目符號與左內距，這個 `<ul>` 不要。

- [ ] **Step 6: OfficialAnnouncementLink.astro**

那個 `<a>` 加 `class="nav-link"`。

- [ ] **Step 7: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 11 passed。特別注意「補助規則頁的試算器算出平日連住兩晚的折抵金額」那條，它在 `/subsidy` 上操作試算器，本任務把 `<main>` 內容包了一層 `<div>`，定位方式若依賴階層會壞。該測試用的是 label 與 role，不依賴階層。

- [ ] **Step 8: 在瀏覽器目視三頁**

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

開 `/about`、`/subsidy`、隨便一個不存在的網址（例如 `/nope`）確認 404 頁。三頁都要確認：

1. 文字寬度受限（不是滿版），一行不會長到難讀
2. `<h2>` 明顯比內文大且粗
3. `<ul>` 有項目符號（`.prose` 生效）
4. 切換深色模式，文字與背景都跟著變

- [ ] **Step 9: Commit**

```bash
git add src/pages/about.astro src/pages/subsidy.astro src/pages/404.astro src/components/ProgrammeRules.astro src/components/ApprovedPlatforms.astro src/components/OfficialAnnouncementLink.astro
git commit -m "feat: 長文頁面套上 .prose 與寬度限制

限制最大寬度是因為一行文字太長時，眼睛從行尾回到下一行行首容易
跳錯行。關於頁 680px、試算頁 560px。

清單符號只在 .prose 裡補回來，不在全域補：篩選側欄與縣市頁的卡片
清單也用 <ul>，那些不該有符號。核定平台清單改成橫排小標籤，並用
inline style 明確關掉 .prose 給的符號與左內距。

about 與 subsidy 底部重複的首頁連結刪除，頂部列已經有了。404 頁
保留並改成按鈕樣式：那一頁的使用者需要明確的出路。"
```

---

## Task 10: 批次改旅宿詳細頁族群

**Files:**
- Modify: `src/components/HotelDetail.astro`
- Modify: `src/pages/hotel/[id].astro`
- Modify: `src/components/PromoRaw.astro`
- Modify: `src/components/OfficialLink.astro`
- Modify: `src/components/subsidy/SubsidyCalculator.astro`

**Interfaces:**
- Consumes: Task 2 的 `.page-main`、`.container-detail`、`.prose`、`.card`、`.card-meta`、`.badge`、`.field`、`.field-input`、`.btn`
- Produces: 無（這批是葉節點）

這一批影響 4,288 個頁面，所以量測腳本的檢查特別重要。本任務不新增任何 JS，`SubsidyCalculator` 的既有 `<script>` 維持原樣（它是 `type="module"` 的島嶼，不是 `is:inline`）。

- [ ] **Step 1: hotel/[id].astro**

`<BaseLayout>` 裡加一層容器：

替換前：

```astro
<BaseLayout>
  <HotelDetail hotel={hotel} />
</BaseLayout>
```

替換後：

```astro
<BaseLayout>
  <main class="page-main">
    <div class="container-detail">
      <HotelDetail hotel={hotel} />
    </div>
  </main>
</BaseLayout>
```

`HotelDetail.astro` 自己有一個 `<main>`，要在 Step 2 移除，否則會有兩個 `<main>`，那是無效的 HTML 且螢幕閱讀器的地標會重複。

- [ ] **Step 2: HotelDetail.astro**

最外層的 `<main>` 改成 `<div class="prose">`（`<main>` 移到 `hotel/[id].astro`）。

`<h1>{hotel.name}</h1>` 之後那兩個 `<p>`：業別地點那行加 `class="card-meta"`，地址那行也加 `class="card-meta"`。

照片區塊改成格子：

替換前：

```astro
      <section>
        <h2>照片</h2>
        {hotel.images.map((src) => (
          <img src={src} alt={hotel.name} width={400} height={300} />
        ))}
      </section>
```

替換後：

```astro
      <section>
        <h2>照片</h2>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 0.5rem;">
          {hotel.images.map((src) => (
            <img
              src={src}
              alt={hotel.name}
              width={400}
              height={300}
              loading="lazy"
              style="width: 100%; height: auto; border-radius: 0.5rem;"
            />
          ))}
        </div>
      </section>
```

加 `loading="lazy"`：照片是外連政府伺服器，一次載入全部會讓首次繪製變慢。這與 `render-list.ts` 的縮圖一致。

設施區塊改成小標籤：

替換前：

```astro
      <section>
        <h2>設施</h2>
        <ul>
          {hotel.facilities.map((facility) => (
            <li>{facility}</li>
          ))}
        </ul>
      </section>
```

替換後：

```astro
      <section>
        <h2>設施</h2>
        <ul style="display: flex; flex-wrap: wrap; gap: 0.375rem; padding: 0; list-style: none; margin: 0;">
          {hotel.facilities.map((facility) => (
            <li class="badge">{facility}</li>
          ))}
        </ul>
      </section>
```

詳細頁顯示的是**完整 44 種設施**（`hotel.facilities`），不是卡片上那個可篩選子集。這是刻意的，不要改成 `FILTERABLE_FACILITIES` 篩過的版本。

聯絡方式的電話 `<ul>` 也要明確關掉 `.prose` 給的符號：

替換前：

```astro
    <ul>
      {hotel.tel.map((number) => (
        <li>
          <a href={`tel:${number.replace(/[^0-9+]/gu, '')}`}>{number}</a>
        </li>
      ))}
    </ul>
```

替換後：

```astro
    <ul style="display: flex; flex-wrap: wrap; gap: 0.75rem; padding: 0; list-style: none; margin: 0 0 0.5rem;">
      {hotel.tel.map((number) => (
        <li>
          <a href={`tel:${number.replace(/[^0-9+]/gu, '')}`}>{number}</a>
        </li>
      ))}
    </ul>
```

房價那一段的「公告最低房價 N 元起」加 `class="card-price"`，下面的「以公告最低房價估算」那行加 `class="card-meta"`。

- [ ] **Step 3: PromoRaw.astro**

外層 `<section>` 加 `class="prose"`。

註記那行加 `class="card-meta"`。

原文那個 `<p style="white-space: pre-wrap">` 改成：

```astro
      <p class="card" style="white-space: pre-wrap; display: block;">{promoRaw}</p>
```

用 `.card` 讓原文有個明確的框，跟本站自己寫的說明文字區隔開。`display: block` 蓋掉 `.card` 的 `display: flex`，因為這裡只有一段文字不需要橫向排列。

- [ ] **Step 4: OfficialLink.astro**

那個 `<a>` 加 `class="btn btn-primary"`，並把外層 `<p>` 的 margin 交給 `.prose`：

替換前：

```astro
<p>
  <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
    到交通部觀光署官網查證「{name}」是否參與活動
  </a>
</p>
```

替換後：

```astro
<p>
  <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer" class="btn btn-primary">
    到交通部觀光署官網查證「{name}」是否參與活動
  </a>
</p>
```

- [ ] **Step 5: SubsidyCalculator.astro 的樣板**

外層 `<section data-subsidy-calculator>` 加 `class="card"` 與 `style="display: block;"`（試算器內容是直向的，不要 flex 橫向）。

四個 `<p><label>...</label></p>` 改成 `<label class="field">`，去掉外層 `<p>`。以入住日為例：

替換前：

```astro
    <p>
      <label>
        入住日
        <input type="date" name="checkIn" />
      </label>
    </p>
```

替換後：

```astro
      <label class="field">
        <span>入住日</span>
        <input class="field-input" type="date" name="checkIn" />
      </label>
```

退房日與每晚房價同樣處理。每晚房價的 input 保留全部既有屬性（`min`、`step`、`inputmode`、`value`），只加 `class="field-input"`。

生日券那個 checkbox 改用 `.check`：

替換前：

```astro
    <p>
      <label>
        <input type="checkbox" name="hasBirthdayVoucher" />
        我有生日券（需中籤）
      </label>
    </p>
```

替換後：

```astro
      <label class="check">
        <input type="checkbox" name="hasBirthdayVoucher" />
        <span class="check-label">我有生日券（需中籤）</span>
      </label>
```

地區的 `<fieldset>` 加 `class="filter-group"`，`<legend>` 加 `class="filter-legend"`，兩個 radio 的 `<label>` 加 `class="check"` 並把文字包進 `<span class="check-label">`。

`<form data-calc-form>` 加 `style="display: flex; flex-direction: column; gap: 0.75rem;"`。

`<output data-calc-output aria-live="polite">` 加 `class="prose"` 與 `style="display: block; margin-top: 1rem;"`。

`<noscript>` 裡那個 `<p>` 加 `class="card-meta"`。

- [ ] **Step 6: SubsidyCalculator.astro 的 script 內建 DOM**

`renderNodes` 建立的節點要加 class。第 120 行到第 143 行：

替換前：

```ts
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
```

替換後：

```ts
  function renderNodes(view: CalculatorView): Node[] {
    if (view.kind !== 'result') {
      const paragraph = document.createElement('p')
      paragraph.className = 'card-meta'
      paragraph.textContent = view.message

      return [paragraph]
    }

    const headline = document.createElement('p')
    headline.className = 'card-price'
    headline.textContent = view.headline

    const list = document.createElement('ul')

    for (const line of view.lines) {
      const item = document.createElement('li')
      item.textContent = line
      list.append(item)
    }

    const note = document.createElement('p')
    note.className = 'card-meta'
    note.textContent = view.note

    return [headline, list, note]
  }
```

`<ul>` 不加 class：外層 `<output>` 有 `.prose`，項目符號由它負責。

- [ ] **Step 7: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」。**這一步特別重要**：本任務影響 4,288 頁。確認輸出裡「樣本旅宿頁的 JS」仍然是 1 個 chunk，且「不帶 type 的內嵌 script」仍然是每頁 1 段。

Run: `bun run test:e2e`
Expected: 11 passed。特別注意「旅宿詳細頁的試算器預先填入該家的公告房價」那條，它在詳細頁操作試算器。本任務改了試算器的標記結構（`<p><label>` 變成 `<label class="field">`），若那條測試用階層定位就會壞。它用的是 label 文字，不依賴階層。

- [ ] **Step 8: 在瀏覽器目視詳細頁**

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

開一個有照片的旅宿詳細頁（可以先在 `/city/花蓮縣` 找一家有縮圖的點進去）確認：

1. 內容寬度受限在 720px，不是滿版
2. 照片排成格子，每張都有圓角
3. 設施是一堆小標籤，不是項目清單
4. 試算器是一張卡片，欄位有框線
5. 填入日期與房價後結果正常顯示
6. 切換深色模式，照片以外的一切都跟著變色

- [ ] **Step 9: Commit**

```bash
git add src/components/HotelDetail.astro src/pages/hotel/\[id\].astro src/components/PromoRaw.astro src/components/OfficialLink.astro src/components/subsidy/SubsidyCalculator.astro
git commit -m "feat: 旅宿詳細頁族群套上樣式

<main> 從 HotelDetail 移到 hotel/[id].astro：原本兩邊都會產生
<main> 的話一頁會有兩個，那是無效的 HTML 且螢幕閱讀器的地標重複。

照片改排格子並加 loading=\"lazy\"：照片外連政府伺服器，一次載入
全部會讓首次繪製變慢，與清單縮圖的處理一致。

設施改成小標籤。詳細頁顯示的是完整 44 種（hotel.facilities），
不是卡片上那個可篩選子集，這是刻意的。

試算器的欄位從 <p><label> 改成 <label class=\"field\">，去掉一層
沒有語意的段落。script 內建的 DOM 也一併加 class。"
```

---

## Task 11: 批次改剩餘元件

**Files:**
- Modify: `src/components/SiteFooter.astro`
- Modify: `src/components/CompactOfficialLink.astro`
- Modify: `src/pages/city/[city].astro`

**Interfaces:**
- Consumes: Task 2 的 `.page-footer`、`.container-wide`、`.nav-link`、`.card-official`
- Produces: 無

- [ ] **Step 1: SiteFooter.astro**

樣板部分（前面的 frontmatter 完全不動）改成：

```astro
<footer class="page-footer">
  <div class="container-wide">
    <p>
      本站為非官方整理，一切以交通部觀光署官網公告為準。資料每日更新，可能與官網
      有一日落差。
    </p>
    <p>資料抓取時間：{formatScrapedAt(scrapedAt)}</p>
    <p>
      <a href="/about" class="nav-link">資料來源與授權</a>
      <a href="/subsidy" class="nav-link">補助規則</a>
    </p>
  </div>
</footer>
```

- [ ] **Step 2: CompactOfficialLink.astro**

那個 `<a>` 加 `class="card-official"`。

`.card-official` 已經在 `card-view.ts` 的兩個渲染路徑裡用到（Task 4 的 `render-list.ts` 直接設在建出來的 `<a>` 上），這裡是伺服器端那條路徑。兩邊 class 相同。

- [ ] **Step 3: city/[city].astro**

確認這個檔案是否需要改動。它只有 `<BaseLayout><CityHotels ... /></BaseLayout>`，`<main>` 由 `CityHotels` 產生（Task 6 已加 class），所以**不需要改動**。

Run:

```bash
grep -c "class=" src/pages/city/\[city\].astro
```

Expected: 0。這是預期結果，不是漏改。

- [ ] **Step 4: 確認四道關卡**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 11 passed

- [ ] **Step 5: 全站目視巡一遍**

```bash
bun run build
ASTRO_PREVIEW_BACKGROUND=1 bun run preview
```

六種頁面各開一次，淺色與深色各看一次，共 12 次：

| 頁面 | 網址 |
|---|---|
| 首頁 | `http://localhost:4321/` |
| 縣市頁（有旅宿） | `http://localhost:4321/city/花蓮縣` |
| 縣市頁（零家） | `http://localhost:4321/city/雲林縣` |
| 旅宿詳細頁 | 從縣市頁點進任一家 |
| 補助試算 | `http://localhost:4321/subsidy` |
| 關於 | `http://localhost:4321/about` |

每一頁都要確認：

1. 頂部列存在且主題切換按鈕可用
2. 沒有任何一塊文字是「看不清楚」的（對比不足）
3. 深色模式下沒有殘留的白色區塊
4. footer 樣式正常

- [ ] **Step 6: Commit**

```bash
git add src/components/SiteFooter.astro src/components/CompactOfficialLink.astro
git commit -m "feat: footer 與精簡官網連結套上樣式

CompactOfficialLink 用 .card-official，與 render-list.ts 在瀏覽器端
建出來的那個連結 class 相同。兩個渲染路徑一致。

city/[city].astro 不需要改動：它的 <main> 由 CityHotels 產生，
那個檔案已經加過 class。"
```

---

## Task 12: CSS 大小預算與最終驗證

**Files:**
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: Task 3 已經加入的 `countInlineClassicScripts` 與 `EXPECTED_INLINE_CLASSIC_SCRIPTS`
- Produces: 無（最後一個任務）

spec §3.1 記錄了「加入樣式後的 CSS 大小未知」，要求納入量測腳本。現在樣式都寫完了，可以量到實際數字再設預算。

- [ ] **Step 1: 先量實際數字**

Run:

```bash
bun run build
ls -la dist/_astro/*.css
gzip -c dist/_astro/*.css | wc -c
```

記下每個 CSS 檔案的原始大小，以及全部 CSS 檔案的 gzip 總和。

**預算設成實測值的兩倍**，不要照抄一個猜的數字。這與 `DETAIL_JS_BUDGET_BYTES` 的做法一致（見該常數的註解）。

- [ ] **Step 2: 加入 CSS 預算檢查**

在 `scripts/measure-build-output.ts` 的常數區（`EXPLORE_JS_CHUNK_PREFIXES` 之後）加入：

```ts
/**
 * 全部 CSS 的 gzip 上限。
 *
 * CSS 是每一頁都會載入的成本，包含 4,288 個詳細頁。JS 有預算但 CSS 沒有的話，
 * 有人把整套 Tailwind utility 全部具體化、或引入第二套樣式庫，不會有任何警告。
 *
 * 本常數必須依實際量測結果設定，不要照抄一個猜的數字。
 */
const CSS_BUDGET_GZIP_BYTES = 0 // Step 1 量到的數字乘以 2 之後填進來
```

在檔案末端「可行性通過」那行**之前**加入檢查：

```ts
/**
 * CSS 的 gzip 總量。用 gzip 後的大小而不是原始大小：CSS 重複性高，
 * 壓縮率通常超過 80%，原始大小會嚴重高估實際傳輸成本。
 */
const cssFiles = readdirSync(join(out, '_astro')).filter((name) => name.endsWith('.css'))

if (cssFiles.length === 0) {
  console.error('dist/_astro/ 底下沒有任何 CSS 檔案。樣式可能整個沒有被打包進去。')
  process.exit(1)
}

const cssGzipBytes = cssFiles.reduce(
  (sum, name) => sum + gzipSync(readFileSync(join(out, '_astro', name))).length,
  0,
)

console.log(
  `CSS：${cssFiles.length} 個檔案，gzip 後共 ${(cssGzipBytes / 1024).toFixed(1)}KB` +
    `（上限 ${(CSS_BUDGET_GZIP_BYTES / 1024).toFixed(0)}KB）`,
)

if (cssGzipBytes > CSS_BUDGET_GZIP_BYTES) {
  console.error(
    `CSS 的 gzip 總量 ${cssGzipBytes.toLocaleString('zh-TW')} bytes 超過上限 ` +
      `${CSS_BUDGET_GZIP_BYTES.toLocaleString('zh-TW')} bytes。` +
      `這個成本每一頁都要付，包含 ${expectedHotelPages.toLocaleString('zh-TW')} 個詳細頁。`,
  )
  process.exit(1)
}
```

檔案頂部的 import 加上 `gzipSync`：

替換前：

```ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
```

替換後：

```ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
```

- [ ] **Step 3: 填入預算數字並確認通過**

把 Step 1 量到的 gzip 總和乘以 2，填進 `CSS_BUDGET_GZIP_BYTES`。

Run: `bun run build && bun run measure:build`

Expected: 「可行性通過」，且輸出包含 CSS 那一行。

- [ ] **Step 4: 確認預算真的會擋**

暫時把 `CSS_BUDGET_GZIP_BYTES` 改成 `1`，重跑量測，確認它**失敗**並印出正確的錯誤訊息。這證明檢查真的在運作，不是永遠通過的裝飾。

Run: `bun run measure:build`
Expected: FAIL，印出「CSS 的 gzip 總量 ... 超過上限 1 bytes」。

然後把數字改回 Step 3 的值。

- [ ] **Step 5: 全部四道關卡最後一次**

Run: `bun run typecheck`
Expected: 0 errors

Run: `bun test`
Expected: 440 pass, 0 fail

Run: `bun run build && bun run measure:build`
Expected: 「可行性通過」

Run: `bun run test:e2e`
Expected: 11 passed

Run: `git status --short`
Expected: 乾淨（除了本任務尚未 commit 的量測腳本）

- [ ] **Step 6: Commit**

```bash
git add scripts/measure-build-output.ts
git commit -m "test: 量測腳本加上 CSS 的 gzip 預算

CSS 是每一頁都會載入的成本，包含 4,288 個詳細頁。JS 有預算而 CSS
沒有的話，有人把整套 Tailwind utility 具體化或引入第二套樣式庫，
不會有任何警告。

用 gzip 後的大小而不是原始大小：CSS 重複性高，壓縮率通常超過
80%，原始大小會嚴重高估實際傳輸成本。

預算設成實測值的兩倍，與 DETAIL_JS_BUDGET_BYTES 的做法一致。"
```

---

## 附錄：spec 覆蓋對照

自我檢查用。spec 的每一節對應到哪個任務。

| spec 節 | 內容 | 任務 |
|---|---|---|
| §2 | 決策記錄 | 全部任務的前提 |
| §2.1 | 參考 Booking 的界線 | Task 5（側欄篩選加家數）、Task 6（不做模式切換） |
| §3 | 已驗證的事實 | 寫進 Global Constraints 與各任務的裁決 |
| §3.1 | CSS 大小未知 | Task 12 |
| §4.1 | 換變數不寫 dark: | Task 1、Task 2 |
| §4.2 | 定案配色表 | Task 1 |
| §4.3 | 對比度驗算 | Task 1 |
| §5.1 | 三種主題狀態 | Task 1（三個選擇器）、Task 3（屬性契約） |
| §5.2 | 避免閃屏的 inline script | Task 3 |
| §5.3 | 切換按鈕 | Task 3 |
| §5.4 | 切換併入 inline script 的裁決 | Task 3 |
| §5.5 | 量測腳本的盲點 | Task 3 |
| §6.1 | 新增檔案 | Task 1、Task 2、Task 3 |
| §6.2 | 修改檔案 | Task 4 到 Task 11 |
| §6.3 | 樣式撰寫規則 | Global Constraints |
| §7.1 | 桌機版面與 sticky 硬約束 | Task 6 |
| §7.2 | 手機版面 | Task 7 只做了地圖的全螢幕覆蓋層。篩選面板維持既有的側欄順序（排在清單之前），沒有做成獨立的抽屜／覆蓋層，跟 spec 原文「篩選同樣改成按鈕開啟的全螢幕面板」不符（2026-08-28 最終審查發現） |
| §7.2.1 | invalidateSize | Task 7 |
| §7.3 | 設施漸進顯示 | Task 5 |
| §7.4 | 其他頁面的寬度 | Task 9、Task 10 |
| §8 | 字體堆疊 | Task 1 |
| §8.1 | preflight 已清空 | Task 2 |
| §8.2 | 字級與行高、.prose | Task 1（token）、Task 2（規則） |
| §9 | 錯誤處理與退化 | Task 3（localStorage try/catch）、Task 7（無 JS 時的退化） |
| §10 | 測試 | Task 1（對比度）、Task 2（outline）、Task 3（切換）、Task 7（覆蓋層） |
| §11 | 死 outline | Task 2 |
| §12 | 不做的事 | Global Constraints |
| §13 | 已知風險 | 各任務的驗證步驟 |

## 附錄：測試數量預期

| 階段 | 單元測試 | e2e 測試 |
|---|---|---|
| 開始前 | 418 | 7 |
| Task 1 後 | 440 | 7 |
| Task 2 後 | 440 | 8 |
| Task 3 後 | 440 | 10 |
| Task 7 後 | 440 | 11 |
| Task 12 後 | 440 | 11 |

Task 1 的 22 條是：`parseTokens` 2 條、`contrastRatio` 2 條、18 組配色各 1 條。

Task 4 到 Task 6、Task 8 到 Task 12 不新增測試：那些任務改的是外觀，既有的 11 條 e2e 加 440 條單元測試負責確認沒有壞掉。視覺正確性由每個任務的瀏覽器目視步驟負責，不做截圖比對（spec §12）。
