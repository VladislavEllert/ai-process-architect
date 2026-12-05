// Публичный вход в ядро для интерфейса.
export * from './model';
export { validateProcess, validateProcessValue } from './validate';
export { computeKpi, computeDelta, resolveContext, isContextOverridden, reductionPercent } from './kpi';
export { formatMinutes, formatHours, formatRub, formatPercent, formatNumber } from './format';
export { parseScenario, validateScenario, applyScenario, compareKpi, exportScenario, withOverride, hasErrors } from './scenario';
export { analyze, overrideFor, withWaitingMeasure, hasWaitingMeasure, hasOtherWaiting, carryWaiting } from './analysis';
export { THRESHOLDS, EFFECTS, CANDIDATES, TECH_LABEL, isServiceRole } from './analysis/catalog';
export { planForGoal, validateGoal } from './goal';
export { POLICY_RU } from './analysis';
