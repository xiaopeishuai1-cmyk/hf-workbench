/* 宏丰项目管理台 · Supabase 兼容适配层
 * 暴露与 CloudBase SDK 子集一致的 window.cloudbase，
 * 使 app/cloud.js 与全部业务页面无需改动即可运行在 Supabase 上。
 * 仅使用 anon public key；所有权限由数据库 RLS 保证。
 */
(function (global) {
  'use strict';
  // 注意：本脚本在 index.html 中先于 config.js 加载，因此必须在每次调用时
  // 动态读取 global.HF_CONFIG，不能在 IIFE 执行时缓存（那时配置尚未就绪）。
  function cfg() { return global.HF_CONFIG || {}; }
  function BASE() { return String(cfg().supaUrl || '').replace(/\/+$/, ''); }
  function ANON() { return String(cfg().anonKey || ''); }
  var STORE = 'hf_supa_session_v1';

  function url(path, query) {
    var u = BASE() + path;
    if (query) u += (u.indexOf('?') >= 0 ? '&' : '?') + query;
    return u;
  }
  function b64url(s) {
    return btoa(unescape(encodeURIComponent(String(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function parseJwt(t) {
    try {
      var p = String(t).split('.')[1] || '';
      return JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
    } catch (e) { return {}; }
  }
  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s || !s.access_token || !s.user || !s.user.id) return null;
      return s;
    } catch (e) { return null; }
  }
  function saveSession(s) {
    try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {}
  }
  function clearSession() {
    try { localStorage.removeItem(STORE); } catch (e) {}
  }
  function userView(u) {
    u = u || {};
    return {
      id: String(u.id || ''),
      name: (u.user_metadata && (u.user_metadata.name || u.user_metadata.username)) || u.email || '',
      email: u.email || '',
      username: (u.user_metadata && u.user_metadata.username) || String(u.email || '').split('@')[0]
    };
  }
  function headers(extra, token) {
    var h = { 'apikey': ANON(), 'Content-Type': 'application/json' };
    if (token) h['Authorization'] = 'Bearer ' + token;
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }
  function apiFetch(method, path, query, body, extraHeaders, token) {
    return fetch(url(path, query), {
      method: method,
      headers: headers(extraHeaders, token),
      body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
    }).then(function (r) {
      return r.text().then(function (txt) {
        var d = null;
        try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = txt; }
        if (!r.ok) {
          var e = new Error((d && (d.msg || d.message || d.error_description || d.error)) || ('HTTP ' + r.status));
          e.code = (d && (d.error_code || d.code)) || String(r.status);
          e.status = r.status;
          e.raw = d;
          return { data: null, error: e };
        }
        return { data: d, error: null };
      });
    }).catch(function (e) {
      var err = new Error(e && e.message || 'network error');
      err.code = 'network_error';
      return { data: null, error: err };
    });
  }
  function ensureToken() {
    var s = loadSession();
    if (!s) return Promise.resolve('');
    var exp = s.expires_at || (parseJwt(s.access_token).exp || 0);
    if (exp > Math.floor(Date.now() / 1000) + 30) return Promise.resolve(s.access_token);
    if (!s.refresh_token) { clearSession(); return Promise.resolve(''); }
    return apiFetch('POST', '/auth/v1/token', 'grant_type=refresh_token',
      { refresh_token: s.refresh_token }, null, null).then(function (r) {
      if (r.error || !r.data || !r.data.access_token) { clearSession(); return ''; }
      r.data.user = r.data.user || s.user;
      saveSession(r.data);
      return r.data.access_token;
    });
  }
  function emailOf(username) {
    var u = String(username || '').trim();
    if (!u) return '';
    return u.indexOf('@') >= 0 ? u.toLowerCase() : (u.toLowerCase() + '@hfproj.local');
  }

  // ---------- Auth ----------
  var auth = {
    signInWithPassword: function (p) {
      var email = emailOf(p && (p.username || p.email));
      var pwd = p && p.password;
      return apiFetch('POST', '/auth/v1/token', 'grant_type=password',
        { email: email, password: pwd }, null, null).then(function (r) {
        if (r.error || !r.data || !r.data.access_token) return { data: null, error: r.error || new Error('invalid_credentials') };
        saveSession(r.data);
        return { data: { user: userView(r.data.user), session: r.data }, error: null };
      });
    },
    getLoginState: function () {
      return ensureToken().then(function (t) {
        var s = loadSession();
        if (!t || !s) return { data: null, error: null };
        return { data: { user: userView(s.user) }, error: null };
      });
    },
    getCurrentUser: function () { return auth.getLoginState(); },
    signOut: function () {
      var s = loadSession();
      clearSession();
      if (!s || !s.access_token) return Promise.resolve({ error: null });
      return apiFetch('POST', '/auth/v1/logout', null, {}, null, s.access_token)
        .then(function () { return { error: null }; });
    },
    updatePassword: function (p) {
      return ensureToken().then(function (t) {
        return apiFetch('PUT', '/auth/v1/user', null, { password: p && p.newPassword }, null, t);
      });
    }
  };

  // ---------- Query builder (PostgREST) ----------
  function enc(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return encodeURIComponent(String(v));
  }
  function Query(table) {
    this._t = table;
    this._method = 'GET';
    this._cols = '*';
    this._filters = [];
    this._order = null;
    this._body = undefined;
    this._prefer = [];
    this._onConflict = null;
  }
  Query.prototype.select = function (cols) {
    this._cols = cols || '*';
    if (this._method === 'GET') this._prefer = [];
    return this;
  };
  Query.prototype.order = function (col, opts) {
    this._order = col + '.' + ((opts && opts.ascending === false) ? 'desc' : 'asc');
    return this;
  };
  Query.prototype.eq = function (field, val) {
    this._filters.push(field + '=eq.' + enc(val));
    return this;
  };
  Query.prototype.insert = function (row) {
    this._method = 'POST';
    this._body = row;
    this._prefer = ['return=representation'];
    return this;
  };
  Query.prototype.upsert = function (row, opts) {
    this._method = 'POST';
    this._body = row;
    this._onConflict = opts && opts.onConflict ? opts.onConflict : null;
    this._prefer = ['resolution=merge-duplicates', 'return=representation'];
    return this;
  };
  Query.prototype.update = function (row) {
    this._method = 'PATCH';
    this._body = row;
    this._prefer = ['return=representation'];
    return this;
  };
  Query.prototype.delete = function () {
    this._method = 'DELETE';
    this._prefer = ['return=representation'];
    return this;
  };
  Query.prototype._exec = function () {
    var self = this;
    return ensureToken().then(function (token) {
      var q = [];
      if (self._method === 'GET' || self._prefer.join(',').indexOf('representation') >= 0) {
        if (self._cols && self._cols !== '*' && self._method !== 'DELETE') q.push('select=' + encodeURIComponent(self._cols));
        else if (self._method === 'GET') q.push('select=' + encodeURIComponent(self._cols || '*'));
      }
      q = q.concat(self._filters);
      if (self._order) q.push('order=' + encodeURIComponent(self._order));
      if (self._onConflict) q.push('on_conflict=' + encodeURIComponent(self._onConflict));
      var extra = {};
      if (self._prefer.length) extra['Prefer'] = self._prefer.join(',');
      return apiFetch(self._method, '/rest/v1/' + encodeURIComponent(self._t),
        q.join('&'), self._body, extra, token);
    });
  };
  Query.prototype.then = function (res, rej) { return this._exec().then(res, rej); };
  Query.prototype.catch = function (rej) { return this._exec().catch(rej); };

  // ---------- Storage ----------
  function StorageBucket(name) {
    this.name = name;
    this.http = {
      gatewayOrigin: function () { return BASE() + '/storage/v1'; },
      toFullUrl: function (u) { return /^https?:\/\//i.test(u) ? u : BASE() + '/storage/v1' + u; }
    };
  }
  StorageBucket.prototype.upload = function (path, blob) {
    var self = this;
    return ensureToken().then(function (token) {
      return fetch(url('/storage/v1/object/' + encodeURIComponent(self.name) + '/' + path.split('/').map(encodeURIComponent).join('/')), {
        method: 'POST',
        headers: {
          'apikey': ANON(),
          'Authorization': 'Bearer ' + token,
          'Content-Type': blob.type || 'application/octet-stream',
          'x-upsert': 'true'
        },
        body: blob
      }).then(function (r) {
        return r.text().then(function (txt) {
          var d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) { d = txt; }
          if (!r.ok) {
            var e = new Error((d && (d.message || d.msg || d.error)) || ('HTTP ' + r.status));
            e.code = String(r.status);
            return { data: null, error: e };
          }
          return { data: { path: (d && d.Key) || path }, error: null };
        });
      }).catch(function (e) { return { data: null, error: new Error(e && e.message || 'upload failed') }; });
    });
  };
  StorageBucket.prototype.createSignedUrl = function (path, ttl) {
    var self = this;
    return ensureToken().then(function (token) {
      return apiFetch('POST', '/storage/v1/object/sign/' + encodeURIComponent(self.name) + '/' + path.split('/').map(encodeURIComponent).join('/'),
        null, { expiresIn: Number(ttl) || 3600 }, null, token).then(function (r) {
        if (r.error || !r.data || !r.data.signedURL) return { data: null, error: r.error || new Error('no signed url') };
        return { data: { signedURL: url('/storage/v1' + r.data.signedURL) }, error: null };
      });
    });
  };
  StorageBucket.prototype.remove = function (paths) {
    var self = this;
    return ensureToken().then(function (token) {
      return apiFetch('DELETE', '/storage/v1/object/' + encodeURIComponent(self.name),
        null, { prefixes: paths }, null, token).then(function (r) {
        return { data: r.data, error: r.error };
      });
    });
  };

  var storage = {
    from: function (name) { return new StorageBucket(name || cfg().bucket || 'hf'); }
  };

  global.cloudbase = {
    init: function () {
      return {
        auth: auth,
        rdb: function () { return { from: function (t) { return new Query(t); } }; },
        storage: storage,
        deleteFile: function (p) { return storage.from(cfg().bucket || 'hf').remove(p.fileList || []); }
      };
    }
  };
})(window);
