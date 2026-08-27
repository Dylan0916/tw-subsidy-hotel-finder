# Astro 遷移 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 5 個頁面、1 個 layout、8 個元件從 Next.js App Router 改寫成 Astro，行為完全不變，讓純內容頁不再送出任何 JS。

**Architecture:** Astro static build（`dist/`）取代 Next.js `output: 'export'`（`out/`）。`lib/` 的 29 個檔案與 345 個測試完全不動，它們是無框架依賴的純 TypeScript。頁面元件全部是純顯示（零 `'use client'`、零 React hook），所以是 1 對 1 翻譯，不需要重新設計狀態。

**Tech Stack:** Bun、TypeScript 6.0.3、Astro 7.2.8、`@astrojs/check`、Tailwind CSS v4（`@tailwindcss/vite`）、`bun test`

**Spec:** `docs/superpowers/specs/2026-08-27-astro-migration-design.md`

## Global Constraints

以下每一條都是硬要求，每個任務的驗收都隱含包含本節。

- **TypeScript 鎖在 `^6.0.3`。不可升到 7。** TS 7 的原生編譯器沒有 `astro check` 依賴的 programmatic API，升上去會讓所有 `.astro` 檔案完全失去型別檢查。見 spec §3.4、§4。
- **`noUncheckedIndexedAccess: true` 必須保留。** 已實測它在 `extends astro/tsconfigs/strict` 之後仍然生效。
- **`tsconfig.json` 的 `types` 必須包含 `"bun"`。** 已實測：少了它，`astro check` 會在 `lib/data/build-time.ts` 報三個 `Cannot find name 'process'` / `node:fs` / `node:path` 錯誤，因為 `astro check` 連 `lib/` 一起檢查。
- **`typecheck` script 是 `tsc --noEmit && astro check`。** 兩半都要通過。
- **`lib/` 底下所有檔案唯讀。** 不可修改任何 `lib/**` 檔案，**特別是不可修改任何 `.test.ts`**。若某個 `lib/` 測試需要改才能過，代表移植動到了不該動的東西，停下來報告。
- **345 個測試必須全綠。** 不是「大部分綠」，也不是「新的數字」。
- **島嶼不用任何前端框架。** 不引入 React、Preact、Vue、Svelte。本計畫其實不產生任何島嶼（沒有互動），這條是給後續計畫的護欄。
- **URL 不可改變。** `/`、`/city/<縣市>/`、`/hotel/<id>/`、`/subsidy/`、`/about/`。已實測 Astro 預設的 `build.format: 'directory'` 產出 `<路徑>/index.html`，與現在 `trailingSlash: true` 相同，且中文路徑是字面 UTF-8 不是 percent-encoded。
- **`OFFICIAL_URL` 只能有一份定義。** 見 Task 2。複製成三份直接違反第一份計畫的裁決 U16。
- **`buildHotelMap` 的呼叫必須保留在 `getStaticPaths` 裡。** 它的重複 id throw 是全專案唯一的重複 id 檢查。見 Task 1。
- **要清空重 build 時用 `mv` 把舊目錄搬走，不要用 `rm -rf`。** 這個 repo 的 `rm -rf` 會被權限系統擋下。搬到 scratchpad 即可，不要重試被擋的指令，也不要為了繞過而跳過清空。
- **註解一律繁體中文或英文，不可用簡體。** 現有元件的註解全部照搬，不可刪減：它們記錄的是仍然成立的約束（例如 `HotelSummary` 的 `h2` 階層假設、`CompactOfficialLink` 的 WCAG 2.4.4／2.5.3 理由）。
- **不可用破折號（`——`、`—`、`–`、` - `）當句中停頓。** 適用於所有新寫的註解與 commit message。

---

## File Structure

### 新增

| 檔案 | 職責 |
| --- | --- |
| `astro.config.mjs` | Astro 設定，只掛 Tailwind 的 Vite 插件 |
| `src/styles/global.css` | `@import 'tailwindcss'`，內容與 `app/globals.css` 相同 |
| `src/layouts/BaseLayout.astro` | `<html>`／`<head>`／`<body>`、title 與 description、掛 `SiteFooter` |
| `src/pages/index.astro` | 首頁 |
| `src/pages/404.astro` | 找不到頁面 |
| `src/pages/hotel/[id].astro` | 4,288 個旅宿詳細頁 |
| `src/pages/city/[city].astro` | 22 個縣市頁 |
| `src/pages/subsidy.astro` | 補助規則頁 |
| `src/pages/about.astro` | 資料來源與授權頁 |
| `src/components/official-url.ts` | `OFFICIAL_URL` 唯一定義 |
| `src/components/OfficialLink.astro` | 完整版查證連結 |
| `src/components/CompactOfficialLink.astro` | 精簡版查證連結（卡片用） |
| `src/components/OfficialAnnouncementLink.astro` | 無旅宿名稱版（規則頁用） |
| `src/components/PromoRaw.astro` | 加碼優惠原文 |
| `src/components/HotelSummary.astro` | 旅宿摘要卡片 |
| `src/components/HotelDetail.astro` | 旅宿詳細頁內容 |
| `src/components/CityHotels.astro` | 縣市頁內容（含空狀態） |
| `src/components/ProgrammeRules.astro` | 獎助辦法與限制 |
| `src/components/ApprovedPlatforms.astro` | 核定訂房平台 |
| `src/components/SiteFooter.astro` | 頁尾 |

### 修改

| 檔案 | 改動 |
| --- | --- |
| `package.json` | 換依賴、改 `dev`／`build`／`typecheck` script |
| `tsconfig.json` | `include`／`exclude`／`types`，移除 Next.js 專屬項 |
| `.gitignore` | 移除 `.next/`／`out/`／`next-env.d.ts`，加 `dist/`／`.astro/` |
| `scripts/measure-build-output.ts` | 換靶到 `dist/`，404 清單縮成一項，加逐頁 JS 斷言 |

### 刪除

`app/`（9 檔）、`components/`（6 檔）、`next.config.ts`、`postcss.config.mjs`

### 完全不動

`lib/`（29 檔、345 測試）、`scripts/` 除 `measure-build-output.ts` 以外全部、`data/`、`.github/`

---

## 本計畫已預先裁決的四件事

實作者不必再問，也不可自行改成別的做法。

**零、import 一律用 `@/` 別名，不用相對路徑。**
`tsconfig.json` 的 `paths` 是 `{ "@/*": ["./*"] }`，錨點是 repo 根目錄，
所以 `src/` 底下的東西要寫成 `@/src/components/Foo.astro`、
`@/src/layouts/BaseLayout.astro`，`lib/` 的東西寫成 `@/lib/data/build-time`。
同目錄的檔案也用別名，不要混用 `./foo`，混用會讓讀的人每次都要判斷一次。

已實測（`astro@7.2.8` 加 TypeScript 6.0.3）：透過 `@/` 別名 import `.astro`
元件與 `.ts` 模組，`astro build` 與 `astro check` 都成立，0 errors。

**一、`HotelDetail` 的 5 個私有子元件全部內聯回 `HotelDetail.astro`。**
`PhotoSection`、`ContactSection`、`PriceSection`、`FacilitiesSection`、
`MissingCoordsNote` 每個都只有一個呼叫點，形狀都是「條件成立才輸出一段
`<section>`」。Astro 沒有「同檔案內多個元件」的寫法，拆成 5 個 `.astro` 檔案會為
單次使用的片段付出 5 個檔案的瀏覽成本。內聯後 `HotelDetail.astro` 約 90 行，
在專案的 200 至 400 行慣例內。

**二、`about.astro` 的 3 個子元件同樣內聯。**
`DataSourceSection`、`DisclaimerSection`、`PromoTagSection` 都回傳 React fragment
（`<>...</>`），而 Astro 沒有 `<>` 簡寫，要寫成從 `astro/components` 匯入的
`<Fragment>`。三者都是單次使用，內聯後直接消除這個問題。**不要寫 `<>`，
那會 parse error。**

**三、首頁連到縣市頁的 href 保留 `encodeURIComponent(city)`，不加結尾斜線。**
與現況逐字相同，這是行為保持不變的移植。縣市頁本身改用 `getStaticPaths` 的
`props` 取得 `city` 與 `hotels`，因此 `decodeURIComponent` 這一步消失，
不是被遺漏。

---

## Task 1: Astro 骨架、旅宿詳細頁、並量測 4,288 頁

