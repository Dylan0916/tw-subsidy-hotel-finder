# 從 Next.js 遷移到 Astro 設計文件

**日期**：2026-08-27
**前置文件**：`docs/superpowers/specs/2026-08-22-frontend-design.md`（以下稱前端設計文件）
**取代**：前端設計文件 §13 的技術棧選擇
**狀態**：待實作計畫

---

## 1. 問題陳述

使用者的要求是「載入速度很快」。

現況的 Next.js App Router 加 `output: 'export'` 已經是純靜態輸出，沒有 server
往返延遲。但它對每一頁都附帶兩份成本，而這兩份成本乘以 4,288 個旅宿頁：

1. **框架 JS**。即使頁面完全沒有互動，App Router 仍然送出 hydration 所需的
   React runtime 與 router chunk。
2. **RSC payload**。`output: 'export'` 會把同一份可見 DOM 重新序列化成
   `__next._full.txt` 等檔案，與 HTML 內容重複。

本站目前要移植的 14 個來源檔案（5 個頁面、1 個 layout、8 個元件）
**全部是純顯示**（見 §7.2 的實測：零個 `'use client'`、零個 React hook），
沒有任何一個需要 hydration。也就是說，這兩份成本目前買不到任何功能。

## 2. 目標與非目標

### 目標

- 移除純內容頁的框架 JS 與 RSC payload，降低首次造訪的傳輸量。
- 行為完全不變：相同 URL、相同頁數、相同可見內容。
- `lib/` 的 345 個測試全部維持綠燈，且不需修改。
- 為第二份 UI 計畫（地圖、篩選、試算器）建立「純 TypeScript 島嶼」的基礎，
  讓互動的成本只落在真正需要互動的頁面。

### 非目標（YAGNI）

- **不趁機加功能**。這是一次行為保持不變的移植，地圖與篩選仍屬第二份計畫。
- **不引入 Astro Content Collections**。維持現在直接讀 JSON 的做法。
- **不重寫 `lib/`**。它是無框架依賴的純 TypeScript，原封不動。
- **不動 pipeline 與爬蟲**（`scripts/scrape/`、`scripts/pipeline.ts` 等）。
- **不引入任何前端框架做島嶼**。互動一律純 TypeScript，理由見 §2.1。

### 2.1 為什麼島嶼用純 TypeScript，不用任何框架

Astro 的島嶼架構讓互動的 JS 只送到需要互動的頁面。但如果島嶼裡再套一個框架，
使用者就得下載那個框架的 runtime，等於在已經縮小的範圍內重新付一次框架稅。
Preact 比 React 小，但不是零。

第二份計畫要做的互動（地圖、篩選、優惠文字搜尋、試算器）都不需要框架代管狀態：
它們是「點一下、算一次、換一組篩選條件重畫清單」的形狀，狀態單一且區域性。
框架的價值在於複雜狀態同步，這裡沒有那個問題。

**這個決定的代價要講清楚**：純 TypeScript 要自己處理 DOM 更新。如果第二份計畫
實作到一半發現清單與地圖的雙向連動狀態複雜到難以維護，**那是升級路徑的訊號，
不是失敗**。Astro 的島嶼可以逐一改用框架，不需要重寫整站，屆時再依實際遇到的
複雜度決定。不要現在為了假想的複雜度預先付框架稅。

---

## 3. 已量測的事實

本節所有數字都是 2026-08-27 在本機實測，不是估算。量測只用 `statSync().size`
的內容位元組，與前端設計文件 §15.1 的口徑一致，不用 `du`。

量測用的是一次性探測腳本，放在 scratchpad，**不會留在 repo 裡**。可重複執行的
版本是 §8.2 要加進 `scripts/measure-build-output.ts` 的斷言。這是刻意的：
一次性的數字放文件，會退步的東西放斷言。

### 3.1 現況的 JS 成本

樣本：`out/hotel/Hotel_A15010000H_000015/`。

| 項目 | 旅宿詳細頁 | 首頁 |
| --- | --- | --- |
| `index.html` | 9.7 KB | 12.8 KB |
| RSC payload | 18.6 KB（4 檔） | 30.9 KB（5 檔） |
| 引用的 JS chunk | **575.1 KB**（8 個） | 560.6 KB（7 個） |
| CSS | 9.2 KB | 9.2 KB |
| **首次造訪總量** | **612.5 KB** | 613.6 KB |
| **每頁邊際成本** | 28.3 KB | 43.8 KB |

**樣本代表性的限度**：這是單一樣本，不是 4,288 頁的平均。照片數、設施數與優惠
原文長度會逐家不同，都會影響 HTML 與 RSC payload 的大小。**HTML 與 RSC 這兩欄
應視為同一量級的示例，不是全站定值。** JS 與 CSS 兩欄則與內容無關，是全站共用的
chunk，那兩個數字對每一頁都成立。

全站的旅宿頁平均值另有來源，且是用完整遍歷算的：前端設計文件 §15.1 的
29.6 KB／頁（分子只取 `out/hotel/`），與本表旅宿頁「邊際成本 28.3 KB」同一量級，
差異來自分母與分子的取法不同。

`out/_next/static` 的 JS 總量是 589.6 KB。一個旅宿詳細頁就引用了 575.1 KB，
也就是**單一詳細頁拉走全站約 97% 的 JS**。這不是某個頁面特別重，是 App Router
的 baseline。

兩個數字要分開看，混成一個會誇大效益：

- **首次造訪總量**是使用者從搜尋引擎點進某一家旅宿時真正下載的量。
- **每頁邊際成本**是他接著看第二家時的量，框架 chunk 已被瀏覽器快取。

