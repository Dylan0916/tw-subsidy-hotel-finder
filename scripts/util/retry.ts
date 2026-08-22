/** spec §12：官網查詢逾時重試 3 次，仍失敗則讓整個 job fail */
export const MAX_ATTEMPTS = 3

const DEFAULT_BACKOFF_MS = 1000

/**
 * 帶 HTTP 狀態碼的錯誤。`createHttpFetcher` 用這個類別包住非 2xx 回應，
 * 讓 `withRetry` 能依狀態碼判斷該不該重試，而不是把所有錯誤一視同仁。
 */
export class HttpError extends Error {
  readonly name = 'HttpError'

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/**
 * 4xx 代表請求本身有問題（例如被擋、資源不存在），重試不會讓結果變好，
 * 只會讓官網在短時間內收到三倍的請求量。429 例外：那正是官網在要求放慢，
 * 重試（搭配遞增等待）才是正確反應。非 HttpError（例如逾時、網路錯誤）
 * 維持原本「一律可重試」的行為。
 */
function isRetryable(error: unknown): boolean {
  if (!(error instanceof HttpError)) {
    return true
  }

  if (error.status === 429) {
    return true
  }

  return error.status < 400 || error.status >= 500
}

/**
 * 重試包裝。逐次遞增等待時間，避免在官網暫時異常時連續猛打。
 * 用盡次數後拋出最後一次的錯誤，讓呼叫端看到真正的原因。
 * 不可重試的錯誤（見 isRetryable）會立即向外拋出，不消耗剩餘的嘗試次數。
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

      if (!isRetryable(error)) {
        throw error
      }

      if (attempt < attempts && backoffMs > 0) {
        await Bun.sleep(backoffMs * attempt)
      }
    }
  }

  throw lastError
}
