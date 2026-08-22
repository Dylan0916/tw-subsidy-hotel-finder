import { describe, expect, it } from 'bun:test'
import { calcBirthdayOnly, calcSubsidy } from './calc'

describe('calcSubsidy 平日住宿獎助', () => {
  it('should discount 800 on the first night in a general area', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 1, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(800)
    expect(result.totalPaid).toBe(2200)
  })

  it('should discount 800 then 1200 across two consecutive nights in a general area', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 2, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(2000)
    expect(result.totalPaid).toBe(4000)
  })

  it('should discount 1000 then 1500 across two consecutive nights offshore', () => {
    const result = calcSubsidy({ nightlyRate: 3000, isOffshore: true, nights: 2, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(2500)
    expect(result.totalPaid).toBe(3500)
  })

  it('should cap the discount at the actual room rate when the rate is lower', () => {
    const result = calcSubsidy({ nightlyRate: 700, isOffshore: false, nights: 1, hasBirthdayVoucher: false })

    expect(result.totalDiscount).toBe(700)
    expect(result.totalPaid).toBe(0)
  })

  it('should forfeit the second night amount when only one night is booked', () => {
    const oneNight = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 1, hasBirthdayVoucher: false })
    const twoNights = calcSubsidy({ nightlyRate: 3000, isOffshore: false, nights: 2, hasBirthdayVoucher: false })

    expect(oneNight.totalDiscount).toBe(800)
    expect(twoNights.totalDiscount - oneNight.totalDiscount).toBe(1200)
  })
})

describe('calcSubsidy 生日券疊加', () => {
  it('should add 1200 on top of the weekday subsidy when the rate is high enough', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(2000)
    expect(result.totalPaid).toBe(3000)
  })

  it('should never let one night total exceed the room rate', () => {
    const result = calcSubsidy({ nightlyRate: 1500, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(1500)
    expect(result.totalPaid).toBe(0)
  })

  it('should apply the birthday voucher to only one night', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: false, nights: 2, hasBirthdayVoucher: true })
    const nightsWithVoucher = result.nights.filter((n) => n.birthdayDiscount > 0)

    expect(nightsWithVoucher).toHaveLength(1)
    expect(result.totalDiscount).toBe(3200)
  })

  it('should reach the offshore maximum of 3700 across two nights', () => {
    const result = calcSubsidy({ nightlyRate: 5000, isOffshore: true, nights: 2, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(3700)
  })

  it('should place the birthday voucher on the night with the most headroom', () => {
    const result = calcSubsidy({ nightlyRate: 1300, isOffshore: false, nights: 2, hasBirthdayVoucher: true })
    const firstNight = result.nights[0]!
    const secondNight = result.nights[1]!

    expect(firstNight.weekdayDiscount).toBe(800)
    expect(secondNight.weekdayDiscount).toBe(1200)
    expect(firstNight.birthdayDiscount).toBe(500)
    expect(secondNight.birthdayDiscount).toBe(0)
  })

  it('should give no birthday discount when the weekday subsidy already covers the whole rate', () => {
    const result = calcSubsidy({ nightlyRate: 700, isOffshore: false, nights: 1, hasBirthdayVoucher: true })

    expect(result.totalDiscount).toBe(700)
    expect(result.nights[0]!.birthdayDiscount).toBe(0)
  })
})

describe('calcSubsidy 房價邊界驗證', () => {
  it('should throw on a non-positive rate rather than silently computing zero', () => {
    expect(() =>
      calcSubsidy({ nightlyRate: 0, isOffshore: false, nights: 1, hasBirthdayVoucher: false }),
    ).toThrow()
  })

  it('should throw on a negative rate', () => {
    expect(() =>
      calcSubsidy({ nightlyRate: -1, isOffshore: false, nights: 1, hasBirthdayVoucher: false }),
    ).toThrow()
  })
})

describe('calcBirthdayOnly', () => {
  it('should discount the birthday cap when the rate exceeds it', () => {
    const result = calcBirthdayOnly(3000)

    expect(result.totalDiscount).toBe(1200)
    expect(result.totalPaid).toBe(1800)
  })

  it('should never discount more than the rate', () => {
    const result = calcBirthdayOnly(900)

    expect(result.totalDiscount).toBe(900)
    expect(result.totalPaid).toBe(0)
  })

  it('should report zero weekday discount, because the weekday programme has ended', () => {
    const result = calcBirthdayOnly(3000)

    expect(result.nights).toHaveLength(1)
    expect(result.nights[0]!.weekdayDiscount).toBe(0)
    expect(result.nights[0]!.birthdayDiscount).toBe(1200)
  })

  it('should throw on a non-positive rate', () => {
    expect(() => calcBirthdayOnly(0)).toThrow()
  })
})
