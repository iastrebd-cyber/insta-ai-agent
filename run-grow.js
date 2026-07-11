// Audience-growth engine runner: build a target list from seed accounts'
// commenters/followers and engage each (like, optional comment) with the
// existing safety throttling. Cookie session, no server, no shutdown.
//
// Tunable via env (all optional, sensible defaults in growByEngagingAudience):
//   IG_GROWTH_SEED_ACCOUNTS=acc1,acc2     seed accounts whose audience to target
//   IG_GROWTH_SOURCE=commenters           commenters | followers | both
//       (followers is best-effort — IG's virtualized modal yields few rows)
//   IG_GROWTH_SEED_POSTS=3                posts per seed to read commenters from
//   IG_GROWTH_FOLLOWERS_PER_SEED=15       followers to scrape per seed
//   IG_GROWTH_MAX_TARGETS=20              users to engage per run
//   IG_GROWTH_LIKES_PER_USER=2            likes per targeted user
//   IG_GROWTH_COMMENTS_PER_USER=0         comments per targeted user (0 = like-only)
//   IG_GROWTH_USER_DELAY_MIN_MS / _MAX_MS pause between users
//   IG_GROWTH_REVISIT_DAYS=30             don't re-target a user engaged within this many days
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { getIgClient, closeIgClient } = require('./build/client/Instagram');

// Shared lock with scripts/auto-grow.ps1 (same path, same 2h freshness window)
// so a manual `node run-grow.js` and the scheduled watchdog can never run at
// the same time on the same IG session.
// auto-grow.ps1 already creates/removes this lock itself around the node call
// and sets IG_GROW_LOCK_MANAGED=1 so we don't fight over ownership — without
// that flag, checking freshness here would see the lock IT just created and
// wrongly conclude another run is active.
const lockPath = path.join(__dirname, 'logs', 'auto', 'grow.lock');
const LOCK_FRESH_MS = 2 * 60 * 60 * 1000;
const lockManagedByCaller = process.env.IG_GROW_LOCK_MANAGED === '1';

function lockIsFresh() {
  try {
    return Date.now() - fs.statSync(lockPath).mtimeMs < LOCK_FRESH_MS;
  } catch {
    return false;
  }
}

(async () => {
  if (!lockManagedByCaller) {
    if (lockIsFresh()) {
      console.log('[GROW] Another run is active (fresh lock) — skipping.');
      process.exit(0);
    }
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
    fs.writeFileSync(lockPath, String(process.pid));
  }
  try {
    const client = await getIgClient(process.env.IGusername, process.env.IGpassword);
    console.log('[GROW] Session ready — running audience-growth engine...');
    const res = await client.growByEngagingAudience();
    console.log('[GROW] Done:', JSON.stringify(res));
  } catch (e) {
    console.error('[GROW] ERROR:', e && e.stack ? e.stack : e);
  } finally {
    await closeIgClient().catch(() => {});
    if (!lockManagedByCaller) { try { fs.unlinkSync(lockPath); } catch {} }
    process.exit(0);
  }
})();