這個任務刻意包含全部設定加一個完整頁面。理由：設定與 layout 分開沒有任何一方可以
獨立驗收，而且 4,288 頁的 build 時間與輸出大小是唯一能否決整個架構的變數，
必須第一個知道答案。

**Files:**
- Create: `astro.config.mjs`
- Create: `src/styles/global.css`
- Create: `src/layouts/BaseLayout.astro`
- Create: `src/pages/404.astro`
- Create: `src/pages/hotel/[id].astro`
- Create: `src/components/HotelDetail.astro`
- Create: `src/components/SiteFooter.astro`
- Create: `src/components/OfficialLink.astro`
- Create: `src/components/official-url.ts`
- Create: `src/components/PromoRaw.astro`
- Modify: `package.json`
- Modify: `tsconfig.json`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: `readAllHotels()`、`readMeta()` 來自 `@/lib/data/build-time`；`buildHotelMap()` 來自 `@/lib/data/hotel-index`；`hasRealPromo()` 來自 `@/lib/promo/tags`；型別 `HotelDetail`、`Meta` 來自 `@/lib/types`
- Produces:
  - `src/layouts/BaseLayout.astro`，props `{ title?: string; description?: string }`，兩者都有預設值
  - `src/components/official-url.ts` 匯出 `export const OFFICIAL_URL: string`
  - `src/components/OfficialLink.astro`，props `{ name: string }`
  - `src/components/PromoRaw.astro`，props `{ promoRaw: string }`
  - `src/components/SiteFooter.astro`，props `{ scrapedAt: string }`
  - `src/components/HotelDetail.astro`，props `{ hotel: HotelDetail }`

- [ ] **Step 1: 安裝 Astro 相關依賴，移除 Next.js 與 React**

```bash
bun add astro@^7.2.8 @tailwindcss/vite@^4.3.3
bun add -d @astrojs/check@^0.9.10
bun remove next react react-dom @types/react @types/react-dom @tailwindcss/postcss postcss
```

移除 `@tailwindcss/postcss` 與 `postcss` 是因為 Astro 走 Vite，Tailwind v4 對應的是
`@tailwindcss/vite`，PostCSS 那條路徑整條不需要。

- [ ] **Step 2: 刪除 PostCSS 設定**

```bash
git rm postcss.config.mjs
```

- [ ] **Step 3: 建立 `astro.config.mjs`**

```js
import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

// output 預設就是 static，build.format 預設就是 'directory'（產出
// <路徑>/index.html），兩者都與原本 Next.js 的 output: 'export' 加
// trailingSlash: true 行為相同，因此刻意不寫，避免看起來像有選擇過。
export default defineConfig({
  vite: { plugins: [tailwindcss()] },
})
```

- [ ] **Step 4: 建立 `src/styles/global.css`**

```css
@import 'tailwindcss';
```

- [ ] **Step 5: 更新 `tsconfig.json`**

完整內容如下。`types` 拿掉 `react` 與 `react-dom`，**但必須保留 `bun`**：
`astro check` 會連 `lib/` 一起檢查，少了 `bun` 會在 `lib/data/build-time.ts`
報三個找不到 `process`／`node:fs`／`node:path` 的錯誤。

```json
{
  "compilerOptions": {
    "lib": [
      "ESNext",
      "DOM",
      "DOM.Iterable"
    ],
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "types": [
      "bun"
    ],
    "jsx": "preserve",
    "allowJs": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "incremental": true,
    "paths": {
      "@/*": [
        "./*"
      ]
    }
  },
  "include": [
    "lib",
    "scripts",
    "tests",
    "src"
  ],
  "exclude": [
    "node_modules",
    "dist"
  ]
}
```

改動摘要：`types` 移除 `react`／`react-dom`；`jsx` 從 `react-jsx` 改
`preserve`（沒有 React 了，但 Astro 的型別產物仍需要一個合法值）；移除
`plugins` 的 `next` 項；`include` 的 `app` 改 `src`，移除 `next-env.d.ts` 與兩個
`.next/types` 項；`exclude` 的 `out` 改 `dist`。

- [ ] **Step 6: 更新 `.gitignore`**

移除這三行：

```
.next/
out/
next-env.d.ts
```

加上這兩行：

```
dist/
.astro/
```

`public/data/`、`.superpowers/`、`node_modules/`、`.vercel/`、`*.log`、
`.DS_Store`、`.env`、`.env.*`、`!.env.example`、`*.tsbuildinfo` 全部保留不動。

- [ ] **Step 7: 更新 `package.json` 的 script**

```json
"dev": "astro dev",
"build": "astro build",
"typecheck": "tsc --noEmit && astro check",
```

`prebuild`、`test`、`test:coverage`、`pipeline`、`verify:data`、`measure:build`
全部不動。**`prebuild` 的名字絕對不能改**：Bun 會在 `build` 前自動執行同名的
`pre` script，那是 `public/data/` 被填滿的唯一觸發點。

- [ ] **Step 8: 建立 `src/components/official-url.ts`**

```ts
/**
 * 官方活動網站。三個查證連結元件共用這一份定義。
 *
 * 這個常數只能有一份。第一份 UI 計畫的裁決 U16 已確認它是單一權威：
 * 三個元件的可見文字與無障礙名稱各不相同，但指向的網址是同一個概念，
 * 複製三份的話官方換網址時會漏改。
 */
export const OFFICIAL_URL = 'https://taiwantravel.tad.gov.tw/'
```

- [ ] **Step 9: 建立 `src/components/OfficialLink.astro`**

```astro
---
import { OFFICIAL_URL } from '@/src/components/official-url'

/**
 * 到官方查證的連結。本站不對任何一家旅宿的補助資格做保證：
 * 訂房資格規則只有二手來源（官方 Q&A 頁面實測回 HTTP 404），
 * 而規則寫錯的代價是使用者實際損失 2,000 元。
 */
type Props = { name: string }

const { name } = Astro.props
---

<p>
  <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
    到交通部觀光署官網查證「{name}」是否參與活動
  </a>
</p>
```

- [ ] **Step 10: 建立 `src/components/PromoRaw.astro`**

`style={{ whiteSpace: 'pre-wrap' }}` 是 JSX 的物件寫法，Astro 要用字串。

```astro
---
import { hasRealPromo } from '@/lib/promo/tags'

/**
 * 加碼優惠原文。標籤解析一定會有漏抓與誤判（實測 1,250 家有原文，其中 628 家
 * 抽不出任何標籤），所以原文必須完整顯示，標籤只是輔助掃視。
 */
type Props = { promoRaw: string }

const { promoRaw } = Astro.props
const shouldRender = hasRealPromo(promoRaw)
---

{
  shouldRender && (
    <section>
      <h2>加碼優惠</h2>
      <p>以下為業者自行填寫的原文。標籤為自動整理，僅供參考，實際內容以旅宿公告為準。</p>
      <p style="white-space: pre-wrap">{promoRaw}</p>
    </section>
  )
}
```

- [ ] **Step 11: 建立 `src/components/SiteFooter.astro`**

原本兩個連結之間用 JSX 的 `{' '}` 隔開。這裡寫成同一行、中間一個字面空白，
HTML 的空白摺疊會得到同樣的視覺結果。

```astro
---
function formatScrapedAt(scrapedAt: string): string {
  const date = new Date(scrapedAt)

  if (Number.isNaN(date.getTime())) {
    return '時間不明'
  }

  return date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })
}

type Props = { scrapedAt: string }

const { scrapedAt } = Astro.props
---

<footer>
  <p>
    本站為非官方整理，一切以交通部觀光署官網公告為準。資料每日更新，可能與官網
    有一日落差。
  </p>
  <p>資料抓取時間：{formatScrapedAt(scrapedAt)}</p>
  <p>
    <a href="/about">資料來源與授權</a> <a href="/subsidy">補助規則</a>
  </p>
</footer>
```

- [ ] **Step 12: 建立 `src/layouts/BaseLayout.astro`**

**`charset` 與 `viewport` 必須明寫。** 已實測 Next.js 會自動注入這兩個 meta
（`<meta charSet="utf-8"/>` 與
`<meta name="viewport" content="width=device-width, initial-scale=1"/>`），
Astro 不會。少了 `viewport`，手機上會以桌面寬度縮小顯示，是真實的顯示退步。

預設的 title 與 description 逐字取自原本 `app/layout.tsx` 的 `metadata`。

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

