<script setup>
import { ref, onMounted } from 'vue'
import { fetchProfile, fetchActive, fetchMachines, updateProfile, updateActiveContent, deleteProfile, createProfile, syncProfileToTargets, syncActiveToTargets } from '../api'

const props = defineProps({
  machineId: { type: String, required: true },
  profileName: { type: String, required: true },
  isBare: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'saved'])

function machineName(id) {
  const m = machines.value.find((m) => m.id === id)
  return m ? m.name : id
}

const name = ref(props.profileName)
const content = ref('')
const loading = ref(true)
const saving = ref(false)
const error = ref(null)

// Sync targets
const machines = ref([])
const syncTargets = ref([])

onMounted(async () => {
  try {
    const [data, machs] = await Promise.all([
      props.isBare ? fetchActive(props.machineId) : fetchProfile(props.machineId, props.profileName),
      fetchMachines(),
    ])
    content.value = typeof data.content === 'string' ? data.content : JSON.stringify(data.content, null, 2)
    machines.value = machs.filter((m) => m.online && m.id !== props.machineId)
  } catch (err) {
    error.value = err.response?.data?.error || err.message
  } finally {
    loading.value = false
  }
})

function toggleTarget(id) {
  const idx = syncTargets.value.indexOf(id)
  if (idx >= 0) syncTargets.value.splice(idx, 1)
  else syncTargets.value.push(id)
}

async function handleSave() {
  error.value = null
  try {
    JSON.parse(content.value)
  } catch {
    error.value = 'JSON 格式不正确'
    return
  }

  if (!name.value.trim()) {
    error.value = '配置名称不能为空'
    return
  }

  saving.value = true
  try {
    if (props.isBare) {
      // Update settings.json directly
      await updateActiveContent(props.machineId, content.value)
      // Sync to selected targets (if any)
      if (syncTargets.value.length > 0) {
        const result = await syncActiveToTargets(props.machineId, syncTargets.value)
        const failed = result.results.filter((r) => !r.success)
        if (failed.length) {
          error.value = `已保存，但同步到部分机器失败: ${failed.map((f) => machineName(f.id)).join(', ')}`
          saving.value = false
          emit('saved')
          return
        }
      }
    } else {
      const newName = name.value.trim()
      const nameChanged = newName !== props.profileName

      if (nameChanged) {
        // Create new profile with new name, delete old one
        await createProfile(props.machineId, newName, content.value)
        try {
          await deleteProfile(props.machineId, props.profileName)
        } catch { /* old file might not exist */ }
      } else {
        await updateProfile(props.machineId, props.profileName, content.value)
      }

      // Sync to selected targets (if any)
      const targetName = nameChanged ? newName : props.profileName
      if (syncTargets.value.length > 0) {
        const result = await syncProfileToTargets(props.machineId, targetName, syncTargets.value)
        const failed = result.results.filter((r) => !r.success)
        if (failed.length) {
          error.value = `已保存，但同步到部分机器失败: ${failed.map((f) => machineName(f.id)).join(', ')}`
          saving.value = false
          emit('saved')
          return
        }
      }
    }

    emit('saved')
  } catch (err) {
    error.value = err.response?.data?.error || err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
  <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
    <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
      <div class="px-5 py-4 border-b">
        <div class="flex items-center justify-between">
        <h3 class="font-semibold text-gray-800">{{ isBare ? '编辑当前配置' : '编辑配置' }}</h3>
        <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
      </div>
    </div>

      <div v-if="loading" class="flex-1 flex items-center justify-center text-gray-400">加载中...</div>

      <div v-else class="flex-1 overflow-auto px-5 py-4 space-y-4">
        <!-- Name (hidden for bare settings.json) -->
        <div v-if="!isBare">
          <label class="block text-sm font-medium text-gray-700 mb-1">配置名称</label>
          <input
            v-model="name"
            class="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          />
          <p v-if="name !== profileName" class="text-xs text-amber-600 mt-1">
            重命名：{{ profileName }} &rarr; {{ name }}
          </p>
        </div>
        <div v-else class="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-700">
          正在编辑当前生效的 settings.json，保存后将直接生效。
        </div>

        <!-- Content -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">配置内容 (JSON)</label>
          <textarea
            v-model="content"
            rows="14"
            class="w-full border rounded-lg px-3 py-2 text-xs font-mono focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none resize-y"
            spellcheck="false"
          />
        </div>

        <!-- Sync targets -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-2">同步到其他机器（可选）</label>
          <div class="flex gap-3 flex-wrap">
            <label
              v-for="m in machines"
              :key="m.id"
              class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border transition"
              :class="syncTargets.includes(m.id) ? 'border-blue-300 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'"
            >
              <input
                type="checkbox"
                :checked="syncTargets.includes(m.id)"
                @change="toggleTarget(m.id)"
                class="rounded border-gray-300"
              />
              <span class="text-sm" :class="syncTargets.includes(m.id) ? 'text-blue-700' : 'text-gray-600'">
                {{ m.name }}
              </span>
            </label>
          </div>
          <p class="text-xs text-gray-400 mt-1.5">不选则仅保存到当前机器</p>
        </div>

        <p v-if="error" class="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{{ error }}</p>
      </div>

      <div class="px-5 py-3 border-t flex justify-end gap-2">
        <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
          取消
        </button>
        <button
          @click="handleSave"
          :disabled="saving || loading"
          class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
        >
          {{ saving ? '保存中...' : '保存' }}
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>
