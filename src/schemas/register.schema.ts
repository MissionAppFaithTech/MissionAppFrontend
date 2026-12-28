import { z } from 'zod';
import { isValidInternationalPhone } from '@/components/common/PhoneField';
import { SELECT_OTHER } from '@/forms/register/options';
import { validateStrongPassword } from '@/lib/passwordStrength';
import {
  createFaithCommunitySchema,
  createMissionaryAgencySchema,
} from '@/schemas/catalog-create.schema';
import { requiredEmailSchema } from '@/schemas/email';

type EmailConfirmation = { email: string; confirmEmail: string };

/** Capital letters do not make another address: the API stores it in lower case. */
const emailsMatch = ({ email, confirmEmail }: EmailConfirmation) =>
  email.trim().toLowerCase() === confirmEmail.trim().toLowerCase();

const EMAILS_DIFFER = {
  message: 'Os e-mails precisam ser iguais',
  path: ['confirmEmail'],
  // Checked as soon as both are filled in, even with other fields still empty.
  when: ({ value }: { value: unknown }) => {
    const { email, confirmEmail } = value as Partial<EmailConfirmation>;
    return Boolean(email && confirmEmail);
  },
};

const confirmEmail = z.string().trim().min(1, 'Confirme seu e-mail');

export const missionaryStep1Schema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Informe seu nome completo')
      .max(255, 'Use no máximo 255 caracteres'),
    birthDate: z.string().min(1, 'Informe sua data de nascimento'),
    gender: z.enum(['feminino', 'masculino'], {
      message: 'Selecione o gênero',
    }),
    document: z.string().trim().min(1, 'Informe CPF ou passaporte'),
    phone: z
      .string()
      .min(1, 'Informe seu telefone')
      .refine(
        (val) => {
          if (!val.replace(/\D/g, '')) return false;
          return isValidInternationalPhone(val);
        },
        { message: 'Informe um telefone válido' }
      ),
    email: requiredEmailSchema,
    confirmEmail,
  })
  .refine(emailsMatch, EMAILS_DIFFER);

export type MissionaryStep1FormData = z.infer<typeof missionaryStep1Schema>;

const catalogDetailsDraft = z.object({
  name: z.string(),
  address1: z.string(),
  address2: z.string(),
  country: z.string(),
  state: z.string(),
  city: z.string(),
  zipCode: z.string(),
  website: z.string(),
});

export const missionaryStep2Schema = z
  .object({
    missionaryAgency: z.string().trim().min(1, 'Selecione a agência missionária'),
    // NOTE: só para exibir a escolha; o que vai para a API é o id
    missionaryAgencyName: z.string().optional(),
    agencyDetails: catalogDetailsDraft.extend({
      phone: z.string(),
    }),
    missionDescription: z.string().trim().min(1, 'Descreva seu projeto ou atuação missionária'),
    faithCommunity: z.string().trim().min(1, 'Selecione a comunidade de fé'),
    faithCommunityName: z.string().optional(),
    communityDetails: catalogDetailsDraft.extend({
      churchPhone: z.string(),
      pastorName: z.string(),
      pastorPhone: z.string(),
    }),
  })
  .superRefine((data, ctx) => {
    if (
      data.missionaryAgency === SELECT_OTHER &&
      !createMissionaryAgencySchema.safeParse(data.agencyDetails).success
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Complete o cadastro da agência missionária',
        path: ['missionaryAgency'],
      });
    }

    if (
      data.faithCommunity === SELECT_OTHER &&
      !createFaithCommunitySchema.safeParse(data.communityDetails).success
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Complete o cadastro da igreja',
        path: ['faithCommunity'],
      });
    }
  });

export type MissionaryStep2FormData = z.infer<typeof missionaryStep2Schema>;

export const supporterStep1Schema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Informe seu nome completo')
      .max(255, 'Use no máximo 255 caracteres'),
    birthDate: z.string().min(1, 'Informe sua data de nascimento'),
    gender: z.enum(['feminino', 'masculino'], {
      message: 'Selecione o gênero',
    }),
    phone: z
      .string()
      .min(1, 'Informe seu telefone')
      .refine(
        (val) => {
          if (!val.replace(/\D/g, '')) return false;
          return isValidInternationalPhone(val);
        },
        { message: 'Informe um telefone válido' }
      ),
    email: requiredEmailSchema,
    confirmEmail,
    faithCommunity: z.string(),
    faithCommunityName: z.string().optional(),
    communityDetails: catalogDetailsDraft.extend({
      churchPhone: z.string(),
      pastorName: z.string(),
      pastorPhone: z.string(),
    }),
  })
  .refine(emailsMatch, EMAILS_DIFFER)
  .superRefine((data, ctx) => {
    if (
      data.faithCommunity === SELECT_OTHER &&
      !createFaithCommunitySchema.safeParse(data.communityDetails).success
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Complete o cadastro da igreja',
        path: ['faithCommunity'],
      });
    }
  });

export type SupporterStep1FormData = z.infer<typeof supporterStep1Schema>;

export const accessCredentialsSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1, 'Informe seu nome de usuário')
      .min(3, 'Use pelo menos 3 caracteres')
      .max(32, 'Use no máximo 32 caracteres')
      .regex(/^[a-z0-9_]+$/, 'Use apenas letras minúsculas, números e _'),
    email: z.string().optional(),
    password: z
      .string()
      .min(1, 'Informe sua senha')
      // Same limit as the API (password field, 8 to 32 characters).
      .max(32, 'Use no máximo 32 caracteres')
      .refine((val) => validateStrongPassword(val) === true, {
        message: 'Use maiúscula, minúscula, número e caractere especial (mín. 8)',
      }),
    confirmPassword: z.string().min(1, 'Confirme sua senha'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas precisam ser iguais',
    path: ['confirmPassword'],
  });

export type AccessCredentialsFormData = z.infer<typeof accessCredentialsSchema>;
