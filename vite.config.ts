import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { consultationServer } from './server/consultation'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // "npm run share": HTTPS on the local network, needed for camera access from other devices
  const lan = mode === 'lan'
  return {
    plugins: [react(), consultationServer({ lan }), ...(lan ? [basicSsl()] : [])],
  }
})
