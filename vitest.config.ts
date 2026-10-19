import { coverageConfigDefaults, configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
        // Default excludes don't know about nested git worktrees (e.g. .worktrees/<branch>/),
        // which live inside this repo's root — without this, running tests from the main
        // checkout also discovers and double-runs every test file inside any active worktree.
        exclude: [...configDefaults.exclude, '**/.worktrees/**'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'lcov'],
            thresholds: {
                lines: 95,
                functions: 95,
                branches: 90,
                statements: 95,
            },
            // Default excludes (dist/**, *.config.*, __tests__/**, etc.) must be kept —
            // an exclude array replaces them entirely instead of extending them.
            exclude: [...coverageConfigDefaults.exclude, 'src/compat/**', 'examples/**'],
        },
    },
});
