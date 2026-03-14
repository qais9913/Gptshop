const state = {
  discordId: localStorage.getItem('discordId') || '',
  sessionToken: localStorage.getItem('sessionToken') || '',
  user: null,
  counts: null,
  plans: [],
  ownedServers: [],
  sharedServers: [],
  allServersAdmin: [],
  products: { projects: [], codes: [], tools: [] },
  purchases: [],
  adminOverview: null,
  adminProducts: { projects: [], codes: [], tools: [] },
  pricing: null,
  currentView: 'dashboard'
};

const el = {
  loading: document.getElementById('loading-screen'),
  app: document.getElementById('app'),
  sidebar: document.getElementById('sidebar'),
  overlay: document.getElementById('overlay'),
  modalRoot: document.getElementById('modal-root'),
  mainLayout: document.getElementById('main-layout'),
  toastContainer: document.getElementById('toast-container'),
  pageTitle: document.getElementById('page-title'),
  pageSubtitle: document.getElementById('page-subtitle'),
  authMessage: document.getElementById('auth-message'),

  loginForm: document.getElementById('login-form'),
  registerForm: document.getElementById('register-form'),
  registerVerifyForm: document.getElementById('register-verify-form'),
  forgotForm: document.getElementById('forgot-form'),
  forgotVerifyForm: document.getElementById('forgot-verify-form'),

  sidebarCoins: document.getElementById('sidebar-coins'),
  summaryDiscordId: document.getElementById('summary-discord-id'),
  summaryEmail: document.getElementById('summary-email'),
  summaryCoins: document.getElementById('summary-coins'),
  summaryTotalServers: document.getElementById('summary-total-servers'),
  statOwned: document.getElementById('stat-owned'),
  statShared: document.getElementById('stat-shared'),
  accountDiscordId: document.getElementById('account-discord-id'),
  accountEmail: document.getElementById('account-email'),
  dashboardServerList: document.getElementById('dashboard-server-list'),
  plansList: document.getElementById('plans-list'),
  serversList: document.getElementById('servers-list'),

  logoutBtn: document.getElementById('logout-btn'),
  refreshBtn: document.getElementById('refresh-btn'),
  openSidebar: document.getElementById('open-sidebar'),
  closeSidebar: document.getElementById('close-sidebar'),
  goPlansBtn: document.getElementById('go-plans-btn'),
  goServersBtn: document.getElementById('go-servers-btn'),
  accountChangeForm: document.getElementById('account-change-form')
};

const viewTitles = {
  dashboard: ['الرئيسية', 'إدارة حسابك وسيرفراتك'],
  plans: ['شراء الاستضافة', 'واجهة شراء أوضح وأفضل'],
  servers: ['إدارة السيرفرات', 'تحكم كامل بخوادمك'],
  purchases: ['تم الشراء', 'كل مشترياتك السابقة'],
  'market-projects': ['بيع بروجكتات', 'منتجات المشاريع الرقمية'],
  'market-codes': ['بيع أكواد', 'الأكواد المتاحة للشراء'],
  'market-tools': ['بيع أدوات', 'الأدوات المتاحة للشراء'],
  account: ['الحساب', 'تعديل بيانات الحساب'],
  'admin-overview': ['لوحة الأدمن', 'نظرة عامة'],
  'admin-coins': ['لوحة الأدمن', 'إضافة كوينز / تعويض'],
  'admin-admins': ['لوحة الأدمن', 'إدارة الأدمنات'],
  'admin-projects': ['لوحة الأدمن', 'إدارة البروجكتات'],
  'admin-codes': ['لوحة الأدمن', 'إدارة الأكواد'],
  'admin-tools': ['لوحة الأدمن', 'إدارة الأدوات'],
  'admin-pricing': ['لوحة الأدمن', 'تغيير الأسعار'],
  'admin-servers': ['لوحة الأدمن', 'تحكم بكل السيرفرات']
};

function authHeaders(isJson = true) {
  const headers = {
    'x-discord-id': state.discordId,
    'x-session-token': state.sessionToken
  };
  if (isJson) headers['Content-Type'] = 'application/json';
  return headers;
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  let data = {};
  try { data = await response.json(); } catch { data = { ok: false, message: 'Server error' }; }
  if (!response.ok) throw new Error(data.message || 'Server error');
  return data;
}

function showToast(message, type = 'success', title = 'إشعار') {
  const div = document.createElement('div');
  div.className = `toast ${type}`;
  div.innerHTML = `<div class="toast-title">${title}</div><div class="toast-body">${message}</div>`;
  el.toastContainer.appendChild(div);
  setTimeout(() => div.remove(), 4200);
}

function showLoading() { el.loading?.classList.remove('hide'); }
function hideLoading() {
  setTimeout(() => {
    el.loading?.classList.add('hide');
    el.app?.classList.remove('hidden');
  }, 250);
}

function clearMessage() {
  el.authMessage.textContent = '';
  el.authMessage.classList.add('hidden');
}
function setMessage(msg, isError = false) {
  el.authMessage.textContent = msg;
  el.authMessage.classList.remove('hidden');
  el.authMessage.style.borderColor = isError ? 'rgba(211,111,123,.28)' : 'rgba(143,178,184,.18)';
  el.authMessage.style.background = isError ? 'rgba(211,111,123,.12)' : 'rgba(143,178,184,.08)';
}

