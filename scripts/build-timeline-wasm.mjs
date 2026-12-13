import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const result = spawnSync(process.env.RUSTC || "rustc", [
  "--edition=2021", "--target=wasm32-unknown-unknown", "--crate-type=cdylib",
  "-C", "opt-level=3", "-C", "panic=abort", "-C", "strip=symbols",
  "-C", "link-arg=-zstack-size=65536",
  "native/timeline/lib.rs", "-o", "public/timeline.wasm",
], { cwd: root, stdio: "inherit" });
if (result.error) console.error("Could not start rustc. Install Rust and run rustup target add wasm32-unknown-unknown.", result.error.message);
process.exitCode = result.status ?? 1;
