import { describe, expect, it } from 'bun:test'
import { parsePromoTags } from './tags'

describe('parsePromoTags', () => {
  it('should return no tags for empty text', () => {
    const result = parsePromoTags('')

    expect(result).toEqual([])
  })

  it('should tag official-site-only booking', () => {
    const result = parsePromoTags('如欲使用優惠方案，須透過官網訂房')

    expect(result).toContain('官網訂房限定')
  })

  it('should tag phone-only booking', () => {
    const result = parsePromoTags('平日需來電訂房，訂房專線 0968833008')

    expect(result).toContain('電話訂房限定')
  })

  it('should tag LINE booking', () => {
    const result = parsePromoTags('訂房必須透過官方LINE預訂@ohy7941p')

    expect(result).toContain('LINE訂房')
  })

  it('should tag OTA exclusion when foreign platforms are named', () => {
    const result = parsePromoTags('透過國外訂房網皆不可使用補助-如 Agoda、Booking.com、Expedia 等')

    expect(result).toContain('OTA不適用')
  })

  it('should tag OTA exclusion when stated generically', () => {
    const result = parsePromoTags('此優惠不適用平台訂房及旅行社訂房')

    expect(result).toContain('OTA不適用')
  })

  it('should tag a second-night bonus', () => {
    const result = parsePromoTags('平日續住第二晚，折扣500元')

    expect(result).toContain('第二晚加碼')
  })

  it('should tag free late checkout', () => {
    const result = parsePromoTags('平日預訂免費延退 1 小時')

    expect(result).toContain('免費延退')
  })

  it('should tag an operator top-up subsidy', () => {
    const result = parsePromoTags('第一晚：國旅補助800元,民宿加碼補助800元')

    expect(result).toContain('業者加碼補助')
  })

  it('should return multiple tags for text that states several conditions', () => {
    const result = parsePromoTags(
      '【2026 國旅補助】平日預訂免費延退 1 小時 ⏰🌿✨\n透過國外訂房網皆不可使用補助-如 Agoda、Booking.com 等\n訂房必須透過官方LINE預訂@ohy7941p',
    )

    expect(result).toEqual(expect.arrayContaining(['免費延退', 'OTA不適用', 'LINE訂房']))
  })

  it('should not produce duplicate tags when a keyword appears twice', () => {
    const result = parsePromoTags('須透過官網訂房。再次強調，限官網訂房。')
    const officialOnly = result.filter((tag) => tag === '官網訂房限定')

    expect(officialOnly).toHaveLength(1)
  })

  it('should keep tag order stable regardless of keyword position in the text', () => {
    const a = parsePromoTags('限官網訂房，且不適用 Agoda')
    const b = parsePromoTags('不適用 Agoda，且限官網訂房')

    expect(a).toEqual(b)
  })
})
