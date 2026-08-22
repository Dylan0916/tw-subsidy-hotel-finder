import { describe, expect, it } from 'bun:test'
import { fetchCityHotels, fetchIndex, fetchMeta } from './client'

function okFetcher(body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
}

function statusFetcher(status: number): typeof fetch {
  return (async () => new Response('', { status })) as unknown as typeof fetch
}

function capturingFetcher(body: unknown): { fetcher: typeof fetch; urls: string[] } {
  const urls: string[] = []

  const fetcher = (async (input: string | URL | Request) => {
    urls.push(String(input))

    return new Response(JSON.stringify(body), { status: 200 })
  }) as unknown as typeof fetch

  return { fetcher, urls }
}

describe('fetchIndex', () => {
  it('should return the parsed index', async () => {
    const result = await fetchIndex(okFetcher([{ id: 'a' }]))

    expect(result).toHaveLength(1)
  })

  it('should throw on a server error so the UI can show a retry', async () => {
    await expect(fetchIndex(statusFetcher(500))).rejects.toThrow()
  })
})

describe('fetchCityHotels', () => {
  it('should return an empty array for a city with no file', async () => {
    // data/city/雲林縣.json 不存在，因為該縣零參與。404 是正常狀態不是錯誤。
    const result = await fetchCityHotels('雲林縣', statusFetcher(404))

    expect(result).toEqual([])
  })

  it('should throw on a server error, unlike a 404', async () => {
    await expect(fetchCityHotels('花蓮縣', statusFetcher(500))).rejects.toThrow()
  })

  it('should return the parsed hotels', async () => {
    const result = await fetchCityHotels('基隆市', okFetcher([{ id: 'a' }, { id: 'b' }]))

    expect(result).toHaveLength(2)
  })
})

describe('request paths', () => {
  it('should request the index from the data directory', async () => {
    const { fetcher, urls } = capturingFetcher([])

    await fetchIndex(fetcher)

    expect(urls).toEqual(['/data/index.json'])
  })

  it('should request the meta from the data directory', async () => {
    const { fetcher, urls } = capturingFetcher({})

    await fetchMeta(fetcher)

    expect(urls).toEqual(['/data/meta.json'])
  })

  it('should percent-encode the city name in the request path', async () => {
    const { fetcher, urls } = capturingFetcher([])

    await fetchCityHotels('花蓮縣', fetcher)

    expect(urls).toEqual([`/data/city/${encodeURIComponent('花蓮縣')}.json`])
  })
})
