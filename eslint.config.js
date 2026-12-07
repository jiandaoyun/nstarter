const js = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const javascript = require('eslint-config-nstarter');
const typescript = require('eslint-config-nstarter/typescript');
const globals = require('globals');
const tseslint = require('typescript-eslint');

module.exports = defineConfig([
    {
        ignores: [
            'ci/**/*.js',
            'docs/**',
            '.build/**',
            '.nx/**',
            '**/build/**',
            '**/coverage/**',
            '**/dist/**',
            '**/lint/**',
            '**/test/**',
            '**/typings/**',
        ],
    },
    ...javascript,
    ...typescript,
    {
        files: ['eslint.config.js'],
        languageOptions: {
            sourceType: 'commonjs',
            globals: globals.node,
        },
    },
    {
        languageOptions: {
            globals: {
                ...globals.nodeBuiltin,
                Constructor: 'readonly',
                NodeJS: 'readonly',
            },
        },
    },
    {
        files: ['**/*.{ts,tsx,mts,cts}'],
        languageOptions: {
            parserOptions: {
                tsconfigRootDir: __dirname,
            },
        },
    },
    {
        files: ['cli/**', 'tools/circular/**'],
        languageOptions: {
            globals: {
                Callback: 'readonly',
            },
        },
    },
    {
        files: ['cli/**'],
        rules: {
            'max-lines-per-function': 'off',
            'no-console': 'error',
        },
    },
    {
        files: ['packages/plugin-lock/src/**/*.ts'],
        extends: [js.configs.recommended, tseslint.configs.recommended],
        rules: {
            '@stylistic/member-delimiter-style': 'error',
            '@typescript-eslint/no-unused-vars': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
]);
