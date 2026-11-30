import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import type { ActivitySource, LanguagePreference, OfflineQueueItem } from './src/shared/types.ts';
import {
  chatWithBusinessAdvisor,
  connectGeminiLiveVoiceSession,
  interpretVoiceWithGemini,
  synthesizeSpeechWithGemini,
  transcribeAudioWithGemini,
  type ChatTurnInput,
} from './src/server/aiService.ts';
import { storeService } from './src/server/store.ts';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/store', (_req, res) => {
    res.json(storeService.getState());
  });

  app.post('/api/settings', async (req, res) => {
    try {
      const state = await storeService.updateSettings(req.body || {});
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings' });
    }
  });

  app.post('/api/demo/reset', async (_req, res) => {
    const state = await storeService.resetDemo();
    res.json(state);
  });

  app.post('/api/store/blank', async (req, res) => {
    const { shopName, ownerName } = req.body || {};
    const state = await storeService.startBlankStore(shopName, ownerName);
    res.json(state);
  });

  app.post('/api/privacy/clear-voice', async (_req, res) => {
    const state = await storeService.clearVoiceHistory();
    res.json(state);
  });

  app.get('/api/export', (_req, res) => {
    const state = storeService.getState();
    res.setHeader('Content-Disposition', 'attachment; filename="vyaaparaid-store-backup.json"');
    res.json(state);
  });

  // Voice endpoints
  app.post('/api/voice/transcribe', async (req, res) => {
    const { audioBase64, mimeType, speechHint } = req.body || {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Missing audioBase64 payload' });
      return;
    }
    const result = await transcribeAudioWithGemini(
      audioBase64,
      mimeType || 'audio/webm',
      storeService.getState(),
      typeof speechHint === 'string' ? speechHint : undefined
    );
    res.json(result);
  });

  app.post('/api/voice/interpret', async (req, res) => {
    const { transcript, preferredLanguage, conversationContext, voiceOutputMode } = req.body || {};
    if (!transcript || typeof transcript !== 'string') {
      res.status(400).json({ error: 'Missing transcript' });
      return;
    }
    const state = storeService.getState();
    const lang: LanguagePreference = preferredLanguage === 'en' ? 'en' : preferredLanguage === 'hi' ? 'hi' : state.shop.language || 'hi';
    const outputMode = voiceOutputMode === 'hi' || voiceOutputMode === 'en' ? voiceOutputMode : 'auto';
    const result = await interpretVoiceWithGemini(transcript, state, lang, conversationContext, outputMode);
    res.json(result);
  });

  app.post('/api/voice/tts', async (req, res) => {
    const { text, language } = req.body || {};
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Missing text' });
      return;
    }
    const result = await synthesizeSpeechWithGemini(text, language === 'en' ? 'en' : 'hi');
    res.json(result);
  });

  app.post('/api/voice/history', async (req, res) => {
    const entry = await storeService.addVoiceSession(req.body);
    res.json({ entry, state: storeService.getState() });
  });

  // Multi-turn Business Advisor Chatbot endpoint (gemini-4-hydrogen / gemini-3.1-flash-lite)
  app.post('/api/chat', async (req, res) => {
    const { message, history, speedMode, preferredLanguage } = req.body || {};
    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Missing message' });
      return;
    }
    const state = storeService.getState();
    const lang: LanguagePreference =
      preferredLanguage === 'en' ? 'en' : preferredLanguage === 'hi' ? 'hi' : state.shop.language || 'hi';
    const cleanHistory: ChatTurnInput[] = Array.isArray(history)
      ? history
          .filter(
            (h): h is ChatTurnInput =>
              Boolean(h) &&
              (h.role === 'user' || h.role === 'model') &&
              typeof h.text === 'string' &&
              h.text.trim().length > 0
          )
      : [];

    const result = await chatWithBusinessAdvisor({
      message: message.trim(),
      history: cleanHistory,
      speedMode: speedMode === 'fast' ? 'fast' : 'balanced',
      state,
      preferredLanguage: lang,
    });

    if (result.error) {
      res.status(result.statusCode || 502).json({ error: result.error });
      return;
    }

    res.json({
      reply: result.reply,
      model: result.model,
    });
  });

  // Business mutation endpoints
  app.post('/api/sales', async (req, res) => {
    try {
      const result = await storeService.recordSale(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record sale' });
    }
  });

  app.post('/api/sales/:id/reverse', async (req, res) => {
    try {
      const state = await storeService.reverseSale(req.params.id, req.body?.reason || 'Shopkeeper correction');
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reverse sale' });
    }
  });

  app.post('/api/inventory/adjust', async (req, res) => {
    try {
      const result = await storeService.adjustStock(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to adjust stock' });
    }
  });

  app.post('/api/inventory/products', async (req, res) => {
    try {
      const result = await storeService.addProduct(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add product' });
    }
  });

  app.post('/api/expenses', async (req, res) => {
    try {
      const result = await storeService.recordExpense(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record expense' });
    }
  });

  app.post('/api/customers', async (req, res) => {
    try {
      const result = await storeService.addCustomer(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add customer' });
    }
  });

  app.post('/api/khata', async (req, res) => {
    try {
      const result = await storeService.recordCreditEntry(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update khata' });
    }
  });

  app.post('/api/cashbook/movement', async (req, res) => {
    try {
      const state = await storeService.recordCashMovement(req.body);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record cash movement' });
    }
  });

  app.post('/api/cashbook/closing', async (req, res) => {
    try {
      const result = await storeService.recordCashClosing(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record cash closing' });
    }
  });

  app.post('/api/purchase-orders', async (req, res) => {
    try {
      const result = await storeService.createPurchaseOrder(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create purchase order' });
    }
  });

  app.post('/api/purchase-orders/:id/receive', async (req, res) => {
    try {
      const state = await storeService.receivePurchaseOrder(req.params.id);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to receive purchase order' });
    }
  });

  app.post('/api/reminders', async (req, res) => {
    try {
      const result = await storeService.createReminder(req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create reminder' });
    }
  });

  app.patch('/api/reminders/:id', async (req, res) => {
    try {
      const state = await storeService.updateReminderStatus(req.params.id, req.body?.status, req.body?.dueAt);
      res.json(state);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update reminder' });
    }
  });

  // Idempotent batch sync endpoint for Offline PWA Queue
  app.post('/api/sync', async (req, res) => {
    const items = (req.body?.items || []) as OfflineQueueItem[];
    const syncedIds: string[] = [];
    const errors: Array<{ clientTxId: string; error: string }> = [];

    for (const item of items) {
      try {
        const p = item.payload as Record<string, unknown>;
        const source = (p.source as ActivitySource) || 'Offline Voice Entry';

        if (item.actionType === 'record_sale') {
          await storeService.recordSale({
            ...(p as Parameters<typeof storeService.recordSale>[0]),
            clientTxId: item.clientTxId,
            source,
          });
        } else if (item.actionType === 'stock_adjust') {
          await storeService.adjustStock({
            ...(p as Parameters<typeof storeService.adjustStock>[0]),
            clientTxId: item.clientTxId,
            source,
          });
        } else if (item.actionType === 'record_expense') {
          await storeService.recordExpense({
            ...(p as Parameters<typeof storeService.recordExpense>[0]),
            clientTxId: item.clientTxId,
            source,
          });
        } else if (item.actionType === 'credit_entry') {
          await storeService.recordCreditEntry({
            ...(p as Parameters<typeof storeService.recordCreditEntry>[0]),
            clientTxId: item.clientTxId,
            source,
          });
        } else if (item.actionType === 'cash_closing') {
          await storeService.recordCashClosing({
            ...(p as Parameters<typeof storeService.recordCashClosing>[0]),
            clientTxId: item.clientTxId,
            source,
          });
        }
        syncedIds.push(item.clientTxId);
      } catch (err) {
        errors.push({
          clientTxId: item.clientTxId,
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    res.json({
      syncedIds,
      errors,
      state: storeService.getState(),
    });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const liveWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/api/live-voice') {
        liveWss.handleUpgrade(request, socket, head, (ws) => {
          liveWss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  liveWss.on('connection', async (clientWs, request) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const state = storeService.getState();
    const langParam = reqUrl.searchParams.get('lang');
    const lang: LanguagePreference = langParam === 'en' ? 'en' : langParam === 'hi' ? 'hi' : state.shop.language || 'hi';

    let session: Awaited<ReturnType<typeof connectGeminiLiveVoiceSession>> | null = null;
    try {
      session = await connectGeminiLiveVoiceSession({
        state,
        preferredLanguage: lang,
        onAudio: (audio) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ audio }));
          }
        },
        onInputTranscript: (inputTranscript) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ inputTranscript }));
          }
        },
        onOutputTranscript: (outputTranscript) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ outputTranscript }));
          }
        },
        onInterrupted: () => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
        },
        onError: (msg) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ error: msg }));
          }
        },
        onClose: () => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
      });

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ ready: true }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Gemini Live voice session.';
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (msg.audio && typeof msg.audio === 'string') {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && typeof msg.text === 'string' && msg.text.trim()) {
          session.sendRealtimeInput({
            text: msg.text.trim(),
          });
        }
      } catch (err) {
        console.error('Invalid client live-voice payload:', err);
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // ignore close errors
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VyaaparAid server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VyaaparAid server:', err);
  process.exit(1);
});
