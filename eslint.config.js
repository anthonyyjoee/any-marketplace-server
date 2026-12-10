import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import { importX } from 'eslint-plugin-import-x';
import n from 'eslint-plugin-n';
import globals from 'globals';
import { configs as tsConfigs } from 'typescript-eslint';

const crossModuleRelative = {
  group: ['../*'],
  message: 'Import other modules with `@/modules/<name>/<name>.service`.',
};

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'src/generated/'] },
  js.configs.recommended,
  tsConfigs.recommendedTypeChecked,
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: { allowDefaultProject: ['*.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { boundaries, n },
    settings: {
      'import-x/resolver': { typescript: true, node: true },
      'import/resolver': { typescript: true, node: true },
      'import-x/internal-regex': '^@(test)?/',
      'boundaries/elements': [
        { type: 'module', pattern: 'src/modules/*', capture: ['module'] },
        // Everything else in src (lib, jobs, providers, config, …), so it is checked too.
        { type: 'shared', pattern: 'src/*' },
      ],
      'boundaries/files': [{ pattern: 'src/modules/*/*.repository.ts', category: 'repository' }],
    },
    rules: {
      // Imports
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index']],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import-x/no-duplicates': 'error',
      'import-x/no-default-export': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports' },
      ],

      // Architecture: a module reaches another module's data only through its service.
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          policies: [
            {
              disallow: { to: { file: { categories: 'repository' } } },
              message:
                "Only its own module may import a repository. Call the other module's service instead.",
            },
            {
              from: { element: { type: 'module' } },
              allow: {
                to: {
                  file: { categories: 'repository' },
                  element: {
                    type: 'module',
                    captured: { module: '{{ from.element.captured.module }}' },
                  },
                },
              },
            },
          ],
        },
      ],
      'n/no-process-env': 'error',

      // Types and safety
      'no-restricted-syntax': [
        'error',
        { selector: 'TSEnumDeclaration', message: 'Use a string union or an `as const` object.' },
      ],
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // Express recognises error handlers by their 4 parameters, so `_next` must stay.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],

      // Logging goes through pino (`logger` / `req.log`), which redacts secrets.
      'no-console': 'error',

      // Size
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // Only the config module reads the environment.
    files: ['src/config/**'],
    rules: { 'n/no-process-env': 'off' },
  },
  {
    // Modules import each other through `@/modules/<name>/…`, never relative paths.
    files: ['src/modules/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [crossModuleRelative] }],
    },
  },
  {
    // Services hold business rules and never see HTTP. (Repeats the pattern above:
    // a later block replaces a rule's options instead of merging them.)
    files: ['src/**/*.service.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'express', message: 'Services must not depend on Express.' }],
          patterns: [crossModuleRelative],
        },
      ],
    },
  },
  {
    // Tooling config files need default exports and read the environment.
    files: ['*.config.js', '*.config.ts'],
    rules: { 'import-x/no-default-export': 'off', 'n/no-process-env': 'off' },
  },
  {
    // Test helpers and integration tests read the keys the integration config takes from the
    // local Supabase stack.
    files: ['test/**', '**/*.int.test.ts'],
    rules: { 'n/no-process-env': 'off' },
  },
  {
    files: ['*.js'],
    extends: [tsConfigs.disableTypeChecked],
  },
  {
    // The load test: a tool script that prints its result and sets the API's variables, and a
    // k6 script, which runs in k6 (its own globals and modules), not Node.
    files: ['load/**'],
    rules: { 'no-console': 'off', 'n/no-process-env': 'off' },
  },
  {
    files: ['load/**/*.k6.js'],
    extends: [tsConfigs.disableTypeChecked],
    languageOptions: { globals: { __ENV: 'readonly' } },
    rules: {
      'import-x/no-unresolved': 'off',
      // k6 runs the default export, once per virtual user.
      'import-x/no-default-export': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
  prettier,
);
