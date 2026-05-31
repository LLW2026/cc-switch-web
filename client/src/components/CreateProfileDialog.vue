<script setup>
import { ref, computed, watch } from 'vue'
import { createProfile, syncProfileToTargets } from '../api'

const props = defineProps({
  machines: { type: Array, required: true },
})
const emit = defineEmits(['close', 'created'])

function machineName(id) {
  const m = props.machines.find((m) => m.id === id)
  return m ? m.name : id
}

const name = ref('')
const content = ref(`{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "",
    "ANTHROPIC_BASE_URL": "",
    "ANTHROPIC_MODEL": ""
  },
  "skipDangerousModePermissionPrompt": true
}`)

// Pick first online machine as default target
const targetId = ref('')
watch(() => props.machines, (ms) => {
  if (!targetId.value) {
    const online = ms.find((m) => m.online)
    if (online) targetId.value = online.id
  }
}, { immediate: true })

// Sync targets: other online machines (excluding source), default all selected
const syncTargets = ref([])
const otherOnlineMachines = computed(() =>
  props.machines.filter((m) => m.online && m.id !== targetId.value)
)
// Auto-select all when source machine changes
watch(targetId, () => {
  syncTargets.value = otherOnlineMachines.value.map((m) => m.id)
}, { immediate: true })

function toggleTarget(id) {
  const idx = syncTargets.value.indexOf(id)
  if (idx >= 0) syncTargets.value.splice(idx, 1)
  else syncTargets.value.push(id)
}

function selectAll() {
  syncTargets.value = otherOnlineMachines.value.map((m) => m.id)
}

function selectNone() {
  syncTargets.value = []
}

const creating = ref(false)
const error = ref(null)

// --- Validation ---
const nameTouched = ref(false)
const contentTouched = ref(false)

const nameError = computed(() => {
  if (!nameTouched.value) return ''
  if (!name.value.trim()) return '请输入配置名称'
  if (!/^[a-zA-Z0-9_-]+$/.test(name.value)) return '名称只能包含字母、数字、- 或 _'
  return ''
})

const jsonError = computed(() => {
  if (!contentTouched.value) return ''
  try {
    JSON.parse(content.value)
    return ''
  } catch (e) {
    return `JSON 格式错误: ${e.message.split('(')[0].trim()}`
  }
})

const envError = computed(() => {
  if (!contentTouched.value) return ''
  try {
    const obj = JSON.parse(content.value)
    const env = obj.env || {}
    const empty = []
    if (!env.ANTHROPIC_AUTH_TOKEN) empty.push('ANTHROPIC_AUTH_TOKEN')
    if (!env.ANTHROPIC_BASE_URL) empty.push('ANTHROPIC_BASE_URL')
    if (!env.ANTHROPIC_MODEL) empty.push('ANTHROPIC_MODEL')
    if (empty.length > 0) return `以下字段不能为空: ${empty.join(', ')}`
    return ''
  } catch {
    return '' // JSON parse error is handled by jsonError
  }
})

const canSubmit = computed(() => {
  return name.value.trim()
    && /^[a-zA-Z0-9_-]+$/.test(name.value)
    && !jsonError.value
    && !envError.value
    && targetId.value
})

async function handleCreate() {
  nameTouched.value = true
  contentTouched.value = true
  error.value = null

  // Explicit validation (computed may be stale in same tick)
  if (!name.value.trim()) { error.value = '请输入配置名称'; return }
  if (!/^[a-zA-Z0-9_-]+$/.test(name.value)) { error.value = '名称只能包含字母、数字、- 或 _'; return }
  try { JSON.parse(content.value) } catch (e) { error.value = `JSON 格式错误: ${e.message.split('(')[0].trim()}`; return }
  if (envError.value) return // env fields empty — error already shown below textarea
  if (!targetId.value) { error.value = '请选择目标机器'; return }

  creating.value = true
  try {
    await createProfile(targetId.value, name.value.trim(), content.value)

    // Sync to selected targets
    if (syncTargets.value.length > 0) {
      const result = await syncProfileToTargets(targetId.value, name.value.trim(), syncTargets.value)
      const failed = result.results.filter((r) => !r.success)
      if (failed.length) {
        error.value = `已创建，但同步到部分机器失败: ${failed.map((f) => machineName(f.id)).join(', ')}`
        creating.value = false
        emit('created')
        return
      }
    }

    emit('created')
  } catch (err) {
    error.value = err.response?.data?.error || err.message
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <Teleport to="body">
  <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
    <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
      <div class="px-5 py-4 border-b flex items-center justify-between">
        <h3 class="font-semibold text-gray-800">新建配置方案</h3>
        <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="flex-1 overflow-auto px-5 py-4 space-y-4">
        <!-- Name -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">配置名称</label>
          <input
            v-model="name"
            @blur="nameTouched = true"
            placeholder="例如: deepseek, openai, custom-1"
            :class="[
              'w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 outline-none',
              nameError ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:ring-blue-200 focus:border-blue-400'
            ]"
          />
          <p v-if="nameError" class="text-xs text-red-500 mt-1">{{ nameError }}</p>
          <p v-else class="text-xs text-gray-400 mt-1">文件将保存为 settings.json.{{ name || '{name}' }}</p>
        </div>

        <!-- Source machine -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">写入到哪台机器</label>
          <select
            v-model="targetId"
            class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          >
            <option v-for="m in machines" :key="m.id" :value="m.id" :disabled="!m.online">
              {{ m.name }}{{ m.local ? ' (本机)' : '' }}{{ m.online ? '' : ' (离线)' }}
            </option>
          </select>
        </div>

        <!-- Content -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">配置内容 (JSON)</label>
          <textarea
            v-model="content"
            @blur="contentTouched = true"
            rows="12"
            :class="[
              'w-full border rounded-lg px-3 py-2 text-xs font-mono focus:ring-2 outline-none resize-y',
              jsonError ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:ring-blue-200 focus:border-blue-400'
            ]"
            spellcheck="false"
          />
          <p v-if="jsonError" class="text-xs text-red-500 mt-1">{{ jsonError }}</p>
          <p v-else-if="envError" class="text-xs text-red-500 mt-1">{{ envError }}</p>
        </div>

        <!-- Sync targets -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <label class="block text-sm font-medium text-gray-700">同步到其他机器（可选）</label>
            <div class="flex gap-2" v-if="otherOnlineMachines.length > 0">
              <button @click="selectAll" class="text-xs text-blue-600 hover:text-blue-700">全选</button>
              <span class="text-xs text-gray-300">|</span>
              <button @click="selectNone" class="text-xs text-gray-500 hover:text-gray-700">全不选</button>
            </div>
          </div>
          <div v-if="otherOnlineMachines.length === 0" class="text-sm text-gray-400 py-2">
            没有其他在线机器可同步
          </div>
          <div v-else class="flex gap-3 flex-wrap">
            <label
              v-for="m in otherOnlineMachines"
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
          <p class="text-xs text-gray-400 mt-1.5">不选则仅创建到当前机器</p>
        </div>

        <!-- Error -->
        <p v-if="error" class="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{{ error }}</p>
      </div>

      <div class="px-5 py-3 border-t flex justify-end gap-2">
        <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
          取消
        </button>
        <button
          @click="handleCreate"
          :disabled="creating || !canSubmit"
          class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
        >
          {{ creating ? '创建中...' : (syncTargets.length > 0 ? `创建并同步 (${syncTargets.length} 台)` : '创建') }}
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>
