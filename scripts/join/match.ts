import { parsePromoTags } from '../../lib/promo/tags'
import { isOffshore } from '../../lib/subsidy/offshore'
import type { HotelDetail, OpenDataHotel, ScrapedHotel } from '../../lib/types'

/** 移除裝飾性字元，讓兩份政府資料的名稱可以對上 */
export function normalizeName(name: string): string {
  return name.replace(/[\s　()（）\-－—]/g, '')
}

export function normalizePhone(tel: string): string {
  return tel.replace(/\D/g, '')
}

type Indexes = {
  byNameCityTown: Map<string, OpenDataHotel>
  byNameCity: Map<string, OpenDataHotel>
  byPhone: Map<string, OpenDataHotel>
}

function buildIndexes(openData: readonly OpenDataHotel[]): Indexes {
  const byNameCityTown = new Map<string, OpenDataHotel>()
  const byNameCity = new Map<string, OpenDataHotel>()
  const byPhone = new Map<string, OpenDataHotel>()

  for (const hotel of openData) {
    const name = normalizeName(hotel.name)

    // 用 has 檢查以保留第一筆，避免同名旅宿互相覆蓋
    if (!byNameCityTown.has(`${name}|${hotel.city}|${hotel.town}`)) {
      byNameCityTown.set(`${name}|${hotel.city}|${hotel.town}`, hotel)
    }

    if (!byNameCity.has(`${name}|${hotel.city}`)) {
      byNameCity.set(`${name}|${hotel.city}`, hotel)
    }

    for (const tel of hotel.tel) {
      const phone = normalizePhone(tel)

      if (phone !== '' && !byPhone.has(phone)) {
        byPhone.set(phone, hotel)
      }
    }
  }

  return { byNameCityTown, byNameCity, byPhone }
}

function findMatch(scraped: ScrapedHotel, indexes: Indexes): OpenDataHotel | null {
  const name = normalizeName(scraped.name)

  const exact = indexes.byNameCityTown.get(`${name}|${scraped.city}|${scraped.town}`)
  if (exact !== undefined) {
    return exact
  }

  const cityOnly = indexes.byNameCity.get(`${name}|${scraped.city}`)
  if (cityOnly !== undefined) {
    return cityOnly
  }

  for (const tel of scraped.tel) {
    const byPhone = indexes.byPhone.get(normalizePhone(tel))

    if (byPhone !== undefined) {
      return byPhone
    }
  }

  return null
}

/** 未命中者需要一個穩定的 id，用身分欄位做 hash，讓每天產出的 id 一致 */
function unmatchedId(scraped: ScrapedHotel): string {
  const identity = `${scraped.city}|${scraped.town}|${scraped.kind}|${normalizeName(scraped.name)}`
  const hash = new Bun.CryptoHasher('sha256').update(identity).digest('hex').slice(0, 12)

  return `unmatched-${hash}`
}

function toDetail(scraped: ScrapedHotel, match: OpenDataHotel | null): HotelDetail {
  const offshore = isOffshore(scraped.city, scraped.town)
  const fallbackAddress = `${scraped.city}${scraped.town}${scraped.addressFromOfficial}`

  return {
    id: match?.hotelId ?? unmatchedId(scraped),
    name: scraped.name,
    city: scraped.city,
    town: scraped.town,
    address: match?.address ?? fallbackAddress,
    addressFromOfficial: scraped.addressFromOfficial,
    tel: scraped.tel.length > 0 ? scraped.tel : match?.tel ?? [],
    kind: scraped.kind,
    stars: match?.stars ?? 0,
    lat: match?.lat ?? null,
    lng: match?.lng ?? null,
    priceLow: match?.priceLow ?? null,
    priceHigh: match?.priceHigh ?? null,
    totalRooms: match?.totalRooms ?? null,
    facilities: match?.facilities ?? [],
    images: match?.images ?? [],
    websiteUrl: match?.websiteUrl ?? null,
    reservationUrls: match?.reservationUrls ?? [],
    promoRaw: scraped.promoRaw,
    promoTags: parsePromoTags(scraped.promoRaw),
    isOffshore: offshore,
    parkingSpaces: match?.parkingSpaces ?? 0,
    matched: match !== null,
  }
}

export function joinHotels(
  scraped: readonly ScrapedHotel[],
  openData: readonly OpenDataHotel[],
): HotelDetail[] {
  const indexes = buildIndexes(openData)

  return scraped.map((hotel) => toDetail(hotel, findMatch(hotel, indexes)))
}
