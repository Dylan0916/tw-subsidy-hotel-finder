import { parseNightlyRate } from '../subsidy/rate'
import type { IndexEntry, Kind, PromoTag } from '../types'
import type { FilterableFacility } from './facilities'

/**
 * 篩選狀態。全部欄位都是「未設定」代表不篩，所以陣列空、布林 false、
 * 數字 null 都表示該條件不生效。
 */
export type FilterState = {
  cities: readonly string[]
  /**
   * 鄉鎮市區，鍵為 `${city}|${town}`，與 meta.townCounts 的鍵格式相同。
   * 不能用裸鄉鎮名：中山區、中正區、信義區、北區、西區、東區、南區這七個
   * 名稱橫跨多個縣市，裸名會把不同縣市的同名行政區混在一起。
   */
  towns: readonly string[]
  kinds: readonly Kind[]
  /** 每晚房價下限，含 */
  priceMin: number | null
  /** 每晚房價上限，含 */
  priceMax: number | null
  /** 選了多個設施時要全部具備 */
  facilities: readonly FilterableFacility[]
  /** 停車讀 IndexEntry.hasParking，不讀 facilities */
  requiresParking: boolean
  /** 選了多個標籤時具備任一即可 */
  promoTags: readonly PromoTag[]
  promoOnly: boolean
  offshoreOnly: boolean
  withImageOnly: boolean
  nameQuery: string
}

export const EMPTY_FILTERS: FilterState = {
  cities: [],
  towns: [],
  kinds: [],
  priceMin: null,
  priceMax: null,
  facilities: [],
  requiresParking: false,
  promoTags: [],
  promoOnly: false,
  offshoreOnly: false,
  withImageOnly: false,
  nameQuery: '',
}

export type FilterResult = {
  matched: IndexEntry[]
  /**
   * 因為房價未公告而被房價區間排除的家數。實測 8 家（4 家 null、4 家 0）。
   * UI 必須把這個數字顯示出來，使用者才有機會發現那是資料問題而不是真的沒有
   * 符合的旅宿。
   */
  excludedForUnknownPrice: number
}

function matchesPriceRange(entry: IndexEntry, filters: FilterState): boolean {
  const price = entry.priceLow

  if (price === null) {
    return false
  }

  if (filters.priceMin !== null && price < filters.priceMin) {
    return false
  }

  if (filters.priceMax !== null && price > filters.priceMax) {
    return false
  }

  return true
}

function isPriceRangeActive(filters: FilterState): boolean {
  return filters.priceMin !== null || filters.priceMax !== null
}

function matchesEverythingElse(entry: IndexEntry, filters: FilterState): boolean {
  if (filters.cities.length > 0 && !filters.cities.includes(entry.city)) {
    return false
  }

  if (filters.towns.length > 0 && !filters.towns.includes(`${entry.city}|${entry.town}`)) {
    return false
  }

  if (filters.kinds.length > 0 && !filters.kinds.includes(entry.kind)) {
    return false
  }

  if (!filters.facilities.every((facility) => entry.fac.includes(facility))) {
    return false
  }

  if (filters.requiresParking && !entry.hasParking) {
    return false
  }

  if (
    filters.promoTags.length > 0 &&
    !filters.promoTags.some((tag) => entry.promoTags.includes(tag))
  ) {
    return false
  }

  if (filters.promoOnly && !entry.hasPromo) {
    return false
  }

  if (filters.offshoreOnly && !entry.isOffshore) {
    return false
  }

  if (filters.withImageOnly && !entry.hasImage) {
    return false
  }

  const query = filters.nameQuery.trim().toLowerCase()

  if (query !== '' && !entry.name.toLowerCase().includes(query)) {
    return false
  }

  return true
}

export function applyFilters(
  entries: readonly IndexEntry[],
  filters: FilterState,
): FilterResult {
  const priceActive = isPriceRangeActive(filters)
  const matched: IndexEntry[] = []
  let excludedForUnknownPrice = 0

  for (const entry of entries) {
    if (!matchesEverythingElse(entry, filters)) {
      continue
    }

    if (!priceActive) {
      matched.push(entry)
      continue
    }

    if (parseNightlyRate(entry.priceLow) === null) {
      excludedForUnknownPrice += 1
      continue
    }

    if (matchesPriceRange(entry, filters)) {
      matched.push(entry)
    }
  }

  return { matched, excludedForUnknownPrice }
}
