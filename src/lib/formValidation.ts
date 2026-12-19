import type { ChangeEvent } from 'react';
import type {
  FieldPath,
  FieldValues,
  UseFormClearErrors,
  UseFormGetFieldState,
  UseFormRegisterReturn,
  UseFormTrigger,
} from 'react-hook-form';

export const validateOnSubmit = {
  mode: 'onSubmit',
  reValidateMode: 'onChange',
} as const;

/**
 * Registration steps: a field is checked when the user leaves it, then on every
 * change until it is valid, so nobody is warned while still typing. On submit
 * the step's error summary takes focus instead of the first field.
 */
export const validateOnLeave = {
  mode: 'onTouched',
  reValidateMode: 'onChange',
  shouldFocusError: false,
} as const;

type LiveEmailHandlers<TFieldValues extends FieldValues> = {
  trigger: UseFormTrigger<TFieldValues>;
  clearErrors: UseFormClearErrors<TFieldValues>;
  getFieldState: UseFormGetFieldState<TFieldValues>;
};

/**
 * Valida o formato do e-mail enquanto a pessoa digita (falta de @),
 * sem mostrar "campo obrigatório" antes do submit.
 */
export function withLiveEmailFormat<TFieldValues extends FieldValues>(
  field: UseFormRegisterReturn,
  { trigger, clearErrors, getFieldState }: LiveEmailHandlers<TFieldValues>,
  name: FieldPath<TFieldValues> = 'email' as FieldPath<TFieldValues>
) {
  return {
    ...field,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      void field.onChange(event);
      const value = event.target.value.trim();

      if (!value) {
        clearErrors(name);
        return;
      }

      if (!value.includes('@') || getFieldState(name).invalid) {
        void trigger(name);
      }
    },
  };
}

/**
 * `register()` for an MUI `TextField`: its `ref` goes to the root `<div>`, so
 * react-hook-form could not focus the first invalid field on submit. This hands
 * the ref to the `<input>` instead (WCAG 3.3.1, 2.4.3).
 */
export function muiInput<TName extends string>({
  ref,
  ...field
}: UseFormRegisterReturn<TName>): Omit<UseFormRegisterReturn<TName>, 'ref'> & {
  inputRef: UseFormRegisterReturn<TName>['ref'];
} {
  return { ...field, inputRef: ref };
}