- [ ] **Step 13: 建立 `src/pages/404.astro`**

原本沒有自訂 404 頁面，Next.js 用內建的。這裡建一個最小的，因為 Astro 需要它
才會產出 `dist/404.html`，而量測腳本的頁數斷言依賴這個檔案存在。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
---

<BaseLayout title="找不到頁面 | 平日住宿補助旅宿地圖" description="找不到這個頁面。">
  <main>
    <h1>找不到這個頁面</h1>
    <p>網址可能有誤，或這家旅宿已經不在活動名單裡。</p>
    <p><a href="/">回到全台地圖</a></p>
  </main>
</BaseLayout>
```

- [ ] **Step 14: 建立 `src/components/HotelDetail.astro`**

5 個子元件內聯。每個原本的 early-return（`images.length === 0` 回 null 等）
變成 `{ 條件 && (...) }`。

```astro
---
import OfficialLink from '@/src/components/OfficialLink.astro'
import PromoRaw from '@/src/components/PromoRaw.astro'
import type { HotelDetail } from '@/lib/types'

type Props = { hotel: HotelDetail }

const { hotel } = Astro.props

function kindLabel(kind: HotelDetail['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

const hasPhotos = hotel.images.length > 0
const hasFacilities = hotel.facilities.length > 0
const hasPrice = hotel.priceLow !== null && hotel.priceLow > 0
const missingCoords = hotel.lat === null || hotel.lng === null
---

<main>
  <h1>{hotel.name}</h1>
  <p>
    {kindLabel(hotel.kind)} · {hotel.city}{hotel.town}{hotel.isOffshore ? ' · 離島' : ''}
  </p>
  <p>{hotel.address}</p>

  {
    hasPhotos && (
      <section>
        <h2>照片</h2>
        {hotel.images.map((src) => (
          <img src={src} alt={hotel.name} width={400} height={300} />
        ))}
      </section>
    )
  }

  <section>
    <h2>聯絡方式</h2>
    <ul>
      {hotel.tel.map((number) => (
        <li>
          <a href={`tel:${number.replace(/[^0-9+]/gu, '')}`}>{number}</a>
        </li>
      ))}
    </ul>
    {
      hotel.websiteUrl !== null && (
        <p>
          <a href={hotel.websiteUrl} target="_blank" rel="noopener noreferrer">
            旅宿官網
          </a>
        </p>
      )
    }
  </section>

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

  {
    hasFacilities && (
      <section>
        <h2>設施</h2>
        <ul>
          {hotel.facilities.map((facility) => (
            <li>{facility}</li>
          ))}
        </ul>
      </section>
    )
  }

  <PromoRaw promoRaw={hotel.promoRaw} />

  {/* 無座標時明講原因，不讓地圖區塊消失得沒有解釋 */}
  {
    missingCoords && (
      <section>
        <h2>地圖</h2>
        <p>這家旅宿在觀光署的旅宿登記資料中查不到座標，因此不顯示地圖，也不會出現在地圖檢視裡。</p>
      </section>
    )
  }

  <OfficialLink name={hotel.name} />
</main>
```

`hotel.priceLow!` 的非空斷言是必要的：`hasPrice` 這個布林變數不會讓 TypeScript
收斂 `hotel.priceLow` 的型別。若不想用 `!`，改成在 JSX 內直接寫
`hotel.priceLow !== null && hotel.priceLow > 0 ? ... : ...` 也可以，兩者都接受，
但**不可改成 `hotel.priceLow ?? 0`**，那會把「房價未公告」顯示成「0 元起」。

- [ ] **Step 15: 建立 `src/pages/hotel/[id].astro`**

`getStaticPaths` 用 `props` 直接帶入資料，頁面本體不再查表。
**`buildHotelMap(hotels)` 的呼叫必須保留**，否則全專案唯一的重複 id 檢查就沒人跑。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
import HotelDetail from '@/src/components/HotelDetail.astro'
import { readAllHotels } from '@/lib/data/build-time'
import { buildHotelMap } from '@/lib/data/hotel-index'

export function getStaticPaths() {
  const hotels = readAllHotels()

  // 回傳值刻意不使用。buildHotelMap 在遇到重複的旅宿 id 時會 throw，
  // 而那是全專案唯一的重複 id 檢查（pipeline 與 verify:data 都沒有）。
  // 原本由詳細頁呼叫 getHotelById 間接觸發，改用 props 之後沒有其他呼叫點，
  // 所以必須在這裡明確保留，不可因為「看起來沒用到」而刪掉。
  buildHotelMap(hotels)

  return hotels.map((hotel) => ({
    params: { id: hotel.id },
    props: { hotel },
  }))
}

const { hotel } = Astro.props
---

<BaseLayout>
  <HotelDetail hotel={hotel} />
</BaseLayout>
```

- [ ] **Step 16: 型別檢查**

Run: `bun run typecheck`
Expected: 兩半都通過，無輸出。若 `astro check` 報 `Cannot find name 'process'`
之類的錯誤，回去確認 Step 5 的 `types` 有 `"bun"`。

- [ ] **Step 17: 確認 345 個測試沒被影響**

Run: `bun test`
Expected: `345 pass`、`0 fail`。這個任務沒動 `lib/`，數字必須完全一樣。

- [ ] **Step 18: 清空舊產物並 build**

**不要用 `rm -rf`，會被權限系統擋下。** 用 `mv` 搬走：

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv .next "$SCRATCH/" 2>/dev/null || true
mv out "$SCRATCH/" 2>/dev/null || true
mv dist "$SCRATCH/" 2>/dev/null || true
bun run build
```

Expected: build 成功，Astro 印出 **`4289 page(s) built`**
（4,288 旅宿頁加 1 個 404）。

**這個數字此時對不上最終的 4,314，是正常的。** 首頁、22 個縣市頁、`/subsidy`、
`/about` 在 Task 4 至 Task 7 才建立。最終數字是
1 首頁 + 22 縣市 + 4,288 旅宿 + 2 靜態頁 + 1 個 404 = 4,314。

- [ ] **Step 19: 量測輸出大小與逐頁 JS**

這是本任務的核心產出。Run 以下腳本（存成
`scripts/tmp-measure-astro.ts`，量完即刪，不進 commit）：

```ts
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(process.cwd(), 'dist')

function totalBytes(dir: string): { bytes: number; files: number } {
  let bytes = 0
  let files = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = totalBytes(full)
      bytes += nested.bytes
      files += nested.files
    } else {
      bytes += statSync(full).size
      files += 1
    }
  }

  return { bytes, files }
}

const all = totalBytes(dist)
const hotel = totalBytes(join(dist, 'hotel'))
const hotelDirs = readdirSync(join(dist, 'hotel'))
const sample = hotelDirs[0]

if (sample === undefined) {
  throw new Error('dist/hotel/ 是空的')
}

const html = readFileSync(join(dist, 'hotel', sample, 'index.html'), 'utf-8')
const assets = [...html.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)].map((m) => m[1])
const jsAssets = assets.filter((a) => a !== undefined && a.endsWith('.js'))

