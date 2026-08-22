# 資料管線 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 每日自動產出「參與國旅補助的全台旅宿」精簡 JSON，含經緯度、房價、設施與優惠標籤，供前端靜態站直接讀取。

**Architecture:** 純 Bun script pipeline，分成四層：無 IO 的純函式（離島判定、折抵試算、優惠標籤解析）、HTML 解析、網路 IO（爬官網、抓 open data）、輸出與健康檢查。純函式層先做，因為它們是最高價值且最容易 TDD 的部分。最後由 GitHub Actions 每日排程執行並 commit 回 repo。

**Tech Stack:** Bun、TypeScript（strict）、`bun test`、`fflate`（解 zip）、GitHub Actions

**Spec:** `docs/superpowers/specs/2026-08-21-subsidy-hotel-finder-design.md`

## Global Constraints

- 執行環境為 Bun，測試用內建 `bun test`，測試檔命名 `*.test.ts` 與原始碼放同一層。
- TypeScript `strict: true`。
- 所有 `if` / `for` / `while` 一律使用大括號，即使只有一行。
- 註解使用繁體中文或英文，不得使用簡體中文。
- 布林狀態變數命名用 `isXxxShown` 形式（本 plan 幾乎不涉及 UI 狀態，但規則仍適用）。
- 不可變更資料：所有轉換回傳新物件，不原地修改輸入。
- 業別（`kind`）以爬取來源的 `CKIND` 為準：`CKIND=0` → `'hotel'`、`CKIND=2` → `'bnb'`。**不使用** open data 的 `HotelClasses`。
- 離島定義為：金門縣、連江縣、澎湖縣（整個縣），以及屏東縣琉球鄉、臺東縣綠島鄉、臺東縣蘭嶼鄉（僅該鄉）。
- 折抵上限：一般地區第 1 晚 800、第 2 晚 1200；離島第 1 晚 1000、第 2 晚 1500；生日券 1200 且每人限一晚。同一房同一晚折抵總額不得超過該晚房價。
- 100 筆守門員的比較運算子是 `>= 100`，不是 `> 100`。
- 爬取禮節：併發上限 3，每次請求之間 delay 300ms，User-Agent 註明用途與聯絡方式。
- 測試覆蓋率目標 80% 以上。

---

### Task 1: 專案骨架與測試 fixtures

