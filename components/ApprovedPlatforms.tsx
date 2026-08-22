import { OfficialAnnouncementLink } from '@/components/OfficialLink'

const PLATFORMS: readonly string[] = [
  '易遊網',
  '可樂旅遊',
  '奧丁丁',
  '東南旅遊',
  'AsiaYo',
  'GOMAJI',
  '雄獅旅遊',
  'HotelOnline',
]

/**
 * 核定訂房平台。本站不放這些平台的連結，也不放 Agoda 或 Booking.com 之類
 * 未參與平台的連結：透過未參與平台訂房不能領補助，而放上連結會被讀成推薦。
 */
export function ApprovedPlatforms() {
  return (
    <section>
      <h2>核定的訂房平台</h2>
      <ul>
        {PLATFORMS.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <p>
        直接向有參加活動的旅宿訂房（電話或旅宿官網）也符合資格，不限於上列平台。
        但透過未參與活動的平台訂房不適用，例如 Agoda、Booking.com。
      </p>
      <p>
        以上規則整理自二手來源，官方 Q&amp;A 頁面在本站抓取時回應 HTTP 404，
        因此未取得一手原文。訂房前請以交通部觀光署官網公告為準。
      </p>
      <OfficialAnnouncementLink />
    </section>
  )
}
