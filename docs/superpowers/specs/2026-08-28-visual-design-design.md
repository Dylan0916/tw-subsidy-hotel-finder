# 整站視覺設計與深色模式 設計文件

**日期**：2026-08-28
**狀態**：待實作
**前置**：`docs/superpowers/specs/2026-08-22-frontend-design.md`（原始前端設計）、`docs/superpowers/specs/2026-08-27-astro-migration-design.md`（Astro 島嶼架構）、`docs/superpowers/specs/2026-08-28-interactive-map-design.md`（互動主介面）

---

## 1. 目標

給整站一套視覺設計，並同時做深色模式。

本站目前**完全沒有視覺樣式**：`class=` 在整個 `src/` 出現 0 次，`src/styles/global.css` 只有一行 `@import 'tailwindcss';`。所有頁面都是瀏覽器預設樣式的未修飾 HTML。

本次不改任何資料、篩選邏輯或地圖行為，純粹是外觀層。唯一的例外是 §11 記錄的一個既有缺陷修正，那個缺陷本身就是樣式問題。

## 2. 決策記錄（本次 session 已由使用者裁決）

| 項目 | 決定 | 說明 |
|---|---|---|
| 視覺風格 | 乾淨實用 | 像政府服務／查詢工具，資訊清楚優先，不花俏 |
| 主色調 | 藍綠色（teal） | 使用者在三案（teal / blue / amber）中選定 |
| 深色模式切換 | 預設跟系統，可手動覆寫並記住 | 不是純 CSS 方案，需要一小段 inline JS |
| CSS 架構 | 語意化樣式層 | 元件寫 `.card` 這種名字，不直接堆 utility |
| 頂部導航列 | 要加 | 目前全站沒有共用 header，連結散在內文 |
| `/about` 的 0 JS | 放棄 | 換取深色模式不閃屏 |
| 桌機版面 | 篩選側欄 + 地圖黏在上方 | 詳見 §7 |
| 側欄寬度 | 固定 280px | 詳見 §7.1 |
| 實作方式 | 直接寫 spec 與完整計畫 | 不先做單頁樣品 |

### 2.1 關於參考 Booking.com

使用者要求參考 Booking.com 的版面，同時要求「不要抄太像」。

實際觀察過 Booking.com 桌機版搜尋結果頁（1440px 寬，真實瀏覽器），採用的只有一個觀念：**篩選條件應該有自己的一欄、一直攤開、每個選項標上符合數量**。這解決了本站 17 項篩選攤開會佔滿畫面的問題，而這種「側欄篩選 + 結果清單」的排法是整個產業的通用做法，不具識別性。

刻意不採用、或刻意做得不同的部分：

- Booking 是「清單模式／地圖模式」兩段式切換，本站不做模式切換，地圖一直在畫面上（見 §7）
- Booking 的 pin 標價格，本站的 pin 標群聚家數
- 主色是藍綠色，Booking 是深藍色
- 卡片右側顯示「補助後約多少」，這是本站獨有資訊
- 不做評分、不做「還剩 N 間」這類促銷語句
- 所有文案自行撰寫，不沿用任何一句
- 不參考、不複製 Booking 的任何 CSS 或程式碼

## 3. 已量測與已驗證的事實

寫本文件前實際驗證過的事，全部有依據，不是憑印象：

| 項目 | 結果 | 驗證方式 |
|---|---|---|
| Tailwind 版本 | 4.3.3 | `node_modules/tailwindcss/package.json` |
| `@theme` / `@apply` / `@utility` / `@custom-variant` 是否支援 | 四個都支援 | grep `node_modules/tailwindcss/dist/lib.js` |
| `dark:` 變體預設行為 | 對應 `prefers-color-scheme: dark` | grep 同上，找到 `prefers-color-scheme: dark)` |
| Astro 版本與 `is:inline` | 7.2.8，支援 | `node_modules/astro/dist/types/public/elements.d.ts:27` |
| 現有 `class=` 使用量 | 0 | `grep -rc "class=" src/` |
| JS 動態建立的 DOM 有無 class | 0（三個檔案都沒有） | grep `render-list.ts` / `render-filters.ts` / `leaflet-map.ts` |
| `ExploreApp.astro` 的 focus outline 是否生效 | **不生效，是死樣式** | 見 §11 |
| 18 組定案配色的 WCAG 對比度 | 全部通過 | 見 §4.2，用 oklch 轉 sRGB 算相對亮度 |