console.log(`dist/ 總大小：${(all.bytes / 1024 / 1024).toFixed(1)} MB（${all.files.toLocaleString('zh-TW')} 檔）`)
console.log(`dist/hotel/ 淨重：${(hotel.bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`旅宿頁數：${hotelDirs.length.toLocaleString('zh-TW')}`)
console.log(`每頁淨重：${(hotel.bytes / hotelDirs.length / 1024).toFixed(1)} KB`)
console.log(`樣本頁引用的 JS 檔數：${jsAssets.length}`)
console.log(`樣本頁 index.html：${(statSync(join(dist, 'hotel', sample, 'index.html')).size / 1024).toFixed(1)} KB`)
```

Run: `bun run scripts/tmp-measure-astro.ts`

**驗收門檻**：
- `樣本頁引用的 JS 檔數` **必須是 0**。不是 0 就停下來報告，那代表零 JS 的前提不成立。
- `dist/ 總大小` 必須小於 500 MB。超過就停下來，退路是架構改動不是微調。
- 把四個數字（build 時間、`dist/` 總大小、每頁淨重、樣本頁 `index.html` 大小）
  寫進報告，Task 9 與 spec §8.3 要用。

- [ ] **Step 20: 刪除量測腳本**

```bash
git rm --cached scripts/tmp-measure-astro.ts 2>/dev/null || true
rm scripts/tmp-measure-astro.ts
```

- [ ] **Step 21: Commit**

```bash
git add astro.config.mjs src tsconfig.json package.json bun.lock .gitignore
git rm --cached postcss.config.mjs
git commit -m "feat: 建立 Astro 骨架與旅宿詳細頁，移除 React 依賴

旅宿詳細頁 4,288 頁全部產出，樣本頁引用 0 個 JS 檔案。
getStaticPaths 用 props 帶入資料，並保留 buildHotelMap 的呼叫，
因為那是全專案唯一的重複旅宿 id 檢查。

BaseLayout 明寫 charset 與 viewport：Next.js 會自動注入這兩個 meta，
Astro 不會，少了 viewport 手機版會以桌面寬度縮小顯示。"
```

---

## Task 2: 另外兩個查證連結元件

**Files:**
- Create: `src/components/CompactOfficialLink.astro`
- Create: `src/components/OfficialAnnouncementLink.astro`

**Interfaces:**
- Consumes: `OFFICIAL_URL` 來自 `@/src/components/official-url`（Task 1 建立）
- Produces:
  - `src/components/CompactOfficialLink.astro`，props `{ name: string }`
  - `src/components/OfficialAnnouncementLink.astro`，無 props

- [ ] **Step 1: 建立 `src/components/CompactOfficialLink.astro`**

註解必須逐字保留，它記錄的是 WCAG 的兩條要求與為什麼 `aria-label` 開頭不能改。

```astro
---
import { OFFICIAL_URL } from '@/src/components/official-url'

/**
 * 到官方查證的連結（精簡版，供清單卡片使用）。可見文字刻意精簡：清單一頁可能有
 * 上百張卡片（例如花蓮縣 632 家），若每張都放完整版的長句子，會變成螢幕閱讀器
 * 使用者的連結洪水，也讓每個縣市頁多出可觀的 HTML 重量。
 *
 * 用 `aria-label` 帶入旅宿名稱作為無障礙名稱，讓輔助技術使用者仍能在同一頁大量
 * 「到官網查證」連結裡分辨每一個指向哪一家（WCAG 2.4.4 link purpose）。
 * `aria-label` 開頭必須逐字保留可見文字「到官網查證」，不能只保留語意，
 * 否則語音操控使用者說出可見文字時配不到這個連結（WCAG 2.5.3 label in name）。
 */
type Props = { name: string }

const { name } = Astro.props
---

<a
  href={OFFICIAL_URL}
  target="_blank"
  rel="noopener noreferrer"
  aria-label={`到官網查證「${name}」是否參與活動`}
>
  到官網查證
</a>
```

- [ ] **Step 2: 建立 `src/components/OfficialAnnouncementLink.astro`**

```astro
---
import { OFFICIAL_URL } from '@/src/components/official-url'

/**
 * 到官網的連結（無特定旅宿版）。供規則頁等沒有對應到單一旅宿的頁面使用，
 * 不吃 `name`：spec §10.3 要求規則頁固定顯示「到觀光署官網查證」的連結，
 * 頁面上多處寫「請以官網公告為準」卻沒有可點的連結，等於叫使用者自己去找，
 * 違反這個頁面「帶使用者去官方查證，而不是取代官方」的立場。
 */
---

<a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
  到交通部觀光署官網查看活動公告
</a>
```

- [ ] **Step 3: 確認 `OFFICIAL_URL` 全 repo 只有一份定義**

Run:

```bash
grep -rn "taiwantravel.tad.gov.tw" src/ | grep -v "official-url.ts"
```

Expected: **無輸出**。有輸出代表網址被複製了，違反 Global Constraints。

- [ ] **Step 4: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 5: Commit**

```bash
git add src/components/CompactOfficialLink.astro src/components/OfficialAnnouncementLink.astro
git commit -m "feat: 加入精簡版與無名稱版的官網查證連結元件

三個元件共用 official-url.ts 的單一定義。CompactOfficialLink 的
aria-label 開頭逐字保留可見文字，符合 WCAG 2.5.3 label in name。"
```

---

## Task 3: 旅宿摘要卡片

**Files:**
- Create: `src/components/HotelSummary.astro`

**Interfaces:**
- Consumes: `CompactOfficialLink.astro`（Task 2）；`hasRealPromo()` 來自 `@/lib/promo/tags`；型別 `HotelDetail` 來自 `@/lib/types`
- Produces: `src/components/HotelSummary.astro`，props `{ hotel: HotelDetail }`

- [ ] **Step 1: 建立 `src/components/HotelSummary.astro`**

三件事必須照原樣保留：

1. **`h2` 上方的註解**。它記錄的是這個元件假設自己直接位於頁面 `h1` 之下，
   之後放進更深的區段要重新檢視。
2. **`hasRealPromo(hotel.promoRaw)` 這個判斷**。不可改成
   `hotel.promoRaw.trim() !== ''`，那正是第一份計畫最終 review 才抓到的 bug，
   會讓 41 家旅宿顯示不存在的「有加碼優惠」。
3. **缺照片時的固定尺寸替代圖示**。實測只有 29.7% 的旅宿有照片，讓縮圖位置消失
   會使清單左緣參差。

```astro
---
import CompactOfficialLink from '@/src/components/CompactOfficialLink.astro'
import { hasRealPromo } from '@/lib/promo/tags'
import type { HotelDetail } from '@/lib/types'

/**
 * 旅宿摘要。有照片就用縮圖，沒有就用固定尺寸的替代圖示。
 *
 * 實測只有 29.7% 的旅宿有照片，所以不能讓縮圖位置在缺照片時消失：
 * 那會讓清單左緣參差，視覺上像壞掉。固定框加替代圖示是 spec §9.1 評估過
 * 三種版面後選定的做法。
 */
type Props = { hotel: HotelDetail }

const { hotel } = Astro.props

function kindLabel(kind: HotelDetail['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

const thumbnail = hotel.images[0]
const hasPrice = hotel.priceLow !== null && hotel.priceLow > 0
---

<article>
  {
    thumbnail !== undefined ? (
      <img src={thumbnail} alt={hotel.name} width={104} height={104} loading="lazy" />
    ) : (
      <div aria-hidden="true">
        <span>{hotel.kind === 'hotel' ? '🏨' : '🏠'}</span>
        <span>{hotel.town}</span>
      </div>
    )
  }

  <div>
    {/* 這裡用 h2 是因為卡片預期直接位於頁面 h1 之下（例如 CityHotels 的
        縣市標題）。若之後把這個元件放進更深的區段（例如卡片牆裡再分類），
        要重新檢視這個階層假設，不能照抄 h2。 */}
    <h2>
      <a href={`/hotel/${hotel.id}`}>{hotel.name}</a>
    </h2>
    <p>
      {kindLabel(hotel.kind)} · {hotel.city}{hotel.town}{hotel.totalRooms !== null ? ` · ${hotel.totalRooms} 間房` : ''}
    </p>
    {
      hotel.promoTags.length > 0 ? (
        <p>{hotel.promoTags.join('、')}</p>
      ) : hasRealPromo(hotel.promoRaw) ? (
        <p>有加碼優惠</p>
      ) : null
    }
    <p>{hasPrice ? `${hotel.priceLow!.toLocaleString('zh-TW')} 元起` : '房價未公告'}</p>
    <CompactOfficialLink name={hotel.name} />
  </div>
</article>
```

- [ ] **Step 2: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 3: Commit**

```bash
git add src/components/HotelSummary.astro
git commit -m "feat: 加入旅宿摘要卡片元件

保留 hasRealPromo 判斷而非 promoRaw.trim()：後者會讓 41 家旅宿
顯示不存在的加碼優惠標籤。缺照片時保留固定尺寸替代圖示，
因為實測只有 29.7% 的旅宿有照片。"
```

---

## Task 4: 縣市頁

**Files:**
- Create: `src/components/CityHotels.astro`
- Create: `src/pages/city/[city].astro`

**Interfaces:**
- Consumes: `HotelSummary.astro`（Task 3）；`BaseLayout.astro`（Task 1）；`readMeta()`、`readCityHotels()` 來自 `@/lib/data/build-time`；型別 `HotelDetail` 來自 `@/lib/types`
- Produces:
  - `src/components/CityHotels.astro`，props `{ city: string; hotels: readonly HotelDetail[] }`
  - `src/pages/city/[city].astro`，產出 22 個 `/city/<縣市>/` 頁面

- [ ] **Step 1: 建立 `src/components/CityHotels.astro`**

空狀態的三段文字必須逐字保留。雲林縣是 0 家，那個頁面存在且必須說清楚
「這不是查詢錯誤」，否則使用者會以為網站壞了。

```astro
---
import HotelSummary from '@/src/components/HotelSummary.astro'
import type { HotelDetail } from '@/lib/types'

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
      <ul>
        {hotels.map((hotel) => (
          <li>
            <HotelSummary hotel={hotel} />
          </li>
        ))}
      </ul>
      <p>
        <a href="/">回到全台地圖</a>
      </p>
    </main>
  )
}
```

- [ ] **Step 2: 建立 `src/pages/city/[city].astro`**

縣市清單從 `meta.cityCounts` 取得，**不可硬寫 22 縣市常數**：硬寫會與 pipeline 的
`districts.ts::CITIES` 形成第二個真實來源。

用 `props` 帶入 `city` 與 `hotels`，所以不需要 `decodeURIComponent`。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
import CityHotels from '@/src/components/CityHotels.astro'
import { readCityHotels, readMeta } from '@/lib/data/build-time'

export function getStaticPaths() {
  // 從 meta.cityCounts 取得，不硬寫 22 縣市常數。硬寫會與 pipeline 的
  // districts.ts::CITIES 形成第二個真實來源，兩份清單遲早不一致。
  return Object.keys(readMeta().cityCounts).map((city) => ({
    params: { city },
    props: { city, hotels: readCityHotels(city) },
  }))
}

const { city, hotels } = Astro.props
---

<BaseLayout>
  <CityHotels city={city} hotels={hotels} />
</BaseLayout>
```

- [ ] **Step 3: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 4: Build 並確認 22 個縣市頁都在，含 0 家的雲林縣**

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv dist "$SCRATCH/" 2>/dev/null || true
bun run build
```

然後：

```bash
bun -e '
const { existsSync } = require("node:fs")
const { join } = require("node:path")
const meta = require("./data/meta.json")
const cities = Object.keys(meta.cityCounts)
const missing = cities.filter((c) => !existsSync(join("dist", "city", c, "index.html")))
console.log(`縣市數：${cities.length}`)
console.log(missing.length === 0 ? "全部存在" : `缺少：${missing.join("、")}`)
'
```

Expected: `縣市數：22`、`全部存在`

- [ ] **Step 5: 確認雲林縣的空狀態文字真的有出現**

```bash
grep -c "這不是查詢錯誤" dist/city/雲林縣/index.html
```

Expected: `1`

- [ ] **Step 6: Commit**

```bash
git add src/components/CityHotels.astro src/pages/city
git commit -m "feat: 加入縣市頁與空狀態

22 個縣市頁全部產出，含 0 家的雲林縣。空狀態明講這不是查詢錯誤，
避免使用者以為網站壞了。getStaticPaths 用 props 帶入資料，
因此不需要 decodeURIComponent。"
```

---

## Task 5: 首頁

**Files:**
- Create: `src/pages/index.astro`

**Interfaces:**
- Consumes: `BaseLayout.astro`（Task 1）；`readMeta()` 來自 `@/lib/data/build-time`；`WEEKDAY_WINDOW`、`BIRTHDAY_WINDOW` 來自 `@/lib/subsidy/eligible-nights`；`formatDate()` 來自 `@/lib/subsidy/format-window`；`weekdayPhase()`、`birthdayPhase()` 來自 `@/lib/subsidy/phase`
- Produces: `src/pages/index.astro`，產出 `/`

- [ ] **Step 1: 建立 `src/pages/index.astro`**

日期一律從 `WEEKDAY_WINDOW` / `BIRTHDAY_WINDOW` 經 `formatDate` 產生，
**不可寫死 `9/1` 或 `9/10`**。那是第一份計畫最終 review 修掉的問題。

縣市連結保留 `encodeURIComponent(city)`，與現況逐字相同。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
import { readMeta } from '@/lib/data/build-time'
import { BIRTHDAY_WINDOW, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatDate } from '@/lib/subsidy/format-window'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

const meta = readMeta()
const now = new Date()
const notStarted = weekdayPhase(now) === 'not-started' && birthdayPhase(now) === 'not-started'
const bothEnded = weekdayPhase(now) === 'ended' && birthdayPhase(now) === 'ended'
const cities = Object.entries(meta.cityCounts)
---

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

    <p>
      <a href="/subsidy">補助規則與試算</a> <a href="/about">資料來源與授權</a>
    </p>
  </main>
</BaseLayout>
```

- [ ] **Step 2: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 3: Build 並確認首頁沒有寫死日期**

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv dist "$SCRATCH/" 2>/dev/null || true
bun run build
grep -c "依縣市瀏覽" dist/index.html
```

Expected: `1`

- [ ] **Step 4: Commit**

```bash
git add src/pages/index.astro
git commit -m "feat: 加入首頁

活動起始日期一律從 WEEKDAY_WINDOW 與 BIRTHDAY_WINDOW 經 formatDate 產生，
不寫死字面日期。縣市連結保留 encodeURIComponent，與遷移前逐字相同。"
```

---

## Task 6: 補助規則頁

**Files:**
- Create: `src/components/ProgrammeRules.astro`
- Create: `src/components/ApprovedPlatforms.astro`
- Create: `src/pages/subsidy.astro`

**Interfaces:**
- Consumes: `BaseLayout.astro`（Task 1）、`OfficialAnnouncementLink.astro`（Task 2）；`EXCLUDED_RANGES`、`WEEKDAY_WINDOW`、`BIRTHDAY_WINDOW` 來自 `@/lib/subsidy/eligible-nights`；`formatDate()`、`formatWindow()` 來自 `@/lib/subsidy/format-window`；`weekdayPhase()`、`birthdayPhase()` 來自 `@/lib/subsidy/phase`；`readMeta()` 來自 `@/lib/data/build-time`
- Produces:
  - `src/components/ProgrammeRules.astro`，無 props
  - `src/components/ApprovedPlatforms.astro`，無 props
  - `src/pages/subsidy.astro`，產出 `/subsidy/`

- [ ] **Step 1: 建立 `src/components/ProgrammeRules.astro`**

`ProgrammeRules` 原本有三個私有子元件（`WeekdayRules`、`BirthdayRules`、
`CommonLimits`），都是單次使用，內聯。

**連假清單必須從 `EXCLUDED_RANGES` 推導，不可自己列。** 第一份計畫的裁決 U14
就是因為手寫清單漏了行憲紀念日（12/25 至 12/27），而生日券活動跑到 12/31，
會讓使用者以為 12/26 可以折抵，實際損失 1,200 元。

```astro
---
import { BIRTHDAY_WINDOW, EXCLUDED_RANGES, WEEKDAY_WINDOW } from '@/lib/subsidy/eligible-nights'
import { formatDate, formatWindow } from '@/lib/subsidy/format-window'

type ExcludedRange = { readonly start: string; readonly end: string; readonly label: string }

/**
 * 把一筆排除連假格式化成頁面顯示用的文字，直接從 EXCLUDED_RANGES 推導。
 * EXCLUDED_RANGES 同時也是 isEligibleNight 判斷資格用的那份資料，官方調整
 * 連假日期時這裡會自動跟著變，不會出現頁面顯示與判斷邏輯各講各的情況。
 */
function formatExcludedRange(range: ExcludedRange): string {
  return `${formatDate(range.start, false)} 至 ${formatDate(range.end, false)}（${range.label}）`
}

const excludedRanges = EXCLUDED_RANGES.map(formatExcludedRange).join('、')
---

<section>
  <h2>獎助辦法與限制</h2>

  <section>
    <h3>平日住宿獎助</h3>
    <p>活動期間 {formatWindow(WEEKDAY_WINDOW)}。</p>
    <ul>
      <li>一般地區：第 1 晚最多折 800 元、第 2 晚最多折 1,200 元</li>
      <li>離島地區：第 1 晚最多折 1,000 元、第 2 晚最多折 1,500 元</li>
      <li>每人最多兩晚，且兩晚必須連續入住</li>
    </ul>
  </section>

  <section>
    <h3>生日券獎助</h3>
    <p>活動期間 {formatWindow(BIRTHDAY_WINDOW)}，需中籤。</p>
    <ul>
      <li>每人限一晚，最多折 1,200 元</li>
      <li>不限生日當月使用</li>
      <li>活動期間比平日住宿長一個月，所以 12 月只有生日券可用，平日住宿已經結束</li>
    </ul>
  </section>

  <section>
    <h3>共同限制</h3>
    <ul>
      <li>限平日，也就是週日至週四入住的晚數</li>
      <li>不含以下連續假期，平日住宿與生日券兩個獎助皆適用：{excludedRanges}</li>
      <li>每人身分證號限參與各活動一次</li>
      <li>同一房同一晚的折抵總額不得超過該晚實際房價</li>
    </ul>
  </section>
</section>
```

- [ ] **Step 2: 建立 `src/components/ApprovedPlatforms.astro`**

```astro
---
import OfficialAnnouncementLink from '@/src/components/OfficialAnnouncementLink.astro'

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
---

<section>
  <h2>核定的訂房平台</h2>
  <ul>
    {PLATFORMS.map((name) => <li>{name}</li>)}
  </ul>
  <p>
    直接向有參加活動的旅宿訂房（電話或旅宿官網）也符合資格，不限於上列平台。
    但透過未參與活動的平台訂房不適用，例如 Agoda、Booking.com。
  </p>
  <p>
    以上規則整理自二手來源，官方 Q&amp;A 頁面在本站抓取時回應 HTTP 404，
    因此未取得一手原文。訂房前請以交通部觀光署官網公告為準。
  </p>
  <OfficialAnnouncementLink />
</section>
```

- [ ] **Step 3: 建立 `src/pages/subsidy.astro`**

`assertNeverPhase` 的窮盡守衛必須保留：新增第四個活動階段時要在 typecheck 就爆，
而不是靜靜落入某個既有分支。

這一頁有自訂 title 與 description，透過 `BaseLayout` 的 props 傳入。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
import ApprovedPlatforms from '@/src/components/ApprovedPlatforms.astro'
import OfficialAnnouncementLink from '@/src/components/OfficialAnnouncementLink.astro'
import ProgrammeRules from '@/src/components/ProgrammeRules.astro'
import { readMeta } from '@/lib/data/build-time'
import { birthdayPhase, weekdayPhase } from '@/lib/subsidy/phase'

/**
 * 讓漏掉的狀態在 typecheck 就爆：switch 窮盡所有 ProgrammePhase 後，
 * default 分支的 phase 型別會被收斂成 never，之後若新增第四個狀態，
 * 這裡會編譯失敗，而不是靜靜落入某個既有分支。
 */
function assertNeverPhase(phase: never): never {
  throw new Error(`未處理的活動階段: ${String(phase)}`)
}

function phaseLabel(phase: ReturnType<typeof weekdayPhase>): string {
  switch (phase) {
    case 'not-started':
      return '尚未開始'

    case 'ended':
      return '已結束'

    case 'running':
      return '進行中'

    default:
      return assertNeverPhase(phase)
  }
}

const meta = readMeta()
const now = new Date()
---

<BaseLayout
  title="補助規則與試算 | 平日住宿補助旅宿地圖"
  description="2026 年平日住宿及生日券獎助活動的規則、核定訂房平台，以及折抵試算。"
>
  <main>
    <h1>補助規則</h1>
    <p>
      平日住宿獎助：{phaseLabel(weekdayPhase(now))}　生日券獎助：{phaseLabel(birthdayPhase(now))}
    </p>
    <p>
      本站不對任何一家旅宿的補助資格做保證。是否參與活動、實際能不能折抵，
      請以交通部觀光署官網公告為準。
    </p>
    <OfficialAnnouncementLink />

    <ProgrammeRules />
    <ApprovedPlatforms />

    <p>
      目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿。
      <a href="/">到地圖上找旅宿</a>
    </p>
  </main>
</BaseLayout>
```

- [ ] **Step 4: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 5: Build 並確認四個連假都出現，特別是行憲紀念日**

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv dist "$SCRATCH/" 2>/dev/null || true
bun run build
```

然後逐一確認：

```bash
for label in 中秋 國慶 臺灣光復節 行憲紀念日; do
  printf '%s: ' "$label"
  grep -c "$label" dist/subsidy/index.html || echo 0
done
```

Expected: 四個都是 `1`。**行憲紀念日是 0 的話停下來**，那代表連假清單沒有從
`EXCLUDED_RANGES` 推導，是裁決 U14 那個會讓使用者損失 1,200 元的 bug 復發。

- [ ] **Step 6: 確認自訂 title 有生效**

```bash
grep -o "<title>[^<]*</title>" dist/subsidy/index.html
```

Expected: `<title>補助規則與試算 | 平日住宿補助旅宿地圖</title>`

- [ ] **Step 7: Commit**

```bash
git add src/components/ProgrammeRules.astro src/components/ApprovedPlatforms.astro src/pages/subsidy.astro
git commit -m "feat: 加入補助規則頁

連假清單從 EXCLUDED_RANGES 推導而非手寫，避免裁決 U14 那個漏掉
行憲紀念日的 bug 復發（生日券跑到 12/31，漏掉會讓使用者損失 1,200 元）。
保留 assertNeverPhase 窮盡守衛。"
```

---

## Task 7: 資料來源頁，並刪除 Next.js 遺留

**Files:**
- Create: `src/pages/about.astro`
- Delete: `app/`（9 檔）
- Delete: `components/`（6 檔）
- Delete: `next.config.ts`

**Interfaces:**
- Consumes: `BaseLayout.astro`（Task 1）、`OfficialAnnouncementLink.astro`（Task 2）；`readMeta()` 來自 `@/lib/data/build-time`
- Produces: `src/pages/about.astro`，產出 `/about/`

- [ ] **Step 1: 建立 `src/pages/about.astro`**

三個原本回傳 React fragment 的子元件全部內聯。**不要寫 `<>`**，Astro 沒有這個
簡寫，會 parse error。

```astro
---
import BaseLayout from '@/src/layouts/BaseLayout.astro'
import OfficialAnnouncementLink from '@/src/components/OfficialAnnouncementLink.astro'
import { readMeta } from '@/lib/data/build-time'

const meta = readMeta()
---

<BaseLayout
  title="資料來源與授權 | 平日住宿補助旅宿地圖"
  description="本站的資料來源、授權條款與免責聲明。"
>
  <main>
    <h1>資料來源與授權</h1>

    <h2>旅宿名單與開放資料</h2>
    <p>
      參與旅宿名單來自交通部觀光署公告的活動專區。旅宿的地址、座標、房價、設施與
      照片來自觀光署的旅宿基本資料開放資料集，依政府資料開放授權條款第 1 版釋出。
    </p>
    <p>
      目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿，其中 {meta.matchedCount.toLocaleString('zh-TW')} 家比對到開放資料。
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
    <OfficialAnnouncementLink />

    <h2>加碼優惠標籤</h2>
    <p>
      優惠標籤是以關鍵字自動整理業者自填的原文，一定會有漏抓與誤判，僅供快速掃視。
      原文在每個旅宿的詳細頁完整保留。
    </p>

    <p>
      <a href="/">回到全台地圖</a>
    </p>
  </main>
</BaseLayout>
```

- [ ] **Step 2: 刪除 Next.js 的頁面與元件**

```bash
git rm -r app components next.config.ts
```

- [ ] **Step 3: 確認 repo 裡沒有殘留的 Next.js 或 React 參照**

```bash
grep -rn "from 'next\|from \"next\|from 'react'\|from \"react\"" src/ lib/ scripts/ || echo "無殘留"
```

Expected: `無殘留`

```bash
grep -nE '"(next|react|react-dom|@types/react|@types/react-dom|postcss|@tailwindcss/postcss)"' package.json || echo "依賴已清乾淨"
```

Expected: `依賴已清乾淨`

- [ ] **Step 4: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 5: Build 並確認全部頁面都在**

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv dist "$SCRATCH/" 2>/dev/null || true
bun run build
```

Expected: Astro 印出 `4314 page(s) built`
（1 首頁 + 22 縣市 + 4,288 旅宿 + 2 靜態頁 + 1 個 404 = 4,314）

- [ ] **Step 6: 確認五種路由都存在且 URL 形狀正確**

```bash
bun -e '
const { existsSync } = require("node:fs")
const checks = [
  ["首頁", "dist/index.html"],
  ["404", "dist/404.html"],
  ["subsidy", "dist/subsidy/index.html"],
  ["about", "dist/about/index.html"],
  ["縣市（新北市）", "dist/city/新北市/index.html"],
]
for (const [label, path] of checks) {
  console.log(`${label}: ${existsSync(path) ? "存在" : "缺少"}`)
}
'
```

Expected: 五個都是 `存在`

- [ ] **Step 7: 確認樣本旅宿頁引用 0 個 JS**

```bash
bun -e '
const { readdirSync, readFileSync } = require("node:fs")
const { join } = require("node:path")
const dirs = readdirSync("dist/hotel").sort()
const sample = dirs[0]
const html = readFileSync(join("dist", "hotel", sample, "index.html"), "utf-8")
const assets = [...html.matchAll(/["\x27(]\/_astro\/([^"\x27)\s\\]+)/g)].map((m) => m[1])
const js = assets.filter((a) => a.endsWith(".js"))
console.log(`樣本：${sample}`)
console.log(`引用的 JS 檔數：${js.length}`)
'
```

Expected: `引用的 JS 檔數：0`

- [ ] **Step 8: Commit**

```bash
git add src/pages/about.astro
git rm -r --cached app components next.config.ts
git commit -m "feat: 加入資料來源頁，移除 Next.js 的頁面與設定

