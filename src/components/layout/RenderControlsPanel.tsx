import { memo, useSyncExternalStore } from 'react'
import type { GameSession } from '../../game/GameSession'
import { VISUAL_MODE_IDS } from '../../game/modes/ModeConfig'
import type { VisualModeId } from '../../game/modes/ModeConfig'
import { MODE_CONFIGS } from '../../game/modes/VisualModeManager'
import type { RenderSettings } from '../../types/renderer'
import { SETTING_LIMITS } from '../../renderer/core/settings'

interface Props {
  settings: RenderSettings
  onChange: (patch: Partial<RenderSettings>) => void
  visual: VisualModeId
  onVisualChange: (mode: VisualModeId) => void
  session: GameSession
}

type NumericKey = keyof typeof SETTING_LIMITS

function Slider({
  label,
  id,
  value,
  display,
  settingKey,
  onChange,
}: {
  label: string
  id: string
  value: number
  display: string
  settingKey: NumericKey
  onChange: (value: number) => void
}) {
  const { min, max, step } = SETTING_LIMITS[settingKey]
  return (
    <div className="control">
      <label className="control-label" htmlFor={id}>
        <span>{label}</span>
        <span className="control-value">{display}</span>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}

/** Memoised: it only depends on settings, so renderer status ticks must not re-render it. */
export const RenderControlsPanel = memo(function RenderControlsPanel({ settings, onChange, visual, onVisualChange, session }: Props) {
  // Switching presentation while a move animates would yank the camera: wait until the board is idle.
  const locked = useSyncExternalStore(session.subscribe, () => session.getSnapshot().inputLocked)
  return (
    <section className="panel">
      <h2 className="panel-title">VIEW</h2>
      <div className="controls">
        <fieldset className="anim-pref visual-pref" disabled={locked}>
          <legend className="control-label">Presentation</legend>
          <div className="anim-pref-options">
            {VISUAL_MODE_IDS.map((id) => (
              <label key={id} title={MODE_CONFIGS[id].tagline} className={visual === id ? 'is-on' : undefined}>
                <input type="radio" name="visual-mode" value={id} checked={visual === id} onChange={() => onVisualChange(id)} />
                <span>{MODE_CONFIGS[id].label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Slider id="ctl-zoom" label="Camera zoom" settingKey="zoom" value={settings.zoom} display={`${settings.zoom.toFixed(2)}x`} onChange={(zoom) => onChange({ zoom })} />
        <Slider
          id="ctl-light-angle"
          label="Light direction"
          settingKey="lightAngle"
          value={settings.lightAngle}
          display={`${settings.lightAngle} deg`}
          onChange={(lightAngle) => onChange({ lightAngle })}
        />
        <Slider
          id="ctl-light-intensity"
          label="Light intensity"
          settingKey="lightIntensity"
          value={settings.lightIntensity}
          display={settings.lightIntensity.toFixed(2)}
          onChange={(lightIntensity) => onChange({ lightIntensity })}
        />
        <label className="control-check">
          <input type="checkbox" checked={settings.animate} onChange={(e) => onChange({ animate: e.target.checked })} />
          <span>Ambient animation (light sweep, torches)</span>
        </label>
      </div>
    </section>
  )
})
