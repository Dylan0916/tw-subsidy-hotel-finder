import Link from 'next/link'
import { CompactOfficialLink } from '@/components/OfficialLink'
import { hasRealPromo } from '@/lib/promo/tags'
import type { HotelDetail } from '@/lib/types'

function kindLabel(kind: HotelDetail['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

/**
 * 旅宿摘要。有照片就用縮圖，沒有就用固定尺寸的替代圖示。
 *
 * 實測只有 29.7% 的旅宿有照片，所以不能讓縮圖位置在缺照片時消失：
 * 那會讓清單左緣參差，視覺上像壞掉。固定框加替代圖示是 spec §9.1 評估過
 * 三種版面後選定的做法。
 */
export function HotelSummary({ hotel }: { hotel: HotelDetail }) {
  const thumbnail = hotel.images[0]

  return (
    <article>
      {thumbnail !== undefined ? (
        <img src={thumbnail} alt={hotel.name} width={104} height={104} loading="lazy" />
      ) : (
        <div aria-hidden="true">
          <span>{hotel.kind === 'hotel' ? '🏨' : '🏠'}</span>
          <span>{hotel.town}</span>
        </div>
      )}

      <div>
        {/* 這裡用 h2 是因為卡片預期直接位於頁面 h1 之下（例如 CityHotels 的
            縣市標題）。若之後把這個元件放進更深的區段（例如卡片牆裡再分類），
            要重新檢視這個階層假設，不能照抄 h2。 */}
        <h2>
          <Link href={`/hotel/${hotel.id}`}>{hotel.name}</Link>
        </h2>
        <p>
          {kindLabel(hotel.kind)} · {hotel.city}
          {hotel.town}
          {hotel.totalRooms !== null ? ` · ${hotel.totalRooms} 間房` : ''}
        </p>
        {hotel.promoTags.length > 0 ? (
          <p>{hotel.promoTags.join('、')}</p>
        ) : hasRealPromo(hotel.promoRaw) ? (
          <p>有加碼優惠</p>
        ) : null}
        <p>
          {hotel.priceLow !== null && hotel.priceLow > 0
            ? `${hotel.priceLow.toLocaleString('zh-TW')} 元起`
            : '房價未公告'}
        </p>
        <CompactOfficialLink name={hotel.name} />
      </div>
    </article>
  )
}
