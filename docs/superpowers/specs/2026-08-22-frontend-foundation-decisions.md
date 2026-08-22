# 前端基礎層 執行期決策紀錄

日期：2026-08-22
分支：`feat/frontend-foundation`（13 個 commit）
計畫：[2026-08-22-frontend-foundation.md](../plans/2026-08-22-frontend-foundation.md)
設計：[2026-08-22-frontend-design.md](./2026-08-22-frontend-design.md)

這份紀錄保留下來，因為它是 UI 計畫的輸入。每一條裁決都記錄了當時的決定、理由，
以及判斷錯誤的代價。25 條裁決中有 6 條是 controller 自陳判斷錯誤，其中 1 條
（R6）是撤回自己前一條裁決。

## 給 UI 計畫的重點

1. **不要把「標籤數增量」與「零標籤家數減量」相加。** 兩者計數基準不同（R2）。
2. **不要用截斷的視窗判斷文本。** 印上下文要印足夠長度或直接看全文（R5、R6）。
3. **鄉鎮一律用 `${city}|${town}` 複合鍵識別。** 全台 7 個跨縣市同名鄉鎮涵蓋
   287 家，裸名會多抓（R16）。
4. **spec 的家數會過期。** 這個分支自己就推翻了約 20 個 spec 數字。要精確數字時
   重新量測，不要引用文件（R19、R20）。
5. **`FilterState.facilities` 現在是字面聯集型別。** 設施名稱寫錯是 compile error
   而不是靜靜篩到 0 家。
6. **`calcSubsidy` 有四條前置條件，其中三條型別擋不住。** 見 `lib/subsidy/calc.ts`
   的檔頭，特別是生日券的活動期間與平日住宿不同。

## 執行前掃描的裁決（P1 至 P4）


P1 — Ruling: T3 Step 1 的測試期望 `fac` 為 `['溫泉設施', '寵物友善旅宿']`，但實作是
`FILTERABLE_FACILITIES.filter(...)`，輸出順序跟隨常數的宣告順序，實測結果是
`['寵物友善旅宿', '溫泉設施']`。改測試期望值，不改實作。
Why: 常數的順序是給 UI 排列篩選項用的，有意義；為了讓測試好寫而改動它，會讓
篩選面板的排列變成受測試擺佈。而 `.filter` 保序是 JS 的定義行為，不是巧合。
Cost if wrong: 無。這是可執行驗證的事實，已實測。

P2 — Ruling: T4 Step 7 的測試用了不存在的 helper（`buildMetaFixture`、
`buildHotelFixture`）。`scripts/health/checks.test.ts` 實際的 helper 是
`buildHotel(index, matched)`、`buildHotels(total, unmatched)`、
`buildMeta(totalHotels, cityCounts?, townCounts?)`，且 `buildHotel` 把縣市寫死為
宜蘭縣。斷言也要用該檔慣例的 `result.ok` 而非 `result.failures`。
改寫成用真實 helper、用宜蘭縣。
Why: 計畫寫「名稱依該檔案現有的寫法調整」是把查證工作丟給實作者，而那份查證我
在掃描時已經做完了。留著模糊指示等於邀請實作者自創 helper，那會讓同一個檔案裡
出現兩套 fixture 慣例。
Cost if wrong: 無。helper 簽章已實際讀過原始碼。

P3 — Ruling: T5 的 `verify-data.ts` 把 parse 出來的 JSON 直接標註成
`Meta` / `IndexEntry[]` / `HotelDetail[]`，然後拿非 optional 欄位跟 `undefined` 比。
改成以寬鬆形狀讀入再明確窄化。
Why: 這個腳本存在的目的就是驗證「資料是否符合型別的承諾」。把待驗證的資料標註成
它應該符合的型別，等於先假設結論成立，驗證就失去意義。實測 TypeScript 目前不會
對這種比較報錯，所以這不是編譯問題，是設計問題：一個把輸入當成已驗證的驗證器。
Cost if wrong: 腳本會多幾行型別窄化的樣板。若我判斷錯了（其實直接標註更好讀），
代價是可讀性略降，但驗證的語意正確性優先。

