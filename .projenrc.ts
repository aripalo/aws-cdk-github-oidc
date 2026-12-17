import { AlmaCdkConstructLibrary } from "@alma-cdk/construct-library";
import { cdk, github, YamlFile } from "projen";

const MAJOR_VERSION = 5;

const project = new AlmaCdkConstructLibrary({
  name: "aws-cdk-github-oidc",
  author: "Ari Palo",
  authorOrganization: false,
  authorAddress: "opensource@aripalo.com",
  description:
    "CDK constructs to use OpenID Connect for authenticating your Github Action workflow with AWS IAM",
  repositoryUrl: "https://github.com/aripalo/aws-cdk-github-oidc.git",
  keywords: [
    "cdk",
    "aws-cdk",
    "awscdk",
    "aws",
    "iam",
    "github",
    "github-actions",
    "oidc",
    "openid-connect",
  ],
  stability: cdk.Stability.EXPERIMENTAL, // or STABLE or DEPRECATED
  majorVersion: MAJOR_VERSION,
  releaseEnvironment: "production",
  releaseBranches: {
    v3: {
      majorVersion: 3,
      environment: "production",
      npmDistTag: "legacy-v3",
    },
  },
  pnpmSettings: {
    // jsii-rosetta 6.0.16 carries the stream-json fix (GHSA-528h-pc64-c93x);
    // it ages past minimumReleaseAge on its own at 2026-09-24T00:24Z.
    minimumReleaseAgeExclude: ["jsii-rosetta@6.0.16"],
    overrides: {
      // @istanbuljs/load-nyc-config is dormant; its ^3.13.1 range still resolves
      // to a js-yaml vulnerable to GHSA-2883-xcg3-v3hh.
      "js-yaml@<3.15.2": "3.15.2",
      // eslint-import-resolver-typescript@2 depends on glob@^7, which has no fix
      // for GHSA-c6wh-w8c3-cv3g; glob 14 still exports the sync() it calls.
      "glob@<9": "^14.0.6",
    },
    trustPolicyExclude: ["jsii@5.9.3", "jsii@6.0.14"],
    allowBuilds: { lefthook: true, esbuild: true, "@parcel/watcher": true },
  },
  codeCov: true,
});

project.addDevDeps(
  "@aws-cdk/integ-runner",
  "@aws-cdk/integ-tests-alpha",
  "@aws-cdk/cloud-assembly-schema",
  "lefthook",
  "tsx",
);

/**
 * Run with AWS_PROFILE=<YOUR_PROFILE> pnpm run integ:test
 */
project.setScript("integ:test", "node ./run-integ-tests.mjs");

project.setScript(
  "prepare",
  "node -e \"const fs = require('node:fs'); const { spawnSync } = require('node:child_process'); if (process.env.CI || !fs.existsSync('.git')) process.exit(0); const result = spawnSync(process.execPath, ['node_modules/lefthook/bin/index.js', 'install'], { stdio: 'inherit' }); process.exit(result.status ?? 1)\"",
);

project.setScript(
  "gitleaks:history",
  'docker run --rm -v "$PWD:/repo" -w /repo ghcr.io/gitleaks/gitleaks:latest git --verbose --config /repo/.gitleaks.toml',
);
project.setScript(
  "gitleaks:dir",
  'docker run --rm -v "$PWD:/repo" -w /repo ghcr.io/gitleaks/gitleaks:latest dir --verbose --config /repo/.gitleaks.toml',
);

const gitleaksWorkflow = project.github!.addWorkflow("gitleaks");
gitleaksWorkflow.on({
  push: {},
});
gitleaksWorkflow.addJobs({
  gitleaks: {
    runsOn: ["ubuntu-latest"],
    permissions: {
      contents: github.workflows.JobPermission.READ,
    },
    steps: [
      {
        name: "Checkout",
        uses: "actions/checkout@v7.0.1",
        with: {
          "fetch-depth": 0,
        },
      },
      {
        name: "Run gitleaks",
        uses: "gitleaks/gitleaks-action@v3.0.0",
        env: {
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}",
          GITLEAKS_CONFIG: ".gitleaks.toml",
        },
      },
    ],
  },
});

const codeqlWorkflow = project.github!.addWorkflow("codeql");
codeqlWorkflow.on({
  push: {
    branches: ["main"],
  },
  pullRequest: {},
  schedule: [{ cron: "36 4 * * 0" }],
  workflowDispatch: {},
});
codeqlWorkflow.addJobs({
  analyze: {
    name: "analyze",
    runsOn: ["ubuntu-latest"],
    permissions: {
      actions: github.workflows.JobPermission.READ,
      contents: github.workflows.JobPermission.READ,
      securityEvents: github.workflows.JobPermission.WRITE,
    },
    steps: [
      {
        name: "Checkout",
        uses: "actions/checkout@v7.0.1",
      },
      {
        name: "Initialize CodeQL",
        uses: "github/codeql-action/init@v4",
        with: {
          languages: "javascript-typescript",
          "config-file": "./.github/codeql/codeql-config.yml",
        },
      },
      {
        name: "Perform CodeQL Analysis",
        uses: "github/codeql-action/analyze@v4",
      },
    ],
  },
});

new YamlFile(project, ".github/codeql/codeql-config.yml", {
  obj: {
    "paths-ignore": ["test/integ.github-oidc.ts.snapshot"],
  },
});

project.annotateGenerated("test/integ.github-oidc.ts.snapshot/**");

project.synth();