### 3.1 尚未量測的項目

以下項目在實作時才能測，本文件不對數值下承諾：

- 加入樣式後的 CSS 檔案大小。Tailwind 會 tree-shake，語意化樣式層是手寫 CSS，兩者相加的實際 gzip 大小要 build 完才知道。實作計畫需要把它納入量測腳本的預算檢查。
- 深色模式 inline script 的實際位元組數。設計上不到 1KB，但要編譯後才確定。

## 4. 顏色系統

### 4.1 架構：換變數，不到處寫 `dark:`

語意化樣式層讓深色模式可以只換變數值。`.card` 只寫一次：

```css
.card {
  background: var(--surface);
  border: 1px solid var(--border);
}
```

深色模式只要重新定義 `--surface` 與 `--border`，全站所有卡片自動跟著變。不需要在幾十個地方各寫一次 `dark:bg-slate-800`。

因此**本專案不使用 Tailwind 的 `dark:` 變體**，也不需要 `@custom-variant dark` 覆寫。深色模式完全靠 `[data-theme='dark']` 選擇器重新定義變數達成。

### 4.2 定案配色

顏色值全部取自 Tailwind 4.3.3 內建色盤（`node_modules/tailwindcss/theme.css`），不自行發明。

| 變數 | 用途 | 淺色 | 深色 |
|---|---|---|---|
| `--page-bg` | 頁面底色 | `slate-50` | `slate-900` |
| `--surface` | 卡片、側欄、頂部列底色 | `white` | `slate-800` |
| `--text` | 主文字 | `slate-900` | `slate-100` |
| `--text-muted` | 次要文字（地址、說明） | `slate-500` | `slate-400` |
| `--link` | 連結、主色文字 | `teal-700` | `teal-400` |
| `--btn-bg` | 主要按鈕底色 | `teal-700` | `teal-400` |
| `--btn-text` | 主要按鈕文字 | `white` | `slate-900` |
| `--border-decorative` | 卡片外框、分隔線 | `slate-200` | `slate-700` |
| `--border-control` | 輸入框、打勾框的框線 | `slate-500` | `slate-500` |
| `--badge-bg` | 設施標籤底色 | `teal-50` | `teal-950` |
| `--badge-text` | 設施標籤文字 | `teal-800` | `teal-300` |
| `--badge-border` | 設施標籤框線 | `teal-200` | `transparent` |
| `--focus-ring` | 鍵盤 focus 外框 | `teal-700` | `teal-400` |

`--border-decorative` 與 `--border-control` 刻意分成兩個變數。WCAG 1.4.11 的 3:1 非文字對比要求只管「使用者需要看見才能操作」的邊界（輸入框、打勾框、focus 外框），不管純裝飾的卡片外框與分隔線（卡片本身還有底色與陰影可辨識）。把兩者合成一個變數會迫使裝飾框線也用到 `slate-500` 那麼重，視覺上會太吵。

`--badge-border` 在深色模式設為 `transparent`：深色底配 `teal-950` 標籤本身反差就夠，加框線會過重。這也是使用者在示意圖上發現的問題（淺色標籤看起來沒有邊界、深色看起來有），根因是淺色的 `teal-50` 對白底反差不足，解法就是這條淺色專屬的框線。

### 4.3 對比度驗算結果

用 oklch 轉線性 sRGB 再算相對亮度與 WCAG 對比比例，18 組全部通過：

