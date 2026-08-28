import { describe, expect, it } from 'bun:test'
import { mapViewToSearchParams, searchParamsToMapView } from './map-view'

describe('mapViewToSearchParams', () => {
  it('should write latitude, longitude and zoom', () => {
    const params = mapViewToSearchParams({ center: { lat: 23.5, lng: 121 }, zoom: 7 })

    expect(params.get('lat')).toBe('23.5')
    expect(params.get('lng')).toBe('121')
    expect(params.get('z')).toBe('7')
  })

  it('should round coordinates to five decimal places', () => {
    const params = mapViewToSearchParams({
      center: { lat: 25.123456789, lng: 121.987654321 },
      zoom: 12,
    })

    expect(params.get('lat')).toBe('25.12346')
    expect(params.get('lng')).toBe('121.98765')
  })

  it('should not keep trailing zeros', () => {
    const params = mapViewToSearchParams({ center: { lat: 25.1, lng: 121.5 }, zoom: 9 })

    expect(params.get('lat')).toBe('25.1')
    expect(params.get('lng')).toBe('121.5')
  })
})

describe('searchParamsToMapView', () => {
  it('should read a complete view back', () => {
    const result = searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=7'))

    expect(result).toEqual({ center: { lat: 23.5, lng: 121 }, zoom: 7 })
  })

  it('should round-trip a view without loss', () => {
    const view = { center: { lat: 24.83101, lng: 121.77545 }, zoom: 14 }

    const result = searchParamsToMapView(mapViewToSearchParams(view))

    expect(result).toEqual(view)
  })

  it('should return null when the latitude is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lng=121&z=7'))).toBeNull()
  })

  it('should return null when the longitude is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&z=7'))).toBeNull()
  })

  it('should return null when the zoom is missing', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121'))).toBeNull()
  })

  it('should return null when a value is not a number', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=abc&lng=121&z=7'))).toBeNull()
  })

  it('should return null when the latitude is out of range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=91&lng=121&z=7'))).toBeNull()
  })

  it('should return null when the longitude is out of range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=181&z=7'))).toBeNull()
  })

  it('should return null when the zoom is not an integer', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=7.5'))).toBeNull()
  })

  it('should return null when the zoom is below the allowed range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=-1'))).toBeNull()
  })

  it('should return null when the zoom is above the allowed range', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=23.5&lng=121&z=25'))).toBeNull()
  })

  it('should accept the boundary values of the allowed ranges', () => {
    expect(searchParamsToMapView(new URLSearchParams('lat=-90&lng=-180&z=0'))).toEqual({
      center: { lat: -90, lng: -180 },
      zoom: 0,
    })
    expect(searchParamsToMapView(new URLSearchParams('lat=90&lng=180&z=22'))).toEqual({
      center: { lat: 90, lng: 180 },
      zoom: 22,
    })
  })
})
