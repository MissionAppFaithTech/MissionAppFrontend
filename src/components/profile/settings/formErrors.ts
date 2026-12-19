import { ApiError } from '@/lib/api/client';

/** Field name → error message, for one settings form. */
export type FieldErrors<F extends string> = Partial<Record<F, string>> & { form?: string };

/**
 * Moves focus to the first invalid field, in the order the fields appear
 * (WCAG 3.3.1): the screen reader then reads its label and error.
 */
export function focusFirstError<F extends string>(
  errors: Partial<Record<F, string>>,
  fieldIds: ReadonlyArray<readonly [F, string]>
) {
  const first = fieldIds.find(([field]) => errors[field]);
  if (first) document.getElementById(first[1])?.focus();
}

/**
 * Splits a failed save into field errors (`apiField` → form field) or, when
 * the API named no known field, one form-level message.
 */
export function errorsFromApi<F extends string>(
  error: unknown,
  apiFields: Partial<Record<string, F>>,
  fallbackMessage: string
): FieldErrors<F> {
  const fromApi = error instanceof ApiError ? error.fieldErrors : {};
  const errors: FieldErrors<F> = {};
  for (const [apiField, message] of Object.entries(fromApi)) {
    const field = apiFields[apiField];
    if (field && message) errors[field] = message as FieldErrors<F>[F];
  }
  if (Object.keys(errors).length > 0) return errors;
  return {
    form: error instanceof Error && error.message ? error.message : fallbackMessage,
  } as FieldErrors<F>;
}