| 組合 | 比例 | 門檻 |
|---|---|---|
| 淺 主文字 / 卡片（slate-900 / white） | 17.84:1 | 4.5 |
| 淺 主文字 / 頁底（slate-900 / slate-50） | 17.05:1 | 4.5 |
| 淺 次要文字 / 卡片（slate-500 / white） | 4.77:1 | 4.5 |
| 淺 次要文字 / 頁底（slate-500 / slate-50） | 4.55:1 | 4.5 |
| 淺 連結 / 卡片（teal-700 / white） | 5.39:1 | 4.5 |
| 淺 連結 / 頁底（teal-700 / slate-50） | 5.15:1 | 4.5 |
| 淺 標籤字 / 標籤底（teal-800 / teal-50） | 7.23:1 | 4.5 |
| 淺 控制框線 / 卡片（slate-500 / white） | 4.77:1 | 3 |
| 淺 focus 外框 / 頁底（teal-700 / slate-50） | 5.15:1 | 3 |
| 深 主文字 / 卡片（slate-100 / slate-800） | 13.37:1 | 4.5 |
| 深 主文字 / 頁底（slate-100 / slate-900） | 16.28:1 | 4.5 |
| 深 次要文字 / 卡片（slate-400 / slate-800） | 5.58:1 | 4.5 |
| 深 次要文字 / 頁底（slate-400 / slate-900） | 6.79:1 | 4.5 |
| 深 連結 / 卡片（teal-400 / slate-800） | 7.86:1 | 4.5 |
| 深 連結 / 頁底（teal-400 / slate-900） | 9.56:1 | 4.5 |
| 深 標籤字 / 標籤底（teal-300 / teal-950） | 9.84:1 | 4.5 |
| 深 控制框線 / 卡片（slate-500 / slate-800） | 3.07:1 | 3 |
| 深 focus 外框 / 頁底（teal-400 / slate-900） | 9.56:1 | 3 |

過程中修掉一個真的不合格的選擇：原本打算把淺色連結色設為 `teal-600`，實測只有 **3.66:1**，低於 4.5:1 門檻。已改為 `teal-700`。

實作計畫需要把這份驗算做成可重跑的測試，讓之後改色時自動守住，不能只留在文件裡。

## 5. 深色模式機制

### 5.1 三種狀態

`<html>` 上的 `data-theme` 屬性有三種狀態：

- 屬性不存在：跟隨系統（`prefers-color-scheme`）
- `data-theme="light"`：使用者明確選擇淺色
- `data-theme="dark"`：使用者明確選擇深色

CSS 的寫法必須讓三種狀態都正確：

```css
/* 淺色是基底，定義在裸 :root */
:root { --surface: white; /* ...其餘變數 */ }

/* 系統深色，但排除使用者明確選淺色的情況 */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) { --surface: var(--color-slate-800); }
}

/* 使用者明確選深色，優先於系統 */
:root[data-theme='dark'] { --surface: var(--color-slate-800); }
```

深色的變數值出現兩次（media query 內與 `[data-theme='dark']`），這是必要的重複，不是失誤。

本文件裁決寫法：把深色那組值定義成一份具名的 CSS 自訂屬性群（例如 `--dark-surface`），兩個選擇器都只做指派（`--surface: var(--dark-surface)`），數值本身只寫一次。這樣改色時不會漏改其中一處。

**三個選擇器都必須存在**（裸 `:root`、`@media` 內的 `:root:not([data-theme='light'])`、`:root[data-theme='dark']`），少任何一個就會有一種狀態壞掉：少了第一個則淺色沒有基底；少了第二個則系統深色不生效；少了第三個則手動切深色不生效。

### 5.2 避免閃屏的 inline script

`<head>` 內需要一段 `is:inline` 的 script，在畫面繪製前就決定主題：

```html
<script is:inline>
  try {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved
    }
  } catch {
    // localStorage 在無痕模式或封鎖 site data 的瀏覽器會直接 throw。
    // 這裡刻意不做任何事：屬性不設定就是「跟隨系統」，那是正確的退路。
  }
</script>
```

必須用 `is:inline`。Astro 預設會把 `<script>` 收進外部 chunk 並延後執行，那樣就來不及在繪製前設定屬性，會閃一下錯的顏色。

`try/catch` 是必要的，不是防禦性過頭：無痕視窗與封鎖 site data 的瀏覽器讀 `localStorage` 會直接丟例外，沒有 catch 會讓整段 script 中斷。

### 5.3 切換按鈕

頂部列右側一個按鈕，**在淺與深之間切換，只有兩種狀態**。

不做「跟隨系統」這個第三種狀態的理由：那要讓使用者理解「跟隨系統」這個概念，對一個查旅宿的人是多餘的認知負擔。首次進站沒有存過值時跟隨系統（§5.1 的屬性不存在狀態），一旦手動切換就固定，這已經涵蓋實際需求。

