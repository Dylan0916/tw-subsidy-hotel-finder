/** spec §12：官網查詢逾時重試 3 次，仍失敗則讓整個 job fail */
export const MAX_ATTEMPTS = 3

const DEFAULT_BACKOFF_MS = 1000

/**
 * 重試包裝。逐次遞增等待時間，避免在官網暫時異常時連續猛打。
 * 用盡次數後拋出最後一次的錯誤，讓呼叫端看到真正的原因。
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: { attempts?: number; backoffMs?: number } = {},
): Promise<T> {
  const attempts = options.attempts ?? MAX_ATTEMPTS
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS
  let lastError: unknown = new Error('withRetry 未執行任何嘗試')

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error

      if (attempt < attempts && backoffMs > 0) {
        await Bun.sleep(backoffMs * attempt)
      }
    }
  }

  throw lastError
}
