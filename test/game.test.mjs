import test from 'node:test';
import assert from 'node:assert/strict';
import { Clock, Run, controlHint } from '../run.mjs';
import { CONFIG, LEVELS } from '../model.mjs';
import { POINTS_MANAGER as points, WHEEL_CONFIG as wheel } from '../rewards.mjs';
import { SOUND_STORAGE_KEY, readSoundPref, writeSoundPref, soundToggleLabel } from '../sound.mjs';
import {
  Wallet,
  telegramUserId,
  BALANCE_API_URL,
  BALANCE_API_URL_CONTENTS,
  BALANCE_API_URL_DISCOVERY,
  BALANCE_TIMEOUT_MS,
  balanceRetry,
  normalizeBalanceUrl,
  discoverBalanceApiUrl,
  resetBalanceDiscovery,
  cacheBalanceApiUrl,
} from '../wallet.mjs';

test('60, 90, 120 and 144 Hz produce the same charge, jump and distance', () => {
  function simulate(hz) {
    const run = new Run(true);
    run.spawnObstacle = () => {};
    const clock = new Clock();
    run.press(0);
    let charge;
    for (let i = 0; i < hz; i++) {
      if (i === hz / 2) {
        charge = run.charge;
        run.release(500);
      }
      clock.advance(1000 / hz, () => run.step());
    }
    return [charge, run.distance, run.player.y];
  }
  const baseline = simulate(60);
  assert.ok(Math.abs(baseline[0] - 0.6) < 0.00001);
  assert.ok(baseline[2] < CONFIG.GROUND_Y);
  for (const hz of [90, 120, 144]) assert.deepEqual(simulate(hz), baseline);
});

test('sound pref persists across reads and labels match state', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  assert.equal(readSoundPref(storage), false);
  assert.equal(writeSoundPref(true, storage), true);
  assert.equal(store.get(SOUND_STORAGE_KEY), '1');
  assert.equal(readSoundPref(storage), true);
  assert.equal(soundToggleLabel(true), 'Звук вкл');
  assert.equal(writeSoundPref(false, storage), true);
  assert.equal(readSoundPref(storage), false);
  assert.equal(soundToggleLabel(false), 'Звук выкл');
});

test('controlHint: jump hold/release tips only on level 1', () => {
  const run = new Run(true);
  assert.equal(controlHint(run), 'Нажми или удерживай для прыжка');
  run.press(0);
  assert.equal(run.player.jumpCharging, true);
  assert.equal(controlHint(run), 'Отпусти для прыжка');
  run.release(10);
  run.level(1);
  assert.equal(run.currentLevel, 1);
  assert.equal(controlHint(run), '');
  run.press(20);
  assert.equal(run.player.jumpCharging, true);
  assert.equal(controlHint(run), '');
  run.level(0);
  run.press(40);
  assert.equal(controlHint(run), 'Отпусти для прыжка');
});

test('no jump after a cancelled hold; second jump has 20s cooldown', () => {
  const run = new Run();
  assert.equal(run.doubleJumpRemaining(0), 0);
  run.press(0);
  run.cancel();
  assert.equal(run.release(10), undefined);
  assert.equal(run.player.onGround, true);
  run.press(10);
  assert.equal(run.release(20), 'jump');
  run.step();
  run.press(30);
  assert.equal(run.release(40), 'double');
  assert.equal(run.cooldown, 20040);
  assert.equal(run.doubleJumpRemaining(40), 20000);
  run.level(1);
  run.press(500);
  run.release(510);
  run.press(520);
  assert.equal(run.release(530), undefined);
  assert.equal(run.doubleJumpRemaining(10040), 10000);
  assert.equal(run.doubleJumpRemaining(20039), 1);
  assert.equal(run.doubleJumpRemaining(20040), 0);
  run.press(20040);
  assert.equal(run.release(20045), 'double');
});

function collide(run, type) {
  run.obstacles.push({
    type,
    x: run.player.x,
    y: CONFIG.GROUND_Y - 35,
    width: type === 'pit' ? 70 : 35,
    height: 35,
    update() {},
    isOffScreen() {
      return false;
    },
  });
  assert.equal(run.step(), 'hit');
}

test('each pit costs one life; the third game-over waits for both fall and shatter', () => {
  const run = new Run();
  run.spawnObstacle = () => {};
  for (let i = 0; i < 3; i++) {
    collide(run, 'pit');
    assert.equal(run.lives, 2 - i);
    assert.equal(run.obstacles.length, 0);
    const distance = run.distance;
    const events = [];
    for (let tick = 0; tick < 78; tick++) {
      assert.equal(run.done, false);
      assert.equal(run.damage.type, 'pit');
      assert.equal(run.canControl, false);
      assert.equal(run.damage.fall, Math.min(1, tick / 36));
      const event = run.step();
      if (event) events.push([tick + 1, event]);
    }
    assert.deepEqual(events, [[36, 'shatter']]);
    assert.equal(run.damage, null);
    assert.equal(run.distance, distance);
    assert.equal(run.done, i === 2);
  }
});

