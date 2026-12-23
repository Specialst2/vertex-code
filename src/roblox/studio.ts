import { invoke } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'

export type Place = {
  capture?: boolean
  id: string
  name: string
  mode: string | null
  placeId?: string
  gameId?: string
  persisted?: boolean
}
export type Instance = { name: string; className: string; path: string; children: number }
export type Inspection = {
  name: string
  className: string
  properties: Record<string, unknown>
  attributes?: Record<string, unknown>
}
type Inventory = { places: Place[]; tools: string[] }
type Operation = 'children' | 'scripts' | 'output' | 'inspect' | 'source'
export const samePlace = (a: Place, b: Place) =>
  a.id === b.id && a.name === b.name && a.placeId === b.placeId && a.gameId === b.gameId
export const playStudio = (target: Place, start: boolean) =>
  invoke<void>('studio_play', { target, start })
export const discover = (refresh = false) => invoke<Inventory>('studio_discover', { refresh })
export const closeStudio = () => invoke<void>('studio_close')
export function query<T>(studioId: string, action: Operation, path = '', from = 1) {
  return invoke<T>('studio_query', { studioId, action, path, from })
}

// A late result must never move data from one selection into another.
export function useQuery<T>(id: string, action: Operation, path = '', from = 1) {
  const key = JSON.stringify([id, action, path, from])
  const [result, set] = useState<{ key: string; data?: T; error?: string }>({ key: '' })
  useEffect(() => {
    let live = true
    query<T>(id, action, path, from)
      .then((data) => {
        if (live) set({ key, data })
      })
      .catch((e) => {
        if (live) set({ key, error: String(e) })
      })
    return () => {
      live = false
    }
  }, [id, action, path, from, key])
  return result.key === key ? result : { key }
}
