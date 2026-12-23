import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const moduleId = id.replaceAll('\\', '/')
          if (moduleId.includes('/node_modules/genlayer-js/')) return 'genlayer-sdk'
          if (moduleId.includes('/node_modules/viem/') || moduleId.includes('/node_modules/@noble/')) return 'evm-crypto'
          if (moduleId.includes('/node_modules/@remotion/player/')) return 'remotion-player'
          if (moduleId.includes('/node_modules/remotion/')) return 'remotion-core'
          if (moduleId.includes('/node_modules/react-dom/') || moduleId.includes('/node_modules/scheduler/')) return 'react-dom'
          if (moduleId.includes('/node_modules/react/')) return 'react'
        },
      },
    },
  },
})
