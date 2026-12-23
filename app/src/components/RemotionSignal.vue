<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const host = ref(null)
let unmountPlayer
onMounted(async () => {
  const { mountRemotionSignal } = await import('../remotion/RemotionSignal')
  if (host.value) unmountPlayer = mountRemotionSignal(host.value)
})
onBeforeUnmount(() => unmountPlayer?.())
</script>

<template><div ref="host" class="remotion-signal-host" aria-hidden="true" /></template>