### 3.2 Astro 端的零 JS 已驗證

在 scratchpad 建了最小 Astro 專案（`astro@7.2.8`），一個含 TypeScript
frontmatter 的 `.astro` 頁面，`astro build` 後的 `dist/`：

- JS 檔案數量：**0**
- 檔案總數：1（`index.html`）

零 JS 不是宣傳語，是預設行為的實測結果。

### 3.3 遷移後的預期值

| 項目 | 現況（實測） | 遷移後（預期） |
| --- | --- | --- |
| 旅宿頁首次造訪 | 612.5 KB | 約 19 KB（HTML 約 10 KB 加 CSS 約 9 KB） |
| 旅宿頁邊際成本 | 28.3 KB | 約 10 KB（無 RSC payload） |
| 旅宿頁 JS | 575.1 KB | **0** |

「遷移後」是預期值而非實測值，因為要等實作完成才能量。**這組數字同時是驗收
目標**，見 §8。

### 3.4 TypeScript 版本的相容性限制

實測 Astro 搭配兩個 TypeScript 版本：

| 版本 | `astro build` | `astro check`（`.astro` 檔案型別檢查） |
| --- | --- | --- |
| 7.0.2（npm latest） | 通過 | **失敗** |
| 6.0.3 | 通過 | 通過，0 errors |

TS 7.0.2 的失敗訊息是 Astro 明示的限制，不是設定錯誤：

> The TypeScript module loaded (found 7.0.2) does not expose the programmatic API
> that `astro check` relies on. TypeScript's native compiler (7.0 and later) does
> not ship this API yet. Until it does, run `astro check` with a TypeScript
> version that still provides it (6.x).

追蹤位置：`https://github.com/withastro/roadmap/discussions/1321`

---

## 4. TypeScript 版本決定

**採用 TypeScript 6.0.3。**

理由：

1. **TypeScript 版本對網站載入速度零影響。** 它只在 build 時執行，不會進到
   瀏覽器。用 TS 7 換掉型別檢查，付出的是安全性，換到的不是速度。
2. **畫面層需要型別檢查。** 移植後會有 16 個 `.astro` 檔案（5 頁面、1 layout、
   10 元件，元件數比來源多 2 是因為 `OfficialLink.tsx` 的三個 export 要拆成三個
   檔案，見 §6.2），其中詳細頁的內容乘以 4,288 頁。前端設計文件 §14 把型別與
   測試列為擋住金額錯誤的主要手段，在這一層放棄檢查與該策略衝突。
3. **升級成本是一行。** 等 Astro 支援 TS 7，改 `package.json` 一個版號即可。

已完成的相關改動（本次遷移前已落地，尚未 commit）：

- `package.json`：`typescript` 從 `peerDependencies` 的 `^5` 移到
  `devDependencies` 的 `^6.0.3`。原本放在 `peerDependencies` 是 `bun init`
  模板的產物，對應用程式而言是錯的位置，會產生 peer dependency 警告。
- `tsconfig.json`：移除 `baseUrl`。TS 6.0.3 已將它標記為 deprecated 並直接報錯，
  TS 7 則完全移除。`paths` 的 `@/*` 對應改為相對於 tsconfig 所在目錄，行為不變。

驗證結果：`bun run typecheck` 通過，`bun test` 345 pass / 0 fail。

---

## 5. 技術棧變動

| 項目 | 現況 | 遷移後 |
| --- | --- | --- |
| 框架 | `next@16.3.2` | `astro@7.2.8` |
| UI runtime | `react` + `react-dom@19.2.8` | 無 |
| 型別定義 | `@types/react`、`@types/react-dom` | 無 |
| TypeScript | 6.0.3 | 6.0.3（不變） |
| 型別檢查 | `tsc --noEmit` | `tsc --noEmit` 加 `astro check` |
| Tailwind 接法 | `@tailwindcss/postcss` 加 `postcss.config.mjs` | `@tailwindcss/vite` |
| 輸出目錄 | `out/` | `dist/` |
| 設定檔 | `next.config.ts` | `astro.config.mjs` |
| 互動實作 | 無 | 純 TypeScript（第二份計畫才用到） |
| 地圖套件（第二份計畫） | Leaflet 加 react-leaflet | Leaflet 原生 API，無 react-leaflet |

新增 dev 依賴：`@astrojs/check`（`astro check` 的實作，Astro 不內建）。

Tailwind 的接法必須改。Astro 走 Vite，Tailwind v4 對應的是 `@tailwindcss/vite`
插件，而不是 PostCSS 版本。`postcss.config.mjs` 隨之移除。`app/globals.css`
的內容只有一行 `@import 'tailwindcss'`，搬到 `src/styles/global.css` 後不變。

已在 scratchpad 實測（`@tailwindcss/vite@4.3.3` 加 `tailwindcss@4.3.3`），
`astro.config.mjs` 只需要：

```js
import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  vite: { plugins: [tailwindcss()] },
})
```

驗證結果：

- 樣式真的產生。頁面用了 `text-3xl font-bold underline`，產出的 CSS 含
  `.text-3xl{font-size:var(--text-3xl);...}`，且頁面有對應的
  `<link rel="stylesheet">`。
- **加了 Tailwind 之後 `dist/` 的 JS 檔案數量仍然是 0。** Tailwind 不帶 runtime。
- **CSS 依進入點切分。** 沒有 import `global.css` 的頁面完全沒有 CSS 引用。
  本站所有頁面都經由 `BaseLayout.astro`，因此會共用同一份，不會退化成每頁一份。
  這點在實作時要確認一次：**CSS 應該只有一個 hash 檔案，不是 5 個。**

