/**
 * Architectural rules (docs/ENGINEERING_STANDARDS.md §2, docs/adr/0001 §2). Violations fail CI.
 * @type {import('dependency-cruiser').IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'Circular dependencies make modules impossible to reason about and test in isolation.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      severity: 'error',
      comment: 'Dead source files rot. Delete them or wire them in.',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '(^|/)vitest(\\.mutation)?\\.config\\.ts$',
          '(^|/)test/',
          '\\.test\\.ts$',
          '(^|/)scripts/',
        ],
      },
      to: {},
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: 'Domain code must not depend on application, infrastructure or interface layers.',
      from: { path: '^(apps|packages)/[^/]+/src/domain/' },
      to: { path: '^(apps|packages)/[^/]+/src/(application|infrastructure|interface)/' },
    },
    {
      name: 'application-not-infrastructure',
      severity: 'error',
      comment: 'Use cases depend on ports, never on concrete adapters.',
      from: { path: '^(apps|packages)/[^/]+/src/application/' },
      to: { path: '^(apps|packages)/[^/]+/src/(infrastructure|interface)/' },
    },
    {
      name: 'packages-not-apps',
      severity: 'error',
      comment: 'Shared packages never depend on a deployable app.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'only-public-api-across-packages',
      severity: 'error',
      comment:
        'Import other packages through their package name (public index), never their internals.',
      from: { path: '^(apps|packages)/([^/]+)/' },
      to: {
        path: '^(apps|packages)/([^/]+)/src/',
        pathNot: [
          '^$1/$2/',
          // Public entry points: the package index and its `./testing` test-support subpath.
          '^packages/[^/]+/src/(testing/)?index\\.ts$',
          // The domain's dependency-free contract: closed lists, limits, the estimator.
          '^packages/domain/src/contract\\.ts$',
        ],
      },
    },
    {
      name: 'browser-ui-through-ports',
      severity: 'error',
      comment:
        'The browser apps (apps/liff, apps/staff): pages see the API and LIFF only as port types; ' +
        'main.tsx, the composition root, picks the adapters (ADR 0002, ADR 0003).',
      from: { path: '^apps/(liff|staff)/src/ui/', pathNot: '\\.test\\.tsx?$' },
      to: {
        path: '^apps/(liff|staff)/src/infrastructure/',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'browser-mocks-only-from-main',
      severity: 'error',
      comment:
        'The LIFF and API mocks load only from main.tsx, behind the build-time VITE_LIFF_MOCK ' +
        'check, so a production bundle never contains them.',
      from: {
        path: '^apps/(liff|staff)/src/',
        pathNot: ['^apps/(liff|staff)/src/main\\.tsx$', '\\.test\\.tsx?$'],
      },
      to: { path: '^apps/(liff|staff)/src/infrastructure/mock-[^/]+\\.ts$' },
    },
    {
      name: 'not-to-dev-dep',
      severity: 'error',
      comment: 'Production code must not import devDependencies.',
      // src/testing/ holds test-support entry points (exported as `<pkg>/testing`).
      from: {
        path: '^(apps|packages)/[^/]+/src/',
        pathNot: ['\\.test\\.tsx?$', '^(apps|packages)/[^/]+/src/testing/'],
      },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'no-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-deprecated-core',
      severity: 'error',
      from: {},
      to: {
        dependencyTypes: ['core'],
        path: '^(punycode|domain|constants|sys|_linklist|_stream_wrap)$',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|coverage|node_modules|\\.next)/|(^|/)next-env\\.d\\.ts$' },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@je-solar/source', 'import', 'types', 'default'],
      mainFields: ['module', 'main', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.json'],
    },
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
};
