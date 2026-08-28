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

/**
 * 設施篩選預設顯示幾項。9 項全部攤開會讓 280px 寬的側欄過長，
 * 其餘收在 <details> 裡。這是只針對設施的處理，不是把 17 項篩選全收起來。
 */
const VISIBLE_FACILITY_COUNT = 5

function buildFieldset(legend: string): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset')
  fieldset.className = 'filter-group'

  const caption = document.createElement('legend')
  caption.className = 'filter-legend'
  caption.textContent = legend
  fieldset.append(caption)

  return fieldset
}

/**
 * 一個打勾框。
 *
 * count 給了就在右側靠右顯示家數，沒給就只有標籤。家數原本是串進 label
 * 文字裡（例如「臺北市（1,234 家）」），拆成獨立元素才能靠右對齊，側欄
 * 才掃得快。無障礙名稱仍然包含家數，因為 <label> 的可及名稱是它所有
 * 後代文字的串接。
 *
 * 呼叫點共 6 處，全部在本檔案內：縣市、鄉鎮市區、業別、設施、加碼優惠
 * 標籤、常見條件。改簽章時必須逐一確認，不得遺漏。
 */
function buildCheckbox(
  label: string,
  checked: boolean,
  onToggle: (next: boolean) => void,
  count?: number,
): HTMLElement {
  const wrapper = document.createElement('label')
  wrapper.className = 'check'

  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = checked
  input.addEventListener('change', () => {
    onToggle(input.checked)
  })

  const text = document.createElement('span')
  text.className = 'check-label'
  text.textContent = label

  wrapper.append(input, text)

  if (count !== undefined) {
    const countText = document.createElement('span')
    countText.className = 'check-count'
    countText.textContent = count.toLocaleString('zh-TW')

    // 視覺上只顯示數字（維持側欄靠右對齊的排版），但可及名稱要有「家」
    // 這個單位，不然螢幕閱讀器唸出來像是「新北市 140」，聽起來沒頭沒尾。
    const unit = document.createElement('span')
    unit.className = 'visually-hidden'
    unit.textContent = ' 家'
    countText.append(unit)

    wrapper.append(countText)
  }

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
          city,
          filters.cities.includes(city),
          (next) => {
            const current = getFilters()
            const cities = toggleInList(current.cities, city, next)
            // 縣市變了就把鄉鎮清空：留著別的縣市的鄉鎮會篩到 0 家，
            // 而使用者看不出原因。
            onChange({ ...current, cities, towns: [] })
          },
          count,
        ),
      )
    }

    nodes.push(cityFieldset)
  } else {
    const locked = document.createElement('p')
    locked.className = 'card-meta'
    locked.textContent = `目前只看 ${options.lockedCity}。`
    nodes.push(locked)

    const allLink = document.createElement('a')
    allLink.className = 'nav-link'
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
          town,
          filters.towns.includes(key),
          (next) => {
            const current = getFilters()
            onChange({ ...current, towns: toggleInList(current.towns, key, next) })
          },
          count,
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
  priceMin.className = 'field-input'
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
  priceMax.className = 'field-input'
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

  const priceRow = document.createElement('div')
  priceRow.className = 'field-row'
  priceRow.append(priceMin, priceMax)
  priceFieldset.append(priceRow)
  nodes.push(priceFieldset)

  // 設施。名稱一律來自常數，不手寫字串。
  const facilityFieldset = buildFieldset('設施（全部具備）')

  function buildFacilityCheckbox(facility: FilterableFacility): HTMLElement {
    return buildCheckbox(facility, filters.facilities.includes(facility), (next) => {
      const current = getFilters()
      const facilities = toggleInList<FilterableFacility>(current.facilities, facility, next)
      onChange({ ...current, facilities })
    })
  }

  for (const facility of FILTERABLE_FACILITIES.slice(0, VISIBLE_FACILITY_COUNT)) {
    facilityFieldset.append(buildFacilityCheckbox(facility))
  }

  const hiddenFacilities = FILTERABLE_FACILITIES.slice(VISIBLE_FACILITY_COUNT)

  if (hiddenFacilities.length > 0) {
    // 用原生 <details> 而不是自己寫 JS 開合：原生元素本來就有鍵盤操作與
    // 無障礙語意，自己寫要補一堆東西才等價。
    const more = document.createElement('details')

    // 已經勾了藏起來的設施時預設展開，否則使用者看不到自己勾了什麼。
    more.open = hiddenFacilities.some((facility) => filters.facilities.includes(facility))

    const summary = document.createElement('summary')
    summary.className = 'nav-link'
    summary.textContent = `顯示其他 ${hiddenFacilities.length.toLocaleString('zh-TW')} 項`
    more.append(summary)

    for (const facility of hiddenFacilities) {
      more.append(buildFacilityCheckbox(facility))
    }

    facilityFieldset.append(more)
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
  promoNote.className = 'card-meta'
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
  nameLabel.className = 'field'

  const nameLabelText = document.createElement('span')
  nameLabelText.textContent = '旅宿名稱'
  nameLabel.append(nameLabelText)

  const nameInput = document.createElement('input')
  nameInput.className = 'field-input'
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
  reset.className = 'btn btn-ghost'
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
