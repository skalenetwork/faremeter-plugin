import type {
  Address,
  Hex,
  TransactionReceipt,
  PublicClient,
  WalletClient,
  Account,
} from 'viem';
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  decodeEventLog,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import type {
  FacilitatorHandler,
  GetRequirementsArgs,
} from '@faremeter/types/facilitator';
import type {
  x402PaymentRequirements,
  x402PaymentPayload,
  x402SettleResponse,
  x402VerifyResponse,
} from '@faremeter/types/x402v2';
import type {
  PaymentResponse,
  ServerChargeParameters,
  PaymentStrategy,
  EIP3009Authorization,
  EIP2612Permit,
  Extension,
  ChainConfig,
  X402Payload,
  TokenConfig,
} from '../types';
import { getViemChain, supportsConfidentialToken, SKALE_CHAINS } from '../config/chains';
import { resolveToken, getTokensForChain } from '../config/tokens';

function resolveChainById(chainId: number): ChainConfig {
  const chain = SKALE_CHAINS.find((c) => c.id === chainId);
  if (!chain) {
    throw new Error(`Unknown chain ID: ${chainId}`);
  }
  return chain;
}

const TRANSFER_WITH_AUTHORIZATION_ABI = parseAbi([
  'function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s) external',
]);

const PERMIT_ABI = parseAbi([
  'function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external',
  'function transferFrom(address from, address to, uint256 value) external returns (bool)',
]);

const ERC20_TRANSFER_ABI = parseAbi([
  'function transfer(address to, uint256 value) external returns (bool)',
]);

interface ModeHandlerResult {
  success: boolean;
  transactionHash?: Hex;
  receipt?: TransactionReceipt;
  error?: string;
}

function determinePaymentStrategy(
  extensions: Extension,
  token: TokenConfig,
  chain: ChainConfig,
): PaymentStrategy {
  const isEncrypted = extensions.skale?.encrypted ?? false;
  const isConfidential = extensions.skale?.confidentialToken ?? false;
  const gasless = extensions.gasless;

  if (!isEncrypted) {
    throw new Error(
      'SKALE plugin only supports encrypted payment modes. ' +
      'Use extensions.skale.encrypted = true for SKALE chains.'
    );
  }

  if (isConfidential && supportsConfidentialToken(chain)) {
    if (gasless === 'eip3009' || gasless === true) {
      return 'confidential-eip3009';
    }
    if (gasless === 'eip2612') {
      return 'confidential-eip2612';
    }
  }

  if (gasless === 'eip3009' || gasless === true) {
    return 'encrypted-eip3009';
  }

  if (gasless === 'eip2612') {
    return 'encrypted-eip2612';
  }

  return 'encrypted-transfer';
}

async function waitForReceipt(
  publicClient: PublicClient,
  hash: Hex,
  maxAttempts = 30,
  pollInterval = 1000,
): Promise<TransactionReceipt | null> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const receipt = await publicClient.getTransactionReceipt({ hash });
      if (receipt) {
        return receipt;
      }
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }
  return null;
}

const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

function verifyTransferEvent(
  receipt: TransactionReceipt,
  expectedFrom: Address,
  expectedTo: Address,
  expectedValue: bigint,
): boolean {
  for (const log of receipt.logs) {
    if (log.topics[0]?.toLowerCase() === TRANSFER_EVENT_TOPIC.toLowerCase()) {
      try {
        const decoded = decodeEventLog({
          abi: parseAbi([
            'event Transfer(address indexed from, address indexed to, uint256 value)',
          ]),
          data: log.data,
          topics: log.topics,
        });

        if (
          decoded.eventName === 'Transfer' &&
          decoded.args.from?.toLowerCase() === expectedFrom.toLowerCase() &&
          decoded.args.to?.toLowerCase() === expectedTo.toLowerCase() &&
          decoded.args.value === expectedValue
        ) {
          return true;
        }
      } catch {
      }
    }
  }
  return false;
}

async function createServerEncryptedTransferMode(
  params: ServerChargeParameters,
  payload: X402Payload,
): Promise<ModeHandlerResult> {
  const chainId = params.extensions?.skale?.chainId ?? 1;
  const chain = resolveChainById(chainId);

  if (!payload.encryptedTx) {
    return { success: false, error: 'Encrypted transaction data missing' };
  }

  const publicClient = createPublicClient({
    chain: getViemChain(chain),
    transport: http(chain.rpc),
  });

  const hash = payload.credential as unknown as Hex;

  const receipt = await waitForReceipt(publicClient, hash);
  if (!receipt) {
    return { success: false, error: 'Encrypted transaction not found' };
  }

  if (receipt.status !== 'success') {
    return { success: false, error: 'Encrypted transaction failed' };
  }

  return {
    success: true,
    transactionHash: hash,
    receipt,
  };
}

