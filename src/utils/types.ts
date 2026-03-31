import type { Address, Hex } from 'viem';

export interface Authorization {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
}

export interface AuthorizationSignature {
  v: number;
  r: Hex;
  s: Hex;
}

export interface Permit {
  owner: Address;
  spender: Address;
  value: bigint;
  nonce: bigint;
  deadline: bigint;
}

export interface PermitSignature {
  v: number;
  r: Hex;
  s: Hex;
}

export interface PaymentResult {
  hash: Hex;
  network: string;
  amount: string;
}

export interface AuthorizationStore {
  hasSeen(nonce: Hex): Promise<boolean>;
  markSeen(nonce: Hex): Promise<void>;
}

export class MemoryAuthorizationStore implements AuthorizationStore {
  private seenNonces = new Set<string>();

  async hasSeen(nonce: Hex): Promise<boolean> {
    return this.seenNonces.has(nonce);
  }

  async markSeen(nonce: Hex): Promise<void> {
    this.seenNonces.add(nonce);
  }
}

export class ChainResolutionError extends Error {
  constructor(
    message: string,
    public readonly chainId?: number
  ) {
    super(message);
    this.name = 'ChainResolutionError';
  }
}

export interface BiteConfig {
  chainId: number;
  version: string;
}

export interface ContractCall {
  to: string;
  data: string;
  value?: bigint;
}

export interface GasEstimate {
  gasLimit: bigint;
  gasPrice: bigint;
  totalCost: bigint;
}