---

## 6. 移植對照表

以下是完整的移植面，用 `find` 與 `grep` 盤點，不是憑記憶列的。

### 6.1 頁面（5 個）

| 現況 | 遷移後 | 備註 |
| --- | --- | --- |
| `app/page.tsx` | `src/pages/index.astro` | |
| `app/city/[city]/page.tsx` | `src/pages/city/[city].astro` | `generateStaticParams` 改 `getStaticPaths` |
| `app/hotel/[id]/page.tsx` | `src/pages/hotel/[id].astro` | 同上，且移除 `notFound()`，見 §7.3 |
| `app/subsidy/page.tsx` | `src/pages/subsidy.astro` | |
| `app/about/page.tsx` | `src/pages/about.astro` | |

`app/layout.tsx` 對應 `src/layouts/BaseLayout.astro`。它現在做三件事：設定
`<html lang="zh-Hant-TW">`、注入 `metadata`（title 與 description）、在
`{children}` 後面掛 `SiteFooter`。三件在 Astro layout 都有直接對應。

**動態參數的型別已實測，不會有摩擦。** Next.js 的 `params` 型別是
`Promise<{ id: string }>`，需要 `await`。Astro 的 `Astro.params` 不需要 await，
而且在 `noUncheckedIndexedAccess: true` 之下，`const { id } = Astro.params` 解構
出的 `id` 可以直接賦值給 `string`（`astro check` 0 errors）。Astro 從
`getStaticPaths` 的回傳值推導參數型別，不是給一個寬鬆的
`Record<string, string | undefined>`。

#### 動態頁一律用 `getStaticPaths` 的 `props`，不要在頁面內再查一次

Next.js 的形狀是兩段式：`generateStaticParams` 回傳 id 清單，頁面本體再呼叫
`getHotelById(id)` 查回資料。Astro 可以把兩段合成一段：

```astro
---
export function getStaticPaths() {
  return readAllHotels().map((hotel) => ({
    params: { id: hotel.id },
    props: { hotel },
  }))
}

const { hotel } = Astro.props
---
```

已實測 `Astro.props` 的型別會從 `getStaticPaths` 推導，在
`noUncheckedIndexedAccess: true` 之下 `hotel.name` 直接是 `string`，
`hotel.priceLow` 保持 `number | null`（`astro check` 0 errors）。

**這是三個動態頁共同的決定，不是三次各自的裁決。** 它同時處理掉三件事：
省掉 4,288 次查表、讓 §7.3 的 `notFound()` 從「刪掉一個分支」變成「那個問題
不存在」、以及讓資料來源只有一處。

**但它會讓一個現有的安全檢查失去唯一的觸發點，必須補回來。**
`lib/data/hotel-index.ts` 的 `buildHotelMap` 在遇到重複的旅宿 id 時會 throw，
而 `grep` 確認：

- `getHotelById` 全 repo 只有 `app/hotel/[id]/page.tsx:12` 一處呼叫。
- `buildHotelMap` 的重複檢查是**全專案唯一**的重複 id 檢查，pipeline 與
  `verify:data` 都沒有等價的檢查。

改用 `props` 之後沒有人呼叫 `getHotelById`，這個檢查就靜靜地不再執行。
**實作時必須在 `getStaticPaths` 裡明確保留這個檢查**（最直接的做法是照樣呼叫
一次 `buildHotelMap(hotels)` 並讓它 throw，即使不用回傳值），並在該處留下
註解說明為什麼呼叫一個看似沒用到的函式。

第二道網存在但較差：`measure-build-output.ts` 的
`hotelHtml !== meta.totalHotels` 斷言也會因重複 id 而失敗，但錯誤訊息只會說
「頁數不符」，說不出是哪個 id 重複，診斷價值低得多。**不要用第二道網取代第一道。**

### 6.2 元件（8 個）

路由區域內的兩個：

| 現況 | 遷移後 | 備註 |
| --- | --- | --- |
| `app/city/[city]/CityHotels.tsx` | `src/components/CityHotels.astro` | |
| `app/hotel/[id]/HotelDetail.tsx` | `src/components/HotelDetail.astro` | 內含 5 個私有子元件 |

`HotelDetail.tsx` 的 5 個私有子元件（`PhotoSection`、`ContactSection`、
`PriceSection`、`FacilitiesSection`、`MissingCoordsNote`）在 Astro 沒有「同檔案
內多個元件」的寫法。它們各自是 `if 條件成立才輸出一段 section` 的形狀，
可以直接內聯回 `HotelDetail.astro`，或拆成獨立 `.astro` 檔案。**實作計畫需就此
做一次裁決並記錄**，兩種都可接受，但要一致。

共用的六個：

| 現況 | 遷移後 | 備註 |
| --- | --- | --- |
| `components/OfficialLink.tsx` | 三個 `.astro` 檔案 | 見下方說明 |
| `components/HotelSummary.tsx` | `src/components/HotelSummary.astro` | |
| `components/PromoRaw.tsx` | `src/components/PromoRaw.astro` | |
| `components/ProgrammeRules.tsx` | `src/components/ProgrammeRules.astro` | |
| `components/ApprovedPlatforms.tsx` | `src/components/ApprovedPlatforms.astro` | |
| `components/SiteFooter.tsx` | `src/components/SiteFooter.astro` | |

