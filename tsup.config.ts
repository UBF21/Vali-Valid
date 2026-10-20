import { defineConfig } from 'tsup';

export default defineConfig([
    {
        entry: { index: 'src/index.ts', form: 'src/form/index.ts', compat: 'src/compat/index.ts', queryparams: 'src/queryparams/index.ts', 'server-express': 'src/server/express/index.ts', 'server-fastify': 'src/server/fastify/index.ts', 'server-nest': 'src/server/nest/index.ts', 'server-node': 'src/server/node/index.ts', 'server-koa': 'src/server/koa/index.ts', 'server-hapi': 'src/server/hapi/index.ts' },
        outDir: 'dist/esm',
        format: ['esm'],
        dts: true,
        outExtension: () => ({ js: '.mjs' }),
        clean: true,
        splitting: false,
        sourcemap: true,
        treeshake: true,
    },
    {
        entry: { index: 'src/index.ts', form: 'src/form/index.ts', compat: 'src/compat/index.ts', queryparams: 'src/queryparams/index.ts', 'server-express': 'src/server/express/index.ts', 'server-fastify': 'src/server/fastify/index.ts', 'server-nest': 'src/server/nest/index.ts', 'server-node': 'src/server/node/index.ts', 'server-koa': 'src/server/koa/index.ts', 'server-hapi': 'src/server/hapi/index.ts' },
        outDir: 'dist/cjs',
        format: ['cjs'],
        dts: true,
        clean: false,
        splitting: false,
        sourcemap: true,
    },
]);
