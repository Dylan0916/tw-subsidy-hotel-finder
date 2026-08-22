import { describe, expect, it } from 'bun:test'
import { isOffshore } from './offshore'

describe('isOffshore', () => {
  it('should treat every town in 金門縣 as offshore', () => {
    const result = isOffshore('金門縣', '金城鎮')

    expect(result).toBe(true)
  })

  it('should treat every town in 連江縣 as offshore', () => {
    const result = isOffshore('連江縣', '南竿鄉')

    expect(result).toBe(true)
  })

  it('should treat every town in 澎湖縣 as offshore', () => {
    const result = isOffshore('澎湖縣', '馬公市')

    expect(result).toBe(true)
  })

  it('should treat 屏東縣琉球鄉 as offshore', () => {
    const result = isOffshore('屏東縣', '琉球鄉')

    expect(result).toBe(true)
  })

  it('should not treat other towns in 屏東縣 as offshore', () => {
    const result = isOffshore('屏東縣', '恆春鎮')

    expect(result).toBe(false)
  })

  it('should treat 臺東縣綠島鄉 as offshore', () => {
    const result = isOffshore('臺東縣', '綠島鄉')

    expect(result).toBe(true)
  })

  it('should treat 臺東縣蘭嶼鄉 as offshore', () => {
    const result = isOffshore('臺東縣', '蘭嶼鄉')

    expect(result).toBe(true)
  })

  it('should not treat other towns in 臺東縣 as offshore', () => {
    const result = isOffshore('臺東縣', '臺東市')

    expect(result).toBe(false)
  })

  it('should not treat a town name that only matches another county as offshore', () => {
    const result = isOffshore('宜蘭縣', '琉球鄉')

    expect(result).toBe(false)
  })
})
