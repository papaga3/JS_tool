import { clampHeat, type CityInput } from '../rules/city'

type Props = {
  value: CityInput
  onChange: (value: CityInput) => void
  placeholder?: string
}

/** Name and base (starting) heat for a new city. Heat defaults to 0; some cities start higher. */
export default function CityFields({ value, onChange, placeholder }: Props) {
  return (
    <div className="adventure-city">
      <label>
        <span>City name</span>
        <input
          value={value.name}
          placeholder={placeholder}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </label>
      <label title="Some cities are already wary of strangers: they start with more heat">
        <span>Base heat</span>
        <input
          type="number"
          min={0}
          step={1}
          className="adventure-city-heat"
          value={value.heat ?? 0}
          onChange={(e) =>
            onChange({ ...value, heat: e.target.value === '' ? 0 : clampHeat(Number(e.target.value)) })
          }
        />
      </label>
    </div>
  )
}
