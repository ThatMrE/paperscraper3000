/**
 * rank-papers.mjs
 * Netlify Function: receives paper abstracts, sends to Claude, returns ranked list
 * with per-paper one-sentence "why this is interesting" insight.
 */

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    return { statusCode: 500, body: JSON.stringify({ error: 'ANTHROPIC_API_KEY not configured' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { abstracts, focusAreas = [] } = body;

  const focusStr = Array.isArray(focusAreas) && focusAreas.length
    ? focusAreas.join(', ')
    : 'synthetic biology, bioengineering, drug discovery, gene editing';

  const systemPrompt = `You are a sharp scientific intelligence curator for researchers in ${focusStr}.

Your job: read each paper abstract and do two things:
1. Score its relevance to the focus areas (1-10)
2. Write ONE punchy sentence that captures what makes this paper genuinely interesting, novel, or surprising — NOT just what it's about, but WHY it matters. Think of it like a tweet from an excited scientist: specific, vivid, and opinionated.

Bad example: "This paper studies protein folding using machine learning."
Good example: "They cracked a 40-year-old mystery in chaperone biology by showing that Hsp70 uses a previously unknown ATP hydrolysis trick — and it changes how we think about proteostasis in aging."

Respond ONLY with valid JSON, no markdown, no commentary:
{"ranked": [{"index": <N>, "score": <1-10>, "reason": "<one punchy sentence>"}]}

Return ONLY the top 10 most relevant papers, sorted by score descending. Do not include papers with score < 4.`;

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 3000,
        system: systemPrompt,
        messages: [{
          role: 'user',
          content: `Papers to analyze:\n\n${abstracts}`,
        }],
      }),
    });

    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`Anthropic API error ${resp.status}: ${err}`);
    }

    const data = await resp.json();
    const content = data.content?.[0]?.text || '{}';

    // Extract JSON — handle markdown code fences if Claude wraps it
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found in Claude response');

    const parsed = JSON.parse(jsonMatch[0]);

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify(parsed),
    };
  } catch (e) {
    console.error('rank-papers error:', e.message);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: e.message }),
    };
  }
}