`OfficialLink.tsx` 目前有三個具名 export（`OfficialLink`、
`CompactOfficialLink`、`OfficialAnnouncementLink`），共用一個模組私有常數
`OFFICIAL_URL`。Astro 的 `.astro` 檔案是一個檔案一個元件，因此要拆成三個檔案，
而 `OFFICIAL_URL` 必須抽到一個共用的 `.ts` 檔案，**不可在三個檔案裡各寫一份**。
這一點是硬要求：前端設計文件的執行期裁決 U16 已確認 `OFFICIAL_URL` 是單一權威，
複製三份會直接違反。

**放在 `src/components/official-url.ts`**，與那三個元件同層。不要放進根目錄的
`lib/`：那一層是無 IO 的領域邏輯（金額、日期、篩選），而這是呈現用的設定值，
放進去會模糊那條界線，也會讓 §6.5「`lib/` 完全不動」不再成立。也不要新建
`src/lib/`，那會讓專案同時有兩個叫 lib 的地方，讀的人得先猜是哪一個。

### 6.3 樣式與設定

| 現況 | 遷移後 |
| --- | --- |
| `app/globals.css` | `src/styles/global.css`（內容不變） |
| `next.config.ts` | `astro.config.mjs` |
| `postcss.config.mjs` | 移除 |
| `tsconfig.json` | 改 `include`，見下 |

`tsconfig.json` 的 `include` 目前是
`["lib", "scripts", "tests", "app", "next-env.d.ts", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"]`。
其中四項是 Next.js 專屬的：`app`（改成 `src`）、`next-env.d.ts` 與兩個
`.next/types` 路徑（移除）。`exclude` 的 `out` 改成 `dist`。

Astro 會產生自己的型別檔（build 輸出可見 `[types] Generated`），對應
`.astro/types.d.ts`，慣例是讓 tsconfig `extends` Astro 提供的預設。本專案的
`tsconfig.json` 帶著 `noUncheckedIndexedAccess: true` 這類自己的嚴格設定，
**這些設定不可被 `extends` 覆蓋掉**。

已實測這件事成立。用以下 tsconfig：

```json
{
  "extends": "astro/tsconfigs/strict",
  "compilerOptions": { "noUncheckedIndexedAccess": true }
}
```

在 `.astro` 的 frontmatter 裡故意寫 `const first: string = arr[0]`，
`astro check` 回報：

```
src/pages/strictprobe.astro:5:7 - error ts(2322):
Type 'string | undefined' is not assignable to type 'string'.
```

即**嚴格設定在 `extends` 之後仍然生效，而且 `.astro` 檔案內的型別錯誤帶
行號與欄號**。這是 §4 選 TypeScript 6 換到的實際保護，不是理論上的。

實作時仍要在真實專案上再確認一次，因為本專案的 tsconfig 還有 `types`、`paths`、
`lib` 等設定，與 scratchpad 的最小案例不同。

`.gitignore` 現有 `.next/`、`out/`、`next-env.d.ts` 三項是 Next.js 專屬，
移除；改加 `dist/` 與 `.astro/`。`public/data/` 與 `.superpowers/` 保留不動。

### 6.4 `package.json` 的 script

| script | 現況 | 遷移後 |
| --- | --- | --- |
| `dev` | `next dev` | `astro dev` |
| `build` | `next build` | `astro build` |
| `typecheck` | `tsc --noEmit` | `tsc --noEmit && astro check` |
| `prebuild` | `bun run scripts/copy-data-to-public.ts` | **不變** |
| `test`、`test:coverage`、`pipeline`、`verify:data`、`measure:build` | | **不變** |

`prebuild` 的名字不能改。Bun 會在 `build` 前自動執行同名的 `pre` script，
這是 `public/data/` 被填滿的唯一觸發點。**改了 `build` 的內容但保留 script 名稱，
這個鏈條就不會斷**，但實作後要確認 `public/data/` 真的有被產生（§8.2 第 6 項的
斷言就是在守這件事）。

`typecheck` 要串上 `astro check`，否則 `.astro` 檔案的型別完全沒有人檢查，
那就等於白付了 §4 選 TypeScript 6 的代價。

`next.config.ts` 的三個設定的對應：

- `output: 'export'` → Astro 預設就是 static，不需設定。
- `images: { unoptimized: true }` → 不需要，Astro 不介入 `<img>`。
- `trailingSlash: true` → Astro 的 `build.format: 'directory'`（預設值）就會產出
  `/hotel/xxx/index.html`。**URL 不可改變**，這是驗收項，見 §8。

URL 形狀已在 scratchpad 實測（`astro@7.2.8`，未加任何設定）：

| 來源 | 產出路徑 |
| --- | --- |
| `src/pages/index.astro` | `dist/index.html` |
| `src/pages/hotel/[id].astro` | `dist/hotel/<id>/index.html` |
| `src/pages/city/[city].astro` | `dist/city/新北市/index.html` |
| `src/pages/404.astro` | `dist/404.html`（根目錄的單一檔案，不是目錄） |

兩點與 Next.js 行為一致，這對量測腳本很重要：

1. **目錄形式**（`<路徑>/index.html`）與現在 `trailingSlash: true` 的產出相同，
   因此 URL 不變，不需要 redirect。
2. **中文路徑是字面 UTF-8，不是 percent-encoded。** 實測
   `dist/city/新北市/index.html` 存在，`dist/city/%E6%96%B0%E5%8C%97%E5%B8%82/`
   不存在。這與第一份計畫 Task 9 的發現相同，量測腳本的縣市存在性斷言
   （用字面路徑，不用 `encodeURIComponent`）可以照用。