about 頁原本三個回傳 React fragment 的子元件全部內聯：Astro 沒有 <> 簡寫，
而三者都只有一個呼叫點。全部路由產出 4,314 頁，樣本旅宿頁引用 0 個 JS。"
```

---

## Task 8: 量測腳本換靶到 `dist/`

**Files:**
- Modify: `scripts/measure-build-output.ts`

**Interfaces:**
- Consumes: `readMeta()` 來自 `../lib/data/build-time`
- Produces: `bun run measure:build` 對 Astro 產物成立

- [ ] **Step 1: 改輸出目錄與 404 清單**

`scripts/measure-build-output.ts` 的做法是走檔案系統數 `.html`，再扣掉已知的 404
檔案。這個做法不需要改，只要換靶。

第 8 至 9 行：

```ts
const out = join(process.cwd(), 'dist')
const hotelDir = join(out, 'hotel')
```

變數名 `out` 保留不改，避免無關的擴散改動；它現在指向 `dist/`。

第 121 至 125 行的 404 清單，Astro 只產出一個 `dist/404.html`（已實測），
所以三個候選縮成一項，常數也改名：

```ts
/**
 * Astro 為 src/pages/404.astro 產出的檔案。它不是路由表裡的路由，
 * 所以算頁數時要排除。Next.js 時期有三個候選（404.html、404/index.html、
 * _not-found/index.html），Astro 只有一個。
 */
