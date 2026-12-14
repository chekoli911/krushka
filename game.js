import { Clock, Run, LEVEL_GOALS, DOUBLE_JUMP_MS, controlHint } from './run.mjs?v=67';
import { LEVELS } from './model.mjs';
import { View } from './view.mjs?v=67';
import { logo } from './sprites.mjs?v=67';
import { Wallet, resetBalanceDiscovery } from './wallet.mjs?v=67';
import { POINTS_MANAGER as points, WHEEL_CONFIG as wheel } from './rewards.mjs';
import { readSoundPref, writeSoundPref, soundToggleLabel } from './sound.mjs?v=67';

const $ = (id) => document.getElementById(id);
const canvas = $('world'),
  view = new View(canvas, $('safe'), $('actions'), $('hud'));
const tg = window.Telegram?.WebApp;
// ready() before the first initData read — on Mini App reopen WebView can hydrate late.
tg?.ready();
tg?.expand();
if (tg?.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
const wallet = new Wallet(null, '');
wallet.syncFromTelegram(tg);
const clock = new Clock();
const hearts = [...$('hearts').children];
const names = ['Утро', 'День', 'Восход', 'Закат', 'Ночь', 'Полночь', 'Рассвет', 'Буря'];
let run = null,
  active = false,
  held = null,
  busy = false,
  loading = null,
  loaded = false,
  balancePollStarted = false;
let audio,
  sound = readSoundPref();

function ensureAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return false;
  audio ??= new AudioCtx();
  audio.resume();
  return true;
}

function tone(from, to, duration = 0.13) {
  if (!sound || !ensureAudio()) return;
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    t = audio.currentTime;
  osc.type = 'square';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  gain.gain.setValueAtTime(0.036, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + duration);
}

function paintSoundControl(el) {
  if (!el) return;
  el.setAttribute('aria-pressed', String(sound));
  el.setAttribute('aria-label', soundToggleLabel(sound));
  const icon = el.querySelector('use');
  if (icon) icon.setAttribute('href', sound ? '#speaker' : '#mute');
  const label = el.querySelector('.sound-label');
  if (label) label.textContent = soundToggleLabel(sound);
}

function applySoundUi() {
  paintSoundControl($('sound'));
  paintSoundControl($('pauseSound'));
}

function toggleSound() {
  if (!ensureAudio()) return;
  sound = !sound;
  writeSoundPref(sound);
  applySoundUi();
  tone(490, 980);
}

$('sound').onclick = toggleSound;
applySoundUi();

