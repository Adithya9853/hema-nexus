export interface BleGattConfiguration {
  deviceNamePrefix: string;
  customServiceUuid: string;
  measurementCharacteristicUuid: string;
  controlCharacteristicUuid: string;
}

// Standard Bluetooth SIG 16-bit assigned service UUIDs (public specification)
export const STANDARD_BLE_SERVICES = {
  deviceInformation: 0x180a,
  batteryService: 0x180f,
  bloodPressure: 0x1810,
  glucose: 0x1808,
  pulseOximeter: 0x1822,
  healthThermometer: 0x1809,
  heartRate: 0x180d,
} as const;

export const STANDARD_BLE_CHARACTERISTICS = {
  firmwareRevision: 0x2a26,
  hardwareRevision: 0x2a27,
  serialNumber: 0x2a25,
  batteryLevel: 0x2a19,
  bloodPressureMeasurement: 0x2a35,
  glucoseMeasurement: 0x2a18,
  plxSpotCheckMeasurement: 0x2a5e,
  temperatureMeasurement: 0x2a1c,
  heartRateMeasurement: 0x2a37,
} as const;

export interface BleUuidValidationResult {
  valid: boolean;
  normalized: string | number | null;
  displayValue: string;
  error: string | null;
}

const CANONICAL_UUID_128_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIXED_HEX_UUID_RE = /^0x([0-9a-f]{1,8})$/i;
const BARE_SHORT_HEX_UUID_RE = /^([0-9a-f]{4}|[0-9a-f]{8})$/i;
const SIG_NAME_RE = /^[a-z][a-z0-9_]*$/;

export function validateBleUuid(
  raw: string | undefined | null,
  kind: 'service' | 'characteristic' = 'service',
): BleUuidValidationResult {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { valid: true, normalized: null, displayValue: '', error: null };
  }

  if (CANONICAL_UUID_128_RE.test(trimmed)) {
    const lower = trimmed.toLowerCase();
    return { valid: true, normalized: lower, displayValue: lower, error: null };
  }

  const prefixedMatch = PREFIXED_HEX_UUID_RE.exec(trimmed);
  if (prefixedMatch) {
    const numeric = Number.parseInt(prefixedMatch[1], 16);
    if (Number.isInteger(numeric) && numeric > 0 && numeric <= 0xffffffff) {
      return {
        valid: true,
        normalized: numeric,
        displayValue: `0x${prefixedMatch[1].toLowerCase()}`,
        error: null,
      };
    }
  }

  const bareShortMatch = BARE_SHORT_HEX_UUID_RE.exec(trimmed);
  if (bareShortMatch) {
    const numeric = Number.parseInt(bareShortMatch[1], 16);
    if (Number.isInteger(numeric) && numeric > 0 && numeric <= 0xffffffff) {
      return {
        valid: true,
        normalized: numeric,
        displayValue: `0x${bareShortMatch[1].toLowerCase()}`,
        error: null,
      };
    }
  }

  if (SIG_NAME_RE.test(trimmed)) {
    const btUuid = (globalThis as { BluetoothUUID?: { getService?: (s: string) => string; getCharacteristic?: (c: string) => string } }).BluetoothUUID;
    if (btUuid) {
      try {
        const resolved =
          kind === 'service'
            ? btUuid.getService?.(trimmed)
            : btUuid.getCharacteristic?.(trimmed);
        if (resolved) {
          return {
            valid: true,
            normalized: trimmed,
            displayValue: trimmed,
            error: null,
          };
        }
      } catch {
        // Not a recognized Bluetooth SIG standard name
      }
    }
  }

  const label = kind === 'service' ? 'Service UUID' : 'Characteristic UUID';
  return {
    valid: false,
    normalized: null,
    displayValue: trimmed,
    error: `Invalid ${label} "${trimmed}". Use a 128-bit lowercase UUID (e.g. 00001010-0000-1000-8000-00805f9b34fb) or 16-bit hex alias (e.g. 0x1010).`,
  };
}

export function getBleConfigWarnings(config: BleGattConfiguration): string[] {
  const warnings: string[] = [];
  const svc = validateBleUuid(config.customServiceUuid, 'service');
  if (!svc.valid && svc.error) {
    warnings.push(`${svc.error} Scanning will use name prefix "${config.deviceNamePrefix || 'Hema'}" and standard Bluetooth SIG health services.`);
  }
  const meas = validateBleUuid(config.measurementCharacteristicUuid, 'characteristic');
  if (!meas.valid && meas.error) {
    warnings.push(meas.error);
  }
  const ctrl = validateBleUuid(config.controlCharacteristicUuid, 'characteristic');
  if (!ctrl.valid && ctrl.error) {
    warnings.push(ctrl.error);
  }
  return warnings;
}

// Custom ESP32 GATT UUIDs are intentionally NOT fabricated.
// Supply via VITE_HEMA_BLE_* env variables or enter your firmware's UUID in Device Settings.
export function getInitialBleConfig(): BleGattConfiguration {
  return {
    deviceNamePrefix: 'Hema',
    customServiceUuid:
      (import.meta.env.VITE_HEMA_BLE_SERVICE_UUID as string | undefined) || '',
    measurementCharacteristicUuid:
      (import.meta.env.VITE_HEMA_BLE_MEASUREMENT_CHAR_UUID as
        | string
        | undefined) || '',
    controlCharacteristicUuid:
      (import.meta.env.VITE_HEMA_BLE_CONTROL_CHAR_UUID as string | undefined) ||
      '',
  };
}