按鈕按下時的目標狀態，必須依「畫面目前實際是深色還是淺色」決定，不能只看 `localStorage` 有沒有值。首次進站在系統深色下，`localStorage` 是空的，此時按鈕應該切到淺色。實作需用 `matchMedia('(prefers-color-scheme: dark)').matches` 判斷當下的實際狀態。

按鈕需要：

- `aria-label` 說明目前狀態與按下後的效果，不能只有一個圖示
- 圖示變化（月亮 / 太陽）
- 寫入 `localStorage` 也要包 `try/catch`，理由同 §5.2

### 5.4 裁決：切換按鈕的程式碼併入同一段 inline script

**切換按鈕的行為寫在 §5.2 那段 `is:inline` script 裡，不另外開一個會被打包成 chunk 的模組。**

原本 §6.1 規劃了 `src/components/theme/toggle.ts`，本節推翻它。理由是量測腳本的三條既有防線會被打破：

| 位置 | 既有斷言 | 若切換按鈕變成外部 chunk |
|---|---|---|
| `measure-build-output.ts:204` | 詳細頁 JS chunk 數**剛好 1 個** | 變 2 個，4,288 頁全部失敗 |
| `measure-build-output.ts:212` | 詳細頁只允許 `SubsidyCalculator.astro` 前綴 | 多一個別的前綴，失敗 |
| `measure-build-output.ts:250` | `/about` 外部 chunk **0 個** | 變 1 個，失敗 |

第 204 與 212 條那兩道防線守的是 4,288 個詳細頁不要載入不該載入的東西，是整個檔案裡最有價值的檢查。為了一個約 15 行的 DOM 事件處理器而放寬它們，不划算。併入 inline script 之後這三條完全不必改動。

代價與取捨：

- inline 的程式碼會複製到每一頁。估計整段（防閃屏 + 切換）約 600 bytes，乘以 4,314 頁約 2.6 MB 原始大小，佔目前 dist/ 18.5 MB 的約 14%。低於 `ESCALATION_BYTES`（500 MB）非常多，可接受。實際數字需在實作時量測，本文件不對它下承諾。
- `is:inline` 的內容 Astro 完全不處理，所以必須是純 JavaScript 寫在 `.astro` 檔案裡，不能是 TypeScript 模組，也無法寫單元測試。這由 §10 的 e2e 測試覆蓋。

### 5.5 量測腳本的既有盲點

`countInlineModuleScripts()` 只算帶 `type="module"` 的內嵌 script。`is:inline` 產出的是不帶 `type` 的純 `<script>`，**現行檢查完全看不到它**。

若不處理，`/about` 明明有 600 bytes 的 inline JS，量測報告仍會印出「`/about` 的 JS：0 個」。那是一句謊話，會讓之後有人誤以為那一頁真的沒有 JS。

因此量測腳本必須新增一條檢查：算出不帶 `type="module"` 的內嵌 script 數量，並斷言每個抽樣頁面**剛好是 1 個**（就是主題那段）。這把盲點轉成防線：多了代表有人又塞了 inline script 進 BaseLayout，少了代表防閃屏的 script 不見了、深色模式會閃屏。

`/about` 的報告文字也要一併修正，不能再宣稱零 JS。

## 6. 檔案結構

### 6.1 新增

| 檔案 | 責任 |
|---|---|
| `src/styles/tokens.css` | 只有 CSS 自訂屬性：淺色基底 + 兩組深色覆寫 |
| `src/styles/components.css` | 語意化樣式：`.card`、`.btn`、`.badge`、`.field`、`.sidebar` 等 |
| `src/components/SiteHeader.astro` | 頂部導航列，含深色模式切換按鈕的標記 |
| `tests/visual/contrast.test.ts` | §4.3 那份對比度驗算，做成可重跑的測試 |
| `tests/visual/parse-tokens.ts` | 從 `tokens.css` 解析出實際色值，供上面那個測試使用 |

原本規劃的 `src/components/theme/toggle.ts` **已由 §5.4 裁決取消**，切換行為併入 `BaseLayout.astro` 的 inline script。

