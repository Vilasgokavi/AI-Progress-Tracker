import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolveSupabaseConfig } from './server/supabase-config.mjs'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', [
    'VITE_SUPABASE_',
    'SUPABASE_',
    'NEXT_PUBLIC_SUPABASE_',
  ])
  const { url, key } = resolveSupabaseConfig(env)
  return {
    plugins: [react()],
    envPrefix: ['VITE_GITHUB_REPOSITORY', 'VITE_ANDROID_APK_URL'],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(key),
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            charts: ['recharts'],
            supabase: ['@supabase/supabase-js'],
          },
        },
      },
    },
  }
})
