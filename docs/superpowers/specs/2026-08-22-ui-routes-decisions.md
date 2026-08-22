# UI 第一份計畫的執行期決策紀錄

實作計畫：[2026-08-22-ui-routes-and-logic.md](../plans/2026-08-22-ui-routes-and-logic.md)
Spec：[2026-08-22-frontend-design.md](2026-08-22-frontend-design.md)
執行方式：Subagent-Driven，9 個任務、16 個 commit、5 輪 fix round
最終狀態：345 pass / 0 fail、typecheck exit 0、真實路由 4,313 頁

這份文件保留執行期做的 21 條裁決。ledger 本身是 gitignored 的 scratch，`git clean`
會清掉它，而下面這些是寫第二份計畫時會用到的輸入。

---

## 給第二份計畫的重點（先讀這段）

**一、實測數字在 spec §15.1，量測方法有兩個坑。**
`out/` 大小要用 `statSync().size` 的內容位元組，不要用 `du`（磁碟區塊捨入會虛胖三成）。
每頁重量的分子只取 `out/hotel/`，不要用整個 `out/`（每新增一類路由都會讓它虛胖）。

**二、spec §5.2 有一半沒做，見 spec §15.2。**
地圖範圍與縮放層級的 URL 同步不存在，而且不在任何延後清單裡。

**三、金額邏輯已經收斂完畢，不要重寫。**
`lib/subsidy/stay.ts` 的 `calcStaySubsidy` 收斂了「有無合格平日」乘「生日券可否使用」
的 2×2。**不要自己組那個 2×2**，也不要直接呼叫 `calcSubsidy`。

**四、數 build 產物的 HTML 內容時，`grep -c` 與 `sort -u` 會算出兩倍。**
Next.js 的 RSC payload 把可視 DOM 再序列化一份到 `<script>` 裡。要用 Node 的
`matchAll` 並**先切出可視 DOM 區段**（`<main>` 到 `self.__next_f` 之間）。
`grep -rn`／`grep -rln` 用來找「字串在哪個檔案哪一行」是可以的，那不是計數。

**五、寫計畫時要跑兩種 self-review，兩種抓到的東西不一樣。**
逐任務把 Interfaces 區塊對照**自己任務的步驟程式碼**（抓 Ruling U7、U11 那型），
以及逐條把 **spec 原文**（不是自己的摘要）對照任務清單（抓 U15、U19 那型）。

---

## 一、單一真實來源（本輪最反覆出現的一類）

這一類佔了 21 條裁決裡的 6 條。每一次都是「同一個概念在兩個地方各定義一份」。

| 概念 | 權威來源 | 曾經重複在哪 |
| --- | --- | --- |
| 可篩選的加碼優惠標籤 | `lib/promo/tags.ts` 的 `PROMO_TAGS`（由 `TAG_PATTERNS` 推導） | `lib/filters/url.ts` 曾重列 11 個字面值 |
| 兩個獎助的活動期間 | `lib/subsidy/eligible-nights.ts` 的 `WEEKDAY_WINDOW` / `BIRTHDAY_WINDOW` | `app/page.tsx` 曾硬寫 `9/1`、`9/10` |
| 排除的連續假期 | 同上檔案的 `EXCLUDED_RANGES`（含 `label` 欄位） | `components/ProgrammeRules.tsx` 曾自己列一份，**而且漏了一筆** |
| 官網網址 | `components/OfficialLink.tsx` 的 `OFFICIAL_URL` | 三個具名元件共用，頁面不得自己寫 `<a>` |
| 22 個縣市 | `meta.cityCounts` | 不得硬寫常數（會與 pipeline 的 `districts.ts::CITIES` 打對台） |
| 「有沒有加碼優惠」 | `lib/promo/tags.ts` 的 `hasRealPromo` | 卡片與詳細頁曾用 `promoRaw.trim() !== ''` |

**Ruling U2**：`url.ts` 原本要重列 11 個 promo 標籤，計畫自己也寫了「加個測試釘住會更好，
但需要一份執行期的權威清單」。**那份清單其實已經存在**（`TAG_PATTERNS`），只是模組私有。
改為匯出 `PROMO_TAGS` 並加型別層的窮盡檢查。

**Ruling U14（真實 bug，實作者主動回報疑慮才發現）**：`ProgrammeRules.tsx` 自己列的
連假清單只有三筆，而 `EXCLUDED_RANGES` 有四筆，**漏掉行憲紀念日 12/25 至 12/27**。
排除區間對**兩個**獎助都生效，而生日券期間到 12/31，所以那個遺漏會讓使用者以為
12/26 能領 1,200 元。修法是把 `EXCLUDED_RANGES` 改為匯出並加 `label` 欄位，
把假日名稱從行末註解變成資料。