test('burn and the rightmost remaining heart share one 90-tick timer, including the last life', () => {
  const run = new Run();
  run.spawnObstacle = () => {};
  for (let heart = 2; heart >= 0; heart--) {
    collide(run, 'fire');
    const distance = run.distance;
    for (let tick = 0; tick < 90; tick++) {
      assert.equal(run.done, false);
      assert.equal(run.lives, heart);
      assert.equal(run.damage.type, 'fire');
      assert.equal(run.damage.progress, tick / 90);
      for (let i = 0; i < 3; i++) {
        assert.equal(run.heartSpent(i), i === heart ? tick / 90 : Number(i > heart));
      }
      assert.equal(run.canControl, heart > 0);
      run.step();
    }
    assert.ok(Math.abs(run.distance - distance - LEVELS[0].speed * 90) < 1e-6);
    assert.equal(run.damage, null);
    assert.equal(run.heartSpent(heart), 1);
    assert.equal(run.done, heart === 0);
  }
});

test('fire keeps moving obstacles and allows charged jumps without resetting the player', () => {
  const run = new Run();
  run.spawnObstacle = () => {};
  const player = run.player;
  run.press(0);
  collide(run, 'fire');
  const obstacle = {
    type: 'fire', x: 180, y: CONFIG.GROUND_Y - 35, width: 35, height: 35,
    update(speed) { this.x -= speed; },
    isOffScreen() { return this.x + this.width < 0; },
  };
  run.obstacles.push(obstacle);
  for (let i = 0; i < 45; i++) run.step();
  assert.ok(obstacle.x < player.x);
  assert.equal(run.lives, 2);
  assert.equal(run.heartSpent(2), 0.5);
  assert.ok(run.charge > 0);
  assert.equal(run.release(750), 'jump');
  for (let i = 45; i < 60; i++) run.step();
  assert.ok(player.y < CONFIG.GROUND_Y);
  run.press(1000);
  assert.equal(run.release(1000), 'double');
  for (let i = 60; i < 90; i++) run.step();
  assert.equal(run.damage, null);
  assert.equal(run.player, player);
  assert.equal(player.onGround, false);
  assert.equal(run.doubleJumpRemaining(1500), 19500);
});

test('a finish-line collision cannot skip the animation or grant a win on the final life', () => {
  const run = new Run();
  run.spawnObstacle = () => {};
  run.lives = 1;
  run.distance = 4999;
  collide(run, 'fire');
  assert.equal(run.score, 500);
  assert.equal(run.done, false);
  for (let i = 0; i < 90; i++) run.step();
  assert.equal(run.lives, 0);
  assert.equal(run.done, true);
});

test('each level has its own rising goal and carries remaining lives and total score over', () => {
  const run = new Run();
  run.lives = 2;
  run.spawnObstacle = () => {};
  assert.equal(LEVELS.length, 8);
  let total = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    run.level(i);
    const goal = 500 + 100 * i;
    assert.equal(run.score, 0);
    assert.equal(run.totalScore, total);
    assert.equal(run.goal, goal);
    if (i > 0) {
      assert.ok(LEVELS[i].speed > LEVELS[i - 1].speed);
      assert.ok(LEVELS[i].spawnRate > LEVELS[i - 1].spawnRate);
    }
    for (let tick = 0; tick < 2500 && !run.done; tick++) {
      assert.ok(run.score < goal);
      run.step();
    }
    total += goal;
    assert.equal(run.done, true);
    assert.equal(run.score, goal);
    assert.equal(run.progress, 1);
    assert.equal(run.totalScore, total);
    assert.equal(run.lives, 2);
  }
  assert.equal(total, 6800);
});

test('normal, practice and autoplay never finish at 100, 102, 200 or 499', () => {
  for (const run of [new Run(), new Run(true), new Run(true, true)]) {
    run.spawnObstacle = () => {};
    for (const score of [100, 102, 200, 499]) {
      run.distance = score * 10;
      run.step();
      assert.equal(run.done, false);
    }
    run.distance = 4999;
    run.step();
    assert.equal(run.done, true);
    assert.equal(run.score, 500);
  }
});

