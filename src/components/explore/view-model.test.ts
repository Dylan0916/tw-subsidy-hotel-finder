import { describe, expect, it } from 'bun:test'
import { EMPTY_FILTERS } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'

function buildEntry(overrides: Partial<IndexEntry> = {}): IndexEntry {
  return {
    id: 'Hotel_A10007000H_000001',
    name: '長榮鳳凰酒店(礁溪)',
    city: '宜蘭縣',
    town: '礁溪鄉',
    kind: 'hotel',
    lat: 24.83,
    lng: 121.77,
    stars: 0,
    priceLow: 18260,
    priceHigh: 40000,
    hasPromo: false,
    isOffshore: false,
    hasParking: false,
    fac: [],
    promoTags: [],
    hasImage: true,
    totalRooms: 229,
    thumbnail: 'https://example.invalid/a.jpg',
    ...overrides,
  }
}

const TAIWAN_BOUNDS = { south: 21.5, west: 119.5, north: 25.5, east: 122.5 }

describe('deriveExploreView', () => {
  it('should report the unfiltered total', () => {
    const entries = [buildEntry({ id: 'a' }), buildEntry({ id: 'b' })]

    const result = deriveExploreView(entries, EMPTY_FILTERS, null)

    expect(result.total).toBe(2)
  })

  it('should feed every matched entry to the map, not only the ones in view', () => {
    const inside = buildEntry({ id: 'inside', lat: 24.83, lng: 121.77 })
    const outside = buildEntry({ id: 'outside', lat: 35, lng: 139 })

    const result = deriveExploreView([inside, outside], EMPTY_FILTERS, TAIWAN_BOUNDS)

    expect(result.matched.map((e) => e.id)).toEqual(['inside', 'outside'])
    expect(result.inView.map((e) => e.id)).toEqual(['inside'])
  })

  it('should separate entries with no coordinates from the in-view list', () => {
    const withCoords = buildEntry({ id: 'with', lat: 24.83, lng: 121.77 })
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null })

    const result = deriveExploreView([withCoords, noCoords], EMPTY_FILTERS, TAIWAN_BOUNDS)

    expect(result.inView.map((e) => e.id)).toEqual(['with'])
    expect(result.withoutCoordinates.map((e) => e.id)).toEqual(['without'])
  })

  it('should keep coordinate-less entries even when they fail no filter', () => {
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null, city: '新北市' })

    const result = deriveExploreView([noCoords], { ...EMPTY_FILTERS, cities: ['新北市'] }, TAIWAN_BOUNDS)

    expect(result.withoutCoordinates.map((e) => e.id)).toEqual(['without'])
  })

  it('should drop coordinate-less entries that fail a filter', () => {
    const noCoords = buildEntry({ id: 'without', lat: null, lng: null, city: '新北市' })

    const result = deriveExploreView([noCoords], { ...EMPTY_FILTERS, cities: ['臺東縣'] }, TAIWAN_BOUNDS)

    expect(result.withoutCoordinates).toEqual([])
    expect(result.matched).toEqual([])
  })

  it('should apply the filters before splitting by bounds', () => {
    const hualien = buildEntry({ id: 'hualien', city: '花蓮縣', lat: 23.98, lng: 121.6 })
    const yilan = buildEntry({ id: 'yilan', city: '宜蘭縣', lat: 24.83, lng: 121.77 })

    const result = deriveExploreView(
      [hualien, yilan],
      { ...EMPTY_FILTERS, cities: ['花蓮縣'] },
      TAIWAN_BOUNDS,
    )

    expect(result.matched.map((e) => e.id)).toEqual(['hualien'])
    expect(result.inView.map((e) => e.id)).toEqual(['hualien'])
  })

  it('should surface how many entries the price range excluded for having no price', () => {
    const priced = buildEntry({ id: 'priced', priceLow: 3000 })
    const unpriced = buildEntry({ id: 'unpriced', priceLow: null })
    const zeroPriced = buildEntry({ id: 'zero', priceLow: 0 })

    const result = deriveExploreView(
      [priced, unpriced, zeroPriced],
      { ...EMPTY_FILTERS, priceMin: 1000 },
      null,
    )

    expect(result.excludedForUnknownPrice).toBe(2)
    expect(result.matched.map((e) => e.id)).toEqual(['priced'])
  })

  it('should report zero price exclusions when no price range is set', () => {
    const unpriced = buildEntry({ id: 'unpriced', priceLow: null })

    const result = deriveExploreView([unpriced], EMPTY_FILTERS, null)

    expect(result.excludedForUnknownPrice).toBe(0)
    expect(result.matched.map((e) => e.id)).toEqual(['unpriced'])
  })

  it('should put every matched entry in view when there are no bounds yet', () => {
    const far = buildEntry({ id: 'far', lat: 35, lng: 139 })

    const result = deriveExploreView([far], EMPTY_FILTERS, null)

    expect(result.inView.map((e) => e.id)).toEqual(['far'])
  })
})
