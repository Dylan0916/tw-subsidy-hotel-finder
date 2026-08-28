import { describe, expect, it } from 'bun:test'
import type { IndexEntry } from '../types'
import { splitByBounds, type Bounds } from './bbox'

function entry(overrides: Partial<IndexEntry> = {}): IndexEntry {
  return {
    id: 'Hotel_TEST_000001',
    name: '測試旅宿',
    city: '基隆市',
    town: '中山區',
    kind: 'bnb',
    lat: 25.13,
    lng: 121.73,
    stars: 0,
    priceLow: 3000,
    priceHigh: 4000,
    hasPromo: false,
    isOffshore: false,
    hasParking: false,
    fac: [],
    promoTags: [],
    hasImage: false,
    totalRooms: null,
    thumbnail: null,
    ...overrides,
  }
}

/** 涵蓋基隆的範圍 */
const KEELUNG: Bounds = { south: 25.0, west: 121.6, north: 25.2, east: 121.8 }

describe('splitByBounds', () => {
  it('should keep an entry inside the bounds', () => {
    const result = splitByBounds([entry({ id: 'in' })], KEELUNG)

    expect(result.inView.map((item) => item.id)).toEqual(['in'])
    expect(result.withoutCoordinates).toEqual([])
  })

  it('should drop an entry outside the bounds', () => {
    const result = splitByBounds([entry({ id: 'out', lat: 22.6, lng: 120.3 })], KEELUNG)

    expect(result.inView).toEqual([])
  })

  it('should include an entry exactly on the boundary', () => {
    const result = splitByBounds([entry({ id: 'edge', lat: 25.0, lng: 121.6 })], KEELUNG)

    expect(result.inView.map((item) => item.id)).toEqual(['edge'])
  })

  it('should always report an entry with no latitude separately, never as out of view', () => {
    const result = splitByBounds([entry({ id: 'nocoord', lat: null })], KEELUNG)

    expect(result.inView).toEqual([])
    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should treat a missing longitude the same as a missing latitude', () => {
    const result = splitByBounds([entry({ id: 'nolng', lng: null })], KEELUNG)

    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nolng'])
  })

  it('should exclude an out-of-bounds entry from inView while still separating a coordinate-less entry', () => {
    const nowhere: Bounds = { south: 0, west: 0, north: 0.1, east: 0.1 }

    const result = splitByBounds(
      [entry({ id: 'out', lat: 25.13, lng: 121.73 }), entry({ id: 'nocoord', lat: null })],
      nowhere,
    )

    expect(result.inView).toEqual([])
    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should put every entry in view when bounds are null', () => {
    const result = splitByBounds([entry({ id: 'a' }), entry({ id: 'b', lat: 22.6, lng: 120.3 })], null)

    expect(result.inView.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('should still separate coordinate-less entries when bounds are null', () => {
    const result = splitByBounds([entry({ id: 'a' }), entry({ id: 'nocoord', lat: null })], null)

    expect(result.inView.map((item) => item.id)).toEqual(['a'])
    expect(result.withoutCoordinates.map((item) => item.id)).toEqual(['nocoord'])
  })

  it('should not mutate the input array', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'nocoord', lat: null })]
    const before = [...entries]

    splitByBounds(entries, KEELUNG)

    expect(entries).toEqual(before)
  })
})
