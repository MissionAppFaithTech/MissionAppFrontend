type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

type EarlyInput = {
  /** Field changed before its form was ready, with the value or the tick it had. */
  edits: Map<Field, string | boolean>;
  /** Forms that someone tried to send before they were ready. */
  sent: Set<HTMLFormElement>;
  /** Page and moment of the last of these. */
  path: string;
  at: number;
};

declare global {
  interface Window {
    earlyInput?: EarlyInput;
  }
}

/**
 * Inline script for `<head>`. The server's HTML can be used before our scripts arrive, and
 * React then puts back the original values. This notes what was typed, and stops the
 * browser from sending a form by itself, which would put its fields in the address.
 * Fully static: nothing is interpolated into executable code.
 */
export const EARLY_INPUT_SCRIPT = `(function(){var early=window.earlyInput={edits:new Map(),sent:new Set(),path:'',at:0};function note(){early.path=location.pathname;early.at=Date.now()}document.addEventListener('input',function(event){var field=event.target;if(!field.form||field.type==='file'||field.form.hasAttribute('data-ready'))return;note();early.edits.set(field,field.type==='checkbox'||field.type==='radio'?field.checked:field.value)},true);document.addEventListener('submit',function(event){if(event.target.hasAttribute('data-ready'))return;event.preventDefault();note();early.sent.add(event.target)},true)})();`;

/** Changes a field like the keyboard does: React watches `value` on the element itself. */
function enter(field: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Repeats an edit from the start, going through the value that the server sent. React and
 * the form may have started with the early value, and would see no change in it.
 */
function repeatEdit(field: HTMLElement, value: string | boolean) {
  const input = field as HTMLInputElement;
  if (typeof value === 'boolean') {
    if (input.checked === value && input.type === 'checkbox') input.click();
    input.click();
    return;
  }
  enter(input, input.defaultValue ?? '');
  enter(input, value);
}

/** What identifies a field in its form. React's own ids (`_R_…`) change when it starts again. */
function nameOf(field: Element): string {
  const name = field.getAttribute('name') || field.id;
  return /^[_:«]/.test(name) ? '' : name;
}

/**
 * The field that was used. React may discard the server's HTML and create it again, and
 * then the one that was typed in is gone: its name finds the one that took its place.
 */
function currentField(field: Field, form: HTMLFormElement): Field | null {
  if (field.isConnected) return field.form === form ? field : null;
  const name = nameOf(field);
  const found = name ? form.elements.namedItem(name) : null;
  const twin = found instanceof RadioNodeList ? null : found;
  return twin?.tagName === field.tagName ? (twin as Field) : null;
}

/** Whether both have the same fields: the same form, before and after React created it again. */
function sameForm(early: HTMLFormElement, form: HTMLFormElement): boolean {
  if (early.isConnected) return early === form;
  const fields = (one: HTMLFormElement) => [...one.elements].map(nameOf).filter(Boolean).join();
  return fields(early) !== '' && fields(early) === fields(form);
}

/** A field or form that is gone only counts on the page where it was used, and for a minute. */
const RECENT_MS = 60_000;

function forgetTheGone(early: EarlyInput) {
  if (early.path === window.location.pathname && Date.now() - early.at < RECENT_MS) return;
  for (const field of early.edits.keys()) if (!field.isConnected) early.edits.delete(field);
  for (const form of early.sent) if (!form.isConnected) early.sent.delete(form);
}

/** Marks a form as ready and gives back what was typed, and pressed, before it was. */
export function takeOverForm(form: HTMLFormElement) {
  form.toggleAttribute('data-ready', true);
  const early = window.earlyInput;
  if (!early) return;
  forgetTheGone(early);
  for (const [field, value] of early.edits) {
    const current = currentField(field, form);
    if (!current) continue;
    early.edits.delete(field);
    repeatEdit(current, value);
  }
  const sent = [...early.sent].find((candidate) => sameForm(candidate, form));
  if (!sent) return;
  early.sent.delete(sent);
  // Something typed in it found no place here: the person has to see that and press again.
  if ([...early.edits.keys()].some((field) => field.form === sent)) return;
  // It was never sent, so this is the person's first and only attempt.
  form.requestSubmit();
}
