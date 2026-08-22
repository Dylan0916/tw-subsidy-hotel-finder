/**
 * 官網每次查詢硬性只回 100 筆。當「縣市 × 行政區 × 業別」仍然超過上限時，
 * 再用旅宿名稱關鍵字把該組合切成更小的查詢。
 *
 * `TRA003002` 是包含比對而非開頭比對，所以查詢詞產生的是重疊的桶，
 * 必須靠 union 後去重來組回完整結果。
 *
 * 為什麼不需要遞迴：參與名單是 open data registry 的子集，所以一個在該行政區
 * registry 裡只命中 N 家的詞，最多只能查回 N 家參與者。只要每個詞的命中數
 * 低於 100，子查詢就不可能再次觸發截斷。
 */
export const MAX_TERM_REGISTRY_HITS = 90

/** 官網 TRA003002 欄位的 maxlength */
const MAX_TERM_LENGTH = 10

const CANDIDATE_TERM_LENGTHS: readonly number[] = [1, 2, 3]

function buildCandidateTerms(
  names: readonly string[],
  maxHits: number,
): Map<string, Set<number>> {
  const candidates = new Map<string, Set<number>>()

  names.forEach((name, index) => {
    for (const length of CANDIDATE_TERM_LENGTHS) {
      for (let start = 0; start + length <= name.length; start += 1) {
        const term = name.slice(start, start + length)
        const hits = candidates.get(term) ?? new Set<number>()
        hits.add(index)
        candidates.set(term, hits)
      }
    }
  })

  // 命中數達到上限的詞太寬，會讓子查詢自己再度被截斷
  for (const [term, hits] of candidates) {
    if (hits.size >= maxHits) {
      candidates.delete(term)
    }
  }

  return candidates
}

function pickBestTerm(
  candidates: Map<string, Set<number>>,
  uncovered: Set<number>,
): string | null {
  let best: string | null = null
  let bestGain = 0

  for (const [term, hits] of candidates) {
    let gain = 0

    for (const index of hits) {
      if (uncovered.has(index)) {
        gain += 1
      }
    }

    if (gain > bestGain) {
      bestGain = gain
      best = term
    }
  }

  return best
}

/**
 * 挑出一組查詢詞，使每個候選名稱都至少被一個詞命中，且每個詞都不會太寬。
 * 名稱本身若找不到任何夠窄的子字串，就用整個名稱當查詢詞。
 */
export function buildCoverTerms(
  names: readonly string[],
  maxHits: number = MAX_TERM_REGISTRY_HITS,
): string[] {
  if (names.length === 0) {
    return []
  }

  const candidates = buildCandidateTerms(names, maxHits)
  const uncovered = new Set(names.map((_, index) => index))
  const terms: string[] = []

  while (uncovered.size > 0) {
    const term = pickBestTerm(candidates, uncovered)

    if (term === null) {
      break
    }

    terms.push(term)

    for (const index of candidates.get(term) ?? []) {
      uncovered.delete(index)
    }

    candidates.delete(term)
  }

  // 沒有任何夠窄子字串可用的名稱，直接用名稱本身查詢。
  // 注意這個 fallback 產出的詞本身可能仍然太寬（例如某個名稱剛好是其他上百個
  // 名稱的前綴），此時該子查詢會被截斷守門員擋下並讓 job 失敗，而不是靜靜少資料。
  // 這是刻意選擇的失敗方向：實測 6 個被截斷的行政區都不需要動用 fallback。
  for (const index of uncovered) {
    const name = names[index] ?? ''

    if (name !== '') {
      terms.push(name.slice(0, MAX_TERM_LENGTH))
    }
  }

  return [...new Set(terms)]
}

/** 回傳 expected 中沒有出現在 found 裡的名稱，用於斷言切分後的覆蓋完整 */
export function findMissingNames(
  expected: readonly string[],
  found: readonly string[],
): string[] {
  const seen = new Set(found)

  return expected.filter((name) => !seen.has(name))
}
