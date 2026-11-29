/**
 * Pituli — Optional Cloudflare Worker Proxy (Built by Shibbux)
 * Deploy alongside static dist/ on Cloudflare Pages or Firebase Hosting.
 * Set secret via: wrangler secret put GEMINI_API_KEY
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigin = env.ALLOWED_ORIGIN || '*';
    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, product: 'Pituli', author: 'Shibbux', runtime: 'cloudflare-worker' }, { headers: corsHeaders });
    }

    if (url.pathname === '/api/ai/assist' && request.method === 'POST') {
      if (!env.GEMINI_API_KEY) {
        return Response.json({ error: 'GEMINI_API_KEY secret is not configured.' }, { status: 500, headers: corsHeaders });
      }
      const body = await request.json();
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        return Response.json({ error: 'Prompt is required.' }, { status: 400, headers: corsHeaders });
      }

      const model = 'gemini-4-hydrogen';
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
          }),
        }
      );

      const data = await geminiRes.json();
      if (!geminiRes.ok) {
        return Response.json({ error: data?.error?.message || 'Gemini API error' }, { status: geminiRes.status, headers: corsHeaders });
      }
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
      return Response.json({ model, reply, proposedCode: null }, { headers: corsHeaders });
    }

    return Response.json({ error: 'Not found' }, { status: 404, headers: corsHeaders });
  },
};
