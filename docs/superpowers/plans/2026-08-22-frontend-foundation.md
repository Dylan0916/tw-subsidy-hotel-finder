# 前端基礎層 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 先證明 4,105 頁靜態輸出可行，再把資料與純函式層修到前端能安全依賴的狀態。

**Architecture:** 這是兩份計畫中的第一份。Task 1 量測 4,105 頁的靜態輸出，因為
`output: 'export'` 沒有動態路由的逃生門，量不過就得改架構。Task 2 至 5 是 pipeline
改動（優惠標籤、index 欄位、cityCounts、重跑）。Task 6 至 9 是無 IO 的純函式層與
資料存取邊界。UI 計畫在本計畫完成後才寫，理由見下方「為什麼拆成兩份」。

**Tech Stack:** Bun、TypeScript（`strict` + `noUncheckedIndexedAccess`）、
`bun test`、Next.js App Router（`output: 'export'`）、Tailwind CSS

**Spec:** [docs/superpowers/specs/2026-08-22-frontend-design.md](../specs/2026-08-22-frontend-design.md)

---

## 為什麼拆成兩份計畫

Task 1 的量測結果可能推翻 UI 的架構。若 4,105 個靜態頁塞不進部署上限，退路是
「詳細頁改成在瀏覽器端從縣市檔渲染」，那會改變路由、SEO 策略與資料載入方式。

先寫 15 個 UI 任務再發現要重寫，是可以避免的浪費。所以本計畫只到「基礎層可信」，
UI 計畫等 Task 1 的實測數字出來再寫。

---

## Global Constraints

以下規則對每一個任務都生效，不再逐任務重複。

- **TypeScript**：`strict: true`、`noUncheckedIndexedAccess: true`。`bun run typecheck` 必須 exit 0。
- **測試**：`bun test` 必須全綠。現況是 193 pass / 0 fail，任何任務都不得讓它下降。
- **不可變**：所有轉換回傳新物件，不就地修改輸入。
- **大括號**：所有 `if` / `else` / `for` / `while` 一律加 `{}`，單行也要。
- **註解語言**：繁體中文或英文，不得簡體。技術性註解優先英文，商業邏輯用繁體中文。
- **不寫變更歷程註解**：註解描述現在的程式碼，不描述它怎麼變成這樣。
- **破折號**：commit message 與註解不得用「——」「—」「–」「 - 」當句中停頓。
- **函式簽章變更視為破壞性變更**：改動前先 grep 全 repo 所有呼叫端，列出 `file:line` 清單，逐一確認。
- **禁止讀取**：`.env` 及其變體、`~/.ssh/`、任何 credentials / token / secrets 檔案。`.env.example` 例外。
- **allowed to commit**：本專案已授權自動 commit。每個任務結束都要 commit。
- **爬取禮節**：任何實際打官網的動作，併發上限 3、每請求間隔 300ms。這是既有 `crawl.ts` 的設定，不得放寬。

### 既有型別（本計畫會改動的部分）

`lib/types.ts` 目前的 `PromoTag` 是 7 個字面值的封閉聯集，`IndexEntry` 有 13 個欄位。
本計畫把 `PromoTag` 擴到 11 個、`IndexEntry` 擴到 16 個。

---

## Task 1: Next.js 骨架與 4,105 頁靜態輸出實測

**Files:**
- Create: `next.config.ts`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`
- Create: `app/globals.css`
- Create: `app/hotel/[id]/page.tsx`
- Create: `postcss.config.mjs`
- Create: `lib/data/build-time.ts`
- Create: `scripts/measure-build-output.ts`
- Modify: `package.json`（新增 dependencies 與 scripts）
- Modify: `tsconfig.json`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: 既有 `data/city/*.json`、`data/meta.json`
- Produces: `lib/data/build-time.ts` 匯出
  `readMeta(): Meta`、`readAllHotels(): HotelDetail[]`、`readCityHotels(city: string): HotelDetail[]`。
  Task 9 會擴充這個模組，Task 12（UI 計畫）會消費它。

### ⚠️ 兩個已知會咬人的副作用

這個專案已經被工具改壞過一次檔案。`bun init` 覆蓋了 `.gitignore`（弄掉 `.env` 的
保護）並產生了不該存在的 `CLAUDE.md`。所以：

1. **不要用 `create-next-app`。** 它會覆寫 `.gitignore`、`tsconfig.json`、`README.md`，
   並產生一份與本專案規則衝突的樣板。本任務所有檔案手動建立。
2. **`next build` 會自己改寫 `tsconfig.json`。** 第一次 build 前必須備份，build 後
   必須 diff，確認它只加了預期的設定，沒有拿掉 `strict` 或
   `noUncheckedIndexedAccess`。

- [ ] **Step 1: 備份會被工具動到的檔案**

```bash
cd /Users/dylan/projects/bun/tw-accommodation
mkdir -p /tmp/tw-acc-backup
cp .gitignore tsconfig.json package.json /tmp/tw-acc-backup/
ls -la /tmp/tw-acc-backup/
```

- [ ] **Step 2: 安裝依賴，並記下解析到的版本**

```bash
bun add next react react-dom
bun add -d @types/react @types/react-dom tailwindcss @tailwindcss/postcss postcss
bun pm ls | grep -E "^\s*(next|react|react-dom|tailwindcss)@"
```

把解析到的版本記下來，Step 14 的 commit message 要寫進去。不要在計畫或程式碼裡
寫死版本號。

- [ ] **Step 3: 確認 `.gitignore` 沒有被動過，然後加入 build 產物**

```bash
diff /tmp/tw-acc-backup/.gitignore .gitignore && echo "gitignore 未被改動，OK"
```

若 diff 有輸出，`bun add` 動了它，把備份還原後再繼續。

接著把以下四行加到 `.gitignore` 末尾：

```
.next/
out/
next-env.d.ts
public/data/
```

`public/data/` 要 ignore，因為它是 `data/` 的複本（Task 9 產生），commit 兩份同樣
的資料會讓每日的 diff 加倍且毫無資訊。

- [ ] **Step 4: 建立 `next.config.ts`**

```ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // 純靜態輸出。沒有 server，因此沒有動態路由、沒有 server 端 searchParams。
  output: 'export',
  // 靜態輸出不能用 Next.js 的影像最佳化服務
  images: { unoptimized: true },
  // 讓 out/ 產生 /hotel/xxx/index.html，靜態託管的路由才會正確
  trailingSlash: true,
}

export default nextConfig
```

- [ ] **Step 5: 更新 `tsconfig.json`**

把 `compilerOptions` 改成以下內容。**`strict` 與 `noUncheckedIndexedAccess` 不得
改動**，其餘是 React 與 Next.js 需要的最小增補。

```json
{
  "compilerOptions": {
    "lib": ["ESNext", "DOM", "DOM.Iterable"],
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "types": ["bun", "react", "react-dom"],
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
    "baseUrl": ".",
    "paths": { "@/*": ["./*"] },
    "plugins": [{ "name": "next" }]
  },
  "include": ["lib", "scripts", "tests", "app", "next-env.d.ts", ".next/types/**/*.ts"],
  "exclude": ["node_modules", "out"]
}
```

- [ ] **Step 6: 確認 typecheck 沒被上一步弄壞**

Run: `bun run typecheck`
Expected: exit 0，沒有輸出。

若出現 Bun 全域（`Bun`、`Bun.file`）找不到的錯誤，把 `types` 的第一項從 `"bun"`
改成 `"bun-types"` 再跑一次。兩者取決於安裝到的 `@types/bun` 版本，不要兩個都寫。

- [ ] **Step 7: 建立 `postcss.config.mjs` 與 `app/globals.css`**

`postcss.config.mjs`：

```js
export default {
  plugins: { '@tailwindcss/postcss': {} },
}
```

`app/globals.css`：

```css
@import 'tailwindcss';
```

- [ ] **Step 8: 建立 `lib/data/build-time.ts`**

Build 時讀 `data/` 的唯一入口。**模組層快取是必要的，不是最佳化。**
`generateStaticParams` 加上 4,105 個頁面元件會呼叫它數千次，沒有快取就會把
21 個縣市檔重讀數千遍。

```ts
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { HotelDetail, Meta } from '../types'

const DATA_DIR = join(process.cwd(), 'data')

let metaCache: Meta | null = null
let hotelsCache: HotelDetail[] | null = null

export function readMeta(): Meta {
  if (metaCache === null) {
    metaCache = JSON.parse(readFileSync(join(DATA_DIR, 'meta.json'), 'utf-8')) as Meta
  }

  return metaCache
}

/**
 * 讀取全部縣市詳細檔。回傳順序依檔名排序，讓 generateStaticParams 的輸出穩定，
 * 兩次 build 產生的頁面順序才會一致。
 */
export function readAllHotels(): HotelDetail[] {
  if (hotelsCache === null) {
    const cityDir = join(DATA_DIR, 'city')
    const files = readdirSync(cityDir)
      .filter((name) => name.endsWith('.json'))
      .sort()

    hotelsCache = files.flatMap(
      (name) => JSON.parse(readFileSync(join(cityDir, name), 'utf-8')) as HotelDetail[],
    )
  }

  return hotelsCache
}

/**
 * 單一縣市的旅宿。檔案不存在時回傳空陣列而非拋錯，因為零參與的縣市
 * （目前是雲林縣）本來就沒有這個檔案，那是正常狀態不是錯誤。
 */
export function readCityHotels(city: string): HotelDetail[] {
  return readAllHotels().filter((hotel) => hotel.city === city)
}
```

- [ ] **Step 9: 建立最小的 `app/layout.tsx` 與 `app/page.tsx`**

`app/layout.tsx`：

```tsx
import type { ReactNode } from 'react'
import './globals.css'

export const metadata = {
  title: '平日住宿補助旅宿地圖',
  description: '交通部觀光署 115 年平日住宿及生日券獎助活動的參與旅宿，可用地圖與條件篩選。',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body>{children}</body>
    </html>
  )
}
```

`app/page.tsx`：

```tsx
import { readMeta } from '@/lib/data/build-time'

export default function HomePage() {
  const meta = readMeta()

  return (
    <main>
      <h1>平日住宿補助旅宿</h1>
      <p>共 {meta.totalHotels} 家參與旅宿</p>
    </main>
  )
}
```

- [ ] **Step 10: 建立 `app/hotel/[id]/page.tsx`**

這一頁的目的是量測，不是最終樣貌。它必須產生 4,105 頁，且每頁內容量接近真實
（有名稱、地址、電話、設施、優惠原文），量出來的大小才有意義。空殼頁量出來的
數字會低估，那比不量還糟。

```tsx
import { notFound } from 'next/navigation'
import { readAllHotels } from '@/lib/data/build-time'

export function generateStaticParams(): Array<{ id: string }> {
  return readAllHotels().map((hotel) => ({ id: hotel.id }))
}

export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const hotel = readAllHotels().find((candidate) => candidate.id === id)

  if (hotel === undefined) {
    notFound()
  }

  return (
    <main>
      <h1>{hotel.name}</h1>
      <p>
        {hotel.kind === 'hotel' ? '旅館' : '民宿'} · {hotel.city}
        {hotel.town}
      </p>
      <p>{hotel.address}</p>
      <ul>
        {hotel.tel.map((number) => (
          <li key={number}>{number}</li>
        ))}
      </ul>
      <ul>
        {hotel.facilities.map((facility) => (
          <li key={facility}>{facility}</li>
        ))}
      </ul>
      {hotel.promoRaw.trim() !== '' ? <pre>{hotel.promoRaw}</pre> : null}
    </main>
  )
}
```

- [ ] **Step 11: 加入 build 與量測 script**

`package.json` 的 `scripts` 加入：

```json
"dev": "next dev",
"build": "next build",
"measure:build": "bun run scripts/measure-build-output.ts"
```

建立 `scripts/measure-build-output.ts`：

```ts
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { readMeta } from '../lib/data/build-time'

