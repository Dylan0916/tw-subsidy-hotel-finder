import { OFFICIAL_URL } from '@/src/components/official-url'
import type { CardSource, CardView } from '@/src/components/list/card-view'
import { toCardView } from '@/src/components/list/card-view'
import type { ExploreView } from '@/src/components/explore/view-model'

/**
 * 清單的 DOM 建構。
 *
 * 用 createElement 加 textContent 組畫面，不用 innerHTML：這些文字裡有旅宿
 * 名稱與使用者填進來的數字，innerHTML 會多開一條沒必要的注入路徑。
 *
 * 顯示邏輯全部來自 card-view.ts，與縣市頁的伺服器端卡片共用同一份。
 * 這裡只負責 HTML 結構。
 */

export type ListHandlers = {
  onCardHover(id: string | null): void
  onCardLeave(): void
}

/**
 * 一次渲染幾張卡片。清單只顯示地圖範圍內的旅宿，但縮到全台時那個數字會是
 * 四千多，一次蓋四千多張卡片會讓瀏覽器停住好幾秒。
 *
 * 超過上限時顯示「還有 N 家，放大地圖或加上篩選條件可以看到」，把「縮小範圍」
 * 這個動作交回使用者，而不是靜靜截斷。
 */
const MAX_RENDERED_CARDS = 60

const THUMBNAIL_SIZE = 104

function buildPlaceholder(card: CardView): HTMLElement {
  const placeholder = document.createElement('div')
  placeholder.className = 'card-thumb-empty'
  placeholder.setAttribute('aria-hidden', 'true')

  const icon = document.createElement('span')
  icon.textContent = card.fallbackIcon
  placeholder.append(icon)

  return placeholder
}

function buildThumbnail(card: CardView): HTMLElement {
  if (card.thumbnail === null) {
    return buildPlaceholder(card)
  }

  const image = document.createElement('img')
  image.className = 'card-thumb'
  image.src = card.thumbnail
  image.alt = card.name
  image.width = THUMBNAIL_SIZE
  image.height = THUMBNAIL_SIZE
  image.loading = 'lazy'

  // 照片是外連政府伺服器，載入失敗時換成替代圖示（上游 spec §11）。
  // 換掉整個節點而不是只改 src，這樣版面不會留一個破圖框。
  image.addEventListener('error', () => {
    image.replaceWith(buildPlaceholder(card))
  })

  return image
}

function buildCard(source: CardSource, handlers: ListHandlers): HTMLElement {
  const card = toCardView(source)

  const article = document.createElement('article')
  article.className = 'card'
  article.dataset.hotelId = card.id
  article.append(buildThumbnail(card))

  const body = document.createElement('div')
  body.className = 'card-body'

  // 這裡用 h3 而不是 h2（伺服器端的 HotelSummary 用 h2）：島嶼的卡片位於
  // 「地圖範圍內 N 家」那段之下，層級比縣市頁的卡片深一層。class 相同，
  // 標題層級不同，這是刻意的。
  const heading = document.createElement('h3')
  heading.className = 'card-title'
  const link = document.createElement('a')
  link.href = card.href
  link.textContent = card.name
  heading.append(link)
  body.append(heading)

  const meta = document.createElement('p')
  meta.className = 'card-meta'
  meta.textContent = card.meta
  body.append(meta)

  if (card.promoLabel !== null) {
    const promo = document.createElement('p')
    promo.className = 'card-promo'
    promo.textContent = card.promoLabel
    body.append(promo)
  }

  // 設施用 <ul> 加多個 <li class="badge">，與 HotelSummary.astro 的結構
  // 逐字相同。用清單而不是一堆 <span>：這是一組同類項目，清單語意讓螢幕
  // 閱讀器能報出共幾項。
  if (card.facilityTags.length > 0) {
    const facilities = document.createElement('ul')
    facilities.className = 'card-facilities'

    for (const facility of card.facilityTags) {
      const item = document.createElement('li')
      item.className = 'badge'
      item.textContent = facility
      facilities.append(item)
    }

    body.append(facilities)
  }

  const price = document.createElement('p')
  price.className = 'card-price'
  price.textContent = card.priceLabel
  body.append(price)

  const official = document.createElement('a')
  official.className = 'card-official'
  official.href = OFFICIAL_URL
  official.target = '_blank'
  official.rel = 'noopener noreferrer'
  official.setAttribute('aria-label', card.officialLinkLabel)
  official.textContent = '到官網查證'
  body.append(official)

  article.append(body)

  article.addEventListener('mouseenter', () => {
    handlers.onCardHover(card.id)
  })
  article.addEventListener('mouseleave', () => {
    handlers.onCardLeave()
  })

  return article
}