function saveSession(discordId, sessionToken) {
  state.discordId = discordId;
  state.sessionToken = sessionToken;
  localStorage.setItem('discordId', discordId);
  localStorage.setItem('sessionToken', sessionToken);
}
function clearSession() {
  state.discordId = '';
  state.sessionToken = '';
  localStorage.removeItem('discordId');
  localStorage.removeItem('sessionToken');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
function formatDate(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ar-EG');
}
function msToText(ms) {
  if (ms <= 0) return 'منتهي';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${days} يوم - ${hours} ساعة - ${minutes} دقيقة`;
}

function updateLayoutVisibility() {
  const loggedIn = !!state.sessionToken;
  el.sidebar.classList.toggle('hidden', !loggedIn);
  el.refreshBtn.classList.toggle('hidden', !loggedIn);
  el.openSidebar.classList.toggle('hidden', !loggedIn);

  if (loggedIn) el.mainLayout.classList.remove('full-auth');
  else {
    el.mainLayout.classList.add('full-auth');
    closeSidebar();
  }

  const adminGroup = document.getElementById('admin-group');
  if (adminGroup) {
    if (state.user?.isAdmin) adminGroup.classList.remove('hidden');
    else adminGroup.classList.add('hidden');
  }
}

function setActiveAuthTab(tab) {
  clearMessage();
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.auth === tab);
  });

  el.loginForm.classList.toggle('hidden', tab !== 'login');
  el.registerForm.classList.toggle('hidden', tab !== 'register');
  el.forgotForm.classList.toggle('hidden', tab !== 'forgot');
  el.registerVerifyForm.classList.add('hidden');
  el.forgotVerifyForm.classList.add('hidden');
}

function showRegisterVerify(discordId) {
  setActiveAuthTab('register');
  el.registerForm.classList.add('hidden');
  el.registerVerifyForm.classList.remove('hidden');
  document.getElementById('register-verify-discord-id').value = discordId;
  setMessage('أدخل كود التحقق الذي وصلك على الخاص');
}
function showForgotVerify(discordId) {
  setActiveAuthTab('forgot');
  el.forgotForm.classList.add('hidden');
  el.forgotVerifyForm.classList.remove('hidden');
  document.getElementById('forgot-verify-discord-id').value = discordId;
  setMessage('أدخل كود الاستعادة الذي وصلك على الخاص');
}

function openSidebar() {
  if (!state.sessionToken) return;
  el.sidebar.classList.add('open');
  el.overlay.classList.add('active');
}
function closeSidebar() {
  el.sidebar.classList.remove('open');
  el.overlay.classList.remove('active');
}

function hideAllViews() {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
}

function showView(view) {
  state.currentView = view;
  updateLayoutVisibility();
  hideAllViews();

  document.querySelectorAll('.nav-link').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));
  document.querySelectorAll('.nav-sublink').forEach(btn => btn.classList.toggle('active', btn.dataset.view === view));

  if (!state.sessionToken) {
    document.getElementById('auth-view').classList.remove('hidden');
    el.pageTitle.textContent = 'تسجيل الدخول';
    el.pageSubtitle.textContent = 'ادخل إلى لوحة التحكم';
    return;
  }

  const target = document.getElementById(`${view}-view`);
  if (target) target.classList.remove('hidden');

  const [title, subtitle] = viewTitles[view] || ['لوحة التحكم', ''];
  el.pageTitle.textContent = title;
  el.pageSubtitle.textContent = subtitle;
}

function createModal({ title, subtitle, content }) {
  el.modalRoot.innerHTML = `
    <div class="modal-backdrop" id="active-modal">
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <h3>${escapeHtml(title)}</h3>
            <p>${escapeHtml(subtitle || '')}</p>
          </div>
          <button id="close-modal-btn" class="icon-btn" type="button">✕</button>
        </div>
        <div>${content}</div>
      </div>
    </div>
  `;

  const backdrop = document.getElementById('active-modal');
  const closeBtn = document.getElementById('close-modal-btn');
  function close() { el.modalRoot.innerHTML = ''; }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  return { close };
}

function renderDashboard() {
  el.sidebarCoins.textContent = state.user?.coins ?? 0;
  el.summaryDiscordId.textContent = state.user?.discordId || '-';
  el.summaryEmail.textContent = state.user?.email || '-';
  el.summaryCoins.textContent = state.user?.coins ?? 0;
  el.summaryTotalServers.textContent = state.counts?.totalServers ?? 0;
  el.statOwned.textContent = state.counts?.ownedServers ?? 0;
  el.statShared.textContent = state.counts?.sharedServers ?? 0;

  el.accountDiscordId.textContent = state.user?.discordId || '-';
  el.accountEmail.textContent = state.user?.email || '-';

  const list = [...state.ownedServers, ...state.sharedServers].slice(0, 4);
  if (!list.length) {
    el.dashboardServerList.innerHTML = `<div class="empty-state">لا يوجد سيرفرات مرتبطة بحسابك حاليًا</div>`;
    return;
  }
  el.dashboardServerList.innerHTML = list.map(renderServerCard).join('');
  attachServerEvents();
}

function renderServerCard(server, isAdmin = false) {
  const canManage = isAdmin || !server.isShared;
  const remainingMs =
    server.status === 'grace'
      ? new Date(server.renewGraceUntil).getTime() - Date.now()
      : new Date(server.expiresAt).getTime() - Date.now();

  return `
    <div class="server-card" data-server-id="${server.id}">
      <div class="server-card-top">
        <div class="server-card-title">
          <h4>${escapeHtml(server.serverName)}</h4>
          <p>${escapeHtml(server.planName)}${server.isShared ? ' - مشترك' : ''}${isAdmin ? ` - المالك: ${escapeHtml(server.ownerDiscordId)}` : ''}</p>
        </div>
        <div class="server-badge">${escapeHtml(server.status)}</div>
      </div>

      <div class="server-grid">
        <div class="server-meta-box"><span>CPU</span><strong>${server.cpu}</strong></div>
        <div class="server-meta-box"><span>RAM</span><strong>${server.memory} MB</strong></div>
        <div class="server-meta-box"><span>Disk</span><strong>${server.disk} MB</strong></div>
        <div class="server-meta-box"><span>المتبقي</span><strong class="remaining-time" data-status="${server.status}" data-expires="${server.expiresAt}" data-grace="${server.renewGraceUntil}">${msToText(remainingMs)}</strong></div>
      </div>

      <div class="server-actions">
        ${server.panelUrl ? `<a class="ghost-btn" href="${server.panelUrl}" target="_blank" rel="noopener noreferrer">فتح السيرفر</a>` : ''}
        ${canManage ? `<button class="ghost-btn renew-btn" data-server-id="${server.id}" type="button">تجديد</button>` : ''}
        ${isAdmin ? `<button class="danger-btn admin-delete-server-btn" data-server-id="${server.id}" type="button">حذف</button>` : ''}
        ${isAdmin ? `<button class="ghost-btn admin-suspend-server-btn" data-server-id="${server.id}" type="button">إيقاف</button>` : ''}
        ${isAdmin ? `<button class="primary-btn admin-unsuspend-server-btn" data-server-id="${server.id}" type="button">تفعيل</button>` : ''}
      </div>
    </div>
  `;
}

function renderServers() {
  const list = [...state.ownedServers, ...state.sharedServers];
  if (!list.length) {
    el.serversList.innerHTML = `<div class="empty-state">لا يوجد سيرفرات لإدارتها حالياً</div>`;
    return;
  }
  el.serversList.innerHTML = list.map(s => renderServerCard(s)).join('');
  attachServerEvents();
}

function renderPlans() {
  if (!state.plans.length) {
    el.plansList.innerHTML = `<div class="empty-state">لا توجد باقات حالياً</div>`;
    return;
  }

  el.plansList.innerHTML = state.plans.map(plan => `
    <div class="plan-card">
      <div class="plan-top">
        <h3 class="plan-name">${escapeHtml(plan.name)}</h3>
        <div class="plan-price">${Number(plan.priceCoins || 0)} Coins / أسبوع</div>
      </div>

      <div class="plan-features">
        <div class="plan-feature"><span>CPU</span><strong>${plan.cpu}</strong></div>
        <div class="plan-feature"><span>RAM</span><strong>${plan.memory} MB</strong></div>
        <div class="plan-feature"><span>Disk</span><strong>${plan.disk} MB</strong></div>
        <div class="plan-feature"><span>Databases</span><strong>${plan.databases || 1}</strong></div>
        <div class="plan-feature"><span>Backups</span><strong>${plan.backups || 1}</strong></div>
      </div>

      <div class="info-box">
        تقدر تختار المدة وتعدل المواصفات قبل الشراء.
      </div>

      <button class="primary-btn buy-plan-btn" data-plan-id="${escapeHtml(plan.id)}" type="button">
        متابعة الشراء
      </button>
    </div>
  `).join('');

  document.querySelectorAll('.buy-plan-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const plan = state.plans.find(p => String(p.id) === String(btn.dataset.planId));
      if (plan) openPurchaseModal(plan);
    });
  });
}

function renderProductCards(containerId, items, categoryLabel) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!items.length) {
    container.innerHTML = `<div class="empty-state">لا توجد عناصر حالياً في ${categoryLabel}</div>`;
    return;
  }

  container.innerHTML = items.map(item => `
    <div class="plan-card">
      <div class="plan-top">
        <h3 class="plan-name">${escapeHtml(item.title)}</h3>
        <div class="plan-price">${Number(item.priceCoins || 0)} Coins</div>
      </div>
      <div class="plan-features">
        <div class="plan-feature"><span>التصنيف</span><strong>${escapeHtml(item.category)}</strong></div>
        <div class="plan-feature"><span>الوصف</span><strong>${escapeHtml(item.description || 'بدون وصف')}</strong></div>
        <div class="plan-feature"><span>ملف</span><strong>${item.fileName ? escapeHtml(item.fileName) : 'لا يوجد'}</strong></div>
      </div>
      <button class="primary-btn market-buy-btn" data-product-id="${item._id}" type="button">شراء</button>
    </div>
  `).join('');

  container.querySelectorAll('.market-buy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        showLoading();
        const data = await api('/api/market/purchase', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ productId: btn.dataset.productId })
        });
        showToast(data.message || 'تم الشراء', 'success', 'تم');
        await refreshAll();
        showView('purchases');
      } catch (error) {
        showToast(error.message, 'error', 'فشل الشراء');
      } finally {
        hideLoading();
      }
    });
  });
}

function renderPurchases() {
  const container = document.getElementById('purchases-list');
  if (!container) return;

  if (!state.purchases.length) {
    container.innerHTML = `<div class="empty-state">لا توجد مشتريات حالياً</div>`;
    return;
  }

  container.innerHTML = state.purchases.map(item => `
    <div class="server-card">
      <div class="server-card-top">
        <div class="server-card-title">
          <h4>${escapeHtml(item.productTitle || 'عنصر')}</h4>
          <p>${escapeHtml(item.category || item.itemType || '')}</p>
        </div>
        <div class="server-badge">${escapeHtml(item.itemType)}</div>
      </div>

      <div class="server-grid">
        <div class="server-meta-box"><span>السعر</span><strong>${Number(item.priceCoins || 0)} Coins</strong></div>
        <div class="server-meta-box"><span>التاريخ</span><strong>${formatDate(item.createdAt)}</strong></div>
        <div class="server-meta-box"><span>ملف</span><strong>${item.fileName ? escapeHtml(item.fileName) : 'لا يوجد'}</strong></div>
        <div class="server-meta-box"><span>النوع</span><strong>${escapeHtml(item.itemType || '-')}</strong></div>
      </div>

      <div class="server-actions">
        <button class="ghost-btn purchase-details-btn"
          data-content="${encodeURIComponent(item.content || '')}"
          data-title="${escapeHtml(item.productTitle || 'تفاصيل')}"
          data-fileurl="${item.fileUrl || ''}"
          type="button">
          عرض التفاصيل
        </button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.purchase-details-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const content = decodeURIComponent(btn.dataset.content || '');
      const fileUrl = btn.dataset.fileurl || '';
      createModal({
        title: btn.dataset.title || 'تفاصيل',
        subtitle: 'المحتوى الذي اشتريته',
        content: `
          <div class="info-box" style="white-space:pre-wrap;">${escapeHtml(content || 'لا يوجد محتوى محفوظ لهذا العنصر')}</div>
          ${fileUrl ? `<div class="modal-actions"><a class="primary-btn" href="${fileUrl}" target="_blank" rel="noopener noreferrer">تحميل الملف</a></div>` : ''}
        `
      });
    });
  });
}