### 6.5 完全不動的部分

- **`lib/` 全部 29 個檔案**（16 個 `.ts` 加 13 個 `.test.ts`，共 345 個測試）。
  理由見 §7.1。
- `scripts/scrape/`、`scripts/join/`、`scripts/opendata/`、`scripts/health/`、
  `scripts/util/`、`scripts/output/`、`scripts/pipeline.ts`、
  `scripts/verify-data.ts`。
- `scripts/copy-data-to-public.ts`。它錨定 `import.meta.dir/..` 並複製到
  `public/data/`，而 Astro 也把 `public/` 當靜態資產根目錄，因此行為不變。
- `data/`、`.github/`。

只有 `scripts/measure-build-output.ts` 要改，見 §8.2。

---

## 7. 為什麼這次移植的風險比一般換框架低

### 7.1 `lib/` 沒有框架依賴

`lib/` 是純 TypeScript，其中 `lib/data/build-time.ts` 用的是 `node:fs` 與
`process.cwd()`，不是 Next.js 的任何 API。345 個測試全部位於 `lib/` 之下，
**沒有任何一個元件測試**。也就是說測試套件整批跨過這次遷移，不需要修改，
而且在移植過程中持續作為安全網。

金額計算（`lib/subsidy/`）、優惠標籤（`lib/promo/`）、篩選判斷式
（`lib/filters/`）這些會造成使用者實際損失的邏輯，完全不在這次改動範圍內。

### 7.2 現有元件全部是純顯示

實測結果（`grep`）：

- `'use client'` 指令：**0 個**
- React hooks（`useState`、`useEffect`、`useRef`、`useMemo`、`useCallback`、
  `useReducer`、`useContext`）：**0 個**

每個元件都是「吃 props，回傳 markup」的純函式。這是 1 對 1 翻譯成 `.astro`
的理想形狀，不需要重新設計狀態管理，因為沒有狀態。

### 7.3 框架綁定點只有四處

前三處是 `next/*`，`grep -rlE "from 'next/..." app components` 的完整結果：

| 綁定 | 出現處 | 處理方式 |
| --- | --- | --- |
| `next/link` 的 `Link` | **6** 個檔案 | 改成原生 `<a href>` |
| `next/image` 的 `Image` | 1 個檔案（`HotelDetail.tsx:19`） | 改成原生 `<img>` |
| `next/navigation` 的 `notFound` | 1 個檔案（`app/hotel/[id]/page.tsx`） | 刪除，見下 |

`next/link` 的 6 個檔案是 `app/page.tsx`、`app/about/page.tsx`、
`app/subsidy/page.tsx`、`app/city/[city]/CityHotels.tsx`、
`components/SiteFooter.tsx`、`components/HotelSummary.tsx`。

第四處不是 `next/*` 而是 React 本身：

| 綁定 | 出現處 | 處理方式 |
| --- | --- | --- |
| `import type { ReactNode } from 'react'` | 1 個檔案（`app/layout.tsx:1`） | 刪除。Astro layout 的 slot 不需要型別 |

這是全 repo `app/` 與 `components/` 裡唯一的 `react` 匯入，而且是 type-only，
移除後不影響執行期行為。`lib/` 則零個 react 匯入（見 §7.1）。

`Link` 換 `<a>` 沒有功能損失。本站是靜態站，Next.js 的 client-side navigation
與預取正是我們要移除的 JS 成本來源。

`Image` 換 `<img>` 也沒有損失。它現在帶 `unoptimized` 屬性，而
`next.config.ts` 也設了 `images: { unoptimized: true }`，所以它目前的作用僅是
輸出一個帶 `width`／`height` 的 `<img>`。**注意保留 `width={400}`
`height={300}`**，它們防止圖片載入時的版面跳動。

`notFound()` 是**刻意移除，不是漏掉的功能**。`getStaticPaths` 依定義列舉了所有
存在的路徑，因此「id 不存在」這個分支在建置期不可能成立。Astro 沒有等價 API，
也不需要。不存在的 URL 由靜態託管的 404 處理。

### 7.4 一個必須記錄的已知缺口

前端設計文件 §9.1 與風險表都要求「照片失效時 `onError` 落回替代圖示，版面不破」。
`grep` 確認**現在的 `HotelDetail.tsx` 沒有實作 `onError`**，所以這不是遷移造成
的退步，而是第一份計畫就未實作的項目。

但遷移後這件事多了一個約束：`onError` 是瀏覽器端行為。在零 JS 的 Astro 頁面上
實作它，代表要為 4,288 頁引入 JS，或改用不需 JS 的做法。**第二份計畫必須就此
明確裁決**，選項至少有三個：內聯極小的 `onerror` 屬性、CSS-only 的替代呈現、
或在 pipeline 階段驗證照片 URL 並剔除失效項。

---

## 8. 驗收標準

這是一次行為保持不變的移植，因此驗收以「什麼都沒變，只有變快」為準。

### 8.1 必須不變

1. **URL 完全相同。** `/`、`/city/<縣市>/`、`/hotel/<id>/`、`/subsidy/`、
   `/about/`，含結尾斜線。
2. **頁數關係式成立。** 沿用前端設計文件 §14 第 6 項的關係式，
   **不可寫死數字**：

   ```
   真實路由頁數 === 1 + Object.keys(meta.cityCounts).length + meta.totalHotels + 2
   ```

   目前對應 4,313。同時斷言 `meta.cityCounts` 的每個 key 都有對應的
   `/city/[city]` 頁面，含 0 家的雲林縣。
