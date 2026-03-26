/**
 * weekly-newsletter.mjs
 * Scheduled Netlify Function — runs every Monday at 8am PT.
 * Fetches bioRxiv papers → ranks with Claude → sends email via Resend.
 */

import { getStore } from '@netlify/blobs';

// Schedule: every Monday at 8am PT (15:00 UTC)
export const config = {
  schedule: '0 15 * * 1',
};

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const RESEND_API_KEY     = process.env.RESEND_API_KEY;
const FROM_EMAIL         = process.env.FROM_EMAIL || 'paperscraper@biopunk.io';
const REPLY_TO           = process.env.REPLY_TO   || 'elliot@biopunk.io';

const DEFAULT_CATEGORIES = ['synthetic-biology', 'bioengineering', 'pharmacology'];
const DEFAULT_FOCUS      = ['Synthetic Biology', 'Biotechnology', 'Drug Discovery', 'Gene Editing'];

// ── bioRxiv fetch ─────────────────────────────────────────────────────────────
async function fetchBioRxiv(days = 7) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  const fmt = d => d.toISOString().split('T')[0];
  const dateRange = `${fmt(start)}/${fmt(end)}`;

  const resp = await fetch(`https://api.biorxiv.org/details/biorxiv/${dateRange}/0/json`);
  const data = await resp.json();
  return data.collection || [];
}

// ── Claude ranking ────────────────────────────────────────────────────────────
async function rankPapers(papers, focusAreas) {
  const abstracts = papers.slice(0, 80).map((p, i) =>
    `[${i}] TITLE: ${p.title}\nCATEGORY: ${p.category || 'Biology'}\nABSTRACT: ${(p.abstract || '').substring(0, 400)}`
  ).join('\n\n---\n\n');

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-5',
      max_tokens: 2000,
      system: `You are a scientific intelligence analyst. Score each paper's relevance (1-10) to these focus areas: ${focusAreas.join(', ')}. Select the top 10 most relevant papers and explain in 1-2 sentences exactly why each matters. Respond ONLY with valid JSON: {"ranked": [{"index": N, "score": X, "reason": "..."}]}`,
      messages: [{
        role: 'user',
        content: `Papers:\n\n${abstracts}\n\nReturn top 10 as JSON.`,
      }],
    }),
  });

  const data = await resp.json();
  const text = data.content?.[0]?.text || '{}';
  const match = text.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(match[0]);
  return parsed.ranked || [];
}

