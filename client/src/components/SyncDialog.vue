<script setup>
import { ref } from 'vue'

const props = defineProps({
  sourceId: { type: String, required: true },
  sourceName: { type: String, required: true },
  machines: { type: Array, required: true },
})
const emit = defineEmits(['close', 'confirm'])

const selected = ref([])

function toggle(id) {
  const idx = selected.value.indexOf(id)
  if (idx >= 0) selected.value.splice(idx, 1)
  else selected.value.push(id)
}

const targets = () => props.machines.filter((m) => m.id !== props.sourceId && m.online)
</script>

<template>
  <Teleport to="body">
  <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
    <div class="bg-white rounded-xl shadow-2xl w-full max-w-md">
      <div class="px-5 py-4 border-b flex items-center justify-between">
        <div>
          <h3 class="font-semibold text-gray-800">同步配置</h3>
          <p class="text-xs text-gray-500 mt-1">
            将 <strong>{{ sourceName }}</strong> 的当前配置推送到：
          </p>
        </div>
        <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="px-5 py-4 space-y-2">
        <label
          v-for="m in targets()"
          :key="m.id"
          class="flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:bg-gray-50 transition"
          :class="selected.includes(m.id) ? 'border-blue-300 bg-blue-50' : ''"
        >
          <input
            type="checkbox"
            :checked="selected.includes(m.id)"
            @change="toggle(m.id)"
            class="rounded border-gray-300"
          />
          <div>
            <span class="text-sm font-medium text-gray-700">{{ m.name }}</span>
            <span class="text-xs text-gray-400 ml-2">{{ m.host }}</span>
          </div>
        </label>
        <p v-if="targets().length === 0" class="text-sm text-gray-400 py-4 text-center">
          没有其他在线的机器
        </p>
      </div>
      <div class="px-5 py-3 border-t flex justify-end gap-2">
        <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
          取消
        </button>
        <button
          @click="emit('confirm', sourceId, selected)"
          :disabled="selected.length === 0"
          class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          同步 ({{ selected.length }})
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>
