import type {
  PaymentHandler,
  PaymentExecer,
  RequestContext,
} from '@faremeter/types/client';
import type {
  x402PaymentRequirements,
} from '@faremeter/types/x402v2';
import type {
  Address,
  Hex,
  WalletClient,
  PublicClient,
  Account,
  Chain,
  SignTypedDataParameters,
} from 'viem';
import { encodeFunctionData, keccak256, toHex } from 'viem';
import { ERC20_ABI } from '../utils/contracts';
import { SKALE_CHAINS, BITE_SANDBOX } from '../config/chains';
import { USDC_ADDRESSES, EUSDC_BITE, getTokensForChain } from '../config/tokens';
import { createAuthorization, encodeTransfer, encodeAuthorizationCall, encodePermitCall, normalizeSignature } from '../utils/encoding';

// EIP-3009 type definitions for signing
const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' },
  ],
};

// EIP-2612 type definitions for signing
const EIP2612_TYPES = {
  Permit: [
    { name: 'owner', type: 'address' },
    { name: 'spender', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
};

async function signEIP3009Authorization(
  walletClient: WalletClient,
  account: Account | Address,
  token: Address,
  chain: Chain,
  auth: EIP3009Authorization,
): Promise<{ v: number; r: Hex; s: Hex }> {
  const from = typeof account === 'string' ? account : account.address;
  
  const signature = await walletClient.signTypedData({
    account,
    domain: {
      name: 'USDC',
      version: '2',
      chainId: chain.id,
      verifyingContract: token,
    },
    types: EIP3009_TYPES,
    primaryType: 'TransferWithAuthorization',
    message: {
      from: auth.from,
      to: auth.to,
      value: auth.value,
      validAfter: auth.validAfter,
      validBefore: auth.validBefore,
      nonce: auth.nonce,
    },
  });

  return normalizeSignature(signature);
}

async function createEIP2612Permit(
  walletClient: WalletClient,
  publicClient: PublicClient,
  account: Account | Address,
  token: Address,
  chain: Chain,
  spender: Address,
  value: bigint,
): Promise<EIP2612Permit> {
  const owner = typeof account === 'string' ? account : account.address;
  
  // Get nonce from contract
  const nonce = await publicClient.readContract({
    address: token,
    abi: [{
      name: 'nonces',
      type: 'function',
      stateMutability: 'view',
      inputs: [{ name: 'owner', type: 'address' }],
      outputs: [{ name: '', type: 'uint256' }],
    }],
    functionName: 'nonces',
    args: [owner],
  });

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);

  const signature = await walletClient.signTypedData({
    account,
    domain: {
      name: 'USDC',
      version: '2',
      chainId: chain.id,
      verifyingContract: token,
    },
    types: EIP2612_TYPES,
    primaryType: 'Permit',
    message: {
      owner,
      spender,
      value,
      nonce,
      deadline,
    },
  });

  const { v, r, s } = normalizeSignature(signature);

  return {
    owner,
    spender,
    value,
    nonce,
    deadline,
    signature: { v, r, s },
  };
}

// Confidential token addresses
const CONFIDENTIAL_TOKENS: Record<number, Address> = {
  [BITE_SANDBOX.id]: EUSDC_BITE.address,
};

function determinePaymentStrategy(
  extensions: Extension | undefined,
  token: Address,
  chainId: number,
): PaymentStrategyConfig {
  // Check if this is a confidential token (e.g., eUSDC)
  const confidentialTokenAddress = CONFIDENTIAL_TOKENS[chainId];
  const isConfidentialToken = confidentialTokenAddress && 
    token.toLowerCase() === confidentialTokenAddress.toLowerCase();

  // Determine gasless type from extensions (default to EIP-3009 for gasless)
  const gasless = extensions?.gasless ?? 'eip3009';
  const gaslessType = gasless === 'eip3009' ? 'eip3009' : 
                      gasless === 'eip2612' ? 'eip2612' : false;

  if (isConfidentialToken) {
    // Use confidential mode for eUSDC
    return {
      mode: gaslessType === 'eip3009' ? 'confidential-eip3009' : 'confidential-eip2612',
      encrypted: true,
      gasless: gaslessType || 'eip3009',
      confidentialToken: true,
    };
  }

  // Default to encrypted mode for all SKALE chains
  if (gaslessType) {
    return {
      mode: gaslessType === 'eip3009' ? 'encrypted-eip3009' : 'encrypted-eip2612',
      encrypted: true,
      gasless: gaslessType,
      confidentialToken: false,
    };
  }

  return {
    mode: 'encrypted-transfer',
    encrypted: true,
    gasless: false,
    confidentialToken: false,
  };
}

function isSkaleChain(chainId: number): boolean {
  return SKALE_CHAINS.some((chain) => chain.id === chainId);
}

// Internal requirement type for execute functions
interface ExecuteRequirement {
  token: Address;
  to: Address;
  amount: string;
}

async function executeEncryptedEIP3009Mode(
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  const { walletClient, account, chain } = parameters;
  const { to, amount, token } = requirement;

  // Import BITE dynamically to avoid hard dependency issues
  let BITE;
  try {
    const biteModule = await import('@skalenetwork/bite');
    BITE = biteModule.BITE || biteModule.default;
  } catch {
    throw new Error(
      '@skalenetwork/bite package is required for encrypted transactions. ' +
      'Please install it: npm install @skalenetwork/bite'
    );
  }

  const from = typeof account === 'string' ? account : account.address;
  
  // Create authorization
  const auth = createAuthorization(from, to, BigInt(amount));
  
  // Sign authorization
  const signature = await signEIP3009Authorization(
    walletClient,
    account,
    token,
    chain,
    auth,
  );

  // Encode authorization call
  const callData = encodeAuthorizationCall(auth, signature);

  // Encrypt with BITE
  const bite = new BITE(chain.rpcUrls?.default?.http?.[0] || '');
  const encryptedTx = await bite.encryptTransaction({
    to: token,
    data: callData,
    gasLimit: 300000n,
  });

  return {
    credential: serializeCredential({ authorization: auth }),
    extensions: {
      gasless: 'eip3009',
      skale: {
        encrypted: true,
        confidentialToken: false,
      },
    },
    encryptedTx: {
      to: token,
      data: callData,
      gasLimit: 300000n,
      encryptedData: encryptedTx.encryptedData,
    },
  };
}

async function executeEncryptedEIP2612Mode(
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  const { walletClient, publicClient, account, chain } = parameters;
  const { to, amount, token } = requirement;

  // Import BITE dynamically
  let BITE;
  try {
    const biteModule = await import('@skalenetwork/bite');
    BITE = biteModule.BITE || biteModule.default;
  } catch {
    throw new Error(
      '@skalenetwork/bite package is required for encrypted transactions. ' +
      'Please install it: npm install @skalenetwork/bite'
    );
  }

  const from = typeof account === 'string' ? account : account.address;
  
  // Create permit
  const permit = await createEIP2612Permit(
    walletClient,
    publicClient,
    account,
    token,
    chain,
    to,
    BigInt(amount),
  );

  // Encode permit call
  const callData = encodePermitCall(permit);

  // Encrypt with BITE
  const bite = new BITE(chain.rpcUrls?.default?.http?.[0] || '');
  const encryptedTx = await bite.encryptTransaction({
    to: token,
    data: callData,
    gasLimit: 300000n,
  });

  return {
    credential: serializeCredential({ permit }),
    extensions: {
      gasless: 'eip2612',
      skale: {
        encrypted: true,
        confidentialToken: false,
      },
    },
    encryptedTx: {
      to: token,
      data: callData,
      gasLimit: 300000n,
      encryptedData: encryptedTx.encryptedData,
    },
  };
}

async function executeConfidentialEIP3009Mode(
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  const { walletClient, account, chain } = parameters;
  const { to, amount, token } = requirement;

  // Import BITE dynamically
  let BITE;
  try {
    const biteModule = await import('@skalenetwork/bite');
    BITE = biteModule.BITE || biteModule.default;
  } catch {
    throw new Error(
      '@skalenetwork/bite package is required for confidential transactions. ' +
      'Please install it: npm install @skalenetwork/bite'
    );
  }

  const from = typeof account === 'string' ? account : account.address;
  
  // Create authorization
  const auth = createAuthorization(from, to, BigInt(amount));
  
  // Sign authorization
  const signature = await signEIP3009Authorization(
    walletClient,
    account,
    token,
    chain,
    auth,
  );

  // Encode authorization call for confidential token
  const callData = encodeAuthorizationCall(auth, signature);

  // Encrypt with BITE
  const bite = new BITE(chain.rpcUrls?.default?.http?.[0] || '');
  const encryptedTx = await bite.encryptTransaction({
    to: token,
    data: callData,
    gasLimit: 300000n,
  });

  return {
    credential: serializeCredential({ authorization: auth }),
    extensions: {
      gasless: 'eip3009',
      skale: {
        encrypted: true,
        confidentialToken: true,
      },
    },
    encryptedTx: {
      to: token,
      data: callData,
      gasLimit: 300000n,
      encryptedData: encryptedTx.encryptedData,
    },
  };
}

async function executeConfidentialEIP2612Mode(
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  const { walletClient, publicClient, account, chain } = parameters;
  const { to, amount, token } = requirement;

  // Import BITE dynamically
  let BITE;
  try {
    const biteModule = await import('@skalenetwork/bite');
    BITE = biteModule.BITE || biteModule.default;
  } catch {
    throw new Error(
      '@skalenetwork/bite package is required for confidential transactions. ' +
      'Please install it: npm install @skalenetwork/bite'
    );
  }

  const from = typeof account === 'string' ? account : account.address;
  
  // Create permit
  const permit = await createEIP2612Permit(
    walletClient,
    publicClient,
    account,
    token,
    chain,
    to,
    BigInt(amount),
  );

  // Encode permit call
  const callData = encodePermitCall(permit);

  // Encrypt with BITE
  const bite = new BITE(chain.rpcUrls?.default?.http?.[0] || '');
  const encryptedTx = await bite.encryptTransaction({
    to: token,
    data: callData,
    gasLimit: 300000n,
  });

  return {
    credential: serializeCredential({ permit }),
    extensions: {
      gasless: 'eip2612',
      skale: {
        encrypted: true,
        confidentialToken: true,
      },
    },
    encryptedTx: {
      to: token,
      data: callData,
      gasLimit: 300000n,
      encryptedData: encryptedTx.encryptedData,
    },
  };
}

async function executeEncryptedTransferMode(
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  const { walletClient, account, chain } = parameters;
  const { to, amount, token } = requirement;

  // Import BITE dynamically
  let BITE;
  try {
    const biteModule = await import('@skalenetwork/bite');
    BITE = biteModule.BITE || biteModule.default;
  } catch {
    throw new Error(
      '@skalenetwork/bite package is required for encrypted transactions. ' +
      'Please install it: npm install @skalenetwork/bite'
    );
  }

  const from = typeof account === 'string' ? account : account.address;
  
  // Encode transfer call
  const callData = encodeTransfer(to, BigInt(amount));

  // Encrypt with BITE
  const bite = new BITE(chain.rpcUrls?.default?.http?.[0] || '');
  const encryptedTx = await bite.encryptTransaction({
    to: token,
    data: callData,
    gasLimit: 300000n,
  });

  return {
    credential: serializeCredential({ from, to: token, data: callData }),
    extensions: {
      gasless: false,
      skale: {
        encrypted: true,
        confidentialToken: false,
      },
    },
    encryptedTx: {
      to: token,
      data: callData,
      gasLimit: 300000n,
      encryptedData: encryptedTx.encryptedData,
    },
  };
}

function getRpcUrl(chain: Chain): string {
  return chain.rpcUrls?.default?.http?.[0] ?? '';
}

function serializeCredential(data: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(data)).toString('base64');
}

