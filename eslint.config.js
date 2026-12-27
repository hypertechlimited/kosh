import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';

// Kosh-local rule: an empty catch block is only acceptable when it carries a
// substantive comment (>= 8 chars) justifying why the error is swallowed
// (best-effort storage, clipboard, cleanup, fall-through-to-fallback, ...).
// This is stricter than core `no-empty`, which silently accepts ANY comment.
const koshPlugin = {
  rules: {
    'require-catch-justification': {
      meta: {
        type: 'suggestion',
        docs: { description: 'Require a substantive justification comment in empty catch blocks' },
      },
      create(context) {
        return {
          CatchClause(node) {
            if (node.body.body.length > 0) return;
            const comments = context.sourceCode.getCommentsInside(node.body);
            const justification = comments.map((c) => c.value.trim()).join(' ');
            if (justification.length < 8) {
              context.report({
                node,
                message:
                  'Empty catch blocks must handle the error or include a substantive comment justifying the swallow.',
              });
            }
          },
        };
      },
    },
  },
};

export default [
  {
    ignores: ['dist/', 'node_modules/'],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          plugins: [['@babel/plugin-syntax-typescript', { isTSX: true, allExtensions: true }]],
        },
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
      globals: { ...globals.browser },
    },
    plugins: {
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
      kosh: koshPlugin,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.configs.recommended.rules,
      'no-empty': ['error', { allowEmptyCatch: false }],
      'kosh/require-catch-justification': 'error',
      'no-undef': 'off',
      'no-unused-vars': 'off',
    },
  },
  {
    files: ['server.ts'],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          plugins: [['@babel/plugin-syntax-typescript', { isTSX: false, allExtensions: true }]],
        },
        sourceType: 'module',
      },
      globals: { ...globals.node },
    },
    plugins: {
      kosh: koshPlugin,
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: false }],
      'kosh/require-catch-justification': 'error',
      'no-undef': 'off',
      'no-unused-vars': 'off',
    },
  },
  {
    files: ['scripts/**/*.{js,mjs}'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node },
    },
    plugins: {
      kosh: koshPlugin,
    },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: false }],
      'kosh/require-catch-justification': 'error',
    },
  },
];
