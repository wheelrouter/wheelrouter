import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";

type NitroManifest = {
  commands?: {
    preview?: unknown;
  };
  framework?: {
    name?: unknown;
  };
  preset?: unknown;
  publicDir?: unknown;
  serverEntry?: unknown;
};

const requiredFiles = [
  ".output/nitro.json",
  ".output/server/index.mjs",
];

const failures: Array<string> = [];
let nitroManifest: NitroManifest | null = null;

try {
  nitroManifest = JSON.parse(
    readFileSync(".output/nitro.json", "utf8"),
  ) as NitroManifest;
} catch (error) {
  failures.push(
    `.output/nitro.json should be valid JSON: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}

for (const file of requiredFiles) {
  if (!existsSync(file)) {
    failures.push(`${file} is missing. Run vite build before this check.`);
    continue;
  }

  if (!statSync(file).isFile()) {
    failures.push(`${file} should be a file.`);
  }
}

if (nitroManifest) {
  if (nitroManifest.preset !== "node-server") {
    failures.push(".output/nitro.json should declare preset node-server.");
  }

  if (nitroManifest.framework?.name !== "nitro") {
    failures.push(".output/nitro.json should declare framework.name nitro.");
  }

  if (nitroManifest.serverEntry !== "server/index.mjs") {
    failures.push(".output/nitro.json should point serverEntry at server/index.mjs.");
  }

  if (nitroManifest.publicDir !== "public") {
    failures.push(".output/nitro.json should point publicDir at public.");
  }

  if (nitroManifest.commands?.preview !== "node ./server/index.mjs") {
    failures.push(".output/nitro.json should expose node ./server/index.mjs preview command.");
  }
}

if (!existsSync(".output/public/assets")) {
  failures.push(".output/public/assets is missing.");
} else {
  const assetCount = readdirSync(".output/public/assets").filter((entry) =>
    /\.(css|js|woff2?)$/.test(entry),
  ).length;

  if (assetCount < 1) {
    failures.push(".output/public/assets should include built CSS/JS/font assets.");
  }
}

if (failures.length > 0) {
  console.error("Production build artifact check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      object: "production_build_artifact_check",
      nitro_manifest: {
        framework: nitroManifest?.framework?.name ?? null,
        preset: nitroManifest?.preset ?? null,
        preview_command: nitroManifest?.commands?.preview ?? null,
        public_dir: nitroManifest?.publicDir ?? null,
        server_entry: nitroManifest?.serverEntry ?? null,
      },
      public_assets_present: true,
      required_files: requiredFiles,
      status: "passed",
    },
    null,
    2,
  ),
);
