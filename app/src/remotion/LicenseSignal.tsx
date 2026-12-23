import React from 'react'
import { Easing, interpolate, useCurrentFrame } from 'remotion'

const scenes = [
  { id: 'source', number: '01', title: 'A dataset is published', note: 'source + license version' },
  { id: 'purpose', number: '02', title: 'A purpose is declared', note: 'request + intended use' },
  { id: 'decision', number: '03', title: 'Permission is recorded', note: 'owner decision + scope' },
]

export function LicenseSignal() {
  const frame = useCurrentFrame()
  const phase = Math.floor((frame % 240) / 80)
  const progress = interpolate(frame % 80, [0, 80], [0, 1], { easing: Easing.inOut(Easing.cubic) })
  const current = scenes[phase]
  return (
    <div style={{ width: '100%', height: '100%', background: 'transparent', color: '#eaf1e9', fontFamily: 'DM Mono, monospace', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: '12%', right: '12%', top: '45%', height: 1, background: 'rgba(190,225,194,.22)' }} />
      <div style={{ position: 'absolute', left: '12%', top: '45%', width: `${progress * 76}%`, height: 1, background: 'linear-gradient(90deg,#b7f26b,#83d5ad)', boxShadow: '0 0 16px #b7f26b' }} />
      {scenes.map((item, index) => {
        const x = `${12 + index * 38}%`
        const active = index === phase
        const past = index < phase
        const pop = active ? interpolate(frame % 80, [0, 12, 80], [0.86, 1, 1], { extrapolateRight: 'clamp' }) : 1
        return (
          <div key={item.id} style={{ position: 'absolute', left: x, top: '45%', transform: `translate(-50%,-50%) scale(${pop})`, display: 'grid', justifyItems: 'center', width: '34%' }}>
            <div style={{ width: 48, height: 48, borderRadius: 999, display: 'grid', placeItems: 'center', border: `1px solid ${active || past ? '#b7f26b' : 'rgba(199,220,201,.28)'}`, color: active || past ? '#b7f26b' : '#7c9582', background: active ? 'rgba(183,242,107,.12)' : '#10231f', boxShadow: active ? '0 0 34px rgba(183,242,107,.2)' : 'none', fontSize: 15 }}>{past ? '✓' : item.number}</div>
            <div style={{ position: 'absolute', top: 70, textAlign: 'center', opacity: active ? 1 : 0.58 }}>
              <div style={{ color: active ? '#b7f26b' : '#91a295', fontSize: 14, letterSpacing: 1.3, whiteSpace: 'nowrap' }}>{item.note.toUpperCase()}</div>
              <div style={{ color: '#eaf1e9', fontFamily: 'Manrope, sans-serif', fontSize: 19, fontWeight: 600, marginTop: 7, whiteSpace: 'nowrap' }}>{item.title}</div>
            </div>
          </div>
        )
      })}
      <div style={{ position: 'absolute', left: 0, top: '4%', color: '#8ea196', fontSize: 13, letterSpacing: 1.4 }}>THE PERMISSION RECORD</div>
      <div style={{ position: 'absolute', right: 0, top: '4%', color: '#b7f26b', fontSize: 13, letterSpacing: 1.4 }}>DATA PACT · {current.number}</div>
    </div>
  )
}
