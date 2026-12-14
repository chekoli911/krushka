# Balance API (Arena-Collection ↔ Krushka)

Игра больше **не** читает монеты из Firebase. Баланс хранится локально у бота Arena-Collection на Mac владельца. Клиент Krushka делает HTTPS-запрос к маленькому HTTP-серверу рядом с ботом.

## Конфиг игры

В `wallet.mjs`:

```js
export const BALANCE_API_URL = 'https://YOUR-TUNNEL.example.com';
```

Без trailing slash. Пока строка пустая, UI показывает «—», демо работает, игра не падает.

## Эндпоинты

### `GET /balance?tg_id=<id>`

**Заголовки**

| Header | Значение |
|--------|----------|
| `Accept` | `application/json` |
| `X-Telegram-Init-Data` | сырой `Telegram.WebApp.initData` |

**Ответ 200**

```json
{"balance": 120}
```

`balance` — целое число ≥ 0.

**Ошибки**

| Код | Когда |
|-----|--------|
| 400 | нет/битый `tg_id` или initData |
| 401 | подпись initData не сошлась с токеном бота |
| 403 | `tg_id` из query ≠ `user.id` из initData |
| 404 | пользователь в хранилище не найден (или верните `{"balance":0}`) |
| 500 | внутренняя ошибка |

### Опционально (чтобы списание/начисление в игре работали без Firebase)

Клиент вызывает их после успешного `GET` (старт за 20 монет, приз «+100 монет»).

#### `POST /spend`

```json
{"tg_id": 123456789, "amount": 20}
```

Те же заголовки auth. Ответ: `{"balance": <новое значение>}`.  
Ошибка 402/409 — недостаточно монет.

#### `POST /credit`

```json
{"tg_id": 123456789, "amount": 100}
```

Ответ: `{"balance": <новое значение>}`.

Если write-эндпоинты ещё не готовы, старт платной игры и начисление с колеса будут показывать ошибку баланса; демо не затрагивается.

## CORS

Разрешите origin GitHub Pages:

- `https://chekoli911.github.io`

и preflight `OPTIONS` с заголовками:

- `Access-Control-Allow-Origin`
- `Access-Control-Allow-Headers: Content-Type, X-Telegram-Init-Data`
- `Access-Control-Allow-Methods: GET, POST, OPTIONS`

## Пример сервера

Готовый минимальный сервер: [`docs/balance_server.py`](./balance_server.py).

```bash
cd /path/to/Arena-Collection   # или любая папка рядом с ботом
export BOT_TOKEN='…токен от BotFather…'   # никогда не коммитьте
export BALANCE_HOST=127.0.0.1
export BALANCE_PORT=8787
python3 /path/to/krushka/docs/balance_server.py
```

Функция `get_balance(tg_id)` / `apply_spend` / `apply_credit` — **заглушки**. Подключите чтение/запись к реальному хранилищу Arena-Collection (JSON/SQLite/то, что уже использует бот).

Проверка initData — по [документации Telegram](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app): HMAC-SHA256 с ключом `WebAppData`.

## Как вынести наружу по HTTPS

Telegram Mini App и GitHub Pages требуют HTTPS. Mac дома обычно за NAT — нужен туннель.

### Cloudflare Tunnel (рекомендуется)

1. Установите `cloudflared`.
2. `cloudflared tunnel login` и создайте туннель на `http://127.0.0.1:8787`.
3. Получите публичный URL вида `https://….trycloudflare.com` или свой домен.
4. Впишите его в `BALANCE_API_URL` в `wallet.mjs`, закоммитьте и задеплойте Pages.

Быстрый one-off без своего домена:

```bash
cloudflared tunnel --url http://127.0.0.1:8787
```

### ngrok

```bash
ngrok http 8787
```

Скопируйте `https://….ngrok-free.app` в `BALANCE_API_URL`.

## Чеклист владельца на Mac

1. Подключить `get_balance` / spend / credit к папке данных Arena-Collection.
2. Запустить `balance_server.py` с `BOT_TOKEN` из env.
3. Поднять туннель Cloudflare/ngrok.
4. Прописать URL в `BALANCE_API_URL`, запушить в `main`.
5. Открыть Mini App в Telegram и убедиться, что вместо «—» виден баланс.

**Секреты** (`BOT_TOKEN` и т.п.) только в env на Mac — в репозиторий не класть.
