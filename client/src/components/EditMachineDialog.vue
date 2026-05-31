<script setup>
import { ref, watch } from 'vue'
import { updateMachine } from '../api'

const props = defineProps({
  machine: { type: Object, required: true },
})

const emit = defineEmits(['close', 'saved'])

const form = ref({
  host: props.machine.host || '',
  name: props.machine.name || '',
  port: props.machine.port || 22,
  user: props.machine.user || '',
  authMethod: props.machine.authMethod || 'auto',
  keyPath: props.machine.keyPath || '',
  password: '',
})

const saving = ref(false)
const error = ref('')

// Clear irrelevant auth fields when switching method
watch(() => form.value.authMethod, (val) => {
  if (val === 'auto') {
    form.value.keyPath = ''
    form.value.password = ''
  } else if (val === 'key') {
    form.value.password = ''
  } else if (val === 'password') {
    form.value.keyPath = ''
  }
})

async function handleSave() {
  if (!form.value.host.trim()) {
    error.value = '主机地址为必填项'
    return
  }

  error.value = ''
  saving.value = true

  try {
    const payload = {
      host: form.value.host.trim(),
      name: form.value.name.trim() || form.value.host.trim(),
      port: form.value.port || 22,
      user: form.value.user.trim() || undefined,
      authMethod: form.value.authMethod,
    }

    if (form.value.authMethod === 'key' && form.value.keyPath.trim()) {
      payload.keyPath = form.value.keyPath.trim()
    }
    if (form.value.authMethod === 'password' && form.value.password) {
      payload.password = form.value.password
    }

    await updateMachine(props.machine.id, payload)
    emit('saved')
  } catch (err) {
    error.value = err.response?.data?.error || err.message || '保存失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <!-- Header -->
        <div class="px-6 py-4 border-b">
          <div class="flex items-center justify-between">
          <h3 class="text-lg font-semibold text-gray-800">编辑机器</h3>
          <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
          <p class="text-xs text-gray-500 mt-1">{{ machine.host }}</p>
        </div>

        <!-- Form -->
        <form @submit.prevent="handleSave" class="px-6 py-4 space-y-4">
          <!-- Host -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              主机地址 <span class="text-red-500">*</span>
            </label>
            <input
              v-model="form.host"
              type="text"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>

          <!-- Name -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">名称</label>
            <input
              v-model="form.name"
              type="text"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
          </div>

          <!-- Port + User -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">SSH 端口</label>
              <input
                v-model.number="form.port"
                type="number"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">用户名</label>
              <input
                v-model="form.user"
                type="text"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <!-- Auth method -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">认证方式</label>
            <select
              v-model="form.authMethod"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="auto">自动检测（SSH Agent / 默认密钥）</option>
              <option value="key">SSH 密钥文件</option>
              <option value="password">密码</option>
            </select>
          </div>

          <!-- Conditional: key path -->
          <Transition
            enter-active-class="transition-all duration-150 ease-out"
            leave-active-class="transition-all duration-150 ease-in"
            enter-from-class="opacity-0 -translate-y-1"
            leave-to-class="opacity-0 -translate-y-1"
          >
            <div v-if="form.authMethod === 'key'">
              <label class="block text-sm font-medium text-gray-700 mb-1">密钥路径</label>
              <input
                v-model="form.keyPath"
                type="text"
                placeholder="~/.ssh/id_ed25519"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </Transition>

          <!-- Conditional: password -->
          <Transition
            enter-active-class="transition-all duration-150 ease-out"
            leave-active-class="transition-all duration-150 ease-in"
            enter-from-class="opacity-0 -translate-y-1"
            leave-to-class="opacity-0 -translate-y-1"
          >
            <div v-if="form.authMethod === 'password'">
              <label class="block text-sm font-medium text-gray-700 mb-1">密码</label>
              <input
                v-model="form.password"
                type="password"
                placeholder="留空则不修改"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </Transition>

          <!-- Error -->
          <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
        </form>

        <!-- Footer -->
        <div class="px-6 py-4 border-t bg-gray-50 flex justify-end gap-2">
          <button
            @click="emit('close')"
            class="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-100 transition"
          >
            取消
          </button>
          <button
            type="button"
            @click="handleSave"
            :disabled="saving || !form.host.trim()"
            class="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
          >
            {{ saving ? '保存中...' : '保存' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
