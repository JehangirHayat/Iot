// ─── Límites de alerta ────────────────────────────────────────────────────────
const LIMITS = {
  temp: { min: 18, max: 28 },
  hum:  { min: 40, max: 70 },
  incl: { min: -5, max:  5 },
  vib:  { min:  0, max: 20 },
}

const SENSOR_META = {
  temp: { icon: '🌡️', label: 'Temperatura', unit: '°C' },
  hum:  { icon: '💧', label: 'Humedad',     unit: '%' },
  incl: { icon: '📏', label: 'Inclinación', unit: '°' },
  vib:  { icon: '📳', label: 'Vibración',   unit: 'mm/s' },
}

module.exports = { LIMITS, SENSOR_META };
