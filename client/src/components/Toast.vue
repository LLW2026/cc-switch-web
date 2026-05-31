<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  message: { type: String, required: true },
  type: { type: String, default: 'info' }, // info, success, error, warning
  duration: { type: Number, default: 3000 },
  onClose: { type: Function, default: null },
})

const visible = ref(true)
let timer = null

onMounted(() => {
  if (props.duration > 0) {
    timer = setTimeout(() => {
      visible.value = false
      props.onClose?.()
    }, props.duration)
  }
})

onUnmounted(() => {
  if (timer) clearTimeout(timer)
})

function close() {
  visible.value = false
  props.onClose?.()
}
</script>

<template>
  <Transition
    enter-active-class="transition-all duration-300 ease-out"
    leave-active-class="transition-all duration-200 ease-in"
    enter-from-class="opacity-0 translate-y-2"
    leave-to-class="opacity-0 translate-y-2"
  >
    <div
      v-if="visible"
      :class="[
        'flex items-start gap-3 px-4 py-3 rounded-lg shadow-lg border text-sm max-w-sm',
        type === 'success' ? 'bg-green-50 border-green-200 text-green-800' :
        type === 'error' ? 'bg-red-50 border-red-200 text-red-800' :
        type === 'warning' ? 'bg-yellow-50 border-yellow-200 text-yellow-800' :
        'bg-blue-50 border-blue-200 text-blue-800',
      ]"
    >
      <span class="flex-shrink-0 mt-0.5">
        {{ type === 'success' ? '✓' : type === 'error' ? '✕' : type === 'warning' ? '⚠' : 'ℹ' }}
      </span>
      <span class="flex-1 whitespace-pre-wrap">{{ message }}</span>
      <button @click="close" class="flex-shrink-0 opacity-60 hover:opacity-100">&times;</button>
    </div>
  </Transition>
</template>
