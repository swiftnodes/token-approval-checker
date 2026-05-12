/**
 * Approval scanner.
 *
 * Algorithm:
 *   1. Query `Approval(owner=address, spender, value)` event logs across a
 *      lookback window.
 *   2. For each (token, spender) pair, the LATEST event wins (a later approval
 *      overrides earlier ones). value=0 means revoked.
 *   3. Filter out revoked / zero approvals.
 *   4. Read token metadata + current decimals.
 *   5. Optionally read the contract's current `allowance` to verify it's still
 *      active (Approval events don't catch on-chain consumption via transferFrom).
 */
import { createPublicClient, http, parseAbiItem, formatUnits, getAddress, pad } from "viem";
import { CHAINS, rpcUrlFor } from "./chains.js";

const APPROVAL_EVENT = parseAbiItem(
  "event Approval(address indexed owner, address indexed spender, uint256 value)"
);
const ERC20_ABI = [
  parseAbiItem("function symbol() view returns (string)"),
  parseAbiItem("function decimals() view returns (uint8)"),
  parseAbiItem("function name() view returns (string)"),
  parseAbiItem("function allowance(address,address) view returns (uint256)"),
];

// 2^256 - 1 (commonly used as the "unlimited" allowance value)
const MAX_UINT = (1n << 256n) - 1n;
// We treat anything > 10^60 as "effectively unlimited" (real ERC-20 supplies are typically much lower).
const EFFECTIVELY_UNLIMITED = 10n ** 60n;

const BATCH = 5_000n;

async function fetchApprovalsForChain(chainCfg, address, opts) {
  const client = createPublicClient({ chain: chainCfg.viem, transport: http(rpcUrlFor(chainCfg.slug)) });
  const tip = await client.getBlockNumber();
  const lookback = opts.blocks ?? chainCfg.defaultLookback;
  const fromBlock = tip > lookback ? tip - lookback : 0n;

  // Pad address to topic (32 bytes, zero-prefixed)
  const ownerTopic = pad(address, { size: 32 });

  // Gather logs in batches to respect provider getLogs window limits.
  const latestByPair = new Map();  // key = `${token}:${spender}` => log
  let from = fromBlock;
  while (from <= tip) {
    const to = from + BATCH - 1n > tip ? tip : from + BATCH - 1n;
    try {
      const logs = await client.getLogs({
        event: APPROVAL_EVENT,
        args: { owner: address },
        fromBlock: from,
        toBlock: to,
      });
      for (const log of logs) {
        const key = `${log.address.toLowerCase()}:${log.args.spender.toLowerCase()}`;
        const existing = latestByPair.get(key);
        if (!existing || log.blockNumber > existing.blockNumber || (log.blockNumber === existing.blockNumber && log.logIndex > existing.logIndex)) {
          latestByPair.set(key, log);
        }
      }
    } catch (err) {
      return { chain: chainCfg.viem.name, slug: chainCfg.slug, error: err.message?.slice(0, 100) ?? "error", approvals: [] };
    }
    from = to + 1n;
  }

  // Filter out revoked
  const active = [...latestByPair.values()].filter((log) => log.args.value > 0n);

  // Fetch metadata for each unique token and verify current allowance
  const tokens = [...new Set(active.map((l) => l.address.toLowerCase()))];
  const meta = new Map();
  await Promise.all(tokens.map(async (tokenAddr) => {
    try {
      const [symbol, decimals] = await Promise.all([
        client.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: "symbol" }).catch(() => "???"),
        client.readContract({ address: tokenAddr, abi: ERC20_ABI, functionName: "decimals" }).catch(() => 18),
      ]);
      meta.set(tokenAddr, { symbol, decimals });
    } catch {}
  }));

  // Verify current on-chain allowance for each (filters out approvals already consumed)
  const verified = [];
  await Promise.all(active.map(async (log) => {
    try {
      const current = await client.readContract({
        address: log.address,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [address, log.args.spender],
      });
      if (current > 0n) {
        const m = meta.get(log.address.toLowerCase()) ?? { symbol: "???", decimals: 18 };
        verified.push({
          token: getAddress(log.address),
          spender: getAddress(log.args.spender),
          symbol: m.symbol,
          decimals: m.decimals,
          currentAllowance: current,
          isUnlimited: current >= EFFECTIVELY_UNLIMITED,
          lastApprovalBlock: Number(log.blockNumber),
          lastApprovalTx: log.transactionHash,
        });
      }
    } catch {}
  }));

  verified.sort((a, b) => {
    if (a.isUnlimited !== b.isUnlimited) return a.isUnlimited ? -1 : 1;
    return Number(b.currentAllowance - a.currentAllowance);
  });

  return {
    chain: chainCfg.viem.name,
    slug: chainCfg.slug,
    explorer: chainCfg.explorer,
    blocksScanned: tip - fromBlock,
    fromBlock: Number(fromBlock),
    toBlock: Number(tip),
    approvals: verified,
    error: null,
  };
}

export async function scanAllApprovals(address, opts = {}) {
  return Promise.all(CHAINS.map((c) => fetchApprovalsForChain(c, address, opts)));
}

export { MAX_UINT, EFFECTIVELY_UNLIMITED };
