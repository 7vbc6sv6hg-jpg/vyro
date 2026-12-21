// Sender brugeren til Strava for at give VeloFeed adgang.
import crypto from 'node:crypto';
import { STRAVA, origin, setCookie, redirect } from '../_lib.js';
export default function handler(req, res) {
  const state = crypto.randomBytes(16).toString('hex');
  setCookie(req, res, 'vyro_state', state, 600);
  const u = new URL(STRAVA + '/oauth/authorize');
  u.search = new URLSearchParams({ client_id: process.env.STRAVA_CLIENT_ID, redirect_uri: origin(req) + '/api/strava/callback',
    response_type: 'code', approval_prompt: 'auto', scope: 'read,activity:read_all,profile:read_all', state }).toString();
  redirect(res, u.toString());
}