`parse-tokens.ts` 是必要的，不是多餘的一層。對比度測試若把色值抄一份寫在測試檔裡，那是在測「測試檔裡的副本」，不是在測 `tokens.css`。有人改了 `tokens.css` 卻沒改測試檔，測試照樣通過，§4.3 承諾的「之後改色時自動守住」就是空的。

`parse-tokens.ts` 需要讀 `src/styles/tokens.css`，用正規表示式抓出 `--變數名: oklch(L% C H)` 的三個數字，回傳變數名到色值的對照。解析不到預期的變數時必須 throw，不能靜默回傳空值讓測試假通過。

`tokens.css` 與 `components.css` 分開，因為責任不同：前者是值，後者是樣式規則。`global.css` 依序 import 兩者，順序不可顛倒（樣式規則要用到變數）。

### 6.2 修改

**`.astro` 檔案（18 個）**：加語意化 class。

全專案共 19 個 `.astro`（`find src -name "*.astro" | wc -l` 實際點算），其中 `explore/ExploreApp.astro` 另列在下方，故本項為 18 個：

`layouts/BaseLayout.astro`（加 header、inline script、頁面外框）、`pages/index.astro`、`pages/city/[city].astro`、`pages/hotel/[id].astro`、`pages/subsidy.astro`、`pages/about.astro`、`pages/404.astro`、`components/SiteFooter.astro`、`components/HotelDetail.astro`、`components/HotelSummary.astro`、`components/CityHotels.astro`、`components/ApprovedPlatforms.astro`、`components/ProgrammeRules.astro`、`components/PromoRaw.astro`、`components/OfficialLink.astro`、`components/CompactOfficialLink.astro`、`components/OfficialAnnouncementLink.astro`、`components/subsidy/SubsidyCalculator.astro`。

**JS 建 DOM 的檔案（3 個）**：在 TS 裡設 `el.className`。

`src/components/list/render-list.ts`、`src/components/filters/render-filters.ts`、`src/components/map/leaflet-map.ts`。

`leaflet-map.ts` 的 pin 顏色目前是寫死的 `#1d4ed8` 與 `#3b82f6`（`PIN_STYLE`，`leaflet-map.ts:33`），那是藍色，跟本次定案的藍綠色主色不搭，必須改。

但 Leaflet 的 `CircleMarkerOptions` 收的是字串色值，不是 CSS 變數，所以 pin 顏色**無法直接吃 `var(--token)`**。解法是在 `tile-config.ts` 或 `leaflet-map.ts` 定義兩組常數（淺色一組、深色一組），並在主題切換時重畫 pin 樣式。實作計畫需明確處理「切換主題後既有的 pin 要跟著換色」這件事，不能只設定初始顏色。

`HotelSummary.astro` 與 `render-list.ts` 的 class 必須在**同一個任務**內完成。`card-view.ts` 這個模組存在的唯一理由就是這兩者渲染同一種卡片，把 class 工作拆到兩個任務會在 class 這一層重新引入它當初要消除的分歧。兩邊的 class 名稱要逐字相同。

**`src/components/explore/ExploreApp.astro`**：把兩條 scoped 樣式搬到 `components.css`，順便修 §11 的缺陷。

**`scripts/measure-build-output.ts`**：加 CSS 大小預算檢查（§3.1）。

修改檔案總計 23 個：18 個 `.astro` + 3 個 JS 建 DOM 的 TS + `ExploreApp.astro` + 量測腳本。加上 §6.1 的 5 個新檔案，本次共動到 28 個檔案。

### 6.3 樣式撰寫規則

這條規則必須明確，否則實作者會各寫一套：

- **元件外觀**用語意化 class（`.card`、`.badge`、`.btn-primary`）。這些定義在 `components.css`，用 `var(--token)` 取色。
- **純版面**（flex、grid、gap、間距）可以直接用 Tailwind utility 寫在 `.astro` 樣板裡。為這種一次性的排版另外取語意名字是多餘的抽象。
- 分界線：**會不會需要換色或換主題**。會的，進語意化層；不會的（只是排列位置），用 utility。

方案選擇的實際好處：清單卡片與篩選面板都是 JS 建的 DOM，語意化 class 讓那些 TS 檔案只要寫 `el.className = 'card'`，而不是一長串 utility 字串。