P4 — Ruling: T8 Step 5 把抽驗的期望家數寫成精確值（停車 2,233、離島 563 等），
但那些數字量測於 T5 重跑之前。T5 會對官網實際重爬，參與名單本來就會變動。
改成「約略值，偏離超過 5% 才回報」，並保留兩個必須成立的硬斷言：
「溫泉設施」大於 0、房價未公告的家數等於 `priceLow` 為 null 或 0 的實際筆數。
Why: 精確值會讓一個完全正確的執行（官網真的多了一家）失敗，而實作者面對失敗的
測試最可能的反應是改期望值去湊，那會讓這個抽驗從此失去意義。硬斷言留的是
「不該隨資料變動的性質」：設施名稱寫錯會讓某個篩選永遠是 0，那與名單增減無關。
Cost if wrong: 抽驗變寬鬆，若某個篩選欄位讀錯導致家數大幅偏移但仍在 5% 內，
會漏掉。實際上讀錯欄位造成的偏移遠大於 5%（例如停車讀設施字串會少 548 家，
偏離 24%），所以這個風險很低。

P5 — 已實測確認，非 ruling: bun 會自動執行 `prebuild`。實測
`{"prebuild":"echo PREBUILD-RAN","build":"echo BUILD-RAN"}` 執行 `bun run build`
會依序輸出兩者。T9 Step 6 的做法成立，不需改動。


## 執行期裁決（R1 至 R21）

Task 1 — Ruling (R1): 實作者提出的疑慮「Vercel 的 Routes created per Deployment
限制是 2,048，4,105 個靜態旅宿頁是否會撞到」不成立，架構決定維持不變。
Why: 查 Vercel 官方 limits 文件（https://vercel.com/docs/limits，last_updated
2026-08-03）的一手原文，兩條限制各自的適用範圍都寫得明確：
(1) 「Routes created per Deployment」計的是 vercel.json 裡每一條 rewrite /
    redirect / header，以及 Build Output API 設定的 routes。原文：「each
    rewrite, redirect, or header is counted as a Route」。靜態 HTML 檔案不在
    其中。文件確實提到 Next.js 會為 dynamic routes 自動產生 Route，但
    output: 'export' 加 generateStaticParams 會把每一頁實體化成 HTML 檔，
    執行期不存在需要解析的動態區段，所以最多是 1 個 route pattern，不是 4,105。
(2) 檔案數限制 15,000 那條，原文限定是「source files uploaded when creating a
    CLI Deployment」。對 build 產出的檔案，文件明說「there is no upper limit
    for output files created during a build」，實際約束是 build 逾時 45 分鐘，
    而本專案實測 12.8 秒。20,547 個產出檔案距離文件舉例的 100,000 還很遠。
Cost if wrong: 若我對 export 模式不產生 per-page Route 的推論有誤，首次部署會
失敗並回報超過 route 上限。屆時退路是把詳細頁改成瀏覽器端從縣市檔渲染，那是
架構改動。這個推論唯一的決定性驗證方式是實際部署一次，而目前還沒有 remote，
所以列為交付時的待辦，不阻擋後續任務。已知風險特徵清楚且偏低。
review: ✅ spec compliant, task quality Approved, 0 Critical, 0 Important
Task 2 — Ruling (R2): 實作者回報救回 186 家，低於 brief 寫的 230-240，並主張那個
預期值本身有算術誤差。我獨立跑過同一份資料驗證，實作者完全正確，brief 是我寫錯的。
接受 186 家為正確結果，不要求任何 regex 調整。
Why: 兩個誤差來源都在我身上，且都可重現：
(1) brief 把「新分類救回 185 家」與「regex 修正 +33 個標籤」直接相加。但那個 +33
    是在全部 1,214 筆上新增的標籤數，其中絕大多數落在本來就已經有標籤的旅宿身上，
    對「零標籤家數」沒有貢獻。實測只有 9 家（只被 regex 救回 6 + 兩者都命中 3）
    原本是零標籤。所以正確算式不是 185+33。
(2) 我探索階段量 185 家時，會員點數用的是較寬的 /會員點數|點數|.../，而寫進計畫時
    收緊成 /會員點數|紅利|回饋金|購物金/，去掉了裸的「點數」。收緊後新分類的貢獻
    降為 180（177 獨有 + 3 重疊）。同理 hasPromo 的 1,172 對 1,173 差一家，是因為
    我探索時的 NO_OFFER 含「、」「。」兩個單獨值，寫進計畫時去掉了。
