# @skalenetwork/faremeter-plugin

**A faremeter plugin for SKALE Network.** Provides encrypted and confidential token payment handlers for the x402 protocol on SKALE chains.

> This is a plugin for [faremeter](https://faremeter.xyz), not a standalone library. It extends faremeter's infrastructure with SKALE-specific payment capabilities.

## Overview

This plugin provides SKALE-specific handlers that plug into faremeter's existing middleware and fetch infrastructure:

- **Client** (`@skalenetwork/faremeter-plugin/client`) - `PaymentHandler` for encrypted payments via `@faremeter/fetch`
- **Server** (`@skalenetwork/faremeter-plugin/server`) - `FacilitatorHandler` for settlement via `@faremeter/middleware` or `@faremeter/facilitator`

**Key Features:**
- ✅ **Automatic BITE v1 encryption** - All transactions encrypted by default
- ✅ **Auto-detects confidential tokens** - eUSDC automatically uses confidential mode
- ✅ **Gasless by default** - Server pays gas via EIP-3009/EIP-2612

**Note:** This plugin does NOT duplicate faremeter's infrastructure. Instead, it provides SKALE-specific handlers that plug into faremeter's existing systems.

## Quick Start

### Client

```typescript
import { wrap } from '@faremeter/fetch';
import { skale } from '@skalenetwork/faremeter-plugin/client';
import { skaleBaseMainnet } from '@skalenetwork/faremeter-plugin';
import { createWalletClient, createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const walletClient = createWalletClient({
  account: privateKeyToAccount('0x...'),
  chain: skaleBaseMainnet,
  transport: http(),
});

const publicClient = createPublicClient({
  chain: skaleBaseMainnet,
  transport: http(),
});

// Create handler - encryption is automatic!
const handler = skale.charge({
  walletClient,
  publicClient,
  account: walletClient.account,
  chain: walletClient.chain,
});

const paidFetch = wrap(globalThis.fetch, { handlers: [handler] });
const response = await paidFetch('https://api.example.com/paid');
```

**See full example:** `examples/client.ts`

### Server (Middleware)

```typescript
import express from 'express';
import { middleware } from '@faremeter/middleware';
import { createFacilitatorHandler, skaleBaseMainnet } from '@skalenetwork/faremeter-plugin/server';

const app = express();

const handler = await createFacilitatorHandler(
  skaleBaseMainnet,
  process.env.SERVER_PRIVATE_KEY,
  'USDC.e'
);

app.use(middleware({ x402Handlers: [handler] }));

app.post('/api/paid', (req, res) => {
  res.json({ data: 'Premium content' });
});
```

**See full example:** `examples/server.ts`

### Facilitator Service

```typescript
import { Hono } from 'hono';
import { createFacilitatorRoutes } from '@faremeter/facilitator';
import { createFacilitatorHandler, skaleBaseMainnet } from '@skalenetwork/faremeter-plugin/server';

const handler = await createFacilitatorHandler(
  skaleBaseMainnet,
  process.env.SERVER_PRIVATE_KEY,
  'USDC.e'
);

const app = new Hono();
app.route('/', createFacilitatorRoutes({ handlers: [handler] }));
app.fire();
```

**See full example:** `examples/facilitator.ts`

## Build Commands

```bash
bun install
bun run build
bun run typecheck
```

## Exports

| Path | Purpose |
|------|---------|
| `@skalenetwork/faremeter-plugin` | Chains, tokens, types |
| `@skalenetwork/faremeter-plugin/client` | `PaymentHandler` |
| `@skalenetwork/faremeter-plugin/server` | `createFacilitatorHandler` |

## Supported Chains

| Chain | ID | Features |
|-------|-----|----------|
| SKALE Base Mainnet | 1187947933 | Encrypted |
| SKALE Base Sepolia | 324705682 | Encrypted |
| BITE Sandbox | 103698795 | Encrypted + Confidential |

## Payment Modes

All modes use BITE v1 encryption:

| Mode | Gasless | Confidential |
|------|---------|--------------|
| `encrypted-eip3009` | ✅ EIP-3009 | ❌ |
| `encrypted-eip2612` | ✅ EIP-2612 | ❌ |
| `encrypted-transfer` | ❌ | ❌ |
| `confidential-eip3009` | ✅ EIP-3009 | ✅ |
| `confidential-eip2612` | ✅ EIP-2612 | ✅ |

**Defaults:**
- Encrypted: ✅ (always)
- Gasless: `eip3009` (server pays gas)
- Confidential: Auto-detected for eUSDC

## API

### Client

```typescript
import { skale } from '@skalenetwork/faremeter-plugin/client';

const handler = skale.charge({
  walletClient,
  publicClient,
  account,
  chain,
  extensions?: {
    gasless?: 'eip3009' | 'eip2612' | false  // default: 'eip3009'
  }
});
```

### Server

```typescript
import { createFacilitatorHandler } from '@skalenetwork/faremeter-plugin/server';

const handler = await createFacilitatorHandler(
  chain,           // e.g., skaleBaseMainnet
  privateKey,      // Server's settlement key
  tokenSymbol,     // 'USDC.e' or 'eUSDC'
  {
    maxRetries?: 30,
    retryDelayMs?: 1000,
  }
);
```

## Architecture

```
Client                                          Server
  │                                               │
  ├─ 1. Create encrypted auth (EIP-3009) ───────┤
  ├─ 2. Encrypt with BITE v1 ───────────────────┤
  ├─ 3. Send encrypted payload ───────────────────┤
  │                                               ├─ 4. Verify
  │                                               ├─ 5. Submit tx
  │                                               ├─ 6. Return content
  └─ 7. Receive response ◄────────────────────────┘
```

**How it works:**
1. Client creates authorization/permit
2. Encrypts transaction data with BITE v1
3. Sends to server
4. Server validates and settles on-chain
5. Server serves content

## Dependencies

- `viem` ^2.21.0
- `@skalenetwork/bite` ^0.8.1
- `@faremeter/types` ^0.19.0
- `@faremeter/fetch` ^0.19.0

## License

MIT
