import Link from 'next/link'
import { HotelSummary } from '@/components/HotelSummary'
import type { HotelDetail } from '@/lib/types'

export function CityHotels({ city, hotels }: { city: string; hotels: readonly HotelDetail[] }) {
  if (hotels.length === 0) {
    return (
      <main>
        <h1>{city}</h1>
        <p>{city}目前沒有旅宿參與這次的平日住宿及生日券獎助活動。</p>
        <p>
          這不是查詢錯誤。本站每天重新抓取交通部觀光署公告的參與名單，
          {city}在最近一次抓取時確實是 0 家。
        </p>
        <p>
          <Link href="/">回到全台地圖</Link>
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>
        {city}（{hotels.length.toLocaleString('zh-TW')} 家）
      </h1>
      <ul>
        {hotels.map((hotel) => (
          <li key={hotel.id}>
            <HotelSummary hotel={hotel} />
          </li>
        ))}
      </ul>
      <p>
        <Link href="/">回到全台地圖</Link>
      </p>
    </main>
  )
}