test('autoplay stays in demo mode and cycles through all themes without losing lives', () => {
  const run = new Run(false, true);
  assert.equal(run.demo, true);
  for (let i = 0; i < LEVELS.length; i++) {
    run.level(i);
    for (let tick = 0; tick < 2500 && !run.done; tick++) run.step();
    assert.equal(run.done, true);
    assert.equal(run.score, 500 + i * 100);
    assert.equal(run.lives, 3);
  }
});

test('one entry costs 20; a full run funds exactly one spin', (t) => {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value) },
  });
  t.after(() => {
    delete globalThis.localStorage;
  });
  assert.equal(points.COINS_COST_PER_GAME, 20);
  assert.equal(points.addPoints(points.POINTS_PER_8_LEVELS), 100);
  assert.equal(points.spendPoints(points.WHEEL_COST), true);
  assert.equal(points.spendPoints(points.WHEEL_COST), false);
  assert.equal(wheel.IMAGES.length, wheel.SQUARES_COUNT);
});

test('Telegram launch reads the native user, fails closed on missing or inconsistent data', () => {
  const initData = new URLSearchParams({ user: JSON.stringify({ id: 123, first_name: '50%' }), hash: 'fixture' }).toString();
  assert.equal(telegramUserId({ initData, initDataUnsafe: { user: { id: 123 } } }), 123);
  assert.equal(telegramUserId({ initData }), 123);
  assert.equal(telegramUserId({ initData, initDataUnsafe: { user: { id: 124 } } }), null);
  assert.equal(telegramUserId({ initData: 'user=invalid&hash=fixture' }), null);
  assert.equal(telegramUserId({ initDataUnsafe: { user: { id: 123 } } }), null);
  assert.equal(telegramUserId(undefined), null);
});

test('wallet: late Telegram initData binds on sync and then loads balance', async (t) => {
  resetBalanceDiscovery();
  balanceRetry.pauseMs = 0;
  const initData = new URLSearchParams({ user: JSON.stringify({ id: 99 }), hash: 'fixture' }).toString();
  const app = { initData: '', initDataUnsafe: {} };
  const wallet = new Wallet(telegramUserId(app), app.initData || '', 'https://balance.test');
  assert.equal(wallet.userId, null);
  assert.equal(await wallet.loadBalance(), false);

  app.initData = initData;
  app.initDataUnsafe = { user: { id: 99 } };
  assert.equal(wallet.syncFromTelegram(app), true);
  assert.equal(wallet.userId, 99);
  assert.equal(wallet.initData, initData);

  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(String(url), /\/balance\?tg_id=99$/);
    assert.equal(options.headers['X-Telegram-Init-Data'], initData);
    return Response.json({ balance: 77 });
  });
  assert.ok(await wallet.loadBalance());
  assert.equal(wallet.coins, 77);

  // Second "reopen": empty snapshot then sync again must not stick on guest mode.
  app.initData = '';
  app.initDataUnsafe = {};
  wallet.syncFromTelegram(app);
  assert.equal(wallet.userId, null);
  app.initData = initData;
  app.initDataUnsafe = { user: { id: 99 } };
  wallet.syncFromTelegram(app);
  assert.ok(await wallet.loadBalance());
  assert.equal(wallet.coins, 77);
  balanceRetry.pauseMs = 1500;
});

test('balance request timeout is at least 20s for slow tunnels', () => {
  assert.ok(BALANCE_TIMEOUT_MS >= 20_000);
});

test('normalizeBalanceUrl accepts https without trailing slash only', () => {
  assert.equal(normalizeBalanceUrl('https://a.example'), 'https://a.example');
  assert.equal(normalizeBalanceUrl(' https://a.example '), 'https://a.example');
  assert.equal(normalizeBalanceUrl('https://a.example/'), null);
  assert.equal(normalizeBalanceUrl('http://a.example'), null);
  assert.equal(normalizeBalanceUrl('not a url'), null);
  assert.equal(normalizeBalanceUrl(''), null);
});

test('wallet: guest never calls the network', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('fetch must not run for guests');
  });
  const guest = new Wallet(null, '');
  assert.equal(await guest.loadBalance(), false);
  assert.equal(await guest.spendCoins(20), false);
  assert.equal(await guest.addCoins(100), false);
  assert.equal(fetch.mock.callCount(), 0);
});

