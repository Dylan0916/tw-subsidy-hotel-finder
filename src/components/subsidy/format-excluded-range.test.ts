import { describe, expect, it } from 'bun:test'
import { EXCLUDED_RANGES } from '@/lib/subsidy/eligible-nights'
import { formatExcludedRange } from '@/src/components/subsidy/format-excluded-range'

describe('formatExcludedRange', () => {
  it('should render a range as month/day pairs with the holiday label', () => {
    const result = formatExcludedRange({ start: '2026-09-25', end: '2026-09-28', label: '中秋' })

    expect(result).toBe('9/25 至 9/28（中秋）')
  })

  it('should format every officially excluded range without throwing', () => {
    const results = EXCLUDED_RANGES.map(formatExcludedRange)

    expect(results.length).toBe(EXCLUDED_RANGES.length)
    expect(results.every((line) => line.includes(' 至 '))).toBe(true)
  })
})
