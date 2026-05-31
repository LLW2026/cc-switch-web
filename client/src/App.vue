<script setup>
import { ref, onMounted } from 'vue'
import { fetchMachines, fetchProfiles, fetchConfig, switchProfile, syncConfig, syncProfileToTargets, syncActiveToTargets, deleteProfile, removeMachine, healthCheck } from './api'
import MachineCard from './components/MachineCard.vue'
import SyncDialog from './components/SyncDialog.vue'
import CreateProfileDialog from './components/CreateProfileDialog.vue'
import ResourceManager from './components/ResourceManager.vue'
import EditProfileDialog from './components/EditProfileDialog.vue'
import AddMachineDialog from './components/AddMachineDialog.vue'
import EditMachineDialog from './components/EditMachineDialog.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import ProfileSyncDialog from './components/ProfileSyncDialog.vue'
import Toast from './components/Toast.vue'

const machines = ref([])
const loading = ref(true)
const appConfig = ref({ docker: false, version: '' })
const sync = ref({ show: false, sourceId: null, sourceName: null })
const profileSync = ref({ show: false, machineId: null, machineName: null, profileName: null, isBare: false })
const create = ref(false)
const resource = ref({ show: false, machineId: null, machineName: null })
const edit = ref({ show: false, machineId: null, profileName: null, isBare: false })
const addMachineDialog = ref(false)
const editMachine = ref({ show: false, machine: null })
const confirm = ref({ show: false, title: '', message: '', confirmText: '', confirmClass: '', onConfirm: null })

