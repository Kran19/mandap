import { describe, it, expect, vi } from 'vitest';
import { AdminVerificationLogsService } from './admin-verification-logs.service.js';

describe('AdminVerificationLogsService', () => {
  it('computes dynamic SMS OTP rupee cost from AppSettingsService and SMS count', async () => {
    const prismaMock = {
      verificationLog: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi
          .fn()
          .mockResolvedValueOnce(131) // filtered total
          .mockResolvedValueOnce(89)  // totalSms
          .mockResolvedValueOnce(42)  // totalEmail
          .mockResolvedValueOnce(72)  // totalVerified
          .mockResolvedValueOnce(50)  // totalPending
          .mockResolvedValueOnce(9),  // totalFailed
      },
    };
    const appSettingsMock = {
      getSettings: vi.fn().mockResolvedValue({ smsOtpCostInr: 1 }),
    };

    const service = new AdminVerificationLogsService(
      prismaMock as any,
      appSettingsMock as any,
    );

    const res = await service.findAll({ page: 1, limit: 20 } as any);
    expect(res.stats.totalSms).toBe(89);
    expect(res.stats.smsOtpCostInr).toBe(1);
    expect(res.stats.totalSmsCostInr).toBe(89);
    expect(res.stats.verificationRate).toBe(55);

    // Dynamic rate change (e.g. Rs 1.25 / OTP)
    appSettingsMock.getSettings.mockResolvedValueOnce({ smsOtpCostInr: 1.25 });
    prismaMock.verificationLog.count = vi
      .fn()
      .mockResolvedValueOnce(131)
      .mockResolvedValueOnce(89)
      .mockResolvedValueOnce(42)
      .mockResolvedValueOnce(72)
      .mockResolvedValueOnce(50)
      .mockResolvedValueOnce(9);

    const updated = await service.findAll({ page: 1, limit: 20 } as any);
    expect(updated.stats.smsOtpCostInr).toBe(1.25);
    expect(updated.stats.totalSmsCostInr).toBe(111.25);
  });
});
