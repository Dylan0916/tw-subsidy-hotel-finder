import Image from 'next/image'
import { OfficialLink } from '@/components/OfficialLink'
import { PromoRaw } from '@/components/PromoRaw'
import type { HotelDetail as Hotel } from '@/lib/types'

function kindLabel(kind: Hotel['kind']): string {
  return kind === 'hotel' ? '旅館' : '民宿'
}

function PhotoSection({ hotel }: { hotel: Hotel }) {
  if (hotel.images.length === 0) {
    return null
  }

  return (
    <section>
      <h2>照片</h2>
      {hotel.images.map((src) => (
        <Image key={src} src={src} alt={hotel.name} width={400} height={300} unoptimized />
      ))}
    </section>
  )
}

function ContactSection({ hotel }: { hotel: Hotel }) {
  return (
    <section>
      <h2>聯絡方式</h2>
      <ul>
        {hotel.tel.map((number) => (
          <li key={number}>
            <a href={`tel:${number.replace(/[^0-9+]/gu, '')}`}>{number}</a>
          </li>
        ))}
      </ul>
      {hotel.websiteUrl !== null ? (
        <p>
          <a href={hotel.websiteUrl} target="_blank" rel="noopener noreferrer">
            旅宿官網
          </a>
        </p>
      ) : null}
    </section>
  )
}

function PriceSection({ hotel }: { hotel: Hotel }) {
  return (
    <section>
      <h2>房價</h2>
      {hotel.priceLow !== null && hotel.priceLow > 0 ? (
        <p>公告最低房價 {hotel.priceLow.toLocaleString('zh-TW')} 元起</p>
      ) : (
        <p>房價未公告</p>
      )}
      <p>以公告最低房價估算，實際房價依旅宿公告為準。</p>
    </section>
  )
}

function FacilitiesSection({ hotel }: { hotel: Hotel }) {
  if (hotel.facilities.length === 0) {
    return null
  }

  return (
    <section>
      <h2>設施</h2>
      <ul>
        {hotel.facilities.map((facility) => (
          <li key={facility}>{facility}</li>
        ))}
      </ul>
    </section>
  )
}

/** 無座標時明講原因，不讓地圖區塊消失得沒有解釋 */
function MissingCoordsNote({ hotel }: { hotel: Hotel }) {
  if (hotel.lat !== null && hotel.lng !== null) {
    return null
  }

  return (
    <section>
      <h2>地圖</h2>
      <p>這家旅宿在觀光署的旅宿登記資料中查不到座標，因此不顯示地圖，也不會出現在地圖檢視裡。</p>
    </section>
  )
}

export function HotelDetail({ hotel }: { hotel: Hotel }) {
  return (
    <main>
      <h1>{hotel.name}</h1>
      <p>
        {kindLabel(hotel.kind)} · {hotel.city}
        {hotel.town}
        {hotel.isOffshore ? ' · 離島' : ''}
      </p>
      <p>{hotel.address}</p>

      <PhotoSection hotel={hotel} />
      <ContactSection hotel={hotel} />
      <PriceSection hotel={hotel} />
      <FacilitiesSection hotel={hotel} />

      <PromoRaw promoRaw={hotel.promoRaw} />

      <MissingCoordsNote hotel={hotel} />

      <OfficialLink name={hotel.name} />
    </main>
  )
}
