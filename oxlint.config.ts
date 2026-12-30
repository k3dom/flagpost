import { recommended } from '@effect/tsgo/oxlint-presets'
import { defineConfig } from 'oxlint'

export default defineConfig({
  ignorePatterns: ['.output', '.wxt'],
  options: {
    denyWarnings: true,
    reportUnusedDisableDirectives: 'deny',
    typeAware: true,
    typeCheck: true,
  },
  // Replaces oxlint's default plugin set rather than adding to it, so the
  // defaults (unicorn, typescript, oxc) have to be repeated here.
  plugins: ['unicorn', 'typescript', 'oxc', 'import', 'vitest', 'effecttsgo'],
  categories: {
    correctness: 'error',
    suspicious: 'error',
    perf: 'error',
  },
  rules: {
    'eslint/array-callback-return': 'error',
    'eslint/curly': ['error', 'all'],
    'eslint/eqeqeq': ['error', 'always', { null: 'ignore' }],
    'eslint/no-case-declarations': 'error',
    'eslint/no-console': 'error',
    'eslint/no-nested-ternary': 'error',
    'eslint/no-promise-executor-return': 'error',
    'eslint/no-template-curly-in-string': 'error',
    'eslint/prefer-const': 'error',
    'import/no-cycle': 'error',
    'oxc/no-barrel-file': 'error',
    'typescript/ban-ts-comment': 'error',
    'typescript/no-import-type-side-effects': 'error',
    'typescript/no-unsafe-argument': 'error',
    'typescript/no-unsafe-assignment': 'error',
    'typescript/no-unsafe-call': 'error',
    'typescript/no-unsafe-function-type': 'error',
    'typescript/no-unsafe-member-access': 'error',
    'typescript/no-unsafe-return': 'error',
    'typescript/switch-exhaustiveness-check': 'error',
    'unicorn/no-abusive-eslint-disable': 'error',
    'unicorn/prefer-node-protocol': 'error',

    // `@effect/vitest` hands a `layer` block its own `it`, so every test in
    // one shadows the imported name.
    'eslint/no-shadow': ['error', { allow: ['it'] }],
    'eslint/no-underscore-dangle': ['error', { allow: ['_tag'] }],
    // Stylesheets are imported for their side effect.
    'import/no-unassigned-import': 'off',
    'typescript/no-unsafe-class-instance-assignment': 'off',
    // 0 and NaN are falsy, so `if (count)` hides them.
    'typescript/strict-boolean-expressions': [
      'error',
      {
        allowNumber: false,
        allowNullableBoolean: true,
        allowNullableString: true,
        allowAny: true,
      },
    ],
    'unicorn/no-array-sort': 'off',

    ...recommended.rules,

    'effecttsgo/crypto-random-uuid-in-effect': 'error',
    'effecttsgo/extends-native-error': 'error',
    'effecttsgo/for-loop-push-to-for-each': 'error',
    'effecttsgo/global-console-in-effect': 'error',
    'effecttsgo/global-date-in-effect': 'error',
    'effecttsgo/global-fetch-in-effect': 'error',
    'effecttsgo/global-random-in-effect': 'error',
    'effecttsgo/global-timers-in-effect': 'error',
    'effecttsgo/instance-of-schema': 'error',
    'effecttsgo/no-static-layer-on-service': 'error',
    'effecttsgo/prefer-schema-tagged-error': 'error',
    'effecttsgo/process-env-in-effect': 'error',
    'effecttsgo/service-not-as-class': 'error',

    // Effect ships these off, but the categories above turn them on.
    'effecttsgo/any-unknown-in-error-context': 'off',
    'effecttsgo/effect-try-without-catch': 'off',
    'effecttsgo/strict-effect-provide': 'off',

    // These flag code outside Effect too, where WXT, Playwright and Node expect
    // plain JavaScript.
    'effecttsgo/async-function': 'off',
    'effecttsgo/crypto-random-uuid': 'off',
    'effecttsgo/global-console': 'off',
    'effecttsgo/global-date': 'off',
    'effecttsgo/global-fetch': 'off',
    'effecttsgo/global-random': 'off',
    'effecttsgo/global-timers': 'off',
    'effecttsgo/new-promise': 'off',
    'effecttsgo/node-builtin-import': 'off',
    'effecttsgo/prefer-schema-over-json': 'off',
    'effecttsgo/process-env': 'off',
    'effecttsgo/schema-sync': 'off',

    // `decodeUnknown*` marks input that arrives untyped, even where its static
    // type fits the schema.
    'effecttsgo/prefer-typed-schema-decoder': 'off',
    // No decoded input here carries `NaN` or `Infinity`.
    'effecttsgo/schema-number': 'off',
    // A tagged schema class is already kept apart from others by its `_tag`.
    'effecttsgo/schema-class-missing-brand': 'off',
    // The exact version pin guards against breaking changes.
    'effecttsgo/unstable-api-usage': 'off',
    'effecttsgo/experimental-api-usage': 'off',

    // Reads the `return yield*` that `missing-return-yield-star` asks for as
    // returning a value.
    'typescript/consistent-return': 'off',
  },
  overrides: [
    {
      files: ['test/**'],
      rules: {
        'typescript/no-unsafe-type-assertion': 'off',
        'typescript/no-unsafe-assignment': 'off',
        'effecttsgo/multiple-effect-provide': 'off',
        // Count the `@effect/vitest/utils` helpers as assertions alongside
        // Vitest's own.
        'vitest/expect-expect': [
          'error',
          {
            assertFunctionNames: [
              'expect',
              'assert*',
              'deepStrictEqual',
              'strictEqual',
            ],
          },
        ],
      },
    },
  ],
})
