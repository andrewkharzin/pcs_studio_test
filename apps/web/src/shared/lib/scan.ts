import { findDeviceByCode, type ProjectDevice, type ProjectModel } from '@nocturne/core'

/** Из QR-ссылки достаём код аппарата: …/device/NCT-… → NCT-… */
export function normalizeScanCode(raw: string): string {
  const trimmed = raw.trim()
  const marker = '/device/'
  const index = trimmed.indexOf(marker)
  if (index >= 0) {
    const tail = trimmed.slice(index + marker.length).split(/[?#]/)[0] ?? ''
    return decodeURIComponent(tail)
  }
  return trimmed
}

/**
 * Универсальный резолвер скана: полный код NCT-…, короткий «key-TAG» или голый тег.
 * Работает и для ссылок из QR обычной камеры.
 */
export function resolveDeviceFromScan(model: ProjectModel, raw: string): ProjectDevice | null {
  const code = normalizeScanCode(raw)
  const byFull = findDeviceByCode(model, code)
  if (byFull !== null) return byFull

  const upper = code.toUpperCase()
  const robust = upper.replace(/[^A-Z0-9]/g, '')
  return (
    model.devices.find((device) => device.tag.toUpperCase() === upper) ??
    model.devices.find((device) => device.tag.toUpperCase().replace(/[^A-Z0-9]/g, '') === robust) ??
    null
  )
}
