import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { getLanguage, tr } from '@/lib/i18n'
import { applyUiSettings, readUiSettings } from '@/lib/uiSettings'
import { installCalcFields } from '@/lib/calcFields'
import { applySiteFavicon, siteTitlePrefix } from '@/lib/siteStage'

document.documentElement.lang = getLanguage()
document.title = `${siteTitlePrefix()}${tr('DXF Конструктор')} - Ecolife`
applySiteFavicon()
applyUiSettings(readUiSettings())
installCalcFields()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
