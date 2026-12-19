import { describe, expect, it } from 'vitest';
import {
  faithCommunityIdSchema,
  updateAccountProfileInputSchema,
  updateFaithCommunityInputSchema,
} from './actions.schema';

const VALID_UUID = '019a0000-0000-7000-9000-00000000c001';

describe('actions.schema — account settings & ecclesiastical data', () => {
  describe('updateAccountProfileInputSchema', () => {
    it('accepts a valid faithCommunityId UUID or null to unlink', () => {
      expect(
        updateAccountProfileInputSchema.safeParse({ faithCommunityId: VALID_UUID }).success
      ).toBe(true);
      expect(updateAccountProfileInputSchema.safeParse({ faithCommunityId: null }).success).toBe(
        true
      );
    });

    it('rejects a non-UUID faithCommunityId', () => {
      expect(
        updateAccountProfileInputSchema.safeParse({ faithCommunityId: 'nao-e-uuid' }).success
      ).toBe(false);
    });
  });

  describe('faithCommunityIdSchema & updateFaithCommunityInputSchema', () => {
    it('validates faithCommunityId as UUID', () => {
      expect(faithCommunityIdSchema.safeParse(VALID_UUID).success).toBe(true);
      expect(faithCommunityIdSchema.safeParse('123').success).toBe(false);
    });

    it('accepts updating faith community fields and nullable pastor fields', () => {
      expect(
        updateFaithCommunityInputSchema.safeParse({
          name: ' Igreja Batista Central ',
          city: 'Niterói',
          state: 'RJ',
          country: 'Brasil',
          pastorName: 'Pr. Carlos',
          pastorPhone: '+5521987654321',
        }).success
      ).toBe(true);

      expect(
        updateFaithCommunityInputSchema.safeParse({
          name: 'Igreja Sem Pastor',
          pastorName: null,
          pastorPhone: null,
        }).success
      ).toBe(true);
    });

    it('rejects pastorPhone without pastorName or outside E.164', () => {
      const missingName = updateFaithCommunityInputSchema.safeParse({
        name: 'Igreja',
        pastorPhone: '+5521987654321',
      });
      expect(missingName.success).toBe(false);

      const invalidPhone = updateFaithCommunityInputSchema.safeParse({
        name: 'Igreja',
        pastorName: 'Pr. Carlos',
        pastorPhone: '21987654321',
      });
      expect(invalidPhone.success).toBe(false);
    });
  });
});
