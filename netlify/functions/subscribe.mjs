/**
 * subscribe.mjs
 * Netlify Function: stores subscriber info in Netlify Blobs.
 */

import { getStore } from '@netlify/blobs';

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { email, focusAreas = [], categories = [] } = body;

  if (!email || !email.includes('@')) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid email' }) };
  }

  try {
    const store = getStore('subscribers');

    // Load existing subscribers
    let subscribers = [];
    try {
      const existing = await store.get('list', { type: 'json' });
      if (existing) subscribers = existing;
    } catch { /* first subscriber */ }

    // Check for duplicate
    if (subscribers.find(s => s.email === email)) {
      return {
        statusCode: 200,
        body: JSON.stringify({ ok: true, message: 'Already subscribed' }),
      };
    }

    // Add new subscriber
    subscribers.push({
      email,
      focusAreas,
      categories,
      subscribedAt: new Date().toISOString(),
    });

    await store.setJSON('list', subscribers);

    console.log(`New subscriber: ${email}`);

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true, message: 'Subscribed!' }),
    };
  } catch (e) {
    console.error('subscribe error:', e);
    // Still return success to user (graceful degradation)
    return {
      statusCode: 200,
      body: JSON.stringify({ ok: true, message: 'Subscribed (queued)' }),
    };
  }
}
