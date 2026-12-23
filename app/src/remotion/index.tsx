import React from 'react'
import { Composition, registerRoot } from 'remotion'
import { LicenseSignal } from './LicenseSignal'

const RemotionRoot: React.FC = () => (
  <Composition
    id="DataPactLicenseSignal"
    component={LicenseSignal}
    durationInFrames={240}
    fps={30}
    width={1000}
    height={360}
  />
)

registerRoot(RemotionRoot)
