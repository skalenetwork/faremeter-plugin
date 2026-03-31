import type {
  Address,
  Chain,
  Hex,
  Account,
} from 'viem';

// Re-export faremeter types
export type {
  PaymentHandler,
  PaymentExecer,
  RequestContext,
} from '@faremeter/types/client';

export type {
  x402PaymentRequirements,
  x402PaymentPayload,
  x402VerifyResponse,
  x402SettleResponse,
} from '@faremeter/types/x402v2';

export type {
  FacilitatorHandler,
  GetRequirementsArgs,
} from '@faremeter/types/facilitator';

// SKALE-specific extensions
export interface SkaleExtensions {
  encrypted?: boolean;
  confidentialToken?: boolean;
}

export interface Extension {
  skale?: SkaleExtensions;
  gasless?: boolean | 'eip3009' | 'eip2612';
}

export interface TokenConfig {
  address: Address;
  decimals: number;
  supportsEIP3009: boolean;
  supportsEIP2612: boolean;
}

export interface ChainConfig {
  id: number;
  name: string;
  rpc: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  isSkale: boolean;
  extensions: Extension;
  biteContract?: Address;
}

export type PaymentStrategy =
  | 'encrypted-transfer'
  | 'encrypted-eip3009'
  | 'encrypted-eip2612'
  | 'confidential-eip3009'
  | 'confidential-eip2612';

export interface ChargeParameters {
  walletClient: unknown;
  publicClient: unknown;
  account: Address | unknown;
  chain: Chain;
}

export interface ServerChargeParameters {
  recipient: Address;
  token: Address;
  amount: bigint;
  strategy: PaymentStrategy;
  extensions?: Extension;
  serverAccount?: Account | Hex;
}

export interface EIP3009Authorization {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
  v: number;
  r: Hex;
  s: Hex;
}

export interface EIP2612Permit {
  owner: Address;
  spender: Address;
  value: bigint;
  nonce: bigint;
  deadline: bigint;
  v: number;
  r: Hex;
  s: Hex;
}

export interface PaymentCredential {
  from?: Address;
  to?: Address;
  data?: Hex;
  authorization?: EIP3009Authorization;
  permit?: EIP2612Permit;
  encrypted?: boolean;
  confidential?: boolean;
}

export interface X402Payload {
  credential: string;
  extensions: {
    gasless: 'eip3009' | 'eip2612' | false;
    skale: {
      encrypted: boolean;
      confidentialToken: boolean;
    };
  };
  encryptedTx?: {
    to: Address;
    data: Hex;
    gasLimit: bigint;
    encryptedData: Hex;
  };
}

export interface FareMeterConfig {
  chainId: number;
  tokenAddress?: Address;
  rpcUrl?: string;
}

export interface PaymentRequest {
  amount: bigint;
  token: Address;
  recipient: Address;
  metadata?: string;
}

export interface PaymentResponse {
  success: boolean;
  transactionHash?: string;
  error?: string;
}

export interface SkaleChain {
  id: number;
  name: string;
  rpc: string;
  viemChain: Chain;
}
