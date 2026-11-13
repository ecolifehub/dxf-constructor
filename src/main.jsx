import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { getLanguage, tr } from '@/lib/i18n'
import { applyUiSettings, readUiSettings } from '@/lib/uiSettings'
import { installCalcFields } from '@/lib/calcFields'

document.documentElement.lang = getLanguage()
document.title = `${tr('DXF Конструктор')} - Ecolife`
applyUiSettings(readUiSettings())
installCalcFields()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
