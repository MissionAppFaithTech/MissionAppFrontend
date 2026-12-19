'use client';

import { useRef, type ChangeEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import Box from '@mui/material/Box';
import PillButton, { type PillButtonProps } from '@/components/common/PillButton';

type FilePickerButtonProps = Omit<
  PillButtonProps,
  'onChange' | 'onClick' | 'onSelect' | 'component'
> & {
  children: ReactNode;
  accept: string;
  multiple?: boolean;
  onSelect: (event: ChangeEvent<HTMLInputElement>) => void;
  /** E.g. a callback ref that focuses the button when a dialog opens. */
  buttonRef?: Ref<HTMLElement>;
};

/**
 * A `PillButton` that opens the device file picker. A `<label>` with
 * `role="button"` is not allowed (axe `aria-allowed-role`, WCAG 4.1.2), so the
 * button is a `<span role="button">` that clicks the hidden input inside it.
 * The input stays inside, so `getByLabel(…)` still reaches it.
 */
export default function FilePickerButton({
  children,
  accept,
  multiple,
  onSelect,
  disabled,
  buttonRef,
  ...props
}: FilePickerButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = (event: MouseEvent<HTMLElement>) => {
    // The input's own click bubbles back here; do not open the picker twice.
    if (event.target === inputRef.current) return;
    inputRef.current?.click();
  };

  return (
    <PillButton
      {...props}
      component="span"
      // The root is a `span` (see above); PillButton types its ref as a button.
      ref={buttonRef as Ref<HTMLButtonElement>}
      disabled={disabled}
      onClick={openPicker}
    >
      {children}
      <Box
        component="input"
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        disabled={disabled}
        tabIndex={-1}
        onChange={onSelect}
      />
    </PillButton>
  );
}