async function createServerEncryptedEIP3009Mode(
  _params: ServerChargeParameters,
  _payload: X402Payload,
): Promise<ModeHandlerResult> {
  throw new Error(
    'Encrypted EIP3009 mode requires @skalenetwork/bite package. ' +
    'Please install it to use encrypted transactions.'
  );
}

async function createServerEncryptedEIP2612Mode(
  _params: ServerChargeParameters,
  _payload: X402Payload,
): Promise<ModeHandlerResult> {
  throw new Error(
    'Encrypted EIP2612 mode requires @skalenetwork/bite package. ' +
    'Please install it to use encrypted transactions.'
  );
}

async function ensureConfidentialCallbackBalance(
  chain: ChainConfig,
  account: Account,
  minBalance = 1000000000000000n,
): Promise<boolean> {
  const publicClient = createPublicClient({
    chain: getViemChain(chain),
    transport: http(chain.rpc),
  });

  const balance = await publicClient.getBalance({ address: account.address });
  if (balance < minBalance) {
    return false;
  }
  return true;
}

async function checkAuthorizationNonce(
  nonce: Hex,
  store?: Map<string, boolean>,
): Promise<boolean> {
  if (!store) {
    return true;
  }
  const nonceKey = nonce.toLowerCase();
  if (store.has(nonceKey)) {
    return false;
  }
  store.set(nonceKey, true);
  return true;
}

async function createServerConfidentialEIP3009Mode(
  params: ServerChargeParameters,
  payload: X402Payload,
): Promise<ModeHandlerResult> {
  const { serverAccount } = params;
  
  const chainId = params.extensions?.skale?.chainId ?? 1;
  const chain = resolveChainById(chainId);

  if (!serverAccount) {
    return { success: false, error: 'Server account required for confidential mode' };
  }

  const account =
    typeof serverAccount === 'string'
      ? privateKeyToAccount(serverAccount as Hex)
      : (serverAccount as Account);

  const hasBalance = await ensureConfidentialCallbackBalance(chain, account);
  if (!hasBalance) {
    return { success: false, error: 'Insufficient callback balance for confidential transaction' };
  }

  const credentialData = JSON.parse(
    Buffer.from(payload.credential, 'base64').toString(),
  ) as { authorization?: EIP3009Authorization };
  const auth = credentialData.authorization;

  if (auth) {
    const nonceValid = await checkAuthorizationNonce(auth.nonce);
    if (!nonceValid) {
      return { success: false, error: 'Authorization nonce already used' };
    }
  }

  throw new Error(
    'Confidential EIP3009 mode requires @skalenetwork/bite package. ' +
    'Please install it to use confidential transactions.'
  );
}

async function createServerConfidentialEIP2612Mode(
  params: ServerChargeParameters,
  payload: X402Payload,
): Promise<ModeHandlerResult> {
  const { serverAccount } = params;
  
  const chainId = params.extensions?.skale?.chainId ?? 1;
  const chain = resolveChainById(chainId);

  if (!serverAccount) {
    return { success: false, error: 'Server account required for confidential mode' };
  }

  const account =
    typeof serverAccount === 'string'
      ? privateKeyToAccount(serverAccount as Hex)
      : (serverAccount as Account);

  const hasBalance = await ensureConfidentialCallbackBalance(chain, account);
  if (!hasBalance) {
    return { success: false, error: 'Insufficient callback balance for confidential transaction' };
  }

  const credentialData = JSON.parse(
    Buffer.from(payload.credential, 'base64').toString(),
  ) as { permit?: EIP2612Permit };
  const permit = credentialData.permit;

  if (permit) {
    const nonceKey = `permit-${permit.nonce}`;
    const nonceValid = await checkAuthorizationNonce(nonceKey as Hex);
    if (!nonceValid) {
      return { success: false, error: 'Permit nonce already used' };
    }
  }

  throw new Error(
    'Confidential EIP2612 mode requires @skalenetwork/bite package. ' +
    'Please install it to use confidential transactions.'
  );
}

const serverModeHandlers: Record<
  PaymentStrategy,
  (params: ServerChargeParameters, payload: X402Payload) => Promise<ModeHandlerResult>
