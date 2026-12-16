// Admin presentation only. Authentication and data changes stay in app.js.
window.createAdminView = function createAdminView(escapeHtml) {
  const { formatRupees } = window.OhoValidation;
  const byId = (id) => document.getElementById(id);
  const area = byId('admin-content-area');
  const dialog = byId('adm-new-item');
  const login = byId('admin-login-form');
  const passwordToggle = login.querySelector('[data-toggle-pass]');
  const eyeIcon = passwordToggle.innerHTML;
  const statuses = ['Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered'];
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const arrow = icon('M4 12h16m-6-6 6 6-6 6');
  let chartMode = 'status';

  byId('adm-add').addEventListener('click', () => dialog.showModal());
  byId('adm-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    byId('admin-add-product-form').reset();
    byId('adm-add-error').textContent = '';
  });

  function resetLogin() {
    login.reset();
    byId('admin-login-password').type = 'password';
    passwordToggle.setAttribute('aria-label', 'Show password');
    passwordToggle.innerHTML = eyeIcon;
    byId('err-admin-login').textContent = '';
  }

  function render(state, authorized, user) {
    if (authorized && !byId('admin-access-gate').classList.contains('hidden')) resetLogin();
    byId('admin-access-gate').classList.toggle('hidden', authorized);
    byId('admin-authorized-panel').classList.toggle('hidden', !authorized);
    if (!authorized) {
      dialog.close();
      area.replaceChildren();
      byId('adm-email').textContent = '';
      byId('adm-email').removeAttribute('title');
      byId('adm-initials').textContent = '';
      byId('adm-login-note').textContent = user
        ? `${user.name}, your customer account doesn’t have admin access. Sign in with a staff account.`
        : 'Use your staff account to manage the store.';
      return;
    }

    byId('adm-initials').textContent = initials(user?.name || 'Admin');
    byId('adm-email').textContent = user?.email || '';
    byId('adm-email').title = user?.email || '';
    byId('adm-db-status').textContent = state.apiOnline ? 'Connected' : 'Offline';
    byId('adm-db-status').classList.toggle('offline', !state.apiOnline);
    const active = state.orders.filter((order) => order.orderStatus !== 'Delivered').length;
    const lowItems = state.products.filter((product) => product.stock <= 15).length;
    const lowMaterials = state.materials.filter((item) => item.quantity <= item.reorderThreshold).length;
    byId('adm-badge-orders').textContent = active || '';
    byId('adm-badge-messages').textContent = state.messages.length || '';
    byId('adm-badge-products').textContent = lowItems ? `${lowItems} low` : '';
    byId('adm-badge-materials').textContent = lowMaterials ? `${lowMaterials} low` : '';
    for (const button of byId('admin-tabs').querySelectorAll('button')) {
      if (button.dataset.adminTab === state.adminTab) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }

    const pages = {
      analytics: ['Overview', `All-time performance · ${date.format(new Date())}`, overview],
      orders: ['Orders', `${active} active · ${state.orders.length} total`, orders],
      products: ['Menu items', `${state.products.length} items · ${lowItems} low on stock`, products],
      materials: ['Raw materials', `${state.materials.length} materials · ${lowMaterials} to reorder`, materials],
      messages: ['Inbox', 'Customer messages from the contact form', inbox],
    };
    const [title, subtitle, page] = pages[state.adminTab];
    byId('adm-header-title').textContent = title;
    byId('adm-subtitle').textContent = subtitle;
    byId('adm-add').hidden = state.adminTab !== 'products';
    area.innerHTML = page(state);
    const mode = byId('adm-chart-mode');
    if (mode) mode.onchange = () => {
      chartMode = mode.value;
      byId('adm-distribution').innerHTML = distribution(state.orders);
    };
  }

  function metric(label, value, note, path) {
    return `<div class="adm-metric">
      <dt>${icon(path)}${label}</dt><dd>${value}</dd><dd>${note}</dd>
    </div>`;
  }

  function overview(state) {
    const { orders, products } = state;
    const revenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);
    const paid = orders.reduce((sum, o) => sum + (o.paymentStatus === 'Paid' ? o.totalAmount : 0), 0);
    const delivered = orders.filter((o) => o.orderStatus === 'Delivered').length;
    const online = orders.filter((o) => o.paymentMethod === 'ONLINE').length;
    const recent = [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 5);
    return `
      <dl class="adm-panel adm-metrics">
        ${metric('Gross revenue', formatRupees(revenue), `${formatRupees(paid)} collected`,
          'M3 5h18v14H3zM3 9h18M7 15h4')}
        ${metric('Total orders', orders.length, `${orders.length - delivered} active · ${delivered} delivered`,
          'M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3')}
        ${metric('Avg. order value', formatRupees(orders.length ? revenue / orders.length : 0), `${online} online · ${orders.length - online} COD`,
          'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 9h6m-6 5h4')}
        ${metric('Customers', state.adminCustomerCount ?? state.users.length, 'Registered accounts',
          'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2m11-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8m1 3a5 5 0 0 1 4 5v2')}
      </dl>
      <div class="adm-insights">
        <section class="adm-panel">
          <div class="adm-panel-head"><h2>Top sellers</h2>
            <button class="adm-link" data-admin-tab="products">View menu ${arrow}</button>
          </div>
          ${sellers(orders, products)}
        </section>
        <section class="adm-panel">
          <div class="adm-panel-head"><h2>Order breakdown</h2>
            <select id="adm-chart-mode" aria-label="Group orders by">
              <option value="status">Status</option>
              <option value="time" ${chartMode === 'time' ? 'selected' : ''}>Time of day</option>
            </select>
          </div>
          <div id="adm-distribution">${distribution(orders)}</div>
        </section>
      </div>
      <section class="adm-panel">
        <div class="adm-panel-head"><h2>Recent orders</h2>
          <button class="adm-link" data-admin-tab="orders" data-status="All">All orders ${arrow}</button>
        </div>
        ${table(['Order', 'Customer', 'Placed', 'Payment', 'Status', 'Total'], recent.map((o) => [
          `<button class="adm-link" data-admin-tab="orders" data-order="${escapeHtml(o.id)}">${escapeHtml(o.id)}</button>`,
          escapeHtml(o.customerName), `${date.format(new Date(o.createdAt))} · ${time.format(new Date(o.createdAt))}`,
          payment(o), `<span class="adm-tag stage-${statuses.indexOf(o.orderStatus)}">${escapeHtml(o.orderStatus)}</span>`,
          `<strong>${formatRupees(o.totalAmount)}</strong>`,
        ]), 'New orders will appear here.')}
      </section>`;
  }

  function sellers(orders, products) {
    const images = new Map(products.map((item) => [item.id, item.image]));
    const totals = new Map();
    for (const order of orders) {
      for (const item of order.items) {
        const record = totals.get(item.productId) || { name: item.name, image: images.get(item.productId), units: 0, sales: 0 };
        record.units += item.quantity;
        record.sales += item.lineTotal;
        totals.set(item.productId, record);
      }
    }
    const sorted = [...totals.values()].sort((a, b) => b.units - a.units || b.sales - a.sales);
    if (!sorted.length) return empty('Products will be ranked here after your first order.');
    return `<div class="adm-sellers">
      <div class="adm-seller adm-labels"><span>Menu item</span><span>Units sold</span><span>Sales</span></div>
      ${sorted.map((p) => `<div class="adm-seller">
        <div class="adm-item">${thumbnail(p)}${escapeHtml(p.name)}</div>
        <div class="adm-units"><meter min="0" max="${sorted[0].units}" value="${p.units}" aria-label="Units sold"></meter>${p.units}</div>
        <span>${formatRupees(p.sales)}</span>
      </div>`).join('')}
    </div>`;
  }

  function distribution(orders) {
    const byTime = chartMode === 'time';
    const labels = byTime ? ['6am – 11am', '11am – 3pm', '3pm – 6pm', '6pm – 6am'] : statuses;
    const counts = labels.map(() => 0);
    for (const order of orders) {
      const hour = new Date(order.createdAt).getHours();
      const period = hour < 6 || hour >= 18 ? 3 : hour < 11 ? 0 : hour < 15 ? 1 : 2;
      counts[byTime ? period : statuses.indexOf(order.orderStatus)]++;
    }
    let start = 0;
    const segments = counts.map((count, index) => {
      const end = start + count * 100 / (orders.length || 1);
      const segment = `var(--stage-${index}) ${start}% ${end}%`;
      start = end;
      return segment;
    });
    const ring = orders.length ? `conic-gradient(${segments.join(',')})` : 'var(--line)';
    return `<div class="adm-ring" style="background:${ring}">
        <div><strong>${orders.length}</strong>Orders</div>
      </div>
      <div class="adm-legend">${labels.map((label, index) => {
        const entry = `<i class="stage-${index}"></i>${label}<strong>${counts[index]}</strong>`;
        return byTime ? `<div>${entry}</div>` :
          `<button data-admin-tab="orders" data-status="${label}">${entry}</button>`;
      }).join('')}</div>`;
  }

  function thumbnail(item) {
    return item.image ? `<img alt="" src="${escapeHtml(item.image)}" loading="lazy" />` : '';
  }

  function payment(order) {
    const demo = order.paymentMethod === 'ONLINE' && order.paymentStatus === 'Pending';
    return `<span class="adm-payment ${order.paymentStatus === 'Paid' ? 'paid' : ''}">${escapeHtml(order.paymentStatus)}</span>
      <small>${demo ? 'Demo card · No charge' : order.paymentMethod === 'ONLINE' ? 'Online' : 'COD'}</small>`;
  }

  function empty(message) {
    return `<p class="adm-empty">${message}</p>`;
  }

  // Each cell carries its heading for the stacked, narrow-screen layout.
  function table(headers, rows, noResults) {
    if (!rows.length) return empty(noResults);
    return `<div class="adm-table-wrap"><table>
      <thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((cells) => `<tr>${cells.map((value, i) =>
        `<td data-label="${headers[i]}"><div>${value}</div></td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  function toolbar(type, filters, selected, query, placeholder) {
    return `<div class="adm-toolbar">
      <div class="adm-filters">${filters.map((filter) => `
        <button type="button" aria-pressed="${selected === filter}" data-adm-${type}-filter="${escapeHtml(filter)}">${escapeHtml(filter)}</button>
      `).join('')}</div>
      <div class="adm-search">
        ${icon('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6')}
        <input type="search" id="adm-${type}-search" value="${escapeHtml(query)}" placeholder="${placeholder}" aria-label="${placeholder}" />
      </div>
    </div>`;
  }

  function orders(state) {
    const { adminOrderFilter: filter, adminOrderSearch: search } = state;
    const q = search.trim().toLowerCase();
    const matches = state.orders.filter((o) =>
      (filter === 'All' || o.orderStatus === filter) &&
      [o.id, o.customerName, o.delivery?.phone].some((field) => field?.toLowerCase().includes(q))
    ).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return `<section class="adm-panel">
      ${toolbar('order', ['All', ...statuses], filter, search, 'Search order, name or phone')}
      ${table(['Order', 'Customer', 'Items', 'Payment', 'Total', 'Status'], matches.map((o) => [
        `<strong>${escapeHtml(o.id)}</strong><small>${date.format(new Date(o.createdAt))}</small>`,
        `<strong>${escapeHtml(o.customerName)}</strong><small>${escapeHtml(o.delivery?.city)} · ${escapeHtml(o.delivery?.phone)}</small>`,
        o.items.map((item) => `${item.quantity} × ${escapeHtml(item.name)}`).join('<br>'),
        payment(o), `<strong>${formatRupees(o.totalAmount)}</strong>`,
        `<select class="adm-status stage-${statuses.indexOf(o.orderStatus)}" data-admin-order-status="${escapeHtml(o.id)}" aria-label="Status of ${escapeHtml(o.id)}">
          ${statuses.map((s) => `<option ${o.orderStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>`,
      ]), 'No orders match this view.')}
    </section><p class="adm-note">Marking an order as delivered automatically credits loyalty points.</p>`;
  }

  function products(state) {
    const { adminProductFilter: filter, adminProductSearch: search } = state;
    const q = search.trim().toLowerCase();
    const matches = state.products.filter((p) => {
      if (filter === 'Low stock' && p.stock > 15) return false;
      if (filter === 'Coffees' && p.isFood) return false;
      if (filter === 'Bakery & Bites' && !p.isFood) return false;
      return [p.id, p.name, p.category].some((field) => field.toLowerCase().includes(q));
    });
    return `<section class="adm-panel">
      ${toolbar('prod', ['All', 'Coffees', 'Bakery & Bites', 'Low stock'], filter, search, 'Search menu items')}
      ${table(['Item', 'Category', 'Price', 'Stock', 'Availability', 'Actions'], matches.map((p) => [
        `<div class="adm-item">${thumbnail(p)}<div>${escapeHtml(p.name)}<small>${escapeHtml(p.id)}</small></div></div>`,
        escapeHtml(p.category), formatRupees(p.price), `${p.stock} ${p.isFood ? 'pcs' : 'cups'}`,
        p.stock <= 0 ? '<span class="adm-tag danger">Sold out</span>' : p.stock <= 15
          ? '<span class="adm-tag stage-0">Low stock</span>' : '<span class="adm-tag stage-4">In stock</span>',
        `<div class="adm-actions">
          <button class="adm-btn" data-admin-restock-prod="${escapeHtml(p.id)}">Restock +20</button>
          <button class="adm-btn adm-delete" data-admin-del-prod="${escapeHtml(p.id)}" title="Remove item" aria-label="Remove ${escapeHtml(p.name)}">
            ${icon('M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7')}
          </button>
        </div>`,
      ]), 'No menu items match this view.')}
    </section>`;
  }

  function materials(state) {
    return `<section class="adm-panel">
      ${table(['Material', 'In stock', 'Reorder at', 'Status', 'Restock'], state.materials.map((m) => [
        `<strong>${escapeHtml(m.name)}</strong>`, `${m.quantity} ${escapeHtml(m.unit)}`, `${m.reorderThreshold} ${escapeHtml(m.unit)}`,
        m.quantity <= m.reorderThreshold ? '<span class="adm-tag stage-0">Reorder</span>' : '<span class="adm-tag stage-4">In stock</span>',
        `<button class="adm-btn" data-admin-restock-mat="${escapeHtml(m.id)}">+10 ${escapeHtml(m.unit)}</button>`,
      ]), 'No materials yet.')}
    </section>`;
  }

  function inbox(state) {
    return `<section class="adm-panel">${state.messages.length ? state.messages.map((m) => `
      <article class="adm-message">
        <span class="adm-avatar">${escapeHtml(initials(m.name || 'Guest'))}</span>
        <div>
          <header><strong>${escapeHtml(m.name)}</strong><small>${date.format(new Date(m.createdAt))} · ${time.format(new Date(m.createdAt))}</small></header>
          <a href="mailto:${encodeURIComponent(m.email)}">${escapeHtml(m.email)}</a>
          <h2>${escapeHtml(m.subject)}</h2>
          <p>${escapeHtml(m.message)}</p>
        </div>
      </article>`).join('') : empty('No messages yet. New customer inquiries will appear here.')}</section>`;
  }

  return { render, resetLogin };
};
