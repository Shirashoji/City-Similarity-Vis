import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // GitHub Pages のサブパス配信でも壊れないよう相対パスで出力する。
  // ルーティングも同じ理由で HashRouter を使っている。
  base: './',
  plugins: [react(), tailwindcss()],
})