## 7. 版面配置

### 7.1 桌機（1024px 以上）

```
┌──────────────────────────────────────────────┐
│ 頂部列：站名 · 導航 · 深色切換                │
├────────────┬─────────────────────────────────┤
│ 篩選側欄   │ 地圖（黏在上方，滑動時不跑掉）   │
│ 固定 280px │─────────────────────────────────│
│ 一直攤開   │ 「範圍內 N 家」+ 已選條件標籤    │
│            │─────────────────────────────────│
│            │ 卡片清單（在這裡滑動）           │
└────────────┴─────────────────────────────────┘
```

側欄用**固定 280px**，不用百分比。側欄裝的是打勾框、標籤文字與數量，這些有自然寬度，不需要隨螢幕變寬。用百分比在 2560px 螢幕上會變成 665px，一堆打勾框攤在超寬空白裡。

280px 的取值理由：最長的一行是設施名加數量（例如「溫泉設施」靠左、「2,014」靠右）。240px 會讓中文標籤與數字擠在一起或迫使換行；320px 則是浪費，那 40px 給地圖更有價值。

各螢幕寬下的實際佔比：

| 螢幕寬 | 側欄佔比 | 剩餘寬度 |
|---|---|---|
| 2560 | 11% | 2280px |
| 1440 | 19% | 1160px |
| 1280 | 22% | 1000px |
| 1024 | 27% | 744px |

**地圖用 `position: sticky` 黏在內容區上方。** 這是本站自己的排法，理由：本站的核心行為是「地圖範圍變動則清單跟著變」，地圖滑走的話那個連動就感覺不到了。黏住剛好解決這件事，又不需要引入模式切換的複雜度。

`sticky` 有一個會靜默失效的條件必須當成硬約束寫進實作：**只要任何一個祖先元素有 `overflow: hidden`、`auto` 或 `scroll`，`sticky` 就完全不生效，而且沒有任何錯誤訊息。** 做「固定側欄 + 可滑動內容」的版面時很容易順手加上 `overflow`，那正是會踩到的地方。

因此：

- 從 `<body>` 到地圖容器的整條祖先鏈上，不得出現 `overflow: hidden|auto|scroll`
- 必須明確指定 `top` 值（黏在頂部列下方，所以 `top` 等於頂部列高度），沒有 `top` 的 `sticky` 不會黏
- 實作時要在真實瀏覽器捲動驗證，不能只看 CSS 是否寫對

### 7.2 手機與平板（未滿 1024px）

桌機的黏住地圖在手機不可行：手機視窗高約 667px，地圖黏住吃掉 40% 之後剩不到內容。所以改成：

- 預設只有清單，上方一個「看地圖」按鈕
- 點了地圖全螢幕蓋上，右上角關閉
- 篩選同樣改成按鈕開啟的全螢幕面板

斷點取 1024px：744px 再分掉 280px 側欄，地圖只剩 464px，太窄。

### 7.2.1 全螢幕地圖覆蓋層必須呼叫 invalidateSize

Leaflet 會快取容器尺寸。容器從隱藏變成顯示、或尺寸改變之後，若不通知 Leaflet，會渲染出 0 高度或磁磚錯位的地圖。手機版的地圖是藏起來再蓋上全螢幕，正好踩在這個情況上。

實際查證：`MapHandle`（`src/components/map/leaflet-map.ts:17`）目前有 7 個方法，**沒有 `invalidateSize`**，`invalidateSize` 這個字在整個 `src/` 與 `lib/` 出現 0 次。

所以手機版覆蓋層的實作必須：

1. 在 `MapHandle` 加一個方法（例如 `refreshSize()`），內部呼叫 Leaflet 的 `map.invalidateSize()`
2. 覆蓋層開啟、容器已經有實際尺寸之後才呼叫它
3. 在真實手機尺寸的瀏覽器驗證磁磚沒有錯位，不能只看程式碼

這是本次唯一新增的互動行為，不只是套樣式，需要獨立任務。

### 7.3 設施篩選的漸進顯示

9 個設施全部攤開會讓側欄過長。預設顯示前 5 個，其餘 4 個收在「顯示其他 4 項」後面。