> = {
  'encrypted-transfer': createServerEncryptedTransferMode,
  'encrypted-eip3009': createServerEncryptedEIP3009Mode,
  'encrypted-eip2612': createServerEncryptedEIP2612Mode,
  'confidential-eip3009': createServerConfidentialEIP3009Mode,
  'confidential-eip2612': createServerConfidentialEIP2612Mode,
};

export interface ChargeOptions {
  chainId: number;
  token: Address;
  amount: bigint;
  recipient: Address;
  extensions?: Extension;
  serverAccount?: Account | Address;
  waitForConfirmation?: boolean;
}

export async function charge(
  parameters: ServerChargeParameters,
  payload: X402Payload,
): Promise<PaymentResponse> {
  const chainId = parameters.extensions?.skale?.chainId ?? 1;
  const chain = resolveChainById(chainId);
  const tokenConfig = resolveToken(
    parameters.token.toLowerCase(),
    chain.id,
  );

  if (!tokenConfig) {
    return { success: false, error: 'Token not found' };
  }

  const strategy = determinePaymentStrategy(parameters.extensions ?? {}, tokenConfig, chain);
  const handler = serverModeHandlers[strategy];

  if (!handler) {
    return { success: false, error: `Unsupported payment strategy: ${strategy}` };
  }

  const result = await handler(parameters, payload);

  return {
    success: result.success,
    transactionHash: result.transactionHash,
    error: result.error,
  };
}

export const skaleServer = Object.assign(
  (parameters: ServerChargeParameters, payload: X402Payload) => charge(parameters, payload),
  { charge },
);

export const skaleServerHandler: FacilitatorHandler = {
  capabilities: {
    networks: ['eip155:1187947933', 'eip155:324705682', 'eip155:103698795'],
    schemes: ['exact'],
  },

  async getSupported() {
    return [
      {
        x402Version: '2',
        scheme: 'exact',
        network: 'eip155:1187947933',
      },
      {
        x402Version: '2', 
        scheme: 'exact',
        network: 'eip155:324705682',
      },
      {
        x402Version: '2',
        scheme: 'exact',
        network: 'eip155:103698795',
      },
    ];
  },

  async getRequirements(args) {
    const chainId = parseInt(args.accepts[0]?.network?.split(':')[1] ?? '0', 10);
    const chain = resolveChainById(chainId);
    const tokens = getTokensForChain(chain.id);
    const token = tokens[0];

    if (!token) {
      throw new Error(`No tokens available for chain ${chain.id}`);
    }

    return args.accepts.map((req) => ({
      scheme: 'exact',
      network: req.network,
      amount: req.amount,
      asset: token.address,
      payTo: req.payTo,
      maxTimeoutSeconds: 300,
      extra: {
        chainId: chain.id,
        tokenAddress: token.address,
        supportsEIP3009: token.supportsEIP3009,
        supportsEIP2612: token.supportsEIP2612,
      },
    }));
  },

  async handleVerify(requirements, payment) {
    // Only handle SKALE networks
    const supportedNetworks = ['eip155:1187947933', 'eip155:324705682', 'eip155:103698795'];
    if (!supportedNetworks.includes(requirements.network)) {
      return null; // Not our network
    }

    // Only handle exact scheme
    if (requirements.scheme !== 'exact') {
      return null; // Not our scheme
    }

    // TODO: Implement actual verification logic
    // For now, return null to let verification happen at settlement time
    return null;
  },

  async handleSettle(requirements, payment) {
    // Only handle SKALE networks
    const supportedNetworks = ['eip155:1187947933', 'eip155:324705682', 'eip155:103698795'];
    if (!supportedNetworks.includes(requirements.network)) {
      return null; // Not our network, let another handler try
    }

    // Only handle exact scheme for now
    if (requirements.scheme !== 'exact') {
      return null; // Not our scheme
    }

    const chainId = parseInt(requirements.network.split(':')[1] ?? '0', 10);
    const payload = payment.payload as unknown as X402Payload;

    const params: ServerChargeParameters = {
      recipient: requirements.payTo as Address,
      token: requirements.asset as Address,
      amount: BigInt(requirements.amount),
      strategy: 'encrypted-transfer',
      extensions: {
        skale: {
          encrypted: payload.extensions.skale.encrypted,
          confidentialToken: payload.extensions.skale.confidentialToken,
        },
        gasless: payload.extensions.gasless,
      },
    };

    const result = await charge(params, payload);

    return {
      success: result.success,
      transaction: result.transactionHash ?? '',
      network: requirements.network,
    };
  },

  async getSigners() {
    // Return empty - signers are managed per-instance via serverAccount
    return {};
  },
};

