// Henter brugerens egne Strava-data. kind = athlete | zones | activities
import { session, strava, json, query } from '../_lib.js';
import { bests } from '../_power.js';
import { needConsent } from '../_account.js';
// Garmin skal krediteres, når turen kommer fra et Garmin-ur (fx "Garmin Edge 540")
const garminOf = a => /garmin/i.test(a.device_name || '') ? String(a.device_name).slice(0, 40) : /^garmin/i.test(a.external_id || '') ? 'Garmin' : undefined;
export default async function handler(req, res) {
  const q = query(req);
  let s;
  try { s = await session(req, res); } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (!s || !s.rt) return json(res, 401, { code: 'not_connected' });
  if (!(await needConsent(res, s))) return;
  const cache = q.r ? 'no-store' : 'private, max-age=300';
  try {
    if (q.kind == 'athlete') {
      const a = await strava(s, '/athlete');
      return json(res, 200, { athlete: { id: a.id, first_name: a.firstname, weight: a.weight, ftp: a.ftp } }, cache);
    }
    if (q.kind == 'zones') {
      const [z, a] = await Promise.all([strava(s, '/athlete/zones').catch(() => ({})), strava(s, '/athlete')]);
      const zs = arr => (arr || []).map((x, i) => ({ zone: i + 1, min: x.min, max: x.max > 0 ? x.max : null }));
      return json(res, 200, { ftp: a.ftp || null, heart_rate_zones: zs(z.heart_rate && z.heart_rate.zones), power_zones: zs(z.power && z.power.zones) }, cache);
    }
    if (q.kind == 'activities') {
      const page = Math.max(1, Math.min(20, Number(q.page) || 1));
      const list = await strava(s, '/athlete/activities', { after: q.after, before: q.before, page, per_page: 100 });
      return json(res, 200, { activities: list.map(a => ({ id: a.id, name: a.name, sport_type: a.sport_type || a.type, start_local: a.start_date_local,
        trainer: a.trainer, average_watts: a.average_watts, weighted_average_watts: a.weighted_average_watts, device_watts: a.device_watts,
        garmin: garminOf(a), average_heartrate: a.average_heartrate, max_heartrate: a.max_heartrate,
        summary: { moving_time: a.moving_time, relative_effort: a.suffer_score, distance: a.distance, elevation_gain: a.total_elevation_gain,
          kudos_count: a.kudos_count, pr_count: a.pr_count, total_calories: a.kilojoules } })), page, has_next_page: list.length == 100 }, cache);
    }
    if (q.kind == 'power') {
      // Én tur ad gangen, så Strava-grænserne overholdes; appen husker resultatet i højst 7 dage (Stravas regel).
      if (!/^\d{1,20}$/.test(q.id || '')) return json(res, 400, { code: 'bad_request' });
      const st = await strava(s, `/activities/${q.id}/streams`, { keys: 'watts,time', key_by_type: 'true' });
      const b = st.watts && st.time ? bests(st.time.data, st.watts.data) : {};
      return json(res, 200, { id: q.id, b }, 'no-store');
    }
    json(res, 400, { code: 'bad_request' });
  } catch (e) {
    if (e.status == 401) return json(res, 401, { code: 'not_connected' });
    if (e.status == 404 && q.kind == 'power') return json(res, 200, { id: q.id, b: {} }, 'no-store');
    if (e.status == 429) return json(res, 429, { code: 'rate_limited', retryAfter: e.retryAfter });
    json(res, 502, { code: 'upstream_error' });
  }
}
