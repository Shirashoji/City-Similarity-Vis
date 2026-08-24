import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'

import './index.css'
import { AboutPage } from './routes/AboutPage'
import { ExplorerPage } from './routes/ExplorerPage'

// HashRouter を使うのは、GitHub Pages のようにサブパスへ静的配信しても
// リロードやディープリンクが壊れないため。サーバ側の書き換え設定を要求しない。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<ExplorerPage />} />
        <Route path="/about" element={<AboutPage />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
