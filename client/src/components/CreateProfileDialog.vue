<script setup>
import { ref } from 'vue'
import { createProfile, syncProfileToAll } from '../api'

const props = defineProps({
  machines: { type: Array, required: true },
})
const emit = defineEmits(['close', 'created'])

const name = ref('')
const content = ref(`{
  "env": {
    "ANTHROPIC_AUTH_TOKEN": "",
    "ANTHROPIC_BASE_URL": "",
    "ANTHROPIC_MODEL": ""
  },
  "skipDangerousModePermissionPrompt": true
}`)
const targetId = ref('ub')
const syncAll = ref(true)
const creating = ref(false)
const error = ref(null)

async function handleCreate() {
  error.value = null
  if (!name.value.trim()) { error.value = '请输入配置名称'; return }
  if (!/^[a-zA-Z0-9_-]+$/.test(name.value)) { error.value = '名称只能包含字母、数字、- 或 _'; return }

  try {
    JSON.parse(content.value)
  } catch {
    error.value = 'JSON 格式不正确，请检查';
    return
  }

  creating.value = true
  try {
    // Create on selected machine
    await createProfile(targetId.value, name.value.trim(), content.value)

    if (syncAll.value) {
      const result = await syncProfileToAll(targetId.value, name.value.trim())
      const failed = result.results.filter((r) => !r.success)
      if (failed.length) {
        error.value = `已创建，但同步到部分机器失败: ${failed.map((f) => f.id).join(', ')}`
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
  <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50" @click.self="emit('close')">
    <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
      <div class="px-5 py-4 border-b">
        <h3 class="font-semibold text-gray-800">新建配置方案</h3>
        <p class="text-xs text-gray-500 mt-1">创建后可选择同步到所有机器</p>
      </div>

      <div class="flex-1 overflow-auto px-5 py-4 space-y-4">
        <!-- Name -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">配置名称</label>
          <input
            v-model="name"
            placeholder="例如: deepseek, openai, custom-1"
            class="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          />
          <p class="text-xs text-gray-400 mt-1">文件将保存为 settings.json.{{ name || '{name}' }}</p>
        </div>

        <!-- Source machine -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">写入到哪台机器</label>
          <select
            v-model="targetId"
            class="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
          >
            <option v-for="m in machines" :key="m.id" :value="m.id" :disabled="!m.online">
              {{ m.name }} {{ m.online ? '' : '(离线)' }}
            </option>
          </select>
        </div>

        <!-- Content -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">配置内容 (JSON)</label>
          <textarea
            v-model="content"
            rows="12"
            class="w-full border rounded-lg px-3 py-2 text-xs font-mono focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none resize-y"
            spellcheck="false"
          />
        </div>

        <!-- Sync all -->
        <label class="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" v-model="syncAll" class="rounded border-gray-300" />
          <span class="text-sm text-gray-700">创建后同步到所有在线机器</span>
        </label>

        <!-- Error -->
        <p v-if="error" class="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{{ error }}</p>
      </div>

      <div class="px-5 py-3 border-t flex justify-end gap-2">
        <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
          取消
        </button>
        <button
          @click="handleCreate"
          :disabled="creating"
          class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
        >
          {{ creating ? '创建中...' : (syncAll ? '创建并同步' : '创建') }}
        </button>
      </div>
    </div>
  </div>
</template>
