<script setup>
import { ref, onMounted } from 'vue'
import { fetchMachines, fetchProfiles, switchProfile, syncConfig, deleteProfile } from './api'
import MachineCard from './components/MachineCard.vue'
import SyncDialog from './components/SyncDialog.vue'
import CreateProfileDialog from './components/CreateProfileDialog.vue'
import ResourceManager from './components/ResourceManager.vue'
import EditProfileDialog from './components/EditProfileDialog.vue'

const machines = ref([])
const loading = ref(true)
const sync = ref({ show: false, sourceId: null, sourceName: null })
const create = ref(false)
const resource = ref({ show: false, machineId: null, machineName: null })
const edit = ref({ show: false, machineId: null, profileName: null })

async function loadAll() {
  loading.value = true
  try {
    const list = await fetchMachines()
    for (const m of list) {
      try {
        const { profiles } = await fetchProfiles(m.id)
        m.profiles = profiles
      } catch {
        m.profiles = []
      }
    }
    machines.value = list
  } catch (err) {
    console.error('Failed to load machines', err)
  } finally {
    loading.value = false
  }
}

async function handleSwitch(machineId, profileName) {
  try {
    await switchProfile(machineId, profileName)
    await loadAll()
  } catch (err) {
    alert(`切换失败: ${err.response?.data?.error || err.message}`)
  }
}

function handleSync(machineId, machineName) {
  sync.value = { show: true, sourceId: machineId, sourceName: machineName }
}

async function handleSyncConfirm(sourceId, targets) {
  try {
    const result = await syncConfig(sourceId, targets)
    sync.value.show = false
    await loadAll()
    const failed = result.results.filter((r) => !r.success)
    if (failed.length) {
      alert(`同步部分失败:\n${failed.map((f) => `${f.id}: ${f.error}`).join('\n')}`)
    }
  } catch (err) {
    alert(`同步失败: ${err.response?.data?.error || err.message}`)
  }
}

async function handleCreated() {
  create.value = false
  await loadAll()
}

function handleResourceSync(machineId, machineName) {
  resource.value = { show: true, machineId, machineName }
}

function handleEdit(machineId, profileName) {
  edit.value = { show: true, machineId, profileName }
}

async function handleEditSaved() {
  edit.value.show = false
  await loadAll()
}

async function handleDelete(machineId, profileName) {
  if (!confirm(`确定删除配置方案 "${profileName}" 吗？此操作不可撤销。`)) return
  try {
    await deleteProfile(machineId, profileName)
    await loadAll()
  } catch (err) {
    alert(`删除失败: ${err.response?.data?.error || err.message}`)
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="max-w-6xl mx-auto px-4 py-8">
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
          @click="loadAll"
          class="px-4 py-2 bg-white border rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition"
          :disabled="loading"
        >
          {{ loading ? '加载中...' : '刷新' }}
        </button>
      </div>
    </header>

    <div v-if="loading && machines.length === 0" class="text-center py-20 text-gray-400">
      正在连接各台机器...
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <MachineCard
        v-for="m in machines"
        :key="m.id"
        :machine="m"
        @switch="handleSwitch"
        @edit="handleEdit"
        @delete="handleDelete"
        @sync="handleSync"
        @resource-sync="handleResourceSync"
      />
    </div>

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
      @close="edit.show = false"
      @saved="handleEditSaved"
    />
  </div>
</template>
