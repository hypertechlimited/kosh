/**
 * Nepal Tax Suite barrel (Salary TDS, Schedule 2 Fixed Assets, Bank/Cash Recon).
 * Re-exports cohesive modules from ./tax/* so all existing imports stay stable.
 */

export * from './tax/payrollTds';
export * from './tax/schedule2Assets';
export * from './tax/bankCashRecon';
export * from './tax/taxRulePack';

