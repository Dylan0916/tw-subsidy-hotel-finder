import { describe, expect, it } from 'bun:test'
import { decodeEntities, parseListing } from './parse'

const EDGE_CASES = await Bun.file('tests/fixtures/listing-edge-cases.html').text()
const JIAOXI = await Bun.file('tests/fixtures/listing-yilan-jiaoxi.html').text()

describe('decodeEntities', () => {
  it('should decode the entities that appear in official listings', () => {
    const result = decodeEntities('A &amp; B &quot;C&quot; &#39;D&#39; &lt;E&gt;&nbsp;F')

    expect(result).toBe('A & B "C" \'D\' <E> F')
  })

  it('should leave text without entities unchanged', () => {
    const result = decodeEntities('限官網訂房')

    expect(result).toBe('限官網訂房')
  })
})

describe('parseListing', () => {
  it('should parse every row in the edge-case fixture', () => {
    const result = parseListing(EDGE_CASES)

    expect(result).toHaveLength(4)
  })

  it('should treat a dash-only landline as no phone number', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.tel).toEqual(['0935977060'])
  })

  it('should keep the partial address exactly as the official site gives it', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.addressFromOfficial).toBe('新城村中正路23巷23號')
  })

  it('should return an empty promo string when the promo cell is empty', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小魚的家民宿')!

    expect(row.promoRaw).toBe('')
  })

  it('should keep the landline when the mobile field is empty', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新南一二文創商行')!

    expect(row.tel).toEqual(['03-3884466'])
  })

  it('should convert br tags in the promo cell into newlines', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新艾米渡假會館')!

    expect(row.promoRaw.split('\n')).toHaveLength(3)
  })

  it('should decode HTML entities inside the promo cell', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '小琉球船屋特色民宿')!

    expect(row.promoRaw).toContain('官網訂房 & 電話訂房')
  })

  it('should preserve emoji in the promo cell', () => {
    const result = parseListing(EDGE_CASES)
    const row = result.find((r) => r.name === '新艾米渡假會館')!

    expect(row.promoRaw).toContain('⏰')
  })

  it('should parse a real official response into a non-empty list', () => {
    const result = parseListing(JIAOXI)

    expect(result.length).toBeGreaterThan(0)
    expect(result.length).toBeLessThan(100)
  })

  it('should give every parsed row a non-empty name', () => {
    const result = parseListing(JIAOXI)
    const withoutName = result.filter((row) => row.name === '')

    expect(withoutName).toEqual([])
  })

  it('should return an empty array when the markup no longer matches', () => {
    const result = parseListing('<html><body><p>維護中</p></body></html>')

    expect(result).toEqual([])
  })
})
