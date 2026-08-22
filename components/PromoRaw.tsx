import { hasRealPromo } from '@/lib/promo/tags'

/**
 * 加碼優惠原文。標籤解析一定會有漏抓與誤判（實測 1,250 家有原文，其中 628 家
 * 抽不出任何標籤），所以原文必須完整顯示，標籤只是輔助掃視。
 */
export function PromoRaw({ promoRaw }: { promoRaw: string }) {
  if (!hasRealPromo(promoRaw)) {
    return null
  }

  return (
    <section>
      <h2>加碼優惠</h2>
      <p>以下為業者自行填寫的原文。標籤為自動整理，僅供參考，實際內容以旅宿公告為準。</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{promoRaw}</p>
    </section>
  )
}
