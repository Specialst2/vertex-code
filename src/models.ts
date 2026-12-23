export type Model = {
  vision: boolean
  id: string
  name: string
  default: boolean
  efforts: string[]
  defaultEffort: string
}

export type Selection = { model: string | null; effort: string | null }
export type Preferences = { id?: string; efforts: Record<string, string> }
export const preferenceKey = 'model-preference'

export function parsePreferences(raw: string | null): Preferences {
  const saved = JSON.parse(raw ?? 'null')
  const id = typeof saved?.id === 'string' ? saved.id : undefined
  const efforts = Object.fromEntries(
    Object.entries(saved?.efforts ?? {}).filter(
      (pair): pair is [string, string] => typeof pair[1] === 'string',
    ),
  )
  // Retain the single choice saved by the original composer.
  if (id && typeof saved.effort === 'string') efforts[id] = saved.effort
  return { id, efforts }
}

export function readPreferences(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(preferenceKey))
  } catch {
    return { efforts: {} }
  }
}

export function supportedEffort(model: Model, preferred?: string | null) {
  if (preferred && model.efforts.includes(preferred)) return preferred
  return model.efforts.includes(model.defaultEffort) ? model.defaultEffort : model.efforts[0]
}

export function resolveModel(models: Model[], preferences: Preferences, selection?: Selection) {
  // Never carry one model's options across to a fallback.
  const scoped = models.find((m) => m.id === selection?.model)
  const remembered = models.find((m) => m.id === preferences.id)
  const model = scoped ?? remembered ?? models.find((m) => m.default) ?? models[0]
  const level = scoped ? selection?.effort : remembered && preferences.efforts[remembered.id]
  return { model, effort: model && supportedEffort(model, level) }
}

export const effortLabel = (id: string) =>
  id === 'xhigh' ? 'Extra high' : id[0].toUpperCase() + id.slice(1)
