(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LedgerCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 1;

  function round2(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getTodayStr(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseDateParts(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return null;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    if (m < 1 || m > 12) return null;
    const maxD = getDaysInMonth(y, m);
    if (d < 1 || d > maxD) return null;
    return { year: y, month: m, day: d };
  }

  function parseMonthParts(monthStr) {
    if (typeof monthStr !== 'string' || !/^\d{4}-\d{2}$/.test(monthStr)) {
      return null;
    }
    const [y, m] = monthStr.split('-').map(Number);
    if (m < 1 || m > 12) return null;
    return { year: y, month: m };
  }

  function formatDateParts(year, month, day) {
    return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  }

  function formatMonthParts(year, month) {
    return `${String(year).padStart(4, '0')}-${pad2(month)}`;
  }

  function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function addMonths(monthStr, delta) {
    const p = parseMonthParts(monthStr);
    if (!p) throw new Error(`Invalid month string: ${monthStr}`);
    const totalMonths = p.year * 12 + (p.month - 1) + delta;
    const newYear = Math.floor(totalMonths / 12);
    const newMonth = (totalMonths % 12) + 1;
    return formatMonthParts(newYear, newMonth);
  }

  function getPrevMonth(monthStr) {
    return addMonths(monthStr, -1);
  }

  function compareDate(a, b) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }

  function addDays(dateStr, deltaDays) {
    const p = parseDateParts(dateStr);
    if (!p) throw new Error(`Invalid date string: ${dateStr}`);
    const dt = new Date(p.year, p.month - 1, p.day + deltaDays);
    return formatDateParts(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  function getIsoWeekday(dateStr) {
    const p = parseDateParts(dateStr);
    if (!p) throw new Error(`Invalid date string: ${dateStr}`);
    const dt = new Date(p.year, p.month - 1, p.day);
    const day = dt.getDay(); // 0=Sun..6=Sat
    return day === 0 ? 7 : day; // 1=Mon..7=Sun
  }

  function diffDaysInclusive(startDate, endDate) {
    const p1 = parseDateParts(startDate);
    const p2 = parseDateParts(endDate);
    if (!p1 || !p2) throw new Error('Invalid date range');
    const d1 = new Date(p1.year, p1.month - 1, p1.day);
    const d2 = new Date(p2.year, p2.month - 1, p2.day);
    return Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
  }

  function getAllowedYears(todayStr) {
    const today = todayStr || getTodayStr();
    const year = Number(today.slice(0, 4));
    return [year - 2, year - 1, year];
  }

  function genId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function cloneData(data) {
    return JSON.parse(JSON.stringify(data));
  }

  // ==================== Default Seed Data ====================

  function createDefaultData(todayStr) {
    const today = todayStr || getTodayStr();
    const curMonth = today.slice(0, 7);
    const prevMonth = getPrevMonth(curMonth);
    const todayParts = parseDateParts(today);
    const prevParts = parseMonthParts(prevMonth);

    const categories = [
      // Expense - 餐饮
      { id: 'cat_food', name: '餐饮', type: 'expense', parentId: null, icon: '🍜', createdAt: today },
      { id: 'cat_food_breakfast', name: '早餐', type: 'expense', parentId: 'cat_food', icon: '🥐', createdAt: today },
      { id: 'cat_food_lunch', name: '午餐', type: 'expense', parentId: 'cat_food', icon: '🍱', createdAt: today },
      { id: 'cat_food_dinner', name: '晚餐', type: 'expense', parentId: 'cat_food', icon: '🍲', createdAt: today },
      { id: 'cat_food_drink', name: '饮品', type: 'expense', parentId: 'cat_food', icon: '🧋', createdAt: today },

      // Expense - 交通
      { id: 'cat_traffic', name: '交通', type: 'expense', parentId: null, icon: '🚇', createdAt: today },
      { id: 'cat_traffic_transit', name: '地铁公交', type: 'expense', parentId: 'cat_traffic', icon: '🚌', createdAt: today },
      { id: 'cat_traffic_taxi', name: '打车', type: 'expense', parentId: 'cat_traffic', icon: '🚕', createdAt: today },

      // Expense - 居住
      { id: 'cat_home', name: '居住', type: 'expense', parentId: null, icon: '🏠', createdAt: today },
      { id: 'cat_home_rent', name: '房租', type: 'expense', parentId: 'cat_home', icon: '🔑', createdAt: today },
      { id: 'cat_home_util', name: '水电燃气', type: 'expense', parentId: 'cat_home', icon: '💡', createdAt: today },

      // Expense - 购物
      { id: 'cat_shop', name: '购物', type: 'expense', parentId: null, icon: '🛍️', createdAt: today },
      { id: 'cat_shop_daily', name: '日用百货', type: 'expense', parentId: 'cat_shop', icon: '🧻', createdAt: today },
      { id: 'cat_shop_cloth', name: '服饰', type: 'expense', parentId: 'cat_shop', icon: '👕', createdAt: today },

      // Expense - 娱乐
      { id: 'cat_fun', name: '娱乐', type: 'expense', parentId: null, icon: '🎮', createdAt: today },
      { id: 'cat_fun_sub', name: '会员订阅', type: 'expense', parentId: 'cat_fun', icon: '📺', createdAt: today },
      { id: 'cat_fun_media', name: '影音演出', type: 'expense', parentId: 'cat_fun', icon: '🎬', createdAt: today },

      // Expense - 其他支出
      { id: 'cat_exp_other', name: '其他支出', type: 'expense', parentId: null, icon: '📦', createdAt: today },

      // Income - 工资薪金
      { id: 'cat_salary', name: '工资薪金', type: 'income', parentId: null, icon: '💰', createdAt: today },
      { id: 'cat_salary_base', name: '基本工资', type: 'income', parentId: 'cat_salary', icon: '🏦', createdAt: today },
      { id: 'cat_salary_bonus', name: '奖金', type: 'income', parentId: 'cat_salary', icon: '🎁', createdAt: today },

      // Income - 副业理财
      { id: 'cat_side', name: '副业理财', type: 'income', parentId: null, icon: '📈', createdAt: today },
      { id: 'cat_side_invest', name: '理财收益', type: 'income', parentId: 'cat_side', icon: '💹', createdAt: today },
      { id: 'cat_side_part', name: '兼职', type: 'income', parentId: 'cat_side', icon: '💼', createdAt: today },

      // Income - 其他收入
      { id: 'cat_inc_other', name: '其他收入', type: 'income', parentId: null, icon: '🪙', createdAt: today }
    ];

    const budgets = {
      [prevMonth]: {
        month: prevMonth,
        totalAmount: 4500,
        carryoverEnabled: false,
        categoryBudgets: {
          cat_food: 1500,
          cat_home: 2200,
          cat_traffic: 300,
          cat_fun: 200
        }
      },
      [curMonth]: {
        month: curMonth,
        totalAmount: 4500,
        carryoverEnabled: true,
        categoryBudgets: {
          cat_food: 1500,
          cat_home: 2200,
          cat_traffic: 300,
          cat_shop: 300,
          cat_fun: 200
        }
      }
    };

    const prevDate1 = formatDateParts(prevParts.year, prevParts.month, 1);
    const prevDate10 = formatDateParts(prevParts.year, prevParts.month, 10);
    const prevDate15 = formatDateParts(prevParts.year, prevParts.month, 15);
    const prevDate20 = formatDateParts(prevParts.year, prevParts.month, 20);

    const curDay1 = formatDateParts(todayParts.year, todayParts.month, 1);
    const earlierDay = todayParts.day > 1 ? formatDateParts(todayParts.year, todayParts.month, Math.max(1, todayParts.day - 1)) : curDay1;

    const transactions = [
      {
        id: 'tx_seed_1',
        type: 'income',
        amount: 12000,
        date: prevDate10,
        categoryId: 'cat_salary_base',
        categoryNameSnapshot: '工资薪金 / 基本工资',
        note: '上月工资发放',
        includeInBudget: true,
        recurringTaskId: 'rec_seed_salary',
        isAutoGenerated: true,
        createdAt: prevDate10
      },
      {
        id: 'tx_seed_2',
        type: 'expense',
        amount: 2200,
        date: prevDate1,
        categoryId: 'cat_home_rent',
        categoryNameSnapshot: '居住 / 房租',
        note: '上月房租',
        includeInBudget: true,
        recurringTaskId: 'rec_seed_rent',
        isAutoGenerated: true,
        createdAt: prevDate1
      },
      {
        id: 'tx_seed_3',
        type: 'expense',
        amount: 1320,
        date: prevDate15,
        categoryId: 'cat_food_lunch',
        categoryNameSnapshot: '餐饮 / 午餐',
        note: '上月日常餐饮汇总',
        includeInBudget: true,
        recurringTaskId: null,
        isAutoGenerated: false,
        createdAt: prevDate15
      },
      {
        id: 'tx_seed_4',
        type: 'expense',
        amount: 240,
        date: prevDate20,
        categoryId: 'cat_traffic_transit',
        categoryNameSnapshot: '交通 / 地铁公交',
        note: '上月通勤卡充值',
        includeInBudget: true,
        recurringTaskId: null,
        isAutoGenerated: false,
        createdAt: prevDate20
      },
      {
        id: 'tx_seed_5',
        type: 'expense',
        amount: 2200,
        date: curDay1,
        categoryId: 'cat_home_rent',
        categoryNameSnapshot: '居住 / 房租',
        note: '本月房租自动记账',
        includeInBudget: true,
        recurringTaskId: 'rec_seed_rent',
        isAutoGenerated: true,
        createdAt: curDay1
      },
      {
        id: 'tx_seed_6',
        type: 'expense',
        amount: 38.5,
        date: earlierDay,
        categoryId: 'cat_food_dinner',
        categoryNameSnapshot: '餐饮 / 晚餐',
        note: '工作日晚餐',
        includeInBudget: true,
        recurringTaskId: null,
        isAutoGenerated: false,
        createdAt: earlierDay
      },
      {
        id: 'tx_seed_7',
        type: 'expense',
        amount: 18,
        date: today,
        categoryId: 'cat_food_drink',
        categoryNameSnapshot: '餐饮 / 饮品',
        note: '今日咖啡',
        includeInBudget: true,
        recurringTaskId: null,
        isAutoGenerated: false,
        createdAt: today
      }
    ];

    const nextMonth = addMonths(curMonth, 1);
    const nextMonthParts = parseMonthParts(nextMonth);
    const nextRentDate = formatDateParts(nextMonthParts.year, nextMonthParts.month, 1);
    const salaryNextMonth = todayParts.day >= 10
      ? formatDateParts(nextMonthParts.year, nextMonthParts.month, 10)
      : formatDateParts(todayParts.year, todayParts.month, 10);

    const subDay = Math.min(25, getDaysInMonth(todayParts.year, todayParts.month));
    const subNextDate = todayParts.day >= subDay
      ? formatDateParts(nextMonthParts.year, nextMonthParts.month, Math.min(25, getDaysInMonth(nextMonthParts.year, nextMonthParts.month)))
      : formatDateParts(todayParts.year, todayParts.month, subDay);

    const recurringTasks = [
      {
        id: 'rec_seed_salary',
        title: '每月发工资',
        type: 'income',
        amount: 12000,
        categoryId: 'cat_salary_base',
        categoryNameSnapshot: '工资薪金 / 基本工资',
        note: '每月10日固定工资',
        frequency: 'monthly',
        interval: 1,
        dayOfMonth: 10,
        dayOfWeek: 1,
        monthOfYear: 1,
        startDate: prevDate10,
        endDate: '',
        status: 'active',
        lastGeneratedDate: prevDate10,
        nextRunDate: salaryNextMonth,
        executedCount: 1,
        categoryMissing: false,
        createdAt: prevDate10
      },
      {
        id: 'rec_seed_rent',
        title: '每月交房租',
        type: 'expense',
        amount: 2200,
        categoryId: 'cat_home_rent',
        categoryNameSnapshot: '居住 / 房租',
        note: '每月1日自动扣除房租',
        frequency: 'monthly',
        interval: 1,
        dayOfMonth: 1,
        dayOfWeek: 1,
        monthOfYear: 1,
        startDate: prevDate1,
        endDate: '',
        status: 'active',
        lastGeneratedDate: curDay1,
        nextRunDate: nextRentDate,
        executedCount: 2,
        categoryMissing: false,
        createdAt: prevDate1
      },
      {
        id: 'rec_seed_vip',
        title: '视频会员续费',
        type: 'expense',
        amount: 25,
        categoryId: 'cat_fun_sub',
        categoryNameSnapshot: '娱乐 / 会员订阅',
        note: '每月25日会员自动续费',
        frequency: 'monthly',
        interval: 1,
        dayOfMonth: 25,
        dayOfWeek: 1,
        monthOfYear: 1,
        startDate: formatDateParts(todayParts.year, todayParts.month, subDay),
        endDate: '',
        status: 'paused',
        lastGeneratedDate: '',
        nextRunDate: subNextDate,
        executedCount: 0,
        categoryMissing: false,
        createdAt: today
      }
    ];

    return {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: '',
      settings: {
        budgetStartDay: 1,
        categoryRules: []
      },
      categories,
      transactions,
      budgets,
      recurringTasks
    };
  }

  // ==================== Category Management (1st & 2nd Level) ====================

  function getCategoryById(categories, id) {
    if (!id || !Array.isArray(categories)) return null;
    return categories.find((c) => c.id === id) || null;
  }

  function getCategoryTree(categories, type) {
    const list = (categories || []).filter((c) => !type || c.type === type);
    const parents = list.filter((c) => !c.parentId);
    const childrenByParent = new Map();
    for (const c of list) {
      if (c.parentId) {
        if (!childrenByParent.has(c.parentId)) {
          childrenByParent.set(c.parentId, []);
        }
        childrenByParent.get(c.parentId).push({ ...c });
      }
    }
    return parents.map((p) => ({
      ...p,
      children: childrenByParent.get(p.id) || []
    }));
  }

  function getCategoryPathLabel(categories, categoryId, fallback) {
    const cat = getCategoryById(categories, categoryId);
    if (!cat) return fallback || '未分类';
    if (!cat.parentId) return cat.name;
    const parent = getCategoryById(categories, cat.parentId);
    return parent ? `${parent.name} / ${cat.name}` : cat.name;
  }

  function getRootCategoryId(categories, categoryId) {
    const cat = getCategoryById(categories, categoryId);
    if (!cat) return categoryId || null;
    return cat.parentId || cat.id;
  }

  function addCategory(data, input) {
    const name = String((input && input.name) || '').trim();
    const type = input && input.type;
    const parentId = input && input.parentId ? String(input.parentId) : null;
    const icon = String((input && input.icon) || (parentId ? '🏷️' : '📁')).trim() || '📁';

    if (!name) {
      return { ok: false, error: '分类名称不能为空' };
    }
    if (type !== 'expense' && type !== 'income') {
      return { ok: false, error: '分类类型必须是支出或收入' };
    }

    if (parentId) {
      const parent = getCategoryById(data.categories, parentId);
      if (!parent) {
        return { ok: false, error: '所属一级分类不存在' };
      }
      if (parent.type !== type) {
        return { ok: false, error: '二级分类必须与一级分类同属支出或收入' };
      }
      if (parent.parentId !== null) {
        return { ok: false, error: '仅支持一级和二级分类，不能在二级分类下继续添加子分类' };
      }
    }

    const dup = data.categories.some(
      (c) => c.type === type && (c.parentId || null) === parentId && c.name === name
    );
    if (dup) {
      return { ok: false, error: '同级下已存在相同名称的分类' };
    }

    const category = {
      id: genId('cat'),
      name,
      type,
      parentId,
      icon,
      createdAt: getTodayStr()
    };
    data.categories.push(category);
    return { ok: true, category };
  }

  function updateCategory(data, id, patch) {
    const cat = getCategoryById(data.categories, id);
    if (!cat) {
      return { ok: false, error: '分类不存在' };
    }
    const nextName = patch && patch.name !== undefined ? String(patch.name).trim() : cat.name;
    const nextIcon = patch && patch.icon !== undefined ? (String(patch.icon).trim() || cat.icon) : cat.icon;
    if (!nextName) {
      return { ok: false, error: '分类名称不能为空' };
    }
    const dup = data.categories.some(
      (c) =>
        c.id !== id &&
        c.type === cat.type &&
        (c.parentId || null) === (cat.parentId || null) &&
        c.name === nextName
    );
    if (dup) {
      return { ok: false, error: '同级下已存在相同名称的分类' };
    }

    cat.name = nextName;
    cat.icon = nextIcon;

    // Refresh snapshots on existing transactions and recurring tasks for consistency
    const affectedIds = new Set([cat.id]);
    if (!cat.parentId) {
      for (const c of data.categories) {
        if (c.parentId === cat.id) affectedIds.add(c.id);
      }
    }
    for (const tx of data.transactions) {
      if (affectedIds.has(tx.categoryId)) {
        tx.categoryNameSnapshot = getCategoryPathLabel(data.categories, tx.categoryId, tx.categoryNameSnapshot);
      }
    }
    for (const task of data.recurringTasks) {
      if (affectedIds.has(task.categoryId)) {
        task.categoryNameSnapshot = getCategoryPathLabel(data.categories, task.categoryId, task.categoryNameSnapshot);
      }
    }

    return { ok: true, category: cat };
  }

  function deleteCategory(data, id) {
    const cat = getCategoryById(data.categories, id);
    if (!cat) {
      return { ok: false, error: '分类不存在' };
    }

    const removedIds = new Set([id]);
    if (!cat.parentId) {
      for (const c of data.categories) {
        if (c.parentId === id) {
          removedIds.add(c.id);
        }
      }
    }

    // Backfill snapshot before deleting so historical records preserve readable labels
    for (const tx of data.transactions) {
      if (removedIds.has(tx.categoryId) && !tx.categoryNameSnapshot) {
        tx.categoryNameSnapshot = getCategoryPathLabel(data.categories, tx.categoryId, '已删除分类');
      }
    }

    let pausedTasksCount = 0;
    for (const task of data.recurringTasks) {
      if (removedIds.has(task.categoryId)) {
        if (!task.categoryNameSnapshot) {
          task.categoryNameSnapshot = getCategoryPathLabel(data.categories, task.categoryId, '已删除分类');
        }
        if (task.status === 'active') {
          task.status = 'paused';
          pausedTasksCount += 1;
        }
        task.categoryMissing = true;
      }
    }

    data.categories = data.categories.filter((c) => !removedIds.has(c.id));

    // Clean up categoryBudgets across all months
    for (const monthKey of Object.keys(data.budgets || {})) {
      const mb = data.budgets[monthKey];
      if (mb && mb.categoryBudgets) {
        for (const rid of removedIds) {
          delete mb.categoryBudgets[rid];
        }
      }
    }

    if (data.settings && Array.isArray(data.settings.categoryRules)) {
      data.settings.categoryRules = data.settings.categoryRules.filter((r) => !removedIds.has(r.categoryId));
    }

    return {
      ok: true,
      removedIds: Array.from(removedIds),
      pausedTasksCount
    };
  }

  function sanitizeCategoryRules(rawRules) {
    if (!Array.isArray(rawRules)) return [];
    const seen = new Set();
    const out = [];
    for (const r of rawRules) {
      if (!r || typeof r !== 'object') continue;
      const keyword = String(r.keyword || '').trim();
      const categoryId = String(r.categoryId || '').trim();
      if (!keyword || !categoryId) continue;
      const key = keyword.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: String(r.id || genId('rule')),
        keyword,
        categoryId
      });
    }
    return out;
  }

  function addCategoryRule(data, input) {
    const keyword = String((input && input.keyword) || '').trim();
    const categoryId = String((input && input.categoryId) || '').trim();
    if (!keyword) {
      return { ok: false, error: '关键词不能为空' };
    }
    const cat = getCategoryById(data.categories, categoryId);
    if (!cat) {
      return { ok: false, error: '请选择有效的分类' };
    }
    if (!data.settings || typeof data.settings !== 'object') {
      data.settings = { budgetStartDay: 1, categoryRules: [] };
    }
    if (!Array.isArray(data.settings.categoryRules)) {
      data.settings.categoryRules = [];
    }
    const lower = keyword.toLowerCase();
    const existing = data.settings.categoryRules.find((r) => String(r.keyword || '').toLowerCase() === lower);
    if (existing) {
      existing.keyword = keyword;
      existing.categoryId = cat.id;
      return { ok: true, rule: existing, updated: true };
    }
    const rule = {
      id: genId('rule'),
      keyword,
      categoryId: cat.id
    };
    data.settings.categoryRules.push(rule);
    return { ok: true, rule, updated: false };
  }

  function deleteCategoryRule(data, id) {
    if (!data.settings || !Array.isArray(data.settings.categoryRules)) {
      return { ok: false, error: '规则不存在' };
    }
    const idx = data.settings.categoryRules.findIndex((r) => r.id === id);
    if (idx === -1) return { ok: false, error: '规则不存在' };
    data.settings.categoryRules.splice(idx, 1);
    return { ok: true };
  }

  function parseQuickOrOcrText(rawText, categories, categoryRules, todayStr) {
    const today = parseDateParts(todayStr) ? todayStr : getTodayStr();
    const text = String(rawText || '').trim();
    const allCats = Array.isArray(categories) ? categories : [];
    const rules = sanitizeCategoryRules(categoryRules);

    const rawLines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/\uFFFD/g, '').trim())
      .filter(Boolean);

    const noiseLineRe = /^(?:\d{1,2}:\d{2}(?::\d{2})?\d?|1?\d{1,2}%|5G|4G|3G|LTE|HD|Wi-?Fi|中国移动|中国联通|中国电信|微信|[<＜>＞«»·•…\-_=+|\\\/~`^&*!?？。\s]+)$/i;
    const filteredLines = rawLines.filter((l) => !noiseLineRe.test(l));

    // Pair column-by-column 2-column OCR tables (e.g. K label lines followed by K value lines)
    const pureLabelRe = /^[\u4e00-\u9fa5A-Za-z]{2,8}[：:]$/;
    const lines = [];
    for (let idx = 0; idx < filteredLines.length; ) {
      let labelRun = 0;
      while (idx + labelRun < filteredLines.length && pureLabelRe.test(filteredLines[idx + labelRun])) {
        labelRun += 1;
      }
      if (labelRun >= 2 && idx + labelRun * 2 <= filteredLines.length) {
        let valuesLookValid = true;
        for (let j = 0; j < labelRun; j++) {
          if (pureLabelRe.test(filteredLines[idx + labelRun + j])) {
            valuesLookValid = false;
            break;
          }
        }
        if (valuesLookValid) {
          for (let j = 0; j < labelRun; j++) {
            lines.push(`${filteredLines[idx + j]} ${filteredLines[idx + labelRun + j]}`);
          }
          idx += labelRun * 2;
          continue;
        }
      }
      lines.push(filteredLines[idx]);
      idx += 1;
    }

    const cleanedText = lines.join('\n');

    // 1. Detect income vs expense
    const incomeRe = /已收钱|收款成功|收到转账|收到红包|已存入零钱|退款成功|已退款|到账成功|报销到账|工资|薪资|奖金|存入|转入|入账|返现|代发/;
    const hasPlusCurrency = /(?:^|\n)\s*\+\s*[¥￥]?\s*\d[\d,]*(?:\.\d{1,2})?\s*元?\s*(?:\n|$)/.test(cleanedText);
    const type = (incomeRe.test(cleanedText) || hasPlusCurrency) ? 'income' : 'expense';

    // 2. Date extraction
    let parsedDate = today;
    const ymdMatch = cleanedText.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/);
    if (ymdMatch) {
      const cand = formatDateParts(Number(ymdMatch[1]), Number(ymdMatch[2]), Number(ymdMatch[3]));
      if (parseDateParts(cand)) parsedDate = cand;
    } else {
      const mdMatch = cleanedText.match(/(\d{1,2})月(\d{1,2})日/);
      if (mdMatch) {
        const y = Number(today.slice(0, 4));
        const cand = formatDateParts(y, Number(mdMatch[1]), Number(mdMatch[2]));
        if (parseDateParts(cand)) parsedDate = cand;
      } else if (/前天/.test(cleanedText)) {
        parsedDate = addDays(today, -2);
      } else if (/昨天/.test(cleanedText)) {
        parsedDate = addDays(today, -1);
      }
    }

    // 3. Amount extraction with priority scoring
    const discountClauseRe = /(?:已优惠|已减|立减|优惠|抵扣|满\d+减|省)\s*[¥￥]?\s*\d[\d,]*(?:\.\d{1,2})?\s*元?/g;
    const skipBalanceLineRe = /^(?:优惠|立减|已减|抵扣|可用额度|信用额度|授信额度|当前余额|账户余额|零钱余额|卡内余额|剩余额度|余额|订单编号|交易单号|商户单号|流水号|交易时间|支付时间|创建时间)/;
    const skipBalanceLabelRe = /^(?:优惠|立减|已减|抵扣|可用额度|信用额度|授信额度|当前余额|账户余额|零钱余额|卡内余额|剩余额度|余额|订单编号|交易单号|商户单号|流水号|交易时间|支付时间|创建时间)[：:\s]*$/;
    const amountCueRe = /实付|应付|付款|支付|金额|收款|合计|总计|交易成功|支付成功|付款成功|已收钱|交易金额|消费金额|入账金额|扣款金额|支出金额|转账金额|红包金额/;

    let bestAmount = null;
    let bestScore = -1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (skipBalanceLineRe.test(line)) continue;
      if (i > 0 && skipBalanceLabelRe.test(lines[i - 1])) continue;

      let s = line
        .replace(discountClauseRe, ' ')
        .replace(/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?/g, ' ')
        .replace(/\d{1,2}月\d{1,2}日/g, ' ')
        .replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ')
        .replace(/\d{1,2}时\d{1,2}分(?:\d{1,2}秒)?/g, ' ')
        .replace(/\d{1,2}:\d{2}(?::\d{2})?\d*/g, ' ')
        .replace(/\d+(?:\.\d+)?%/g, ' ')
        .replace(/(?:\(|（|尾号)\s*\d{4}\s*(?:\)|）)?/g, ' ');

      const hasCue = amountCueRe.test(line) || (i > 0 && amountCueRe.test(lines[i - 1]));

      const labeledAmtMatch = s.match(/(?:交易金额|实付金额|实付|应付|付款金额|支付金额|消费金额|扣款金额|入账金额|收款金额|金额)[：:\s]*([+-])?\s*([¥￥])?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(元)?/);
      if (labeledAmtMatch) {
        const num = round2(labeledAmtMatch[3].replace(/,/g, ''));
        const intDigits = labeledAmtMatch[3].replace(/,/g, '').split('.')[0].length;
        if (num > 0 && num <= 1000000 && intDigits <= 6) {
          if (200 > bestScore) {
            bestScore = 200;
            bestAmount = num;
          }
          continue;
        }
      }

      const standaloneMatch = s.match(/^([+-])?\s*([¥￥])?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(元)?$/);
      if (standaloneMatch) {
        const num = round2(standaloneMatch[3].replace(/,/g, ''));
        const intDigits = standaloneMatch[3].replace(/,/g, '').split('.')[0].length;
        const hasSign = Boolean(standaloneMatch[1]);
        const hasCurrency = Boolean(standaloneMatch[2] || standaloneMatch[4]);
        const hasDecimals = /\.\d{1,2}$/.test(standaloneMatch[3]);
        if (
          num > 0 &&
          num <= 1000000 &&
          intDigits <= 6 &&
          (lines.length < 2 || hasCurrency || hasDecimals || hasSign || hasCue)
        ) {
          let score = 100;
          if (hasCurrency) score += 20;
          if (hasDecimals) score += 10;
          if (i > 0 && amountCueRe.test(lines[i - 1])) score += 30;
          if (score > bestScore) {
            bestScore = score;
            bestAmount = num;
          }
          continue;
        }
      }

      const tokenRe = /([+-])?\s*([¥￥])?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(元)?/g;
      let m;
      while ((m = tokenRe.exec(s)) !== null) {
        const rawNumStr = m[3].replace(/,/g, '');
        const intPart = rawNumStr.split('.')[0];
        if (intPart.length >= 7) continue;
        const num = round2(rawNumStr);
        if (!(num > 0 && num <= 1000000)) continue;

        const hasSign = Boolean(m[1]);
        const hasCurrency = Boolean(m[2] || m[4]);
        const hasDecimals = /\.\d{1,2}$/.test(rawNumStr);
        if (lines.length >= 2 && !hasCurrency && !hasDecimals && !hasSign && !hasCue) {
          continue;
        }

        let score = hasCurrency ? 60 : (hasDecimals ? 35 : 15);
        if (hasCue) {
          score += 30;
        }
        if (score > bestScore) {
          bestScore = score;
          bestAmount = num;
        }
      }
    }

    // 4. Merchant / Note extraction
    let note = '';
    const boilerplateLineRe = /^(?:支付成功|付款成功|交易成功|转账成功|收款成功|交易结果通知|交易提醒|动账通知|消费提醒|完成|关闭|返回|查看详情|详情|微信|微信支付|支付宝|云闪付|中国建设银行|中国工商银行|中国农业银行|中国银行|招商银行|交通银行|中信银行|浦发银行|民生银行|兴业银行|平安银行|光大银行|广发银行|邮储银行|付款方式|支付方式|支付时间|创建时间|交易时间|当前状态|账单详情|查看账单|商家详情|零钱|零钱通|花呗|借呗|余额宝|亲情卡|微信零钱|实付金额|付款金额|交易金额|可用额度|优惠信息|订单编号|交易单号|商户单号|当前时间)$/i;
    const skipNoteLineRe = /(?:信用卡|储蓄卡|尾号|已减|立减|优惠|可用额度|订单编号|交易单号|商户单号|\d{4}[-/年]\d{1,2}[-/月]\d{1,2}|\d{1,2}时\d{1,2}分)/;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const labelMatch = line.match(/^(?:付款给|收款方|商户名称|商户全称|商户|商家|商品|对方账户|来自)[：:\s]*(.*)$/);
      if (labelMatch) {
        const val = labelMatch[1].trim();
        if (val && !boilerplateLineRe.test(val)) {
          note = val;
          break;
        }
        if (!val && i + 1 < lines.length && !boilerplateLineRe.test(lines[i + 1])) {
          note = lines[i + 1].trim();
          break;
        }
      }
      const inlineToMatch = line.match(/^向\s*(.+?)\s*付款$/);
      if (inlineToMatch && inlineToMatch[1].trim()) {
        note = inlineToMatch[1].trim();
        break;
      }
    }

    if (!note) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const typeLabelMatch = line.match(/^(?:交易类型|交易说明|摘要|用途|说明)[：:\s]*(.*)$/);
        if (typeLabelMatch) {
          let val = typeLabelMatch[1].trim();
          if (!val && i + 1 < lines.length && !boilerplateLineRe.test(lines[i + 1])) {
            val = lines[i + 1].trim();
          }
          val = val.replace(/尾号\d{4}/g, '').trim();
          if (val && !boilerplateLineRe.test(val)) {
            note = val;
            break;
          }
        }
      }
    }

    if (!note && lines.length === 1) {
      const stripped = lines[0]
        .replace(/昨天|前天|今天/g, ' ')
        .replace(/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?/g, ' ')
        .replace(/\d{1,2}月\d{1,2}日/g, ' ')
        .replace(/[+-]?\s*[¥￥]?\s*\d[\d,]*(?:\.\d{1,2})?\s*元?/g, ' ')
        .replace(/[，,。.！!]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped && !boilerplateLineRe.test(stripped)) {
        note = stripped;
      }
    }

    if (!note) {
      for (const line of lines) {
        if (boilerplateLineRe.test(line)) continue;
        if (skipNoteLineRe.test(line)) continue;
        if (/^\d{1,2}:\d{2}/.test(line)) continue;
        if (/^[<＜>＞«»·•…\-_=+|\\\/~`^&*!?？。\s]+$/.test(line)) continue;
        if (/^[+-]?\s*[¥￥]?\s*\d[\d,]*(?:\.\d{1,2})?\s*元?$/.test(line)) continue;
        if (/^\d{4}[-/年]\d{1,2}/.test(line)) continue;
        note = line;
        break;
      }
    }

    if (note.length > 40) {
      note = note.slice(0, 40).trim();
    }

    // 5. Category matching (rule -> user category names -> built-in dictionary -> fallback)
    const catsOfType = allCats.filter((c) => c.type === type);
    const noteLower = note.toLowerCase();
    const textLower = cleanedText.toLowerCase();
    let matchedCategoryId = '';
    let matchedBy = 'fallback';

    // Priority 1: custom rules
    for (const r of rules) {
      const cat = getCategoryById(catsOfType, r.categoryId);
      if (!cat) continue;
      const kw = r.keyword.toLowerCase();
      if (noteLower.includes(kw)) {
        matchedCategoryId = cat.id;
        matchedBy = 'rule';
        break;
      }
    }
    if (!matchedCategoryId) {
      for (const r of rules) {
        const cat = getCategoryById(catsOfType, r.categoryId);
        if (!cat) continue;
        const kw = r.keyword.toLowerCase();
        if (textLower.includes(kw)) {
          matchedCategoryId = cat.id;
          matchedBy = 'rule';
          break;
        }
      }
    }

    // Priority 2: user category names (2nd level first, then 1st level)
    if (!matchedCategoryId) {
      const children = catsOfType.filter((c) => c.parentId);
      const parents = catsOfType.filter((c) => !c.parentId);
      const orderedCats = [...children, ...parents];
      for (const c of orderedCats) {
        if (noteLower.includes(c.name.toLowerCase())) {
          matchedCategoryId = c.id;
          matchedBy = 'category';
          break;
        }
      }
      if (!matchedCategoryId) {
        for (const c of orderedCats) {
          if (textLower.includes(c.name.toLowerCase())) {
            matchedCategoryId = c.id;
            matchedBy = 'category';
            break;
          }
        }
      }
    }

    // Priority 3: built-in merchant dictionary
    if (!matchedCategoryId) {
      const findCatByNames = (names) => {
        for (const n of names) {
          const hit = catsOfType.find((c) => c.name === n) || catsOfType.find((c) => c.name.includes(n));
          if (hit) return hit.id;
        }
        return '';
      };

      const dict = type === 'expense'
        ? [
            { kws: ['瑞幸', '星巴克', '喜茶', '奈雪', '蜜雪', '霸王茶姬', '沪上阿姨', '库迪', '茶百道', '古茗', '一点点', '咖啡', '奶茶', '饮品'], targets: ['饮品', '餐饮'] },
            { kws: ['早饭', '早餐', '包子', '豆浆', '油条', '煎饼'], targets: ['早餐', '餐饮'] },
            { kws: ['午饭', '午餐', '中餐', '工作餐'], targets: ['午餐', '餐饮'] },
            { kws: ['晚饭', '晚餐', '夜宵'], targets: ['晚餐', '餐饮'] },
            { kws: ['美团', '饿了么', '麦当劳', '肯德基', 'kfc', '汉堡', '必胜客', '海底捞', '火锅', '烧烤', '麻辣烫', '拉面', '米线', '沙县', '餐厅', '餐饮', '食堂', '盒马', '山姆', '叮咚', '买菜', '水果'], targets: ['午餐', '晚餐', '餐饮'] },
            { kws: ['滴滴', '高德', '花小猪', '曹操', 't3', '打车', '网约车', '出租车', '快车', '顺风车'], targets: ['打车', '交通'] },
            { kws: ['地铁', '公交', '高铁', '铁路', '12306', '单车', '哈啰', '青桔', '交通', '加油', '停车', 'etc'], targets: ['地铁公交', '交通'] },
            { kws: ['房租', '自如', '链家', '贝壳', '蛋壳', '公寓'], targets: ['房租', '居住'] },
            { kws: ['水电', '电费', '水费', '燃气', '物业', '宽带', '暖气'], targets: ['水电燃气', '居住'] },
            { kws: ['服饰', '优衣库', 'zara', '耐克', '阿迪', '鞋子', '衣服'], targets: ['服饰', '购物'] },
            { kws: ['淘宝', '天猫', '京东', '拼多多', '唯品会', '得物', '超市', '便利店', '711', '罗森', '全家', '屈臣氏', '名创优品', '日用', '百货', '纸巾'], targets: ['日用百货', '购物'] },
            { kws: ['爱奇艺', '腾讯视频', '优酷', 'b站', '哔哩哔哩', '网易云', 'qq音乐', '百度网盘', '会员', 'vip', 'icloud'], targets: ['会员订阅', '娱乐'] },
            { kws: ['猫眼', '淘票票', '电影', '演出', '演唱会', 'steam', '游戏'], targets: ['影音演出', '娱乐'] }
          ]
        : [
            { kws: ['基本工资', '工资', '薪资', '发薪'], targets: ['基本工资', '工资薪金'] },
            { kws: ['奖金', '年终奖', '绩效', '分红'], targets: ['奖金', '工资薪金'] },
            { kws: ['理财', '利息', '基金', '余额宝', '收益'], targets: ['理财收益', '副业理财'] },
            { kws: ['兼职', '外快', '稿费', '副业'], targets: ['兼职', '副业理财'] }
          ];

      for (const entry of dict) {
        if (entry.kws.some((k) => noteLower.includes(k) || textLower.includes(k))) {
          const cid = findCatByNames(entry.targets);
          if (cid) {
            matchedCategoryId = cid;
            matchedBy = 'builtin';
            break;
          }
        }
      }
    }

    // Priority 4: fallback
    if (!matchedCategoryId && catsOfType.length > 0) {
      const otherCat = catsOfType.find((c) => c.name.includes('其他'));
      matchedCategoryId = otherCat ? otherCat.id : catsOfType[0].id;
      matchedBy = 'fallback';
    }

    return {
      type,
      amount: bestAmount,
      date: parsedDate,
      categoryId: matchedCategoryId,
      note,
      rawText: text,
      matchedBy
    };
  }

  // ==================== Transactions ====================

  function validateTransactionInput(data, input) {
    const type = input && input.type;
    if (type !== 'expense' && type !== 'income') {
      return { ok: false, error: '收支类型无效' };
    }
    const amount = round2(input.amount);
    if (!(amount > 0)) {
      return { ok: false, error: '金额必须大于 0' };
    }
    const date = String(input.date || '');
    if (!parseDateParts(date)) {
      return { ok: false, error: '日期格式无效，应为 YYYY-MM-DD' };
    }
    const cat = getCategoryById(data.categories, input.categoryId);
    if (!cat) {
      return { ok: false, error: '请选择有效的分类' };
    }
    if (cat.type !== type) {
      return { ok: false, error: '所选分类与收支类型不匹配' };
    }
    return {
      ok: true,
      normalized: {
        type,
        amount,
        date,
        categoryId: cat.id,
        categoryNameSnapshot: getCategoryPathLabel(data.categories, cat.id),
        note: String(input.note || '').trim(),
        includeInBudget: type === 'expense' ? input.includeInBudget !== false : true
      }
    };
  }

  function addTransaction(data, input) {
    const res = validateTransactionInput(data, input);
    if (!res.ok) return res;
    const tx = {
      id: genId('tx'),
      ...res.normalized,
      recurringTaskId: input.recurringTaskId || null,
      isAutoGenerated: Boolean(input.isAutoGenerated),
      createdAt: input.createdAt || getTodayStr()
    };
    data.transactions.push(tx);
    return { ok: true, transaction: tx };
  }

  function updateTransaction(data, id, patch) {
    const tx = data.transactions.find((t) => t.id === id);
    if (!tx) return { ok: false, error: '账单记录不存在' };
    const merged = {
      type: patch.type !== undefined ? patch.type : tx.type,
      amount: patch.amount !== undefined ? patch.amount : tx.amount,
      date: patch.date !== undefined ? patch.date : tx.date,
      categoryId: patch.categoryId !== undefined ? patch.categoryId : tx.categoryId,
      note: patch.note !== undefined ? patch.note : tx.note,
      includeInBudget: patch.includeInBudget !== undefined ? patch.includeInBudget : tx.includeInBudget
    };
    const res = validateTransactionInput(data, merged);
    if (!res.ok) return res;
    Object.assign(tx, res.normalized);
    return { ok: true, transaction: tx };
  }

  function deleteTransaction(data, id) {
    const idx = data.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return { ok: false, error: '账单记录不存在' };
    data.transactions.splice(idx, 1);
    return { ok: true };
  }

  function getRangeExpenseTotal(data, startDate, endDate) {
    let sum = 0;
    for (const tx of data.transactions || []) {
      if (
        tx.type === 'expense' &&
        tx.includeInBudget !== false &&
        tx.date >= startDate &&
        tx.date <= endDate
      ) {
        sum = round2(sum + tx.amount);
      }
    }
    return sum;
  }

  function getRangeCategorySpentMap(data, startDate, endDate) {
    const map = {};
    for (const tx of data.transactions || []) {
      if (
        tx.type === 'expense' &&
        tx.includeInBudget !== false &&
        tx.date >= startDate &&
        tx.date <= endDate
      ) {
        const rootId = getRootCategoryId(data.categories, tx.categoryId);
        if (!rootId) continue;
        map[rootId] = round2((map[rootId] || 0) + tx.amount);
      }
    }
    return map;
  }

  function getMonthExpenseTotal(data, monthStr) {
    const mp = parseMonthParts(monthStr);
    if (!mp) return 0;
    const startDate = formatDateParts(mp.year, mp.month, 1);
    const endDate = formatDateParts(mp.year, mp.month, getDaysInMonth(mp.year, mp.month));
    return getRangeExpenseTotal(data, startDate, endDate);
  }

  function getMonthCategorySpentMap(data, monthStr) {
    const mp = parseMonthParts(monthStr);
    if (!mp) return {};
    const startDate = formatDateParts(mp.year, mp.month, 1);
    const endDate = formatDateParts(mp.year, mp.month, getDaysInMonth(mp.year, mp.month));
    return getRangeCategorySpentMap(data, startDate, endDate);
  }

  // ==================== Multi-Level Budget System ====================

  function setBudgetStartDay(data, day) {
    const parsed = parseInt(day, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 28) {
      return { ok: false, error: '月起算日必须在 1 至 28 日之间' };
    }
    if (!data.settings || typeof data.settings !== 'object') {
      data.settings = {};
    }
    data.settings.budgetStartDay = parsed;
    return { ok: true, budgetStartDay: parsed };
  }

  function getBudgetPeriodRange(data, monthStr) {
    const mp = parseMonthParts(monthStr);
    if (!mp) throw new Error(`Invalid month string: ${monthStr}`);
    const cfg = data.budgets && data.budgets[monthStr];
    if (
      cfg &&
      parseDateParts(cfg.startDate) &&
      parseDateParts(cfg.endDate) &&
      compareDate(cfg.startDate, cfg.endDate) <= 0
    ) {
      return {
        startDate: cfg.startDate,
        endDate: cfg.endDate,
        totalDays: diffDaysInclusive(cfg.startDate, cfg.endDate),
        isCustomRange: true,
        source: 'month'
      };
    }

    const rawDay = data.settings && data.settings.budgetStartDay;
    const startDay = Math.min(28, Math.max(1, parseInt(rawDay, 10) || 1));
    if (startDay === 1) {
      const lastDay = getDaysInMonth(mp.year, mp.month);
      const startDate = formatDateParts(mp.year, mp.month, 1);
      const endDate = formatDateParts(mp.year, mp.month, lastDay);
      return {
        startDate,
        endDate,
        totalDays: lastDay,
        isCustomRange: false,
        source: 'default'
      };
    }

    const startDate = formatDateParts(mp.year, mp.month, startDay);
    const nextMonthStr = addMonths(monthStr, 1);
    const np = parseMonthParts(nextMonthStr);
    const endDate = addDays(formatDateParts(np.year, np.month, startDay), -1);
    return {
      startDate,
      endDate,
      totalDays: diffDaysInclusive(startDate, endDate),
      isCustomRange: true,
      source: 'global'
    };
  }

  function findBudgetMonthForDate(data, dateStr) {
    if (!parseDateParts(dateStr)) return getTodayStr().slice(0, 7);
    const curM = dateStr.slice(0, 7);
    const candidates = [curM, getPrevMonth(curM), addMonths(curM, 1)];
    for (const m of candidates) {
      const r = getBudgetPeriodRange(data, m);
      if (compareDate(dateStr, r.startDate) >= 0 && compareDate(dateStr, r.endDate) <= 0) {
        return m;
      }
    }
    return curM;
  }

  function ensureMonthBudgetRecord(data, monthStr) {
    if (!data.budgets) data.budgets = {};
    if (!data.budgets[monthStr]) {
      data.budgets[monthStr] = {
        month: monthStr,
        totalAmount: 0,
        carryoverEnabled: false,
        categoryBudgets: {}
      };
    }
    return data.budgets[monthStr];
  }

  function setMonthBudget(data, monthStr, input, todayStr) {
    const mp = parseMonthParts(monthStr);
    if (!mp) return { ok: false, error: '月份格式无效' };
    const allowedYears = getAllowedYears(todayStr);
    if (!allowedYears.includes(mp.year)) {
      return { ok: false, error: `仅支持设置最近 3 个自然年（${allowedYears[0]}-${allowedYears[2]}）的预算` };
    }
    const existing = data.budgets && data.budgets[monthStr];
    const totalAmount = input && input.totalAmount !== undefined
      ? round2(input.totalAmount)
      : (existing ? round2(existing.totalAmount) : 0);

    if (totalAmount < 0 || Number.isNaN(Number(input && input.totalAmount !== undefined ? input.totalAmount : totalAmount))) {
      return { ok: false, error: '月总预算不能为负数' };
    }

    const carryoverEnabled = input && input.carryoverEnabled !== undefined
      ? Boolean(input.carryoverEnabled)
      : (existing ? Boolean(existing.carryoverEnabled) : false);

    let rangeAction = 'keep';
    let nextStartDate = '';
    let nextEndDate = '';
    if (input && input.resetRange === true) {
      rangeAction = 'clear';
    } else if (input && (input.startDate !== undefined || input.endDate !== undefined)) {
      nextStartDate = String(input.startDate || '').trim();
      nextEndDate = String(input.endDate || '').trim();
      if (!nextStartDate && !nextEndDate) {
        rangeAction = 'clear';
      } else {
        if (!parseDateParts(nextStartDate) || !parseDateParts(nextEndDate)) {
          return { ok: false, error: '请同时填写有效的开始日期和结束日期' };
        }
        if (compareDate(nextStartDate, nextEndDate) > 0) {
          return { ok: false, error: '结束日期不能早于开始日期' };
        }
        if (diffDaysInclusive(nextStartDate, nextEndDate) > 62) {
          return { ok: false, error: '单期预算跨度不能超过 62 天' };
        }
        rangeAction = 'set';
      }
    }

    const record = ensureMonthBudgetRecord(data, monthStr);
    record.totalAmount = totalAmount;
    record.carryoverEnabled = carryoverEnabled;
    if (!record.categoryBudgets) record.categoryBudgets = {};

    if (rangeAction === 'clear') {
      delete record.startDate;
      delete record.endDate;
    } else if (rangeAction === 'set') {
      record.startDate = nextStartDate;
      record.endDate = nextEndDate;
    }

    return { ok: true, budget: record };
  }

  function setCategoryBudget(data, monthStr, rootCategoryId, amount, options, todayStr) {
    const mp = parseMonthParts(monthStr);
    if (!mp) return { ok: false, error: '月份格式无效' };
    const allowedYears = getAllowedYears(todayStr);
    if (!allowedYears.includes(mp.year)) {
      return { ok: false, error: `仅支持设置最近 3 个自然年（${allowedYears[0]}-${allowedYears[2]}）的预算` };
    }
    const cat = getCategoryById(data.categories, rootCategoryId);
    if (!cat || cat.type !== 'expense' || cat.parentId !== null) {
      return { ok: false, error: '分类预算必须绑定到一级支出分类' };
    }
    const amt = round2(amount);
    if (!(amt > 0)) {
      return { ok: false, error: '分类预算金额必须大于 0' };
    }

    const opts = options || {};
    const record = ensureMonthBudgetRecord(data, monthStr);
    const nextCatBudgets = { ...(record.categoryBudgets || {}), [rootCategoryId]: amt };
    const categorySum = round2(Object.values(nextCatBudgets).reduce((a, b) => a + b, 0));

    if (categorySum > record.totalAmount) {
      if (!opts.autoRaiseTotal) {
        return {
          ok: false,
          needRaiseTotal: true,
          categorySum,
          currentTotal: record.totalAmount,
          error: `分类预算之和（¥${categorySum}）高于月总预算（¥${record.totalAmount}）`
        };
      }
      record.totalAmount = categorySum;
    }

    record.categoryBudgets = nextCatBudgets;
    return { ok: true, budget: record, categorySum };
  }

  function deleteCategoryBudget(data, monthStr, rootCategoryId) {
    const record = data.budgets && data.budgets[monthStr];
    if (!record || !record.categoryBudgets || record.categoryBudgets[rootCategoryId] === undefined) {
      return { ok: false, error: '该分类未设置预算' };
    }
    delete record.categoryBudgets[rootCategoryId];
    return { ok: true };
  }

  function calculateMonthBudget(data, monthStr, todayStr) {
    const today = todayStr || getTodayStr();
    const mp = parseMonthParts(monthStr);
    if (!mp) throw new Error(`Invalid month string: ${monthStr}`);

    // Build carryover chain backward up to 36 months while carryoverEnabled && prev month configured (totalAmount > 0)
    const chain = [monthStr];
    let cursor = monthStr;
    for (let i = 0; i < 36; i++) {
      const curCfg = data.budgets && data.budgets[cursor];
      if (!curCfg || !curCfg.carryoverEnabled) break;
      const prev = getPrevMonth(cursor);
      const prevCfg = data.budgets && data.budgets[prev];
      if (!prevCfg || !(prevCfg.totalAmount > 0)) break;
      chain.unshift(prev);
      cursor = prev;
    }

    let prevEffective = 0;
    let prevSpent = 0;
    let carryoverAmount = 0;
    let rawEffectiveBudget = 0;

    for (let idx = 0; idx < chain.length; idx++) {
      const m = chain[idx];
      const cfg = (data.budgets && data.budgets[m]) || { totalAmount: 0, carryoverEnabled: false, categoryBudgets: {} };
      const base = round2(cfg.totalAmount || 0);
      const cAmount = (idx > 0 && cfg.carryoverEnabled) ? round2(prevEffective - prevSpent) : 0;
      const effective = round2(base + cAmount);
      const mRange = getBudgetPeriodRange(data, m);
      const spentInM = getRangeExpenseTotal(data, mRange.startDate, mRange.endDate);

      if (m === monthStr) {
        carryoverAmount = cAmount;
        rawEffectiveBudget = effective;
      }
      prevEffective = effective;
      prevSpent = spentInM;
    }

    const cfg = (data.budgets && data.budgets[monthStr]) || {
      month: monthStr,
      totalAmount: 0,
      carryoverEnabled: false,
      categoryBudgets: {}
    };
    const range = getBudgetPeriodRange(data, monthStr);
    const baseTotal = round2(cfg.totalAmount || 0);
    const hasTotalBudget = baseTotal > 0 || carryoverAmount !== 0;
    const spent = getRangeExpenseTotal(data, range.startDate, range.endDate);
    const remaining = round2(rawEffectiveBudget - spent);
    const isOverBudget = hasTotalBudget && remaining < 0;
    const usagePercent = rawEffectiveBudget > 0
      ? Math.round((spent / rawEffectiveBudget) * 1000) / 10
      : (spent > 0 ? 100 : 0);

    // Dynamic daily budget over [range.startDate, range.endDate]
    const totalDays = range.totalDays;
    let dailyMode = 'future';
    let remainingDays = totalDays;
    let spentBeforeToday = 0;
    let spentToday = 0;
    let todayQuota = 0;
    let todayRemaining = 0;
    let dailyAvgSpent = 0;
    let plannedDailyQuota = 0;

    if (compareDate(today, range.startDate) >= 0 && compareDate(today, range.endDate) <= 0) {
      dailyMode = 'current';
      remainingDays = diffDaysInclusive(today, range.endDate);
      for (const tx of data.transactions || []) {
        if (
          tx.type === 'expense' &&
          tx.includeInBudget !== false &&
          tx.date >= range.startDate &&
          tx.date <= range.endDate
        ) {
          if (tx.date < today) {
            spentBeforeToday = round2(spentBeforeToday + tx.amount);
          } else if (tx.date === today) {
            spentToday = round2(spentToday + tx.amount);
          }
        }
      }
      const availableBeforeToday = round2(rawEffectiveBudget - spentBeforeToday);
      todayQuota = availableBeforeToday > 0 ? round2(availableBeforeToday / remainingDays) : 0;
      todayRemaining = round2(todayQuota - spentToday);
    } else if (compareDate(today, range.endDate) > 0) {
      dailyMode = 'past';
      remainingDays = 0;
      dailyAvgSpent = round2(spent / totalDays);
    } else {
      dailyMode = 'future';
      remainingDays = totalDays;
      plannedDailyQuota = rawEffectiveBudget > 0 ? round2(rawEffectiveBudget / totalDays) : 0;
    }

    // Category budgets & spent
    const catSpentMap = getRangeCategorySpentMap(data, range.startDate, range.endDate);
    const catBudgets = cfg.categoryBudgets || {};
    const categoryItems = [];
    let categoryBudgetSum = 0;

    for (const [catId, amt] of Object.entries(catBudgets)) {
      const cat = getCategoryById(data.categories, catId);
      if (!cat) continue;
      const budgetAmount = round2(amt);
      const catSpent = round2(catSpentMap[catId] || 0);
      const catRem = round2(budgetAmount - catSpent);
      const catPct = budgetAmount > 0 ? Math.round((catSpent / budgetAmount) * 1000) / 10 : 0;
      categoryBudgetSum = round2(categoryBudgetSum + budgetAmount);
      categoryItems.push({
        categoryId: catId,
        name: cat.name,
        icon: cat.icon,
        budgetAmount,
        spent: catSpent,
        remaining: catRem,
        percent: catPct,
        isOver: catRem < 0
      });
    }

    // Also compute unbudgeted root categories with spending for insight
    const unbudgetedItems = [];
    for (const [rootId, catSpent] of Object.entries(catSpentMap)) {
      if (catBudgets[rootId] === undefined) {
        const cat = getCategoryById(data.categories, rootId);
        unbudgetedItems.push({
          categoryId: rootId,
          name: cat ? cat.name : '已删除分类',
          icon: cat ? cat.icon : '📦',
          spent: round2(catSpent)
        });
      }
    }

    return {
      month: monthStr,
      startDate: range.startDate,
      endDate: range.endDate,
      totalDays,
      isCustomRange: range.isCustomRange,
      rangeSource: range.source,
      baseTotal,
      carryoverEnabled: Boolean(cfg.carryoverEnabled),
      carryoverAmount,
      rawEffectiveBudget,
      hasTotalBudget,
      spent,
      remaining,
      isOverBudget,
      usagePercent,
      daysInMonth: totalDays,
      dailyMode,
      remainingDays,
      spentBeforeToday,
      spentToday,
      todayQuota,
      todayRemaining,
      dailyAvgSpent,
      plannedDailyQuota,
      categoryBudgetSum,
      categoryItems,
      unbudgetedItems
    };
  }

  function buildBudgetCalendar(data, monthStr, todayStr) {
    const today = todayStr || getTodayStr();
    const summary = calculateMonthBudget(data, monthStr, today);
    const { startDate, endDate, totalDays, rawEffectiveBudget, hasTotalBudget, dailyMode } = summary;

    const dayTxMap = {};
    const daySpentMap = {};
    for (const tx of data.transactions || []) {
      if (
        tx.type === 'expense' &&
        tx.includeInBudget !== false &&
        tx.date >= startDate &&
        tx.date <= endDate
      ) {
        if (!dayTxMap[tx.date]) dayTxMap[tx.date] = [];
        dayTxMap[tx.date].push(tx);
        daySpentMap[tx.date] = round2((daySpentMap[tx.date] || 0) + tx.amount);
      }
    }

    let projectedFutureDaily = 0;
    if (dailyMode === 'future') {
      projectedFutureDaily = rawEffectiveBudget > 0 ? round2(rawEffectiveBudget / totalDays) : 0;
    } else if (dailyMode === 'current' && compareDate(today, endDate) < 0) {
      const spentUpToToday = getRangeExpenseTotal(data, startDate, today);
      const futureDays = diffDaysInclusive(addDays(today, 1), endDate);
      const remainingAfterToday = round2(rawEffectiveBudget - spentUpToToday);
      projectedFutureDaily = remainingAfterToday > 0 ? round2(remainingAfterToday / futureDays) : 0;
    }

    const days = [];
    let cumSpent = 0;
    for (let dayIndex = 0; dayIndex < totalDays; dayIndex++) {
      const d = addDays(startDate, dayIndex);
      const dp = parseDateParts(d);
      const spent = round2(daySpentMap[d] || 0);
      const isToday = d === today;
      const isPast = d < today;
      const isFuture = d > today;

      let quota = 0;
      let remaining = 0;
      let status = 'unset';

      if (!isFuture) {
        const remDaysFromD = totalDays - dayIndex;
        const availBeforeD = round2(rawEffectiveBudget - cumSpent);
        quota = availBeforeD > 0 ? round2(availBeforeD / remDaysFromD) : 0;
        remaining = round2(quota - spent);
        if (!hasTotalBudget) {
          status = 'unset';
        } else if (remaining < 0) {
          status = 'over';
        } else if (spent === 0) {
          status = 'zero';
        } else {
          status = 'ok';
        }
        cumSpent = round2(cumSpent + spent);
      } else {
        quota = projectedFutureDaily;
        remaining = round2(quota - spent);
        if (!hasTotalBudget) {
          status = 'unset';
        } else if (spent > 0 && remaining < 0) {
          status = 'over';
        } else {
          status = 'future';
        }
      }

      days.push({
        date: d,
        dayOfMonth: dp.day,
        monthNum: dp.month,
        isFirstOfMonth: dp.day === 1,
        isToday,
        isPast,
        isFuture,
        weekday: getIsoWeekday(d),
        quota,
        spent,
        remaining,
        status,
        transactions: dayTxMap[d] || []
      });
    }

    const leadingEmptyCount = getIsoWeekday(startDate) - 1;
    const trailingEmptyCount = (7 - ((leadingEmptyCount + totalDays) % 7)) % 7;

    return {
      month: monthStr,
      startDate,
      endDate,
      totalDays,
      effectiveBudget: rawEffectiveBudget,
      hasTotalBudget,
      dailyMode,
      projectedFutureDaily,
      leadingEmptyCount,
      trailingEmptyCount,
      days
    };
  }

  function getYearBudgetSummary(data, year, todayStr) {
    const allowedYears = getAllowedYears(todayStr);
    if (!allowedYears.includes(year)) {
      throw new Error(`仅支持查看最近 3 个自然年（${allowedYears[0]}-${allowedYears[2]}）`);
    }
    const months = [];
    let totalBase = 0;
    let totalEffective = 0;
    let totalSpent = 0;
    let configuredMonths = 0;

    for (let m = 1; m <= 12; m++) {
      const monthStr = formatMonthParts(year, m);
      const summary = calculateMonthBudget(data, monthStr, todayStr);
      months.push(summary);
      if (summary.baseTotal > 0) configuredMonths += 1;
      totalBase = round2(totalBase + summary.baseTotal);
      totalEffective = round2(totalEffective + (summary.hasTotalBudget ? summary.rawEffectiveBudget : 0));
      totalSpent = round2(totalSpent + summary.spent);
    }

    return {
      year,
      allowedYears,
      months,
      totalBase,
      totalEffective,
      totalSpent,
      configuredMonths
    };
  }

  // ==================== Recurring / Scheduled Transactions ====================

  function computeNextRunDate(task, afterDateStr) {
    const interval = Math.max(1, parseInt(task.interval, 10) || 1);
    const freq = task.frequency;

    if (freq === 'daily') {
      return addDays(afterDateStr, interval);
    }

    if (freq === 'weekly') {
      const targetDow = Math.min(7, Math.max(1, parseInt(task.dayOfWeek, 10) || getIsoWeekday(afterDateStr)));
      const curDow = getIsoWeekday(afterDateStr);
      // Move to target weekday in the week that is `interval` weeks later
      const deltaToWeekStart = -(curDow - 1);
      const mondayOfAfter = addDays(afterDateStr, deltaToWeekStart);
      const targetMonday = addDays(mondayOfAfter, interval * 7);
      const candidate = addDays(targetMonday, targetDow - 1);
      // If somehow <= afterDateStr (e.g., interval=0 prevented above), bump 7
      return compareDate(candidate, afterDateStr) > 0 ? candidate : addDays(candidate, 7);
    }

    if (freq === 'monthly') {
      const desiredDay = Math.min(31, Math.max(1, parseInt(task.dayOfMonth, 10) || 1));
      const nextMonth = addMonths(afterDateStr.slice(0, 7), interval);
      const np = parseMonthParts(nextMonth);
      const maxD = getDaysInMonth(np.year, np.month);
      return formatDateParts(np.year, np.month, Math.min(desiredDay, maxD));
    }

    if (freq === 'yearly') {
      const p = parseDateParts(afterDateStr);
      const targetMonth = Math.min(12, Math.max(1, parseInt(task.monthOfYear, 10) || p.month));
      const desiredDay = Math.min(31, Math.max(1, parseInt(task.dayOfMonth, 10) || p.day));
      const nextYear = p.year + interval;
      const maxD = getDaysInMonth(nextYear, targetMonth);
      return formatDateParts(nextYear, targetMonth, Math.min(desiredDay, maxD));
    }

    throw new Error(`Unsupported frequency: ${freq}`);
  }

  function computeFirstRunDateOnOrAfter(task, fromDateStr) {
    const baseline = compareDate(task.startDate, fromDateStr) >= 0 ? task.startDate : fromDateStr;
    const freq = task.frequency;
    const interval = Math.max(1, parseInt(task.interval, 10) || 1);

    if (freq === 'daily') {
      return baseline;
    }

    if (freq === 'weekly') {
      const targetDow = Math.min(7, Math.max(1, parseInt(task.dayOfWeek, 10) || getIsoWeekday(baseline)));
      const curDow = getIsoWeekday(baseline);
      const diff = (targetDow - curDow + 7) % 7;
      return addDays(baseline, diff);
    }

    if (freq === 'monthly') {
      const desiredDay = Math.min(31, Math.max(1, parseInt(task.dayOfMonth, 10) || 1));
      const p = parseDateParts(baseline);
      const maxCur = getDaysInMonth(p.year, p.month);
      const curCandidate = formatDateParts(p.year, p.month, Math.min(desiredDay, maxCur));
      if (compareDate(curCandidate, baseline) >= 0) {
        return curCandidate;
      }
      const nextMonth = addMonths(baseline.slice(0, 7), interval);
      const np = parseMonthParts(nextMonth);
      return formatDateParts(np.year, np.month, Math.min(desiredDay, getDaysInMonth(np.year, np.month)));
    }

    if (freq === 'yearly') {
      const p = parseDateParts(baseline);
      const targetMonth = Math.min(12, Math.max(1, parseInt(task.monthOfYear, 10) || p.month));
      const desiredDay = Math.min(31, Math.max(1, parseInt(task.dayOfMonth, 10) || p.day));
      const candidateThisYear = formatDateParts(p.year, targetMonth, Math.min(desiredDay, getDaysInMonth(p.year, targetMonth)));
      if (compareDate(candidateThisYear, baseline) >= 0) {
        return candidateThisYear;
      }
      const nextYear = p.year + interval;
      return formatDateParts(nextYear, targetMonth, Math.min(desiredDay, getDaysInMonth(nextYear, targetMonth)));
    }

    throw new Error(`Unsupported frequency: ${freq}`);
  }

  function validateRecurringInput(data, input) {
    const title = String((input && input.title) || '').trim();
    if (!title) return { ok: false, error: '任务名称不能为空' };

    const type = input.type;
    if (type !== 'expense' && type !== 'income') return { ok: false, error: '收支类型无效' };

    const amount = round2(input.amount);
    if (!(amount > 0)) return { ok: false, error: '金额必须大于 0' };

    const cat = getCategoryById(data.categories, input.categoryId);
    if (!cat) return { ok: false, error: '请选择有效分类' };
    if (cat.type !== type) return { ok: false, error: '所选分类与收支类型不匹配' };

    const frequency = input.frequency;
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency)) {
      return { ok: false, error: '周期类型无效' };
    }
    const interval = Math.max(1, parseInt(input.interval, 10) || 1);
    const startDate = String(input.startDate || '');
    if (!parseDateParts(startDate)) return { ok: false, error: '开始日期格式无效' };

    const endDate = input.endDate ? String(input.endDate) : '';
    if (endDate) {
      if (!parseDateParts(endDate)) return { ok: false, error: '结束日期格式无效' };
      if (compareDate(endDate, startDate) < 0) return { ok: false, error: '结束日期不能早于开始日期' };
    }

    const startParts = parseDateParts(startDate);
    const dayOfMonth = Math.min(31, Math.max(1, parseInt(input.dayOfMonth, 10) || startParts.day));
    const dayOfWeek = Math.min(7, Math.max(1, parseInt(input.dayOfWeek, 10) || getIsoWeekday(startDate)));
    const monthOfYear = Math.min(12, Math.max(1, parseInt(input.monthOfYear, 10) || startParts.month));

    return {
      ok: true,
      normalized: {
        title,
        type,
        amount,
        categoryId: cat.id,
        categoryNameSnapshot: getCategoryPathLabel(data.categories, cat.id),
        note: String(input.note || '').trim(),
        frequency,
        interval,
        dayOfMonth,
        dayOfWeek,
        monthOfYear,
        startDate,
        endDate
      }
    };
  }

  function addRecurringTask(data, input, todayStr) {
    const res = validateRecurringInput(data, input);
    if (!res.ok) return res;

    const today = todayStr || getTodayStr();
    const status = input.status === 'paused' ? 'paused' : 'active';
    const task = {
      id: genId('rec'),
      ...res.normalized,
      status,
      lastGeneratedDate: '',
      nextRunDate: '',
      executedCount: 0,
      categoryMissing: false,
      createdAt: today
    };
    task.nextRunDate = computeFirstRunDateOnOrAfter(task, task.startDate);
    if (task.endDate && compareDate(task.nextRunDate, task.endDate) > 0) {
      task.nextRunDate = '';
    }
    data.recurringTasks.push(task);

    let generated = [];
    if (status === 'active') {
      const runRes = runDueRecurringTasks(data, today);
      generated = runRes.generated.filter((tx) => tx.recurringTaskId === task.id);
    }
    return { ok: true, task, generated };
  }

  function updateRecurringTask(data, id, patch, todayStr) {
    const task = data.recurringTasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: '定时任务不存在' };

    const merged = {
      title: patch.title !== undefined ? patch.title : task.title,
      type: patch.type !== undefined ? patch.type : task.type,
      amount: patch.amount !== undefined ? patch.amount : task.amount,
      categoryId: patch.categoryId !== undefined ? patch.categoryId : task.categoryId,
      note: patch.note !== undefined ? patch.note : task.note,
      frequency: patch.frequency !== undefined ? patch.frequency : task.frequency,
      interval: patch.interval !== undefined ? patch.interval : task.interval,
      dayOfMonth: patch.dayOfMonth !== undefined ? patch.dayOfMonth : task.dayOfMonth,
      dayOfWeek: patch.dayOfWeek !== undefined ? patch.dayOfWeek : task.dayOfWeek,
      monthOfYear: patch.monthOfYear !== undefined ? patch.monthOfYear : task.monthOfYear,
      startDate: patch.startDate !== undefined ? patch.startDate : task.startDate,
      endDate: patch.endDate !== undefined ? patch.endDate : task.endDate
    };
    const res = validateRecurringInput(data, merged);
    if (!res.ok) return res;

    Object.assign(task, res.normalized);
    task.categoryMissing = false;

    const today = todayStr || getTodayStr();
    const minFrom = task.lastGeneratedDate
      ? computeNextRunDate(task, task.lastGeneratedDate)
      : task.startDate;
    task.nextRunDate = computeFirstRunDateOnOrAfter(task, minFrom);
    if (task.endDate && compareDate(task.nextRunDate, task.endDate) > 0) {
      task.nextRunDate = '';
    }

    if (task.status === 'active') {
      runDueRecurringTasks(data, today);
    }
    return { ok: true, task };
  }

  function runDueRecurringTasks(data, todayStr) {
    const today = todayStr || getTodayStr();
    const generated = [];

    for (const task of data.recurringTasks || []) {
      if (task.status !== 'active' || task.categoryMissing) continue;
      const cat = getCategoryById(data.categories, task.categoryId);
      if (!cat) {
        task.status = 'paused';
        task.categoryMissing = true;
        continue;
      }

      if (!task.nextRunDate) {
        const minFrom = task.lastGeneratedDate
          ? computeNextRunDate(task, task.lastGeneratedDate)
          : task.startDate;
        task.nextRunDate = computeFirstRunDateOnOrAfter(task, minFrom);
      }

      const maxCutoff = task.endDate && compareDate(task.endDate, today) < 0
        ? task.endDate
        : today;

      let guard = 0;
      while (task.nextRunDate && compareDate(task.nextRunDate, maxCutoff) <= 0 && guard < 1000) {
        guard += 1;
        const runDate = task.nextRunDate;
        const alreadyExists = data.transactions.some(
          (tx) => tx.recurringTaskId === task.id && tx.date === runDate
        );

        if (!alreadyExists) {
          const tx = {
            id: genId('tx'),
            type: task.type,
            amount: round2(task.amount),
            date: runDate,
            categoryId: task.categoryId,
            categoryNameSnapshot: getCategoryPathLabel(data.categories, task.categoryId, task.categoryNameSnapshot),
            note: task.note || task.title,
            includeInBudget: true,
            recurringTaskId: task.id,
            isAutoGenerated: true,
            createdAt: today
          };
          data.transactions.push(tx);
          generated.push(tx);
          task.executedCount = (task.executedCount || 0) + 1;
        }

        task.lastGeneratedDate = runDate;
        const nextDate = computeNextRunDate(task, runDate);
        if (task.endDate && compareDate(nextDate, task.endDate) > 0) {
          task.nextRunDate = '';
          task.status = 'paused';
          break;
        }
        task.nextRunDate = nextDate;
      }
    }

    return { ok: true, count: generated.length, generated };
  }

  function pauseRecurringTask(data, id) {
    const task = data.recurringTasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: '定时任务不存在' };
    task.status = 'paused';
    return { ok: true, task };
  }

  function resumeRecurringTask(data, id, todayStr) {
    const task = data.recurringTasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: '定时任务不存在' };

    const cat = getCategoryById(data.categories, task.categoryId);
    if (!cat || task.categoryMissing) {
      return { ok: false, error: '该任务关联的分类已被删除，请先编辑任务并重新选择分类后再重启' };
    }

    const today = todayStr || getTodayStr();
    if (task.endDate && compareDate(today, task.endDate) > 0) {
      return { ok: false, error: '任务已超过结束日期，请延长结束日期后再重启' };
    }

    task.status = 'active';
    // Recompute nextRunDate starting from today so paused periods are NOT backfilled
    let nextDate = computeFirstRunDateOnOrAfter(task, today);
    if (task.lastGeneratedDate === nextDate) {
      nextDate = computeNextRunDate(task, nextDate);
    }
    if (task.endDate && compareDate(nextDate, task.endDate) > 0) {
      task.nextRunDate = '';
      task.status = 'paused';
      return { ok: true, task, generated: [] };
    }
    task.nextRunDate = nextDate;
    const runRes = runDueRecurringTasks(data, today);
    const generated = runRes.generated.filter((tx) => tx.recurringTaskId === task.id);
    return { ok: true, task, generated };
  }

  function triggerRecurringTaskNow(data, id, todayStr) {
    const task = data.recurringTasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: '定时任务不存在' };
    const cat = getCategoryById(data.categories, task.categoryId);
    if (!cat) {
      return { ok: false, error: '该任务关联的分类已不存在，请先编辑任务重选分类' };
    }
    const today = todayStr || getTodayStr();
    const tx = {
      id: genId('tx'),
      type: task.type,
      amount: round2(task.amount),
      date: today,
      categoryId: task.categoryId,
      categoryNameSnapshot: getCategoryPathLabel(data.categories, task.categoryId, task.categoryNameSnapshot),
      note: task.note || `${task.title}（手动执行）`,
      includeInBudget: true,
      recurringTaskId: task.id,
      isAutoGenerated: true,
      createdAt: today
    };
    data.transactions.push(tx);
    task.executedCount = (task.executedCount || 0) + 1;
    task.lastGeneratedDate = today;
    return { ok: true, transaction: tx, task };
  }

  function deleteRecurringTask(data, id) {
    const idx = data.recurringTasks.findIndex((t) => t.id === id);
    if (idx === -1) return { ok: false, error: '定时任务不存在' };
    const [removed] = data.recurringTasks.splice(idx, 1);
    // Explicitly preserve all historical transactions in data.transactions
    return { ok: true, removed };
  }

  // ==================== JSON Backup Export / Import ====================

  function exportDataJson(data) {
    const rawStartDay = data.settings && data.settings.budgetStartDay;
    const budgetStartDay = Math.min(28, Math.max(1, parseInt(rawStartDay, 10) || 1));
    const categoryRules = sanitizeCategoryRules(data.settings && data.settings.categoryRules);
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      exportedAt: new Date().toISOString(),
      settings: { budgetStartDay, categoryRules },
      categories: data.categories || [],
      transactions: data.transactions || [],
      budgets: data.budgets || {},
      recurringTasks: data.recurringTasks || []
    };
    return JSON.stringify(payload, null, 2);
  }

  function importDataJson(jsonStr) {
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      return { ok: false, error: 'JSON 解析失败，请检查文件格式是否正确' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON 根节点必须是对象' };
    }
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.recurringTasks)) {
      return { ok: false, error: '备份文件缺少 categories / transactions / recurringTasks 数组字段' };
    }
    if (!parsed.budgets || typeof parsed.budgets !== 'object' || Array.isArray(parsed.budgets)) {
      return { ok: false, error: '备份文件缺少有效的 budgets 对象字段' };
    }
    const rawStartDay = parsed.settings && parsed.settings.budgetStartDay;
    const budgetStartDay = Math.min(28, Math.max(1, parseInt(rawStartDay, 10) || 1));
    const categoryRules = sanitizeCategoryRules(parsed.settings && parsed.settings.categoryRules);
    const normalized = {
      schemaVersion: parsed.schemaVersion || SCHEMA_VERSION,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      settings: { budgetStartDay, categoryRules },
      categories: parsed.categories,
      transactions: parsed.transactions,
      budgets: parsed.budgets,
      recurringTasks: parsed.recurringTasks
    };
    return { ok: true, data: normalized };
  }

  return {
    SCHEMA_VERSION,
    round2,
    getTodayStr,
    parseDateParts,
    parseMonthParts,
    formatDateParts,
    formatMonthParts,
    getDaysInMonth,
    addMonths,
    getPrevMonth,
    compareDate,
    addDays,
    getIsoWeekday,
    diffDaysInclusive,
    getAllowedYears,
    cloneData,
    createDefaultData,
    getCategoryById,
    getCategoryTree,
    getCategoryPathLabel,
    getRootCategoryId,
    addCategory,
    updateCategory,
    deleteCategory,
    addCategoryRule,
    deleteCategoryRule,
    parseQuickOrOcrText,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    getRangeExpenseTotal,
    getRangeCategorySpentMap,
    getMonthExpenseTotal,
    getMonthCategorySpentMap,
    setBudgetStartDay,
    getBudgetPeriodRange,
    findBudgetMonthForDate,
    setMonthBudget,
    setCategoryBudget,
    deleteCategoryBudget,
    calculateMonthBudget,
    buildBudgetCalendar,
    getYearBudgetSummary,
    computeNextRunDate,
    computeFirstRunDateOnOrAfter,
    addRecurringTask,
    updateRecurringTask,
    runDueRecurringTasks,
    pauseRecurringTask,
    resumeRecurringTask,
    triggerRecurringTaskNow,
    deleteRecurringTask,
    exportDataJson,
    importDataJson
  };
});
