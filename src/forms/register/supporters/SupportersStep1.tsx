'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TextField } from '@mui/material';
import PhoneField from '@/components/common/PhoneField';
import { useSupporterRegisterWizard } from '@/components/register/supporters/SupporterRegisterWizardContext';
import CreateFaithCommunityModal from '@/forms/register/shared/CreateFaithCommunityModal';
import GenderField from '@/forms/register/shared/GenderField';
import CatalogAutocomplete from '@/forms/register/shared/CatalogAutocomplete';
import EmailFields from '@/forms/register/shared/EmailFields';
import RegisterStepForm from '@/forms/register/shared/RegisterStepForm';
import { useOtherCatalogEntry } from '@/forms/register/shared/useOtherCatalogEntry';
import { EMPTY_FAITH_COMMUNITY, SELECT_OTHER } from '@/forms/register/options';
import { maskBirthDate } from '@/lib/masks';
import { validateOnLeave } from '@/lib/formValidation';
import { toFormErrors } from '@/forms/register/shared/fieldErrors';
import { yieldToMain } from '@/lib/scheduler';
import { createFaithCommunitySchema } from '@/schemas/catalog-create.schema';
import { supporterStep1Schema, type SupporterStep1FormData } from '@/schemas/register.schema';

export default function SupportersStep1() {
  const { formData, completeStep1, stepErrors } = useSupporterRegisterWizard();
  // Read once: the form keeps them until the user fixes each field.
  const [serverErrors] = useState(() => toFormErrors(stepErrors));
  const [showServerErrors] = useState(() => Object.keys(stepErrors).length > 0);
  const communityEntry = useOtherCatalogEntry();
  const {
    register,
    handleSubmit,
    control,
    getValues,
    trigger,
    watch,
    setValue,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<SupporterStep1FormData>({
    resolver: zodResolver(supporterStep1Schema),
    ...validateOnLeave,
    // Errors the API sent back for this step (e.g. e-mail already in use).
    errors: serverErrors,
    defaultValues: {
      fullName: formData.fullName || '',
      email: formData.email || '',
      confirmEmail: formData.email || '',
      birthDate: formData.birthDate || '',
      gender: (formData.gender as 'feminino' | 'masculino') || undefined,
      phone: formData.phone || '',
      faithCommunity: formData.faithCommunity || '',
      faithCommunityName: formData.faithCommunityName || '',
      communityDetails: formData.communityDetails || EMPTY_FAITH_COMMUNITY,
    },
  });

  const communityDetails = watch('communityDetails');
  const communityName = watch('faithCommunityName');

  // The confirmation only guards against typos: it is never kept (ADR-0046).
  const handleStepSubmit = async ({
    confirmEmail: _typedTwice,
    ...data
  }: SupporterStep1FormData) => {
    await yieldToMain();
    completeStep1(data);
  };

  return (
    <RegisterStepForm
      onSubmit={handleSubmit(handleStepSubmit)}
      sectionTitle="Dados pessoais"
      progress={{ step: 1, total: 2 }}
      isSubmitting={isSubmitting}
      errors={errors}
      submitCount={submitCount}
      showSummary={showServerErrors}
    >
      <TextField
        {...register('fullName')}
        label="Nome completo"
        required
        fullWidth
        placeholder="Maria da Silva"
        slotProps={{
          htmlInput: { autoComplete: 'name', enterKeyHint: 'next' },
        }}
        error={Boolean(errors.fullName)}
        helperText={errors.fullName?.message}
      />

      <EmailFields
        email={register('email', {
          // The first address fixed later must clear (or raise) the mismatch below.
          onBlur: () => {
            if (getValues('confirmEmail')) void trigger('confirmEmail');
          },
        })}
        confirmEmail={register('confirmEmail')}
        errors={errors}
      />

      <Controller
        name="birthDate"
        control={control}
        render={({ field }) => (
          <TextField
            {...field}
            label="Data de nascimento"
            required
            fullWidth
            placeholder="DD/MM/AAAA"
            // Lets browsers and assistive tech fill the user's own birth date (WCAG 1.3.5).
            autoComplete="bday"
            slotProps={{
              htmlInput: { inputMode: 'numeric', maxLength: 10, enterKeyHint: 'next' },
            }}
            error={Boolean(errors.birthDate)}
            // The message sits under the field and is read with it (WCAG 3.3.1).
            helperText={errors.birthDate?.message}
            onChange={(event) => field.onChange(maskBirthDate(event.target.value))}
          />
        )}
      />

      <Controller
        name="gender"
        control={control}
        render={({ field }) => (
          <GenderField
            required
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={Boolean(errors.gender)}
            helperText={errors.gender?.message}
          />
        )}
      />

      <Controller
        name="phone"
        control={control}
        render={({ field }) => (
          <PhoneField
            required
            name={field.name}
            inputRef={field.ref}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={Boolean(errors.phone)}
            helperText={errors.phone?.message}
            placeholder="(11) 98765-4321"
            defaultCountry="br"
          />
        )}
      />

      <Controller
        name="faithCommunity"
        control={control}
        render={({ field }) => (
          <CatalogAutocomplete
            id="faithCommunity"
            kind="faithCommunities"
            label="Comunidade de fé (opcional)"
            // NOTE: focus moving into the sign-up modal is not leaving the field
            onBlur={() => {
              if (!communityEntry.open) field.onBlur();
            }}
            value={field.value}
            selectedName={communityName}
            onChange={(value, item) => {
              field.onChange(value);
              setValue('faithCommunityName', item?.name ?? '');
            }}
            onAddNew={(typedName) => {
              if (typedName) setValue('communityDetails', { ...communityDetails, name: typedName });
              communityEntry.selectValue(SELECT_OTHER, field.value, field.onChange);
            }}
            error={Boolean(errors.faithCommunity)}
            helperText={errors.faithCommunity?.message}
            otherSummary={field.value === SELECT_OTHER ? communityDetails.name : undefined}
            onEditOther={communityEntry.openEditor}
          />
        )}
      />

      <CreateFaithCommunityModal
        open={communityEntry.open}
        initialValues={communityDetails}
        onClose={() =>
          communityEntry.cancel(
            createFaithCommunitySchema.safeParse(communityDetails).success,
            // NOTE: a field already in error is checked again, never left red without text
            (value) =>
              setValue('faithCommunity', value, { shouldValidate: Boolean(errors.faithCommunity) })
          )
        }
        onSave={(details) => {
          setValue('communityDetails', details);
          setValue('faithCommunity', SELECT_OTHER, { shouldValidate: true });
          communityEntry.close();
        }}
      />
    </RegisterStepForm>
  );
}
