import type { Hex, Address } from 'viem';
import type { BiteConfig } from './types';

export type { BiteConfig };

export interface CommitteeInfo {
  blsKeys: string[];
  threshold: number;
  nodeCount: number;
}

export interface EncryptedTransaction {
  encryptedData: Hex;
  commitment: Hex;
}

export interface BiteClient {
  encrypt(data: Hex): Promise<EncryptedTransaction>;
  getCommitteeInfo(): Promise<CommitteeInfo>;
  submitCTX(encryptedData: Hex): Promise<Hex>;
}

export function createBiteConfig(chainId: number): BiteConfig {
  return {
    chainId,
    version: '2',
  };
}

export function isValidBiteChain(chainId: number): boolean {
  const validChains = [103698795];
  return validChains.includes(chainId);
}

export async function encryptPaymentTx(
  bite: BiteClient,
  tokenAddress: Address,
  callData: Hex
): Promise<EncryptedTransaction> {
  const dataWithRecipient: Hex = `0x${tokenAddress.slice(2)}${callData.slice(2)}`;
  return bite.encrypt(dataWithRecipient);
}

export async function getCommitteeInfo(bite: BiteClient): Promise<CommitteeInfo> {
  return bite.getCommitteeInfo();
}

export type { EncryptedTransaction, CommitteeInfo as BiteCommitteeInfo };
