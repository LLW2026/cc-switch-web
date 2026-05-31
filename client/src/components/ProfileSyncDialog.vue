<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  machines: { type: Array, required: true },
  machineId: { type: String, required: true },
  profileName: { type: String, required: true },
})

const emit = defineEmits(['close', 'confirm'])

const otherOnlineMachines = computed(() =>
  props.machines.filter((m) => m.online && m.id !== props.machineId)
)

const selectedTargets = ref(otherOnlineMachines.value.map((m) => m.id))

function toggleTarget(id) {
  const idx = selectedTargets.value.indexOf(id)
  if (idx >= 0) selectedTargets.value.splice(idx, 1)
  else selectedTargets.value.push(id)
}

function selectAll() {
  selectedTargets.value = otherOnlineMachines.value.map((m) => m.id)
}

function selectNone() {
  selectedTargets.value = []
}
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div class="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div class="px-5 py-4 border-b">
          <div class="flex items-center justify-between">
        <h3 class="font-semibold text-gray-800">同步配置到其他机器</h3>
        <button @click="emit('close')" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
      </div>
          <p class="text-xs text-gray-500 mt-1">{{ profileName }}</p>
        </div>
        <div class="px-5 py-4">
          <div class="flex items-center justify-between mb-3">
            <p class="text-sm text-gray-600">选择目标机器：</p>
            <div class="flex gap-2" v-if="otherOnlineMachines.length > 0">
              <button @click="selectAll" class="text-xs text-blue-600 hover:text-blue-700">全选</button>
              <span class="text-xs text-gray-300">|</span>
              <button @click="selectNone" class="text-xs text-gray-500 hover:text-gray-700">全不选</button>
            </div>
          </div>
          <div v-if="otherOnlineMachines.length === 0" class="text-sm text-gray-400 py-2">没有其他在线机器</div>
          <div v-else class="space-y-2">
            <label
              v-for="m in otherOnlineMachines"
              :key="m.id"
              class="flex items-center gap-2 cursor-pointer px-3 py-2 rounded-lg border transition"
              :class="selectedTargets.includes(m.id) ? 'border-blue-300 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'"
            >
              <input
                type="checkbox"
                :checked="selectedTargets.includes(m.id)"
                @change="toggleTarget(m.id)"
                class="rounded border-gray-300"
              />
              <span class="text-sm" :class="selectedTargets.includes(m.id) ? 'text-blue-700' : 'text-gray-600'">
                {{ m.name }}
              </span>
            </label>
          </div>
        </div>
        <div class="px-5 py-3 border-t bg-gray-50 flex justify-end gap-2">
          <button @click="emit('close')" class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
          <button
            @click="emit('confirm', selectedTargets)"
            :disabled="selectedTargets.length === 0"
            class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
          >
            同步 ({{ selectedTargets.length }} 台)
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