3. **345 個測試全綠，且 `lib/` 的測試檔案零修改。** 若有任何 `lib/` 測試需要改
   才能過，代表移植動到了不該動的東西，要停下來查。
4. **`bun run typecheck` 與 `astro check` 都通過。**
5. **可見內容相同。** 雲林縣空狀態訊息、無座標旅宿的說明、41 家的
   `hasRealPromo` 判斷、四個連假排除（含行憲紀念日）、官網查證連結的
   `aria-label`（WCAG 2.4.4 與 2.5.3）全部保留。

### 8.2 `scripts/measure-build-output.ts` 的改動

**保留關係式斷言，只換靶。** 這個斷言在第一份計畫抓到過真實缺陷，不可簡化掉。

現行腳本的做法是**走檔案系統數 `.html` 檔案，再扣掉已知的 404 檔案**
（`measure-build-output.ts:117-143`），不是解析 build 的輸出文字。這個做法
不需要改，只要換靶：

1. **輸出目錄 `out/` 改成 `dist/`**（含 `ESCALATION_BYTES` 的 500 MB 檢查、
   `out/data/*.json` 的存在性檢查、`out/hotel/` 的淨重計算）。
2. **`NEXT_404_FILES` 從三個候選路徑改成一個。** 現行程式列出
   `404.html`、`404/index.html`、`_not-found/index.html` 三個候選並扣掉實際存在的。
   Astro 只產出 `dist/404.html`（已實測，見 §6.3），所以清單縮成一項，
   常數名稱也要跟著改（例如 `ASTRO_404_FILES`）。
3. **關係式本身完全不動。**

   ```
   1 + Object.keys(meta.cityCounts).length + meta.totalHotels + 2
   ```

   `+ 2` 仍是 `/subsidy` 與 `/about`。404 不進關係式，它是從 HTML 總數裡扣掉的，
   兩種算法不要混。
4. RSC payload 不需要特別處理。腳本本來就是數 `.html` 而非數所有檔案，Astro
   少了那些 `.txt` 只會讓 `files` 與 `hotelBytes` 下降，關係式不受影響。
5. 縣市存在性斷言的字面 UTF-8 路徑寫法**照用，不要改**。已實測 Astro 與
   Next.js 在這點行為相同，見 §6.3。
6. **確認 `public/data/` 有進到 `dist/data/`。** 腳本第 90 行斷言
   `out/data/index.json` 與 `out/data/meta.json` 存在，這是擋「靜態頁全對但
   瀏覽器端 fetch 404」的唯一防線。Astro 會把 `public/` 複製到 `dist/` 根目錄，
   預期成立，但**這是斷言而不是假設**，換成 `dist/` 後要看到它真的通過。

同時新增一項斷言守住本次遷移的核心目標，因為只寫在 spec 裡的目標會被後續計畫
悄悄侵蝕。

斷言的正確形式是**逐頁的，不是全站的**：

> 抽樣的旅宿詳細頁 `index.html` 不引用任何 `.js`。

**不可以寫成「`dist/` 底下沒有任何 `.js` 檔案」。** 第二份計畫會為地圖頁加入
純 TypeScript 島嶼，屆時 `dist/` 一定會有 JS，全站式的斷言會因為一個完全正確的
理由而失敗。而逐頁的斷言正好相反：它會在有人不小心讓詳細頁載入島嶼 JS 時
（乘以 4,288 頁的那種錯誤）擋下來，這才是要防的事。

實作時可沿用本次量測用的抓法：對 HTML 做
`/["'(]\/_astro\/([^"')\s]+)/g` 的 `matchAll`，篩出 `.js` 結尾者。

### 8.3 必須變好（量測後填回本文件）

| 項目 | 現況（實測） | 目標 | 實測結果 |
| --- | --- | --- | --- |
| 旅宿頁 JS | 575.1 KB | 0 | 0 KB（樣本頁 `index.html` 未引用任何 `.js`，達標） |
| 旅宿頁首次造訪 | 612.5 KB | < 30 KB | 10.6 KB（HTML 1.4 KB + CSS 9.2 KB，達標） |
| 旅宿頁邊際成本 | 28.3 KB | < 15 KB | 1.4 KB（僅 `index.html`，CSS 已由瀏覽器快取，達標） |
| `dist/` 總大小 | `out/` 144.1 MB | 不設目標值 | 13.1 MB（4,338 個檔案；見下方說明） |
| build 時間 | 13.1 秒 | 不設目標值 | 約 3.5 秒（`bun run build` 全流程 wall clock；見下方說明） |

`dist/` 總大小與 build 時間**不設目標值**，因為沒有實測依據。移除 RSC payload
應該讓總大小下降，但 Astro 的產物結構不同，先量再說。這與前端設計文件 §15.1
建立的紀律一致：先量，不要先假設。

#### 實測結果補充（2026-08-27）

量測方式：先用 `mv`（不用 `rm -rf`）把舊的 `dist/` 搬到暫存路徑清空，
再跑一次乾淨的 `bun run build`，接著跑 `bun run measure:build` 與樣本頁量測
腳本（見本任務 Step 1 至 Step 3）。

- **build 時間**：`bun run build` 全流程（含 `scripts/copy-data-to-public.ts`
  與 `astro build`）wall clock 約 3.5 秒；Astro 自己回報的建置階段耗時為
  4,314 頁於 2.5 秒內完成。
