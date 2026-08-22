import type { HotelDetail, IndexEntry, Meta } from '../types'

/**
 * 瀏覽器端的資料存取。來源是 public/data/，由 prebuild 從 data/ 複製而來。
 *
 * fetcher 可注入，測試才不需要打真的網路。
 */
const BASE = '/data'

async function fetchJson<T>(path: string, fetcher: typeof fetch): Promise<T> {
  const response = await fetcher(`${BASE}/${path}`)

  if (!response.ok) {
    throw new Error(`讀取 ${path} 失敗，HTTP ${response.status}`)
  }

  return (await response.json()) as T
}

export function fetchIndex(fetcher: typeof fetch = fetch): Promise<IndexEntry[]> {
  return fetchJson<IndexEntry[]>('index.json', fetcher)
}

export function fetchMeta(fetcher: typeof fetch = fetch): Promise<Meta> {
  return fetchJson<Meta>('meta.json', fetcher)
}

/**
 * 單一縣市的詳細資料。
 *
 * 404 回傳空陣列而非拋錯：零參與的縣市（目前是雲林縣）本來就沒有這個檔案。
 * 其他錯誤碼照樣拋錯，呼叫端才能區分「這個縣市沒有旅宿」與「讀取失敗」。
 */
export async function fetchCityHotels(
  city: string,
  fetcher: typeof fetch = fetch,
): Promise<HotelDetail[]> {
  const response = await fetcher(`${BASE}/city/${encodeURIComponent(city)}.json`)

  if (response.status === 404) {
    return []
  }

  if (!response.ok) {
    throw new Error(`讀取 ${city} 失敗，HTTP ${response.status}`)
  }

  return (await response.json()) as HotelDetail[]
}
