<script setup>
import { ref, onMounted, computed } from 'vue'
import { fetchResources, fetchMachines, syncResource, syncAllResources } from '../api'

const props = defineProps({
  machineId: { type: String, required: true },
  machineName: { type: String, required: true },
})
const emit = defineEmits(['close'])

const resources = ref({})
const machines = ref([])
const loading = ref(true)
const syncing = ref(null) // { type, name } or 'all'
const selectedTargets = ref([])
const results = ref([]) // detailed sync results

function machineName(id) {
  const m = machines.value.find((m) => m.id === id)
  return m ? m.name : id
}

const TYPE_ORDER = ['skills', 'agents', 'commands', 'rules']

onMounted(async () => {
  try {
    const [res, machs] = await Promise.all([
      fetchResources(props.machineId),
      fetchMachines(),
    ])
    resources.value = res
    machines.value = machs.filter((m) => m.id !== props.machineId && m.online)
    selectedTargets.value = machines.value.map((m) => m.id)
  } catch (err) {
    results.value = [{ type: 'error', text: `加载失败: ${err.message}` }]
  } finally {
    loading.value = false
  }
})

function toggleTarget(id) {
  const idx = selectedTargets.value.indexOf(id)
  if (idx >= 0) selectedTargets.value.splice(idx, 1)
  else selectedTargets.value.push(id)
}

async function handleSync(type, name) {
  if (selectedTargets.value.length === 0) {
    results.value = [{ type: 'error', text: '请先选择目标机器' }]
    return
  }
  syncing.value = { type, name }
  results.value = []
  try {
    const result = await syncResource(props.machineId, type, name, selectedTargets.value)
    const failed = result.results.filter((r) => !r.success)
    const success = result.results.filter((r) => r.success)
    if (failed.length) {
      results.value = [
        { type: 'success', text: `${type}/${name} → ${success.map((s) => machineName(s.id)).join(', ')} 成功` },
        ...failed.map((f) => ({ type: 'error', text: `${type}/${name} → ${machineName(f.id)}: ${f.error}` })),
      ]
    } else {
      results.value = [{ type: 'success', text: `${type}/${name} 已同步到 ${success.map((s) => machineName(s.id)).join(', ')}` }]
    }
  } catch (err) {
    results.value = [{ type: 'error', text: `${type}/${name} 同步失败: ${err.response?.data?.error || err.message}` }]
  } finally {
    syncing.value = null
  }
}

async function handleSyncAll() {
  if (selectedTargets.value.length === 0) {
    results.value = [{ type: 'error', text: '请先选择目标机器' }]
    return
  }
  syncing.value = 'all'
  results.value = []
  try {
    const result = await syncAllResources(props.machineId, selectedTargets.value)
    const allResults = result.results || []
    let successCount = 0
    let failCount = 0
    const details = []

    for (const r of allResults) {
      const failed = r.results?.filter((rr) => !rr.success) || []
      const success = r.results?.filter((rr) => rr.success) || []
      successCount += success.length
      failCount += failed.length
      if (failed.length) {
        for (const f of failed) {
          details.push({ type: 'error', text: `${r.type}/${r.name} → ${machineName(f.id)}: ${f.error}` })
        }
      }
    }

    if (failCount > 0) {
      results.value = [
        { type: 'warn', text: `完成: ${successCount} 成功, ${failCount} 失败` },
        ...details,
      ]
    } else {
      results.value = [{ type: 'success', text: `全部 ${successCount} 项已同步到 ${selectedTargets.value.length} 台机器` }]
    }
  } catch (err) {
    results.value = [{ type: 'error', text: `同步失败: ${err.response?.data?.error || err.message}` }]
  } finally {
    syncing.value = null
  }
}

const totalItems = computed(() =>
  TYPE_ORDER.reduce((sum, t) => sum + (resources.value[t]?.items?.length || 0), 0)
    + (resources.value.plugins?.items?.length || 0)
)
</script>

