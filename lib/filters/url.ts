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
const KINDS = ['hotel', 'bnb'] as const satisfies readonly Kind[]

/**
 * Kind 新增成員但忘了加進 KINDS 時，這裡會編譯失敗。
 * 少一個成員的後果是那個 kind 會從 URL 篩選中被靜靜濾掉，且沒有任何錯誤。
 */
type CoveredKind = (typeof KINDS)[number]
type AssertNever<T extends never> = T
type _EveryKindIsListed = AssertNever<Exclude<Kind, CoveredKind>>

/**
 * 多值欄位用逗號分隔。nameQuery 不走這裡，它是自由文字且可能含逗號。
 *
 * 這個編碼假設每個字面值本身都不含逗號，由呼叫端的封閉字彙（縣市、鄉鎮、
 * Kind、可篩選設施、promo 標籤）保證成立。將來若新增的可篩選欄位其值域
 * 可能含逗號，這裡的分隔方式必須跟著改，否則單一值會被誤拆成多個。
 */
function splitList(raw: string | null): string[] {
  if (raw === null || raw === '') {
    return []
  }

  return raw.split(',').filter((value) => value !== '')
}

/** 非空陣列才寫入，值用逗號分隔；空陣列是預設值，整個參數省略不寫。 */
function setListParamIfNonEmpty(
  params: URLSearchParams,
  key: string,
  values: readonly string[],
): void {
  if (values.length > 0) {
    params.set(key, values.join(','))
  }
}

/** 為 true 才寫入固定值 '1'；false 是預設值，整個參數省略不寫。 */
function setFlagParamIfTrue(params: URLSearchParams, key: string, active: boolean): void {
  if (active) {
    params.set(key, '1')
  }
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

/**
 * `nameQuery` 若 trim 後為空字串（含純半形空白）視為未設定，不會寫入 `q`
 * 參數，因此純空白字串不是嚴格 round-trip safe：往返後會變成 `''`。這在
 * 語意上等同於「沒有搜尋字串」，UI 上使用者感知不到差異。
 */
export function filtersToSearchParams(filters: FilterState): URLSearchParams {
  const params = new URLSearchParams()

  setListParamIfNonEmpty(params, 'city', filters.cities)
  setListParamIfNonEmpty(params, 'town', filters.towns)
  setListParamIfNonEmpty(params, 'kind', filters.kinds)

  if (filters.priceMin !== null) {
    params.set('pmin', `${filters.priceMin}`)
  }

  if (filters.priceMax !== null) {
    params.set('pmax', `${filters.priceMax}`)
  }

  setListParamIfNonEmpty(params, 'fac', filters.facilities)
  setFlagParamIfTrue(params, 'parking', filters.requiresParking)
  setListParamIfNonEmpty(params, 'promo', filters.promoTags)
  setFlagParamIfTrue(params, 'haspromo', filters.promoOnly)
  setFlagParamIfTrue(params, 'offshore', filters.offshoreOnly)
  setFlagParamIfTrue(params, 'photo', filters.withImageOnly)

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
