// Offline time jump: advance the clock and let the catgirl keep living while away.
const MAX_OFFLINE = 7 * 86400;
const STEP = 300;
const MIN_OFFLINE = 120;

function formatDuration(G, seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return G.t('offline.minutes', { n: minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? G.t('offline.hoursMinutes', { h: hours, m: rest }) : G.t('offline.hours', { n: hours });
  const days = Math.floor(hours / 24);
  const left = hours % 24;
  return left ? G.t('offline.daysHours', { d: days, h: left }) : G.t('offline.days', { n: days });
}

function formatActivities(done) {
  const rows = [...done.entries()].sort((a, b) => b[1] - a[1]);
  const shown = rows.slice(0, 4).map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
  return shown.join('、');
}

export function applyOffline(G) {
  const lastSeen = Number(G.state?.lastSeen) || 0;
  if (!lastSeen) return null;
  const elapsed = (Date.now() - lastSeen) / 1000;
  if (!Number.isFinite(elapsed) || elapsed < MIN_OFFLINE) return null;

  const seconds = Math.min(MAX_OFFLINE, elapsed);
  const cat = G.catgirl;
  const time = G.time;
  if (!cat || !time) return null;

  const done = new Map();
  let remaining = seconds;
  const wasMuted = time.muted;
  time.muted = true;
  try {
    while (remaining > 0) {
      const step = Math.min(STEP, remaining);
      remaining -= step;
      time.advance(G, step);
      cat.decay(step);
      if (!cat.activity) cat.choose(G, true);
      if (cat.activity && time.now >= cat.activityUntil) {
        const activity = cat.activity;
        cat.finish(G, true);
        done.set(activity.name, (done.get(activity.name) || 0) + 1);
      }
    }
  } finally {
    time.muted = wasMuted;
  }

  G.state.lastSeen = Date.now();
  const list = formatActivities(done);
  const needs = cat.needs;
  // Log oldest first; the HUD prepends, so the away line ends up on top.
  G.log(G.t('log.offlineNeeds', {
    hunger: Math.round(needs.hunger),
    energy: Math.round(needs.energy),
    mood: Math.round(needs.mood),
  }));
  if (cat.activity) G.log(G.t('log.offlineNow', { name: cat.activity.name }));
  else if (!list) G.log(G.t('log.offlineIdle'));
  if (list) G.log(G.t('log.offlineDid', { list }));
  G.log(G.t('log.offlineAway', { duration: formatDuration(G, seconds) }));

  const summary = {
    seconds,
    activities: [...done.entries()].map(([name, count]) => ({ name, count })),
    needs: { ...needs },
  };
  G.offlineSummary = summary;
  return summary;
}
