import type { RendererStatus } from '../../types/renderer'
import { Panel, PanelRow } from './Panel'

const INIT_LABEL: Record<RendererStatus['init'], string> = {
  idle: 'not started',
  initializing: 'initializing',
  ready: 'ready',
  failed: 'failed',
}

const MODE_LABEL: Record<RendererStatus['mode'], string> = {
  unavailable: 'none',
  webgl: 'Direct WebGL (3D)',
}

export function RendererStatusPanel({ status }: { status: RendererStatus }) {
  const { webglAvailable, webglVersion, gpuName, init, mode, drawWidth, drawHeight, pixelRatio, fps, renderMs, gpuMs, drawCalls, triangles, error } = status

  const webgl = webglAvailable === null ? 'checking' : webglAvailable ? `available (${webglVersion})` : 'unavailable'
  const webglTone = webglAvailable === null ? undefined : webglAvailable ? 'ok' : 'error'
  const initTone = init === 'ready' ? 'ok' : init === 'failed' ? 'error' : undefined
  const resolution = drawWidth > 0 ? `${drawWidth} x ${drawHeight} px @${pixelRatio.toFixed(2)}x` : '-'
  const fpsTone = fps === null ? undefined : fps >= 55 ? 'ok' : fps >= 30 ? 'warn' : 'error'

  return (
    <Panel title="PERFORMANCE">
      <PanelRow label="WebGL" value={webgl} tone={webglTone} />
      <PanelRow label="GPU" value={gpuName ?? '-'} />
      <PanelRow label="Init" value={INIT_LABEL[init]} tone={initTone} />
      <PanelRow label="Mode" value={MODE_LABEL[mode]} tone={mode === 'unavailable' ? undefined : 'ok'} />
      <PanelRow label="Resolution" value={resolution} />
      <PanelRow label="FPS" value={fps === null ? '- (measuring)' : fps.toFixed(1)} tone={fpsTone} />
      <PanelRow label="Frame (CPU)" value={renderMs === null ? '-' : `${renderMs.toFixed(2)} ms`} />
      <PanelRow label="Frame (GPU)" value={gpuMs === null ? 'n/a' : `${gpuMs.toFixed(2)} ms`} />
      <PanelRow label="Draw calls" value={drawCalls === null ? '-' : String(drawCalls)} />
      <PanelRow label="Triangles" value={triangles === null ? '-' : triangles.toLocaleString()} />
      {error && <PanelRow label="Error" value={error} tone="error" />}
    </Panel>
  )
}
