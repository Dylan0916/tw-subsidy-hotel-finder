import { describe, expect, it } from 'bun:test'
import { formatDate, formatWindow } from './format-window'
import { WEEKDAY_WINDOW, BIRTHDAY_WINDOW } from './eligible-nights'

describe('formatDate', () => {
  it('should omit year when includeYear is false', () => {
    const result = formatDate('2026-01-05', false)

    expect(result).toBe('1/5')
  })

  it('should include year when includeYear is true', () => {
    const result = formatDate('2026-01-05', true)

    expect(result).toBe('2026/1/5')
  })

  it('should not pad month and day with leading zeros', () => {
    const result = formatDate('2026-09-01', true)

    expect(result).toBe('2026/9/1')
  })

  it('should throw when date is missing a segment', () => {
    const fn = () => formatDate('2026-09', true)

    expect(fn).toThrow('日期格式不正確：2026-09')
  })

  it('should throw when a segment is not a number', () => {
    const fn = () => formatDate('2026-ab-cd', true)

    expect(fn).toThrow('日期格式不正確：2026-ab-cd')
  })
})

describe('formatWindow', () => {
  it('should omit the year of the end date when both dates are in the same year', () => {
    const result = formatWindow(WEEKDAY_WINDOW)

    expect(result).toBe('2026/9/1 至 11/30')
  })

  it('should include the year of the end date when dates span different years', () => {
    const result = formatWindow({ start: '2026-12-01', end: '2027-01-05' })

    expect(result).toBe('2026/12/1 至 2027/1/5')
  })

  it('should correctly format the birthday programme window', () => {
    const result = formatWindow(BIRTHDAY_WINDOW)

    expect(result).toBe('2026/9/10 至 12/31')
  })
})
