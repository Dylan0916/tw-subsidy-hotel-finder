import { describe, expect, it } from 'bun:test'
import { MAX_TERM_REGISTRY_HITS, buildCoverTerms, findMissingNames } from './subdivide'

describe('buildCoverTerms', () => {
  it('should return no terms for an empty candidate list', () => {
    const result = buildCoverTerms([])

    expect(result).toEqual([])
  })

  it('should cover every candidate name with at least one term', () => {
    const names = ['海景民宿', '山居小屋', '海邊小棧', '田中央']

    const terms = buildCoverTerms(names)
    const uncovered = names.filter((name) => !terms.some((term) => name.includes(term)))

    expect(uncovered).toEqual([])
  })

  it('should prefer a shared substring over one term per name', () => {
    const names = ['海景一館', '海景二館', '海景三館']

    const terms = buildCoverTerms(names)

    expect(terms.length).toBeLessThan(names.length)
  })

  it('should never emit a term whose candidate hit count reaches the limit', () => {
    // 索引補零到三位，讓每個名稱都有一個只命中自己的三字子字串，
    // 這樣貪心選擇一定找得到夠窄的詞，不會落到整名 fallback。
    const names = Array.from(
      { length: 200 },
      (_, index) => `海景民宿${String(index).padStart(3, '0')}`,
    )

    const terms = buildCoverTerms(names)
    const overBroad = terms.filter(
      (term) => names.filter((name) => name.includes(term)).length >= MAX_TERM_REGISTRY_HITS,
    )

    expect(overBroad).toEqual([])
  })

  it('should still cover names that share no substring with any other', () => {
    const names = ['甲', '乙', '丙']

    const terms = buildCoverTerms(names)
    const uncovered = names.filter((name) => !terms.some((term) => name.includes(term)))

    expect(uncovered).toEqual([])
  })

  it('should fall back to a whole name when every substring is too broad', () => {
    const shared = Array.from({ length: 120 }, (_, index) => `共通${index}`)

    const terms = buildCoverTerms([...shared, '共通'])
    const uncovered = [...shared, '共通'].filter(
      (name) => !terms.some((term) => name.includes(term)),
    )

    expect(uncovered).toEqual([])
  })

  it('should honour a caller-supplied hit limit', () => {
    const names = ['海景一館', '海景二館', '海景三館']

    const terms = buildCoverTerms(names, 2)
    const overBroad = terms.filter(
      (term) => names.filter((name) => name.includes(term)).length >= 2,
    )

    expect(overBroad).toEqual([])
  })

  it('should not return duplicate terms', () => {
    const names = ['海景民宿', '海景旅店', '山居民宿']

    const terms = buildCoverTerms(names)

    expect(new Set(terms).size).toBe(terms.length)
  })
})

describe('findMissingNames', () => {
  it('should return nothing when every expected name was found', () => {
    const result = findMissingNames(['甲民宿', '乙民宿'], ['乙民宿', '甲民宿', '丙民宿'])

    expect(result).toEqual([])
  })

  it('should return the names that were not found', () => {
    const result = findMissingNames(['甲民宿', '乙民宿'], ['甲民宿'])

    expect(result).toEqual(['乙民宿'])
  })

  it('should return nothing for an empty expected list', () => {
    const result = findMissingNames([], ['甲民宿'])

    expect(result).toEqual([])
  })
})