/** out/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

function directorySize(dir: string): { bytes: number; files: number } {
  let bytes = 0
  let files = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = directorySize(full)
      bytes += nested.bytes
      files += nested.files
    } else {
      bytes += statSync(full).size
      files += 1
    }
  }

  return { bytes, files }
}

function countHtml(dir: string): number {
  let count = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      count += countHtml(join(dir, entry.name))
    } else if (entry.name.endsWith('.html')) {
      count += 1
    }
  }

  return count
}

const out = join(process.cwd(), 'out')
const { bytes, files } = directorySize(out)
const html = countHtml(out)
const meta = readMeta()
const expectedHotelPages = meta.totalHotels

console.log(`out/ 總大小：${(bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`out/ 檔案數：${files}`)
console.log(`HTML 頁數：${html}`)
console.log(`meta.totalHotels：${expectedHotelPages}`)

if (html < expectedHotelPages) {
  console.error(
    `HTML 頁數 ${html} 少於旅宿數 ${expectedHotelPages}，有頁面沒產生出來，不是大小問題`,
  )
  process.exit(1)
}

if (bytes > ESCALATION_BYTES) {
  console.error(
    `out/ 超過 ${ESCALATION_BYTES / 1024 / 1024} MB。停下來找人決定，` +
      `因為退路是把詳細頁改成瀏覽器端渲染，那是架構改動。`,
  )
  process.exit(1)
}

console.log('可行性通過')
```

- [ ] **Step 12: 執行 build 並量測**

```bash
time bun run build
bun run measure:build
```

Expected: build 成功；`HTML 頁數` 至少等於 `meta.totalHotels`（4,105）加上
`/` 與 `/404`；`可行性通過`。

**把 build 花的時間與 `out/` 的實際大小記下來**，Step 14 的 commit message 與
spec §15.1 都要寫進去。

- [ ] **Step 13: 確認 `next build` 沒有破壞 tsconfig**

```bash
diff /tmp/tw-acc-backup/tsconfig.json tsconfig.json
bun run typecheck
bun test
```

Expected: diff 只顯示 Step 5 有意做的改動，以及 Next.js 自己加的無害設定。
**若 `strict` 或 `noUncheckedIndexedAccess` 被拿掉，加回去再跑一次。**
`bun run typecheck` exit 0，`bun test` 維持 193 pass。

- [ ] **Step 14: Commit**

```bash
git add -A
git commit -m "$(cat <<'MSG'
feat: Next.js 靜態輸出骨架，並實測 4,105 頁的輸出規模

output: 'export' 沒有動態路由的逃生門，所以先量再疊功能。若 4,105 個靜態頁
塞不進部署上限，退路是把詳細頁改成瀏覽器端從縣市檔渲染，那會改變路由、SEO
策略與資料載入方式，不是微調。

量測用的詳細頁刻意帶了名稱、地址、電話、設施與優惠原文，內容量接近真實。
空殼頁量出來的數字會低估規模，那比不量還糟。

lib/data/build-time.ts 的模組層快取是必要的而非最佳化：generateStaticParams
加上 4,105 個頁面元件會呼叫它數千次，沒有快取就會把 21 個縣市檔重讀數千遍。

沒有使用 create-next-app。它會覆寫 .gitignore、tsconfig.json 與 README.md，
而本專案先前已經被 bun init 用同樣的方式弄掉過 .env 的 gitignore 保護。所有
檔案手動建立，並在 build 前後 diff tsconfig.json 確認 strict 與
noUncheckedIndexedAccess 沒有被工具拿掉。
MSG
)"
```

---

## Task 2: 優惠標籤的漏抓修正與分類擴充

**Files:**
- Modify: `lib/types.ts`（`PromoTag` 7 → 11）
- Modify: `lib/promo/tags.ts`
- Modify: `lib/promo/tags.test.ts`

**Interfaces:**
- Consumes: 無
- Produces: `parsePromoTags(text: string): PromoTag[]`（既有，行為擴充）、
  新增 `hasRealPromo(promoRaw: string): boolean`。Task 3 會用 `hasRealPromo` 取代
  `promoRaw.trim() !== ''` 來算 `hasPromo`。

### 為什麼要做這個任務，以及它的天花板在哪

實測 1,214 家有優惠原文，其中 786 家（64.7%）一個標籤都沒抽到。但**新增 4 個
分類只能救回 185 家（占 786 的 23.5%），不是把 64.7% 補起來。**

剩下的約 600 家抽不出標籤，是因為原文是業者自由書寫的行銷文案，形態沒有共通
結構。這是規則式解析的天花板，不是規則寫得不夠多。

因此本任務做三件事，第三件比前兩件更值得做：

1. **修三個已上線的漏抓 bug**（下方 Step 1 有實測數字）。
2. 新增 4 個分類，救回 185 家。
3. **偵測 42 家「其實沒有加碼優惠」的原文**，讓 `hasPromo` 停止高報。

UI 計畫會補上「優惠原文全文搜尋」，那才是處理無法分類的散文的正解。

- [ ] **Step 1: 先寫會失敗的測試，釘住三個漏抓 bug**

這三個字串都是從實際產出的 `data/city/*.json` 抄來的真實原文片段。
現行 regex 對它們全部漏抓。

在 `lib/promo/tags.test.ts` 的 `describe('parsePromoTags')` 內加入：

```ts
  it('should tag phone-only booking when stated as 限電話', () => {
    const result = parsePromoTags('📌 訂房方式：\n• 限電話或傳訊訂房，不可使用訂房網站')

    expect(result).toContain('電話訂房限定')
  })

  it('should tag OTA exclusion when the negation precedes the platform word', () => {
    const result = parsePromoTags('📌 訂房方式：\n• 限電話或傳訊訂房，不可使用訂房網站')

    expect(result).toContain('OTA不適用')
  })

  it('should tag late checkout when written as 延遲退房', () => {
    const result = parsePromoTags('加碼禮遇｜悠享慢晨，13:00延遲退房')

    expect(result).toContain('免費延退')
  })
```

- [ ] **Step 2: 跑測試確認三個都失敗**

Run: `bun test lib/promo/tags.test.ts`
Expected: 3 fail。失敗訊息會是陣列不含期望的標籤。

- [ ] **Step 3: 為 4 個新分類寫會失敗的測試**

同樣使用真實原文。這些字串都是從 786 家零標籤的資料裡抄出來的。

```ts
  it('should tag a complimentary meal', () => {
    const result = parsePromoTags('依房型人數提供自助式早餐。大廳全天候提供免費現磨咖啡與精緻小點心。')

    expect(result).toContain('贈餐')
  })

  it('should tag member points', () => {
    const result = parsePromoTags('平日入住1晚贈200點會員點數，平日入住2晚以上贈1000點會員點數')

    expect(result).toContain('會員點數')
  })

  it('should tag a gift', () => {
    const result = parsePromoTags('入住送精美神秘好禮，這趟台南行太划算')

    expect(result).toContain('贈禮')
  })

  it('should tag an experience activity', () => {
    const result = parsePromoTags('園區導覽+傳統射箭體驗+踩高蹺體驗')

    expect(result).toContain('體驗活動')
  })
```

- [ ] **Step 4: 為 `hasRealPromo` 寫會失敗的測試**

在 `lib/promo/tags.test.ts` 新增一個 describe。這四種形態都是實際出現在資料裡的：
業者寫「無」、業者只說照活動辦理、業者根本沒填而留下表單的樣板提示字、以及
真的有內容。

```ts
describe('hasRealPromo', () => {
  it('should reject an empty string', () => {
    expect(hasRealPromo('')).toBe(false)
  })

  it('should reject whitespace only', () => {
    expect(hasRealPromo('   \n  ')).toBe(false)
  })

  it('should reject an explicit none', () => {
    expect(hasRealPromo('無')).toBe(false)
  })

  it('should reject text that only restates the programme', () => {
    expect(hasRealPromo('僅依照115國旅平日住宿獎助+生日券辦理')).toBe(false)
  })

  it('should reject an unfilled form placeholder', () => {
    expect(hasRealPromo('請輸入 115年國旅平日住宿獎助＋生日券 業者自提優惠方案')).toBe(false)
  })

  it('should accept text that states an actual offer', () => {
    expect(hasRealPromo('官網訂房 連續入住2晚以上 總價再九五折優惠')).toBe(true)
  })

  it('should accept a short but real offer', () => {
    expect(hasRealPromo('直接預訂贈送免費停車。')).toBe(true)
  })
})
```

檔案頂端的 import 改成：

```ts
import { hasRealPromo, parsePromoTags } from './tags'
```

- [ ] **Step 5: 跑測試確認新增的全部失敗**

Run: `bun test lib/promo/tags.test.ts`
Expected: 4 個新分類的測試 fail（標籤不存在），`hasRealPromo` 的 7 個測試因為
函式尚未匯出而整個 describe 報錯。

- [ ] **Step 6: 擴充 `PromoTag`**

`lib/types.ts` 的 `PromoTag` 改成：

```ts
export type PromoTag =
  | '官網訂房限定'
  | '電話訂房限定'
  | 'LINE訂房'
  | 'OTA不適用'
  | '第二晚加碼'
  | '免費延退'
  | '業者加碼補助'
  | '贈餐'
  | '會員點數'
  | '贈禮'
  | '體驗活動'
```

**卡片上「有加碼優惠」那個 chip 不是第 12 個 `PromoTag`。** 它由 UI 從
`hasPromo && promoTags.length === 0` 推導。`PromoTag` 描述「解析器抽出了什麼優惠
內容」，加入一個語意為「什麼都沒抽到」的成員，會讓這個型別同時描述內容與解析
失敗，之後每個消費端都得特別處理它。

- [ ] **Step 7: 修三個 regex 並加入 4 個新分類**

`lib/promo/tags.ts` 的 `TAG_PATTERNS` 改成：

```ts
const TAG_PATTERNS: ReadonlyArray<{ tag: PromoTag; pattern: RegExp }> = [
  { tag: '官網訂房限定', pattern: /官網|官方網站/ },
  {
    tag: '電話訂房限定',
    pattern: /電話訂房|訂房專線|來電訂房|電話預訂|限電話|電話或[^，。]{0,6}訂房/,
  },
  { tag: 'LINE訂房', pattern: /LINE|Line\s*訂房|@[a-zA-Z0-9_-]{4,}/ },
  {
    tag: 'OTA不適用',
    // 「不可使用訂房網站」的否定詞在平台詞之前，原本只處理平台詞在前的寫法
    pattern:
      /Agoda|Booking|Expedia|OTA|訂房平台不(適用|參加)|不適用平台訂房|訂房網站.{0,6}不|不(可|得|適用)[^，。]{0,8}訂房(網站|平台)/i,
  },
  { tag: '第二晚加碼', pattern: /第二晚|第2晚|續住/ },
  { tag: '免費延退', pattern: /延後退房|延退|延遲退房|晚退|退房時間?延/ },
  { tag: '業者加碼補助', pattern: /加碼補助|加碼折扣|加碼優惠金/ },
  { tag: '贈餐', pattern: /早餐|下午茶|晚餐|宵夜|餐券|一泊二食|自助餐|贈餐/ },
  { tag: '會員點數', pattern: /會員點數|紅利|回饋金|購物金/ },
  { tag: '贈禮', pattern: /好禮|贈品|小禮|禮物|伴手禮|紀念品/ },
  { tag: '體驗活動', pattern: /體驗|導覽|DIY|手作|遊程|生態/ },
]
```

- [ ] **Step 8: 實作 `hasRealPromo`**

加到 `lib/promo/tags.ts`：

```ts
/**
 * 業者只寫了「無」、只重述活動名稱、或根本沒填而留下表單樣板提示字時，
 * 視為沒有加碼優惠。實測 42 家屬於這三種形態。
 *
 * 不以字數長短判斷。實測「直接預訂贈送免費停車。」只有 11 個字但是真的優惠，
 * 而 30 字以內的原文有 472 家，用長度當門檻會誤殺大量真實優惠。
 */
const NO_OFFER_PATTERNS: readonly RegExp[] = [
  /^(無|沒有|N\/?A|none|-+|—+)$/i,
  /^[^。\n]{0,40}(僅|只)(依照|依|按)[^。\n]{0,40}(辦理|實施)[^。\n]{0,30}$/,
  /請輸入|請填寫/,
]

