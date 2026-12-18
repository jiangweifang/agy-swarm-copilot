#!/usr/bin/env node
import { main } from "../dist/cli-runner.js";

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