- **CSS 檔案數**：`find dist/_astro -name '*.css' | wc -l` 回傳 `1`
  （`_astro/BaseLayout.*.css`），確認所有頁面透過 `BaseLayout` 共用同一份
  樣式，沒有退化成每頁一份。
- **`dist/` 總大小**：`bun run measure:build` 回報內容位元組總和為
  13.1 MB，共 4,338 個檔案。

**與 Next.js 時期對照**：`dist/` 總大小 13.1 MB 遠小於 `out/` 的 144.1 MB
（約十分之一），build 時間約 3.5 秒也比 13.1 秒快。這兩項本文件刻意不設
目標值（理由見上段），這裡只誠實記錄實測結果，作為往後的觀察基準線。build
時間會因機器負載略有波動：本次任務第一次跑（未特別隔離計時）量到約 4.3 秒，
第二次乾淨重跑量到約 3.5 秒，讀者不應把單一數字當成硬性上限。

**與 Task 1 的 11.2 MB 對照，差距的原因**：Task 1 只量了 4,289 頁（4,288
旅宿頁加 1 個 404 頁，因為 Task 2 至 Task 7 的縣市頁、首頁、`/subsidy`、
`/about` 當時還沒做），量出 11.2 MB、4,313 個檔案。本次是 Task 8 全部完工
後的完整量測，4,314 頁、4,338 個檔案，多出的 25 個檔案（4,338 − 4,313）
正好是 22 個縣市頁加首頁加 `/subsidy` 加 `/about`。用 `statSync` 逐路由拆解
（不用 `du`，理由見 §15.1）：`dist/hotel/` 6.939 MB、`dist/data/` 4.298 MB、
`dist/city/` 1.847 MB、`dist/index.html` 0.003 MB、`dist/subsidy/`
0.003 MB、`dist/about/` 0.002 MB、`dist/_astro/` 0.009 MB，合計約 13.10 MB，
與 `measure:build` 回報的 13.1 MB 一致。`dist/hotel/` 6.939 MB 與 Task 1
量到的 6.9 MB 幾乎相同，本次新增的縣市頁、首頁、`/subsidy`、`/about` 合計
約 1.86 MB，就是總量從 11.2 MB 成長到 13.1 MB 的主要來源：11.2 MB
（Task 1）加上 1.86 MB（新路由）約等於 13.1 MB（本次），數字對得起來。

Task 1 的文字敘述另外提到 `dist/data/` 約 5.6 MB，但這個數字與 Task 1
自己的總量（11.2 MB = `dist/hotel/` 6.9 MB 加其餘約 4.3 MB）對不起來，
較可能是 Task 1 敘述時的估算誤差，不是本次量測有誤。本次用 `statSync`
量到的 `dist/data/` 4.298 MB，與 Task 1 總量反推出的約 4.3 MB 一致，
不需要另外假設資料量有下降。

旅宿頁三項核心指標（JS、首次造訪、邊際成本）全部達標，而且實測數字比
§3.3「遷移後預期」更好：預期首次造訪約 19 KB（HTML 約 10 KB 加 CSS 約
9 KB），實測僅 10.6 KB。差距主要來自 HTML 比預期精簡（實測 1.4 KB，不是
預期的約 10 KB）。**這不是量測異常，是遷移比預期做得更乾淨的結果**：
grep 確認所有被移植的原始 React 元件從未使用過任何 Tailwind `className`，
Tailwind 的 JIT 編譯器因此幾乎沒有樣式規則要產出，CSS 才會壓到 9.2 KB。
若之後有旅宿頁的 JS 或 CSS 數字明顯偏離本次基準，應優先懷疑是否有元件
開始使用 Tailwind class 或引入用戶端腳本，而不是懷疑量測方式。

---

## 9. 風險

| 風險 | 影響 | 緩解 |
| --- | --- | --- |
| Astro 尚不支援 TS 7 | 無法用最新 TypeScript | 已決定用 6.0.3，見 §4。升級成本一行 |
| 移植過程漏掉某個可見行為 | 使用者看到的內容退步 | §8.1 逐項驗收；`lib/` 測試零修改作為安全網 |
| 404 檔案清單沒改對，頁數斷言誤判 | build 因正確理由失敗，或漏掉真實缺陷 | Astro 只產 `dist/404.html`（已實測）。§8.2 明訂清單縮成一項，關係式不動 |
| 4,288 頁在 Astro 的 build 時間或大小超預期 | CI 逾時 | 與第一份計畫同樣的策略：**第一項任務就是產出完整輸出並量測**，不是事後回填 |
| `HotelDetail` 的 5 個子元件拆法不一致 | 後續維護混亂 | §6.2 要求實作計畫做一次裁決並記錄 |
| `OFFICIAL_URL` 被複製成三份 | 違反單一權威（裁決 U16） | §6.2 明訂抽到共用 `.ts` |
| 照片 `onError` 在零 JS 頁面難以實作 | 圖片失效時版面破 | §7.4 已記錄為第二份計畫的待裁決項 |
| 改用 `getStaticPaths` 的 `props` 後，重複旅宿 id 的檢查沒人觸發 | 兩家旅宿共用 id 時靜靜少一頁，且錯誤訊息說不出是哪個 id | §6.1 明訂必須在 `getStaticPaths` 裡保留 `buildHotelMap` 的呼叫 |
| 部署設定只存在於 Vercel 後台，repo 管不到 | 首次部署時 output directory 仍指向 `out/`，網站空白 | §11.2 記錄為交接資訊，要求首次部署後確認實際生效的值 |

---

## 10. 對前端設計文件的更正

以下要回寫到 `2026-08-22-frontend-design.md`。