/**
 * Creates a configured SKALE facilitator handler with settlement capabilities.
 * 
 * This is the primary factory function for creating SKALE handlers that can be used
 * with @faremeter/middleware or @faremeter/facilitator.
 * 
 * @example
 * ```typescript
 * import { createFacilitatorHandler, skaleBaseMainnet } from '@skalenetwork/faremeter-plugin/server';
 * 
 * const handler = await createFacilitatorHandler(
 *   skaleBaseMainnet,
 *   process.env.SERVER_PRIVATE_KEY,
 *   'USDC.e'
 * );
 * 
 * // Use with middleware
 * app.use(middleware({ x402Handlers: [handler] }));
 * 
 * // Or use with facilitator
 * const app = new Hono();
 * app.route("/", createFacilitatorRoutes({ handlers: [handler] }));
 * ```
 */
export async function createFacilitatorHandler(
  chain: ChainConfig,
  privateKey: Hex,
  tokenSymbol: string,
  opts?: {
    maxRetries?: number;
    retryDelayMs?: number;
  }
): Promise<FacilitatorHandler> {
  const account = privateKeyToAccount(privateKey);
  const token = resolveToken(tokenSymbol, chain.id);
  
  if (!token) {
    throw new Error(`Token ${tokenSymbol} not found for chain ${chain.id}`);
  }

  const maxRetries = opts?.maxRetries ?? 30;
  const retryDelayMs = opts?.retryDelayMs ?? 1000;

  return {
    capabilities: {
      networks: [`eip155:${chain.id}`],
      schemes: ['exact'],
      assets: [token.address],
    },

    async getSupported() {
      return [
        {
          x402Version: '2',
          scheme: 'exact',
          network: `eip155:${chain.id}`,
        },
      ];
    },

    async getRequirements(args: GetRequirementsArgs): Promise<x402PaymentRequirements[]> {
      return args.accepts
        .filter((req) => req.scheme === 'exact' && req.network === `eip155:${chain.id}`)
        .map((req) => ({
          ...req,
          asset: token.address,
          extra: {
            ...req.extra,
            chainId: chain.id,
            tokenAddress: token.address,
            supportsEIP3009: token.supportsEIP3009,
            supportsEIP2612: token.supportsEIP2612,
          },
        }));
    },

    async handleVerify(requirements, payment): Promise<x402VerifyResponse | null> {
      // Only handle our network
      if (requirements.network !== `eip155:${chain.id}`) {
        return null;
      }

      if (requirements.scheme !== 'exact') {
        return null;
      }

      // TODO: Implement actual verification
      return null;
    },

    async handleSettle(requirements, payment): Promise<x402SettleResponse | null> {
      // Only handle our network
      if (requirements.network !== `eip155:${chain.id}`) {
        return null;
      }

      if (requirements.scheme !== 'exact') {
        return null;
      }

      const payload = payment.payload as unknown as X402Payload;

      const params: ServerChargeParameters = {
        recipient: requirements.payTo as Address,
        token: requirements.asset as Address,
        amount: BigInt(requirements.amount),
        strategy: 'encrypted-transfer',
        extensions: {
          skale: {
            encrypted: payload.extensions.skale.encrypted,
            confidentialToken: payload.extensions.skale.confidentialToken,
          },
          gasless: payload.extensions.gasless,
        },
        serverAccount: account,
      };

      // Retry logic
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          const result = await charge(params, payload);

          if (result.success) {
            return {
              success: true,
              transaction: result.transactionHash ?? '',
              network: requirements.network,
            };
          }

          // If not successful and not last attempt, wait and retry
          if (attempt < maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          }
        } catch (error) {
          if (attempt < maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          } else {
            return {
              success: false,
              transaction: '',
              network: requirements.network,
              errorReason: error instanceof Error ? error.message : String(error),
            };
          }
        }
      }

      return {
        success: false,
        transaction: '',
        network: requirements.network,
        errorReason: 'Max retries exceeded',
      };
    },

    async getSigners(): Promise<Record<string, string[]>> {
      return {
        [chain.id.toString()]: [account.address],
      };
    },
  };
}

export {
  createServerEncryptedTransferMode,
  createServerEncryptedEIP3009Mode,
  createServerEncryptedEIP2612Mode,
  createServerConfidentialEIP3009Mode,
  createServerConfidentialEIP2612Mode,
  ensureConfidentialCallbackBalance,
  checkAuthorizationNonce,
};

export { skaleServer, skaleServerHandler, charge };