這是**只針對 9 個設施**的處理，不是把 17 項篩選全部收起來。側欄整體維持一直攤開。

### 7.4 其他頁面

| 頁面 | 排版 | 最大寬度 |
|---|---|---|
| 旅宿詳細頁（4,288 頁） | 單欄居中，照片排小格子 | 720px |
| 補助試算頁 | 單欄居中 | 560px |
| 關於頁 | 單欄居中 | 680px |
| 縣市頁 | 同首頁，縣市篩選鎖住（既有行為不變） | 同首頁 |
| 404 頁 | 居中一句話 + 回首頁連結 | 480px |

文字頁限制最大寬度的理由：一行太長時，眼睛從行尾回到下一行行首容易跳錯行。

## 8. 字體

**不使用任何網路字體，只用系統內建字體堆疊。**

理由很實際：一套涵蓋常用繁體中文字的字體檔案動輒 2 到 10 MB，使用者要等它下載完才看得到內文。系統字體是 0 KB。

定案堆疊：

```css
--font-sans:
  system-ui,
  -apple-system,
  'Noto Sans TC',        /* Android 與部分 Linux */
  'PingFang TC',         /* macOS / iOS */
  'Microsoft JhengHei',  /* Windows */
  sans-serif;
```

順序理由：`system-ui` 先行，讓各平台自己挑最適合的系統字，這通常就是該平台的繁中字體，也會跟著使用者的系統設定。後面幾個是具名退路，涵蓋 `system-ui` 解析不理想的舊瀏覽器。最後的 `sans-serif` 是最終保險。

數字與價格另外需要 `font-variant-numeric: tabular-nums`，讓卡片右側的房價數字對齊，不會因為數字寬度不同而參差。

### 8.1 目前的狀態不是「瀏覽器預設」，是「已被清空」

這點必須寫清楚，否則實作者會誤判工作量。

`global.css` 已經 `@import 'tailwindcss'`，而 Tailwind 的 preflight 已經生效。實際查證 `node_modules/tailwindcss/preflight.css`：

- 標題被設為 `font-size: inherit; font-weight: inherit`，所以 `<h1>` 到 `<h6>` 現在**全都跟內文一樣大、一樣粗**，完全沒有層級
- 清單被設為 `list-style: none`，所以 `<ul>` / `<ol>` 現在**沒有項目符號**

也就是說本站現在不是「瀏覽器預設樣式的 HTML」，而是「被重置過、比預設更貧乏」的 HTML。字級層級與清單符號都必須自己補回來，不是可選的美化。

### 8.2 字級與行高

必須在 `components.css` 定義一次，讓 18 個 `.astro` 檔案共用，不能各自發明。

| 用途 | 字級 | 行高 | 字重 |
|---|---|---|---|
| `h1`（頁面主標題） | 1.75rem（28px） | 1.3 | 700 |
| `h2`（區塊標題） | 1.25rem（20px） | 1.4 | 700 |
| `h3`（子標題、卡片名稱） | 1.0625rem（17px） | 1.5 | 600 |
| 內文 | 1rem（16px） | 1.7 | 400 |
| 次要文字（地址、說明） | 0.875rem（14px） | 1.6 | 400 |
| 小字（標籤、註記） | 0.75rem（12px） | 1.5 | 500 |

內文行高取 1.7 而非常見的 1.5：繁體中文字的字面比拉丁字母飽滿，行距太窄會讓整段看起來糊成一片。

另外需要一個 `.prose` 類別，只用在 `/about`、`/subsidy` 這類長文頁面，把 preflight 清掉的清單符號補回來（`list-style: disc` 與適當的左內距），並給段落之間垂直間距。不要在全域把 `<ul>` 的符號補回來，因為篩選側欄與導航列也用 `<ul>`，那些不該有符號。

## 9. 錯誤處理與退化

| 情況 | 行為 |
|---|---|
| `localStorage` 讀取丟例外（無痕、封鎖 site data） | 靜默忽略，退回跟隨系統 |
| `localStorage` 寫入丟例外 | 靜默忽略，當下切換仍生效，只是不記住 |
| 沒有 JavaScript | 深色模式跟隨系統（純 CSS 部分照常運作），切換按鈕無效。手機的地圖與篩選按鈕失效，但伺服器端渲染的內容照常可讀 |
| 卡片照片載入失敗 | 既有的 `error` 事件退回圖示行為不變，只是套上新樣式 |

