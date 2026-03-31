/**
 * Facilitator Example - Running a standalone SKALE settlement service
 * 
 * This example shows how to run your own facilitator service using
 * @faremeter/facilitator with the SKALE plugin handler.
 */

import { Hono } from 'hono';
import { createFacilitatorRoutes } from '@faremeter/facilitator';
import { createFacilitatorHandler, skaleBaseMainnet, skaleBaseSepolia } from '@skalenetwork/faremeter-plugin/server';

async function main() {
  // Create handlers for multiple SKALE chains
  const handlers = [
    // Mainnet handler
    await createFacilitatorHandler(
      skaleBaseMainnet,
      process.env.SKALE_MAINNET_KEY as `0x${string}`,
      'USDC.e',
      {
        maxRetries: 30,
        retryDelayMs: 1000,
      }
    ),
    
    // Testnet handler
    await createFacilitatorHandler(
      skaleBaseSepolia,
      process.env.SKALE_TESTNET_KEY as `0x${string}`,
      'USDC.e',
      {
        maxRetries: 30,
        retryDelayMs: 1000,
      }
    ),
  ];

  // Create facilitator service with standard endpoints
  const app = new Hono();
  app.route('/', createFacilitatorRoutes({ handlers }));

  // Exposed endpoints:
  // POST /accepts   - Enrich requirements with chain-specific data
  // POST /verify    - Verify payment without settling
  // POST /settle    - Verify and settle payment on-chain
  // GET  /supported - List supported networks/schemes

  const PORT = process.env.PORT || 4000;
  console.log(`SKALE Facilitator service running on port ${PORT}`);
  console.log('Endpoints: /accepts, /verify, /settle, /supported');

  // Bun.serve or Node.js equivalent
  // @ts-ignore
  if (typeof Bun !== 'undefined') {
    // @ts-ignore
    Bun.serve({
      fetch: app.fetch,
      port: PORT,
    });
  } else {
    // Node.js fallback
    const { serve } = await import('@hono/node-server');
    serve({
      fetch: app.fetch,
      port: Number(PORT),
    });
  }
}

main().catch(console.error);
