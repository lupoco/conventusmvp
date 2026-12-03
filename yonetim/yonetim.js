/* Conventity — Yönetim paneli.
   Yetki istemcide değil veritabanında denetlenir (RLS + yönetici fonksiyonları);
   bu dosya yalnız arayüzdür. Veriden gelen her metin esc() ile yazılır. */
(function () {
  "use strict";

  var I = window.YON_I18N || {};
  var WEEK = 7 * 864e5;
  var LS_T = "cv-yon-t";       // son kod doğrulama zamanı (yalnız bu tarayıcıda)
  var sb = null, me = null;
  var S = { lang: "tr", view: "over", step: "email", email: "", busy: false, err: "", data: {}, q: "" };

  /* ---- yardımcılar ---------------------------------------------------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function T(k) { var d = I[S.lang] || I.tr || {}; return d[k] != null ? d[k] : ((I.tr || {})[k] || k); }
  function Tf(k) { var a = arguments; return T(k).replace(/\{(\d)\}/g, function (_, i) { var v = a[+i + 1]; return v == null ? "" : String(v); }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function fmtD(v) { if (!v) return "—"; var d = new Date(v); if (isNaN(d)) return esc(v); var p = function (n) { return (n < 10 ? "0" : "") + n; }; return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear(); }
  function fmtDT(v) { if (!v) return "—"; var d = new Date(v); if (isNaN(d)) return esc(v); var p = function (n) { return (n < 10 ? "0" : "") + n; }; return fmtD(v) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function short(u) { return u ? String(u).slice(0, 8) : "—"; }
  var toastT;
  function toast(msg, bad) { var t = $("toast"); if (!t) return; t.textContent = msg; t.className = "yn-toast on" + (bad ? " err" : ""); clearTimeout(toastT); toastT = setTimeout(function () { t.className = "yn-toast"; }, 2600); }
  function fail(e) { toast(Tf("err", (e && (e.message || e.error_description)) || "?"), true); }

  var LOGO = '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M38.55 11.79A19 19 0 1 0 38.55 36.21" stroke="var(--logo-outer)" stroke-width="3.2" stroke-linecap="round"/><path d="M32.81 16.61A11.5 11.5 0 1 0 32.81 31.39" stroke="var(--logo-inner)" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="24" r="2.3" fill="var(--logo-inner)"/></svg>';
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var OUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>';

  var PLATS = [
    { id: "conventus", k: "k-conventus", st: "build" },
    { id: "convexus", k: "k-convexus", st: "next" },
    { id: "connectus", k: "k-connectus", st: "next" },
    { id: "consultus", k: "k-consultus", st: "next" },
    { id: "conventlab", k: "k-conventlab", st: "next" },
    { id: "convergens", k: "k-convergens", st: "ext" }
  ];
  var SCOPES = ["ecosystem", "conventus", "convexus", "connectus", "consultus", "conventlab", "convergens"];
  var ROLES = ["member", "organizer", "event_manager", "vendor", "admin"];

  function langSeg() {
    return '<div class="seg" role="group" aria-label="' + esc(T("lang")) + '">' +
      ["tr", "en"].map(function (l) { return '<button type="button" data-act="lang" data-v="' + l + '" aria-pressed="' + (S.lang === l) + '">' + l.toUpperCase() + "</button>"; }).join("") + "</div>";
  }

  /* ---- giriş ---------------------------------------------------------- */
  function renderSignin() {
    document.body.className = "gate";
    var h = '<main class="gt"><div class="gt-card">' +
      '<div class="uy-top"><a class="brand" href="/" aria-label="Conventity">' + LOGO +
      '<span class="wm"><b class="grad">CONVENTITY</b><small class="grad">ECOSYSTEM FOR FUTURE</small></span></a>' +
      '<span class="yn-tag">' + esc(T("tag")) + "</span></div>";
    if (S.step === "noadmin") {
      h += "<h1>" + esc(T("noadmin_h")) + '</h1><p class="gt-lede">' + esc(Tf("noadmin", S.email)) + "</p>" +
        '<div class="gt-row"><button type="button" class="btn-g" data-act="signout">' + esc(T("signout")) + "</button></div>";
    } else {
      h += "<h1>" + esc(T("signin_h")) + "</h1>";
      if (S.step === "email") {
        h += '<p class="gt-lede">' + esc(T("signin_lede")) + "</p>" +
          '<label class="gt-lab" for="in-email">' + esc(T("email")) + '</label><form id="f-email" class="gt-row" novalidate>' +
          '<input id="in-email" type="email" autocomplete="email" inputmode="email" required value="' + esc(S.email) + '">' +
          '<button type="submit" class="btn-p"' + (S.busy ? " disabled" : "") + ">" + esc(T("send")) + "</button></form>";
      } else {
        h += '<p class="gt-lede">' + esc(Tf("code_sent", S.email)) + "</p>" +
          '<label class="gt-lab" for="in-code">' + esc(T("code")) + '</label><form id="f-code" class="gt-row" novalidate>' +
          '<input id="in-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>' +
          '<button type="submit" class="btn-p"' + (S.busy ? " disabled" : "") + ">" + esc(T("verify")) + "</button></form>" +
          '<button type="button" class="gt-mem yb q" data-act="back">' + esc(T("back")) + "</button>";
      }
      if (S.err) h += '<p class="gt-err" role="alert">' + esc(T(S.err)) + "</p>";
      h += '<p class="gt-note">' + esc(T("weekly")) + "</p>";
    }
    h += langSeg() + "</div></main>";
    $("app").innerHTML = h;
    var f = $("f-email"), c = $("f-code");
    if (f) { f.addEventListener("submit", sendCode); var i = $("in-email"); if (i) i.focus(); }
    if (c) { c.addEventListener("submit", verifyCode); var j = $("in-code"); if (j) j.focus(); }
  }

  async function sendCode(ev) {
    ev.preventDefault();
    var em = ($("in-email").value || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { S.err = "e_email"; S.email = em; return renderSignin(); }
    S.email = em; S.busy = true; S.err = ""; renderSignin();
    try {
      var r = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true } });
      S.busy = false;
      if (r.error) { S.err = "e_send"; } else { S.step = "code"; }
    } catch (e) { S.busy = false; S.err = "e_send"; }
    renderSignin();
  }

  async function verifyCode(ev) {
    ev.preventDefault();
    var c = ($("in-code").value || "").replace(/\D/g, "");
    if (c.length !== 6) { S.err = "e_code"; return renderSignin(); }
    S.busy = true; S.err = ""; renderSignin();
    try {
      var r = await sb.auth.verifyOtp({ email: S.email, token: c, type: "email" });
      S.busy = false;
      if (r.error || !r.data || !r.data.session) { S.err = "e_verify"; return renderSignin(); }
      lsSet(LS_T, String(Date.now()));
      await afterSession(r.data.session);
    } catch (e) { S.busy = false; S.err = "e_verify"; renderSignin(); }
  }

  async function afterSession(session) {
    me = session.user;
    S.email = me.email || S.email;
    var r = await sb.rpc("conventity_is_admin", { p_scope: "ecosystem" });
    if (r.error || r.data !== true) { S.step = "noadmin"; return renderSignin(); }
    renderShell();
    go(S.view);
  }

  async function signOut() {
    lsSet(LS_T, null);
    try { await sb.auth.signOut(); } catch (e) {}
    me = null; S.step = "email"; S.err = ""; S.data = {};
    renderSignin();
  }

  /* ---- kabuk ---------------------------------------------------------- */
  var NAV = [
    { grp: "g_main" },
    { id: "over", k: "k-eco" },
    { id: "conventus", k: "k-conventus" },
    { id: "members", k: "k-eco", badge: "pending" },
    { grp: "g_plat" },
    { id: "plat", k: "k-eco" },
    { grp: "g_sys" },
    { id: "roles", k: "k-eco" },
    { id: "audit", k: "k-eco" }
  ];

  function renderShell() {
    document.body.className = "yon";
    var nav = NAV.map(function (n) {
      if (n.grp) return '<div class="grp">' + esc(T(n.grp)) + "</div>";
      return '<button type="button" class="' + n.k + '" data-act="go" data-v="' + n.id + '"' + (S.view === n.id ? ' aria-current="page"' : "") + '><span class="dot"></span><span>' + esc(T("nav_" + n.id)) + "</span>" +
        (n.badge ? '<span class="n" id="nb-' + n.badge + '" hidden></span>' : "") + "</button>";
    }).join("");
    $("app").innerHTML =
      '<header class="yn-top"><div class="wrap">' +
      '<a class="brand" href="/" aria-label="Conventity">' + LOGO + '<span class="wm"><b>CONVENTITY</b><small>ECOSYSTEM FOR FUTURE</small></span></a>' +
      '<span class="yn-tag">' + esc(T("tag")) + "</span>" +
      '<div class="yn-tools"><span class="yn-me">' + esc(S.email) + "</span>" + langSeg() +
      '<button type="button" class="yn-ib" data-act="theme" aria-label="' + esc(T("theme")) + '">' + SUN + "</button>" +
      '<button type="button" class="yn-ib" data-act="signout" aria-label="' + esc(T("signout")) + '" title="' + esc(T("signout")) + '">' + OUT + "</button>" +
      "</div></div></header>" +
      '<div class="yn-body"><nav class="yn-nav" aria-label="' + esc(T("title")) + '">' + nav + '</nav><main class="yn-main" id="main"></main></div>';
  }

  function head(id, act) {
    return '<div class="yn-head"><div><span class="eb">' + esc(T("eb_" + id)) + "</span><h1>" + esc(T("h_" + id)) + "</h1><p>" + esc(T("p_" + id)) + "</p></div>" +
      '<div class="act">' + (act || "") + '<button type="button" class="yb" data-act="refresh">' + esc(T("refresh")) + "</button></div></div>";
  }

  function go(v) {
    S.view = v;
    document.querySelectorAll(".yn-nav button").forEach(function (b) { if (b.dataset.v === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    var m = $("main"); if (!m) return;
    m.innerHTML = '<p class="yn-load">' + esc(T("loading")) + "</p>";
    ({ over: vOver, conventus: vConventus, members: vMembers, plat: vPlat, roles: vRoles, audit: vAudit }[v] || vOver)();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  async function rpc(name, args) { var r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }

  function setBadge(id, n) { var b = $("nb-" + id); if (!b) return; if (n > 0) { b.textContent = n; b.hidden = false; } else b.hidden = true; }

  /* ---- Genel bakış ---------------------------------------------------- */
  function stat(k, label, val, sub) { return '<div class="yn-stat ' + k + '"><small>' + esc(label) + "</small><b>" + esc(val) + "</b><span>" + esc(sub) + "</span></div>"; }

  async function vOver() {
    var m = $("main");
    try {
      var o = await rpc("conventity_admin_overview");
      S.data.over = o;
      var e = o.ecosystem || {}, c = o.conventus || {}, bs = c.by_status || {};
      var pend = (bs.submitted || 0) + (bs.under_review || 0) + (bs.waitlisted || 0);
      setBadge("pending", e.roles_pending || 0);
      m.innerHTML = head("over") +
        '<div class="yn-grid">' +
        stat("k-eco", T("s_users"), e.users || 0, Tf("s_users_sub", e.users_7d || 0)) +
        stat("k-eco", T("s_signins"), e.signins_7d || 0, T("s_signins_sub")) +
        stat("k-eco", T("s_roles"), e.roles_active || 0, Tf("s_roles_sub", e.roles_pending || 0)) +
        stat("k-conventus", T("s_events"), c.events || 0, Tf("s_events_sub", c.events_open || 0)) +
        stat("k-conventus", T("s_regs"), c.registrations || 0, Tf("s_regs_sub", pend)) +
        stat("k-eco", T("s_audit"), e.audit_7d || 0, T("s_audit_sub")) +
        "</div>" +
        '<div class="yn-card"><h2>' + esc(T("over_plat")) + "</h2>" + doors(o) + "</div>";
    } catch (err) { m.innerHTML = head("over") + '<div class="yn-empty">' + esc(Tf("err", err.message)) + "</div>"; }
  }

  function doors(o) {
    o = o || {};
    return '<div class="yn-doors">' + PLATS.map(function (p) {
      var extra = "";
      if (p.id === "convexus" && o.convexus) extra = Tf("k_profiles", o.convexus.profiles || 0);
      if (p.id === "conventlab" && o.conventlab) extra = Tf("k_tables", o.conventlab.tables || 0);
      if (p.id === "conventus" && o.conventus) extra = Tf("s_events_sub", o.conventus.events_open || 0);
      var live = p.id === "conventus";
      return '<button type="button" class="yn-door ' + p.k + '"' + (live ? ' data-act="go" data-v="conventus"' : " disabled") + ">" +
        '<span class="st' + (live ? " on" : "") + '">' + esc(T("pst_" + p.st)) + "</span>" +
        "<b>" + esc(p.id.charAt(0).toUpperCase() + p.id.slice(1)) + "</b><p>" + esc(T("pl_" + p.id)) + "</p>" +
        (extra ? '<p class="yn-load">' + esc(extra) + "</p>" : "") + "</button>";
    }).join("") + "</div>";
  }

  async function vPlat() {
    var m = $("main");
    var o = S.data.over;
    if (!o) { try { o = S.data.over = await rpc("conventity_admin_overview"); } catch (e) { o = {}; } }
    m.innerHTML = head("plat") + doors(o);
  }

  /* ---- Conventus ------------------------------------------------------ */
  async function vConventus() {
    var m = $("main");
    try {
      var rows = await rpc("conventity_admin_events");
      if (!rows || !rows.length) { m.innerHTML = head("conventus") + '<div class="yn-empty">' + esc(T("no_events")) + "</div>" + '<p class="yn-note">' + esc(T("new_event_soon")) + "</p>"; return; }
      var tb = rows.map(function (r) {
        var dates = fmtD(r.start_date) + (r.end_date && r.end_date !== r.start_date ? " – " + fmtD(r.end_date) : "");
        var place = [r.city, r.country].filter(Boolean).join(", ");
        return "<tr><td><b>" + esc(r.title) + '</b><br><span class="mono">' + esc(r.code) + "</span></td>" +
          '<td data-l="' + esc(T("c_date")) + '">' + dates + "</td>" +
          '<td data-l="' + esc(T("c_place")) + '">' + esc(place || "—") + "</td>" +
          '<td><span class="pill ' + (r.registration_open ? "ok" : "off") + '">' + esc(T(r.registration_open ? "reg_open" : "reg_closed")) + "</span></td>" +
          '<td class="num" data-l="' + esc(T("c_total")) + '">' + esc(r.total) + "</td>" +
          '<td class="num" data-l="' + esc(T("c_pending")) + '">' + (r.pending > 0 ? '<span class="pill wait">' + esc(r.pending) + "</span>" : "0") + "</td>" +
          '<td class="num" data-l="' + esc(T("c_approved")) + '">' + esc(r.approved) + "</td>" +
          '<td class="row-act"><button type="button" class="yb" data-act="toggle-reg" data-id="' + esc(r.id) + '" data-on="' + (r.registration_open ? "1" : "0") + '">' +
          esc(T(r.registration_open ? "close_reg" : "open_reg")) + "</button></td></tr>";
      }).join("");
      m.innerHTML = head("conventus") + '<div class="yn-card"><div class="yn-tw"><table class="yn-list cards"><thead><tr>' +
        "<th>" + esc(T("c_title")) + "</th><th>" + esc(T("c_date")) + "</th><th>" + esc(T("c_place")) + "</th><th>" + esc(T("c_reg")) + "</th>" +
        '<th class="num">' + esc(T("c_total")) + '</th><th class="num">' + esc(T("c_pending")) + '</th><th class="num">' + esc(T("c_approved")) + "</th><th></th></tr></thead><tbody>" + tb + "</tbody></table></div></div>" +
        '<p class="yn-note">' + esc(T("new_event_soon")) + "</p>";
    } catch (err) { m.innerHTML = head("conventus") + '<div class="yn-empty">' + esc(Tf("err", err.message)) + "</div>"; }
  }

  async function toggleReg(id, on) {
    var r = await sb.from("conventus_managed_events").update({ registration_open: !on }).eq("id", id).select("id");
    if (r.error) return fail(r.error);
    if (!r.data || !r.data.length) return fail({ message: "RLS" });
    toast(T("saved")); vConventus();
  }

  /* ---- Üyeler --------------------------------------------------------- */
  function roleForm(uid) {
    return '<span class="yn-filters"><select class="yn-sel" id="sc-' + esc(uid) + '" aria-label="' + esc(T("scope")) + '">' +
      SCOPES.map(function (s) { return '<option value="' + s + '">' + s + "</option>"; }).join("") + "</select>" +
      '<select class="yn-sel" id="ro-' + esc(uid) + '" aria-label="' + esc(T("role")) + '">' +
      ROLES.map(function (s) { return '<option value="' + s + '">' + s + "</option>"; }).join("") + "</select>" +
      '<button type="button" class="yb p" data-act="approve" data-id="' + esc(uid) + '">' + esc(T("give_role")) + "</button></span>";
  }

  async function vMembers() {
    var m = $("main");
    try {
      var res = await Promise.all([rpc("conventity_pending_members"), rpc("conventity_admin_users")]);
      var pend = res[0] || [], users = res[1] || [];
      S.data.users = users;
      setBadge("pending", pend.length);
      var ph = pend.length ? '<div class="yn-tw"><table class="yn-list cards"><thead><tr><th>' + esc(T("m_email")) + "</th><th>" + esc(T("m_name")) + "</th><th>" + esc(T("m_org")) + "</th><th>" + esc(T("m_created")) + "</th><th></th></tr></thead><tbody>" +
        pend.map(function (p) {
          return "<tr><td><b>" + esc(p.email) + "</b></td><td>" + esc(p.full_name || "—") + "</td><td>" + esc([p.org_name, p.country].filter(Boolean).join(", ") || "—") + "</td>" +
            '<td data-l="' + esc(T("m_created")) + '">' + fmtD(p.created_at) + '</td><td class="row-act"><button type="button" class="yb p" data-act="approve-default" data-id="' + esc(p.auth_user_id) + '">' + esc(T("approve")) + "</button></td></tr>";
        }).join("") + "</tbody></table></div>" : '<div class="yn-empty">' + esc(T("no_pending")) + "</div>";
      m.innerHTML = head("members") +
        '<div class="yn-card"><h2>' + esc(T("pending_h")) + "</h2>" + ph + "</div>" +
        '<div class="yn-card"><h2>' + esc(T("all_h")) + '</h2><div class="yn-filters"><input class="yn-in" id="q" type="search" placeholder="' + esc(T("search")) + '" value="' + esc(S.q) + '"></div><div id="ulist"></div></div>';
      $("q").addEventListener("input", function (e) { S.q = e.target.value; drawUsers(); });
      drawUsers();
    } catch (err) { m.innerHTML = head("members") + '<div class="yn-empty">' + esc(Tf("err", err.message)) + "</div>"; }
  }

  function drawUsers() {
    var box = $("ulist"); if (!box) return;
    var q = (S.q || "").toLowerCase();
    var list = (S.data.users || []).filter(function (u) { return !q || String(u.email || "").toLowerCase().indexOf(q) >= 0; });
    if (!list.length) { box.innerHTML = '<div class="yn-empty">' + esc(T("no_users")) + "</div>"; return; }
    box.innerHTML = '<div class="yn-tw"><table class="yn-list cards"><thead><tr><th>' + esc(T("m_email")) + "</th><th>" + esc(T("m_created")) + "</th><th>" + esc(T("m_last")) + "</th><th></th></tr></thead><tbody>" +
      list.slice(0, 300).map(function (u) {
        return "<tr><td><b>" + esc(u.email) + '</b><br><span class="mono">' + esc(short(u.id)) + "</span></td>" +
          '<td data-l="' + esc(T("m_created")) + '">' + fmtD(u.created_at) + "</td>" +
          '<td data-l="' + esc(T("m_last")) + '">' + (u.last_sign_in_at ? fmtDT(u.last_sign_in_at) : esc(T("m_never"))) + "</td>" +
          '<td class="row-act">' + roleForm(u.id) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  async function approve(uid, role, scope) {
    try { await rpc("conventity_approve_member", { p_uid: uid, p_role: role, p_scope: scope }); toast(T("saved")); vMembers(); }
    catch (e) { fail(e); }
  }

  /* ---- Roller --------------------------------------------------------- */
  async function vRoles() {
    var m = $("main");
    try {
      var res = await Promise.all([
        sb.from("conventity_roles").select("id,scope,scope_id,role,status,auth_user_id,granted_at,expires_at,title").order("granted_at", { ascending: false }).limit(500),
        S.data.users ? Promise.resolve(S.data.users) : rpc("conventity_admin_users")
      ]);
      if (res[0].error) throw res[0].error;
      S.data.users = res[1] || [];
      var em = {}; S.data.users.forEach(function (u) { em[u.id] = u.email; });
      var rows = res[0].data || [];
      if (!rows.length) { m.innerHTML = head("roles") + '<div class="yn-empty">' + esc(T("no_roles")) + "</div>"; return; }
      var cls = { active: "ok", pending: "wait", suspended: "off", revoked: "off" };
      m.innerHTML = head("roles") + '<div class="yn-card"><div class="yn-tw"><table class="yn-list cards"><thead><tr><th>' + esc(T("r_bound")) + "</th><th>" + esc(T("r_scope")) + "</th><th>" + esc(T("r_role")) + "</th><th>" + esc(T("r_status")) + "</th><th>" + esc(T("r_granted")) + "</th><th></th></tr></thead><tbody>" +
        rows.map(function (r) {
          var who = r.auth_user_id && em[r.auth_user_id] ? "<b>" + esc(em[r.auth_user_id]) + "</b>" : '<span class="pill wait">' + esc(T("bound_no")) + "</span>";
          var acts = r.status === "active"
            ? '<button type="button" class="yb" data-act="role-st" data-id="' + esc(r.id) + '" data-v="suspended">' + esc(T("suspend")) + "</button>"
            : (r.status !== "revoked" ? '<button type="button" class="yb p" data-act="role-st" data-id="' + esc(r.id) + '" data-v="active">' + esc(T("activate")) + "</button>" : "");
          if (r.status !== "revoked") acts += ' <button type="button" class="yb q" data-act="role-st" data-id="' + esc(r.id) + '" data-v="revoked">' + esc(T("revoke")) + "</button>";
          return "<tr><td>" + who + "</td><td>" + esc(r.scope) + (r.scope_id ? ' <span class="mono">' + esc(short(r.scope_id)) + "</span>" : "") + "</td><td>" + esc(r.role) + (r.title ? ' <span class="mono">' + esc(r.title) + "</span>" : "") + "</td>" +
            '<td><span class="pill ' + (cls[r.status] || "") + '">' + esc(T("st_" + r.status)) + "</span></td>" +
            '<td data-l="' + esc(T("r_granted")) + '">' + fmtD(r.granted_at) + (r.expires_at ? " → " + fmtD(r.expires_at) : "") + "</td>" +
            '<td class="row-act">' + acts + "</td></tr>";
        }).join("") + "</tbody></table></div></div>";
    } catch (err) { m.innerHTML = head("roles") + '<div class="yn-empty">' + esc(Tf("err", err.message)) + "</div>"; }
  }

  async function roleStatus(id, v) {
    if (v === "revoked" && !window.confirm(T("confirm_revoke"))) return;
    try { await rpc("conventity_set_role_status", { p_id: id, p_status: v }); toast(T("saved")); vRoles(); }
    catch (e) { fail(e); }
  }

  /* ---- Denetim -------------------------------------------------------- */
  async function vAudit() {
    var m = $("main");
    try {
      var r = await sb.from("conventity_audit").select("at,table_name,action,actor_auth_uid,record_id").order("at", { ascending: false }).limit(100);
      if (r.error) throw r.error;
      var rows = r.data || [];
      var em = {}; (S.data.users || []).forEach(function (u) { em[u.id] = u.email; });
      m.innerHTML = head("audit") + (rows.length ? '<div class="yn-card"><div class="yn-tw"><table class="yn-list cards"><thead><tr><th>' + esc(T("a_at")) + "</th><th>" + esc(T("a_table")) + "</th><th>" + esc(T("a_action")) + "</th><th>" + esc(T("a_actor")) + "</th></tr></thead><tbody>" +
        rows.map(function (a) {
          return '<tr><td class="mono">' + fmtDT(a.at) + "</td><td>" + esc(a.table_name) + ' <span class="mono">' + esc(short(a.record_id)) + "</span></td>" +
            '<td><span class="pill">' + esc(a.action) + "</span></td><td>" + esc(em[a.actor_auth_uid] || short(a.actor_auth_uid)) + "</td></tr>";
        }).join("") + "</tbody></table></div></div>" : '<div class="yn-empty">' + esc(T("no_audit")) + "</div>");
    } catch (err) { m.innerHTML = head("audit") + '<div class="yn-empty">' + esc(Tf("err", err.message)) + "</div>"; }
  }

  /* ---- olaylar -------------------------------------------------------- */
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]"); if (!b || b.disabled) return;
    var a = b.dataset.act, v = b.dataset.v, id = b.dataset.id;
    if (a === "lang") { S.lang = v; lsSet("cv-lang", v); document.documentElement.lang = v; if (me && document.body.className === "yon") { renderShell(); go(S.view); } else renderSignin(); }
    else if (a === "theme") {
      var cur = document.documentElement.getAttribute("data-theme") || (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      var nx = cur === "light" ? "dark" : "light"; document.documentElement.setAttribute("data-theme", nx); lsSet("cv-theme", nx);
    }
    else if (a === "signout") signOut();
    else if (a === "back") { S.step = "email"; S.err = ""; renderSignin(); }
    else if (a === "go") go(v);
    else if (a === "refresh") go(S.view);
    else if (a === "toggle-reg") toggleReg(+id, b.dataset.on === "1");
    else if (a === "approve-default") approve(id, "member", "ecosystem");
    else if (a === "approve") { var sc = $("sc-" + id), ro = $("ro-" + id); approve(id, ro ? ro.value : "member", sc ? sc.value : "ecosystem"); }
    else if (a === "role-st") roleStatus(id, v);
  });

  /* ---- başlat --------------------------------------------------------- */
  async function boot() {
    var l = lsGet("cv-lang"); S.lang = (l === "en" || l === "tr") ? l : "tr"; document.documentElement.lang = S.lang;
    if (!(window.supabase && window.__CV_SUPABASE_URL && window.__CV_ANON_KEY)) { S.err = "e_lib"; return renderSignin(); }
    sb = window.supabase.createClient(window.__CV_SUPABASE_URL, window.__CV_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "cv-yon" } });
    var s = null;
    try { s = (await sb.auth.getSession()).data.session; } catch (e) {}
    var t = +lsGet(LS_T);
    if (s && t && Date.now() - t < WEEK) return afterSession(s);
    if (s) { try { await sb.auth.signOut(); } catch (e) {} }
    renderSignin();
  }
  if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("/yonetim/sw.js", { scope: "/yonetim/" }); } catch (e) {} }
  boot();
})();
