import type {
  CalibrationRecord,
  DataSourceType,
  DeviceRecord,
  IntegrityStageCheck,
  IntegrityStatus,
  StripBatchRecord,
  StripProfileRecord,
  TestTypeRecord,
} from '../../types/hema.ts';
import { getPhysiologicalBounds } from '../../utils/clinicalValidation.ts';

export interface SampleIntegrityInput {
  stripDamaged: boolean;
  simulatedSampleFault: 'none' | 'insufficient_volume' | 'bubbles_detected' | 'incomplete_load' | 'humidity_exposed';
  sampleTypeConfirmed: boolean;
  hardwareSensorsAvailable: boolean;
}

export interface IntegrityPipelineInput {
  testMeta: TestTypeRecord;
  dataSource: DataSourceType;
  device: DeviceRecord | null;
  stripProfile: StripProfileRecord | null;
  stripBatch: StripBatchRecord | null;
  calibrationRecord: CalibrationRecord | null;
  sampleInput: SampleIntegrityInput;
  measuredValue?: number | null;
  secondaryValue?: number | null;
  barcodeScannedManuallyOrSim?: string | null;
}

export interface IntegrityPipelineEvaluation {
  overallStatus: IntegrityStatus;
  canProceedToMeasurement: boolean;
  canReleaseResult: boolean;
  stages: IntegrityStageCheck[];
  failureReasons: string[];
  warnings: string[];
}