function renderAdminViews() {
  if (!state.user?.isAdmin) return;

  renderAdminOverview();
  renderAdminCoins();
  renderAdminAdmins();
  renderAdminCategoryManager('projects', 'admin-projects-view', 'البروجكتات');
  renderAdminCategoryManager('codes', 'admin-codes-view', 'الأكواد');
  renderAdminCategoryManager('tools', 'admin-tools-view', 'الأدوات');
  renderAdminPricing();
  renderAdminServers();
}

function renderAdminOverview() {
  const box = document.getElementById('admin-overview-view');
  if (!box) return;
  const stats = state.adminOverview?.stats || {};

  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>نظرة عامة</h3>
        <p>إحصائيات النظام</p>
      </div>

      <div class="summary-grid">
        <div class="summary-item"><span>Users</span><strong>${stats.totalUsers || 0}</strong></div>
        <div class="summary-item"><span>Servers</span><strong>${stats.totalServers || 0}</strong></div>
        <div class="summary-item"><span>Products</span><strong>${stats.totalProducts || 0}</strong></div>
        <div class="summary-item"><span>Purchases</span><strong>${stats.totalPurchases || 0}</strong></div>
      </div>
    </div>
  `;
}

function renderAdminCoins() {
  const box = document.getElementById('admin-coins-view');
  if (!box) return;
  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>إضافة كوينز / تعويض</h3>
        <p>عن طريق Discord ID أو الإيميل</p>
      </div>
      <form id="admin-coins-form" class="auth-form">
        <label>Discord ID - اختياري</label>
        <input id="admin-coins-discord-id" type="text" placeholder="Discord ID" />
        <label>Email - اختياري</label>
        <input id="admin-coins-email" type="email" placeholder="Email" />
        <label>عدد الكوينز</label>
        <input id="admin-coins-amount" type="number" min="1" placeholder="Amount" />
        <button class="primary-btn" type="submit">تنفيذ</button>
      </form>
    </div>
  `;

  document.getElementById('admin-coins-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/admin/coins/add', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          discordId: document.getElementById('admin-coins-discord-id').value.trim(),
          email: document.getElementById('admin-coins-email').value.trim(),
          amount: Number(document.getElementById('admin-coins-amount').value || 0)
        })
      });
      showToast(data.message, 'success', 'تم');
      await refreshAll();
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });
}

