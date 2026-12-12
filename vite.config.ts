import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// PWA plugin is added in Phase 6.
export default defineConfig({
  plugins: [react()],
})
