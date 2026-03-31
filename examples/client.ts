/**
 * Client Example - Using SKALE Encrypted Payments with @faremeter/fetch
 * 
 * This example shows how to create a PaymentHandler and use it with
 * faremeter's fetch wrapper to make encrypted payments on SKALE.
 */

import { wrap } from '@faremeter/fetch';
import { skale } from '@skalenetwork/faremeter-plugin/client';
import { skaleBaseMainnet } from '@skalenetwork/faremeter-plugin';
import { createWalletClient, createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

async function main() {
  // 1. Setup viem clients
  const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);

  const walletClient = createWalletClient({
    account,
    chain: skaleBaseMainnet,
    transport: http(),
  });

  const publicClient = createPublicClient({
    chain: skaleBaseMainnet,
    transport: http(),
  });

  // 2. Create SKALE payment handler
  // Note: Encryption is automatic! BITE v1 encryption is used by default.
  const skaleHandler = skale.charge({
    walletClient,
    publicClient,
    account: walletClient.account,
    chain: walletClient.chain,
    extensions: {
      // Optional: defaults to encrypted-eip3009 (server pays gas)
      gasless: 'eip3009',
    },
  });

  // 3. Wrap fetch with SKALE handler
  const paidFetch = wrap(globalThis.fetch, {
    handlers: [skaleHandler],
  });

  // 4. Make paid requests
  // The handler will automatically:
  // - Create encrypted EIP-3009 authorization
  // - Encrypt transaction with BITE
  // - Handle 402 responses
  // - Retry on failure
  const response = await paidFetch('https://api.example.com/paid-endpoint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'What is the weather?' }),
  });

  const data = await response.json();
  console.log('Response:', data);
}

main().catch(console.error);
