import { describe, expect, it } from 'bun:test'
import { hasRealPromo, parsePromoTags, PROMO_TAGS } from './tags'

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

  it('should tag phone-only booking when stated as 限電話', () => {
    const result = parsePromoTags('📌 訂房方式：\n• 限電話或傳訊訂房，不可使用訂房網站')

    expect(result).toContain('電話訂房限定')
  })

  it('should tag OTA exclusion when the negation precedes the platform word', () => {
    const result = parsePromoTags('📌 訂房方式：\n• 限電話或傳訊訂房，不可使用訂房網站')

    expect(result).toContain('OTA不適用')
  })

  it('should tag late checkout when written as 延遲退房', () => {
    const result = parsePromoTags('加碼禮遇｜悠享慢晨，13:00延遲退房')

    expect(result).toContain('免費延退')
  })

  it('should tag a complimentary meal', () => {
    const result = parsePromoTags('依房型人數提供自助式早餐。大廳全天候提供免費現磨咖啡與精緻小點心。')

    expect(result).toContain('贈餐')
  })

  it('should tag member points', () => {
    const result = parsePromoTags('平日入住1晚贈200點會員點數，平日入住2晚以上贈1000點會員點數')

    expect(result).toContain('會員點數')
  })

  it('should tag a gift', () => {
    const result = parsePromoTags('入住送精美神秘好禮，這趟台南行太划算')

    expect(result).toContain('贈禮')
  })

  it('should tag an experience activity', () => {
    const result = parsePromoTags('園區導覽+傳統射箭體驗+踩高蹺體驗')

    expect(result).toContain('體驗活動')
  })
})

describe('PROMO_TAGS', () => {
  it('should expose every promo tag as a runtime list in parse order', () => {
    expect(PROMO_TAGS).toEqual([
      '官網訂房限定',
      '電話訂房限定',
      'LINE訂房',
      'OTA不適用',
      '第二晚加碼',
      '免費延退',
      '業者加碼補助',
      '贈餐',
      '會員點數',
      '贈禮',
      '體驗活動',
    ])
  })
})

describe('hasRealPromo', () => {
  it('should reject an empty string', () => {
    const result = hasRealPromo('')

    expect(result).toBe(false)
  })

  it('should reject whitespace only', () => {
    const result = hasRealPromo('   \n  ')

    expect(result).toBe(false)
  })

  it('should reject an explicit none', () => {
    const result = hasRealPromo('無')

    expect(result).toBe(false)
  })

  it('should reject text that only restates the programme', () => {
    const result = hasRealPromo('僅依照115國旅平日住宿獎助+生日券辦理')

    expect(result).toBe(false)
  })

  it('should reject an unfilled form placeholder', () => {
    const result = hasRealPromo('請輸入 115年國旅平日住宿獎助＋生日券 業者自提優惠方案')

    expect(result).toBe(false)
  })

  it('should accept text that states an actual offer', () => {
    const result = hasRealPromo('官網訂房 連續入住2晚以上 總價再九五折優惠')

    expect(result).toBe(true)
  })

  it('should accept a short but real offer', () => {
    const result = hasRealPromo('直接預訂贈送免費停車。')

    expect(result).toBe(true)
  })
})
