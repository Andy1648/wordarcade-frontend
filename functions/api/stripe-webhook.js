// Cloudflare Pages Function: POST /api/stripe-webhook — the port of the Vercel api/stripe-webhook.js. Same handler
// (api/_lib/pay.js handleWebhook): the signature is checked over the RAW body with constructEventAsync, which the
// Stripe worker build runs on SubtleCrypto. Not behind the flag: refunds and disputes must still claw when payments
// are off. Stripe's endpoint: https://typeaword.com/api/stripe-webhook.
import Stripe from 'stripe';
import { handleWebhook, serviceRpc } from '../../api/_lib/pay.js';

const fetchImpl = (...a) => fetch(...a);
let stripe = null;
let stripeKey = '';
export async function onRequestPost({ request, env }) {
  // the client only verifies signatures here (no API call), but it still needs a key to construct
  if (env.STRIPE_SECRET_KEY && stripeKey !== env.STRIPE_SECRET_KEY) {
    stripe = new Stripe(env.STRIPE_SECRET_KEY);
    stripeKey = env.STRIPE_SECRET_KEY;
  }
  return handleWebhook(request, { stripe: env.STRIPE_SECRET_KEY ? stripe : null, rpc: serviceRpc(env, fetchImpl), env });
}
