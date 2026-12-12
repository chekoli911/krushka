// Read the native Mini App launch, not a query parameter or a local test ID.
// This identifies the UI session; signature verification belongs on the bot server.
export function telegramUserId(app) {
  if (!app?.initData) return null;
  try {
    const data = new URLSearchParams(app.initData);
    if (!data.get('hash')) return null;
    const id = JSON.parse(data.get('user'))?.id;
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const sdkId = app.initDataUnsafe?.user?.id;
    return sdkId == null || sdkId === id ? id : null;
  } catch {
    return null;
  }
}

// Use the same coin record as v54, without contacting localhost on subscribers' phones.
export class Wallet {
  constructor(userId) {
    this.userId = userId;
    this.coins = 0;
    this.url = `https://aggame-fe195-default-rtdb.firebaseio.com/users/${userId}/coins.json`;
  }

  async addCoinsToFirebase(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return false;
    return this.updateBalance(this.coins + amount);
  }

  async spendCoinsInFirebase(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > this.coins) return false;
    return this.updateBalance(this.coins - amount);
  }

  async updateBalance(newCoins) {
    if (!this.userId || !this.etag) return false;
    // Avoid overwriting a rental credit that arrived between refresh and start.
    const etag = this.etag;
    this.etag = null;
    try {
      const response = await fetch(this.url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'If-Match': etag,
        },
        body: JSON.stringify(newCoins),
      });
      if (!response.ok) return false;
      this.coins = newCoins;
      return true;
    } catch {
      return false;
    }
  }

  async loadCoinsFromFirebase() {
    if (!this.userId) return false;
    this.etag = null;
    try {
      const response = await fetch(this.url, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'X-Firebase-ETag': 'true' },
      });
      if (!response.ok) return false;
      const coins = Number((await response.json()) ?? 0);
      if (!Number.isSafeInteger(coins) || coins < 0) return false;
      this.coins = coins;
      this.etag = response.headers.get('ETag');
      return true;
    } catch {
      return false;
    }
  }
}