**Ruling U18（真實 bug，九個逐任務 review 全部漏掉，最終全分支 review 才抓到）**：
「有沒有加碼優惠」的權威定義是 `hasRealPromo`（會把原文「無」判為沒有優惠），
但 `HotelSummary.tsx` 與 `PromoRaw.tsx` 用的是 `promoRaw.trim() !== ''`。
**實測落差 41 家**：那 41 家的原文是「無」，卡片卻顯示「有加碼優惠」、
詳細頁還渲染出一個標題「加碼優惠」而內容是「無」的區塊。已出貨在 4,288 頁 HTML 上。

**為什麼逐任務 review 抓不到**：每個 review 的範圍都是「這個任務的 diff」，
而 `trim() !== ''` 在它自己的 diff 裡看起來完全合理。**要看見它得同時知道
`lib/promo/` 有一個權威定義存在**，那是跨任務的視野。

**Ruling U16（相反方向的教訓）**：控制器曾下指令「`taiwantravel.tad.gov.tw` 在整個
repo 只能出現一次，這條沒有例外」。實作者掃到三處後**停下來回報而非硬改**。
實查發現那是三個不同的網址（UI 的官網首頁、爬蟲的兩個端點）。
**「同一個字串只能出現一次」與「同一個概念只能有一份定義」是兩件事**，
前者是機械規則、後者才是真正要的。寫死機械規則會逼實作者做出錯的重構。

---

## 二、編譯期守門員的模式（已用在三處）

型別是編譯期的，執行期需要值時就會出現「型別新增成員但執行期清單忘了改」的漂移。
本輪建立了一個模式並複用了三次：

```ts
type CoveredTag = (typeof TAG_PATTERNS)[number]['tag']
type AssertNever<T extends never> = T
type _EveryTagHasPattern = AssertNever<Exclude<PromoTag, CoveredTag>>
```

用**型別別名**而不是 `const`，因為 `noUnusedLocals` 只管值不管型別
（本專案目前沒開那個旗標，也沒有任何 linter，但這樣寫將來打開也不受影響）。

已用在：`lib/promo/tags.ts` 的 `PromoTag`、`lib/filters/url.ts` 的 `Kind`、
`app/subsidy/page.tsx` 的 `ProgrammePhase`（`assertNeverPhase`）。

**每一次都實跑驗證過有牙齒**：暫時在型別加一個假成員、確認 typecheck 失敗且錯誤
指向那個守門員、還原後確認 `git diff` 為空。**沒驗證過的編譯期檢查就是裝飾品。**

---

## 三、量測與驗證的陷阱

**Ruling U4（先量再猜，省下最後一刻才炸的失敗）**：Task 9 原本要用
`encodeURIComponent(city)` 去找縣市頁。**Next.js 靜態匯出在磁碟上寫的是原文 UTF-8**
（`out/city/雲林縣` 存在，百分比編碼的形式不存在），所以那個寫法會讓 22 個縣市
全部報「不存在」，而且會在最後一個任務、其他全綠之後才炸。
處置：讓 Task 6（本來就要 build 並檢查那 22 頁）順手多印三行探測輸出，把事實
帶給 Task 9。**版本相關的磁碟行為不可用推理決定。**

順帶定案：Next 附帶的 404 檔案就是 `out/404.html`、`out/404/index.html`、
`out/_not-found/index.html` 三個，算真實路由頁數時要扣掉。

**Ruling U6**：`measure-build-output.ts` 的「每頁平均重量」原本是整個 `out/` 除以
旅宿頁數，所以**每新增一類路由都會讓它虛胖**。Task 1 量到 28.4 KB／頁、
Task 6 量到 40.4 KB／頁，中間沒有任何人改過詳細頁。已改為分子只取 `out/hotel/`，
並分開印「每頁真實成本」與「部署總量」。

**Ruling U13**：`grep -c` 與 `sort -u` 在 build 產物的 HTML 上會算出**兩倍**。
原因不是「超長單行 CJK」，而是 **RSC payload 把可視 DOM 再序列化一份到 `<script>` 裡**。
要用 Node 的 `matchAll` 並先切出可視 DOM 區段。

**斷言必須有牙齒，而且要雙向。** Task 9 的頁數斷言驗過四種：正常、少一個縣市頁
（必須**指名說出是哪一個縣市**，不能只說總數不符）、少一個旅宿頁、**多一個頁**。
最後那種是實作者沒驗、review 補做的。**單向的斷言只有一半的價值。**

**時區的坑（Task 8）**：`meta.scrapedAt` 是 UTC ISO 字串，`'...T08:44:45.926Z'` 對
台灣使用者是**下午 4 點 44 分**。而 `toLocaleString()` 不指定 `timeZone` 時用的是
**執行 build 那台機器的時區**，本機是台北所以看起來對、CI 上是 UTC 就錯。
必須明確寫 `timeZone: 'Asia/Taipei'`，並用 `TZ=UTC` 重跑驗證輸出不變。

---

## 四、約束的解釋（後續計畫沿用）

**「巢狀不超過 4 層」指控制流巢狀，不是 JSX 元素樹深度。** Task 1 的 review 定案，
理由是這條約束與函式長度、檔案長度同屬複雜度指標，而 JSX 深度是版面結構。