function balanceDisplay() {
  // Guest: em dash. Telegram user waiting on a slow tunnel: ellipsis until success.
  if (!wallet.userId) return '—';
  if (loaded) return String(wallet.coins);
  return '…';
}
function menuInfo() {
  $('balance').textContent = balanceDisplay();
  $('points').textContent = points.getPoints();
  $('start').disabled = $('demo').disabled = $('help').disabled = busy;
  $('cost').hidden = !wallet.userId || busy;
  $('startText').textContent = busy ? 'Подождите…' : wallet.userId ? 'Играть' : 'Играть в Telegram';
}
function ensureBalancePolling() {
  if (balancePollStarted || !wallet.userId) return;
  balancePollStarted = true;
  // Slow localhost.run tunnels: keep probing ~every 20s while «…» is shown.
  setInterval(() => {
    if (document.hidden || loading) return;
    wallet.syncFromTelegram(tg);
    if (!wallet.userId) return;
    if (!loaded || (!busy && !run)) refresh();
  }, 20_000);
}
async function refresh() {
  wallet.syncFromTelegram(tg);
  if (!wallet.userId || loading) return loading;
  ensureBalancePolling();
  // Do not freeze on «—» after a timeout — show «…» while retries continue.
  if (!loaded) menuInfo();
  loading = wallet.loadBalance();
  loaded = await loading;
  loading = null;
  menuInfo();
  return loaded;
}
/** Re-open / bfcache: drop stale tunnel host and re-read Telegram launch payload. */
function resumeBalanceSession({ forceDiscover = false } = {}) {
  wallet.syncFromTelegram(tg);
  menuInfo();
  if (!wallet.userId) return watchTelegramLaunch();
  if (forceDiscover) resetBalanceDiscovery();
  ensureBalancePolling();
  return refresh();
}
function watchTelegramLaunch() {
  if (!tg || wallet.userId) return;
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    wallet.syncFromTelegram(tg);
    menuInfo();
    if (wallet.userId) {
      clearInterval(timer);
      ensureBalancePolling();
      resetBalanceDiscovery();
      refresh();
    } else if (tries >= 40) {
      // ~10s — stay on «—»; visibility/focus handlers will retry when initData arrives.
      clearInterval(timer);
    }
  }, 250);
}
function openMenu() {
  active = false;
  run = null;
  $('menu').hidden = false;
  $('hud').hidden = $('shade').hidden = true;
  $('menu').inert = false;
  $('track').replaceChildren();
  menuInfo();
}
function cancel() {
  held = null;
  run?.cancel();
}
function dialog(label, heading, copy, buttons) {
  active = false;
  cancel();
  $('menu').inert = $('hud').inert = true;
  $('shade').hidden = false;
  $('eyebrow').textContent = label;
  $('heading').textContent = heading;
  $('copy').textContent = copy;
  $('reel').hidden = true;
  $('buttons').replaceChildren();
  buttons.forEach(([text, action, opts], i) => {
    const button = document.createElement('button');
    if (i === 0) button.className = 'gold';
    if (opts?.id) button.id = opts.id;
    if (opts?.sound) {
      button.classList.add('sound-toggle');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      svg.append(use);
      const span = document.createElement('span');
      span.className = 'sound-label';
      button.append(svg, span);
      paintSoundControl(button);
      button.onclick = () => {
        toggleSound();
        paintSoundControl(button);
      };
    } else {
      button.textContent = text;
      button.onclick = action;
    }
    $('buttons').append(button);
  });
  $('panel').scrollTop = 0;
}
const home = ['В меню', openMenu];
$('help').onclick = () =>
  dialog(
    'Knight Rider',
    'Как играть',
    `Коснись экрана и отпусти для прыжка. Удерживай, чтобы прыгнуть выше. Нажми ещё раз в воздухе для двойного прыжка. Фиолетовая шкала восстанавливается за ${DOUBLE_JUMP_MS / 1000} секунд.\n\nПерепрыгивай огонь и ямы. У тебя 3 жизни на 8 уровней. Цель первого — ${LEVEL_GOALS[0]} очков, каждого следующего — на 100 больше. Счёт уровня начинается с нуля.\n\nЗа все 8 уровней — 100 призовых очков на розыгрыш. Попытка стоит 20 монет за аренду игр. Демо — без списаний и призов.`,
    [home, ['Автопоказ уровней', () => begin(true, true)]],
  );

