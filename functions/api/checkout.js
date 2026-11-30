// Cloudflare Pages Function: POST /api/checkout { pack, secret, access } -> { url } — the port of the Vercel
// api/checkout.js. Same handler (api/_lib/pay.js handleCheckout, which takes `env` injected: Workers have no
// process.env), same request/response shapes, so the client is unchanged. Stripe resolves to its worker build here
// (fetch HTTP client) through wrangler's `workerd` export condition.
// Runtime vars on the Pages project "typeaword": STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY
// (secrets, pasted by Andy) + VITE_PAYMENTS_ON / SUPABASE_URL / VITE_SUPABASE_ANON_KEY / PUBLIC_SITE_URL (synced by
// .github/workflows/deploy.yml).
import Stripe from 'stripe';
import { handleCheckout, paymentsEnabled, serviceRpc, verifyAuthUser } from '../../api/_lib/pay.js';

const fetchImpl = (...a) => fetch(...a); // never call a detached fetch with a foreign `this` (Workers: Illegal invocation)
let stripe = null;
let stripeKey = '';
export async function onRequestPost({ request, env }) {
  const on = paymentsEnabled(env);
  if (on && stripeKey !== env.STRIPE_SECRET_KEY) {
    stripe = new Stripe(env.STRIPE_SECRET_KEY);
    stripeKey = env.STRIPE_SECRET_KEY;
  }
  return handleCheckout(request, {
    stripe: on ? stripe : null,
    rpc: serviceRpc(env, fetchImpl),
    env,
    authUser: verifyAuthUser(env, fetchImpl),
  });
}
