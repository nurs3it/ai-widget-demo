// Имитация входа на сайте-партнёре: настоящей авторизации нет, пароль не читается и никуда не уходит.
// После «входа» сайт хранит токен так же, как обычный SPA: localStorage, ключ access_token.
// Виджет получает его двумя обычными путями:
//   1) сайт отдаёт сам: chat.getAuthToken (как SDF);
//   2) виджет 1.3.0+ берёт из хранилища, если в админке AI-Dana у сайта задано localStorage / access_token.
// Токен по форме как JWT, но без подписи: бэкенд примет его, только если для сайта настроен вход, который
// такие токены проверяет. Иначе посетитель остаётся гостем.
(() => {
  const KEY = 'access_token';
  const HOURS = 8;

  const encode = (data) => {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const decode = (part) => {
    const text = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (char) => char.charCodeAt(0))));
  };

  const issue = (email) =>
    [
      encode({ alg: 'none', typ: 'JWT' }),
      encode({
        user_id: 1001,
        token_type: 'access',
        email,
        demo: true,
        exp: Math.floor(Date.now() / 1000) + HOURS * 3600,
      }),
      'demo',
    ].join('.');

  // Живая сессия или null; просроченный или битый токен убирается, как это сделал бы сайт
  const session = () => {
    try {
      const token = localStorage.getItem(KEY);
      if (!token) return null;
      const claims = decode(token.split('.')[1]);
      if (claims.exp * 1000 > Date.now()) return { token, email: String(claims.email) };
    } catch {
      // ниже
    }
    try {
      localStorage.removeItem(KEY);
    } catch {
      // хранилище закрыто (приватный режим): входа просто нет
    }
    return null;
  };

  const dialog = document.getElementById('login');
  const form = dialog.querySelector('form');
  const account = document.getElementById('account');
  const open = () => dialog.showModal();

  const current = session();
  if (current) {
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = current.email;
    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'quiet';
    out.textContent = 'Выйти';
    out.addEventListener('click', () => {
      localStorage.removeItem(KEY);
      location.reload();
    });
    account.replaceChildren(who, out);
  } else {
    account.querySelector('button').addEventListener('click', open);
  }

  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      localStorage.setItem(KEY, issue(form.elements.email.value.trim()));
    } catch {
      form.querySelector('.note').textContent = 'Браузер не даёт сохранить вход: хранилище закрыто.';
      return;
    }
    // Как у большинства сайтов: после входа страница загружается заново, виджет стартует уже с токеном
    location.reload();
  });

  // Свойства задаются после регистрации элемента: до неё их затёрли бы поля класса
  customElements.whenDefined('ai-dana-chat').then(() => {
    const chat = document.querySelector('ai-dana-chat');
    chat.getAuthToken = () => session()?.token ?? null;
    chat.onSignIn = open;
  });
})();
