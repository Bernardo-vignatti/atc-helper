import '@fontsource/b612-mono/400.css'
import '@fontsource/b612-mono/700.css'
import '@fontsource/b612/700.css'
import { MotionConfig } from 'motion/react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 36 }}><App /></MotionConfig>)