function buildCountLine(view: ExploreView): HTMLElement {
  const line = document.createElement('p')
  line.className = 'card-meta'
  const shown = Math.min(view.inView.length, MAX_RENDERED_CARDS)

  const parts = [
    `地圖範圍內 ${view.inView.length.toLocaleString('zh-TW')} 家`,
    `共 ${view.matched.length.toLocaleString('zh-TW')} 家符合條件`,
  ]

  if (view.inView.length > shown) {
    parts.push(`目前顯示前 ${shown.toLocaleString('zh-TW')} 家，放大地圖或加上篩選條件可以看到其餘的`)
  }

  // 被房價區間排除的家數必須顯示出來，不得默默吃掉（上游 spec §7.2）。
  // 使用者看得到被排除的數量，才有機會發現那是資料問題而不是真的沒有符合的旅宿。
  if (view.excludedForUnknownPrice > 0) {
    parts.push(
      `另有 ${view.excludedForUnknownPrice.toLocaleString('zh-TW')} 家房價未公告，未列入房價區間`,
    )
  }

  line.textContent = `${parts.join('。')}。`

  return line
}

function buildEmptyState(): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.className = 'card'
  // .card 預設是 display: flex（橫向排卡片內容），這裡只是純文字說明，
  // 需要覆寫成 block 讓兩個 <p> 上下排列，而不是被排成同一行。
  wrapper.style.display = 'block'

  const heading = document.createElement('p')
  heading.textContent = '這個範圍與條件下沒有符合的旅宿。'
  wrapper.append(heading)

  const hint = document.createElement('p')
  hint.textContent = '可以試著縮小地圖、放寬房價區間，或取消一些設施條件。'
  wrapper.append(hint)

  return wrapper
}

function buildWithoutCoordinatesSection(
  view: ExploreView,
  handlers: ListHandlers,
): HTMLElement | null {
  if (view.withoutCoordinates.length === 0) {
    return null
  }

  const section = document.createElement('section')
  // 這個 section 掛在 [data-explore-list] 之外的位置，卡片直接 append 進來，
  // 不繼承父層的 flex column + gap，這裡補上相同版面設定，否則卡片邊框會
  // 0 間距互相貼在一起。
  section.style.display = 'flex'
  section.style.flexDirection = 'column'
  section.style.gap = '0.5rem'

  const heading = document.createElement('h2')
  heading.className = 'card-title'
  heading.textContent = `另有 ${view.withoutCoordinates.length.toLocaleString('zh-TW')} 家不在地圖上`
  section.append(heading)

  const reason = document.createElement('p')
  reason.className = 'card-meta'
  reason.textContent =
    '這幾家在觀光署的旅宿登記資料中查不到座標，所以不會出現在地圖上，但它們確實參與活動。'
  section.append(reason)

  for (const entry of view.withoutCoordinates) {
    section.append(buildCard(entry, handlers))
  }

  return section
}

export function renderList(
  container: HTMLElement,
  view: ExploreView,
  handlers: ListHandlers,
): void {
  const nodes: Node[] = [buildCountLine(view)]

  if (view.inView.length === 0 && view.withoutCoordinates.length === 0) {
    nodes.push(buildEmptyState())
  }

  for (const entry of view.inView.slice(0, MAX_RENDERED_CARDS)) {
    nodes.push(buildCard(entry, handlers))
  }

  const withoutCoordinates = buildWithoutCoordinatesSection(view, handlers)

  if (withoutCoordinates !== null) {
    nodes.push(withoutCoordinates)
  }

  container.replaceChildren(...nodes)
}

/**
 * 把某個 id 的卡片捲進畫面。點 pin 時呼叫。
 *
 * 那張卡片可能不在目前渲染的前 MAX_RENDERED_CARDS 張裡，那時什麼都不做而不是
 * 拋錯：使用者點的 pin 確實存在，只是清單沒渲染到它，而那個情況本身已經由
 * 「目前顯示前 N 家」那行文字說明了。
 */
export function focusCard(container: HTMLElement, id: string): void {
  const card = container.querySelector<HTMLElement>(`[data-hotel-id="${CSS.escape(id)}"]`)

  if (card === null) {
    return
  }

  card.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card.setAttribute('data-focused', 'true')
  card.classList.add('focused-card')

  window.setTimeout(() => {
    card.removeAttribute('data-focused')
    card.classList.remove('focused-card')
  }, 2000)
}