export function hasRealPromo(promoRaw: string): boolean {
  const collapsed = promoRaw.replace(/\s+/gu, '')

  if (collapsed === '') {
    return false
  }

  return !NO_OFFER_PATTERNS.some((pattern) => pattern.test(collapsed))
}
```

- [ ] **Step 9: 跑測試確認全部通過**

Run: `bun test lib/promo/tags.test.ts`
Expected: PASS，包含既有的測試。

- [ ] **Step 10: 對真實資料驗證修正的效果**

這一步不是測試，是對實際資料確認改動有沒有達到預期幅度。數字對不上就是規則寫錯了。

```bash
bun -e '
import { hasRealPromo, parsePromoTags } from "./lib/promo/tags";
const rows = [];
for (const f of new Bun.Glob("*.json").scanSync("data/city")) {
  for (const h of JSON.parse(await Bun.file("data/city/" + f).text())) {
    if (h.promoRaw.trim()) rows.push(h);
  }
}
const before = rows.filter((h) => h.promoTags.length === 0).length;
const after = rows.filter((h) => parsePromoTags(h.promoRaw).length === 0).length;
console.log("原文非空:", rows.length);
console.log("零標籤:", before, "→", after, "（救回", before - after, "家）");
console.log("hasPromo 高報修正:", rows.length, "→", rows.filter((h) => hasRealPromo(h.promoRaw)).length);
'
```

Expected: 零標籤從 786 降到 600，救回 186 家；`hasPromo` 從 1,214 降到 1,173。

實測拆解：新分類獨自救回 177 家、regex 修正獨自救回 6 家、兩者都命中 3 家。

**不要把「標籤數增量」與「零標籤家數減量」相加。** 這兩個是不同的計數基準：
regex 修正在全部 1,214 筆上新增了 33 個標籤，但其中絕大多數落在本來就已經有標籤
的旅宿身上，對零標籤家數沒有貢獻，實際只有 9 家原本是零標籤。

**若救回數少於 150 家，停下來回報，不要調鬆 regex 去湊數字。** 調鬆會製造誤判，
而誤判比漏抓更難發現。

- [ ] **Step 11: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0；測試數從 193 增加到 207 左右，0 fail。

- [ ] **Step 12: Commit**

```bash
git add lib/types.ts lib/promo/tags.ts lib/promo/tags.test.ts
git commit -m "$(cat <<'MSG'
fix: 修三個優惠標籤漏抓，新增四個分類，並讓 hasPromo 停止高報

三個漏抓是已上線的 bug，用實際產出的資料才發現：

1. 免費延退 的 regex 是 /延後退房|延退/，漏掉「延遲退房」這個更常見的寫法，
   修好後從 17 家增加到 33 家。
2. 電話訂房限定 漏掉「限電話或傳訊訂房」，+10 家。
3. OTA不適用 只處理平台詞在否定詞之前的寫法，漏掉「不可使用訂房網站」，+7 家。

新增四個分類（贈餐、會員點數、贈禮、體驗活動）救回 185 家。這個數字要說清楚：
零標籤的 786 家裡只救回 23.5%，剩下約 600 家抽不出標籤是因為原文是業者自由
書寫的行銷文案，沒有共通結構。那是規則式解析的天花板，不是規則寫得不夠多。
處理無法分類的散文要靠原文全文搜尋，在 UI 計畫裡。

hasRealPromo 讓 hasPromo 從 1,214 降為 1,172。有 42 家的原文其實沒有加碼優惠：
業者寫「無」、只重述活動名稱、或根本沒填而留下表單的「請輸入…」樣板提示字。
判斷刻意不用字數長短，因為實測「直接預訂贈送免費停車。」只有 11 個字卻是真的
優惠，而 30 字以內的原文有 472 家，用長度當門檻會誤殺大量真實優惠。

卡片上「有加碼優惠」的 chip 不加進 PromoTag，改由 UI 從 hasPromo 與
promoTags.length 推導。PromoTag 描述解析器抽出了什麼內容，加入一個語意為
「什麼都沒抽到」的成員會讓型別同時描述內容與解析失敗。
MSG
)"
```

---

## Task 3: `IndexEntry` 新增篩選需要的三個欄位

**Files:**
- Modify: `lib/types.ts`（`IndexEntry` 13 → 16 欄位）
- Modify: `scripts/output/build.ts`
- Modify: `scripts/output/build.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `hasRealPromo`
- Produces: `IndexEntry` 多出 `fac: string[]`、`promoTags: PromoTag[]`、`hasImage: boolean`；
  新增匯出 `FILTERABLE_FACILITIES: readonly string[]`。UI 計畫的篩選任務會消費這兩者。

- [ ] **Step 1: 寫會失敗的測試**

在 `scripts/output/build.test.ts` 的 index 相關 describe 內加入。
`buildHotel` 是該檔案既有的 fixture helper，沿用它。

```ts
  it('should carry only the filterable facilities into the index', () => {
    const hotels = [
      buildHotel({
        facilities: ['無線網路', '溫泉設施', '寵物友善旅宿', 'AED'],
      }),
    ]

    const index = buildIndex(hotels)

    // 順序跟隨 FILTERABLE_FACILITIES 的宣告順序，不是輸入 facilities 的順序，
    // 因為實作是 FILTERABLE_FACILITIES.filter(...)
    expect(index[0]!.fac).toEqual(['寵物友善旅宿', '溫泉設施'])
  })

  it('should carry promo tags into the index', () => {
    const hotels = [buildHotel({ promoTags: ['贈餐', '會員點數'] })]

    const index = buildIndex(hotels)

    expect(index[0]!.promoTags).toEqual(['贈餐', '會員點數'])
  })

  it('should report whether a hotel has any image', () => {
    const hotels = [
      buildHotel({ id: 'with', images: ['https://example.test/a.jpg'] }),
      buildHotel({ id: 'without', images: [] }),
    ]

    const index = buildIndex(hotels)

    expect(index[0]!.hasImage).toBe(true)
    expect(index[1]!.hasImage).toBe(false)
  })

  it('should not report a promo when the text only restates the programme', () => {
    const hotels = [buildHotel({ promoRaw: '僅依照115國旅平日住宿獎助+生日券辦理' })]

    const index = buildIndex(hotels)

    expect(index[0]!.hasPromo).toBe(false)
  })
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test scripts/output/build.test.ts`
Expected: 4 fail。前三個是欄位不存在，第四個是 `hasPromo` 目前只看 `trim()`。

- [ ] **Step 3: 擴充 `IndexEntry`**

`lib/types.ts` 的 `IndexEntry` 加入三個欄位：

```ts
  /**
   * 可篩選的設施子集，不是完整的 44 種。完整清單只有詳細頁需要，
   * 而詳細頁會載入縣市檔。
   *
   * 停車位刻意不放這裡，用 hasParking。實測 999 家只在 facilities 寫「停車場」、
   * 另有 548 家只有 parkingSpaces > 0，兩邊不重疊，只讀設施字串會漏掉 548 家。
   */
  fac: string[]
  /** 加碼優惠標籤，與 HotelDetail.promoTags 相同 */
  promoTags: PromoTag[]
  /** 是否有照片。實測只有 1,251 家（30.5%）有，供「只看有照片」篩選。 */
  hasImage: boolean
```

- [ ] **Step 4: 實作**

`scripts/output/build.ts` 頂端加入常數。**注意是「溫泉設施」不是「溫泉」**，
44 種設施字彙裡沒有「溫泉」這個值，寫錯會篩到 0 家。

```ts
/**
 * 開放給前端篩選的設施。從 44 種字彙裡挑出有足夠家數、且使用者會據此決定
 * 住哪裡的項目。括號內是實測家數。
 *
 * 停車不在此列，用 IndexEntry.hasParking，理由見該欄位的註解。
 */
export const FILTERABLE_FACILITIES: readonly string[] = [
  '自行車友善旅宿', // 2,105
  '餐廳', // 1,041
  '無障礙客房', // 656
  '接送服務', // 566
  '寵物友善旅宿', // 324
  '兒童遊樂設施', // 274
  '健身房', // 259
  '游泳池', // 148
  '溫泉設施', // 116
]
```

`toIndexEntry` 加入三個欄位並改掉 `hasPromo`：

```ts
    hasPromo: hasRealPromo(hotel.promoRaw),
    isOffshore: hotel.isOffshore,
    hasParking: hasParking(hotel),
    fac: FILTERABLE_FACILITIES.filter((facility) => hotel.facilities.includes(facility)),
    promoTags: [...hotel.promoTags],
    hasImage: hotel.images.length > 0,
```

檔案頂端加入 import：

```ts
import { hasRealPromo } from '../../lib/promo/tags'
```

- [ ] **Step 5: 跑測試確認通過**

Run: `bun test scripts/output/build.test.ts`
Expected: PASS。

- [ ] **Step 6: 確認 index 大小沒有失控**

架構的可行性建立在「加欄位後 138KB gzip」這個量測上。這一步確認實作沒有偏離它。

```bash
bun -e '
import { buildIndex } from "./scripts/output/build";
const hotels = [];
for (const f of new Bun.Glob("*.json").scanSync("data/city")) {
  hotels.push(...JSON.parse(await Bun.file("data/city/" + f).text()));
}
const json = JSON.stringify(buildIndex(hotels));
const gz = Bun.gzipSync(new TextEncoder().encode(json));
console.log("index gzip:", gz.length, "bytes =", (gz.length / 1024).toFixed(0) + "KB");
'
```

Expected: 140KB 上下。**超過 200KB 就停下來回報**，那代表 `fac` 帶了太多東西，
架構的前提要重新檢查。

註：本步驟讀的是 Task 5 之前的舊資料，`promoTags` 還是舊的 7 種分類，所以量出來
會略小於重跑後的真實值。這一步的目的是抓數量級異常，不是取得最終數字。

- [ ] **Step 7: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 8: Commit**

```bash
git add lib/types.ts scripts/output/build.ts scripts/output/build.test.ts
git commit -m "$(cat <<'MSG'
feat: index 加入篩選需要的設施、優惠標籤與有無照片

架構選擇「全台一次載完」的依據是實測：加上這三個欄位後 index.json 只從 128KB
漲到 138KB gzip。字串重複度高，gzip 吃得很好。這 10KB 換到的是地圖顯示全台、
篩選跨縣市、不需要先選縣市，也就是官網做不到的事。

fac 只帶篩選會用到的 9 種設施，不帶完整的 44 種。完整清單只有詳細頁需要，
而詳細頁本來就會載入縣市檔。

停車刻意不放進 fac，繼續用 hasParking。實測 999 家只在 facilities 寫「停車場」、
另有 548 家只有 ParkingSpaces > 0，兩邊完全不重疊。只讀設施字串會得到 1,685 家
而漏掉 548 家，讀 hasParking 的聯集才是正確的 2,233 家。

設施名稱用 open data 的原始字串。特別是「溫泉設施」不是「溫泉」，44 種字彙裡
沒有「溫泉」這個值，寫錯會篩到 0 家。

hasPromo 改用 hasRealPromo，不再只看 trim()，讓 42 家其實沒有加碼優惠的旅宿
不再被算進去。
MSG
)"
```

---

## Task 4: `cityCounts` 納入零家縣市

**Files:**
- Modify: `scripts/output/build.ts`（`buildMeta` 簽章）
- Modify: `scripts/output/build.test.ts`
- Modify: `scripts/pipeline.ts:158`

**Interfaces:**
- Consumes: `scripts/scrape/districts.ts` 的 `CITIES`（由 `pipeline.ts` 傳入，
  `build.ts` 不直接 import）
- Produces: `buildMeta(hotels, allCities, openDataUpdateTime, scrapedAt, pipelineCommit, toleratedCoverageGaps?)`。
  `meta.cityCounts` 會有 22 個 key，雲林縣為 0。

### 為什麼要改這個

UI 的 `/city/[city]` 用 `generateStaticParams` 從 `meta.cityCounts` 的 key 取得
縣市清單。雲林縣參與家數是 0，目前不在 `cityCounts` 裡，所以它不會有頁面。

替代做法是在前端硬寫一份 22 縣市常數，但那會與 `districts.ts::CITIES` 形成第二個
真實來源，兩份清單遲早不一致。

### ⚠️ 這是簽章變更，必須做完整的呼叫端稽核

- [ ] **Step 1: 列出所有呼叫端**

```bash
grep -rn "buildMeta" --include=*.ts . | grep -v node_modules
```

Expected: 三處。`scripts/output/build.ts`（定義）、`scripts/pipeline.ts:158`、
`scripts/output/build.test.ts`（多筆）。把每一處記成清單，逐一改完再 commit。

- [ ] **Step 2: 寫會失敗的測試**

