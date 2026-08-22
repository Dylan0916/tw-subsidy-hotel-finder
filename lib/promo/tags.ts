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
