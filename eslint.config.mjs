import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: ['.next/**', 'out/**', 'node_modules/**', 'docs/**', 'supabase/functions/**', 'next-env.d.ts'],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*'],
              message: 'Import only from the feature public API (@/features/<feature>).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.{ts,tsx}', 'src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features', '@/features/*', '../features/*', '../../features/*'],
              message: 'core and shared layers must not import feature modules.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/*/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'next',
                'next/*',
                '@supabase/*',
                '@tanstack/*',
                '../application',
                '../application/*',
                '../infrastructure',
                '../infrastructure/*',
                '../presentation',
                '../presentation/*',
                '@/features',
                '@/features/*',
              ],
              message:
                'Domain layer must stay framework-free and independent from outer layers.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/*/application/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'next',
                'next/*',
                '@supabase/*',
                '../infrastructure',
                '../infrastructure/*',
                '../presentation',
                '../presentation/*',
                '@/features/*/*',
              ],
              message:
                'Application layer may depend only on domain contracts and feature public APIs.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/*/infrastructure/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'next',
                'next/*',
                '../presentation',
                '../presentation/*',
                '@/features/*/*',
              ],
              message: 'Infrastructure layer must not import React, Next, or presentation.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/*/presentation/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../infrastructure',
                '../infrastructure/*',
                '@/features/*/*',
              ],
              message:
                'Presentation layer must not import infrastructure directly; inject via composition root.',
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
