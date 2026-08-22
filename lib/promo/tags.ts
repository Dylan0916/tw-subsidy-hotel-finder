import type { PromoTag } from '../types'

/**
 * 把官網「加碼優惠內容」的自由文字抽成可篩選的標籤。
 *
 * 這個解析一定會有漏抓與誤判，因為原文是業者自行填寫、含 emoji 與排版符號。
 * 因此 promoRaw 原文必須永遠保留並可在 UI 展開，標籤只用於篩選與快速掃視。
 */
const TAG_PATTERNS = [
  { tag: '官網訂房限定', pattern: /官網|官方網站/ },
  {
    tag: '電話訂房限定',
    pattern: /電話訂房|訂房專線|來電訂房|電話預訂|限電話|電話或[^，。]{0,6}訂房/,
  },
  { tag: 'LINE訂房', pattern: /LINE|Line\s*訂房|@[a-zA-Z0-9_-]{4,}/ },
  {
    tag: 'OTA不適用',
    // 涵蓋兩種語序：平台詞在否定詞之前（訂房網站…不），以及否定詞在平台詞之前（不可使用訂房網站）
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
] as const satisfies ReadonlyArray<{ tag: PromoTag; pattern: RegExp }>

/** 可篩選的加碼優惠標籤，順序即 parsePromoTags 的輸出順序。 */
export const PROMO_TAGS: readonly PromoTag[] = TAG_PATTERNS.map((entry) => entry.tag)

/**
 * PromoTag 新增成員但忘了加 pattern 時，這裡會編譯失敗。
 * 少一個 pattern 的後果是那個標籤永遠解析不出來，而且沒有任何錯誤。
 */
type CoveredTag = (typeof TAG_PATTERNS)[number]['tag']
type AssertNever<T extends never> = T
type _EveryTagHasPattern = AssertNever<Exclude<PromoTag, CoveredTag>>

export function parsePromoTags(promoRaw: string): PromoTag[] {
  if (promoRaw.trim() === '') {
    return []
  }

  // 依 TAG_PATTERNS 的宣告順序輸出，讓相同語意的文字產生一致的標籤順序
  return TAG_PATTERNS.filter(({ pattern }) => pattern.test(promoRaw)).map(({ tag }) => tag)
}

/**
 * 業者只寫了「無」、只重述活動名稱、或根本沒填而留下表單樣板提示字時，
 * 視為沒有加碼優惠。實測 41 家屬於這三種形態。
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