「沒有 JavaScript」那一列很重要：主題的 CSS 部分完全不依賴 JS，所以無 JS 使用者仍然拿得到跟隨系統的深色模式。JS 只負責「手動覆寫」這一件加值功能。

## 10. 測試

視覺設計本身難以自動測試，因此只加真正能守住行為的測試，不做截圖比對：

1. **對比度驗算**（單元測試，`tests/visual/contrast.test.ts`）：§4.3 那 18 組，任何一組掉到門檻以下就失敗。這是唯一能自動守住無障礙的方式。
2. **深色模式切換**（e2e）：點按鈕後 `<html>` 的 `data-theme` 真的改變，重新載入後仍保留。
3. **focus outline 真的生效**（e2e）：點 pin 之後，被聚焦的卡片的 `outline-width` 計算值非零。這條直接守住 §11 修好的缺陷不再回歸。

前一個計畫的 6 條 e2e 測試與 418 條單元測試全部必須維持通過。

## 11. 順便修掉的既有缺陷

`ExploreApp.astro` 目前有這條 scoped 樣式：

```css
[data-explore-list] [data-focused='true'] {
  outline: 2px solid currentColor;
}
```

實際編譯出來是：

```css
[data-explore-list] [data-astro-cid-w4vzxhau][data-focused=true]{outline-offset:2px;outline:2px solid}
```

`data-astro-cid-w4vzxhau` 是 Astro 加的 scope 標記。但被聚焦的卡片是 `render-list.ts:228` 用 JS 建立並設定 `data-focused` 的，從來沒有設過那個 scope 標記，所以**這條樣式永遠對不上，點 pin 時卡片並沒有真的畫出外框**。

驗證方式：build 後 grep `dist/_astro/ExploreApp.*.css` 看到編譯結果，並 grep `render-list.ts` 確認只設 `data-focused`、沒設 scope 標記。

修法：把這條樣式搬到 `components.css`（全域，不受 scope 影響）。§10 的第 3 條測試守住它。

上一個計畫的 e2e 測試沒抓到，是因為它斷言的是 `[data-focused="true"]` 的數量，不是外框的計算樣式。

## 12. 明確不做的事

- 進場動畫、轉場動畫。hover 與 focus 的顏色變化有，其餘沒有
- 自訂圖示集。用 emoji 或系統內建符號
- 截圖比對測試（維護成本高於價值）
- 「列表 / 格狀」顯示切換
- 任何資料、篩選邏輯、地圖行為的改動
- Booking.com 的模式切換式版面（見 §2.1）
- 網路字體（見 §8）

## 13. 已知風險

| 風險 | 說明 |
|---|---|
| 23 個檔案的機械式改動範圍大 | 多數是加 class。實作計畫應把同形狀的機械編輯**批次成一個任務**（依頁面族群分 2 到 3 批），不要一個檔案一個任務。真正有風險的工作（基礎層與對比度測試、頂部列與量測腳本、outline 修正、sticky 版面、手機覆蓋層）才各自獨立成任務 |
| `position: sticky` 與 Leaflet 的互動未實測 | 見 §7.1 的硬約束。祖先鏈上任何 `overflow` 都會讓 sticky 靜默失效，需在真實瀏覽器捲動驗證 |
| 手機版全螢幕地圖覆蓋層是新增行為 | 見 §7.2.1。需要在 `MapHandle` 加 `invalidateSize` 的封裝，是本次唯一的介面變更 |
| 頂部列進 BaseLayout 會動到 4,288 頁的量測防線 | 見 §5.4 與 §5.5。量測腳本的修改**必須與頂部列在同一個任務同一個 commit 落地**，否則之後每個任務跑 `bun run measure:build` 都會失敗，實作者會去追錯的問題 |
| CSS 大小未知 | 見 §3.1，需納入量測腳本預算 |
| 主題切換後 pin 顏色要跟著換 | 見 §6.2。Leaflet 收字串色值不吃 CSS 變數，切換主題時必須主動重畫 pin 樣式 |
