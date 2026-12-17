import type { DataSourceType } from '../../types/hema.ts';

export type TransportKind = 'ble' | 'raspberry_pi' | 'simulated';

export type TransportConnectionState =
  | 'unsupported'
  | 'idle'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'disconnecting'
  | 'disconnected'
  | 'error';

export interface TransportDeviceInfo {
  id: string;
  name: string;
  firmwareVersion: string | null;
  hardwareRevision: string | null;
  batteryLevel: number | null;
  connectedAt: string;
  isSimulated: boolean;
  transportKind?: TransportKind;
  gatewayEndpoint?: string | null;
  capabilities?: {
    stripBarcodeScanner: boolean;
    sampleVolumeSensor: boolean;
    bubbleOpticalDetector: boolean;
    environmentalTempSensor: boolean;
  };
}

export interface TransportHealthTelemetry {
  source: 'measured' | 'simulated' | 'unsupported';
  batteryPct: number | null;
  temperatureC: number | null;
  signalStabilityPct: number | null;
  driftIndicator: string | null;
  recordedAt: string;
}

export interface HardwareCommandEnvelope {
  protocolVersion: 'hn-hw-v2';
  command: 'START_TEST' | 'CHECK_READINESS' | 'READ_STRIP_BARCODE' | 'PING';
  testSlug?: string;
  stripCode?: string | null;
  lotNumber?: string | null;
  requestedAt: string;
}

export interface TransportMeasurementPacket {
  testType: string;
  measuredValue: number;
  secondaryValue: number | null;
  rawPacketHex: string;
  receivedAt: string;
  dataSource: DataSourceType;
  isSimulated: boolean;
  stripCode?: string | null;
  lotNumber?: string | null;
  sampleSignals?: {
    volumeVerified?: boolean | null;
    bubblesDetected?: boolean | null;
    incompleteLoad?: boolean | null;
    ambientTempC?: number | null;
    sensorSupport: 'measured' | 'simulated' | 'unsupported';
  };
}

export interface DeviceTransport {
  readonly kind: TransportKind;
  readonly isSimulated: boolean;
  connect(): Promise<TransportDeviceInfo>;
  disconnect(): Promise<void> | void;
  sendCommand?(envelope: HardwareCommandEnvelope): Promise<boolean>;
  readHealthTelemetry?(): Promise<TransportHealthTelemetry>;
}