export function evaluateIntegrityStages(
  input: IntegrityPipelineInput,
): IntegrityPipelineEvaluation {
  const {
    testMeta,
    dataSource,
    device,
    stripProfile,
    stripBatch,
    calibrationRecord,
    sampleInput,
    measuredValue,
    secondaryValue,
    barcodeScannedManuallyOrSim,
  } = input;

  const isSimulated = dataSource === 'simulated_device';
  const isManual = dataSource === 'manual_entry';
  const now = new Date();
  const failureReasons: string[] = [];
  const warnings: string[] = [];

  // Stage 1: Strip Identity Verification
  const stage1Details: string[] = [];
  const stage1Warnings: string[] = [];
  let stage1Passed = true;
  let stage1Blocked = false;

  if (testMeta.category === 'blood' && !isManual) {
    if (!stripProfile) {
      stage1Passed = false;
      stage1Blocked = true;
      stage1Details.push('No Strip DNA profile matched to this blood assay channel.');
      failureReasons.push('Missing Strip DNA profile for blood assay.');
    } else if (stripProfile.testSlug !== testMeta.slug) {
      stage1Passed = false;
      stage1Blocked = true;
      stage1Details.push(
        `Strip ${stripProfile.stripCode} targets ${stripProfile.testSlug}, incompatible with ${testMeta.testName}.`,
      );
      failureReasons.push('Strip profile does not match selected diagnostic test.');
    } else {
      stage1Details.push(
        `${stripProfile.productModel} (${stripProfile.stripCode}) · ${stripProfile.sensingTechnology.toUpperCase()}`,
      );
      if (barcodeScannedManuallyOrSim) {
        stage1Details.push(`Strip Barcode ID: ${barcodeScannedManuallyOrSim}`);
      }
      if (device && stripProfile.compatibleReaderModels.length > 0) {
        const compatible = stripProfile.compatibleReaderModels.some(
          (m) =>
            m.toLowerCase() === device.deviceModel.toLowerCase() ||
            m.toLowerCase() === device.deviceName.toLowerCase(),
        );
        if (!compatible && !isSimulated) {
          stage1Warnings.push(
            `Reader model "${device.deviceModel}" is not on the validated strip compatibility list.`,
          );
        }
      }
    }

    if (stripBatch) {
      const exp = new Date(stripBatch.expiryDate);
      if (exp < now) {
        stage1Passed = false;
        stage1Blocked = true;
        stage1Details.push(`Batch Lot ${stripBatch.lotNumber} expired on ${exp.toLocaleDateString()}.`);
        failureReasons.push(`Expired reagent batch (${stripBatch.lotNumber}).`);
      } else if (stripBatch.qcStatus === 'failed') {
        stage1Passed = false;
        stage1Blocked = true;
        stage1Details.push(`Batch Lot ${stripBatch.lotNumber} failed QC release.`);
        failureReasons.push(`Batch QC failed (${stripBatch.lotNumber}).`);
      } else if (stripBatch.damageReported) {
        stage1Passed = false;
        stage1Blocked = true;
        stage1Details.push(`Batch Lot ${stripBatch.lotNumber} flagged for physical/moisture damage.`);
        failureReasons.push(`Damaged strip batch (${stripBatch.lotNumber}).`);
      } else if (stripBatch.usageCount >= stripBatch.maxUses) {
        stage1Passed = false;
        stage1Blocked = true;
        stage1Details.push(`Batch Lot ${stripBatch.lotNumber} reached max cartridge capacity.`);
        failureReasons.push('Reagent lot depleted.');
      } else {
        stage1Details.push(
          `Batch Lot ${stripBatch.lotNumber} · Exp ${exp.toLocaleDateString()} · QC ${stripBatch.qcStatus.toUpperCase()}`,
        );
      }
    } else {
      stage1Warnings.push(
        'No physical strip batch/lot scanned — camera/BLE strip scanner hardware not attached.',
      );
    }
  } else {
    stage1Details.push(
      isManual
        ? 'Manual external lab entry — strip validation relies on external laboratory documentation.'
        : 'Non-strip integrated sensor channel (cuff/optical/probe).',
    );
  }

  const stage1: IntegrityStageCheck = {
    stageNumber: 1,
    stageKey: 'strip_identity',
    title: 'Strip Identity Verification',
    passed: stage1Passed,
    blocked: stage1Blocked,
    supportState: isSimulated
      ? 'simulated'
      : stripBatch
        ? 'measured'
        : 'unsupported',
    statusLabel: stage1Blocked
      ? 'BLOCKED'
      : stripBatch
        ? 'VERIFIED'
        : isManual
          ? 'EXTERNAL LAB'
          : 'SCANNER NOT ATTACHED',
    details: stage1Details,
    warnings: stage1Warnings,
  };

  // Stage 2: Sample Integrity Verification
  const stage2Details: string[] = [];
  const stage2Warnings: string[] = [];
  let stage2Passed = true;
  let stage2Blocked = false;

  if (!sampleInput.sampleTypeConfirmed) {
    stage2Passed = false;
    stage2Blocked = true;
    stage2Details.push('Required specimen / placement checklist has not been confirmed.');
    failureReasons.push('Required sample type/preparation confirmation missing.');
  } else {
    stage2Details.push(
      `Sample confirmed: ${stripProfile?.requiredSampleType || testMeta.sensingMethod}`,
    );
  }

  if (sampleInput.stripDamaged) {
    stage2Passed = false;
    stage2Blocked = true;
    stage2Details.push('Operator reported visible strip/electrode damage.');
    failureReasons.push('Damaged strip indicator triggered.');
  }

  if (sampleInput.simulatedSampleFault !== 'none') {
    stage2Passed = false;
    stage2Blocked = true;
    const faultMap = {
      insufficient_volume: 'Simulated insufficient sample volume fault triggered.',
      bubbles_detected: 'Simulated air bubbles / flow irregularity detected in microcuvette.',
      incomplete_load: 'Simulated incomplete sample loading sequence.',
      humidity_exposed: 'Simulated environmental moisture exposure check failed.',
    };
    const msg = faultMap[sampleInput.simulatedSampleFault];
    stage2Details.push(msg);
    failureReasons.push(msg);
  }

  if (!sampleInput.hardwareSensorsAvailable && !isSimulated && !isManual) {
    stage2Warnings.push(
      'Hardware optical bubble, micro-volume, and humidity sensors are NOT YET SUPPORTED by ESP32 v1 firmware; checks reflect operator confirmation only.',
    );
  }

  const stage2: IntegrityStageCheck = {
    stageNumber: 2,
    stageKey: 'sample_integrity',
    title: 'Sample Integrity Verification',
    passed: stage2Passed,
    blocked: stage2Blocked,
    supportState: isSimulated
      ? 'simulated'
      : sampleInput.hardwareSensorsAvailable
        ? 'measured'
        : 'unsupported',
    statusLabel: stage2Blocked
      ? 'FAILED'
      : isSimulated
        ? 'SIMULATED PASS'
        : sampleInput.hardwareSensorsAvailable
          ? 'VERIFIED'
          : 'OPERATOR CHECK ONLY (NO SENSOR)',
    details: stage2Details,
    warnings: stage2Warnings,
  };

  // Stage 3: Reader Readiness & Calibration
  const stage3Details: string[] = [];
  const stage3Warnings: string[] = [];
  let stage3Passed = true;
  let stage3Blocked = false;

  if (!isManual) {
    if (!device) {
      stage3Passed = false;
      stage3Blocked = true;
      stage3Details.push('No paired diagnostic reader selected.');
      failureReasons.push('Reader not selected or connected.');
    } else {
      stage3Details.push(
        `Reader: ${device.deviceName} (${device.deviceIdentifier}) · FW: ${device.firmwareVersion || 'Unreported'}`,
      );
      if (device.calibrationStatus === 'overdue') {
        stage3Passed = false;
        stage3Blocked = true;
        stage3Details.push('Device calibration is OVERDUE — blocked for clinical release.');
        failureReasons.push('Device calibration overdue.');
      } else if (device.calibrationStatus === 'uncalibrated' && !isSimulated) {
        stage3Warnings.push(
          'Reader is marked uncalibrated in device registry. Record channel calibration before releasing results.',
        );
      }
    }

    if (calibrationRecord) {
      if (
        calibrationRecord.calibrationStatus === 'failed' ||
        calibrationRecord.calibrationStatus === 'expired'
      ) {
        stage3Passed = false;
        stage3Blocked = true;
        stage3Details.push(
          `Channel calibration ${calibrationRecord.calibrationCode} status: ${calibrationRecord.calibrationStatus.toUpperCase()}.`,
        );
        failureReasons.push(`Channel calibration ${calibrationRecord.calibrationStatus}.`);
      } else if (
        calibrationRecord.nextDueDate &&
        new Date(calibrationRecord.nextDueDate) < now
      ) {
        stage3Passed = false;
        stage3Blocked = true;
        stage3Details.push(
          `Channel calibration ${calibrationRecord.calibrationCode} expired on ${new Date(calibrationRecord.nextDueDate).toLocaleDateString()}.`,
        );
        failureReasons.push('Channel calibration expiry exceeded.');
      } else {
        stage3Details.push(
          `Calibration ${calibrationRecord.calibrationCode} (${calibrationRecord.calibrationStatus.toUpperCase()}) verified.`,
        );
      }
    } else if (!isSimulated) {
      stage3Warnings.push(
        `No explicit calibration log recorded for channel ${testMeta.testName}.`,
      );
    }
  } else {
    stage3Details.push('External laboratory instrument calibration applies.');
  }

  const stage3: IntegrityStageCheck = {
    stageNumber: 3,
    stageKey: 'reader_readiness',
    title: 'Reader Readiness & Calibration',
    passed: stage3Passed,
    blocked: stage3Blocked,
    supportState: isSimulated ? 'simulated' : device ? 'measured' : 'unsupported',
    statusLabel: stage3Blocked
      ? 'BLOCKED'
      : stage3Warnings.length > 0
        ? 'WARNING'
        : isSimulated
          ? 'SIMULATED READY'
          : 'READY',
    details: stage3Details,
    warnings: stage3Warnings,
  };

  // Stage 4: Diagnostic Measurement Capture
  const hasValue =
    measuredValue !== undefined &&
    measuredValue !== null &&
    Number.isFinite(measuredValue);
  const stage4: IntegrityStageCheck = {
    stageNumber: 4,
    stageKey: 'measurement_capture',
    title: 'Diagnostic Measurement Capture',
    passed: hasValue && !stage1Blocked && !stage2Blocked && !stage3Blocked,
    blocked: stage1Blocked || stage2Blocked || stage3Blocked,
    supportState: isSimulated
      ? 'simulated'
      : dataSource === 'ble_device' || dataSource === 'raspberry_pi_reader'
        ? 'measured'
        : 'unsupported',
    statusLabel: hasValue
      ? isSimulated
        ? 'CAPTURED (SIMULATED)'
        : 'CAPTURED'
      : stage1Blocked || stage2Blocked || stage3Blocked
        ? 'BLOCKED'
        : 'AWAITING SIGNAL',
    details: [
      hasValue
        ? `Captured ${measuredValue}${secondaryValue !== null && secondaryValue !== undefined ? `/${secondaryValue}` : ''} ${testMeta.unit} via ${dataSource}.`
        : 'Ready to acquire measurement signal via selected transport.',
    ],
    warnings: [],
  };

  // Stage 5: Analytical & Clinical Result Verification
  const stage5Details: string[] = [];
  const stage5Warnings: string[] = [];
  let stage5Passed = true;
  let stage5Blocked = false;

  if (hasValue) {
    const bounds = getPhysiologicalBounds(testMeta.slug);
    if (measuredValue! < bounds.min || measuredValue! > bounds.max) {
      stage5Passed = false;
      stage5Blocked = true;
      stage5Details.push(
        `Analytical check failed: ${measuredValue} ${testMeta.unit} lies outside plausible physical sensor range (${bounds.min}–${bounds.max}).`,
      );
      failureReasons.push('Measurement outside analytical plausibility bounds.');
    } else {
      stage5Details.push(
        `Analytical plausibility passed (${bounds.min}–${bounds.max} ${testMeta.unit}).`,
      );
    }

    const ref = testMeta.referenceRangeConfig;
    const isAbnormal =
      measuredValue! < ref.minNormal ||
      measuredValue! > ref.maxNormal ||
      (secondaryValue !== null &&
        secondaryValue !== undefined &&
        ref.secondaryMinNormal !== undefined &&
        ref.secondaryMaxNormal !== undefined &&
        (secondaryValue < ref.secondaryMinNormal ||
          secondaryValue > ref.secondaryMaxNormal));
    if (isAbnormal) {
      stage5Warnings.push(
        'Value falls outside clinical reference interval (clinically abnormal, analytically valid).',
      );
    }
  } else {
    stage5Details.push('Pending signal acquisition before analytical verification.');
  }

  const stage5: IntegrityStageCheck = {
    stageNumber: 5,
    stageKey: 'result_verification',
    title: 'Result Verification',
    passed: hasValue && stage5Passed,
    blocked: stage5Blocked,
    supportState: isSimulated ? 'simulated' : 'measured',
    statusLabel: !hasValue
      ? 'PENDING'
      : stage5Blocked
        ? 'REJECTED'
        : stage5Warnings.length > 0
          ? 'FLAGGED'
          : isSimulated
            ? 'SIMULATED VALID'
            : 'ANALYTICALLY VALID',
    details: stage5Details,
    warnings: stage5Warnings,
  };

  const canProceedToMeasurement =
    !stage1Blocked && !stage2Blocked && !stage3Blocked;
  const anyWarning =
    stage1Warnings.length > 0 ||
    stage2Warnings.length > 0 ||
    stage3Warnings.length > 0 ||
    stage5Warnings.length > 0;

  warnings.push(
    ...stage1Warnings,
    ...stage2Warnings,
    ...stage3Warnings,
    ...stage5Warnings,
  );

  let overallStatus: IntegrityStatus = 'VERIFIED';
  if (!canProceedToMeasurement || stage5Blocked) {
    overallStatus = 'REJECTED';
  } else if (isSimulated) {
    overallStatus = 'SIMULATED';
  } else if (!hasValue) {
    overallStatus = 'PENDING_REVIEW';
  } else if (anyWarning) {
    overallStatus = stage5Warnings.length > 0 ? 'FLAGGED' : 'PENDING_REVIEW';
  } else {
    overallStatus = 'VERIFIED';
  }

  const stage6: IntegrityStageCheck = {
    stageNumber: 6,
    stageKey: 'result_release',
    title: 'Result Release & Passport Minting',
    passed: hasValue && overallStatus !== 'REJECTED',
    blocked: overallStatus === 'REJECTED',
    supportState: isSimulated ? 'simulated' : 'measured',
    statusLabel:
      overallStatus === 'REJECTED'
        ? 'HELD / RETEST REQUIRED'
        : hasValue
          ? `RELEASE AS ${overallStatus}`
          : 'READY ON CAPTURE',
    details: [
      overallStatus === 'REJECTED'
        ? 'Blocked from clean release. Record will be preserved as a failed attempt and controlled retest is recommended.'
        : 'Eligible for SHA-256 Hema Result Passport minting and PostgreSQL release.',
    ],
    warnings: [],
  };

  return {
    overallStatus,
    canProceedToMeasurement,
    canReleaseResult: hasValue && overallStatus !== 'REJECTED',
    stages: [stage1, stage2, stage3, stage4, stage5, stage6],
    failureReasons,
    warnings,
  };
}