function resume() {
  $('shade').hidden = $('menu').hidden = true;
  $('hud').hidden = $('hud').inert = false;
  active = true;
  clock.rest = 0;
  hud();
  if (document.hidden) pause();
}
function begin(demo, showcase = false) {
  run = new Run(demo, showcase);
  $('jumpMeter').hidden = showcase;
  $('showcaseTip').hidden = !showcase;
  tone(276, 675, 0.2);
  resume();
}
$('demo').onclick = () => begin(true);
$('start').onclick = async () => {
  if (!wallet.userId) {
    const url = 'https://t.me/Akruskabot?start=game';
    if (tg?.platform && tg.platform !== 'unknown' && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.location.href = url;
    return;
  }
  if (busy || run) return;
  busy = true;
  menuInfo();
  const price = points.COINS_COST_PER_GAME;
  try {
    if (!(await refresh())) {
      dialog('Баланс', 'Нет связи', 'Не удалось загрузить баланс. Проверь подключение.', [home]);
    } else if (wallet.coins < price) {
      dialog(
        'Баланс',
        'Не хватает монет',
        `У тебя ${wallet.coins} из ${price} монет. Монеты начисляются за аренду игр.`,
        [home],
      );
    } else if (await wallet.spendCoins(price)) {
      begin(false);
    } else {
      dialog('Баланс', 'Не удалось начать', 'Проверь баланс перед следующей попыткой.', [home]);
    }
  } finally {
    busy = false;
    menuInfo();
  }
};
function pause() {
  if (!active) return;
  const exit = run.demo
    ? home
    : [
        'Завершить забег',
        () => {
          dialog(
            'Пауза',
            'Завершить забег?',
            'Прогресс забега будет потерян. Монеты за попытку не возвращаются.',
            [['Продолжить', resume], home],
          );
        },
      ];
  dialog(
    'Knight Rider',
    'Пауза',
    `Уровень ${run.currentLevel + 1} из ${LEVELS.length} · ${names[run.currentLevel]}\nСчёт: ${run.score} / ${run.goal}`,
    [['Продолжить', resume], [null, null, { id: 'pauseSound', sound: true }], exit],
  );
}
$('pauseBtn').onclick = pause;
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('orientationchange', pause);
tg?.onEvent?.('deactivated', pause);

function setText(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
function updateJumpMeter(now) {
  const remaining = run.doubleJumpRemaining(now);
  const fill = 1 - remaining / DOUBLE_JUMP_MS;
  const energy = $('jumpEnergy');
  energy.style.transform = `scaleX(${fill})`;
  const percent = String(Math.floor(fill * 100));
  if (energy.parentElement.getAttribute('aria-valuenow') !== percent) {
    energy.parentElement.setAttribute('aria-valuenow', percent);
  }
  $('jumpMeter').classList.toggle('recharging', remaining > 0);
  setText('cooldown', remaining ? `${Math.ceil(remaining / 1000)} с` : 'Готов');
}
function hud() {
  if (!run.showcase) updateJumpMeter(performance.now());
  setText(
    'level',
    run.showcase
      ? `Обзор · ${names[run.currentLevel]}`
      : run.demo
        ? 'Демо · Утро'
        : `${run.currentLevel + 1}/8 · ${names[run.currentLevel]}`,
  );
  setText('score', `${run.score} / ${run.goal}`);
  $('progress').style.transform = `scaleX(${run.progress})`;
  $('power').parentElement.style.visibility = run.damage?.type === 'pit' ? 'hidden' : '';
  $('power').style.transform = `scaleX(${run.charge})`;
  hearts.forEach((el, i) => {
    const spent = String(run.heartSpent(i));
    if (el.style.getPropertyValue('--spent') !== spent) el.style.setProperty('--spent', spent);
  });
  setText('instruction', controlHint(run));
}
function press(id) {
  if (!active || !run.canControl || held !== null) return;
  if (run.showcase) return openMenu();
  held = id;
  run.press(performance.now());
}
function release(id) {
  if (!active || held !== id) return;
  held = null;
  const event = run.release(performance.now());
  view.burst(event);
  if (event) tone(245, event === 'jump' ? 530 : 960);
}
canvas.onpointerdown = (e) => {
  if (!active || !e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  press(e.pointerId);
};
canvas.onpointerup = (e) => release(e.pointerId);
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  if (held === e.pointerId) cancel();
};
canvas.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('keydown', (e) => {
  if (e.repeat || !active) return;
  if (e.code === 'Escape') pause();
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    press(e.code);
  }
});
window.addEventListener('keyup', (e) => release(e.code));

function finish() {
  const won = run.lives > 0,
    index = run.currentLevel;
  if (run.showcase) {
    run.level((index + 1) % LEVELS.length);
    return;
  }
  tone(won ? 430 : 250, won ? 1130 : 65, 0.38);
  if (run.demo) {
    dialog('Демо', won ? 'Финиш!' : 'Забег окончен', `Счёт: ${run.score} / ${run.goal}\nДемо без наград. Монеты не списаны.`, [
      home,
      ['Ещё раз', () => begin(true)],
    ]);
  } else if (!won) {
    dialog(
      'Knight Rider',
      'Забег окончен',
      `Уровень ${index + 1} · ${run.score} / ${run.goal}\nОбщий счёт: ${run.totalScore}`,
      [home],
    );
  } else if (index < LEVELS.length - 1) {
    dialog(`Уровень ${index + 1} из 8`, 'Уровень пройден!', `Общий счёт: ${run.totalScore}\nДальше: ${names[index + 1]} · ${LEVEL_GOALS[index + 1]} очков`, [
      [
        'Продолжить',
        () => {
          run.level(index + 1);
          resume();
        },
      ],
    ]);
  } else {
    const total = points.addPoints(points.POINTS_PER_8_LEVELS);
    if (total === null) dialog('8 из 8', 'Финиш!', 'Не удалось сохранить очки на устройстве.', [home]);
    else
      dialog('8 из 8', 'Победа!', `Общий счёт: ${run.totalScore}\n+100 призовых очков · Всего ${total}\nИспытай удачу в розыгрыше!`, [
        ['Крутить за 100 очков', spin],
        home,
      ]);
  }
}

async function spin() {
  if (!wallet.userId || !run || run.demo || busy) return;
  if (!points.spendPoints(wheel.WHEEL_COST)) {
    dialog('Розыгрыш', 'Нет очков', 'Не удалось списать 100 очков.', [home]);
    return;
  }
  busy = true;
  dialog('Розыгрыш', 'Колесо удачи', 'Выбираем приз…', []);
  $('reel').hidden = false;
  const count = wheel.SQUARES_COUNT,
    win = Math.floor(Math.random() * count) + 1;
  const track = $('track');
  const order = Array.from({ length: count }, (_, i) => i + 1);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  // Only render nearby cards. Recompute the pitch on resize, not on every frame.
  track.replaceChildren();
  for (let i = 0; i < 7; i++) track.append(document.createElement('div'));
  let pitch = track.firstChild.offsetWidth + 10;
  const observer = new ResizeObserver(() => {
    pitch = track.firstChild.offsetWidth + 10;
  });
  observer.observe(track.firstChild);
  let last = -1;
  const target = count * 9 + order.indexOf(win);
  const start = performance.now();
  await new Promise((resolve) => {
    function frame(now) {
      const t = Math.min(1, Math.max(0, (now - start) / wheel.SPIN_DURATION));
      const pos = view.motion.matches ? target : target * (1 - (1 - t) ** 4);
      const index = Math.floor(pos);
      if (index !== last) {
        [...track.children].forEach((el, i) => {
          const prize = order[(index + i - 3 + count) % count];
          const img = new Image();
          img.alt = `Приз №${prize}`;
          img.src = wheel.getImage(prize);
          el.replaceChildren(img);
        });
        last = index;
      }
      track.style.transform = `translateX(${-pitch * (3 + pos - index)}px)`;
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
  observer.disconnect();
  let result = `Приз №${win}`;
  if (win === 6) {
    result =
      (await refresh()) && (await wallet.addCoins(100))
        ? '+100 монет'
        : 'Не удалось подтвердить начисление. Обратись в поддержку.';
  }
  busy = false;
  tone(440, 1320, 0.5);
  const buttons = [['Открыть приз', () => window.open(wheel.getLink(win), '_blank', 'noopener')]];
  if (points.getPoints() >= wheel.WHEEL_COST) buttons.push(['Ещё за 100 очков', spin]);
  dialog('Розыгрыш', 'Твой выигрыш', result, [...buttons, home]);
  $('reel').hidden = false;
  const image = new Image();
  image.alt = result;
  image.src = wheel.getImage(win);
  const card = document.createElement('div');
  card.append(image);
  track.replaceChildren(card);
  track.style.transform = 'none';
  if (!view.motion.matches)
    card.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1)' }], {
      duration: 420,
      easing: 'ease-out',
    });
}

let previous = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = now - previous;
  if (!active && !view.dirty && elapsed < 1000 / 30 - 1) return;
  previous = now;
  if (active) {
    clock.advance(elapsed, () => {
      if (!active) return;
      const event = run.step();
      view.burst(event);
      if (event === 'hit') {
        if (!run.canControl) held = null;
        if (run.damage.type === 'pit') tone(520, 80, 0.6);
        else tone(160, 45, 0.22);
        if (tg?.isVersionAtLeast?.('6.1')) tg.HapticFeedback?.impactOccurred('medium');
      } else if (event === 'shatter') {
        tone(115, 36, 0.22);
      }
      if (run.done) finish();
    });
    hud();
  }
  view.draw(run, active || !run ? Math.min(0.05, elapsed / 1000) : 0);
}
logo($('title'));
openMenu();
resumeBalanceSession({ forceDiscover: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) resumeBalanceSession({ forceDiscover: true });
});
window.addEventListener('pageshow', (event) => {
  // Telegram WebView often restores from bfcache with a dead tunnel URL in memory.
  if (event.persisted) resumeBalanceSession({ forceDiscover: true });
});
window.addEventListener('focus', () => {
  wallet.syncFromTelegram(tg);
  if (wallet.userId && !loaded && !loading) resumeBalanceSession({ forceDiscover: true });
});
requestAnimationFrame(frame);
