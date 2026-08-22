import { describe, expect, it } from 'bun:test'
import { EMPTY_FILTERS, type FilterState } from './predicates'
import { filtersToSearchParams, searchParamsToFilters } from './url'

function roundTrip(filters: FilterState): FilterState {
  return searchParamsToFilters(filtersToSearchParams(filters))
}

describe('filtersToSearchParams', () => {
  it('should produce no parameters for empty filters', () => {
    const params = filtersToSearchParams(EMPTY_FILTERS)

    expect([...params.keys()]).toEqual([])
  })

  it('should omit a field left at its default rather than writing an empty value', () => {
    const params = filtersToSearchParams({ ...EMPTY_FILTERS, offshoreOnly: true })

    expect([...params.keys()]).toEqual(['offshore'])
  })

  it('should join multiple values with a comma', () => {
    const params = filtersToSearchParams({ ...EMPTY_FILTERS, cities: ['基隆市', '花蓮縣'] })

    expect(params.get('city')).toBe('基隆市,花蓮縣')
  })
})

describe('searchParamsToFilters', () => {
  it('should return empty filters for empty parameters', () => {
    const result = searchParamsToFilters(new URLSearchParams())

    expect(result).toEqual(EMPTY_FILTERS)
  })

  it('should ignore an unknown parameter', () => {
    const result = searchParamsToFilters(new URLSearchParams('nonsense=1'))

    expect(result).toEqual(EMPTY_FILTERS)
  })

  it('should ignore a facility name that is not filterable', () => {
    // 溫泉 不在 44 種設施字彙裡，正確的值是 溫泉設施
    const result = searchParamsToFilters(new URLSearchParams('fac=溫泉,餐廳'))

    expect(result.facilities).toEqual(['餐廳'])
  })

  it('should ignore an unknown kind', () => {
    const result = searchParamsToFilters(new URLSearchParams('kind=hotel,castle'))

    expect(result.kinds).toEqual(['hotel'])
  })

  it('should ignore an unknown promo tag', () => {
    const result = searchParamsToFilters(new URLSearchParams('promo=贈餐,不存在的標籤'))

    expect(result.promoTags).toEqual(['贈餐'])
  })

  it('should ignore a non-numeric price', () => {
    const result = searchParamsToFilters(new URLSearchParams('pmin=abc'))

    expect(result.priceMin).toBeNull()
  })

  it('should ignore a non-positive price', () => {
    const result = searchParamsToFilters(new URLSearchParams('pmin=0&pmax=-5'))

    expect(result.priceMin).toBeNull()
    expect(result.priceMax).toBeNull()
  })
})

describe('round trip', () => {
  it('should preserve a town key containing a pipe', () => {
    const result = roundTrip({ ...EMPTY_FILTERS, towns: ['臺南市|東區', '臺中市|東區'] })

    expect(result.towns).toEqual(['臺南市|東區', '臺中市|東區'])
  })

  it('should preserve a name query containing a comma', () => {
    const result = roundTrip({ ...EMPTY_FILTERS, nameQuery: '海景,山景' })

    expect(result.nameQuery).toBe('海景,山景')
  })

  it('should preserve every field set at once', () => {
    const full: FilterState = {
      cities: ['臺南市'],
      towns: ['臺南市|東區'],
      kinds: ['bnb'],
      priceMin: 1500,
      priceMax: 6000,
      facilities: ['溫泉設施', '餐廳'],
      requiresParking: true,
      promoTags: ['贈餐', 'LINE訂房'],
      promoOnly: true,
      offshoreOnly: true,
      withImageOnly: true,
      nameQuery: '海景',
    }

    expect(roundTrip(full)).toEqual(full)
  })
})