test('wallet: loads balance from Arena API with initData header', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const href = String(url);
    if (options.method === 'GET') {
      assert.match(href, /\/balance\?tg_id=123$/);
      assert.equal(options.headers['X-Telegram-Init-Data'], 'user=%7B%22id%22%3A123%7D&hash=fixture');
      return Response.json({ balance: 30 });
    }
    if (href.endsWith('/spend')) {
      assert.equal(options.method, 'POST');
      assert.equal(JSON.parse(options.body).amount, 20);
      return Response.json({ balance: 10 });
    }
    assert.fail(`unexpected ${options.method} ${href}`);
  });
  const wallet = new Wallet(123, 'user=%7B%22id%22%3A123%7D&hash=fixture', 'https://balance.test');
  assert.ok(await wallet.loadBalance());
  assert.equal(wallet.coins, 30);
  assert.ok(await wallet.spendCoins(20));
  assert.equal(wallet.coins, 10);
  assert.equal(await wallet.spendCoins(20), false);
  assert.equal(fetch.mock.callCount(), 2);
});

test('wallet: offline with fixed base keeps prior coins', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  const wallet = new Wallet(123, 'init', 'https://balance.test');
  wallet.coins = 50;
  assert.equal(await wallet.loadBalance(), false);
  assert.equal(wallet.coins, 50);
});

test('discoverBalanceApiUrl prefers Contents API, then raw, then constant', async () => {
  resetBalanceDiscovery();
  assert.match(BALANCE_API_URL, /^https:\/\//);
  assert.match(BALANCE_API_URL_CONTENTS, /api\.github\.com/);
  assert.match(BALANCE_API_URL_DISCOVERY, /raw\.githubusercontent\.com/);

  const fromApi = await discoverBalanceApiUrl({
    fetchImpl: async (href) => {
      assert.match(String(href), /api\.github\.com/);
      const body = {
        encoding: 'base64',
        content: Buffer.from('https://from-api.example.lhr.life\n').toString('base64'),
      };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  assert.equal(fromApi, 'https://from-api.example.lhr.life');
  // Session cache is empty until a successful balance call — rediscover without cache.
  assert.equal(
    await discoverBalanceApiUrl({
      fetchImpl: async () => {
        throw new Error('should not be cached yet');
      },
    }),
    BALANCE_API_URL,
  );

  cacheBalanceApiUrl('https://from-api.example.lhr.life');
  assert.equal(
    await discoverBalanceApiUrl({
      fetchImpl: async () => {
        throw new Error('should use session cache');
      },
    }),
    'https://from-api.example.lhr.life',
  );

  resetBalanceDiscovery();
  assert.equal(
    await discoverBalanceApiUrl({
      fetchImpl: async (href) => {
        if (String(href).includes('api.github.com')) return new Response('{}', { status: 500 });
        assert.match(String(href), /raw\.githubusercontent\.com.*\?t=\d+/);
        return new Response('https://from-raw.example.lhr.life\n', { status: 200 });
      },
    }),
    'https://from-raw.example.lhr.life',
  );

  resetBalanceDiscovery();
  assert.equal(
    await discoverBalanceApiUrl({
      fetchImpl: async () => new Response('http://insecure.example/\n', { status: 200 }),
    }),
    BALANCE_API_URL,
  );

  resetBalanceDiscovery();
  assert.equal(
    await discoverBalanceApiUrl({
      fetchImpl: async () => {
        throw new Error('timeout');
      },
    }),
    BALANCE_API_URL,
  );
});

test('wallet: 502 rediscovers and retries with pause up to 2 times', async (t) => {
  resetBalanceDiscovery();
  const prevPause = balanceRetry.pauseMs;
  const prevLimit = balanceRetry.limit;
  balanceRetry.pauseMs = 0;
  balanceRetry.limit = 2;

  let balanceCalls = 0;
  let contentsCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    const href = String(url);
    if (href.includes('api.github.com')) {
      contentsCalls += 1;
      const host = balanceCalls < 2 ? 'https://stale.example.lhr.life' : 'https://fresh.example.lhr.life';
      return Response.json({
        encoding: 'base64',
        content: Buffer.from(`${host}\n`).toString('base64'),
      });
    }
    if (href.includes('/balance')) {
      balanceCalls += 1;
      if (balanceCalls < 3) return new Response('bad gateway', { status: 502 });
      assert.match(href, /^https:\/\/fresh\.example\.lhr\.life\/balance\?tg_id=7$/);
      return Response.json({ balance: 42 });
    }
    assert.fail(href);
  });

  try {
    const wallet = new Wallet(7, 'init');
    assert.ok(await wallet.loadBalance());
    assert.equal(wallet.coins, 42);
    assert.equal(balanceCalls, 3);
    assert.ok(contentsCalls >= 2);
    assert.equal(wallet.baseUrl, 'https://fresh.example.lhr.life');
    // Successful response caches for the session.
    assert.equal(await discoverBalanceApiUrl({ fetchImpl: async () => assert.fail('cached') }), 'https://fresh.example.lhr.life');
  } finally {
    balanceRetry.pauseMs = prevPause;
    balanceRetry.limit = prevLimit;
  }
});
