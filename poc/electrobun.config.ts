export default {
  app: { name: "PolvProbe", identifier: "dev.polv.probe", version: "0.0.1" },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "main.ts" },
    views: { app: { entrypoint: "view.tsx" } },
    copy: { "index.html": "views/app/index.html" },
    linux: { bundleCEF: false },
  },
};