const ASTRO_404_FILES: readonly string[] = [join(out, '404.html')]

const realRoutePages = html - ASTRO_404_FILES.filter((path) => existsSync(path)).length
```

- [ ] **Step 2: 改所有面向使用者的訊息裡的 `out/` 字樣**

第 70 至 72 行、第 91 行、第 97 至 98 行、第 103 行、第 106 至 111 行、
第 139 行的字串裡都有 `out/`，一律改成 `dist/`。關係式與斷言邏輯不動。

`ESCALATION_BYTES` 的 500 MB 門檻不變，第 5 行的註解 `out/` 改 `dist/`。

- [ ] **Step 3: 新增逐頁 JS 位元組斷言**

加在縣市存在性檢查之後、頁數關係式之前。

**必須是逐頁的，不可寫成「`dist/` 底下沒有任何 `.js`」。** 第二份計畫會為地圖頁
加入純 TypeScript 島嶼，屆時 `dist/` 一定會有 JS，全站式的斷言會因為一個完全
正確的理由而失敗。逐頁的斷言則相反：它會在有人不小心讓詳細頁載入島嶼 JS 時
擋下來，那才是要防的事（乘以 4,288 頁）。

```ts
/**
 * 抽樣的旅宿詳細頁不可引用任何 JS。這是本次遷移的核心目標，寫成斷言而不是
 * 只寫在 spec 裡，因為只寫在文件裡的目標會被後續計畫悄悄侵蝕。
 *
 * 刻意是逐頁而非全站的檢查：第二份計畫會為地圖頁加入島嶼 JS，全站式的
 * 「dist/ 底下沒有 .js」會因為一個完全正確的理由而失敗。要防的是有人讓
 * 詳細頁載入島嶼 JS，那個錯誤要乘以 4,288 頁。
 */
