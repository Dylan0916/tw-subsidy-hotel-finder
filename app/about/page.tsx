import Link from 'next/link'
import { OfficialAnnouncementLink } from '@/components/OfficialLink'
import { readMeta } from '@/lib/data/build-time'
import type { Meta } from '@/lib/types'

export const metadata = {
  title: '資料來源與授權 | 平日住宿補助旅宿地圖',
  description: '本站的資料來源、授權條款與免責聲明。',
}

function DataSourceSection({ meta }: { meta: Meta }) {
  return (
    <>
      <h2>旅宿名單與開放資料</h2>
      <p>
        參與旅宿名單來自交通部觀光署公告的活動專區。旅宿的地址、座標、房價、設施與
        照片來自觀光署的旅宿基本資料開放資料集，依政府資料開放授權條款第 1 版釋出。
      </p>
      <p>
        目前收錄 {meta.totalHotels.toLocaleString('zh-TW')} 家參與旅宿，其中{' '}
        {meta.matchedCount.toLocaleString('zh-TW')} 家比對到開放資料。
        另有 {meta.unmatchedCount.toLocaleString('zh-TW')} 家在開放資料集裡查不到，
        因此沒有座標，不會出現在地圖上，但仍收錄在清單中。
      </p>
    </>
  )
}

function DisclaimerSection() {
  return (
    <>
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
    </>
  )
}

function PromoTagSection() {
  return (
    <>
      <h2>加碼優惠標籤</h2>
      <p>
        優惠標籤是以關鍵字自動整理業者自填的原文，一定會有漏抓與誤判，僅供快速掃視。
        原文在每個旅宿的詳細頁完整保留。
      </p>
    </>
  )
}

export default function AboutPage() {
  const meta = readMeta()

  return (
    <main>
      <h1>資料來源與授權</h1>

      <DataSourceSection meta={meta} />
      <DisclaimerSection />
      <PromoTagSection />

      <p>
        <Link href="/">回到全台地圖</Link>
      </p>
    </main>
  )
}
