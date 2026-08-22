import { FILTERABLE_FACILITIES, type FilterableFacility } from './facilities'
import { EMPTY_FILTERS, type FilterState } from './predicates'
import { PROMO_TAGS } from '../promo/tags'
import type { Kind, PromoTag } from '../types'

/**
 * 篩選狀態與 URL query string 的雙向轉換。
 *
 * 靜態匯出沒有 server，所以這是純瀏覽器端行為，不能用 Next.js 的
 * server 端 searchParams。
 *
 * 未知或不合法的值一律忽略而非拋錯：query string 來自使用者可編輯的網址，
 * 一個手動改壞的參數不該讓整個頁面爛掉。
 */
const KINDS: readonly Kind[] = ['hotel', 'bnb']

/** 多值欄位用逗號分隔。nameQuery 不走這裡，它是自由文字且可能含逗號。 */
function splitList(raw: string | null): string[] {
  if (raw === null || raw === '') {
    return []
  }

  return raw.split(',').filter((value) => value !== '')
}

function parsePositiveInt(raw: string | null): number | null {
  if (raw === null || raw === '') {
    return null
  }

  const value = Math.floor(Number(raw))

  if (!Number.isFinite(value) || value <= 0) {
    return null
  }

  return value
}

export function filtersToSearchParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams()

  if (filters.cities.length > 0) {
    params.set('city', filters.cities.join(','))
  }

  if (filters.towns.length > 0) {
    params.set('town', filters.towns.join(','))
  }

  if (filters.kinds.length > 0) {
    params.set('kind', filters.kinds.join(','))
  }

  if (filters.priceMin !== null) {
    params.set('pmin', `${filters.priceMin}`)
  }

  if (filters.priceMax !== null) {
    params.set('pmax', `${filters.priceMax}`)
  }

  if (filters.facilities.length > 0) {
    params.set('fac', filters.facilities.join(','))
  }

  if (filters.requiresParking) {
    params.set('parking', '1')
  }

  if (filters.promoTags.length > 0) {
    params.set('promo', filters.promoTags.join(','))
  }

  if (filters.promoOnly) {
    params.set('haspromo', '1')
  }

  if (filters.offshoreOnly) {
    params.set('offshore', '1')
  }

  if (filters.withImageOnly) {
    params.set('photo', '1')
  }

  if (filters.nameQuery.trim() !== '') {
    params.set('q', filters.nameQuery)
  }

  return params
}

export function searchParamsToFilters(params: URLSearchParams): FilterState {
  const facilities = splitList(params.get('fac')).filter((value): value is FilterableFacility =>
    (FILTERABLE_FACILITIES as readonly string[]).includes(value),
  )

  const kinds = splitList(params.get('kind')).filter((value): value is Kind =>
    (KINDS as readonly string[]).includes(value),
  )

  const promoTags = splitList(params.get('promo')).filter((value): value is PromoTag =>
    (PROMO_TAGS as readonly string[]).includes(value),
  )

  return {
    ...EMPTY_FILTERS,
    cities: splitList(params.get('city')),
    towns: splitList(params.get('town')),
    kinds,
    priceMin: parsePositiveInt(params.get('pmin')),
    priceMax: parsePositiveInt(params.get('pmax')),
    facilities,
    requiresParking: params.get('parking') === '1',
    promoTags,
    promoOnly: params.get('haspromo') === '1',
    offshoreOnly: params.get('offshore') === '1',
    withImageOnly: params.get('photo') === '1',
    nameQuery: params.get('q') ?? '',
  }
}
