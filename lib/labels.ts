import type { AlertType, Source, State, StopReason } from './api';

export const STATE: Record<State, { title: string; text: string }> = {
  NO_ACTION: { title: 'The soil is moist enough', text: 'No watering needed.' },
  IRRIGATE_SOON: { title: 'Dry, waiting for evening', text: 'The sun is strong, so watering waits until the light drops.' },
  IRRIGATE_NOW: { title: 'The soil is dry', text: 'The ESP32 waters now, or after the pause between two runs.' },
  LOCKED: { title: 'Pump locked, tank empty', text: 'Refill the water tank. The pump stays off until then.' },
};

export const ALERT: Record<AlertType, { title: string; level: 'critical' | 'serious' | 'warning' }> = {
  TANK_EMPTY: { title: 'Water tank empty', level: 'critical' },
  SOIL_CRITICAL: { title: 'Soil critically dry', level: 'critical' },
  SOIL_SENSOR_FAULT: { title: 'Soil sensor fault', level: 'serious' },
  DHT_SENSOR_FAULT: { title: 'Temperature sensor fault', level: 'warning' },
  PUMP_NO_EFFECT: { title: 'Watering has no effect', level: 'serious' },
  DEVICE_OFFLINE: { title: 'Device offline', level: 'serious' },
};

export const SOURCE: Record<Source, string> = { RULE: 'Automatic', MANUAL: 'Water now button', PREDICTION: 'Forecast (rule 5)' };

export const STOP: Record<StopReason, string> = {
  TARGET_REACHED: 'Target reached',
  MAX_TIME: 'Time limit',
  TANK_EMPTY: 'Tank ran empty',
  SENSOR_FAULT: 'Sensor fault',
  CANCELLED: 'Stopped by you',
};

export const REFUSED: Record<string, string> = {
  TANK_EMPTY: 'the tank is empty',
  SENSOR_FAULT: 'the soil sensor has a fault',
  SOIL_WET: 'the soil is already wet',
};
