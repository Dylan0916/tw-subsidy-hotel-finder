import { unzipSync } from 'fflate'
import type { OpenDataHotel } from '../../lib/types'
import { normalizeOpenData } from './normalize'

export const OPEN_DATA_URL =
  'https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Hotel-json.zip'

const ENTRY_NAME = 'HotelList.json'

export async function fetchOpenData(): Promise<{ updateTime: string; hotels: OpenDataHotel[] }> {
  const response = await fetch(OPEN_DATA_URL)

  if (!response.ok) {
    throw new Error(`open data 下載失敗，HTTP ${response.status}`)
  }

  const zip = unzipSync(new Uint8Array(await response.arrayBuffer()))
  const entry = zip[ENTRY_NAME]

  if (entry === undefined) {
    throw new Error(`open data zip 缺少 ${ENTRY_NAME}`)
  }

  // 檔案帶 BOM，需先移除才能 JSON.parse
  const text = new TextDecoder('utf-8').decode(entry).replace(/^﻿/, '')

  return normalizeOpenData(JSON.parse(text))
}
