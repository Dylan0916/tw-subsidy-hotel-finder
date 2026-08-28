import { fetchIndex, fetchMeta } from '@/lib/data/client'
import type { FilterState } from '@/lib/filters/predicates'
import type { IndexEntry, Meta } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'
import { renderFilters } from '@/src/components/filters/render-filters'
import { focusCard, renderList } from '@/src/components/list/render-list'
import { createMap, type MapHandle } from '@/src/components/map/leaflet-map'
import { DEFAULT_VIEW } from '@/src/components/map/tile-config'
import { mapViewToSearchParams, searchParamsToMapView, type MapView } from '@/lib/filters/map-view'
import { filtersToSearchParams, searchParamsToFilters } from '@/lib/filters/url'

/**
 * 互動主介面的 orchestration。
 *
 * 這裡拿著可變狀態、做 boot、綁事件、呼叫 render。所有可測的推導邏輯都在
 * view-model.ts，所有 Leaflet 細節都在 leaflet-map.ts，所有卡片 DOM 都在
 * render-list.ts。
 *
 * 沒有前端框架，所以沒有自動重新渲染：改完狀態就直接呼叫 render()。
 */

type State = {
  entries: readonly IndexEntry[]
  meta: Meta | null
  filters: FilterState
  map: MapHandle | null
}

function findElement(root: HTMLElement, selector: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(selector)
}

function showError(root: HTMLElement, message: string, onRetry: () => void): void {
  const target = findElement(root, '[data-explore-status]')

  if (target === null) {
    return
  }

  const paragraph = document.createElement('p')
  paragraph.textContent = message

  const retry = document.createElement('button')
  retry.type = 'button'
  retry.textContent = '重試'
  retry.addEventListener('click', onRetry)

  target.replaceChildren(paragraph, retry)
}

/**
 * 把篩選狀態與地圖視野合併寫回網址。
 *
 * 用 replaceState 不用 pushState：拖一次地圖會連發多次，pushState 會在瀏覽
 * 紀錄塞幾百筆，使用者按上一頁會回不到來源頁面。
 *
 * 兩組參數名稱不衝突：篩選用 city/town/kind/pmin/pmax/fac/parking/promo/
 * haspromo/offshore/photo/q，地圖視野用 lat/lng/z。
 */
function writeUrl(filters: FilterState, view: MapView): void {
  const params = filtersToSearchParams(filters)

  for (const [key, value] of mapViewToSearchParams(view)) {
    params.set(key, value)
  }

  const query = params.toString()
  const next = query === '' ? window.location.pathname : `${window.location.pathname}?${query}`

  window.history.replaceState(null, '', next)
}

function readUrl(): { filters: FilterState; view: MapView | null } {
  const params = new URLSearchParams(window.location.search)

  return { filters: searchParamsToFilters(params), view: searchParamsToMapView(params) }
}

export function start(root: HTMLElement): void {
  const fromUrl = readUrl()

  /**
   * 縣市頁的預選縣市。用 data attribute 帶入而不是解析 location.pathname：
   * 解析路徑會讓島嶼依賴網址長相，之後路由一改就默默壞掉，而且寫測試要
   * 假造 location。
   */
  const lockedCity = root.dataset.city ?? null

  const state: State = {
    entries: [],
    meta: null,
    // 鎖定縣市覆蓋網址上的 city 參數。不覆蓋的話
    // /city/花蓮縣?city=臺東縣 會是標題寫花蓮縣而清單是台東縣的矛盾頁面。
    filters:
      lockedCity === null ? fromUrl.filters : { ...fromUrl.filters, cities: [lockedCity] },
    map: null,
  }

  function render(): void {
    const map = state.map
    const listContainer = findElement(root, '[data-explore-list]')

    if (map === null || listContainer === null) {
      return
    }

    const view = deriveExploreView(state.entries, state.filters, map.getBounds())

    map.setPins(view.matched)

    renderList(listContainer, view, {
      onCardHover(id: string | null): void {
        map.setHighlighted(id)
      },
      onCardLeave(): void {
        map.setHighlighted(null)
      },
    })

    const status = findElement(root, '[data-explore-status]')

    if (status !== null) {
      status.textContent = ''
    }

    const filtersContainer = findElement(root, '[data-explore-filters]')

    if (filtersContainer !== null && state.meta !== null) {
      renderFilters(
        filtersContainer,
        state.filters,
        {
          cityCounts: state.meta.cityCounts,
          townCounts: state.meta.townCounts,
          lockedCity,
        },
        (next: FilterState) => {
          state.filters = next
          render()
        },
      )
    }

    writeUrl(state.filters, map.getView())
  }

  async function boot(): Promise<void> {
    const mapContainer = findElement(root, '[data-explore-map]')

    if (mapContainer === null) {
      return
    }

    if (state.map === null) {
      const map = createMap(mapContainer, fromUrl.view ?? DEFAULT_VIEW)

      map.onViewSettled(render)

      map.onPinClick((id: string) => {
        const listContainer = findElement(root, '[data-explore-list]')

        if (listContainer !== null) {
          focusCard(listContainer, id)
        }
      })

      state.map = map
    }

    try {
      const [entries, meta] = await Promise.all([fetchIndex(), fetchMeta()])
      state.entries = entries
      state.meta = meta
    } catch {
      // 抓取失敗顯示錯誤與重試，不是空白畫面（上游 spec §11）。
      // index.json 與 meta.json 平行抓取，任一失敗走同一條路徑：缺 meta 時
      // 篩選列不出鄉鎮與縣市，那個介面比錯誤訊息更難理解。
      showError(root, '旅宿資料載入失敗，可能是網路問題。', () => {
        void boot()
      })

      return
    }

    render()
  }

  void boot()
}
