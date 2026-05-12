#!/usr/bin/env node
/**
 * Token approval scanner CLI.
 *
 *   approval-checker <address>                     # scan all chains
 *   approval-checker <address> --chain eth         # one chain
 *   approval-checker <address> --json              # JSON output
 *   approval-checker <address> --blocks 1000000    # custom lookback
 *   approval-checker <address> --unlimited-only    # only show "unlimited" grants
 */
import { isAddress, formatUnits } from "viem";
import { scanAllApprovals, EFFECTIVELY_UNLIMITED } from "./scan.js";

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf("--" + name);
  if (i === -1) return def;
  const v = args[i + 1];
  return v && !v.startsWith("--") ? v : true;
};
const positional = args.filter((a) => !a.startsWith("--"));

if (positional.length === 0 || args.includes("--help")) {
  console.log(`Usage:
  approval-checker <address> [options]

Options:
  --chain <slug>          Scan only one chain (eth, base, polygon, etc.)
  --blocks <n>            Lookback window in blocks (default per-chain ~1-2 years)
  --json                  Output JSON
  --unlimited-only        Hide everything that's not effectively unlimited
  --help                  Show this help
`);
  process.exit(positional.length === 0 ? 1 : 0);
}

const address = positional[0];
if (!isAddress(address)) {
  console.error(`Error: "${address}" is not a valid EVM address.`);
  process.exit(2);
}

const chainFilter = flag("chain", null);
const blocksOverride = flag("blocks", null);
const wantJson = args.includes("--json");
const unlimitedOnly = args.includes("--unlimited-only");

const opts = blocksOverride ? { blocks: BigInt(blocksOverride) } : {};

console.error(`Scanning approvals for ${address}${chainFilter ? ` on ${chainFilter}` : ""}...`);
console.error(`(this can take 30-90s depending on chain volume)`);
console.error();

let results = await scanAllApprovals(address, opts);
if (chainFilter) results = results.filter((r) => r.slug === chainFilter);

if (wantJson) {
  console.log(JSON.stringify(results, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  process.exit(0);
}

let totalUnlimited = 0;
let totalActive = 0;

for (const r of results) {
  if (r.error) {
    console.log(`\n=== ${r.chain} === ERROR: ${r.error}`);
    continue;
  }
  const filtered = unlimitedOnly ? r.approvals.filter((a) => a.isUnlimited) : r.approvals;
  if (filtered.length === 0) continue;

  console.log(`\n=== ${r.chain} === ${filtered.length} active approval(s)`);
  for (const a of filtered) {
    const amt = a.isUnlimited
      ? "UNLIMITED"
      : `${Number(formatUnits(a.currentAllowance, a.decimals)).toLocaleString()} ${a.symbol}`;
    const flag = a.isUnlimited ? "⚠️ " : "  ";
    console.log(`  ${flag}${a.symbol.padEnd(12)} -> ${a.spender}  ${amt}`);
    console.log(`     token: ${r.explorer}/address/${a.token}`);
    console.log(`     last:  ${r.explorer}/tx/${a.lastApprovalTx}`);
    if (a.isUnlimited) totalUnlimited++;
    totalActive++;
  }
}

console.log();
console.log(`Summary: ${totalActive} active approval(s), ${totalUnlimited} effectively unlimited.`);
if (totalUnlimited > 0) {
  console.log(`\n⚠️  Unlimited approvals can drain your wallet in a single tx if the spender is compromised.`);
  console.log(`   Revoke via https://revoke.cash or directly call \`approve(spender, 0)\` on each token.`);
}
