import { describe, expect, it } from 'bun:test'
import { calcStaySubsidy } from './stay'

/** 以本地日曆日建立 Date，避免 UTC 位移讓星期判斷偏一天 */
function day(year: number, month: number, date: number): Date {
  return new Date(year, month - 1, date)
}

describe('calcStaySubsidy', () => {
  it('should use the weekday basis when weekday nights are payable', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(true)
    expect(result.available && result.basis).toBe('weekday')
    expect(result.available && result.breakdown.totalDiscount).toBe(2000)
  })

  it('should add the birthday voucher on top of a weekday stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available && result.breakdown.totalDiscount).toBe(3200)
  })

  it('should use the birthday-only basis in December without inventing a weekday discount', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available).toBe(true)
    expect(result.available && result.basis).toBe('birthday-only')
    expect(result.available && result.breakdown.totalDiscount).toBe(1200)
    expect(result.available && result.breakdown.nights[0]!.weekdayDiscount).toBe(0)
  })

  it('should discount an offshore stay in December with only a birthday voucher by exactly 1,200', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: true,
      hasBirthdayVoucher: true,
    })

    expect(result.available).toBe(true)
    expect(result.available && result.basis).toBe('birthday-only')
    expect(result.available && result.breakdown.totalDiscount).toBe(1200)
  })

  it('should report nothing available in December without a voucher', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 2),
      checkOut: day(2026, 12, 3),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(false)
  })

  it('should report nothing available for a weekend stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 12, 5),
      checkOut: day(2026, 12, 6),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available).toBe(false)
  })

  it('should use the weekday basis on a day before the birthday programme opens', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 9),
      checkOut: day(2026, 9, 10),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: true,
    })

    expect(result.available && result.basis).toBe('weekday')
    expect(result.available && result.breakdown.totalDiscount).toBe(800)
  })

  it('should apply the offshore caps', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 3000,
      isOffshore: true,
      hasBirthdayVoucher: false,
    })

    expect(result.available && result.breakdown.totalDiscount).toBe(2500)
  })

  it('should surface the unused qualifying nights of a longer stay', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 13),
      checkOut: day(2026, 9, 17),
      nightlyRate: 3000,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available && result.nights.qualifyingNights).toBe(4)
    expect(result.available && result.nights.payableNights).toBe(2)
    expect(result.available && result.nights.unusedQualifyingNights).toBe(2)
  })

  it('should reject a non-positive rate by reporting nothing available', () => {
    const result = calcStaySubsidy({
      checkIn: day(2026, 9, 16),
      checkOut: day(2026, 9, 18),
      nightlyRate: 0,
      isOffshore: false,
      hasBirthdayVoucher: false,
    })

    expect(result.available).toBe(false)
  })
})