```ts
  it('should include a city with zero participating hotels', () => {
    const hotels = [buildHotel({ city: '基隆市' })]

    const meta = buildMeta(hotels, ['基隆市', '雲林縣'], '2026-08-22T02:30:39+08:00', 'now', 'abc123')

    expect(meta.cityCounts['雲林縣']).toBe(0)
    expect(meta.cityCounts['基隆市']).toBe(1)
  })

  it('should not invent counts for cities outside the queried list', () => {
    const hotels = [buildHotel({ city: '基隆市' })]

    const meta = buildMeta(hotels, ['基隆市'], '2026-08-22T02:30:39+08:00', 'now', 'abc123')

    expect(Object.keys(meta.cityCounts)).toEqual(['基隆市'])
  })
```

- [ ] **Step 3: 跑測試確認失敗**

Run: `bun test scripts/output/build.test.ts`
Expected: FAIL，型別錯誤（`buildMeta` 目前第二個參數是 `openDataUpdateTime`）。

- [ ] **Step 4: 改 `buildMeta` 簽章與實作**

```ts
export function buildMeta(
  hotels: readonly HotelDetail[],
  allCities: readonly string[],
  openDataUpdateTime: string,
  scrapedAt: string,
  pipelineCommit: string,
  toleratedCoverageGaps: readonly ToleratedCoverageGap[] = [],
): Meta {
  // 先把每個查詢過的縣市初始化為 0，零參與的縣市才會出現在 cityCounts 裡，
  // 前端才能為它產生「此縣市目前無參與旅宿」的頁面。
  const cityCounts: Record<string, number> = {}

  for (const city of allCities) {
    cityCounts[city] = 0
  }

  const townCounts: Record<string, number> = {}
  // 其餘維持原樣
```

`allCities` 由呼叫端傳入而不在 `build.ts` 裡 import `CITIES`，是為了讓
`buildMeta` 保持無外部依賴、可用任意縣市清單測試。

- [ ] **Step 5: 更新 `pipeline.ts` 的呼叫端**

`scripts/pipeline.ts:158` 改成：

```ts
  const meta = buildMeta(
    hotels,
    CITIES,
    openData.updateTime,
    scrapedAt,
    pipelineCommit,
    toleratedCoverageGaps,
  )
```

確認 `CITIES` 已 import。若沒有，從 `./scrape/districts` 匯入。

- [ ] **Step 6: 更新測試檔裡其他既有的 `buildMeta` 呼叫**

Step 1 清單裡 `build.test.ts` 的每一處都要補上第二個參數。
可以傳該測試實際用到的縣市陣列。

- [ ] **Step 7: 確認健康檢查沒有被誤觸**

縣市層級守門員的判斷式是 `previousCount > 0 && current === 0`，所以 `0 → 0`
不會觸發。加一個測試把這件事釘住，避免日後有人把 `> 0` 拿掉。

在 `scripts/health/checks.test.ts` 的 `describe('checkHealth')` 內加入。
**使用該檔案已有的 helper，不要自建。** 它們的簽章是
`buildHotel(index: number, matched: boolean)`、`buildHotels(total, unmatched)`、
`buildMeta(totalHotels, cityCounts?, townCounts?)`，而 `buildHotel` 把縣市寫死為
宜蘭縣，所以測試的縣市要用宜蘭縣。斷言用該檔慣例的 `result.ok`。

```ts
  it('should not fail when a city had zero hotels before and still has zero', () => {
    const previousMeta = buildMeta(1000, { 宜蘭縣: 1000, 雲林縣: 0 })

    const result = checkHealth(buildHotels(1000, 0), previousMeta)

    expect(result.ok).toBe(true)
  })
```

- [ ] **Step 8: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 9: Commit**

```bash
git add scripts/output/build.ts scripts/output/build.test.ts scripts/pipeline.ts scripts/health/checks.test.ts
git commit -m "$(cat <<'MSG'
feat: cityCounts 納入零家縣市，讓雲林縣能有頁面

前端的 /city/[city] 用 generateStaticParams 從 meta.cityCounts 的 key 取縣市
清單。雲林縣參與家數是 0，原本不在 cityCounts 裡，所以不會有頁面。

替代做法是在前端硬寫一份 22 縣市常數，但那會與 districts.ts 的 CITIES 形成
第二個真實來源，兩份清單遲早不一致。

allCities 由呼叫端傳入而不是在 build.ts 裡 import CITIES，讓 buildMeta 保持
無外部依賴、可用任意縣市清單測試。

這是簽章變更，已做完整呼叫端稽核：build.ts 定義處、pipeline.ts 一處、
build.test.ts 多處。

另外加一個測試釘住縣市守門員的 previousCount > 0 條件。0 到 0 不該觸發告警，
把這件事寫成測試，避免日後有人把那個條件拿掉而讓零家縣市每天都報錯。
MSG
)"
```

---

## Task 5: 重跑 pipeline 並驗證產出

**Files:**
- Modify: `data/index.json`、`data/meta.json`、`data/city/*.json`（由 pipeline 產生）
- Create: `scripts/verify-data.ts`

**Interfaces:**
- Consumes: Task 2 至 4 的全部改動
- Produces: 符合現行型別的 `data/`。Task 6 之後與 UI 計畫都依賴它。

### 為什麼一定要重跑

現在 commit 的 `data/` 由 `4107c58` 產出，早於最終 review 的修正 `e70b14f`。
後果是 `matchLayer` 在全部 4,105 筆都是 undefined，`meta.json` 缺 `townCounts`、
`matchedByLayer`、`pipelineCommit`。加上 Task 2 至 4 又改了三處輸出。

拿這份資料當 fixture，會寫出「讀取型別承諾存在、資料卻沒有的欄位」的程式。

### ⚠️ 這一步會打政府網站

約 1,560 次請求、約 5 分鐘。併發 3、每請求間隔 300ms，這是既有設定，不得放寬。
執行前先告知使用者。

- [ ] **Step 1: 先寫驗證腳本，再跑 pipeline**

順序刻意如此。先有驗證腳本，跑完才能立刻知道產出對不對，而不是靠肉眼看 JSON。

建立 `scripts/verify-data.ts`：

**刻意不把讀進來的 JSON 標註成 `Meta` / `IndexEntry[]` / `HotelDetail[]`。**
這個腳本存在的目的就是驗證「資料是否符合型別的承諾」。把待驗證的資料標註成它
應該符合的型別，等於先假設結論成立，驗證就失去意義（而且會讓「欄位是否存在」
的檢查在型別上變成不可能為真）。所以以寬鬆形狀讀入，再明確窄化。

```ts
/** 待驗證的資料一律以寬鬆形狀讀入，不標註成它應該符合的型別 */
type Loose = Record<string, unknown>

const failures: string[] = []

function check(condition: boolean, message: string): void {
  if (!condition) {
    failures.push(message)
  }
}

function asRecord(value: unknown): Record<string, number> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }

  return value as Record<string, number>
}

const meta = (await Bun.file('data/meta.json').json()) as Loose
const index = (await Bun.file('data/index.json').json()) as Loose[]

const hotels: Loose[] = []
for (const name of new Bun.Glob('*.json').scanSync('data/city')) {
  hotels.push(...((await Bun.file(`data/city/${name}`).json()) as Loose[]))
}

// meta 的欄位完整性。這幾個欄位是最終 review 才加的，舊資料沒有。
check(typeof meta['pipelineCommit'] === 'string', 'meta 缺 pipelineCommit')
check(asRecord(meta['townCounts']) !== null, 'meta 缺 townCounts')
check(meta['matchedByLayer'] !== undefined, 'meta 缺 matchedByLayer')

const cityCounts = asRecord(meta['cityCounts'])
check(cityCounts !== null, 'meta 缺 cityCounts')

if (cityCounts !== null) {
  check(
    Object.keys(cityCounts).length === 22,
    `cityCounts 應有 22 個縣市，實際 ${Object.keys(cityCounts).length}`,
  )
  check(cityCounts['雲林縣'] === 0, '雲林縣 應在 cityCounts 且為 0')
}

// 詳細檔的 matchLayer。舊資料全部是 undefined。
const missingLayer = hotels.filter((hotel) => hotel['matchLayer'] === undefined)
check(missingLayer.length === 0, `${missingLayer.length} 筆缺 matchLayer`)

const matchedWithoutLayer = hotels.filter(
  (hotel) => hotel['matched'] === true && hotel['matchLayer'] === null,
)
check(matchedWithoutLayer.length === 0, `${matchedWithoutLayer.length} 筆 matched 卻沒有 matchLayer`)

// index 的新欄位
const missingFields = index.filter(
  (entry) =>
    entry['fac'] === undefined ||
    entry['promoTags'] === undefined ||
    entry['hasImage'] === undefined,
)
check(missingFields.length === 0, `${missingFields.length} 筆 index 缺新欄位`)

// index 與詳細檔筆數一致
check(index.length === hotels.length, `index ${index.length} 筆與詳細檔 ${hotels.length} 筆不一致`)
check(
  index.length === meta['totalHotels'],
  `index ${index.length} 筆與 meta.totalHotels ${String(meta['totalHotels'])} 不一致`,
)

// 設施名稱寫錯會靜靜篩到 0 家，所以直接斷言它篩得到東西
const hotSpring = index.filter((entry) => {
  const fac = entry['fac']

  return Array.isArray(fac) && fac.includes('溫泉設施')
}).length
check(hotSpring > 0, '沒有任何一家有「溫泉設施」，設施名稱可能寫錯')

// index gzip 大小是架構可行性的前提
const gzip = Bun.gzipSync(new TextEncoder().encode(JSON.stringify(index)))
console.log(`index gzip: ${(gzip.length / 1024).toFixed(0)}KB`)
check(gzip.length < 200 * 1024, `index gzip ${(gzip.length / 1024).toFixed(0)}KB 超過 200KB`)

console.log(`旅宿 ${hotels.length} 家，縣市 ${Object.keys(cityCounts ?? {}).length} 個`)
console.log(`matchedByLayer: ${JSON.stringify(meta['matchedByLayer'])}`)

if (failures.length > 0) {
  console.error('驗證失敗：')
  for (const failure of failures) {
    console.error(`  · ${failure}`)
  }
  process.exit(1)
}

console.log('資料驗證通過')
```

`package.json` 的 `scripts` 加入：

```json
"verify:data": "bun run scripts/verify-data.ts"
```

- [ ] **Step 2: 先對舊資料跑驗證，確認它會失敗**

Run: `bun run verify:data`
Expected: FAIL。應該看到 `meta 缺 pipelineCommit`、`meta 缺 townCounts`、
`4105 筆缺 matchLayer`、`cityCounts 應有 22 個縣市` 等訊息。

這證明驗證腳本真的在檢查東西。如果它對舊資料就通過，那它沒有在做事。

- [ ] **Step 3: 告知使用者，然後重跑 pipeline**

先告知：這一步會對觀光署網站發出約 1,560 次請求，約 5 分鐘。

```bash
time bun run pipeline
```

Expected: 健康檢查全部通過，寫出 `data/index.json`、`data/meta.json`、
`data/city/*.json`。若健康檢查 fail，pipeline 會 exit 1 且不寫檔，這是刻意設計，
不要繞過它。

- [ ] **Step 4: 驗證新產出**

Run: `bun run verify:data`
Expected: `資料驗證通過`，並印出 index gzip 大小與 `matchedByLayer` 分布。

- [ ] **Step 5: 檢查 git diff 的形狀是否合理**

```bash
git diff --stat data/
git diff data/meta.json
```

Expected: `meta.json` 多出 `townCounts`、`matchedByLayer`、`pipelineCommit`，
`cityCounts` 從 21 個 key 變 22 個且含 `"雲林縣":0`。
`totalHotels` 應該接近 4,105，**大幅偏離就停下來回報**，那代表爬取有問題而不是
資料真的變了。

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 7: Commit**

```bash
git add data/ scripts/verify-data.ts package.json
git commit -m "$(cat <<'MSG'
chore: 重跑 pipeline，讓 data 與型別一致，並加入資料驗證腳本

原本 commit 的 data 由 4107c58 產出，早於最終 review 的修正 e70b14f，
所以 matchLayer 在全部 4,105 筆都是 undefined，meta.json 也缺 townCounts、
matchedByLayer 與 pipelineCommit。拿它當 fixture 會寫出讀取型別承諾存在、
資料卻沒有的欄位的程式。

verify-data.ts 刻意在重跑之前先寫好，並先對舊資料跑一次確認它會失敗。
一個對舊資料就通過的驗證腳本沒有在做事。

驗證項目包含一個容易靜默失敗的情況：設施名稱是「溫泉設施」而不是「溫泉」，
寫錯不會報錯，只會讓篩選永遠是 0 家。所以直接斷言它篩得到東西。
MSG
)"
```

