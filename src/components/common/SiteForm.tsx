'use client';

import { useEffect, useRef, type ComponentProps } from 'react';
import { takeOverForm } from '@/lib/earlyInput';

/**
 * Every form of the site. It works even when someone types, or presses the button, before
 * the page finishes loading: nothing is lost, and nothing goes to the address.
 * With MUI: `<Stack component={SiteForm} …>`.
 */
export default function SiteForm({ ref, ...props }: ComponentProps<'form'>) {
  const own = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // After the page around it starts: the form's state only listens from then on.
    const timer = setTimeout(() => own.current && takeOverForm(own.current));
    return () => clearTimeout(timer);
  }, []);

  return (
    <form
      method="post"
      {...props}
      ref={(form) => {
        own.current = form;
        if (typeof ref === 'function') return ref(form);
        if (ref) ref.current = form;
      }}
    />
  );
}
