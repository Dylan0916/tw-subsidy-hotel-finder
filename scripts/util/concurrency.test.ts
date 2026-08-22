import { describe, expect, it } from 'bun:test'
import { mapWithConcurrency } from './concurrency'

describe('mapWithConcurrency', () => {
  it('should return results in input order', async () => {
    const items = [30, 10, 20]

    const result = await mapWithConcurrency(items, 3, async (ms) => {
      await Bun.sleep(ms)
      return ms
    })

    expect(result).toEqual([30, 10, 20])
  })

  it('should never run more workers than the limit at once', async () => {
    let active = 0
    let peak = 0
    const items = [1, 2, 3, 4, 5, 6, 7, 8]

    await mapWithConcurrency(items, 3, async (item) => {
      active += 1
      peak = Math.max(peak, active)
      await Bun.sleep(5)
      active -= 1
      return item
    })

    expect(peak).toBe(3)
  })

  it('should pass the original index to the worker', async () => {
    const items = ['a', 'b', 'c']

    const result = await mapWithConcurrency(items, 2, async (item, index) => `${index}:${item}`)

    expect(result).toEqual(['0:a', '1:b', '2:c'])
  })

  it('should return an empty array for empty input', async () => {
    const result = await mapWithConcurrency([], 3, async (item) => item)

    expect(result).toEqual([])
  })

  it('should reject when a worker throws', async () => {
    const items = [1, 2, 3]

    const promise = mapWithConcurrency(items, 2, async (item) => {
      if (item === 2) {
        throw new Error('boom')
      }
      return item
    })

    await expect(promise).rejects.toThrow('boom')
  })
})
