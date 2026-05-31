<script setup>
import { ref, watch } from 'vue'
import { addMachine, healthCheck } from '../api'

const emit = defineEmits(['close', 'added'])

const form = ref({
  host: '',
  name: '',
  port: 22,
  user: '',
  authMethod: 'auto',
  keyPath: '',
  password: '',
})

const submitting = ref(false)
const error = ref('')
const nameManuallyEdited = ref(false)

// Test connectivity
const testBeforeAdd = ref(true)
const testStatus = ref('idle') // idle, testing, success, failed
const testError = ref('')

// Auto-fill name from host
watch(() => form.value.host, (val) => {
  if (!nameManuallyEdited.value) {
    form.value.name = val
  }
  // Reset test status when host changes
  testStatus.value = 'idle'
  testError.value = ''
})

// Clear irrelevant auth fields when switching method
watch(() => form.value.authMethod, (val) => {
  if (val === 'auto') { form.value.keyPath = ''; form.value.password = '' }
  else if (val === 'key') { form.value.password = '' }
  else if (val === 'password') { form.value.keyPath = '' }
  testStatus.value = 'idle'
  testError.value = ''
})

async function handleTest() {
  if (!form.value.host.trim()) return
  testStatus.value = 'testing'
  testError.value = ''

  try {
    const payload = buildPayload()
    // Add temporarily, test, then keep or remove
    const machine = await addMachine(payload)
    const result = await healthCheck(machine.id)
    if (result.online) {
      testStatus.value = 'success'
      // Keep the machine, emit added
      emit('added', machine)
    } else {
      testStatus.value = 'failed'
      testError.value = '连接失败，请检查主机地址、端口和认证方式'
      // Remove the failed machine
      const { removeMachine } = await import('../api')
      await removeMachine(machine.id)
    }
  } catch (err) {
    testStatus.value = 'failed'
    testError.value = err.response?.data?.error || err.message || '测试失败'
  }
}

function buildPayload() {
  const payload = {
    host: form.value.host.trim(),
    name: form.value.name.trim() || form.value.host.trim(),
    port: form.value.port || 22,
    user: form.value.user.trim() || undefined,
    authMethod: form.value.authMethod,
  }
  if (form.value.authMethod === 'key' && form.value.keyPath.trim()) payload.keyPath = form.value.keyPath.trim()
  if (form.value.authMethod === 'password' && form.value.password) payload.password = form.value.password
  return payload
}

async function handleSubmit() {
  if (!form.value.host.trim()) { error.value = '主机地址为必填项'; return }
  error.value = ''
  submitting.value = true

  try {
    const machine = await addMachine(buildPayload())
    emit('added', machine)
  } catch (err) {
    error.value = err.response?.data?.error || err.message || '添加失败'
  } finally {
    submitting.value = false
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
            <h3 class="text-lg font-semibold text-gray-800">添加远程机器</h3>
            <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        <!-- Form -->
        <form @submit.prevent="handleSubmit" class="px-6 py-4 space-y-4">
          <!-- Host -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              主机地址 <span class="text-red-500">*</span>
            </label>
            <input v-model="form.host" type="text" placeholder="192.168.1.100 或 server.example.com"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
          </div>

          <!-- Name -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">名称</label>
            <input v-model="form.name" @input="nameManuallyEdited = true" type="text" placeholder="默认使用主机地址"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
          </div>

          <!-- Port + User -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">SSH 端口</label>
              <input v-model.number="form.port" type="number" placeholder="22"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">用户名</label>
              <input v-model="form.user" type="text" placeholder="默认当前用户"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
            </div>
          </div>

          <!-- Auth method -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">认证方式</label>
            <select v-model="form.authMethod"
              class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none">
              <option value="auto">自动检测（SSH Agent / 默认密钥）</option>
              <option value="key">SSH 密钥文件</option>
              <option value="password">密码</option>
            </select>
          </div>

          <!-- Key path -->
          <Transition enter-active-class="transition-all duration-150 ease-out" leave-active-class="transition-all duration-150 ease-in"
            enter-from-class="opacity-0 -translate-y-1" leave-to-class="opacity-0 -translate-y-1">
            <div v-if="form.authMethod === 'key'">
              <label class="block text-sm font-medium text-gray-700 mb-1">密钥路径</label>
              <input v-model="form.keyPath" type="text" placeholder="~/.ssh/id_ed25519"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
            </div>
          </Transition>

          <!-- Password -->
          <Transition enter-active-class="transition-all duration-150 ease-out" leave-active-class="transition-all duration-150 ease-in"
            enter-from-class="opacity-0 -translate-y-1" leave-to-class="opacity-0 -translate-y-1">
            <div v-if="form.authMethod === 'password'">
              <label class="block text-sm font-medium text-gray-700 mb-1">密码</label>
              <input v-model="form.password" type="password" placeholder="SSH 密码"
                class="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
            </div>
          </Transition>

          <!-- Test connectivity checkbox -->
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" v-model="testBeforeAdd" class="rounded border-gray-300" />
            <span class="text-sm text-gray-700">添加前测试连通性</span>
          </label>

          <!-- Test result -->
          <div v-if="testStatus === 'testing'" class="flex items-center gap-2 text-sm text-blue-600">
            <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
            正在测试连接...
          </div>
          <div v-else-if="testStatus === 'failed'" class="bg-red-50 rounded-lg px-3 py-2">
            <p class="text-sm text-red-600">连接失败: {{ testError }}</p>
            <button type="button" @click="handleTest" class="text-xs text-red-500 hover:text-red-700 mt-1 underline">重新测试</button>
          </div>

          <!-- Error -->
          <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
        </form>

        <!-- Footer -->
        <div class="px-6 py-4 border-t bg-gray-50 flex justify-end gap-2">
          <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-100 transition">
            取消
          </button>
          <button
            type="button"
            @click="testBeforeAdd ? handleTest() : handleSubmit()"
            :disabled="submitting || !form.host.trim() || testStatus === 'testing'"
            class="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
          >
            {{ testStatus === 'testing' ? '测试中...' : (testBeforeAdd ? '测试并添加' : '添加') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
