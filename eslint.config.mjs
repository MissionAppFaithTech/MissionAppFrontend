import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import pluginQuery from '@tanstack/eslint-plugin-query';

/** ADR-0011: ways to turn text into HTML that no React rule covers. */
const TEXT_AS_HTML = [
  {
    selector: 'AssignmentExpression > MemberExpression.left[property.name=/^(inner|outer)HTML$/]',
    message: 'Text never becomes HTML (ADR-0011): render it with React.',
  },
  {
    selector:
      'CallExpression[callee.property.name=/^(insertAdjacentHTML|createContextualFragment|parseFromString|setHTMLUnsafe)$/]',
    message: 'Text never becomes HTML (ADR-0011): render it with React.',
  },
  {
    selector: "CallExpression[callee.object.name='document'][callee.property.name=/^write(ln)?$/]",
    message: 'Text never becomes HTML (ADR-0011): render it with React.',
  },
];

/** JavaScript only knows the scheme after the page is drawn: a dark page would start light. */
const MODE_IN_JAVASCRIPT = {
  selector: "MemberExpression[property.name='mode'][object.property.name='palette']",
  message: 'Use byScheme (@/theme/byScheme), which lets CSS choose the value.',
};

/**
 * Next.js ESLint flat config.
 * `settings.react.version` bypasses eslint-plugin-react auto-detect, which
 * crashes on ESLint 10 (`context.getFilename` removed).
 */
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // ADR-0002: query keys, stable query clients and other TanStack Query rules.
  ...pluginQuery.configs['flat/recommended'],
  {
    settings: {
      react: {
        version: '19',
      },
    },
    rules: {
      // React Hook Form `watch()` — known React Compiler false positive
      'react-hooks/incompatible-library': 'off',

      // Prevenção de código morto e variáveis não utilizadas
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-unreachable': 'error',
      'no-unused-expressions': 'error',
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-duplicate-imports': 'error',

      // Prevenção de código depreciado e duplicidades de importação
      'import/no-deprecated': 'error',
      'import/no-duplicates': 'error',

      // Promise.all abandons the other operations at the first failure
      'no-restricted-properties': [
        'error',
        {
          object: 'Promise',
          property: 'all',
          message: 'Use settleAll (@/lib/settleAll), which waits for every operation.',
        },
      ],
    },
  },
  {
    // ADR-0011: text never becomes HTML or code. Exceptions are named line by line.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'react/no-danger': 'error',
      'no-restricted-syntax': ['error', ...TEXT_AS_HTML, MODE_IN_JAVASCRIPT],
    },
  },
  {
    // A plain form loses what is typed before the page loads, and the browser may send it.
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx', 'src/components/common/SiteForm.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        // This block replaces the rule for these files, so it repeats the other one.
        ...TEXT_AS_HTML,
        MODE_IN_JAVASCRIPT,
        {
          selector:
            "JSXOpeningElement[name.name='form'], JSXAttribute[name.name='component'][value.value='form']",
          message: 'Use SiteForm (@/components/common/SiteForm).',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Prevenção estrita de código depreciado no código fonte do projeto
      '@typescript-eslint/no-deprecated': 'error',
    },
  },
  {
    // ADR-0003: Zustand stores are client state. A module-level store written on
    // the server would leak one user's data into another request, so server code
    // never imports them.
    files: [
      'src/app/api/**/*.{ts,tsx}',
      'src/app/actions/**/*.{ts,tsx}',
      'src/proxy.ts',
      'src/lib/api/**/*.{ts,tsx}',
      'src/lib/server/**/*.{ts,tsx}',
    ],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/stores/*', '**/stores/*'],
              message:
                'Server code must not import Zustand stores (ADR-0003): they are client state.',
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'pnpm-lock.yaml',
    'scripts/**',
    '.stryker-tmp/**',
    'coverage/**',
    '.scannerwork/**',
    '.sonar-cache/**',
    '.claude/**',
    'reports/**',
    'playwright-report/**',
    'playwright-report-real/**',
    'test-results/**',
  ]),
]);

export default eslintConfig;
