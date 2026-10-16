import { coverageConfigDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
        coverage: {
            provider: 'v8',
            reporter: ['text', 'lcov'],
            thresholds: {
                lines: 90,
                functions: 90,
                branches: 85,
                statements: 90,
            },
            // Default excludes (dist/**, *.config.*, __tests__/**, etc.) must be kept —
            // an exclude array replaces them entirely instead of extending them.
            exclude: [...coverageConfigDefaults.exclude, 'src/compat/**', 'examples/**'],
        },
    },
});
