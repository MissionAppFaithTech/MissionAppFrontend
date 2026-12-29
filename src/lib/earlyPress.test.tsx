import { act, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EARLY_PRESS_SCRIPT } from './earlyPress';

const saved = vi.fn();

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Menu
      </button>
      <button type="submit" onClick={saved}>
        Salvar
      </button>
    </>
  );
}

describe('a button pressed before the page starts', () => {
  let page: HTMLElement;
  let root: Root | undefined;
  const menu = () => page.querySelector('button')!;
  const pass = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  const start = () => act(async () => void (root = hydrateRoot(page, <Page />)));

  // The script of <head>, which runs before anything else of the page.
  beforeAll(() => void new Function(EARLY_PRESS_SCRIPT)());
  beforeEach(() => {
    vi.useFakeTimers();
    saved.mockClear();
    page = document.createElement('div');
    page.innerHTML = renderToString(<Page />);
    document.body.append(page);
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    page.remove();
    vi.runOnlyPendingTimers();
  });
  afterAll(() => void vi.useRealTimers());

  it('works once, however many times it was pressed', async () => {
    menu().click();
    await pass(300);
    menu().click();
    await pass(300);
    await start();
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'true');
  });

  it('does nothing when nobody pressed it', async () => {
    await start();
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'false');
  });

  it('never repeats a press that already worked', async () => {
    await start();
    await act(async () => menu().click());
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'true');
  });

  it('forgets a press that is too old to be expected', async () => {
    menu().click();
    await pass(11_000);
    await start();
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'false');
  });

  it('presses the button that took its place when the page creates it again', async () => {
    menu().click();
    page.innerHTML = renderToString(<Page />);
    await start();
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'true');
  });

  it('gives the new button the focus that the pressed one had', async () => {
    menu().focus();
    menu().click();
    page.innerHTML = renderToString(<Page />);
    await start();
    await pass(1000);
    expect(menu()).toHaveFocus();
  });

  it('never takes the focus from where the person is now', async () => {
    menu().focus();
    menu().click();
    page.innerHTML = renderToString(<Page />);
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    await start();
    await pass(1000);
    expect(field).toHaveFocus();
    field.remove();
  });

  it('gives no focus where the browser gave none, as Safari does with a click', async () => {
    menu().click();
    page.innerHTML = renderToString(<Page />);
    await start();
    await pass(1000);
    expect(menu()).toHaveAttribute('aria-expanded', 'true');
    expect(menu()).not.toHaveFocus();
  });

  it('presses none when it cannot tell which one took its place', async () => {
    menu().click();
    page.innerHTML = renderToString(<Page />);
    const other = document.createElement('div');
    other.innerHTML = '<button type="button">Menu</button>';
    document.body.append(other);
    await start();
    await pass(1000);
    other.remove();
    expect(menu()).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaves the buttons that send a form alone', async () => {
    page.querySelector<HTMLButtonElement>('[type="submit"]')!.click();
    await pass(100);
    await start();
    await pass(1000);
    expect(saved).not.toHaveBeenCalled();
  });
});
