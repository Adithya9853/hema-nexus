import type {
  DeviceTransport,
  HardwareCommandEnvelope,
  TransportConnectionState,
  TransportDeviceInfo,
  TransportHealthTelemetry,
} from './deviceTransport.ts';

export interface RaspberryPiGatewayConfig {
  endpointUrl: string;
  readerId: string;
}

/**
 * Standardized Raspberry Pi Reader Interface (`hn-hw-v2`).
 * Bridges future Raspberry Pi diagnostic reader hardware (HTTP/WebSocket local gateway)
 * with the same Transport contract used by ESP32 BLE and Simulated Device Mode.
 * Never fabricates telemetry when physical hardware is not connected.
 */
class RaspberryPiGatewayTransport implements DeviceTransport {
  readonly kind = 'raspberry_pi' as const;
  readonly isSimulated = false;

  private state: TransportConnectionState = 'idle';
  private deviceInfo: TransportDeviceInfo | null = null;
  private lastError: string | null = null;
  private endpointUrl = 'http://hema-rpi-reader.local:8443';

  getSnapshot() {
    return {
      state: this.state,
      deviceInfo: this.deviceInfo,
      lastError: this.lastError,
      endpointUrl: this.endpointUrl,
    };
  }

  setEndpoint(url: string) {
    this.endpointUrl = url.trim();
  }

  async connect(customEndpoint?: string): Promise<TransportDeviceInfo> {
    const target = (customEndpoint || this.endpointUrl).trim();
    if (!target || !/^https?:\/\//i.test(target)) {
      this.state = 'error';
      this.lastError =
        'Enter a valid HTTP/HTTPS Raspberry Pi reader gateway URL (e.g. http://192.168.1.40:8443).';
      throw new Error(this.lastError);
    }

    this.endpointUrl = target;
    this.state = 'connecting';
    this.lastError = null;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`${target.replace(/\/+$/, '')}/api/hn-hw/v2/status`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Raspberry Pi reader returned HTTP ${res.status}.`);
      }
      const data = await res.json();
      const info: TransportDeviceInfo = {
        id: String(data.readerId || 'RPI-HN-READER'),
        name: String(data.readerName || 'Hema Nexus Raspberry Pi Reader v2'),
        firmwareVersion: data.firmwareVersion ? String(data.firmwareVersion) : null,
        hardwareRevision: data.hardwareRevision ? String(data.hardwareRevision) : 'RPi-CM4',
        batteryLevel: typeof data.batteryPct === 'number' ? data.batteryPct : null,
        connectedAt: new Date().toISOString(),
        isSimulated: false,
        transportKind: 'raspberry_pi',
        gatewayEndpoint: target,
        capabilities: {
          stripBarcodeScanner: Boolean(data.capabilities?.stripBarcodeScanner),
          sampleVolumeSensor: Boolean(data.capabilities?.sampleVolumeSensor),
          bubbleOpticalDetector: Boolean(data.capabilities?.bubbleOpticalDetector),
          environmentalTempSensor: Boolean(data.capabilities?.environmentalTempSensor),
        },
      };
      this.deviceInfo = info;
      this.state = 'connected';
      return info;
    } catch (err: any) {
      this.state = 'error';
      this.deviceInfo = null;
      const errMessage =
        err?.name === 'AbortError'
          ? `No Raspberry Pi diagnostic reader responded at ${target} within 3.5s. Connect physical Raspberry Pi hardware or use BLE / Simulated Mode.`
          : err?.message || `Unable to reach Raspberry Pi reader at ${target}.`;
      this.lastError = errMessage;
      throw new Error(errMessage);
    } finally {
      window.clearTimeout(timer);
    }
  }

  async sendCommand(envelope: HardwareCommandEnvelope): Promise<boolean> {
    if (this.state !== 'connected' || !this.deviceInfo?.gatewayEndpoint) {
      throw new Error('Raspberry Pi reader is not connected.');
    }
    const base = this.deviceInfo.gatewayEndpoint.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/hn-hw/v2/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
    });
    if (!res.ok) {
      throw new Error(`Reader rejected command (${res.status}).`);
    }
    return true;
  }

  async readHealthTelemetry(): Promise<TransportHealthTelemetry> {
    if (this.state !== 'connected') {
      return {
        source: 'unsupported',
        batteryPct: null,
        temperatureC: null,
        signalStabilityPct: null,
        driftIndicator: 'Reader offline / awaiting physical Raspberry Pi hardware',
        recordedAt: new Date().toISOString(),
      };
    }
    return {
      source: 'measured',
      batteryPct: this.deviceInfo?.batteryLevel ?? null,
      temperatureC: null,
      signalStabilityPct: null,
      driftIndicator: 'Pending telemetry frame',
      recordedAt: new Date().toISOString(),
    };
  }

  disconnect(): void {
    this.state = 'disconnected';
    this.deviceInfo = null;
  }
}

export const raspberryPiAdapter = new RaspberryPiGatewayTransport();
