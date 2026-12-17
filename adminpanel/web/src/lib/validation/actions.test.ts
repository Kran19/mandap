import { describe, it, expect } from 'vitest';
import {
  createRefundSchema,
  createUserSchema,
  extendUserTrialSchema,
  parseActionInput,
  savePlanSchema,
  updateMemberRoleSchema,
  updateUserDetailsSchema,
} from './actions';

describe('Server Action Zod validation', () => {
  it('strips unexpected properties from createUserSchema', () => {
    const parsed = parseActionInput(createUserSchema, {
      phone: '+919999999999',
      password: 'Password123!',
      role: 'SUPER_ADMIN',
      isAdmin: true,
    } as unknown);

    expect(parsed).toEqual({
      phone: '+919999999999',
      password: 'Password123!',
    });
  });

  it('rejects non-positive refund amounts', () => {
    expect(() =>
      parseActionInput(createRefundSchema, { amount: 0, reason: 'test' }),
    ).toThrow();
    expect(() =>
      parseActionInput(createRefundSchema, { amount: -100 }),
    ).toThrow();
    expect(parseActionInput(createRefundSchema, { amount: 499 })).toEqual({
      amount: 499,
    });
  });

  it('rejects OWNER or arbitrary strings on updateMemberRoleSchema', () => {
    expect(() =>
      parseActionInput(updateMemberRoleSchema, { role: 'OWNER' }),
    ).toThrow();
    expect(() =>
      parseActionInput(updateMemberRoleSchema, { role: 'ADMIN' }),
    ).toThrow();
    expect(parseActionInput(updateMemberRoleSchema, { role: 'EDITOR' })).toEqual({
      role: 'EDITOR',
    });
  });

  it('enforces tightened password, date format, and plan status rules', () => {
    expect(() =>
      parseActionInput(createUserSchema, { phone: '+919999999999', password: 'short' }),
    ).toThrow();
    expect(() =>
      parseActionInput(updateUserDetailsSchema, { newPassword: 'short' }),
    ).toThrow();
    expect(parseActionInput(updateUserDetailsSchema, { newPassword: '' })).toEqual({
      newPassword: '',
    });
    expect(() =>
      parseActionInput(extendUserTrialSchema, { days: 7, exactEndDate: 'not-a-date' }),
    ).toThrow();
    expect(
      parseActionInput(extendUserTrialSchema, { days: 7, exactEndDate: '2026-12-31' }),
    ).toEqual({ days: 7, exactEndDate: '2026-12-31' });
    expect(() =>
      parseActionInput(savePlanSchema, {
        name: 'Pro',
        monthlyPrice: 99,
        yearlyPrice: 999,
        currency: 'INR',
        status: 'BOGUS',
      }),
    ).toThrow();
  });
});