function renderAdminAdmins() {
  const box = document.getElementById('admin-admins-view');
  if (!box) return;
  const admins = state.adminOverview?.admins || [];

  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>إضافة أدمن</h3>
        <p>الأدمنات لديهم نفس صلاحياتك</p>
      </div>

      <div class="info-box">${admins.map(a => `${a.discordId} - ${a.email}`).join('<br>') || 'لا يوجد'}</div>

      <form id="admin-add-form" class="auth-form">
        <label>Discord ID</label>
        <input id="admin-add-id" type="text" placeholder="Discord ID" />
        <button class="primary-btn" type="submit">إضافة أدمن</button>
      </form>

      <form id="admin-remove-form" class="auth-form" style="margin-top:12px;">
        <label>Discord ID</label>
        <input id="admin-remove-id" type="text" placeholder="Discord ID" />
        <button class="danger-btn" type="submit">إزالة أدمن</button>
      </form>
    </div>
  `;

  document.getElementById('admin-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/admin/admins/add', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ discordId: document.getElementById('admin-add-id').value.trim() })
      });
      showToast(data.message, 'success', 'تم');
      await refreshAll();
      showView('admin-admins');
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });

  document.getElementById('admin-remove-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/admin/admins/remove', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ discordId: document.getElementById('admin-remove-id').value.trim() })
      });
      showToast(data.message, 'success', 'تم');
      await refreshAll();
      showView('admin-admins');
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });
}

function renderAdminCategoryManager(category, viewId, label) {
  const box = document.getElementById(viewId);
  if (!box) return;
  const items = state.adminProducts[category] || [];

  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>إدارة ${label}</h3>
        <p>إضافة / تعديل / حذف / تعويض مع دعم رفع الملفات</p>
      </div>

      <form class="auth-form admin-product-form" data-category="${category}">
        <label>العنوان</label>
        <input class="ap-title" type="text" placeholder="Title" />
        <label>الوصف</label>
        <input class="ap-description" type="text" placeholder="Description" />
        <label>السعر بالكوينز</label>
        <input class="ap-price" type="number" min="0" placeholder="Price" />
        <label>المحتوى النصي</label>
        <textarea class="ap-content" placeholder="Content"></textarea>
        <label>رفع ملف - اختياري</label>
        <input class="ap-file" type="file" />
        <button class="primary-btn" type="submit">إضافة ${label}</button>
      </form>

      <div class="server-list" style="margin-top:18px;">
        ${items.length ? items.map(item => `
          <div class="server-card">
            <div class="server-card-top">
              <div class="server-card-title">
                <h4>${escapeHtml(item.title)}</h4>
                <p>${escapeHtml(item.description || 'بدون وصف')}</p>
              </div>
              <div class="server-badge">${Number(item.priceCoins || 0)} Coins</div>
            </div>
            <div class="server-actions">
              <button class="ghost-btn admin-edit-product-btn" data-category="${category}" data-id="${item._id}" type="button">تعديل</button>
              <button class="danger-btn admin-delete-product-btn" data-id="${item._id}" type="button">حذف</button>
              <button class="primary-btn admin-give-product-btn" data-id="${item._id}" type="button">تعويض / إعطاء</button>
            </div>
          </div>
        `).join('') : `<div class="empty-state">لا يوجد عناصر حالياً</div>`}
      </div>
    </div>
  `;

  box.querySelector('.admin-product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();

      const form = e.currentTarget;
      const title = form.querySelector('.ap-title').value.trim();
      const description = form.querySelector('.ap-description').value.trim();
      const priceCoins = Number(form.querySelector('.ap-price').value || 0);
      const content = form.querySelector('.ap-content').value;
      const file = form.querySelector('.ap-file').files[0];

      let fileName = '';
      let fileUrl = '';

      if (file) {
        const fd = new FormData();
        fd.append('file', file);

        const uploadRes = await fetch('/api/admin/products/upload', {
          method: 'POST',
          headers: authHeaders(false),
          body: fd
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok) throw new Error(uploadData.message || 'فشل رفع الملف');

        fileName = uploadData.file.fileName;
        fileUrl = uploadData.file.fileUrl;
      }

      const data = await api('/api/admin/products', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ title, category, description, priceCoins, content, fileName, fileUrl })
      });

      showToast(data.message, 'success', 'تم');
      await refreshAll();
      showView(viewId.replace('-view', ''));
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });

  box.querySelectorAll('.admin-delete-product-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        showLoading();
        const data = await api(`/api/admin/products/${btn.dataset.id}`, {
          method: 'DELETE',
          headers: authHeaders()
        });
        showToast(data.message, 'success', 'تم');
        await refreshAll();
        showView(viewId.replace('-view', ''));
      } catch (error) {
        showToast(error.message, 'error', 'خطأ');
      } finally {
        hideLoading();
      }
    });
  });

  box.querySelectorAll('.admin-give-product-btn').forEach(btn => {
    btn.addEventListener('click', () => openGiveProductModal(btn.dataset.id));
  });

  box.querySelectorAll('.admin-edit-product-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditProductModal(category, btn.dataset.id));
  });
}

