import { FILTERABLE_FACILITIES, type FilterableFacility } from '@/lib/filters/facilities'
import { EMPTY_FILTERS, type FilterState } from '@/lib/filters/predicates'
import { PROMO_TAGS } from '@/lib/promo/tags'
import type { Kind, PromoTag } from '@/lib/types'

/**
 * 17 項篩選控件的渲染與讀取。上游 spec §7 的表格是這 17 項的來源。
 *
 * 設施名稱一律用 FILTERABLE_FACILITIES 常數，不手寫字串。特別注意
 * 「溫泉設施」不是「溫泉」，44 種字彙裡沒有「溫泉」這個值，寫錯會篩到 0 家。
 *
 * 鄉鎮的鍵是 `${city}|${town}`，不能用裸鄉鎮名：中山區、中正區、信義區、
 * 北區、西區、東區、南區這七個名稱橫跨多個縣市。
 */

export type FilterOptions = {
  /** 縣市清單與家數，來自 meta.cityCounts */
  cityCounts: Record<string, number>
  /** 鄉鎮清單，鍵為 `${city}|${town}`，來自 meta.townCounts */
  townCounts: Record<string, number>
  /** 縣市頁鎖住縣市篩選時傳入，首頁傳 null */
  lockedCity: string | null
}

const KIND_LABELS: ReadonlyArray<{ value: Kind; label: string }> = [
  { value: 'hotel', label: '旅館' },
  { value: 'bnb', label: '民宿' },
]

type FlagKey = 'requiresParking' | 'promoOnly' | 'offshoreOnly' | 'withImageOnly'

const FLAG_LABELS: ReadonlyArray<{ key: FlagKey; label: string }> = [
  { key: 'requiresParking', label: '有停車位' },
  { key: 'promoOnly', label: '有加碼優惠' },
  { key: 'offshoreOnly', label: '離島' },
  { key: 'withImageOnly', label: '只看有照片' },
]

function buildFieldset(legend: string): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset')
  const caption = document.createElement('legend')
  caption.textContent = legend
  fieldset.append(caption)

  return fieldset
}

function buildCheckbox(
  label: string,
  checked: boolean,
  onToggle: (next: boolean) => void,
): HTMLElement {
  const wrapper = document.createElement('label')

  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = checked
  input.addEventListener('change', () => {
    onToggle(input.checked)
  })

  wrapper.append(input, document.createTextNode(` ${label}`))

  return wrapper
}

function toggleInList<T>(list: readonly T[], value: T, include: boolean): T[] {
  if (include) {
    return list.includes(value) ? [...list] : [...list, value]
  }

  return list.filter((item) => item !== value)
}

/** 鄉鎮只列出目前已選縣市的。沒選縣市時不列，否則會是 300 多個選項的洪水。 */
function townsForCities(
  townCounts: Record<string, number>,
  cities: readonly string[],
): string[] {
  if (cities.length === 0) {
    return []
  }

  return Object.keys(townCounts)
    .filter((key) => {
      const city = key.split('|')[0]

      return city !== undefined && cities.includes(city)
    })
    .sort()
}