**「函式 50 行內」是 MUST 級，JSX 元件也算。** Task 1 與 Task 3 各因這條被退回修
一輪；Task 6 之後改為在 dispatch 裡**前置提醒**，Task 6 至 9 全部一次過。
**把已知會踩的約束前置告知，比事後 review 退回便宜得多。**

**可及性不是可選項，也不是 bloat。** Task 6 與 Task 7 各因此被退一輪。
本輪確立的具體要求：頁尾用 `<footer>`（`contentinfo` landmark）、標題階層不跳級、
**同一頁不得有文字重複的標題**、清單用 `<ul>`／`<li>`、對照關係用真的 `<table>`
加 `<th scope>`、外部連結要有可讀的連結文字。

**清單裡大量重複的連結要給不同的無障礙名稱。** 花蓮縣一頁有 632 張卡片，
每張都有到官網查證的連結。實作者的做法（控制器只要求了前半）：
可見文字精簡成「到官網查證」，`aria-label` 帶入旅宿名稱（WCAG 2.4.4 link purpose），
**而且 `aria-label` 開頭必須逐字保留可見文字**，否則語音操控使用者說出可見文字時
配不到那個連結（WCAG 2.5.3 label in name）。

---

## 五、控制器自己犯的錯（寫下來因為都會再犯）

**心算的數字錯了兩次。** commit message 裡的「每頁約 24KB」實際是 20.7KB；
計畫寫「預期 14 個測試」實際是 13 個，而且 pre-flight 掃描時我還「確認」了自己的
錯誤數字。**計畫裡任何數字都要用工具產生，不要心算。**

**Interfaces 區塊與自己任務的步驟程式碼不一致，兩次（U7、U11）。**
一次是型別的 union 少寫一個成員，一次是宣告 `Consumes: OfficialLink` 但程式碼沒用它。
pre-flight 掃描檢查了**跨任務**的 Interfaces 對 Interfaces，沒檢查**每個任務的
Interfaces 對自己的程式碼**。

**改寫 spec 措辭時弄掉了一半的要求（U19）。** 把 §5.2「篩選狀態與地圖範圍同步到 URL」
改寫成只講篩選狀態，而且沒放進延後清單。**self-review 要對照 spec 原文，不是對照
自己的摘要。**

**接受了一個對自己不利的錯誤前提（U17）。** 實作者說「你的裁決檔會造成 5 層巢狀，
違反你自己訂的規則」，我沒有自己去數就照收了。實際是三個平行的 `if`，最深 4 層。
**那句話聽起來像自省，所以我放鬆了。接受一個對自己不利的錯誤前提，跟接受一個
對自己有利的錯誤前提，一樣是沒有查證。**

**列舉式的禁令永遠有漏（U20）。** 每個 dispatch 都禁止了 `git stash`／`checkout`／
`reset`／`clean`，但沒禁 `git add -f`，結果一份 gitignored 的 scratch 報告被強制
加進 commit，差點 merge 進 `main`。**改成白名單**：只允許 `git add <明確路徑>` 與
`git commit`。

**判斷平行安全時只看了檔案集（U8）。** 我讓一個 implementer 與一個 reviewer 平行
執行，理由是「檔案集不重疊、reviewer 唯讀」。但那個 reviewer 為了比對測試基線跑了
`git stash -u`，**捲走了 implementer 尚未 commit 的工作並誤 drop 掉**（它自己救回來
並主動揭露，零損失）。**`git stash` 影響整個工作目錄，不分檔案集。檔案集不重疊
不等於平行安全。** 此後不再讓 implementer 與任何 reviewer 平行，並在每個 reviewer
的 dispatch 加上禁止改動工作目錄的 git 指令。

---

## 六、值得保留的做法

**風險探測任務排第一。** Task 1 同時是「把詳細頁補到完整內容」與「量測 4,288 頁的
輸出規模」。若量出來不可行，退路是架構改動（詳細頁改成瀏覽器端渲染），
先量再疊功能省下的是十幾個元件任務的重寫。上一份計畫也是這樣拆的，兩次都值得。

**把前一個任務的教訓前置告知下一個任務。** Task 6 之後每個 dispatch 都帶上
「函式 50 行內」「巢狀指控制流」「可及性不是可選項」的前置提醒，
Task 6 至 9 因此沒有一個為這些理由被退回。到 Task 8 時實作者已經開始**主動套用
先前裁決的理由到新的地方**（自己發現 `/about` 也需要官網連結，因為那與 Task 7 被開的
HIGH 是同一個問題），那比逐條檢查便宜得多。

**要求實作者「測試對不上時先懷疑實作，不准改期望值湊綠」。**
Task 2 的每個金額控制器都先實跑驗證過才寫進 brief，所以這條指令是安全的。
上一輪就是靠實作者停下來回報，才抓到控制器的兩個錯誤數字。

**最終全分支 review 的範圍要刻意設成「跨任務才看得出來的問題」**，
不要重做逐任務檢查（那些都已經個別過關了）。U18 那個 41 家的 bug 就是這樣抓到的。
