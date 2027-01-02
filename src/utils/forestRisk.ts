export type ForestRiskLevel =
  | 'INSUFFICIENT EVIDENCE'
  | 'ELEVATED SCREENING PRIORITY'
  | 'WATCH'
  | 'INSUFFICIENT CLASSIFICATION'
  | 'NO ALERTS RETURNED';

export type ForestAlertRecord = {
  umd_glad_landsat_alerts__confidence?: unknown;
  confidence?: unknown;
};

export type ForestRiskAssessment = {
  level: ForestRiskLevel;
  reason: string;
  high: number;
  nominal: number;
  low: number;
  unknown: number;
  returned: number;
};

function count(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function classifyForestRisk(input: {
  hasSource: boolean;
  qualityStatus: unknown;
  truncated: boolean;
  confidenceCounts?: Record<string, unknown> | null;
  reportedReturned?: unknown;
  alerts?: ForestAlertRecord[];
}): ForestRiskAssessment {
  const alerts = Array.isArray(input.alerts) ? input.alerts : [];
  const confidence = (alert: ForestAlertRecord) =>
    String(alert.umd_glad_landsat_alerts__confidence ?? alert.confidence ?? 'unknown').toLowerCase();

  const observed = (level: string) => alerts.filter((alert) => confidence(alert) === level).length;
  const counts = input.confidenceCounts || {};
  const high = Math.max(count(counts.high), observed('high'));
  const nominal = Math.max(count(counts.nominal), observed('nominal'));
  const low = Math.max(count(counts.low), observed('low'));
  const unknown = Math.max(count(counts.unknown), observed('unknown'));
  const reportedReturned = count(input.reportedReturned);
  const returned = Math.max(reportedReturned, alerts.length, high + nominal + low + unknown);

  if (!input.hasSource || String(input.qualityStatus || '').toLowerCase() !== 'valid' || input.truncated) {
    return {
      level: 'INSUFFICIENT EVIDENCE',
      reason: input.truncated
        ? 'The source query reached its record cap; inventory incomplete.'
        : 'Source evidence is missing or quality is not valid. Do not infer low risk.',
      high, nominal, low, unknown, returned,
    };
  }
  if (high > 0) {
    return {
      level: 'ELEVATED SCREENING PRIORITY',
      reason: 'High-confidence GLAD disturbance alerts returned. This is not verified deforestation.',
      high, nominal, low, unknown, returned,
    };
  }
  if (nominal > 0 || low > 0) {
    return {
      level: 'WATCH',
      reason: 'Disturbance alerts returned without high-confidence classifications. Corroborate independently.',
      high, nominal, low, unknown, returned,
    };
  }
  if (unknown > 0 || returned > 0) {
    return {
      level: 'INSUFFICIENT CLASSIFICATION',
      reason: 'Returned records do not have a usable confidence classification. Manual review is required.',
      high, nominal, low, unknown, returned,
    };
  }
  return {
    level: 'NO ALERTS RETURNED',
    reason: 'No GLAD disturbance alerts returned. This does not prove disturbance or forest loss is absent.',
    high, nominal, low, unknown, returned,
  };
}