function renderAdminPricing() {
  const box = document.getElementById('admin-pricing-view');
  if (!box) return;
  const pricing = state.pricing || {};

  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>تغيير الأسعار</h3>
        <p>أسعار الاستضافة وأسعار الكوينز بالكريدت</p>
      </div>

      <form id="admin-pricing-form" class="auth-form">
        <label>Bank ID</label>
        <input id="pr-bank-id" type="text" value="${escapeHtml(pricing.bankId || '')}" />

        <label>سعر الكوينز بالكريدت</label>
        <input id="pr-credit-tax" type="number" step="0.01" value="${pricing.creditTaxMultiplier || 1.06}" />

        <label>سعر الأسبوع</label>
        <input id="pr-week" type="number" step="0.01" value="${pricing.weekMultiplier || 1}" />

        <label>سعر الشهر</label>
        <input id="pr-month" type="number" step="0.01" value="${pricing.monthMultiplier || 4}" />

        <label>CPU Per Unit</label>
        <input id="pr-cpu" type="number" step="0.01" value="${pricing.cpuPerUnit || 5}" />

        <label>Memory Per Unit</label>
        <input id="pr-memory" type="number" step="0.01" value="${pricing.memoryPerUnit || 1}" />

        <label>Disk Per Unit</label>
        <input id="pr-disk" type="number" step="0.01" value="${pricing.diskPerUnit || 1}" />

        <button class="primary-btn" type="submit">حفظ الأسعار</button>
      </form>
    </div>
  `;

  document.getElementById('admin-pricing-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/admin/settings', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          bankId: document.getElementById('pr-bank-id').value.trim(),
          creditTaxMultiplier: Number(document.getElementById('pr-credit-tax').value || 1.06),
          weekMultiplier: Number(document.getElementById('pr-week').value || 1),
          monthMultiplier: Number(document.getElementById('pr-month').value || 4),
          cpuPerUnit: Number(document.getElementById('pr-cpu').value || 5),
          memoryPerUnit: Number(document.getElementById('pr-memory').value || 1),
          diskPerUnit: Number(document.getElementById('pr-disk').value || 1)
        })
      });
      showToast(data.message, 'success', 'تم');
      await refreshAll();
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });
}

function renderAdminServers() {
  const box = document.getElementById('admin-servers-view');
  if (!box) return;

  box.innerHTML = `
    <div class="card">
      <div class="section-title">
        <h3>تحكم بالسيرفرات</h3>
        <p>عرض كل سيرفرات المستخدمين والتحكم بها</p>
      </div>
      <div class="server-list">
        ${state.allServersAdmin.length ? state.allServersAdmin.map(s => renderServerCard(s, true)).join('') : `<div class="empty-state">لا توجد سيرفرات</div>`}
      </div>
    </div>
  `;

  attachAdminServerEvents();
}

function attachServerEvents() {
  document.querySelectorAll('.renew-btn').forEach(btn => {
    btn.addEventListener('click', () => openRenewModal(btn.dataset.serverId));
  });
}

function attachAdminServerEvents() {
  document.querySelectorAll('.admin-delete-server-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        showLoading();
        const data = await api(`/api/admin/servers/${btn.dataset.serverId}/delete`, {
          method: 'POST',
          headers: authHeaders()
        });
        showToast(data.message, 'success', 'تم');
        await refreshAll();
        showView('admin-servers');
      } catch (error) {
        showToast(error.message, 'error', 'خطأ');
      } finally { hideLoading(); }
    });
  });

  document.querySelectorAll('.admin-suspend-server-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        showLoading();
        const data = await api(`/api/admin/servers/${btn.dataset.serverId}/suspend`, {
          method: 'POST',
          headers: authHeaders()
        });
        showToast(data.message, 'success', 'تم');
        await refreshAll();
        showView('admin-servers');
      } catch (error) {
        showToast(error.message, 'error', 'خطأ');
      } finally { hideLoading(); }
    });
  });

  document.querySelectorAll('.admin-unsuspend-server-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        showLoading();
        const data = await api(`/api/admin/servers/${btn.dataset.serverId}/unsuspend`, {
          method: 'POST',
          headers: authHeaders()
        });
        showToast(data.message, 'success', 'تم');
        await refreshAll();
        showView('admin-servers');
      } catch (error) {
        showToast(error.message, 'error', 'خطأ');
      } finally { hideLoading(); }
    });
  });
}

function openRenewModal(serverId) {
  const modal = createModal({
    title: 'تجديد السيرفر',
    subtitle: 'اختر أسبوع أو شهر أو اكتب عدد الأيام يدويًا',
    content: `
      <form id="renew-form" class="auth-form">
        <label>خيار سريع</label>
        <select id="renew-duration-type">
          <option value="">اختر</option>
          <option value="week">أسبوع</option>
          <option value="month">شهر</option>
        </select>

        <label>أو عدد الأيام يدويًا</label>
        <input id="renew-custom-days" type="number" min="1" placeholder="مثال: 10" />

        <div class="modal-actions">
          <button class="primary-btn" type="submit">تأكيد التجديد</button>
        </div>
      </form>
    `
  });

  document.getElementById('renew-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const durationType = document.getElementById('renew-duration-type').value;
    const customDays = Number(document.getElementById('renew-custom-days').value || 0);

    try {
      showLoading();
      const payload = { serverId };
      if (customDays > 0) payload.customDays = customDays;
      else payload.durationType = durationType || 'week';

      const data = await api('/api/server/renew', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      });

      modal.close();
      showToast(data.message || 'تم التجديد', 'success', 'تم');
      await refreshAll();
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });
}

function openPurchaseModal(plan) {
  const modal = createModal({
    title: `شراء ${plan.name}`,
    subtitle: 'واجهة شراء محسنة',
    content: `
      <form id="purchase-form" class="auth-form">
        <label>اسم السيرفر</label>
        <input id="purchase-server-name" type="text" placeholder="Server Name" required />

        <label>المدة</label>
        <select id="purchase-duration">
          <option value="week">أسبوع</option>
          <option value="month">شهر</option>
        </select>

        <label>CPU</label>
        <input id="purchase-cpu" type="number" min="${plan.cpu}" value="${plan.cpu}" />

        <label>RAM MB</label>
        <input id="purchase-memory" type="number" min="${plan.memory}" value="${plan.memory}" />

        <label>Disk MB</label>
        <input id="purchase-disk" type="number" min="${plan.disk}" value="${plan.disk}" />

        <div id="purchase-preview-box" class="info-box hidden"></div>

        <div class="modal-actions">
          <button id="preview-purchase-btn" class="ghost-btn" type="button">حساب السعر</button>
          <button class="primary-btn" type="submit">تأكيد الشراء</button>
        </div>
      </form>
    `
  });

  async function previewPurchase() {
    const durationType = document.getElementById('purchase-duration').value;
    const customSpecs = {
      cpu: Number(document.getElementById('purchase-cpu').value),
      memory: Number(document.getElementById('purchase-memory').value),
      disk: Number(document.getElementById('purchase-disk').value)
    };

    const box = document.getElementById('purchase-preview-box');

    try {
      const data = await api('/api/purchase/preview', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ planId: plan.id, durationType, customSpecs })
      });

      box.classList.remove('hidden');
      box.innerHTML = `
        السعر النهائي: <strong>${data.finalPrice}</strong> كوينز<br>
        رصيدك الحالي: <strong>${data.userCoins}</strong> كوينز<br>
        ${data.canBuy ? 'يمكنك الشراء الآن.' : 'رصيدك غير كافٍ.'}
      `;
    } catch (error) {
      box.classList.remove('hidden');
      box.textContent = error.message;
    }
  }

  document.getElementById('preview-purchase-btn').addEventListener('click', previewPurchase);

  document.getElementById('purchase-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const serverName = document.getElementById('purchase-server-name').value.trim();
    const durationType = document.getElementById('purchase-duration').value;
    const customSpecs = {
      cpu: Number(document.getElementById('purchase-cpu').value),
      memory: Number(document.getElementById('purchase-memory').value),
      disk: Number(document.getElementById('purchase-disk').value)
    };

    if (!serverName) {
      showToast('اكتب اسم السيرفر', 'error', 'تنبيه');
      return;
    }

    try {
      showLoading();
      const data = await api('/api/purchase/server', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ planId: plan.id, serverName, durationType, customSpecs })
      });

      modal.close();
      showToast(data.message || 'تم شراء السيرفر', 'success', 'تم الشراء');
      await refreshAll();
      showView('servers');
    } catch (error) {
      showToast(error.message, 'error', 'فشل الشراء');
    } finally {
      hideLoading();
    }
  });
}

function openGiveProductModal(productId) {
  const modal = createModal({
    title: 'تعويض / إعطاء منتج',
    subtitle: 'سيتم إضافته للمستخدم مباشرة',
    content: `
      <form id="give-product-form" class="auth-form">
        <label>Discord ID للمستخدم</label>
        <input id="give-product-user" type="text" placeholder="Discord ID" />
        <button class="primary-btn" type="submit">تنفيذ</button>
      </form>
    `
  });

  document.getElementById('give-product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/admin/give/product', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          productId,
          targetDiscordId: document.getElementById('give-product-user').value.trim()
        })
      });
      modal.close();
      showToast(data.message, 'success', 'تم');
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally {
      hideLoading();
    }
  });
}

function openEditProductModal(category, id) {
  const item = (state.adminProducts[category] || []).find(x => String(x._id) === String(id));
  if (!item) return;

  const modal = createModal({
    title: 'تعديل المنتج',
    subtitle: item.title,
    content: `
      <form id="edit-product-form" class="auth-form">
        <label>العنوان</label>
        <input id="ep-title" type="text" value="${escapeHtml(item.title)}" />
        <label>الوصف</label>
        <input id="ep-description" type="text" value="${escapeHtml(item.description || '')}" />
        <label>السعر</label>
        <input id="ep-price" type="number" min="0" value="${Number(item.priceCoins || 0)}" />
        <label>المحتوى</label>
        <textarea id="ep-content">${escapeHtml(item.content || '')}</textarea>
        <button class="primary-btn" type="submit">حفظ</button>
      </form>
    `
  });

  document.getElementById('edit-product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api(`/api/admin/products/${id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          title: document.getElementById('ep-title').value.trim(),
          description: document.getElementById('ep-description').value.trim(),
          priceCoins: Number(document.getElementById('ep-price').value || 0),
          content: document.getElementById('ep-content').value
        })
      });
      modal.close();
      showToast(data.message, 'success', 'تم');
      await refreshAll();
      showView(`admin-${category}`);
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally { hideLoading(); }
  });
}