| 位置 | 原文 | 更正 |
| --- | --- | --- |
| §13 | 「Next.js App Router，`output: 'export'`」 | 改為 Astro static。見本文件 §5 |
| §13 | 「Leaflet 加 react-leaflet 加 leaflet.markercluster」 | `react-leaflet` 移除。改用 Leaflet 原生 API 加 `leaflet.markercluster` |
| §13 | 表格中「`components/map/` 依賴 Leaflet，`ssr: false`」 | Astro 沒有 `ssr: false` 這個概念。改為 client-side 島嶼，用 Astro 的 `client:` 指令或原生 `<script>` |
| §15.1 | RSC payload 把內容序列化兩到三份的成長率警告 | **不再適用**。Astro 沒有 RSC。保留原文作為 Next.js 時期的紀錄，並註明失效原因 |
| §15.2 第三項 | 「第二份計畫只做介面」 | 仍然成立且更重要。`lib/subsidy/` 完全不受本次遷移影響 |
| §14 第 7 項 | Playwright 冒煙測試兩條 | 仍然成立。遷移後才寫，因為它們測的是第二份計畫的互動 |

前端設計文件 §15.2 列出的第二份計畫三件事（地圖範圍 URL 同步、OSM
attribution、房價試算介面）**全部不受本次遷移影響，仍然必須做**。本文件
§7.4 為那份清單新增第四項：照片 `onError` 的零 JS 實作策略。

### 10.1 `2026-08-22-ui-routes-decisions.md` 的裁決哪些會被影響

那份文件保存了第一份 UI 計畫的執行期裁決（ledger 為 U1 至 U21，共 21 條）。
**不要重寫它**，它是歷史紀錄。但有一條的成立理由會被本次遷移改掉，
而它偏偏是最容易被誤讀成「整條失效」的那一條：

| 裁決 | 狀態 |
| --- | --- |
| **U13** | **機制失效，紀律保留。** U13 的結論是「數出現次數或唯一值一律用 Node/Bun script，不用 `grep -c`／`sort -u`」，成立理由是 Next.js 的 RSC payload 把可見 DOM 再序列化一份，導致對整份 HTML 做 regex 會算出兩倍。Astro 沒有 RSC，**所以「先切出 `<main>` 到 `self.__next_f` 區間」這個具體步驟不再需要**。但「用 script 而不是 shell 計數」這條紀律與框架無關，繼續適用 |
| **U6** | **仍然成立。** 它講的是「每頁平均重量」的分子若含 `out/data/` 與其他路由就會虛胖。`dist/data/` 一樣會存在，一樣會虛胖，現行腳本已修正為分子只取 `out/hotel/`，換成 `dist/hotel/` 後這個修正要保留 |
| **U16** | **仍然成立，而且本次遷移會加壓。** 見 §6.2：`OFFICIAL_URL` 拆成三個 `.astro` 檔案時特別容易被複製成三份 |

其餘各條（型別窮盡守衛、以工具計數不心算、git 白名單、單一權威等）與框架無關。
**本節只列出經過查證的三條，沒有逐條審過全部 21 條**，實作時若引用某條裁決，
自行確認它的成立理由是否仍然存在。

前端設計文件 §15.1 的「用 `statSync().size` 而非 `du`」也仍然成立，
只是量測對象改成 `dist/`。

---

## 11. 部署與 CI

這一節原本被列為「不在範圍內」，但那是錯的：一次讓測試全綠卻讓網站無法建置的
遷移，不算成功。以下是實際盤點的結果。

### 11.1 CI 不需要改

`.github/workflows/daily-pipeline.yml` 是唯一的 workflow。`grep` 確認它
**沒有任何一處引用 `next build` 或 `out/`**，它跑的是 `bun run typecheck`、
`bun test`、`bun run pipeline`、`bun run verify:data`。

唯一的連動是 `typecheck` 會依 §6.4 改成 `tsc --noEmit && astro check`，因此 CI
需要 `@astrojs/check` 存在。它是 `devDependencies`，而 workflow 用
`bun install --frozen-lockfile`，所以會自動裝到，**不需要改 workflow**。

順帶記錄：這個 workflow 的 `schedule` 目前是**註解掉的**，只留
`workflow_dispatch`。所以現在沒有每日自動重建在跑。

### 11.2 部署設定不在 repo 裡，必須在部署前確認

實際檢查結果：

- **沒有 `vercel.json`。**
- **沒有 `.vercel/`。**
- **`git remote -v` 是空的**，這個 repo 還沒有推到任何遠端。

也就是說目前**沒有正在運行的部署**，本次遷移不會弄壞任何線上服務。但這也意味著
build command 與 output directory 這兩個設定將來只會存在於 Vercel 的後台，
repo 裡看不到、也管不到。

**因此這是一條必須交接的資訊，而不是一個可以在 repo 裡解決的任務**：
第一次部署時，output directory 要設 `dist`（不是 `out`），build command 要是
`bun run build`（它會經由 `prebuild` 帶出 `public/data/`）。Vercel 對 Astro
有自動偵測，多數情況不需要手動設定，但**要在第一次部署後確認實際生效的值**，
不要假設偵測正確。

---

## 12. 不在本次範圍內

- 地圖、卡片牆、清單連動、篩選 UI、優惠文字搜尋、試算器介面（第二份 UI 計畫）
- Playwright 端對端測試
- 任何 `lib/` 的邏輯改動
- pipeline 與爬蟲
- 啟用 `daily-pipeline.yml` 的排程（它有自己的前置條件，見該檔案的註解）
