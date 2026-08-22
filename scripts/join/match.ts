import { parsePromoTags } from '../../lib/promo/tags'
import { isOffshore } from '../../lib/subsidy/offshore'
import type { HotelDetail, OpenDataHotel, ScrapedHotel } from '../../lib/types'

export class DuplicateHotelIdError extends Error {
  readonly name = 'DuplicateHotelIdError'
  readonly id: string
  readonly hotelNames: string[]

  constructor(id: string, hotelNames: string[]) {
    super(`重複的旅宿 ID: ${id} (旅宿: ${hotelNames.join(', ')})`)
    this.id = id
    this.hotelNames = hotelNames
  }
}

/** 移除裝飾性字元，讓兩份政府資料的名稱可以對上 */
export function normalizeName(name: string): string {
  return name.replace(/[\s　()（）\-－—–]/g, '')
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

  // 第一遍：追蹤每個電話號碼有哪些旅宿聲稱擁有它，計算依據為不同旅宿身分，不以出現次數計
  const phoneToHotels = new Map<string, Set<string>>()

  for (const hotel of openData) {
    for (const tel of hotel.tel) {
      const phone = normalizePhone(tel)

      if (phone !== '') {
        if (!phoneToHotels.has(phone)) {
          phoneToHotels.set(phone, new Set())
        }

        phoneToHotels.get(phone)!.add(hotel.hotelId)
      }
    }
  }

  // 第二遍：建立索引，但排除共享的電話號碼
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

      // 只索引單一旅宿擁有的電話號碼。共享的號碼會被排除，避免誤判為錯誤的旅宿
      // （計算對象為不同旅宿身分，同一旅宿列出相同號碼多次者不受影響）
      if (phone !== '' && phoneToHotels.get(phone)?.size === 1 && !byPhone.has(phone)) {
        byPhone.set(phone, hotel)
      }
    }
  }

  return { byNameCityTown, byNameCity, byPhone }
}

/** 命中的 open data 旅宿，附帶命中所依賴的比對層級 */
type MatchResult = {
  hotel: OpenDataHotel
  layer: 1 | 2 | 3
}

/**
 * 依序嘗試三層比對，並回報是哪一層命中的。層級數字越大代表依據越弱：
 * 層級 2、3 命中時，open data 的地址（因而地圖座標）所在的鄉鎮
 * 可能與官網回報的鄉鎮不一致，這個資訊由呼叫端寫入 HotelDetail.matchLayer
 * 供稽核使用。
 */
function findMatch(scraped: ScrapedHotel, indexes: Indexes): MatchResult | null {
  const name = normalizeName(scraped.name)

  const exact = indexes.byNameCityTown.get(`${name}|${scraped.city}|${scraped.town}`)
  if (exact !== undefined) {
    return { hotel: exact, layer: 1 }
  }

  const cityOnly = indexes.byNameCity.get(`${name}|${scraped.city}`)
  if (cityOnly !== undefined) {
    return { hotel: cityOnly, layer: 2 }
  }

  for (const tel of scraped.tel) {
    const byPhone = indexes.byPhone.get(normalizePhone(tel))

    if (byPhone !== undefined) {
      return { hotel: byPhone, layer: 3 }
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

/**
 * 官網某些列自己的地址欄位就已經帶了縣市鄉鎮開頭，這裡只補上缺的部分。
 * 不修補官網欄位本身內部的重複（例如同一列裡縣市鄉鎮出現兩次），那是他們的資料，
 * 猜測著去收斂等於在編資料。
 */
function buildFallbackAddress(scraped: ScrapedHotel): string {
  if (scraped.addressFromOfficial.startsWith(scraped.city)) {
    return scraped.addressFromOfficial
  }

  return `${scraped.city}${scraped.town}${scraped.addressFromOfficial}`
}

function toDetail(scraped: ScrapedHotel, match: MatchResult | null): HotelDetail {
  const offshore = isOffshore(scraped.city, scraped.town)
  const fallbackAddress = buildFallbackAddress(scraped)
  const hotel = match?.hotel

  return {
    id: hotel?.hotelId ?? unmatchedId(scraped),
    name: scraped.name,
    city: scraped.city,
    town: scraped.town,
    address: hotel?.address ?? fallbackAddress,
    addressFromOfficial: scraped.addressFromOfficial,
    tel: scraped.tel.length > 0 ? scraped.tel : hotel?.tel ?? [],
    kind: scraped.kind,
    stars: hotel?.stars ?? 0,
    lat: hotel?.lat ?? null,
    lng: hotel?.lng ?? null,
    priceLow: hotel?.priceLow ?? null,
    priceHigh: hotel?.priceHigh ?? null,
    totalRooms: hotel?.totalRooms ?? null,
    facilities: hotel?.facilities ?? [],
    images: hotel?.images ?? [],
    websiteUrl: hotel?.websiteUrl ?? null,
    reservationUrls: hotel?.reservationUrls ?? [],
    promoRaw: scraped.promoRaw,
    promoTags: parsePromoTags(scraped.promoRaw),
    isOffshore: offshore,
    parkingSpaces: hotel?.parkingSpaces ?? 0,
    matched: match !== null,
    matchLayer: match?.layer ?? null,
  }
}

export function joinHotels(
  scraped: readonly ScrapedHotel[],
  openData: readonly OpenDataHotel[],
): HotelDetail[] {
  const indexes = buildIndexes(openData)

  const results = scraped.map((hotel) => toDetail(hotel, findMatch(hotel, indexes)))

  // 檢查重複的 ID
  const idToNames = new Map<string, string[]>()

  for (const result of results) {
    const names = idToNames.get(result.id) ?? []
    names.push(result.name)
    idToNames.set(result.id, names)
  }

  for (const [id, names] of idToNames) {
    if (names.length > 1) {
      throw new DuplicateHotelIdError(id, names)
    }
  }

  return results
}