---

## Task 6: `lib/subsidy/eligible-nights.ts`

**Files:**
- Create: `lib/subsidy/eligible-nights.ts`
- Create: `lib/subsidy/eligible-nights.test.ts`

**Interfaces:**
- Consumes: 無
- Produces:
  ```ts
  export type Programme = 'weekday' | 'birthday'
  export function isEligibleNight(date: Date, programme: Programme): boolean
  export type WeekdayNights = {
    qualifyingNights: number
    payableNights: 0 | 1 | 2
    ineligibleNights: number
    unusedQualifyingNights: number
  }
  export function countWeekdayNights(checkIn: Date, checkOut: Date): WeekdayNights
  export function hasBirthdayEligibleNight(checkIn: Date, checkOut: Date): boolean
  ```
  UI 計畫的試算器任務會消費全部三個。

### 這是本計畫風險最高的模組

`calcSubsidy` 只收 `nights: 1 | 2`，不收日期，所以它無法自行驗證平日與連續入住。
呼叫端傳入週五加週六會得到 2,000，實際是 0。

而且**兩個獎助的活動期間不同**：平日住宿 115/9/1 至 11/30，生日券 115/9/10 至
12/31。所以 12/2（週三）對生日券有效、對平日住宿無效。若資格判斷不分辨獎助，
就會對 12 月的平日算出 `min(房價, 800)`，而那時平日住宿已經結束。

錯了就是金額錯，代價是使用者實際損失 2,000 元。所以測試先寫、寫滿邊界。

### 2026 年的星期，已實測

寫測試會用到，不要憑印象：

| 日期 | 星期 | 意義 |
| --- | --- | --- |
| 9/1 | 二 | 平日住宿首日 |
| 9/9 | 三 | 平日住宿有效、生日券還沒開始 |
| 9/10 | 四 | 生日券首日 |
| 9/25 | 五 | 中秋連假首日 |
| 9/27 | **日** | 在連假內，但星期本身合格。最能區分對錯的日期 |
| 9/28 | **一** | 在連假內，但星期本身合格 |
| 10/11 | **日** | 在國慶連假內，星期本身合格 |
| 10/25 | **日** | 在光復節連假內，星期本身合格 |
| 10/26 | **一** | 在光復節連假內，星期本身合格 |
| 11/30 | 一 | 平日住宿末日 |
| 12/2 | 三 | 生日券有效、平日住宿已結束 |
| 12/27 | **日** | 在行憲紀念連假內，星期本身合格 |
| 12/31 | 四 | 生日券末日 |

- [ ] **Step 1: 寫會失敗的測試**

建立 `lib/subsidy/eligible-nights.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import {
  countWeekdayNights,
  hasBirthdayEligibleNight,
  isEligibleNight,
} from './eligible-nights'

/** 以本地日曆日建立 Date，避免 UTC 位移讓星期判斷偏一天 */
function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('isEligibleNight', () => {
  it('should accept a Wednesday inside the weekday programme', () => {
    expect(isEligibleNight(day(2026, 9, 9), 'weekday')).toBe(true)
  })

  it('should reject a Friday', () => {
    expect(isEligibleNight(day(2026, 9, 4), 'weekday')).toBe(false)
  })

  it('should reject a Saturday', () => {
    expect(isEligibleNight(day(2026, 9, 5), 'weekday')).toBe(false)
  })

  it('should accept a Sunday', () => {
    expect(isEligibleNight(day(2026, 9, 6), 'weekday')).toBe(true)
  })

  it('should reject the Sunday inside the Mid-Autumn long weekend', () => {
    expect(isEligibleNight(day(2026, 9, 27), 'weekday')).toBe(false)
  })

  it('should reject the Monday inside the Mid-Autumn long weekend', () => {
    expect(isEligibleNight(day(2026, 9, 28), 'weekday')).toBe(false)
  })

  it('should reject the Sunday inside the National Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 11), 'weekday')).toBe(false)
  })

  it('should reject the Sunday inside the Retrocession Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 25), 'weekday')).toBe(false)
  })

  it('should reject the Monday inside the Retrocession Day long weekend', () => {
    expect(isEligibleNight(day(2026, 10, 26), 'weekday')).toBe(false)
  })

  it('should accept the last night of the weekday programme', () => {
    expect(isEligibleNight(day(2026, 11, 30), 'weekday')).toBe(true)
  })

  it('should reject a weekday after the weekday programme has ended', () => {
    expect(isEligibleNight(day(2026, 12, 2), 'weekday')).toBe(false)
  })

  it('should reject a weekday before the weekday programme starts', () => {
    expect(isEligibleNight(day(2026, 8, 31), 'weekday')).toBe(false)
  })

  it('should accept for the birthday programme a weekday the weekday programme has ended before', () => {
    expect(isEligibleNight(day(2026, 12, 2), 'birthday')).toBe(true)
  })

  it('should reject for the birthday programme a day before its later start date', () => {
    expect(isEligibleNight(day(2026, 9, 9), 'birthday')).toBe(false)
  })

  it('should accept the first night of the birthday programme', () => {
    expect(isEligibleNight(day(2026, 9, 10), 'birthday')).toBe(true)
  })

  it('should accept the last night of the birthday programme', () => {
    expect(isEligibleNight(day(2026, 12, 31), 'birthday')).toBe(true)
  })

  it('should reject the Sunday inside the Constitution Day long weekend for the birthday programme', () => {
    expect(isEligibleNight(day(2026, 12, 27), 'birthday')).toBe(false)
  })
})

describe('countWeekdayNights', () => {
  it('should pay only two of four qualifying nights', () => {
    // 9/6 週日入住、9/10 週四退房：住 9/6、9/7、9/8、9/9 四晚，全部合格
    const result = countWeekdayNights(day(2026, 9, 6), day(2026, 9, 10))

    expect(result.qualifyingNights).toBe(4)
    expect(result.payableNights).toBe(2)
    expect(result.ineligibleNights).toBe(0)
    expect(result.unusedQualifyingNights).toBe(2)
  })

  it('should pay one night when qualifying nights are split by a weekend', () => {
    // 9/3 週四入住、9/7 週一退房：住 9/3 合格、9/4 週五與 9/5 週六不合格、9/6 週日合格
    // 合格 2 晚但最長連續段是 1，所以只給付 1 晚
    const result = countWeekdayNights(day(2026, 9, 3), day(2026, 9, 7))

    expect(result.qualifyingNights).toBe(2)
    expect(result.payableNights).toBe(1)
    expect(result.ineligibleNights).toBe(2)
    expect(result.unusedQualifyingNights).toBe(1)
  })

  it('should pay nothing for a weekend-only stay', () => {
    // 9/4 週五入住、9/6 週日退房：住 9/4 週五、9/5 週六，兩晚都不合格
    const result = countWeekdayNights(day(2026, 9, 4), day(2026, 9, 6))

    expect(result.qualifyingNights).toBe(0)
    expect(result.payableNights).toBe(0)
    expect(result.ineligibleNights).toBe(2)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should treat a long weekend as breaking consecutiveness', () => {
    // 9/24 週四入住、9/29 週二退房，住 5 晚：9/24 週四合格，
    // 9/25 至 9/28 四晚全在中秋連假內。退房日 9/29 不算一晚。
    const result = countWeekdayNights(day(2026, 9, 24), day(2026, 9, 29))

    expect(result.qualifyingNights).toBe(1)
    expect(result.payableNights).toBe(1)
    expect(result.ineligibleNights).toBe(4)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should count a single qualifying night', () => {
    const result = countWeekdayNights(day(2026, 9, 9), day(2026, 9, 10))

    expect(result.qualifyingNights).toBe(1)
    expect(result.payableNights).toBe(1)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should return all zeros when checkout is not after checkin', () => {
    const result = countWeekdayNights(day(2026, 9, 9), day(2026, 9, 9))

    expect(result.qualifyingNights).toBe(0)
    expect(result.payableNights).toBe(0)
    expect(result.ineligibleNights).toBe(0)
    expect(result.unusedQualifyingNights).toBe(0)
  })

  it('should return all zeros when checkout precedes checkin', () => {
    const result = countWeekdayNights(day(2026, 9, 10), day(2026, 9, 9))

    expect(result.payableNights).toBe(0)
  })

  it('should exclude nights outside the programme window', () => {
    // 11/29 週日入住、12/2 週三退房：11/29、11/30 在期間內且合格，
    // 12/1 週二在期間外
    const result = countWeekdayNights(day(2026, 11, 29), day(2026, 12, 2))

    expect(result.qualifyingNights).toBe(2)
    expect(result.payableNights).toBe(2)
    expect(result.ineligibleNights).toBe(1)
  })
})

describe('hasBirthdayEligibleNight', () => {
  it('should accept a December weekday the weekday programme no longer covers', () => {
    expect(hasBirthdayEligibleNight(day(2026, 12, 2), day(2026, 12, 3))).toBe(true)
  })

  it('should reject a weekend-only stay', () => {
    expect(hasBirthdayEligibleNight(day(2026, 12, 4), day(2026, 12, 6))).toBe(false)
  })

  it('should reject a stay entirely before the birthday programme starts', () => {
    expect(hasBirthdayEligibleNight(day(2026, 9, 7), day(2026, 9, 10))).toBe(false)
  })

  it('should reject a stay entirely after the birthday programme ends', () => {
    expect(hasBirthdayEligibleNight(day(2027, 1, 4), day(2027, 1, 6))).toBe(false)
  })

  it('should accept when only one night in a longer stay qualifies', () => {
    // 12/25 五、12/26 六、12/27 日都在連假內，12/28 週一合格
    expect(hasBirthdayEligibleNight(day(2026, 12, 25), day(2026, 12, 29))).toBe(true)
  })
})
```

- [ ] **Step 2: 跑測試確認全部失敗**

Run: `bun test lib/subsidy/eligible-nights.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作**

建立 `lib/subsidy/eligible-nights.ts`：

```ts
/**
 * 判斷某一晚是否符合獎助資格。
 *
 * 這個模組存在的原因：calcSubsidy 只收 nights: 1 | 2，沒有日期參數，
 * 因此無法自行驗證平日與連續入住。呼叫端傳入週五加週六會得到 2,000，
 * 依活動規則實際是 0。
 *
 * 兩個獎助共用「週日至週四」與「排除四個連假」，但活動期間不同，
 * 所以資格判斷必須知道問的是哪一個獎助。
 *
 * 日期一律以本地日曆日理解（年、月、日與星期），不看時間與時區位移。
 * 呼叫端必須傳入以本地時間建構的 Date。臺灣沒有日光節約時間，因此不需處理位移。
 */
export type Programme = 'weekday' | 'birthday'

/** 平日住宿獎助：115/9/1 至 11/30 */
const WEEKDAY_WINDOW = { start: '2026-09-01', end: '2026-11-30' } as const

/** 生日券獎助：115/9/10 至 12/31 */
const BIRTHDAY_WINDOW = { start: '2026-09-10', end: '2026-12-31' } as const

/** 官方公告排除的連假，兩個獎助共用 */
const EXCLUDED_RANGES: ReadonlyArray<{ start: string; end: string }> = [
  { start: '2026-09-25', end: '2026-09-28' }, // 中秋
  { start: '2026-10-09', end: '2026-10-11' }, // 國慶
  { start: '2026-10-24', end: '2026-10-26' }, // 臺灣光復節
  { start: '2026-12-25', end: '2026-12-27' }, // 行憲紀念日
]

/** 每人最多兩晚 */
const MAX_PAYABLE_NIGHTS = 2

/** 以本地日曆日產生可字典序比較的鍵 */
function toDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

/** 週日至週四合格，週五與週六不合格 */
function isWeekdayByDayOfWeek(date: Date): boolean {
  const dayOfWeek = date.getDay()

  return dayOfWeek >= 0 && dayOfWeek <= 4
}

function isInExcludedRange(key: string): boolean {
  return EXCLUDED_RANGES.some((range) => key >= range.start && key <= range.end)
}

