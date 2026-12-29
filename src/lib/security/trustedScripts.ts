type Rules = {
  createScriptURL: (address: string) => string;
  createHTML: (text: string) => string;
};
type Policies = { createPolicy: (name: string, rules: Rules) => unknown };

const OUR_SCRIPTS = '/_next/static/';
/** React creates every `<script>` element from this text, so that it never runs by itself. */
const EMPTY_SCRIPT = '<script></script>';

/**
 * Trusted Types (ADR-0011): the browser refuses plain text wherever text could become code.
 * Two things still arrive as text, and only they are accepted: the address of a file of this
 * build, from the bundler, and text without any markup, such as the data for search engines.
 * Browsers without the feature skip it.
 */
export function installTextPolicy(browser: object = window) {
  const { trustedTypes } = browser as { trustedTypes?: Policies };
  trustedTypes?.createPolicy('default', {
    createScriptURL(address) {
      const { origin } = window.location;
      const url = new URL(address, origin);
      if (url.origin === origin && url.pathname.startsWith(OUR_SCRIPTS)) return address;
      throw new TypeError('This address is not one of our scripts.');
    },
    createHTML(text) {
      if (text === EMPTY_SCRIPT || !text.includes('<')) return text;
      throw new TypeError('This text has markup.');
    },
  });
}
