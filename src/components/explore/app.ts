import { fetchIndex } from '@/lib/data/client'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import type { IndexEntry } from '@/lib/types'
import { deriveExploreView } from '@/src/components/explore/view-model'
import { focusCard, renderList } from '@/src/components/list/render-list'
import { createMap, type MapHandle } from '@/src/components/map/leaflet-map'
import { DEFAULT_VIEW } from '@/src/components/map/tile-config'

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

export function start(root: HTMLElement): void {
  const state: State = { entries: [], filters: EMPTY_FILTERS, map: null }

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
  }

  async function boot(): Promise<void> {
    const mapContainer = findElement(root, '[data-explore-map]')

    if (mapContainer === null) {
      return
    }

    if (state.map === null) {
      const map = createMap(mapContainer, DEFAULT_VIEW)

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
      state.entries = await fetchIndex()
    } catch {
      // 抓取失敗顯示錯誤與重試，不是空白畫面（上游 spec §11）。
      // 刻意不把錯誤細節寫進畫面：對使用者沒有意義，而重試才是他要的動作。
      showError(root, '旅宿資料載入失敗，可能是網路問題。', () => {
        void boot()
      })

      return
    }

    render()
  }

  void boot()
}
