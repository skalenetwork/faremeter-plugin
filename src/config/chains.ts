import type { Address, Chain } from 'viem';
import { defineChain } from 'viem';
import type { ChainConfig, Extension } from '../types';

export const SKALE_BASE_MAINNET: ChainConfig = {
  id: 1187947933,
  name: 'SKALE Base Mainnet',
  rpc: 'https://skale-base.skalenodes.com/v1/base',
  nativeCurrency: {
    name: 'sFUEL',
    symbol: 'sFUEL',
    decimals: 18,
  },
  isSkale: true,
  extensions: {
    skale: {
      encrypted: true,
    },
  },
};

export const SKALE_BASE_SEPOLIA: ChainConfig = {
  id: 324705682,
  name: 'SKALE Base Sepolia',
  rpc: 'https://base-sepolia-testnet.skalenodes.com/v1/jubilant-horrible-ancha',
  nativeCurrency: {
    name: 'sFUEL',
    symbol: 'sFUEL',
    decimals: 18,
  },
  isSkale: true,
  extensions: {
    skale: {
      encrypted: true,
    },
  },
};

export const BITE_SANDBOX: ChainConfig = {
  id: 103698795,
  name: 'Bite Sandbox',
  rpc: 'https://base-sepolia-testnet.skalenodes.com/v1/bite-v2-sandbox',
  nativeCurrency: {
    name: 'sFUEL',
    symbol: 'sFUEL',
    decimals: 18,
  },
  isSkale: true,
  extensions: {
    skale: {
      encrypted: true,
      confidentialToken: true,
    },
  },
  biteContract: '0x42495445204d452049274d20454e435259505444',
};

export const presets: Record<string, ChainConfig> = {
  'skale-base': SKALE_BASE_MAINNET,
  'skale-base-sepolia': SKALE_BASE_SEPOLIA,
  'bite-sandbox': BITE_SANDBOX,
};

export function resolveChain(chain: string | Chain | ChainConfig): ChainConfig {
  if (typeof chain === 'string') {
    const preset = presets[chain];
    if (preset) {
      return preset;
    }
    throw new Error(`Unknown chain preset: ${chain}`);
  }

  if ('isSkale' in chain) {
    return chain as ChainConfig;
  }

  const viemChain = chain as Chain;
  const matchingPreset = Object.values(presets).find((p) => p.id === viemChain.id);
  if (matchingPreset) {
    return matchingPreset;
  }

  return {
    id: viemChain.id,
    name: viemChain.name,
    rpc: viemChain.rpcUrls.default.http[0],
    nativeCurrency: viemChain.nativeCurrency,
    isSkale: false,
    extensions: {},
  };
}

export function supportsEncryptedMode(chain: ChainConfig): boolean {
  return chain.extensions?.skale?.encrypted === true;
}

export function supportsConfidentialToken(chain: ChainConfig): boolean {
  return chain.extensions?.skale?.confidentialToken === true;
}

export function getViemChain(chain: ChainConfig): Chain {
  return defineChain({
    id: chain.id,
    name: chain.name,
    nativeCurrency: chain.nativeCurrency,
    rpcUrls: {
      default: {
        http: [chain.rpc],
      },
    },
  });
}

export const SKALE_CHAINS: ChainConfig[] = [
  SKALE_BASE_MAINNET,
  SKALE_BASE_SEPOLIA,
  BITE_SANDBOX,
];
