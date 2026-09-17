#!/usr/bin/env node

import { performance } from "node:perf_hooks";
import { writeComponentManifest } from "./generate-component-manifest.mjs";
import { writeEditorMetadata } from "./generate-editor-metadata.mjs";
import { loadContracts } from "./lib/load-contracts.mjs";
import { formatDuration, heading, success } from "./lib/terminal.mjs";

heading("Distribution metadata");
const started = performance.now();
const contracts = await loadContracts();

writeComponentManifest(contracts);
writeEditorMetadata(contracts);

success(
  `Generated manifest and editor metadata for ${contracts.length} components in ` +
    formatDuration(performance.now() - started),
);
