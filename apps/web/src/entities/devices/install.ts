import type { DeviceInstallStatus } from '@nocturne/schema'
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase'

export type { DeviceInstallStatus } from '@nocturne/schema'

export interface DeviceInstallation {
  id: string
  projectId: string
  deviceTag: string
  deviceId: string | null
  status: DeviceInstallStatus
  note: string | null
  photoPath: string | null
  checkedBy: string | null
  checkedAt: string
  updatedAt: string
}

export const INSTALL_STATUS_LABEL: Readonly<Record<DeviceInstallStatus, string>> = {
  pending: 'Ожидает',
  installed: 'Смонтирован',
  verified: 'Проверен',
  issue: 'Замечание',
}

export const INSTALL_STATUS_TONE: Readonly<Record<DeviceInstallStatus, 'default' | 'ok' | 'warn' | 'err'>> = {
  pending: 'default',
  installed: 'ok',
  verified: 'ok',
  issue: 'warn',
}

type InstallRow = {
  id: string
  project_id: string
  device_tag: string
  device_id: string | null
  status: DeviceInstallStatus
  note: string | null
  photo_path: string | null
  checked_by: string | null
  checked_at: string
  updated_at: string
}

function toInstallation(row: InstallRow): DeviceInstallation {
  return {
    id: row.id,
    projectId: row.project_id,
    deviceTag: row.device_tag,
    deviceId: row.device_id,
    status: row.status,
    note: row.note,
    photoPath: row.photo_path,
    checkedBy: row.checked_by,
    checkedAt: row.checked_at,
    updatedAt: row.updated_at,
  }
}

/** Состояния монтажа по проекту (монтажный обход) */
export async function fetchDeviceInstallations(projectId: string): Promise<DeviceInstallation[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase.rpc('device_installations_list', { p_project: projectId })
  if (error) throw error
  return (data ?? []).map((row) => toInstallation(row as InstallRow))
}

/** Фиксирует статус монтажа аппарата; пишет событие в журнал работ */
export async function logDeviceInstallation(input: {
  projectId: string
  deviceTag: string
  status: DeviceInstallStatus
  note?: string | null
  photoPath?: string | null
  deviceId?: string | null
}): Promise<DeviceInstallation | null> {
  if (!isSupabaseConfigured) return null
  const { data, error } = await supabase.rpc('log_device_installation', {
    p_project: input.projectId,
    p_device_tag: input.deviceTag,
    p_status: input.status,
    p_note: input.note ?? null,
    p_photo_path: input.photoPath ?? null,
    p_device_id: input.deviceId ?? null,
  })
  if (error) throw error
  return data === null ? null : toInstallation(data as InstallRow)
}

/** Снимает отметку монтажа аппарата */
export async function resetDeviceInstallation(projectId: string, deviceTag: string): Promise<void> {
  if (!isSupabaseConfigured) return
  const { error } = await supabase.rpc('reset_device_installation', { p_project: projectId, p_device_tag: deviceTag })
  if (error) throw error
}
