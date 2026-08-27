import { describe, expect, it } from 'bun:test'
import { buildCalculatorView, parseLocalDate } from '@/src/components/subsidy/form-model'

describe('parseLocalDate', () => {
  it('should build a date in the local calendar, not UTC midnight', () => {
    const result = parseLocalDate('2026-09-13')

    expect(result).not.toBeNull()
    expect(result!.getFullYear()).toBe(2026)
    expect(result!.getMonth()).toBe(8)
    expect(result!.getDate()).toBe(13)
  })

  it('should reject a calendar date that does not exist', () => {
    expect(parseLocalDate('2026-02-31')).toBeNull()
  })

  it('should reject an empty string', () => {
    expect(parseLocalDate('')).toBeNull()
  })

  it('should reject a date without zero padding', () => {
    expect(parseLocalDate('2026-9-6')).toBeNull()
  })
})

const BASE_INPUT = {
  checkIn: '2026-09-13',
  checkOut: '2026-09-15',
  nightlyRate: '1800',
  isOffshore: false,
  hasBirthdayVoucher: false,
}

describe('buildCalculatorView', () => {
  it('should ask for dates when either date is missing', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, checkIn: '' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('入住日')
  })

  it('should reject a checkout that is not after the checkin', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, checkOut: '2026-09-13' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('退房日')
  })

  it('should reject a stay longer than 60 nights', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, checkOut: '2026-11-13' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('60 晚')
  })

  it('should ask for a rate when the rate is zero', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '0' })

    expect(result.kind).toBe('incomplete')
    expect(result.kind === 'incomplete' && result.message).toContain('房價')
  })

  it('should accept a rate typed with a thousands separator', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '1,800' })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
  })

  it('should report two payable weekday nights for a Sunday to Tuesday stay', () => {
    const result = buildCalculatorView(BASE_INPUT)

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
    expect(result.kind === 'result' && result.headline).toContain('1,600 元')
  })

  it('should stack the birthday voucher on top of the weekday discount', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, hasBirthdayVoucher: true })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('3,000 元')
  })

  it('should not apply the birthday voucher before its programme window opens', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-06',
      checkOut: '2026-09-08',
      hasBirthdayVoucher: true,
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,000 元')
  })

  it('should use the offshore caps when the stay is offshore', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '3000', isOffshore: true })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('2,500 元')
  })

  it('should report no payable night for a Friday stay', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-11',
      checkOut: '2026-09-12',
    })

    expect(result.kind).toBe('unavailable')
  })

  it('should report no payable night for a stay inside an excluded holiday', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-25',
      checkOut: '2026-09-27',
    })

    expect(result.kind).toBe('unavailable')
    expect(result.kind === 'unavailable' && result.message).toContain('中秋')
  })

  it('should fall back to the birthday voucher in December when weekday nights have ended', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-12-02',
      checkOut: '2026-12-03',
      hasBirthdayVoucher: true,
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('1,200 元')
    expect(result.kind === 'result' && result.lines.some((line) => line.includes('只用得到生日券'))).toBe(true)
  })

  it('should tell the user how many qualifying nights go unpaid', () => {
    const result = buildCalculatorView({
      ...BASE_INPUT,
      checkIn: '2026-09-06',
      checkOut: '2026-09-10',
    })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.lines.some((line) => line.includes('2 晚符合平日資格但領不到'))).toBe(true)
  })

  it('should cap each night discount at the actual nightly rate', () => {
    const result = buildCalculatorView({ ...BASE_INPUT, nightlyRate: '500' })

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.headline).toContain('1,000 元')
    expect(result.kind === 'result' && result.headline).toContain('自付 0 元')
  })

  it('should always state that the amount is an estimate', () => {
    const result = buildCalculatorView(BASE_INPUT)

    expect(result.kind).toBe('result')
    expect(result.kind === 'result' && result.note).toContain('估算')
  })
})