<template>
  <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
    <div class="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
      <!-- Header -->
      <div class="px-5 py-4 border-b flex items-center justify-between">
        <div>
          <h3 class="font-semibold text-gray-800">资源同步 — {{ machineName }}</h3>
          <p class="text-xs text-gray-500 mt-0.5">同步 Skills / Agents / Commands / Rules / Plugins 到其他机器</p>
        </div>
        <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="flex-1 flex items-center justify-center text-gray-400">加载中...</div>

      <!-- Content -->
      <div v-else class="flex-1 overflow-auto">
        <!-- Target selection -->
        <div class="px-5 py-3 border-b bg-gray-50">
          <p class="text-xs text-gray-500 mb-2">同步目标：</p>
          <div class="flex gap-3">
            <label
              v-for="m in machines"
              :key="m.id"
              class="flex items-center gap-1.5 text-sm cursor-pointer"
            >
              <input
                type="checkbox"
                :checked="selectedTargets.includes(m.id)"
                @change="toggleTarget(m.id)"
                class="rounded border-gray-300"
              />
              <span :class="selectedTargets.includes(m.id) ? 'text-gray-800' : 'text-gray-400'">
                {{ m.name }}
              </span>
            </label>
            <span v-if="machines.length === 0" class="text-xs text-gray-400">无其他在线机器</span>
          </div>
        </div>

        <!-- Results -->
        <div v-if="results.length > 0" class="mx-5 mt-3 space-y-1">
          <div
            v-for="(r, i) in results"
            :key="i"
            :class="[
              'px-3 py-1.5 rounded text-xs',
              r.type === 'error' ? 'bg-red-50 text-red-600' :
              r.type === 'warn' ? 'bg-yellow-50 text-yellow-700' :
              'bg-green-50 text-green-700',
            ]"
          >
            {{ r.text }}
          </div>
        </div>

        <!-- Sync all button -->
        <div class="px-5 py-3 border-b mt-2">
          <button
            @click="handleSyncAll"
            :disabled="!!syncing || machines.length === 0"
            class="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 disabled:opacity-40"
          >
            {{ syncing === 'all' ? '同步中...' : `全部同步 (${totalItems} 项)` }}
          </button>
        </div>

        <!-- Resource sections -->
        <div v-for="type in TYPE_ORDER" :key="type" class="border-b last:border-b-0">
          <div class="px-5 py-3">
            <h4 class="text-sm font-medium text-gray-700 mb-2">
              {{ resources[type]?.label || type }}
              <span class="text-xs text-gray-400 font-normal ml-1">({{ resources[type]?.items?.length || 0 }})</span>
            </h4>
            <div v-if="!resources[type]?.items?.length" class="text-xs text-gray-400 py-1">暂无</div>
            <div v-else class="space-y-1">
              <div
                v-for="item in resources[type].items"
                :key="item.name"
                class="flex items-center justify-between group px-3 py-1.5 rounded hover:bg-gray-50"
              >
                <span class="text-sm text-gray-600">
                  {{ item.name }}
                  <span class="text-[10px] text-gray-400 ml-1">{{ item.type === 'directory' ? '' : '(文件)' }}</span>
                </span>
                <button
                  @click="handleSync(type, item.name)"
                  :disabled="!!syncing || machines.length === 0"
                  class="text-xs text-blue-500 hover:text-blue-700 px-2 py-0.5 rounded opacity-0 group-hover:opacity-100 transition disabled:opacity-0"
                >
                  {{ syncing?.type === type && syncing?.name === item.name ? '同步中...' : '同步' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Plugins section -->
        <div class="border-b">
          <div class="px-5 py-3">
            <h4 class="text-sm font-medium text-gray-700 mb-2">
              {{ resources.plugins?.label || '插件' }}
              <span class="text-xs text-gray-400 font-normal ml-1">({{ resources.plugins?.items?.length || 0 }})</span>
            </h4>
            <div v-if="!resources.plugins?.items?.length" class="text-xs text-gray-400 py-1">暂无</div>
            <div v-else class="space-y-1">
              <div
                v-for="item in resources.plugins.items"
                :key="item.name"
                class="flex items-center justify-between group px-3 py-1.5 rounded hover:bg-gray-50"
              >
                <span class="text-sm text-gray-600">{{ item.name }}</span>
                <button
                  @click="handleSync('plugins', item.name)"
                  :disabled="!!syncing || machines.length === 0"
                  class="text-xs text-blue-500 hover:text-blue-700 px-2 py-0.5 rounded opacity-0 group-hover:opacity-100 transition disabled:opacity-0"
                >
                  {{ syncing?.type === 'plugins' && syncing?.name === item.name ? '同步中...' : '同步' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
