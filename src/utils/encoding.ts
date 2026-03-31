import type { Address, Hex } from 'viem';
import { encodeFunctionData, toHex, hexToBytes, bytesToHex } from 'viem';
import { ERC20_ABI, EIP3009_ABI, ERC2612_ABI } from './contracts';
import type { Authorization, AuthorizationSignature, Permit, PermitSignature } from './types';

function parseSignatureFromHex(signatureHex: Hex): { v: number; r: Hex; s: Hex } {
  const bytes = hexToBytes(signatureHex);
  if (bytes.length !== 65) {
    throw new Error('Invalid signature length');
  }
  const r = bytesToHex(bytes.slice(0, 32));
  const s = bytesToHex(bytes.slice(32, 64));
  const v = bytes[64];
  return { v, r, s };
}

function generateNonce(): Hex {
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 32; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toHex(bytes);
}

export function createAuthorization(
  from: Address,
  to: Address,
  value: bigint,
  validDuration: number = 300
): Authorization {
  const now = Math.floor(Date.now() / 1000);

  return {
    from,
    to,
    value,
    validAfter: BigInt(now),
    validBefore: BigInt(now + validDuration),
    nonce: generateNonce(),
  };
}

export function encodeTransfer(to: Address, value: bigint): Hex {
  return encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'transfer',
    args: [to, value],
  });
}

export function encodeApprove(spender: Address, value: bigint): Hex {
  return encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [spender, value],
  });
}

export function encodeBalanceOf(account: Address): Hex {
  return encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [account],
  });
}

export function encodeAuthorizationCall(
  authorization: Authorization,
  signature: AuthorizationSignature
): Hex {
  return encodeFunctionData({
    abi: EIP3009_ABI,
    functionName: 'transferWithAuthorization',
    args: [
      authorization.from,
      authorization.to,
      authorization.value,
      authorization.validAfter,
      authorization.validBefore,
      authorization.nonce,
      signature.v,
      signature.r,
      signature.s,
    ],
  });
}

export function encodePermitCall(permit: Permit, signature: PermitSignature): Hex {
  return encodeFunctionData({
    abi: ERC2612_ABI,
    functionName: 'permit',
    args: [
      permit.owner,
      permit.spender,
      permit.value,
      permit.deadline,
      signature.v,
      signature.r,
      signature.s,
    ],
  });
}

export function normalizeSignature(signatureHex: Hex): { v: number; r: Hex; s: Hex } {
  return parseSignatureFromHex(signatureHex);
}