先把 fixtures 存進 repo，之後所有解析器測試都不需要網路。

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tests/fixtures/listing-yilan-jiaoxi.html`
- Create: `tests/fixtures/listing-taipei-zhongshan.html`
- Create: `tests/fixtures/listing-lienchiang-nangan.html`
- Create: `tests/fixtures/listing-edge-cases.html`
- Create: `tests/fixtures/districts-yilan.html`
- Create: `tests/fixtures/opendata-sample.json`
- Create: `lib/types.ts`

**Interfaces:**
- Consumes: 無
- Produces: `lib/types.ts` 匯出 `Kind`、`ScrapedRow`、`ScrapedHotel`、`OpenDataHotel`、`PromoTag`、`HotelDetail`、`IndexEntry`、`Meta`。所有後續 task 都從此檔匯入型別。

- [ ] **Step 1: 初始化 Bun 專案**

`bun init` 會覆寫 `.gitignore`，而 repo 現有的 `.gitignore` 帶有 `.env` 防護，
必須先備份再還原。`bun init` 也會產生一支沒人使用的 `index.ts`，要刪掉。

```bash
cp .gitignore .gitignore.bak
bun init -y
mv -f .gitignore.bak .gitignore
rm -f index.ts
```

驗證 `.gitignore` 仍然擋得住 `.env`，且 `data/` 沒有被忽略：

```bash
grep -n "^\.env" .gitignore
grep -n "data" .gitignore || echo "data/ 未被忽略，正確"
git check-ignore -v .env && echo ".env 已被忽略，正確"
```

- [ ] **Step 2: 安裝 fflate 並設定 package.json scripts**

```bash
bun add fflate
```

把 `package.json` 的 `scripts` 改成：

```json
{
  "scripts": {
    "pipeline": "bun run scripts/pipeline.ts",
    "test": "bun test",
    "test:coverage": "bun test --coverage",
    "typecheck": "tsc --noEmit"
  }
}
```

- [ ] **Step 3: 設定 tsconfig.json**

```json
{
  "compilerOptions": {
    "lib": ["ESNext"],
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "types": ["bun-types"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": { "@/*": ["./*"] }
  },
  "include": ["lib", "scripts", "tests"]
}
```

- [ ] **Step 4: 抓取三份真實列表回應當 fixtures**

```bash
mkdir -p tests/fixtures

curl -s -X POST "https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp" \
  --data-urlencode "CITY=宜蘭縣" --data-urlencode "TOWN=礁溪鄉" \
  --data-urlencode "CKIND=" --data-urlencode "TRA003002=" \
  -o tests/fixtures/listing-yilan-jiaoxi.html

curl -s -X POST "https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp" \
  --data-urlencode "CITY=臺北市" --data-urlencode "TOWN=中山區" \
  --data-urlencode "CKIND=" --data-urlencode "TRA003002=" \
  -o tests/fixtures/listing-taipei-zhongshan.html

curl -s -X POST "https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp" \
  --data-urlencode "CITY=連江縣" --data-urlencode "TOWN=南竿鄉" \
  --data-urlencode "CKIND=" --data-urlencode "TRA003002=" \
  -o tests/fixtures/listing-lienchiang-nangan.html

curl -s -X POST "https://taiwantravel.tad.gov.tw/web_script/getCode.jsp" \
  --data-urlencode "selkind=TOWN" --data-urlencode "selvalue1=宜蘭縣" \
  --data-urlencode "selvalue2=" --data-urlencode "outobj=form1.TOWN" \
  -o tests/fixtures/districts-yilan.html
```

驗證每份列表 fixture 的筆數（礁溪應為 75、中山應為 55、南竿應為 72，數字可能隨官方名單變動，重點是不得為 0 也不得為 100）：

```bash
for f in tests/fixtures/listing-*.html; do
  echo "$f -> $(grep -c 'mb-1 h5">' "$f")"
done
```

- [ ] **Step 5: 手寫邊界案例 fixture**

建立 `tests/fixtures/listing-edge-cases.html`。這份刻意涵蓋四種邊界，分散在四列：

| 列 | 邊界條件 |
| --- | --- |
| 小魚的家民宿 | 市話為 `-`、優惠欄為空 |
| 新南一二文創商行 | 手機為空、優惠欄為單行純文字 |
| 小琉球船屋特色民宿 | 優惠欄含網址、`<br>`、HTML entity `&amp;` |
| 新艾米渡假會館 | 優惠欄含 emoji、兩個 `<br>`（三行） |

每個邊界只需要有一列具備，不需要單一列同時具備全部。Task 5 的測試各自針對對應的那一列。

```html
<table>
  <thead><tr><th>參與業者資訊</th><th>加碼優惠內容</th></tr></thead>
  <tbody>
    <tr>
      <td>
        <div class="fw-bold text-dark mb-1 h5">小魚的家民宿</div>
        <div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>新城村中正路23巷23號</div>
        <div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>-</div>
        <div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i>0935977060</div>
      </td>
      <td class="fs-7 fw-bold"></td>
    </tr>
    <tr>
      <td>
        <div class="fw-bold text-dark mb-1 h5">新南一二文創商行</div>
        <div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>中山路12號</div>
        <div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>03-3884466</div>
        <div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div>
      </td>
      <td class="fs-7 fw-bold">平日續住第二晚，折扣500元（限官網／電話訂房）</td>
    </tr>
    <tr>
      <td>
        <div class="fw-bold text-dark mb-1 h5">小琉球船屋特色民宿</div>
        <div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>中山路224號</div>
        <div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>08-8612239</div>
        <div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div>
      </td>
      <td class="fs-7 fw-bold">https://ship.jianjhu.com.tw/<br>如欲使用優惠方案，須透過官網訂房 &amp; 電話訂房</td>
    </tr>
    <tr>
      <td>
        <div class="fw-bold text-dark mb-1 h5">新艾米渡假會館</div>
        <div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>大埔路16號</div>
        <div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>08-8898377</div>
        <div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div>
      </td>
      <td class="fs-7 fw-bold">【2026 國旅補助】平日預訂免費延退 1 小時 ⏰🌿✨<br>透過國外訂房網皆不可使用補助-如 Agoda、Booking.com、Expedia 等<br>訂房必須透過官方LINE預訂@ohy7941p</td>
    </tr>
  </tbody>
</table>
```

- [ ] **Step 6: 建立 open data 樣本 fixture**

從真實 open data 取少量筆數，避免把 37MB 塞進 repo。建立 `tests/fixtures/opendata-sample.json`：

```json
{
  "UpdateTime": "2026-08-21T14:30:00+08:00",
  "UpdateInterval": "P1D",
  "Language": "zh-tw",
  "ProviderID": "A29000000G",
  "Hotels": [
    {
      "HotelID": "Hotel_A10007000H_000001",
      "HotelName": "長榮鳳凰酒店(礁溪)",
      "PositionLat": 24.8310015,
      "PositionLon": 121.7754478,
      "HotelStars": 0,
      "PostalAddress": { "City": "宜蘭縣", "Town": "礁溪鄉", "ZipCode": "262", "StreetAddress": "健康路77號" },
      "Telephones": [{ "Tel": "(03)9109988" }],
      "Images": [{ "URL": "https://example.invalid/a.jpg" }],
      "Facilities": [],
      "ServiceInfo": "無線網路,,,,,自行車友善旅宿",
      "ParkingSpaces": 120,
      "WebsiteURL": "https://www.evergreen-hotels.com/",
      "ReservationURLs": [],
      "TotalRooms": 229,
      "LowestPrice": 18260,
      "CeilingPrice": 40000
    },
    {
      "HotelID": "Hotel_A10008000H_000008",
      "HotelName": "思源居民宿",
      "PositionLat": 23.935199,
      "PositionLon": 120.970365,
      "HotelStars": 0,
      "PostalAddress": { "City": "南投縣", "Town": "埔里鎮", "ZipCode": "545", "StreetAddress": "131縣道3.5公里處" },
      "Telephones": [{ "Tel": "(049)2927101" }],
      "Images": [],
      "Facilities": [],
      "ServiceInfo": "無線網路,,,,,自行車友善旅宿",
      "ParkingSpaces": 0,
      "WebsiteURL": "",
      "ReservationURLs": [],
      "TotalRooms": 1,
      "LowestPrice": 2200,
      "CeilingPrice": 3600
    },
    {
      "HotelID": "Hotel_A63000000H_000123",
      "HotelName": "晶華酒店",
      "PositionLat": 25.0540668,
      "PositionLon": 121.5245789,
      "HotelStars": 5,
      "PostalAddress": { "City": "臺北市", "Town": "中山區", "ZipCode": "104", "StreetAddress": "中山北路二段39巷3號" },
      "Telephones": [{ "Tel": "(02)25238000" }],
      "Images": [{ "URL": "https://example.invalid/b.jpg" }],
      "Facilities": [],
      "ServiceInfo": "無線網路",
      "ParkingSpaces": 200,
      "WebsiteURL": "https://www.regenttaipei.com/",
      "ReservationURLs": [],
      "TotalRooms": 538,
      "LowestPrice": 16000,
      "CeilingPrice": 80000
    }
  ]
}
```

- [ ] **Step 7: 建立 lib/types.ts**

```ts
/** 業別。以官方活動名單的 CKIND 為準，不使用 open data 的 HotelClasses。 */
export type Kind = 'hotel' | 'bnb'

/** 官網列表單一列解析結果。此層還不知道自己屬於哪個縣市鄉鎮。 */
export type ScrapedRow = {
  name: string
  /** 官網原始地址，殘缺（無縣市鄉鎮），保留供查證 */
  addressFromOfficial: string
  tel: string[]
  /** 官網加碼優惠原文，已把 br 轉為換行、已解 HTML entity */
  promoRaw: string
}

/** 加上查詢條件後的爬取結果 */
export type ScrapedHotel = ScrapedRow & {
  city: string
  town: string
  kind: Kind
}

/** 從 open data 抽出的精簡欄位 */
export type OpenDataHotel = {
  hotelId: string
  name: string
  city: string
  town: string
  address: string
  lat: number | null
  lng: number | null
  stars: number
  priceLow: number | null
  priceHigh: number | null
  totalRooms: number | null
  facilities: string[]
  images: string[]
  websiteUrl: string | null
  reservationUrls: string[]
  tel: string[]
  parkingSpaces: number
}

export type PromoTag =
  | '官網訂房限定'
  | '電話訂房限定'
  | 'LINE訂房'
  | 'OTA不適用'
  | '第二晚加碼'
  | '免費延退'
  | '業者加碼補助'

/** 縣市詳細檔的單筆資料 */
export type HotelDetail = {
  id: string
  name: string
  city: string
  town: string
  address: string
  addressFromOfficial: string
  tel: string[]
  kind: Kind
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
  promoRaw: string
  promoTags: PromoTag[]
  isOffshore: boolean
  /** 車位數。open data 的 ParkingSpaces，是判斷有無停車位的主要依據。 */
  parkingSpaces: number
  /** join 是否成功。false 代表無經緯度，不上地圖。 */
  matched: boolean
}

/** 首次載入的輕量索引 */
export type IndexEntry = {
  id: string
  name: string
  city: string
  town: string
  kind: Kind
  lat: number | null
  lng: number | null
  stars: number
  priceLow: number | null
  priceHigh: number | null
  hasPromo: boolean
  isOffshore: boolean
  hasParking: boolean
}

export type Meta = {
  scrapedAt: string
  openDataUpdateTime: string
  totalHotels: number
  matchedCount: number
  unmatchedCount: number
  cityCounts: Record<string, number>
}
```

- [ ] **Step 8: 確認 typecheck 通過**

Run: `bun run typecheck`
Expected: 無錯誤輸出

- [ ] **Step 9: Commit**

```bash
# 依 Bun 版本，lockfile 可能是 bun.lock 或 bun.lockb
git add package.json tsconfig.json lib/types.ts tests/fixtures
git add bun.lock bun.lockb 2>/dev/null || true
git status --short
git commit -m "chore: 建立 Bun 專案骨架、型別定義與官網 HTML fixtures"
```

確認 `git status --short` 沒有列出 `index.ts` 或未預期的 `.gitignore` 變更。

---

### Task 2: 離島判定

**Files:**
- Create: `lib/subsidy/offshore.ts`
- Test: `lib/subsidy/offshore.test.ts`

**Interfaces:**
- Consumes: 無
- Produces: `isOffshore(city: string, town: string): boolean`

- [ ] **Step 1: 寫失敗的測試**

建立 `lib/subsidy/offshore.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { isOffshore } from './offshore'

describe('isOffshore', () => {
  it('should treat every town in 金門縣 as offshore', () => {
    const result = isOffshore('金門縣', '金城鎮')

    expect(result).toBe(true)
  })

  it('should treat every town in 連江縣 as offshore', () => {
    const result = isOffshore('連江縣', '南竿鄉')

    expect(result).toBe(true)
  })

  it('should treat every town in 澎湖縣 as offshore', () => {
    const result = isOffshore('澎湖縣', '馬公市')

    expect(result).toBe(true)
  })

  it('should treat 屏東縣琉球鄉 as offshore', () => {
    const result = isOffshore('屏東縣', '琉球鄉')

    expect(result).toBe(true)
  })

  it('should not treat other towns in 屏東縣 as offshore', () => {
    const result = isOffshore('屏東縣', '恆春鎮')

    expect(result).toBe(false)
  })

  it('should treat 臺東縣綠島鄉 as offshore', () => {
    const result = isOffshore('臺東縣', '綠島鄉')

    expect(result).toBe(true)
  })

  it('should treat 臺東縣蘭嶼鄉 as offshore', () => {
    const result = isOffshore('臺東縣', '蘭嶼鄉')

    expect(result).toBe(true)
  })

  it('should not treat other towns in 臺東縣 as offshore', () => {
    const result = isOffshore('臺東縣', '臺東市')

    expect(result).toBe(false)
  })

  it('should not treat a town name that only matches another county as offshore', () => {
    const result = isOffshore('宜蘭縣', '琉球鄉')

    expect(result).toBe(false)
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test lib/subsidy/offshore.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./offshore`

- [ ] **Step 3: 寫最小實作**

建立 `lib/subsidy/offshore.ts`：

```ts
/**
 * 離島判定。定義來源為觀光署活動 Q1-5：
 * 「離島地區（指金門縣、連江縣、澎湖縣、屏東縣琉球鄉、臺東縣綠島鄉及蘭嶼鄉）」
 *
 * 必須用 (city, town) 判定。屏東縣只有琉球鄉算，臺東縣只有綠島鄉與蘭嶼鄉算。
 * 判定錯誤會直接算錯折抵金額（第一晚差 200 元、第二晚差 300 元）。
 */
const OFFSHORE_CITIES: ReadonlySet<string> = new Set(['金門縣', '連江縣', '澎湖縣'])

const OFFSHORE_TOWNS: ReadonlySet<string> = new Set([
  '屏東縣|琉球鄉',
  '臺東縣|綠島鄉',
  '臺東縣|蘭嶼鄉',
])

export function isOffshore(city: string, town: string): boolean {
  if (OFFSHORE_CITIES.has(city)) {
    return true
  }

  return OFFSHORE_TOWNS.has(`${city}|${town}`)
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test lib/subsidy/offshore.test.ts`
Expected: PASS，9 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add lib/subsidy/offshore.ts lib/subsidy/offshore.test.ts
git commit -m "feat: 加入離島判定，依官方定義以縣市與鄉鎮共同判斷"
```

---

### Task 3: 折抵試算

**Files:**
- Create: `lib/subsidy/calc.ts`
- Test: `lib/subsidy/calc.test.ts`

**Interfaces:**
- Consumes: 無
- Produces:
  - `type SubsidyInput = { nightlyRate: number; isOffshore: boolean; nights: 1 | 2; hasBirthdayVoucher: boolean }`
  - `type NightBreakdown = { night: 1 | 2; rate: number; weekdayDiscount: number; birthdayDiscount: number; discount: number; paid: number }`
  - `type SubsidyBreakdown = { nights: NightBreakdown[]; totalDiscount: number; totalPaid: number }`
  - `calcSubsidy(input: SubsidyInput): SubsidyBreakdown`

- [ ] **Step 1: 寫失敗的測試**

建立 `lib/subsidy/calc.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { calcSubsidy } from './calc'

describe('calcSubsidy 平日住宿獎助', () => {
  it('should discount 800 on the first night in a general area', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 1, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(800)
    expect(result.totalPaid).toBe(2200)
  })

  it('should discount 800 then 1200 across two consecutive nights in a general area', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 2, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(2000)
    expect(result.totalPaid).toBe(4000)
  })

  it('should discount 1000 then 1500 across two consecutive nights offshore', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: true, nights: 2, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(2500)
    expect(result.totalPaid).toBe(3500)
  })

  it('should cap the discount at the actual room rate when the rate is lower', () => {
    const result = calcSubsidy({ nightlyRate: 700, isOffshore: false, nights: 1, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(700)
    expect(result.totalPaid).toBe(0)
  })

  it('should forfeit the second night amount when only one night is booked', () => {
    const oneNight = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 1, hasBirthdayVoucher: false })
    const twoNights = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 2, hasBirthdayVoucher: false })

    expect(oneNight.totalDiscount).toBe(800)
    expect(twoNights.totalDiscount - oneNight.totalDiscount).toBe(1200)
  })
})

describe('calcSubsidy 生日券疊加', () => {
  it('should add 1200 on top of the weekday subsidy when the rate is high enough', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(2000)
    expect(result.totalPaid).toBe(3000)
  })

  it('should never let one night total exceed the room rate', () => {
    const result = calcSubsidy({ nightlyRate: 1500, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(1500)
    expect(result.totalPaid).toBe(0)
  })

  it('should apply the birthday voucher to only one night', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: false, nights: 2, hasBirthdayVoucher: true })
    const nightsWithVoucher = result.nights.filter((n) => n.birthdayDiscount > 0)

    expect(nightsWithVoucher).toHaveLength(1)
    expect(result.totalDiscount).toBe(3200)
  })

  it('should reach the offshore maximum of 3700 across two nights', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: true, nights: 2, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(3700)
  })

  it('should place the birthday voucher on the night with the most headroom', () => {
    const result = calcSubsidy({ nightlyRate: 1300, isOffshore: false, nights: 2, hasBirthdayVoucher: true })
    const firstNight = result.nights[0]!
    const secondNight = result.nights[1]!

    expect(firstNight.weekdayDiscount).toBe(800)
    expect(secondNight.weekdayDiscount).toBe(1200)
    expect(firstNight.birthdayDiscount).toBe(500)
    expect(secondNight.birthdayDiscount).toBe(0)
  })

  it('should give no birthday discount when the weekday subsidy already covers the whole rate', () => {
    const result = calcSubsidy({ nightlyRate: 700, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(700)
    expect(result.nights[0]!.birthdayDiscount).toBe(0)
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test lib/subsidy/calc.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./calc`

- [ ] **Step 3: 寫最小實作**

建立 `lib/subsidy/calc.ts`：

```ts
/**
 * 折抵試算。規則來源為觀光署活動 Q1-4、Q1-5：
 *
 * 平日住宿獎助：一般地區第 1 晚上限 800、第 2 晚上限 1200；
 *               離島第 1 晚上限 1000、第 2 晚上限 1500。
 *               每人最多兩晚且須連續入住，未連住第 2 晚視為自願放棄。
 * 生日券：上限 1200，每人限使用一晚。
 * 硬上限：同一房同一晚的折抵總額不得超過該晚實際房價。
 */
const WEEKDAY_CAPS_GENERAL: readonly number[] = [800, 1200]
const WEEKDAY_CAPS_OFFSHORE: readonly number[] = [1000, 1500]
const BIRTHDAY_CAP = 1200

export type SubsidyInput = {
  nightlyRate: number
  isOffshore: boolean
  nights: 1 | 2
  hasBirthdayVoucher: boolean
}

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

function buildWeekdayNights(input: SubsidyInput): NightBreakdown[] {
  const caps = input.isOffshore ? WEEKDAY_CAPS_OFFSHORE : WEEKDAY_CAPS_GENERAL
  const nights: NightBreakdown[] = []

  for (let index = 0; index < input.nights; index += 1) {
    const cap = caps[index] ?? 0
    const weekdayDiscount = Math.min(input.nightlyRate, cap)

    nights.push({
      night: (index + 1) as 1 | 2,
      rate: input.nightlyRate,
      weekdayDiscount,
      birthdayDiscount: 0,
      discount: weekdayDiscount,
      paid: input.nightlyRate - weekdayDiscount,
    })
  }

  return nights
}

/** 生日券限一晚，放在剩餘空間最大的那晚以取得最佳折抵 */
function applyBirthdayVoucher(nights: NightBreakdown[]): NightBreakdown[] {
  let bestIndex = -1
  let bestValue = 0

  nights.forEach((night, index) => {
    const headroom = night.rate - night.weekdayDiscount
    const value = Math.min(BIRTHDAY_CAP, headroom)

    if (value > bestValue) {
      bestValue = value
      bestIndex = index
    }
  })

  if (bestIndex < 0) {
    return nights
  }

  return nights.map((night, index) => {
    if (index !== bestIndex) {
      return night
    }

    const discount = night.weekdayDiscount + bestValue

    return {
      ...night,
      birthdayDiscount: bestValue,
      discount,
      paid: night.rate - discount,
    }
  })
}

export function calcSubsidy(input: SubsidyInput): SubsidyBreakdown {
  const weekdayNights = buildWeekdayNights(input)
  const nights = input.hasBirthdayVoucher ? applyBirthdayVoucher(weekdayNights) : weekdayNights

  const totalDiscount = nights.reduce((sum, night) => sum + night.discount, 0)
  const totalPaid = nights.reduce((sum, night) => sum + night.paid, 0)

  return { nights, totalDiscount, totalPaid }
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test lib/subsidy/calc.test.ts`
Expected: PASS，11 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add lib/subsidy/calc.ts lib/subsidy/calc.test.ts
git commit -m "feat: 加入折抵試算，含離島級距、生日券疊加與不超過房價的硬上限"
```

---

### Task 4: 加碼優惠標籤解析

**Files:**
- Create: `lib/promo/tags.ts`
- Test: `lib/promo/tags.test.ts`

**Interfaces:**
- Consumes: `PromoTag` from `lib/types.ts`
- Produces: `parsePromoTags(promoRaw: string): PromoTag[]`

- [ ] **Step 1: 寫失敗的測試**

建立 `lib/promo/tags.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { parsePromoTags } from './tags'

describe('parsePromoTags', () => {
  it('should return no tags for empty text', () => {
    const result = parsePromoTags('')

    expect(result).toEqual([])
  })

  it('should tag official-site-only booking', () => {
    const result = parsePromoTags('如欲使用優惠方案，須透過官網訂房')

    expect(result).toContain('官網訂房限定')
  })

  it('should tag phone-only booking', () => {
    const result = parsePromoTags('平日需來電訂房，訂房專線 0968833008')

    expect(result).toContain('電話訂房限定')
  })

  it('should tag LINE booking', () => {
    const result = parsePromoTags('訂房必須透過官方LINE預訂@ohy7941p')

    expect(result).toContain('LINE訂房')
  })

  it('should tag OTA exclusion when foreign platforms are named', () => {
    const result = parsePromoTags('透過國外訂房網皆不可使用補助-如 Agoda、Booking.com、Expedia 等')

    expect(result).toContain('OTA不適用')
  })

  it('should tag OTA exclusion when stated generically', () => {
    const result = parsePromoTags('此優惠不適用平台訂房及旅行社訂房')

    expect(result).toContain('OTA不適用')
  })

  it('should tag a second-night bonus', () => {
    const result = parsePromoTags('平日續住第二晚，折扣500元')

    expect(result).toContain('第二晚加碼')
  })

  it('should tag free late checkout', () => {
    const result = parsePromoTags('平日預訂免費延退 1 小時')

    expect(result).toContain('免費延退')
  })

  it('should tag an operator top-up subsidy', () => {
    const result = parsePromoTags('第一晚：國旅補助800元,民宿加碼補助800元')

    expect(result).toContain('業者加碼補助')
  })

  it('should return multiple tags for text that states several conditions', () => {
    const result = parsePromoTags(
      '【2026 國旅補助】平日預訂免費延退 1 小時 ⏰🌿✨\n透過國外訂房網皆不可使用補助-如 Agoda、Booking.com 等\n訂房必須透過官方LINE預訂@ohy7941p',
    )

    expect(result).toEqual(expect.arrayContaining(['免費延退', 'OTA不適用', 'LINE訂房']))
  })

  it('should not produce duplicate tags when a keyword appears twice', () => {
    const result = parsePromoTags('須透過官網訂房。再次強調，限官網訂房。')
    const officialOnly = result.filter((tag) => tag === '官網訂房限定')

    expect(officialOnly).toHaveLength(1)
  })

  it('should keep tag order stable regardless of keyword position in the text', () => {
    const a = parsePromoTags('限官網訂房，且不適用 Agoda')
    const b = parsePromoTags('不適用 Agoda，且限官網訂房')

    expect(a).toEqual(b)
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test lib/promo/tags.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./tags`

- [ ] **Step 3: 寫最小實作**

建立 `lib/promo/tags.ts`：

```ts
import type { PromoTag } from '../types'

/**
 * 把官網「加碼優惠內容」的自由文字抽成可篩選的標籤。
 *
 * 這個解析一定會有漏抓與誤判，因為原文是業者自行填寫、含 emoji 與排版符號。
 * 因此 promoRaw 原文必須永遠保留並可在 UI 展開，標籤只用於篩選與快速掃視。
 */
const TAG_PATTERNS: ReadonlyArray<{ tag: PromoTag; pattern: RegExp }> = [
  { tag: '官網訂房限定', pattern: /官網|官方網站/ },
  { tag: '電話訂房限定', pattern: /電話訂房|訂房專線|來電訂房|電話預訂/ },
  { tag: 'LINE訂房', pattern: /LINE|Line\s*訂房|@[a-zA-Z0-9_-]{4,}/ },
  { tag: 'OTA不適用', pattern: /Agoda|Booking|Expedia|OTA|訂房平台不(適用|參加)|不適用平台訂房|訂房網站.{0,6}不/i },
  { tag: '第二晚加碼', pattern: /第二晚|第2晚|續住/ },
  { tag: '免費延退', pattern: /延後退房|延退/ },
  { tag: '業者加碼補助', pattern: /加碼補助|加碼折扣|加碼優惠金/ },
]

export function parsePromoTags(promoRaw: string): PromoTag[] {
  if (promoRaw.trim() === '') {
    return []
  }

  // 依 TAG_PATTERNS 的宣告順序輸出，讓相同語意的文字產生一致的標籤順序
  return TAG_PATTERNS.filter(({ pattern }) => pattern.test(promoRaw)).map(({ tag }) => tag)
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test lib/promo/tags.test.ts`
Expected: PASS，12 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add lib/promo/tags.ts lib/promo/tags.test.ts
git commit -m "feat: 加入加碼優惠標籤解析，原文永遠保留供 UI 展開"
```

---

### Task 5: 官網列表 HTML 解析器

官網 HTML 是機器產生且結構穩定，用正則解析即可，不需要引入 DOM 解析套件。

**注意這道安全網的範圍。** 官網若把列或名稱的結構整個改掉，解析會回 0 筆，由 Task 11
的健康檢查擋下。但「在既有欄位之間插入一個新欄位」不會讓筆數變 0，只會讓欄位錯位，
健康檢查看不到。因此三個聯絡欄位必須各自錨定到自己的圖示 class，不可依賴出現順序。

**Files:**
- Create: `scripts/scrape/parse.ts`
- Test: `scripts/scrape/parse.test.ts`

**Interfaces:**
- Consumes: `ScrapedRow` from `lib/types.ts`
- Produces:
  - `parseListing(html: string): ScrapedRow[]`
  - `decodeEntities(text: string): string`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/scrape/parse.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { decodeEntities, parseListing } from './parse'

const EDGE_CASES = await Bun.file('tests/fixtures/listing-edge-cases.html').text()
const JIAOXI = await Bun.file('tests/fixtures/listing-yilan-jiaoxi.html').text()

describe('decodeEntities', () => {
  it('should decode the entities that appear in official listings', () => {
    const result = decodeEntities('A &amp; B &quot;C&quot; &#39;D&#39; &lt;E&gt;&nbsp;F')

    expect(result).toBe('A & B "C" \'D\' <E> F')
  })

  it('should leave text without entities unchanged', () => {
    const result = decodeEntities('限官網訂房')

    expect(result).toBe('限官網訂房')
  })
})

describe('parseListing', () => {
  it('should parse every row in the edge-case fixture', () => {
    const result = parseListing(EDGE_CASES)

    expect(result).toHaveLength(4)
  })

  it('should treat a dash-only landline as no phone number', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.tel).toEqual(['0935977060'])
  })

  it('should keep the partial address exactly as the official site gives it', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.addressFromOfficial).toBe('新城村中正路23巷23號')
  })

  it('should return an empty promo string when the promo cell is empty', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.promoRaw).toBe('')
  })

  it('should keep the landline when the mobile field is empty', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新南一二文創商行')!

    expect(row.tel).toEqual(['03-3884466'])
  })

  it('should convert br tags in the promo cell into newlines', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新艾米渡假會館')!

    expect(row.promoRaw.split('\n')).toHaveLength(3)
  })

  it('should decode HTML entities inside the promo cell', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小琉球船屋特色民宿')!

    expect(row.promoRaw).toContain('官網訂房 & 電話訂房')
  })

  it('should preserve emoji in the promo cell', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新艾米渡假會館')!

    expect(row.promoRaw).toContain('⏰')
  })

  it('should parse a real official response into a non-empty list', () => {
    const result = parseListing(JIAOXI)

    expect(result.length).toBeGreaterThan(0)
    expect(result.length).toBeLessThan(100)
  })

  it('should give every parsed row a non-empty name', () => {
    const result = parseListing(JIAOXI)
    const withoutName = result.filter((row) => row.name === '')

    expect(withoutName).toEqual([])
  })

  it('should return an empty array when the markup no longer matches', () => {
    const result = parseListing('<html><body><p>維護中</p></body></html>')

    expect(result).toEqual([])
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/scrape/parse.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./parse`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/scrape/parse.ts`：

```ts
import type { ScrapedRow } from '../../lib/types'

const ROW_PATTERN = /<tr>\s*<td>(.*?)<\/td>\s*<td class="fs-7 fw-bold">(.*?)<\/td>\s*<\/tr>/gs
const NAME_PATTERN = /class="fw-bold text-dark mb-1 h5">(.*?)<\/div>/s
const FIELD_PATTERN = /me-1"><\/i>(.*?)<\/div>/gs

const ENTITIES: ReadonlyArray<[RegExp, string]> = [
  [/&nbsp;/g, ' '],
  [/&quot;/g, '"'],
  [/&#39;/g, "'"],
  [/&lt;/g, '<'],
  [/&gt;/g, '>'],
  [/&amp;/g, '&'],
]

export function decodeEntities(text: string): string {
  // &amp; 必須最後處理，否則 &amp;lt; 會被解成 < 而非 &lt;
  return ENTITIES.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text)
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

function toPlainText(html: string): string {
  return decodeEntities(stripTags(html)).trim()
}

/** 官網用 `-` 表示「沒有這支電話」 */
function isMissingPhone(value: string): boolean {
  return value === '' || value === '-'
}

function parsePromo(html: string): string {
  const withNewlines = html.replace(/<br\s*\/?>/gi, '\n')

  return decodeEntities(stripTags(withNewlines))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
}

function parseRow(infoCell: string, promoCell: string): ScrapedRow | null {
  const nameMatch = NAME_PATTERN.exec(infoCell)

  if (nameMatch === null) {
    return null
  }

  const name = toPlainText(nameMatch[1] ?? '')

  if (name === '') {
    return null
  }

  const fields = [...infoCell.matchAll(FIELD_PATTERN)].map((match) => toPlainText(match[1] ?? ''))
  const [addressFromOfficial = '', landline = '', mobile = ''] = fields
  const tel = [landline, mobile].filter((value) => !isMissingPhone(value))

  return {
    name,
    addressFromOfficial,
    tel,
    promoRaw: parsePromo(promoCell),
  }
}

export function parseListing(html: string): ScrapedRow[] {
  const rows: ScrapedRow[] = []

  for (const match of html.matchAll(ROW_PATTERN)) {
    const row = parseRow(match[1] ?? '', match[2] ?? '')

    if (row !== null) {
      rows.push(row)
    }
  }

  return rows
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/scrape/parse.test.ts`
Expected: PASS，13 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/scrape/parse.ts scripts/scrape/parse.test.ts
git commit -m "feat: 加入官網列表 HTML 解析器，處理殘缺地址與自由文字優惠欄"
```

---

### Task 6: 行政區清單解析

**Files:**
- Create: `scripts/scrape/districts.ts`
- Test: `scripts/scrape/districts.test.ts`

**Interfaces:**
- Consumes: 無
- Produces:
  - `parseDistricts(html: string): string[]`
  - `CITIES: readonly string[]`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/scrape/districts.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { CITIES, parseDistricts } from './districts'

const YILAN = await Bun.file('tests/fixtures/districts-yilan.html').text()

describe('CITIES', () => {
  it('should list all 22 counties and cities that the official form offers', () => {
    expect(CITIES).toHaveLength(22)
  })

  it('should use the official spelling 臺 rather than 台', () => {
    const withWrongForm = CITIES.filter((city) => city.startsWith('台'))

    expect(withWrongForm).toEqual([])
  })
})

describe('parseDistricts', () => {
  it('should extract district names from the official response', () => {
    const result = parseDistricts(YILAN)

    expect(result).toContain('礁溪鄉')
    expect(result).toContain('宜蘭市')
  })

  it('should drop the placeholder option', () => {
    const result = parseDistricts(YILAN)

    expect(result).not.toContain('請選擇')
    expect(result).not.toContain('')
  })

  it('should not return duplicates', () => {
    const result = parseDistricts(YILAN)

    expect(new Set(result).size).toBe(result.length)
  })

  it('should return an empty array when the markup no longer matches', () => {
    const result = parseDistricts('<html><body>維護中</body></html>')

    expect(result).toEqual([])
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/scrape/districts.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./districts`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/scrape/districts.ts`：

```ts
/**
 * 官方表單的縣市清單，順序與官網 select 一致。
 * 使用官方寫法「臺」而非「台」，因為查詢參數必須與官網完全相符。
 */
export const CITIES: readonly string[] = [
  '新北市',
  '臺北市',
  '桃園市',
  '臺中市',
  '臺南市',
  '高雄市',
  '宜蘭縣',
  '新竹縣',
  '苗栗縣',
  '彰化縣',
  '南投縣',
  '雲林縣',
  '嘉義縣',
  '屏東縣',
  '臺東縣',
  '花蓮縣',
  '澎湖縣',
  '基隆市',
  '新竹市',
  '嘉義市',
  '金門縣',
  '連江縣',
]

const OPTION_PATTERN = /o\.value\s*=\s*"([^"]*)"/g
const PLACEHOLDER = '請選擇'

/**
 * getCode.jsp 回傳的是一段 JavaScript，用 `o.value = "礁溪鄉";` 逐一新增 option。
 * 這裡直接抽出這些字串值。
 */
export function parseDistricts(html: string): string[] {
  const names = [...html.matchAll(OPTION_PATTERN)]
    .map((match) => (match[1] ?? '').trim())
    .filter((name) => name !== '' && name !== PLACEHOLDER)

  return [...new Set(names)]
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/scrape/districts.test.ts`
Expected: PASS，6 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/scrape/districts.ts scripts/scrape/districts.test.ts
git commit -m "feat: 加入行政區清單解析與官方縣市常數"
```

---

### Task 7: 併發控制與重試工具

**Files:**
- Create: `scripts/util/concurrency.ts`
- Create: `scripts/util/retry.ts`
- Test: `scripts/util/concurrency.test.ts`
- Test: `scripts/util/retry.test.ts`

**Interfaces:**
- Consumes: 無
- Produces:
  - `mapWithConcurrency<T, R>(items: readonly T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]>`
  - `MAX_ATTEMPTS = 3`
  - `withRetry<T>(operation: () => Promise<T>, options?: { attempts?: number; backoffMs?: number }): Promise<T>`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/util/concurrency.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { mapWithConcurrency } from './concurrency'

describe('mapWithConcurrency', () => {
  it('should return results in input order', async () => {
    const items = [30, 10, 20]

    const result = await mapWithConcurrency(items, 3, async (ms) => {
      await Bun.sleep(ms)
      return ms
    })

    expect(result).toEqual([30, 10, 20])
  })

  it('should never run more workers than the limit at once', async () => {
    let active = 0
    let peak = 0
    const items = [1, 2, 3, 4, 5, 6, 7, 8]

    await mapWithConcurrency(items, 3, async (item) => {
      active += 1
      peak = Math.max(peak, active)
      await Bun.sleep(5)
      active -= 1
      return item
    })

    expect(peak).toBe(3)
  })

  it('should pass the original index to the worker', async () => {
    const items = ['a', 'b', 'c']

    const result = await mapWithConcurrency(items, 2, async (item, index) => `${index}:${item}`)

    expect(result).toEqual(['0:a', '1:b', '2:c'])
  })

  it('should return an empty array for empty input', async () => {
    const result = await mapWithConcurrency([], 3, async (item) => item)

    expect(result).toEqual([])
  })

  it('should reject when a worker throws', async () => {
    const items = [1, 2, 3]

    const promise = mapWithConcurrency(items, 2, async (item) => {
      if (item === 2) {
        throw new Error('boom')
      }
      return item
    })

    await expect(promise).rejects.toThrow('boom')
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/util/concurrency.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./concurrency`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/util/concurrency.ts`：

```ts
/**
 * 以固定併發數處理清單，回傳與輸入同順序的結果。
 * 用於限制對官網的同時請求數（爬取禮節）。
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await worker(items[index]!, index)
    }
  }

  const workerCount = Math.min(Math.max(limit, 1), items.length)
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

  return results
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/util/concurrency.test.ts`
Expected: PASS，5 個測試全部通過

- [ ] **Step 5: 寫重試工具的失敗測試**

spec §12 要求「官網某次查詢逾時 → 重試 3 次，仍失敗則整個 job fail」。

建立 `scripts/util/retry.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { MAX_ATTEMPTS, withRetry } from './retry'

describe('withRetry', () => {
  it('should return the result without retrying when the first attempt succeeds', async () => {
    let calls = 0

    const result = await withRetry(async () => {
      calls += 1
      return 'ok'
    })

    expect(result).toBe('ok')
    expect(calls).toBe(1)
  })

  it('should retry and succeed on a later attempt', async () => {
    let calls = 0

    const result = await withRetry(
      async () => {
        calls += 1
        if (calls < 3) {
          throw new Error('timeout')
        }
        return 'ok'
      },
      { backoffMs: 0 },
    )

    expect(result).toBe('ok')
    expect(calls).toBe(3)
  })

  it('should stop after the maximum number of attempts', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new Error('timeout')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('timeout')
    expect(calls).toBe(MAX_ATTEMPTS)
  })

  it('should surface the last error so the job fails with a real reason', async () => {
    const promise = withRetry(
      async () => {
        throw new Error('官網回應 503')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('官網回應 503')
  })

  it('should honour a custom attempt count', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new Error('timeout')
      },
      { attempts: 2, backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('timeout')
    expect(calls).toBe(2)
  })
})
```

- [ ] **Step 6: 執行測試確認失敗**

Run: `bun test scripts/util/retry.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./retry`

- [ ] **Step 7: 寫重試工具實作**

建立 `scripts/util/retry.ts`：

```ts
/** spec §12：官網查詢逾時重試 3 次，仍失敗則讓整個 job fail */
export const MAX_ATTEMPTS = 3

const DEFAULT_BACKOFF_MS = 1000

/**
 * 重試包裝。逐次遞增等待時間，避免在官網暫時異常時連續猛打。
 * 用盡次數後拋出最後一次的錯誤，讓呼叫端看到真正的原因。
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: { attempts?: number; backoffMs?: number } = {},
): Promise<T> {
  const attempts = options.attempts ?? MAX_ATTEMPTS
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS
  let lastError: unknown = new Error('withRetry 未執行任何嘗試')

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error

      if (attempt < attempts && backoffMs > 0) {
        await Bun.sleep(backoffMs * attempt)
      }
    }
  }

  throw lastError
}
```

- [ ] **Step 8: 執行測試確認通過**

Run: `bun test scripts/util/retry.test.ts`
Expected: PASS，5 個測試全部通過

- [ ] **Step 9: Commit**

```bash
git add scripts/util/concurrency.ts scripts/util/concurrency.test.ts scripts/util/retry.ts scripts/util/retry.test.ts
git commit -m "feat: 加入併發控制與重試工具，限制同時請求數並容忍官網暫時異常"
```

---

### Task 8: 爬取編排與 100 筆守門員

**Files:**
- Create: `scripts/scrape/crawl.ts`
- Test: `scripts/scrape/crawl.test.ts`

**Interfaces:**
- Consumes: `parseListing` from `scripts/scrape/parse.ts`、`parseDistricts` 與 `CITIES` from `scripts/scrape/districts.ts`、`mapWithConcurrency` from `scripts/util/concurrency.ts`、`withRetry` from `scripts/util/retry.ts`、`ScrapedHotel` from `lib/types.ts`
- Produces:
  - `type Fetcher = (url: string, body: URLSearchParams) => Promise<string>`
  - `type CrawlQuery = { city: string; town: string; kind: Kind }`
  - `TruncatedResultError` class，屬性 `query: CrawlQuery`、`count: number`
  - `RESULT_LIMIT = 100`
  - `crawlQuery(fetcher: Fetcher, query: CrawlQuery): Promise<ScrapedHotel[]>`
  - `crawlAll(fetcher: Fetcher, options?: { concurrency?: number }): Promise<ScrapedHotel[]>`
  - `createHttpFetcher(delayMs: number): Fetcher`

**注意：** delay 與重試都屬於 fetcher 的職責，`crawlAll` 只負責編排與併發，因此它的 options 只有 `concurrency`。

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/scrape/crawl.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { CITIES } from './districts'
import { RESULT_LIMIT, TruncatedResultError, crawlAll, crawlQuery } from './crawl'

const EDGE_CASES = await Bun.file('tests/fixtures/listing-edge-cases.html').text()
const DISTRICTS_YILAN = await Bun.file('tests/fixtures/districts-yilan.html').text()

function buildTruncatedHtml(count: number): string {
  const row = `<tr><td><div class="fw-bold text-dark mb-1 h5">旅宿</div><div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>路1號</div><div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>02-1234567</div><div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div></td><td class="fs-7 fw-bold"></td></tr>`

  return `<table><tbody>${row.repeat(count)}</tbody></table>`
}

describe('crawlQuery', () => {
  it('should attach city, town and kind to every parsed row', async () => {
    const fetcher = async () => EDGE_CASES

    const result = await crawlQuery(fetcher, { city: '宜蘭縣', town: '礁溪鄉', kind: 'bnb' })

    expect(result).toHaveLength(4)
    expect(result[0]!.city).toBe('宜蘭縣')
    expect(result[0]!.town).toBe('礁溪鄉')
    expect(result[0]!.kind).toBe('bnb')
  })

  it('should send the official form field names', async () => {
    let sent: URLSearchParams | null = null
    const fetcher = async (_url: string, body: URLSearchParams) => {
      sent = body
      return EDGE_CASES
    }

    await crawlQuery(fetcher, { city: '臺北市', town: '中山區', kind: 'hotel' })

    expect(sent!.get('CITY')).toBe('臺北市')
    expect(sent!.get('TOWN')).toBe('中山區')
    expect(sent!.get('CKIND')).toBe('0')
    expect(sent!.get('TRA003002')).toBe('')
  })

  it('should map the bnb kind to CKIND 2', async () => {
    let sent: URLSearchParams | null = null
    const fetcher = async (_url: string, body: URLSearchParams) => {
      sent = body
      return EDGE_CASES
    }

    await crawlQuery(fetcher, { city: '宜蘭縣', town: '礁溪鄉', kind: 'bnb' })

    expect(sent!.get('CKIND')).toBe('2')
  })

  it('should throw TruncatedResultError when the response returns exactly the limit', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT)

    const promise = crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })

    await expect(promise).rejects.toBeInstanceOf(TruncatedResultError)
  })

  it('should include the offending query in the truncation error', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT)

    try {
      await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })
      throw new Error('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(TruncatedResultError)
      const truncation = error as TruncatedResultError
      expect(truncation.query.city).toBe('臺南市')
      expect(truncation.query.town).toBe('中西區')
      expect(truncation.count).toBe(RESULT_LIMIT)
    }
  })

  it('should accept a response with one row below the limit', async () => {
    const fetcher = async () => buildTruncatedHtml(RESULT_LIMIT - 1)

    const result = await crawlQuery(fetcher, { city: '臺南市', town: '中西區', kind: 'hotel' })

    expect(result).toHaveLength(RESULT_LIMIT - 1)
  })

  it('should return an empty list without throwing when a district has no participants', async () => {
    const fetcher = async () => '<table><tbody></tbody></table>'

    const result = await crawlQuery(fetcher, { city: '雲林縣', town: '斗六市', kind: 'hotel' })

    expect(result).toEqual([])
  })
})

describe('crawlAll', () => {
  it('should query every city, district and kind combination', async () => {
    const calls: URLSearchParams[] = []
    const fetcher = async (url: string, body: URLSearchParams) => {
      calls.push(body)
      if (url.includes('getCode')) {
        return DISTRICTS_YILAN
      }
      return '<table><tbody></tbody></table>'
    }

    await crawlAll(fetcher, { concurrency: 4 })

    const districtCalls = calls.filter((body) => body.get('selkind') === 'TOWN')
    const listingCalls = calls.filter((body) => body.get('CITY') !== null)

    expect(districtCalls).toHaveLength(22)
    expect(listingCalls.length).toBeGreaterThan(22)
  })

  it('should deduplicate a hotel listed twice within one response', async () => {
    const duplicatedRow =
      '<tr><td><div class="fw-bold text-dark mb-1 h5">重複旅宿</div>' +
      '<div class="small text-muted mb-1"><i class="fas fa-map-marker-alt me-1"></i>溫泉路1號</div>' +
      '<div class="small text-muted mb-1"><i class="fas fa-phone-alt me-1"></i>03-9881234</div>' +
      '<div class="small text-muted mb-1"><i class="fa-solid fa-mobile-screen-button me-1"></i></div>' +
      '</td><td class="fs-7 fw-bold"></td></tr>'
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return `<table><tbody>${duplicatedRow.repeat(2)}</tbody></table>`
    }

    const result = await crawlAll(fetcher, { concurrency: 4 })
    const keys = result.map((hotel) => `${hotel.city}|${hotel.town}|${hotel.kind}|${hotel.name}`)

    // 每個縣市 × 每個業別各回兩列相同旅宿，去重後只留一筆
    expect(result).toHaveLength(CITIES.length * 2)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('should keep a hotel and a bnb that share a name in the same town', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return EDGE_CASES
    }

    const result = await crawlAll(fetcher, { concurrency: 4 })
    const shared = result.filter((hotel) => hotel.name === '小魚的家民宿' && hotel.city === '宜蘭縣')
    const kinds = shared.map((hotel) => hotel.kind).sort()

    // 業別是去重鍵的一部分：同名但業別不同是兩筆不同的合法登記，不可合併
    expect(kinds).toEqual(['bnb', 'hotel'])
  })

  it('should propagate a truncation error instead of silently accepting partial data', async () => {
    const fetcher = async (url: string) => {
      if (url.includes('getCode')) {
        return '<script>o.value = "礁溪鄉";</script>'
      }
      return buildTruncatedHtml(RESULT_LIMIT)
    }

    const promise = crawlAll(fetcher, { concurrency: 2 })

    await expect(promise).rejects.toBeInstanceOf(TruncatedResultError)
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/scrape/crawl.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./crawl`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/scrape/crawl.ts`：

```ts
import type { Kind, ScrapedHotel } from '../../lib/types'
import { mapWithConcurrency } from '../util/concurrency'
import { withRetry } from '../util/retry'
import { CITIES, parseDistricts } from './districts'
import { parseListing } from './parse'

const LISTING_URL = 'https://taiwantravel.tad.gov.tw/web_page/Subsidyindustry.jsp'
const DISTRICT_URL = 'https://taiwantravel.tad.gov.tw/web_script/getCode.jsp'

/** 官網硬性上限。回傳筆數達到此值就代表結果被截斷。 */
export const RESULT_LIMIT = 100

const KIND_TO_CKIND: Record<Kind, string> = { hotel: '0', bnb: '2' }
const KINDS: readonly Kind[] = ['hotel', 'bnb']

const USER_AGENT =
  'tw-accommodation-subsidy-finder/1.0 (非官方國旅補助旅宿查詢站；每日一次；問題請開 GitHub issue)'

export type Fetcher = (url: string, body: URLSearchParams) => Promise<string>

export type CrawlQuery = {
  city: string
  town: string
  kind: Kind
}

/**
 * 查詢回傳筆數達到官網上限，代表結果仍被截斷。
 * 這種情況必須讓整個 job 失敗，不可靜默接受不完整資料。
 */
export class TruncatedResultError extends Error {
  constructor(
    readonly query: CrawlQuery,
    readonly count: number,
  ) {
    super(
      `查詢 ${query.city} ${query.town} (${query.kind}) 回傳 ${count} 筆，已達官網上限 ${RESULT_LIMIT}，資料仍被截斷`,
    )
    this.name = 'TruncatedResultError'
  }
}

export function createHttpFetcher(delayMs: number): Fetcher {
  return async (url, body) => {
    if (delayMs > 0) {
      await Bun.sleep(delayMs)
    }

    // 每個請求各自重試，逾時或 5xx 不會直接讓整批爬取失敗
    return withRetry(async () => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
        },
        body,
      })

      if (!response.ok) {
        throw new Error(`${url} 回應 ${response.status}`)
      }

      return response.text()
    })
  }
}

export async function crawlQuery(fetcher: Fetcher, query: CrawlQuery): Promise<ScrapedHotel[]> {
  const body = new URLSearchParams({
    CITY: query.city,
    TOWN: query.town,
    CKIND: KIND_TO_CKIND[query.kind],
    TRA003002: '',
  })

  const html = await fetcher(LISTING_URL, body)
  const rows = parseListing(html)

  if (rows.length >= RESULT_LIMIT) {
    throw new TruncatedResultError(query, rows.length)
  }

  return rows.map((row) => ({ ...row, city: query.city, town: query.town, kind: query.kind }))
}

async function fetchDistricts(fetcher: Fetcher, city: string): Promise<string[]> {
  const body = new URLSearchParams({
    selkind: 'TOWN',
    selvalue1: city,
    selvalue2: '',
    outobj: 'form1.TOWN',
  })

  return parseDistricts(await fetcher(DISTRICT_URL, body))
}

/**
 * 去重鍵包含業別。一家旅宿在政府登記上只會有一種業別，所以同名同鄉鎮但業別不同
 * 是兩筆不同的合法登記，不可合併。這道去重真正防的是同一次回應裡出現重複列。
 */
function dedupe(hotels: readonly ScrapedHotel[]): ScrapedHotel[] {
  const seen = new Set<string>()

  return hotels.filter((hotel) => {
    const key = `${hotel.city}|${hotel.town}|${hotel.kind}|${hotel.name}`

    if (seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

export async function crawlAll(
  fetcher: Fetcher,
  options: { concurrency?: number } = {},
): Promise<ScrapedHotel[]> {
  const concurrency = options.concurrency ?? 3

  const districtsByCity = await mapWithConcurrency(CITIES, concurrency, async (city) => ({
    city,
    towns: await fetchDistricts(fetcher, city),
  }))

  const queries: CrawlQuery[] = districtsByCity.flatMap(({ city, towns }) =>
    towns.flatMap((town) => KINDS.map((kind) => ({ city, town, kind }))),
  )

  const batches = await mapWithConcurrency(queries, concurrency, (query) => crawlQuery(fetcher, query))

  return dedupe(batches.flat())
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/scrape/crawl.test.ts`
Expected: PASS，11 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/scrape/crawl.ts scripts/scrape/crawl.test.ts
git commit -m "feat: 加入爬取編排與 100 筆守門員，截斷即失敗不吞資料"
```

---

### Task 9: open data 下載與正規化

**Files:**
- Create: `scripts/opendata/normalize.ts`
- Create: `scripts/opendata/fetch.ts`
- Test: `scripts/opendata/normalize.test.ts`

**Interfaces:**
- Consumes: `OpenDataHotel` from `lib/types.ts`
- Produces:
  - `normalizeOpenData(raw: unknown): { updateTime: string; hotels: OpenDataHotel[] }`
  - `fetchOpenData(): Promise<{ updateTime: string; hotels: OpenDataHotel[] }>`
  - `OPEN_DATA_URL`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/opendata/normalize.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { normalizeOpenData } from './normalize'

const SAMPLE = await Bun.file('tests/fixtures/opendata-sample.json').json()

describe('normalizeOpenData', () => {
  it('should return every hotel in the payload', () => {
    const result = normalizeOpenData(SAMPLE)

    expect(result.hotels).toHaveLength(3)
  })

  it('should carry the payload update time', () => {
    const result = normalizeOpenData(SAMPLE)

    expect(result.updateTime).toBe('2026-08-21T14:30:00+08:00')
  })

  it('should map coordinates to lat and lng', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.lat).toBe(25.0540668)
    expect(hotel.lng).toBe(121.5245789)
  })

  it('should build a full address from city, town and street', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should flatten telephone objects into strings', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.tel).toEqual(['(02)25238000'])
  })

  it('should flatten image objects into URL strings', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '晶華酒店')!

    expect(hotel.images).toEqual(['https://example.invalid/b.jpg'])
  })

  it('should return an empty image list when the hotel has no photos', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.images).toEqual([])
  })

  it('should split ServiceInfo into facilities and drop empty entries', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.facilities).toEqual(['無線網路', '自行車友善旅宿'])
  })

  it('should turn an empty website URL into null', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.websiteUrl).toBeNull()
  })

  it('should keep prices as numbers', () => {
    const result = normalizeOpenData(SAMPLE)
    const hotel = result.hotels.find((h) => h.name === '思源居民宿')!

    expect(hotel.priceLow).toBe(2200)
    expect(hotel.priceHigh).toBe(3600)
  })

  it('should throw when the payload has no Hotels array', () => {
    expect(() => normalizeOpenData({ UpdateTime: 'x' })).toThrow()
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/opendata/normalize.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./normalize`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/opendata/normalize.ts`：

```ts
import type { OpenDataHotel } from '../../lib/types'

type RawAddress = {
  City?: string
  Town?: string
  StreetAddress?: string
}

type RawHotel = {
  HotelID?: string
  HotelName?: string
  PositionLat?: number | null
  PositionLon?: number | null
  HotelStars?: number
  PostalAddress?: RawAddress | null
  Telephones?: Array<{ Tel?: string }> | null
  Images?: Array<{ URL?: string }> | null
  ServiceInfo?: string | null
  ParkingSpaces?: number | null
  WebsiteURL?: string | null
  ReservationURLs?: Array<{ URL?: string }> | string[] | null
  TotalRooms?: number | null
  LowestPrice?: number | null
  CeilingPrice?: number | null
}

function toNullableString(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim()

  return trimmed === '' ? null : trimmed
}

function toNullableNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function toReservationUrls(value: RawHotel['ReservationURLs']): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => (typeof entry === 'string' ? entry : entry.URL ?? ''))
    .map((url) => url.trim())
    .filter((url) => url !== '')
}

/** ServiceInfo 是逗號分隔字串，且常含空欄位，例如「無線網路,,,,,自行車友善旅宿」 */
function toFacilities(serviceInfo: string | null | undefined): string[] {
  return (serviceInfo ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
}

function toHotel(raw: RawHotel): OpenDataHotel {
  const address = raw.PostalAddress ?? {}
  const city = (address.City ?? '').trim()
  const town = (address.Town ?? '').trim()
  const street = (address.StreetAddress ?? '').trim()

  return {
    hotelId: (raw.HotelID ?? '').trim(),
    name: (raw.HotelName ?? '').trim(),
    city,
    town,
    address: `${city}${town}${street}`,
    lat: toNullableNumber(raw.PositionLat),
    lng: toNullableNumber(raw.PositionLon),
    stars: raw.HotelStars ?? 0,
    priceLow: toNullableNumber(raw.LowestPrice),
    priceHigh: toNullableNumber(raw.CeilingPrice),
    totalRooms: toNullableNumber(raw.TotalRooms),
    facilities: toFacilities(raw.ServiceInfo),
    images: (raw.Images ?? [])
      .map((image) => (image.URL ?? '').trim())
      .filter((url) => url !== ''),
    websiteUrl: toNullableString(raw.WebsiteURL),
    reservationUrls: toReservationUrls(raw.ReservationURLs),
    tel: (raw.Telephones ?? [])
      .map((phone) => (phone.Tel ?? '').trim())
      .filter((tel) => tel !== ''),
    parkingSpaces: raw.ParkingSpaces ?? 0,
  }
}

export function normalizeOpenData(raw: unknown): { updateTime: string; hotels: OpenDataHotel[] } {
  const payload = raw as { UpdateTime?: string; Hotels?: RawHotel[] }

  if (!Array.isArray(payload.Hotels)) {
    throw new Error('open data payload 缺少 Hotels 陣列，格式可能已變更')
  }

  return {
    updateTime: payload.UpdateTime ?? '',
    hotels: payload.Hotels.map(toHotel),
  }
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/opendata/normalize.test.ts`
Expected: PASS，11 個測試全部通過

- [ ] **Step 5: 寫下載與解壓實作**

建立 `scripts/opendata/fetch.ts`。此檔為薄薄的 IO 層，邏輯都在 `normalize.ts`，因此不寫單元測試，改由 Task 13 的整體執行驗證。

```ts
import { unzipSync } from 'fflate'
import type { OpenDataHotel } from '../../lib/types'
import { normalizeOpenData } from './normalize'

export const OPEN_DATA_URL =
  'https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Hotel-json.zip'

const ENTRY_NAME = 'HotelList.json'

export async function fetchOpenData(): Promise<{ updateTime: string; hotels: OpenDataHotel[] }> {
  const response = await fetch(OPEN_DATA_URL)

  if (!response.ok) {
    throw new Error(`open data 下載失敗，HTTP ${response.status}`)
  }

  const zip = unzipSync(new Uint8Array(await response.arrayBuffer()))
  const entry = zip[ENTRY_NAME]

  if (entry === undefined) {
    throw new Error(`open data zip 缺少 ${ENTRY_NAME}`)
  }

  // 檔案帶 BOM，需先移除才能 JSON.parse
  const text = new TextDecoder('utf-8').decode(entry).replace(/^﻿/, '')

  return normalizeOpenData(JSON.parse(text))
}
```

- [ ] **Step 6: 確認 typecheck 通過**

Run: `bun run typecheck`
Expected: 無錯誤輸出

- [ ] **Step 7: Commit**

```bash
git add scripts/opendata/normalize.ts scripts/opendata/normalize.test.ts scripts/opendata/fetch.ts
git commit -m "feat: 加入 open data 下載解壓與欄位正規化"
```

---

### Task 10: 比對合併

**Files:**
- Create: `scripts/join/match.ts`
- Test: `scripts/join/match.test.ts`

**Interfaces:**
- Consumes: `ScrapedHotel`、`OpenDataHotel`、`HotelDetail` from `lib/types.ts`；`isOffshore` from `lib/subsidy/offshore.ts`；`parsePromoTags` from `lib/promo/tags.ts`
- Produces:
  - `normalizeName(name: string): string`
  - `normalizePhone(tel: string): string`
  - `joinHotels(scraped: readonly ScrapedHotel[], openData: readonly OpenDataHotel[]): HotelDetail[]`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/join/match.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { OpenDataHotel, ScrapedHotel } from '../../lib/types'
import { joinHotels, normalizeName, normalizePhone } from './match'

function buildScraped(overrides: Partial<ScrapedHotel> = {}): ScrapedHotel {
  return {
    name: '晶華酒店',
    addressFromOfficial: '中山北路二段39巷3號',
    tel: ['(02)25238000'],
    promoRaw: '',
    city: '臺北市',
    town: '中山區',
    kind: 'hotel',
    ...overrides,
  }
}

function buildOpenData(overrides: Partial<OpenDataHotel> = {}): OpenDataHotel {
  return {
    hotelId: 'Hotel_A63000000H_000123',
    name: '晶華酒店',
    city: '臺北市',
    town: '中山區',
    address: '臺北市中山區中山北路二段39巷3號',
    lat: 25.0540668,
    lng: 121.5245789,
    stars: 5,
    priceLow: 16000,
    priceHigh: 80000,
    totalRooms: 538,
    facilities: ['無線網路'],
    images: ['https://example.invalid/b.jpg'],
    websiteUrl: 'https://www.regenttaipei.com/',
    reservationUrls: [],
    tel: ['(02)25238000'],
    parkingSpaces: 200,
    ...overrides,
  }
}

describe('normalizeName', () => {
  it('should strip spaces, full-width spaces, parentheses and hyphens', () => {
    const result = normalizeName('長榮鳳凰酒店 (礁溪)　- A')

    expect(result).toBe('長榮鳳凰酒店礁溪A')
  })

  it('should strip full-width parentheses too', () => {
    const result = normalizeName('天閣酒店（台北林森）')

    expect(result).toBe('天閣酒店台北林森')
  })
})

describe('normalizePhone', () => {
  it('should keep digits only', () => {
    const result = normalizePhone('(02)2523-8000')

    expect(result).toBe('0225238000')
  })

  it('should return an empty string when there are no digits', () => {
    const result = normalizePhone('-')

    expect(result).toBe('')
  })
})

describe('joinHotels', () => {
  it('should match on name, city and town', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should take the id from open data when matched', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.id).toBe('Hotel_A63000000H_000123')
  })

  it('should keep the kind from the scraped source rather than open data', () => {
    const scraped = buildScraped({ kind: 'bnb' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.kind).toBe('bnb')
  })

  it('should match when only the name differs by decorative characters', () => {
    const scraped = buildScraped({ name: '晶華酒店 ' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.matched).toBe(true)
  })

  it('should fall back to name and city when the town differs', () => {
    const openData = buildOpenData({ town: '大同區' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matched).toBe(true)
  })

  it('should fall back to phone number when the name differs', () => {
    const openData = buildOpenData({ name: '晶華大飯店' })

    const result = joinHotels([buildScraped()], [openData])

    expect(result[0]!.matched).toBe(true)
    expect(result[0]!.lat).toBe(25.0540668)
  })

  it('should still include a hotel that matches nothing', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result).toHaveLength(1)
    expect(result[0]!.matched).toBe(false)
  })

  it('should leave coordinates null for an unmatched hotel', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.lat).toBeNull()
    expect(result[0]!.lng).toBeNull()
  })

  it('should give an unmatched hotel a stable id derived from its identity', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const first = joinHotels([scraped], [])
    const second = joinHotels([scraped], [])

    expect(first[0]!.id).toBe(second[0]!.id)
    expect(first[0]!.id).toStartWith('unmatched-')
  })

  it('should preserve the official partial address alongside the open data address', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.addressFromOfficial).toBe('中山北路二段39巷3號')
    expect(result[0]!.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should fall back to the official partial address when unmatched', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.address).toBe('臺北市中山區中山北路二段39巷3號')
  })

  it('should mark offshore hotels using city and town', () => {
    const scraped = buildScraped({ name: '小琉球船屋特色民宿', city: '屏東縣', town: '琉球鄉', kind: 'bnb', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.isOffshore).toBe(true)
  })

  it('should not mark a non-offshore town in 屏東縣 as offshore', () => {
    const scraped = buildScraped({ name: '恆春旅宿', city: '屏東縣', town: '恆春鎮', kind: 'bnb', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.isOffshore).toBe(false)
  })

  it('should attach promo tags parsed from the promo text', () => {
    const scraped = buildScraped({ promoRaw: '須透過官網訂房' })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.promoTags).toContain('官網訂房限定')
  })

  it('should keep the promo raw text untouched', () => {
    const promoRaw = '【優惠】免費延退 1 小時 ⏰\n限官網訂房'
    const scraped = buildScraped({ promoRaw })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.promoRaw).toBe(promoRaw)
  })

  it('should carry the parking space count from open data', () => {
    const result = joinHotels([buildScraped()], [buildOpenData()])

    expect(result[0]!.parkingSpaces).toBe(200)
  })

  it('should default the parking space count to zero when unmatched', () => {
    const scraped = buildScraped({ name: '不存在旅宿', tel: [] })

    const result = joinHotels([scraped], [])

    expect(result[0]!.parkingSpaces).toBe(0)
  })

  it('should prefer the scraped phone numbers and fill in from open data when empty', () => {
    const scraped = buildScraped({ tel: [] })

    const result = joinHotels([scraped], [buildOpenData()])

    expect(result[0]!.tel).toEqual(['(02)25238000'])
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/join/match.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./match`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/join/match.ts`：

```ts
import { parsePromoTags } from '../../lib/promo/tags'
import { isOffshore } from '../../lib/subsidy/offshore'
import type { HotelDetail, OpenDataHotel, ScrapedHotel } from '../../lib/types'

/** 移除裝飾性字元，讓兩份政府資料的名稱可以對上 */
export function normalizeName(name: string): string {
  return name.replace(/[\s　()（）\-－—]/g, '')
}

export function normalizePhone(tel: string): string {
  return tel.replace(/\D/g, '')
}

type Indexes = {
  byNameCityTown: Map<string, OpenDataHotel>
  byNameCity: Map<string, OpenDataHotel>
  byPhone: Map<string, OpenDataHotel>
}

function buildIndexes(openData: readonly OpenDataHotel[]): Indexes {
  const byNameCityTown = new Map<string, OpenDataHotel>()
  const byNameCity = new Map<string, OpenDataHotel>()
  const byPhone = new Map<string, OpenDataHotel>()

  for (const hotel of openData) {
    const name = normalizeName(hotel.name)

    // 用 has 檢查以保留第一筆，避免同名旅宿互相覆蓋
    if (!byNameCityTown.has(`${name}|${hotel.city}|${hotel.town}`)) {
      byNameCityTown.set(`${name}|${hotel.city}|${hotel.town}`, hotel)
    }

    if (!byNameCity.has(`${name}|${hotel.city}`)) {
      byNameCity.set(`${name}|${hotel.city}`, hotel)
    }

    for (const tel of hotel.tel) {
      const phone = normalizePhone(tel)

      if (phone !== '' && !byPhone.has(phone)) {
        byPhone.set(phone, hotel)
      }
    }
  }

  return { byNameCityTown, byNameCity, byPhone }
}

function findMatch(scraped: ScrapedHotel, indexes: Indexes): OpenDataHotel | null {
  const name = normalizeName(scraped.name)

  const exact = indexes.byNameCityTown.get(`${name}|${scraped.city}|${scraped.town}`)
  if (exact !== undefined) {
    return exact
  }

  const cityOnly = indexes.byNameCity.get(`${name}|${scraped.city}`)
  if (cityOnly !== undefined) {
    return cityOnly
  }

  for (const tel of scraped.tel) {
    const byPhone = indexes.byPhone.get(normalizePhone(tel))

    if (byPhone !== undefined) {
      return byPhone
    }
  }

  return null
}

/** 未命中者需要一個穩定的 id，用身分欄位做 hash，讓每天產出的 id 一致 */
function unmatchedId(scraped: ScrapedHotel): string {
  const identity = `${scraped.city}|${scraped.town}|${scraped.kind}|${normalizeName(scraped.name)}`
  const hash = new Bun.CryptoHasher('sha256').update(identity).digest('hex').slice(0, 12)

  return `unmatched-${hash}`
}

function toDetail(scraped: ScrapedHotel, match: OpenDataHotel | null): HotelDetail {
  const offshore = isOffshore(scraped.city, scraped.town)
  const fallbackAddress = `${scraped.city}${scraped.town}${scraped.addressFromOfficial}`

  return {
    id: match?.hotelId ?? unmatchedId(scraped),
    name: scraped.name,
    city: scraped.city,
    town: scraped.town,
    address: match?.address ?? fallbackAddress,
    addressFromOfficial: scraped.addressFromOfficial,
    tel: scraped.tel.length > 0 ? scraped.tel : match?.tel ?? [],
    kind: scraped.kind,
    stars: match?.stars ?? 0,
    lat: match?.lat ?? null,
    lng: match?.lng ?? null,
    priceLow: match?.priceLow ?? null,
    priceHigh: match?.priceHigh ?? null,
    totalRooms: match?.totalRooms ?? null,
    facilities: match?.facilities ?? [],
    images: match?.images ?? [],
    websiteUrl: match?.websiteUrl ?? null,
    reservationUrls: match?.reservationUrls ?? [],
    promoRaw: scraped.promoRaw,
    promoTags: parsePromoTags(scraped.promoRaw),
    isOffshore: offshore,
    parkingSpaces: match?.parkingSpaces ?? 0,
    matched: match !== null,
  }
}

export function joinHotels(
  scraped: readonly ScrapedHotel[],
  openData: readonly OpenDataHotel[],
): HotelDetail[] {
  const indexes = buildIndexes(openData)

  return scraped.map((hotel) => toDetail(hotel, findMatch(hotel, indexes)))
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/join/match.test.ts`
Expected: PASS，22 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/join/match.ts scripts/join/match.test.ts
git commit -m "feat: 加入兩份政府資料的多層比對，未命中仍收錄且無經緯度"
```

---

### Task 11: 健康檢查

**Files:**
- Create: `scripts/health/checks.ts`
- Test: `scripts/health/checks.test.ts`

**Interfaces:**
- Consumes: `HotelDetail`、`Meta` from `lib/types.ts`
- Produces:
  - `MAX_UNMATCHED_RATIO = 0.05`
  - `MAX_SHRINK_RATIO = 0.2`
  - `MAX_MISSING_COORDS_RATIO = 0.05`
  - `type HealthResult = { ok: boolean; failures: string[] }`
  - `checkHealth(hotels: readonly HotelDetail[], previousMeta: Meta | null): HealthResult`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/health/checks.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { HotelDetail, Meta } from '../../lib/types'
import { checkHealth } from './checks'

function buildHotel(index: number, matched: boolean): HotelDetail {
  return {
    id: `id-${index}`,
    name: `旅宿${index}`,
    city: '宜蘭縣',
    town: '礁溪鄉',
    address: '宜蘭縣礁溪鄉溫泉路1號',
    addressFromOfficial: '溫泉路1號',
    tel: [],
    kind: 'bnb',
    stars: 0,
    lat: matched ? 24.83 : null,
    lng: matched ? 121.77 : null,
    priceLow: 2000,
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
    matched,
  }
}

function buildHotels(total: number, unmatched: number): HotelDetail[] {
  return Array.from({ length: total }, (_, index) => buildHotel(index, index >= unmatched))
}

function buildMeta(totalHotels: number): Meta {
  return {
    scrapedAt: '2026-08-20T03:00:00.000Z',
    openDataUpdateTime: '2026-08-20T14:30:00+08:00',
    totalHotels,
    matchedCount: totalHotels,
    unmatchedCount: 0,
    cityCounts: {},
  }
}

describe('checkHealth', () => {
  it('should pass when the data looks healthy', () => {
    const result = checkHealth(buildHotels(1000, 10), buildMeta(1000))

    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
  })

  it('should fail when nothing was parsed', () => {
    const result = checkHealth([], buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('0 筆')
  })

  it('should fail when the unmatched ratio exceeds 5 percent', () => {
    const result = checkHealth(buildHotels(1000, 51), buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('比對失敗率')
  })

  it('should pass when the unmatched ratio sits exactly on the threshold', () => {
    const result = checkHealth(buildHotels(1000, 50), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should fail when the total shrank by more than 20 percent', () => {
    const result = checkHealth(buildHotels(790, 0), buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('減少')
  })

  it('should pass when the total shrank exactly 20 percent', () => {
    const result = checkHealth(buildHotels(800, 0), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should pass when the total grew', () => {
    const result = checkHealth(buildHotels(1500, 0), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should skip the shrink check on the first run when there is no previous meta', () => {
    const result = checkHealth(buildHotels(10, 0), null)

    expect(result.ok).toBe(true)
  })

  it('should still fail on an empty result when there is no previous meta', () => {
    const result = checkHealth([], null)

    expect(result.ok).toBe(false)
  })

  it('should fail when matched hotels are missing coordinates beyond the threshold', () => {
    const hotels = buildHotels(1000, 0).map((hotel, index) =>
      index < 51 ? { ...hotel, lat: null, lng: null } : hotel,
    )

    const result = checkHealth(hotels, buildMeta(1000))

    expect(result.ok).toBe(false)
    expect(result.failures.join(' ')).toContain('缺少經緯度')
  })

  it('should pass when missing coordinates sit exactly on the threshold', () => {
    const hotels = buildHotels(1000, 0).map((hotel, index) =>
      index < 50 ? { ...hotel, lat: null, lng: null } : hotel,
    )

    const result = checkHealth(hotels, buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should ignore missing coordinates on unmatched hotels', () => {
    const result = checkHealth(buildHotels(1000, 40), buildMeta(1000))

    expect(result.ok).toBe(true)
  })

  it('should report every failure rather than stopping at the first', () => {
    const result = checkHealth(buildHotels(500, 400), buildMeta(1000))

    expect(result.failures).toHaveLength(2)
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/health/checks.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./checks`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/health/checks.ts`：

```ts
import type { HotelDetail, Meta } from '../../lib/types'

export const MAX_UNMATCHED_RATIO = 0.05
export const MAX_SHRINK_RATIO = 0.2
export const MAX_MISSING_COORDS_RATIO = 0.05

export type HealthResult = {
  ok: boolean
  failures: string[]
}

/**
 * 資料健康檢查。任一項失敗就不得覆蓋既有資料，
 * 避免政府網站改版或暫時異常時用壞資料蓋掉好資料。
 *
 * 100 筆截斷檢查不在這裡，那個在 crawlQuery 就會直接丟 TruncatedResultError。
 */
export function checkHealth(
  hotels: readonly HotelDetail[],
  previousMeta: Meta | null,
): HealthResult {
  const failures: string[] = []

  if (hotels.length === 0) {
    failures.push('解析出 0 筆旅宿，官網結構可能已變更')

    return { ok: false, failures }
  }

  const unmatched = hotels.filter((hotel) => !hotel.matched).length
  const unmatchedRatio = unmatched / hotels.length

  if (unmatchedRatio > MAX_UNMATCHED_RATIO) {
    const percent = (unmatchedRatio * 100).toFixed(1)
    failures.push(`比對失敗率 ${percent}% 超過上限 ${MAX_UNMATCHED_RATIO * 100}%`)
  }

  // 比對成功卻沒有座標，代表 open data 的經緯度欄位型別或名稱變了。
  // toNullableNumber 只接受 number，格式一變就會靜靜變成 null，
  // 地圖會整個空掉而比對失敗率完全看不出來，所以要單獨守一道。
  const matched = hotels.filter((hotel) => hotel.matched)

  if (matched.length > 0) {
    const missingCoords = matched.filter((hotel) => hotel.lat === null || hotel.lng === null).length
    const missingRatio = missingCoords / matched.length

    if (missingRatio > MAX_MISSING_COORDS_RATIO) {
      const percent = (missingRatio * 100).toFixed(1)
      failures.push(
        `比對成功的旅宿有 ${missingCoords} 家缺少經緯度（${percent}%），超過上限 ${MAX_MISSING_COORDS_RATIO * 100}%，open data 的座標欄位可能已變更`,
      )
    }
  }

  // 第一次執行沒有基準可比，跳過縮減檢查
  if (previousMeta !== null && previousMeta.totalHotels > 0) {
    const shrinkRatio = (previousMeta.totalHotels - hotels.length) / previousMeta.totalHotels

    if (shrinkRatio > MAX_SHRINK_RATIO) {
      const percent = (shrinkRatio * 100).toFixed(1)
      failures.push(
        `旅宿總數從 ${previousMeta.totalHotels} 減少到 ${hotels.length}，減少 ${percent}% 超過上限 ${MAX_SHRINK_RATIO * 100}%`,
      )
    }
  }

  return { ok: failures.length === 0, failures }
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/health/checks.test.ts`
Expected: PASS，13 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/health/checks.ts scripts/health/checks.test.ts
git commit -m "feat: 加入資料健康檢查，含首次執行時跳過縮減比對"
```

---

### Task 12: 輸出 JSON

**Files:**
- Create: `scripts/output/build.ts`
- Test: `scripts/output/build.test.ts`

**Interfaces:**
- Consumes: `HotelDetail`、`IndexEntry`、`Meta` from `lib/types.ts`
- Produces:
  - `toIndexEntry(hotel: HotelDetail): IndexEntry`
  - `buildIndex(hotels: readonly HotelDetail[]): IndexEntry[]`
  - `groupByCity(hotels: readonly HotelDetail[]): Map<string, HotelDetail[]>`
  - `buildMeta(hotels: readonly HotelDetail[], openDataUpdateTime: string, scrapedAt: string): Meta`

- [ ] **Step 1: 寫失敗的測試**

建立 `scripts/output/build.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import type { HotelDetail } from '../../lib/types'
import { buildIndex, buildMeta, groupByCity, toIndexEntry } from './build'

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
    websiteUrl: 'https://www.evergreen-hotels.com/',
    reservationUrls: [],
    promoRaw: '',
    promoTags: [],
    isOffshore: false,
    parkingSpaces: 0,
    matched: true,
    ...overrides,
  }
}

describe('toIndexEntry', () => {
  it('should keep only the fields the index needs', () => {
    const result = toIndexEntry(buildHotel())

    expect(Object.keys(result).sort()).toEqual(
      [
        'city',
        'hasParking',
        'hasPromo',
        'id',
        'isOffshore',
        'kind',
        'lat',
        'lng',
        'name',
        'priceHigh',
        'priceLow',
        'stars',
        'town',
      ].sort(),
    )
  })

  it('should not carry the promo raw text or tags into the index', () => {
    const hotel = buildHotel({ promoRaw: '限官網訂房', promoTags: ['官網訂房限定'] })

    const result = toIndexEntry(hotel) as Record<string, unknown>

    expect(result.promoRaw).toBeUndefined()
    expect(result.promoTags).toBeUndefined()
  })

  it('should set hasPromo true when there is promo text', () => {
    const result = toIndexEntry(buildHotel({ promoRaw: '限官網訂房' }))

    expect(result.hasPromo).toBe(true)
  })

  it('should set hasPromo false when the promo text is empty', () => {
    const result = toIndexEntry(buildHotel({ promoRaw: '' }))

    expect(result.hasPromo).toBe(false)
  })

  it('should set hasParking from the parking space count', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 120, facilities: ['無線網路'] }))

    expect(result.hasParking).toBe(true)
  })

  it('should fall back to the facilities list when the parking space count is zero', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 0, facilities: ['無線網路', '停車場'] }))

    expect(result.hasParking).toBe(true)
  })

  it('should set hasParking false when there are no spaces and no parking facility', () => {
    const result = toIndexEntry(buildHotel({ parkingSpaces: 0, facilities: ['無線網路'] }))

    expect(result.hasParking).toBe(false)
  })
})

describe('buildIndex', () => {
  it('should produce one entry per hotel', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', name: '香賓旅社' })]

    const result = buildIndex(hotels)

    expect(result).toHaveLength(2)
  })
})

describe('groupByCity', () => {
  it('should group hotels by their city', () => {
    const hotels = [
      buildHotel(),
      buildHotel({ id: 'b', name: '晶華酒店', city: '臺北市', town: '中山區' }),
      buildHotel({ id: 'c', name: '香賓旅社' }),
    ]

    const result = groupByCity(hotels)

    expect(result.get('宜蘭縣')).toHaveLength(2)
    expect(result.get('臺北市')).toHaveLength(1)
  })

  it('should return an empty map for no hotels', () => {
    const result = groupByCity([])

    expect(result.size).toBe(0)
  })
})

describe('buildMeta', () => {
  it('should count matched and unmatched hotels', () => {
    const hotels = [buildHotel(), buildHotel({ id: 'b', matched: false })]

    const result = buildMeta(hotels, '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.totalHotels).toBe(2)
    expect(result.matchedCount).toBe(1)
    expect(result.unmatchedCount).toBe(1)
  })

  it('should count hotels per city', () => {
    const hotels = [
      buildHotel(),
      buildHotel({ id: 'b', city: '臺北市' }),
      buildHotel({ id: 'c', city: '臺北市' }),
    ]

    const result = buildMeta(hotels, '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.cityCounts).toEqual({ 宜蘭縣: 1, 臺北市: 2 })
  })

  it('should carry the timestamps through unchanged', () => {
    const result = buildMeta([buildHotel()], '2026-08-21T14:30:00+08:00', '2026-08-21T03:00:00.000Z')

    expect(result.openDataUpdateTime).toBe('2026-08-21T14:30:00+08:00')
    expect(result.scrapedAt).toBe('2026-08-21T03:00:00.000Z')
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/output/build.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./build`

- [ ] **Step 3: 寫最小實作**

建立 `scripts/output/build.ts`：

```ts
import type { HotelDetail, IndexEntry, Meta } from '../../lib/types'

const PARKING_KEYWORDS: readonly string[] = ['停車']

/**
 * 停車位判定以 open data 的 ParkingSpaces 為主要依據。
 * 實測資料顯示 ServiceInfo 不含停車資訊（例如長榮鳳凰酒店 ParkingSpaces 為 120，
 * ServiceInfo 卻只有「無線網路,自行車友善旅宿」），只看 facilities 會漏判。
 * facilities 關鍵字保留為次要訊號，用於 ParkingSpaces 為 0 但設施欄有寫的情況。
 */
function hasParking(hotel: HotelDetail): boolean {
  if (hotel.parkingSpaces > 0) {
    return true
  }

  return hotel.facilities.some((facility) =>
    PARKING_KEYWORDS.some((keyword) => facility.includes(keyword)),
  )
}

/**
 * 索引只帶篩選與地圖需要的欄位。刻意不帶 promoRaw 與 promoTags，
 * 因為依標籤篩選只發生在縣市頁，那時已經載入 city 詳細檔。
 */
export function toIndexEntry(hotel: HotelDetail): IndexEntry {
  return {
    id: hotel.id,
    name: hotel.name,
    city: hotel.city,
    town: hotel.town,
    kind: hotel.kind,
    lat: hotel.lat,
    lng: hotel.lng,
    stars: hotel.stars,
    priceLow: hotel.priceLow,
    priceHigh: hotel.priceHigh,
    hasPromo: hotel.promoRaw.trim() !== '',
    isOffshore: hotel.isOffshore,
    hasParking: hasParking(hotel),
  }
}

export function buildIndex(hotels: readonly HotelDetail[]): IndexEntry[] {
  return hotels.map(toIndexEntry)
}

export function groupByCity(hotels: readonly HotelDetail[]): Map<string, HotelDetail[]> {
  const grouped = new Map<string, HotelDetail[]>()

  for (const hotel of hotels) {
    const existing = grouped.get(hotel.city) ?? []
    grouped.set(hotel.city, [...existing, hotel])
  }

  return grouped
}

export function buildMeta(
  hotels: readonly HotelDetail[],
  openDataUpdateTime: string,
  scrapedAt: string,
): Meta {
  const cityCounts: Record<string, number> = {}

  for (const hotel of hotels) {
    cityCounts[hotel.city] = (cityCounts[hotel.city] ?? 0) + 1
  }

  const matchedCount = hotels.filter((hotel) => hotel.matched).length

  return {
    scrapedAt,
    openDataUpdateTime,
    totalHotels: hotels.length,
    matchedCount,
    unmatchedCount: hotels.length - matchedCount,
    cityCounts,
  }
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/output/build.test.ts`
Expected: PASS，13 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/output/build.ts scripts/output/build.test.ts
git commit -m "feat: 加入 JSON 輸出組裝，索引與縣市詳細檔分層"
```

---

### Task 13: pipeline 主程式

**Files:**
- Create: `scripts/pipeline.ts`
- Modify: `.gitignore`（確認 `data/` 不被忽略）

**Interfaces:**
- Consumes: `crawlAll`、`createHttpFetcher` from `scripts/scrape/crawl.ts`；`fetchOpenData` from `scripts/opendata/fetch.ts`；`joinHotels` from `scripts/join/match.ts`；`checkHealth` from `scripts/health/checks.ts`；`buildIndex`、`groupByCity`、`buildMeta` from `scripts/output/build.ts`
- Produces: `data/index.json`、`data/city/{city}.json`、`data/meta.json`

- [ ] **Step 1: 確認 .gitignore 沒有忽略 data/**

```bash
grep -n "data" .gitignore || echo "data/ 未被忽略，正確"
```

若有任何忽略 `data/` 的規則，移除它。產出的 JSON 必須進 repo，Vercel 才讀得到。

- [ ] **Step 2: 寫 pipeline 主程式**

建立 `scripts/pipeline.ts`：

```ts
import { checkHealth } from './health/checks'
import { joinHotels } from './join/match'
import { fetchOpenData } from './opendata/fetch'
import { buildIndex, buildMeta, groupByCity } from './output/build'
import { crawlAll, createHttpFetcher } from './scrape/crawl'
import type { Meta } from '../lib/types'

const DATA_DIR = 'data'
const CONCURRENCY = 3
const DELAY_MS = 300

async function readPreviousMeta(): Promise<Meta | null> {
  const file = Bun.file(`${DATA_DIR}/meta.json`)

  if (!(await file.exists())) {
    return null
  }

  return (await file.json()) as Meta
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await Bun.write(path, `${JSON.stringify(value)}\n`)
}

async function main(): Promise<void> {
  const scrapedAt = new Date().toISOString()

  console.log('讀取上次的 meta.json 作為健康檢查基準')
  const previousMeta = await readPreviousMeta()

  console.log('下載 open data')
  const openData = await fetchOpenData()
  console.log(`open data 共 ${openData.hotels.length} 筆，更新時間 ${openData.updateTime}`)

  console.log('爬取官方參與名單')
  const fetcher = createHttpFetcher(DELAY_MS)
  const scraped = await crawlAll(fetcher, { concurrency: CONCURRENCY })
  console.log(`爬到 ${scraped.length} 家參與旅宿`)

  console.log('比對合併')
  const hotels = joinHotels(scraped, openData.hotels)

  console.log('健康檢查')
  const health = checkHealth(hotels, previousMeta)

  if (!health.ok) {
    console.error('健康檢查未通過，不寫入資料：')
    health.failures.forEach((failure) => console.error(`  - ${failure}`))
    process.exit(1)
  }

  console.log('寫出 JSON')
  await writeJson(`${DATA_DIR}/index.json`, buildIndex(hotels))

  const byCity = groupByCity(hotels)
  for (const [city, cityHotels] of byCity) {
    await writeJson(`${DATA_DIR}/city/${city}.json`, cityHotels)
  }

  const meta = buildMeta(hotels, openData.updateTime, scrapedAt)
  await writeJson(`${DATA_DIR}/meta.json`, meta)

  console.log(
    `完成。共 ${meta.totalHotels} 家，命中 ${meta.matchedCount}，未命中 ${meta.unmatchedCount}，涵蓋 ${byCity.size} 個縣市`,
  )
}

await main()
```

- [ ] **Step 3: 確認 typecheck 與全部測試通過**

Run: `bun run typecheck && bun test`
Expected: typecheck 無錯誤；所有測試通過

- [ ] **Step 4: 實際執行一次 pipeline**

Run: `bun run pipeline`
Expected: 印出「完成。共 N 家…」，`N` 應大於 2300。若拋出 `TruncatedResultError`，記下是哪個 (city, town, kind) 組合並回報，不要自行放寬 `RESULT_LIMIT`。

- [ ] **Step 5: 檢查產出的檔案大小與內容**

```bash
ls -la data/
du -sh data/city/
gzip -c data/index.json | wc -c
head -c 400 data/meta.json
```

Expected: `data/index.json` gzip 後在 200KB 以下；`data/meta.json` 的 `matchedCount / totalHotels` 應在 95% 以上。

- [ ] **Step 6: 確認覆蓋率達標**

Run: `bun test --coverage`
Expected: `lib/` 與 `scripts/` 的行覆蓋率合計 80% 以上。`scripts/opendata/fetch.ts` 與 `scripts/pipeline.ts` 是薄 IO 層，未被單元測試覆蓋是預期的。

- [ ] **Step 7: Commit**

```bash
git add scripts/pipeline.ts data
git commit -m "feat: 加入 pipeline 主程式並產出首份參與旅宿資料"
```

---

### Task 14: GitHub Actions 每日排程

**Files:**
- Create: `.github/workflows/daily-pipeline.yml`

**Interfaces:**
- Consumes: `package.json` 的 `pipeline` script
- Produces: 每日自動 commit 更新後的 `data/`

- [ ] **Step 1: 寫 workflow**

建立 `.github/workflows/daily-pipeline.yml`：

```yaml
name: daily-pipeline

on:
  schedule:
    # 03:00 UTC = 台灣時間 11:00，晚於 open data 的每日更新
    - cron: '0 3 * * *'
  workflow_dispatch:

# 需要寫入權限才能把更新後的 data/ commit 回 repo
permissions:
  contents: write

concurrency:
  group: daily-pipeline
  cancel-in-progress: false

jobs:
  update-data:
    runs-on: ubuntu-latest
    timeout-minutes: 30

    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install --frozen-lockfile

      - name: Typecheck
        run: bun run typecheck

      - name: Test
        run: bun test

      - name: Run pipeline
        run: bun run pipeline

      - name: Commit updated data
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add data
          if git diff --staged --quiet; then
            echo "資料沒有變動，不產生 commit"
            exit 0
          fi
          git commit -m "chore(data): 更新參與旅宿資料 $(date -u +%Y-%m-%d)"
          git push
```

- [ ] **Step 2: 用 workflow_dispatch 手動跑一次**

推上分支後，在 GitHub 的 Actions 頁面手動觸發 `daily-pipeline`。

Expected: 全部 step 綠燈。若 `data/` 沒有變動，`Commit updated data` 應印出「資料沒有變動，不產生 commit」而非失敗。

- [ ] **Step 3: 驗證健康檢查真的會擋**

在本機把 `scripts/health/checks.ts` 的 `MAX_UNMATCHED_RATIO` 暫時改成 `0`，執行 `bun run pipeline`。

Expected: 印出「健康檢查未通過，不寫入資料」並以 exit code 1 結束，且 `data/` 內容沒有被覆蓋。驗證完後把 `MAX_UNMATCHED_RATIO` 改回 `0.05`。

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/daily-pipeline.yml
git commit -m "ci: 加入每日排程 pipeline，無變動時不產生 commit"
```

---

---

### Task 15: 名稱切分，突破 100 筆上限

實際執行 Task 13 時守門員在 `臺南市中西區 (bnb)` 響了，證明「縣市 × 行政區 × 業別」不夠細。
掃描全部 432 個 (行政區, 業別) 組合後確認**恰好 6 個組合被截斷，全部是民宿**：
臺南市中西區、屏東縣恆春鎮、臺東縣臺東市、花蓮縣吉安鄉、花蓮縣花蓮市、澎湖縣馬公市。

**為什麼不需要遞迴。** 官網的 `TRA003002` 是**包含比對**（實測：查「民宿」在臺南市中西區回 21 筆，
而可見的 100 家沒有一家名稱開頭是「民宿」），所以查詢詞會產生重疊的桶。關鍵性質是：
參與名單是 open data registry 的子集，因此一個在該行政區 registry 裡只命中 N 家的詞，
最多只能查回 N 家參與者。**只要每個詞的 registry 命中數 < 100，子查詢就不可能再爆 100。**
上限取 90，遞迴邏輯整個不需要。

**覆蓋必須被斷言，不能假設。** 被截斷的回應仍然給了 100 個真實的參與者名稱。
切分完成後，那 100 個名稱每一個都必須至少被一個查詢詞找回來，否則代表
「參與者都在 registry 裡」這個假設破了，job 必須失敗。這是整個設計最重要的一道檢查。

**Files:**
- Create: `scripts/scrape/subdivide.ts`
- Test: `scripts/scrape/subdivide.test.ts`
- Modify: `scripts/scrape/crawl.ts`
- Test: `scripts/scrape/crawl.test.ts`

**Interfaces:**
- Consumes: `ScrapedHotel`、`Kind` from `lib/types.ts`
- Produces:
  - `MAX_TERM_REGISTRY_HITS = 90`
  - `buildCoverTerms(names: readonly string[], maxHits?: number): string[]`
  - `findMissingNames(expected: readonly string[], found: readonly string[]): string[]`
  - `crawl.ts` 的 `CrawlQuery` 增加選用欄位 `term?: string`
  - `crawl.ts` 的 `TruncatedResultError` 增加 `readonly names: string[]`
  - `crawl.ts` 的 `crawlAll` options 增加 `nameUniverse?: (city: string, town: string) => readonly string[]`
  - `CoverageGapError`，屬性 `query`、`missing: string[]`
  - `SubdivisionUnavailableError`，屬性 `query`

- [ ] **Step 1: 寫 subdivide 的失敗測試**

建立 `scripts/scrape/subdivide.test.ts`：

```ts
import { describe, expect, it } from 'bun:test'
import { MAX_TERM_REGISTRY_HITS, buildCoverTerms, findMissingNames } from './subdivide'

describe('buildCoverTerms', () => {
  it('should return no terms for an empty candidate list', () => {
    const result = buildCoverTerms([])

    expect(result).toEqual([])
  })

  it('should cover every candidate name with at least one term', () => {
    const names = ['海景民宿', '山居小屋', '海邊小棧', '田中央']

    const terms = buildCoverTerms(names)
    const uncovered = names.filter((name) => !terms.some((term) => name.includes(term)))

    expect(uncovered).toEqual([])
  })

  it('should prefer a shared substring over one term per name', () => {
    const names = ['海景一館', '海景二館', '海景三館']

    const terms = buildCoverTerms(names)

    expect(terms.length).toBeLessThan(names.length)
  })

  it('should never emit a term whose candidate hit count reaches the limit', () => {
    // 索引補零到三位，讓每個名稱都有一個只命中自己的三字子字串，
    // 這樣貪心選擇一定找得到夠窄的詞，不會落到整名 fallback。
    const names = Array.from(
      { length: 200 },
      (_, index) => `海景民宿${String(index).padStart(3, '0')}`,
    )

    const terms = buildCoverTerms(names)
    const overBroad = terms.filter(
      (term) => names.filter((name) => name.includes(term)).length >= MAX_TERM_REGISTRY_HITS,
    )

    expect(overBroad).toEqual([])
  })

  it('should still cover names that share no substring with any other', () => {
    const names = ['甲', '乙', '丙']

    const terms = buildCoverTerms(names)
    const uncovered = names.filter((name) => !terms.some((term) => name.includes(term)))

    expect(uncovered).toEqual([])
  })

  it('should fall back to a whole name when every substring is too broad', () => {
    const shared = Array.from({ length: 120 }, (_, index) => `共通${index}`)

    const terms = buildCoverTerms([...shared, '共通'])
    const uncovered = [...shared, '共通'].filter(
      (name) => !terms.some((term) => name.includes(term)),
    )

    expect(uncovered).toEqual([])
  })

  it('should honour a caller-supplied hit limit', () => {
    const names = ['海景一館', '海景二館', '海景三館']

    const terms = buildCoverTerms(names, 2)
    const overBroad = terms.filter(
      (term) => names.filter((name) => name.includes(term)).length >= 2,
    )

    expect(overBroad).toEqual([])
  })

  it('should not return duplicate terms', () => {
    const names = ['海景民宿', '海景旅店', '山居民宿']

    const terms = buildCoverTerms(names)

    expect(new Set(terms).size).toBe(terms.length)
  })
})

describe('findMissingNames', () => {
  it('should return nothing when every expected name was found', () => {
    const result = findMissingNames(['甲民宿', '乙民宿'], ['乙民宿', '甲民宿', '丙民宿'])

    expect(result).toEqual([])
  })

  it('should return the names that were not found', () => {
    const result = findMissingNames(['甲民宿', '乙民宿'], ['甲民宿'])

    expect(result).toEqual(['乙民宿'])
  })

  it('should return nothing for an empty expected list', () => {
    const result = findMissingNames([], ['甲民宿'])

    expect(result).toEqual([])
  })
})
```

- [ ] **Step 2: 執行測試確認失敗**

Run: `bun test scripts/scrape/subdivide.test.ts`
Expected: FAIL，錯誤訊息為找不到模組 `./subdivide`

- [ ] **Step 3: 寫 subdivide 實作**

建立 `scripts/scrape/subdivide.ts`：

```ts
/**
 * 官網每次查詢硬性只回 100 筆。當「縣市 × 行政區 × 業別」仍然超過上限時，
 * 再用旅宿名稱關鍵字把該組合切成更小的查詢。
 *
 * `TRA003002` 是包含比對而非開頭比對，所以查詢詞產生的是重疊的桶，
 * 必須靠 union 後去重來組回完整結果。
 *
 * 為什麼不需要遞迴：參與名單是 open data registry 的子集，所以一個在該行政區
 * registry 裡只命中 N 家的詞，最多只能查回 N 家參與者。只要每個詞的命中數
 * 低於 100，子查詢就不可能再次觸發截斷。
 */
export const MAX_TERM_REGISTRY_HITS = 90

/** 官網 TRA003002 欄位的 maxlength */
const MAX_TERM_LENGTH = 10

const CANDIDATE_TERM_LENGTHS: readonly number[] = [1, 2, 3]

function buildCandidateTerms(
  names: readonly string[],
  maxHits: number,
): Map<string, Set<number>> {
  const candidates = new Map<string, Set<number>>()

  names.forEach((name, index) => {
    for (const length of CANDIDATE_TERM_LENGTHS) {
      for (let start = 0; start + length <= name.length; start += 1) {
        const term = name.slice(start, start + length)
        const hits = candidates.get(term) ?? new Set<number>()
        hits.add(index)
        candidates.set(term, hits)
      }
    }
  })

  // 命中數達到上限的詞太寬，會讓子查詢自己再度被截斷
  for (const [term, hits] of candidates) {
    if (hits.size >= maxHits) {
      candidates.delete(term)
    }
  }

  return candidates
}

function pickBestTerm(
  candidates: Map<string, Set<number>>,
  uncovered: Set<number>,
): string | null {
  let best: string | null = null
  let bestGain = 0

  for (const [term, hits] of candidates) {
    let gain = 0

    for (const index of hits) {
      if (uncovered.has(index)) {
        gain += 1
      }
    }

    if (gain > bestGain) {
      bestGain = gain
      best = term
    }
  }

  return best
}

/**
 * 挑出一組查詢詞，使每個候選名稱都至少被一個詞命中，且每個詞都不會太寬。
 * 名稱本身若找不到任何夠窄的子字串，就用整個名稱當查詢詞。
 */
export function buildCoverTerms(
  names: readonly string[],
  maxHits: number = MAX_TERM_REGISTRY_HITS,
): string[] {
  if (names.length === 0) {
    return []
  }

  const candidates = buildCandidateTerms(names, maxHits)
  const uncovered = new Set(names.map((_, index) => index))
  const terms: string[] = []

  while (uncovered.size > 0) {
    const term = pickBestTerm(candidates, uncovered)

    if (term === null) {
      break
    }

    terms.push(term)

    for (const index of candidates.get(term) ?? []) {
      uncovered.delete(index)
    }

    candidates.delete(term)
  }

  // 沒有任何夠窄子字串可用的名稱，直接用名稱本身查詢。
  // 注意這個 fallback 產出的詞本身可能仍然太寬（例如某個名稱剛好是其他上百個
  // 名稱的前綴），此時該子查詢會被截斷守門員擋下並讓 job 失敗，而不是靜靜少資料。
  // 這是刻意選擇的失敗方向：實測 6 個被截斷的行政區都不需要動用 fallback。
  for (const index of uncovered) {
    const name = names[index] ?? ''

    if (name !== '') {
      terms.push(name.slice(0, MAX_TERM_LENGTH))
    }
  }

  return [...new Set(terms)]
}

/** 回傳 expected 中沒有出現在 found 裡的名稱，用於斷言切分後的覆蓋完整 */
export function findMissingNames(
  expected: readonly string[],
  found: readonly string[],
): string[] {
  const seen = new Set(found)

  return expected.filter((name) => !seen.has(name))
}
```

- [ ] **Step 4: 執行測試確認通過**

Run: `bun test scripts/scrape/subdivide.test.ts`
Expected: PASS，11 個測試全部通過

- [ ] **Step 5: Commit**

```bash
git add scripts/scrape/subdivide.ts scripts/scrape/subdivide.test.ts
git commit -m "feat: 加入名稱切分的覆蓋詞計算，突破官網 100 筆上限"
```

- [ ] **Step 6: 把切分接進 crawl.ts**

此步驟的細節由 controller 在 dispatch 時提供，因為它牽涉修改既有且已通過 review 的檔案。
必須保留的既有行為：`RESULT_LIMIT` 為 100、比較運算子為 `>=`、`CKIND` 對應、
去重鍵含業別、併發預設 3、delay 位於 fetcher。既有的 15 個 crawl 測試必須全數不修改而通過。

**切分階段的併發必須是 1。** 外層已經有 3 個 worker 在跑，如果每個 worker 切分時
又開自己的併發池，同時在飛的請求會變成 3 × 3 = 9 個，違反爬取禮節的上限 3。
切分內部序列化之後，同時在飛的請求總數仍然被外層的 3 限制住。


## 完成後的狀態

- `data/index.json`、`data/city/*.json`、`data/meta.json` 已產出並進 repo。
- GitHub Actions 每日 11:00（台灣時間）自動更新，資料無變動時不產生 commit。
- 官網結構改變、比對失敗率過高、總數暴跌、任一查詢被截斷，任一情況都會讓 job 失敗並保留舊資料。
- 純函式層（離島判定、折抵試算、優惠標籤）已有完整測試，前端可直接複用。

下一份 plan 處理前端：Next.js 靜態站、Leaflet 地圖、篩選與折抵試算 UI。
