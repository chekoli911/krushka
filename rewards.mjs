// Krushka v54 — original point storage, prices and prize catalogue.
export const POINTS_MANAGER = {
  STORAGE_KEY: 'krushka_points',
  POINTS_PER_8_LEVELS: 100,
  WHEEL_COST: 100,
  COINS_COST_PER_GAME: 20, // Cost in coins to start a game

  getPoints() {
    try {
      const points = localStorage.getItem(this.STORAGE_KEY);
      return points ? parseInt(points, 10) || 0 : 0;
    } catch (e) {
      return 0;
    }
  },

  setPoints(points) {
    try {
      localStorage.setItem(this.STORAGE_KEY, points.toString());
      return true;
    } catch (e) {
      return false;
    }
  },

  addPoints(amount) {
    const current = this.getPoints();
    const newTotal = current + amount;
    return this.setPoints(newTotal) ? newTotal : null;
  },

  spendPoints(amount) {
    const current = this.getPoints();
    if (current >= amount) {
      const newTotal = current - amount;
      return this.setPoints(newTotal);
    }
    return false;
  },
};

export const WHEEL_CONFIG = {
  SQUARES_COUNT: 12,
  SPIN_DURATION: 20000, // 20 seconds for slower, smoother animation (doubled again)
  BASE_URL: 'https://arenapsgm.ru/',

  IMAGES: [
    'https://optim.tildacdn.com/stor6262-3765-4562-b138-343633356239/-/format/webp/77355f6e951a18f9c7e673fa53ce4a39.jpg',
    'https://optim.tildacdn.com/stor3937-3331-4834-b364-353034643435/-/format/webp/a9f50aae93a6bd048dd6893834097a11.jpg',
    'https://optim.tildacdn.com/stor6134-3036-4330-b739-653862643332/-/contain/888x888/center/center/-/format/webp/3de300aacd0792481ff3f978c1290c0d.jpg',
    'https://optim.tildacdn.com/stor6562-6134-4436-b632-306662613163/-/format/webp/ace453e89f7ed7f44b644c6c995bf72d.jpg',
    'https://static.tildacdn.com/stor3737-6265-4465-b361-313430376663/92682172.png',
    'https://static.tildacdn.com/stor3236-3239-4638-b963-343266613133/29471824.jpg',
    'https://static.tildacdn.com/stor6461-3137-4562-b838-633463303430/33211320.jpg',
    'https://static.tildacdn.com/stor6639-3432-4936-b663-646134313133/45101323.jpg',
    'https://static.tildacdn.com/stor3665-3334-4431-b362-363031396236/47965198.jpg',
    'https://static.tildacdn.com/stor6433-6238-4664-a230-363232376530/54414205.jpg',
    'https://static.tildacdn.com/stor3135-3231-4134-a664-613431653335/87815301.jpg',
    'https://static.tildacdn.com/stor6438-3539-4564-b335-303262343733/39602838.jpg',
  ],

  getLink(number) {
    return this.BASE_URL;
  },

  getImage(number) {
    return this.IMAGES[number - 1] || null;
  },
};