// ── Email HTML builder ────────────────────────────────────────────────────────
function buildEmailHtml(rankedPapers, allPapers, focusAreas, weekStr) {
  const papersHtml = rankedPapers.map(r => {
    const p = allPapers[r.index] || {};
    const scoreColor = r.score >= 8 ? '#00aa44' : r.score >= 6 ? '#cc8800' : '#cc0077';
    const borderColor = r.score >= 8 ? '#00cc66' : r.score >= 6 ? '#ffaa00' : '#ff0099';
    const bgColor = r.score >= 8 ? '#e6fff2' : r.score >= 6 ? '#fff8e6' : '#ffe6f5';
    const authors = (p.authors || '').split(';').slice(0, 3).join(', ') + (p.authors?.split(';').length > 3 ? ' et al.' : '');
    const doi = p.doi ? `https://doi.org/${p.doi}` : '#';

    return `
      <div style="border-left:4px solid ${borderColor};padding:16px 20px;margin-bottom:16px;background:#fff;border-radius:0 8px 8px 0;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
        <div style="display:inline-block;padding:2px 10px;border-radius:12px;font-size:12px;font-weight:700;background:${bgColor};color:${scoreColor};margin-bottom:8px;">◈ ${r.score}/10</div>
        <div style="font-size:15px;font-weight:700;color:#111;margin-bottom:4px;line-height:1.4;">
          <a href="${doi}" style="color:#5500cc;text-decoration:none;">${p.title || 'Untitled'}</a>
        </div>
        <div style="font-size:12px;color:#666;margin-bottom:8px;">${authors || 'Unknown authors'} · ${p.date || ''}</div>
        <div style="font-size:13px;color:#333;line-height:1.6;font-style:italic;">${r.reason}</div>
      </div>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PaperScraper3000 — ${weekStr}</title>
</head>
<body style="margin:0;padding:0;background:#f0f0f5;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0f5;padding:40px 20px;">
    <tr><td>
      <table width="640" align="center" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.12);">

        <!-- Header -->
        <tr><td style="background:linear-gradient(135deg,#0a0014,#1a003a);padding:32px 40px;text-align:center;border-bottom:3px solid #9b00ff;">
          <div style="font-family:monospace;font-size:24px;font-weight:900;background:linear-gradient(135deg,#ff0099,#9b00ff,#00f5ff);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;letter-spacing:2px;">PaperScraper3000</div>
          <div style="font-family:monospace;font-size:11px;color:#8870aa;letter-spacing:3px;margin-top:6px;">WEEK OF ${weekStr.toUpperCase()} · BIORXIV INTELLIGENCE</div>
        </td></tr>

        <!-- Intro -->
        <tr><td style="padding:28px 40px 8px;background:#fafafa;">
          <p style="font-size:15px;color:#444;line-height:1.7;margin:0 0 24px;">
            Your weekly dose of the most relevant preprints — curated from bioRxiv and ranked by AI
            based on <strong>${focusAreas.slice(0,3).join(', ')}</strong> relevance.
          </p>
          ${papersHtml}
        </td></tr>

        <!-- Footer -->
        <tr><td style="padding:20px 40px;background:#f0f0f5;font-size:11px;color:#888;text-align:center;line-height:1.8;border-top:1px solid #e0e0e0;">
          Rankings are AI estimates (Claude Sonnet) and should not replace expert review.<br>
          Papers are preprints and have not been peer reviewed.<br><br>
          <strong>PaperScraper3000</strong> by RetroFutureWave · <a href="{{unsubscribe_url}}" style="color:#9b00ff;">Unsubscribe</a>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ── Send email via Resend ─────────────────────────────────────────────────────
async function sendEmail(to, subject, html) {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      reply_to: REPLY_TO,
      to: [to],
      subject,
      html,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Resend error: ${err}`);
  }

  return await resp.json();
}

// ── Main handler ──────────────────────────────────────────────────────────────
export async function handler() {
  console.log('Weekly newsletter job started');

  const weekStr = new Date().toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric'
  });

  try {
    // 1. Fetch subscribers
    const store = getStore('subscribers');
    let subscribers = [];
    try {
      subscribers = await store.get('list', { type: 'json' }) || [];
    } catch { /* no subscribers yet */ }

    console.log(`Found ${subscribers.length} subscribers`);

    if (subscribers.length === 0) {
      return { statusCode: 200, body: 'No subscribers yet' };
    }

    // 2. Fetch papers
    console.log('Fetching bioRxiv papers...');
    const allPapers = await fetchBioRxiv(7);
    console.log(`Fetched ${allPapers.length} papers`);

    // 3. Rank with Claude (use default focus areas for the shared newsletter)
    console.log('Ranking with Claude...');
    const ranked = await rankPapers(allPapers, DEFAULT_FOCUS);
    console.log(`Ranked ${ranked.length} papers`);

    // 4. Build newsletter HTML
    const html = buildEmailHtml(ranked, allPapers, DEFAULT_FOCUS, weekStr);
    const subject = `PaperScraper3000 — Top Papers: ${weekStr}`;

    // 5. Send to all subscribers
    let sent = 0, errors = 0;
    for (const sub of subscribers) {
      try {
        await sendEmail(sub.email, subject, html);
        sent++;
        console.log(`Sent to ${sub.email}`);
        await new Promise(r => setTimeout(r, 100)); // gentle rate limit
      } catch (e) {
        console.error(`Failed to send to ${sub.email}:`, e.message);
        errors++;
      }
    }

    console.log(`Newsletter complete: ${sent} sent, ${errors} errors`);
    return {
      statusCode: 200,
      body: JSON.stringify({ sent, errors, total: subscribers.length }),
    };

  } catch (e) {
    console.error('Weekly newsletter failed:', e);
    return { statusCode: 500, body: e.message };
  }
}
