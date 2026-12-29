/**
 * Inline script for `<head>`. The server's HTML shows buttons before React attaches to
 * them, and a press made then has no effect. This waits for that button, for up to ten
 * seconds, and presses it once. Later than that, a menu that opens by itself would only
 * surprise the person. Buttons that send a form belong to `earlyInput.ts`.
 *
 * The page may create the button again: then the only one with the same name takes its
 * place, with the focus it had, and with several alike none is pressed.
 *
 * React marks each element it attached to with a `__reactProps$…` key. If that name ever
 * changes, an early press goes back to having no effect, and the tests say so.
 * Fully static: nothing is interpolated into executable code.
 */
export const EARLY_PRESS_SCRIPT = `(function(){var waiting;function ready(button){return Object.keys(button).some(function(key){return key.indexOf('__reactProps$')===0})}function name(button){return button.getAttribute('aria-label')||button.textContent.trim()}function current(button,label){if(button.isConnected)return button;var same=[].filter.call(document.querySelectorAll('button'),function(other){return name(other)===label});return label&&same.length===1?same[0]:null}document.addEventListener('click',function(event){var button=event.target.closest&&event.target.closest('button');if(!button||button.type==='submit'||ready(button))return;clearInterval(waiting);var end=Date.now()+10000,seen=false,label=name(button),focused=document.activeElement===button;setTimeout(function(){if(ready(button))return;clearInterval(waiting);waiting=setInterval(function(){if(Date.now()>end)return clearInterval(waiting);button=current(button,label)||button;if(!button.isConnected||!ready(button))return;if(!seen){seen=true;return}clearInterval(waiting);if(focused&&document.activeElement===document.body)button.focus({preventScroll:true});button.click()},50)})},true)})();`;
