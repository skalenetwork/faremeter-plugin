import type { PaymentHandler, PaymentExecer } from '@faremeter/types/client';
import { wrap as wrapFetch, type WrapOpts, chooseFirstAvailable } from '@faremeter/fetch';
import type { WalletClient, PublicClient, Account, Address, Chain } from 'viem';
import { createWalletClient, createPublicClient, http, custom } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { skalePaymentHandler, type ChargeParameters } from '../client';
import {
  resolveChain,
  getViemChain,
  presets,
  type ChainConfig,
} from '../config/chains';
import { resolveToken, type TokenConfig } from '../config/tokens';
import type { Extension } from '../types';

/**
 * Input types for creating a SKALE wallet
 */
export interface SkaleWalletInput {
  /** Private key (with 0x prefix) or account object */
  privateKey: `0x${string}`;
  /** Chain identifier - preset name or custom chain config */
  chain: string | ChainConfig;
  /** Optional: Specific token to use (defaults to USDC.e on the chain) */
  token?: string | TokenConfig;
  /** Optional: Payment extensions (encrypted, gasless, confidential) */
  extensions?: Extension;
  /** Optional: Custom RPC URL (defaults to chain's RPC) */
  rpcUrl?: string;
}

/**
 * A SKALE wallet adapter with attached clients
 */
interface SkaleWalletAdapter {
  paymentHandler: PaymentHandler;
  getBalance: () => Promise<{ amount: bigint; name: string; symbol: string; decimals: number }>;
  x402Id: Array<{ network: string; scheme: string; asset: string }>;
  chain: ChainConfig;
  token: TokenConfig;
  account: Account;
  walletClient: WalletClient;
  publicClient: PublicClient;
}

/**
 * Configuration options for creating a SKALE payer instance
 */
export interface CreateSkalePayerArgs {
  /** 
   * Payment mode configuration
   * - 'encrypted': BITE encrypted transfers (default)
   * - 'encrypted-gasless': BITE encrypted + EIP-3009/EIP-2612
   * - 'confidential': Confidential tokens + encrypted + gasless
   */
  mode?: 'encrypted' | 'encrypted-gasless' | 'confidential';
  /** 
   * Gasless type (only used when mode is 'encrypted-gasless' or 'confidential')
   * - 'eip3009': transferWithAuthorization (default)
   * - 'eip2612': permit + transferFrom
   */
  gaslessType?: 'eip3009' | 'eip2612';
  /** Custom fetch function to wrap. Defaults to globalThis.fetch */
  fetch?: typeof globalThis.fetch;
  /** Additional options for fetch wrapping and balance checks */
  options?: {
    /** Options passed to the fetch wrapper */
    fetch?: WrapOpts;
    /** If true, skips balance validation before payment attempts */
    disableBalanceChecks?: boolean;
  };
}

/**
 * SKALE payer instance for confidential payments
 */
