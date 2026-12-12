import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Screens and client helpers that already lived in tests/unit before the suite was split.
 * New client tests go in tests/frontend. New server tests go in tests/backend.
 * Anything left under tests/unit is server-side, including the frozen self-check.
 */
const frontendUnit = [
  'tests/unit/cardFace.test.ts',
  'tests/unit/cardFacePreview.test.ts',
  'tests/unit/cardFacePreview.test.tsx',
  'tests/unit/cardFields.test.ts',
  'tests/unit/features.test.ts',
  'tests/unit/feedbackPrompt.test.ts',
  'tests/unit/mentionTrigger.test.ts',
  'tests/unit/metadata.test.ts',
  'tests/unit/nav.test.ts',
  'tests/unit/noteHtml.test.ts',
  'tests/unit/punctuality.test.ts',
  'tests/unit/smsParse.test.ts',
  'tests/unit/smsInboxFilter.test.ts',
  'tests/unit/smsInboxPerm.test.ts',
  'tests/unit/smsInboxMock.test.ts',
];

const alias = { '@': path.resolve(root, 'src') };

function project(name: 'backend' | 'frontend', include: string[], exclude?: string[]) {
  return {
    resolve: { alias },
    test: {
      name,
      environment: 'node' as const,
      include,
      exclude,
      // scripts/self-check.mjs is one backend case and walks the whole tree.
      testTimeout: name === 'backend' ? 120_000 : 15_000,
    },
  };
}

export default defineConfig({
  test: {
    projects: [
      project(
        'backend',
        ['tests/backend/**/*.test.ts', 'tests/unit/**/*.test.ts'],
        [...frontendUnit, 'tests/unit/**/*.test.tsx'],
      ),
      project('frontend', ['tests/frontend/**/*.test.ts', 'tests/frontend/**/*.test.tsx', ...frontendUnit]),
    ],
  },
});
