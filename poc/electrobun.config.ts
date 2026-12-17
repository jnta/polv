export default {
  app: { name: "LiquenProbe", identifier: "dev.liquen.probe", version: "0.0.1" },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "main.ts" },
    views: { app: { entrypoint: "view.tsx" } },
    copy: { "index.html": "views/app/index.html" },
    linux: { bundleCEF: false },
  },
};
