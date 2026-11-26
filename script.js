/* =========================================================
   Açaíteria da Kiki · interações
   ========================================================= */
(() => {
  'use strict';

  /* ---------- Horários (fonte: mensagem automática do WhatsApp da loja) ----------
     ATENÇÃO: o cabeçalho do BigD mostra "13:00 às 19:00 • 11:00 às 22:00",
     diferente do WhatsApp. Confirmar com a loja e ajustar aqui se mudar.
     Feriados não são detectados automaticamente. */
  const SCHEDULE = {
    weekday: { store: ['10:00', '21:00'], delivery: ['13:00', '20:30'] }, // seg a sex
    weekend: { store: ['10:00', '22:00'], delivery: ['13:00', '21:30'] }  // sáb, dom e feriados
  };
  const TZ = 'America/Sao_Paulo';

  const header = document.querySelector('.header');
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('menu-principal');

  /* ---------- Menu hambúrguer ---------- */
  const setMenu = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    nav.classList.toggle('is-open', open);
  };

  toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
  });
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('is-open') && !nav.contains(e.target) && !toggle.contains(e.target)) setMenu(false);
  });
  window.matchMedia('(min-width: 900px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  /* ---------- Header ao rolar ---------- */
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 10);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Revelar ao rolar ---------- */
  const reveals = document.querySelectorAll('.reveal');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    reveals.forEach((el) => el.classList.add('is-visible'));
  } else {
    const io = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        obs.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    // Pequeno escalonamento entre cards do mesmo grupo
    reveals.forEach((el) => {
      const siblings = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
      const i = siblings.indexOf(el);
      if (i > 0) el.style.transitionDelay = `${Math.min(i, 5) * 70}ms`;
      io.observe(el);
    });
  }

  /* ---------- Status "aberto agora" (fuso de Betim/SP) ---------- */
  const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

  const nowInBetim = () => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    const hour = Number(get('hour')) % 24;
    return { day, minutes: hour * 60 + Number(get('minute')) };
  };

  const updateStatus = () => {
    const el = document.getElementById('status-loja');
    if (!el) return;
    const text = el.querySelector('.status__text');
    const { day, minutes } = nowInBetim();
    const isWeekend = day === 0 || day === 6;
    const s = isWeekend ? SCHEDULE.weekend : SCHEDULE.weekday;

    const storeOpen = minutes >= toMin(s.store[0]) && minutes < toMin(s.store[1]);
    const deliveryOpen = minutes >= toMin(s.delivery[0]) && minutes < toMin(s.delivery[1]);

    el.classList.remove('is-open', 'is-closed');
    if (storeOpen) {
      el.classList.add('is-open');
      text.textContent = deliveryOpen
        ? `Aberto agora · delivery até ${s.delivery[1]}`
        : minutes < toMin(s.delivery[0])
          ? `Aberto agora · delivery a partir das ${s.delivery[0]}`
          : `Aberto até ${s.store[1]} · delivery encerrado`;
    } else {
      el.classList.add('is-closed');
      text.textContent = minutes < toMin(s.store[0])
        ? `Fechado agora · abre às ${s.store[0]}`
        : 'Fechado agora · abre amanhã às 10:00';
    }

    // Destaca o bloco de horário do dia
    document.querySelectorAll('.hours__card').forEach((card) => {
      const days = card.dataset.days.includes('-')
        ? (() => { const [a, b] = card.dataset.days.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })()
        : card.dataset.days.split(',').map(Number);
      card.classList.toggle('is-today', days.includes(day));
    });
  };

  updateStatus();
  setInterval(updateStatus, 60 * 1000);

  /* ---------- Ano no rodapé ---------- */
  const ano = document.getElementById('ano');
  if (ano) ano.textContent = new Date().getFullYear();
})();

/* =========================================================
   CARRINHO → pedido pelo WhatsApp
   ATENÇÃO: confirmar o número (5531998264479) antes do deploy.
   ========================================================= */