export function isEligibleNight(date: Date, programme: Programme): boolean {
  const window = programme === 'weekday' ? WEEKDAY_WINDOW : BIRTHDAY_WINDOW
  const key = toDateKey(date)

  if (key < window.start || key > window.end) {
    return false
  }

  if (isInExcludedRange(key)) {
    return false
  }

  return isWeekdayByDayOfWeek(date)
}

/**
 * 把住宿區間攤成一晚一天。一晚以其入住日認定，所以退房日不算一晚。
 * checkOut 不晚於 checkIn 時回傳空陣列。
 */
function listNights(checkIn: Date, checkOut: Date): Date[] {
  const nights: Date[] = []
  const cursor = new Date(checkIn.getFullYear(), checkIn.getMonth(), checkIn.getDate())
  const endKey = toDateKey(checkOut)

  while (toDateKey(cursor) < endKey) {
    nights.push(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()))
    cursor.setDate(cursor.getDate() + 1)
  }

  return nights
}

export type WeekdayNights = {
  /** 區間內符合平日住宿資格的晚數。可能大於 2。 */
  qualifyingNights: number
  /**
   * 獎助實際會給付的晚數：合格晚數中最長連續段的長度，上限 2。
   * 合格但不連續時給付較少，因為活動要求兩晚必須連續入住。
   */
  payableNights: 0 | 1 | 2
  /** 區間內不符資格的晚數（週五、週六、連假、活動期間外） */
  ineligibleNights: number
  /** 合格但因超過兩晚上限或不連續而領不到的晚數 */
  unusedQualifyingNights: number
}

export function countWeekdayNights(checkIn: Date, checkOut: Date): WeekdayNights {
  const nights = listNights(checkIn, checkOut)
  const flags = nights.map((night) => isEligibleNight(night, 'weekday'))

  const qualifyingNights = flags.filter((eligible) => eligible).length
  const ineligibleNights = flags.length - qualifyingNights

  let longestRun = 0
  let currentRun = 0

  for (const eligible of flags) {
    if (eligible) {
      currentRun += 1
      longestRun = Math.max(longestRun, currentRun)
    } else {
      currentRun = 0
    }
  }

  const payableNights = Math.min(longestRun, MAX_PAYABLE_NIGHTS) as 0 | 1 | 2

  return {
    qualifyingNights,
    payableNights,
    ineligibleNights,
    unusedQualifyingNights: qualifyingNights - payableNights,
  }
}

/**
 * 生日券限一晚，所以只要區間內存在任何一晚合格就夠，不需要算連續性。
 */
export function hasBirthdayEligibleNight(checkIn: Date, checkOut: Date): boolean {
  return listNights(checkIn, checkOut).some((night) => isEligibleNight(night, 'birthday'))
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/subsidy/eligible-nights.test.ts`
Expected: PASS，全部 30 個測試。

所有測試的期望值都已用實際的 2026 年日曆算過，不是憑印象寫的。**任何一個失敗，
先假設是實作有問題，不要改測試。** 若你認為某個期望值算錯了，把你的推算過程寫
出來回報，不要直接改成讓實作通過的數字。

- [ ] **Step 5: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 6: Commit**

```bash
git add lib/subsidy/eligible-nights.ts lib/subsidy/eligible-nights.test.ts
git commit -m "$(cat <<'MSG'
feat: 平日與連假的資格判定，補上 calcSubsidy 型別擋不住的前置條件

calcSubsidy 只收 nights: 1 | 2，沒有日期參數，所以它無法自行驗證平日與連續
入住。呼叫端傳入週五加週六會得到 2,000，依活動規則實際是 0。

兩個獎助的活動期間不同（平日住宿 9/1 至 11/30、生日券 9/10 至 12/31），所以
資格判斷必須知道問的是哪一個獎助。12/2 週三對生日券有效、對平日住宿無效；
若不分辨就會對 12 月的平日算出 min(房價, 800)，而那時平日住宿已經結束。

回傳把「合格晚數」與「可給付晚數」分開。週日入住到週四退房有四晚全部合格，
但獎助只給付兩晚；只回傳一個數字會讓欄位名稱謊稱沒有任何一晚被排除，而實際上
有兩晚合格卻領不到。使用者需要看到這個差別，才能理解為什麼住四晚只折 2,000。

可給付晚數取合格晚數的最長連續段而非總數，因為活動要求兩晚必須連續。週四合格、
週五週六不合格、週日合格的情況合格兩晚，但只能領一晚。

測試的邊界用實測的 2026 年星期，不憑印象。最能區分對錯的是 9/27 週日與
9/28 週一：兩天都在中秋連假內，但星期本身合格，排除邏輯寫錯就會誤判為可領。
MSG
)"
```

---

## Task 7: 房價的邊界驗證

**Files:**
- Create: `lib/subsidy/rate.ts`
- Create: `lib/subsidy/rate.test.ts`
- Modify: `lib/subsidy/calc.ts`
- Modify: `lib/subsidy/calc.test.ts`

**Interfaces:**
- Consumes: 無
- Produces: `parseNightlyRate(input: unknown): number | null`。UI 計畫的試算器、
  卡片、詳細頁、房價篩選四處都會用它。

### 為什麼現在做

執行期決策把這個保護延後到「未來的呼叫端」。呼叫端現在存在了，而且有四個。
擋一次比四個地方各自小心可靠。

而且 `priceLow` 的型別是 `number | null`，實測有 4 家是 null、另 4 家是 0。
把 null 餵進 `calcSubsidy` 會**靜靜算出折抵 0 元**而不是 NaN，畫面上看不出是壞資料。

- [ ] **Step 1: 寫會失敗的測試**

建立 `lib/subsidy/rate.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { parseNightlyRate } from './rate'

