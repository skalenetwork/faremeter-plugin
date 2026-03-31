export {
  SKALE_CHAINS,
  BITE_SANDBOX,
  SKALE_BASE_MAINNET,
  SKALE_BASE_SEPOLIA,
  presets,
  resolveChain,
  supportsEncryptedMode,
  supportsConfidentialToken,
  getViemChain,
} from './config/chains';

export {
  TOKENS,
  USDC_ADDRESSES,
  USDC_E_BASE,
  USDC_E_SEPOLIA,
  USDC_BITE,
  EUSDC_BITE,
  EUSDC_ADDRESS,
  resolveToken,
  createToken,
  getTokensForChain,
  isTokenSupported,
} from './config/tokens';

export { CONSTANTS } from './config/constants';

export type {
  SkaleChain,
  TokenConfig,
  FareMeterConfig,
  PaymentRequest,
  PaymentResponse,
  ChainConfig,
  SkaleExtensions,
  Extension,
  PaymentStrategy,
  ServerChargeParameters,
  EIP3009Authorization,
  EIP2612Permit,
  PaymentCredential,
  X402Payload,
} from './types';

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

export {
  skaleServer,
  skaleServerHandler,
  charge,
  createFacilitatorHandler,
  createServerEncryptedTransferMode,
  createServerEncryptedEIP3009Mode,
  createServerEncryptedEIP2612Mode,
  createServerConfidentialEIP3009Mode,
  createServerConfidentialEIP2612Mode,
  ensureConfidentialCallbackBalance,
  checkAuthorizationNonce,
} from './server';

export {
  skaleServerHandler as skaleFacilitatorHandler,
  createFacilitatorHandler as createSkaleFacilitatorHandler,
} from './facilitator';

export {
  charge as clientCharge,
  skale,
  skalePaymentHandler,
  type PaymentHandler,
  type PaymentExecer,
  type RequestContext,
  type x402PaymentRequirements,
  type PaymentStrategyConfig,
  type ChargeParameters,
  type EIP3009Authorization as ClientEIP3009Authorization,
  type EIP2612Permit as ClientEIP2612Permit,
  type X402Payload as ClientX402Payload,
} from './client';

export {
  createAuthorization,
  encodeTransfer,
  encodeApprove,
  encodeAuthorizationCall,
  encodePermitCall,
  normalizeSignature,
  encodeBalanceOf,
} from './utils/encoding';

export {
  MemoryAuthorizationStore,
  ChainResolutionError,
  type Authorization,
  type AuthorizationSignature,
  type Permit,
  type PermitSignature,
  type PaymentResult,
  type AuthorizationStore,
  type BiteConfig,
  type ContractCall,
  type GasEstimate,
} from './utils/types';

export {
  EIP3009_ABI,
  ERC2612_ABI,
  CONFIDENTIAL_TOKEN_ABI,
  PRECOMPILED_CONTRACTS,
  getContractAddress,
  isValidChainId,
} from './utils/contracts';

export {
  createBiteConfig,
  isValidBiteChain,
} from './utils/bite';