(() => {
  'use strict';

  const WHATSAPP = '5531998264479';
  const STORAGE_KEY = 'kiki-carrinho-v1';
  const NEEDS_NOTE = ['barca-p', 'barca-m', 'barca-g', 'promo-vit400']; // itens com escolha (acréscimos / salgado)

  const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const parseMoney = (str) => {
    const n = Number(String(str).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  };

  /* ---------- Estado ---------- */
  let items = [];
  try { items = JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch (_) { items = []; }
  if (!Array.isArray(items)) items = [];

  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch (_) { /* sem storage: segue em memória */ } };
  const total = () => items.reduce((sum, it) => sum + it.price * it.qty, 0);
  const count = () => items.reduce((sum, it) => sum + it.qty, 0);

  const addItem = ({ id, name, price }) => {
    const found = items.find((it) => it.id === id);
    if (found) found.qty += 1; else items.push({ id, name, price, qty: 1 });
    commit();
  };
  const changeQty = (id, delta) => {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    it.qty += delta;
    if (it.qty <= 0) items = items.filter((x) => x.id !== id);
    commit();
  };
  const removeItem = (id) => { items = items.filter((x) => x.id !== id); commit(); };
  const clearCart = () => { items = []; commit(); };

  /* ---------- Elementos ---------- */
  const dialog = document.getElementById('carrinho');
  const form = document.getElementById('cart-form');
  const list = document.querySelector('[data-cart-list]');
  const empty = document.querySelector('[data-cart-empty]');
  const fields = document.querySelector('[data-cart-fields]');
  const foot = document.querySelector('[data-cart-foot]');
  const fab = document.querySelector('.cart-fab');
  const toastEl = document.querySelector('[data-toast]');
  const fallback = document.querySelector('[data-cart-fallback]');

  /* ---------- Render ---------- */
  const render = () => {
    const n = count();
    const t = total();

    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = n; });
    document.querySelectorAll('[data-cart-total]').forEach((el) => { el.textContent = brl(t); });
    document.querySelectorAll('[data-cart-grand]').forEach((el) => { el.textContent = brl(t); });
    document.querySelectorAll('.js-cart-open').forEach((el) => el.setAttribute('aria-label', `Abrir carrinho, ${n} ${n === 1 ? 'item' : 'itens'}, ${brl(t)}`));
    const fabInfo = fab.querySelector('.cart-fab__info');
    fabInfo.firstElementChild.nextSibling.textContent = n === 1 ? ' item · ' : ' itens · ';

    fab.hidden = n === 0;
    document.body.classList.toggle('has-cart', n > 0);
    empty.hidden = n > 0;
    fields.hidden = n === 0;
    foot.hidden = n === 0;

    list.innerHTML = '';
    items.forEach((it) => {
      const li = document.createElement('li');
      li.className = 'cart-item';

      const name = document.createElement('p');
      name.className = 'cart-item__name';
      name.textContent = it.name;
      const unit = document.createElement('span');
      unit.className = 'cart-item__unit';
      unit.textContent = `${brl(it.price)} cada`;
      name.append(unit);
      if (NEEDS_NOTE.includes(it.id)) {
        const hint = document.createElement('span');
        hint.className = 'cart-item__hint';
        hint.textContent = it.id === 'promo-vit400' ? 'Diga o salgado nas observações' : 'Diga os acréscimos nas observações';
        name.append(hint);
      }

      const sub = document.createElement('p');
      sub.className = 'cart-item__sub';
      sub.textContent = brl(it.price * it.qty);

      const ctrl = document.createElement('div');
      ctrl.className = 'cart-item__ctrl';
      const qty = document.createElement('div');
      qty.className = 'qty';
      const minus = Object.assign(document.createElement('button'), { type: 'button', textContent: '−' });
      minus.setAttribute('aria-label', `Diminuir ${it.name}`);
      minus.addEventListener('click', () => changeQty(it.id, -1));
      const out = document.createElement('output');
      out.textContent = it.qty;
      out.setAttribute('aria-label', `Quantidade: ${it.qty}`);
      const plus = Object.assign(document.createElement('button'), { type: 'button', textContent: '+' });
      plus.setAttribute('aria-label', `Aumentar ${it.name}`);
      plus.addEventListener('click', () => changeQty(it.id, 1));
      qty.append(minus, out, plus);

      const rm = Object.assign(document.createElement('button'), { type: 'button', className: 'cart-item__remove', textContent: 'Remover' });
      rm.setAttribute('aria-label', `Remover ${it.name}`);
      rm.addEventListener('click', () => removeItem(it.id));
      ctrl.append(qty, rm);

      li.append(name, sub, ctrl);
      list.append(li);
    });
  };

  const commit = () => { save(); render(); if (fallback) fallback.hidden = true; };

  /* ---------- Aviso rápido ---------- */
  let toastTimer;
  const toast = (msg) => {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 1800);
  };

  /* ---------- Adicionar pelos botões dos cards ---------- */
  document.querySelectorAll('.js-add').forEach((btn) => {
    btn.addEventListener('click', () => {
      addItem({ id: btn.dataset.id, name: btn.dataset.name, price: Number(btn.dataset.price) });
      toast(`✓ ${btn.dataset.name} no carrinho`);
      const original = btn.textContent;
      btn.classList.add('is-added');
      btn.textContent = 'Adicionado ✓';
      setTimeout(() => { btn.classList.remove('is-added'); btn.textContent = original; }, 1100);
      document.querySelectorAll('.cart-count').forEach((el) => {
        el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
      });
    });
  });

  /* ---------- Abrir / fechar ---------- */
  const open = () => {
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
  };
  const close = () => { dialog.close ? dialog.close() : dialog.removeAttribute('open'); };
  dialog.addEventListener('close', () => { document.body.style.overflow = ''; });
  document.querySelectorAll('.js-cart-open').forEach((b) => b.addEventListener('click', open));
  document.querySelector('.js-cart-close').addEventListener('click', close);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); }); // clique no fundo
  document.querySelector('.js-cart-clear').addEventListener('click', () => { clearCart(); toast('Carrinho esvaziado'); });

  /* ---------- Campos condicionais ---------- */
  const syncFields = () => {
    const entrega = form.elements.entrega.value;
    const pagamento = form.elements.pagamento.value;
    document.querySelectorAll('[data-only="delivery"]').forEach((el) => { el.hidden = entrega !== 'delivery'; });
    document.querySelectorAll('[data-only="dinheiro"]').forEach((el) => { el.hidden = pagamento !== 'Dinheiro'; });
  };
  form.addEventListener('change', syncFields);
  form.addEventListener('input', (e) => e.target.closest('.field')?.classList.remove('is-invalid'));

  // Lembra nome e endereço para o próximo pedido
  try {
    const saved = JSON.parse(localStorage.getItem('kiki-cliente')) || {};
    if (saved.nome) form.elements.nome.value = saved.nome;
    if (saved.endereco) form.elements.endereco.value = saved.endereco;
  } catch (_) { /* ignora */ }

  /* ---------- Enviar para o WhatsApp ---------- */
  const fail = (name) => {
    const field = form.elements[name].closest('.field');
    field.classList.add('is-invalid');
    form.elements[name].focus();
    return false;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!items.length) return;

    const f = form.elements;
    const entrega = f.entrega.value;
    const pagamento = f.pagamento.value;
    const nome = f.nome.value.trim();
    const endereco = f.endereco.value.trim();
    const obs = f.obs.value.trim();
    const t = total();

    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    if (!nome) return fail('nome');
    if (entrega === 'delivery' && !endereco) return fail('endereco');

    let trocoTxt = '';
    if (pagamento === 'Dinheiro' && f.troco.value.trim()) {
      const troco = parseMoney(f.troco.value);
      if (!Number.isFinite(troco) || troco <= t) return fail('troco');
      trocoTxt = ` (troco para ${brl(troco)})`;
    }

    const linhas = [
      '*Novo pedido pelo site* 🍇',
      '',
      ...items.map((it) => `• ${it.qty}x ${it.name} – ${brl(it.price * it.qty)}`),
      '',
      `*Subtotal: ${brl(t)}*`,
      entrega === 'delivery' ? 'Taxa de entrega: a confirmar' : null,
      '',
      `*Nome:* ${nome}`,
      entrega === 'delivery' ? `*Entrega:* Delivery\n*Endereço:* ${endereco}` : '*Entrega:* Vou retirar na loja',
      `*Pagamento:* ${pagamento}${trocoTxt}`,
      obs ? `*Observações:* ${obs}` : null
    ].filter((l) => l !== null);

    try { localStorage.setItem('kiki-cliente', JSON.stringify({ nome, endereco })); } catch (_) { /* ignora */ }

    const url = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(linhas.join('\n'))}`;
    // Mostra também um link direto, caso o navegador bloqueie a nova aba
    fallback.href = url;
    fallback.hidden = false;
    let win = null;
    try { win = window.open(url, '_blank', 'noopener'); } catch (_) { win = null; }
    toast(win === null ? 'Toque em “Abrir WhatsApp” para enviar' : 'Abrindo o WhatsApp…');
  });

  syncFields();
  render();
})();
