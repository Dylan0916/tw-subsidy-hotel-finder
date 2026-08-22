import { hasRealPromo } from '../../lib/promo/tags'
import type { HotelDetail, IndexEntry, Meta, ToleratedCoverageGap } from '../../lib/types'

const PARKING_KEYWORDS: readonly string[] = ['停車']

/**
 * 開放給前端篩選的設施。從 44 種字彙裡挑出有足夠家數、且使用者會據此決定
 * 住哪裡的項目。括號內是實測家數。
 *
 * 停車不在此列，用 IndexEntry.hasParking，理由見該欄位的註解。
 */
export const FILTERABLE_FACILITIES: readonly string[] = [
  '自行車友善旅宿', // 2,105
  '餐廳', // 1,041
  '無障礙客房', // 656
  '接送服務', // 566
  '寵物友善旅宿', // 324
  '兒童遊樂設施', // 274
  '健身房', // 259
  '游泳池', // 148
  '溫泉設施', // 116
]

/**
 * 停車位判定以 open data 的 ParkingSpaces 為主要依據。
 * 實測資料顯示 ServiceInfo 不含停車資訊（例如長榮鳳凰酒店 ParkingSpaces 為 120，
 * ServiceInfo 卻只有「無線網路,自行車友善旅宿」），只看 facilities 會漏判。
 * facilities 關鍵字保留為次要訊號，用於 ParkingSpaces 為 0 但設施欄有寫的情況。
 */
function hasParking(hotel: HotelDetail): boolean {
  if (hotel.parkingSpaces > 0) {
    return true
  }

  return hotel.facilities.some((facility) =>
    PARKING_KEYWORDS.some((keyword) => facility.includes(keyword)),
  )
}

/**
 * 索引只帶篩選與地圖需要的欄位。刻意不帶 promoRaw，因為它是自由文字，
 * 依標籤篩選用 promoTags 就夠，展開原文只發生在縣市頁，那時已經載入 city 詳細檔。
 */
export function toIndexEntry(hotel: HotelDetail): IndexEntry {
  return {
    id: hotel.id,
    name: hotel.name,
    city: hotel.city,
    town: hotel.town,
    kind: hotel.kind,
    lat: hotel.lat,
    lng: hotel.lng,
    stars: hotel.stars,
    priceLow: hotel.priceLow,
    priceHigh: hotel.priceHigh,
    hasPromo: hasRealPromo(hotel.promoRaw),
    isOffshore: hotel.isOffshore,
    hasParking: hasParking(hotel),
    fac: FILTERABLE_FACILITIES.filter((facility) => hotel.facilities.includes(facility)),
    promoTags: [...hotel.promoTags],
    hasImage: hotel.images.length > 0,
  }
}

export function buildIndex(hotels: readonly HotelDetail[]): IndexEntry[] {
  return hotels.map(toIndexEntry)
}

export function groupByCity(hotels: readonly HotelDetail[]): Map<string, HotelDetail[]> {
  const grouped = new Map<string, HotelDetail[]>()

  for (const hotel of hotels) {
    const existing = grouped.get(hotel.city) ?? []
    grouped.set(hotel.city, [...existing, hotel])
  }

  return grouped
}

export function buildMeta(
  hotels: readonly HotelDetail[],
  allCities: readonly string[],
  openDataUpdateTime: string,
  scrapedAt: string,
  pipelineCommit: string,
  toleratedCoverageGaps: readonly ToleratedCoverageGap[] = [],
): Meta {
  // 先把每個查詢過的縣市初始化為 0，零參與的縣市才會出現在 cityCounts 裡，
  // 前端才能為它產生「此縣市目前無參與旅宿」的頁面。
  const cityCounts: Record<string, number> = {}

  for (const city of allCities) {
    cityCounts[city] = 0
  }

  const townCounts: Record<string, number> = {}
  const matchedByLayer = { nameCityTown: 0, nameCity: 0, phone: 0 }

  for (const hotel of hotels) {
    cityCounts[hotel.city] = (cityCounts[hotel.city] ?? 0) + 1
    townCounts[`${hotel.city}|${hotel.town}`] = (townCounts[`${hotel.city}|${hotel.town}`] ?? 0) + 1

    if (hotel.matchLayer === 1) {
      matchedByLayer.nameCityTown += 1
    } else if (hotel.matchLayer === 2) {
      matchedByLayer.nameCity += 1
    } else if (hotel.matchLayer === 3) {
      matchedByLayer.phone += 1
    }
  }

  const matchedCount = hotels.filter((hotel) => hotel.matched).length

  return {
    scrapedAt,
    openDataUpdateTime,
    totalHotels: hotels.length,
    matchedCount,
    unmatchedCount: hotels.length - matchedCount,
    cityCounts,
    townCounts,
    matchedByLayer,
    pipelineCommit,
    // 沒有缺漏時省略此欄位，避免每天的 meta.json 都多一個空陣列
    ...(toleratedCoverageGaps.length > 0 ? { toleratedCoverageGaps: [...toleratedCoverageGaps] } : {}),
  }
}
