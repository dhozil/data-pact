import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Player } from '@remotion/player'
import { LicenseSignal } from './LicenseSignal'

export function mountRemotionSignal(element: HTMLElement): () => void {
  const root: Root = createRoot(element)
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const render = () => root.render(
    <Player
      component={LicenseSignal}
      durationInFrames={240}
      fps={30}
      compositionWidth={1000}
      compositionHeight={360}
      style={{ width: '100%', height: '100%', backgroundColor: 'transparent' }}
      autoPlay={!motion.matches}
      loop
      controls={false}
      clickToPlay={false}
    />,
  )
  render()
  motion.addEventListener('change', render)
  return () => { motion.removeEventListener('change', render); root.unmount() }
}
