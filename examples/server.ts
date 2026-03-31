/**
 * Server Example - Using SKALE Encrypted Payments with @faremeter/middleware
 * 
 * This example shows how to use createFacilitatorHandler with Express middleware
 * to protect routes that require payment.
 */

import express from 'express';
import { middleware } from '@faremeter/middleware';
import { createFacilitatorHandler, skaleBaseMainnet } from '@skalenetwork/faremeter-plugin/server';

async function main() {
  const app = express();
  app.use(express.json());

  // 1. Create SKALE facilitator handler with settlement keys
  const skaleHandler = await createFacilitatorHandler(
    skaleBaseMainnet,
    process.env.SERVER_PRIVATE_KEY as `0x${string}`,
    'USDC.e',
    {
      maxRetries: 30,
      retryDelayMs: 1000,
    }
  );

  // 2. Use with middleware
  app.use(middleware({
    x402Handlers: [skaleHandler],
  }));

  // 3. Protect routes
  // Pricing: $0.01 per request (1000000 = 1 USDC with 6 decimals)
  app.post('/api/generate-image', 
    async (req, res, next) => {
      // The middleware handles payment verification and settlement
      // If we reach here, payment is valid and settled
      try {
        const image = await generateImage(req.body.prompt);
        res.json({ image });
      } catch (error) {
        next(error);
      }
    }
  );

  // Stream paid content
  app.get('/api/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    
    for await (const chunk of streamData()) {
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    }
    
    res.end();
  });

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server with SKALE encrypted payments ready on port ${PORT}`);
    console.log('Encryption happens on client, settlement on server');
  });
}

// Mock functions
async function generateImage(prompt: string): Promise<string> {
  return `https://example.com/images/${Date.now()}.png`;
}

async function* streamData() {
  for (let i = 0; i < 10; i++) {
    yield { chunk: i, data: `Data ${i}` };
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

main().catch(console.error);
