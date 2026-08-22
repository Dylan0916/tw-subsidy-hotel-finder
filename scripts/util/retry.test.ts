import { describe, expect, it } from 'bun:test'
import { HttpError, MAX_ATTEMPTS, withRetry } from './retry'

describe('withRetry', () => {
  it('should return the result without retrying when the first attempt succeeds', async () => {
    let calls = 0

    const result = await withRetry(async () => {
      calls += 1
      return 'ok'
    })

    expect(result).toBe('ok')
    expect(calls).toBe(1)
  })

  it('should retry and succeed on a later attempt', async () => {
    let calls = 0

    const result = await withRetry(
      async () => {
        calls += 1
        if (calls < 3) {
          throw new Error('timeout')
        }
        return 'ok'
      },
      { backoffMs: 0 },
    )

    expect(result).toBe('ok')
    expect(calls).toBe(3)
  })

  it('should stop after the maximum number of attempts', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new Error('timeout')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('timeout')
    expect(calls).toBe(MAX_ATTEMPTS)
  })

  it('should surface the last error so the job fails with a real reason', async () => {
    const promise = withRetry(
      async () => {
        throw new Error('官網回應 503')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('官網回應 503')
  })

  it('should honour a custom attempt count', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new Error('timeout')
      },
      { attempts: 2, backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('timeout')
    expect(calls).toBe(2)
  })

  it('should attempt a 4xx error other than 429 only once', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new HttpError(403, '官網回應 403')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('官網回應 403')
    expect(calls).toBe(1)
  })

  it('should retry a 429 up to the maximum number of attempts', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new HttpError(429, '官網回應 429')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('官網回應 429')
    expect(calls).toBe(MAX_ATTEMPTS)
  })

  it('should retry a 500 up to the maximum number of attempts', async () => {
    let calls = 0

    const promise = withRetry(
      async () => {
        calls += 1
        throw new HttpError(500, '官網回應 500')
      },
      { backoffMs: 0 },
    )

    await expect(promise).rejects.toThrow('官網回應 500')
    expect(calls).toBe(MAX_ATTEMPTS)
  })
})