async function loadMe() {
  const data = await api('/api/me', { headers: authHeaders() });
  state.user = data.user;
  state.counts = data.counts;
}
async function loadPlans() {
  const data = await api('/api/plans', { headers: authHeaders() });
  state.plans = data.plans || [];
}
async function loadServers() {
  const data = await api('/api/servers', { headers: authHeaders() });
  state.ownedServers = data.ownedServers || [];
  state.sharedServers = data.sharedServers || [];
}
async function loadProducts() {
  const [projects, codes, tools] = await Promise.all([
    api('/api/products/projects', { headers: authHeaders() }).catch(() => ({ items: [] })),
    api('/api/products/codes', { headers: authHeaders() }).catch(() => ({ items: [] })),
    api('/api/products/tools', { headers: authHeaders() }).catch(() => ({ items: [] }))
  ]);

  state.products.projects = projects.items || [];
  state.products.codes = codes.items || [];
  state.products.tools = tools.items || [];
}
async function loadPurchases() {
  const data = await api('/api/purchases', { headers: authHeaders() });
  state.purchases = data.items || [];
}
async function loadAdminData() {
  if (!state.user?.isAdmin) {
    state.adminOverview = null;
    state.allServersAdmin = [];
    state.adminProducts = { projects: [], codes: [], tools: [] };
    state.pricing = null;
    return;
  }

  const [overview, products, settings, allServers] = await Promise.all([
    api('/api/admin/overview', { headers: authHeaders() }),
    api('/api/admin/products', { headers: authHeaders() }).catch(() => ({ items: [] })),
    api('/api/admin/settings', { headers: authHeaders() }).catch(() => ({ website: {}, bankId: '' })),
    api('/api/admin/servers', { headers: authHeaders() }).catch(() => ({ items: [] }))
  ]);

  state.adminOverview = overview;
  state.allServersAdmin = allServers.items || [];
  state.pricing = {
    bankId: settings.bankId,
    creditTaxMultiplier: settings.website?.creditTaxMultiplier,
    weekMultiplier: settings.website?.weekMultiplier,
    monthMultiplier: settings.website?.monthMultiplier,
    cpuPerUnit: settings.website?.upgradePricing?.cpuPerUnit,
    memoryPerUnit: settings.website?.upgradePricing?.memoryPerUnit,
    diskPerUnit: settings.website?.upgradePricing?.diskPerUnit
  };

  state.adminProducts = { projects: [], codes: [], tools: [] };
  (products.items || []).forEach(item => {
    if (state.adminProducts[item.category]) state.adminProducts[item.category].push(item);
  });
}