const sampleHotelDir = readdirSync(hotelDir).sort()[0]

if (sampleHotelDir === undefined) {
  console.error('dist/hotel/ 底下沒有任何目錄，旅宿頁沒有產生')
  process.exit(1)
}

const sampleHtml = readFileSync(join(hotelDir, sampleHotelDir, 'index.html'), 'utf-8')
const sampleJsAssets = [...sampleHtml.matchAll(/["'(]\/_astro\/([^"')\s\\]+)/g)]
  .map((match) => match[1])
  .filter((asset): asset is string => asset !== undefined && asset.endsWith('.js'))

if (sampleJsAssets.length > 0) {
  console.error(
    `旅宿詳細頁引用了 ${sampleJsAssets.length} 個 JS 檔案：${sampleJsAssets.join('、')}。` +
      `詳細頁必須是零 JS，這個成本要乘以 ${expectedHotelPages.toLocaleString('zh-TW')} 頁。`,
  )
  process.exit(1)
}

console.log(`樣本旅宿頁（${sampleHotelDir}）引用的 JS：0 個`)
```

第 1 行的 import 要加 `readFileSync`：

```ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
```

- [ ] **Step 4: 執行量測腳本**

```bash
bun run measure:build
```

Expected: 最後一行是 `可行性通過`，且中途印出
`樣本旅宿頁（...）引用的 JS：0 個` 與 `真實路由頁數：4,313（預期 4,313）`。

- [ ] **Step 5: 驗證頁數斷言真的有牙齒**

故意讓斷言失敗，確認它會擋下來，然後還原。

```bash
mkdir -p dist/bogus && cp dist/index.html dist/bogus/index.html
bun run measure:build; echo "exit=$?"
```

Expected: 非零 exit，訊息說真實路由頁數比預期多。

還原：

```bash
mv dist/bogus "${TMPDIR:-/tmp}/bogus-$$"
bun run measure:build; echo "exit=$?"
```

Expected: `exit=0`

- [ ] **Step 6: 驗證零 JS 斷言真的有牙齒**

```bash
SAMPLE=$(ls dist/hotel | sort | head -1)
cp "dist/hotel/$SAMPLE/index.html" "${TMPDIR:-/tmp}/sample-backup-$$.html"
bun -e '
const { readFileSync, writeFileSync } = require("node:fs")
const path = process.argv[2]
const html = readFileSync(path, "utf-8")
writeFileSync(path, html.replace("</body>", "<script src=\"/_astro/fake.js\"></script></body>"))
' "dist/hotel/$SAMPLE/index.html"
bun run measure:build; echo "exit=$?"
```

Expected: 非零 exit，訊息說詳細頁引用了 1 個 JS 檔案。

還原：

```bash
cp "${TMPDIR:-/tmp}/sample-backup-$$.html" "dist/hotel/$SAMPLE/index.html"
bun run measure:build; echo "exit=$?"
```

Expected: `exit=0`

- [ ] **Step 7: 型別檢查與測試**

Run: `bun run typecheck && bun test`
Expected: typecheck 無輸出、`345 pass`、`0 fail`

- [ ] **Step 8: Commit**

```bash
git add scripts/measure-build-output.ts
git commit -m "test: 量測腳本換靶到 dist/，並加上逐頁零 JS 斷言

404 候選清單從三項縮成一項：Astro 只產出 dist/404.html。
頁數關係式不動。零 JS 斷言刻意是逐頁而非全站的，因為第二份計畫
會為地圖頁加入島嶼 JS，全站式檢查會因正確理由而失敗。
兩個斷言都實測過有牙齒。"
```

---

## Task 9: 回填實測數字，並把更正寫回前端設計文件

**Files:**
- Modify: `docs/superpowers/specs/2026-08-27-astro-migration-design.md`
- Modify: `docs/superpowers/specs/2026-08-22-frontend-design.md`

**Interfaces:**
- Consumes: Task 1 與 Task 7 報告的量測數字
- Produces: 遷移 spec §8.3 的「實測結果」欄位填妥；前端設計文件的技術棧與失效警告更正完畢

- [ ] **Step 1: 重新量一次完整的遷移後數字**

```bash
SCRATCH="${TMPDIR:-/tmp}/astro-migration-old-$$"
mkdir -p "$SCRATCH"
mv dist "$SCRATCH/" 2>/dev/null || true
time bun run build
bun run measure:build
```

記下 build 時間（`real` 那一行）與 `dist/ 部署總量`。

- [ ] **Step 2: 量樣本旅宿頁的首次造訪與邊際成本**

```bash
bun -e '
const { readdirSync, readFileSync, statSync } = require("node:fs")
const { join } = require("node:path")

const dirs = readdirSync("dist/hotel").sort()
const sample = dirs[0]
const dir = join("dist", "hotel", sample)
const files = readdirSync(dir)
const htmlBytes = statSync(join(dir, "index.html")).size
const html = readFileSync(join(dir, "index.html"), "utf-8")

const assets = [...html.matchAll(/["\x27(]\/_astro\/([^"\x27)\s\\]+)/g)].map((m) => m[1])
let js = 0
let css = 0
for (const rel of new Set(assets)) {
  const size = statSync(join("dist", "_astro", rel)).size
  if (rel.endsWith(".js")) js += size
  if (rel.endsWith(".css")) css += size
}

const kb = (n) => (n / 1024).toFixed(1)
console.log(`樣本：${sample}`)
console.log(`同目錄檔案：${files.join("、")}`)
console.log(`index.html：${kb(htmlBytes)} KB`)
console.log(`JS：${kb(js)} KB`)
console.log(`CSS：${kb(css)} KB`)
console.log(`首次造訪總量：${kb(htmlBytes + js + css)} KB`)
console.log(`每頁邊際成本：${kb(htmlBytes)} KB`)
'
```

- [ ] **Step 3: 確認 CSS 只有一個 hash 檔案**

spec §5 要求確認這件事：所有頁面都經由 `BaseLayout`，因此應該共用同一份 CSS，
不該退化成每頁一份。

```bash
find dist/_astro -name '*.css' -type f | wc -l
```

Expected: `1`。大於 1 就在報告裡說明是幾個、分別被哪些頁面引用。

- [ ] **Step 4: 填寫 spec §8.3 的表格**

把「待填」與「待量」換成實際數字。表格現況：

```markdown
| 項目 | 現況（實測） | 目標 | 實測結果 |
| --- | --- | --- | --- |
| 旅宿頁 JS | 575.1 KB | 0 | 待填 |
| 旅宿頁首次造訪 | 612.5 KB | < 30 KB | 待填 |
| 旅宿頁邊際成本 | 28.3 KB | < 15 KB | 待填 |
| `dist/` 總大小 | `out/` 144.1 MB | 待量 | 待填 |
| build 時間 | 13.1 秒 | 待量 | 待填 |
```

**若任何一項沒達到目標，不要改目標值。** 把實測值填進去，並在表格下方說明差距
與原因，讓落差留在紀錄裡。

- [ ] **Step 5: 在 spec §8.3 下方補一段實測說明**

寫明量測日期、build 時間、CSS 檔案數，以及與 Next.js 時期的對照結論。

- [ ] **Step 6: 把六項更正寫回 `2026-08-22-frontend-design.md`**

遷移 spec §10 列了六項更正，這一步是實際執行它們。逐項處理，
**不要只加一句「已改用 Astro」就算完**：

1. **§13 技術棧清單**：「Next.js App Router，`output: 'export'`」改成
   「Astro static build」。同一份清單裡的「TypeScript，`strict: true` +
   `noUncheckedIndexedAccess: true`」補上版本鎖定 `^6.0.3` 與原因指標
   （指向遷移 spec §4）。
2. **§13 地圖套件**：「Leaflet + react-leaflet + leaflet.markercluster」的
   `react-leaflet` 移除，改成「Leaflet 原生 API + leaflet.markercluster」。
   理由：專案已無 React。
3. **§13 模組邊界表格**：`components/map/` 那一列的「Leaflet，`ssr: false`」，
   `ssr: false` 是 Next.js 的 dynamic import 選項，Astro 沒有這個概念。
   改成「client-side 島嶼，純 TypeScript」。同時表格裡所有 `components/`
   路徑前綴改成 `src/components/`。
4. **§15.1 的成長率警告**：那段講「單一旅宿頁的 `index.html` 只有約 8.7 KB，
   同目錄另有約 11 至 17 KB 的 RSC payload 把同樣的內容序列化了兩到三份」。
   **保留原文，在下方加註明失效**：Astro 沒有 RSC payload，可見 DOM 只序列化
   一次。**不要刪掉原文**，它是 Next.js 時期的有效紀錄，刪掉會讓後人看不出
   為什麼當時要那樣量。
5. **§15.2 第三項**：確認「第二份計畫只做介面，不要重新實作金額邏輯」仍然成立，
   並補一句 `lib/subsidy/` 完全不受本次遷移影響。
6. **§16 更正表格**：新增一列記錄本次遷移，位置與原文照舊格式：

   | 位置 | 原文 | 更正 |
   | --- | --- | --- |
   | §13 | 「Next.js App Router，`output: 'export'`」 | 2026-08-27 改用 Astro static。理由與實測見 `2026-08-27-astro-migration-design.md` |

- [ ] **Step 7: 確認前端設計文件裡沒有殘留的 Next.js 專屬字樣**

```bash
grep -nE 'Next\.js|react-leaflet|ssr: false|output: .export.|out/' docs/superpowers/specs/2026-08-22-frontend-design.md
```

Expected: 剩下的每一筆都必須是**刻意保留的歷史紀錄**（例如 §15.1 那段加了失效
註明的原文、§16 更正表格裡的「原文」欄）。**逐筆確認，不要一次全改**：
把還在描述「現在的做法」的改掉，把記錄「當時的做法」的留著。

- [ ] **Step 8: Commit**

```bash
git add docs/superpowers/specs/2026-08-27-astro-migration-design.md docs/superpowers/specs/2026-08-22-frontend-design.md
git commit -m "docs: 回填 Astro 遷移的實測數字，並更正前端設計文件的技術棧

§15.1 的 RSC payload 成長率警告保留原文並加註失效原因，不刪除：
它是 Next.js 時期的有效紀錄，刪掉會讓後人看不出當時為什麼那樣量。"
```

---

## 驗收總表

全部任務完成後，這些必須同時成立：

| 項目 | 期望值 | 怎麼驗 |
| --- | --- | --- |
| 測試 | `345 pass`、`0 fail` | `bun test` |
| `lib/` 檔案零修改 | 無輸出 | `git diff main --stat -- lib/` |
| 型別檢查 | 兩半都通過 | `bun run typecheck` |
| 總頁數 | Astro 印 `4314 page(s)` | `bun run build` |
| 真實路由頁數 | `4,313`（關係式算出） | `bun run measure:build` |
| 樣本旅宿頁 JS | 0 個 | `bun run measure:build` |
| 五種路由都存在 | 全部存在 | Task 7 Step 6 |
| 雲林縣空狀態 | 文字有出現 | Task 4 Step 5 |
| 四個連假都列出 | 含行憲紀念日 | Task 6 Step 5 |
| `OFFICIAL_URL` 一份定義 | 無輸出 | Task 2 Step 3 |
| 無 Next.js／React 殘留 | 無殘留 | Task 7 Step 3 |
| CSS 單一檔案 | `1` | Task 9 Step 3 |
| CI workflow 未被改動 | 無輸出 | `git diff main --stat -- .github/` |

最後一項是刻意的：spec §11.1 已確認 `daily-pipeline.yml` 沒有引用
`next build` 或 `out/`，它跑的是 `typecheck`、`test`、`pipeline`、`verify:data`。
`typecheck` 的內容改了但 script 名稱沒改，而 `@astrojs/check` 是
`devDependencies`、workflow 用 `bun install --frozen-lockfile`，所以會自動裝到。
**這個檔案不需要改，若有人改了它，要說明為什麼。**

---

## 不在本計畫範圍內

- 地圖、卡片牆、清單連動、篩選 UI、優惠文字搜尋、試算器介面（第二份 UI 計畫）
- Playwright 端對端測試
- 任何 `lib/` 的邏輯改動
- pipeline 與爬蟲
- 照片 `onError` 的零 JS 實作策略（spec §7.4，第二份計畫的待裁決項）
- 部署設定（spec §11.2：repo 裡沒有 `vercel.json`，也沒有 git remote，
  build command 與 output directory 要在首次部署時確認）
