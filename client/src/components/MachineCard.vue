<script setup>
const props = defineProps({
  machine: { type: Object, required: true },
})

const emit = defineEmits(['switch', 'edit', 'delete', 'sync', 'resource-sync'])

function profileLabel(name) {
  const labels = {
    ali: '阿里云 / GLM-5',
    GAC: 'GAC Code',
    GLM: 'GLM (小米)',
    PP_HK: 'PP HK',
    PP_SON: 'PP Sonnet',
    backup: 'Backup',
  }
  return labels[name] || name
}
</script>

<template>
  <div class="bg-white rounded-xl shadow-sm border overflow-hidden">
    <!-- Header -->
    <div class="px-5 py-4 border-b flex items-center justify-between">
      <div>
        <h2 class="font-semibold text-gray-800">{{ machine.name }}</h2>
        <p class="text-xs text-gray-400 mt-0.5">{{ machine.host }}</p>
      </div>
      <span
        :class="[
          'inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full',
          machine.online
            ? 'bg-green-50 text-green-700'
            : 'bg-red-50 text-red-600',
        ]"
      >
        <span
          :class="[
            'w-1.5 h-1.5 rounded-full',
            machine.online ? 'bg-green-500' : 'bg-red-400',
          ]"
        />
        {{ machine.online ? '在线' : '离线' }}
      </span>
    </div>

    <!-- Profiles -->
    <div class="px-5 py-3">
      <p class="text-xs text-gray-400 uppercase tracking-wide mb-2">配置方案</p>
      <div v-if="!machine.profiles || machine.profiles.length === 0" class="text-sm text-gray-400 py-2">
        暂无配置
      </div>
      <div v-else class="space-y-1.5">
        <div
          v-for="p in machine.profiles"
          :key="p.name"
          class="flex items-center justify-between group rounded-lg px-3 py-2 hover:bg-gray-50 transition"
        >
          <div class="flex items-center gap-2 min-w-0">
            <span
              v-if="p.active"
              class="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0"
              title="当前活跃"
            />
            <span
              v-else
              class="w-2 h-2 rounded-full bg-gray-200 flex-shrink-0"
            />
            <span
              class="text-sm truncate"
              :class="p.active ? 'text-blue-700 font-medium' : 'text-gray-700'"
            >
              {{ profileLabel(p.name) }}
            </span>
            <span
              v-if="p.active"
              class="text-[10px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded flex-shrink-0"
            >
              活跃
            </span>
          </div>
          <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
            <button
              v-if="machine.online"
              @click="emit('edit', machine.id, p.name)"
              class="text-xs text-amber-500 hover:text-amber-700 px-1.5 py-0.5 rounded"
              title="编辑"
            >
              编辑
            </button>
            <button
              v-if="!p.active && machine.online"
              @click="emit('switch', machine.id, p.name)"
              class="text-xs text-blue-500 hover:text-blue-700 px-1.5 py-0.5 rounded font-medium"
              title="切换到此配置"
            >
              切换
            </button>
            <button
              v-if="!p.active && machine.online"
              @click="emit('delete', machine.id, p.name)"
              class="text-xs text-red-400 hover:text-red-600 px-1.5 py-0.5 rounded"
              title="删除"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Actions -->
    <div
      v-if="machine.online"
      class="px-5 py-3 border-t bg-gray-50/50 flex items-center justify-between"
    >
      <button
        @click="emit('resource-sync', machine.id, machine.name)"
        class="text-xs text-purple-600 hover:text-purple-800 px-3 py-1.5 rounded-lg hover:bg-white transition border border-purple-200"
      >
        资源同步
      </button>
      <button
        @click="emit('sync', machine.id, machine.name)"
        class="text-xs text-gray-500 hover:text-gray-700 px-3 py-1.5 rounded-lg hover:bg-white transition border"
      >
        同步到其他机器
      </button>
    </div>
  </div>
</template>
