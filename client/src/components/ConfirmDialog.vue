<script setup>
defineProps({
  title: { type: String, default: '确认操作' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确认' },
  confirmClass: { type: String, default: 'bg-blue-600 hover:bg-blue-700' },
})

const emit = defineEmits(['confirm', 'close'])
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        <!-- Header -->
        <div class="px-6 py-4 border-b">
          <div class="flex items-center justify-between">
          <h3 class="text-lg font-semibold text-gray-800">{{ title }}</h3>
          <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

        <!-- Body -->
        <div class="px-6 py-4">
          <p class="text-sm text-gray-600">{{ message }}</p>
        </div>

        <!-- Footer -->
        <div class="px-6 py-4 border-t bg-gray-50 flex justify-end gap-2">
          <button
            @click="emit('close')"
            class="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-lg hover:bg-gray-100 transition"
          >
            取消
          </button>
          <button
            @click="emit('confirm')"
            :class="[confirmClass, 'px-4 py-2 text-white text-sm rounded-lg transition']"
          >
            {{ confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