async function refreshAll() {
  if (!state.sessionToken) return;

  await loadMe();
  await Promise.all([loadPlans(), loadServers(), loadProducts(), loadPurchases(), loadAdminData()]);

  updateLayoutVisibility();
  renderDashboard();
  renderPlans();
  renderServers();
  renderProductCards('market-projects-list', state.products.projects, 'البروجكتات');
  renderProductCards('market-codes-list', state.products.codes, 'الأكواد');
  renderProductCards('market-tools-list', state.products.tools, 'الأدوات');
  renderPurchases();
  renderAdminViews();
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => setActiveAuthTab(btn.dataset.auth));
  });

  document.querySelectorAll('.nav-link').forEach(btn => {
    btn.addEventListener('click', () => { showView(btn.dataset.view); closeSidebar(); });
  });
  document.querySelectorAll('.nav-sublink').forEach(btn => {
    btn.addEventListener('click', () => { showView(btn.dataset.view); closeSidebar(); });
  });
  document.querySelectorAll('.nav-group-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.group;
      const wrapper = btn.closest('.nav-group');
      const submenu = document.getElementById(`submenu-${group}`);
      wrapper.classList.toggle('open');
      submenu.classList.toggle('open');
    });
  });

  el.openSidebar?.addEventListener('click', openSidebar);
  el.closeSidebar?.addEventListener('click', closeSidebar);
  el.overlay?.addEventListener('click', closeSidebar);

  el.goPlansBtn?.addEventListener('click', () => showView('plans'));
  el.goServersBtn?.addEventListener('click', () => showView('servers'));

  el.refreshBtn?.addEventListener('click', async () => {
    try {
      showLoading();
      await refreshAll();
      showToast('تم تحديث البيانات', 'success', 'تم');
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally { hideLoading(); }
  });

  el.logoutBtn?.addEventListener('click', async () => {
    try {
      if (state.sessionToken) {
        await api('/api/logout', { method: 'POST', headers: authHeaders() }).catch(() => null);
      }
    } finally {
      clearSession();
      showView('dashboard');
      showToast('تم تسجيل الخروج', 'success', 'تم');
    }
  });

  el.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      showLoading();
      const data = await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          login: document.getElementById('login-value').value.trim(),
          password: document.getElementById('login-password').value
        })
      });
      saveSession(data.discordId, data.sessionToken);
      await refreshAll();
      showView('dashboard');
      showToast('تم تسجيل الدخول بنجاح', 'success', 'مرحبًا');
    } catch (error) {
      setMessage(error.message, true);
      showToast(error.message, 'error', 'فشل الدخول');
    } finally { hideLoading(); }
  });

  el.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      showLoading();
      const discordId = document.getElementById('register-discord-id').value.trim();
      const data = await api('/api/auth/register/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordId,
          email: document.getElementById('register-email').value.trim(),
          password: document.getElementById('register-password').value
        })
      });
      showRegisterVerify(discordId);
      showToast(data.message || 'تم إرسال الكود', 'success', 'تم');
    } catch (error) {
      setMessage(error.message, true);
      showToast(error.message, 'error', 'فشل الإرسال');
    } finally { hideLoading(); }
  });

  el.registerVerifyForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      showLoading();
      const data = await api('/api/auth/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordId: document.getElementById('register-verify-discord-id').value.trim(),
          code: document.getElementById('register-code').value.trim()
        })
      });
      saveSession(data.discordId, data.sessionToken);
      await refreshAll();
      showView('dashboard');
      showToast('تم إنشاء الحساب بنجاح', 'success', 'تم');
    } catch (error) {
      setMessage(error.message, true);
      showToast(error.message, 'error', 'فشل التحقق');
    } finally { hideLoading(); }
  });

  el.forgotForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      showLoading();
      const discordId = document.getElementById('forgot-discord-id').value.trim();
      const data = await api('/api/auth/forgot/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordId,
          email: document.getElementById('forgot-email').value.trim()
        })
      });
      showForgotVerify(discordId);
      showToast(data.message || 'تم إرسال كود الاستعادة', 'success', 'تم');
    } catch (error) {
      setMessage(error.message, true);
      showToast(error.message, 'error', 'فشل الإرسال');
    } finally { hideLoading(); }
  });

  el.forgotVerifyForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();
    try {
      showLoading();
      const data = await api('/api/auth/forgot/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordId: document.getElementById('forgot-verify-discord-id').value.trim(),
          code: document.getElementById('forgot-code').value.trim(),
          newEmail: document.getElementById('forgot-new-email').value.trim(),
          newPassword: document.getElementById('forgot-new-password').value
        })
      });
      saveSession(data.discordId, data.sessionToken);
      await refreshAll();
      showView('dashboard');
      showToast('تم تحديث بيانات الحساب', 'success', 'تم');
    } catch (error) {
      setMessage(error.message, true);
      showToast(error.message, 'error', 'فشل التحقق');
    } finally { hideLoading(); }
  });

  el.accountChangeForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      showLoading();
      const data = await api('/api/account/change', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          email: document.getElementById('account-new-email').value.trim(),
          password: document.getElementById('account-new-password').value
        })
      });
      document.getElementById('account-new-email').value = '';
      document.getElementById('account-new-password').value = '';
      await refreshAll();
      showToast(data.message || 'تم حفظ التغييرات', 'success', 'تم');
    } catch (error) {
      showToast(error.message, 'error', 'خطأ');
    } finally { hideLoading(); }
  });
}

async function bootstrap() {
  showLoading();
  bindEvents();
  updateLayoutVisibility();

  if (!state.discordId || !state.sessionToken) {
    hideLoading();
    showView('dashboard');
    return;
  }

  try {
    await refreshAll();
    showView(state.currentView);
  } catch {
    clearSession();
    showView('dashboard');
  } finally {
    hideLoading();
  }
}

setInterval(() => {
  document.querySelectorAll('.remaining-time').forEach(elm => {
    const status = elm.dataset.status;
    const expires = new Date(elm.dataset.expires).getTime();
    const grace = new Date(elm.dataset.grace).getTime();
    const target = status === 'grace' ? grace : expires;
    elm.textContent = msToText(target - Date.now());
  });
}, 60000);

bootstrap();