import { describe, expect, it } from 'bun:test'
import { CITIES, parseDistricts } from './districts'

const YILAN = await Bun.file('tests/fixtures/districts-yilan.html').text()

describe('CITIES', () => {
  it('should list all 22 counties and cities that the official form offers', () => {
    expect(CITIES).toHaveLength(22)
  })

  it('should use the official spelling 臺 rather than 台', () => {
    const withWrongForm = CITIES.filter((city) => city.startsWith('台'))

    expect(withWrongForm).toEqual([])
  })
})

describe('parseDistricts', () => {
  it('should extract district names from the official response', () => {
    const result = parseDistricts(YILAN)

    expect(result).toContain('礁溪鄉')
    expect(result).toContain('宜蘭市')
  })

  it('should drop the placeholder option', () => {
    const result = parseDistricts(YILAN)

    expect(result).not.toContain('請選擇')
    expect(result).not.toContain('')
  })

  it('should not return duplicates', () => {
    const result = parseDistricts(YILAN)

    expect(new Set(result).size).toBe(result.length)
  })

  it('should return an empty array when the markup no longer matches', () => {
    const result = parseDistricts('<html><body>維護中</body></html>')

    expect(result).toEqual([])
  })
})
