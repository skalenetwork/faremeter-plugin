/**
 * @title SKALE Rides Package
 * @description High-level payer interface for SKALE confidential payments
 * @packageDocumentation
 * 
 * This package provides a pre-configured, high-level interface for making
 * encrypted and confidential token payments on SKALE chains. It's similar to
 * @faremeter/rides but specifically configured for SKALE's BITE encryption.
 * 
 * @example
 * ```typescript
 * import { skalePayer } from '@skalenetwork/faremeter-plugin/rides';
 * 
 * // Add your wallet
 * await skalePayer.addLocalWallet({
 *   privateKey: '0x...',
 *   chain: 'skale-base'
 * });
 * 
 * // Make encrypted payments automatically
 * const response = await skalePayer.fetch('https://api.example.com/paid-endpoint');
 * ```
 */

// High-level rides-style API
export { createSkalePayer, skalePayer } from './payer';
export type { 
  CreateSkalePayerArgs, 
  SkalePayer,
  SkaleWalletInput 
} from './payer';
