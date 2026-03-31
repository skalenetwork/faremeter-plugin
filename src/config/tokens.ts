import type { Address } from 'viem';
import type { TokenConfig } from '../types';
import { SKALE_BASE_MAINNET, SKALE_BASE_SEPOLIA, BITE_SANDBOX } from './chains';

export const USDC_E_BASE: TokenConfig = {
  address: '0x85889c8c714505E0c94b30fcfcF64fE3Ac8FCb20',
  decimals: 6,
  supportsEIP3009: true,
  supportsEIP2612: true,
};

export const USDC_E_SEPOLIA: TokenConfig = {
  address: '0x2e08028E3C4c2356572E096d8EF835cD5C6030bD',
  decimals: 6,
  supportsEIP3009: true,
  supportsEIP2612: true,
};

export const USDC_BITE: TokenConfig = {
  address: '0xc4083B1E81ceb461Ccef3FDa8A9F24F0d764B6D8',
  decimals: 6,
  supportsEIP3009: true,
  supportsEIP2612: true,
};

export const EUSDC_BITE: TokenConfig = {
  address: '0x36A9040DAC18D008a11Dc600d5EB1Cc89bb45200',
  decimals: 18,
  supportsEIP3009: true,
  supportsEIP2612: true,
};

const TOKENS_BY_CHAIN: Record<number, TokenConfig[]> = {
  [SKALE_BASE_MAINNET.id]: [USDC_E_BASE],
  [SKALE_BASE_SEPOLIA.id]: [USDC_E_SEPOLIA],
  [BITE_SANDBOX.id]: [USDC_BITE, EUSDC_BITE],
};

const TOKENS_BY_ADDRESS: Record<string, TokenConfig> = {
  [USDC_E_BASE.address.toLowerCase()]: USDC_E_BASE,
  [USDC_E_SEPOLIA.address.toLowerCase()]: USDC_E_SEPOLIA,
  [USDC_BITE.address.toLowerCase()]: USDC_BITE,
  [EUSDC_BITE.address.toLowerCase()]: EUSDC_BITE,
};

const TOKENS_BY_SYMBOL: Record<string, TokenConfig[]> = {
  'USDC.e': [USDC_E_BASE, USDC_E_SEPOLIA],
  'USDC': [USDC_BITE],
  'eUSDC': [EUSDC_BITE],
};

export function resolveToken(
  symbolOrAddress: string,
  chainId?: number,
): TokenConfig | undefined {
  const normalized = symbolOrAddress.toLowerCase();

  if (normalized.startsWith('0x')) {
    return TOKENS_BY_ADDRESS[normalized];
  }

  const tokens = TOKENS_BY_SYMBOL[symbolOrAddress.toUpperCase()];
  if (!tokens) {
    return undefined;
  }

  if (chainId !== undefined) {
    return tokens.find((t) => TOKENS_BY_CHAIN[chainId]?.includes(t));
  }

  return tokens[0];
}

export function createToken(
  address: Address,
  decimals: number,
  options: { supportsEIP3009?: boolean; supportsEIP2612?: boolean } = {},
): TokenConfig {
  return {
    address,
    decimals,
    supportsEIP3009: options.supportsEIP3009 ?? false,
    supportsEIP2612: options.supportsEIP2612 ?? false,
  };
}

export function getTokensForChain(chainId: number): TokenConfig[] {
  return TOKENS_BY_CHAIN[chainId] ?? [];
}

export function isTokenSupported(token: Address, chainId: number): boolean {
  const tokens = TOKENS_BY_CHAIN[chainId];
  if (!tokens) {
    return false;
  }
  return tokens.some(
    (t) => t.address.toLowerCase() === token.toLowerCase(),
  );
}

export const USDC_ADDRESSES: Record<number, Address> = {
  [SKALE_BASE_MAINNET.id]: USDC_E_BASE.address,
  [SKALE_BASE_SEPOLIA.id]: USDC_E_SEPOLIA.address,
  [BITE_SANDBOX.id]: USDC_BITE.address,
};

export const TOKENS: TokenConfig[] = [
  USDC_E_BASE,
  USDC_E_SEPOLIA,
  USDC_BITE,
  EUSDC_BITE,
];

export { EUSDC_BITE as EUSDC_ADDRESS };