export interface SkalePayer {
  /** Add a wallet using private key and chain configuration */
  addLocalWallet: (input: SkaleWalletInput) => Promise<void>;
  /** Make a payment-enabled fetch request */
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

/**
 * Creates a SKALE payer instance with pre-configured encrypted payment handling.
 *
 * This is the high-level API for SKALE confidential payments. It automatically:
 * - Wraps fetch with x402 payment handling
 * - Uses BITE encryption for all transactions
 * - Supports gasless payments via EIP-3009/EIP-2612
 * - Supports confidential tokens on BITE Sandbox
 *
 * @param args - Configuration for payment mode, fetch behavior, etc.
 * @returns A SkalePayer instance with addLocalWallet and fetch methods
 * 
 * @example
 * ```typescript
 * import { createSkalePayer } from '@skalenetwork/faremeter-plugin/rides';
 * 
 * const payer = createSkalePayer({
 *   mode: 'encrypted-gasless',
 *   gaslessType: 'eip3009'
 * });
 * 
 * await payer.addLocalWallet({
 *   privateKey: '0x...',
 *   chain: 'skale-base'
 * });
 * 
 * const response = await payer.fetch('https://api.example.com/paid-endpoint');
 * ```
 */
export function createSkalePayer(args?: CreateSkalePayerArgs): SkalePayer {
  const mode = args?.mode ?? 'encrypted';
  const gaslessType = args?.gaslessType ?? 'eip3009';
  const fetch = args?.fetch ?? globalThis.fetch;

  const paymentHandlers: PaymentHandler[] = [];
  const balanceLookup = new Map<string, () => ReturnType<SkaleWalletAdapter['getBalance']>>();

  // Build default extensions based on mode
  const buildExtensions = (): Extension => {
    const base: Extension = {
      skale: {
        encrypted: true,
      },
    };

    if (mode === 'encrypted-gasless' || mode === 'confidential') {
      base.gasless = gaslessType;
    }

    if (mode === 'confidential') {
      base.skale!.confidentialToken = true;
    }

    return base;
  };

  const defaultExtensions = buildExtensions();

  const wrapFetchOptions: WrapOpts = {
    ...(args?.options?.fetch ?? {}),
  };

  // Setup balance checking payer chooser
  if (!args?.options?.disableBalanceChecks) {
    const finalChooser = args?.options?.fetch?.payerChooser ?? chooseFirstAvailable;

    wrapFetchOptions.payerChooser = async function (execers: PaymentExecer[]) {
      const viableOptions = [];
      
      for (const execer of execers) {
        // Get requirements from execer
        const requirements = (execer as unknown as { requirements?: { network?: string; scheme?: string; asset?: string } }).requirements;
        if (!requirements) continue;

        const key = `${requirements.network ?? ''}\0${requirements.scheme ?? ''}\0${requirements.asset ?? ''}`;
        const getBalance = balanceLookup.get(key);

        if (!getBalance) {
          continue;
        }

        try {
          const balance = await getBalance();
          const requiredAmount = BigInt((execer as unknown as { requirements?: { amount?: string } }).requirements?.amount ?? '0');

          if (balance.amount < requiredAmount) {
            console.log(
              `Not paying with ${balance.symbol} on ${requirements.network}: balance ${balance.amount} < required ${requiredAmount}`
            );
            continue;
          }

          viableOptions.push(execer);
        } catch (cause) {
          console.warn(`Failed to check balance on ${requirements.network}, skipping`, { cause });
          continue;
        }
      }

      return finalChooser(viableOptions);
    };
  }

  const setupFetch = () => {
    if (paymentHandlers.length < 1) {
      throw new Error('No wallets added. Call addLocalWallet() first.');
    }

    return wrapFetch(fetch, {
      ...wrapFetchOptions,
      handlers: paymentHandlers,
    });
  };

  let _fetch: typeof fetch | undefined;

  /**
   * Adds a local wallet to the payer for making encrypted payments
   */
  const addLocalWallet = async (input: SkaleWalletInput): Promise<void> => {
    _fetch = undefined; // Reset cached fetch

    // Resolve chain
    const chainConfig = typeof input.chain === 'string' 
      ? resolveChain(input.chain)
      : input.chain;

    const viemChain = getViemChain(chainConfig);
    const rpcUrl = input.rpcUrl ?? chainConfig.rpc;

    // Create account from private key
    const account = privateKeyToAccount(input.privateKey);

    // Create clients
    const walletClient = createWalletClient({
      account,
      chain: viemChain,
      transport: http(rpcUrl),
    });

    const publicClient = createPublicClient({
      chain: viemChain,
      transport: http(rpcUrl),
    });

    // Resolve token
    const token = input.token 
      ? (typeof input.token === 'string' 
          ? resolveToken(chainConfig, input.token)
          : input.token)
      : resolveToken(chainConfig, 'USDC.e');

    // Merge extensions
    const extensions: Extension = {
      ...defaultExtensions,
      ...input.extensions,
    };

    // Create charge parameters
    const chargeParams: ChargeParameters = {
      walletClient,
      publicClient,
      account,
      chain: viemChain,
    };

    // Create payment handler with extensions embedded
    const paymentHandler: PaymentHandler = async (context, accepts) => {
      // Filter and modify requirements to include our extensions
      const modifiedAccepts = accepts.map(req => ({
        ...req,
        extensions: req.extensions ?? extensions,
      }));

      return skalePaymentHandler(context, modifiedAccepts);
    };

    // Create balance lookup
    const getBalance = async () => {
      const balance = await publicClient.readContract({
        address: token.address,
        abi: [{
          name: 'balanceOf',
          type: 'function',
          stateMutability: 'view',
          inputs: [{ name: 'account', type: 'address' }],
          outputs: [{ name: '', type: 'uint256' }],
        }],
        functionName: 'balanceOf',
        args: [account.address],
      });

      return {
        amount: balance,
        name: 'USDC',
        symbol: 'USDC',
        decimals: token.decimals,
      };
    };

    // Create x402 ID for this wallet
    const x402Id = [
      {
        network: `eip155:${chainConfig.id}`,
        scheme: 'exact',
        asset: token.address,
      },
    ];

    // Store references
    paymentHandlers.push(paymentHandler);
    
    for (const id of x402Id) {
      const key = `${id.network}\0${id.scheme}\0${id.asset}`;
      balanceLookup.set(key, getBalance);
    }
  };

  return {
    addLocalWallet,
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      _fetch ??= setupFetch();
      return _fetch(input, init);
    },
  };
}

/**
 * Default SKALE payer instance with encrypted payment mode.
 *
 * Use addLocalWallet() to attach wallet credentials before making requests
 * with the fetch method.
 * 
 * @example
 * ```typescript
 * import { skalePayer } from '@skalenetwork/faremeter-plugin/rides';
 * 
 * await skalePayer.addLocalWallet({
 *   privateKey: '0x...',
 *   chain: 'skale-base'
 * });
 * 
 * const response = await skalePayer.fetch('https://api.example.com/paid-endpoint');
 * ```
 */
export const skalePayer = createSkalePayer();