describe('parseNightlyRate', () => {
  it('should accept a positive number', () => {
    expect(parseNightlyRate(3000)).toBe(3000)
  })

  it('should accept a positive numeric string', () => {
    expect(parseNightlyRate('3000')).toBe(3000)
  })

  it('should accept a numeric string with thousands separators', () => {
    expect(parseNightlyRate('3,000')).toBe(3000)
  })

  it('should reject null, which is what priceLow is for four hotels', () => {
    expect(parseNightlyRate(null)).toBeNull()
  })

  it('should reject undefined', () => {
    expect(parseNightlyRate(undefined)).toBeNull()
  })

  it('should reject zero, which is what priceLow is for another four hotels', () => {
    expect(parseNightlyRate(0)).toBeNull()
  })

  it('should reject a negative number', () => {
    expect(parseNightlyRate(-500)).toBeNull()
  })

  it('should reject an empty string', () => {
    expect(parseNightlyRate('')).toBeNull()
  })

  it('should reject a non-numeric string', () => {
    expect(parseNightlyRate('房價未公告')).toBeNull()
  })

  it('should reject NaN', () => {
    expect(parseNightlyRate(Number.NaN)).toBeNull()
  })

  it('should reject Infinity', () => {
    expect(parseNightlyRate(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('should round a fractional rate down to whole currency', () => {
    expect(parseNightlyRate(3000.7)).toBe(3000)
  })
})
```

在 `lib/subsidy/calc.test.ts` 加入：

```ts
  it('should throw on a non-positive rate rather than silently computing zero', () => {
    expect(() =>
      calcSubsidy({ nightlyRate: 0, isOffshore: false, nights: 1, hasBirthdayVoucher: false }),
    ).toThrow()
  })

  it('should throw on a negative rate', () => {
    expect(() =>
      calcSubsidy({ nightlyRate: -1, isOffshore: false, nights: 1, hasBirthdayVoucher: false }),
    ).toThrow()
  })
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/subsidy/`
Expected: `rate.test.ts` 整檔報錯（模組不存在），`calc.test.ts` 新增的 2 個 fail。

- [ ] **Step 3: 實作 `parseNightlyRate`**

建立 `lib/subsidy/rate.ts`：

```ts
/**
 * 把任意輸入轉成可用於試算的每晚房價，不合用就回傳 null。
 *
 * 這個邊界是必要的，因為 priceLow 的型別是 number | null，實測 4 家是 null、
 * 另 4 家是 0。把 null 直接餵進 calcSubsidy 會靜靜算出折抵 0 元而不是 NaN，
 * 畫面上看不出那是壞資料。
 *
 * 呼叫端有四處：試算器、卡片、詳細頁、房價篩選。擋在這裡一次，比四個地方
 * 各自小心可靠。
 */
export function parseNightlyRate(input: unknown): number | null {
  const raw = typeof input === 'string' ? input.replace(/[,\s]/gu, '') : input

  if (typeof raw !== 'number' && typeof raw !== 'string') {
    return null
  }

  if (raw === '') {
    return null
  }

  const value = Number(raw)

  if (!Number.isFinite(value) || value <= 0) {
    return null
  }

  // 補助金額以元為單位，不處理小數
  return Math.floor(value)
}
```

- [ ] **Step 4: 在 `calcSubsidy` 加上非正數的守衛**

`lib/subsidy/calc.ts` 的 `calcSubsidy` 開頭加入：

```ts
export function calcSubsidy(input: SubsidyInput): SubsidyBreakdown {
  // 非正數房價視為程式錯誤而非使用者輸入錯誤。使用者輸入應先經過
  // parseNightlyRate，UI 永不以 null 或 0 呼叫這裡。
  if (!Number.isFinite(input.nightlyRate) || input.nightlyRate <= 0) {
    throw new Error(`nightlyRate 必須是正數，收到 ${input.nightlyRate}`)
  }

  const weekdayNights = buildWeekdayNights(input)
```

同時把檔案頂端「前置條件」註解的第 3 點補上：

```
 * 3. nightlyRate 必須是正數。非正數會拋錯，因為靜靜算出 0 元折抵比拋錯更難發現。
```

- [ ] **Step 5: 跑測試確認通過**

Run: `bun test lib/subsidy/`
Expected: PASS。既有的 `calc.test.ts` 也要全綠。

**若既有測試出現失敗，看它傳的房價是多少。** 事前已確認 `calc.test.ts` 沒有傳
0 或負數，所以失敗代表守衛寫得太嚴，不是測試該改。

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 7: Commit**

```bash
git add lib/subsidy/rate.ts lib/subsidy/rate.test.ts lib/subsidy/calc.ts lib/subsidy/calc.test.ts
git commit -m "$(cat <<'MSG'
feat: 房價的邊界驗證，讓壞房價拋錯而不是靜靜算出 0 元折抵

priceLow 的型別是 number | null，實測 4 家是 null、另 4 家是 0。把 null 餵進
calcSubsidy 會算出折抵 0 元而不是 NaN，畫面上看不出那是壞資料。這種靜默錯誤
比拋錯難發現得多。

執行期決策原本把這個保護延後到「未來的呼叫端」。呼叫端現在存在了，而且有四個：
試算器、卡片、詳細頁、房價篩選。擋在邊界一次，比四個地方各自小心可靠。

分成兩層：parseNightlyRate 處理使用者輸入與資料欄位，不合用回傳 null；
calcSubsidy 內部對非正數拋錯，那代表呼叫端漏了驗證，屬於程式錯誤而非輸入錯誤。

事前已確認既有的 calc.test.ts 沒有任何案例傳 0 或負數，所以加入守衛不會弄壞
既有的 193 個測試。
MSG
)"
```

---

## Task 8: `lib/filters/` 篩選判斷式

**Files:**
- Create: `lib/filters/predicates.ts`
- Create: `lib/filters/predicates.test.ts`

**Interfaces:**
- Consumes: Task 3 的 `IndexEntry`（含 `fac`、`promoTags`、`hasImage`）
- Produces:
  ```ts
  export type FilterState = { ... }
  export const EMPTY_FILTERS: FilterState
  export type FilterResult = { matched: IndexEntry[]; excludedForUnknownPrice: number }
  export function applyFilters(entries: readonly IndexEntry[], filters: FilterState): FilterResult
  ```
  UI 計畫的篩選任務會消費它。

- [ ] **Step 1: 寫會失敗的測試**

建立 `lib/filters/predicates.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { IndexEntry } from '../types'
import { applyFilters, EMPTY_FILTERS } from './predicates'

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

describe('applyFilters', () => {
  it('should return everything when no filter is set', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]

    const result = applyFilters(entries, EMPTY_FILTERS)

    expect(result.matched).toHaveLength(2)
    expect(result.excludedForUnknownPrice).toBe(0)
  })

  it('should filter by kind', () => {
    const entries = [entry({ id: 'a', kind: 'hotel' }), entry({ id: 'b', kind: 'bnb' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, kinds: ['hotel'] })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should filter by city', () => {
    const entries = [entry({ id: 'a', city: '基隆市' }), entry({ id: 'b', city: '花蓮縣' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, cities: ['花蓮縣'] })

    expect(result.matched.map((item) => item.id)).toEqual(['b'])
  })

  it('should require every selected facility, not any of them', () => {
    const entries = [
      entry({ id: 'both', fac: ['餐廳', '游泳池'] }),
      entry({ id: 'one', fac: ['餐廳'] }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, facilities: ['餐廳', '游泳池'] })

    expect(result.matched.map((item) => item.id)).toEqual(['both'])
  })

  it('should read parking from hasParking rather than the facility list', () => {
    // 實測 548 家有 parkingSpaces > 0 但 facilities 沒寫「停車場」。
    // 這個測試釘住篩選不能改讀設施字串。
    const entries = [entry({ id: 'a', hasParking: true, fac: [] })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, requiresParking: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should match any of the selected promo tags', () => {
    const entries = [
      entry({ id: 'a', promoTags: ['贈餐'] }),
      entry({ id: 'b', promoTags: ['贈禮'] }),
      entry({ id: 'c', promoTags: [] }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, promoTags: ['贈餐', '贈禮'] })

    expect(result.matched.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('should filter by price range', () => {
    const entries = [
      entry({ id: 'cheap', priceLow: 1500 }),
      entry({ id: 'mid', priceLow: 3000 }),
      entry({ id: 'dear', priceLow: 9000 }),
    ]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 2000, priceMax: 5000 })

    expect(result.matched.map((item) => item.id)).toEqual(['mid'])
  })

  it('should exclude and count hotels whose price is null when a price range is set', () => {
    const entries = [entry({ id: 'known', priceLow: 3000 }), entry({ id: 'unknown', priceLow: null })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 2000, priceMax: 5000 })

    expect(result.matched.map((item) => item.id)).toEqual(['known'])
    expect(result.excludedForUnknownPrice).toBe(1)
  })

  it('should treat a zero price as unknown, not as free', () => {
    // 實測 4 家的 priceLow 是 0。當成 0 元會讓它落進任何低價區間。
    const entries = [entry({ id: 'zero', priceLow: 0 })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, priceMin: 0, priceMax: 1000 })

    expect(result.matched).toHaveLength(0)
    expect(result.excludedForUnknownPrice).toBe(1)
  })

  it('should keep unknown-price hotels when no price range is set', () => {
    const entries = [entry({ id: 'unknown', priceLow: null })]

    const result = applyFilters(entries, EMPTY_FILTERS)

    expect(result.matched).toHaveLength(1)
    expect(result.excludedForUnknownPrice).toBe(0)
  })

  it('should filter by offshore', () => {
    const entries = [entry({ id: 'a', isOffshore: true }), entry({ id: 'b', isOffshore: false })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, offshoreOnly: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should filter by having an image', () => {
    const entries = [entry({ id: 'a', hasImage: true }), entry({ id: 'b', hasImage: false })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, withImageOnly: true })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should match a name substring case-insensitively', () => {
    const entries = [entry({ id: 'a', name: '聽故事台南民宿' }), entry({ id: 'b', name: '英王旅館' })]

    const result = applyFilters(entries, { ...EMPTY_FILTERS, nameQuery: '台南' })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should combine filters conjunctively', () => {
    const entries = [
      entry({ id: 'a', kind: 'hotel', isOffshore: true }),
      entry({ id: 'b', kind: 'hotel', isOffshore: false }),
      entry({ id: 'c', kind: 'bnb', isOffshore: true }),
    ]

    const result = applyFilters(entries, {
      ...EMPTY_FILTERS,
      kinds: ['hotel'],
      offshoreOnly: true,
    })

    expect(result.matched.map((item) => item.id)).toEqual(['a'])
  })

  it('should not mutate the input array', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b' })]
    const before = [...entries]

    applyFilters(entries, { ...EMPTY_FILTERS, kinds: ['hotel'] })

    expect(entries).toEqual(before)
  })
})
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/filters/predicates.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作**

建立 `lib/filters/predicates.ts`：

```ts
import type { IndexEntry, Kind, PromoTag } from '../types'

/**
 * 篩選狀態。全部欄位都是「未設定」代表不篩，所以陣列空、布林 false、
 * 數字 null 都表示該條件不生效。
 */
export type FilterState = {
  cities: readonly string[]
  towns: readonly string[]
  kinds: readonly Kind[]
  /** 每晚房價下限，含 */
  priceMin: number | null
  /** 每晚房價上限，含 */
  priceMax: number | null
  /** 選了多個設施時要全部具備 */
  facilities: readonly string[]
  /** 停車讀 IndexEntry.hasParking，不讀 facilities */
  requiresParking: boolean
  /** 選了多個標籤時具備任一即可 */
  promoTags: readonly PromoTag[]
  promoOnly: boolean
  offshoreOnly: boolean
  withImageOnly: boolean
  nameQuery: string
}

export const EMPTY_FILTERS: FilterState = {
  cities: [],
  towns: [],
  kinds: [],
  priceMin: null,
  priceMax: null,
  facilities: [],
  requiresParking: false,
  promoTags: [],
  promoOnly: false,
  offshoreOnly: false,
  withImageOnly: false,
  nameQuery: '',
}

export type FilterResult = {
  matched: IndexEntry[]
  /**
   * 因為房價未公告而被房價區間排除的家數。實測 8 家（4 家 null、4 家 0）。
   * UI 必須把這個數字顯示出來，使用者才有機會發現那是資料問題而不是真的沒有
   * 符合的旅宿。
   */
  excludedForUnknownPrice: number
}

function hasUsablePrice(entry: IndexEntry): boolean {
  // 0 當成未公告而非免費。當成 0 元會讓它落進任何低價區間。
  return entry.priceLow !== null && entry.priceLow > 0
}

function matchesPriceRange(entry: IndexEntry, filters: FilterState): boolean {
  const price = entry.priceLow

  if (price === null) {
    return false
  }

  if (filters.priceMin !== null && price < filters.priceMin) {
    return false
  }

  if (filters.priceMax !== null && price > filters.priceMax) {
    return false
  }

  return true
}

function isPriceRangeActive(filters: FilterState): boolean {
  return filters.priceMin !== null || filters.priceMax !== null
}

function matchesEverythingElse(entry: IndexEntry, filters: FilterState): boolean {
  if (filters.cities.length > 0 && !filters.cities.includes(entry.city)) {
    return false
  }

  if (filters.towns.length > 0 && !filters.towns.includes(entry.town)) {
    return false
  }

  if (filters.kinds.length > 0 && !filters.kinds.includes(entry.kind)) {
    return false
  }

  if (!filters.facilities.every((facility) => entry.fac.includes(facility))) {
    return false
  }

  if (filters.requiresParking && !entry.hasParking) {
    return false
  }

  if (
    filters.promoTags.length > 0 &&
    !filters.promoTags.some((tag) => entry.promoTags.includes(tag))
  ) {
    return false
  }

  if (filters.promoOnly && !entry.hasPromo) {
    return false
  }

  if (filters.offshoreOnly && !entry.isOffshore) {
    return false
  }

  if (filters.withImageOnly && !entry.hasImage) {
    return false
  }

  const query = filters.nameQuery.trim().toLowerCase()

  if (query !== '' && !entry.name.toLowerCase().includes(query)) {
    return false
  }

  return true
}

export function applyFilters(
  entries: readonly IndexEntry[],
  filters: FilterState,
): FilterResult {
  const priceActive = isPriceRangeActive(filters)
  const matched: IndexEntry[] = []
  let excludedForUnknownPrice = 0

  for (const entry of entries) {
    if (!matchesEverythingElse(entry, filters)) {
      continue
    }

    if (!priceActive) {
      matched.push(entry)
      continue
    }

    if (!hasUsablePrice(entry)) {
      excludedForUnknownPrice += 1
      continue
    }

    if (matchesPriceRange(entry, filters)) {
      matched.push(entry)
    }
  }

  return { matched, excludedForUnknownPrice }
}
```

- [ ] **Step 4: 跑測試確認通過**

Run: `bun test lib/filters/predicates.test.ts`
Expected: PASS，15 個測試。

- [ ] **Step 5: 對真實資料抽驗篩選結果**

確認判斷式接上真實資料時得到 spec §7 記錄的家數。數字對不上代表欄位讀錯了。

```bash
bun -e '
import { applyFilters, EMPTY_FILTERS } from "./lib/filters/predicates";
const index = JSON.parse(await Bun.file("data/index.json").text());
const cases = [
  ["停車", { requiresParking: true }],
  ["離島", { offshoreOnly: true }],
  ["有照片", { withImageOnly: true }],
  ["旅館", { kinds: ["hotel"] }],
  ["民宿", { kinds: ["bnb"] }],
  ["溫泉設施", { facilities: ["溫泉設施"] }],
  ["有加碼優惠", { promoOnly: true }],
];
for (const [label, patch] of cases) {
  const r = applyFilters(index, { ...EMPTY_FILTERS, ...patch });
  console.log(label.padEnd(10), r.matched.length);
}
const priced = applyFilters(index, { ...EMPTY_FILTERS, priceMin: 1, priceMax: 999999 });
console.log("有房價".padEnd(10), priced.matched.length, "| 房價未公告被排除:", priced.excludedForUnknownPrice);
'
```

Expected（**約略值，這些是 Task 5 重跑之前量的**）：停車約 2,233、離島約 563、
有照片約 1,251、旅館約 1,351、民宿約 2,754、溫泉設施約 116、有加碼優惠約 1,172、
房價未公告被排除約 8。

Task 5 會對官網實際重爬，參與名單本來就會變動，所以**偏離 5% 以內視為正常，
超過 5% 才回報**。不要為了對上這裡的數字去改實作或改期望值。

兩個必須成立的硬斷言，它們與名單增減無關：

1. **「溫泉設施」必須大於 0。** 若是 0，就是設施名稱寫錯了（例如寫成「溫泉」），
   不是資料沒有。這種錯誤不會報錯，只會讓那個篩選永遠篩不到東西。
2. **`excludedForUnknownPrice` 必須等於 `priceLow` 為 null 或 0 的實際筆數。**
   用同一份 index 各自算一次比對，兩者不符代表房價判斷有分支漏掉：

```bash
bun -e '
import { applyFilters, EMPTY_FILTERS } from "./lib/filters/predicates";
const index = JSON.parse(await Bun.file("data/index.json").text());
const unusable = index.filter((e) => e.priceLow === null || e.priceLow <= 0).length;
const r = applyFilters(index, { ...EMPTY_FILTERS, priceMin: 1, priceMax: 999999 });
console.log("priceLow 不可用:", unusable, "| 被排除:", r.excludedForUnknownPrice);
if (unusable !== r.excludedForUnknownPrice) { console.error("不一致，房價判斷有分支漏掉"); process.exit(1); }
console.log("一致");
'
```

- [ ] **Step 6: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 7: Commit**

```bash
git add lib/filters/predicates.ts lib/filters/predicates.test.ts
git commit -m "$(cat <<'MSG'
feat: 篩選判斷式，房價未公告的家數獨立回報

房價未公告的 8 家（4 家 priceLow 為 null、4 家為 0）在套用房價區間時排除，
但排除的家數會回傳給呼叫端顯示。不默默吃掉，使用者看得到被排除的數量，才有
機會發現那是資料問題而不是真的沒有符合的旅宿。

priceLow 為 0 當成未公告而非免費。當成 0 元會讓那 4 家落進任何低價區間，
變成看起來最便宜的選項。

停車讀 hasParking 而不是設施字串，並用測試釘住這件事。實測 548 家有
ParkingSpaces > 0 但 facilities 沒寫「停車場」，改讀設施字串會漏掉它們。

設施是「全部具備」，優惠標籤是「具備任一」。設施是使用者的硬需求，多選代表
都要有；優惠標籤是探索用的，多選代表任一種都想看。

另外對真實資料抽驗每個篩選的家數，因為設施名稱寫錯不會報錯，只會靜靜篩到
0 家。「溫泉設施」寫成「溫泉」就是這種情況。
MSG
)"
```

---

## Task 9: 資料存取邊界

**Files:**
- Create: `scripts/copy-data-to-public.ts`
- Create: `lib/data/client.ts`
- Create: `lib/data/client.test.ts`
- Modify: `lib/data/build-time.ts`（Task 1 建立，此處加 `readIndex`）
- Modify: `package.json`（`prebuild`）

**Interfaces:**
- Consumes: Task 1 的 `lib/data/build-time.ts`
- Produces:
  - `lib/data/build-time.ts`：新增 `readIndex(): IndexEntry[]`
  - `lib/data/client.ts`：`fetchIndex(fetcher?): Promise<IndexEntry[]>`、
    `fetchMeta(fetcher?): Promise<Meta>`、`fetchCityHotels(city, fetcher?): Promise<HotelDetail[]>`
  UI 計畫的地圖、清單與詳細頁任務會消費它們。

### 兩種存取方式不可混用

- **Build 時**（靜態頁產生）：`node:fs` 直接讀 `data/`。
- **執行時**（瀏覽器端地圖與清單）：`fetch('/data/index.json')`，來源是 `public/data/`。

pipeline 繼續寫 `data/`，由 `prebuild` 複製到 `public/data/`。不讓 pipeline 直接
寫 `public/data/`，因為 `data/` 是 CI 每日 commit 的產物，健康檢查也要讀上一次的
`meta.json`。把它移進 Next.js 的目錄結構，等於讓資料血脈依賴前端框架的版面配置。

- [ ] **Step 1: 寫會失敗的測試**

`fetchCityHotels` 對 404 的處理是最重要的一條。`data/city/雲林縣.json` 不存在，
那是正常狀態不是錯誤。測試用注入的 fake fetcher，不打真的網路。

建立 `lib/data/client.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { fetchCityHotels, fetchIndex } from './client'

function okFetcher(body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
}

function statusFetcher(status: number): typeof fetch {
  return (async () => new Response('', { status })) as unknown as typeof fetch
}

describe('fetchIndex', () => {
  it('should return the parsed index', async () => {
    const result = await fetchIndex(okFetcher([{ id: 'a' }]))

    expect(result).toHaveLength(1)
  })

  it('should throw on a server error so the UI can show a retry', async () => {
    await expect(fetchIndex(statusFetcher(500))).rejects.toThrow()
  })
})

describe('fetchCityHotels', () => {
  it('should return an empty array for a city with no file', async () => {
    // data/city/雲林縣.json 不存在，因為該縣零參與。404 是正常狀態不是錯誤。
    const result = await fetchCityHotels('雲林縣', statusFetcher(404))

    expect(result).toEqual([])
  })

  it('should throw on a server error, unlike a 404', async () => {
    await expect(fetchCityHotels('花蓮縣', statusFetcher(500))).rejects.toThrow()
  })

  it('should return the parsed hotels', async () => {
    const result = await fetchCityHotels('基隆市', okFetcher([{ id: 'a' }, { id: 'b' }]))

    expect(result).toHaveLength(2)
  })
})
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `bun test lib/data/client.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作 `lib/data/client.ts`**

```ts
import type { HotelDetail, IndexEntry, Meta } from '../types'

/**
 * 瀏覽器端的資料存取。來源是 public/data/，由 prebuild 從 data/ 複製而來。
 *
 * fetcher 可注入，測試才不需要打真的網路。
 */
const BASE = '/data'

async function fetchJson<T>(path: string, fetcher: typeof fetch): Promise<T> {
  const response = await fetcher(`${BASE}/${path}`)

  if (!response.ok) {
    throw new Error(`讀取 ${path} 失敗，HTTP ${response.status}`)
  }

  return (await response.json()) as T
}

export function fetchIndex(fetcher: typeof fetch = fetch): Promise<IndexEntry[]> {
  return fetchJson<IndexEntry[]>('index.json', fetcher)
}

export function fetchMeta(fetcher: typeof fetch = fetch): Promise<Meta> {
  return fetchJson<Meta>('meta.json', fetcher)
}

/**
 * 單一縣市的詳細資料。
 *
 * 404 回傳空陣列而非拋錯：零參與的縣市（目前是雲林縣）本來就沒有這個檔案。
 * 其他錯誤碼照樣拋錯，呼叫端才能區分「這個縣市沒有旅宿」與「讀取失敗」。
 */
export async function fetchCityHotels(
  city: string,
  fetcher: typeof fetch = fetch,
): Promise<HotelDetail[]> {
  const response = await fetcher(`${BASE}/city/${encodeURIComponent(city)}.json`)

  if (response.status === 404) {
    return []
  }

  if (!response.ok) {
    throw new Error(`讀取 ${city} 失敗，HTTP ${response.status}`)
  }

  return (await response.json()) as HotelDetail[]
}
```

- [ ] **Step 4: 在 `lib/data/build-time.ts` 加上 `readIndex`**

```ts
let indexCache: IndexEntry[] | null = null

export function readIndex(): IndexEntry[] {
  if (indexCache === null) {
    indexCache = JSON.parse(readFileSync(join(DATA_DIR, 'index.json'), 'utf-8')) as IndexEntry[]
  }

  return indexCache
}
```

並把 `IndexEntry` 加進該檔的 type import。

- [ ] **Step 5: 實作 `scripts/copy-data-to-public.ts`**

```ts
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 把 data/ 複製到 public/data/，讓瀏覽器端 fetch 得到。
 *
 * pipeline 不直接寫 public/data/：data/ 是 CI 每日 commit 的產物，健康檢查也要
 * 讀上一次的 meta.json。把它移進 Next.js 的目錄結構，等於讓資料血脈依賴前端
 * 框架的版面配置。
 *
 * 先刪除再複製，避免上一次 build 留下的過期縣市檔殘留在 public/data/。
 * pipeline 本身已有 pruneStaleCityFiles 做同樣的事，這裡是複本，同樣需要。
 */
const source = join(process.cwd(), 'data')
const target = join(process.cwd(), 'public', 'data')

if (!existsSync(source)) {
  console.error('找不到 data/，先跑 bun run pipeline')
  process.exit(1)
}

if (existsSync(target)) {
  rmSync(target, { recursive: true })
}

mkdirSync(join(process.cwd(), 'public'), { recursive: true })
cpSync(source, target, { recursive: true })

console.log(`已複製 data/ 到 public/data/`)
```

- [ ] **Step 6: 接上 `prebuild`**

`package.json` 的 `scripts` 加入。Next.js 會在 `build` 之前自動執行 `prebuild`。

```json
"prebuild": "bun run scripts/copy-data-to-public.ts"
```

- [ ] **Step 7: 跑測試確認通過**

Run: `bun test lib/data/client.test.ts`
Expected: PASS，5 個測試。

- [ ] **Step 8: 驗證複製與 build 串起來可以運作**

```bash
rm -rf public/data out
bun run build
ls public/data/ public/data/city/ | head
test -f out/data/index.json && echo "index.json 已進入 out/" || echo "FAIL: out/ 沒有資料"
test ! -f public/data/city/雲林縣.json && echo "雲林縣.json 不存在，符合預期" || echo "注意：雲林縣.json 竟然存在"
```

Expected: `public/data/` 有 `index.json`、`meta.json` 與 `city/`；
`out/data/index.json` 存在；`雲林縣.json` 不存在。

- [ ] **Step 9: 確認 `public/data/` 沒有被 commit**

```bash
git status --short public/
```

Expected: 沒有輸出。Task 1 Step 3 已把 `public/data/` 加進 `.gitignore`。
若這裡出現待加入的檔案，回去補 `.gitignore`。

- [ ] **Step 10: 跑完整測試與 typecheck**

Run: `bun run typecheck && bun test`
Expected: exit 0，0 fail。

- [ ] **Step 11: Commit**

```bash
git add lib/data/ scripts/copy-data-to-public.ts package.json
git commit -m "$(cat <<'MSG'
feat: 資料存取邊界，build 時走 fs、執行時走 fetch

兩種存取方式刻意分成兩個模組，不混用。靜態頁產生時用 node:fs 直接讀 data/，
瀏覽器端的地圖與清單 fetch public/data/。

pipeline 繼續寫 data/，由 prebuild 複製到 public/data/。不讓 pipeline 直接寫
public/data/，因為 data/ 是 CI 每日 commit 的產物，健康檢查也要讀上一次的
meta.json。把它移進 Next.js 的目錄結構，等於讓資料血脈依賴前端框架的版面配置。

public/data/ 進 gitignore。它是 data/ 的複本，commit 兩份同樣的資料會讓每日的
diff 加倍且毫無資訊。

fetchCityHotels 對 404 回傳空陣列而不是拋錯，因為 data/city/雲林縣.json 本來
就不存在（該縣零參與），那是正常狀態。其他錯誤碼照樣拋錯，呼叫端才能區分
「這個縣市沒有旅宿」與「讀取失敗」。這個區別有測試釘住。

複製前先刪除 public/data/，避免上一次留下的過期縣市檔殘留。pipeline 本身已有
pruneStaleCityFiles 做同樣的事，複本同樣需要。
MSG
)"
```

---

## 本計畫完成後

執行完 Task 9 時，以下都成立：

- 4,105 頁靜態輸出的實際規模已量測，架構可行性不再是假設。
- `data/` 與型別一致，`matchLayer` 與 `meta` 的三個欄位都在。
- 優惠標籤的三個漏抓 bug 已修，分類擴到 11 種，`hasPromo` 不再高報。
- `cityCounts` 有 22 個縣市，雲林縣的頁面可以產生。
- 平日與連假的資格判定、房價邊界、篩選判斷式都有測試。
- 資料存取邊界就位，build 時與執行時分開。

接著寫 UI 計畫，並把 Task 1 量到的 build 時間與 `out/` 大小回填 spec §15.1。

---

## Self-Review

### Spec 覆蓋對照

| Spec 章節 | 對應任務 |
| --- | --- |
| §3.1 架構可行性（138KB） | Task 3 Step 6、Task 5 Step 4 |
| §4.1 `data/` 進到瀏覽器 | Task 9 |
| §4.2 index 新增欄位 | Task 3 |
| §5.1 靜態參數來源 | Task 4 |
| §7 篩選 | Task 8 |
| §7.2 房價未公告的 8 家 | Task 7、Task 8 |
| §8.2 `eligible-nights` | Task 6 |
| §8.3 房價邊界驗證 | Task 7 |
| §11 雲林縣 404 當成空 | Task 9 |
| §12.1 index 三欄位 | Task 3 |
| §12.2 優惠標籤 | Task 2 |
| §12.3 `cityCounts` | Task 4 |
| §12.4 重跑 pipeline | Task 5 |
| §15.1 build 輸出先量 | Task 1 |

### 留給 UI 計畫的章節

§5（路由與頁面）、§6（地圖與清單、無座標 4 家）、§7 的篩選 UI 與 URL 同步、
§8.1 與 §8.4（試算器與標示）、§9（卡片與詳細頁）、§10（訂房呈現）、
§11 除雲林縣之外的錯誤處理、§14 第 5 至 7 項（URL 還原、build 斷言、Playwright）、
§17（法律與標示）。

### 型別與命名一致性

- `hasRealPromo` 在 Task 2 定義，Task 3 消費。名稱一致。
- `FILTERABLE_FACILITIES` 在 Task 3 定義（`scripts/output/build.ts`），
  UI 計畫的篩選 UI 會消費。
- `buildMeta` 的簽章在 Task 4 變更，呼叫端稽核寫在 Step 1。
- `Programme`、`WeekdayNights`、`countWeekdayNights`、`hasBirthdayEligibleNight`
  在 Task 6 定義，與 spec §8.2 的宣告逐字相同。
- `FilterState`、`EMPTY_FILTERS`、`applyFilters`、`FilterResult` 在 Task 8 定義。
- `readMeta` / `readAllHotels` / `readCityHotels` 在 Task 1 定義，
  `readIndex` 在 Task 9 加入同一個模組。
- `fetchIndex` / `fetchMeta` / `fetchCityHotels` 在 Task 9 定義，全部可注入 fetcher。

### 測試數量預期

現況 193 pass。本計畫預期增加約 60 個測試：Task 2 約 14、Task 3 約 4、
Task 4 約 3、Task 6 約 30、Task 7 約 14、Task 8 約 15、Task 9 約 5。
執行到 Task 9 結束時 `bun test` 應在 250 上下且 0 fail。
