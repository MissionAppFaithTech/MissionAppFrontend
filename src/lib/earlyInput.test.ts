import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EARLY_INPUT_SCRIPT, takeOverForm } from './earlyInput';

/** A form of the server's HTML; `seen` lists what React would hear once it is there. */
function show(fields: string) {
  const holder = document.createElement('div');
  holder.innerHTML = `<form>${fields}<button>Salvar</button></form>`;
  document.body.append(holder);
  const form = holder.querySelector('form')!;
  const seen: string[] = [];
  const sent = vi.fn((event: Event) => event.preventDefault());
  return {
    form,
    seen,
    sent,
    field: <T extends HTMLElement = HTMLInputElement>(selector: string) =>
      form.querySelector<T>(selector)!,
    remove: () => holder.remove(),
    ready() {
      for (const name of ['input', 'change', 'click'])
        holder.addEventListener(name, ({ type, target }) =>
          seen.push(`${type} ${(target as HTMLInputElement).value}`)
        );
      holder.addEventListener('submit', sent);
      takeOverForm(form);
    },
  };
}

function type(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, text: string) {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
const press = (form: HTMLFormElement) =>
  form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
const later = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + ms);

beforeEach(() => {
  if (!window.earlyInput) new Function(EARLY_INPUT_SCRIPT)();
  window.earlyInput!.edits.clear();
  window.earlyInput!.sent.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
});

describe('takeOverForm', () => {
  it('repeats the text from the value of the server, where the page can hear it', () => {
    const page = show('<input name="city" value="Recife">');
    type(page.field('input'), 'Olinda');
    page.ready();
    expect(page.seen).toEqual(['input Recife', 'change Recife', 'input Olinda', 'change Olinda']);
    expect(page.form).toHaveAttribute('data-ready');
  });

  it('repeats a choice from a list', () => {
    const page = show('<select name="uf"><option>BA</option><option>PE</option></select>');
    type(page.field<HTMLSelectElement>('select'), 'PE');
    page.ready();
    expect(page.field<HTMLSelectElement>('select').value).toBe('PE');
    expect(page.seen.at(-1)).toBe('change PE');
  });

  it.each([
    ['checkbox', 'still ticked', true, 2],
    ['checkbox', 'back to empty', false, 1],
    ['radio', 'still ticked', true, 1],
    ['radio', 'back to empty', false, 1],
  ])('leaves a %s that is %s ticked, with %s, in %i press(es)', (kind, _state, kept, presses) => {
    const page = show(`<input type="${kind}" name="choice" value="a">`);
    page.field('input').click();
    page.field('input').checked = kept;
    page.ready();
    expect(page.field('input').checked).toBe(true);
    expect(page.seen.filter((event) => event.startsWith('click'))).toHaveLength(presses);
  });

  it('gives each form only what was done in it', () => {
    const one = show('<input name="email">');
    const other = show('<input name="email">');
    type(other.field('input'), 'ana@missao.test');
    press(other.form);

    one.ready();
    expect(one.field('input').value).toBe('');
    expect(one.sent).not.toHaveBeenCalled();

    other.ready();
    expect(other.seen.at(-1)).toBe('change ana@missao.test');
    expect(other.sent).toHaveBeenCalledOnce();
  });

  it('sends a form even while another one still waits for its own text', () => {
    const one = show('<input name="email">');
    const other = show('<input name="email">');
    type(one.field('input'), 'ana@missao.test');
    press(other.form);
    other.ready();
    expect(other.sent).toHaveBeenCalledOnce();
  });

  it('only marks the form as ready on a page without the script', () => {
    vi.stubGlobal('earlyInput', undefined);
    const page = show('<input name="email">');
    page.ready();
    expect(page.form).toHaveAttribute('data-ready');
    vi.unstubAllGlobals();
  });

  it('never repeats or sends anything twice', () => {
    const page = show('<input name="email">');
    type(page.field('input'), 'ana@missao.test');
    press(page.form);
    page.ready();
    page.seen.length = 0;
    takeOverForm(page.form);
    expect(page.seen).toEqual([]);
    expect(page.sent).toHaveBeenCalledOnce();
  });

  it('waits as long as the page takes while the form is still there', () => {
    const page = show('<input name="email">');
    type(page.field('input'), 'ana@missao.test');
    press(page.form);
    later(300_000);
    page.ready();
    expect(page.seen.at(-1)).toBe('change ana@missao.test');
    expect(page.sent).toHaveBeenCalledOnce();
  });
});

describe('takeOverForm, when the page created the form again', () => {
  /** What was typed and sent in the first form, now gone, and the one in its place. */
  function replace(before: string, after: string) {
    const gone = show(before);
    type(gone.field('input, textarea'), 'escrito cedo');
    press(gone.form);
    gone.remove();
    return show(after);
  }

  it('finds the fields by name, whatever else changed around them', () => {
    const page = replace('<input name="user_name">', '<p>Olá</p><input name="user_name"><input>');
    page.ready();
    expect(page.field('input').value).toBe('escrito cedo');
    expect(page.sent).toHaveBeenCalledOnce();
  });

  it.each([
    ['another form', '<input name="email">', '<input name="email"><input name="amount">', true],
    ['a form without that field', '<input name="email">', '<input name="amount">', false],
    ['a field of another kind', '<input name="bio">', '<textarea name="bio"></textarea>', false],
    ['fields without a name of ours', '<input id="_R_1_">', '<input id="_R_1_">', false],
  ])('never sends %s', (_case, before, after, keepsText) => {
    const page = replace(before, after);
    page.ready();
    expect(page.sent).not.toHaveBeenCalled();
    expect(page.field('input, textarea').value).toBe(keepsText ? 'escrito cedo' : '');
  });

  it('never sends the form without a choice that could not be found again', () => {
    const fields = '<input name="kind" type="radio" value="a"><input name="kind" type="radio">';
    const gone = show(fields);
    gone.field('input').click();
    press(gone.form);
    gone.remove();
    const page = show(fields);
    page.ready();
    expect(page.sent).not.toHaveBeenCalled();
  });

  it('never sends a form it cannot recognize, even when nothing was typed', () => {
    const gone = show('<input id="_R_1_">');
    press(gone.form);
    gone.remove();
    const page = show('<input id="_R_1_">');
    page.ready();
    expect(page.sent).not.toHaveBeenCalled();
  });

  it('forgets it after exactly one minute', () => {
    const page = replace('<input name="email">', '<input name="email">');
    later(60_000);
    page.ready();
    expect(page.field('input').value).toBe('');
    expect(page.sent).not.toHaveBeenCalled();
  });

  it('forgets it on another page', () => {
    const page = replace('<input name="email">', '<input name="email">');
    window.history.replaceState(null, '', '/login');
    page.ready();
    expect(page.field('input').value).toBe('');
    expect(page.sent).not.toHaveBeenCalled();
  });
});
