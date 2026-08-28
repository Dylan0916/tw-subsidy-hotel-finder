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

declare global {
  interface WindowEventMap {
    themechange: CustomEvent<{ theme: 'light' | 'dark' }>
  }
}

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

  // 純粹是渲染的記帳用途，不是應用狀態，所以不放進 State，而是放在
  // start() 的 closure 裡。用 undefined 當 sentinel：真正的 cities/filters
  // 一定是陣列或物件參照，永遠不會 === undefined，保證第一次 render() 一定
  // 渲染面板、一定設定 pin。
  let lastRenderedCities: readonly string[] | undefined = undefined
  let lastPinsFilters: FilterState | undefined = undefined

  function render(): void {
    const map = state.map
    const listContainer = findElement(root, '[data-explore-list]')

    if (map === null || listContainer === null) {
      return
    }

    const view = deriveExploreView(state.entries, state.filters, map.getBounds())

    // 只在 filters 物件參照真的換過才重畫 pin。純粹拖曳/縮放地圖觸發的
    // render() 不會重新指派 state.filters，此時 matched 沒變，重建全部
    // 4,284 個 pin 只是浪費，還會把使用者正在強調的 pin 清掉
    // （setPins 內部會重設 highlightedId）。
    if (state.filters !== lastPinsFilters) {
      map.setPins(view.matched)
      lastPinsFilters = state.filters
    }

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

    // renderFilters 用 replaceChildren 整個重建面板 DOM，所以每次呼叫都會
    // 把使用者正在輸入/正在勾選的控件砍掉重建，導致瀏覽器把焦點移到 body
    // （名稱搜尋打第二個字就失焦，見上游 review）。只在 cities 這個陣列
    // 參照真的換過（縣市 checkbox 或「清除全部條件」都會建新陣列）才重畫；
    // 其他欄位變動時，控件自己的 onChange handler 是即時讀 state.filters
    // （見 renderFilters 的 getFilters 參數），不需要重建面板狀態就已經
    // 正確，此時也不該重建。
    if (
      filtersContainer !== null &&
      state.meta !== null &&
      state.filters.cities !== lastRenderedCities
    ) {
      renderFilters(
        filtersContainer,
        () => state.filters,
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

      lastRenderedCities = state.filters.cities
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
      // 資料抓取期間地圖是可以拖的，拖曳會呼叫 render()，那次 render() 會
      // 把 lastPinsFilters 設成當時的 state.filters（entries 還是空的）。
      // 資料回來後 state.filters 參照沒變，若不重設，下面這次 render() 的
      // pin 參照比對會誤判成「沒變」而整個跳過 setPins，畫面永遠停在
      // 抓取期間的空 pin 集合。
      lastPinsFilters = undefined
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

  // 手機版把地圖搬進全螢幕覆蓋層。只有一個地圖實例，用搬移而不是做兩個：
  // 兩個實例意味著兩份 4,284 個 pin，記憶體與初始化成本都翻倍，狀態還要同步。
  // 這段跟 boot() 平行，不等地圖建好：使用者按「看地圖」時 state.map 可能
  // 還是 null（網路慢、資料還沒抓完），用 optional chaining 呼叫
  // refreshSize()。createMap 一開始就會用容器當下的實際尺寸初始化，
  // 只有「後續容器尺寸變更」才需要手動呼叫 refreshSize()。
  const mapContainer = findElement(root, '[data-explore-map]')
  const desktopSlot = findElement(root, '[data-map-desktop]')
  const overlay = findElement(root, '[data-map-overlay]')
  const overlayBody = findElement(root, '[data-map-overlay-body]')
  const openMapButton = findElement(root, '[data-open-map]')
  const closeMapButton = findElement(root, '[data-close-map]')

  if (
    mapContainer !== null &&
    desktopSlot !== null &&
    overlay !== null &&
    overlayBody !== null &&
    openMapButton !== null &&
    closeMapButton !== null
  ) {
    openMapButton.addEventListener('click', () => {
      overlayBody.append(mapContainer)
      overlay.removeAttribute('hidden')

      // 容器剛從隱藏變成顯示，Leaflet 快取的尺寸還是舊的。不呼叫這個
      // 會看到 0 高度或磁磚錯位的地圖。用 requestAnimationFrame 等版面
      // 算完，直接呼叫的話容器可能還沒有實際尺寸。
      window.requestAnimationFrame(() => {
        state.map?.refreshSize()
      })
    })

    closeMapButton.addEventListener('click', () => {
      overlay.setAttribute('hidden', '')
      desktopSlot.append(mapContainer)

      window.requestAnimationFrame(() => {
        state.map?.refreshSize()
      })
    })
  }

  // 主題切換時重畫 pin。Leaflet 收字串色值不吃 CSS 變數，CSS 那一套換色
  // 不會影響已經畫好的 pin。事件由 BaseLayout 的 inline script 發出。
  window.addEventListener('themechange', () => {
    state.map?.refreshPinStyle()
  })

  // 使用者沒有手動選過主題時，系統偏好改變也要跟著換。
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      state.map?.refreshPinStyle()
    })
  }
}
