/* 宏丰项目管理台 · 云适配层
 * 职责：SDK 初始化 / 中文字段映射 / 双向转换 / Auth / CRUD / 照片存储 / 审计
 * 遵循：每个中文字段必须同时在 FIELDS 映射、DATE_COLS、数据库列三处存在
 */
(function (global) {
  'use strict';

  var cfg = global.HF_CONFIG || {};
  var cloud = null;
  try {
    if (!global.cloudbase || !global.cloudbase.init) {
      throw new Error('CloudBase SDK 未加载');
    }
    cloud = global.cloudbase.init({ env: cfg.env, region: cfg.region });
  } catch (e) {
    global.HF_BOOT_ERROR = String(e && e.message || e);
  }

  var BUCKET = (cfg && cfg.bucket) || 'hf';
  // 统一取 {data,error} 结果
  function pick(r) {
    if (r && typeof r === 'object' && ('data' in r || 'error' in r)) return r;
    return { data: r, error: null };
  }
  function fail(err, msg) {
    var m = msg || (err && (err.message || err.error_description || err.msg)) || '操作失败';
    var e = new Error(String(m)); e.raw = err; throw e;
  }

  // 表：界面 id → 数据库表名
  var TABLE_BY_ID = {
    'projects': 'projects',
    'people': 'people',
    'rels': 'project_members',
    'certs': 'certs',
    'trips': 'trips',
    'members': 'app_members',
    'settings': 'app_settings',
    'idn_captains': 'idn_captains',
    'captain_attendance': 'captain_attendance',
    'cap_projects': 'cap_projects'
  };

  // 字段映射：界面中文名 → 数据库列（唯一权威）
  var FIELDS = {
    projects: {
      '项目编号': 'code', '项目名称': 'name', '项目地点': 'location',
      '负责人': 'manager', '状态': 'status', '备注': 'note'
    },
    people: {
      '人员编号': 'code', '姓名': 'name', '人员类别': 'category',
      '国籍地区': 'nationality', '部门': 'department', '职务': 'position',
      '手机': 'phone', '在职状态': 'employment_status', '入职日期': 'hire_date',
      '护照号': 'passport_no', '紧急联系人': 'emergency_contact', '备注': 'note',
      '姓名拼音': 'passport_name_en', '性别': 'sex', '出生日期': 'birth_date',
      '护照签发日期': 'passport_issue_date', '护照到期日期': 'passport_expire_date',
      '护照签发地点': 'passport_issue_place',
      '护照照片': 'passport_photo', '护照照片名': 'passport_photo_name',
      '签证号码': 'visa_no', '签证类型': 'visa_type', '签证国家': 'visa_country',
      '签证签发日期': 'visa_issue_date', '签证到期日期': 'visa_expire_date',
      '签证状态': 'visa_status',
      '签证照片': 'visa_photo', '签证照片名': 'visa_photo_name'
    },
    project_members: {
      '人员编号': 'person_id', '人员姓名': 'person_name',
      '项目编号': 'project_id', '项目名称': 'project_name',
      '起始日期': 'start_date', '结束日期': 'end_date',
      '项目内部门班组': 'team', '岗位': 'role', '参与状态': 'join_status', '备注': 'note'
    },
    certs: {
      '人员编号': 'person_id', '人员姓名': 'person_name',
      '证件类型': 'cert_type', '证件号码': 'cert_no',
      '签发日期': 'issue_date', '到期日期': 'expire_date',
      '状态': 'status', '备注': 'note',
      '证件照片': 'cert_photo', '证件照片名': 'cert_photo_name'
    },
    trips: {
      '人员编号': 'person_id', '人员姓名': 'person_name',
      '项目编号': 'project_id', '项目名称': 'project_name', '项目列表': 'project_list',
      '状态': 'trip_status', '出发日期': 'depart_date',
      '计划返回日期': 'plan_return_date', '实际返回日期': 'actual_return_date',
      '起飞时间': 'depart_time', '落地时间': 'landing_time',
      '在外天数': 'stay_days', '事由': 'purpose', '备注': 'note',
      '航班号': 'flight_no', '出发城市': 'from_city', '到达城市': 'to_city',
      '行程单照片': 'trip_slip_photo', '行程单照片名': 'trip_slip_photo_name',
      '行程单照片列表': 'trip_slip_photos',
      '回程行程单照片': 'return_slip_photo', '回程行程单照片名': 'return_slip_photo_name',
      '回程行程单照片列表': 'return_slip_photos'
    },
    loan_rest: {
      '类型': 'lr_type',
      '人员编号': 'person_id', '人员姓名': 'person_name',
      '项目编号': 'project_id', '项目名称': 'project_name',
      '开始日期': 'start_date', '结束日期': 'end_date',
      '休息天数': 'rest_days', '借款金额': 'loan_amount', '经手人': 'handler', '备注': 'note'
    },
    idn_captains: {
      '英文名': 'name_en', '中文名': 'name_zh', '月薪': 'salary',
      '手机': 'phone', '状态': 'status', '员工类型': 'emp_type', '身份证号': 'id_no', '备注': 'note',
      '照片': 'photo', '照片名': 'photo_name',
      '身份证照片': 'id_card', '身份证照片名': 'id_card_name',
      '所属项目': 'projects'
    },
    captain_attendance: {
      '月份': 'month', '机长': 'captain_id',
      '英文名': 'name_en', '中文名': 'name_zh', '月薪': 'salary',
      '出勤明细': 'days', 'stay_home': 'stay_home', '日薪': 'per_day',
      '项目名称': 'site', '备注': 'note', '日项目': 'day_projects',
      '移出考勤': 'excluded'
    },
    cap_projects: {
      '名称': 'name', '颜色': 'color', '排序': 'sort', '关联项目': 'project_id'
    }
  };

  var DATE_COLS = {
    hire_date: 1, start_date: 1, end_date: 1,
    issue_date: 1, expire_date: 1,
    depart_date: 1, plan_return_date: 1, actual_return_date: 1,
    birth_date: 1, passport_issue_date: 1, passport_expire_date: 1,
    visa_issue_date: 1, visa_expire_date: 1
  };
  var NUM_COLS = { stay_days: 1, person_id: 1, project_id: 1, rest_days: 1, loan_amount: 1,
    captain_id: 1, salary: 1, stay_home: 1, per_day: 1, sort: 1 };

  // 数据库列 → 界面中文名（toUI 反查）
  var COL2UI = {};
  Object.keys(FIELDS).forEach(function (t) {
    COL2UI[t] = {};
    Object.keys(FIELDS[t]).forEach(function (k) { COL2UI[t][FIELDS[t][k]] = k; });
  });

  function pickValue(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') {
      if ('text' in v) return v.text;
      if ('select' in v) return v.select;
      if ('date' in v) return v.date;
      if ('number' in v) return v.number;
      if ('checkbox' in v) return v.checkbox;
      if ('phone_number' in v) return v.phone_number;
      return '';
    }
    return v;
  }

  // 界面对象 props → 数据库行（未映射键静默跳过）
  function propsToRow(table, props) {
    var map = FIELDS[table] || {};
    var row = {};
    Object.keys(props).forEach(function (k) {
      var col = map[k];
      if (!col) return;
      var v = pickValue(props[k]);
      if (DATE_COLS[col]) {
        if (v) v = String(v).slice(0, 10);
        else v = null;
      } else if (NUM_COLS[col]) {
        v = (v === '' || v === null || v === undefined) ? null : Number(v);
      } else {
        v = v === undefined ? null : v;
      }
      row[col] = v;
    });
    return row;
  }

  // 数据库行 → 界面对象
  function toUI(table, row) {
    var m = COL2UI[table] || {};
    var out = { __id: row.id, id: row.id };
    Object.keys(row).forEach(function (col) {
      if (col === 'id' || col === 'created_at') return;
      var ui = m[col];
      if (!ui) return;
      var v = row[col];
      if (v !== null && v !== undefined) out[ui] = pickValue(v);
    });
    if (row.created_at) out['创建时间'] = row.created_at;
    return out;
  }

  // ---------- Auth ----------
  function getSession() {
    if (!cloud) return Promise.resolve(null);
    var a = cloud.auth;
    var fn = a.getLoginState || a.getCurrentUser;
    if (!fn) return Promise.resolve(null);
    return Promise.resolve(fn.call(a)).then(function (r) {
      var d = pick(r).data || {};
      var u = d.user || d.userInfo || d;
      if (!u || (!u.uid && !u.id)) return null;
      return { user: { id: String(u.uid || u.id), name: u.nickName || u.nickname || u.username || '' } };
    }).catch(function () { return null; });
  }
  function signUp() {
    return Promise.reject(new Error('账号由管理员在后台开通，不支持自助注册'));
  }
  function sendEmailCode() {
    return Promise.reject(new Error('当前版本不启用邮箱验证码'));
  }
  function verifyEmailCode() {
    return Promise.reject(new Error('当前版本不启用邮箱验证码'));
  }
  // 登录账号：去邮箱后缀、全角转半角、去空白、小写；admin / cn-005 之类都映射到用户名
  function toHalfWidth(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/\u3000/g, ' ');
  }
  function accountToEmail(account) {
    var a = toHalfWidth(account).replace(/\s+/g, '');
    if (!a) return '';
    return a.toLowerCase().replace(/@hfproj\.local$/, '');
  }
  // 认证错误分类：只有确认是凭据问题才显示「账号或密码错误」，其余错误不再误报成密码错
  function authErrKind(err) {
    var s = '';
    try {
      s = [err && err.code, err && err.status, err && err.category, err && err.errorCode,
           err && (err.message || err.error_description || err.msg)].join(' ');
    } catch (e) { s = ''; }
    s = String(s || '').toLowerCase();
    if (/invalid_username_or_password|invalid_password|invalid_credentials|user_not_found|username_not_found|wrong_password|incorrect_password/.test(s)) return 'cred';
    if (/rate.?limit|too.?many|frequent|freq_limit|429|操作过于频繁|请求过于频繁/.test(s)) return 'rate';
    if (/network|timeout|timed.?out|failed to fetch|fetch failed|offline|econn|enotfound|socket|networkerror|502|503|504|bad gateway|unavailable/.test(s)) return 'net';
    return 'other';
  }
  function errBrief(err) {
    var t = '';
    try { t = err && (err.code || err.status || err.message || err.msg) || ''; } catch (e) { t = ''; }
    return String(t).replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function loginError(kind, raw, detail) {
    var msg;
    if (kind === 'cred') msg = '账号或密码错误';
    else if (kind === 'rate') msg = '操作过于频繁，请等几秒后再试';
    else if (kind === 'net') msg = '网络不稳定，登录请求没有完成，请检查网络后重试';
    else msg = '登录服务暂时异常，请稍后重试' + (detail ? '（' + detail + '）' : '');
    var e = new Error(msg);
    e.raw = raw;
    e.authKind = kind;
    return e;
  }
  function signIn(account, password) {
    var username = accountToEmail(account);
    lastAccount = username;
    if (!username) return Promise.reject(new Error('请填写登录账号'));
    if (!password) return Promise.reject(new Error('请填写登录密码'));
    function once() {
      return Promise.resolve().then(function () {
        return cloud.auth.signInWithPassword({ username: username, password: password });
      }).then(function (res) {
        var o = pick(res);
        if (o.error) throw o.error;
        return o.data;
      });
    }
    function attemptAfter(delay) {
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(once()); }, delay);
      });
    }
    return once().catch(function (err) {
      var kind = authErrKind(err);
      if (kind === 'cred' || kind === 'rate') throw loginError(kind, err);
      // 登录是幂等操作：弱网/服务偶发异常时自动重试两次（间隔递增），
      // 既提高手机弱网成功率，也避免偶发失败被误报成密码错误
      return attemptAfter(700).catch(function (err2) {
        var k2 = authErrKind(err2);
        if (k2 === 'cred' || k2 === 'rate') throw loginError(k2, err2);
        return attemptAfter(1400).catch(function (err3) {
          var k3 = authErrKind(err3);
          var finalKind = (k3 === 'other' && (kind === 'net' || k2 === 'net')) ? 'net' : k3;
          throw loginError(finalKind, err3, finalKind === 'other' ? errBrief(err3) : '');
        });
      });
    });
  }
  function signOut() {
    var a = cloud.auth;
    return Promise.resolve(a.signOut ? a.signOut() : a.signOutAnonymous && a.signOutAnonymous())
      .then(function () { return true; }).catch(function () { return true; });
  }
  function resetPassword() {
    return Promise.reject(new Error('请联系系统管理员重置密码'));
  }
  function updatePassword(password) {
    var a = cloud.auth;
    if (!a.updatePassword) return Promise.reject(new Error('当前版本不支持自助改密'));
    return Promise.resolve(a.updatePassword({ newPassword: password })).then(function (r) {
      var o = pick(r); if (o.error) fail(o.error, '密码修改失败'); return o.data;
    });
  }
  var lastAccount = '';
  var INITIAL_PWD = 'hf.123456';   // 新增成员的初始密码（服务端 bcrypt 存 auth.users）
  // 通过 password_requests 队列表改密（触发器写 auth.users 并清理请求行）
  function requestPasswordChange(targetAccount, newPwd, viaAdmin) {
    if (!cloud || !cloud.rdb) return Promise.reject(new Error('云服务未就绪'));
    var username = accountToEmail(targetAccount);
    if (!username) return Promise.reject(new Error('未获取到登录账号'));
    if (!newPwd || String(newPwd).length < 6) return Promise.reject(new Error('新密码至少 6 位'));
    return Promise.resolve(cloud.rdb().from('password_requests')
      .insert({ username: username, new_password: String(newPwd), requested_by: lastAccount || 'self', via_admin: !!viaAdmin }))
      .then(function (r) {
        var o = pick(r);
        if (o.error) {
          var msg = String((o.error && (o.error.message || o.error.msg)) || '');
          if (/至少 6 位/.test(msg)) throw new Error('新密码至少 6 位');
          if (/不存在/.test(msg)) throw new Error('目标账号不存在：' + msg.match(/目标账号 [^ ]*/));
          throw new Error(msg || '密码修改失败');
        }
        return { ok: true };
      });
  }
  function verifyOldPassword(username, oldPwd) {
    return Promise.resolve().then(function () {
      return cloud.auth.signInWithPassword({ username: username, password: oldPwd });
    }).then(function (res) {
      var o = pick(res);
      if (o.error) throw o.error;
    }).catch(function (err) {
      if (err && err.authKind) throw err;
      var kind = authErrKind(err);
      var msg = kind === 'cred' ? '当前密码不正确'
        : kind === 'rate' ? '操作过于频繁，请稍后再试'
        : kind === 'net' ? '网络不稳定，验证没有完成，请重试'
        : '验证当前密码时服务异常，请稍后再试';
      var e = new Error(msg); e.raw = err; e.authKind = kind; throw e;
    });
  }
  function changePassword(oldPwd, newPwd) {
    if (!cloud || !cloud.auth) return Promise.reject(new Error('云服务未就绪'));
    var username = lastAccount;
    if (!username) return Promise.reject(new Error('请退出后重新登录再修改密码'));
    // 先用旧密码向服务端重新登录验证，防止他人借用已登录会话改密
    return verifyOldPassword(username, oldPwd).then(function () {
      return requestPasswordChange(username, newPwd, false);
    });
  }
  // 管理员改他人密码：无需旧密码（前端按角色限制入口）
  function adminResetPassword(targetAccount, newPwd) {
    return requestPasswordChange(targetAccount, newPwd, true);
  }

  // 当前用户资料（uid/角色/状态/授权项目）
  function myProfile() {
    if (!cloud) return Promise.resolve(null);
    return getSession().then(function (s) {
      if (!s) return null;
      return Promise.resolve(cloud.rdb().from('app_members').select('*').eq('uid', s.user.id))
        .then(function (r) {
          var o = pick(r);
          if (o.error) return null;
          var rows = o.data || [];
          var m = Array.isArray(rows) ? rows[0] : rows;
          if (!m) return null;
          return {
            uid: m.uid, name: m.name, emp_no: m.emp_no, email: m.email,
            role: m.role, status: m.status, projects: m.projects || []
          };
        });
    }).catch(function () { return null; });
  }

  function upsertMember(uid, patch) {
    return Promise.resolve(cloud.rdb().from('app_members').select('uid').eq('uid', uid)).then(function (r) {
      var rows = pick(r).data || [];
      if (rows.length) {
        return Promise.resolve(cloud.rdb().from('app_members').update(patch).eq('uid', uid).select())
          .then(function (x) { var o = pick(x); if (o.error) fail(o.error); return o.data; });
      }
      var row = Object.assign({ uid: uid, created_at: new Date().toISOString() }, patch);
      return Promise.resolve(cloud.rdb().from('app_members').insert(row).select())
        .then(function (x) { var o = pick(x); if (o.error) fail(o.error); return o.data; });
    });
  }

  function claimAdmin(name, empNo, email) {
    return currentUid().then(function (uid) {
      return upsertMember(uid, {
        uid: uid, name: name, emp_no: empNo, email: email,
        role: '系统管理员', status: '启用', projects: []
      });
    });
  }
  function requestAccess(name, empNo, email) {
    return currentUid().then(function (uid) {
      return upsertMember(uid, {
        uid: uid, name: name, emp_no: empNo, email: email,
        role: '普通成员', status: '待审核', projects: []
      });
    });
  }
  function adminSetMember(uid, name, empNo, role, status, projects) {
    return upsertMember(uid, {
      uid: uid, name: name, emp_no: empNo, role: role, status: status,
      projects: projects || []
    });
  }
  // 兼容旧接口（邮箱建号）：只建成员档案；登录账号由管理员在控制台开通
  function adminCreateMember(email, name, empNo, role, projects) {
    var uid = 'member-' + String(empNo || name || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
    return upsertMember(uid, {
      uid: uid, name: name, emp_no: empNo, email: email,
      role: role, status: '待开通', projects: projects || []
    });
  }
  function adminCreateMemberByAccount(account, name, empNo, role, projects) {
    var username = accountToEmail(account);
    if (!username) return Promise.reject(new Error('请填写登录账号'));
    // 真正的开号走 member_requests 队列表：AFTER INSERT 触发器在服务端
    // 建 auth.users 登录账号（bcrypt 密码）+ app_members 成员档案（uid 与 auth 用户 id 一致）
    var row = {
      username: username,
      password: INITIAL_PWD,
      name: name || username,
      role: role || '普通查看',
      projects: (projects || []).filter(function (x) { return x !== '' && x != null; }).join(','),
      requested_by: lastAccount || ''
    };
    return Promise.resolve(cloud.rdb().from('member_requests').insert(row)).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error);
      // 触发器正常会写入成员档案；查不到说明没建出来，不能默默报成功
      return Promise.resolve(cloud.rdb().from('app_members').select('uid').eq('emp_no', username)).then(function (x) {
        var rows = pick(x).data || [];
        if (!rows.length) throw new Error('账号创建未生效，请检查数据库触发器 trg_apply_member_request');
        return { ok: true, account: username };
      });
    });
  }

  // ---------- 照片存储 ----------
  function currentUid() {
    return getSession().then(function (s) { return (s && s.user && s.user.id) || ''; });
  }
  // kind: passport / visa / cert / trip
  function uploadImage(kind, blob, filename) {
    if (!cloud || !cloud.storage) return Promise.reject(new Error('照片存储不可用'));
    return currentUid().then(function (uid) {
      if (!uid) throw new Error('请先登录后再上传照片');
      var safeKind = String(kind || 'photo').replace(/[^a-z0-9_-]/gi, '') || 'photo';
      var ext = /png$/i.test(String(filename || '')) ? '.png' : '.jpg';
      var name = safeKind + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + ext;
      var bucket = cloud.storage.from(BUCKET);
      return Promise.resolve(bucket.upload(name, blob)).then(function (r) {
        if (r && r.error) fail(r.error, '照片上传失败');
        return name; // 数据库里存 <kind>/<file>，与历史数据一致
      });
    });
  }
  // 兼容 SDK 各版本返回：字符串 / signedURL / url / tempFileURL
  function pickSigned(d) {
    if (!d) return '';
    if (typeof d === 'string') return d;
    var cand = [d.tempFileURL, d.fullSignedURLForCDN, d.signedURL, d.signedUrl, d.url, d.publicUrl];
    for (var i = 0; i < cand.length; i++) { if (cand[i]) return cand[i]; }
    if (d.data) return pickSigned(d.data);
    return '';
  }
  var urlCache = {};
  // 服务端签出的地址可能是相对路径（/v1/storages/object/sign/...），
  // 直接放进 <img src> 会被解析到托管域名导致 404，必须补上存储网关域名
  function toAbsSignedUrl(url, bucket) {
    if (!url || /^(https?:\/\/|data:)/i.test(url)) return url;
    try {
      var http = bucket && bucket.http;
      if (http && typeof http.gatewayOrigin === 'function') {
        var origin = String(http.gatewayOrigin() || '');
        if (origin) {
          if (url.charAt(0) !== '/') url = '/' + url;
          if (url.indexOf('/v1/storages/') === 0) return origin + url;
          if (typeof http.toFullUrl === 'function') return http.toFullUrl(url);
          return origin + '/v1/storages' + url;
        }
      }
    } catch (e) { /* 保底返回原值 */ }
    return url;
  }
  function signedUrl(path, ttl) {
    if (!path || !cloud || !cloud.storage) return Promise.resolve('');
    var key = String(path).replace(/^hf\//, '');
    var now = Date.now();
    if (urlCache[key] && urlCache[key].exp > now + 60000) return Promise.resolve(urlCache[key].url);
    var bucket;
    try { bucket = cloud.storage.from(BUCKET); } catch (e) { return Promise.resolve(''); }
    if (!bucket || !bucket.createSignedUrl) return Promise.resolve('');
    return Promise.resolve(bucket.createSignedUrl(key, ttl || 3600)).then(function (r) {
      if (r && r.error) return '';
      var d = (r && r.data) || r;
      var url = typeof d === 'string' ? d
        : (d && (d.fullSignedURL || d.fullSignedURLForCDN || d.signedUrl || d.signedURL || d.url || d.tempFileURL)) || '';
      url = toAbsSignedUrl(url, bucket);
      if (url) urlCache[key] = { url: url, exp: now + (ttl || 3600) * 1000 };
      return url;
    }).catch(function () { return ''; });
  }

  // 删除云存储文件（换证后清理旧照片；失败不影响主流程，仅留一个孤立文件）
  function deleteImage(path) {
    if (!path || !cloud) return Promise.resolve(false);
    var key = String(path).replace(/^hf\//, '');
    var run = null;
    if (typeof cloud.deleteFile === 'function') {
      run = function () { return cloud.deleteFile({ fileList: [key] }); };
    } else {
      try {
        var b = cloud.storage && cloud.storage.from(BUCKET);
        if (b && typeof b.remove === 'function') run = function () { return b.remove([key]); };
      } catch (e) { /* 忽略 */ }
    }
    if (!run) return Promise.resolve(false);
    return Promise.resolve(run()).then(function () {
      delete urlCache[key];
      return true;
    }).catch(function () { return false; });
  }

  // ---------- 审计 ----------
  function log(action, table, record, detail) {
    if (!cloud || !cloud.rdb) return Promise.resolve();
    return getSession().then(function (s) {
      var row = {
        action: String(action || ''),
        table_name: String(table || ''),
        record_id: String(record || ''),
        actor_uid: (s && s.user && s.user.id) || '',
        actor_name: (s && s.user && s.user.name) || '',
        detail: detail || {},
        created_at: new Date().toISOString()
      };
      return Promise.resolve(cloud.rdb().from('audit_log').insert(row));
    }).catch(function () { /* 审计失败不阻断主流程 */ });
  }

  // ---------- CRUD ----------
  function q(table) { return cloud.rdb().from(table); }

  function list(table) {
    if (!cloud || !cloud.rdb) return Promise.reject(new Error('cloud unavailable'));
    return Promise.resolve(q(table).select('*').order('created_at', { ascending: true }))
      .then(function (r) {
        var o = pick(r);
        if (o.error) fail(o.error);
        return o.data || [];
      });
  }
  function insert(table, props) {
    var row = propsToRow(table, props);
    return Promise.resolve(q(table).insert(row).select()).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error, '保存失败（可能没有权限）');
      var rec = (o.data && o.data[0]) || null;
      if (rec) log('create', table, rec.id, { after: row });
      return rec;
    });
  }
  function update(table, id, props) {
    var row = propsToRow(table, props);
    return Promise.resolve(q(table).update(row).eq('id', id).select()).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error, '没有权限修改该记录，或记录不存在');
      var rows = o.data || [];
      if (!rows.length) throw new Error('没有权限修改该记录，或记录不存在');
      log('update', table, id, { after: row });
      return rows[0];
    });
  }
  // upsert：按唯一约束 (onConflict 如 'month,captain_id') 新增或覆盖，避免连点/并发时插入重复记录
  function upsert(table, props, onConflict) {
    var row = propsToRow(table, props);
    var opts = onConflict ? { onConflict: onConflict } : undefined;
    return Promise.resolve(q(table).upsert(row, opts).select()).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error, '保存失败（可能没有权限）');
      var rec = (o.data && o.data[0]) || null;
      if (rec) log('upsert', table, rec.id, { after: row });
      return rec;
    });
  }
  function remove(table, id) {
    return Promise.resolve(q(table).delete().eq('id', id).select()).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error, '没有权限删除该记录，或记录不存在');
      var rows = o.data || [];
      if (!rows.length) throw new Error('没有权限删除该记录，或记录不存在');
      log('delete', table, id, { before_id: id });
      return rows.length;
    });
  }
  // 批量删除（示例数据清理用）
  function removeWhere(table, field, value) {
    return Promise.resolve(q(table).delete().eq(field, value).select()).then(function (r) {
      var o = pick(r);
      if (o.error) fail(o.error);
      var n = (o.data || []).length;
      log('delete_many', table, field, { field: field, value: value, count: n });
      return n;
    });
  }

  // ---------- 导出 ----------
  global.HF = {
    cloud: cloud,
    TABLE_BY_ID: TABLE_BY_ID,
    FIELDS: FIELDS,
    DATE_COLS: DATE_COLS,
    propsToRow: propsToRow,
    toUI: toUI,
    getSession: getSession,
    signUp: signUp,
    sendEmailCode: sendEmailCode,
    verifyEmailCode: verifyEmailCode,
    accountToEmail: accountToEmail,
    signIn: signIn,
    signOut: signOut,
    resetPassword: resetPassword,
    updatePassword: updatePassword,
    changePassword: changePassword,
    adminResetPassword: adminResetPassword,
    myProfile: myProfile,
    claimAdmin: claimAdmin,
    requestAccess: requestAccess,
    adminSetMember: adminSetMember,
    adminCreateMember: adminCreateMember,
    adminCreateMemberByAccount: adminCreateMemberByAccount,
    uploadImage: uploadImage,
    signedUrl: signedUrl,
    deleteImage: deleteImage,
    log: log,
    list: list,
    insert: insert,
    update: update,
    upsert: upsert,
    remove: remove,
    removeWhere: removeWhere
  };
})(window);