async function executePaymentMode(
  strategy: PaymentStrategyConfig,
  parameters: ChargeParameters,
  requirement: ExecuteRequirement,
): Promise<X402Payload> {
  switch (strategy.mode) {
    case 'encrypted-transfer':
      return executeEncryptedTransferMode(parameters, requirement);
    case 'encrypted-eip3009':
      return executeEncryptedEIP3009Mode(parameters, requirement);
    case 'encrypted-eip2612':
      return executeEncryptedEIP2612Mode(parameters, requirement);
    case 'confidential-eip3009':
      return executeConfidentialEIP3009Mode(parameters, requirement);
    case 'confidential-eip2612':
      return executeConfidentialEIP2612Mode(parameters, requirement);
    default:
      throw new Error(`Unsupported payment mode: ${strategy.mode}`);
  }
}

export function charge(parameters: ChargeParameters): PaymentHandler {
  return async (_context: RequestContext, accepts: x402PaymentRequirements[]): Promise<PaymentExecer[]> => {
    const chainId = parameters.chain.id;

    if (!isSkaleChain(chainId)) {
      return [];
    }

    const results: PaymentExecer[] = [];

    for (const requirement of accepts) {
      // Check if this requirement matches our supported tokens
      const tokenAddress = requirement.asset as Address;
      if (!tokenAddress || !isSkaleToken(tokenAddress, chainId)) {
        continue;
      }

      const strategy = determinePaymentStrategy(
        requirement.extensions as Extension | undefined,
        tokenAddress,
        chainId,
      );

      const execer: PaymentExecer = {
        requirements: requirement,
        exec: async () => {
          const payload = await executePaymentMode(strategy, parameters, {
            token: tokenAddress,
            to: requirement.payTo as Address,
            amount: requirement.amount,
          });
          return {
            payload: payload,
          };
        },
      };

      results.push(execer);
    }

    return results;
  };
}

function isSkaleToken(token: Address, chainId: number): boolean {
  // Check if token is in the supported tokens for this chain
  const tokens = getTokensForChain(chainId);
  return tokens.some((t) => t.address.toLowerCase() === token.toLowerCase());
}

export const skalePaymentHandler: PaymentHandler = async (
  _context: RequestContext,
  _accepts: x402PaymentRequirements[],
): Promise<PaymentExecer[]> => {
  return [];
};

export const skale = Object.assign(
  (parameters: ChargeParameters) => charge(parameters),
  { charge },
);

export type {
  PaymentHandler,
  PaymentExecer,
  RequestContext,
  x402PaymentRequirements,
  PaymentStrategy,
} from '../types';

export type { PaymentStrategyConfig, ChargeParameters, X402Payload };
