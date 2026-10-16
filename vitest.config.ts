import { coverageConfigDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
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
