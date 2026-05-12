import "dotenv/config";
import {
  mainnet, base, arbitrum, optimism, polygon, bsc, avalanche,
  scroll, linea, zksync, blast, mantle,
} from "viem/chains";

const KEY = process.env.SWIFTNODES_API_KEY || "YOUR_KEY";
const sn = (slug) => `https://rpc.swiftnodes.io/rpc/${slug}?key=${KEY}`;

// Default search window per chain (in blocks). Tuned for ~1-2 years of history
// on each chain at typical block times. Override per-chain or via --blocks.
export const CHAINS = [
  { viem: mainnet,   slug: "eth",      defaultLookback: 2_500_000n,   explorer: "https://etherscan.io" },
  { viem: base,      slug: "base",     defaultLookback: 15_000_000n,  explorer: "https://basescan.org" },
  { viem: arbitrum,  slug: "arbitrum", defaultLookback: 50_000_000n,  explorer: "https://arbiscan.io" },
  { viem: optimism,  slug: "optimism", defaultLookback: 15_000_000n,  explorer: "https://optimistic.etherscan.io" },
  { viem: polygon,   slug: "polygon",  defaultLookback: 15_000_000n,  explorer: "https://polygonscan.com" },
  { viem: bsc,       slug: "bsc",      defaultLookback: 10_000_000n,  explorer: "https://bscscan.com" },
  { viem: avalanche, slug: "avalanche", defaultLookback: 15_000_000n, explorer: "https://snowscan.xyz" },
  { viem: scroll,    slug: "scroll",   defaultLookback: 5_000_000n,   explorer: "https://scrollscan.com" },
  { viem: linea,     slug: "linea",    defaultLookback: 5_000_000n,   explorer: "https://lineascan.build" },
  { viem: zksync,    slug: "zksync",   defaultLookback: 30_000_000n,  explorer: "https://explorer.zksync.io" },
  { viem: blast,     slug: "blast",    defaultLookback: 10_000_000n,  explorer: "https://blastscan.io" },
  { viem: mantle,    slug: "mantle",   defaultLookback: 30_000_000n,  explorer: "https://mantlescan.xyz" },
];

export const rpcUrlFor = (slug) => sn(slug);
