import { readAllHotels } from './build-time'
import type { HotelDetail } from '../types'

/**
 * 以 id 為鍵的查表。build 時 4,288 個詳細頁各查一次，線性搜尋會是
 * O(n²)（約 1,840 萬次比較）。
 */
export function buildHotelMap(hotels: readonly HotelDetail[]): Map<string, HotelDetail> {
  const map = new Map<string, HotelDetail>()

  for (const hotel of hotels) {
    if (map.has(hotel.id)) {
      throw new Error(`重複的旅宿 id：${hotel.id}`)
    }

    map.set(hotel.id, hotel)
  }

  return map
}

let cache: Map<string, HotelDetail> | null = null

/** 模組層快取是必要的而非最佳化：4,288 個頁面元件各呼叫一次 */
export function getHotelById(id: string): HotelDetail | undefined {
  if (cache === null) {
    cache = buildHotelMap(readAllHotels())
  }

  return cache.get(id)
}
