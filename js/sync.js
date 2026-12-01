(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LedgerSync = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SYNC_STORAGE_KEY = 'ledger_web_sync_v1';
  const DEFAULT_FILENAME = 'kapi-lite-ledger.json';
  const GITHUB_API_BASE = 'https://api.github.com';

  function getDefaultSyncConfig() {
    return {
      token: '',
      gistId: '',
      filename: DEFAULT_FILENAME,
      autoSync: true,
      lastSyncAt: '',
      lastSyncStatus: ''
    };
  }

  function resolveStorage(storage) {
    if (storage) return storage;
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) {
      return null;
    }
    return null;
  }

  function normalizeSyncConfig(raw) {
    const def = getDefaultSyncConfig();
    if (!raw || typeof raw !== 'object') return def;
    return {
      token: typeof raw.token === 'string' ? raw.token.trim() : '',
      gistId: typeof raw.gistId === 'string' ? raw.gistId.trim() : '',
      filename: (typeof raw.filename === 'string' && raw.filename.trim()) ? raw.filename.trim() : DEFAULT_FILENAME,
      autoSync: Boolean(raw.autoSync),
      lastSyncAt: typeof raw.lastSyncAt === 'string' ? raw.lastSyncAt : '',
      lastSyncStatus: typeof raw.lastSyncStatus === 'string' ? raw.lastSyncStatus : ''
    };
  }

  function loadSyncConfig(storage) {
    const st = resolveStorage(storage);
    if (!st) return getDefaultSyncConfig();
    try {
      const raw = st.getItem(SYNC_STORAGE_KEY);
      if (!raw) return getDefaultSyncConfig();
      return normalizeSyncConfig(JSON.parse(raw));
    } catch (e) {
      return getDefaultSyncConfig();
    }
  }

  function saveSyncConfig(config, storage) {
    const normalized = normalizeSyncConfig(config);
    const st = resolveStorage(storage);
    if (!st) return normalized;
    try {
      st.setItem(SYNC_STORAGE_KEY, JSON.stringify(normalized));
    } catch (e) {
      console.warn('saveSyncConfig failed:', e);
    }
    return normalized;
  }

  function clearSyncConfig(storage) {
    const st = resolveStorage(storage);
    if (st) {
      try {
        st.removeItem(SYNC_STORAGE_KEY);
      } catch (e) {
        console.warn('clearSyncConfig failed:', e);
      }
    }
    return getDefaultSyncConfig();
  }

  function resolveFetch(fetchFn) {
    if (typeof fetchFn === 'function') return fetchFn;
    if (typeof fetch === 'function') return fetch;
    return null;
  }

  function mapHttpError(status, detail) {
    if (status === 401) return 'GitHub Token 无效或已过期，请检查是否勾选 gist 权限';
    if (status === 403) return 'GitHub 拒绝访问或触发频率限制，请检查 Token 权限';
    if (status === 404) return '未找到对应的 Gist，请检查 Gist ID 是否正确或是否有权访问';
    if (status === 422) return `GitHub 参数校验失败${detail ? '：' + detail : ''}`;
    return `GitHub 请求失败（HTTP ${status}）${detail ? '：' + detail : ''}`;
  }

  function buildHeaders(token) {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    };
  }

  async function safeParseJson(res) {
    try {
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  async function pushToGist(config, data, core, fetchFn, options) {
    const cfg = normalizeSyncConfig(config);
    if (!cfg.token) {
      return { ok: false, error: '请先填写 GitHub Personal Access Token（需勾选 gist 权限）' };
    }
    const f = resolveFetch(fetchFn);
    if (!f) {
      return { ok: false, error: '当前环境不支持网络请求（fetch 不可用）' };
    }

    const updatedAt = (data && typeof data.updatedAt === 'string' && data.updatedAt)
      ? data.updatedAt
      : new Date().toISOString();
    if (data && typeof data === 'object' && !data.updatedAt) {
      data.updatedAt = updatedAt;
    }
    const payloadData = { ...(data || {}), updatedAt };
    const content = core.exportDataJson(payloadData);
    const filename = cfg.filename || DEFAULT_FILENAME;

    const isUpdate = Boolean(cfg.gistId);
    const url = isUpdate
      ? `${GITHUB_API_BASE}/gists/${encodeURIComponent(cfg.gistId)}`
      : `${GITHUB_API_BASE}/gists`;
    const method = isUpdate ? 'PATCH' : 'POST';
    const body = isUpdate
      ? {
          description: '轻记 - 私人记账与预算同步数据',
          files: { [filename]: { content } }
        }
      : {
          description: '轻记 - 私人记账与预算同步数据',
          public: false,
          files: { [filename]: { content } }
        };
    const bodyStr = JSON.stringify(body);
    const fetchOpts = {
      method,
      headers: buildHeaders(cfg.token),
      body: bodyStr
    };
    const opts = options || {};
    if (opts.keepalive) {
      const byteLen = typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(bodyStr).length
        : bodyStr.length;
      if (byteLen < 55000) {
        fetchOpts.keepalive = true;
      }
    }

    let res;
    try {
      res = await f(url, fetchOpts);
    } catch (err) {
      return { ok: false, error: `网络连接失败：${err && err.message ? err.message : '请检查网络'}` };
    }

    const json = await safeParseJson(res);
    if (!res.ok) {
      const msg = json && json.message ? json.message : '';
      return { ok: false, error: mapHttpError(res.status, msg), status: res.status };
    }

    const gistId = (json && json.id) || cfg.gistId;
    const remoteUpdatedAt = (json && json.updated_at) || updatedAt;
    return {
      ok: true,
      action: isUpdate ? 'pushed' : 'created',
      gistId,
      updatedAt,
      remoteUpdatedAt
    };
  }

  async function pullFromGist(config, core, fetchFn) {
    const cfg = normalizeSyncConfig(config);
    if (!cfg.token) {
      return { ok: false, error: '请先填写 GitHub Personal Access Token' };
    }
    if (!cfg.gistId) {
      return { ok: false, error: '请先填写要拉取的 Gist ID（首次上传会自动生成）' };
    }
    const f = resolveFetch(fetchFn);
    if (!f) {
      return { ok: false, error: '当前环境不支持网络请求（fetch 不可用）' };
    }

    let res;
    try {
      res = await f(`${GITHUB_API_BASE}/gists/${encodeURIComponent(cfg.gistId)}`, {
        method: 'GET',
        cache: 'no-store',
        headers: buildHeaders(cfg.token)
      });
    } catch (err) {
      return { ok: false, error: `网络连接失败：${err && err.message ? err.message : '请检查网络'}` };
    }

    const gist = await safeParseJson(res);
    if (!res.ok) {
      const msg = gist && gist.message ? gist.message : '';
      return { ok: false, error: mapHttpError(res.status, msg), status: res.status };
    }

    const files = (gist && gist.files) || {};
    const targetName = cfg.filename || DEFAULT_FILENAME;
    let fileEntry = files[targetName];
    if (!fileEntry) {
      const firstJsonKey = Object.keys(files).find((k) => k.endsWith('.json')) || Object.keys(files)[0];
      fileEntry = firstJsonKey ? files[firstJsonKey] : null;
    }
    if (!fileEntry) {
      return { ok: false, error: '该 Gist 中未找到账本 JSON 文件' };
    }

    let content = fileEntry.content;
    if ((fileEntry.truncated || typeof content !== 'string') && fileEntry.raw_url) {
      try {
        const rawRes = await f(fileEntry.raw_url, { method: 'GET', cache: 'no-store' });
        if (!rawRes.ok) {
          return { ok: false, error: `拉取完整 Gist 文件失败（HTTP ${rawRes.status}）` };
        }
        content = await rawRes.text();
      } catch (err) {
        return { ok: false, error: `拉取完整 Gist 文件失败：${err && err.message ? err.message : '网络错误'}` };
      }
    }

    const parsed = core.importDataJson(String(content || ''));
    if (!parsed.ok) {
      return { ok: false, error: `云端数据格式校验失败：${parsed.error}` };
    }

    const data = parsed.data;
    if (!data.updatedAt) {
      data.updatedAt = (gist && gist.updated_at) || '';
    }

    return {
      ok: true,
      data,
      remoteUpdatedAt: data.updatedAt,
      gistUpdatedAt: (gist && gist.updated_at) || ''
    };
  }

  async function listLedgerGists(config, fetchFn) {
    const cfg = normalizeSyncConfig(config);
    if (!cfg.token) {
      return { ok: false, error: '请先填写 GitHub Personal Access Token' };
    }
    const f = resolveFetch(fetchFn);
    if (!f) {
      return { ok: false, error: '当前环境不支持网络请求（fetch 不可用）' };
    }

    let res;
    try {
      res = await f(`${GITHUB_API_BASE}/gists?per_page=100`, {
        method: 'GET',
        cache: 'no-store',
        headers: buildHeaders(cfg.token)
      });
    } catch (err) {
      return { ok: false, error: `网络连接失败：${err && err.message ? err.message : '请检查网络'}` };
    }

    const list = await safeParseJson(res);
    if (!res.ok) {
      const msg = list && list.message ? list.message : '';
      return { ok: false, error: mapHttpError(res.status, msg), status: res.status };
    }

    const arr = Array.isArray(list) ? list : [];
    const targetName = cfg.filename || DEFAULT_FILENAME;
    const matched = [];

    for (const g of arr) {
      if (!g || !g.id) continue;
      const files = g.files || {};
      const fileKeys = Object.keys(files);
      const hasTarget = fileKeys.includes(targetName) || fileKeys.includes(DEFAULT_FILENAME);
      const hasDesc = typeof g.description === 'string' && g.description.startsWith('轻记');
      if (hasTarget || hasDesc) {
        const fname = files[targetName]
          ? targetName
          : (files[DEFAULT_FILENAME] ? DEFAULT_FILENAME : (fileKeys[0] || targetName));
        matched.push({
          id: g.id,
          updatedAt: g.updated_at || '',
          description: g.description || '',
          filename: fname,
          isPublic: Boolean(g.public)
        });
      }
    }

    matched.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return { ok: true, gists: matched };
  }

  async function smartSync(config, localData, core, fetchFn) {
    const cfg = normalizeSyncConfig(config);
    if (!cfg.token) {
      return { ok: false, error: '请先填写 GitHub Personal Access Token' };
    }

    if (!cfg.gistId) {
      const listRes = await listLedgerGists(cfg, fetchFn);
      if (!listRes.ok) return listRes;
      if (listRes.gists.length > 0) {
        cfg.gistId = listRes.gists[0].id;
      } else {
        const createRes = await pushToGist(cfg, localData, core, fetchFn);
        if (!createRes.ok) return createRes;
        return {
          ok: true,
          action: 'created',
          gistId: createRes.gistId,
          data: localData,
          updatedAt: createRes.updatedAt
        };
      }
    }

    const pullRes = await pullFromGist(cfg, core, fetchFn);
    if (!pullRes.ok) return pullRes;

    const localTs = (localData && typeof localData.updatedAt === 'string') ? localData.updatedAt : '';
    const remoteTs = pullRes.remoteUpdatedAt || '';

    if (remoteTs && (!localTs || remoteTs > localTs)) {
      return {
        ok: true,
        action: 'pulled',
        gistId: cfg.gistId,
        data: pullRes.data,
        updatedAt: remoteTs
      };
    }

    if (localTs && (!remoteTs || localTs > remoteTs)) {
      const pushRes = await pushToGist(cfg, localData, core, fetchFn);
      if (!pushRes.ok) return pushRes;
      return {
        ok: true,
        action: 'pushed',
        gistId: pushRes.gistId,
        data: localData,
        updatedAt: pushRes.updatedAt
      };
    }

    return {
      ok: true,
      action: 'noop',
      gistId: cfg.gistId,
      data: localData,
      updatedAt: localTs || remoteTs
    };
  }

  return {
    SYNC_STORAGE_KEY,
    DEFAULT_FILENAME,
    getDefaultSyncConfig,
    loadSyncConfig,
    saveSyncConfig,
    clearSyncConfig,
    listLedgerGists,
    pushToGist,
    pullFromGist,
    smartSync
  };
});