export function renderFilters(
  container: HTMLElement,
  getFilters: () => FilterState,
  options: FilterOptions,
  onChange: (next: FilterState) => void,
): void {
  // 面板現在不是每次篩選改變都重建（呼叫端只在 cities 真的變動時才重建，
  // 見 app.ts 的 render()），所以這裡不能只拿一次 filters 快照給所有
  // onChange handler 閉包用：那樣每個 handler 抓到的都是「面板建立當下」
  // 的舊快照，之後不會更新，會把面板重建之後、這次改動之前使用者做的其他
  // 篩選改動全部沖掉。initial 的 DOM 值（checked/value）用這次呼叫當下的
  // 快照決定沒問題，因為那只影響「這次建面板」畫出來的初始狀態；但每個
  // onChange handler 要在真正觸發的當下呼叫 getFilters() 拿最新狀態來
  // spread，不能沿用 initial 快照。
  const filters = getFilters()
  const nodes: Node[] = []

  // 縣市。縣市頁鎖住時不渲染這一組，改顯示鎖住的說明與回首頁的連結。
  // 不鎖會出現標題寫花蓮縣而清單是台東縣的矛盾頁面（spec §9）。
  if (options.lockedCity === null) {
    const cityFieldset = buildFieldset('縣市')

    for (const [city, count] of Object.entries(options.cityCounts)) {
      cityFieldset.append(
        buildCheckbox(
          `${city}（${count.toLocaleString('zh-TW')} 家）`,
          filters.cities.includes(city),
          (next) => {
            const current = getFilters()
            const cities = toggleInList(current.cities, city, next)
            // 縣市變了就把鄉鎮清空：留著別的縣市的鄉鎮會篩到 0 家，
            // 而使用者看不出原因。
            onChange({ ...current, cities, towns: [] })
          },
        ),
      )
    }

    nodes.push(cityFieldset)
  } else {
    const locked = document.createElement('p')
    locked.textContent = `目前只看 ${options.lockedCity}。`
    nodes.push(locked)

    const allLink = document.createElement('a')
    allLink.href = '/'
    allLink.textContent = '看全台'
    nodes.push(allLink)
  }

  // 鄉鎮市區
  const towns = townsForCities(options.townCounts, filters.cities)

  if (towns.length > 0) {
    const townFieldset = buildFieldset('鄉鎮市區')

    for (const key of towns) {
      const town = key.split('|')[1] ?? key
      const count = options.townCounts[key] ?? 0

      townFieldset.append(
        buildCheckbox(
          `${town}（${count.toLocaleString('zh-TW')} 家）`,
          filters.towns.includes(key),
          (next) => {
            const current = getFilters()
            onChange({ ...current, towns: toggleInList(current.towns, key, next) })
          },
        ),
      )
    }

    nodes.push(townFieldset)
  }

  // 業別
  const kindFieldset = buildFieldset('類型')

  for (const { value, label } of KIND_LABELS) {
    kindFieldset.append(
      buildCheckbox(label, filters.kinds.includes(value), (next) => {
        const current = getFilters()
        onChange({ ...current, kinds: toggleInList(current.kinds, value, next) })
      }),
    )
  }

  nodes.push(kindFieldset)

  // 房價區間
  const priceFieldset = buildFieldset('每晚房價（元）')

  const priceMin = document.createElement('input')
  priceMin.type = 'number'
  priceMin.min = '1'
  priceMin.step = '1'
  priceMin.inputMode = 'numeric'
  priceMin.placeholder = '最低'
  priceMin.value = filters.priceMin === null ? '' : `${filters.priceMin}`
  priceMin.addEventListener('change', () => {
    const parsed = Number(priceMin.value)
    const next = priceMin.value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0 ? null : Math.floor(parsed)

    priceMin.value = next === null ? '' : `${next}`
    onChange({ ...getFilters(), priceMin: next })
  })

  const priceMax = document.createElement('input')
  priceMax.type = 'number'
  priceMax.min = '1'
  priceMax.step = '1'
  priceMax.inputMode = 'numeric'
  priceMax.placeholder = '最高'
  priceMax.value = filters.priceMax === null ? '' : `${filters.priceMax}`
  priceMax.addEventListener('change', () => {
    const parsed = Number(priceMax.value)
    const next = priceMax.value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0 ? null : Math.floor(parsed)

    priceMax.value = next === null ? '' : `${next}`
    onChange({ ...getFilters(), priceMax: next })
  })

  priceFieldset.append(priceMin, priceMax)
  nodes.push(priceFieldset)

  // 設施。名稱一律來自常數，不手寫字串。
  const facilityFieldset = buildFieldset('設施（全部具備）')

  for (const facility of FILTERABLE_FACILITIES) {
    facilityFieldset.append(
      buildCheckbox(facility, filters.facilities.includes(facility), (next) => {
        const current = getFilters()
        const facilities = toggleInList<FilterableFacility>(current.facilities, facility, next)
        onChange({ ...current, facilities })
      }),
    )
  }

  nodes.push(facilityFieldset)

  // 加碼優惠標籤
  const promoFieldset = buildFieldset('加碼優惠標籤（具備任一）')

  for (const tag of PROMO_TAGS) {
    promoFieldset.append(
      buildCheckbox(tag, filters.promoTags.includes(tag), (next) => {
        const current = getFilters()
        const promoTags = toggleInList<PromoTag>(current.promoTags, tag, next)
        onChange({ ...current, promoTags })
      }),
    )
  }

  const promoNote = document.createElement('p')
  promoNote.textContent = '標籤是自動整理的，僅供參考。完整優惠原文在旅宿詳細頁。'
  promoFieldset.append(promoNote)

  nodes.push(promoFieldset)

  // 常見條件。停車讀 hasParking，不讀設施字串。
  const flagFieldset = buildFieldset('常見條件')

  for (const { key, label } of FLAG_LABELS) {
    flagFieldset.append(
      buildCheckbox(label, filters[key], (next) => {
        onChange({ ...getFilters(), [key]: next })
      }),
    )
  }

  nodes.push(flagFieldset)

  // 名稱搜尋
  const nameLabel = document.createElement('label')
  nameLabel.append(document.createTextNode('旅宿名稱 '))

  const nameInput = document.createElement('input')
  nameInput.type = 'search'
  nameInput.value = filters.nameQuery
  nameInput.placeholder = '輸入名稱的一部分'
  nameInput.addEventListener('input', () => {
    onChange({ ...getFilters(), nameQuery: nameInput.value })
  })

  nameLabel.append(nameInput)
  nodes.push(nameLabel)

  // 清除全部
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.textContent = '清除全部條件'
  reset.addEventListener('click', () => {
    // 縣市頁的鎖定縣市不能被清掉，否則會出現標題與內容不符的頁面。
    const cities = options.lockedCity === null ? [] : [options.lockedCity]
    onChange({ ...EMPTY_FILTERS, cities })
  })

  nodes.push(reset)

  container.replaceChildren(...nodes)
}
