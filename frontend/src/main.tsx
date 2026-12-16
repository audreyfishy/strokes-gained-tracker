import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import './styles/common.css'
import 'bootstrap-icons/font/bootstrap-icons.css'

import { HelmetProvider } from 'react-helmet-async';
import { initAnalytics } from './utils/analytics';

initAnalytics();

const container = document.getElementById('root')!
const root = createRoot(container)

root.render(
  <React.StrictMode>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </React.StrictMode>
)
