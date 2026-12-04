(function () {
  'use strict';

  const core = window.LedgerCore;
  const store = window.LedgerStore;
  const sync = window.LedgerSync;

  const EMOJI_PRESETS = [
    '🍜', '🥐', '🍱', '🍲', '🧋', '🚇', '🚕', '🏠', '🔑', '💡',
    '🛍️', '👕', '🎮', '📺', '🎬', '📦', '💰', '🏦', '🎁', '📈',
    '💼', '🪙', '💊', '📚', '✈️', '🐾', '📱', '🏷️', '📁', '🧾'
  ];

  const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const state = {
    todayStr: core.getTodayStr(),
    data: null,
    syncConfig: sync ? sync.loadSyncConfig() : { token: '', gistId: '', filename: 'kapi-lite-ledger.json', autoSync: false, lastSyncAt: '', lastSyncStatus: '' },
    syncState: 'idle',
    syncTimer: null,
    lastAutoCheckAt: 0,
    localMutationSeq: 0,
    deferredInstallPrompt: null,
    activeTab: 'budgets',
    selectedYear: Number(core.getTodayStr().slice(0, 4)),
    selectedMonth: core.getTodayStr().slice(0, 7),
    selectedCalendarDate: null,
    showEmptyBudgetMonths: false,
    txFilter: {
      month: core.getTodayStr().slice(0, 7),
      type: 'all',
      parentCategoryId: 'all',
      childCategoryId: 'all',
      keyword: ''
    },
    catManageType: 'expense'
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(n) {
    const val = core.round2(n);
    return val.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtSignedMoney(n) {
    const val = core.round2(n);
    if (val > 0) return `+¥${fmtMoney(val)}`;
    if (val < 0) return `-¥${fmtMoney(Math.abs(val))}`;
    return `¥0.00`;
  }

  function fmtCompactCalMoney(n) {
    const abs = Math.abs(core.round2(n));
    if (abs >= 10000) return `${(abs / 10000).toFixed(1).replace(/\.0$/, '')}w`;
    if (abs >= 1000) return `${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return String(Math.round(abs));
  }

  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type || 'info'}`;
    el.innerHTML = `<span>${esc(message)}</span><button type="button" class="icon-btn" aria-label="关闭">✕</button>`;
    const closeBtn = el.querySelector('button');
    closeBtn.addEventListener('click', () => el.remove());
    container.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 5000);
  }

  function fmtSyncTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function updateSyncStatusUi() {
    const labelEl = document.getElementById('syncStatusLabel');
    const dotEl = document.getElementById('syncDot');
    const quickSyncBtn = document.getElementById('btnQuickSync');
    const cfg = state.syncConfig || {};
    const hasToken = Boolean(cfg.token);

    if (quickSyncBtn) {
      quickSyncBtn.hidden = !hasToken;
      quickSyncBtn.disabled = state.syncState === 'syncing';
    }

    if (dotEl) {
      dotEl.className = 'sync-dot';
      if (state.syncState === 'syncing') dotEl.classList.add('syncing');
      else if (state.syncState === 'error') dotEl.classList.add('error');
      else if (hasToken) dotEl.classList.add('connected');
    }

    if (labelEl) {
      if (state.syncState === 'syncing') {
        labelEl.textContent = '正在云同步...';
      } else if (state.syncState === 'error') {
        labelEl.textContent = '云同步异常（数据已安全存本地）';
      } else if (hasToken) {
        const hhmm = fmtSyncTime(cfg.lastSyncAt);
        const shortId = cfg.gistId ? `#${cfg.gistId.slice(0, 6)}` : '未绑定';
        labelEl.textContent = hhmm ? `已连接云同步 (${shortId}) · 最近 ${hhmm}` : `已连接云同步 (${shortId})`;
      } else {
        labelEl.textContent = '仅本地存储';
      }
    }
  }

  async function runSmartSyncSilent(trigger) {
    if (!sync || !state.syncConfig || !state.syncConfig.token || state.syncState === 'syncing') {
      return;
    }
    if (!state.syncConfig.gistId && trigger !== 'manual') {
      return;
    }

    state.lastAutoCheckAt = Date.now();
    state.syncState = 'syncing';
    const seqBefore = state.localMutationSeq;
    updateSyncStatusUi();

    try {
      const res = await sync.smartSync(state.syncConfig, state.data, core);
      if (!res.ok) {
        state.syncState = 'error';
        state.syncConfig = sync.saveSyncConfig({
          ...state.syncConfig,
          lastSyncStatus: res.error || 'error'
        });
        updateSyncStatusUi();
        if (trigger === 'manual') {
          showToast(res.error || '云同步失败', 'error');
        }
        return;
      }

      state.syncConfig = sync.saveSyncConfig({
        ...state.syncConfig,
        gistId: res.gistId || state.syncConfig.gistId,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'ok'
      });
      state.syncState = 'idle';

      if (res.action === 'pulled') {
        if (state.localMutationSeq !== seqBefore) {
          updateSyncStatusUi();
          return;
        }
        state.data = res.data;
        const runRes = core.runDueRecurringTasks(state.data, state.todayStr);
        if (runRes.count > 0) {
          state.localMutationSeq += 1;
        }
        store.saveData(state.data, { preserveUpdatedAt: runRes.count === 0 });
        state.selectedMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
        state.selectedYear = Number(state.selectedMonth.slice(0, 4));
        state.selectedCalendarDate = state.todayStr;
        render();
        showToast('已自动同步云端最新数据', 'success');
      } else {
        updateSyncStatusUi();
        if (trigger === 'manual') {
          if (res.action === 'pushed' || res.action === 'created') {
            showToast('已将本地最新更改同步到云端', 'success');
          } else {
            showToast('本地与云端数据已一致', 'info');
          }
        }
      }
    } catch (err) {
      state.syncState = 'error';
      state.syncConfig = sync.saveSyncConfig({
        ...state.syncConfig,
        lastSyncStatus: (err && err.message) || 'error'
      });
      updateSyncStatusUi();
      if (trigger === 'manual') {
        showToast('云同步失败，请检查网络连接', 'error');
      }
    }
  }

  function scheduleAutoSync() {
    if (!sync || !state.syncConfig || !state.syncConfig.autoSync || !state.syncConfig.token) {
      return;
    }
    if (state.syncTimer) {
      clearTimeout(state.syncTimer);
    }
    state.syncTimer = setTimeout(async () => {
      state.syncTimer = null;
      state.syncState = 'syncing';
      updateSyncStatusUi();
      const res = await sync.pushToGist(state.syncConfig, state.data, core);
      if (res.ok) {
        state.syncConfig = sync.saveSyncConfig({
          ...state.syncConfig,
          gistId: res.gistId || state.syncConfig.gistId,
          lastSyncAt: new Date().toISOString(),
          lastSyncStatus: 'ok'
        });
        state.syncState = 'idle';
      } else {
        state.syncConfig = sync.saveSyncConfig({
          ...state.syncConfig,
          lastSyncStatus: res.error || 'error'
        });
        state.syncState = 'error';
      }
      updateSyncStatusUi();
    }, 600);
  }

  function persistAndRender() {
    state.localMutationSeq += 1;
    store.saveData(state.data);
    render();
    scheduleAutoSync();
  }

  // ==================== Cascaded Category Helper ====================

  function buildCascadedCategoryOptions(type, selectedCategoryId) {
    const tree = core.getCategoryTree(state.data.categories, type);
    let selectedParentId = '';
    let selectedChildId = '';

    if (selectedCategoryId) {
      const cat = core.getCategoryById(state.data.categories, selectedCategoryId);
      if (cat && cat.type === type) {
        if (cat.parentId) {
          selectedParentId = cat.parentId;
          selectedChildId = cat.id;
        } else {
          selectedParentId = cat.id;
          selectedChildId = '';
        }
      }
    }

    if (!selectedParentId && tree.length > 0) {
      selectedParentId = tree[0].id;
      if (tree[0].children.length > 0) {
        selectedChildId = tree[0].children[0].id;
      }
    }

    return { tree, selectedParentId, selectedChildId };
  }

  function renderCategoryPickerHtml(prefix, type, selectedCategoryId) {
    const { tree, selectedParentId, selectedChildId } = buildCascadedCategoryOptions(type, selectedCategoryId);
    if (tree.length === 0) {
      return `<div class="form-error">当前类型暂无可用分类，请先在「分类管理」中添加一级分类</div>`;
    }
    const parentOpts = tree
      .map((p) => `<option value="${esc(p.id)}" ${p.id === selectedParentId ? 'selected' : ''}>${esc(p.icon)} ${esc(p.name)}</option>`)
      .join('');
    const parentObj = tree.find((p) => p.id === selectedParentId) || tree[0];
    const childOpts = [
      `<option value="">直接使用一级分类（${esc(parentObj.name)}）</option>`,
      ...parentObj.children.map(
        (c) => `<option value="${esc(c.id)}" ${c.id === selectedChildId ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`
      )
    ].join('');

    return `
      <div class="form-row-2">
        <div class="form-row">
          <label class="form-label" for="${prefix}ParentCat">一级分类</label>
          <select class="select" id="${prefix}ParentCat">${parentOpts}</select>
        </div>
        <div class="form-row">
          <label class="form-label" for="${prefix}ChildCat">二级分类</label>
          <select class="select" id="${prefix}ChildCat">${childOpts}</select>
        </div>
      </div>
    `;
  }

  function wireCategoryPickerEvents(container, prefix, type) {
    const parentSel = container.querySelector(`#${prefix}ParentCat`);
    const childSel = container.querySelector(`#${prefix}ChildCat`);
    if (!parentSel || !childSel) return;

    parentSel.addEventListener('change', () => {
      const tree = core.getCategoryTree(state.data.categories, type);
      const p = tree.find((item) => item.id === parentSel.value);
      const children = p ? p.children : [];
      const opts = [
        `<option value="">直接使用一级分类（${esc(p ? p.name : '')}）</option>`,
        ...children.map((c) => `<option value="${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</option>`)
      ];
      childSel.innerHTML = opts.join('');
      if (children.length > 0) {
        childSel.value = children[0].id;
      }
    });
  }

  function readPickedCategoryId(container, prefix) {
    const parentSel = container.querySelector(`#${prefix}ParentCat`);
    const childSel = container.querySelector(`#${prefix}ChildCat`);
    if (!parentSel) return '';
    return childSel && childSel.value ? childSel.value : parentSel.value;
  }

  // ==================== Modal Helpers ====================

  function openModal(title, bodyHtml, onReady) {
    const backdrop = document.getElementById('modalBackdrop');
    const titleEl = document.getElementById('modalTitle');
    const bodyEl = document.getElementById('modalBody');
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    backdrop.classList.remove('hidden');
    if (typeof onReady === 'function') {
      onReady(bodyEl);
    }
  }

  function closeModal() {
    const backdrop = document.getElementById('modalBackdrop');
    backdrop.classList.add('hidden');
    document.getElementById('modalBody').innerHTML = '';
  }

  // ==================== Render: Budgets Tab ====================

  function fmtShortRange(startDate, endDate) {
    return `${startDate.slice(5, 7)}/${startDate.slice(8, 10)}~${endDate.slice(5, 7)}/${endDate.slice(8, 10)}`;
  }

  function renderBudgetCalendarSection(cur) {
    const cal = core.buildBudgetCalendar(state.data, state.selectedMonth, state.todayStr);
    const inPeriod = cal.days.some((d) => d.date === state.selectedCalendarDate);
    if (!inPeriod) {
      const todayCell = cal.days.find((d) => d.isToday);
      state.selectedCalendarDate = todayCell ? todayCell.date : cal.startDate;
    }

    const weekdaysHtml = ['一', '二', '三', '四', '五', '六', '日']
      .map((w) => `<div class="cal-weekday">周${w}</div>`)
      .join('');

    const cells = [];
    for (let i = 0; i < cal.leadingEmptyCount; i++) {
      cells.push('<div class="cal-cell cal-empty" aria-hidden="true"></div>');
    }

    for (const d of cal.days) {
      const cls = [
        'cal-cell',
        `cal-${d.status}`,
        d.isToday ? 'cal-today' : '',
        d.date === state.selectedCalendarDate ? 'cal-selected' : ''
      ].filter(Boolean).join(' ');

      const dayLabel = d.isFirstOfMonth ? `${d.monthNum}/1` : `${d.dayOfMonth}`;
      const desktopQuota = cal.hasTotalBudget
        ? `${d.isFuture ? '预' : '额'} ¥${Math.round(d.quota)}`
        : '未设预算';
      const mobileQuota = cal.hasTotalBudget
        ? `¥${fmtCompactCalMoney(d.quota)}`
        : '—';

      let desktopSpent = '';
      let mobileSpent = '';
      let spentCls = '';
      if (d.spent > 0) {
        desktopSpent = `花 ¥${fmtMoney(d.spent)}`;
        mobileSpent = `-${fmtCompactCalMoney(d.spent)}`;
        spentCls = cal.hasTotalBudget && d.remaining < 0 ? 'over' : 'ok';
      } else if (d.isFuture) {
        desktopSpent = '';
        mobileSpent = '';
        spentCls = 'muted';
      } else {
        desktopSpent = '花 ¥0';
        mobileSpent = '·';
        spentCls = 'muted';
      }

      const spentHtml = (desktopSpent || mobileSpent)
        ? `<span class="cal-line cal-spent ${spentCls}"><span class="cal-val-desktop">${esc(desktopSpent)}</span><span class="cal-val-mobile">${esc(mobileSpent)}</span></span>`
        : '';

      cells.push(`
        <button type="button" class="${cls}" data-action="select-cal-day" data-date="${esc(d.date)}">
          <div class="cal-cell-top">
            <span class="cal-day-num">${esc(dayLabel)}</span>
            ${d.isToday ? '<span class="cal-today-tag">今</span>' : ''}
          </div>
          <div class="cal-metrics">
            <span class="cal-line cal-quota"><span class="cal-val-desktop">${esc(desktopQuota)}</span><span class="cal-val-mobile">${esc(mobileQuota)}</span></span>
            ${spentHtml}
          </div>
        </button>
      `);
    }

    for (let i = 0; i < cal.trailingEmptyCount; i++) {
      cells.push('<div class="cal-cell cal-empty" aria-hidden="true"></div>');
    }

    const selectedDay = cal.days.find((d) => d.date === state.selectedCalendarDate) || cal.days[0];
    let detailHtml = '';
    if (selectedDay) {
      const wdName = WEEKDAY_NAMES[selectedDay.weekday] || '';
      const statusText = !cal.hasTotalBudget
        ? '<span class="badge">未设总预算</span>'
        : selectedDay.isFuture
          ? '<span class="badge badge-primary">未来预计</span>'
          : selectedDay.remaining < 0
            ? '<span class="badge badge-danger">当日超支</span>'
            : '<span class="badge badge-success">预算内</span>';
      const remLabel = selectedDay.remaining < 0 ? '当日超支' : '当日剩余';
      const remCls = selectedDay.remaining < 0 ? 'text-danger' : 'text-success';

      const txListHtml = selectedDay.transactions.length > 0
        ? `<div class="cal-detail-txs">${selectedDay.transactions
            .map((tx) => {
              const cat = core.getCategoryById(state.data.categories, tx.categoryId);
              const catLabel = core.getCategoryPathLabel(state.data.categories, tx.categoryId, tx.categoryNameSnapshot);
              return `
                <div class="cal-detail-tx-row">
                  <span>${esc(cat ? cat.icon : '🧾')} <strong>${esc(catLabel)}</strong>${tx.note ? ' · ' + esc(tx.note) : ''}</span>
                  <span class="text-danger" style="font-weight:700;">-¥${fmtMoney(tx.amount)}</span>
                </div>
              `;
            })
            .join('')}</div>`
        : '<div class="subtitle">当日暂无计入预算的支出记录。</div>';

      detailHtml = `
        <div class="cal-day-detail">
          <div class="cal-detail-head">
            <div class="cal-detail-title">
              <strong>${esc(selectedDay.date)}（${wdName}）</strong>
              ${selectedDay.isToday ? '<span class="badge badge-primary">今天</span>' : ''}
              ${statusText}
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-action="quick-add-cal-day" data-date="${esc(selectedDay.date)}">+ 记这一天</button>
          </div>
          <div class="cal-detail-stats">
            <div class="cal-stat-box">
              <div class="cal-stat-label">${selectedDay.isFuture ? '预计动态额度' : '当日动态额度'}</div>
              <div class="cal-stat-val text-primary">¥${fmtMoney(selectedDay.quota)}</div>
            </div>
            <div class="cal-stat-box">
              <div class="cal-stat-label">当日支出</div>
              <div class="cal-stat-val">¥${fmtMoney(selectedDay.spent)}</div>
            </div>
            <div class="cal-stat-box">
              <div class="cal-stat-label">${remLabel}</div>
              <div class="cal-stat-val ${remCls}">${selectedDay.remaining < 0 ? '-' : ''}¥${fmtMoney(Math.abs(selectedDay.remaining))}</div>
            </div>
          </div>
          ${txListHtml}
        </div>
      `;
    }

    const futureNote = cal.dailyMode === 'current' && cal.projectedFutureDaily > 0
      ? ` · 按当前结余推算，明日及后续每日预计可用 ¥${fmtMoney(cal.projectedFutureDaily)}`
      : '';

    return `
      <section class="card calendar-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">日历动态预算（${esc(cal.startDate)} ~ ${esc(cal.endDate)}）</h2>
            <p class="subtitle">按每日实时剩余预算动态计算各天可用额度，点击日期查看当日明细或补记${esc(futureNote)}</p>
          </div>
          <div class="calendar-legend">
            <span class="legend-item"><span class="legend-swatch legend-ok"></span>达标</span>
            <span class="legend-item"><span class="legend-swatch legend-over"></span>超支</span>
            <span class="legend-item"><span class="legend-swatch legend-future"></span>未来预计</span>
            <span class="legend-item"><span class="legend-swatch legend-today"></span>今日</span>
          </div>
        </div>
        <div class="budget-calendar-weekdays">${weekdaysHtml}</div>
        <div class="budget-calendar-grid">${cells.join('')}</div>
        ${detailHtml}
      </section>
    `;
  }

  function renderBudgetsTab() {
    const allowedYears = core.getAllowedYears(state.todayStr);
    if (!allowedYears.includes(state.selectedYear)) {
      state.selectedYear = allowedYears[allowedYears.length - 1];
    }
    if (Number(state.selectedMonth.slice(0, 4)) !== state.selectedYear) {
      state.selectedMonth = `${state.selectedYear}-${state.selectedMonth.slice(5, 7)}`;
    }

    const globalStartDay = Math.min(28, Math.max(1, parseInt(state.data.settings && state.data.settings.budgetStartDay, 10) || 1));
    const startDayOpts = Array.from({ length: 28 }, (_, i) => i + 1)
      .map((d) => `<option value="${d}" ${d === globalStartDay ? 'selected' : ''}>每月 ${d} 日${d === 1 ? '（自然月）' : ''}</option>`)
      .join('');

    const yearSummary = core.getYearBudgetSummary(state.data, state.selectedYear, state.todayStr);
    const cur = core.calculateMonthBudget(state.data, state.selectedMonth, state.todayStr);
    const curMonthLabel = `${state.selectedMonth.slice(0, 4)}年${Number(state.selectedMonth.slice(5, 7))}月`;
    const currentPeriodMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
    const minMonthStr = `${allowedYears[0]}-01`;
    const maxMonthStr = `${allowedYears[allowedYears.length - 1]}-12`;

    const yearOptions = allowedYears
      .map((y) => `<option value="${y}" ${y === state.selectedYear ? 'selected' : ''}>${y}年</option>`)
      .join('');

    const monthOptions = yearSummary.months
      .map((m) => {
        const mNum = Number(m.month.slice(5, 7));
        const mark = m.hasTotalBudget ? ' •' : '';
        return `<option value="${m.month}" ${m.month === state.selectedMonth ? 'selected' : ''}>${mNum}月${mark}</option>`;
      })
      .join('');

    const totalPct = Math.min(100, Math.max(0, cur.usagePercent));
    const totalFillClass = cur.isOverBudget ? 'danger' : cur.usagePercent >= 80 ? 'warn' : 'ok';
    const rangeTagHtml = cur.rangeSource === 'month'
      ? '<span class="badge badge-primary">自定义起止</span>'
      : cur.rangeSource === 'global'
        ? `<span class="badge">每月${globalStartDay}日起算</span>`
        : '';

    let dailyHtml = '';
    if (cur.dailyMode === 'current') {
      const todayRemClass = cur.todayRemaining < 0 ? 'text-danger' : 'text-success';
      dailyHtml = `
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">本周期剩余天数（含今日）</div>
            <div class="kpi-value">${cur.remainingDays} 天</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">今日动态可用额度</div>
            <div class="kpi-value text-primary">¥${fmtMoney(cur.todayQuota)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">今日已花</div>
            <div class="kpi-value">¥${fmtMoney(cur.spentToday)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${cur.todayRemaining < 0 ? '今日超支' : '今日剩余可用'}</div>
            <div class="kpi-value ${todayRemClass}">${cur.todayRemaining < 0 ? '-' : ''}¥${fmtMoney(Math.abs(cur.todayRemaining))}</div>
          </div>
        </div>
        <p class="subtitle">周期：${esc(cur.startDate)} ~ ${esc(cur.endDate)}（共 ${cur.totalDays} 天） · 公式：(实际可用预算 ¥${fmtMoney(cur.rawEffectiveBudget)} - 周期内截至昨日已用 ¥${fmtMoney(cur.spentBeforeToday)}) ÷ ${cur.remainingDays} 天</p>
      `;
    } else if (cur.dailyMode === 'past') {
      dailyHtml = `
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">本周期总天数</div>
            <div class="kpi-value">${cur.totalDays} 天</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">日均实际消费</div>
            <div class="kpi-value text-primary">¥${fmtMoney(cur.dailyAvgSpent)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">周期状态</div>
            <div class="kpi-value ${cur.isOverBudget ? 'text-danger' : 'text-success'}">${cur.hasTotalBudget ? (cur.isOverBudget ? '已超支' : '未超支') : '未设预算'}</div>
          </div>
        </div>
        <p class="subtitle">周期：${esc(cur.startDate)} ~ ${esc(cur.endDate)} · 历史周期仅展示日均消费情况；当前周期才实时计算动态日预算。</p>
      `;
    } else {
      dailyHtml = `
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">本周期总天数</div>
            <div class="kpi-value">${cur.totalDays} 天</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">计划日均额度</div>
            <div class="kpi-value text-primary">¥${fmtMoney(cur.plannedDailyQuota)}</div>
          </div>
        </div>
        <p class="subtitle">周期：${esc(cur.startDate)} ~ ${esc(cur.endDate)} · 未来周期按（实际可用预算 ÷ ${cur.totalDays} 天）预估日均额度。</p>
      `;
    }

    const visibleMonths = state.showEmptyBudgetMonths
      ? yearSummary.months
      : yearSummary.months.filter((m) => m.hasTotalBudget || m.spent > 0 || m.month === state.selectedMonth);

    const yearRowsHtml = visibleMonths
      .map((m) => {
        const mNum = Number(m.month.slice(5, 7));
        const activeCls = m.month === state.selectedMonth ? 'row-active' : '';
        return `
          <tr class="${activeCls}">
            <td><button type="button" class="btn btn-sm btn-ghost" data-action="select-month" data-month="${m.month}">${mNum}月</button></td>
            <td>${esc(fmtShortRange(m.startDate, m.endDate))}${m.rangeSource === 'month' ? ' *' : ''}</td>
            <td>¥${fmtMoney(m.baseTotal)}</td>
            <td class="${m.carryoverAmount > 0 ? 'text-success' : m.carryoverAmount < 0 ? 'text-danger' : 'text-muted'}">${m.carryoverEnabled ? fmtSignedMoney(m.carryoverAmount) : '未开启'}</td>
            <td>¥${fmtMoney(m.rawEffectiveBudget)}</td>
            <td>¥${fmtMoney(m.spent)}</td>
            <td class="${m.isOverBudget ? 'text-danger' : 'text-success'}">${m.hasTotalBudget ? (m.isOverBudget ? `-¥${fmtMoney(Math.abs(m.remaining))}` : `¥${fmtMoney(m.remaining)}`) : '-'}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <section class="card budget-toolbar-card">
        <div class="budget-toolbar">
          <div class="budget-toolbar-left">
            <button type="button" class="btn btn-sm btn-outline" data-action="step-month" data-delta="-1" ${state.selectedMonth <= minMonthStr ? 'disabled' : ''} aria-label="上一周期">◀</button>
            <select class="select" id="budgetYearSelect" aria-label="选择年份">${yearOptions}</select>
            <select class="select" id="budgetMonthSelect" aria-label="选择周期月份">${monthOptions}</select>
            <button type="button" class="btn btn-sm btn-outline" data-action="step-month" data-delta="1" ${state.selectedMonth >= maxMonthStr ? 'disabled' : ''} aria-label="下一周期">▶</button>
            ${state.selectedMonth !== currentPeriodMonth ? '<button type="button" class="btn btn-sm btn-primary" data-action="goto-current-period">回到本期</button>' : ''}
          </div>
          <div class="budget-toolbar-right">
            <label class="period-control" for="globalStartDaySelect">
              <span>默认月起算日</span>
              <select class="select" id="globalStartDaySelect">${startDayOpts}</select>
            </label>
          </div>
        </div>
      </section>

      <div class="grid-2 budget-summary-row">
        <section class="card budget-daily-card">
          <div class="card-header">
            <h2 class="card-title">${curMonthLabel} · 动态日预算</h2>
            <span class="badge badge-primary">${cur.dailyMode === 'current' ? '实时动态' : cur.dailyMode === 'past' ? '历史周期' : '未来周期'}</span>
          </div>
          ${dailyHtml}
        </section>

        <section class="card budget-month-card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${curMonthLabel} · 月总预算与结转</h2>
              <p class="subtitle">周期：${esc(cur.startDate)} ~ ${esc(cur.endDate)}（${cur.totalDays} 天） ${rangeTagHtml}</p>
            </div>
            <div class="header-actions">
              <label class="switch-label" title="自动将上月剩余加到本月或将上月超支从本月扣除">
                <input type="checkbox" id="toggleCarryover" ${cur.carryoverEnabled ? 'checked' : ''} />
                <span>上月剩余/超支自动结转</span>
              </label>
              <button type="button" class="btn btn-sm btn-primary" data-action="edit-month-budget">设置预算/起止日期</button>
            </div>
          </div>

          <div class="kpi-grid">
            <div class="kpi-box">
              <div class="kpi-label">基础月总预算</div>
              <div class="kpi-value">¥${fmtMoney(cur.baseTotal)}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">上月结转</div>
              <div class="kpi-value ${cur.carryoverAmount > 0 ? 'text-success' : cur.carryoverAmount < 0 ? 'text-danger' : 'text-muted'}">${cur.carryoverEnabled ? fmtSignedMoney(cur.carryoverAmount) : '未开启'}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">实际可用总预算</div>
              <div class="kpi-value text-primary">¥${fmtMoney(cur.rawEffectiveBudget)}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">本周期已用</div>
              <div class="kpi-value">¥${fmtMoney(cur.spent)}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">${cur.isOverBudget ? '本周期超支' : '本周期剩余'}</div>
              <div class="kpi-value ${cur.isOverBudget ? 'text-danger' : 'text-success'}">${cur.isOverBudget ? '-' : ''}¥${fmtMoney(Math.abs(cur.remaining))}</div>
            </div>
          </div>

          <div class="progress-track">
            <div class="progress-fill ${totalFillClass}" style="width:${totalPct}%"></div>
          </div>
          <div class="progress-meta">
            <span>预算使用率：${cur.usagePercent}%</span>
            <span>${cur.carryoverEnabled ? '已开启自动结转（上期剩余顺延 / 超支扣减）' : '未开启上期结转'}</span>
          </div>
        </section>
      </div>

      ${renderBudgetCalendarSection(cur)}

      <section class="card budget-year-table-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${state.selectedYear}年${state.showEmptyBudgetMonths ? ' 12 个月预算一览' : '已配置周期一览'}</h2>
            <p class="subtitle">已配置 ${yearSummary.configuredMonths} 期 · 年度基础预算 ¥${fmtMoney(yearSummary.totalBase)} · 年度总支出 ¥${fmtMoney(yearSummary.totalSpent)}</p>
          </div>
          <label class="switch-label">
            <input type="checkbox" id="toggleEmptyMonths" ${state.showEmptyBudgetMonths ? 'checked' : ''} />
            <span>显示全部 12 个月</span>
          </label>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>月份</th>
                <th>起止日期</th>
                <th>基础月预算</th>
                <th>上期结转</th>
                <th>实际可用预算</th>
                <th>本周期已用</th>
                <th>周期剩余/超支</th>
              </tr>
            </thead>
            <tbody>${yearRowsHtml}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  // ==================== Render: Transactions Tab ====================

  function renderTransactionsTab() {
    const f = state.txFilter;
    const monthsSet = new Set([state.todayStr.slice(0, 7), state.selectedMonth]);
    for (const tx of state.data.transactions) {
      monthsSet.add(tx.date.slice(0, 7));
    }
    const monthOptions = Array.from(monthsSet).sort((a, b) => (a < b ? 1 : -1));

    const parentTree = f.type === 'all'
      ? [
          ...core.getCategoryTree(state.data.categories, 'expense'),
          ...core.getCategoryTree(state.data.categories, 'income')
        ]
      : core.getCategoryTree(state.data.categories, f.type);

    const selectedParentObj = parentTree.find((p) => p.id === f.parentCategoryId);
    const childList = selectedParentObj ? selectedParentObj.children : [];

    const filtered = state.data.transactions
      .filter((tx) => {
        if (f.month !== 'all' && tx.date.slice(0, 7) !== f.month) return false;
        if (f.type !== 'all' && tx.type !== f.type) return false;
        if (f.parentCategoryId !== 'all') {
          const rootId = core.getRootCategoryId(state.data.categories, tx.categoryId);
          if (rootId !== f.parentCategoryId) return false;
        }
        if (f.childCategoryId !== 'all' && tx.categoryId !== f.childCategoryId) return false;
        if (f.keyword.trim()) {
          const kw = f.keyword.trim().toLowerCase();
          const label = core.getCategoryPathLabel(state.data.categories, tx.categoryId, tx.categoryNameSnapshot).toLowerCase();
          const note = (tx.note || '').toLowerCase();
          if (!label.includes(kw) && !note.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date === b.date ? (b.createdAt || '').localeCompare(a.createdAt || '') : b.date.localeCompare(a.date)));

    let totalExpense = 0;
    let totalIncome = 0;
    for (const tx of filtered) {
      if (tx.type === 'expense') totalExpense = core.round2(totalExpense + tx.amount);
      else totalIncome = core.round2(totalIncome + tx.amount);
    }
    const net = core.round2(totalIncome - totalExpense);

    const rowsHtml = filtered.length > 0
      ? filtered
          .map((tx) => {
            const cat = core.getCategoryById(state.data.categories, tx.categoryId);
            const icon = cat ? cat.icon : '🧾';
            const label = core.getCategoryPathLabel(state.data.categories, tx.categoryId, tx.categoryNameSnapshot);
            const amtSign = tx.type === 'expense' ? '-' : '+';
            const amtCls = tx.type === 'expense' ? 'text-danger' : 'text-success';
            return `
              <div class="tx-item">
                <div class="tx-left">
                  <div class="tx-icon">${esc(icon)}</div>
                  <div>
                    <div class="tx-title">
                      <span>${esc(label)}</span>
                      ${tx.isAutoGenerated ? '<span class="badge badge-primary">定时自动</span>' : ''}
                      ${tx.type === 'expense' && tx.includeInBudget === false ? '<span class="badge badge-warning">不计预算</span>' : ''}
                      ${!cat ? '<span class="badge">历史分类</span>' : ''}
                    </div>
                    <div class="tx-meta">${esc(tx.date)}${tx.note ? ' · ' + esc(tx.note) : ''}</div>
                  </div>
                </div>
                <div class="tx-right">
                  <div class="tx-amount ${amtCls}">${amtSign}¥${fmtMoney(tx.amount)}</div>
                  <button type="button" class="btn btn-sm btn-outline" data-action="edit-tx" data-id="${esc(tx.id)}">编辑</button>
                  <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete-tx" data-id="${esc(tx.id)}">删除</button>
                </div>
              </div>
            `;
          })
          .join('')
      : '<div class="empty-state">当前筛选条件下暂无账单记录，点击右上角「+ 记一笔」添加。</div>';

    return `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">账单筛选与统计</h2>
          <button type="button" class="btn btn-sm btn-primary" id="btnTxAdd">+ 记一笔</button>
        </div>

        <div class="filter-bar" style="margin-bottom:14px;">
          <select class="select" id="filterMonth">
            <option value="all" ${f.month === 'all' ? 'selected' : ''}>全部月份</option>
            ${monthOptions.map((m) => `<option value="${m}" ${m === f.month ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
          <select class="select" id="filterType">
            <option value="all" ${f.type === 'all' ? 'selected' : ''}>全部类型</option>
            <option value="expense" ${f.type === 'expense' ? 'selected' : ''}>仅支出</option>
            <option value="income" ${f.type === 'income' ? 'selected' : ''}>仅收入</option>
          </select>
          <select class="select" id="filterParentCat">
            <option value="all">全部一级分类</option>
            ${parentTree.map((p) => `<option value="${esc(p.id)}" ${p.id === f.parentCategoryId ? 'selected' : ''}>${esc(p.icon)} ${esc(p.name)}</option>`).join('')}
          </select>
          <select class="select" id="filterChildCat" ${childList.length === 0 ? 'disabled' : ''}>
            <option value="all">全部二级分类</option>
            ${childList.map((c) => `<option value="${esc(c.id)}" ${c.id === f.childCategoryId ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}
          </select>
          <input type="search" class="input" id="filterKeyword" placeholder="搜索备注或分类..." value="${esc(f.keyword)}" />
        </div>

        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">筛选笔数</div>
            <div class="kpi-value">${filtered.length} 笔</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">支出合计</div>
            <div class="kpi-value text-danger">¥${fmtMoney(totalExpense)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">收入合计</div>
            <div class="kpi-value text-success">¥${fmtMoney(totalIncome)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">收支结余</div>
            <div class="kpi-value ${net >= 0 ? 'text-primary' : 'text-danger'}">${fmtSignedMoney(net)}</div>
          </div>
        </div>

        <div class="tx-list">${rowsHtml}</div>
      </section>
    `;
  }

  // ==================== Render: Recurring Tab ====================

  function describeFrequency(task) {
    const iv = task.interval || 1;
    const prefix = iv === 1 ? '每' : `每 ${iv} `;
    if (task.frequency === 'daily') return iv === 1 ? '每天' : `每 ${iv} 天`;
    if (task.frequency === 'weekly') return `${prefix}周（${WEEKDAY_NAMES[task.dayOfWeek || 1]}）`;
    if (task.frequency === 'monthly') return `${prefix}月 ${task.dayOfMonth} 日`;
    if (task.frequency === 'yearly') return `${prefix}年 ${task.monthOfYear} 月 ${task.dayOfMonth} 日`;
    return task.frequency;
  }

  function renderRecurringTab() {
    const tasks = state.data.recurringTasks || [];
    const cardsHtml = tasks.length > 0
      ? tasks
          .map((task) => {
            const cat = core.getCategoryById(state.data.categories, task.categoryId);
            const catLabel = core.getCategoryPathLabel(state.data.categories, task.categoryId, task.categoryNameSnapshot);
            const isPaused = task.status === 'paused';
            const statusBadge = task.categoryMissing
              ? '<span class="badge badge-danger">分类已删（已暂停）</span>'
              : isPaused
                ? '<span class="badge badge-warning">已暂停</span>'
                : '<span class="badge badge-success">运行中</span>';
            const typeBadge = task.type === 'income'
              ? '<span class="badge badge-success">收入</span>'
              : '<span class="badge badge-danger">支出</span>';

            return `
              <div class="rec-card ${isPaused ? 'paused' : ''}">
                <div class="rec-head">
                  <div>
                    <div class="tx-title">
                      <span>${esc(cat ? cat.icon : '⏰')} ${esc(task.title)}</span>
                      ${typeBadge}
                      ${statusBadge}
                    </div>
                    <div class="tx-meta">${esc(catLabel)} · ${esc(describeFrequency(task))}</div>
                  </div>
                  <div class="tx-amount ${task.type === 'income' ? 'text-success' : 'text-danger'}">
                    ${task.type === 'income' ? '+' : '-'}¥${fmtMoney(task.amount)}
                  </div>
                </div>
                <div class="rec-info">
                  <div>开始日期：${esc(task.startDate)}${task.endDate ? ` · 结束日期：${esc(task.endDate)}` : ' · 长期有效'}</div>
                  <div>已执行：<strong>${task.executedCount || 0}</strong> 次 · 最近记账：${esc(task.lastGeneratedDate || '尚未执行')}</div>
                  <div>下次执行：<strong>${isPaused ? '暂停中' : esc(task.nextRunDate || '已结束')}</strong></div>
                  ${task.note ? `<div>备注：${esc(task.note)}</div>` : ''}
                </div>
                <div class="rec-actions">
                  ${isPaused
                    ? `<button type="button" class="btn btn-sm btn-primary" data-action="resume-rec" data-id="${esc(task.id)}">重启</button>`
                    : `<button type="button" class="btn btn-sm btn-outline" data-action="pause-rec" data-id="${esc(task.id)}">暂停</button>`}
                  <button type="button" class="btn btn-sm btn-outline" data-action="trigger-rec" data-id="${esc(task.id)}">立即记一笔</button>
                  <button type="button" class="btn btn-sm btn-outline" data-action="edit-rec" data-id="${esc(task.id)}">编辑</button>
                  <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete-rec" data-id="${esc(task.id)}">删除</button>
                </div>
              </div>
            `;
          })
          .join('')
      : '<div class="empty-state">暂无定时记账任务，可点击下方模板或「+ 新建定时任务」创建工资、房租、会员续费等周期账单。</div>';

    return `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">定时 / 周期记账</h2>
            <p class="subtitle">打开页面时自动检查并补记到期账单；暂停期间不会补记，删除任务不会删除已生成的历史账单。</p>
          </div>
          <div class="header-actions">
            <button type="button" class="btn btn-sm btn-outline" data-action="preset-rec" data-preset="salary">模板：发工资</button>
            <button type="button" class="btn btn-sm btn-outline" data-action="preset-rec" data-preset="rent">模板：交房租</button>
            <button type="button" class="btn btn-sm btn-outline" data-action="preset-rec" data-preset="vip">模板：会员续费</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="add-rec">+ 新建定时任务</button>
          </div>
        </div>
        <div class="recurring-grid">${cardsHtml}</div>
      </section>
    `;
  }

  // ==================== Render: Categories Tab ====================

  function renderCategoriesTab() {
    const type = state.catManageType;
    const tree = core.getCategoryTree(state.data.categories, type);

    const treeHtml = tree.length > 0
      ? tree
          .map((parent) => {
            const childrenHtml = parent.children.length > 0
              ? parent.children
                  .map(
                    (c) => `
                      <div class="cat-child-chip">
                        <span>${esc(c.icon)} ${esc(c.name)}</span>
                        <button type="button" title="编辑二级分类" data-action="edit-cat" data-id="${esc(c.id)}">✏️</button>
                        <button type="button" title="删除二级分类" data-action="delete-cat" data-id="${esc(c.id)}">🗑️</button>
                      </div>
                    `
                  )
                  .join('')
              : '<span class="subtitle">暂无二级分类</span>';

            return `
              <div class="cat-parent-card">
                <div class="cat-parent-head">
                  <div class="cat-name-wrap">
                    <span style="font-size:20px;">${esc(parent.icon)}</span>
                    <span>${esc(parent.name)}</span>
                    <span class="badge">${parent.children.length} 个二级分类</span>
                  </div>
                  <div class="header-actions">
                    <button type="button" class="btn btn-sm btn-outline" data-action="add-child-cat" data-parent-id="${esc(parent.id)}">+ 二级分类</button>
                    <button type="button" class="btn btn-sm btn-outline" data-action="edit-cat" data-id="${esc(parent.id)}">编辑</button>
                    <button type="button" class="btn btn-sm btn-danger-outline" data-action="delete-cat" data-id="${esc(parent.id)}">删除</button>
                  </div>
                </div>
                <div class="cat-children-wrap">${childrenHtml}</div>
              </div>
            `;
          })
          .join('')
      : '<div class="empty-state">当前类型暂无分类，点击右上角「+ 新建一级分类」添加。</div>';

    return `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">一级 / 二级分类管理</h2>
            <p class="subtitle">严格支持两级分类；删除分类时保留历史账单名称快照，并自动暂停关联的定时任务。</p>
          </div>
          <div class="header-actions">
            <div class="year-pills">
              <button type="button" class="pill-btn ${type === 'expense' ? 'active' : ''}" data-action="switch-cat-type" data-type="expense">支出分类</button>
              <button type="button" class="pill-btn ${type === 'income' ? 'active' : ''}" data-action="switch-cat-type" data-type="income">收入分类</button>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-action="add-parent-cat">+ 新建一级分类</button>
          </div>
        </div>
        <div class="cat-tree">${treeHtml}</div>
      </section>
    `;
  }

  // ==================== Modals ====================

  function openTransactionModal(existingTx, prefillDate, prefillObj) {
    const isEdit = Boolean(existingTx);
    const pf = (!isEdit && prefillObj && typeof prefillObj === 'object') ? prefillObj : null;
    let currentType = isEdit ? existingTx.type : (pf && pf.type ? pf.type : 'expense');
    let currentCatId = isEdit ? existingTx.categoryId : (pf && pf.categoryId ? pf.categoryId : '');
    const defaultDate = isEdit ? existingTx.date : ((pf && pf.date) || prefillDate || state.todayStr);
    const defaultAmount = isEdit ? existingTx.amount : (pf && pf.amount != null ? pf.amount : '');
    const defaultNote = isEdit ? existingTx.note : (pf && pf.note ? pf.note : '');
    const defaultInclude = isEdit ? existingTx.includeInBudget !== false : true;
    const fromOcr = Boolean(pf && pf.fromOcr);

    const ocrQuickPasteHtml = !isEdit
      ? `
        <div class="ocr-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="form-label" style="margin:0;">⚡ 粘贴付款文字 / 一句话快速识别</span>
            <button type="button" class="btn btn-sm btn-outline" id="txQuickParseBtn">识别填充</button>
          </div>
          <textarea class="input ocr-textarea" id="txQuickInput" placeholder="例如：午饭35、昨天打车28.5，或直接粘贴微信/支付宝账单截图文字"></textarea>
        </div>
      `
      : '';

    const ocrTruncatedHint = (
      fromOcr &&
      pf.rawText &&
      (pf.rawText.includes('\uFFFD') || (!pf.amount && String(pf.rawText || '').trim().length < 15))
    )
      ? '<p class="subtitle" style="margin:8px 0 0;color:var(--warning);">提示：若仅传入了顶部标题（文字被快捷指令截断），请在「⚡ 截屏记账」教程中将第 3 步改为「Base64 编码」并使用 <code>?b64=</code>。</p>'
      : '';

    const ocrRawHtml = (fromOcr && pf.rawText)
      ? `
        <details class="sync-guide">
          <summary>查看识别到的原始截图文字</summary>
          ${ocrTruncatedHint}
          <pre class="ocr-raw-pre">${esc(pf.rawText)}</pre>
        </details>
      `
      : '';

    const saveRuleHtml = (fromOcr && defaultNote)
      ? `
        <div class="form-row">
          <label class="switch-label">
            <input type="checkbox" id="txSaveRuleChk" />
            <span>记住分类规则：以后包含「${esc(defaultNote)}」自动归入所选分类</span>
          </label>
        </div>
      `
      : '';

    const buildBody = () => `
      <form id="txForm" class="form-grid">
        ${ocrQuickPasteHtml}
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="txType">收支类型</label>
            <select class="select" id="txType">
              <option value="expense" ${currentType === 'expense' ? 'selected' : ''}>支出</option>
              <option value="income" ${currentType === 'income' ? 'selected' : ''}>收入</option>
            </select>
          </div>
          <div class="form-row">
            <label class="form-label" for="txAmount">金额（元）</label>
            <input type="number" step="0.01" min="0.01" class="input" id="txAmount" value="${esc(defaultAmount)}" required placeholder="例如 38.50" />
          </div>
        </div>
        <div class="form-row">
          <label class="form-label" for="txDate">日期</label>
          <input type="date" class="input" id="txDate" value="${esc(defaultDate)}" required />
        </div>
        <div id="txCatPickerWrap">${renderCategoryPickerHtml('tx', currentType, currentCatId)}</div>
        <div class="form-row" id="txBudgetRow" style="${currentType === 'income' ? 'display:none;' : ''}">
          <label class="switch-label">
            <input type="checkbox" id="txIncludeBudget" ${defaultInclude ? 'checked' : ''} />
            <span>计入本月预算与动态日预算</span>
          </label>
        </div>
        <div class="form-row">
          <label class="form-label" for="txNote">备注</label>
          <input type="text" class="input" id="txNote" value="${esc(defaultNote)}" placeholder="可选备注说明" />
        </div>
        ${saveRuleHtml}
        ${ocrRawHtml}
        <div id="txFormError" class="form-error" style="display:none;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="txCancelBtn">取消</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '保存修改' : '确认记账'}</button>
        </div>
      </form>
    `;

    const modalTitle = isEdit ? '编辑账单' : (fromOcr ? '⚡ 截屏识别确认' : '记一笔');
    openModal(modalTitle, buildBody(), (body) => {
      wireCategoryPickerEvents(body, 'tx', currentType);
      const typeSel = body.querySelector('#txType');
      const budgetRow = body.querySelector('#txBudgetRow');
      const pickerWrap = body.querySelector('#txCatPickerWrap');
      const errBox = body.querySelector('#txFormError');

      typeSel.addEventListener('change', () => {
        currentType = typeSel.value;
        budgetRow.style.display = currentType === 'expense' ? '' : 'none';
        pickerWrap.innerHTML = renderCategoryPickerHtml('tx', currentType, '');
        wireCategoryPickerEvents(body, 'tx', currentType);
      });

      const parseBtn = body.querySelector('#txQuickParseBtn');
      if (parseBtn) {
        parseBtn.addEventListener('click', () => {
          const raw = (body.querySelector('#txQuickInput').value || '').trim();
          if (!raw) {
            showToast('请先输入或粘贴消费文字', 'info');
            return;
          }
          const parsed = core.parseQuickOrOcrText(
            raw,
            state.data.categories,
            state.data.settings && state.data.settings.categoryRules,
            state.todayStr
          );
          currentType = parsed.type;
          typeSel.value = currentType;
          budgetRow.style.display = currentType === 'expense' ? '' : 'none';
          if (parsed.amount != null) {
            body.querySelector('#txAmount').value = parsed.amount;
          }
          if (parsed.date) {
            body.querySelector('#txDate').value = parsed.date;
          }
          if (parsed.note) {
            body.querySelector('#txNote').value = parsed.note;
          }
          pickerWrap.innerHTML = renderCategoryPickerHtml('tx', currentType, parsed.categoryId);
          wireCategoryPickerEvents(body, 'tx', currentType);
          showToast('已识别并填充表单，请核对后保存', 'success');
        });
      }

      body.querySelector('#txCancelBtn').addEventListener('click', closeModal);
      body.querySelector('#txForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          type: typeSel.value,
          amount: body.querySelector('#txAmount').value,
          date: body.querySelector('#txDate').value,
          categoryId: readPickedCategoryId(body, 'tx'),
          includeInBudget: body.querySelector('#txIncludeBudget').checked,
          note: body.querySelector('#txNote').value
        };
        const res = isEdit
          ? core.updateTransaction(state.data, existingTx.id, payload)
          : core.addTransaction(state.data, payload);

        if (!res.ok) {
          errBox.textContent = res.error;
          errBox.style.display = 'block';
          return;
        }

        const saveRuleChk = body.querySelector('#txSaveRuleChk');
        if (saveRuleChk && saveRuleChk.checked) {
          const kw = String(payload.note || defaultNote).trim();
          if (kw) {
            core.addCategoryRule(state.data, { keyword: kw, categoryId: payload.categoryId });
          }
        }

        closeModal();
        showToast(isEdit ? '账单已更新' : '记账成功', 'success');

        if (fromOcr && sync && state.syncConfig && state.syncConfig.token) {
          if (state.syncTimer) {
            clearTimeout(state.syncTimer);
            state.syncTimer = null;
          }
          state.localMutationSeq += 1;
          store.saveData(state.data);
          render();
          state.syncState = 'syncing';
          updateSyncStatusUi();
          sync.pushToGist(state.syncConfig, state.data, core).then((pushRes) => {
            if (pushRes && pushRes.ok) {
              state.syncConfig = sync.saveSyncConfig({
                ...state.syncConfig,
                gistId: pushRes.gistId || state.syncConfig.gistId,
                lastSyncAt: new Date().toISOString(),
                lastSyncStatus: 'ok'
              });
              state.syncState = 'idle';
            } else {
              state.syncState = 'error';
            }
            updateSyncStatusUi();
          });
        } else {
          persistAndRender();
        }
      });
    });
  }

  function openMonthBudgetModal() {
    const cur = core.calculateMonthBudget(state.data, state.selectedMonth, state.todayStr);
    const hasMonthOverride = cur.rangeSource === 'month';
    const bodyHtml = `
      <form id="monthBudgetForm" class="form-grid">
        <div class="form-row">
          <label class="form-label" for="mbTotal">月总预算金额（元）</label>
          <input type="number" step="0.01" min="0" class="input" id="mbTotal" value="${esc(cur.baseTotal)}" required />
        </div>
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="mbStartDate">本周期开始日期</label>
            <input type="date" class="input" id="mbStartDate" value="${esc(cur.startDate)}" required />
          </div>
          <div class="form-row">
            <label class="form-label" for="mbEndDate">本周期结束日期</label>
            <input type="date" class="input" id="mbEndDate" value="${esc(cur.endDate)}" required />
          </div>
        </div>
        <div class="form-row">
          <label class="switch-label">
            <input type="checkbox" id="mbResetRange" />
            <span>恢复默认起算日周期（当前仅修改本月起止日期，最长 62 天${hasMonthOverride ? '；本月已单独自定义' : ''}）</span>
          </label>
        </div>
        <div class="form-row">
          <label class="switch-label">
            <input type="checkbox" id="mbCarryover" ${cur.carryoverEnabled ? 'checked' : ''} />
            <span>开启上月剩余/超支自动结转（当前结转：${fmtSignedMoney(cur.carryoverAmount)}）</span>
          </label>
        </div>
        <p class="subtitle" style="margin:0;">说明：调整起止日期后，本月总预算、结转与日历动态预算都会自动按该时间范围重算。</p>
        <div id="mbErr" class="form-error" style="display:none;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="mbCancel">取消</button>
          <button type="submit" class="btn btn-primary">保存预算</button>
        </div>
      </form>
    `;

    openModal(`设置 ${state.selectedMonth} 预算与起止日期`, bodyHtml, (body) => {
      const startInput = body.querySelector('#mbStartDate');
      const endInput = body.querySelector('#mbEndDate');
      const resetChk = body.querySelector('#mbResetRange');

      resetChk.addEventListener('change', () => {
        startInput.disabled = resetChk.checked;
        endInput.disabled = resetChk.checked;
      });

      body.querySelector('#mbCancel').addEventListener('click', closeModal);
      body.querySelector('#monthBudgetForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          totalAmount: body.querySelector('#mbTotal').value,
          carryoverEnabled: body.querySelector('#mbCarryover').checked
        };
        if (resetChk.checked) {
          payload.resetRange = true;
        } else if (startInput.value !== cur.startDate || endInput.value !== cur.endDate || hasMonthOverride) {
          payload.startDate = startInput.value;
          payload.endDate = endInput.value;
        }

        const res = core.setMonthBudget(state.data, state.selectedMonth, payload, state.todayStr);
        if (!res.ok) {
          const err = body.querySelector('#mbErr');
          err.textContent = res.error;
          err.style.display = 'block';
          return;
        }
        closeModal();
        showToast(`已更新 ${state.selectedMonth} 预算设置`, 'success');
        persistAndRender();
      });
    });
  }

  function openRecurringModal(existingTask, preset) {
    const isEdit = Boolean(existingTask);
    const todayParts = core.parseDateParts(state.todayStr);

    let init = {
      title: '',
      type: 'expense',
      amount: '',
      categoryId: '',
      frequency: 'monthly',
      interval: 1,
      dayOfMonth: todayParts.day,
      dayOfWeek: core.getIsoWeekday(state.todayStr),
      monthOfYear: todayParts.month,
      startDate: state.todayStr,
      endDate: '',
      note: ''
    };

    if (isEdit) {
      init = { ...existingTask };
    } else if (preset === 'salary') {
      init = { ...init, title: '每月发工资', type: 'income', amount: 12000, categoryId: 'cat_salary_base', frequency: 'monthly', dayOfMonth: 10, note: '固定月薪' };
    } else if (preset === 'rent') {
      init = { ...init, title: '每月交房租', type: 'expense', amount: 2200, categoryId: 'cat_home_rent', frequency: 'monthly', dayOfMonth: 1, note: '固定房租' };
    } else if (preset === 'vip') {
      init = { ...init, title: '视频会员续费', type: 'expense', amount: 25, categoryId: 'cat_fun_sub', frequency: 'monthly', dayOfMonth: 25, note: '自动续费会员' };
    }

    const bodyHtml = `
      <form id="recForm" class="form-grid">
        <div class="form-row">
          <label class="form-label" for="recTitle">任务名称</label>
          <input type="text" class="input" id="recTitle" value="${esc(init.title)}" required placeholder="例如：房租、工资、视频会员" />
        </div>
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="recType">收支类型</label>
            <select class="select" id="recType">
              <option value="expense" ${init.type === 'expense' ? 'selected' : ''}>支出</option>
              <option value="income" ${init.type === 'income' ? 'selected' : ''}>收入</option>
            </select>
          </div>
          <div class="form-row">
            <label class="form-label" for="recAmount">金额（元）</label>
            <input type="number" step="0.01" min="0.01" class="input" id="recAmount" value="${esc(init.amount)}" required />
          </div>
        </div>
        <div id="recCatPickerWrap">${renderCategoryPickerHtml('rec', init.type, init.categoryId)}</div>
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="recFreq">重复周期</label>
            <select class="select" id="recFreq">
              <option value="monthly" ${init.frequency === 'monthly' ? 'selected' : ''}>按月</option>
              <option value="weekly" ${init.frequency === 'weekly' ? 'selected' : ''}>按周</option>
              <option value="daily" ${init.frequency === 'daily' ? 'selected' : ''}>按天</option>
              <option value="yearly" ${init.frequency === 'yearly' ? 'selected' : ''}>按年</option>
            </select>
          </div>
          <div class="form-row">
            <label class="form-label" for="recInterval">间隔（每隔 N 天/周/月/年）</label>
            <input type="number" min="1" step="1" class="input" id="recInterval" value="${esc(init.interval)}" required />
          </div>
        </div>
        <div class="form-row-2" id="recScheduleDetailWrap">
          <div class="form-row" id="recMonthWrap">
            <label class="form-label" for="recMonthOfYear">月份（1-12）</label>
            <input type="number" min="1" max="12" class="input" id="recMonthOfYear" value="${esc(init.monthOfYear)}" />
          </div>
          <div class="form-row" id="recDomWrap">
            <label class="form-label" for="recDayOfMonth">每月几号（1-31）</label>
            <input type="number" min="1" max="31" class="input" id="recDayOfMonth" value="${esc(init.dayOfMonth)}" />
          </div>
          <div class="form-row" id="recDowWrap">
            <label class="form-label" for="recDayOfWeek">星期几</label>
            <select class="select" id="recDayOfWeek">
              ${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}" ${Number(init.dayOfWeek) === d ? 'selected' : ''}>${WEEKDAY_NAMES[d]}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="recStart">开始日期</label>
            <input type="date" class="input" id="recStart" value="${esc(init.startDate)}" required />
          </div>
          <div class="form-row">
            <label class="form-label" for="recEnd">结束日期（可选）</label>
            <input type="date" class="input" id="recEnd" value="${esc(init.endDate || '')}" />
          </div>
        </div>
        <div class="form-row">
          <label class="form-label" for="recNote">备注</label>
          <input type="text" class="input" id="recNote" value="${esc(init.note)}" placeholder="自动生成账单时的默认备注" />
        </div>
        <div id="recErr" class="form-error" style="display:none;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="recCancel">取消</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '保存任务' : '创建并启用'}</button>
        </div>
      </form>
    `;

    openModal(isEdit ? '编辑定时记账任务' : '新建定时记账任务', bodyHtml, (body) => {
      wireCategoryPickerEvents(body, 'rec', init.type);
      const typeSel = body.querySelector('#recType');
      const freqSel = body.querySelector('#recFreq');
      const monthWrap = body.querySelector('#recMonthWrap');
      const domWrap = body.querySelector('#recDomWrap');
      const dowWrap = body.querySelector('#recDowWrap');
      const pickerWrap = body.querySelector('#recCatPickerWrap');
      const errBox = body.querySelector('#recErr');

      const syncFreqVisibility = () => {
        const f = freqSel.value;
        monthWrap.style.display = f === 'yearly' ? '' : 'none';
        domWrap.style.display = (f === 'monthly' || f === 'yearly') ? '' : 'none';
        dowWrap.style.display = f === 'weekly' ? '' : 'none';
      };
      syncFreqVisibility();

      freqSel.addEventListener('change', syncFreqVisibility);
      typeSel.addEventListener('change', () => {
        pickerWrap.innerHTML = renderCategoryPickerHtml('rec', typeSel.value, '');
        wireCategoryPickerEvents(body, 'rec', typeSel.value);
      });

      body.querySelector('#recCancel').addEventListener('click', closeModal);
      body.querySelector('#recForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          title: body.querySelector('#recTitle').value,
          type: typeSel.value,
          amount: body.querySelector('#recAmount').value,
          categoryId: readPickedCategoryId(body, 'rec'),
          frequency: freqSel.value,
          interval: body.querySelector('#recInterval').value,
          monthOfYear: body.querySelector('#recMonthOfYear').value,
          dayOfMonth: body.querySelector('#recDayOfMonth').value,
          dayOfWeek: body.querySelector('#recDayOfWeek').value,
          startDate: body.querySelector('#recStart').value,
          endDate: body.querySelector('#recEnd').value,
          note: body.querySelector('#recNote').value
        };

        const res = isEdit
          ? core.updateRecurringTask(state.data, existingTask.id, payload, state.todayStr)
          : core.addRecurringTask(state.data, payload, state.todayStr);

        if (!res.ok) {
          errBox.textContent = res.error;
          errBox.style.display = 'block';
          return;
        }
        closeModal();
        const genMsg = res.generated && res.generated.length > 0
          ? `，并自动补记 ${res.generated.length} 笔到期账单`
          : '';
        showToast((isEdit ? '定时任务已更新' : '定时任务已创建') + genMsg, 'success');
        persistAndRender();
      });
    });
  }

  function openCategoryModal(opts) {
    const isEdit = Boolean(opts.category);
    const cat = opts.category || null;
    const type = isEdit ? cat.type : opts.type;
    const parentId = isEdit ? cat.parentId : (opts.parentId || null);
    const parentObj = parentId ? core.getCategoryById(state.data.categories, parentId) : null;
    let selectedIcon = isEdit ? cat.icon : (parentId ? '🏷️' : '📁');

    const title = isEdit
      ? `编辑${parentId ? '二级' : '一级'}分类`
      : parentId
        ? `在「${parentObj ? parentObj.name : ''}」下新建二级分类`
        : `新建一级${type === 'expense' ? '支出' : '收入'}分类`;

    const bodyHtml = `
      <form id="catForm" class="form-grid">
        <div class="form-row">
          <label class="form-label" for="catName">分类名称</label>
          <input type="text" class="input" id="catName" value="${esc(isEdit ? cat.name : '')}" required placeholder="例如：咖啡奶茶、健身" />
        </div>
        <div class="form-row">
          <label class="form-label" for="catIconInput">图标（可直接输入 Emoji 或下方点选）</label>
          <input type="text" class="input" id="catIconInput" value="${esc(selectedIcon)}" maxlength="6" />
          <div class="emoji-picker" id="emojiPicker">
            ${EMOJI_PRESETS.map((em) => `<button type="button" class="emoji-option ${em === selectedIcon ? 'active' : ''}" data-emoji="${em}">${em}</button>`).join('')}
          </div>
        </div>
        <div id="catErr" class="form-error" style="display:none;"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="catCancel">取消</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '保存修改' : '确认创建'}</button>
        </div>
      </form>
    `;

    openModal(title, bodyHtml, (body) => {
      const iconInput = body.querySelector('#catIconInput');
      const picker = body.querySelector('#emojiPicker');
      picker.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-emoji]');
        if (!btn) return;
        selectedIcon = btn.dataset.emoji;
        iconInput.value = selectedIcon;
        picker.querySelectorAll('.emoji-option').forEach((el) => el.classList.toggle('active', el === btn));
      });

      body.querySelector('#catCancel').addEventListener('click', closeModal);
      body.querySelector('#catForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#catName').value;
        const icon = iconInput.value;
        const res = isEdit
          ? core.updateCategory(state.data, cat.id, { name, icon })
          : core.addCategory(state.data, { name, type, parentId, icon });

        if (!res.ok) {
          const err = body.querySelector('#catErr');
          err.textContent = res.error;
          err.style.display = 'block';
          return;
        }
        closeModal();
        showToast(isEdit ? '分类已更新' : '分类创建成功', 'success');
        persistAndRender();
      });
    });
  }

  function openCloudSyncModal() {
    if (!sync) {
      showToast('云同步模块未加载', 'error');
      return;
    }
    const cfg = state.syncConfig || sync.loadSyncConfig();
    const lastTime = cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toLocaleString('zh-CN') : '尚未同步';

    const bodyHtml = `
      <form id="syncForm" class="form-grid">
        <div class="form-row">
          <label class="form-label" for="syncToken">GitHub Personal Access Token（仅需 gist 权限）</label>
          <input type="password" class="input" id="syncToken" value="${esc(cfg.token)}" placeholder="ghp_xxx 或 github_pat_xxx" autocomplete="off" />
        </div>
        <div class="form-row-2">
          <div class="form-row">
            <label class="form-label" for="syncGistId">私有 Gist ID（首次上传可留空自动创建）</label>
            <input type="text" class="input" id="syncGistId" value="${esc(cfg.gistId)}" placeholder="留空将自动新建私有 Gist" />
          </div>
          <div class="form-row">
            <label class="form-label" for="syncFilename">云端文件名</label>
            <input type="text" class="input" id="syncFilename" value="${esc(cfg.filename || sync.DEFAULT_FILENAME)}" />
          </div>
        </div>
        <div class="form-row">
          <label class="switch-label">
            <input type="checkbox" id="syncAuto" ${cfg.autoSync ? 'checked' : ''} />
            <span>每次记账/修改预算后自动后台推送（约 0.6 秒）</span>
          </label>
        </div>
        <div class="subtitle">提示：每次打开或切回页面会自动拉取云端最新数据；请确保手机端和电脑端使用<strong>同一个 Gist ID</strong>（可通过下方「复制配置 / 粘贴配置」保持一致）。</div>
        <div class="subtitle">最近同步：${esc(lastTime)}${cfg.lastSyncStatus && cfg.lastSyncStatus !== 'ok' ? ` · 上次错误：${esc(cfg.lastSyncStatus)}` : ''}</div>

        <div class="header-actions">
          <button type="button" class="btn btn-primary" id="btnSmartSync">智能同步（按时间双向）</button>
          <button type="button" class="btn btn-outline" id="btnPushGist">上传覆盖云端</button>
          <button type="button" class="btn btn-outline" id="btnPullGist">从云端拉取</button>
          <button type="button" class="btn btn-outline" id="btnFindGists">🔍 查找我的云端账本</button>
        </div>

        <div id="gistListWrap"></div>

        <div class="header-actions" style="border-top:1px dashed var(--border); padding-top:10px;">
          <button type="button" class="btn btn-sm btn-outline" id="btnCopySyncCfg">复制配置到其他设备</button>
          <button type="button" class="btn btn-sm btn-outline" id="btnPasteSyncCfg">粘贴配置</button>
          <button type="button" class="btn btn-sm btn-outline" id="btnSaveSyncCfg">仅保存配置</button>
          <button type="button" class="btn btn-sm btn-danger-outline" id="btnClearSyncCfg">清除配置</button>
        </div>

        <details class="sync-guide">
          <summary>如何 1 分钟获取免费的 GitHub 私有 Gist Token？</summary>
          <ol>
            <li>登录 GitHub，进入 <strong>Settings → Developer settings → Personal access tokens → Tokens (classic)</strong>。</li>
            <li>点击 <strong>Generate new token (classic)</strong>，仅勾选 <strong>gist</strong> 一项权限即可。</li>
            <li>复制生成的 Token 粘贴到上方并点击「智能同步」；首次上传会自动创建一条<strong>私有 Gist（仅你自己可见）</strong>并回填 Gist ID。</li>
            <li>在手机端打开同一页面后，用「复制配置到其他设备 / 粘贴配置」即可直接同步同一份账本。</li>
          </ol>
        </details>

        <div id="syncErr" class="form-error" style="display:none;"></div>
      </form>
    `;

    openModal('☁️ GitHub 私有 Gist 云同步', bodyHtml, (body) => {
      const tokenInput = body.querySelector('#syncToken');
      const gistIdInput = body.querySelector('#syncGistId');
      const filenameInput = body.querySelector('#syncFilename');
      const autoChk = body.querySelector('#syncAuto');
      const errBox = body.querySelector('#syncErr');

      const readDraft = () => ({
        ...state.syncConfig,
        token: tokenInput.value.trim(),
        gistId: gistIdInput.value.trim(),
        filename: filenameInput.value.trim() || sync.DEFAULT_FILENAME,
        autoSync: autoChk.checked
      });

      const showErr = (msg) => {
        errBox.textContent = msg;
        errBox.style.display = 'block';
      };

      const setButtonsDisabled = (disabled) => {
        body.querySelectorAll('button').forEach((b) => {
          b.disabled = disabled;
        });
      };

      body.querySelector('#btnSaveSyncCfg').addEventListener('click', () => {
        state.syncConfig = sync.saveSyncConfig(readDraft());
        updateSyncStatusUi();
        showToast('同步配置已保存在本地浏览器（不会写入账单备份文件）', 'success');
        closeModal();
      });

      body.querySelector('#btnClearSyncCfg').addEventListener('click', () => {
        if (window.confirm('确定清除本地保存的 GitHub 同步配置吗？本地账单数据不会受影响。')) {
          state.syncConfig = sync.clearSyncConfig();
          state.syncState = 'idle';
          updateSyncStatusUi();
          showToast('已清除云同步配置', 'info');
          closeModal();
        }
      });

      body.querySelector('#btnCopySyncCfg').addEventListener('click', async () => {
        const draft = readDraft();
        if (!draft.token) {
          showErr('请先填写 Token 再复制配置');
          return;
        }
        const cfgJson = JSON.stringify({
          token: draft.token,
          gistId: draft.gistId,
          filename: draft.filename,
          autoSync: draft.autoSync
        });
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(cfgJson);
            showToast('已复制同步配置 JSON（内含 Token，请仅在个人设备间粘贴，勿发给他人）', 'info');
            return;
          }
        } catch (e) {
          // fallback below
        }
        window.prompt('请手动复制下方同步配置 JSON（内含 Token，请注意保密）：', cfgJson);
      });

      body.querySelector('#btnPasteSyncCfg').addEventListener('click', async () => {
        let raw = '';
        try {
          if (navigator.clipboard && navigator.clipboard.readText) {
            raw = await navigator.clipboard.readText();
          }
        } catch (e) {
          raw = '';
        }
        if (!raw) {
          raw = window.prompt('请粘贴从另一台设备复制的同步配置 JSON：') || '';
        }
        if (!raw.trim()) return;
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || !parsed.token) {
            showErr('配置格式无效或缺少 token');
            return;
          }
          tokenInput.value = String(parsed.token || '');
          gistIdInput.value = String(parsed.gistId || '');
          filenameInput.value = String(parsed.filename || sync.DEFAULT_FILENAME);
          autoChk.checked = Boolean(parsed.autoSync);
          errBox.style.display = 'none';
          showToast('已填入同步配置，点击「智能同步」即可同步数据', 'success');
        } catch (e) {
          showErr('JSON 解析失败，请检查粘贴内容');
        }
      });

      const runAction = async (mode) => {
        errBox.style.display = 'none';
        const draft = readDraft();
        state.syncConfig = sync.saveSyncConfig(draft);
        state.syncState = 'syncing';
        updateSyncStatusUi();
        setButtonsDisabled(true);

        try {
          let res;
          if (mode === 'smart') {
            res = await sync.smartSync(draft, state.data, core);
          } else if (mode === 'push') {
            res = await sync.pushToGist(draft, state.data, core);
          } else {
            res = await sync.pullFromGist(draft, core);
          }

          if (!res.ok) {
            state.syncState = 'error';
            state.syncConfig = sync.saveSyncConfig({ ...draft, lastSyncStatus: res.error });
            updateSyncStatusUi();
            showErr(res.error);
            return;
          }

          const nextCfg = {
            ...draft,
            gistId: res.gistId || draft.gistId,
            lastSyncAt: new Date().toISOString(),
            lastSyncStatus: 'ok'
          };
          state.syncConfig = sync.saveSyncConfig(nextCfg);
          state.syncState = 'idle';

          if (mode === 'pull' || res.action === 'pulled') {
            state.data = res.data;
            const runRes = core.runDueRecurringTasks(state.data, state.todayStr);
            if (runRes.count > 0) {
              store.saveData(state.data);
            } else {
              store.saveData(state.data, { preserveUpdatedAt: true });
            }
            state.selectedMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
            state.selectedYear = Number(state.selectedMonth.slice(0, 4));
            state.selectedCalendarDate = state.todayStr;
            render();
            const extra = runRes.count > 0 ? `，并补记 ${runRes.count} 笔到期定时账单` : '';
            showToast(`已从云端拉取最新账本数据${extra}`, 'success');
          } else if (res.action === 'created') {
            if (state.data && state.data.updatedAt) {
              store.saveData(state.data, { preserveUpdatedAt: true });
            }
            showToast(`已创建私有 Gist 并上传数据（Gist ID: ${nextCfg.gistId}）`, 'success');
          } else if (res.action === 'noop') {
            showToast('本地与云端数据已是最新，无需同步', 'info');
          } else {
            if (state.data && state.data.updatedAt) {
              store.saveData(state.data, { preserveUpdatedAt: true });
            }
            showToast('已成功上传到 GitHub 私有 Gist', 'success');
          }

          updateSyncStatusUi();
          closeModal();
        } finally {
          setButtonsDisabled(false);
        }
      };

      const gistListWrap = body.querySelector('#gistListWrap');
      body.querySelector('#btnFindGists').addEventListener('click', async () => {
        errBox.style.display = 'none';
        const draft = readDraft();
        setButtonsDisabled(true);
        try {
          const res = await sync.listLedgerGists(draft);
          if (!res.ok) {
            showErr(res.error);
            return;
          }
          if (res.gists.length === 0) {
            gistListWrap.innerHTML = '<div class="subtitle">当前 GitHub 账号下未找到轻记账 Gist，点击「智能同步」会自动创建第一份。</div>';
            return;
          }
          gistListWrap.innerHTML = `
            <div class="cal-detail-txs">
              ${res.gists
                .map((g) => {
                  const t = g.updatedAt ? new Date(g.updatedAt).toLocaleString('zh-CN') : '';
                  const isCurrent = g.id === gistIdInput.value.trim();
                  return `
                    <div class="cal-detail-tx-row">
                      <div>
                        <strong>#${esc(g.id.slice(0, 8))}</strong>
                        <span class="badge">${g.isPublic ? '公开' : '私有'}</span>
                        ${isCurrent ? '<span class="badge badge-success">当前使用</span>' : ''}
                        <div class="subtitle">ID: ${esc(g.id)} · 更新：${esc(t)}</div>
                      </div>
                      <button type="button" class="btn btn-sm btn-primary" data-pick-gist="${esc(g.id)}">选择并拉取</button>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `;
        } finally {
          setButtonsDisabled(false);
        }
      });

      gistListWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-pick-gist]');
        if (!btn) return;
        gistIdInput.value = btn.dataset.pickGist;
        if (window.confirm(`确定绑定到 Gist (#${btn.dataset.pickGist.slice(0, 8)}) 并从云端拉取覆盖本地吗？`)) {
          runAction('pull');
        }
      });

      body.querySelector('#btnSmartSync').addEventListener('click', () => runAction('smart'));
      body.querySelector('#btnPushGist').addEventListener('click', () => runAction('push'));
      body.querySelector('#btnPullGist').addEventListener('click', () => {
        if (window.confirm('从云端拉取将用云端数据覆盖当前本地记录，确定继续吗？')) {
          runAction('pull');
        }
      });
    });
  }

  function openQuickShortcutModal() {
    const basePageUrl = window.location.protocol === 'file:'
      ? 'https://lcl598906773.github.io/my-ledger/'
      : `${window.location.origin}${window.location.pathname}`;
    const b64PrefixUrl = `${basePageUrl}?b64=`;
    const ocrPrefixUrl = `${basePageUrl}?ocr=`;

    const renderRulesListHtml = () => {
      const rules = (state.data.settings && state.data.settings.categoryRules) || [];
      if (rules.length === 0) {
        return '<div class="subtitle">暂无自定义规则（内置已支持常见餐饮、饮品、打车、地铁、会员等商户自动分类）。</div>';
      }
      return `
        <div class="rule-list">
          ${rules.map((r) => {
            const label = core.getCategoryPathLabel(state.data.categories, r.categoryId, '已删除分类');
            return `
              <div class="rule-item">
                <span>关键词 <strong>「${esc(r.keyword)}」</strong> → ${esc(label)}</span>
                <button type="button" class="btn btn-sm btn-danger-outline" data-del-rule="${esc(r.id)}">删除</button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    };

    const bodyHtml = `
      <div class="form-grid">
        <div class="form-row">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="form-label">iPhone 快捷指令网址前缀（推荐 <code>?b64=</code> 防截断）</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm btn-primary" id="btnCopyB64Url">复制 ?b64= 前缀</button>
              <button type="button" class="btn btn-sm btn-outline" id="btnCopyShortcutUrl">复制 ?ocr= 前缀</button>
            </div>
          </div>
          <div class="shortcut-url-box" id="shortcutUrlText">${esc(b64PrefixUrl)}</div>
        </div>

        <details class="sync-guide" open>
          <summary>iPhone「轻点背面」截屏记账 5 步配置教程（防截断稳版）</summary>
          <ol>
            <li>打开 iPhone 自带<strong>「快捷指令」</strong>App → 点右上角 <strong>+</strong> 新建快捷指令（命名如：<code>截屏记账</code>）。</li>
            <li>依次添加这 5 个操作：
              <br/>① <strong>截屏</strong>（不会存相册，只在当前流程里用）
              <br/>② <strong>从图像提取文本</strong>（选择上一步「截屏」）
              <br/>③ <strong>Base64 编码</strong>（选择上一步「图像中的文本」，点开“显示更多”把「换行」设为<strong>无</strong>，可 100% 避免特殊符号/图标截断）
              <br/>④ <strong>文本</strong>：先粘贴上方 <code>${esc(b64PrefixUrl)}</code>，光标紧挨 <code>=</code> 后面插入上一步「<strong>Base64 编码后的文本</strong>」（注意放在同一条文本里，别换行别加空格）
              <br/>⑤ <strong>打开 URL</strong>：选择上一步的「<strong>文本</strong>」
            </li>
            <li>打开 iPhone <strong>设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下</strong> → 选中 <code>截屏记账</code>。</li>
            <li><strong>重要提示</strong>：不要在快捷指令编辑页直接点 ▶ 运行（会截到快捷指令自身），请切到账单截图或付款成功页后轻点手机背面。若沿用旧的 <code>URL 编码 + ?ocr=</code>，同样需用「文本」动作拼接再传给「打开 URL」。</li>
          </ol>
        </details>

        <div class="ocr-box">
          <span class="form-label">测试识别（可粘贴任意付款截图文字测试效果）</span>
          <textarea class="input ocr-textarea" id="quickTestInput" placeholder="例如：支付成功&#10;-18.50&#10;付款给 瑞幸咖啡"></textarea>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" class="btn btn-sm btn-outline" id="btnTestOcrParse">解析并预览入账弹窗</button>
          </div>
        </div>

        <div class="form-row" style="border-top:1px dashed var(--border); padding-top:10px;">
          <span class="form-label">自定义关键词自动分类规则</span>
          <div id="rulesListWrap">${renderRulesListHtml()}</div>
        </div>

        <div class="form-row">
          <div class="form-row-2">
            <select class="select" id="ruleTypeSel">
              <option value="expense">支出分类</option>
              <option value="income">收入分类</option>
            </select>
            <input type="text" class="input" id="ruleKeywordInput" placeholder="输入关键词，如 瑞幸 / 山姆" />
          </div>
          <div id="ruleCatPickerWrap" style="margin-top:8px;">${renderCategoryPickerHtml('rule', 'expense', '')}</div>
          <div style="display:flex;justify-content:flex-end;margin-top:8px;">
            <button type="button" class="btn btn-sm btn-primary" id="btnAddCategoryRule">+ 添加自动分类规则</button>
          </div>
        </div>
      </div>
    `;

    openModal('⚡ iPhone 截屏快捷记账 & 分类规则', bodyHtml, (body) => {
      const ruleTypeSel = body.querySelector('#ruleTypeSel');
      const rulePickerWrap = body.querySelector('#ruleCatPickerWrap');
      const rulesListWrap = body.querySelector('#rulesListWrap');
      wireCategoryPickerEvents(body, 'rule', 'expense');

      ruleTypeSel.addEventListener('change', () => {
        const t = ruleTypeSel.value;
        rulePickerWrap.innerHTML = renderCategoryPickerHtml('rule', t, '');
        wireCategoryPickerEvents(body, 'rule', t);
      });

      const copyPrefix = async (urlVal, label) => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(urlVal);
            showToast(`已复制 ${label} 网址前缀`, 'success');
            return;
          }
        } catch (e) {
          // fallback
        }
        window.prompt(`请复制下方 ${label} 网址前缀：`, urlVal);
      };

      body.querySelector('#btnCopyB64Url').addEventListener('click', () => copyPrefix(b64PrefixUrl, '?b64='));
      body.querySelector('#btnCopyShortcutUrl').addEventListener('click', () => copyPrefix(ocrPrefixUrl, '?ocr='));

      body.querySelector('#btnTestOcrParse').addEventListener('click', () => {
        const raw = (body.querySelector('#quickTestInput').value || '').trim();
        if (!raw) {
          showToast('请先输入或粘贴测试文字', 'info');
          return;
        }
        const parsed = core.parseQuickOrOcrText(
          raw,
          state.data.categories,
          state.data.settings && state.data.settings.categoryRules,
          state.todayStr
        );
        closeModal();
        openTransactionModal(null, null, { ...parsed, fromOcr: true });
      });

      body.querySelector('#btnAddCategoryRule').addEventListener('click', () => {
        const kw = body.querySelector('#ruleKeywordInput').value;
        const catId = readPickedCategoryId(body, 'rule');
        const res = core.addCategoryRule(state.data, { keyword: kw, categoryId: catId });
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        body.querySelector('#ruleKeywordInput').value = '';
        rulesListWrap.innerHTML = renderRulesListHtml();
        showToast(res.updated ? '已更新分类规则' : '已添加分类规则', 'success');
        persistAndRender();
      });

      rulesListWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-del-rule]');
        if (!btn) return;
        core.deleteCategoryRule(state.data, btn.dataset.delRule);
        rulesListWrap.innerHTML = renderRulesListHtml();
        showToast('已删除规则', 'info');
        persistAndRender();
      });
    });
  }

  // ==================== Global Render & Event Delegation ====================

  function render() {
    document.getElementById('todayLabel').textContent = `今天：${state.todayStr}`;
    updateSyncStatusUi();
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === state.activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const main = document.getElementById('mainContent');
    main.onclick = null;
    if (state.activeTab === 'budgets') {
      main.innerHTML = renderBudgetsTab();
      wireBudgetTabEvents(main);
    } else if (state.activeTab === 'transactions') {
      main.innerHTML = renderTransactionsTab();
      wireTransactionsTabEvents(main);
    } else if (state.activeTab === 'recurring') {
      main.innerHTML = renderRecurringTab();
      wireRecurringTabEvents(main);
    } else if (state.activeTab === 'categories') {
      main.innerHTML = renderCategoriesTab();
      wireCategoriesTabEvents(main);
    }
  }

  function wireBudgetTabEvents(main) {
    const yearSel = main.querySelector('#budgetYearSelect');
    if (yearSel) {
      yearSel.addEventListener('change', () => {
        state.selectedYear = Number(yearSel.value);
        state.selectedMonth = `${state.selectedYear}-${state.selectedMonth.slice(5, 7)}`;
        state.selectedCalendarDate = null;
        render();
      });
    }

    const monthSel = main.querySelector('#budgetMonthSelect');
    if (monthSel) {
      monthSel.addEventListener('change', () => {
        state.selectedMonth = monthSel.value;
        state.selectedYear = Number(state.selectedMonth.slice(0, 4));
        state.selectedCalendarDate = null;
        render();
      });
    }

    const emptyMonthsToggle = main.querySelector('#toggleEmptyMonths');
    if (emptyMonthsToggle) {
      emptyMonthsToggle.addEventListener('change', () => {
        state.showEmptyBudgetMonths = emptyMonthsToggle.checked;
        render();
      });
    }

    const globalStartSel = main.querySelector('#globalStartDaySelect');
    if (globalStartSel) {
      globalStartSel.addEventListener('change', () => {
        const res = core.setBudgetStartDay(state.data, globalStartSel.value);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        const activeMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
        state.selectedMonth = activeMonth;
        state.selectedYear = Number(activeMonth.slice(0, 4));
        state.selectedCalendarDate = state.todayStr;
        showToast(`已设置默认月起算日为每月 ${res.budgetStartDay} 日`, 'success');
        persistAndRender();
      });
    }

    const toggleCarryover = main.querySelector('#toggleCarryover');
    if (toggleCarryover) {
      toggleCarryover.addEventListener('change', () => {
        const cur = core.calculateMonthBudget(state.data, state.selectedMonth, state.todayStr);
        core.setMonthBudget(
          state.data,
          state.selectedMonth,
          { totalAmount: cur.baseTotal, carryoverEnabled: toggleCarryover.checked },
          state.todayStr
        );
        persistAndRender();
      });
    }

    main.onclick = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'step-month') {
        const allowedYears = core.getAllowedYears(state.todayStr);
        const minM = `${allowedYears[0]}-01`;
        const maxM = `${allowedYears[allowedYears.length - 1]}-12`;
        const next = core.addMonths(state.selectedMonth, Number(btn.dataset.delta || 0));
        if (next >= minM && next <= maxM) {
          state.selectedMonth = next;
          state.selectedYear = Number(next.slice(0, 4));
          state.selectedCalendarDate = null;
          render();
        }
      } else if (action === 'goto-current-period') {
        const activeMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
        state.selectedMonth = activeMonth;
        state.selectedYear = Number(activeMonth.slice(0, 4));
        state.selectedCalendarDate = state.todayStr;
        render();
      } else if (action === 'select-month') {
        state.selectedMonth = btn.dataset.month;
        state.selectedYear = Number(state.selectedMonth.slice(0, 4));
        state.selectedCalendarDate = null;
        render();
      } else if (action === 'select-cal-day') {
        state.selectedCalendarDate = btn.dataset.date;
        render();
      } else if (action === 'quick-add-cal-day') {
        openTransactionModal(null, btn.dataset.date);
      } else if (action === 'edit-month-budget') {
        openMonthBudgetModal();
      }
    };
  }

  function wireTransactionsTabEvents(main) {
    const btnTxAdd = main.querySelector('#btnTxAdd');
    if (btnTxAdd) btnTxAdd.addEventListener('click', () => openTransactionModal(null));

    const monthSel = main.querySelector('#filterMonth');
    const typeSel = main.querySelector('#filterType');
    const pSel = main.querySelector('#filterParentCat');
    const cSel = main.querySelector('#filterChildCat');
    const kwInput = main.querySelector('#filterKeyword');

    monthSel.addEventListener('change', () => { state.txFilter.month = monthSel.value; render(); });
    typeSel.addEventListener('change', () => {
      state.txFilter.type = typeSel.value;
      state.txFilter.parentCategoryId = 'all';
      state.txFilter.childCategoryId = 'all';
      render();
    });
    pSel.addEventListener('change', () => {
      state.txFilter.parentCategoryId = pSel.value;
      state.txFilter.childCategoryId = 'all';
      render();
    });
    cSel.addEventListener('change', () => { state.txFilter.childCategoryId = cSel.value; render(); });
    kwInput.addEventListener('input', () => {
      state.txFilter.keyword = kwInput.value;
      render();
      const restored = document.getElementById('filterKeyword');
      if (restored) {
        restored.focus();
        const len = restored.value.length;
        restored.setSelectionRange(len, len);
      }
    });

    main.onclick = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === 'edit-tx') {
        const tx = state.data.transactions.find((t) => t.id === id);
        if (tx) openTransactionModal(tx);
      } else if (action === 'delete-tx') {
        if (window.confirm('确定删除这条账单记录吗？')) {
          core.deleteTransaction(state.data, id);
          showToast('已删除账单', 'info');
          persistAndRender();
        }
      }
    };
  }

  function wireRecurringTabEvents(main) {
    main.onclick = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === 'add-rec') {
        openRecurringModal(null, null);
      } else if (action === 'preset-rec') {
        openRecurringModal(null, btn.dataset.preset);
      } else if (action === 'edit-rec') {
        const task = state.data.recurringTasks.find((t) => t.id === id);
        if (task) openRecurringModal(task, null);
      } else if (action === 'pause-rec') {
        core.pauseRecurringTask(state.data, id);
        showToast('已暂停定时任务（暂停期间不会自动记账）', 'info');
        persistAndRender();
      } else if (action === 'resume-rec') {
        const res = core.resumeRecurringTask(state.data, id, state.todayStr);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        const extra = res.generated && res.generated.length > 0 ? `，并已执行今日到期账单` : '';
        showToast('定时任务已重启' + extra, 'success');
        persistAndRender();
      } else if (action === 'trigger-rec') {
        const res = core.triggerRecurringTaskNow(state.data, id, state.todayStr);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        showToast(`已手动生成一笔「${res.task.title}」账单（¥${fmtMoney(res.transaction.amount)}）`, 'success');
        persistAndRender();
      } else if (action === 'delete-rec') {
        if (window.confirm('确定删除该定时任务吗？\n放心：已生成的历史账单记录将会完整保留，不会被删除。')) {
          core.deleteRecurringTask(state.data, id);
          showToast('定时任务已删除，历史账单已保留', 'info');
          persistAndRender();
        }
      }
    };
  }

  function wireCategoriesTabEvents(main) {
    main.onclick = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'switch-cat-type') {
        state.catManageType = btn.dataset.type;
        render();
      } else if (action === 'add-parent-cat') {
        openCategoryModal({ type: state.catManageType, parentId: null });
      } else if (action === 'add-child-cat') {
        openCategoryModal({ type: state.catManageType, parentId: btn.dataset.parentId });
      } else if (action === 'edit-cat') {
        const cat = core.getCategoryById(state.data.categories, btn.dataset.id);
        if (cat) openCategoryModal({ category: cat });
      } else if (action === 'delete-cat') {
        const cat = core.getCategoryById(state.data.categories, btn.dataset.id);
        if (!cat) return;
        const msg = cat.parentId
          ? `确定删除二级分类「${cat.name}」吗？\n历史账单名称会保留，关联该分类的定时任务将被自动暂停。`
          : `确定删除一级分类「${cat.name}」及其下全部二级分类吗？\n历史账单名称会保留，关联该分类的预算会被移除、定时任务将被自动暂停。`;
        if (window.confirm(msg)) {
          const res = core.deleteCategory(state.data, cat.id);
          if (!res.ok) {
            showToast(res.error, 'error');
            return;
          }
          const pauseMsg = res.pausedTasksCount > 0 ? `，已自动暂停 ${res.pausedTasksCount} 个关联定时任务` : '';
          showToast(`已删除分类「${cat.name}」${pauseMsg}`, 'info');
          persistAndRender();
        }
      }
    };
  }

  function initPullToRefresh() {
    const indicator = document.getElementById('ptrIndicator');
    const iconEl = document.getElementById('ptrIcon');
    const textEl = document.getElementById('ptrText');
    if (!indicator || !iconEl || !textEl) return;

    const THRESHOLD = 56;
    const MAX_PULL = 84;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let pulling = false;
    let pullDist = 0;
    let refreshing = false;

    const resetIndicator = () => {
      indicator.classList.remove('pulling', 'ready', 'refreshing');
      indicator.style.height = '0px';
      iconEl.textContent = '↓';
      textEl.textContent = '下拉刷新';
      pullDist = 0;
    };

    document.addEventListener('touchstart', (e) => {
      if (refreshing) return;
      if (!e.touches || e.touches.length !== 1) return;
      if ((window.scrollY || document.documentElement.scrollTop || 0) > 0) return;

      const backdrop = document.getElementById('modalBackdrop');
      if (backdrop && !backdrop.classList.contains('hidden')) return;

      if (e.target && e.target.closest('input, select, textarea, .table-wrap')) return;

      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
      pulling = false;
      pullDist = 0;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!tracking || refreshing) return;
      if (!e.touches || e.touches.length !== 1) {
        tracking = false;
        resetIndicator();
        return;
      }

      const curY = e.touches[0].clientY;
      const curX = e.touches[0].clientX;
      const dy = curY - startY;
      const dx = curX - startX;

      if (!pulling) {
        if ((window.scrollY || document.documentElement.scrollTop || 0) > 0 || dy < -4) {
          tracking = false;
          return;
        }
        if (dy > 8 && dy > Math.abs(dx) * 1.5) {
          pulling = true;
          indicator.classList.add('pulling');
        } else {
          return;
        }
      }

      if (dy <= 0) {
        pullDist = 0;
        indicator.style.height = '0px';
        indicator.classList.remove('ready');
        textEl.textContent = '下拉刷新';
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      pullDist = Math.min(MAX_PULL, Math.round(dy * 0.45));
      indicator.style.height = `${pullDist}px`;
      if (pullDist >= THRESHOLD) {
        indicator.classList.add('ready');
        textEl.textContent = '释放立即刷新同步';
      } else {
        indicator.classList.remove('ready');
        textEl.textContent = '下拉刷新';
      }
    }, { passive: false });

    const finishTouch = async () => {
      if (!tracking) return;
      tracking = false;
      if (!pulling) return;
      pulling = false;
      indicator.classList.remove('pulling');

      if (pullDist < THRESHOLD) {
        resetIndicator();
        return;
      }

      refreshing = true;
      indicator.classList.remove('ready');
      indicator.classList.add('refreshing');
      indicator.style.height = '46px';
      iconEl.textContent = '↻';
      textEl.textContent = '正在刷新同步...';

      try {
        state.todayStr = core.getTodayStr();
        const runRes = core.runDueRecurringTasks(state.data, state.todayStr);
        if (runRes.count > 0) {
          state.localMutationSeq += 1;
          store.saveData(state.data);
        }

        if (sync && state.syncConfig && state.syncConfig.token) {
          await runSmartSyncSilent('manual');
        } else {
          render();
          showToast('已刷新最新数据', 'info');
        }

        if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
          navigator.serviceWorker.getRegistration().then((reg) => {
            if (reg) reg.update().catch(() => {});
          }).catch(() => {});
        }
      } finally {
        refreshing = false;
        resetIndicator();
      }
    };

    document.addEventListener('touchend', finishTouch, { passive: true });
    document.addEventListener('touchcancel', finishTouch, { passive: true });
  }

  // ==================== Bootstrap ====================

  function safeDecodeQueryValue(str) {
    if (!str) return '';
    try {
      return decodeURIComponent(str);
    } catch (e) {
      return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
        try {
          return decodeURIComponent(seq);
        } catch (err) {
          return seq;
        }
      });
    }
  }

  function decodeBase64Utf8(b64Raw) {
    if (!b64Raw) return '';
    let s = safeDecodeQueryValue(String(b64Raw))
      .replace(/[\s\r\n]+/g, '')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const pad = s.length % 4;
    if (pad > 0) s += '='.repeat(4 - pad);
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return typeof TextDecoder !== 'undefined'
      ? new TextDecoder('utf-8').decode(bytes)
      : decodeURIComponent(escape(bin));
  }

  function extractRawQuickEntry(searchStr, hashStr) {
    const query = String(searchStr || '');
    const b64Match = query.match(/(?:^\?|&)b64=([^#]*)/);
    if (b64Match) {
      let b64Part = b64Match[1];
      const nextParamIdx = b64Part.search(/&(?:amount|note|type|date)=/);
      if (nextParamIdx !== -1) b64Part = b64Part.slice(0, nextParamIdx);
      let rawOcr = '';
      try {
        rawOcr = decodeBase64Utf8(b64Part);
      } catch (err) {
        console.warn('Base64 OCR decode failed:', err);
      }
      return { hasOcrParam: true, rawOcr };
    }

    const ocrMatch = query.match(/(?:^\?|&)(?:ocr|quick)=/);
    if (ocrMatch) {
      const startIdx = ocrMatch.index + ocrMatch[0].length;
      let rawSlice = query.slice(startIdx);
      const nextParamIdx = rawSlice.search(/&(?:amount|note|type|date)=/);
      if (nextParamIdx !== -1) {
        rawSlice = rawSlice.slice(0, nextParamIdx);
      }
      let rawOcr = safeDecodeQueryValue(rawSlice);
      if (hashStr) {
        rawOcr += safeDecodeQueryValue(String(hashStr));
      }
      return { hasOcrParam: true, rawOcr };
    }

    return { hasOcrParam: false, rawOcr: '' };
  }

  async function init() {
    const searchStr = window.location.search || '';
    const hashStr = window.location.hash || '';
    const searchParams = new URLSearchParams(searchStr);
    const { hasOcrParam, rawOcr } = extractRawQuickEntry(searchStr, hashStr);
    const paramAmount = searchParams.get('amount');
    const paramNote = searchParams.get('note');
    const paramType = searchParams.get('type');
    const paramDate = searchParams.get('date');
    const hasQuickEntry = Boolean(hasOcrParam || paramAmount || paramNote);

    if (hasQuickEntry && window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    const loaded = store.loadData(state.todayStr);
    state.data = loaded.data;
    state.selectedMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
    state.selectedYear = Number(state.selectedMonth.slice(0, 4));
    state.selectedCalendarDate = state.todayStr;

    if (loaded.autoGeneratedCount > 0) {
      showToast(`已自动执行 ${loaded.autoGeneratedCount} 笔到期定时记账`, 'success');
    }

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        render();
      });
    });

    document.getElementById('btnQuickAddTx').addEventListener('click', () => openTransactionModal(null));
    const mobileFab = document.getElementById('mobileFab');
    if (mobileFab) {
      mobileFab.addEventListener('click', () => openTransactionModal(null));
    }

    const btnCloudSync = document.getElementById('btnCloudSync');
    if (btnCloudSync) {
      btnCloudSync.addEventListener('click', openCloudSyncModal);
    }

    const btnQuickSync = document.getElementById('btnQuickSync');
    if (btnQuickSync) {
      btnQuickSync.addEventListener('click', () => runSmartSyncSilent('manual'));
    }

    const btnQuickGuide = document.getElementById('btnQuickGuide');
    if (btnQuickGuide) {
      btnQuickGuide.addEventListener('click', openQuickShortcutModal);
    }

    const btnInstallPwa = document.getElementById('btnInstallPwa');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (btnInstallPwa) btnInstallPwa.hidden = false;
    });
    if (btnInstallPwa) {
      btnInstallPwa.addEventListener('click', async () => {
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        btnInstallPwa.hidden = true;
      });
    }

    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1')
    ) {
      const hadSwController = Boolean(navigator.serviceWorker.controller);
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        const backdrop = document.getElementById('modalBackdrop');
        const modalClosed = !backdrop || backdrop.classList.contains('hidden');
        if (hadSwController && !swReloading && !hasQuickEntry && modalClosed) {
          swReloading = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('ServiceWorker registration failed:', err);
      });
    }

    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('modalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modalBackdrop') closeModal();
    });

    document.getElementById('btnExportJson').addEventListener('click', () => {
      const jsonStr = core.exportDataJson(state.data);
      store.downloadJsonFile(jsonStr, `ledger-backup-${state.todayStr}.json`);
      showToast('已导出 JSON 备份文件', 'success');
    });

    const importInput = document.getElementById('importFileInput');
    document.getElementById('btnImportJson').addEventListener('click', () => {
      importInput.value = '';
      importInput.click();
    });

    importInput.addEventListener('change', () => {
      const file = importInput.files && importInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = core.importDataJson(String(reader.result || ''));
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        state.data = res.data;
        state.selectedMonth = core.findBudgetMonthForDate(state.data, state.todayStr);
        state.selectedYear = Number(state.selectedMonth.slice(0, 4));
        state.selectedCalendarDate = state.todayStr;
        const runRes = core.runDueRecurringTasks(state.data, state.todayStr);
        persistAndRender();
        const extra = runRes.count > 0 ? `，并自动补记 ${runRes.count} 笔到期定时账单` : '';
        showToast(`JSON 备份导入成功${extra}`, 'success');
      };
      reader.readAsText(file, 'utf-8');
    });

    render();
    initPullToRefresh();

    const buildQuickPrefill = () => {
      let parsed = {
        type: 'expense',
        amount: null,
        date: state.todayStr,
        categoryId: '',
        note: '',
        rawText: rawOcr
      };

      if (rawOcr.trim() && typeof core.parseQuickOrOcrText === 'function') {
        try {
          parsed = core.parseQuickOrOcrText(
            rawOcr,
            state.data.categories,
            state.data.settings && state.data.settings.categoryRules,
            state.todayStr
          );
        } catch (err) {
          console.warn('parseQuickOrOcrText failed:', err);
        }
      }

      if (paramType === 'expense' || paramType === 'income') parsed.type = paramType;
      if (paramAmount && core.round2(paramAmount) > 0) parsed.amount = core.round2(paramAmount);
      if (paramDate && core.parseDateParts(paramDate)) parsed.date = paramDate;
      if (paramNote && paramNote.trim()) parsed.note = paramNote.trim();
      parsed.fromOcr = true;
      return parsed;
    };

    if (hasQuickEntry) {
      openTransactionModal(null, null, buildQuickPrefill());
      if (hasOcrParam && !rawOcr.trim() && !paramAmount && !paramNote) {
        showToast('未从截图提取到文字，可直接填写金额或粘贴文字识别', 'info');
      }
      runSmartSyncSilent('init');
    } else {
      runSmartSyncSilent('init');
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - state.lastAutoCheckAt > 15000) {
          runSmartSyncSilent('focus');
        }
      } else if (document.visibilityState === 'hidden') {
        if (state.syncTimer && sync && state.syncConfig && state.syncConfig.autoSync && state.syncConfig.token) {
          clearTimeout(state.syncTimer);
          state.syncTimer = null;
          sync.pushToGist(state.syncConfig, state.data, core, undefined, { keepalive: true }).then((res) => {
            if (res && res.ok) {
              state.syncConfig = sync.saveSyncConfig({
                ...state.syncConfig,
                gistId: res.gistId || state.syncConfig.gistId,
                lastSyncAt: new Date().toISOString(),
                lastSyncStatus: 'ok'
              });
            }
          });
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
