// Имитация входа на сайте-партнёре: настоящей авторизации нет, пароль не читается и никуда не уходит.
// После «входа» сайт хранит токен так же, как обычный SPA: localStorage, ключ access_token.
// Виджет получает его двумя обычными путями:
//   1) сайт отдаёт сам: chat.getAuthToken (как SDF);
//   2) виджет 1.3.0+ берёт из хранилища, если в админке AI-Dana у сайта задано localStorage / access_token.
// Токен настоящий JWT с подписью ES256, как у сайта с OIDC-авторизацией: в нём sub, email, iin, name, iss, aud, exp.
// Бэкенд AI-Dana проверяет подпись открытым ключом (demo-public-key.json), который вставлен в админке у входа
// этого сайта, и берёт ИИН и почту из токена.
//
// ВНИМАНИЕ: ключ подписи ниже лежит в открытом виде, потому что у демо нет своего сервера. Настоящий сайт
// подписывает токены на сервере и закрытый ключ в браузер не отдаёт. Этим ключом любой может выпустить токен с
// любым ИИН, поэтому вход с ним заведён только на dev-бэкенде и только с галочкой «только новые аккаунты».
(() => {
  const KEY = 'access_token';
  const HOURS = 8;
  const KID = 'demo-1';
  const SIGNING_KEY = {
    kty: 'EC',
    crv: 'P-256',
    x: 'ny5fk1aBTFV39ygWrvfK8cECG8EIBjnDKYcvXraRTjk',
    y: 'LCBbMUXwjs02uVd3p9LnREv6uS64Qg6c7SgCTY1gt30',
    d: 'C2ntJTJEaNWomDVuIlYraqQxhbZWtKiCmcNm40RnTIA',
  };

  const base64url = (bytes) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const encode = (data) => base64url(new TextEncoder().encode(JSON.stringify(data)));
  const decode = (part) => {
    const text = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (char) => char.charCodeAt(0))));
  };

  const issue = async ({ email, iin, name }) => {
    const now = Math.floor(Date.now() / 1000);
    const body = [
      encode({ alg: 'ES256', typ: 'JWT', kid: KID }),
      encode({
        iss: 'ai-widget-demo',
        aud: 'ai-dana',
        sub: email.toLowerCase(),
        email,
        iin,
        name,
        iat: now,
        exp: now + HOURS * 3600,
      }),
    ].join('.');
    const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
    const key = await crypto.subtle.importKey('jwk', SIGNING_KEY, algorithm, false, ['sign']);
    // WebCrypto отдаёт подпись как r||s, ровно в том виде, в каком она идёт в JWT
    const signature = await crypto.subtle.sign({ ...algorithm, hash: 'SHA-256' }, key, new TextEncoder().encode(body));
    return `${body}.${base64url(new Uint8Array(signature))}`;
  };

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
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { email, iin, fullname } = form.elements;
    try {
      const token = await issue({ email: email.value.trim(), iin: iin.value.trim(), name: fullname.value.trim() });
      localStorage.setItem(KEY, token);
    } catch {
      form.querySelector('.note').textContent = 'Браузер не даёт сохранить вход: хранилище или подпись недоступны.';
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
