import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { getLanguage, tr } from '@/lib/i18n'
import { applyUiSettings, readUiSettings } from '@/lib/uiSettings'
import { installCalcFields } from '@/lib/calcFields'
import { installSelectOnFocus } from '@/lib/selectOnFocus'
import { applySiteFavicon, siteTitlePrefix } from '@/lib/siteStage'

document.documentElement.lang = getLanguage()
document.title = `${siteTitlePrefix()}${tr('DXF Конструктор')} - Ecolife`
applySiteFavicon()
applyUiSettings(readUiSettings())
installCalcFields()
installSelectOnFocus()

// Quraşdırma («Установить приложение») üçün service worker — yalnız canlı/sınaq saytında.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {})
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
