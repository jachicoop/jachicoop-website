'use strict';

const adminServer = window.jachicoopServer;
const adminLogin = document.querySelector('[data-admin-login]');
const loginSubmit = adminLogin?.querySelector('button[type="submit"]');
const adminLogouts = document.querySelectorAll('[data-admin-logout]');
const adminLink = document.querySelector('footer a[href="admin-posts.html"][data-admin-signed-out]');
adminLink?.removeAttribute('data-admin-signed-out');
const adminStatus = document.querySelector('[data-admin-login-status]');
let authPending = false;

function isAdminMode() {
  return adminServer?.isAdmin === true;
}

function syncAdminControls() {
  const active = isAdminMode();
  if (adminLink) adminLink.textContent = active ? '게시글 관리' : '관리자 로그인';
  for (const control of document.querySelectorAll('[data-admin-only]')) control.hidden = !active;
  for (const view of document.querySelectorAll('[data-admin-signed-out]')) view.hidden = active;
  if (loginSubmit) loginSubmit.disabled = authPending || !adminServer?.session.available;
  for (const button of adminLogouts) button.disabled = authPending;
}

function showAdminStatus(message, status = adminStatus) {
  if (!status) return;
  status.textContent = message;
  status.hidden = !message;
}

async function changeAdminSession(method, body, status) {
  authPending = true;
  showAdminStatus('', status);
  syncAdminControls();
  try {
    await adminServer.request('/api/session', body ? { method, body } : { method });
    if (method === 'POST') adminLogin?.reset();
    await adminServer.reloadSession();
    if ((method === 'POST') !== isAdminMode()) {
      showAdminStatus('로그인 상태를 확인할 수 없습니다. 다시 시도해 주세요.', status);
    } else if (method === 'POST') {
      location.reload();
    }
  } catch (error) {
    showAdminStatus(error.message || '로그인 상태를 변경하지 못했습니다.', status);
  } finally {
    authPending = false;
    syncAdminControls();
  }
}

adminLogin?.addEventListener('submit', (event) => {
  event.preventDefault();
  if (authPending || isAdminMode() || !adminServer?.session.available) return;
  const { email, password } = adminLogin.elements;
  void changeAdminSession('POST', {
    email: email.value.trim(),
    password: password.value,
  });
});
for (const button of adminLogouts) {
  button.addEventListener('click', () => {
    if (authPending || !isAdminMode()) return;
    const status = button.parentElement.querySelector('[data-admin-logout-status]') || adminStatus;
    void changeAdminSession('DELETE', undefined, status);
  });
}

syncAdminControls();
window.addEventListener('jachicoop-session', syncAdminControls);
Promise.resolve(adminServer?.ready).then(() => {
  syncAdminControls();
  if (adminLogin && !adminServer?.session.available) {
    showAdminStatus(adminServer?.session.message || '관리자 로그인 서비스에 연결할 수 없습니다.');
  }
}).catch(() => {
  syncAdminControls();
  showAdminStatus('관리자 로그인 서버에 연결할 수 없습니다.');
});
window.addEventListener('preview-posts-updated', syncAdminControls);

// Retry the original once if ImageKit cannot serve the requested width.
function retryOriginal(photo) {
  if (!photo.srcset || !photo.src.startsWith('https://ik.imagekit.io/') || !photo.srcset.includes('/tr:w-')) return false;
  photo.removeAttribute('srcset');
  photo.removeAttribute('sizes');
  return true;
}
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && retryOriginal(event.target)) event.stopPropagation();
}, true);
for (const photo of document.images) watchPhoto(photo);
if(document.querySelector('.hero-carousel')) {
  import('./modules/carousel.js?v=1222b').then(({startCarousel})=>startCarousel(adminServer,isAdminMode,watchPhoto));
}

function watchPhoto(photo) {
  function showFallback() {
    if (photo.hasAttribute('data-slide-image')) photo.classList.add('photo-unavailable');
    else photo.hidden = true;
  }
  photo.addEventListener('error', showFallback);
  if (photo.getAttribute('src') && photo.complete && !photo.naturalWidth && !retryOriginal(photo)) showFallback();
}