結論：177 + 6 + 3 = 186，逐字使用計畫給定的 regex 算出，實作無疏漏。
實作者面對「數字對不上」時選擇回報而不是調鬆 regex 去湊，這正是那道 150 家門檻
想要產生的行為。
Cost if wrong: 若我這次驗證也錯了（例如兩份計數用了不同的資料基準），那被接受的
會是一個虛低的救回數，而真正的漏抓仍在。風險低，因為驗證腳本與實作者的腳本各自
獨立讀同一份 data/city/*.json，兩邊得到同一個 186。
Note for UI plan: 不要再把「標籤數增量」與「零標籤家數減量」相加。這兩個是不同的
計數基準，前者含已有標籤的旅宿。
review: dispatched（model sonnet）
Task 2 — Ruling (R3): review 的 Important 1（tags.ts:18 的變更歷程註解）成立，修。
Why: 該註解寫「原本只處理平台詞在前的寫法」，敘述的是舊程式碼曾經如何，正是專案
Global Constraint 明文禁止的 changelog 註解。這條規則是我自己放進計畫的，而違規的
註解也是我自己寫進 brief 的。計畫的作者身分不能替自己的產出評分。
Cost if wrong: 無。改成現在式敘述不影響行為。
Task 2 — Ruling (R4): review 的 Important 2（hasRealPromo 的 7 個測試缺 AAA 空行）成立，修。
Why: 專案測試規範要求 Act 與 Assert 以空行分隔，而同一個 diff 裡另外 7 個測試確實
有分隔，只有 hasRealPromo 那組是一行到底。同一次 commit 裡出現兩種風格，比統一用
任何一種都糟。純函式單行斷言本身可辯護，但檔案內不一致沒有辯護空間。
Cost if wrong: 無。
Task 2 — Ruling (R5): review 的 Important 3 拆成兩半，一半駁回、一半採納。
駁回「小禮」的部分。Reviewer 假設它會誤中「小禮堂」（婚宴場地）。實測整份資料
「小禮堂」出現 0 筆，而「小禮」出現 47 筆，逐筆看上下文全部是真的贈禮
（贈送／加贈／即贈 + 小禮／小禮物／小禮品）。移除它會為了防一個在語料裡不存在的
誤判而損失 33 個真命中。保留。
採納「生態」的部分，移除它。實測命中 9 筆，其中：
· 1 筆明確誤判：「民宿也注重綠色生態的保護，選用環保建材」講的是建材，不是活動。
· 1 筆邊界：「可漫步花園、生態園區，欣賞自然景觀」講的是園區景觀，不是提供的活動。
· 7 筆是真命中，但其中 6 筆同時被「體驗」或「導覽」命中，移除「生態」不影響它們。
淨效果：損失 1 個獨有真命中（「生態園區優惠票卷提供」），換掉 1 個明確誤判與
1 個邊界誤判。本任務的框架明說誤判比漏抓嚴重（漏抓使用者至少會去讀原文，誤判要
到現場才發現），所以這個方向是對的。
Why: 兩半的差別是實測而不是語感。Reviewer 對兩個 token 給了同構的推論，但資料顯示
一個推論成立、一個不成立。憑「這個 regex 看起來太寬」下判斷會兩個都改或兩個都不改，
兩種做法都會錯一半。
Cost if wrong: 移除「生態」後，若未來有旅宿只用「生態」描述真實的活動方案，會漏抓。
代價是那家的優惠原文仍完整顯示，使用者讀得到。另外要求加一個測試把這個決定釘住，
避免日後有人看到漏抓就把「生態」加回去而不知道當初移除的理由。
Task 2: minor (deferred): 體驗活動 的 DIY 沒有 i flag，小寫 diy 漏抓。實測命中的
Task 2 — Ruling (R6): 撤回 R5 移除「生態」的決定，恢復原 pattern。R5 的證據是錯的。
Why: 我在 R5 裡把「民宿也注重綠色生態的保護，選用環保建材」判為明確誤判，但那是
因為我只印出「生態」前後各 25 字就下判斷。實作者複量後指出該筆全文開頭是
「活動期間入住每房即贈神秘小禮物 +DIY體驗優惠券」，我獨立驗證確認：那家是熊讚民宿，
它同時含「體驗」「DIY」「小禮」，是真命中，而且移除「生態」對它毫無影響。
逐筆重算後，移除「生態」實際只影響 2 筆：
  · 墾丁沐林會館「墾丁在地水上活動及生態園區優惠票卷提供」→ 真實優惠，變成漏抓
  · 童年松花民宿「可漫步花園、生態園區，欣賞自然景觀」→ 純景觀描述，本來是誤判
所以真實的交換是 1 換 1，不是我說的 1 換 2。
在 1 換 1 的情況下改判保留，理由是這個 filter 的性質：優惠原文在卡片上永遠完整
顯示，所以誤判的代價是使用者點進去讀完發現沒有活動（一次白點，可自我修正），
而漏抓的代價是那家旅宿在篩選結果裡根本不出現，使用者無法察覺自己錯過了什麼。
對「探索用」的篩選而言，recall 比 precision 重要。我在 brief 裡寫的
「誤判比漏抓嚴重」是針對贈餐那種對「你會拿到什麼」做承諾的標籤，不適用於此。
Cost if wrong: 體驗活動 保留一個已知誤判（童年松花民宿），約占該標籤 36 筆中的 3%。
若這類純景觀描述的旅宿在未來資料裡大量增加，這個標籤的可信度會下降。UI 計畫需注意
優惠原文必須顯著顯示，那是這個誤判的緩解手段。
Note: R5 的教訓是不要用截斷的視窗判斷文本。印上下文時要印足夠長度，或直接看全文。
Task 2: fix round 2/5（撤回 R5，恢復 brief 原樣）
Task 3 — Ruling (R7): review 指出 FILTERABLE_FACILITIES 放在 scripts/output/build.ts，
但它的宣告用途是給前端篩選 UI 匯入，前端 import scripts/ 的東西方向是反的。這個位置是
brief Step 4 明訂的，不是實作者的選擇。裁決：不在 Task 3 改，把搬遷併入 Task 8。
Why: Task 8 建立 lib/filters/predicates.ts，是這個常數的第一個真正消費端。搬遷跟著
消費端走，才會有一個知道自己為什麼需要它的 review 在看。現在改等於在一個已經 Approved
的任務上多開一輪，而且搬到哪裡最合適要由消費端的形狀決定。
Cost if wrong: 若 Task 8 忘了搬，這個常數會留在 scripts/ 直到 UI 計畫，屆時前端會從
scripts/output/build.ts 匯入。已寫成 Task 8 的 carry-forward，並會出現在最終 review。
Task 3: complete (commits 8e83c2a..b36705c, review clean, 4 minors deferred, 1 carry-forward to Task 8)
Task 4 — Ruling (R8): 實作者拒絕新增 brief Step 7 要求的測試，理由是它與
scripts/health/checks.test.ts:159 的既有測試構成完全重複的 Arrange/Act/Assert。
裁決：接受，brief Step 7 是我的缺陷。
Why: 我用 git show b36705c 確認該測試在 Task 4 之前就存在（標題
'should not fail this gate when a county that was already zero in the previous meta
stays absent'），內容正是我 Step 7 想要的「0 到 0 不觸發告警」。專案測試規範明文
禁止重複測試（相同 Arrange + 相同 Act + 相同 Assert 即為重複，與標題用字無關）。
實作者改為把既有測試的縣市從基隆市換成雲林縣並加上守衛註解，行為覆蓋不變、文件性
提升，而且它用 mutation test 證明過那個測試有牙齒：暫時移除 checks.ts 的
previousCount > 0 條件，確認測試轉紅，再還原。那比新增一個測試更有力的證據。
Cost if wrong: 若那兩個測試其實有語意差異而我沒看出來，會少一個覆蓋。我已 diff 過
改動內容，唯一變化是縣市名稱與註解，斷言與 helper 呼叫完全相同，風險極低。
Lesson: 我執行前的掃描檢查了「Step 7 的 fixture helper 是否真實存在」，但沒檢查
「這個測試是否已經存在」。下次掃描要多一個問題：計畫要求新增的測試，是否重複了
既有測試。
review: dispatched（model sonnet）
Task 5 — Ruling (R9): 重跑後 totalHotels 由 4,105 增為 4,288（+4.5%），其中澎湖縣
由 181 增為 347（+92%），馬公市民宿由約 130 增為 265。我在派工時寫「偏離超過幾個
百分點代表爬取出錯而非資料真的變了」，這個增幅剛好踩在那條線上。裁決：接受新資料，
判定舊資料是被截斷的，不是新資料過度收集。
Why: 逐項排除過度收集的每一種機制，全部是實測而非推論：
(1) 重複 id：4,288 筆全部唯一，0 重複。切分 union 出錯的典型症狀不存在。
(2) 同名重複：同 city|town|kind|name 出現多次的組合 0 個。
(3) 跨鄉鎮外漏（最關鍵）：名稱切分用子字串比對，切分詞可能撈到其他鄉鎮的旅宿，
    而 town 是從查詢參數來的不是從資料來的，所以外漏會表現為 town 標錯。實測
    299 筆馬公市的地址全部含「馬公」，零外漏。全國 town 與地址不一致只有 5 筆
    （0.12%），正好是先前已知並記錄過的新莊區／新店區案例，全部 matchLayer 2，
    沒有新增。
(4) 覆蓋率缺漏：toleratedCoverageGaps 為空，代表切分後每個註冊檔名稱都找回來了。
(5) 資料來源真實性：4,284 筆比對到註冊檔且 id 來自註冊檔的 hotelId，無法憑空產生。
舊資料由 4107c58 產出，該 commit 早於後續修 crawl.ts 與 subdivide.ts 的三個
commit（b660e28、6ddc0d8、e70b14f）。馬公市民宿正是當初 6 個撞到 100 筆上限、
Task 5 — Ruling (R10): 實作者偏離「逐字照抄」的指示，在 verify-data.ts 加了一行
export {}。裁決：接受，brief 的程式碼有缺陷。
Why: 實測把那行刪掉會產生 TS1375「'await' expressions are only allowed at the top
level of a file when that file is a module, but this file has no imports or exports」，
而且 TypeScript 的錯誤訊息本身就建議「Consider adding an empty 'export {}' to make
this file a module」。brief 的程式碼有頂層 await 卻沒有任何 import 或 export，
在 strict 下不可能通過 typecheck。這是我寫 brief 時沒有實際跑過的後果。
Cost if wrong: 無。零邏輯變更，且是編譯器自己建議的修法。
Task 7 — Ruling (R11): review 的 Important（calc.ts:10-14 前置條件註解自我矛盾）成立，修。
Why: 標題宣告「本函式不檢查，呼叫端必須負責」，但第 3 點描述的是一個會拋錯的主動檢查，
兩者直接衝突；且第 3 點被放在「無法自行驗證上述兩點」這句結論之後，讀起來像附註而非
清單項目。具體危害不是排版：讀者若停在標題與 1、2 點，會類推第 3 點也是「靜靜算錯」，
於是跳過 parseNightlyRate 直接把未驗證的 priceLow 餵進 calcSubsidy。那個 throw 出現在
React render 路徑上且沒有 Error Boundary 時是元件或整棵樹崩掉，比這個任務要防的
「靜靜折抵 0 元」更糟。文字逐字來自我 brief 的 Step 4。
Cost if wrong: 無。純文件修正，不動行為。
Task 7 — Ruling (R12): review 的 Minor（rate.ts 先檢查正數再取整）我升級為必修，
併入同一輪修正。
Why: 實測 parseNightlyRate(0.5)、(0.9)、(0.1) 全部回傳 0，而 0 是這個函式自己
明文視為不可用的值（有一個 'should reject zero' 的測試）。把那個 0 餵進 calcSubsidy
會拋錯。也就是說，一個職責為「不可用就回 null」的邊界函式，回傳了會讓下游拋錯的值，
邊界對那個輸入完全失效。這不是理論問題，是可執行驗證的契約違反。
Skill 說 Minor 不進修正迴圈，但這一項與 R11 同檔同函式、修正是一行、且它在一個
「唯一職責就是不讓壞值過去」的函式上開了洞。同一輪處理比留給最終 review 合理。
修法：先 Math.floor 再檢查，而不是檢查未取整的值。Math.floor(NaN) 是 NaN、
Math.floor(Infinity) 是 Infinity，Number.isFinite 對兩者皆為 false，所以順序調換
不影響既有的 NaN 與 Infinity 防護。
Cost if wrong: 若有呼叫端其實依賴「0 到 1 之間的輸入回傳 0」這個行為，會壞掉。
目前零個呼叫端，且該行為違反函式自身的文件契約。
Task 7: minor (deferred): calc.test.ts 的兩個 throw 測試只斷言 .toThrow() 而不檢查
Task 8 — Ruling (R13): 實作者標記兩個超出 5% 容差的數字（離島 739 對 ~563 為 +31.3%、
民宿 2,932 對 ~2,754 為 +6.5%），並正確地沒有調整任何判斷式去追數字。裁決：兩者皆已由
R9 完全解釋，非新問題，不需處理。
Why: 算術完全閉合，實測而非推論。
離島：563 + 166（澎湖 181→347 的截斷回補）+ 10（金門 151→161）= 739，與實際
  的 739 完全吻合。澎湖是離島，所以 R9 查證過的那 166 家全部落進離島計數。
業別：旅館 +5、民宿 +178，合計 +183，與總筆數 4,288 − 4,105 = 183 完全吻合。
  馬公市民宿是回補的主體，所以增量集中在民宿是預期的。
Cost if wrong: 若這兩個增量其實另有來源而算術只是巧合吻合，會漏掉一個真實的資料問題。
風險極低，因為兩條算式各自獨立且都精確到個位數吻合。
Note: 實作者的處理方式正確：先對原始 index.json 欄位獨立複算確認判斷式沒錯，再回報
資料層的變化，而不是改判斷式。這正是那道「不要為了對上數字改實作」指示想要的行為。
review: dispatched（model sonnet）
Task 9 — Ruling (R14): review 的 Important（copy-data-to-public.ts 的刪除目標由
process.cwd() 算出、未錨定專案根）成立，修。
Why: 這是遞迴刪除。今天的風險有界（existsSync(source) 閘門 + 正常經 bun run build
呼叫時 cwd 固定為專案根），我實測從 /tmp 執行確實被閘門攔下。但那是靠 /tmp 剛好沒有
data/ 目錄，不是靠設計。一個同時有 data/ 與 public/data/ 的無關目錄，它的 public/data/
會被靜靜刪掉。本專案已經被工具改壞過檔案一次（bun init 覆蓋 .gitignore、弄掉 .env
的保護），所以「今天算得對」的破壞性操作不夠，要「不可能算錯」。
修法：錨定到 import.meta.dir（已實測在 Bun 可用且解析到腳本自身目錄）。
Cost if wrong: 若 import.meta.dir 在某個執行情境下不可用（例如未來換 bundler），
腳本會直接壞掉而不是刪錯東西。壞掉是安全的失敗方向。
Task 9 — Ruling (R15): controller 自行發現 fetchMeta 完全沒有測試（grep 為 0），
且 reviewer 指出全部 5 個測試都無法偵測錯誤的請求路徑，因為假 fetcher 忽略輸入參數。
裁決：兩者併入同一輪修正，加 3 個測試釘住三個函式各自請求的路徑。
Why: 這是一個「唯一職責就是去抓正確路徑」的模組，而它的測試套件無法驗證它抓對路徑。
fetchCityHotels 的 encodeURIComponent(city) 也完全沒被執行到。錯的路徑會讓 5 個測試
全數通過。這比覆蓋率不足嚴重，是測試無法證明模組做到它唯一的事。
Cost if wrong: 多 3 個測試。若我判斷錯（其實路徑不值得釘），代價是三個低價值測試。
fix round 1: dispatched（resume 原實作者）
Final — Ruling (R16): S1（towns 篩選用裸鄉鎮名）成立且是本輪唯一的實質 bug，必修。
Final — Ruling (R17): 200KB gzip 門檻（T5-3）改為兩段式而非單純提高。
Final — Ruling (R18): 採納 reviewer 對 S3 的偏好，讓 predicates.ts 改用
Final — Ruling (R19): 採納 reviewer 對 spec §3 全表過期數字的更正，並改用密度而非
Final — Ruling (R20): 那五個未動的數字，實測後只有兩個真的過期，且兩者的論證結論
Final — Ruling (R21): 上述 spec 矛盾由 controller 自己修，破例。

## 交付時仍存在的殘留

  · spec §3 的「房價達兩晚上限 4,021（98.0%）」實際為 4,202（98.2%），
    「設施字串含停車場 1,685」實際為 1,740。兩者的論證結論皆不受影響（R20）。
  · spec §12.4 用現在式描述「現在 commit 的 data/ 由 4107c58 產出」，該動作已完成。
    純文件時態問題，內容（含 4,105 筆那個歷史值）正確。
  · Fix 3 的小數房價收窄，目前資料不可達。
