import { listFeedPlaces } from '@/store/batchOrderStore'

export function shipPlaces(kind) {
  const list = listFeedPlaces()
  if (!kind) return list
  return list.filter((place) => place.kind === kind)
}

export function defaultShipPlace(kind = 'warehouse') {
  return shipPlaces(kind)[0] || null
}

export function applyShipPlace(line, place) {
  if (!place) return { ...line, placeKind: 'warehouse', shipLocationId: '', shipWarehouse: '' }
  return {
    ...line,
    placeKind: place.kind,
    shipLocationId: place.id,
    shipWarehouse: place.name,
  }
}
