import { act, createRef, useId } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { Controller, useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SiteForm from './SiteForm';
import { EARLY_INPUT_SCRIPT } from '@/lib/earlyInput';

type Values = { bio: string; email: string; terms: boolean };
const saved = vi.fn();

/** The two ways the site writes a field: with `Controller` and with `register`. */
function Editor() {
  const { control, register, handleSubmit, formState } = useForm<Values>({
    defaultValues: { bio: 'antes', email: '', terms: false },
  });
  const changed = Object.keys(formState.dirtyFields).join();
  return (
    <SiteForm noValidate onSubmit={handleSubmit((values) => saved(values))} data-changed={changed}>
      <Controller
        name="bio"
        control={control}
        render={({ field }) => <textarea aria-label="Biografia" {...field} />}
      />
      <input id={useId()} aria-label="E-mail" {...register('email')} />
      <input type="checkbox" aria-label="Aceito" {...register('terms')} />
      <button>Salvar</button>
    </SiteForm>
  );
}

/** The page as the server sends it, before any of our scripts run. */
let page: HTMLElement;
let root: Root | undefined;
const find = <T extends HTMLElement>(selector: string) => page.querySelector<T>(selector)!;
async function start() {
  await act(async () => void (root = hydrateRoot(page, <Editor />)));
  await act(() => vi.waitFor(() => expect(find('form')).toHaveAttribute('data-ready')));
}

/** Like a keyboard: `element.value = …` would tell React first, and it would ignore the event. */
function type(text: string, selector: 'textarea' | 'input') {
  const field = find<HTMLInputElement>(selector);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
/** What the browser does by itself when a button of a form is pressed. */
function pressSave() {
  const attempt = new SubmitEvent('submit', { bubbles: true, cancelable: true });
  find('form').dispatchEvent(attempt);
  return attempt;
}

beforeEach(() => {
  saved.mockClear();
  if (!window.earlyInput) new Function(EARLY_INPUT_SCRIPT)();
  window.earlyInput?.edits.clear();
  window.earlyInput?.sent.clear();
  page = document.createElement('div');
  page.innerHTML = renderToString(<Editor />);
  document.body.append(page);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await act(async () => root?.unmount());
  root = undefined;
  page.remove();
});

describe('a form used before the page finishes loading', () => {
  it.each([
    ['textarea', 'bio'],
    ['input', 'email'],
  ] as const)('keeps what was typed in the %s and knows that it changed', async (field, name) => {
    type('escrito cedo', field);
    await start();
    expect(find<HTMLInputElement>(field).value).toBe('escrito cedo');
    expect(find('form').dataset.changed).toBe(name);
  });

  it('keeps a box that was ticked', async () => {
    find('[type="checkbox"]').click();
    await start();
    expect(find<HTMLInputElement>('[type="checkbox"]').checked).toBe(true);
    expect(find('form').dataset.changed).toBe('terms');
  });

  it('sends what was typed, once, when "Salvar" was pressed too early', async () => {
    type('escrito cedo', 'textarea');
    pressSave();
    pressSave();
    expect(saved).not.toHaveBeenCalled();
    await start();
    expect(saved.mock.calls).toEqual([[{ bio: 'escrito cedo', email: '', terms: false }]]);
  });

  it('finds the text and the press again when React replaces the fields of the server', async () => {
    type('escrito cedo', 'textarea');
    type('ana@missao.test', 'input');
    pressSave();
    page.replaceChildren();
    await act(async () => {
      root = createRoot(page);
      root.render(<Editor />);
    });
    await act(() => vi.waitFor(() => expect(find('form')).toHaveAttribute('data-ready')));
    expect(saved.mock.calls).toEqual([
      [{ bio: 'escrito cedo', email: 'ana@missao.test', terms: false }],
    ]);
  });

  it('never sends a form that disappeared, when the person comes back to it later', async () => {
    type('escrito cedo', 'textarea');
    pressSave();
    page.replaceChildren();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    await act(async () => {
      root = createRoot(page);
      root.render(<Editor />);
    });
    await act(() => vi.waitFor(() => expect(find('form')).toHaveAttribute('data-ready')));
    expect(saved).not.toHaveBeenCalled();
    expect(find<HTMLTextAreaElement>('textarea').value).toBe('antes');
  });

  it('never lets the browser send the fields by itself, which would put them in the address', () => {
    expect(pressSave().defaultPrevented).toBe(true);
    expect(find<HTMLFormElement>('form').method).toBe('post');
  });

  it('changes and sends nothing when nobody touched it', async () => {
    await start();
    expect(find('form').dataset.changed).toBe('');
    expect(saved).not.toHaveBeenCalled();
  });
});

describe('a form used after the page loaded', () => {
  it('works as any form, and what was typed early does not come back', async () => {
    type('escrito cedo', 'textarea');
    await start();
    await act(async () => type('escrito depois', 'textarea'));
    await act(async () => void pressSave());
    expect(saved.mock.calls).toEqual([[{ bio: 'escrito depois', email: '', terms: false }]]);
  });

  it('hands its element to whoever asked, by function or by object', async () => {
    const byFunction = vi.fn();
    const byObject = createRef<HTMLFormElement>();
    page.replaceChildren();
    await act(async () => {
      root = createRoot(page);
      root.render(
        <>
          <SiteForm ref={byFunction} id="a" />
          <SiteForm ref={byObject} id="b" />
        </>
      );
    });
    expect(byFunction).toHaveBeenCalledExactlyOnceWith(find('#a'));
    expect(byObject.current).toBe(find('#b'));
  });
});
