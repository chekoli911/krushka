# Balance API (Arena-Collection ↔ Krushka)

Игра **не** читает монеты из Firebase. Баланс хранится локально у бота Arena-Collection на Mac владельца (`data/firebase_mirror.json`, режим `local`). Эндпоинты `/balance`, `/spend`, `/credit` встроены **в процесс бота** (`balance_api.py`, порт `8791`).

## Конфиг игры

В `wallet.mjs`:

```js
export let BALANCE_API_URL = 'https://cab2db36152cb8.app.lhr.life'; // последний резерв; discovery важнее
```

Без trailing slash. Пустая строка → UI показывает «—», демо работает, игра не падает.

**Автообнаружение (порядок):**

1. GitHub Contents API  
   `https://api.github.com/repos/chekoli911/game-discountsArenaSALE/contents/mobi/krushka_balance_api_url.txt`  
   (`cache: no-store`, JSON → `content` base64 → `atob`, trim, валидный `https://…` без `/`, таймаут ≥8 с).
2. `raw.githubusercontent.com/.../krushka_balance_api_url.txt?t=…` (таймаут ≥8 с).
3. Константа `BALANCE_API_URL` (только резерв).

Успешный ответ баланса **кэширует** URL на сессию. Запрос баланса ждёт до **20 с** (медленный localhost.run). При сбое (сеть, таймаут, `!ok` вроде 502/503/504) клиент **игнорирует кэш**, перечитывает discovery и повторяет до 2 раз с паузой ~1.5 с. Пока баланс не получен, UI показывает «…» (не «—») и повторяет в фоне каждые ~20 с; «—» только для гостя без Telegram.

`api.github.com` и `raw.githubusercontent.com` отдают `Access-Control-Allow-Origin: *`; в игре нет CSP, блокирующего `connect-src`.

Публичный HTTPS через **localhost.run** (`keep_balance_tunnel.py` в Arena-Collection). После reconnect обновите `mobi/krushka_balance_api_url.txt` в `game-discountsArenaSALE`.

## Эндпоинты

### `GET /balance?tg_id=<telegram_user_id>`

**Заголовки**

| Header | Значение |
|--------|----------|
| `Accept` | `application/json` |
| `X-Telegram-Init-Data` | сырой `Telegram.WebApp.initData` |

**Ответ 200**

```json
{"balance": 120}
```

`balance` — целое число ≥ 0. Неизвестный пользователь → `{"balance":0}`.

**Ошибки**

| Код | Когда |
|-----|--------|
| 400 | нет/битый `tg_id` или initData |
| 401 | подпись initData не сошлась с токеном бота |
| 403 | `tg_id` из query ≠ `user.id` из initData |
| 500 | внутренняя ошибка |

### `POST /spend` / `POST /credit`

```json
{"tg_id": 123456789, "amount": 20}
```

Те же заголовки auth. Ответ: `{"balance": <новое значение>}`.  
`/spend` при нехватке монет → **409**.

Списание/начисление идут в то же локальное хранилище Arena-Collection (`rtd_deduct_coins` / `rtd_credit_coins`).

## CORS

Разрешён origin GitHub Pages:

- `https://chekoli911.github.io`

и preflight `OPTIONS` с заголовками:

- `Access-Control-Allow-Origin`
- `Access-Control-Allow-Headers: Content-Type, X-Telegram-Init-Data`
- `Access-Control-Allow-Methods: GET, POST, OPTIONS`

## Запуск на Mac (Arena-Collection)

```bash
cd ~/Downloads/Working/Arena-Collection
./start_background.sh          # бот + Balance API на 127.0.0.1:8791
./start_balance_tunnel.sh      # HTTPS через localhost.run
cat data/balance_public_url.txt
```

Токен бота берётся из уже существующего `.env` (`BOT_TOKEN`) — в репозиторий не класть.

Локальная проверка:

```bash
curl -sS 'http://127.0.0.1:8791/balance?tg_id=1'
# → {"error":"unauthorized"}
```

## Постоянный HTTPS URL

Бесплатный localhost.run / Cloudflare quick tunnel дают **временный** хост.

Рекомендуемый постоянный вариант (как у LK API):

1. `cloudflared tunnel login`
2. `cloudflared tunnel create arena-balance`
3. DNS: `cloudflared tunnel route dns arena-balance balance.arenapsgm.ru` (или другой поддомен)
4. Конфиг `hostname → http://127.0.0.1:8791`
5. Вписать `https://balance.arenapsgm.ru` в `BALANCE_API_URL` и запушить.

Пока порт **7844** наружу на Mac блокируется, named tunnel тоже может потребовать открытия UDP/TCP 7844 на роутере/фаерволе либо другого egress.

## Чеклист

1. Arena-Collection бот запущен, в логе есть `Balance API: http://127.0.0.1:8791`.
2. `./start_balance_tunnel.sh` → актуальный URL в `data/balance_public_url.txt` и в `mobi/krushka_balance_api_url.txt` (game-discountsArenaSALE).
3. Mini App в Telegram: вместо «—» виден баланс.

**Секреты** (`BOT_TOKEN` и т.п.) только в env на Mac.
