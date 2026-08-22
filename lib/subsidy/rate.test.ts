import { describe, expect, it } from 'bun:test'
import { parseNightlyRate } from './rate'

describe('parseNightlyRate', () => {
  it('should accept a positive number', () => {
    expect(parseNightlyRate(3000)).toBe(3000)
  })

  it('should accept a positive numeric string', () => {
    expect(parseNightlyRate('3000')).toBe(3000)
  })

  it('should accept a numeric string with thousands separators', () => {
    expect(parseNightlyRate('3,000')).toBe(3000)
  })

  it('should reject null, which is what priceLow is for four hotels', () => {
    expect(parseNightlyRate(null)).toBeNull()
  })

  it('should reject undefined', () => {
    expect(parseNightlyRate(undefined)).toBeNull()
  })

  it('should reject zero, which is what priceLow is for another four hotels', () => {
    expect(parseNightlyRate(0)).toBeNull()
  })

  it('should reject a negative number', () => {
    expect(parseNightlyRate(-500)).toBeNull()
  })

  it('should reject a fractional rate that floors to zero', () => {
    const result = parseNightlyRate(0.5)

    expect(result).toBeNull()
  })

  it('should reject an empty string', () => {
    expect(parseNightlyRate('')).toBeNull()
  })

  it('should reject a non-numeric string', () => {
    expect(parseNightlyRate('房價未公告')).toBeNull()
  })

  it('should reject NaN', () => {
    expect(parseNightlyRate(Number.NaN)).toBeNull()
  })

  it('should reject Infinity', () => {
    expect(parseNightlyRate(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('should round a fractional rate down to whole currency', () => {
    expect(parseNightlyRate(3000.7)).toBe(3000)
  })
})
