import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export async function fetchMachines(refresh = false) {
  const { data } = await api.get('/machines', { params: refresh ? { refresh: 'true' } : {} })
  return data
}

export async function fetchConfig() {
  const { data } = await api.get('/config')
  return data
}

export async function addMachine(machine) {
  const { data } = await api.post('/machines', machine)
  return data
}

export async function removeMachine(id) {
  const { data } = await api.delete(`/machines/${id}`)
  return data
}

export async function updateMachine(id, updates) {
  const { data } = await api.put(`/machines/${id}`, updates)
  return data
}

export async function healthCheck(id) {
  const { data } = await api.get(`/machines/${id}/health`)
  return data
}

export async function fetchProfiles(machineId) {
  const { data } = await api.get(`/machines/${machineId}/profiles`)
  return data
}

export async function fetchProfile(machineId, name) {
  const { data } = await api.get(`/machines/${machineId}/profiles/${name}`)
  return data
}

export async function fetchActive(machineId) {
  const { data } = await api.get(`/machines/${machineId}/active`)
  return data
}

export async function updateActiveContent(machineId, content) {
  const { data } = await api.put(`/machines/${machineId}/active`, { content })
  return data
}

export async function syncActiveToTargets(machineId, targets) {
  const { data } = await api.post(`/machines/${machineId}/active/sync`, { targets })
  return data
}

export async function switchProfile(machineId, name) {
  const { data } = await api.post(`/machines/${machineId}/switch/${name}`)
  return data
}

export async function syncConfig(sourceId, targets) {
  const { data } = await api.post(`/machines/${sourceId}/sync`, { targets })
  return data
}

export async function createProfile(machineId, name, content) {
  const { data } = await api.post(`/machines/${machineId}/profiles`, { name, content })
  return data
}

export async function syncProfileToAll(machineId, name) {
  const { data } = await api.post(`/machines/${machineId}/profiles/${name}/sync-all`)
  return data
}

export async function updateProfile(machineId, name, content) {
  const { data } = await api.put(`/machines/${machineId}/profiles/${name}`, { content })
  return data
}

export async function syncProfileToTargets(machineId, name, targets) {
  const { data } = await api.post(`/machines/${machineId}/profiles/${name}/sync`, { targets })
  return data
}

export async function deleteProfile(machineId, name) {
  const { data } = await api.delete(`/machines/${machineId}/profiles/${name}`)
  return data
}

export async function fetchResources(machineId) {
  const { data } = await api.get(`/machines/${machineId}/resources`)
  return data
}

export async function syncResource(machineId, type, name, targets) {
  const { data } = await api.post(`/machines/${machineId}/resources/${type}/${name}/sync`, { targets })
  return data
}

export async function syncAllResources(machineId, targets) {
  const { data } = await api.post(`/machines/${machineId}/resources/sync-all`, { targets })
  return data
}