// Toast notifications
const toasts = ref([])
let toastId = 0
function toast(message, type = 'info', duration = 3000) {
  const id = ++toastId
  toasts.value.push({ id, message, type, duration })
  return id
}
function removeToast(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

function machineName(id) {
  const m = machines.value.find((m) => m.id === id)
  return m ? m.name : id
}

async function loadAll(refresh = false) {
  loading.value = true
  try {
    const list = await fetchMachines(refresh)
    // Load all profiles in parallel
    const profileResults = await Promise.allSettled(
      list.map(async (m) => {
        const { profiles } = await fetchProfiles(m.id)
        return { id: m.id, profiles }
      })
    )
    const profileMap = {}
    for (const r of profileResults) {
      if (r.status === 'fulfilled') profileMap[r.value.id] = r.value.profiles
    }
    for (const m of list) {
      m.profiles = profileMap[m.id] || []
    }
    machines.value = list
  } catch (err) {
    console.error('Failed to load machines:', err.message)
  } finally {
    loading.value = false
  }
}

async function handleSwitch(machineId, profileName) {
  try {
    await switchProfile(machineId, profileName)
    toast(`已切换到 ${profileName}`, 'success')
    await loadAll()
  } catch (err) {
    toast(`切换失败: ${err.response?.data?.error || err.message}`, 'error')
  }
}

function handleSync(machineId, machineName) {
  sync.value = { show: true, sourceId: machineId, sourceName: machineName }
}

async function handleSyncConfirm(sourceId, targets) {
  sync.value.show = false
  toast('正在同步配置...', 'info', 0)
  try {
    const result = await syncConfig(sourceId, targets)
    await loadAll()
    const failed = result.results.filter((r) => !r.success)
    const success = result.results.filter((r) => r.success)
    removeToast(toastId)
    if (failed.length) {
      const detail = failed.map((f) => `${machineName(f.id)}: ${f.error}`).join('\n')
      toast(`同步完成: ${success.length} 成功, ${failed.length} 失败\n${detail}`, 'warning', 6000)
    } else {
      toast(`同步成功: ${success.map((s) => machineName(s.id)).join(', ')}`, 'success')
    }
  } catch (err) {
    removeToast(toastId)
    toast(`同步失败: ${err.response?.data?.error || err.message}`, 'error')
  }
}

async function handleCreated() {
  create.value = false
  toast('配置已创建', 'success')
  await loadAll()
}

function handleResourceSync(machineId, machineName) {
  resource.value = { show: true, machineId, machineName }
}

function handleEdit(machineId, profileName, isBare) {
  edit.value = { show: true, machineId, profileName, isBare: !!isBare }
}

async function handleEditSaved() {
  edit.value.show = false
  toast('配置已保存', 'success')
  await loadAll()
}

// Single profile sync
function handleProfileSync(machineId, profileName, isBare) {
  const otherOnline = machines.value.filter((m) => m.online && m.id !== machineId)
  profileSync.value = {
    show: true,
    machineId,
    profileName,
    isBare: !!isBare,
    selectedTargets: otherOnline.map((m) => m.id),
  }
}

async function handleProfileSyncConfirm(targets) {
  const { machineId, profileName, isBare } = profileSync.value
  profileSync.value.show = false
  const label = isBare ? '当前配置' : profileName
  toast(`正在同步 ${label}...`, 'info', 0)
  try {
    const result = isBare
      ? await syncActiveToTargets(machineId, targets)
      : await syncProfileToTargets(machineId, profileName, targets)
    const failed = result.results.filter((r) => !r.success)
    const success = result.results.filter((r) => r.success)
    removeToast(toastId)
    if (failed.length) {
      const detail = failed.map((f) => `${machineName(f.id)}: ${f.error}`).join('\n')
      toast(`${label} 同步: ${success.length} 成功, ${failed.length} 失败\n${detail}`, 'warning', 6000)
    } else {
      toast(`${label} 已同步到 ${success.map((s) => machineName(s.id)).join(', ')}`, 'success')
    }
    await loadAll()
  } catch (err) {
    removeToast(toastId)
    toast(`同步失败: ${err.response?.data?.error || err.message}`, 'error')
  }
}

function handleDelete(machineId, profileName) {
  confirm.value = {
    show: true,
    title: '删除配置方案',
    message: `确定删除配置方案 "${profileName}" 吗？此操作不可撤销。`,
    confirmText: '删除',
    confirmClass: 'bg-red-600 hover:bg-red-700',
    onConfirm: async () => {
      confirm.value.show = false
      try {
        await deleteProfile(machineId, profileName)
        toast(`已删除 ${profileName}`, 'success')
        await loadAll()
      } catch (err) {
        toast(`删除失败: ${err.response?.data?.error || err.message}`, 'error')
      }
    },
  }
}

function handleAddMachine() {
  addMachineDialog.value = true
}

function handleEditMachine(machine) {
  editMachine.value = { show: true, machine }
}

async function handleEditMachineSaved() {
  editMachine.value.show = false
  toast('机器配置已更新', 'success')
  await loadAll()
}

async function handleMachineAdded(machine) {
  addMachineDialog.value = false
  toast(`已添加 ${machine.name}`, 'success')
  machine.online = null
  machine.profiles = []
  machines.value.push(machine)

  try {
    const result = await healthCheck(machine.id)
    const idx = machines.value.findIndex((m) => m.id === machine.id)
    if (idx !== -1) {
      machines.value[idx].online = result.online
      if (!result.online) toast(`${machine.name} 连接失败`, 'warning')
    }
  } catch {
    const idx = machines.value.findIndex((m) => m.id === machine.id)
    if (idx !== -1) machines.value[idx].online = false
  }

  try {
    const { profiles } = await fetchProfiles(machine.id)
    const idx = machines.value.findIndex((m) => m.id === machine.id)
    if (idx !== -1) machines.value[idx].profiles = profiles
  } catch {}
}

function handleRemoveMachine(machineId, machineName) {
  confirm.value = {
    show: true,
    title: '移除机器',
    message: `确定移除机器 "${machineName}" 吗？此操作不会删除远程机器上的任何文件。`,
    confirmText: '移除',
    confirmClass: 'bg-red-600 hover:bg-red-700',
    onConfirm: async () => {
      confirm.value.show = false
      try {
        await removeMachine(machineId)
        machines.value = machines.value.filter((m) => m.id !== machineId)
        toast(`已移除 ${machineName}`, 'success')
      } catch (err) {
        toast(`移除失败: ${err.response?.data?.error || err.message}`, 'error')
      }
    },
  }
}

onMounted(async () => {
  try {
    appConfig.value = await fetchConfig()
  } catch {}
  await loadAll()
})
</script>

<template>
  <div class="max-w-6xl mx-auto px-4 py-8">
    <!-- Header -->
    <header class="mb-8 flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-800">CC-Switch Web</h1>
        <p class="text-sm text-gray-500">Claude Code 配置管理 — 一键切换 / 跨机器同步</p>
      </div>
      <div class="flex gap-2">
        <button
          @click="create = true"
          class="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition"
        >
          + 新建配置
        </button>
        <button
          @click="handleAddMachine"
          class="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition"
        >
          + 添加远程
        </button>
        <button
          @click="loadAll(true)"
          class="px-4 py-2 bg-white border rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition"
          :disabled="loading"
        >
          {{ loading ? '加载中...' : '刷新' }}
        </button>
      </div>
    </header>

    <!-- Loading -->
    <div v-if="loading && machines.length === 0" class="text-center py-20 text-gray-400">
      正在连接各台机器...
    </div>

    <!-- All machines grid -->
    <div
      v-if="machines.length > 0"
      class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
    >
      <MachineCard
        v-for="m in machines"
        :key="m.id"
        :machine="m"
        :all-machines="machines"
        @switch="handleSwitch"
        @edit="handleEdit"
        @delete="handleDelete"
        @sync="handleSync"
        @profile-sync="handleProfileSync"
        @resource-sync="handleResourceSync"
        @remove="handleRemoveMachine"
        @edit-machine="handleEditMachine"
      />
    </div>

    <!-- Empty state -->
    <div
      v-if="!loading && machines.length === 0"
      class="border-2 border-dashed border-gray-200 rounded-xl py-12 text-center"
    >
      <p class="text-gray-400 mb-2">还没有机器</p>
      <button
        @click="handleAddMachine"
        class="text-blue-600 hover:text-blue-700 text-sm font-medium"
      >
        添加一台远程机器
      </button>
    </div>

    <!-- Dialogs -->
    <SyncDialog
      v-if="sync.show"
      :source-id="sync.sourceId"
      :source-name="sync.sourceName"
      :machines="machines"
      @close="sync.show = false"
      @confirm="handleSyncConfirm"
    />

    <CreateProfileDialog
      v-if="create"
      :machines="machines"
      @close="create = false"
      @created="handleCreated"
    />

    <ResourceManager
      v-if="resource.show"
      :machine-id="resource.machineId"
      :machine-name="resource.machineName"
      @close="resource.show = false"
    />

    <EditProfileDialog
      v-if="edit.show"
      :machine-id="edit.machineId"
      :profile-name="edit.profileName"
      :is-bare="edit.isBare"
      @close="edit.show = false"
      @saved="handleEditSaved"
    />

    <AddMachineDialog
      v-if="addMachineDialog"
      @close="addMachineDialog = false"
      @added="handleMachineAdded"
    />

    <EditMachineDialog
      v-if="editMachine.show"
      :machine="editMachine.machine"
      @close="editMachine.show = false"
      @saved="handleEditMachineSaved"
    />

    <ConfirmDialog
      v-if="confirm.show"
      :title="confirm.title"
      :message="confirm.message"
      :confirm-text="confirm.confirmText"
      :confirm-class="confirm.confirmClass"
      @close="confirm.show = false"
      @confirm="confirm.onConfirm"
    />

    <ProfileSyncDialog
      v-if="profileSync.show"
      :machines="machines"
      :machine-id="profileSync.machineId"
      :profile-name="profileSync.profileName"
      @close="profileSync.show = false"
      @confirm="handleProfileSyncConfirm"
    />

    <!-- Toast notifications -->
    <div class="fixed top-4 right-4 z-[100] space-y-2">
      <Toast
        v-for="t in toasts"
        :key="t.id"
        :message="t.message"
        :type="t.type"
        :duration="t.duration"
        @close="removeToast(t.id)"
      />
    </div>
  </div>
</template>
