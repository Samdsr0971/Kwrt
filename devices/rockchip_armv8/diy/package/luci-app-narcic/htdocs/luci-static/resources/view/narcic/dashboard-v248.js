'use strict';
'require view';
'require uci';
'require fs';
'require poll';
'require ui';

/* =====================================================================
   Narcic Gateway panel — redesigned UI (single-file HTML design from
   NarcicGateway-for-MuseAI.txt, integrated into LuCI).
   Protected contract IDs are preserved verbatim: nrc1-/nrc2- prefixes,
   provider prefixes, wifi-ssid/wifi-pass/
   wifi-channel/wifi-on and data-setting="run_all|aether_default|
   lan_bypass|kill_switch|auto_best". RTL + palette unchanged, no CDN,
   no framework. All behaviour goes through NarcicAPI below; on the
   router it calls /usr/sbin/narcic-ctl via LuCI rpcd (fs.exec), the
   equivalent of the documented endpoint
   /cgi-bin/luci/admin/services/narcic/api with CSRF token L.env.token.
   Configs live in /etc/narcic/profiles/, settings in UCI "narcic".
   Standard reply shape: {ok:true,data:...} / {ok:false,error:"..."}.
   When no backend is present (standalone preview) demo mode answers
   with mock data. Whole-panel logging: every action -> narcic-ctl
   log-add; passwords/2FA codes/config text/subscription tokens are
   never logged (redacted here and again in the backend).
   ===================================================================== */

/* ============================ T (UI strings) ============================ */
var T = {
	connected: 'متصل است', disconnected: 'قطع است',
	connect: 'اتصال', disconnect: 'قطع',
	hintOn: 'برای قطع، روی دکمه بزنید.', hintOff: 'برای اتصال، روی دکمهٔ سپر بزنید.',
	chipOn: 'متصل', chipOff: 'قطع', active: 'فعال', off: 'خاموش',
	select: 'انتخاب', del: 'حذف', confirmDelete: 'حذف شود؟',
	themeDark: 'تم تاریک فعال شد', themeLight: 'تم روشن فعال شد',
	emptyConfigs: 'هنوز کانفیگی نیست. فایل کانفیگ را انتخاب کنید یا متنش را بچسبانید.',
	emptyConfig: 'کانفیگ خالی است؛ فایل انتخاب کنید یا متن کانفیگ را بچسبانید.',
	badFile: 'این فایل کانفیگ نیست؛ فایل .conf یا .ovpn یا .json یا .txt بدهید.',
	bigFile: 'فایل کانفیگ خیلی بزرگ است.', emptyFile: 'فایل کانفیگ خالی است.',
	readFail: 'خواندن فایل کانفیگ نشد؛ دوباره انتخاب کنید.',
	added: 'کانفیگ اضافه و وصل شد', selected: 'کانفیگ انتخاب شد', deleted: 'حذف شد',
	aetherSaved: 'تیک Aether ذخیره شد',
	pingDone: 'سنجش پینگ انجام شد — کم‌پینگ‌ترین بالا آمد',
	pinging: 'در حال سنجش…', pingAll: 'سنجش پینگ همه',
	ssidEmpty: 'نام وای‌فای خالی است', ssidLong: 'نام وای‌فای باید حداکثر ۳۲ کاراکتر باشد',
	wifiPassShort: 'رمز وای‌فای باید دست‌کم ۸ حرف باشد (خالی = رمز قبلی حفظ می‌شود)', wifiSaved: 'وای‌فای دانگل ذخیره و اعمال شد ✓ اگر با وای‌فای وصل بودید با نام/رمز جدید دوباره وصل شوید.',
	emailBad: 'ایمیل حساب Firefox را درست بزنید.',
	needConfig: 'فایل کانفیگ را انتخاب کنید یا متنش را بچسبانید.',
	needNord: 'نام کاربری و رمز سرویس NordVPN را بزنید یا فایل کانفیگ بدهید.',
	savedConnected: 'ذخیره و وصل شد', firefoxSaved: 'Firefox VPN ذخیره و وصل شد',
	subBad: 'لینک اشتراک باید با https:// یا subs:// شروع شود.',
	subUpdated: 'اشتراک به‌روز شد',
	restarted: 'موتورها دوباره راه افتادند',
	updateBtn: 'بررسی و نصب آپدیت از GitHub', updateChecking: 'در حال بررسی آپدیت…',
	updateConfirm: '\nنصب شود؟ تنظیمات حفظ می‌شود و روتر ری‌استارت می‌شود.',
	logCleared: 'لاگ پاک شد', logCopied: 'لاگ کپی شد ✓', logGithub: 'ارسال لاگ به GitHub', logGithubNoToken: 'توکن روی روتر نیست؛ صفحه Issue آماده باز شد، فقط Submit بزنید. برای ارسال مستقیم، توکن را یک بار در همین صفحه ذخیره کنید.', logGithubOk: 'لاگ پاک‌سازی‌شده به GitHub ارسال شد ✓', logGithubFail: 'ارسال مستقیم به GitHub نشد؛ صفحه Issue باز شد، لاگ کامل را با دکمه کپی لاگ کپی کنید.', ghTokenSaved: 'توکن گیت‌هاب روی روتر ذخیره شد (داخل برنامه توکنی نیست)',
	logCopyFail: 'کپی خودکار در این مرورگر نشد؛ متن را دستی انتخاب کنید.',
	logEmpty: 'لاگی با این فیلتر نیست.', logLoading: 'در حال خواندن لاگ…',
	failed: 'انجام نشد.', backendFail: 'ارتباط با موتور Narcic برقرار نشد.',
	backendCtlFail: 'ارتباط با narcic-ctl برقرار نشد',
	dnsUnsupported: 'در OpenWrt پشتیبانی نمی‌شود',
	exitIp: 'IP خروجی', wanIp: 'IP WAN روتر',
	labels: { run_all: 'اجرای همه موتورها', aether_default: 'تیک اتر پیش‌فرض',
		lan_bypass: 'عبور مستقیم شبکهٔ محلی', kill_switch: 'Kill Switch',
		auto_best: 'انتخاب خودکار بهترین سرور' },
	enginePage: { aether: 'aether', xray: 'xray', windscribe: 'windscribe', nordvpn: 'nordvpn',
		openvpn: 'openvpn', narcissus: 'narcissus' }
};

/* ============================ Logging ============================ */
var currentPage = 'dashboard';
var _logPanelSeen = {};
function logPanel(level, action, msg) {
	try {
		var _dk = level + '|' + action + '|' + msg, _dn = Date.now();
		if (_logPanelSeen[_dk] && _dn - _logPanelSeen[_dk] < 8000) return;
		_logPanelSeen[_dk] = _dn;
		var text = String(msg == null ? '' : msg)
			.replace(/(vless|vmess|trojan|ss|hysteria2|hy2|tuic|socks|http):\/\/\S+/g, '$1://[redacted]')
			.replace(/(https?:\/\/[^/?\s]+)\?\S+/g, '$1?[redacted]')
			.replace(/(password|passwd|token|secret|code|privatekey|presharedkey|authhash|session_auth_hash|secure_token|2fa_code|authpw|sessiontoken|captcha_solution|captcha_trail)\s*[=:]\s*\S+/gi, '$1=[redacted]')
			.replace(/tskey-[A-Za-z0-9_-]+/g, '[tskey-redacted]')
			.replace(/(API key )[A-Za-z0-9_-]+/g, '$1[redacted]')
			.slice(0, 400);
		if (typeof fs !== 'undefined' && fs.exec)
			fs.exec('/usr/sbin/narcic-ctl', ['log-add', level, action,
				'[' + currentPage + '] ' + text]).catch(function() {});
	} catch (e) {}
}
var jsLogSeen = {};
function installJsErrorLog() {
	if (window.__nrcJsLog) return;
	window.__nrcJsLog = true;
	var report = function(kind, msg, src) {
		var key = kind + ':' + msg;
		if (jsLogSeen[key]) return;
		jsLogSeen[key] = true;
		logPanel('ERROR', 'panel-js', kind + ': ' + msg + (src ? ' @ ' + src : ''));
	};
	window.addEventListener('error', function(ev) {
		report('window.onerror', ev.message || 'خطای نامشخص',
			(ev.filename || '') + ':' + (ev.lineno || ''));
	});
	window.addEventListener('unhandledrejection', function(ev) {
		var r = ev.reason;
		report('unhandledrejection', (r && r.message) ? r.message : String(r), '');
	});
}
installJsErrorLog();

/* ============================ NarcicAPI ============================
   baseUrl documents the LuCI endpoint; on-router calls are executed
   through rpcd fs.exec -> narcic-ctl (same backend, CSRF handled by
   LuCI session). Empty/demo when backend absent. */
var DEMO = !(typeof fs !== 'undefined' && fs.exec);
var demoState = { connected: false, secs: 26 * 60 + 48 };
var __ctlQueue = Promise.resolve();
function ctl(args) {
	/* Serialize rpcd calls: concurrent fs.exec + polling caused reject RPC replay on saves (Reza 2026-12-31). Retry once. */
	var run = function() {
		var attempt = function(n) {
			return fs.exec('/usr/sbin/narcic-ctl', args).catch(function(e) {
				var m = (e && e.message) ? e.message : '';
				if (n < 2 && /replay|XHR request timed out/i.test(m))
					return new Promise(function(r){ setTimeout(r, 800); }).then(function(){ return attempt(n+1); });
				throw e;
			});
		};
		return attempt(0);
	};
	if (args[0]==="stop"||args[0]==="dashboard-disconnect"||args[0]==="nord-select") return run().then(function(res){return (res.stdout||"").trim();});
	var p = __ctlQueue.then(run, run);
	__ctlQueue = p.then(function(){}, function(){});
	return p.then(function(res) {

		var out = (res.stdout || '').trim(), err = (res.stderr || '').trim();
		if (res.code && res.code !== 0) {
			/* v1.0.30: idle status polls must not spam the log */
			if (['scan-status','status-json','log-text','update-status','identity-status','killswitch-status','bridge-up','bridge-down','bridge-qr','bridge-status','bridge-activity','ping-live'].indexOf(args[0]) < 0)
				logPanel('ERROR', 'panel-ctl', args[0] + ' exit=' + res.code);
			throw new Error((out || err || T.failed) + ' (exit=' + res.code + ')');
		}
		return out;
	}).catch(function(e) {
		var m = (e && e.message) ? e.message : T.backendFail;
		/* XHR aborted by browser = page navigated/refreshed; background
		   work continues on router, status polling will show result. */
		if (/XHR request aborted/i.test(m)) return 'در حال انجام در پس‌زمینه… وضعیت را در لاگ زنده ببینید';
		throw new Error(m);
	});
}
function bool01(val) {
	return (val === true || val === 1 || val === '1') ? '1' : '0';
}
function iceCtl(args){ return fs.exec('/usr/sbin/icecave-dash', args).then(function(res){ return (res.stdout||'').trim(); }); }
var NarcicAPI = {
	baseUrl: DEMO ? '' : '/cgi-bin/luci/admin/services/narcic/api',
	call: function(method, params) {
		params = params || {};
		if (DEMO) return Promise.resolve({ ok: true, data: 'demo' });
		var map = {
			connect: ['start-bg'], disconnect: ['stop'], restart: ['restart-bg'],
			selectConfig: ['select', params.id], deleteConfig: ['delete', params.id],
			setAether: ['set-aether', params.id, bool01(params.val)],
			setSetting: ['set-main', params.key, bool01(params.val)],
			engineConnect: ['engine-connect-bg', params.engine], setDashboardEngine: ['set-main','dashboard_engine',params.engine],
			pingAll: ['ping-all'], updateSubs: ['sub-update'],
			nordFetchAll: ['nord-fetch-all'],
			updateCheck: ['update-check'], updateApply: ['update-apply'],
			updateStatus: ['update-status'], logClear: ['log-clear']
		};
		if (method === 'addConfig')
			return fs.write('/tmp/narcic-import.txt', params.text).then(function() {
				return ctl(['import-connect', params.name || '',
					params.aetherTick ? '1' : '0', params.provider || 'auto']);
			});
		if (method === 'saveWifi')
			return fs.write('/tmp/narcic-wifi.txt',
				[params.ssid, params.pass, params.channel, params.on ? '1' : '0'].join('\n'))
				.then(function() { return ctl(['wifi-set']); });
		if (method === 'saveProvider')
			return fs.write('/tmp/narcic-provider.txt',
				[params.user, params.pass, params.server,
				 params.aether ? '1' : '0', params.code || ''].join('\n'))
				.then(function() { return ctl(['save-provider', params.name]); });
		if (method === 'providerConnect') return ctl(['provider-connect', params.name]);
		if (method === 'firefoxLoginStart')
			return fs.write('/tmp/narcic-provider.txt',
				[params.user, params.pass, params.server,
				 params.aether ? '1' : '0'].join('\n'))
				.then(function() { return ctl(['firefox-login-start']); });
		if (method === 'firefoxLoginVerify')
			return fs.write('/tmp/narcic-provider.txt', params.code || '')
				.then(function() { return ctl(['firefox-login-verify']); });
		if (method === 'firefoxLoginResend')
			return ctl(['firefox-login-resend']);
		if (method === 'windscribeCaptcha')
			/* Captcha images/token never go through logPanel/Toast. */
			return ctl(['windscribe-captcha']).then(function(out) {
				return JSON.parse(out || '{}');
			});
		if (method === 'windscribeFetch')
			return fs.write('/tmp/narcic-windscribe.txt',
				[params.user, params.pass, params.code || '', params.server,
				 params.aether ? '1' : '0', params.solution || '',
				 params.trail || '', params.authhash || ''].join('\n'))
				.then(function() { return ctl(['windscribe-fetch']); });
		if (method === 'getStatus')
			return ctl(['status-json']).then(function(out) {
				out = String(out || '').trim();
				/* XHR-aborted/background text is not JSON: keep the
				   panel in Connecting instead of a JSON toast error
				   that wipes the Connected state (2026-12-28). */
				if (out.charAt(0) !== '{')
					return { enabled: false, connect_state: 'connecting',
						connect_msg: out || 'در حال اتصال…' };
return iceCtl(['status-json']).then(function(iout){
						var st = JSON.parse(out), ice = null;
						try { ice = JSON.parse(iout); } catch(e) {}
						window.__iceOnly = false;
						if (ice && (ice.connect_state === 'connecting' || ice.enabled)) {
							if (st.enabled && st.engine && st.engine !== 'icecave') {
								/* chained: e.g. Windscribe over IceCave carrier */
								if (st.selection && st.selection.chain) st.selection.carrier = 'IceCave';
								st.engines = st.engines || {}; st.engines.icecave = 1;
								return st;
							}
							window.__iceOnly = true;
							ice.version = st.version; ice.language = st.language;
							ice.temp_c = st.temp_c; ice.settings = st.settings;
							return ice;
						}
						if (ice && (ice.selected || st.dashboard_engine === 'icecave')) {
							ice.version = st.version; ice.language = st.language;
							ice.temp_c = st.temp_c; ice.settings = st.settings;
							ice.enabled = 0;
							return ice;
						}
						return st;
					}).catch(function(){ return JSON.parse(out); });
			});
		if (method === 'logSanitize')
			return ctl(['log-sanitize']);
		if (method === 'logGithub')
			return ctl(['log-github']);
		if (method === 'setGithubToken')
			return fs.write('/tmp/narcic-gh-token.txt', params.token || '')
				.then(function() { return ctl(['set-github-token']); });
		if (method === 'getLog')
			return ctl(['log-text', params.level || 'all'])
				.then(function(out) { return { ok: true, data: { log: String(out || '').split('\n'), engines: {} } }; });
		if (!map[method]) return Promise.reject(new Error(T.failed));
		return ctl(map[method]);
	},
	getStatus: function() {
		if (DEMO) return Promise.resolve({ enabled: demoState.connected,
			engine: 'tor', profile: 'tor1', wan_ip: '—', exit_ip: '', uptime_s: demoState.secs,
			rx_mb: 10, tx_mb: 5, temp_c: 42, engines: { tor: demoState.connected } });
		return NarcicAPI.call('getStatus');
	},
	connect: function(engine) { demoState.connected = true; if (DEMO) return NarcicAPI.call('connect');
		return ((engine||dashEngine)==='icecave' ? iceCtl(['connect-bg']) : NarcicAPI.call('engineConnect',{engine:engine||dashEngine})).then(function() {
			var t0 = Date.now();
			function poll() {
				return NarcicAPI.getStatus().then(function(st) {
					if (st.enabled) return st;
					if (st.connect_state === 'error') throw new Error(st.connect_msg || 'وصل نشد؛ لاگ را ببینید');
					if (st.connect_state === 'idle') throw new Error('اتصال لغو شد');
					if (Date.now() - t0 > 300000)
						return { enabled: false, connect_state: 'connecting',
							connect_msg: 'اتصال هنوز در پس‌زمینه ادامه دارد؛ لاگ زنده را ببینید' };
					return new Promise(function(r) { setTimeout(r, 3000); }).then(poll);
				}).catch(function(e) {
					if (e && /وصل نشد|نشد؛/.test(e.message || '')) throw e;
					if (Date.now() - t0 > 300000)
						return { enabled: false, connect_state: 'connecting',
							connect_msg: 'اتصال در پس‌زمینه ادامه دارد؛ لاگ زنده را ببینید' };
					return new Promise(function(r) { setTimeout(r, 3000); }).then(poll);
				});
			}
			return poll();
		}); },
	disconnect: function() { demoState.connected = false; demoState.secs = 0; return window.__iceOnly ? iceCtl(['disconnect']) : NarcicAPI.call('disconnect'); },
	listConfigs: function() { return Promise.resolve(PANEL.profiles || []); },
	addConfig: function(text, name, provider, aetherTick) {
		return NarcicAPI.call('addConfig', { text: text, name: name, provider: provider, aetherTick: aetherTick });
	},
	deleteConfig: function(id) { return NarcicAPI.call('deleteConfig', { id: id }); },
	selectConfig: function(id) { return NarcicAPI.call('selectConfig', { id: id }); },
	setAether: function(id, val) { return NarcicAPI.call('setAether', { id: id, val: val }); },
	pingAll: function() { return NarcicAPI.call('pingAll'); },
	getSettings: function() { return Promise.resolve(PANEL.settings || {}); },
	setSetting: function(key, val) { return NarcicAPI.call('setSetting', { key: key, val: val }); },
	saveWifi: function(o) { return NarcicAPI.call('saveWifi', o); },
	saveProvider: function(name, o) { o.name = name; return NarcicAPI.call('saveProvider', o); },
	providerConnect: function(name) { return NarcicAPI.call('providerConnect', { name: name }); },
	firefoxLoginStart: function(o) { return NarcicAPI.call('firefoxLoginStart', o); },
	firefoxLoginVerify: function(code) { return NarcicAPI.call('firefoxLoginVerify', { code: code }); },
	firefoxLoginResend: function() { return NarcicAPI.call('firefoxLoginResend'); },
	windscribeCaptcha: function() { return NarcicAPI.call('windscribeCaptcha'); },
	windscribeFetch: function(o) { return NarcicAPI.call('windscribeFetch', o); },
	updateSubs: function(url) { return NarcicAPI.call('updateSubs', { url: url }); }
};

/* ============================ Panel state ============================ */
var PANEL = { profiles: [], settings: {}, active: '', enabled: false, lang: 'en',
	wifi: {}, status: {}, providers: {}, subscription: '' };
var MARKUP = "<!-- آیکون‌ها -->\n<svg xmlns=\"http://www.w3.org/2000/svg\" style=\"display:none\">\n  <symbol id=\"i-menu\" viewBox=\"0 0 24 24\"><path d=\"M3 6h18M3 12h18M3 18h18\"/></symbol>\n  <symbol id=\"i-close\" viewBox=\"0 0 24 24\"><path d=\"M18 6 6 18M6 6l12 12\"/></symbol>\n  <symbol id=\"i-sun\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41\"/></symbol>\n  <symbol id=\"i-moon\" viewBox=\"0 0 24 24\"><path d=\"M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z\"/></symbol>\n  <symbol id=\"i-home\" viewBox=\"0 0 24 24\"><path d=\"M3 9.5 12 3l9 6.5V20a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 20z\"/><path d=\"M9 21.5v-7h6v7\"/></symbol>\n  <symbol id=\"i-shield\" viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/><path d=\"M9 11.5l2 2 4-4\"/></symbol>\n  <symbol id=\"i-download\" viewBox=\"0 0 24 24\"><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"M7 10l5 5 5-5M12 15V3\"/></symbol>\n  <symbol id=\"i-upload\" viewBox=\"0 0 24 24\"><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"M17 8l-5-5-5 5M12 3v12\"/></symbol>\n  <symbol id=\"i-activity\" viewBox=\"0 0 24 24\"><path d=\"M22 12h-4l-3 9L9 3l-3 9H2\"/></symbol>\n  <symbol id=\"i-cpu\" viewBox=\"0 0 24 24\"><rect x=\"5\" y=\"5\" width=\"14\" height=\"14\" rx=\"2\"/><rect x=\"9.5\" y=\"9.5\" width=\"5\" height=\"5\"/><path d=\"M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3\"/></symbol>\n  <symbol id=\"i-list\" viewBox=\"0 0 24 24\"><path d=\"M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01\"/></symbol>\n  <symbol id=\"i-refresh\" viewBox=\"0 0 24 24\"><path d=\"M23 4v6h-6\"/><path d=\"M1 20v-6h6\"/><path d=\"M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15\"/></symbol>\n  <symbol id=\"i-wifi\" viewBox=\"0 0 24 24\"><path d=\"M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.82 16a6 6 0 0 1 7.36 0M12 20h.01\"/></symbol>\n  <symbol id=\"i-sliders\" viewBox=\"0 0 24 24\"><path d=\"M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6\"/></symbol>\n  <symbol id=\"i-map\" viewBox=\"0 0 24 24\"><path d=\"M1 6v16l7-4 8 4 7-4V2l-7 4-8-4z\"/><path d=\"M8 2v16M16 6v16\"/></symbol>\n  <symbol id=\"i-search\" viewBox=\"0 0 24 24\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M21 21l-4.3-4.3\"/></symbol>\n  <symbol id=\"i-plus\" viewBox=\"0 0 24 24\"><path d=\"M12 5v14M5 12h14\"/></symbol>\n  <symbol id=\"i-power\" viewBox=\"0 0 24 24\"><path d=\"M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10\"/></symbol>\n  <symbol id=\"i-key\" viewBox=\"0 0 24 24\"><path d=\"M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4\"/></symbol>\n  <symbol id=\"i-clock\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.5 2\"/></symbol>\n  <symbol id=\"i-folder\" viewBox=\"0 0 24 24\"><path d=\"M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z\"/><path d=\"M13 3v5h7\"/></symbol>\n  <symbol id=\"i-eye\" viewBox=\"0 0 24 24\"><path d=\"M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></symbol>\n  <symbol id=\"i-eye-off\" viewBox=\"0 0 24 24\"><path d=\"M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 3.9M6.6 6.9C3.6 8.8 2 12 2 12s3.5 7 10 7c1.5 0 2.9-.4 4.1-1\"/><path d=\"M9.9 9.9a3 3 0 0 0 4.2 4.2\"/></symbol>\n  <symbol id=\"i-globe\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z\"/></symbol>\n</svg>\n\n<div class=\"app\">\n  <!-- ===== سایدبار ===== -->\n  <aside class=\"sidebar\" id=\"sidebar\">\n    <div class=\"brand\">\n      <div class=\"mark\">N</div>\n      <div><b>Narcic Gateway</b><small>پنل روتر · OpenWrt</small></div>\n    </div>\n    <nav class=\"nav\">\n      <div class=\"nav-group\">نمای کلی</div>\n      <button class=\"nav-btn on\" data-nav=\"dashboard\"><svg class=\"ic\"><use href=\"#i-home\"/></svg>داشبورد</button>\n      <button class=\"nav-btn\" data-nav=\"radar\"><svg class=\"ic\"><use href=\"#i-activity\"/></svg>رادار پینگ</button>\n\n      <div class=\"nav-group\">اتصال و موتورها</div>\n      <button class=\"nav-btn\" data-nav=\"engines\"><svg class=\"ic\"><use href=\"#i-cpu\"/></svg>موتورها</button>\n      <button class=\"nav-btn\" data-nav=\"configs\"><svg class=\"ic\"><use href=\"#i-list\"/></svg>کانفیگ‌ها</button>\n      <button class=\"nav-btn\" data-nav=\"subs\"><svg class=\"ic\"><use href=\"#i-refresh\"/></svg>اشتراک‌ها</button>\n      <button class=\"nav-btn\" data-nav=\"routing\"><svg class=\"ic\"><use href=\"#i-map\"/></svg>مسیریابی</button>\n\n      <div class=\"nav-group\">سرویس‌های VPN</div>\n      <button class=\"nav-btn\" data-nav=\"windscribe\"><svg class=\"ic\"><use href=\"#i-key\"/></svg>Windscribe</button>\n      <button class=\"nav-btn\" data-nav=\"nordvpn\"><svg class=\"ic\"><use href=\"#i-key\"/></svg>NordVPN</button>\n      <button class=\"nav-btn\" data-nav=\"openvpn\"><svg class=\"ic\"><use href=\"#i-key\"/></svg>OpenVPN</button>\n      <button class=\"nav-btn\" data-nav=\"narcissus\"><svg class=\"ic\"><use href=\"#i-globe\"/></svg>Firefox VPN</button>\n\n      <div class=\"nav-group\">شبکه و سیستم</div>\n      <button class=\"nav-btn\" data-nav=\"wifi\"><svg class=\"ic\"><use href=\"#i-wifi\"/></svg>وای‌فای دانگل</button>\n      <button class=\"nav-btn\" data-nav=\"log\"><svg class=\"ic\"><use href=\"#i-list\"/></svg>لاگ</button>\n      <button class=\"nav-btn\" data-nav=\"settings\"><svg class=\"ic\"><use href=\"#i-sliders\"/></svg>تنظیمات</button>\n    </nav>\n    <div class=\"side-foot\">\n      <b><span class=\"dot ok\" id=\"dev-dot\"></span><span id=\"side-ssid\">NarcicGateway</span></b>\n      NanoPi R2S · OpenWrt (Kwrt)<br>\n      <span id=\"side-wifi\">وای‌فای دانگل</span> · <span dir=\"ltr\">2.4GHz</span><br>\n      دما <span dir=\"ltr\" id=\"side-temp\">—°C</span><br><span dir=\"ltr\" style=\"font-size:20px;font-weight:800\">Narcic v<span data-nrc-version>…</span></span>\n    </div>\n  </aside>\n  <div class=\"backdrop\" id=\"backdrop\"></div>\n\n  <!-- ===== محتوای اصلی ===== -->\n  <div class=\"main\">\n    <header class=\"topbar\">\n      <button class=\"icon-btn menu-btn\" id=\"menu-btn\" aria-label=\"منو\"><svg class=\"ic\"><use href=\"#i-menu\"/></svg></button>\n      <h1 id=\"page-title\">داشبورد</h1><span class=\"chip\" style=\"background:#14532d;color:#fff;font-weight:700\" dir=\"ltr\">v<span data-nrc-version>…</span></span>\n      <div class=\"spacer\"></div>\n      <span class=\"chip hide-sm\"><span class=\"dot off\" id=\"conn-dot\"></span>وضعیت: <b id=\"chip-conn\">قطع</b></span><span class=\"chip hide-sm muse-chip\" id=\"chip-muse\" hidden><span class=\"dot ok\"></span><b>Muse کانکت شده</b></span>\n      <span class=\"chip hide-sm\"><span id=\"exit-ip-label\">IP WAN روتر</span>: <b id=\"exit-ip\">—</b></span>\n      <button class=\"icon-btn\" id=\"theme-btn\" aria-label=\"تغییر تم\"><svg class=\"ic\"><use href=\"#i-sun\"/></svg></button>\n    </header>\n\n    <div class=\"content\">\n\n      <!-- ========== داشبورد ========== -->\n      <section class=\"page on\" data-page=\"dashboard\">\n        <div class=\"card hero\">\n          <div class=\"hero-map\">\n            <svg width=\"100%\" height=\"100%\" viewBox=\"0 0 760 420\" preserveAspectRatio=\"xMidYMid slice\">\n              <defs>\n                <pattern id=\"dots\" width=\"16\" height=\"16\" patternUnits=\"userSpaceOnUse\">\n                  <circle cx=\"3\" cy=\"3\" r=\"2\" style=\"fill:var(--map-dot)\"/>\n                </pattern>\n              </defs>\n              <g style=\"fill:var(--map-bg)\">\n                <path d=\"M60 90 L190 60 L265 95 L240 150 L285 175 L235 215 L205 300 L160 360 L130 300 L95 240 L55 190 Z\"/>\n                <path d=\"M330 80 L470 55 L610 70 L690 120 L640 175 L560 160 L520 220 L455 205 L420 265 L380 210 L340 160 Z\"/>\n                <path d=\"M345 215 L430 205 L470 260 L440 350 L395 400 L365 320 L340 265 Z\"/>\n                <path d=\"M585 300 L680 285 L715 335 L650 375 L590 350 Z\"/>\n              </g>\n              <path d=\"M468 128 Q 380 40 250 118\" fill=\"none\" style=\"stroke:var(--accent)\" stroke-width=\"2.2\" stroke-dasharray=\"1 7\" stroke-linecap=\"round\" opacity=\".8\"/>\n              <circle cx=\"468\" cy=\"128\" r=\"5\" style=\"fill:var(--accent)\"/>\n              <circle cx=\"468\" cy=\"128\" r=\"13\" fill=\"none\" style=\"stroke:var(--map-dot)\" stroke-width=\"1.4\"/>\n              <circle cx=\"250\" cy=\"118\" r=\"4\" style=\"fill:var(--text)\"/>\n            </svg>\n          </div>\n          <div class=\"hero-grid\">\n            <div>\n              <div class=\"conn-state off\" id=\"conn-state\">\n                <span class=\"dot off\"></span>\n                <small>وضعیت اتصال</small>\n                <h2 id=\"conn-label\">قطع است</h2><span class=\"muse-conn-badge\" id=\"muse-conn-badge\" hidden><span class=\"dot ok\"></span>Muse کانکت شده</span>\n              </div>\n              <div class=\"route-line\">\n                <b>تهران، ایران</b>\n                <span style=\"color:var(--text-3)\">⟵</span>\n                <span class=\"badge\" id=\"route-badge\">Tor</span>\n                <span id=\"route-proto\" style=\"color:var(--text-3);font-size:12px\">پروتکل —</span>\n              </div>\n              <div class=\"exit-box\" id=\"exit-country-chip\">\n                <div class=\"exit-box-l1\" style=\"display:flex;align-items:center;gap:12px;direction:ltr\"><span class=\"exit-flag\" id=\"exit-flag\" aria-hidden=\"true\" style=\"margin:0;display:inline-block;flex:none;font-size:28px;line-height:1\">🌐</span><b id=\"exit-country\">نامشخص</b></div>\n                <div class=\"exit-box-l2\" id=\"exit-extra\"></div>\n                <div class=\"exit-box-l3\"><span id=\"exit-ip2-label\">IP خروجی</span>: <b id=\"exit-ip2\" dir=\"ltr\">—</b></div>\n              </div>\n              <div class=\"meta-chips\">\n                <span class=\"chip\"><svg class=\"ic\" style=\"width:14px;height:14px\"><use href=\"#i-clock\"/></svg><span id=\"timer\">00:26:48</span></span><button type=\"button\" id=\"btn-check-host\" class=\"chip\" style=\"border-radius:999px;cursor:pointer;border:1px solid var(--border);font:inherit\">check</button>\n              </div>\n              <p class=\"hero-hint\" id=\"conn-hint\">برای اتصال، روی دکمهٔ سپر بزنید.</p>\n            </div>\n            <div class=\"hero-cta\">\n              <button class=\"ring off\" id=\"btn-connect\" title=\"اتصال / قطع\" aria-label=\"اتصال\">\n                <svg class=\"ic\"><use href=\"#i-shield\"/></svg>\n              </button>\n              <span id=\"btn-connect-lbl\">اتصال</span>\n              \n              <div style=\"display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap\"><button type=\"button\" id=\"btn-change-engine\" class=\"chip\" style=\"border-radius:999px;padding:10px 22px;font-size:15px;font-weight:700;cursor:pointer;border:1px solid var(--border)\">Change</button><button class=\"ping-live\" id=\"btn-ping-live\" type=\"button\" aria-pressed=\"false\" title=\"پینگ واقعی تونل؛ برای شروع بزنید، برای توقف دوباره بزنید\">\n                <span class=\"ping-dot\" aria-hidden=\"true\"></span>\n                <svg class=\"ic\" aria-hidden=\"true\"><use href=\"#i-activity\"/></svg>\n                <span class=\"ping-lbl\" id=\"ping-live-lbl\">پینگ زنده</span>\n                <b class=\"ping-val\" id=\"ping-live-val\" dir=\"ltr\">— ms</b>\n              </button></div>\n            </div>\n          </div>\n        </div>\n\n        <div class=\"stats\">\n          <div class=\"card stat\">\n            <div class=\"lbl\"><svg class=\"ic\"><use href=\"#i-download\"/></svg>دانلود</div>\n            <div class=\"val\" id=\"st-dl\">— <span>MB</span></div>\n            <div class=\"bar\"><i id=\"st-dl-bar\" style=\"width:0%\"></i></div>\n          </div>\n          <div class=\"card stat\">\n            <div class=\"lbl\"><svg class=\"ic\"><use href=\"#i-upload\"/></svg>آپلود</div>\n            <div class=\"val\" id=\"st-ul\">— <span>MB</span></div>\n            <div class=\"bar\"><i id=\"st-ul-bar\" style=\"width:0%\"></i></div>\n          </div>\n          <div class=\"card stat\">\n            <div class=\"lbl\"><svg class=\"ic\"><use href=\"#i-cpu\"/></svg>دماي CPU</div>\n            <div class=\"val\" id=\"st-temp\">— <span>°C</span></div>\n            <div class=\"bar\"><i id=\"st-temp-bar\" style=\"width:0%\"></i></div>\n          </div>\n          <div class=\"card stat ping-card\" id=\"ping-card\" role=\"button\" tabindex=\"0\" aria-pressed=\"false\" title=\"پینگ واقعی تونل؛ برای شروع/توقف بزنید\">\n            <div class=\"ping-head\"><div class=\"lbl\"><svg class=\"ic\"><use href=\"#i-activity\"/></svg>پینگ <span class=\"ping-live-dot\" id=\"ping-card-dot\" aria-hidden=\"true\"></span><span class=\"ping-live-word\" id=\"ping-card-word\">زنده</span></div><div class=\"val\" id=\"st-ping\" dir=\"ltr\">— <span>ms</span></div></div>\n            <svg class=\"ping-chart\" id=\"ping-chart\" viewBox=\"0 0 600 120\" preserveAspectRatio=\"none\" aria-hidden=\"true\"><path class=\"ping-chart-area\" id=\"ping-chart-area\" d=\"\"/><path class=\"ping-chart-line\" id=\"ping-chart-line\" d=\"\"/><circle class=\"ping-chart-dot\" id=\"ping-chart-dot\" r=\"5\" cx=\"-20\" cy=\"-20\"/></svg>\n            <div class=\"ping-foot\"><span id=\"ping-chart-hint\">نمودار زندهٔ تاریخچهٔ پینگ، هر نقطه یک نمونهٔ واقعی</span><span id=\"ping-chart-minmax\" dir=\"ltr\"></span></div>\n          </div>\n        </div>\n\n        <div class=\"card\">\n          <div class=\"card-h\">\n            <div><h3>موتورها</h3><small>وضعیت سریع موتورها — مدیریت کامل در بخش «موتورها»</small></div>\n            <div class=\"spacer\"></div>\n            <div class=\"set-row\" style=\"padding:7px 12px;gap:10px\">\n              <div class=\"grow\"><b style=\"font-size:12px\">اجرای همه موتورها</b></div>\n              <button class=\"switch\" data-setting=\"run_all\" aria-label=\"اجرای همه موتورها\"></button>\n            </div>\n          </div>\n          <div class=\"card-b\">\n            <div class=\"eng-grid\">\n              <button data-engine=\"windscribe\" class=\"eng\" type=\"button\"><span class=\"tag\">W</span><b>Windscribe</b><small>خاموش</small></button>\n              <button data-engine=\"nordvpn\" class=\"eng\" type=\"button\"><span class=\"tag\">N</span><b>NordVPN</b><small>خاموش</small></button>\n              <button data-engine=\"xray\" class=\"eng\" type=\"button\"><span class=\"tag\">X</span><b>Xray</b><small>خاموش</small></button>\n              <button data-engine=\"aether\" class=\"eng\" type=\"button\"><span class=\"tag\">A</span><b>Aether</b><small>خاموش</small></button>\n              <button data-engine=\"icecave\" class=\"eng\" type=\"button\"><span class=\"tag\">IC</span><b>IceCave</b><small>خاموش</small></button>\n              <button data-engine=\"narcissus\" class=\"eng\" type=\"button\"><span class=\"tag\">FX</span><b>Firefox VPN</b><small>خاموش</small></button>\n              <button data-engine=\"tor\" class=\"eng on\" type=\"button\"><span class=\"tag\">T</span><b>Tor</b><small>فعال</small></button>\n              <button data-engine=\"hysteria2\" class=\"eng\" type=\"button\"><span class=\"tag\">H2</span><b>Hysteria2</b><small>خاموش</small></button>\n              <button data-engine=\"psiphon\" class=\"eng\" type=\"button\"><span class=\"tag\">P</span><b>Psiphon</b><small>خاموش</small></button>\n              <button data-engine=\"dnstunnel\" class=\"eng\" type=\"button\" disabled aria-disabled=\"true\" title=\"در OpenWrt پشتیبانی نمی‌شود\" style=\"opacity:.55;cursor:not-allowed\"><span class=\"tag\">DNS</span><b>DNS Tunnel</b><small>در OpenWrt پشتیبانی نمی‌شود</small></button>\n            </div>\n          </div>\n        </div>\n\n              </section>\n      <!-- ========== Windscribe ========== -->\n      <section class=\"page\" data-page=\"nordvpn\" id=\"page-eng-nordvpn\"></section>\n      <!-- ========== OpenVPN ========== -->\n      <section class=\"page\" data-page=\"openvpn\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>OpenVPN</h3><small>اتصال با فایل .ovpn</small></div></div>\n          <div class=\"card-b\">\n            <p class=\"note\">فایل .ovpn را بچسبانید؛ اگر نام کاربری/رمز داخل فایل باشد یا یک بار اینجا ذخیره کنید، هر بار خودکار اعمال می‌شود و دیگر پرسیده نمی‌شود.</p>\n            <div class=\"form-grid\">\n              <div class=\"field\"><label for=\"openvpn-user\">نام کاربری (username)</label><input class=\"input\" id=\"openvpn-user\" placeholder=\"نام کاربری\"></div>\n              <div class=\"field\"><label for=\"openvpn-pass\">رمز عبور</label><input class=\"input\" id=\"openvpn-pass\" type=\"password\" placeholder=\"فقط روی روتر ذخیره می‌شود\"></div>\n              <div class=\"field\"><label for=\"openvpn-server\">سرور</label><select class=\"input\" id=\"openvpn-server\"><option value=\"\">داخل فایل .ovpn است</option></select></div>\n              <div class=\"field\"><label for=\"openvpn-custom\">سرور دستی (اختیاری)</label><input class=\"input\" id=\"openvpn-custom\" placeholder=\"مثل us13531.nordvpn.com\"></div>\n            </div>\n            <label class=\"check\"><input type=\"checkbox\" id=\"openvpn-aether\" checked>تیک Aether (از Aether رد شود)</label>\n            <button class=\"btn block js-act\" data-file-for=\"openvpn-import\"><svg class=\"ic\"><use href=\"#i-folder\"/></svg>انتخاب فایل کانفیگ (.conf · .ovpn · .json)</button>\n            <textarea class=\"input\" id=\"openvpn-import\" rows=\"4\" placeholder=\"یا متن فایل .ovpn را اینجا بچسبانید\"></textarea>\n            <button class=\"btn primary block js-act\">ذخیره و اتصال</button>\n          </div>\n        </div>\n      </section>\n\n            <!-- ========== Firefox VPN ========== -->\n      <section class=\"page\" data-page=\"narcissus\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>Mozilla Firefox VPN (Narcissus)</h3><small>ورود دو مرحله‌ای با حساب Firefox خودتان</small></div></div>\n          <div class=\"card-b\">\n            <p class=\"note\">مرحلهٔ ۱: ایمیل و رمز را بزنید و «ارسال کد» را بزنید تا Firefox کد تأیید بفرستد. مرحلهٔ ۲: کد ایمیل یا اپ احراز هویت را بزنید و «تأیید و اتصال» را بزنید. رمز و کد ذخیره یا در لاگ نوشته نمی‌شود؛ فقط نشست تأییدشده روی روتر می‌ماند.</p>\n            <div class=\"form-grid\">\n              <div class=\"field\"><label for=\"narcissus-user\">ایمیل حساب Firefox</label><input class=\"input\" id=\"narcissus-user\" type=\"email\" placeholder=\"you@example.com\"></div>\n              <div class=\"field\"><label for=\"narcissus-pass\">رمز عبور Firefox</label><input class=\"input\" id=\"narcissus-pass\" type=\"password\" placeholder=\"ذخیره نمی‌شود\"></div>\n              <div class=\"field\"><label for=\"narcissus-server\">سرور</label>\n                <select class=\"input\" id=\"narcissus-server\">\n                  <option value=\"auto\">خودکار (بهترین سرور)</option>\n                  <option value=\"us\">آمریکا</option>\n                  <option value=\"de\">آلمان</option>\n                  <option value=\"nl\">هلند</option>\n                  <option value=\"gb\">انگلستان</option>\n                  <option value=\"fr\">فرانسه</option>\n                  <option value=\"ch\">سوئیس</option>\n                </select>\n              </div>\n            </div>\n            <label class=\"check\"><input type=\"checkbox\" id=\"narcissus-aether\" checked>تیک Aether (از Aether رد شود)</label>\n            <div class=\"form-grid\">\n              <button class=\"btn primary js-act\" id=\"narcissus-send-code\">ارسال کد</button>\n            </div>\n            <p class=\"note\" id=\"narcissus-login-note\">هنوز کدی ارسال نشده است.</p>\n            <div class=\"form-grid\">\n              <div class=\"field\"><label for=\"narcissus-code\">کد تأیید (ایمیل یا اپ احراز هویت)</label><input class=\"input\" id=\"narcissus-code\" type=\"password\" inputmode=\"numeric\" autocomplete=\"one-time-code\" placeholder=\"کد ۶ رقمی — ذخیره نمی‌شود\"></div>\n            </div>\n            <div class=\"form-grid\">\n              <button class=\"btn primary js-act\" id=\"narcissus-verify\">تأیید و اتصال</button>\n              <button class=\"btn js-act\" id=\"narcissus-resend\">ارسال دوباره کد</button>\n              <button class=\"btn danger js-act\">قطع اتصال</button>\n            </div>\n          </div>\n        </div>\n      </section>\n<!-- ========== کانفیگ‌ها ========== -->\n      <section class=\"page\" data-page=\"configs\">\n        <div class=\"card\">\n          <div class=\"card-h\">\n            <div><h3>کانفیگ‌های ذخیره‌شده</h3><small>کم‌پینگ‌ترین به‌صورت خودکار انتخاب می‌شود</small></div>\n            <div class=\"spacer\"></div>\n            <div class=\"search-box\" style=\"min-width:220px\">\n              <svg class=\"ic\"><use href=\"#i-search\"/></svg>\n              <input class=\"input\" id=\"cfg-search-full\" placeholder=\"جستجو…\">\n            </div>\n          </div>\n          <div class=\"card-b\">\n            <div class=\"cfg-list\" id=\"cfg-list-full\"></div>\n          </div>\n        </div>\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>افزودن کانفیگ</h3><small>فایل بدهید، بقیه‌اش خودکار انجام می‌شود</small></div></div>\n          <div class=\"card-b\">\n            <button class=\"btn block js-act\" data-file-for=\"nrc2-import\" type=\"button\"><svg class=\"ic\"><use href=\"#i-folder\"/></svg>انتخاب فایل کانفیگ (.conf · .ovpn · .json)</button>\n            <textarea class=\"input\" id=\"nrc2-import\" rows=\"4\" placeholder=\"یا متن کانفیگ را بچسبانید: vless://… یا [Interface]… یا client / remote … (.ovpn) یا لینک اشتراک\"></textarea>\n            <p class=\"note\">لینک vless / vmess / trojan / ss / hysteria2 / tuic، فایل WireGuard ‏(.conf)، OpenVPN ‏(.ovpn)، JSON یا لینک اشتراک. کشیدن و رهاکردن فایل روی کادر هم کار می‌کند.</p>\n            <div class=\"form-grid\">\n              <div class=\"field\">\n                <label for=\"nrc2-name\">نام (اختیاری)</label>\n                <input class=\"input\" id=\"nrc2-name\" placeholder=\"مثلاً سرور آلمان\">\n              </div>\n              <div class=\"field\">\n                <label for=\"nrc2-provider\">سرویس‌دهنده</label>\n                <select class=\"input\" id=\"nrc2-provider\">\n                  <option value=\"auto\">خودکار</option>\n                  <option value=\"windscribe\">Windscribe (WireGuard .conf)</option>\n                  <option value=\"nordvpn\">NordVPN (NordLynx)</option>\n                </select>\n              </div>\n            </div>\n            <label class=\"check\"><input type=\"checkbox\" id=\"nrc2-aether\" checked>تیک Aether (اول از Aether رد شود، بعد وصل شود)</label>\n            <button class=\"btn primary block js-act\">افزودن و اتصال</button>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== اشتراک‌ها ========== -->\n      <section class=\"page\" data-page=\"subs\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>اشتراک‌ها</h3><small>به‌روزرسانی خودکار کانفیگ‌ها از لینک اشتراک</small></div></div>\n          <div class=\"card-b\">\n            <div class=\"field\">\n              <label for=\"sub-url\">لینک اشتراک</label>\n              <input class=\"input\" id=\"sub-url\" dir=\"ltr\" placeholder=\"https://…\">\n            </div>\n            <p class=\"note\">لینک اشتراک را در «افزودن کانفیگ» هم می‌توانید بچسبانید؛ اینجا فقط برای به‌روزرسانی دوره‌ای است.</p>\n            <div class=\"form-grid\">\n              <button class=\"btn js-act\"><svg class=\"ic\"><use href=\"#i-refresh\"/></svg>به‌روزرسانی اشتراک</button>\n              <button class=\"btn js-act\"><svg class=\"ic\"><use href=\"#i-plus\"/></svg>گرفتن همهٔ کانفیگ‌های NordVPN (خودکار)</button>\n            </div>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== رادار پینگ ========== -->\n      <section class=\"page\" data-page=\"radar\">\n        <div class=\"card\">\n          <div class=\"card-h\">\n            <div><h3>رادار پینگ</h3><small>پینگ واقعی همهٔ کانفیگ‌ها سنجیده می‌شود</small></div>\n            <div class=\"spacer\"></div>\n            <button class=\"btn primary sm\" id=\"btn-ping\"><svg class=\"ic\"><use href=\"#i-activity\"/></svg>سنجش پینگ همه</button>\n          </div>\n          <div class=\"card-b\">\n            <p class=\"note\">با روشن بودن «انتخاب خودکار بهترین سرور» در بخش مسیریابی، بعد از هر سنجش، کم‌پینگ‌ترین کانفیگ فعال می‌شود.</p>\n            <div class=\"cfg-list\" id=\"radar-list\"></div>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== مسیریابی ========== -->\n      <section class=\"page\" data-page=\"routing\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>مسیریابی</h3><small>قوانین عبور ترافیک از تانل</small></div></div>\n          <div class=\"card-b\">\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>تیک اتر پیش‌فرض</b><small>هر پروتکل از اتر رد شود، مگر خاموش باشد</small></div>\n              <button class=\"switch\" data-setting=\"aether_default\" aria-label=\"تیک اتر پیش‌فرض\"></button>\n            </div>\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>عبور مستقیم شبکهٔ محلی</b><small>ماینرها و دستگاه‌های خانه مستقیم بمانند</small></div>\n              <button class=\"switch on\" data-setting=\"lan_bypass\" aria-label=\"عبور مستقیم شبکهٔ محلی\"></button>\n            </div>\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>Kill Switch</b><small>اگر تانل افتاد، اینترنت قطع شود</small></div>\n              <button class=\"switch\" data-setting=\"kill_switch\" aria-label=\"Kill Switch\"></button>\n            </div>\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>انتخاب خودکار بهترین سرور</b><small>بر اساس کمترین پینگ رادار</small></div>\n              <button class=\"switch\" data-setting=\"auto_best\" aria-label=\"انتخاب خودکار بهترین سرور\"></button>\n            </div>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== وای‌فای دانگل ========== -->\n      <section class=\"page\" data-page=\"wifi\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>وای‌فای دانگل</h3><small>تنظیمات دانگل TL-WN821N</small></div></div>\n          <div class=\"card-b\">\n            <p class=\"note warn\" id=\"wifi-warn\">دانگل وصل نیست؛ تنظیمات را همین‌جا ذخیره کنید، هر وقت دانگل را وصل کنید AP با همین نام و رمز خودش راه می‌افتد.</p>\n            <p class=\"note\">نام وای‌فای (SSID)، رمز، کانال و روشن/خاموش بودن دانگل را اینجا عوض کنید. ذخیره که شود همان لحظه اعمال می‌شود؛ اگر با وای‌فای وصل هستید، با نام جدید دوباره وصل شوید.</p>\n            <div class=\"form-grid\">\n              <div class=\"field\">\n                <label for=\"wifi-ssid\">نام وای‌فای (SSID)</label>\n                <input class=\"input\" id=\"wifi-ssid\" maxlength=\"32\" placeholder=\"NarcicGateway\">\n              </div>\n              <div class=\"field\">\n                <label for=\"wifi-pass\">رمز وای‌فای (دست‌کم ۸ حرف؛ پیش‌فرض: narcic1234)</label>\n                <div style=\"display:flex;gap:8px;align-items:center\"><input class=\"input\" id=\"wifi-pass\" type=\"password\" placeholder=\"********\" style=\"flex:1\"><button class=\"btn sm js-act\" type=\"button\" id=\"wifi-pass-eye\" aria-label=\"نمایش رمز وای‌فای\" title=\"نمایش/پنهان رمز\"><svg class=\"ic\"><use href=\"#i-eye\"/></svg></button></div>\n              </div>\n              <div class=\"field\">\n                <label for=\"wifi-channel\">کانال</label>\n                <select class=\"input\" id=\"wifi-channel\">\n                  <option value=\"auto\" selected>خودکار (auto)</option>\n                  <option value=\"1\">کانال 1</option><option value=\"2\">کانال 2</option><option value=\"3\">کانال 3</option>\n                  <option value=\"4\">کانال 4</option><option value=\"5\">کانال 5</option><option value=\"6\">کانال 6</option>\n                  <option value=\"7\">کانال 7</option><option value=\"8\">کانال 8</option><option value=\"9\">کانال 9</option>\n                  <option value=\"10\">کانال 10</option><option value=\"11\">کانال 11</option><option value=\"12\">کانال 12</option>\n                  <option value=\"13\">کانال 13</option>\n                </select>\n              </div>\n            </div>\n            <label class=\"check\"><input type=\"checkbox\" id=\"wifi-on\" checked>وای‌فای دانگل روشن باشد</label>\n            <button class=\"btn primary block js-act\">ذخیره و اعمال</button>\n            <p class=\"note\">پورت LAN و وای‌فای دانگل یک شبکه‌اند.</p>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== لاگ ========== -->\n      <section class=\"page\" data-page=\"log\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>لاگ</h3><small>همهٔ کارهای پنل و موتورها اینجا ثبت می‌شود</small></div></div>\n          <div class=\"card-b\">\n            <p class=\"note\">رمز، کد دو مرحله‌ای و متن کانفیگ در لاگ نوشته نمی‌شود.</p>\n            <div class=\"log-btns\">\n              <select class=\"input\" id=\"nrc-log-level\" aria-label=\"فیلتر لاگ\">\n                <option value=\"all\">همه لاگ</option>\n                <option value=\"error\">فقط خطاها</option>\n                <option value=\"info\">فقط اطلاع‌رسانی</option>\n                <option value=\"debug\">فقط جزئیات (DEBUG)</option>\n              </select>\n              <button class=\"btn sm js-act\" type=\"button\">تازه‌سازی</button>\n              <button class=\"btn sm js-act\" type=\"button\">پاک کردن لاگ</button>\n              <button class=\"btn sm js-act\" type=\"button\">کپی لاگ</button>\n              <button class=\"btn sm js-act\" type=\"button\" id=\"nrc-log-github\">ارسال لاگ به GitHub</button>\n            </div>\n            <p class=\"note\">ارسال مستقیم به GitHub از همین منو: رمز، کانفیگ، MAC و IP خصوصی قبل از ارسال پاک می‌شود و هیچ فایلی دانلود نمی‌شود. برای ارسال کاملاً مستقیم، توکن GitHub را یک بار اینجا وارد و ذخیره کنید؛ توکن فقط روی همین روتر می‌ماند و داخل برنامه نیست. اگر توکن نباشد، صفحه Issue با لاگ پاک‌سازی‌شده آماده باز می‌شود و فقط یک کلیک Submit می‌زنید.</p>\n            <div class=\"log-btns\"><input class=\"input\" id=\"nrc-gh-token\" type=\"password\" placeholder=\"توکن GitHub (اختیاری، فقط روی روتر)\" autocomplete=\"off\"><button class=\"btn sm js-act\" type=\"button\">ذخیره توکن گیت‌هاب</button></div>\n            <pre class=\"nrc-log\" id=\"nrc-log\">در حال خواندن لاگ…</pre>\n          </div>\n        </div>\n      </section>\n\n      <!-- ========== تنظیمات ========== -->\n      <section class=\"page\" data-page=\"settings\">\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>تنظیمات عمومی</h3><small>رفتار کلی پنل</small></div></div>\n          <div class=\"card-b\">\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>اجرای همه موتورها</b><small>Windscribe / NordVPN / Xray / sing-box / Aether / Tor با هم اجرا شوند</small></div>\n              <button class=\"switch\" data-setting=\"run_all\" aria-label=\"اجرای همه موتورها\"></button>\n            </div>\n            <div class=\"set-row\">\n              <div class=\"grow\"><b>ظاهر پنل</b><small>حالت تاریک یا روشن</small></div>\n              <div style=\"display:flex;gap:8px\">\n                <button class=\"btn sm js-theme\" data-mode=\"dark\"><svg class=\"ic\" style=\"width:14px;height:14px\"><use href=\"#i-moon\"/></svg>تاریک</button>\n                <button class=\"btn sm js-theme\" data-mode=\"light\"><svg class=\"ic\" style=\"width:14px;height:14px\"><use href=\"#i-sun\"/></svg>روشن</button><button class=\"btn sm js-lang\" data-lang=\"en\">English</button><button class=\"btn sm js-lang\" data-lang=\"fa\">فارسی</button>\n              </div>\n            </div>\n            <p class=\"note\">وای‌فای دانگل: NarcicGateway — نام، رمز و کانال آن را در صفحهٔ «وای‌فای دانگل» عوض کنید. پورت LAN و وای‌فای یک شبکه‌اند.</p>\n          </div>\n        </div>\n        <div class=\"card\" id=\"nrc-theme-card\">\n          <div class=\"card-h\"><div><h3>تم</h3><small>تم پنل را انتخاب کنید؛ روی مودم ذخیره می‌شود و بعد از ری‌استارت و آپدیت می‌ماند</small></div></div>\n          <div class=\"card-b\">\n            <div style=\"display:flex;flex-wrap:wrap;gap:10px\" id=\"nrc-theme-list\">\n              <button class=\"btn sm js-skin\" type=\"button\" data-skin=\"default\"><span style=\"display:inline-block;width:14px;height:14px;border-radius:50%;background:#19b877;vertical-align:-2px;margin-inline-end:6px\"></span>پیش‌فرض</button>\n              <button class=\"btn sm js-skin\" type=\"button\" data-skin=\"ocean\"><span style=\"display:inline-block;width:14px;height:14px;border-radius:50%;background:#1f7ae0;vertical-align:-2px;margin-inline-end:6px\"></span>آبی اقیانوسی</button>\n              <button class=\"btn sm js-skin\" type=\"button\" data-skin=\"violet\"><span style=\"display:inline-block;width:14px;height:14px;border-radius:50%;background:#7c4dff;vertical-align:-2px;margin-inline-end:6px\"></span>بنفش</button>\n              <button class=\"btn sm js-skin\" type=\"button\" data-skin=\"crimson\"><span style=\"display:inline-block;width:14px;height:14px;border-radius:50%;background:#d93025;vertical-align:-2px;margin-inline-end:6px\"></span>قرمز</button>\n              <button class=\"btn sm js-skin\" type=\"button\" data-skin=\"gold\"><span style=\"display:inline-block;width:14px;height:14px;border-radius:50%;background:#c49002;vertical-align:-2px;margin-inline-end:6px\"></span>طلایی</button>\n            </div>\n            <p class=\"note\" id=\"nrc-theme-msg\">حالت تاریک/روشن از «ظاهر پنل» در تنظیمات عمومی عوض می‌شود و با تم انتخابی کار می‌کند.</p>\n          </div>\n        </div>\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>آپدیت</h3><small>دانلود و نصب آنلاین از GitHub</small></div></div>\n          <div class=\"card-b\">\n            <button id=\"narcic-update-btn\" class=\"btn js-act\" type=\"button\"><svg class=\"ic\"><use href=\"#i-refresh\"/></svg>بررسی و نصب آپدیت از GitHub</button>\n            <div class=\"update-progress\" id=\"narcic-update-progress\" hidden>\n              <div class=\"update-progress-head\"><span id=\"narcic-update-stage\">در حال دانلود…</span><b id=\"narcic-update-pct\" dir=\"ltr\">0%</b></div>\n              <div class=\"update-progress-track\" role=\"progressbar\" aria-label=\"پیشرفت آپدیت\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"0\" id=\"narcic-update-bar-wrap\"><i id=\"narcic-update-bar\" style=\"width:0%\"></i></div>\n              <div class=\"update-progress-scale\" dir=\"ltr\"><span>0%</span><span>100%</span></div>\n            </div>\n          </div>\n        </div>\n        <div class=\"card\">\n          <div class=\"card-h\"><div><h3>درباره</h3><small>اطلاعات نسخه</small></div></div>\n          <div class=\"card-b\">\n            <div class=\"form-grid\" style=\"gap:8px;font-size:13px;color:var(--text-2)\">\n              <div style=\"font-size:30px;line-height:1.25;font-weight:800;color:var(--text)\"><b>Narcic Gateway</b> <span dir=\"ltr\" style=\"font-size:34px;font-weight:900;letter-spacing:.5px\">v<span data-nrc-version>…</span></span></div>\n              <div>LuCI · OpenWrt (Kwrt 25.12)</div>\n              <div>سخت‌افزار: NanoPi R2S</div>\n              <div>وای‌فای دانگل: TP-Link TL-WN821N</div>\n            </div>\n          </div>\n        </div>\n      </section>\n\n    </div>\n\n    <footer class=\"foot\">\n      <span>Narcic Gateway <span data-nrc-version>…</span> · Powered by LuCI · OpenWrt / Kwrt — NanoPi R2S</span>\n      <span>نسخهٔ بازطراحی‌شدهٔ تم · متصل به بک‌اند روتر</span>\n    </footer>\n  </div>\n</div>\n\n<div id=\"toast\"></div>";

/* ============================ Toast ============================ */
var Toast = {
	show: function(root, msg, isErr) {
		msg = String(msg == null ? '' : msg).trim();
		if (!msg) return;
		logPanel(isErr ? 'ERROR' : 'INFO', 'panel-toast', msg);
		var box = root.querySelector('#toast');
		if (!box) return;
		var t = document.createElement('div');
		t.className = 'toast' + (isErr ? ' err' : '');
		t.textContent = msg;
		box.appendChild(t);
		setTimeout(function() { t.remove(); }, 3200);
	}
};
/* Native LuCI modal confirmation (no alert/confirm). */
function confirmModal(title, msg, okLabel) {
	return new Promise(function(resolve) {
		if (typeof ui === 'undefined' || !ui.showModal) { resolve(false); return; }
		var done = false;
		function finish(v) {
			if (done) return;
			done = true;
			ui.hideModal();
			resolve(v);
		}
		ui.showModal(title, [
			E('p', {}, msg),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn',
					'click': function() { finish(false); } }, 'انصراف'),
				' ',
				E('button', { 'class': 'btn cbi-button-action important',
					'click': function() { finish(true); } }, okLabel || 'تأیید')
			])
		]);
	});
}
function run(root, btn, fn, okMsg, reload) {
	if (btn) btn.disabled = true;
	logPanel('DEBUG', 'panel-action', 'شروع اکشن پنل' + (okMsg ? ': ' + okMsg : ''));
	return Promise.resolve().then(fn).then(function(out) {
		logPanel('INFO', 'panel-action', 'اکشن پنل موفق بود' + (okMsg ? ': ' + okMsg : ''));
		Toast.show(root, okMsg || (typeof out === 'string' ? out : ''));
		if (reload && !DEMO) setTimeout(function() { location.reload(); }, 700);
		else if (btn) btn.disabled = false;
		return out;
	}).catch(function(e) {
		logPanel('ERROR', 'panel-action', 'اکشن پنل ناموفق بود: ' + (e.message || T.failed));
		Toast.show(root, e.message || T.failed, true);
		if (btn) btn.disabled = false;
		throw e;
	});
}
function fmtClock(sec) {
	sec = Math.max(0, Math.floor(sec || 0));
	var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60;
	return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x;
}
function esc(s) {
	return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
		return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
	});
}

/* Flags served from the router itself (Reza 2026-12-30: many flags
   never arrived from flagcdn through the tunnel/filtering, LU/LV/NL
   etc. showed nothing while JP/KR loaded). Local files under
   /luci-static/resources/narcic/flags/ cover every ISO code, so
   Windscribe, Firefox, Xray and the exit flag never depend on an
   external CDN. Unknown country stays honest: no fake flag. */
function flagImg(cc, w, h) {
	cc = String(cc || '').trim().toUpperCase();
	if (!/^[A-Z]{2}$/.test(cc) || cc === 'XX') return '';
	return '<img alt="' + cc + '" width="' + (w || 48) + '" height="' + (h || 36) +
		'" loading="lazy" style="border-radius:10px;vertical-align:middle;margin-inline-end:10px;flex:none;object-fit:cover;border:1px solid rgba(15,23,42,.10);box-shadow:0 3px 10px rgba(15,23,42,.16)" ' +
		'src="/luci-static/resources/narcic/flags/' + cc.toLowerCase() + '.png" ' +
		'onerror="this.outerHTML=\'<span class=chip>' + cc + '</span>\'">';
}
var XR_COUNTRY_NAMES = {
	usa:'US','united states':'US',america:'US',germany:'DE',deutschland:'DE',
	netherlands:'NL',holland:'NL',france:'FR',russia:'RU',switzerland:'CH',
	finland:'FI',sweden:'SE',norway:'NO',denmark:'DK',poland:'PL',czech:'CZ',
	austria:'AT',belgium:'BE',spain:'ES',italy:'IT',portugal:'PT',ireland:'IE',
	'estonia':'EE',latvia:'LV',lithuania:'LT',luxembourg:'LU',moldova:'MD',
	'macedonia':'MK','north macedonia':'MK',mexico:'MX',malaysia:'MY',
	nigeria:'NG',japan:'JP',korea:'KR','south korea':'KR',kenya:'KE',
	singapore:'SG','south africa':'ZA',thailand:'TH',philippines:'PH',
	ghana:'GH',turkey:'TR',canada:'CA',india:'IN',brazil:'BR',australia:'AU',
	'new zealand':'NZ',argentina:'AR',chile:'CL',colombia:'CO',peru:'PE',
	ukraine:'UA',romania:'RO',bulgaria:'BG',hungary:'HU',greece:'GR',
	croatia:'HR',serbia:'RS',slovakia:'SK',slovenia:'SI',iceland:'IS',
	'hong kong':'HK',taiwan:'TW',vietnam:'VN',indonesia:'ID',pakistan:'PK',
	'uae':'AE',emirates:'AE',qatar:'QA',israel:'IL',georgia:'GE',armenia:'AM',
	azerbaijan:'AZ',kazakhstan:'KZ',uzbekistan:'UZ',kyrgyzstan:'KG',
	england:'GB',britain:'GB','united kingdom':'GB',london:'GB',frankfurt:'DE',
	amsterdam:'NL',paris:'FR',warsaw:'PL',prague:'CZ',vienna:'AT',zurich:'CH',
	stockholm:'SE',oslo:'NO',helsinki:'FI',copenhagen:'DK',dublin:'IE',
	madrid:'ES',milan:'IT',lisbon:'PT',brussels:'BE',budapest:'HU',
	bucharest:'RO',sofia:'BG',zagreb:'HR',belgrade:'RS',bratislava:'SK',
	ljubljana:'SI',tallinn:'EE',riga:'LV',vilnius:'LT',chisinau:'MD',
	skopje:'MK',queretaro:'MX','kuala lumpur':'MY',lagos:'NG',tokyo:'JP',
	seoul:'KR',nairobi:'KE',bangkok:'TH',manila:'PH',accra:'GH',istanbul:'TR',
	toronto:'CA',mumbai:'IN','sao paulo':'BR',sydney:'AU',auckland:'NZ',
	'buenos aires':'AR',santiago:'CL',bogota:'CO',lima:'PE',kyiv:'UA',
	kiev:'UA',athens:'GR',reykjavik:'IS','hongkong':'HK',taipei:'TW',
	hanoi:'VN',jakarta:'ID',karachi:'PK',dubai:'AE',doha:'QA','tel aviv':'IL',
	tbilisi:'GE',yerevan:'AM',baku:'AZ',almaty:'KZ',tashkent:'UZ',
	'美国':'US','德国':'DE','荷兰':'NL','法国':'FR','俄罗斯':'RU','瑞士':'CH',
	'芬兰':'FI','瑞典':'SE','挪威':'NO','丹麦':'DK','波兰':'PL','捷克':'CZ',
	'奥地利':'AT','比利时':'BE','西班牙':'ES','意大利':'IT','葡萄牙':'PT',
	'爱尔兰':'IE','日本':'JP','韩国':'KR','新加坡':'SG','泰国':'TH',
	'菲律宾':'PH','土耳其':'TR','加拿大':'CA','印度':'IN','巴西':'BR',
	'澳大利亚':'AU','乌克兰':'UA','香港':'HK','台湾':'TW','越南':'VN',
	'印度尼西亚':'ID','巴基斯坦':'PK','阿联酋':'AE','以色列':'IL',
	'哈萨克斯坦':'KZ','英国':'GB','伦敦':'GB',
	'آلمان':'DE','هلند':'NL','فرانسه':'FR','روسیه':'RU','آمریکا':'US',
	'انگلستان':'GB','ترکیه':'TR','کانادا':'CA','ژاپن':'JP','کره':'KR',
	'سنگاپور':'SG','سوئد':'SE','نروژ':'NO','فنلاند':'FI','لهستان':'PL',
	'اتریش':'AT','اسپانیا':'ES','ایتالیا':'IT','امارات':'AE','قطر':'QA',
	'گرجستان':'GE','ارمنستان':'AM','آذربایجان':'AZ','قزاقستان':'KZ',
	'اوکراین':'UA','هند':'IN','برزیل':'BR','استرالیا':'AU','سوئیس':'CH',
	'دانمارک':'DK','ایرلند':'IE','بلژیک':'BE','پرتغال':'PT','یونان':'GR',
	'مجارستان':'HU','رومانی':'RO','بلغارستان':'BG','کرواسی':'HR',
	'صربستان':'RS','اسلواکی':'SK','استونی':'EE','لتونی':'LV','لیتوانی':'LT',
	'لوکزامبورگ':'LU','مولداوی':'MD','مقدونیه':'MK','مکزیک':'MX','مالزی':'MY',
	'نیجریه':'NG','کنیا':'KE','آفریقای جنوبی':'ZA','تایلند':'TH',
	'فیلیپین':'PH','غنا':'GH','هنگ کنگ':'HK','تایوان':'TW','ویتنام':'VN',
	'اندونزی':'ID','پاکستان':'PK','اسرائیل':'IL','ازبکستان':'UZ',
	'словакия':'SK','сша':'US','германия':'DE','нидерланды':'NL','франция':'FR','россия':'RU','швейцария':'CH','финляндия':'FI','швеция':'SE','норвегия':'NO','дания':'DK','польша':'PL','чехия':'CZ','австрия':'AT','бельгия':'BE','испания':'ES','италия':'IT','португалия':'PT','ирландия':'IE','эстония':'EE','латвия':'LV','литва':'LT','люксембург':'LU','молдова':'MD','македония':'MK','мексика':'MX','малайзия':'MY','нигерия':'NG','япония':'JP','корея':'KR','кения':'KE','сингапур':'SG','юар':'ZA','таиланд':'TH','филиппины':'PH','гана':'GH','турция':'TR','канада':'CA','индия':'IN','бразилия':'BR','австралия':'AU','аргентина':'AR','чили':'CL','колумбия':'CO','перу':'PE','украина':'UA','румыния':'RO','болгария':'BG','венгрия':'HU','греция':'GR','хорватия':'HR','сербия':'RS','словения':'SI','исландия':'IS','гонконг':'HK','тайвань':'TW','вьетнам':'VN','индонезия':'ID','пакистан':'PK','оаэ':'AE','катар':'QA','израиль':'IL','грузия':'GE','армения':'AM','азербайджан':'AZ','казахстан':'KZ','узбекистан':'UZ','англия':'GB','великобритания':'GB'
};
var XR_CC_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
/* Country from a config name: flag emoji in the name first, then a
   standalone ISO code token (us/US/sk), then a country/city name in
   English, Chinese or Persian. XX/unknown -> '' (no fake flag). */
function xrCountryFromName(name) {
	name = String(name || '');
	var cps = Array.from(name);
	for (var i = 0; i + 1 < cps.length; i++) {
		var a = cps[i].codePointAt(0), b = cps[i + 1].codePointAt(0);
		if (a >= 0x1F1E6 && a <= 0x1F1FF && b >= 0x1F1E6 && b <= 0x1F1FF) {
			var cc = String.fromCharCode(65 + a - 0x1F1E6, 65 + b - 0x1F1E6);
			if (XR_CC_CODES.indexOf(cc) >= 0) return cc;
		}
	}
	var lower = name.toLowerCase();
	var keys = Object.keys(XR_COUNTRY_NAMES).sort(function(x, y) { return y.length - x.length; });
	for (var k = 0; k < keys.length; k++) {
		if (lower.indexOf(keys[k]) >= 0) return XR_COUNTRY_NAMES[keys[k]];
	}
	var toks = name.split(/[^A-Za-z]+/).filter(function(x) { return x; });
	for (var t = 0; t < toks.length; t++) {
		var raw = toks[t], tok = raw.toUpperCase();
		if (tok.length !== 2 || XR_CC_CODES.indexOf(tok) < 0 || tok === 'XX') continue;
		/* Trust an UPPERCASE code token anywhere (US, DE, SK), or a
		   lowercase code only at the very start (us-01, sk_2); random
		   2-letter words inside a name are not a country. */
		if (raw === tok) return tok;
		if (t === 0 && /^[a-z]{2}[-_|\s]/.test(name)) return tok;
		/* hy2 names often carry the code mid-name: hy2-us-01,
		   [sk] hy2, name_de_2. Accept a lowercase code token when it
		   is not a common English word. */
		if (raw === raw.toLowerCase() && 'in it is at be by do go me my no of on or so to up an as if'.split(' ').indexOf(raw) < 0) return tok;
	}
	return '';
}

/* ============================ Config rows ============================ */
function configRowHTML(p, withActs) {
	var isActive = p.id === PANEL.active;
	var code = (p.country || (p.engine || 'N').slice(0, 2)).toUpperCase();
	var ping = parseInt(p.ping, 10);
	var bars = [8, 13, 18, 23].map(function(h, i) {
		var cls = !ping ? '' : (ping < [400, 250, 140, 70][i] ? 'hi' : 'lo');
		return '<i class="' + cls + '" style="height:' + h + 'px"></i>';
	}).join('');
	var acts = withActs ?
		'<div class="cfg-acts">' +
		'<label class="check" title="تیک Aether"><input type="checkbox" data-aether-for="' +
			esc(p.id) + '"' + (p.aether === '1' ? ' checked' : '') + '>Aether</label>' +
		(isActive
			? '<button class="btn sm primary" disabled>' + T.active + '</button>'
			: '<button class="btn sm" data-select="' + esc(p.id) + '">' + T.select + '</button>') +
		'<button class="btn sm danger" data-delete="' + esc(p.id) + '">' + T.del + '</button></div>' : '';
	return '<div class="cfg-row' + (isActive ? ' active' : '') + '" data-cfg="' + esc(p.id) +
		'" data-ping="' + (ping || 99999) + '" data-search="' +
		esc(((p.name || '') + ' ' + (p.engine || '') + ' ' + (p.host || '')).toLowerCase()) + '">' +
		'<span class="flag">' + esc(code) + '</span>' +
		'<div class="grow"><b>' + esc(p.name || p.id) + '</b><small>' + esc(p.engine || '') +
		(p.host ? ' · ' + esc(p.host) : '') + ' · پینگ: <b>' +
		(ping ? ping + ' ms' : '—') + '</b></small></div>' +
		'<span class="ping-bars">' + bars + '</span>' + acts + '</div>';
}
function renderConfigs(root) {
	var rows = PANEL.profiles || [];
	var html = rows.length ? rows.map(function(p) { return configRowHTML(p, true); }).join('')
		: '<p class="note">' + T.emptyConfigs + '</p>';
	var radar = rows.slice().sort(function(a, b) {
		return (parseInt(a.ping, 10) || 99999) - (parseInt(b.ping, 10) || 99999);
	});
	['#cfg-list', '#cfg-list-full'].forEach(function(sel) {
		var el = root.querySelector(sel); if (el) el.innerHTML = html;
	});
	var rl = root.querySelector('#radar-list');
	if (rl) rl.innerHTML = radar.length
		? radar.map(function(p) { return configRowHTML(p, false); }).join('')
		: '<p class="note">' + T.emptyConfigs + '</p>';
}

/* ============================ Validation ============================ */
function warnNote(root, pageId, msg) {
	var page = root.querySelector('[data-page="' + pageId + '"] .card-b');
	if (!page) return;
	var old = page.querySelector('.note.warn.nrc-form-err');
	if (old) old.remove();
	if (!msg) return;
	var n = document.createElement('p');
	n.className = 'note warn nrc-form-err'; n.textContent = msg;
	page.insertBefore(n, page.firstChild);
}
var Validate = {
	wifi: function(ssid, pass) {
		if (!ssid) return T.ssidEmpty;
		if (ssid.length > 32) return T.ssidLong;
		if (pass && pass.length < 8) return T.wifiPassShort;
		return '';
	},
	email: function(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : T.emailBad; },
	sub: function(v) { return /^(https:\/\/|subs:\/\/)/.test(v) ? '' : T.subBad; }
};

/* ============================ Upload ============================ */
function readConfigFile(root, file, done) {
	if (!file) { logPanel('DEBUG', 'panel-file', 'انتخاب فایل لغو شد'); return; }
	logPanel('INFO', 'panel-file', 'فایل انتخاب شد: ' + file.name + ' (' + file.size + ' بایت)');
	if (!/\.(conf|ovpn|json|txt)$/i.test(file.name)) {
		logPanel('ERROR', 'panel-file', 'پسوند فایل کانفیگ نامعتبر است: ' + file.name);
		Toast.show(root, T.badFile, true); return;
	}
	if (file.size > 1048576) {
		logPanel('ERROR', 'panel-file', 'فایل کانفیگ خیلی بزرگ است: ' + file.size + ' بایت');
		Toast.show(root, T.bigFile, true); return;
	}
	var reader = new FileReader();
	reader.onload = function() {
		var text = String(reader.result || '').trim();
		if (!text) {
			logPanel('ERROR', 'panel-file', 'فایل کانفیگ خالی است: ' + file.name);
			Toast.show(root, T.emptyFile, true); return;
		}
		logPanel('INFO', 'panel-file', 'فایل خوانده شد: ' + file.name +
			' (' + text.length + ' حرف، متن در لاگ نوشته نمی‌شود)');
		done(text, file.name);
	};
	reader.onerror = function() {
		logPanel('ERROR', 'panel-file', 'خواندن فایل کانفیگ نشد: ' + file.name);
		Toast.show(root, T.readFail, true);
	};
	reader.readAsText(file);
}
function bindUpload(root, btn, targetId, after) {
	var input = document.createElement('input');
	input.type = 'file'; input.accept = '.conf,.ovpn,.json,.txt';
	input.style.display = 'none';
	btn.parentNode.insertBefore(input, btn.nextSibling);
	input.addEventListener('change', function() {
		readConfigFile(root, input.files[0], function(text, fname) {
			var ta = root.querySelector('#' + targetId);
			if (ta) ta.value = text;
			if (after) after(text, fname);
		});
		input.value = '';
	});
	btn.addEventListener('click', function() {
		logPanel('DEBUG', 'panel-file', 'دکمه انتخاب فایل کانفیگ زده شد');
		input.click();
	});
	var ta = root.querySelector('#' + targetId);
	if (ta) {
		['dragenter', 'dragover'].forEach(function(ev) {
			ta.addEventListener(ev, function(e) { e.preventDefault(); ta.classList.add('drag-over'); });
		});
		['dragleave', 'drop'].forEach(function(ev) {
			ta.addEventListener(ev, function(e) { e.preventDefault(); ta.classList.remove('drag-over'); });
		});
		ta.addEventListener('drop', function(e) {
			logPanel('INFO', 'panel-import', 'فایل کانفیگ روی کادر کشیده و رها شد');
			var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
			readConfigFile(root, f, function(text, fname) {
				ta.value = text;
				if (after) after(text, fname);
			});
		});
	}
}

/* ============================ Init (modules) ============================ */

/* ===== Language: English default for the whole menu (Reza), Persian
   selectable. Panel language comes from UCI narcic.main.language
   (default en); set-language also syncs luci.main.lang so the whole
   LuCI/Kwrt menu follows. Untranslated strings stay as-is. ===== */
var NRC_I18N_EN = {"قطع پل": "Disconnect Bridge", "فعال‌کردن پل": "Enable Bridge", "ساخت QR اتصال Muse": "Create Muse QR", "باطل‌کردن QR": "Revoke QR", "وضعیت پل": "Bridge status", "کلید پل روی روتر ذخیره است؛ این کادر خالی بماند همان کلید می‌ماند": "Bridge key is stored on the router; leave this box empty to keep it", "کلیدی روی روتر ذخیره نشده است": "No key stored on the router", "پنل روتر · OpenWrt": "Router panel · OpenWrt", "نمای کلی": "Overview", "داشبورد": "Dashboard", "رادار پینگ": "Ping radar", "اتصال و موتورها": "Connection & engines", "موتورها": "Engines", "کانفیگ‌ها": "Configs", "اشتراک‌ها": "Subscriptions", "مسیریابی": "Routing", "سرویس‌های VPN": "VPN services", "شبکه و سیستم": "Network & system", "وای‌فای دانگل": "Dongle Wi-Fi", "لاگ": "Log", "تنظیمات": "Settings", "دما": "Temp", "وضعیت:": "Status:", "قطع": "Disconnected", "IP WAN روتر": "Router WAN IP", "وضعیت اتصال": "Connection status", "قطع است": "Disconnected", "تهران، ایران": "Tehran, Iran", "پروتکل —": "Protocol —", "پروتکل": "Protocol", "کشور خروج": "Exit country", "نامشخص": "Unknown", "برای اتصال، روی دکمهٔ سپر بزنید.": "Tap the shield button to connect.", "برای قطع، روی دکمه بزنید.": "Tap the button to disconnect.", "اتصال": "Connect", "پینگ زنده": "Live ping", "دانلود": "Download", "آپلود": "Upload", "دماي CPU": "CPU temp", "دمای CPU": "CPU temp", "پینگ": "Ping", "زنده": "Live", "نمودار زندهٔ تاریخچهٔ پینگ، هر نقطه یک نمونهٔ واقعی": "Live ping history chart, each point is a real sample", "وضعیت سریع موتورها — مدیریت کامل در بخش «موتورها»": "Engine quick status — full management in Engines", "اجرای همه موتورها": "Run all engines", "خاموش": "Off", "فعال": "Active", "روشن": "On", "در OpenWrt پشتیبانی نمی‌شود": "Not supported on OpenWrt", "کم‌پینگ‌ترین به‌صورت خودکار انتخاب می‌شود": "Lowest ping is selected automatically", "افزودن کانفیگ": "Add config", "فایل بدهید، بقیه‌اش خودکار انجام می‌شود": "Give a file, the rest is automatic", "انتخاب فایل کانفیگ (.conf · .ovpn · .json)": "Choose config file (.conf · .ovpn · .json)", "نام (اختیاری)": "Name (optional)", "سرویس‌دهنده": "Provider", "خودکار": "Auto", "تیک Aether (اول از Aether رد شود، بعد وصل شود)": "Aether tick (go through Aether first, then connect)", "افزودن و اتصال": "Add & connect", "رمز فقط روی خود روتر ذخیره می‌شود.": "Password is stored only on the router.", "وضعیت موتورها": "Engine status", "برای روشن/خاموش کردن روی هر موتور بزنید": "Tap an engine to turn it on/off", "راه‌اندازی دوبارهٔ موتورها": "Restart engines", "گرفتن کانفیگ WireGuard از API یا فایل کانفیگ": "Get WireGuard config from API or config file", "نام کاربری (username)": "Username", "رمز عبور": "Password", "کد دو مرحله‌ای (اگر دارید)": "2FA code (if you have one)", "سرور": "Server", "خودکار (اولین سرور رایگان)": "Auto (first free server)", "آمریکا": "United States", "کانادا": "Canada", "انگلستان": "United Kingdom", "آلمان": "Germany", "هلند": "Netherlands", "فرانسه": "France", "سوئیس": "Switzerland", "سرور دستی (اختیاری)": "Manual server (optional)", "authHash برنامهٔ دسکتاپ (اختیاری، بدون کپچا)": "Desktop app authHash (optional, no captcha)", "تیک Aether (از Aether رد شود)": "Aether tick (go through Aether)", "گرفتن کانفیگ از API": "Get config from API", "بکشید": "Drag", "ذخیره و اتصال": "Save & connect", "ذخیره": "Save", "Manual setup با نام کاربری/رمز یا فایل کانفیگ": "Manual setup with username/password or config file", "آمریکا (پیشنهادی)": "United States (recommended)", "اتصال با فایل .ovpn": "Connect with .ovpn file", "داخل فایل .ovpn است": "Inside the .ovpn file", "ورود دو مرحله‌ای با حساب Firefox خودتان": "Two-step sign-in with your Firefox account", "ایمیل حساب Firefox": "Firefox account email", "رمز عبور Firefox": "Firefox password", "خودکار (بهترین سرور)": "Auto (best server)", "ارسال کد": "Send code", "هنوز کدی ارسال نشده است.": "No code sent yet.", "کد تأیید (ایمیل یا اپ احراز هویت)": "Verification code (email or authenticator app)", "تأیید و اتصال": "Verify & connect", "ارسال دوباره کد": "Resend code", "قطع اتصال": "Disconnect", "کانفیگ‌های ذخیره‌شده": "Saved configs", "به‌روزرسانی خودکار کانفیگ‌ها از لینک اشتراک": "Auto-update configs from subscription link", "لینک اشتراک": "Subscription link", "به‌روزرسانی اشتراک": "Update subscription", "گرفتن همهٔ کانفیگ‌های NordVPN (خودکار)": "Get all NordVPN configs (automatic)", "پینگ واقعی همهٔ کانفیگ‌ها سنجیده می‌شود": "Real ping of all configs is measured", "سنجش پینگ همه": "Ping all", "قوانین عبور ترافیک از تانل": "Tunnel traffic rules", "تیک اتر پیش‌فرض": "Aether tick by default", "هر پروتکل از اتر رد شود، مگر خاموش باشد": "Every protocol goes through Aether unless off", "عبور مستقیم شبکهٔ محلی": "Local network direct bypass", "ماینرها و دستگاه‌های خانه مستقیم بمانند": "Miners and home devices stay direct", "اگر تانل افتاد، اینترنت قطع شود": "If the tunnel drops, cut the internet", "انتخاب خودکار بهترین سرور": "Auto-select best server", "بر اساس کمترین پینگ رادار": "Based on lowest radar ping", "تنظیمات دانگل TL-WN821N": "TL-WN821N dongle settings", "نام وای‌فای (SSID)": "Wi-Fi name (SSID)", "رمز وای‌فای (دست‌کم ۸ حرف؛ پیش‌فرض: narcic1234)": "Wi-Fi password (at least 8 chars; default: narcic1234)", "کانال": "Channel", "خودکار (auto)": "Auto", "وای‌فای دانگل روشن باشد": "Dongle Wi-Fi on", "ذخیره و اعمال": "Save & apply", "پورت LAN و وای‌فای دانگل یک شبکه‌اند.": "LAN port and dongle Wi-Fi are one network.", "همهٔ کارهای پنل و موتورها اینجا ثبت می‌شود": "All panel and engine activity is recorded here", "رمز، کد دو مرحله‌ای و متن کانفیگ در لاگ نوشته نمی‌شود.": "Passwords, 2FA codes and config text are never logged.", "همه لاگ": "All log", "فقط خطاها": "Errors only", "فقط اطلاع‌رسانی": "Info only", "فقط جزئیات (DEBUG)": "Debug only", "تازه‌سازی": "Refresh", "پاک کردن لاگ": "Clear log", "کپی لاگ": "Copy log", "ارسال لاگ به GitHub": "Send log to GitHub", "ذخیره توکن گیت‌هاب": "Save GitHub token", "در حال خواندن لاگ…": "Loading log…", "تنظیمات عمومی": "General settings", "رفتار کلی پنل": "Overall panel behaviour", "ظاهر پنل": "Panel appearance", "حالت تاریک یا روشن": "Dark or light mode", "تاریک": "Dark", "آپدیت": "Update", "دانلود و نصب آنلاین از GitHub": "Online download & install from GitHub", "بررسی و نصب آپدیت از GitHub": "Check & install update from GitHub", "در حال دانلود…": "Downloading…", "درباره": "About", "اطلاعات نسخه": "Version info", "سخت‌افزار: NanoPi R2S": "Hardware: NanoPi R2S", "وای‌فای دانگل: TP-Link TL-WN821N": "Dongle Wi-Fi: TP-Link TL-WN821N", "نسخهٔ بازطراحی‌شدهٔ تم · متصل به بک‌اند روتر": "Redesigned theme · connected to router backend", "منو": "Menu", "تغییر تم": "Toggle theme", "اتصال / قطع": "Connect / Disconnect", "پینگ واقعی تونل؛ برای شروع بزنید، برای توقف دوباره بزنید": "Real tunnel ping; tap to start, tap again to stop", "پینگ واقعی تونل؛ برای شروع/توقف بزنید": "Real tunnel ping; tap to start/stop", "متصل است": "Connected", "در حال اتصال": "Connecting", "تونل قطع است": "Tunnel is down", "خطای پینگ": "Ping error", "بدون بک‌اند": "No backend", "IP خروجی": "Exit IP", "ساعت برد": "board time", "تیک Aether فعال": "Aether tick on", "وای‌فای دانگل ": "Dongle Wi-Fi ", "افزودن دستی Aether": "Add Aether manually", "افزودن دستی تونل Aether روی شبکه WARP — مثل NarcicGateway": "Manually add an Aether tunnel on the WARP network — like NarcicGateway", "نام پروفایل": "Profile name", "انتقال (Transport)": "Transport", "حالت اسکن": "Scan mode", "مبهم‌سازی (Obfuscation)": "Obfuscation", "بازکننده (Opener)": "Opener", "اثر انگشت TLS": "TLS fingerprint", "پورت": "Port", "نسخه IP": "IP version", "خالی = اسکن خودکار": "Empty = auto scan", "جستجوی کشور…": "Search country…", "تنظیمات دیگر": "Other settings", "اسکن Endpoint": "Scan endpoint", "لاگ زنده اسکن": "Live scan log", "● زنده": "● Live", "توقف": "Pause", "پاک‌کردن": "Clear", "هنوز اسکنی شروع نشده است.": "No scan started yet.", "کلید / هویت (Key / Identity)": "Key / Identity", "گرفتن کلیدها (WARP + MASQUE)": "Get keys (WARP + MASQUE)", "روشن‌کردن Kill Switch": "Turn Kill Switch on", "خاموش‌کردن Kill Switch": "Turn Kill Switch off", "خودکار (غیر ایران)": "Auto (non-Iran)", "خودکار Auto": "Auto", "جستجوی لوکیشن سایفون…": "Search Psiphon location…", "جستجوی لوکیشن Tor…": "Search Tor location…", "حالت Psiphon": "Psiphon mode", "اتصال Psiphon": "Psiphon connection", "حالت Tor": "Tor mode", "زنجیره‌ای — Aether ← Psiphon (خروج Psiphon)": "Chain — Aether ← Psiphon (Psiphon exit)", "Psiphon خالی — بدون زنجیره (فقط Psiphon)": "Psiphon alone — no chain (Psiphon only)", "زنجیره‌ای — Aether ← Tor (خروج Tor)": "Chain — Aether ← Tor (Tor exit)", "Tor خالی — بدون زنجیره (فقط Tor)": "Tor alone — no chain (Tor only)", "Automatic — خودکار (منوی CDN باز)": "Automatic (CDN menu open)", "CDN fronting — فرانتینگ CDN (منوی CDN باز)": "CDN fronting (CDN menu open)", "Direct — مستقیم خصوصی (بدون CDN)": "Direct — private (no CDN)", "— تلاش": "— attempt", "— NAT64": "— NAT64", "اتریش": "Austria", "استرالیا": "Australia", "بلژیک": "Belgium", "بلغارستان": "Bulgaria", "چک": "Czechia", "دانمارک": "Denmark", "استونی": "Estonia", "فنلاند": "Finland", "مجارستان": "Hungary", "ایرلند": "Ireland", "هند": "India", "ایتالیا": "Italy", "ژاپن": "Japan", "لتونی": "Latvia", "نروژ": "Norway", "لهستان": "Poland", "رومانی": "Romania", "صربستان": "Serbia", "سوئد": "Sweden", "سنگاپور": "Singapore", "اسلواکی": "Slovakia", "اسپانیا": "Spain", "ترکیه": "Turkey", "امارات": "UAE", "قطر": "Qatar", "عربستان": "Saudi Arabia", "روسیه": "Russia", "اوکراین": "Ukraine", "یونان": "Greece", "پرتغال": "Portugal", "کرواسی": "Croatia", "اسلوونی": "Slovenia", "لیتوانی": "Lithuania", "ایسلند": "Iceland", "لوکزامبورگ": "Luxembourg", "کانال 1": "Channel 1", "کانال 2": "Channel 2", "کانال 3": "Channel 3", "کانال 4": "Channel 4", "کانال 5": "Channel 5", "کانال 6": "Channel 6", "کانال 7": "Channel 7", "کانال 8": "Channel 8", "کانال 9": "Channel 9", "کانال 10": "Channel 10", "کانال 11": "Channel 11", "کانال 12": "Channel 12", "کانال 13": "Channel 13", "فارسی": "Persian", "لینک vless / vmess / trojan / ss / hysteria2 / tuic، فایل WireGuard ‏(.conf)، OpenVPN ‏(.ovpn)، JSON یا لینک اشتراک. کشیدن و رهاکردن فایل روی کادر هم کار می‌کند.": "vless / vmess / trojan / ss / hysteria2 / tuic link, WireGuard file (.conf), OpenVPN (.ovpn), JSON or subscription link. Drag & drop onto the box also works.", "نام کاربری و رمز Windscribe را بزنید و «گرفتن کانفیگ از API» را بزنید؛ کپچای لغزنده را حل کنید تا کانفیگ WireGuard خودکار گرفته و ذخیره شود. رمز و کد دو مرحله‌ای فقط به Windscribe فرستاده می‌شود، ذخیره نمی‌شود و در لاگ نوشته نمی‌شود. اگر authHash برنامهٔ دسکتاپ را دارید، همان را بچسبانید تا کپچا لازم نباشد. یا مثل قبل فایل WireGuard ‏(.conf) را بچسبانید.": "Enter your Windscribe username/password and tap “Get config from API”; solve the slider captcha so the WireGuard config is fetched and saved automatically. Password and 2FA code go only to Windscribe, are not stored and never logged. If you have the desktop app authHash, paste it to skip the captcha. Or paste a WireGuard file (.conf) as before.", "قطعهٔ کپچا را با دستگیره بکشید تا روی جای خالی تصویر بنشیند؛ وقتی رها کنید، کانفیگ گرفته می‌شود.": "Drag the captcha piece with the handle onto the empty spot; when you release, the config is fetched.", "نام کاربری و رمز سرویس NordVPN (از بخش Manual setup حسابتان) را وارد کنید و سرور را انتخاب کنید؛ کانفیگ سرور خودکار از Nord گرفته می‌شود. یا فایل WireGuard/OpenVPN را بچسبانید — فقط فایل بدهید، بقیه خودکار است.": "Enter your NordVPN service username/password (from Manual setup in your account) and pick a server; the server config is fetched from Nord automatically. Or paste a WireGuard/OpenVPN file — just give the file, the rest is automatic.", "فایل .ovpn را بچسبانید؛ اگر نام کاربری/رمز داخل فایل باشد یا یک بار اینجا ذخیره کنید، هر بار خودکار اعمال می‌شود و دیگر پرسیده نمی‌شود.": "Paste the .ovpn file; if username/password is inside the file or saved here once, it is applied automatically every time and never asked again.", "مرحلهٔ ۱: ایمیل و رمز را بزنید و «ارسال کد» را بزنید تا Firefox کد تأیید بفرستد. مرحلهٔ ۲: کد ایمیل یا اپ احراز هویت را بزنید و «تأیید و اتصال» را بزنید. رمز و کد ذخیره یا در لاگ نوشته نمی‌شود؛ فقط نشست تأییدشده روی روتر می‌ماند.": "Step 1: enter email/password and tap “Send code” so Firefox sends a verification code. Step 2: enter the email/authenticator code and tap “Verify & connect”. Password and code are not stored or logged; only the verified session stays on the router.", "لینک اشتراک را در «افزودن کانفیگ» هم می‌توانید بچسبانید؛ اینجا فقط برای به‌روزرسانی دوره‌ای است.": "You can also paste the subscription link in “Add config”; here it is only for periodic updates.", "با روشن بودن «انتخاب خودکار بهترین سرور» در بخش مسیریابی، بعد از هر سنجش، کم‌پینگ‌ترین کانفیگ فعال می‌شود.": "With “Auto-select best server” on in Routing, after each measurement the lowest-ping config becomes active.", "دانگل وصل نیست؛ تنظیمات را همین‌جا ذخیره کنید، هر وقت دانگل را وصل کنید AP با همین نام و رمز خودش راه می‌افتد.": "Dongle is not connected; save the settings here and whenever you plug the dongle in, the AP starts with this name/password by itself.", "نام وای‌فای (SSID)، رمز، کانال و روشن/خاموش بودن دانگل را اینجا عوض کنید. ذخیره که شود همان لحظه اعمال می‌شود؛ اگر با وای‌فای وصل هستید، با نام جدید دوباره وصل شوید.": "Change the dongle Wi-Fi name (SSID), password, channel and on/off here. Saving applies immediately; if you are connected via Wi-Fi, reconnect with the new name.", "ارسال مستقیم به GitHub از همین منو: رمز، کانفیگ، MAC و IP خصوصی قبل از ارسال پاک می‌شود و هیچ فایلی دانلود نمی‌شود. برای ارسال کاملاً مستقیم، توکن GitHub را یک بار اینجا وارد و ذخیره کنید؛ توکن فقط روی همین روتر می‌ماند و داخل برنامه نیست. اگر توکن نباشد، صفحه Issue با لاگ پاک‌سازی‌شده آماده باز می‌شود و فقط یک کلیک Submit بزنید.": "Send directly to GitHub from this menu: passwords, configs, MAC and private IPs are stripped before sending and no file is downloaded. For fully direct sending, enter and save a GitHub token here once; the token stays only on this router and is not in the program. Without a token, an Issue page opens ready with the cleaned log and you just click Submit.", "Windscribe / NordVPN / Xray / sing-box / Aether / Tor با هم اجرا شوند": "Run Windscribe / NordVPN / Xray / sing-box / Aether / Tor together", "وای‌فای دانگل: NarcicGateway — نام، رمز و کانال آن را در صفحهٔ «وای‌فای دانگل» عوض کنید. پورت LAN و وای‌فای یک شبکه‌اند.": "Dongle Wi-Fi: NarcicGateway — change its name, password and channel on the “Dongle Wi-Fi” page. LAN port and Wi-Fi are one network.", "GB/NL/FI/US با NAT64؛ بقیه تلاش با exit-loc و ممکن است در دسترس نباشد. ترکیه در Aether نیست و فقط تلاش است.": "GB/NL/FI/US via NAT64; others are an exit-loc attempt and may not be available. Turkey is not in Aether, attempt only."};
var T_EN = {
	connected: 'Connected', disconnected: 'Disconnected', connect: 'Connect',
	disconnect: 'Disconnect', hintOn: 'Tap the button to disconnect.',
	hintOff: 'Tap the shield button to connect.', chipOn: 'Connected',
	chipOff: 'Disconnected', active: 'Active', off: 'Off', select: 'Select',
	del: 'Delete', confirmDelete: 'Delete?', themeDark: 'Dark theme on',
	themeLight: 'Light theme on', failed: 'Failed.',
	backendFail: 'Could not reach the Narcic engine.',
	backendCtlFail: 'Could not reach narcic-ctl',
	dnsUnsupported: 'Not supported on OpenWrt', exitIp: 'Exit IP',
	wanIp: 'Router WAN IP', updateBtn: 'Check & install update from GitHub',
	updateChecking: 'Checking for update…', logCopied: 'Log copied ✓',
	logEmpty: 'No log with this filter.', logLoading: 'Loading log…',
	labels: { run_all: 'Run all engines', aether_default: 'Aether tick by default',
		lan_bypass: 'Local network direct bypass', kill_switch: 'Kill Switch',
		auto_best: 'Auto-select best server' }
};
function nrcApplyI18n(root) {
	if (!root || PANEL.lang === 'fa') return;
	var keys = Object.keys(NRC_I18N_EN).sort(function(a, b) { return b.length - a.length; });
	function trText(t) {
		if (!t || !/[\u0600-\u06FF]/.test(t)) return t;
		var out = t;
		for (var i = 0; i < keys.length; i++)
			if (out.indexOf(keys[i]) >= 0) out = out.split(keys[i]).join(NRC_I18N_EN[keys[i]]);
		return out;
	}
	function walk(node) {
		if (!node) return;
		if (node.nodeType === 3) {
			var p = node.parentNode;
			if (p && /^(PRE|CODE|TEXTAREA)$/.test(p.tagName)) return;
			if (p && p.closest && p.closest('#nrc-log-body,.nrc-scanlog-body,pre')) return;
			var nv = trText(node.nodeValue);
			if (nv !== node.nodeValue) node.nodeValue = nv;
			return;
		}
		if (node.nodeType !== 1) return;
		['placeholder', 'title', 'aria-label'].forEach(function(a) {
			var v = node.getAttribute && node.getAttribute(a);
			if (v) { var nv2 = trText(v); if (nv2 !== v) node.setAttribute(a, nv2); }
		});
		Array.prototype.slice.call(node.childNodes).forEach(walk);
	}
	walk(root);
	if (!root._nrcI18nObs && typeof MutationObserver !== 'undefined') {
		var pending = false;
		root._nrcI18nObs = new MutationObserver(function() {
			if (pending) return; pending = true;
			setTimeout(function() { pending = false; walk(root); }, 120);
		});
		root._nrcI18nObs.observe(root, { childList: true, subtree: true, characterData: true });
	}
}

var NRC_JS_VERSION='1.0.118';
function initPanel(root) { try{window.__nordCss=nordCss;}catch(e){}
	/* The floating Windscribe button is moved to document.body (outside
	   root) so it stays above every card; a root-only $ returned null for
	   #ws-connect after refresh-restore and wsLoad died setting
	   .disabled on null. Fall back to document for that moved button. */
	var $ = function(s) {
		return root.querySelector(s) ||
			(s === '#ws-connect' ? document.querySelector(s) : null);
	};
	var $$ = function(s) { return Array.prototype.slice.call(root.querySelectorAll(s)); };
	function elById(id) { return root.querySelector('#' + id) || document.getElementById(id); }
	function setPropById(id, prop, value) { var e = elById(id); if (e) e[prop] = value; return e; }
	function setTextById(id, value) { return setPropById(id, 'textContent', value); }
	function setDisplayById(id, value) { var e = elById(id); if (e) e.style.display = value; return e; }
	logPanel('INFO', 'panel-load', 'پنل Narcic باز شد');
	/* v1.0.79 engine-page select/connect applies immediately: dashboard
	   selector under the shield moves at once, connect runs in the
	   background like the shield (synchronous xray-connect timed out
	   in rpcd and never connected), live status until real ok/error. */
	function selectEngineUI(engine) {
		dashEngine = engine; paintDashEngine();
		return (engine==='icecave' ? iceCtl(['select']) : ctl(['set-main', 'dashboard_engine', engine])).catch(function() {});
	}
	function connectEngineLive(engine, statusEl) {
		selectEngineUI(engine);
		var name = engine === 'xray' ? 'Xray' : 'Aether';
		if (statusEl) statusEl.textContent = 'وضعیت: در حال اتصال ' + name + '… 0%';
		return NarcicAPI.call('engineConnect', { engine: engine }).then(function() {
			var t0 = Date.now();
			function poll() {
				return NarcicAPI.getStatus().then(function(st) {
					applyStatus(st);
					if (statusEl) statusEl.textContent = 'وضعیت: ' + (st.connect_msg || '') + ' ' + (st.connect_pct || 0) + '%';
					if (st.enabled && st.connect_state === 'ok') { Toast.show(root, name + ' وصل شد'); return st; }
					if (st.connect_state === 'error') throw new Error(st.connect_msg || (name + ' وصل نشد؛ لاگ را ببینید'));
					if (Date.now() - t0 > 300000) return st;
					return new Promise(function(r) { setTimeout(r, 2000); }).then(poll);
				});
			}
			return poll();
		});
	}

	/* v1.0.30 Aether page like NarcicGateway 4.3.9 (Valid source):
	   Servers -> Add Aether manually opens AetherSheet: remark, protocol
	   picker, transport, MASQUE SNI, fragment/ECH toggles, scan mode,
	   obfuscation, opener, fingerprint, Psiphon/Tor carrier pickers,
	   endpoint+port, IP version, NAT64 picker (wg-over-masque), scan
	   button, other-settings toggle (DNS + exit location), save.
	   Country picker (PsiphonCountryField) is a searchable radio list
	   with Auto first. Here: same flow in Kwrt/HTML colours; Psiphon
	   carrier is shown disabled (no psiphon-tunnel-core in Stage 1,
	   locations are not faked), Tor carrier likewise later stage. */
	(function() {
		if ($('#nrc-aether-page')) return;
		var main = root.querySelector('.main') || root.querySelector('.content') || root;
		var page = document.createElement('section');
		page.className = 'page'; page.setAttribute('data-page', 'aether');
		page.id = 'nrc-aether-page';
		var countries = [['auto','خودکار (غیر ایران)'],['GB','انگلستان GB — NAT64'],['NL','هلند NL — NAT64'],['FI','فنلاند FI — NAT64'],['US','آمریکا US — NAT64'],['DE','آلمان DE — تلاش'],['FR','فرانسه FR — تلاش'],['SE','سوئد SE — تلاش'],['CH','سوئیس CH — تلاش'],['AT','اتریش AT — تلاش'],['BE','بلژیک BE — تلاش'],['DK','دانمارک DK — تلاش'],['NO','نروژ NO — تلاش'],['IE','ایرلند IE — تلاش'],['ES','اسپانیا ES — تلاش'],['IT','ایتالیا IT — تلاش'],['PL','لهستان PL — تلاش'],['CZ','چک CZ — تلاش'],['RO','رومانی RO — تلاش'],['BG','بلغارستان BG — تلاش'],['GR','یونان GR — تلاش'],['PT','پرتغال PT — تلاش'],['HU','مجارستان HU — تلاش'],['SK','اسلواکی SK — تلاش'],['HR','کرواسی HR — تلاش'],['SI','اسلوونی SI — تلاش'],['EE','استونی EE — تلاش'],['LV','لتونی LV — تلاش'],['LT','لیتوانی LT — تلاش'],['IS','ایسلند IS — تلاش'],['LU','لوکزامبورگ LU — تلاش'],['MT','مالت MT — تلاش'],['CY','قبرس CY — تلاش'],['TR','ترکیه TR — تلاش'],['AE','امارات AE — تلاش'],['IL','اسرائیل IL — تلاش'],['GE','گرجستان GE — تلاش'],['AM','ارمنستان AM — تلاش'],['AZ','آذربایجان AZ — تلاش'],['KZ','قزاقستان KZ — تلاش'],['SG','سنگاپور SG — تلاش'],['JP','ژاپن JP — تلاش'],['HK','هنگ‌کنگ HK — تلاش'],['KR','کره جنوبی KR — تلاش'],['TW','تایوان TW — تلاش'],['IN','هند IN — تلاش'],['AU','استرالیا AU — تلاش'],['NZ','نیوزیلند NZ — تلاش'],['CA','کانادا CA — تلاش'],['BR','برزیل BR — تلاش'],['MX','مکزیک MX — تلاش'],['AR','آرژانتین AR — تلاش'],['CL','شیلی CL — تلاش'],['ZA','آفریقای جنوبی ZA — تلاش']];
		function opts(list, sel) {
			return list.map(function(o) {
				return '<option value="' + o[0] + '"' + (o[0] === sel ? ' selected' : '') + '>' + o[1] + '</option>';
			}).join('');
		}
		function get(k, d) { return uci.get('narcic', 'main', k) || d; }
		var proto = get('aether_protocol', 'wg-over-masque');
		page.innerHTML =
		'<div class="card"><div class="card-h"><div><h3>Servers</h3><small>پروفایل‌های Aether — مثل NarcicGateway ولید؛ Add، ویرایش، اسکن Endpoint و انتخاب Carrier Profile</small></div>' +
		'<button class="btn primary" id="ae-add-profile" type="button">+ Add / افزودن پروفایل Aether</button></div>' +
		'<div class="card-b"><div id="ae-profiles-list"></div><div id="ae-profile-msg" class="note"></div></div></div>' +
		'<div class="card"><div class="card-h"><div><h3>افزودن دستی Aether</h3>' +
		'<small>افزودن دستی تونل Aether روی شبکه WARP — مثل NarcicGateway</small></div></div>' +
		'<div class="card-b">' +
		'<label>نام پروفایل<input id="ae-name" class="input" value="' + get('aether_name', 'Aether') + '"></label>' +
		'<label>پروتکل<select id="ae-protocol" class="input">' + opts([['auto','Auto (MASQUE مثل نارسیس؛ gool خروج خارجی)'],['masque','MASQUE'],['wg','WireGuard'],['gool','gool (خروج خارجی)'],['wiw','WARP-in-WARP'],['mim','MASQUE-in-MASQUE'],['wg-over-masque','WireGuard over MASQUE']], proto) + '</select></label>' +
		'<div id="ae-masque-box">' +
		'<label>انتقال (Transport)<select id="ae-transport" class="input">' + opts([['h3','HTTP/3'],['h2','HTTP/2']], get('aether_transport', 'h3')) + '</select></label>' +
		'<label>MASQUE SNI<input id="ae-sni" class="input" value="' + get('aether_sni', 'chatgpt.com') + '"></label>' +
		'<label class="chk"><input type="checkbox" id="ae-fragment"' + (get('aether_fragment', '0') === '1' ? ' checked' : '') + '> Fragment (فقط HTTP/2)</label>' +
		'<label>اندازه Fragment<input id="ae-fragment-size" class="input" placeholder="8-16" value="' + get('aether_fragment_size', '') + '"></label>' +
		'<label>تأخیر Fragment<input id="ae-fragment-delay" class="input" placeholder="2-10" value="' + get('aether_fragment_delay', '') + '"></label>' +
		'<label class="chk"><input type="checkbox" id="ae-ech"' + (get('aether_ech', '0') === '1' ? ' checked' : '') + '> ECH</label>' +
		'</div>' +
		'<label>حالت اسکن<select id="ae-scan" class="input">' + opts([['turbo','Turbo'],['balanced','Balanced'],['thorough','Thorough'],['verified','Verified'],['ironclad','Ironclad']], get('aether_scan', 'balanced')) + '</select></label>' +
		'<label>مبهم‌سازی (Obfuscation)<select id="ae-obf" class="input">' + opts([['auto','Auto'],['off','Off'],['light','Light'],['firewall','Firewall'],['balanced','Balanced'],['gfw','GFW'],['aggressive','Aggressive']], get('aether_noize', 'auto')) + '</select></label>' +
		'<label>بازکننده (Opener)<select id="ae-opener" class="input">' + opts([['auto','Auto'],['stun','STUN'],['quic-v2','QUIC v2'],['off','Off']], get('aether_opener', 'auto')) + '</select></label>' +
		'<label>اثر انگشت TLS<select id="ae-fingerprint" class="input">' + opts([['chrome','Chrome'],['chrome-120','Chrome 120'],['firefox','Firefox'],['semi-python','Semi-Python'],['go','Go'],['chrome-shuffle','Chrome shuffle extensions'],['chrome-120-shuffle','Chrome 120 shuffle extensions'],['firefox-shuffle','Firefox shuffle extensions'],['semi-python-shuffle','Semi-Python shuffle extensions'],['go-shuffle','Go shuffle extensions']], get('aether_fingerprint', 'chrome')) + '</select></label>' +
		'<small>پیش‌فرض ولید: shuffle خاموش و SNI برابر chatgpt.com؛ shuffle فقط با انتخاب خودت روشن می‌شود.</small>' +
		'<label class="chk"><input type="checkbox" id="ae-psiphon-tick"' + (get('aether_psiphon_tick', '0') === '1' ? ' checked' : '') + '> Psiphon — تیک بزن کشو باز شود (زنجیره یا خالی)؛ نزن خودکار (Aether تنها)</label>' +
		'<div id="ae-psiphon-box" class="nrc-carrier-box" style="display:none">' +
		'<label>حالت Psiphon<select id="ae-psiphon-mode" class="input">' + opts([['chain','زنجیره‌ای — Aether ← Psiphon (خروج Psiphon)'],['only','Psiphon خالی — بدون زنجیره (فقط Psiphon)']], get('aether_psiphon_mode', 'chain') === 'only' ? 'only' : 'chain') + '</select></label>' +
		'<label>اتصال Psiphon<select id="ae-psiphon-conn" class="input">' + opts([['auto','Automatic — خودکار (منوی CDN باز)'],['cdn','CDN fronting — فرانتینگ CDN (منوی CDN باز)'],['direct','Direct — مستقیم خصوصی (بدون CDN)']], ['auto','cdn','direct'].indexOf(get('aether_psiphon_conn','auto'))>=0?get('aether_psiphon_conn','auto'):'auto') + '</select></label>' +
		'<small>دو حالت مثل NarcicGateway: زنجیره‌ای یعنی Psiphon داخل Aether و خروج نهایی Psiphon؛ خالی یعنی فقط Psiphon بدون Aether. هر دو ترافیک واقعی رد می‌کنند. لوکیشن انتخابی درخواست است؛ خروج واقعی همان است که داشبورد نشان می‌دهد و اگر سایفون کشور دیگری داد (مثلاً با CDN فقط US)، همان واقعی نوشته می‌شود، نه انتخاب منو.</small>' +
		'<input id="ae-psiphon-search" class="input" placeholder="جستجوی لوکیشن سایفون…">' +
		'<div class="nrc-loc-grid">' + [['auto', 'خودکار Auto'], ['AT', 'اتریش AT'], ['AU', 'استرالیا AU'], ['BE', 'بلژیک BE'], ['BG', 'بلغارستان BG'], ['CA', 'کانادا CA'], ['CH', 'سوئیس CH'], ['CZ', 'چک CZ'], ['DE', 'آلمان DE'], ['DK', 'دانمارک DK'], ['EE', 'استونی EE'], ['ES', 'اسپانیا ES'], ['FI', 'فنلاند FI'], ['FR', 'فرانسه FR'], ['GB', 'انگلستان GB'], ['HR', 'کرواسی HR'], ['HU', 'مجارستان HU'], ['IE', 'ایرلند IE'], ['IN', 'هند IN'], ['IT', 'ایتالیا IT'], ['JP', 'ژاپن JP'], ['KR', 'کره جنوبی KR'], ['LV', 'لتونی LV'], ['MX', 'مکزیک MX'], ['NL', 'هلند NL'], ['NO', 'نروژ NO'], ['PL', 'لهستان PL'], ['PT', 'پرتغال PT'], ['RO', 'رومانی RO'], ['RS', 'صربستان RS'], ['SE', 'سوئد SE'], ['SG', 'سنگاپور SG'], ['SK', 'اسلواکی SK'], ['UA', 'اوکراین UA'], ['US', 'آمریکا US']].map(function(c){return '<label class="nrc-loc-row"><input type="radio" name="ae-psiphon-region" value="'+c[0]+'"'+(c[0]===get('aether_psiphon_region','auto')?' checked':'')+'> '+flagImg(c[0],36,27)+c[1]+'</label>';}).join('') + '</div>' +
		'<div id="ae-psiphon-cdn-box">' +
		'<label>IPهای CDN فرانتینگ Psiphon (چندتا با کاما، سمی‌کالن، فاصله یا خط جدید)<textarea id="ae-psiphon-cdn-ips" class="input" rows="2" placeholder="23.215.0.206, 23.215.0.203; 92.123.102.43">' + get('aether_psiphon_cdn_ips', '') + '</textarea></label>' +
		'<label>دامنه‌های SNI فرانتینگ Psiphon (چندتا با کاما، سمی‌کالن، فاصله یا خط جدید)<textarea id="ae-psiphon-cdn-sni" class="input" rows="2" placeholder="a248.e.akamai.net, a.akamaized.net; www.akamai.com">' + get('aether_psiphon_cdn_sni', '') + '</textarea></label>' +
		'<small>فرانتینگ CDN فقط برای Psiphon است (زنجیره‌ای یا خالی، نه Tor و نه MASQUE تنها)؛ Automatic و CDN منوی CDN را باز نگه می‌دارند، Direct مستقیم خصوصی است و CDN مخفی می‌شود؛ مقادیر خراب خودکار حذف می‌شوند، مثل NarcicGateway.</small>' +
		'</div></div>' +
		'<label class="chk"><input type="checkbox" id="ae-tor-tick"' + (get('aether_tor_tick', '0') === '1' ? ' checked' : '') + '> Tor — تیک بزن کشو باز شود (زنجیره یا خالی)؛ نزن خودکار (Aether تنها)</label>' +
		'<div id="ae-tor-box" class="nrc-carrier-box" style="display:none">' +
		'<label>حالت Tor<select id="ae-tor-mode" class="input">' + opts([['chain','زنجیره‌ای — Aether ← Tor (خروج Tor)'],['reverse','Reverse — Tor دور Aether (Aether از Tor وصل می‌شود)'],['only','Tor خالی — بدون زنجیره (فقط Tor)']], ['only','reverse'].indexOf(get('aether_tor_mode','chain'))>=0?get('aether_tor_mode','chain'):'chain') + '</select></label>' +
		'<small>دو حالت Tor: زنجیره‌ای یا Tor خالی؛ Tor فرانتینگ CDN ندارد.</small>' +
		'<input id="ae-tor-search" class="input" placeholder="جستجوی لوکیشن Tor…">' +
		'<div class="nrc-loc-grid">' + [['auto', 'خودکار Auto'], ['AT', 'اتریش AT'], ['AU', 'استرالیا AU'], ['BE', 'بلژیک BE'], ['BG', 'بلغارستان BG'], ['CA', 'کانادا CA'], ['CH', 'سوئیس CH'], ['CZ', 'چک CZ'], ['DE', 'آلمان DE'], ['DK', 'دانمارک DK'], ['EE', 'استونی EE'], ['ES', 'اسپانیا ES'], ['FI', 'فنلاند FI'], ['FR', 'فرانسه FR'], ['GB', 'انگلستان GB'], ['HR', 'کرواسی HR'], ['HU', 'مجارستان HU'], ['IE', 'ایرلند IE'], ['IN', 'هند IN'], ['IT', 'ایتالیا IT'], ['JP', 'ژاپن JP'], ['KR', 'کره جنوبی KR'], ['LV', 'لتونی LV'], ['MX', 'مکزیک MX'], ['NL', 'هلند NL'], ['NO', 'نروژ NO'], ['PL', 'لهستان PL'], ['PT', 'پرتغال PT'], ['RO', 'رومانی RO'], ['RS', 'صربستان RS'], ['SE', 'سوئد SE'], ['SG', 'سنگاپور SG'], ['SK', 'اسلواکی SK'], ['UA', 'اوکراین UA'], ['US', 'آمریکا US']].map(function(c){return '<label class="nrc-loc-row"><input type="radio" name="ae-tor-region" value="'+c[0]+'"'+(c[0]===get('aether_tor_region','auto')?' checked':'')+'> '+c[1]+'</label>';}).join('') + '</div>' +
		'</div>' +
		'<label>Endpoint<input id="ae-server" class="input" placeholder="خالی = اسکن خودکار" value="' + get('aether_server', '') + '"></label>' +
		'<label>پورت<input id="ae-port" class="input" inputmode="numeric" value="' + get('aether_port', '') + '"></label>' +
		'<label>نسخه IP<select id="ae-ip" class="input">' + opts([['v4','IPv4'],['v6','IPv6'],['both','IPv4 + IPv6']], get('aether_ip', 'v4')) + '</select></label>' +
		'<h4>کشور خروج</h4><small>GB/NL/FI/US با NAT64؛ بقیه تلاش با exit-loc و ممکن است در دسترس نباشد. ترکیه در Aether نیست و فقط تلاش است.</small>' +
		'<input id="nrc-exit-search" class="input" placeholder="جستجوی کشور…">' +
		'<div id="nrc-exit-list" class="nrc-loc-grid nrc-exit-grid">' +
		countries.map(function(c) {
			return '<label class="nrc-loc-row nrc-exit-row" data-text="' + c[1] + ' ' + c[0] + '"><input type="radio" name="nrc-exit-loc" value="' + c[0] + '"' +
				(c[0] === get('aether_exit_loc', 'auto') ? ' checked' : '') + '> ' + flagImg(c[0], 36, 27) + c[1] + '</label>';
		}).join('') + '</div>' +
		'<label class="chk"><input type="checkbox" id="ae-other"> تنظیمات دیگر</label>' +
		'<div id="ae-other-box" style="display:none">' +
		'<label>DNS<input id="ae-dns" class="input" placeholder="udp://1.1.1.1" value="' + get('aether_dns', '') + '"></label>' +
		'</div>' +
		'<button class="btn" id="ae-scan-btn">اسکن Endpoint</button> ' +
		'<button class="btn" id="ae-save">ذخیره</button> ' +
		'<button class="btn" id="ae-connect">ذخیره و اتصال</button>' +
		'<div id="ae-scan-status" class="nrc-scan-status"></div><div id="ae-scan-list" class="nrc-scan-list"></div>' +
		'<div class="nrc-scanlog" id="ae-scanlog-box"><div class="nrc-scanlog-h"><b>لاگ زنده اسکن</b><span class="nrc-scanlog-live" id="ae-scanlog-live">● زنده</span>' +
		'<span class="nrc-scanlog-btns"><button type="button" class="btn nrc-mini" id="ae-scanlog-pause">توقف</button>' +
		'<button type="button" class="btn nrc-mini" id="ae-scanlog-copy">کپی لاگ</button>' +
		'<button type="button" class="btn nrc-mini" id="ae-scanlog-clear">پاک‌کردن</button></span></div>' +
		'<pre class="nrc-scanlog-body" id="ae-scan-log" dir="ltr">هنوز اسکنی شروع نشده است.</pre></div>' +
		'<h4>کلید / هویت (Key / Identity)</h4>' +
		'<button class="btn" id="ae-keys-btn">گرفتن کلیدها (WARP + MASQUE)</button>' +
		'<div id="ae-identity" class="nrc-identity"></div>' +
		'<h4>Kill Switch</h4>' +
		'<button class="btn" id="ae-killswitch-btn">Kill Switch</button> <span id="ae-killswitch-status"></span>' +
		'<h4>Xray core (patterniha / PattNG)</h4>' +
		'<small>dialMode + finalMask + fingerprint unsafe — real core test on this router, settings untouched.</small><br>' +
		'<button class="btn" id="xray-test-btn">Test Xray core</button>' +
		'<pre id="xray-test-out" dir="ltr" style="white-space:pre-wrap"></pre>' +
		'</div></div>';
		main.appendChild(page);
		/* nav entry like Narcic server list entry */
		var nav = root.querySelector('.nav');
		if (nav && !root.querySelector('[data-nav="aether"]')) {
			var b = document.createElement('button');
			b.className = 'nav-btn'; b.setAttribute('data-nav', 'aether');
			b.textContent = 'Aether';
			var db = nav.querySelector('[data-nav="dashboard"]');
			if (db && db.nextSibling) nav.insertBefore(b, db.nextSibling); else nav.appendChild(b);
		}
		/* IceCave nav entry directly below Aether (manual connect only) */
		if (nav && !root.querySelector('[data-nav="icecave"]')) {
			var ib = document.createElement('button');
			ib.className = 'nav-btn'; ib.setAttribute('data-nav', 'icecave');
			ib.textContent = 'IceCave';
			ib.onclick = function() { window.location.href = '/cgi-bin/luci/admin/services/narcic/icecave'; };
			var ab = nav.querySelector('[data-nav="aether"]');
			if (ab && ab.nextSibling) nav.insertBefore(ib, ab.nextSibling); else nav.appendChild(ib);
		}
		var currentProfileId = get('ws_carrier_profile', 'saved-aether') || 'saved-aether';
		var carrierProfileId = currentProfileId;
		var aeProfiles = [];
		function escAe(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function(c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
		function aeMsg(t) { var m = $('#ae-profile-msg'); if (m) m.textContent = t; }
		function fillProfile(p) {
			if (!p) return;
			currentProfileId = p.id;
			$('#ae-name').value = p.name || 'Aether';
			$('#ae-protocol').value = p.protocol || 'masque';
			$('#ae-transport').value = p.transport || 'h3';
			$('#ae-sni').value = p.sni || 'chatgpt.com';
			$('#ae-fragment').checked = p.fragment === '1';
			$('#ae-fragment-size').value = p.fragment_size || '';
			$('#ae-fragment-delay').value = p.fragment_delay || '';
			$('#ae-ech').checked = p.ech === '1';
			$('#ae-scan').value = p.scan || 'balanced';
			$('#ae-obf').value = p.obf || 'auto';
			$('#ae-opener').value = p.opener || 'auto';
			$('#ae-fingerprint').value = p.fingerprint || 'chrome';
			$('#ae-server').value = p.server || '';
			$('#ae-port').value = p.port || '';
			$('#ae-ip').value = p.ip || 'both';
			$('#ae-dns').value = p.dns || '';
			$('#ae-psiphon-tick').checked = p.psiphon_tick === '1';
			$('#ae-psiphon-mode').value = p.psiphon_mode || 'chain';
			$('#ae-psiphon-conn').value = p.psiphon_conn || 'auto';
			$('#ae-psiphon-cdn-ips').value = p.psiphon_cdn_ips || '';
			$('#ae-psiphon-cdn-sni').value = p.psiphon_cdn_sni || '';
			$('#ae-tor-tick').checked = p.tor_tick === '1';
			$('#ae-tor-mode').value = p.tor_mode || 'chain';
			$$('input[name="nrc-exit-loc"]').forEach(function(r) { r.checked = r.value === (p.exit_loc || 'auto'); });
			$$('input[name="ae-psiphon-region"]').forEach(function(r) { r.checked = r.value === (p.psiphon_region || 'auto'); });
			$$('input[name="ae-tor-region"]').forEach(function(r) { r.checked = r.value === (p.tor_region || 'auto'); });
			syncBoxes(); syncCarriers();
			aeMsg('در حال ویرایش پروفایل: ' + (p.name || p.id));
		}
		function renderProfiles() {
			var box = $('#ae-profiles-list'); if (!box) return;
			box.innerHTML = aeProfiles.map(function(p) {
				var sel = p.id === carrierProfileId;
				return '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;border:1px solid var(--border,#ddd);border-radius:12px;padding:10px;margin:8px 0">' +
					'<div style="flex:1;min-width:180px"><b>' + escAe(p.name || p.id) + '</b>' +
					(sel ? ' <span class="chip">Carrier Profile انتخاب‌شده</span>' : '') +
					'<div class="note" dir="ltr">' + escAe(p.protocol || '') + ' · ' + (p.server ? escAe(p.server + ':' + (p.port || '')) : 'endpoint خالی — اسکن لازم است') + '</div></div>' +
					'<button class="btn" type="button" data-ae-edit="' + escAe(p.id) + '">Edit / ویرایش</button>' +
					'<button class="btn primary" type="button" data-ae-select="' + escAe(p.id) + '">انتخاب Carrier</button>' +
					'<button class="btn" type="button" data-ae-delete="' + escAe(p.id) + '">حذف</button></div>';
			}).join('') || '<div class="note">پروفایلی نیست؛ Add را بزنید.</div>';
			box.querySelectorAll('[data-ae-edit]').forEach(function(b) { b.onclick = function() {
				var p = aeProfiles.filter(function(x) { return x.id === b.getAttribute('data-ae-edit'); })[0];
				fillProfile(p); renderProfiles();
				page.scrollIntoView({behavior:'smooth', block:'start'});
			}; });
			box.querySelectorAll('[data-ae-select]').forEach(function(b) { b.onclick = function() {
				var id = b.getAttribute('data-ae-select');
				ctl(['aether-profile-apply', id]).then(function() {
					currentProfileId = id; carrierProfileId = id;
					var p = aeProfiles.filter(function(x) { return x.id === id; })[0];
					fillProfile(p); renderProfiles();
					Toast.show(root, 'Carrier Profile انتخاب شد؛ از Dashboard وصل شوید');
				}).catch(function(e) { Toast.show(root, e.message || T.failed, true); });
			}; });
			box.querySelectorAll('[data-ae-delete]').forEach(function(b) { b.onclick = function() {
				ctl(['aether-profile-delete', b.getAttribute('data-ae-delete')]).then(function() { return loadProfiles(); })
					.catch(function(e) { Toast.show(root, e.message || T.failed, true); });
			}; });
		}
		function loadProfiles(keepCurrent) {
			return ctl(['aether-profiles-json']).then(function(o) {
				var j = JSON.parse(o);
				aeProfiles = j.profiles || [];
				if (j.selected) { carrierProfileId = j.selected; if (!keepCurrent) currentProfileId = j.selected; }
				renderProfiles();
				return aeProfiles;
			}).catch(function(e) { aeMsg('لیست پروفایل‌ها خوانده نشد: ' + e); });
		}
		window.__nrcAeEditProfile = function(id) {
			var p = aeProfiles.filter(function(x) { return x.id === id; })[0];
			if (p) { fillProfile(p); renderProfiles(); page.scrollIntoView({behavior:'smooth', block:'start'}); return; }
			loadProfiles(true).then(function() {
				var p2 = aeProfiles.filter(function(x) { return x.id === id; })[0];
				if (p2) { fillProfile(p2); renderProfiles(); page.scrollIntoView({behavior:'smooth', block:'start'}); }
			});
		};
		$('#ae-add-profile').addEventListener('click', function() {
			currentProfileId = 'ae-' + Date.now();
			$('#ae-name').value = 'Aether جدید';
			$('#ae-server').value = ''; $('#ae-port').value = '';
			aeMsg('پروفایل جدید: اسم و پروتکل را تنظیم کن، Endpoint را اسکن کن، بعد ذخیره کن.');
			$('#ae-name').focus();
			renderProfiles();
		});
		function syncBoxes() {
			var p = $('#ae-protocol').value;
			var overMasque = (p === 'masque' || p === 'mim' || p === 'wg-over-masque');
			$('#ae-masque-box').style.display = overMasque ? '' : 'none';
		}
		$('#ae-protocol').addEventListener('change', syncBoxes); syncBoxes();
		$('#ae-other').addEventListener('change', function(ev) {
			$('#ae-other-box').style.display = ev.target.checked ? '' : 'none';
		});
		function syncCarriers() {
			/* v1.0.51: explicit block so the drawer visibly opens on
			   phone; file renamed dashboard-v151.js so a stale cached
			   dashboard-v130.js (js=1.0.40 on Reza phone) is never reused */
			$('#ae-psiphon-box').style.display = $('#ae-psiphon-tick').checked ? 'block' : 'none';
			$('#ae-tor-box').style.display = $('#ae-tor-tick').checked ? 'block' : 'none';
			$('#ae-psiphon-cdn-box').style.display = $('#ae-psiphon-conn').value === 'direct' ? 'none' : 'block';
		}
		$('#ae-psiphon-conn').addEventListener('change', syncCarriers);
		$('#ae-psiphon-tick').addEventListener('change', syncCarriers);
		$('#ae-psiphon-tick').addEventListener('click', function() { setTimeout(syncCarriers, 0); });
		$('#ae-tor-tick').addEventListener('change', syncCarriers);
		$('#ae-tor-tick').addEventListener('click', function() { setTimeout(syncCarriers, 0); });
		syncCarriers();
		[['#ae-psiphon-search','ae-psiphon-region'],['#ae-tor-search','ae-tor-region']].forEach(function(pair) {
			$(pair[0]).addEventListener('input', function(ev) {
				var q = ev.target.value.trim();
				$$('input[name="' + pair[1] + '"]').forEach(function(r) {
					var row = r.parentNode;
					row.style.display = (!q || row.textContent.indexOf(q) >= 0 || row.textContent.indexOf(q.toUpperCase()) >= 0) ? '' : 'none';
				});
			});
		});
		$('#nrc-exit-search').addEventListener('input', function(ev) {
			var q = ev.target.value.trim();
			$$('.nrc-exit-row').forEach(function(r) {
				r.style.display = (!q || r.getAttribute('data-text').indexOf(q) >= 0 ||
					r.getAttribute('data-text').indexOf(q.toUpperCase()) >= 0) ? '' : 'none';
			});
		});
		function saveProfile() {
			var loc = (root.querySelector('input[name="nrc-exit-loc"]:checked') || {}).value || 'auto';
			var lines = [
				$('#ae-name').value, $('#ae-protocol').value, $('#ae-transport').value,
				$('#ae-sni').value, $('#ae-fragment').checked ? '1' : '0',
				$('#ae-fragment-size').value, $('#ae-fragment-delay').value,
				$('#ae-ech').checked ? '1' : '0', $('#ae-scan').value, $('#ae-obf').value,
				$('#ae-opener').value, $('#ae-fingerprint').value, $('#ae-server').value,
				$('#ae-port').value, $('#ae-ip').value, 'auto', loc,
				$('#ae-dns').value,
				$('#ae-psiphon-tick').checked ? '1' : '0', $('#ae-psiphon-mode').value,
				(root.querySelector('input[name="ae-psiphon-region"]:checked') || {}).value || 'auto',
				$('#ae-tor-tick').checked ? '1' : '0', $('#ae-tor-mode').value,
				(root.querySelector('input[name="ae-tor-region"]:checked') || {}).value || 'auto',
				$('#ae-psiphon-cdn-ips').value.replace(/[\r\n]+/g, ','),
				$('#ae-psiphon-cdn-sni').value.replace(/[\r\n]+/g, ','),
				$('#ae-psiphon-conn').value
			];
			return fs.write('/tmp/narcic-aether.txt', lines.join('\n')).then(function() {
				return ctl(['aether-profile-save', currentProfileId]);
			}).then(function() {
				logPanel('INFO', 'panel-aether', 'پروفایل Aether ذخیره شد protocol=' + lines[1] + ' exit=' + loc);
				Toast.show(root, 'پروفایل Aether ذخیره شد');
			});
		}
		$('#ae-save').addEventListener('click', function() {
			saveProfile().then(function() { return loadProfiles(true); })
				.catch(function() { Toast.show(root, T.failed, true); });
		});
		$('#ae-connect').addEventListener('click', function() {
			selectEngineUI('aether');
			saveProfile().then(function() { return connectEngineLive('aether', $('#ae-scan-status')); })
				.catch(function(e) { Toast.show(root, e.message || T.failed, true); });
		});
		var scanLogPaused = false, scanLogCleared = 0, scanLogLines = [];
		function escHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
		function renderScanLog(lines) {
			scanLogLines = lines || [];
			var el = $('#ae-scan-log'); if (!el) return;
			var show = scanLogLines.slice(scanLogCleared);
			if (!show.length) { el.textContent = 'هنوز اسکنی شروع نشده است.'; return; }
			var nearBottom = (el.scrollHeight - el.scrollTop - el.clientHeight) < 48;
			el.innerHTML = show.map(function(l) {
				var cls = /ERROR|failed|rejected|no healthy|no usable/.test(l) ? 'nrc-sl-err'
					: /WARN|retrying|leaving|hunting/.test(l) ? 'nrc-sl-warn'
					: /candidate ok|best gateway|healthy|saved|تمام شد|connected|validated/.test(l) ? 'nrc-sl-ok' : '';
				return '<span class="' + cls + '">' + escHtml(l) + '</span>';
			}).join('\n');
			if (!scanLogPaused && nearBottom) el.scrollTop = el.scrollHeight;
			var live = $('#ae-scanlog-live');
			if (live) live.textContent = scanLogPaused ? '❚❚ متوقف' : '● زنده';
		}
		function renderScan(out) {
			var parts = String(out || '').split('\n===SCANLOG===\n');
			var lines = (parts[0] || '').split('\n').filter(Boolean);
			var head = lines.shift() || 'idle:';
			var state = head.split(':')[0], msg = head.slice(state.length + 1);
			setTextById('ae-scan-status', msg || '');
			var list = $('#ae-scan-list'); if (!list) return state; list.innerHTML = '';
			if (lines.length) { var ep0 = lines[0], i0 = ep0.lastIndexOf(':');
				setPropById('ae-server', 'value', ep0.slice(0, i0)); setPropById('ae-port', 'value', ep0.slice(i0 + 1)); }
			lines.forEach(function(ep) {
				var b = document.createElement('button');
				b.className = 'btn nrc-ep-btn'; b.textContent = ep; b.setAttribute('dir', 'ltr');
				b.addEventListener('click', function() {
					var i = ep.lastIndexOf(':');
					setPropById('ae-server', 'value', ep.slice(0, i)); setPropById('ae-port', 'value', ep.slice(i + 1));
					logPanel('INFO', 'panel-scan', 'endpoint انتخاب شد ' + ep);
					Toast.show(root, 'Endpoint انتخاب شد: ' + ep + ' — ذخیره و اتصال را بزنید');
				});
				list.appendChild(b);
			});
			renderScanLog(parts.length > 1 ? parts[1].split('\n').filter(Boolean) : []);
			return state;
		}
		function pollScan(n) {
			ctl(['scan-status']).then(function(out) {
				var state = renderScan(out);
				if (state === 'scanning' && n < 240) setTimeout(function() { pollScan(n + 1); }, 1000);
				else if (state === 'ok') {
					var first = $('#ae-scan-list .nrc-ep-btn');
					if (first) { var ep = first.textContent, i = ep.lastIndexOf(':');
						setPropById('ae-server', 'value', ep.slice(0, i)); setPropById('ae-port', 'value', ep.slice(i + 1));
						logPanel('INFO', 'panel-scan', 'endpoint/port در فیلدها نشست و ذخیره می‌شود: ' + ep);
						saveProfile(); }
					Toast.show(root, (elById('ae-scan-status') || {}).textContent || '');
				} else if (state === 'error') Toast.show(root, (elById('ae-scan-status') || {}).textContent || '', true);
			}).catch(function() { if (n < 240) setTimeout(function() { pollScan(n + 1); }, 1000); });
		}
		$('#ae-scan-btn').addEventListener('click', function() {
			logPanel('INFO', 'panel-scan', 'دکمه اسکن زده شد');
			scanLogCleared = 0; scanLogPaused = false;
			$('#ae-scanlog-pause').textContent = 'توقف';
			renderScanLog(['اسکن شروع شد؛ منتظر خروجی زنده هسته…']);
			$('#ae-scan-status').textContent = 'در حال اسکن Endpointها…';
			saveProfile().then(function() { return ctl(['aether-profile-apply', currentProfileId]); }).then(function() { return ctl(['scan-bg']); })
				.then(function() { pollScan(0); })
				.catch(function(e) { Toast.show(root, e.message || T.failed, true); });
		});
		$('#ae-scanlog-pause').addEventListener('click', function() {
			scanLogPaused = !scanLogPaused;
			this.textContent = scanLogPaused ? 'ادامه' : 'توقف';
			renderScanLog(scanLogLines);
		});
		$('#ae-scanlog-clear').addEventListener('click', function() {
			scanLogCleared = scanLogLines.length; renderScanLog(scanLogLines);
		});
		$('#ae-scanlog-copy').addEventListener('click', function() {
			var text = scanLogLines.slice(scanLogCleared).join('\n');
			var ta = document.createElement('textarea'); ta.value = text;
			ta.style.position = 'fixed'; ta.style.opacity = '0';
			document.body.appendChild(ta); ta.select();
			try { document.execCommand('copy'); Toast.show(root, 'لاگ اسکن کپی شد ✓'); }
			catch (e) { Toast.show(root, 'کپی نشد', true); }
			document.body.removeChild(ta);
		});
		ctl(['scan-status']).then(renderScan).catch(function() {});
		loadProfiles();
		function renderIdentity(out) {
			var names = { state: 'وضعیت', wg: 'WireGuard', 'wg-inner': 'WARP-in-WARP داخلی', masque: 'MASQUE', 'mim-inner': 'MASQUE-in-MASQUE داخلی', gool: 'WireGuard over MASQUE' };
			$('#ae-identity').innerHTML = String(out || '').split('\n').filter(Boolean).map(function(l) {
				var p = l.split('|');
				return '<div class="nrc-id-row"><b>' + (names[p[0]] || p[0]) + '</b> ' +
					(p[1] === 'ok' ? '✓ گرفته شده' : '— گرفته نشده') +
					' <span dir="ltr">' + (p[2] || '') + '</span> ' + (p[3] || '') + '</div>';
			}).join('') || 'هویت‌ها هنوز خوانده نشده‌اند';
		}
		function loadIdentity(n) { ctl(['identity-status']).then(function(out) {
			renderIdentity(out);
			if (/^state\|registering/m.test(out) && (n || 0) < 80)
				setTimeout(function() { loadIdentity((n || 0) + 1); }, 3000);
		}).catch(function() {}); }
		loadIdentity();
		$('#ae-keys-btn').addEventListener('click', function() {
			logPanel('INFO', 'panel-identity', 'دکمه گرفتن کلیدها زده شد');
			$('#ae-identity').textContent = 'در حال گرفتن کلیدها…';
			ctl(['register-keys']).then(function(out) {
				Toast.show(root, String(out || 'کلیدها گرفته شد')); loadIdentity();
			}).catch(function(e) { Toast.show(root, e.message || T.failed, true); loadIdentity(); });
		});
		function loadKill() {
			ctl(['killswitch-status']).then(function(out) {
				var en = /enabled=1/.test(out), armed = /armed=1/.test(out);
				$('#ae-killswitch-status').textContent = en ? (armed ? 'روشن و مسدود (تا اتصال تونل)' : 'روشن (تونل وصل است)') : 'خاموش';
				$('#ae-killswitch-btn').textContent = en ? 'خاموش‌کردن Kill Switch' : 'روشن‌کردن Kill Switch';
			}).catch(function() {});
		}
		loadKill();
		$('#xray-test-btn').addEventListener('click', function() {
			logPanel('INFO', 'panel-xray', 'Xray core test button clicked');
			$('#xray-test-out').textContent = 'Testing Xray core...';
			ctl(['xray-test']).then(function(out) {
				$('#xray-test-out').textContent = String(out || '');
			}).catch(function(e) { $('#xray-test-out').textContent = e.message || T.failed; });
		});
		$('#ae-killswitch-btn').addEventListener('click', function() {
			logPanel('INFO', 'panel-killswitch', 'دکمه Kill Switch زده شد');
			ctl(['killswitch-toggle']).then(function(out) {
				Toast.show(root, String(out || 'Kill Switch عوض شد')); loadKill();
			}).catch(function(e) { Toast.show(root, e.message || T.failed, true); });
		});
	})();


	/* v1.0.79 Xray page + subscription like NarcicGateway ManualConfigSheet +
	   AetherSheet exit-node section: protocol/remark/address/port/
	   userId, transport (network/host/path/serviceName/headerType/
	   mode/seed/authority/xhttpExtra/kcp), security (none/tls/reality,
	   SNI/ALPN/fingerprint incl. unsafe, REALITY keys, ECH,
	   cipherSuites, allowInsecure), finalMask + presets, dialMode,
	   mux/sniffing/domainStrategy (SettingsScreen/RoutingScreen),
	   share-link import (ConfigParser), save/connect/disconnect,
	   status + log. Backend: narcic-ctl xray-* (patterniha core). */
	(function() {
		if ($('#nrc-xray-page')) return;
		var main = root.querySelector('.main') || root.querySelector('.content') || root;
		var page = document.createElement('section');
		page.className = 'page'; page.setAttribute('data-page', 'xray');
		page.id = 'nrc-xray-page';
		function get(k, d) { return uci.get('narcic', 'main', k) || d; }
		function esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'); }
		function opts(list, sel) { return list.map(function(o){ return '<option value="'+o[0]+'"'+(o[0]===sel?' selected':'')+'>'+o[1]+'</option>'; }).join(''); }
		function fld(id,label,val,ph,type){ return '<label>'+label+'<input id="'+id+'" class="input" dir="ltr" '+(type?'type="'+type+'" ':'')+'placeholder="'+esc(ph||'')+'" value="'+esc(val||'')+'"></label>'; }
		var fps=[['','None'],['chrome','chrome'],['hellochrome_155','chrome 155'],['firefox','firefox'],['safari','safari'],['ios','ios'],['android','android'],['edge','edge'],['360','360'],['qq','qq'],['random','random'],['randomized','randomized'],['unsafe','unsafe']];
		page.innerHTML =
		'<div class="card"><div class="card-h"><div><h3>Xray</h3>' +
		'<small>تنظیمات Xray مثل NarcicGateway — هسته patterniha / PattNG (dialMode + finalMask + unsafe)</small></div></div>' +
		'<div class="card-b">' +
		'<div id="xr-status" class="nrc-scan-status">وضعیت: —</div>' +
'<h4>اشتراک‌ها — افزودن اشتراک</h4>' +
		'<label>لینک سابسکریپشن (http/https — متن ساده یا base64)<textarea id="xr-sub-url" class="input" rows="2" dir="ltr" placeholder="https://...">'+esc(get('xray_sub_url',''))+'</textarea></label>' +
		'<button class="btn" id="xr-sub-fetch">افزودن و دریافت اشتراک</button> ' +
		'<div id="xr-sub-status" class="nrc-scan-status">ساب: —</div>' +
		'<h4>اشتراک موجود — انتخاب کانفیگ</h4><div id="xr-sub-list"></div>' +
		'<h4>کانفیگ دستی (Manual Config)</h4>' +
		'<label>لینک اشتراکی (vless:// vmess:// trojan:// ss:// hy2:// socks:// http://)<textarea id="xr-link" class="input" rows="3" dir="ltr" placeholder="vless://...">'+esc(get('xray_link',''))+'</textarea></label>' +
		'<button class="btn" id="xr-import">وارد کردن لینک</button> ' +
		'' +
		'<label>پروتکل<select id="xr-protocol" class="input">'+opts([['vless','VLESS'],['vmess','VMess'],['trojan','Trojan'],['shadowsocks','Shadowsocks'],['socks','SOCKS'],['http','HTTP'],['hysteria','Hysteria2']],get('xray_protocol','vless'))+'</select></label>' +
		fld('xr-remark','نام (Remark)',get('xray_remark','')) +
		fld('xr-address','آدرس سرور',get('xray_address',''),'example.com') +
		fld('xr-port','پورت',get('xray_port','443'),'443') +
		fld('xr-userid','User ID / رمز',get('xray_userid',''),'UUID or password') +
		'<label>Encryption (VLESS)<input id="xr-encryption" class="input" dir="ltr" value="'+esc(get('xray_encryption','none'))+'"></label>' +
		'<label>Flow<select id="xr-flow" class="input">'+opts([['','None'],['xtls-rprx-vision','xtls-rprx-vision'],['xtls-rprx-vision-udp443','xtls-rprx-vision-udp443']],get('xray_flow',''))+'</select></label>' +
		'<label>VMess Security<select id="xr-vmess-security" class="input">'+opts([['auto','auto'],['aes-128-gcm','aes-128-gcm'],['chacha20-poly1305','chacha20-poly1305'],['none','none'],['zero','zero']],get('xray_vmess_security','auto'))+'</select></label>' +
		fld('xr-alterid','AlterId (VMess)',get('xray_alterid','0'),'0') +
		'<label>Shadowsocks Method<select id="xr-ss-method" class="input">'+opts([['aes-256-gcm','aes-256-gcm'],['aes-128-gcm','aes-128-gcm'],['chacha20-poly1305','chacha20-poly1305'],['chacha20-ietf-poly1305','chacha20-ietf-poly1305'],['xchacha20-poly1305','xchacha20-poly1305'],['2022-blake3-aes-128-gcm','2022-blake3-aes-128-gcm'],['2022-blake3-aes-256-gcm','2022-blake3-aes-256-gcm'],['2022-blake3-chacha20-poly1305','2022-blake3-chacha20-poly1305']],get('xray_ss_method','aes-256-gcm'))+'</select></label>' +
		fld('xr-username','نام کاربری (SOCKS/HTTP)',get('xray_username','')) +
		fld('xr-obfs','Obfs Password (Hysteria2)',get('xray_obfs','')) +
		'<h4>Transport</h4>' +
		'<label>Network<select id="xr-network" class="input">'+opts([['tcp','TCP'],['ws','WebSocket'],['grpc','gRPC'],['xhttp','XHTTP'],['kcp','mKCP'],['httpupgrade','HTTPUpgrade']],get('xray_network','tcp'))+'</select></label>' +
		fld('xr-host','Host',get('xray_host','')) + fld('xr-path','Path',get('xray_path',''),'/') +
		fld('xr-service','gRPC Service Name',get('xray_service_name','')) +
		'<label>Header Type<select id="xr-header" class="input">'+opts([['none','none'],['http','http'],['srtp','srtp'],['utp','utp'],['wechat-video','wechat-video'],['dtls','dtls'],['wireguard','wireguard'],['dns','dns']],get('xray_header_type','none'))+'</select></label>' +
		'<label>Mode (gRPC/XHTTP)<select id="xr-mode" class="input">'+opts([['','—'],['gun','gun'],['multi','multi'],['auto','auto'],['packet-up','packet-up'],['stream-up','stream-up'],['stream-one','stream-one']],get('xray_mode',''))+'</select></label>' +
		fld('xr-seed','Seed (mKCP)',get('xray_seed','')) + fld('xr-authority','Authority',get('xray_authority','')) +
		'<label>XHTTP Extra (JSON)<textarea id="xr-xhttp-extra" class="input" rows="2" dir="ltr">'+esc(get('xray_xhttp_extra',''))+'</textarea></label>' +
		fld('xr-kcp-mtu','mKCP MTU',get('xray_kcp_mtu','')) + fld('xr-kcp-tti','mKCP TTI',get('xray_kcp_tti','')) +
		'<h4>Security</h4>' +
		'<label>Security<select id="xr-security" class="input">'+opts([['','None'],['tls','TLS'],['reality','REALITY']],get('xray_security','tls'))+'</select></label>' +
		fld('xr-sni','SNI',get('xray_sni','')) +
		'<label>ALPN<select id="xr-alpn" class="input">'+opts([['','None'],['h3','h3'],['h2','h2'],['http/1.1','http/1.1'],['h3,h2,http/1.1','h3,h2,http/1.1'],['h3,h2','h3,h2'],['h2,http/1.1','h2,http/1.1']],get('xray_alpn',''))+'</select></label>' +
		'<label>Fingerprint (uTLS)<select id="xr-fingerprint" class="input">'+opts(fps,get('xray_fingerprint','chrome'))+'</select></label>' +
		fld('xr-publickey','REALITY Public Key',get('xray_public_key','')) +
		fld('xr-shortid','REALITY Short ID',get('xray_short_id','')) +
		fld('xr-spiderx','SpiderX',get('xray_spider_x',''),'/') +
		fld('xr-ech','ECH Config List',get('xray_ech','')) +
		fld('xr-ciphers','Cipher Suites',get('xray_cipher_suites','')) +
		'<label class="chk"><input type="checkbox" id="xr-insecure"'+(get('xray_allow_insecure','0')==='1'?' checked':'')+'> Allow Insecure</label>' +
		'<h4>Exit Node — finalMask / dialMode</h4>' +
		'<label>finalMask (JSON)<textarea id="xr-finalmask" class="input" rows="4" dir="ltr" placeholder="{&quot;tcp&quot;:[{&quot;type&quot;:&quot;fragment&quot;,...}]}">'+esc(get('xray_finalmask',''))+'</textarea></label>' +
		'<button class="btn" id="xr-fm-preset">پریست finalMask (tlshello)</button> ' +
		fld('xr-dialmode','dialMode',get('xray_dialmode',''),'ttl.64 / oob.0 / Decoy222.example.com') +
		'<h4>Mux / Sniffing / Routing</h4>' +
		'<label class="chk"><input type="checkbox" id="xr-mux"'+(get('xray_mux','0')==='1'?' checked':'')+'> Mux</label>' +
		fld('xr-mux-conc','Mux Concurrency',get('xray_mux_concurrency','8')) +
		fld('xr-mux-xudp','Mux XUDP Concurrency',get('xray_mux_xudp','16')) +
		'<label class="chk"><input type="checkbox" id="xr-sniffing"'+(get('xray_sniffing','1')==='1'?' checked':'')+'> Sniffing</label>' +
		'<label>Domain Strategy<select id="xr-domain-strategy" class="input">'+opts([['AsIs','AsIs'],['IPIfNonMatch','IPIfNonMatch'],['IPOnDemand','IPOnDemand']],get('xray_domain_strategy','AsIs'))+'</select></label>' +
		'<div style="margin-top:10px"><button class="btn" id="xr-save">ذخیره</button> ' +
		'<button class="btn" id="xr-connect">ذخیره و اتصال Xray</button> ' +
		'<button class="btn" id="xr-disconnect">قطع Xray</button> ' +
		'<button class="btn" id="xr-test">Test Xray core</button></div>' +
		'<h4>لاگ Xray</h4><pre id="xr-log" dir="ltr" style="white-space:pre-wrap"></pre>' +
		'</div></div>';
		main.appendChild(page);
		var nav = root.querySelector('.nav');
		if (nav && !root.querySelector('[data-nav="xray"]')) {
			var b = document.createElement('button');
			b.className = 'nav-btn'; b.setAttribute('data-nav', 'xray');
			b.textContent = 'Xray';
			var ab = nav.querySelector('[data-nav="aether"]');
			if (ab && ab.nextSibling) nav.insertBefore(b, ab.nextSibling); else nav.appendChild(b);
		}
		function val(id){ var e=$('#'+id); return e ? e.value.trim() : ''; }
		function chk(id){ var e=$('#'+id); return e && e.checked ? '1' : '0'; }
		function setv(id,v){ var e=$('#'+id); if(e && v!=null) e.value=v; }
		function saveXray(){
			var lines=[val('xr-link'),val('xr-protocol'),val('xr-remark'),val('xr-address'),val('xr-port'),val('xr-userid'),val('xr-encryption'),val('xr-flow'),val('xr-vmess-security'),val('xr-alterid'),val('xr-ss-method'),val('xr-username'),val('xr-network'),val('xr-host'),val('xr-path'),val('xr-service'),val('xr-header'),val('xr-mode'),val('xr-seed'),val('xr-authority'),val('xr-xhttp-extra').replace(/[\r\n]+/g,' '),val('xr-kcp-mtu'),val('xr-kcp-tti'),val('xr-security'),val('xr-sni'),val('xr-alpn'),val('xr-fingerprint'),val('xr-publickey'),val('xr-shortid'),val('xr-spiderx'),val('xr-ech'),val('xr-ciphers'),chk('xr-insecure'),val('xr-finalmask').replace(/[\r\n]+/g,' '),val('xr-dialmode'),chk('xr-mux'),val('xr-mux-conc'),val('xr-mux-xudp'),chk('xr-sniffing'),val('xr-domain-strategy'),val('xr-obfs')];
			return fs.write('/tmp/narcic-xray.txt', lines.join('\n')).then(function(){ return ctl(['xray-save']); });
		}
		function refreshXray(){
			ctl(['xray-status']).then(function(out){ setTextById('xr-status', 'وضعیت: '+String(out||'—').trim()); }).catch(function(){});
			ctl(['xray-log']).then(function(out){ setTextById('xr-log', String(out||'')); }).catch(function(){});
		}
		$('#xr-fm-preset').addEventListener('click',function(){
			setv('xr-finalmask','{"tcp":[{"type":"fragment","settings":{"packets":"tlshello","lengths":["6","98","1"],"delays":["0"],"maxSplit":"0"}},{"type":"fragment","settings":{"packets":"1-1","lengths":["114","1"],"delays":["1"],"maxSplit":"11"}}]}');
		});
		function importLink(link){
			try{
				if(!link) throw new Error('لینک خالی است');
				if(link.indexOf('vmess://')===0){
					var j=JSON.parse(decodeURIComponent(escape(atob(link.slice(8).replace(/-/g,'+').replace(/_/g,'/')))));
					setv('xr-protocol','vmess'); setv('xr-remark',j.ps||''); setv('xr-address',j.add||''); setv('xr-port',j.port||443);
					setv('xr-userid',j.id||''); setv('xr-alterid',j.aid||0); setv('xr-network',j.net||'tcp'); setv('xr-host',j.host||'');
					setv('xr-path',j.path||''); setv('xr-security',j.tls||''); setv('xr-sni',j.sni||j.host||''); setv('xr-alpn',j.alpn||'');
					setv('xr-ech',j.ech||''); setv('xr-fingerprint',j.fp||'chrome'); setv('xr-vmess-security',j.scy||'auto');
				} else {
					var u=new URL(link), q=u.searchParams, scheme=u.protocol.replace(':','');
					var proto={'hysteria2':'hysteria','hy2':'hysteria','vless':'vless','trojan':'trojan','ss':'shadowsocks','shadowsocks':'shadowsocks','socks':'socks','socks5':'socks','http':'http','https':'http'}[scheme];
					if(!proto) throw new Error('پروتکل لینک پشتیبانی نمی‌شود: '+scheme);
					setv('xr-protocol',proto); setv('xr-remark',decodeURIComponent((u.hash||'').slice(1)));
					setv('xr-address',u.hostname); setv('xr-port',u.port||443);
					var user=decodeURIComponent(u.username||''), pass=decodeURIComponent(u.password||'');
					if(proto==='shadowsocks' && !pass && user){ try{ var dec=atob(user.replace(/-/g,'+').replace(/_/g,'/')); var i=dec.indexOf(':'); setv('xr-ss-method',dec.slice(0,i)); setv('xr-userid',dec.slice(i+1)); }catch(e){ setv('xr-userid',user); } }
					else if(proto==='shadowsocks'){ setv('xr-ss-method',user); setv('xr-userid',pass); }
					else if(proto==='socks'||proto==='http'){ setv('xr-username',user); setv('xr-userid',pass); }
					else setv('xr-userid',user);
					setv('xr-network',q.get('type')||'tcp'); setv('xr-host',q.get('host')||''); setv('xr-path',q.get('path')||'');
					setv('xr-service',q.get('serviceName')||''); setv('xr-header',q.get('headerType')||'none'); setv('xr-mode',q.get('mode')||'');
					setv('xr-seed',q.get('seed')||''); setv('xr-authority',q.get('authority')||'');
					setv('xr-security',q.get('security')||(proto==='hysteria'?'tls':'')); setv('xr-obfs',q.get('obfs-password')||''); if(proto==='hysteria') setv('xr-network','hysteria'); setv('xr-sni',q.get('sni')||''); setv('xr-alpn',q.get('alpn')||'');
					setv('xr-fingerprint',q.get('fp')||'chrome'); setv('xr-publickey',q.get('pbk')||''); setv('xr-shortid',q.get('sid')||'');
					setv('xr-spiderx',q.get('spx')||''); setv('xr-flow',q.get('flow')||''); setv('xr-encryption',q.get('encryption')||'none');
					setv('xr-ech',q.get('ech')||''); if(q.get('fm')) setv('xr-finalmask',q.get('fm'));
					if(q.get('dialMode')) setv('xr-dialmode',q.get('dialMode'));
					if(q.get('allowInsecure')==='1'||q.get('insecure')==='1') setPropById('xr-insecure', 'checked', true);
				}
				Toast.show(root,'لینک وارد شد؛ ذخیره را بزنید'); return true;
			}catch(e){ Toast.show(root,e.message||T.failed,true); return false; }
		}
		$('#xr-import').addEventListener('click',function(){ importLink(val('xr-link')); });
		$('#xr-save').addEventListener('click',function(){ selectEngineUI('xray'); saveXray().then(function(out){ Toast.show(root,String(out||'Xray ذخیره شد')); refreshXray(); }).catch(function(e){ Toast.show(root,e.message||T.failed,true); }); });
		$('#xr-connect').addEventListener('click',function(){ selectEngineUI('xray'); $('#xr-status').textContent='وضعیت: در حال اتصال Xray… 0%'; saveXray().then(function(){ return connectEngineLive('xray',$('#xr-status')); }).then(function(){ refreshXray(); }).catch(function(e){ Toast.show(root,e.message||T.failed,true); refreshXray(); }); });
		$('#xr-disconnect').addEventListener('click',function(){ ctl(['xray-disconnect']).then(function(out){ Toast.show(root,String(out||'Xray قطع شد')); refreshXray(); refreshStatus(); }).catch(function(e){ Toast.show(root,e.message||T.failed,true); }); });
		$('#xr-test').addEventListener('click',function(){ $('#xr-log').textContent='Testing Xray core...'; ctl(['xray-test']).then(function(out){ $('#xr-log').textContent=String(out||''); }).catch(function(e){ $('#xr-log').textContent=e.message||T.failed; }); });

		function subName(link){
			try{
				if(link.indexOf('vmess://')===0){ var j=JSON.parse(decodeURIComponent(escape(atob(link.slice(8).replace(/-/g,'+').replace(/_/g,'/'))))); return j.ps||('vmess '+j.add); }
				var u=new URL(link); var nm=decodeURIComponent((u.hash||'').slice(1));
				return nm||(u.protocol.replace(':','')+' '+u.hostname);
			}catch(e){
				/* hy2 links with port-hopping/commas break URL(); the
				   name is still in the #fragment - take it directly so
				   country/flag detection works for Hysteria2 too. */
				var h=link.indexOf('#');
				if(h>=0){ try{var fn=decodeURIComponent(link.slice(h+1)); if(fn) return fn;}catch(e2){} }
				return link.split('://')[0]+' config'; }
		}
		/* Config ping like Windscribe locations (Reza 2026-12-30):
		   ⚡ + capsule per config, real delay through that config on
		   the router, never selects/connects it, result kept in
		   localStorage keyed by link hash, Ping all with real
		   progress + stop, sort by ping. Flag from the country in
		   the config name (local flag files, no CDN). */
		var xrPings={};
		try{xrPings=JSON.parse(localStorage.getItem('nrc-xr-pings-v1')||'{}')||{};}catch(e){xrPings={};}
		Object.keys(xrPings).forEach(function(k){if(xrPings[k]==='testing')delete xrPings[k];});
		function xrHash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return 'h'+h.toString(36);}
		function xrPingText(link){var p=xrPings[xrHash(link)];
			if(p==='testing')return '… ms'; if(p==='fail')return 'fail';
			return (typeof p==='number'&&p>0)?p+' ms':'— ms';}
		function xrSavePings(){try{localStorage.setItem('nrc-xr-pings-v1',JSON.stringify(xrPings));}catch(e){}}
		var xrLines=[], xrPingAllTimer=null;
		function xrSetChip(i){
			var chip=document.querySelector('.xr-ping[data-xr-idx="'+i+'"]');
			if(chip&&xrLines[i])chip.textContent=xrPingText(xrLines[i]);
		}
		function renderSubList(){
			ctl(['xray-sub-status']).then(function(out){ setTextById('xr-sub-status', 'ساب: '+String(out||'—').trim()); }).catch(function(){});
			var all=[];
			function page(off){
				return ctl(['xray-sub-list',String(off),'200']).then(function(out){
					var lines=String(out||'').split('\n').map(function(x){return x.trim();}).filter(function(x){return /^(vless|vmess|trojan|ss|shadowsocks|socks|socks5|http|hysteria2|hy2):\/\//.test(x);});
					all=all.concat(lines);
					if(lines.length===200 && off<10000) return page(off+200);
					return all;
				});
			}
			page(0).then(function(lines){
				xrLines=lines;
				var box=$('#xr-sub-list'); if(!box) return; box.innerHTML='';
				if(!lines.length){ box.innerHTML='<small>هنوز کانفیگی از ساب دریافت نشده</small>'; return; }
				var bar=document.createElement('div');
				bar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0';
				bar.innerHTML='<input class="input" id="xr-search" type="search" placeholder="جستجو بر اساس نام کانفیگ…" style="flex:1 1 180px;min-width:140px">'
					+'<button class="btn sm danger" id="xr-del-sel" type="button">حذف</button>'
					+'<button class="btn sm" id="xr-sel-all" type="button">انتخاب همه کانفیگ‌ها</button>'
					+'<button class="btn sm" id="xr-sel-none" type="button">لغو انتخاب</button>'
					+'<button class="btn sm" id="xr-edit-sel" type="button">ادیت</button>'
					+'<button class="btn sm" id="xr-share-sel" type="button">اشتراک‌گذاری</button>'
					+'<button class="btn sm" id="xr-save-sel" type="button">سیو</button>'
					+'<button class="btn sm danger" id="xr-del-all" type="button">حذف همه ('+lines.length+')</button>'
					+'<button class="btn sm" id="xr-ping-all" type="button">⚡ Ping all / پینگ همه ('+lines.length+')</button>'
					+'<button class="btn sm danger" id="xr-ping-stop" type="button" style="display:none">توقف تست</button>'
					+'<button class="btn sm" id="xr-sort-ping" type="button">مرتب‌سازی با پینگ</button>'
					+'<span class="note" id="xr-ping-prog"></span>'
					+'<span class="note" id="xr-sel-count"></span>';
				var hdr=document.createElement('div'); hdr.className='nrc-sub-row xr-cfg-head';
				hdr.innerHTML='<label class="chk" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="xr-check-all"> <b>همه</b></label><span class="note">تیک هر کانفیگ کنار خودش است؛ «همه» همه‌ی کانفیگ‌های دیده‌شده را تیک می‌زند</span>';
				box.appendChild(hdr);
				box.appendChild(bar);
				var list=document.createElement('div'); list.id='xr-sub-rows'; box.appendChild(list);
				var frag=document.createDocumentFragment();
				lines.forEach(function(link,i){
					var name=subName(link), cc=xrCountryFromName(name);
					var row=document.createElement('div'); row.className='nrc-sub-row';
					row.setAttribute('data-xr-row',String(i));
					row.setAttribute('data-xr-name',name.toLowerCase());
					var cb=document.createElement('input'); cb.type='checkbox'; cb.className='xr-cfg-check';
					cb.setAttribute('data-xr-check',String(i)); cb.style.cssText='width:18px;height:18px;flex:none;cursor:pointer';
					cb.addEventListener('click',function(ev){ev.stopPropagation(); xrSelCount();});
					var fl=document.createElement('span'); fl.className='xr-cfg-flag';
					fl.innerHTML=cc?flagImg(cc,48,36):'<span class="chip" title="کشور نامشخص">🌐</span>';
					var nm=document.createElement('span'); nm.className='xr-cfg-main';
					var proto=(link.split('://')[0]||'').toUpperCase();
					var nmT=document.createElement('b'); nmT.className='xr-cfg-name'; nmT.textContent=(i+1)+'. '+name;
					var nmD=document.createElement('small'); nmD.className='xr-cfg-desc'; nmD.textContent=proto+(cc?' · '+cc:' · کشور نامشخص');
					nm.appendChild(nmT); nm.appendChild(nmD);
					try{if(val('xr-link')===link)row.classList.add('selected');}catch(e){}
					var pBtn=document.createElement('button'); pBtn.className='btn sm xr-ping-btn'; pBtn.type='button';
					pBtn.textContent='⚡'; pBtn.title='تست پینگ این کانفیگ'; pBtn.setAttribute('aria-label','Ping config '+(i+1));
					pBtn.style.cssText='padding:4px 8px;line-height:1;flex:none';
					var chip=document.createElement('span'); chip.className='chip xr-ping';
					chip.setAttribute('data-xr-idx',String(i)); chip.setAttribute('dir','ltr');
					chip.style.cssText='border-radius:999px;border:1px solid var(--border);min-width:64px;text-align:center;padding:3px 8px;font-variant-numeric:tabular-nums;flex:none';
					chip.textContent=xrPingText(link);
					var b1=document.createElement('button'); b1.className='btn sm xr-cfg-select'; b1.textContent='انتخاب';
					var b2=document.createElement('button'); b2.className='btn sm primary xr-cfg-connect'; b2.textContent='انتخاب و اتصال';
					pBtn.addEventListener('click',function(ev){
						ev.stopPropagation(); if(pBtn.disabled)return;
						pBtn.disabled=true; xrPings[xrHash(link)]='testing'; xrSavePings(); xrSetChip(i);
						ctl(['xray-ping',String(i)]).then(function(o){
							var r=null; try{r=JSON.parse(o);}catch(e){}
							if(r&&r.ok&&r.ms>0){xrPings[xrHash(link)]=r.ms;}
							else{xrPings[xrHash(link)]='fail';
								Toast.show(root,'تست پینگ ناموفق: '+((r&&r.error)||'بدون پاسخ'),true);}
						}).catch(function(e){xrPings[xrHash(link)]='fail';
							Toast.show(root,'تست پینگ ناموفق: '+(e.message||T.failed),true);})
						.then(function(){xrSavePings();pBtn.disabled=false;xrSetChip(i);});
					});
					chip.addEventListener('click',function(ev){ev.stopPropagation();pBtn.click();});
					b1.addEventListener('click',function(){ list.querySelectorAll('.nrc-sub-row.selected').forEach(function(r){r.classList.remove('selected');}); row.classList.add('selected'); selectEngineUI('xray'); setv('xr-link',link); if(importLink(link)) saveXray().then(function(){ Toast.show(root,'کانفیگ ساب انتخاب و ذخیره شد'); }); });
					b2.addEventListener('click',function(){ list.querySelectorAll('.nrc-sub-row.selected').forEach(function(r){r.classList.remove('selected');}); row.classList.add('selected'); selectEngineUI('xray'); setv('xr-link',link); if(!importLink(link)) return; $('#xr-status').textContent='وضعیت: در حال اتصال Xray… 0%'; saveXray().then(function(){ return connectEngineLive('xray',$('#xr-status')); }).then(function(){ refreshXray(); }).catch(function(e){ Toast.show(root,e.message||T.failed,true); refreshXray(); }); });
					row.appendChild(cb); row.appendChild(fl); row.appendChild(nm); row.appendChild(pBtn);
					row.appendChild(chip); row.appendChild(b1); row.appendChild(b2);
					frag.appendChild(row);
				});
				list.appendChild(frag);
				var allBtn=$('#xr-ping-all'), stopBtn=$('#xr-ping-stop'), prog=$('#xr-ping-prog');
				function pingAllPoll(){
					ctl(['xray-ping-all-status']).then(function(o){
						var st=null; try{st=JSON.parse(o);}catch(e){}
						if(!st){allBtn.disabled=false;stopBtn.style.display='none';return;}
						Object.keys(st.results||{}).forEach(function(k){
							var idx=parseInt(k,10), ms=st.results[k];
							if(xrLines[idx])xrPings[xrHash(xrLines[idx])]=(ms>0)?ms:'fail';
							xrSetChip(idx);
						});
						xrSavePings();
						if(prog)prog.textContent=(st.done||0)+' / '+(st.total||0);
						allBtn.textContent='⚡ '+(st.done||0)+'/'+(st.total||0);
						if(st.running){stopBtn.style.display='';xrPingAllTimer=setTimeout(pingAllPoll,2000);}
						else{allBtn.disabled=false;stopBtn.style.display='none';
							allBtn.textContent='⚡ Ping all / پینگ همه ('+xrLines.length+')';
							if(prog)prog.textContent='تست پینگ تمام شد: '+(st.done||0)+' / '+(st.total||0);}
					}).catch(function(e){allBtn.disabled=false;stopBtn.style.display='none';
						Toast.show(root,String(e.message||e),true);});
				}
				allBtn.addEventListener('click',function(){
					allBtn.disabled=true; stopBtn.style.display='';
					if(prog)prog.textContent='در حال تست پینگ همه کانفیگ‌ها…';
					ctl(['xray-ping-all']).then(function(){pingAllPoll();})
					.catch(function(e){allBtn.disabled=false;stopBtn.style.display='none';
						Toast.show(root,String(e.message||e),true);});
				});
				stopBtn.addEventListener('click',function(){
					if(xrPingAllTimer)clearTimeout(xrPingAllTimer);
					ctl(['xray-ping-stop']).then(function(){
						allBtn.disabled=false;stopBtn.style.display='none';
						allBtn.textContent='⚡ Ping all / پینگ همه ('+xrLines.length+')';
						if(prog)prog.textContent='تست پینگ متوقف شد';
					}).catch(function(){});
				});
				$('#xr-sort-ping').addEventListener('click',function(){
					var rows=Array.prototype.slice.call(list.children);
					rows.sort(function(a,b){
						function v(r){var i=parseInt(r.getAttribute('data-xr-row'),10);
							var p=xrLines[i]?xrPings[xrHash(xrLines[i])]:null;
							return (typeof p==='number'&&p>0)?p:99999;}
						return v(a)-v(b);
					});
					rows.forEach(function(r){list.appendChild(r);});
					Toast.show(root,'کم‌پینگ‌ترین کانفیگ بالا آمد');
				});

				function xrChecked(){ return Array.prototype.slice.call(list.querySelectorAll('.xr-cfg-check:checked')).map(function(c){return parseInt(c.getAttribute('data-xr-check'),10);}); }
				function xrSelCount(){ var n=xrChecked().length; var e=$('#xr-sel-count'); if(e)e.textContent=n?('تیک‌خورده: '+n):'';
					var ca=$('#xr-check-all'); if(ca){ var vis=Array.prototype.slice.call(list.querySelectorAll('.nrc-sub-row')).filter(function(r){return r.style.display!=='none';});
					var vc=vis.filter(function(r){var c=r.querySelector('.xr-cfg-check');return c&&c.checked;}).length;
					ca.checked=vis.length>0&&vc===vis.length; ca.indeterminate=vc>0&&vc<vis.length; } }
				function xrSetVisible(v){ Array.prototype.slice.call(list.querySelectorAll('.nrc-sub-row')).forEach(function(r){
					if(r.style.display==='none')return; var c=r.querySelector('.xr-cfg-check'); if(c)c.checked=v; }); xrSelCount(); }
				$('#xr-check-all').addEventListener('change',function(){ xrSetVisible(this.checked); });
				$('#xr-sel-all').addEventListener('click',function(){ xrSetVisible(true); });
				$('#xr-sel-none').addEventListener('click',function(){ xrSetVisible(false); });
				var xrSearchTimer=null;
				$('#xr-search').addEventListener('input',function(){ var q=this.value.trim().toLowerCase();
					clearTimeout(xrSearchTimer); xrSearchTimer=setTimeout(function(){
					Array.prototype.slice.call(list.querySelectorAll('.nrc-sub-row')).forEach(function(r){
						r.style.display=(!q||(r.getAttribute('data-xr-name')||'').indexOf(q)>=0)?'':'none'; });
					xrSelCount(); },120); });
				function xrDelete(spec,count){
					if(!window.confirm(count+' کانفیگ Xray حذف شود؟ این کار برگشت ندارد.'))return;
					fs.write('/tmp/narcic-xray-del.txt',spec).then(function(){ return ctl(['xray-configs-delete']); })
					.then(function(out){ Toast.show(root,String(out||'حذف شد')); renderSubList(); refreshXray(); refreshStatus(); })
					.catch(function(e){ Toast.show(root,e.message||T.failed,true); }); }
				$('#xr-del-sel').addEventListener('click',function(){ var idx=xrChecked();
					if(!idx.length){ Toast.show(root,'اول کانفیگ‌ها را تیک بزن',true); return; }
					xrDelete(idx.join(','),idx.length); });
				$('#xr-del-all').addEventListener('click',function(){ xrDelete('ALL',lines.length); });
				function xrOne(){ var idx=xrChecked();
					if(idx.length!==1){ Toast.show(root,'برای ادیت/اشتراک/سیو دقیقاً یک کانفیگ را تیک بزن',true); return -1; }
					return idx[0]; }
				$('#xr-edit-sel').addEventListener('click',function(){ var i=xrOne(); if(i<0)return;
					var nv=window.prompt('ادیت کانفیگ «'+subName(xrLines[i])+'» — لینک تازه را بزن؛ در همان جا ذخیره می‌شود و تکراری ساخته نمی‌شود:',xrLines[i]);
					if(nv==null)return; nv=nv.trim(); if(!nv||nv===xrLines[i])return;
					fs.write('/tmp/narcic-xray-edit.txt',nv).then(function(){ return ctl(['xray-config-edit',String(i)]); })
					.then(function(out){ Toast.show(root,String(out||'ویرایش شد')); renderSubList(); })
					.catch(function(e){ Toast.show(root,e.message||T.failed,true); }); });
				$('#xr-share-sel').addEventListener('click',function(){ var i=xrOne(); if(i<0)return;
					var link=xrLines[i];
					if(navigator.share){ navigator.share({title:subName(link),text:link}).catch(function(){}); }
					else if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(link).then(function(){ Toast.show(root,'لینک کانفیگ کپی شد؛ هرجا خواستی بچسبان'); }); }
					else window.prompt('لینک کانفیگ (کپی کن):',link); });
				$('#xr-save-sel').addEventListener('click',function(){ var i=xrOne(); if(i<0)return;
					var link=xrLines[i], nm=subName(link).replace(/[\\/:*?"<>|]+/g,'-').slice(0,60)||'xray-config';
					var a=document.createElement('a');
					a.href=URL.createObjectURL(new Blob([link+'\n'],{type:'text/plain'}));
					a.download=nm+'.txt'; document.body.appendChild(a); a.click();
					setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },500);
					Toast.show(root,'کانفیگ تکی سیو شد: '+nm+'.txt'); });
			}).catch(function(e){ var box=$('#xr-sub-list'); if(box&&!box.children.length) box.innerHTML='<small>خطا در خواندن لیست کانفیگ‌ها: '+String((e&&e.message)||e)+'</small>'; });
		}
		$('#xr-sub-fetch').addEventListener('click',function(){
			var u=val('xr-sub-url'); if(!u){ Toast.show(root,'لینک ساب خالی است',true); return; }
			$('#xr-sub-status').textContent='ساب: در حال دریافت…';
			fs.write('/tmp/narcic-xray-sub.txt', u).then(function(){ return ctl(['xray-sub-save']); })
			.then(function(){ return ctl(['xray-sub-fetch']); })
			.then(function(out){ Toast.show(root,String(out||'ساب به‌روز شد')); renderSubList(); })
			.catch(function(e){ Toast.show(root,e.message||T.failed,true); renderSubList(); });
		});
		renderSubList();
		refreshXray();
	})();


	/* ---------- Theme ---------- */
	var themeBtn = $('#theme-btn');
	function setTheme(mode, silent) {
		root.setAttribute('data-theme', mode);
		try { localStorage.setItem('nrc-theme', mode); } catch (e) {}
		if (themeBtn) themeBtn.innerHTML =
			'<svg class="ic"><use href="#i-' + (mode === 'dark' ? 'sun' : 'moon') + '"/></svg>';
		if (!silent) {
			ctl(['set-main','panel_mode',mode]).catch(function(){});
			logPanel('INFO', 'panel-theme', 'تم عوض شد: ' + mode);
			Toast.show(root, mode === 'dark' ? T.themeDark : T.themeLight);
		}
	}
	var saved = null;
	try { saved = localStorage.getItem('nrc-theme'); } catch (e) {}
	setTheme(saved === 'dark' ? 'dark' : 'light', true);
	/* Panel skin (theme) in Settings: saved on the modem (UCI
	   narcic.main.panel_theme + panel_mode), so it survives restart
	   and online update; localStorage is only an instant cache. */
	function setSkin(skin, silent) {
		if (['default','ocean','violet','crimson','gold'].indexOf(skin) < 0) skin = 'default';
		root.setAttribute('data-skin', skin);
		try { localStorage.setItem('nrc-skin', skin); } catch (e) {}
		$$('.js-skin').forEach(function(b){
			var on = b.getAttribute('data-skin') === skin;
			b.classList.toggle('primary', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		if (!silent) {
			ctl(['set-main','panel_theme',skin]).then(function(){
				Toast.show(root, 'تم ذخیره شد ✓');
			}).catch(function(e){ Toast.show(root, 'تم اعمال شد ولی روی مودم ذخیره نشد: ' + e.message, true); });
		}
	}
	var savedSkin = null;
	try { savedSkin = localStorage.getItem('nrc-skin'); } catch (e) {}
	setSkin(savedSkin || 'default', true);
	$$('.js-skin').forEach(function(b){
		b.addEventListener('click', function(){ setSkin(b.getAttribute('data-skin')); });
	});
	/* Router is the source of truth after restart/update. */
	ctl(['status-json']).then(function(out){
		var j = {}; try { j = JSON.parse(out); } catch (e) {}
		var st = j.settings || {};
		if (st.panel_theme) setSkin(st.panel_theme, true);
		if (st.panel_mode === 'dark' || st.panel_mode === 'light')
			setTheme(st.panel_mode, true);
	}).catch(function(){});
	if (themeBtn) themeBtn.addEventListener('click', function() {
		setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
	});
	$$('.js-lang').forEach(function(b){b.addEventListener('click',function(){var l=b.getAttribute('data-lang');Toast.show(root,l==='fa'?'زبان: فارسی':'Language: English');ctl(['set-language',l]).then(function(){setTimeout(function(){location.reload();},500);}).catch(function(){location.reload();});});});
	$$('.js-theme').forEach(function(b) {
		b.addEventListener('click', function() { setTheme(b.getAttribute('data-mode')); });
	});

	/* ---------- Nav + Drawer ---------- */
	var sidebar = $('#sidebar'), backdrop = $('#backdrop');
	function closeDrawer() {
		if (sidebar) sidebar.classList.remove('open');
		if (backdrop) backdrop.classList.remove('show');
	}
	function go(name) {
		currentPage = name;
		logPanel('INFO', 'panel-page', 'صفحه باز شد: ' + name);
		$$('.nav-btn').forEach(function(b) {
			b.classList.toggle('on', b.getAttribute('data-nav') === name);
		});
		$$('.page').forEach(function(p) {
			p.classList.toggle('on', p.getAttribute('data-page') === name);
		});
		var btn = root.querySelector('.nav-btn[data-nav="' + name + '"]');
		if (btn && $('#page-title')) $('#page-title').textContent = btn.textContent.trim();
		closeDrawer();
		if (name === 'log') Log.load();
	}
	$$('.nav-btn').forEach(function(b) {
		b.setAttribute('aria-label', b.textContent.trim());
		b.addEventListener('click', function() { go(b.getAttribute('data-nav')); });
	});
	var menuBtn = $('#menu-btn');
	if (menuBtn) menuBtn.addEventListener('click', function() {
		sidebar.classList.toggle('open'); backdrop.classList.toggle('show');
	});
	if (backdrop) backdrop.addEventListener('click', closeDrawer);

	/* ---------- Switches (settings) ---------- */
	$$('.switch[data-setting]').forEach(function(sw) {
		var key = sw.getAttribute('data-setting');
		sw.classList.toggle('on', PANEL.settings[key] === '1');
		sw.setAttribute('role', 'switch');
		sw.setAttribute('aria-checked', sw.classList.contains('on') ? 'true' : 'false');
	});

	/* ---------- Fill forms from backend ---------- */
	['windscribe', 'nordvpn', 'openvpn', 'narcissus'].forEach(function(id) {
		var p = PANEL.providers[id] || {};
		var u = $('#' + id + '-user'); if (u && p.username) u.value = p.username;
		var s = $('#' + id + '-server');
		if (s && p.server) {
			for (var i = 0; i < s.options.length; i++)
				if (s.options[i].value === p.server) s.value = p.server;
		}
		var a = $('#' + id + '-aether'); if (a && p.aether != null) a.checked = p.aether === '1';
	});
	var wf = PANEL.wifi || {};
	if ($('#wifi-ssid')) $('#wifi-ssid').value = wf.ssid || 'NarcicGateway';
	if ($('#wifi-pass')) { $('#wifi-pass').value = ''; $('#wifi-pass').placeholder = wf.key_set ? 'رمز ذخیره‌شده است — خالی = حفظ رمز قبلی، برای تغییر رمز جدید بنویسید' : 'رمز وای‌فای (۸ تا ۶۳ حرف)'; }
	if ($('#wifi-channel')) $('#wifi-channel').value = String(wf.channel || 'auto');
	if ($('#wifi-on')) $('#wifi-on').checked = wf.present ? !!wf.enabled : true;
	var wifiWarn = $('#wifi-warn');
	if (wifiWarn) wifiWarn.style.display = wf.present ? 'none' : '';
	if (wf._backend_error) Toast.show(root, wf._backend_error, true);
	var subInput = $('#sub-url');
	if (subInput) {
		var savedSub = '';
		try { savedSub = localStorage.getItem('nrc-sub-url') || ''; } catch (e) {}
		subInput.value = PANEL.subscription || savedSub || '';
	}
	renderConfigs(root);

	/* ---------- Connection + status polling (5s) ---------- */
	var connected = !!PANEL.enabled, connectingNow = false, engineOn = !!PANEL.enabled, uptime0 = (PANEL.status && PANEL.status.uptime_s) || 0,
		t0 = Date.now(), statusBackendErrShown = false;
	/* Floating Windscribe toggle state, synced from real status polling. */
	var wsToggle = { connected: false, connecting: false, busy: false };
	function paintWsToggle() {
		var b = document.getElementById('ws-connect') || $('#ws-connect');
		if (!b) return;
		b.disabled = !!wsToggle.busy;
		/* Reza: button text only, by menu language, no Windscribe.
		   Persian state label: connected متصل, disconnected قطع شد,
		   connecting در حال اتصال. English: Connect/Disconnect,
		   connecting Connecting. */
		b.textContent = (typeof PANEL !== 'undefined' && PANEL.lang === 'fa')
			? (wsToggle.connecting ? 'قطع / لغو اتصال'
				: wsToggle.connected ? 'متصل' : 'قطع شد')
			: (wsToggle.connecting ? 'Connecting'
				: wsToggle.connected ? 'Disconnect' : 'Connect');
		b.classList.toggle('nrc-ws-disconnect', !!wsToggle.connected && !wsToggle.connecting);
		b.setAttribute('aria-pressed', wsToggle.connected ? 'true' : 'false');
	}
	function applyStatus(st) {
		if (!st) return;
		if (st.version) {
			$$('[data-nrc-version]').forEach(function(el) { el.textContent = st.version; });
			if (st.version !== NRC_JS_VERSION) {
				logPanel('WARN', 'panel-cache', 'نسخه پنل قدیمی از کش مرورگر است: js=' + NRC_JS_VERSION + ' backend=' + st.version + ' (آپدیت اعمال شده، کش کهنه است)');
				try {
					if (!sessionStorage.getItem('nrc-reload-' + st.version)) {
						sessionStorage.setItem('nrc-reload-' + st.version, '1');
						location.replace(location.pathname + '?nrcv=' + st.version + location.hash);
					}
				} catch (e) {}
			}
		}
		if (st.dashboard_engine && typeof dashEngine !== 'undefined' && st.dashboard_engine !== dashEngine) { dashEngine = st.dashboard_engine; paintDashEngine(); }
		connected = !!st.enabled && !st.crashed && st.connect_state !== 'connecting' &&
			(!st.engines || !st.engine || !!st.engines[st.engine]);
		if (typeof st.uptime_s === 'number') { uptime0 = st.uptime_s; t0 = Date.now(); }
		var label = $('#conn-label'), state = $('#conn-state'), ring = $('#btn-connect');
		var connecting = st.connect_state === 'connecting'; connectingNow = connecting;
		engineOn = !!st.enabled || connecting || !!(st.engines && Object.keys(st.engines).some(function(k){return !!st.engines[k];}));
		wsToggle.connecting = connecting &&
			(st.dashboard_engine === 'windscribe' || st.engine === 'windscribe');
		wsToggle.connected = !!st.enabled && st.engine === 'windscribe' &&
			!connecting && (!st.engines || !!st.engines.windscribe);
		if (!wsToggle.connecting) wsToggle.busy = false;
		paintWsToggle();
		if (label) label.textContent = connecting ? 'در حال اتصال' : (connected ? T.connected : T.disconnected);
		if (state) { state.classList.toggle('off', !connected); state.classList.toggle('ok', connected); }
		if (ring) {
			ring.classList.toggle('on', connected); ring.classList.toggle('off', !connected);
			ring.setAttribute('aria-label', connected ? T.disconnect : T.connect);
		}
		if ($('#btn-connect-lbl')) $('#btn-connect-lbl').textContent = connected ? T.disconnect : (connecting ? ('قطع / لغو اتصال ' + (st.connect_pct || 0) + '%') : T.connect);
		if ($('#conn-hint')) $('#conn-hint').textContent = (st.enabled && st.crashed)
			? ('موتور کرش کرده: ' + (st.error || 'جزئیات در صفحه لاگ'))
			 : (connecting ? ((st.connect_msg || 'در حال اتصال…') + ' ' + (st.connect_pct || 0) + '%') : (connected ? T.hintOn : T.hintOff)) + (st.board_time ? ' · ساعت برد ' + st.board_time : '');
		if ($('#chip-conn')) $('#chip-conn').textContent = connecting ? 'Connecting' : (connected ? T.chipOn : T.chipOff);
		if ($('#conn-dot')) $('#conn-dot').className = 'dot ' + (connected ? 'ok' : 'off');
		if (st._backend_error) {
			if ($('#conn-hint')) $('#conn-hint').textContent = st._backend_error;
			if (!statusBackendErrShown) {
				statusBackendErrShown = true;
				Toast.show(root, st._backend_error, true);
			}
		} else {
			statusBackendErrShown = false;
		}
		/* exit_ip is the real tunnel exit IP (may be empty); wan_ip is only
		   the router WAN address and must be labelled as such. */
		var exitIp = (typeof st.exit_ip === 'string') ? st.exit_ip.trim() : '';
		var hasExitIp = !!exitIp && exitIp !== '—' && exitIp !== '-';
		var ip = hasExitIp ? exitIp : (st.wan_ip || '—');
		['#exit-ip', '#exit-ip2'].forEach(function(sel) {
			var el = $(sel); if (el) el.textContent = ip;
		});
		['#exit-ip-label', '#exit-ip2-label'].forEach(function(sel) {
			var el = $(sel); if (el) el.textContent = hasExitIp ? T.exitIp : T.wanIp;
		});
		/* Exit country + flag from the REAL tunnel exit (backend exit_loc,
		   probed through the tunnel via Cloudflare trace at connect).
		   Never from the menu selection; unknown stays honest, no fake flag. */
		(function() {
			var code = (typeof st.exit_loc === 'string') ? st.exit_loc.trim().toUpperCase() : '';
			var valid = connected && hasExitIp && /^[A-Z]{2}$/.test(code) && code !== 'WG' && code !== 'XX';
			var lang = (PANEL.lang === 'fa') ? 'fa' : 'en';
			var chip = $('#exit-country-chip'), flag = $('#exit-flag'),
			    nameEl = $('#exit-country'), extraEl = $('#exit-extra');
			if (chip) chip.classList.toggle('on', !!valid);
			/* sample 4 box: flag+country / city+provider / exit IP */
			var ip2 = $('#exit-ip2'), ip2Lbl = $('#exit-ip2-label');
			if (ip2Lbl) ip2Lbl.textContent = (lang === 'en') ? 'Exit IP' : 'IP خروجی';
			if (ip2) ip2.textContent = (connected && hasExitIp) ? exitIp : '—';
			if (valid) {
				var nm = code;
				try { nm = new Intl.DisplayNames([lang, 'en'], { type: 'region' }).of(code) || code; } catch (e) {}
				if (flag) { flag.innerHTML = flagImg(code, 64, 48); }
				var extra = [st.exit_city, String(st.exit_org || '').replace(/^AS[0-9]+\s+/, '')]
					.map(function(x) { return String(x || '').trim(); })
					.filter(function(x) { return x && x !== '—'; });
				if (nameEl) nameEl.textContent = nm + ' (' + code + ')';
				if (extraEl) extraEl.textContent = extra.join(' · ');
			} else {
				if (flag) flag.textContent = '🌐';
				if (nameEl) nameEl.textContent = connected
					? ((lang === 'en') ? 'Unknown' : 'نامشخص')
					: ((lang === 'en') ? 'Disconnected' : 'قطع است');
				if (extraEl) extraEl.textContent = '';
			}
		})();
		var active = (PANEL.profiles || []).filter(function(p) { return p.id === (st.profile || PANEL.active); })[0];
		if ($('#route-badge')) $('#route-badge').textContent =
			active ? (active.name || active.id) : (st.engine || '—');
		if ($('#route-proto')) $('#route-proto').textContent =
			'پروتکل ' + (st.engine || '—') +
			(active && active.aether === '1' ? ' · تیک Aether فعال' : '');
		if (st.selection) {
			var selTxt = [st.selection.name, st.selection.protocol,
				st.selection.country || st.selection.server].filter(Boolean).join(' + ');
			if ($('#route-badge')) $('#route-badge').textContent = st.selection.name || dashEngine;
			if ($('#route-proto')) $('#route-proto').textContent = selTxt +
				(st.selection.chain ? ' · زنجیره ' + (st.selection.carrier || '') : '');
			var extra2 = $('#exit-extra');
			if (extra2) extra2.textContent = (connected ? 'متصل: ' : 'انتخاب‌شده: ') + selTxt +
				(extra2.textContent ? ' · ' + extra2.textContent : '');
			var name2 = $('#exit-country');
			if (name2 && !connected && st.selection.country) name2.textContent = st.selection.country;
			var flag2 = $('#exit-flag');
			if (flag2 && !connected && st.selection.country_code) flag2.innerHTML = flagImg(st.selection.country_code, 64, 48);
		}
		/* Download/upload cards: real br-lan byte counters from backend
		   (dl = to LAN clients, ul = from LAN clients), one decimal so
		   the number visibly moves; bar = real recent rate between
		   polls (0 when idle), never a fixed decoration. */
		(function() {
			function fmt(b) {
				if (b == null || !(b >= 0)) return '— <span>MB</span>';
				var mb = b / 1048576;
				if (mb >= 1024) return (mb / 1024).toFixed(2) + ' <span>GB</span>';
				return mb.toFixed(1) + ' <span>MB</span>';
			}
			var dl = (typeof st.dl_bytes === 'number') ? st.dl_bytes
				: (st.rx_mb != null ? st.rx_mb * 1048576 : null);
			var ul = (typeof st.ul_bytes === 'number') ? st.ul_bytes
				: (st.tx_mb != null ? st.tx_mb * 1048576 : null);
			if ($('#st-dl')) $('#st-dl').innerHTML = fmt(dl);
			if ($('#st-ul')) $('#st-ul').innerHTML = fmt(ul);
			var now = Date.now(), prev = applyStatus._prevBytes;
			function bar(sel, cur, oldB) {
				var el = $(sel); if (!el) return;
				if (!prev || cur == null || oldB == null || cur < oldB) { el.style.width = '0%'; return; }
				var rate = (cur - oldB) / Math.max(1, (now - prev.t) / 1000); /* B/s */
				var pct = Math.min(100, Math.round(rate / 1048576 * 20)); /* 5 MB/s = full */
				el.style.width = pct + '%';
			}
			bar('#st-dl-bar', dl, prev && prev.dl);
			bar('#st-ul-bar', ul, prev && prev.ul);
			applyStatus._prevBytes = { dl: dl, ul: ul, t: now };
		})();
		var ping = active ? parseInt(active.ping, 10) : 0;
		if (!pingOn && $('#st-ping')) $('#st-ping').innerHTML = '— <span>ms</span>';
		if ($('#st-temp')) $('#st-temp').innerHTML =
			(st.temp_c != null ? st.temp_c : '—') + ' <span>°C</span>';
		if ($('#st-temp-bar')) $('#st-temp-bar').style.width =
			(st.temp_c != null ? Math.max(0, Math.min(100, st.temp_c)) : 0) + '%';
		if ($('#side-temp')) $('#side-temp').textContent =
			(st.temp_c != null ? st.temp_c : '—') + '°C';
		if ($('#side-ssid')) $('#side-ssid').textContent = wf.ssid || 'NarcicGateway';
		if ($('#side-wifi')) $('#side-wifi').textContent =
			'وای‌فای دانگل ' + (wf.enabled ? 'روشن' : 'خاموش');
		/* Engines */
		$$('.eng[data-engine]').forEach(function(tile) {
			var id = tile.getAttribute('data-engine');
			if (id === 'dnstunnel') {
				tile.disabled = true;
				tile.classList.remove('on');
				tile.setAttribute('aria-disabled', 'true');
				var dsmall = tile.querySelector('small');
				if (dsmall) dsmall.textContent = T.dnsUnsupported;
				tile.setAttribute('aria-label', 'DNS Tunnel — ' + T.dnsUnsupported);
				return;
			}
			/* Firefox tile id is the core name (narcissus) while status
			   reports the engine as firefox; map it so an active Firefox
			   carrier in a Windscribe chain does not show as off. */
			var statusId = (id === 'narcissus') ? 'firefox' : id;
			var on = !!(st.engines && (st.engines[statusId] || st.engines[id]));
			tile.classList.toggle('on', on);
			var small = tile.querySelector('small');
			if (small) small.textContent = on ? T.active : T.off;
			tile.setAttribute('aria-label',
				(tile.querySelector('b') || {}).textContent + ' — ' + (on ? T.active : T.off));
		});
	}
	applyStatus(PANEL.status);
	setInterval(function() {
		var el = $('#timer');
		if (el) el.textContent = fmtClock(connected ? uptime0 + (Date.now() - t0) / 1000 : 0);
	}, 1000);
	function refreshMuseChip() {
		if (DEMO) return;
		ctl(['bridge-activity']).then(function(o) {
			var on = String(o).trim().split('|')[0] === '1';
			['#chip-muse', '#muse-conn-badge'].forEach(function(sel) {
				var el = $(sel); if (el && el.hidden === on) el.hidden = !on;
			});
		}).catch(function() {
			['#chip-muse', '#muse-conn-badge'].forEach(function(sel) {
				var el = $(sel); if (el && !el.hidden) el.hidden = true;
			});
		});
	}
	function refreshStatus() {
		refreshMuseChip();
		return NarcicAPI.getStatus().then(applyStatus).catch(function(e) {
			/* One failed poll must not wipe a real Connected state
			   back to Disconnected; keep last state, next poll fixes. */
			logPanel('WARN', 'panel-status', T.backendCtlFail +
				((e && e.message) ? ': ' + e.message : ''));
		});
	}
	if (typeof poll !== 'undefined' && poll.add) {
		poll.add(refreshStatus, 3);
	} else {
		setInterval(refreshStatus, 3000);
	}
	var dashEngine = (PANEL.settings && PANEL.settings.dashboard_engine) || 'aether';
	var DASH_NAMES={aether:'Aether',icecave:'IceCave + MASQUE + Auto',xray:'Xray',windscribe:'Windscribe',nordvpn:'NordVPN',firefox:'Firefox',lantern:'Lantern',urnetwork:'URnetwork',psiphon:'Psiphon',tor:'Tor',auto:'Auto',amneziawg:'AmneziaWG',anytls:'AnyTLS','xhttp-reality':'XHTTP+REALITY',geph:'Geph',proton:'Proton',outline:'Outline',openconnect:'OpenConnect',ikev2:'IKEv2',openvpn:'OpenVPN'};
	function paintDashEngine(){ $$('.eng-sel').forEach(function(b){ var on=b.getAttribute('data-dash-engine')===dashEngine; b.classList.toggle('on',on); b.setAttribute('aria-pressed',on?'true':'false'); }); if($('#route-badge')) $('#route-badge').textContent = DASH_NAMES[dashEngine]||dashEngine; }
	window.__setDashEngine=function(id){ if(id){dashEngine=id;paintDashEngine();} };
	$$('.eng-sel').forEach(function(b){ b.addEventListener('click',function(){ dashEngine=b.getAttribute('data-dash-engine'); paintDashEngine(); NarcicAPI.call('setDashboardEngine',{engine:dashEngine}).then(function(){ Toast.show(root,(DASH_NAMES[dashEngine]||dashEngine)+' انتخاب شد'); }).catch(function(e){ Toast.show(root,e.message||T.failed,true); }); }); });
	paintDashEngine();
	var ringBtn = $('#btn-connect');
	/* v1.0.51 shield is a real toggle: connect when off, disconnect
	   when on OR while connecting (cancel). Never leave the button
	   disabled after connect (old run()+reload left it dead), and
	   refresh status in place instead of reloading the page. */
	if (ringBtn) ringBtn.addEventListener('click', function() {
		/* While connecting, a shield tap only refreshes: it must not
		   cancel the chain Reza just started (2026-12-28: tap at
		   Connecting killed the just-connected Firefox->Windscribe). */
		if (connectingNow && !connected) {
			logPanel('INFO', 'panel-connect', 'Dashboard disconnect/cancel while connecting');
			NarcicAPI.disconnect().then(function() {
				Toast.show(root, 'اتصال لغو شد؛ اینترنت مستقیم برگشت');
				return NarcicAPI.getStatus().then(applyStatus);
			}).catch(function(e) { Toast.show(root, (e && e.message) || T.failed, true); });
			return;
		}
		var wantOff = connected || engineOn;
		logPanel('INFO', 'panel-connect', wantOff ? 'دکمه قطع اتصال زده شد' : 'دکمه اتصال زده شد');
		ringBtn.disabled = false;
		var act = wantOff ? NarcicAPI.disconnect() : NarcicAPI.getStatus().then(function(st){ if(st&&st.dashboard_engine){dashEngine=st.dashboard_engine;paintDashEngine();} return NarcicAPI.connect(dashEngine); });
		Promise.resolve(act).then(function() {
			Toast.show(root, wantOff ? 'اتصال قطع شد' : 'وصل شد');
		}).catch(function(e) {
			if (!wantOff) Toast.show(root, (e && e.message) || T.failed, true);
		}).then(function() {
			ringBtn.disabled = false;
			return NarcicAPI.getStatus().then(applyStatus).catch(function() {});
		});
	});


	/* Change capsule -> Engines page; check capsule -> check-host.net */
	var _chg=$('#btn-change-engine'); if(_chg)_chg.onclick=function(){var n=document.querySelector('[data-nav="engines"]'); if(n)n.click();};
	var _chk=$('#btn-check-host'); if(_chk)_chk.onclick=function(){window.open('https://check-host.net/','_blank');};
	var _ps=document.createElement('style');_ps.textContent="@keyframes nrcFadeUp{from{opacity:0;transform:translateY(10px) scale(.995)}to{opacity:1;transform:none}}\
@keyframes nrcPop{0%{opacity:0;transform:scale(.92)}60%{transform:scale(1.04)}100%{opacity:1;transform:scale(1)}}\
@keyframes nrcPulse{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,.35)}50%{box-shadow:0 0 0 12px rgba(34,197,94,0)}}\
.app .card,.nord-app,.wsapp,.ltapp{animation:nrcFadeUp .38s cubic-bezier(.22,.9,.28,1) both}\
.app button,.nord-app button,.wsapp button,.ltapp button{transition:transform .16s cubic-bezier(.22,.9,.28,1),box-shadow .2s ease,background-color .2s ease,color .2s ease,opacity .2s ease}\
.app button:hover,.nord-app button:hover,.wsapp button:hover,.ltapp button:hover{transform:translateY(-1px);box-shadow:0 6px 18px rgba(15,23,42,.16)}\
.app button:active,.nord-app button:active,.wsapp button:active,.ltapp button:active{transform:translateY(1px) scale(.98);background:#22c55e!important;color:#fff!important}\
.app .card,.eng-row,.nord-row,.nord-srow{transition:transform .22s cubic-bezier(.22,.9,.28,1),box-shadow .22s ease,background-color .2s ease}\
.eng-row:hover,.nord-row:hover,.nord-srow:hover{transform:translateY(-1px);box-shadow:0 8px 22px rgba(15,23,42,.13)}\
.app select,.app input,.nord-app select,.nord-app input{transition:border-color .2s ease,box-shadow .2s ease,background-color .2s ease}\
.app select:focus,.app input:focus,.nord-app select:focus,.nord-app input:focus{box-shadow:0 0 0 4px rgba(59,130,246,.18);outline:none}\
.nord-switch i,.nord-switch i:before{transition:transform .24s cubic-bezier(.22,.9,.28,1),background-color .2s ease}\
.nord-drawer{animation:nrcFadeUp .3s cubic-bezier(.22,.9,.28,1) both}\
img[src*=\"/narcic/flags/\"]{animation:nrcPop .32s cubic-bezier(.22,.9,.28,1) both}\
.shield.connecting,.nord-shield.connecting{animation:nrcPulse 1.4s ease-in-out infinite}\
@media (prefers-reduced-motion:reduce){.app .card,.nord-app,.wsapp,.ltapp,.nord-drawer,img[src*=\"/narcic/flags/\"]{animation:none}.app button,.eng-row,.nord-row,.nord-srow{transition:none}}\
";document.head.appendChild(_ps);

	/* ---------- Flat world map Dashboard background (Reza 2027-01-01) ----------
	   Like NordVPN on Windows / NarcicGateway: the whole Dashboard
	   background is a flat (not 3D globe) world map. When connected,
	   it smoothly zooms to the REAL exit country (exit_loc via the
	   exit chip/flag the status poll already paints), the other
	   countries fade/move out of frame, only that country stays in
	   place and its flag fills the whole country shape. Disconnected
	   zooms back out to the whole world. Map data + flags are local
	   files on the router, no CDN. */
	(function() {
		var dash = root.querySelector('.page[data-page="dashboard"] .card.hero');
		if (!dash) return;
		if (window.__nrcMap && window.__nrcMap.bg) {
			var oldBg = window.__nrcMap.bg;
			if (!dash.contains(oldBg)) dash.insertBefore(oldBg, dash.firstChild);
			if (window.__nrcMap.poll) window.__nrcMap.poll(true);
			return;
		}
		var ms = document.createElement('style');
		ms.textContent =
			'.nrc2 .page[data-page="dashboard"] .card.hero{position:relative;overflow:hidden}' +
			'.nrc2 .nrc-worldmap{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none;border-radius:18px;background:linear-gradient(180deg,#dbeafe 0%,#eff6ff 55%,#e0f2fe 100%)}' +
			'.nrc2[data-theme="dark"] .nrc-worldmap{background:linear-gradient(180deg,#0b1220 0%,#111827 55%,#0f172a 100%)}' +
			'.nrc2 .nrc-map-sticky{position:absolute;inset:0;height:100%;width:100%}' +
			'.nrc2 .nrc-map-sticky svg{width:100%;height:100%;display:block}' +
			'.nrc2 .nrc-map-country{fill:#c7d2e0;stroke:rgba(255,255,255,.9);stroke-width:1;vector-effect:non-scaling-stroke;transition:opacity 2.6s ease}' +
			'.nrc2[data-theme="dark"] .nrc-map-country{fill:#334155;stroke:rgba(15,23,42,.9)}' +
			'.nrc2 .nrc-worldmap.zoomed .nrc-map-country{opacity:0}' +
			'.nrc2 .nrc-worldmap.zoomed .nrc-map-country.target{opacity:1;stroke:none;stroke-width:0;filter:drop-shadow(0 10px 22px rgba(15,23,42,.35))}' +
			'.nrc2 .page[data-page="dashboard"] .card.hero>*{position:relative;z-index:1}' +
			'.nrc2 .page[data-page="dashboard"] .card.hero>.nrc-worldmap{position:absolute;z-index:0}' +
			'.nrc2 .page[data-page="dashboard"] .card.hero{background:rgba(255,255,255,.55)!important}' +
			'.nrc2[data-theme="dark"] .page[data-page="dashboard"] .card.hero{background:rgba(22,24,29,.55)!important}' +
			'.nrc2 .nrc-map-badge{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(.8);opacity:0;transition:opacity .6s ease,transform .6s cubic-bezier(.22,.9,.28,1);text-align:center}' +
			'.nrc2 .nrc-worldmap.zoomed .nrc-map-badge{opacity:1;transform:translate(-50%,-50%) scale(1)}' +
			'.nrc2 .nrc-map-badge img{width:76px;height:57px;object-fit:cover;border-radius:14px;border:2px solid rgba(255,255,255,.95);box-shadow:0 14px 34px rgba(15,23,42,.35)}' +
			'.nrc2 .nrc-map-badge .nrc-map-label{margin-top:8px;display:inline-block;background:rgba(15,23,42,.78);color:#fff;font-weight:700;font-size:14px;padding:5px 14px;border-radius:999px}' +
			'.nrc2 .nrc-map-badge{display:none!important}' +'.nrc2 .page[data-page="dashboard"] .exit-box{max-width:430px!important;width:auto!important;box-sizing:border-box;padding:12px 16px!important;border-radius:14px;line-height:1.55;background:rgba(15,23,42,.85)!important;position:relative;z-index:2}' +'.nrc2[data-theme="light"] .page[data-page="dashboard"] .exit-box{background:rgba(255,255,255,.9)!important}' +'.nrc2 .page[data-page="dashboard"] .exit-box-l1{gap:9px!important;font-size:17px;flex-wrap:wrap}' +'.nrc2 .page[data-page="dashboard"] .exit-box .exit-flag img{display:block!important;width:40px!important;height:30px!important;max-width:40px!important;object-fit:cover!important;border-radius:6px!important}' +'.nrc2 .page[data-page="dashboard"] .exit-box-l2,.nrc2 .page[data-page="dashboard"] .exit-box-l3{font-size:13.5px;white-space:normal;overflow-wrap:anywhere;word-break:break-word}' +'.nrc2 .page[data-page="dashboard"] .card.hero{--nrc-hero-text:#0f172a;--nrc-hero-shadow:rgba(255,255,255,.9)}' +
			'.nrc2[data-theme="dark"] .page[data-page="dashboard"] .card.hero{--nrc-hero-text:#ffffff;--nrc-hero-shadow:rgba(0,0,0,.9)}' +
			'.nrc2 .page[data-page="dashboard"] .card.hero .conn-state small,.nrc2 .page[data-page="dashboard"] .card.hero #conn-label,.nrc2 .page[data-page="dashboard"] .card.hero .route-line,.nrc2 .page[data-page="dashboard"] .card.hero .route-line b,.nrc2 .page[data-page="dashboard"] .card.hero .route-line span,.nrc2 .page[data-page="dashboard"] .card.hero .hero-hint,.nrc2 .page[data-page="dashboard"] .card.hero #btn-connect-lbl{color:var(--nrc-hero-text)!important;text-shadow:0 1px 3px var(--nrc-hero-shadow),0 0 9px var(--nrc-hero-shadow)}' +
			'.nrc2 .page[data-page="dashboard"] .exit-box{color:#ffffff!important}' +
			'.nrc2[data-theme="light"] .page[data-page="dashboard"] .exit-box{color:#000000!important}' +
			'.nrc2 .page[data-page="dashboard"] .card.hero .meta-chips .chip{background:rgba(15,23,42,.88)!important;color:#ffffff!important}' +
			'.nrc2[data-theme="light"] .page[data-page="dashboard"] .card.hero .meta-chips .chip{background:rgba(255,255,255,.92)!important;color:#000000!important}' +
			'@media (prefers-reduced-motion:reduce){.nrc2 .nrc-map-country,.nrc2 .nrc-map-badge{transition:none}}';
		document.head.appendChild(ms);
		var bg = document.createElement('div');
		bg.className = 'nrc-worldmap';
		bg.innerHTML = '<div class="nrc-map-sticky">' +
			'<svg preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
			'<defs><pattern id="nrc-flag-fill" patternUnits="userSpaceOnUse">' +
			'<image id="nrc-flag-img" preserveAspectRatio="xMidYMid slice"></image>' +
			'</pattern></defs><g class="nrc-map-g"></g></svg>' +
			'<div class="nrc-map-badge"><img alt=""><br><span class="nrc-map-label"></span></div></div>';
		dash.insertBefore(bg, dash.firstChild);
		var svg = bg.querySelector('svg'), g = bg.querySelector('.nrc-map-g');
		var badgeImg = bg.querySelector('.nrc-map-badge img');
		var badgeLabel = bg.querySelector('.nrc-map-label');
		var paths = {}, curCode = null, built = false, raf = null;
		var vb = { x: 0, y: 32, w: 1000, h: 398 };
		function aspect() {
			var r = bg.querySelector('.nrc-map-sticky').getBoundingClientRect();
			return (r.width > 0 && r.height > 0) ? r.width / r.height : 1.6;
		}
		function fit(b, pad) {
			var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
			var w = Math.max(b.w * pad, 34), h = Math.max(b.h * pad, 26);
			var a = aspect();
			if (w / h < a) w = h * a; else h = w / a;
			return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
		}
		function setVb(v) {
			vb = v;
			svg.setAttribute('viewBox', v.x.toFixed(2) + ' ' + v.y.toFixed(2) + ' ' + v.w.toFixed(2) + ' ' + v.h.toFixed(2));
		}
		function animateTo(target) {
			if (raf) cancelAnimationFrame(raf);
			var from = { x: vb.x, y: vb.y, w: vb.w, h: vb.h }, t0 = null, dur = 3400;
			if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setVb(target); return; }
			function step(ts) {
				if (!t0) t0 = ts;
				var p = Math.min(1, (ts - t0) / dur);
				var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
				setVb({
					x: from.x + (target.x - from.x) * e,
					y: from.y + (target.y - from.y) * e,
					w: from.w + (target.w - from.w) * e,
					h: from.h + (target.h - from.h) * e
				});
				if (p < 1) raf = requestAnimationFrame(step);
			}
			raf = requestAnimationFrame(step);
		}
		function adaptHeroText(code) {
			if (!code) { dash.style.removeProperty('--nrc-hero-text'); dash.style.removeProperty('--nrc-hero-shadow'); return; }
			var im = new Image();
			im.onload = function() {
				try {
					var cv = document.createElement('canvas'); cv.width = 32; cv.height = 24;
					var cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, 32, 24);
					var d = cx.getImageData(0, 0, 32, 24).data, sum = 0, n = 0;
					for (var i = 0; i < d.length; i += 4) { sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
					var lum = n ? (sum / n) / 255 : 0;
					if (lum < 0.6) { dash.style.setProperty('--nrc-hero-text', '#ffffff'); dash.style.setProperty('--nrc-hero-shadow', 'rgba(0,0,0,.92)'); }
					else { dash.style.setProperty('--nrc-hero-text', '#000000'); dash.style.setProperty('--nrc-hero-shadow', 'rgba(255,255,255,.92)'); }
				} catch (e) {}
			};
			im.src = '/luci-static/resources/narcic/flags-hq/' + code.toLowerCase() + '.png';
		}
		function zoomOut() {
			adaptHeroText(null);
			bg.classList.remove('zoomed');
			Object.keys(paths).forEach(function(k) {
				paths[k].classList.remove('target');
				paths[k].removeAttribute('style');
			});
			animateTo(fit({ x: 0, y: 32, w: 1000, h: 398 }, 1.0));
		}
		function zoomTo(code) {
			var p = paths[code];
			if (!p) { zoomOut(); return; }
			var b = p.getBBox();
			var pat = svg.querySelector('#nrc-flag-fill');
			var img = svg.querySelector('#nrc-flag-img');
			var href = '/luci-static/resources/narcic/flags-hq/' + code.toLowerCase() + '.png';
			pat.setAttribute('x', b.x); pat.setAttribute('y', b.y);
			pat.setAttribute('width', b.width); pat.setAttribute('height', b.height);
			img.setAttribute('x', 0); img.setAttribute('y', 0);
			img.setAttribute('width', b.width); img.setAttribute('height', b.height);
			img.setAttribute('href', href);
			img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
			Object.keys(paths).forEach(function(k) {
				var isT = k === code;
				paths[k].classList.toggle('target', isT);
				if (isT) paths[k].style.fill = 'url(#nrc-flag-fill)';
				else paths[k].removeAttribute('style');
			});
			badgeImg.src = href;
			adaptHeroText(code);
			bg.classList.add('zoomed');
			animateTo(fit({ x: b.x, y: b.y, w: b.width, h: b.height }, 1.55));
		}
		var pollBusy = false;
		function poll(force) {
			if (pollBusy) return; pollBusy = true;
			try { pollInner(force); } finally { pollBusy = false; }
		}
		function pollInner(force) {
			var heroNow = root.querySelector('.page[data-page="dashboard"] .card.hero');
			if (heroNow && !heroNow.contains(bg)) heroNow.insertBefore(bg, heroNow.firstChild);
			if (!built) return;
			var chip = root.querySelector('#exit-country-chip');
			var flagEl = root.querySelector('#exit-flag img');
			var code = null;
			if (chip && chip.classList.contains('on') && flagEl) {
				var m = /\/flags\/([a-z]{2})\.png/.exec(flagEl.getAttribute('src') || '');
				if (m) code = m[1].toUpperCase();
			}
			var nameEl = root.querySelector('#exit-country');
			var extraEl = root.querySelector('#exit-extra');
			if (code && nameEl) {
				var lbl = nameEl.textContent.trim();
				var ex = extraEl ? extraEl.textContent.trim().split('·')[0].trim() : '';
				var newLbl = ex && lbl.indexOf(ex) < 0 ? lbl + ' · ' + ex : lbl;
				if (badgeLabel.textContent !== newLbl) badgeLabel.textContent = newLbl;
			}
			if (code === curCode) return;
			curCode = code;
			if (code) zoomTo(code); else zoomOut();
		}
		var sc = document.createElement('script');
		sc.src = '/luci-static/resources/narcic/world-map.js?v=20270101';
		sc.onload = function() {
			var data = window.NRC_WORLD || {};
			var html = '';
			Object.keys(data).forEach(function(cc) {
				html += '<path class="nrc-map-country" data-cc="' + cc + '" d="' + data[cc] + '"></path>';
			});
			g.innerHTML = html;
			g.querySelectorAll('path').forEach(function(p) { paths[p.getAttribute('data-cc')] = p; });
			built = true;
			var heroMap = dash.querySelector('.hero-map');
			if (heroMap) heroMap.style.display = 'none';
			setVb(fit({ x: 0, y: 32, w: 1000, h: 398 }, 1.0));
			curCode = '__init__';
			poll();
		};
		sc.onerror = function() { bg.remove(); };
		document.head.appendChild(sc);
		window.__nrcMap = { bg: bg, poll: poll };
		setInterval(poll, 1000);
		if (window.MutationObserver) {
			new MutationObserver(function() { if (!bg.isConnected) poll(true); })
				.observe(root, { childList: true, subtree: true });
		}
	})();

	/* ---------- Live ping (real tunnel delay, NarcicGateway method) ----------
	   Press = start continuous measurement, press again = stop.
	   Backend ping-live times an HTTPS generate_204 request through the
	   active SOCKS tunnel (127.0.0.1:1819), exactly like NarcicGateway
	   PingService.realDelayOfActiveConnection (gstatic, then Cloudflare,
	   then Google; TTFB ms). No fake/random numbers: disconnected or a
	   failed probe shows an honest error. One request at a time, next
	   sample 1.2s after the previous finishes; stops when page hidden. */
	var pingBtn = $('#btn-ping-live'), pingOn = false, pingBusy = false,
	    pingTimer = null, pingSeq = 0;
	var pingHist = [];
	function pingChartDraw() {
		var line = $('#ping-chart-line'), area = $('#ping-chart-area'),
		    dot = $('#ping-chart-dot'), mm = $('#ping-chart-minmax');
		if (!line || !area) return;
		var pts = pingHist.filter(function(v) { return v > 0; });
		if (!pts.length) {
			line.setAttribute('d', ''); area.setAttribute('d', '');
			if (dot) { dot.setAttribute('cx', -20); dot.setAttribute('cy', -20); }
			if (mm) mm.textContent = '';
			return;
		}
		var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts);
		var lo = 0, hi = Math.max(600, Math.ceil(mx * 1.15 / 200) * 200);
		var W = 600, H = 120, pad = 8, n = pingHist.length;
		var xy = pingHist.map(function(v, i) {
			if (!(v > 0)) return null;
			var x = n === 1 ? W - pad : pad + (W - 2 * pad) * i / (n - 1);
			var y = H - 14 - (H - 34) * (v - lo) / (hi - lo);
			return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
		});
		var segs = [], cur = [];
		xy.forEach(function(p) { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } });
		if (cur.length) segs.push(cur);
		var dLine = '', dArea = '';
		segs.forEach(function(seg) {
			var d = seg.map(function(p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
			dLine += d + ' ';
			if (seg.length > 1)
				dArea += d + ' L' + seg[seg.length - 1][0] + ' ' + H + ' L' + seg[0][0] + ' ' + H + ' Z ';
		});
		line.setAttribute('d', dLine.trim());
		area.setAttribute('d', dArea.trim());
		var last = null;
		for (var i = xy.length - 1; i >= 0; i--) if (xy[i]) { last = xy[i]; break; }
		if (dot && last) { dot.setAttribute('cx', last[0]); dot.setAttribute('cy', last[1]); }
		if (mm) mm.textContent = 'min ' + mn + ' - max ' + mx;
	}
	function pingUI(state, lbl, val) {
		if (!pingBtn) return;
		pingBtn.classList.toggle('on', state === 'on');
		pingBtn.classList.toggle('err', state === 'err');
		pingBtn.setAttribute('aria-pressed', pingOn ? 'true' : 'false');
		if ($('#ping-live-lbl')) $('#ping-live-lbl').textContent = lbl;
		if ($('#ping-live-val')) $('#ping-live-val').textContent = val;
		/* Lower dashboard ping card mirrors the SAME real measurement:
		   identical number while live ping runs, honest dash when off/
		   tunnel down/error. Never a separate or fake value. */
		var card = $('#ping-card'), stPing = $('#st-ping');
		var ms = parseInt(val, 10);
		if (stPing) stPing.innerHTML = (state === 'on' && ms > 0)
			? ms + ' <span>ms</span>' : '— <span>ms</span>';
		var cdot = $('#ping-card-dot');
		if (cdot) cdot.classList.toggle('on', state === 'on' && ms > 0);
		if (card) {
			card.classList.toggle('on', state === 'on');
			card.classList.toggle('err', state === 'err');
			card.setAttribute('aria-pressed', pingOn ? 'true' : 'false');
		}
	}
	function pingStop(why) {
		if (!pingOn) return;
		pingOn = false; pingSeq++;
		if (pingTimer) { clearTimeout(pingTimer); pingTimer = null; }
		pingHist = []; pingChartDraw();
		pingUI('off', 'پینگ زنده', '— ms');
		logPanel('INFO', 'panel-ping', 'پینگ زنده متوقف شد' + (why ? ' (' + why + ')' : ''));
	}
	function pingOnce() {
		if (!pingOn || pingBusy) return;
		pingBusy = true;
		var seq = pingSeq;
		ctl(['ping-live']).then(function(out) {
			if (!pingOn || seq !== pingSeq) return;
			var r = {};
			try { r = JSON.parse(out || '{}'); } catch (e) {}
			if (r.ok && r.ms > 0) {
				pingHist.push(r.ms); if (pingHist.length > 40) pingHist.shift();
				pingChartDraw();
				pingUI('on', 'پینگ زنده', r.ms + ' ms');
			} else if (r.error === 'no_tunnel') {
				pingHist.push(0); if (pingHist.length > 40) pingHist.shift();
				pingChartDraw();
				pingUI('err', 'تونل قطع است', '— ms');
			} else if (r.error === 'busy')
				pingUI('on', 'پینگ زنده', '… ms');
			else {
				pingHist.push(0); if (pingHist.length > 40) pingHist.shift();
				pingChartDraw();
				pingUI('err', 'خطای پینگ', '— ms');
			}
		}).catch(function() {
			if (pingOn && seq === pingSeq) pingUI('err', 'خطای پینگ', '— ms');
		}).then(function() {
			pingBusy = false;
			if (pingOn && seq === pingSeq)
				pingTimer = setTimeout(pingOnce, 2500);
		});
	}
	function pingToggle() {
		if (pingOn) { pingStop('دکمه'); return; }
		if (DEMO) { pingUI('err', 'بدون بک‌اند', '— ms'); return; }
		pingOn = true; pingSeq++;
		pingUI('on', 'پینگ زنده', '… ms');
		logPanel('INFO', 'panel-ping', 'پینگ زنده شروع شد (واقعی، از داخل تونل)');
		pingOnce();
	}
	if (pingBtn) pingBtn.addEventListener('click', pingToggle);
	var pingCard = $('#ping-card');
	if (pingCard) {
		pingCard.addEventListener('click', pingToggle);
		pingCard.addEventListener('keydown', function(ev) {
			if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pingToggle(); }
		});
	}
	document.addEventListener('visibilitychange', function() {
		if (document.hidden) pingStop('صفحه پنهان شد');
	});
	window.addEventListener('pagehide', function() { pingStop('خروج از صفحه'); });

	/* ---------- Search ---------- */
	function bindSearch(inputSel, listSel) {
		var inp = $(inputSel);
		if (!inp) return;
		inp.addEventListener('input', function() {
			clearTimeout(window.__nrcSearchLog);
			window.__nrcSearchLog = setTimeout(function() {
				logPanel('DEBUG', 'panel-search', 'جستجوی کانفیگ انجام شد');
			}, 1000);
			var q = inp.value.trim().toLowerCase();
			$$(listSel + ' .cfg-row').forEach(function(r) {
				r.style.display =
					!q || (r.getAttribute('data-search') || '').indexOf(q) >= 0 ? '' : 'none';
			});
		});
	}
	bindSearch('#cfg-search', '#cfg-list');
	bindSearch('#cfg-search-full', '#cfg-list-full');

	/* ---------- Radar ---------- */
	var pingBtn = $('#btn-ping');
	if (pingBtn) pingBtn.addEventListener('click', function() {
		logPanel('INFO', 'panel-radar', 'سنجش پینگ همه زده شد');
		var old = pingBtn.innerHTML;
		pingBtn.disabled = true; pingBtn.textContent = T.pinging;
		NarcicAPI.pingAll().then(function() {
			logPanel('INFO', 'panel-radar', 'سنجش پینگ تمام شد');
			Toast.show(root, T.pingDone);
			if (!DEMO) setTimeout(function() { location.reload(); }, 700);
			else {
				/* demo: sort rows, auto_best marks first active */
				var list = $('#radar-list');
				var rows = $$('#radar-list .cfg-row');
				rows.sort(function(a, b) {
					return (+a.getAttribute('data-ping')) - (+b.getAttribute('data-ping'));
				});
				rows.forEach(function(r) { list.appendChild(r); });
				if (PANEL.settings.auto_best === '1' && rows[0])
					rows[0].classList.add('active');
				pingBtn.disabled = false; pingBtn.innerHTML = old;
			}
		}).catch(function(e) {
			Toast.show(root, e.message || T.failed, true);
			pingBtn.disabled = false; pingBtn.innerHTML = old;
		});
	});

	/* ---------- Log page ---------- */
	var Log = {
		level: 'all', live: true, timer: null,
		load: function(silent) {
			var pre = $('#nrc-log');
			if (!pre) return;
			var nearBottom = (pre.scrollHeight - pre.scrollTop - pre.clientHeight) < 80;
			if (!silent) pre.textContent = T.logLoading;
			NarcicAPI.call('getLog', { level: Log.level }).then(function(data) {
				var payload = (data && data.data) ? data.data : (data || {});
				var text = (payload.log || []).join('\n');
				var engines = payload.engines || {};
				Object.keys(engines).forEach(function(name) {
					if (engines[name] && engines[name].length)
						text += '\n\n=== موتور ' + name + ' ===\n' + engines[name].join('\n');
				});
				if (pre.textContent !== (text || T.logEmpty)) pre.textContent = text || T.logEmpty;
				if (nearBottom || !silent) pre.scrollTop = pre.scrollHeight;
			}).catch(function(e) { pre.textContent = 'خواندن لاگ نشد: ' + e.message; });
		}
	};
	/* Live log: auto-refresh every 2s while log page open; pause
	   button; autoscroll only if already near bottom (scroll up to
	   read history without being yanked down). Scanner/key/killswitch
	   actions write to same log, so they stream here live. */
	(function() {
		var pre = $('#nrc-log'); if (!pre || $('#nrc-log-live-btn')) return;
		var btn = document.createElement('button');
		btn.className = 'btn'; btn.id = 'nrc-log-live-btn'; btn.textContent = 'لاگ زنده: روشن (توقف)';
		pre.parentNode.insertBefore(btn, pre);
		btn.addEventListener('click', function() {
			Log.live = !Log.live;
			btn.textContent = Log.live ? 'لاگ زنده: روشن (توقف)' : 'لاگ زنده: متوقف (ادامه)';
			logPanel('INFO', 'panel-log', Log.live ? 'لاگ زنده ادامه یافت' : 'لاگ زنده متوقف شد');
			if (Log.live) Log.load(true);
		});
		Log.timer = setInterval(function() {
			if (Log.live && currentPage === 'log') Log.load(true);
		}, 2000);
	})();
	var logLevelSel = $('#nrc-log-level');
	if (logLevelSel) logLevelSel.addEventListener('change', function() {
		Log.level = logLevelSel.value;
		logPanel('DEBUG', 'panel-log', 'فیلتر لاگ عوض شد: ' + Log.level);
		Log.load();
	});


	/* v1.0.30 Kwrt-style sectioned log + Muse Bridge */
	(function(){
		var pre=$('#nrc-log'); if(!pre||$('#nrc-log-ui'))return;
		var ui=document.createElement('div'); ui.id='nrc-log-ui';
		ui.innerHTML='<div class="log-btns" id="nrc-log-tabs"></div>'
		+'<div class="log-btns" id="nrc-log-cats"></div>'
		+'<div class="log-btns" id="nrc-log-counts"></div>'
		+'<div class="log-btns"><input class="input" id="nrc-log-search" placeholder="جستجو در لاگ…">'
		+'<select class="input" id="nrc-log-module"><option value="">همه ماژول‌ها</option></select>'
		+'<button class="btn sm" id="nrc-log-fold" type="button">تاکردن تکراری‌ها: روشن</button>'
		+'<button class="btn sm" id="nrc-log-wrap" type="button">شکستن خط: روشن</button>'
		+'<button class="btn sm" id="nrc-log-copyf" type="button">کپی فیلترشده</button></div>'
		+'<div id="nrc-log-detail" class="note" style="display:none"></div>'
		+'<div id="nrc-log-rows" style="overflow:auto;max-height:520px"></div>'
		+'<p class="note" id="nrc-log-showing"></p><div class="log-btns"><button class="btn sm" id="nrc-log-top" type="button">Top</button><button class="btn sm" id="nrc-log-bottom" type="button">Bottom</button></div>';
		pre.parentNode.insertBefore(ui,pre); pre.style.display='none';
		var tab='narcic',cat='all',fold=true,wrap=true,rows=[];
		var tabs=[['narcic','Narcic'],['system','System'],['kernel','Kernel'],['app','App & Crash']];
		var cats=[['all','همه'],['warnerr','هشدار و خطا'],['aether','Aether/موتورها'],['wan','WAN'],['wifi','Wi-Fi/دانگل'],['dns','DHCP/DNS'],['fw','Firewall/NAT'],['sys','System/Auth'],['upd','آپدیت']];
		function catOf(m){m=m.toLowerCase();
			if(/aether|psiphon|tor|wireguard|scan|identity|progress|backend|chain/.test(m))return'aether';
			if(/wan|dhcp.*lease|udhcpc/.test(m))return'wan';
			if(/wifi|wlan|dongle|rtl8|hostapd|phy0/.test(m))return'wifi';
			if(/dns|dhcp|odhcpd/.test(m))return'dns';
			if(/nft|firewall|routing|killswitch|nat/.test(m))return'fw';
			if(/update|sysupgrade/.test(m))return'upd';
			return'sys';}
		function parse(text){rows=[];var sec='narcic';
			text.split('\n').forEach(function(l){
				if(/^=== system/.test(l)){sec='system';return;}
				if(/^=== kernel/.test(l)){sec='kernel';return;}
				if(/^===/.test(l)){sec='narcic';return;}
				if(!l.trim())return;
				var m=l.match(/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) \[(INFO|ERROR|WARN|DEBUG)\] \[([^\]]+)\] (.*)$/);
				var lvl=m?m[2]:(/error|fail/i.test(l)?'ERROR':/warn/i.test(l)?'WARN':'INFO');
				var mod=m?m[3]:(sec==='kernel'?'kernel':'system');
				rows.push({sec:/crash|segfault|core dump/i.test(l)?'app':sec,time:m?m[1]:'',lvl:lvl,mod:mod,msg:m?m[4]:l,raw:l,cat:catOf(mod+' '+l)});
			});}
		function render(){
			var tb=$('#nrc-log-tabs');tb.innerHTML=tabs.map(function(t){
				var n=rows.filter(function(r){return r.sec===t[0];}).length;
				return '<button class="btn sm'+(tab===t[0]?' important':'')+'" data-tab="'+t[0]+'">'+t[1]+' ('+n+')</button>';}).join('');
			tb.querySelectorAll('[data-tab]').forEach(function(b){b.onclick=function(){tab=b.getAttribute('data-tab');render();};});
			var cb=$('#nrc-log-cats');cb.innerHTML=cats.map(function(c){
				return '<button class="btn sm'+(cat===c[0]?' important':'')+'" data-cat="'+c[0]+'">'+c[1]+'</button>';}).join('');
			cb.querySelectorAll('[data-cat]').forEach(function(b){b.onclick=function(){cat=b.getAttribute('data-cat');render();};});
			var inTab=rows.filter(function(r){return r.sec===tab;});
			var counts={ALL:inTab.length,ERROR:0,WARN:0,INFO:0,DEBUG:0};
			inTab.forEach(function(r){counts[r.lvl]=(counts[r.lvl]||0)+1;});
			$('#nrc-log-counts').innerHTML=Object.keys(counts).map(function(k){
				var col={ALL:'#888',ERROR:'#e33',WARN:'#e90',INFO:'#28a',DEBUG:'#777'}[k];
				return '<span style="color:'+col+';font-weight:700">'+k+' '+counts[k]+'</span>';}).join(' · ');
			var mods={};inTab.forEach(function(r){mods[r.mod]=1;});
			var sel=$('#nrc-log-module'),cur=sel.value;
			sel.innerHTML='<option value="">همه ماژول‌ها</option>'+Object.keys(mods).sort().map(function(m){return '<option'+(m===cur?' selected':'')+'>'+esc(m)+'</option>';}).join('');
			var q=($('#nrc-log-search').value||'').toLowerCase();
			var list=inTab.filter(function(r){
				if(cat==='warnerr'&&r.lvl!=='ERROR'&&r.lvl!=='WARN')return false;
				if(cat!=='all'&&cat!=='warnerr'&&r.cat!==cat)return false;
				if(sel.value&&r.mod!==sel.value)return false;
				if(q&&r.raw.toLowerCase().indexOf(q)<0)return false;
				return true;});
			var out=[],seen={};
			list.forEach(function(r){var k=r.lvl+r.mod+r.msg;
				if(fold&&seen[k]){seen[k].n++;return;}
				var c={r:r,n:1};seen[k]=c;out.push(c);});
			$('#nrc-log-rows').innerHTML=out.map(function(c,i){var r=c.r;
				var col={ERROR:'#e33',WARN:'#e90',INFO:'#28a',DEBUG:'#777'}[r.lvl]||'#888';
				return '<div class="nrc-log-row" data-i="'+i+'" style="cursor:pointer;padding:4px 6px;border-bottom:1px solid var(--border,#333);'+(wrap?'white-space:normal;word-break:break-word':'white-space:nowrap')+'">'
				+'<span dir="ltr">'+(i+1)+' '+esc(r.time)+'</span> <b style="color:'+col+'">'+r.lvl+'</b> <span class="chip">'+esc(r.mod)+'</span> '+esc(r.msg)
				+(c.n>1?' <b dir="ltr" style="display:inline-block;margin-inline-start:10px;padding:0 7px;border:1px solid var(--border,#888);border-radius:9px">× '+c.n+'</b>':'')+'</div>';}).join('')||'<p class="note">لاگی نیست</p>';
			$('#nrc-log-showing').textContent='Showing '+out.length+' of '+list.length+' entries · Folded into '+out.length+' rows · Updated '+new Date().toLocaleTimeString();
			$('#nrc-log-rows').querySelectorAll('.nrc-log-row').forEach(function(el){
				el.onclick=function(){var r=out[+el.getAttribute('data-i')].r;var d=$('#nrc-log-detail');
					d.style.display='';d.innerHTML='<b>'+r.lvl+'</b> · '+esc(r.mod)+' · <span dir="ltr">'+esc(r.time)+'</span><pre style="white-space:pre-wrap">'+esc(r.raw)+'</pre>';};});
			ui._filtered=out.map(function(c){return c.r.raw;}).join('\n');
		}
		$('#nrc-log-search').addEventListener('input',render);
		$('#nrc-log-module').addEventListener('change',render);
		$('#nrc-log-fold').onclick=function(){fold=!fold;this.textContent='تاکردن تکراری‌ها: '+(fold?'روشن':'خاموش');render();};
		$('#nrc-log-wrap').onclick=function(){wrap=!wrap;this.textContent='شکستن خط: '+(wrap?'روشن':'خاموش');render();};
		$('#nrc-log-top').onclick=function(){$('#nrc-log-rows').scrollTop=0;};
		$('#nrc-log-bottom').onclick=function(){var e=$('#nrc-log-rows');e.scrollTop=e.scrollHeight;};
		$('#nrc-log-copyf').onclick=function(){var t=ui._filtered||'';
			if(navigator.clipboard)navigator.clipboard.writeText(t);Toast.show(root,'لاگ فیلترشده کپی شد');};
		var orig=Log.load;
		Log.load=function(silent){var p=orig.call(Log,silent);
			setTimeout(function(){parse(pre.textContent||'');render();},600);return p;};
	})();
	/* Engines + Windscribe (v1.0.82, Reza photos + NarcicGateway source) */
	(function(){
		if($('#nrc-engines'))return;
		var nav=document.querySelector('.nav');var content=document.querySelector('.content');
		if(!nav||!content)return;
		function mkNav(id,label,afterId){
			var b=document.createElement('button');b.className='nav-btn';b.setAttribute('data-nav',id);
			b.innerHTML='<svg class="ic"><use href="#i-activity"/></svg>'+label;
			var a=document.querySelector('[data-nav="'+afterId+'"]');
			if(a&&a.nextSibling)nav.insertBefore(b,a.nextSibling);else nav.appendChild(b);
			b.addEventListener('click',function(){
				document.querySelectorAll('.nav-btn').forEach(function(x){x.classList.toggle('on',x===b);});
				document.querySelectorAll('.page').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-page')===id);});
				var pt=$('#page-title');if(pt)pt.textContent=label;
				var s2=$('#sidebar');if(s2)s2.classList.remove('open');
				if(id==='windscribe')wsLoad(); if(id==='engines')engLoad();
			});
			return b;
		}
		mkNav('engines','Engines','xray');
		mkNav('windscribe','Windscribe','engines');
		var ENG=[
		 ['aether','Aether','Cloudflare WARP · MASQUE, WireGuard, gool',1],
		 ['xray','Xray','VLESS, VMess, Trojan, Reality · your configs and subscriptions',1],
		 ['psiphon','Psiphon','No config needed, resilient in heavy filtering',1],
		 ['tor','Tor + WebTunnel','Tor + WebTunnel · Ready to connect directly from Servers',1],
		 ['windscribe','Windscribe','Your free Windscribe account · WireGuard · .conf',1],
		 ['firefox','Firefox VPN','Mozilla IP Protection · free Firefox account',1],['lantern','Lantern / فانوس','Lantern Radiance · novpn SOCKS · smart routing · ad-block',1],['nordvpn','NordVPN','Access Token · NordLynx · انتخاب کشور و سرور',1],['amneziawg','AmneziaWG','WireGuard مبهم‌شده · .conf با Jc/Jmin/H1-H4',1],['anytls','AnyTLS','sing-box AnyTLS · لینک anytls://',1],['xhttp-reality','XHTTP + REALITY','Xray VLESS · type=xhttp · security=reality',1],['geph','Geph','Geph5 · SOCKS 10940 · secret',1],['proton','Proton VPN','WireGuard .conf از داشبورد Proton',1],['outline','Outline','Shadowsocks · کلید ss://',1],['openconnect','OpenConnect','AnyConnect/GlobalProtect/Pulse/Fortinet',1],['ikev2','IKEv2','strongSwan · EAP-MSCHAPv2/PSK',1]];
		var ep=document.createElement('section');ep.className='page';ep.setAttribute('data-page','engines');
		ep.innerHTML='<div class="card" id="nrc-engines"><div class="card-h"><div><h3>Engines</h3>'
		+'<small>An engine is how Narcic Getway bypasses filtering. Keep Auto if you\'re unsure.</small></div></div>'
		+'<div class="card-b">'
		+'<div class="eng-row" data-eng="auto"><input type="radio" name="nrc-eng" value="auto">'
		+'<div style="flex:1"><b>Auto</b> <span class="chip" style="color:#16a34a">Recommended</span>'
		+'<div class="note">Tries engines in order and remembers the best route per network</div>'
		+'<button class="btn sm" id="eng-auto-order" type="button">Auto order &amp; options</button>'
		+'<div class="note" id="eng-auto-order-text">Aether → Xray → Windscribe → Psiphon → Tor + WebTunnel</div>'
		+'<input class="input" id="eng-auto-order-in" style="display:none" value="aether,xray,windscribe,psiphon,tor">'
		+'<button class="btn sm" id="eng-auto-save" type="button" style="display:none">Save order</button></div></div>'
		+'<h4>Manual selection</h4><div id="eng-list"></div>'
		+'<p class="note" id="eng-msg"></p></div></div>';
		content.appendChild(ep);
		var list=$('#eng-list');
		ENG.forEach(function(e){
			var d=document.createElement('div');d.className='eng-row';d.setAttribute('data-eng',e[0]);d.setAttribute('draggable','true');d.title='Drag to reorder';
			d.innerHTML='<input type="radio" name="nrc-eng" value="'+e[0]+'">'
			+'<div style="flex:1"><b>'+e[1]+'</b> <span class="chip eng-conn" style="display:none;color:#16a34a">Connected</span>'
			+'<div class="note">'+e[2]+(e[3]?'':' · not on router yet / هنوز روی روتر نیست')+'</div></div>'
			+'<button class="btn sm eng-gear" type="button" title="Settings">⚙</button>';
			list.appendChild(d);
		});
		function engMsg(t){var m=$('#eng-msg');if(m)m.textContent=t;}
		function selectEngine(id,connect){
			if(window.__setDashEngine)window.__setDashEngine(id);
			ctl(['set-main','dashboard_engine',id]).then(function(){
				document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value===id);});
				engMsg('Selected: '+id+' (shield synced)');
				if(connect){
					if(['aether','xray','windscribe','tor','psiphon','auto','firefox','lantern','nordvpn','amneziawg','anytls','xhttp-reality','geph','proton','outline','openconnect','ikev2'].indexOf(id)<0){
						engMsg(id+': not on router yet - no fake connect / هنوز روی روتر نیست');return;
					}
					engMsg('Connecting '+id+'…');
					ctl(['engine-connect-bg',id]).then(function(o){engMsg(String(o));})
					.catch(function(e){engMsg(String(e));});
				}
			});
		}
		ep.querySelectorAll('.eng-row').forEach(function(row){
			var id=row.getAttribute('data-eng');
			row.addEventListener('click',function(ev){
				if(ev.target.classList.contains('eng-gear'))return;
				selectEngine(id,false);
			});
			var gear=row.querySelector('.eng-gear');
			if(gear)gear.addEventListener('click',function(){
				if(id==='windscribe'){document.querySelector('[data-nav="windscribe"]').click();}
				else if(id==='xray'){var x=document.querySelector('[data-nav="xray"]');if(x)x.click();}
				else if(id==='firefox'){var f=document.querySelector('[data-nav="narcissus"]');if(f)f.click();}
				else if(id==='aether'||id==='psiphon'||id==='tor'){var a=document.querySelector('[data-nav="aether"]');if(a)a.click();if(id==='psiphon'){var pb=document.getElementById('ae-psiphon-box');if(pb){pb.style.display='block';try{pb.scrollIntoView();}catch(e){}}}}
				else if(window.nrcExtraGear&&window.nrcExtraGear(id)){}else engMsg(id+': settings come with its engine stage / تنظیماتش با مرحله موتورش می‌آید');
			});
		});

		ep.querySelectorAll('#eng-list .eng-row').forEach(function(row){
			row.addEventListener('dragstart',function(ev){ev.dataTransfer.setData('text/plain',row.getAttribute('data-eng'));});
			row.addEventListener('dragover',function(ev){ev.preventDefault();});
			row.addEventListener('drop',function(ev){ev.preventDefault();var srcId=ev.dataTransfer.getData('text/plain');var src=list.querySelector('[data-eng="'+srcId+'"]');if(!src||src===row)return;var rows=Array.prototype.slice.call(list.children);if(rows.indexOf(src)<rows.indexOf(row))list.insertBefore(src,row.nextSibling);else list.insertBefore(src,row);var ord=Array.prototype.map.call(list.children,function(r){return r.getAttribute('data-eng');}).join(',');ctl(['engines-order',ord]).then(function(){engMsg('Order saved: '+ord);});});
		});
		$('#eng-auto-order').onclick=function(){
			$('#eng-auto-order-in').style.display='';$('#eng-auto-save').style.display='';};
		$('#eng-auto-save').onclick=function(){
			ctl(['engines-order',$('#eng-auto-order-in').value]).then(function(){
				$('#eng-auto-order-text').textContent=$('#eng-auto-order-in').value.split(',').join(' → ');
				engMsg('Auto order saved');});};
		function engLoad(){
			ctl(['status-json']).then(function(o){
				var st={};try{st=JSON.parse(o);}catch(e){}
				var cur=st.dashboard_engine||'aether';
				document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value===cur);});
				ep.querySelectorAll('.eng-row').forEach(function(row){
					var chip=row.querySelector('.eng-conn');
					if(chip)chip.style.display=(st.enabled&&st.engine===row.getAttribute('data-eng'))?'':'none';
				});
			}).catch(function(){});
		}
		/* Firefox VPN / Narcissus page - NarcicGateway order:
		   Status, Firefox Profiles & Accounts (sign-in, captcha, email
		   code, TOTP 2FA, unblock code, email link), Locations,
		   Core & Bypass Settings. All real core API via narcic-ctl ff-*. */
		(function(){
			var page=document.querySelector('[data-page="narcissus"]');
			if(!page)return;
			page.innerHTML=''
			+'<div class="card"><div class="card-h"><div><h3>Firefox VPN</h3>'
			+'<small>Mozilla IP Protection · Narcissus core · حساب رایگان Firefox</small></div>'
			+'<button class="btn sm" id="ff-refresh" type="button">Refresh</button></div>'
			+'<div class="card-b"><p class="note" id="ff-status">…</p>'
			+'<div style="display:flex;gap:8px;flex-wrap:wrap">'
			+'<button class="btn primary" id="ff-connect" type="button">Connect / اتصال</button>'
			+'<button class="btn" id="ff-disconnect" type="button">Disconnect / قطع</button>'
			+'<button class="btn" id="ff-test" type="button">Connection test</button></div>'
			+'<p class="note" id="ff-msg"></p></div></div>'

			+'<div class="card"><div class="card-h"><div><h3>Firefox Profiles &amp; Accounts</h3>'
			+'<small>مدیریت پروفایل و حساب‌های کاربری Firefox</small></div></div>'
			+'<div class="card-b"><div id="ff-accounts"></div>'
			+'<h4>Sign in or Create Firefox Profile</h4>'
			+'<label class="fld">Firefox account email<input class="input" id="ff-email" type="email" autocomplete="username" dir="ltr"></label>'
			+'<label class="fld">Password<input class="input" id="ff-pass" type="password" autocomplete="current-password" dir="ltr"></label>'
			+'<div style="display:flex;gap:8px;flex-wrap:wrap">'
			+'<button class="btn primary" id="ff-signin" type="button">Authenticate &amp; Save Profile</button>'
			+'<a class="btn" href="https://accounts.firefox.com/signup" target="_blank" rel="noopener">Create free account</a></div>'
			+'<div id="ff-challenge" style="display:none;margin-top:10px">'
			+'<img id="ff-captcha-img" alt="CAPTCHA" style="display:none;max-width:280px;border-radius:8px">'
			+'<label class="fld" id="ff-code-lbl">Code<input class="input" id="ff-code" dir="ltr" autocomplete="one-time-code"></label>'
			+'<div style="display:flex;gap:8px;flex-wrap:wrap">'
			+'<button class="btn primary" id="ff-answer" type="button">Send / ارسال</button>'
			+'<button class="btn" id="ff-cancel" type="button">Cancel</button></div></div>'
			+'<p id="ff-error" role="alert" style="display:none;margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(220,38,38,.12);color:#dc2626;font-weight:600;white-space:pre-wrap;word-break:break-word"></p>'
			+'</div></div>'

			+'<div class="card"><div class="card-h"><div><h3>Locations</h3>'
			+'<small>Recommended / Fastest / کشور؛ پینگ واقعی سرورها</small></div></div>'
			+'<div class="card-b"><label class="fld"><span id="ff-sort-lbl">Sort locations</span>'
			+'<select class="input" id="ff-sort"><option value="default"></option><option value="ping"></option>'
			+'<option value="name"></option><option value="country"></option><option value="city"></option>'
			+'<option value="selected"></option></select></label><div id="ff-locations"></div></div></div>'

			+'<div class="card"><div class="card-h"><div><h3>Core &amp; Bypass Settings</h3>'
			+'<small>تنظیمات هسته و عبور از محدودیت (Narcissus Core)</small></div></div>'
			+'<div class="card-b">'
			+'<label class="fld">Transport Protocol<select class="input" id="ff-transport">'
			+'<option value="h2">HTTP/2</option><option value="h3">HTTP/3 QUIC</option><option value="h1">HTTP/1.1</option></select></label>'
			+'<label class="fld">Mozilla IP Version<select class="input" id="ff-ipver">'
			+'<option value="auto">Auto</option><option value="dual">Dual</option>'
			+'<option value="ipv6_first">IPv6 first</option><option value="ipv4">IPv4 only</option>'
			+'<option value="ipv6">IPv6 only</option></select></label>'
			+'<label class="fld">Relay Name Encryption (ECH)<select class="input" id="ff-ech">'
			+'<option value="on">On (Recommended)</option><option value="require">Required</option>'
			+'<option value="off">Off</option></select></label>'
			+'<label class="fld">TLS ClientHello Split<select class="input" id="ff-split">'
			+'<option value="auto">Auto</option><option value="off">Off</option>'
			+'<option value="first-byte">First byte</option><option value="sni">SNI</option>'
			+'<option value="record">Record</option></select></label>'
			+'<label class="chk"><input type="checkbox" id="ff-shared-relay"> Shared Guardian Recovery Relay</label>'
			+'<label class="fld">Custom Relay URL (optional)<input class="input" id="ff-relay" dir="ltr" placeholder="https://…"></label>'
			+'<label class="chk"><input type="checkbox" id="ff-relay-on"> Custom Relay enabled</label>'
			+'<label class="chk"><input type="checkbox" id="ff-up-on"> Custom Upstream Proxy</label>'
			+'<label class="fld">Upstream Proxy URL<input class="input" id="ff-up" dir="ltr" placeholder="host:port"></label>'
			+'<label class="fld">Upstream username<input class="input" id="ff-up-user" dir="ltr"></label>'
			+'<label class="fld">Upstream password<input class="input" id="ff-up-pass" type="password" dir="ltr"></label>'
			+'<label class="fld">Auto-rotate account threshold (1–100%)<input class="input" id="ff-threshold" type="number" min="1" max="100"></label>'
			+'<button class="btn primary" id="ff-save" type="button">Save Firefox / Narcissus Settings</button>'
			+'</div></div>';

			var ffCfg=null, ffPoll=null, ffStep='', ffLastState='';
			function msg(t){var m=$('#ff-msg');if(m)m.textContent=t||'';}
			function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
			function ffLoad(){
				ctl(['ff-status']).then(function(o){
					var st={};try{st=JSON.parse(o);}catch(e){}
					var s=st.state||{};
					setTextById('ff-status', (s.phase||'')+' · '+(s.message||s.code||'')
						+' · accounts: '+((st.accounts||{}).total||0)
						+(st.selection?' · '+st.selection:''));
				}).catch(function(e){msg(String(e));});
				ctl(['ff-accounts']).then(function(o){
					var d={};try{d=JSON.parse(o);}catch(e){}
					var box=$('#ff-accounts');if(!box)return;box.innerHTML='';
					(d.accounts||[]).forEach(function(a){
						var row=document.createElement('div');row.className='eng-row';
						var quota='';
						if(a.usage&&a.usage.limit_bytes)quota=' · '+Math.round(a.used_percent||0)+'% quota used'
							+' ('+((a.usage.limit_bytes-(a.usage.remaining_bytes||0))/1073741824).toFixed(1)
							+' / '+(a.usage.limit_bytes/1073741824).toFixed(0)+' GB)';
						row.innerHTML='<div style="flex:1"><b>'+esc(a.email||a.id)+'</b>'
							+(a.active?' <span class="chip" style="color:#16a34a">Active</span>':'')
							+'<div class="note">'+esc(a.status||'')+quota+'</div></div>'
							+'<button class="btn sm" data-act="activate">Select</button>'
							+'<button class="btn sm" data-act="toggle">'+(a.enabled===false?'Enable rotation':'Pause rotation')+'</button>'
							+(a.status==='reauth_required'?'<button class="btn sm" data-act="reauth">Re-sign in</button>':'')
							+'<button class="btn sm" data-act="refresh">Refresh</button>'
							+'<button class="btn sm" data-act="remove">Remove</button>';
						row.querySelectorAll('button').forEach(function(b){
							b.onclick=function(){
								var act=b.getAttribute('data-act');
								if(act==='remove'&&!confirm('Remove this Firefox account?'))return;
								if(act==='toggle'){ctl(['ff-account-enabled',a.id,a.enabled===false?'1':'0']).then(function(){ffLoad();});return;}
								if(act==='reauth'){ctl(['ff-signin-reauth',a.id]).then(function(o){
									var v={};try{v=JSON.parse(o);}catch(e){}ffShowState(v);
									if(ffPoll)clearInterval(ffPoll);ffPoll=setInterval(ffPollState,2000);});return;}
								ctl(['ff-account-'+act,a.id]).then(function(){ffLoad();}).catch(function(e){msg(String(e));});
							};
						});
						box.appendChild(row);
					});
					if(!(d.accounts||[]).length)box.innerHTML='<p class="note">No account yet / هنوز حسابی نیست</p>';
				}).catch(function(){});
				ffLocations();
				ctl(['ff-settings']).then(function(o){
					var d={};try{d=JSON.parse(o);}catch(e){}
					ffCfg=d.config||{};
					var p=ffCfg.proxy||{},n=ffCfg.network||{};
					setPropById('ff-transport','value',p.transport||'h2');
					setPropById('ff-ipver','value',p.ip_version||'auto');
					setPropById('ff-ech','value',n.api_relay_ech||'on');
					setPropById('ff-split','value',n.hello_split||'auto');
					setPropById('ff-shared-relay','checked',!!n.shared_relay_enabled);
					setPropById('ff-relay','value',n.api_relay||'');
					setPropById('ff-relay-on','checked',!!n.api_relay_enabled);
					setPropById('ff-up-on','checked',!!n.upstream_proxy_enabled);
					setPropById('ff-up','value',n.upstream_proxy||'');
					setPropById('ff-up-user','value',n.upstream_proxy_username||'');
					setPropById('ff-threshold','value',(ffCfg.accounts||{}).switch_threshold_percent||95);
				}).catch(function(){});
			}
			/* Sort drawer + persistent ping map (2026-12-28). Firefox
			   locations carry no load/capacity field (live check:
			   city,code,name,ping_ms,recommended,server), so there is
			   deliberately no least-loaded option here. */
			var ffPings={}, ffSort='default';
			try{ffPings=JSON.parse(localStorage.getItem('nrc-ff-pings-v1')||'{}')||{};}catch(e){ffPings={};}
			try{ffSort=localStorage.getItem('nrc-ff-sort-v1')||'default';}catch(e){}
			function ffSavePings(){try{localStorage.setItem('nrc-ff-pings-v1',JSON.stringify(ffPings));}catch(e){}}
			(function(){
				var fa=(typeof PANEL!=='undefined'&&PANEL.lang==='fa');
				var lbl=elById('ff-sort-lbl'); if(lbl)lbl.textContent=fa?'چیدمان لوکیشن‌ها':'Sort locations';
				var sel=elById('ff-sort'); if(!sel)return;
				var names=fa?{default:'پیش‌فرض',ping:'بر اساس پینگ (کمترین اول)',name:'بر اساس اسم',country:'بر اساس کشور',city:'بر اساس شهر',selected:'انتخاب‌شده اول'}
					:{default:'Default',ping:'Lowest ping first',name:'By name',country:'By country',city:'By city',selected:'Selected first'};
				Array.prototype.forEach.call(sel.options,function(o){o.textContent=names[o.value]||o.value;});
				sel.value=names[ffSort]?ffSort:'default'; ffSort=sel.value;
				sel.onchange=function(){ffSort=sel.value;
					try{localStorage.setItem('nrc-ff-sort-v1',ffSort);}catch(e){}
					ffLocations();};
			})();
			function ffPingAll(btn){
				if(btn.disabled)return;
				var vals=document.querySelectorAll('#ff-locations .ff-ping-val');
				btn.disabled=true;
				vals.forEach(function(v){v.textContent='… ms';});
				msg('Pinging all locations… / پینگ همه لوکیشن‌ها…');
				ctl(['ff-locations-ping']).then(function(o){
					var d={};try{d=JSON.parse(o);}catch(e){}
					var pings={};
					(d.locations||[]).forEach(function(l){
						if(!l.code)return;
						if(l.error)pings[l.code]='fail';
						else if(l.ms!=null)pings[l.code]=l.ms;
						else if(l.ping_ms!=null)pings[l.code]=l.ping_ms;
						else pings[l.code]='fail';
					});
					Object.keys(pings).forEach(function(c){ffPings[c]=pings[c];});
					ffSavePings();
					vals.forEach(function(v){
						var p=pings[v.getAttribute('data-code')];
						v.textContent=(p!=null&&p!=='fail')?(p+' ms'):'fail';
					});
					msg('');
					if(ffSort==='ping')ffLocations();
				}).catch(function(e){
					vals.forEach(function(v){v.textContent='fail';});
					msg(String(e));
				}).then(function(){btn.disabled=false;});
			}
			function ffLocations(pings){
				ctl(['ff-locations']).then(function(o){
					var d={};try{d=JSON.parse(o);}catch(e){}
					var box=$('#ff-locations');box.innerHTML='';
					var cur=(ffCfg&&ffCfg.proxy&&ffCfg.proxy.country)||'';
					var locs=(d.locations||[]).filter(function(l){return /^[A-Z]{2}$/.test(l.code||'');});
					locs.forEach(function(l){
						if(ffPings[l.code]==null&&l.ping_ms!=null&&l.ping_ms>0)ffPings[l.code]=l.ping_ms;
					});
					var byName=function(x,y){return (x.name||x.code).localeCompare(y.name||y.code);};
					if(ffSort==='ping')locs.sort(function(x,y){
						var px=ffPings[x.code],py=ffPings[y.code];
						return ((typeof px==='number')?px:1e12)-((typeof py==='number')?py:1e12)||byName(x,y);});
					else if(ffSort==='name')locs.sort(byName);
					else if(ffSort==='country')locs.sort(function(x,y){return x.code.localeCompare(y.code)||byName(x,y);});
					else if(ffSort==='city')locs.sort(function(x,y){return (x.city||'').localeCompare(y.city||'')||byName(x,y);});
					else if(ffSort==='selected')locs.sort(function(x,y){
						return (y.code===cur?1:0)-(x.code===cur?1:0)||byName(x,y);});
					[['','Recommended — Firefox default / پیش‌فرض خود Firefox'],['fastest','Fastest ⚡']].concat(locs.map(function(l){
						return [l.code,(l.name||l.code)+(l.city?' · '+l.city:'')];
					})).forEach(function(it){
						var row=document.createElement('div');row.className='eng-row';
						var ping=(pings&&pings[it[0]]!=null)?pings[it[0]]:ffPings[it[0]];
						/* Real ISO country code from the core (e.g. DE, FR);
						   Recommended/Fastest/REC have no country, so no
						   fake flag. Image flag like Windscribe (flag
						   emoji renders as plain letters on Windows). */
						var cc=/^[A-Z]{2}$/.test(it[0]||'')?it[0]:'';
						var flag=cc?flagImg(cc,44,33):'';
						/* End of each country row: ⚡ + small capsule with
						   the real ping of that location (Reza's layout).
						   Capsule uses the dashboard chip colours/shape. */
						var pingBox=cc?'<span style="display:inline-flex;align-items:center;gap:6px;flex:none;margin-inline-start:8px">'
							+'<button type="button" class="btn sm ff-ping-one" data-code="'+cc+'" title="Ping '+cc+'" aria-label="Ping '+cc+'" style="padding:4px 8px;line-height:1">⚡</button>'
							+'<span class="chip ff-ping-val" data-code="'+cc+'" dir="ltr" style="border-radius:999px;border:1px solid var(--border);min-width:64px;text-align:center;padding:3px 8px;font-variant-numeric:tabular-nums">'
							+(ping!=null?(ping==='fail'?'fail':esc(ping)+' ms'):'— ms')+'</span></span>':'';
						/* Opposite the Fastest row: one button that pings
						   every location at once and fills all capsules
						   (Reza's layout; replaces the old header Ping). */
						var pingAllBox=(it[0]==='fastest')
							?'<button type="button" class="btn sm ff-ping-all" style="flex:none;margin-inline-start:8px;border-radius:999px;padding:4px 12px;line-height:1.4">⚡ Ping all / پینگ همه</button>':'';
						row.innerHTML='<input type="radio" name="ff-loc" value="'+esc(it[0])+'"'+(cur===it[0]?' checked':'')+'>'
							+flag
							+'<div style="flex:1;min-width:0"><b>'+esc(it[1])+'</b>'+(it[0]?' <span class="note">'+esc(it[0])+'</span>':'')+'</div>'
							+pingBox+pingAllBox;
						row.onclick=function(){
							ctl(['ff-location',it[0]]).then(function(){if(window.__setDashEngine)window.__setDashEngine('firefox');msg('Location saved: '+(it[0]||'Recommended (Firefox default)'));ffLoad();})
							.catch(function(e){msg(String(e));});
						};
						if(cc){
							var pBtn=row.querySelector('.ff-ping-one'),pVal=row.querySelector('.ff-ping-val');
							pBtn.onclick=function(ev){
								ev.stopPropagation();
								if(pBtn.disabled)return;
								pBtn.disabled=true;pVal.textContent='… ms';
								ctl(['ff-location-ping',it[0]]).then(function(o){
									var d={};try{d=JSON.parse(o);}catch(e){}
									var l=(d.locations||[]).filter(function(x){return x.code===it[0];})[0]||(d.locations||[])[0];
									ffPings[it[0]]=(l&&l.ping_ms!=null&&!l.error)?l.ping_ms:'fail';
									pVal.textContent=ffPings[it[0]]==='fail'?'fail':(ffPings[it[0]]+' ms');
								}).catch(function(){ffPings[it[0]]='fail';pVal.textContent='fail';})
								.then(function(){ffSavePings();pBtn.disabled=false;
									if(ffSort==='ping')ffLocations();});
							};
							pVal.onclick=function(ev){ev.stopPropagation();pBtn.onclick(ev);};
						}
						if(it[0]==='fastest'){
							var allBtn=row.querySelector('.ff-ping-all');
							allBtn.onclick=function(ev){ev.stopPropagation();ffPingAll(allBtn);};
						}
						box.appendChild(row);
					});
					if(!(d.locations||[]).length)
						box.innerHTML+='<p class="note">Server list loads after sign-in / لیست سرورها بعد از ورود می‌آید</p>';
				}).catch(function(){});
			}
			var stepLabels={need_captcha:'CAPTCHA text / متن کپچا را بزنید',
				need_email_code:'Email verification code / کد تأیید ایمیل',
				need_totp:'2FA code / کد دومرحله‌ای (Authenticator)',
				need_unblock_code:'Email unblock code / کد unblock ایمیل',
				need_email_link:'لینک تأیید به ایمیل فرستاده شد؛ روی آن بزنید'};
			var ffErrorFa={wrong_password:'پسورد اشتباه است؛ رمز حساب Firefox را دوباره چک کن.',
				no_account:'حساب Firefox با این ایمیل پیدا نشد.',
				no_password:'این حساب پسورد ندارد (با Google/Apple ساخته شده)؛ اول در accounts.firefox.com پسورد بگذار.',
				wrong_code:'کد ایمیل اشتباه یا منقضی شده؛ فقط کد آخرین ایمیل Mozilla را بزن، کدهای قبلی باطل‌اند.',
				wrong_totp:'کد دومرحله‌ای اشتباه است؛ کد فعلی اپ Authenticator را بزن.',
				unblock_code_rejected:'کد unblock ایمیل قبول نشد؛ کد آخرین ایمیل Mozilla را دقیق بزن.',
				too_many_attempts:'تلاش زیاد شده و Mozilla موقتاً بسته است؛ کمی صبر کن و دوباره بزن.',
				too_many_codes:'چند کد اشتباه زده شد؛ ورود را از اول شروع کن تا کد تازه بیاید.',
				timed_out:'ورود طول کشید و منقضی شد؛ از اول شروع کن.',
				network:'به Mozilla نرسیدیم؛ اینترنت/اتصال روتر را چک کن و دوباره بزن.',
				blocked:'بررسی امنیتی Mozilla این ورود را از اینجا رد کرد (Fastly)؛ پسورد/کد تو لزوماً اشتباه نیست.',
				token_blocked:'Mozilla مرحله آخر ساخت حساب را رد کرد (HTTP 406)؛ دوباره تلاش کن.'};
			function ffSanitize(t){
				return String(t||'').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,'[email]')
					.replace(/\b\d{6,}\b/g,'[code]').slice(0,400);
			}
			function ffShowError(v){
				var box=$('#ff-error');if(!box)return;
				var fa=(v&&v.error_code&&ffErrorFa[v.error_code])||'';
				var orig=ffSanitize(v&&(v.error||''));
				var text=fa||orig;
				if(fa&&orig&&orig!==fa)text=fa+'\nMozilla: '+orig;
				if(v&&v.error_code&&text)text+='\n['+v.error_code+']';
				box.textContent=text;
				box.style.display=text?'':'none';
			}
			function ffLockSignin(on){
				['#ff-signin','#ff-email','#ff-pass'].forEach(function(sel){var el=$(sel);if(el)el.disabled=!!on;});
			}
			function ffShowState(v){
				var box=$('#ff-challenge');
				if(!v||v.step==='none'){box.style.display='none';ffStep='';ffLockSignin(false);return;}
				ffStep=v.step;
				if(v.step==='done'){
					box.style.display='none';ffStep='';ffLockSignin(false);ffShowError(null);msg('Firefox account saved / حساب Firefox ذخیره شد');
					if(ffPoll){clearInterval(ffPoll);ffPoll=null;}
					ffLoad();return;
				}
				if(v.step==='failed'||v.step==='cancelled'){
					box.style.display='none';ffStep='';ffLockSignin(false);
					if(v.step==='failed')ffShowError(v.error||v.error_code?v:{error:v.message||'ورود ناموفق بود.'});
					if(ffPoll){clearInterval(ffPoll);ffPoll=null;}
					return;
				}
				/* Challenge active: lock email/password/Authenticate so a
				   second sign-in cannot invalidate the code just emailed. */
				ffLockSignin(true);
				/* Poll even when the page was refreshed mid-challenge, so
				   done/failed unlocks the form instead of leaving it stuck. */
				if(!ffPoll)ffPoll=setInterval(ffPollState,2000);
				box.style.display='';
				if(v.error||v.error_code)ffShowError(v);
				var img=$('#ff-captcha-img');
				if(v.captcha){if(img.src!==v.captcha)img.src=v.captcha;img.style.display='';}else img.style.display='none';
				$('#ff-code-lbl').firstChild.textContent=stepLabels[v.step]||v.message||'Code';
				$('#ff-code-lbl').style.display=(v.step==='need_email_link'||v.step==='working')?'none':'';
				var ans=$('#ff-answer');
				ans.style.display=(v.step==='working')?'none':'';
				ans.textContent=(v.step==='need_email_link')?'I opened the link / لینک را باز کردم':'Send / ارسال';
			}
			function ffPollState(){
				ctl(['firefox-login-state']).then(function(o){
					var v={};try{v=JSON.parse(o);}catch(e){}
					ffShowState(v);
				}).catch(function(){});
			}
			$('#ff-signin').onclick=function(){
				var email=$('#ff-email').value.trim(),pass=$('#ff-pass').value;
				if(!email||!pass){msg('Email and password required / ایمیل و رمز را بزنید');return;}
				ffShowError(null);msg('Connecting to Firefox account…');
				fs.write('/tmp/narcic-provider.txt',[email,pass,'','0'].join('\n'))
				.then(function(){return ctl(['firefox-login-start']);})
				.then(function(o){
					$('#ff-pass').value='';
					var v={};try{v=JSON.parse(o);}catch(e){}
					if(v.id){ffShowState(v);msg('');
						if(ffPoll)clearInterval(ffPoll);
						ffPoll=setInterval(ffPollState,2000);
					}else msg(o);
				}).catch(function(e){$('#ff-pass').value='';msg(String(e));});
			};
			$('#ff-answer').onclick=function(){
				var code=(ffStep==='need_email_link')?'continue':$('#ff-code').value.trim();
				if(!code){msg('Code required / کد را بزنید');return;}
				fs.write('/tmp/narcic-provider.txt',code)
				.then(function(){return ctl(['firefox-login-verify']);})
				.then(function(o){$('#ff-code').value='';
					var v={};try{v=JSON.parse(o);}catch(e){}ffShowState(v);})
				.catch(function(e){msg(String(e));});
			};
			$('#ff-cancel').onclick=function(){
				ctl(['firefox-login-cancel']).then(function(){ffShowState({step:'cancelled'});});
			};
			$('#ff-refresh').onclick=ffLoad;
			$('#ff-save').onclick=function(){
				if(!ffCfg){msg('Settings not loaded yet');return;}
				ffCfg.proxy.transport=$('#ff-transport').value;
				ffCfg.proxy.ip_version=$('#ff-ipver').value;
				ffCfg.network.api_relay_ech=$('#ff-ech').value;
				ffCfg.network.hello_split=$('#ff-split').value;
				ffCfg.network.shared_relay_enabled=$('#ff-shared-relay').checked;
				ffCfg.network.api_relay=$('#ff-relay').value.trim();
				ffCfg.network.api_relay_enabled=$('#ff-relay-on').checked;
				ffCfg.network.upstream_proxy_enabled=$('#ff-up-on').checked;
				ffCfg.network.upstream_proxy=$('#ff-up').value.trim();
				ffCfg.network.upstream_proxy_username=$('#ff-up-user').value.trim();
				if($('#ff-up-pass').value)ffCfg.network.upstream_proxy_password=$('#ff-up-pass').value;
				ffCfg.accounts.switch_threshold_percent=Math.max(1,Math.min(100,parseFloat($('#ff-threshold').value)||95));
				fs.write('/tmp/narcic-ff.txt',JSON.stringify(ffCfg))
				.then(function(){return ctl(['ff-settings-save']);})
				.then(function(){$('#ff-up-pass').value='';msg('Firefox VPN (Narcissus) settings saved and applied');ffLoad();})
				.catch(function(e){msg(String(e));});
			};
			$('#ff-connect').onclick=function(){
				msg('Connecting Firefox…');
				ctl(['set-main','dashboard_engine','firefox'])
				.then(function(){return ctl(['engine-connect-bg','firefox']);})
				.then(function(o){msg(String(o));setTimeout(ffLoad,4000);})
				.catch(function(e){msg(String(e));});
			};
			$('#ff-disconnect').onclick=function(){
				ctl(['stop']).then(function(o){msg(String(o));ffLoad();}).catch(function(e){msg(String(e));});
			};
			$('#ff-test').onclick=function(){
				msg('Testing…');
				ctl(['ff-test']).then(function(o){msg(o);}).catch(function(e){msg(String(e));});
			};
			var nav=document.querySelector('[data-nav="narcissus"]');
			if(nav)nav.addEventListener('click',function(){ffLoad();ffPollState();});
			window.__ffLoad=ffLoad;
		})();

		/* Windscribe page - photo order, tall/scrollable */
		var wp=document.createElement('section');wp.className='page';wp.setAttribute('data-page','windscribe');
		wp.innerHTML='<div class="card" id="nrc-windscribe"><div class="card-h"><div><h3>Windscribe</h3>'
		+'<small>Your free Windscribe account · WireGuard · .conf</small></div></div><div class="card-b">'
				+'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b id="ws-acc-title" style="flex:1 1 auto;min-width:160px">Windscribe Accounts (0)</b>'
		+'<span style="display:inline-flex;gap:6px;flex-wrap:wrap;flex:none"><button class="btn sm" id="ws-refresh" type="button" style="color:#16a34a;white-space:nowrap">Refresh locations</button>'
		+'<button class="btn sm" id="ws-add" type="button" style="color:#16a34a;white-space:nowrap">+ Account</button></span></div>'
		+'<div id="ws-account" class="note" style="margin:10px 0">Not signed in / وارد نشده</div>'
		+'<div id="ws-login-box">'
		+'<p class="note">Sign in to Windscribe - credentials go directly to Windscribe, password is never stored, only the login session is kept. / رمز ذخیره نمی‌شود، فقط نشست می‌ماند.</p>'
		+'<input class="input" id="ws-user" placeholder="Username" autocomplete="off">'
		+'<input class="input" id="ws-pass" type="password" placeholder="Password" autocomplete="off">'
		+'<button class="btn sm" id="ws-eye" type="button">Show</button>'
		+'<input class="input" id="ws-2fa" placeholder="2FA code (if enabled) / کد دومرحله‌ای" autocomplete="off">'
		+'<pre id="ws-captcha" style="display:none;white-space:pre;font-size:11px"></pre>'
		+'<input class="input" id="ws-captcha-in" placeholder="CAPTCHA answer" style="display:none" autocomplete="off">'
		+'<button class="btn sm" id="ws-login" type="button">Sign in &amp; Sync</button>'
		+'<button class="btn sm" id="ws-create" type="button">Create account</button></div>'
		+'<div id="ws-email-box" style="display:none"><input class="input" id="ws-email" placeholder="Email (+10 GB bonus)">'
		+'<button class="btn sm" id="ws-add-email" type="button">Add email</button>'
		+'<button class="btn sm" id="ws-resend" type="button">Resend verification</button></div>'
		+'<hr><div class="ws-setting-row" style="display:flex;justify-content:space-between;align-items:center;gap:16px"><div><b>Protocol Tweaks (Anti-Censorship WireGuard)</b>'
		+'<div class="note" id="ws-tweaks-note">Off (default · pure WireGuard)</div></div>'
		+'<label class="nrc-android-switch" aria-label="Protocol Tweaks"><input type="checkbox" id="ws-tweaks"><span></span></label></div>'
		+'<hr><div class="ws-setting-row" style="display:flex;justify-content:space-between;align-items:center;gap:16px"><div><b>Routing &amp; Advanced Settings</b>'
		+'<div class="note" id="ws-routing-note">Routing: Auto · Port 443</div></div>'
		+'<button class="btn sm ws-configure-btn" id="ws-configure" type="button">Configure</button></div>'
		+'<div id="ws-advanced" style="display:none">'
		+'<div class="note" style="margin:8px 0 4px"><b>WireGuard Port</b></div>'
		+'<div id="ws-port-chips" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">'
		+[443,80,53,1194,65142].map(function(p){return '<button class="btn sm ws-port-chip" type="button" data-port="'+p+'" style="border-radius:999px;white-space:nowrap">'+p+'</button>';}).join('')
		+'</div><input type="hidden" id="ws-port" value="443">'
		+'<label>Custom API relay or proxy (optional) <input class="input" id="ws-relay" placeholder="https://… or socks5://host:port"></label>'
		+'<button class="btn sm" id="ws-save-adv" type="button">Save API relay</button> '
		+'<button class="btn sm" id="ws-sync-loc" type="button">Sync locations</button></div>'
		+'<hr><div class="ws-setting-row" style="display:flex;justify-content:space-between;align-items:center;gap:16px"><div><b>Aether / Firefox chain</b>'
		+'<div class="note" id="ws-chain-note">Windscribe connects directly, without a carrier.</div></div>'
		+'<label class="nrc-android-switch" aria-label="Aether Firefox chain"><input type="checkbox" id="ws-chain"><span></span></label></div>'
		+'<div id="ws-carrier-box" style="display:none"><div class="note">Carrier</div>'
		+'<button class="btn sm ws-carrier" data-c="aether" type="button">Aether</button>'
		+'<button class="btn sm ws-carrier" data-c="firefox" type="button">Firefox VPN</button>'
				+'<div class="note">Carrier profile: saved Aether settings on this router</div><input type="hidden" id="ws-profile" value="saved-aether">'
				+'<p class="note">Chain: Aether connects first, then Windscribe WireGuard runs inside Aether; final exit is Windscribe. Tor is not used.</p></div>'
		+'<hr><b>Import .conf file or WireGuard link</b>'
		+'<p class="note">If Windscribe auth servers are unreachable, import a .conf downloaded from the web dashboard directly.</p>'
		+'<input type="file" id="ws-file" accept=".conf,.txt" style="display:none">'
		+'<button class="btn sm" id="ws-choose" type="button">Choose .conf file</button>'
		+'<button class="btn sm" id="ws-paste-btn" type="button">Paste text / link</button>'
		+'<textarea class="input" id="ws-paste" style="display:none" rows="5" placeholder="Paste WireGuard config or link"></textarea>'
		+'<button class="btn sm" id="ws-import" type="button" style="display:none">Import WireGuard Config</button>'
		+'<hr><div style="display:flex;justify-content:space-between;align-items:center">'
		+'<b>Windscribe servers <span class="chip" id="ws-count">0</span></b>'
		+'<span><button class="btn sm" id="ws-srv-refresh" type="button">↻</button>'
		+'<button class="btn sm" id="ws-ping-all" type="button">⚡ Ping all / پینگ همه</button></span></div>'
		+'<input class="input" id="ws-search" placeholder="Search server, country or protocol...">'
		+'<label class="fld"><span id="ws-sort-lbl">Sort locations</span><select class="input" id="ws-sort">'
		+'<option value="default"></option><option value="ping"></option><option value="name"></option>'
		+'<option value="country"></option><option value="city"></option><option value="selected"></option>'
		+'<option value="load"></option></select></label>'
		+'<div id="ws-servers"></div>'
		+'<button class="btn sm" id="ws-connect" type="button">Connect</button>'
		+'<button class="btn sm" id="ws-disconnect" type="button">Disconnect</button>'
		+'<p class="note" id="ws-msg"></p>'
		+'</div></div>';
		content.appendChild(wp);
		var wsState={carrier:'aether',selected:''};
		function wsMsg(t){var m=$('#ws-msg');if(m)m.textContent=t;}
		function fmtGb(b){if(b==null)return '--';return (Math.round(b/107374182.4)/10)+' GB';}
		function wsVal(id) { var e = elById(id); return e ? e.value : ''; }
		function wsChecked(id) { var e = elById(id); return !!(e && e.checked); }
		function wsSaveSettings(){
			return fs.write('/tmp/narcic-ws-relay.txt',wsVal('ws-relay')||'').then(function(){
				return ctl(['ws-settings',wsChecked('ws-chain')?'1':'0',wsState.carrier,
					wsChecked('ws-tweaks')?'1':'0',wsVal('ws-port')||'443',
					wsVal('ws-profile')||'']);
			});
		}
		/* Persistent Windscribe locations (2026-12-28): entering the page
		   used to lose the server list. wsLoad was fired repeatedly
		   (nav click, gear, search keystrokes, restore-after-refresh);
		   an aborted/failed ctl call returns non-JSON background text,
		   JSON.parse fell back to [] and the good list was wiped with
		   "No servers yet". Now: last good list is cached (display
		   fields only, no keys/hosts) and rendered instantly on entry,
		   concurrent loads are deduped with a sequence token, a failed
		   or empty response never clears a good list, and search
		   filters locally without refetching. */
		var wsCacheKey='nrc-ws-servers-v1', wsServers=[], wsLoadSeq=0, wsLoading=false, wsLoadQueued=false;
		try{var _wc=JSON.parse(localStorage.getItem(wsCacheKey)||'[]');if(Array.isArray(_wc))wsServers=_wc;}catch(e){}
		/* Per-location ping results + sort drawer (2026-12-28): results
		   live in a map keyed by server id, NOT only in the row DOM.
		   wsLoad re-renders the list when its async status/servers
		   calls land, which used to wipe a ping tapped right after
		   entering the page ("اصلا اعمال نمیشه"). */
		var wsPings={}, wsSort='default';
		try{wsPings=JSON.parse(localStorage.getItem('nrc-ws-pings-v1')||'{}')||{};}catch(e){wsPings={};}
		/* A saved 'testing' from an interrupted ping disabled that row's
		   button forever after refresh; clear it on load. */
		Object.keys(wsPings).forEach(function(k){if(wsPings[k]==='testing')delete wsPings[k];});
		try{wsSort=localStorage.getItem('nrc-ws-sort-v1')||'default';}catch(e){}
		function wsPingText(id){var p=wsPings[String(id)];
			return p==='testing'?'… ms':(p==='fail'?'fail':(p!=null?p+' ms':'— ms'));}
		function wsSavePings(){try{localStorage.setItem('nrc-ws-pings-v1',JSON.stringify(wsPings));}catch(e){}}
		function wsSorted(list){
			var a=list.slice();
			var byName=function(x,y){return ((x.city||'')+' '+(x.nick||'')).localeCompare((y.city||'')+' '+(y.nick||''));};
			if(wsSort==='ping')a.sort(function(x,y){
				var px=wsPings[String(x.id)],py=wsPings[String(y.id)];
				var nx=(typeof px==='number')?px:1e12, ny=(typeof py==='number')?py:1e12;
				return nx-ny||byName(x,y);});
			else if(wsSort==='name')a.sort(byName);
			else if(wsSort==='country')a.sort(function(x,y){return (x.cc||'').localeCompare(y.cc||'')||byName(x,y);});
			else if(wsSort==='city')a.sort(function(x,y){return (x.city||'').localeCompare(y.city||'')||byName(x,y);});
			else if(wsSort==='selected')a.sort(function(x,y){
				return (String(y.id)===String(wsState.selected)?1:0)-(String(x.id)===String(wsState.selected)?1:0)||byName(x,y);});
			else if(wsSort==='load')a.sort(function(x,y){
				var lx=(x.load!=null&&x.load>0)?x.load:1e12, ly=(y.load!=null&&y.load>0)?y.load:1e12;
				return lx-ly||byName(x,y);});
			return a;
		}
		(function(){
			var fa=(typeof PANEL!=='undefined'&&PANEL.lang==='fa');
			var lbl=elById('ws-sort-lbl'); if(lbl)lbl.textContent=fa?'چیدمان لوکیشن‌ها':'Sort locations';
			var sel=elById('ws-sort'); if(!sel)return;
			var names=fa?{default:'پیش‌فرض',ping:'بر اساس پینگ (کمترین اول)',name:'بر اساس اسم',country:'بر اساس کشور',city:'بر اساس شهر',selected:'انتخاب‌شده اول',load:'کم‌بارترین اول'}
				:{default:'Default',ping:'Lowest ping first',name:'By name',country:'By country',city:'By city',selected:'Selected first',load:'Least loaded first'};
			Array.prototype.forEach.call(sel.options,function(o){o.textContent=names[o.value]||o.value;});
			sel.value=names[wsSort]?wsSort:'default'; wsSort=sel.value;
			sel.onchange=function(){wsSort=sel.value;
				try{localStorage.setItem('nrc-ws-sort-v1',wsSort);}catch(e){}
				wsRenderServers();};
		})();
		function wsRenderServers(){
			var q=(wsVal('ws-search')||'').toLowerCase();
			var box=$('#ws-servers');if(!box)return;box.innerHTML='';
			setTextById('ws-count', wsServers.length);
			wsSorted(wsServers.filter(function(s){return !q||((s.city||'')+' '+(s.nick||'')+' '+(s.cc||'')).toLowerCase().indexOf(q)>=0;}))
			.forEach(function(s){
				var d=document.createElement('div');d.className='eng-row';
				if(String(s.id)===String(wsState.selected))d.style.background='rgba(56,189,248,.15)';
				d.innerHTML=flagImg(s.cc,48,36)+'<div style="flex:1"><b></b><div class="note">Windscribe · WireGuard'+((s.load!=null&&s.load>0)?' · '+s.load+'%':'')+'</div></div>'
				+'<span style="display:inline-flex;align-items:center;gap:6px;flex:none;margin-inline-start:8px">'
				+'<button class="btn sm ws-ping-btn" type="button" title="Ping" aria-label="Ping" style="padding:4px 8px;line-height:1">⚡</button>'
				+'<span class="chip ws-ping" data-ws-id="'+s.id+'" dir="ltr" style="border-radius:999px;border:1px solid var(--border);min-width:64px;text-align:center;padding:3px 8px;font-variant-numeric:tabular-nums">'+wsPingText(s.id)+'</span></span>';
				d.querySelector('b').textContent=(s.cc?s.cc+' ':'')+s.city+' · '+s.nick;
				d.addEventListener('click',function(ev){
					if(ev.target.tagName==='BUTTON')return;
					ctl(['ws-select',String(s.id)]).then(function(){wsState.selected=String(s.id);wsMsg('Selected '+s.city+' · '+s.nick);wsRenderServers();});
				});
				var pBtn=d.querySelector('.ws-ping-btn');
				if(wsPings[String(s.id)]==='testing')pBtn.disabled=true;
				pBtn.onclick=function(ev){
					ev.stopPropagation();
					if(pBtn.disabled)return;
					pBtn.disabled=true;
					wsPings[String(s.id)]='testing';wsSavePings();
					var cell=d.querySelector('.ws-ping');if(cell)cell.textContent='… ms';
					ctl(['ws-ping',String(s.id)]).then(function(o){
						var ms=parseInt(o,10);
						wsPings[String(s.id)]=(ms>0&&ms<30000)?ms:'fail';
					}).catch(function(){wsPings[String(s.id)]='fail';})
					.then(function(){wsSavePings();wsRenderServers();});
				};
				d.querySelector('.ws-ping').onclick=function(ev){ev.stopPropagation();pBtn.onclick(ev);};
				box.appendChild(d);
			});
			if(!wsServers.length)box.innerHTML='<p class="note">No servers yet - Refresh locations / Sync</p>';
			else if(!box.children.length)box.innerHTML='<p class="note">No server matches the search</p>';
		}
		function wsLoad(){
			if(wsServers.length)wsRenderServers();
			if(wsLoading){wsLoadQueued=true;return;}
			wsLoading=true;var seq=++wsLoadSeq;
			ctl(['ws-status']).then(function(o){
				if(seq!==wsLoadSeq)return null;
				var st=null;try{st=JSON.parse(o);}catch(e){}
				if(!st||typeof st!=='object'||!('signed_in' in st))return ctl(['ws-servers']);
				wsState.carrier=(st.carrier==='firefox'?'firefox':'aether');wsState.selected=st.selected||'';
				setPropById('ws-chain','checked',!!st.chain);setPropById('ws-tweaks','checked',!!st.tweaks);
				setPropById('ws-port','value',st.wg_port||443);setPropById('ws-relay','value',st.api_relay||'');
				wp.querySelectorAll('.ws-port-chip').forEach(function(b){
					var on=String(st.wg_port||443)===b.getAttribute('data-port');
					b.style.background=on?'#dcfce7':'';b.style.color=on?'#15803d':'';
					b.style.fontWeight=on?'800':'';b.setAttribute('aria-pressed',on?'true':'false');});
				setPropById('ws-profile','value',st.carrier_profile||'');
				setDisplayById('ws-carrier-box',st.chain?'':'none');
				wp.querySelectorAll('.ws-carrier').forEach(function(b){var on=b.getAttribute('data-c')===wsState.carrier;b.style.background=on?'#16a34a':'';b.style.color=on?'#fff':'';b.disabled=false;});
				/* #ws-connect now lives in the floating box on document.body;
				   paintWsToggle finds it there and keeps toggle text/state. */
				paintWsToggle();
				setTextById('ws-chain-note',st.chain?('On · '+wsState.carrier+' carrier in front of Windscribe'):'Windscribe connects directly, without a carrier.');
				setTextById('ws-tweaks-note',st.tweaks?'Active: Iran Junk Packets (Jc=4, 40-70) - turn off if connection fails':'Off (default · pure WireGuard)');
				setTextById('ws-routing-note','Routing: Auto · Port '+(st.wg_port||443));
				if(st.signed_in){
					setTextById('ws-acc-title','Windscribe Accounts (1)');
					setDisplayById('ws-login-box','none');
					setDisplayById('ws-email-box','none');setDisplayById('ws-add','none');
					var acc=elById('ws-account');
					if(acc){
						acc.innerHTML='● <b></b> <span class="chip">'+(st.premium?'Pro':'Free')+'</span> '
						+'<button class="btn sm" id="ws-signout" type="button" style="color:#dc2626">Sign out</button>'
						+'<div>Used: '+fmtGb(st.used)+' · '+((st.quota&&st.quota>0)?fmtGb(st.quota):'Unlimited')
						+(st.verified?'':' · Email unverified')+'</div>';
						var accName=acc.querySelector('b');if(accName)accName.textContent=st.username||'Account';
						var signout=acc.querySelector('#ws-signout');
						if(signout)signout.onclick=function(){ctl(['ws-signout']).then(function(o){wsMsg(String(o));wsLoad();});};
					}
				}else{
					setTextById('ws-acc-title','Windscribe Accounts (0)');
					setDisplayById('ws-login-box','');setDisplayById('ws-add','');
					setTextById('ws-account','Not signed in / وارد نشده');
				}
				return ctl(['ws-servers']);
			}).then(function(o){
				if(o==null||seq!==wsLoadSeq)return;
				var arr=null;try{arr=JSON.parse(o);}catch(e){}
				if(Array.isArray(arr)&&arr.length){
					wsServers=arr.map(function(x){return{id:x.id,cc:x.cc,city:x.city,nick:x.nick,load:x.load};});
					try{localStorage.setItem(wsCacheKey,JSON.stringify(wsServers));}catch(e){}
					wsRenderServers();
				}else if(wsServers.length){
					wsRenderServers();
					wsMsg('Locations kept from last sync / لوکیشن‌ها از آخرین همگام‌سازی حفظ شدند');
				}else{
					wsRenderServers();
				}
			}).catch(function(e){
				if(wsServers.length){wsRenderServers();}
				else wsMsg(String(e));
			}).then(function(){
				wsLoading=false;
				if(wsLoadQueued){wsLoadQueued=false;wsLoad();}
			});
		}
		$('#ws-eye').onclick=function(){var p=$('#ws-pass');p.type=p.type==='password'?'text':'password';this.textContent=p.type==='password'?'Show':'Hide';};
		$('#ws-add').onclick=function(){$('#ws-login-box').style.display='';$('#ws-user').focus();};
		$('#ws-create').onclick=function(){window.open('https://windscribe.com/signup','_blank');};
		$('#ws-login').onclick=function(){
			wsMsg('Signing in & syncing…');
			var txt=[$('#ws-user').value,$('#ws-pass').value,$('#ws-2fa').value,$('#ws-captcha-in').value].join('\n');
			fs.write('/tmp/narcic-ws-login.txt',txt).then(function(){return ctl(['ws-login']);})
			.then(function(o){
				o=String(o);$('#ws-pass').value='';
				if(o.indexOf('CAPTCHA_REQUIRED')>=0){
					return ctl(['ws-captcha']).then(function(cap){
						$('#ws-captcha').style.display='';$('#ws-captcha').textContent=cap;
						$('#ws-captcha-in').style.display='';
						wsMsg('CAPTCHA: type the answer and Sign in again / پاسخ کپچا را بنویس و دوباره وارد شو');
					});
				}
				wsMsg(o);wsLoad();
			}).catch(function(e){$('#ws-pass').value='';wsMsg(String(e));});
		};
		$('#ws-refresh').onclick=function(){wsMsg('Refreshing…');ctl(['ws-refresh']).then(function(o){wsMsg(String(o));wsLoad();}).catch(function(e){
			ctl(['ws-sync-public']).then(function(o){wsMsg(String(o));wsLoad();});});};
		$('#ws-srv-refresh').onclick=$('#ws-refresh').onclick;
		$('#ws-add-email').onclick=function(){
			fs.write('/tmp/narcic-ws-email.txt',$('#ws-email').value).then(function(){return ctl(['ws-add-email']);})
			.then(function(o){wsMsg(String(o));});};
		$('#ws-resend').onclick=function(){ctl(['ws-resend-email']).then(function(o){wsMsg(String(o));});};
		$('#ws-configure').onclick=function(){var a=$('#ws-advanced');a.style.display=a.style.display==='none'?'':'none';};
		wp.querySelectorAll('.ws-port-chip').forEach(function(b){
			b.onclick=function(){
				setPropById('ws-port','value',b.getAttribute('data-port'));
				wsSaveSettings().then(function(){
					wsMsg('WireGuard port saved: '+b.getAttribute('data-port')+' (applies on next connect)');
					wsLoad();
				}).catch(function(e){wsMsg(String(e));});
			};});
		$('#ws-save-adv').onclick=function(){wsSaveSettings()
			.then(function(){wsMsg('API relay saved');wsLoad();})
			.catch(function(e){wsMsg(String(e));});};
		$('#ws-sync-loc').onclick=function(){wsMsg('Syncing locations…');
			ctl(['ws-refresh']).then(function(o){wsMsg(String(o));wsLoad();})
			.catch(function(e){ctl(['ws-sync-public']).then(function(o){wsMsg(String(o));wsLoad();})
				.catch(function(){wsMsg(String(e));});});};
		$('#ws-tweaks').onchange=function(){wsSaveSettings().then(wsLoad);};
		function wsChainPaint(on){
			setDisplayById('ws-carrier-box',on?'':'none');
			setTextById('ws-chain-note',on?('On · '+wsState.carrier+' carrier in front of Windscribe'):'Windscribe connects directly, without a carrier.');
		}
		function wsChainApplyNow(){
			var on=wsChecked('ws-chain'); wsChainPaint(on);
			wsMsg(on?('Chain on: '+wsState.carrier+' carrier / زنجیره روشن شد'):'Chain off: direct / زنجیره خاموش شد');
			return wsSaveSettings().then(function(){
				wsMsg(on?('Chain applied: '+wsState.carrier+' carrier / اعمال شد'):'Direct applied / مستقیم اعمال شد');
			}).catch(function(e){wsMsg(String(e));});
		}
		$('#ws-chain').onchange=function(){wsChainApplyNow();};
		wp.querySelectorAll('.ws-carrier').forEach(function(b){
			b.onclick=function(){wsState.carrier=b.getAttribute('data-c');
				wp.querySelectorAll('.ws-carrier').forEach(function(x){var on=x===b;x.style.background=on?'#16a34a':'';x.style.color=on?'#fff':'';});
				if(wsChecked('ws-chain'))wsChainApplyNow(); else wsMsg('Carrier: '+wsState.carrier);};});
		$('#ws-choose').onclick=function(){$('#ws-file').click();};
		$('#ws-file').onchange=function(){
			var f=this.files[0];if(!f)return;
			f.text().then(function(t){$('#ws-paste').style.display='';$('#ws-paste').value=t;$('#ws-import').style.display='';});};
		$('#ws-paste-btn').onclick=function(){
			$('#ws-paste').style.display='';$('#ws-import').style.display='';
			if(navigator.clipboard&&navigator.clipboard.readText)
				navigator.clipboard.readText().then(function(t){if(t)$('#ws-paste').value=t;}).catch(function(){});};
		$('#ws-import').onclick=function(){
			fs.write('/tmp/narcic-ws-import.txt',$('#ws-paste').value).then(function(){return ctl(['ws-import']);})
			.then(function(o){wsMsg(String(o));wsLoad();}).catch(function(e){wsMsg(String(e));});};
		$('#ws-search').addEventListener('input',function(){wsRenderServers();});
		var wsPingAllTimer=null;
		$('#ws-ping-all').onclick=function(){
			var btn=this; if(btn.disabled)return;
			btn.disabled=true;
			var fa=(typeof PANEL!=='undefined'&&PANEL.lang==='fa');
			wsMsg(fa?'در حال تست پینگ همه لوکیشن‌ها…':'Pinging all locations…');
			ctl(['ws-ping-all']).then(function(){
				var poll=function(){
					ctl(['ws-ping-all-status']).then(function(o){
						var st=null;try{st=JSON.parse(o);}catch(e){}
						if(!st){btn.disabled=false;btn.textContent='⚡ Ping all / پینگ همه';return;}
						Object.keys(st.results||{}).forEach(function(id){
							var ms=st.results[id];
							wsPings[String(id)]=(ms>0&&ms<30000)?ms:'fail';
							var chip=document.querySelector('.ws-ping[data-ws-id="'+id+'"]');
							if(chip)chip.textContent=wsPingText(id);
						});
						wsSavePings();
						btn.textContent='⚡ '+(st.done||0)+'/'+(st.total||0);
						wsMsg((fa?'تست پینگ همه: ':'Ping all: ')+(st.done||0)+'/'+(st.total||0));
						if(st.running){wsPingAllTimer=setTimeout(poll,2000);}
						else{btn.disabled=false;btn.textContent='⚡ Ping all / پینگ همه';wsRenderServers();
							wsMsg(fa?'تست پینگ همه تمام شد':'Ping all finished');}
					}).catch(function(e){btn.disabled=false;btn.textContent='⚡ Ping all / پینگ همه';wsMsg(String(e));});
				};
				poll();
			}).catch(function(e){btn.disabled=false;wsMsg(String(e));});
		};
		/* Floating button is a real toggle: first tap connects, second
		   tap disconnects. While Connecting an extra tap is ignored so
		   it cannot kill the chain Reza just started. Dragging is
		   suppressed in the floating-box code and never reaches here. */
		var wsConnectBtn = elById('ws-connect');
		if (wsConnectBtn) wsConnectBtn.onclick=function(){
			if (wsToggle.busy) return;
			if (wsToggle.connecting) {
				wsToggle.busy = true; paintWsToggle();
				wsMsg('Cancelling… / در حال لغو اتصال…');
				ctl(['stop']).then(function(o){ wsToggle.connected=false; wsToggle.connecting=false; wsToggle.busy=false; paintWsToggle(); wsMsg(String(o)); if (typeof refreshStatus === 'function') refreshStatus(); }).catch(function(e){ wsToggle.busy=false; paintWsToggle(); wsMsg(String(e)); });
				return;
			}
			if (wsToggle.connected) {
				wsToggle.busy = true; paintWsToggle();
				wsMsg('Disconnecting Windscribe… / در حال قطع اتصال…');
				ctl(['stop']).then(function(o){
					wsToggle.connected = false; wsToggle.busy = false;
					paintWsToggle(); wsMsg(String(o)); wsLoad();
					if (typeof refreshStatus === 'function') refreshStatus();
				}).catch(function(e){
					wsToggle.busy = false; paintWsToggle(); wsMsg(String(e));
				});
				return;
			}
			wsToggle.connecting = true; paintWsToggle();
			wsSaveSettings().then(function(){return ctl(['set-main','dashboard_engine','windscribe']);})
			.then(function(){wsMsg('Connecting Windscribe…');return ctl(['engine-connect-bg','windscribe']);})
			.then(function(o){wsMsg(String(o));if (typeof refreshStatus === 'function') refreshStatus();})
			.catch(function(e){wsToggle.connecting=false;paintWsToggle();wsMsg(String(e));});};
		paintWsToggle();
		var wsDiscBtn=elById('ws-disconnect');if(wsDiscBtn)wsDiscBtn.onclick=function(){ctl(['stop']).then(function(o){wsToggle.connected=false;wsToggle.connecting=false;wsToggle.busy=false;paintWsToggle();wsMsg(String(o));wsLoad();if(typeof refreshStatus==='function')refreshStatus();});};
	})();
	
/* nrc-extra-engines-v111: real config pages for the new engines. */
(function(){
var DESC={
 lantern:{t:'Lantern / فانوس',ph:'server=auto\nsmart_routing=0\nad_block=1\ncountry=',note:'خالی = خودکار. server=نام سرور از لیست، smart_routing=1 یعنی سایت‌های بدون فیلتر مستقیم بروند (پیش‌فرض خاموش روی روتر)، ad_block=1 تبلیغات را می‌بندد.'},
 nordvpn:{t:'NordVPN',ph:'Access Token',note:'فقط Access Token حساب Nord را بزنید؛ بعد از ذخیره، منوی NordLynx می‌آید.'},
 amneziawg:{t:'AmneziaWG',ph:'[Interface]\nPrivateKey=...\nJc=...\n[Peer]\nPublicKey=...\nEndpoint=...',note:'فایل .conf کامل AmneziaWG با پارامترهای Jc/Jmin/Jmax/S1/S2/H1-H4.'},
 anytls:{t:'AnyTLS',ph:'anytls://password@host:port?sni=...#name',note:'لینک anytls:// کامل.'},
 'xhttp-reality':{t:'XHTTP + REALITY',ph:'vless://uuid@host:443?type=xhttp&security=reality&pbk=...&sid=...&sni=...#name',note:'لینک VLESS با type=xhttp و security=reality.'},
 geph:{t:'Geph',ph:'secret عددی Geph\nexit=auto',note:'secret عددی (۱۶ تا ۴۰ رقم) یا username=/password=. exit=auto یا کد کشور مثل DE.'},
 proton:{t:'Proton VPN',ph:'[Interface]\nPrivateKey=...\n[Peer]\nPublicKey=...\nEndpoint=...',note:'WireGuard .conf از داشبورد Proton.'},
 outline:{t:'Outline',ph:'ss://...#name',note:'کلید دسترسی Outline با ss:// یا ssconf://.'},
 openconnect:{t:'OpenConnect',ph:'server=vpn.example.com\nprotocol=anyconnect\nusername=\npassword=\nauthgroup=',note:'protocol: anyconnect/gp/pulse/nc/f5/fortinet/array. servercert=pin اختیاری.'},
 openvpn:{t:'OpenVPN',ph:'client\ndev tun\nproto udp\nremote host 1194\n<ca>…</ca>',note:'فایل .ovpn کامل؛ اگر نام کاربری/رمز لازم است دو خط username= و password= به آخرش اضافه کن.'},
 ikev2:{t:'IKEv2',ph:'server=vpn.example.com\nusername=\npassword=\nremote_id=',note:'EAP-MSCHAPv2 با username/password یا psk= برای کلید مشترک.'}
};
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function pageHtml(id){
 var d=DESC[id];
 if(id==='nordvpn')return '<div class="page" data-page="eng-nordvpn" id="page-eng-nordvpn"></div>';
 return '<div class="page" data-page="eng-'+id+'" id="page-eng-'+id+'">'
 +'<div class="card"><div class="card-h">'+esc(d.t)+'</div><div class="card-b">'
 +'<div class="note" id="eng-'+id+'-status">…</div>'
 +'<textarea class="input" id="eng-'+id+'-cfg" rows="9" dir="ltr" placeholder="'+esc(d.ph)+'"></textarea>'
 +'<div class="note">'+esc(d.note)+'</div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
 +'<button class="btn" id="eng-'+id+'-save">ذخیره روی مودم</button>'
 +'<button class="btn primary" id="eng-'+id+'-connect">اتصال</button>'
 +'<button class="btn" id="eng-'+id+'-disconnect">قطع</button>'
 +'</div><div class="note" id="eng-'+id+'-msg"></div>'
 +'</div></div></div>';
}
function msg(id,t){var e=document.getElementById('eng-'+id+'-msg');if(e)e.textContent=t;}
function refreshStatus(id){
 ctl(['engine-config-status',id]).then(function(out){
  var st=document.getElementById('eng-'+id+'-status');if(!st)return;
  try{var j=JSON.parse(out);
   st.textContent=j.configured?('کانفیگ روی مودم ذخیره است ('+j.bytes+' بایت)؛ برای تعویض، کانفیگ جدید را بچسبانید.'):'هنوز کانفیگی ذخیره نشده.';
  }catch(e){st.textContent='وضعیت کانفیگ خوانده نشد.';}
 }).catch(function(){});
}
function saveCfg(id){
 var ta=document.getElementById('eng-'+id+'-cfg');
 var text=ta?ta.value.trim():'';
 if(!text){msg(id,'کانفیگ خالی است.');return Promise.resolve(false);}
 return fs.write('/tmp/narcic-engine.txt',text).then(function(){
  return ctl(['engine-config-save',id]);
 }).then(function(out){
  msg(id,String(out||'ذخیره شد').trim());
  if(ta)ta.value='';
  refreshStatus(id);
  return true;
 }).catch(function(e){msg(id,'ذخیره نشد: '+e);return false;});
}
function pollConnect(id,tries){
 if(tries<=0){msg(id,'اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j;try{j=JSON.parse(out);}catch(e){j={};}
  if(j.enabled&&j.engine===id&&j.connect_state==='ok'){msg(id,'متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){msg(id,'خطا: '+(j.connect_msg||'اتصال نشد'));return;}
  msg(id,'در حال اتصال… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollConnect(id,tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollConnect(id,tries-1);},3000);});
}
function wire(id){
 var sv=document.getElementById('eng-'+id+'-save');
 var cn=document.getElementById('eng-'+id+'-connect');
 var dc=document.getElementById('eng-'+id+'-disconnect');
 if(sv)sv.addEventListener('click',function(){saveCfg(id);});
 if(cn)cn.addEventListener('click',function(){
  var ta=document.getElementById('eng-'+id+'-cfg');
  var p=(ta&&ta.value.trim())?saveCfg(id):Promise.resolve(true);
  p.then(function(ok){if(!ok)return;
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value===id);});
   ctl(['engine-connect-bg',id]).then(function(){pollConnect(id,100);})
    .catch(function(e){msg(id,'شروع اتصال نشد: '+e);});
  });
 });
 if(dc)dc.addEventListener('click',function(){
  ctl(['stop']).then(function(){msg(id,'قطع شد؛ اینترنت مستقیم برگشت.');refreshStatus(id);});
 });
}
function ensurePages(){
 var host=document.querySelector('.nrc2 .content')||document.querySelector('.content')||document.querySelector('.nrc2')||document.body;
 Object.keys(DESC).forEach(function(id){
  if(!document.getElementById('page-eng-'+id)){
   var wrap=document.createElement('div');wrap.innerHTML=pageHtml(id);
   host.appendChild(wrap.firstChild);
   wire(id);
  }
 });
}
window.nrcExtraGear=function(id){
 if(!DESC[id])return false;
 ensurePages();
 Object.keys(DESC).forEach(function(k){
  var p=document.getElementById('page-eng-'+k);
  if(p)p.classList.toggle('on',k===id);
 });
 document.querySelectorAll('.page').forEach(function(pg){pg.classList.toggle('on',pg.getAttribute('data-page')==='eng-'+id);});var pt=document.getElementById('page-title');if(pt&&DESC[id])pt.textContent=DESC[id].t;document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.remove('on');});var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
 var p=document.getElementById('page-eng-'+id);
 if(p){p.classList.add('on');try{p.scrollIntoView();}catch(e){}}
 refreshStatus(id);
 return true;
};
})();

/* Clipboard auto-import (Reza 2026-12-30): paste any config, the
   router detects its type and saves it into its own section. */
(function(){
 if(document.getElementById('page-clipboard'))return;
 var nav=document.querySelector('.nav');
 if(nav&&!document.querySelector('[data-nav="clipboard"]')){
  var nb=document.createElement('button');nb.className='nav-btn';nb.setAttribute('data-nav','clipboard');
  nb.innerHTML='<svg class="ic"><use href="#i-plus"/></svg>افزودن از کلیپ‌بورد';
  var cf=document.querySelector('[data-nav="configs"]');
  if(cf&&cf.nextSibling)nav.insertBefore(nb,cf.nextSibling);else nav.appendChild(nb);
  nb.addEventListener('click',function(){
   document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('on',b===nb);});
   document.querySelectorAll('.page').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-page')==='clipboard');});
   var pt=document.getElementById('page-title');if(pt)pt.textContent='افزودن از کلیپ‌بورد';
   var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
  });
 }
 var content=document.querySelector('.content');if(!content)return;
 var page=document.createElement('section');page.className='page';page.id='page-clipboard';
 page.setAttribute('data-page','clipboard');
 page.innerHTML='<div class="card"><div class="card-h">افزودن از کلیپ‌بورد — شناسایی خودکار</div><div class="card-b">'
 +'<div class="note">هر کانفیگی را کپی کن و اینجا بزن؛ خودش تشخیص می‌دهد مال کدام بخش است و همان‌جا ذخیره می‌شود: OpenVPN، WireGuard، AmneziaWG، Xray (VLESS/VMess/Trojan/Shadowsocks)، Hysteria2، AnyTLS، XHTTP+REALITY، Outline، OpenConnect، IKEv2، لینک اشتراک و کانفیگ قفل‌شده NRG/ZSX (رمز فقط داخل پنل). اتصال فعلی قطع نمی‌شود.</div>'
 +'<textarea class="input" id="clip-text" rows="9" dir="ltr" placeholder="کانفیگ را اینجا بچسبان…"></textarea>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
 +'<button class="btn primary" id="clip-paste" type="button">خواندن از کلیپ‌بورد و افزودن</button>'
 +'<button class="btn" id="clip-add" type="button">افزودن متن بالا</button>'
 +'</div><div class="note" id="clip-msg" style="white-space:pre-wrap"></div>'
 +'</div></div>';
 content.appendChild(page);
 var ta=document.getElementById('clip-text'),msg=document.getElementById('clip-msg');
 function say(t){if(msg)msg.textContent=t;}
 function submit(text){
  text=String(text||'').trim();
  if(!text){say('اول کانفیگ را کپی کن یا در کادر بچسبان.');return;}
  say('در حال شناسایی و ذخیره…');
  fs.write('/tmp/narcic-clipboard.txt',text).then(function(){
   return ctl(['clipboard-import']);
  }).then(function(out){
   out=String(out||'ذخیره شد').trim();
   if(out.indexOf('NRG_PASSWORD_REQUIRED')===0){
    var nm=out.split(':').slice(1).join(':')||'Locked config';
    var key=window.prompt('کانفیگ قفل‌شده NRG «'+nm+'» — کلید/رمز را وارد کن (فقط داخل پنل مودم می‌ماند):','');
    if(!key){say('رمز وارد نشد؛ چیزی ذخیره نشد.');return;}
    say('در حال بازکردن کانفیگ قفل‌شده…');
    return fs.write('/tmp/narcic-nrg-key.txt',key).then(function(){return ctl(['nrg-unlock']);}).then(function(o2){
     say(String(o2||'ذخیره شد').trim()); if(ta)ta.value='';
    });
   }
   say(out);
   if(ta)ta.value='';
  }).catch(function(e){
   say(String((e&&e.message)||e).replace(/\s*\(exit=\d+\)\s*$/,''));
  });
 }
 var add=document.getElementById('clip-add');
 if(add)add.addEventListener('click',function(){submit(ta?ta.value:'');});
 var paste=document.getElementById('clip-paste');
 if(paste)paste.addEventListener('click',function(){
  if(navigator.clipboard&&navigator.clipboard.readText){
   navigator.clipboard.readText().then(function(t){
    if(t&&t.trim()){submit(t);}
    else{say('کلیپ‌بورد خالی است؛ کانفیگ را کپی کن یا در کادر بچسبان.');if(ta)ta.focus();}
   }).catch(function(){
    say('مرورگر اجازه خواندن کلیپ‌بورد نداد؛ کانفیگ را در کادر بالا بچسبان و «افزودن متن بالا» را بزن.');
    if(ta)ta.focus();
   });
  }else{
   say('مرورگر خواندن خودکار کلیپ‌بورد را پشتیبانی نمی‌کند؛ کانفیگ را در کادر بالا بچسبان و «افزودن متن بالا» را بزن.');
   if(ta)ta.focus();
  }
 });
})();

/* Central Servers page (Reza 2027-01-01): every engine's Add Profile
   gathered in ONE menu option named Servers, like Valid's
   NarcicGateway Servers -> Add. Real flows only: clipboard/QR/file/
   custom JSON go through narcic-ctl clipboard-import (auto-detect,
   current connection untouched); text-config engines save through
   engine-config-save; account engines open their real page/form.
   Valid-only tunnel types with no engine on this router are listed
   honestly as not-on-router instead of fake buttons. */
(function(){
 if(document.getElementById('page-servers'))return;
 var nav=document.querySelector('.nav');
 var content=document.querySelector('.content');
 if(!nav||!content)return;
 function escS(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
 function goPage(name){
  var btns=document.querySelectorAll('.nav-btn[data-nav="'+name+'"]');
  if(btns.length){btns[btns.length-1].click();if(btns.length>1)btns[0].click();return;}
  document.querySelectorAll('.page').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-page')===name);});
  document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-nav')===name);});
  var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
 }
 var TEXT_ENG=[
  ['ssh','SSH tunnel','host=\nport=22\nusername=\npassword=\nprivate_key_path=','موتور واقعی sing-box SSH؛ SOCKS محلی می‌سازد.'],
  ['dns','DNS tunnel','domain=\npublic_key=\nresolvers=8.8.8.8\ndns_transport=udp','dnstt؛ پروفایل + تست resolver. هسته native در ایمیج نیست.'],
  ['masterdns','MasterDNS','domains=\nencryption_key=\nresolvers=8.8.8.8','پروفایل + تست resolver. هسته native در ایمیج نیست.'],
  ['whitedns','WhiteDNS','domain=\nresolvers=8.8.8.8','StormDNS/CottenDNS؛ پروفایل + تست resolver.'],
  ['mhrv','MHRV Relay (Apps Script)','mode=apps_script\nscript_ids=\nauth_key=\nfront_domain=www.google.com','Apps Script به هسته native نیاز دارد؛ mode=direct واقعی تست می‌شود.'],
  ['sstp','SSTP','server=\nport=443\nusername=\npassword=','handshake واقعی SSTP؛ sstp-client در ایمیج نیست.'],
  ['sni-spoof','SNI Spoof','fake_sni=www.google.com\nclean_ip=\nmethod=split','SOCKS محلی با تکه‌تکه‌کردن ClientHello.'],
  ['proxy-chain','Proxy Chain','members=aether,socks5://host:port','زنجیره واقعی پروکسی‌ها با sing-box.'],
  ['cross-chain','Cross Chain','carrier=aether\nexit=socks5://host:port','حامل + خروجی، زنجیره واقعی sing-box.'],
  ['telegram','Telegram Proxy','server=\nport=443\nsecret=','رله محلی MTProto به پروکسی تلگرام.'],
  ['patt','Patt','targets=www.google.com\nports=443','اسکنر واقعی SNI/IP (TCP+TLS).'],
  ['lantern','Lantern / فانوس','server=auto\nsmart_routing=0\nad_block=1\ncountry=','خالی = خودکار؛ رایگان بدون حساب هم کار می‌کند.'],
  ['amneziawg','AmneziaWG','[Interface]\nPrivateKey=...\nJc=...\n[Peer]\nPublicKey=...\nEndpoint=...','فایل .conf کامل با Jc/Jmin/H1-H4.'],
  ['anytls','AnyTLS','anytls://password@host:port?sni=...#name','لینک anytls:// کامل.'],
  ['xhttp-reality','XHTTP + REALITY','vless://uuid@host:443?type=xhttp&security=reality&pbk=...&sid=...&sni=...#name','لینک VLESS با type=xhttp و security=reality.'],
  ['geph','Geph','secret عددی Geph\nexit=auto','secret عددی یا username=/password=.'],
  ['proton','Proton VPN','[Interface]\nPrivateKey=...\n[Peer]\nPublicKey=...\nEndpoint=...','WireGuard .conf از داشبورد Proton.'],
  ['outline','Outline','ss://...#name','کلید ss:// یا ssconf://.'],
  ['openconnect','OpenConnect','server=vpn.example.com\nprotocol=anyconnect\nusername=\npassword=\nauthgroup=','protocol: anyconnect/gp/pulse/nc/f5/fortinet/array.'],
  ['openvpn','OpenVPN','client\ndev tun\nproto udp\nremote host 1194\n<ca>…</ca>','فایل .ovpn کامل؛ username=/password= در آخر فایل اگر لازم است.'],
  ['ikev2','IKEv2 / IPsec','server=vpn.example.com\nusername=\npassword=\nremote_id=','EAP-MSCHAPv2 یا psk=. توجه: اتصال داده IKEv2 روی کرنل فعلی مودم هنوز ثابت نشده.']
 ];
 var PAGE_ENG=[
  ['aether','Aether','پروفایل دستی: اسم، پروتکل، اسکن Endpoint، ویرایش و Carrier Profile','aether-add'],
  ['xray','Xray — Add manually','کانفیگ دستی VLESS/VMess/Trojan/Shadowsocks/Hysteria2','xray'],
  ['windscribe','Windscribe','حساب، انتخاب سرور/پروتکل، وارد کردن WireGuard .conf','windscribe'],
  ['nordvpn','NordVPN','Access Token و انتخاب کشور/سرور','nordvpn-page'],
  ['firefox','Firefox VPN','پروفایل و حساب Firefox، انتخاب لوکیشن','narcissus'],
  ['urnetwork','URnetwork','حساب و انتخاب کشور','urnetwork'],
  ['psiphon','Psiphon','داخل پروفایل Aether: زنجیره یا تنها، CDN/Direct','psiphon'],
  ['tor','Tor','داخل پروفایل Aether: زنجیره / Reverse / تنها','tor']
 ];
 var page=document.createElement('section');page.className='page';page.id='page-servers';
 page.setAttribute('data-page','servers');
 var addItems=[
  ['clipboard','Import from clipboard','وارد کردن از کلیپ‌بورد — تشخیص خودکار نوع کانفیگ'],
  ['qr-scan','Scan QR code','اسکن QR با دوربین'],
  ['qr-image','Scan QR from an image','اسکن QR از روی عکس'],
  ['file','From a file','از فایل .ovpn / .conf / .json / .txt'],
  ['xray','Add manually (Xray)','افزودن دستی کانفیگ Xray'],
  ['custom-json','Custom config (JSON)','کانفیگ سفارشی JSON هسته Xray/sing-box'],
  ['subscription','Subscription','لینک اشتراک Xray'],
  ['aether-add','Add Aether manually','پروفایل Aether: اسم، پروتکل، اسکن Endpoint'],
  ['tor','Add Tor','Tor داخل پروفایل Aether'],
  ['psiphon','Add Psiphon','Psiphon داخل پروفایل Aether'],
  ['openconnect','Add OpenConnect','AnyConnect/GlobalProtect/Pulse/Fortinet'],
  ['ikev2','Add IKEv2/IPsec','strongSwan EAP-MSCHAPv2/PSK'],
  ['ssh','Add SSH tunnel','SSH tunnel واقعی'],
  ['dns','Add DNS tunnel','dnstt'],
  ['masterdns','Add MasterDNS','MasterDNS'],
  ['whitedns','Add WhiteDNS','StormDNS / CottenDNS'],
  ['mhrv','Add MHRV Relay','Apps Script'],
  ['sstp','Add SSTP','SSTP'],
  ['sni-spoof','Add SNI Spoof','SNI Spoof'],
  ['proxy-chain','Add Proxy Chain','Proxy Chain'],
  ['cross-chain','Add Cross Chain','Cross Chain'],
  ['telegram','Add Telegram Proxy','Telegram Proxy'],
  ['patt','Add Patt','Patt SNI/IP scanner'],
  ['backup','Backup / Restore','پشتیبان رمزگذاری‌شده تنظیمات و حساب‌ها']
 ];
 page.innerHTML=
 '<div class="card"><div class="card-h"><div><h3>Servers / سرورها</h3>'
 +'<small>همه Add Profile همه موتورها یکجا — مثل Servers در NarcicGateway ولید؛ موتورها سر جایشان مانده‌اند و اتصال فعلی دست نمی‌خورد</small></div>'
 +'<button class="btn primary" id="srv-add-btn" type="button">+ Add / افزودن</button></div>'
 +'<div class="card-b">'
 +'<div id="srv-add-menu" style="display:none;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;margin-bottom:12px">'
 +addItems.map(function(a){return '<button class="btn" type="button" data-srv-add="'+a[0]+'" style="text-align:right;height:auto;padding:10px 12px"><b>'+escS(a[1])+'</b><div class="note">'+escS(a[2])+'</div></button>';}).join('')
 +'</div>'
 +'<div id="srv-import-box" style="display:none">'
 +'<textarea class="input" id="srv-import-text" rows="7" dir="ltr" placeholder="کانفیگ / JSON / لینک اشتراک را اینجا بچسبان…"></textarea>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
 +'<button class="btn primary" id="srv-import-go" type="button">افزودن و ذخیره روی مودم</button>'
 +'<label class="btn" style="cursor:pointer">انتخاب فایل<input type="file" id="srv-file" accept=".ovpn,.ovpn.txt,.conf,.json,.txt" style="display:none"></label>'
 +'<label class="btn" style="cursor:pointer">عکس QR<input type="file" id="srv-qr-file" accept="image/*" style="display:none"></label>'
 +'</div><video id="srv-qr-video" style="display:none;max-width:100%;border-radius:12px;margin-top:8px" playsinline muted></video>'
 +'</div>'
 +'<div class="note" id="srv-msg" style="white-space:pre-wrap;margin-top:8px"></div>'
 +'<h4>پروفایل‌های ذخیره‌شده</h4><div id="srv-saved"><div class="note">در حال خواندن از مودم…</div></div>'
 +'</div></div>'
 +'<div class="card"><div class="card-h"><div><h3>Add Profile همه موتورها</h3>'
 +'<small>فرم افزودن هر موتور همین‌جا؛ ذخیره واقعی روی مودم، بدون قطع اتصال فعلی</small></div></div>'
 +'<div class="card-b"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px">'
 +PAGE_ENG.map(function(e){return '<div style="border:1px solid var(--border,#ddd);border-radius:12px;padding:10px"><b>'+escS(e[1])+'</b><div class="note">'+escS(e[2])+'</div><button class="btn primary" type="button" data-srv-open="'+e[3]+'" style="margin-top:8px">+ Add Profile</button></div>';}).join('')
 +TEXT_ENG.map(function(e){return '<div style="border:1px solid var(--border,#ddd);border-radius:12px;padding:10px"><b>'+escS(e[1])+'</b> <span class="chip" id="srv-st-'+e[0]+'">…</span><div class="note">'+escS(e[3])+'</div><button class="btn primary" type="button" data-srv-form="'+e[0]+'" style="margin-top:8px">+ Add Profile</button><div id="srv-form-'+e[0]+'" style="display:none;margin-top:8px"><textarea class="input" id="srv-cfg-'+e[0]+'" rows="7" dir="ltr" placeholder="'+escS(e[2])+'"></textarea><button class="btn primary" type="button" data-srv-save="'+e[0]+'" style="margin-top:8px">ذخیره روی مودم</button></div></div>';}).join('')
 +'</div>'
 +'<p class="note" style="margin-top:12px">موتورهای SSH، SNI Spoof، Proxy Chain، Cross Chain، Telegram Proxy و Patt روی مودم واقعی اجرا می‌شوند؛ DNS/MasterDNS/WhiteDNS/MHRV Apps Script/SSTP پروفایل و تست واقعی دارند ولی هسته nativeشان در ایمیج نیست و اتصال جعلی نشان داده نمی‌شود. دکمه تست هر موتور نتیجه واقعی را نشان می‌دهد.</p>'
 +'</div></div>';
 content.appendChild(page);
 var nb=document.createElement('button');nb.className='nav-btn';nb.setAttribute('data-nav','servers');
 nb.innerHTML='<svg class="ic"><use href="#i-list"/></svg>Servers / سرورها';
 var db=nav.querySelector('[data-nav="dashboard"]');
 if(db&&db.nextSibling)nav.insertBefore(nb,db.nextSibling);else nav.appendChild(nb);
 function msg(t){var m=document.getElementById('srv-msg');if(m)m.textContent=t||'';}
 function loadSaved(){
  var box=document.getElementById('srv-saved');if(!box)return;
  ctl(['aether-profiles-json']).then(function(o){
   var j={};try{j=JSON.parse(o);}catch(e){}
   var ps=j.profiles||[];
   box.innerHTML=ps.map(function(p){
    return '<div class="eng-row"><div style="flex:1"><b>Aether · '+escS(p.name||p.id)+'</b>'
     +(p.id===j.selected?' <span class="chip">Carrier Profile انتخاب‌شده</span>':'')
     +'<div class="note" dir="ltr">'+escS(p.protocol||'')+' · '+(p.server?escS(p.server+':'+(p.port||'')):'endpoint خالی — در Aether اسکن کنید')+'</div></div>'
     +'<button class="btn sm" type="button" data-srv-aether-edit="'+escS(p.id)+'">Edit / ویرایش</button></div>';
   }).join('')||'<div class="note">پروفایل Aether نیست؛ + Add را بزنید.</div>';
   wireOpen(box);
   box.querySelectorAll('[data-srv-aether-edit]').forEach(function(b){
    b.addEventListener('click',function(){
     var id=b.getAttribute('data-srv-aether-edit');
     goPage('aether');
     setTimeout(function(){if(window.__nrcAeEditProfile)window.__nrcAeEditProfile(id);},60);
    });
   });
  }).catch(function(){box.innerHTML='<div class="note">لیست پروفایل‌ها خوانده نشد.</div>';});
  TEXT_ENG.forEach(function(e){
   ctl(['engine-config-status',e[0]]).then(function(o){
    var j={};try{j=JSON.parse(o);}catch(err){}
    var el=document.getElementById('srv-st-'+e[0]);
    if(el)el.textContent=j.configured?('پروفایل ذخیره است · '+j.bytes+' بایت'):'پروفایلی ذخیره نیست';
   }).catch(function(){});
  });
 }
 function openTarget(t){
  if(t==='aether-add'){goPage('aether');setTimeout(function(){var b=document.getElementById('ae-add-profile');if(b)b.click();},60);return;}
  if(t==='tor'||t==='psiphon'){
   goPage('aether');
   setTimeout(function(){
    var tick=document.getElementById(t==='tor'?'ae-tor-tick':'ae-psiphon-tick');
    var box=document.getElementById(t==='tor'?'ae-tor-box':'ae-psiphon-box');
    if(tick&&!tick.checked){tick.checked=true;tick.dispatchEvent(new Event('change'));}
    if(box){box.style.display='block';try{box.scrollIntoView({behavior:'smooth'});}catch(e){}}
   },80);return;
  }
  if(t==='urnetwork'){
   try{window.dispatchEvent(new CustomEvent('nrc-open-page',{detail:{page:'eng-urnetwork'}}));}catch(e){}
   return;
  }
  if(t==='nordvpn-page'){goPage('nordvpn');return;}
  if(t==='backup'){
   goPage('settings');
   setTimeout(function(){var b=document.getElementById('nrc-backup-btn');if(b)try{b.scrollIntoView({behavior:'smooth',block:'center'});}catch(e){}},120);
   return;
  }
  if(document.getElementById('srv-form-'+t)){
   var f=document.getElementById('srv-form-'+t);
   if(f){f.style.display='block';try{f.scrollIntoView({behavior:'smooth',block:'center'});}catch(e){}}
   return;
  }
  goPage(t);
 }
 function wireOpen(scope){
  (scope||page).querySelectorAll('[data-srv-open]').forEach(function(b){
   if(b.__srvWired)return;b.__srvWired=true;
   b.addEventListener('click',function(){openTarget(b.getAttribute('data-srv-open'));});
  });
 }
 function submitImport(text){
  text=String(text||'').trim();
  if(!text){msg('اول کانفیگ را بچسبان یا فایل/QR بده.');return;}
  msg('در حال شناسایی و ذخیره روی مودم…');
  fs.write('/tmp/narcic-clipboard.txt',text).then(function(){
   return ctl(['clipboard-import']);
  }).then(function(out){
   out=String(out||'ذخیره شد').trim();
   if(out.indexOf('NRG_PASSWORD_REQUIRED')===0){
    var nm=out.split(':').slice(1).join(':')||'Locked config';
    var key=window.prompt('کانفیگ قفل‌شده NRG «'+nm+'» — کلید/رمز را وارد کن (فقط داخل پنل مودم می‌ماند):','');
    if(!key){msg('رمز وارد نشد؛ چیزی ذخیره نشد.');return;}
    msg('در حال بازکردن کانفیگ قفل‌شده…');
    return fs.write('/tmp/narcic-nrg-key.txt',key).then(function(){return ctl(['nrg-unlock']);}).then(function(o2){
     msg(String(o2||'ذخیره شد').trim());
     var ta=document.getElementById('srv-import-text');if(ta)ta.value='';
     loadSaved();
    });
   }
   msg(out);
   var ta=document.getElementById('srv-import-text');if(ta)ta.value='';
   loadSaved();
  }).catch(function(e){
   msg(String((e&&e.message)||e).replace(/\s*\(exit=\d+\)\s*$/,''));
  });
 }
 function showImport(ph){
  var box=document.getElementById('srv-import-box');box.style.display='block';
  var ta=document.getElementById('srv-import-text');if(ph)ta.placeholder=ph;
  try{box.scrollIntoView({behavior:'smooth',block:'center'});}catch(e){}
  return ta;
 }
 var qrStream=null,qrTimer=null;
 function stopQr(){
  if(qrTimer){clearInterval(qrTimer);qrTimer=null;}
  if(qrStream){qrStream.getTracks().forEach(function(t){t.stop();});qrStream=null;}
  var v=document.getElementById('srv-qr-video');if(v)v.style.display='none';
 }
 function scanQr(){
  if(!window.BarcodeDetector||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
   msg('این مرورگر اسکن QR با دوربین را پشتیبانی نمی‌کند؛ «Scan QR from an image» یا چسباندن کانفیگ را استفاده کن.');
   showImport();return;
  }
  showImport();
  var det=new BarcodeDetector({formats:['qr_code']});
  var v=document.getElementById('srv-qr-video');
  navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(function(stream){
   qrStream=stream;v.srcObject=stream;v.style.display='block';v.play();
   msg('دوربین باز شد؛ QR را جلوی دوربین نگه دار…');
   qrTimer=setInterval(function(){
    det.detect(v).then(function(codes){
     if(codes&&codes.length&&codes[0].rawValue){stopQr();submitImport(codes[0].rawValue);}
    }).catch(function(){});
   },500);
  }).catch(function(e){msg('دوربین باز نشد: '+e+' — عکس QR یا چسباندن کانفیگ را استفاده کن.');});
 }
 nb.addEventListener('click',function(){
  document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('on',b===nb);});
  document.querySelectorAll('.page').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-page')==='servers');});
  var pt=document.getElementById('page-title');if(pt)pt.textContent='Servers / سرورها';
  var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
  loadSaved();
 });
 document.getElementById('srv-add-btn').addEventListener('click',function(){
  var m=document.getElementById('srv-add-menu');
  m.style.display=(m.style.display==='none'||!m.style.display)?'grid':'none';
 });
 page.querySelectorAll('[data-srv-add]').forEach(function(b){
  b.addEventListener('click',function(){
   var t=b.getAttribute('data-srv-add');
   document.getElementById('srv-add-menu').style.display='none';
   if(t==='clipboard'){
    if(navigator.clipboard&&navigator.clipboard.readText){
     navigator.clipboard.readText().then(function(txt){
      if(txt&&txt.trim())submitImport(txt);
      else{msg('کلیپ‌بورد خالی است؛ کانفیگ را در کادر بچسبان.');showImport().focus();}
     }).catch(function(){msg('مرورگر اجازه خواندن کلیپ‌بورد نداد؛ کانفیگ را در کادر بچسبان.');showImport().focus();});
    }else{msg('کانفیگ را در کادر بچسبان و افزودن را بزن.');showImport().focus();}
   }
   else if(t==='qr-scan')scanQr();
   else if(t==='qr-image'){showImport();document.getElementById('srv-qr-file').click();}
   else if(t==='file'){showImport();document.getElementById('srv-file').click();}
   else if(t==='custom-json')showImport('Paste an Xray / sing-box JSON config').focus();
   else if(t==='subscription')showImport('https://… لینک اشتراک').focus();
   else openTarget(t);
  });
 });
 document.getElementById('srv-import-go').addEventListener('click',function(){
  submitImport(document.getElementById('srv-import-text').value);
 });
 document.getElementById('srv-file').addEventListener('change',function(ev){
  var f=ev.target.files&&ev.target.files[0];if(!f)return;
  if(f.size>2097152){msg('فایل خیلی بزرگ است؛ چیزی ذخیره نشد.');return;}
  f.text().then(function(txt){submitImport(txt);}).catch(function(e){msg('خواندن فایل نشد: '+e);});
  ev.target.value='';
 });
 document.getElementById('srv-qr-file').addEventListener('change',function(ev){
  var f=ev.target.files&&ev.target.files[0];if(!f)return;
  ev.target.value='';
  if(!window.BarcodeDetector||!window.createImageBitmap){
   msg('این مرورگر خواندن QR از عکس را پشتیبانی نمی‌کند؛ متن کانفیگ را بچسبان.');return;
  }
  createImageBitmap(f).then(function(bmp){
   return new BarcodeDetector({formats:['qr_code']}).detect(bmp);
  }).then(function(codes){
   if(codes&&codes.length&&codes[0].rawValue)submitImport(codes[0].rawValue);
   else msg('در این عکس QR خوانا پیدا نشد؛ چیزی ذخیره نشد.');
  }).catch(function(e){msg('خواندن QR از عکس نشد: '+e);});
 });
 page.querySelectorAll('[data-srv-form]').forEach(function(b){
  b.addEventListener('click',function(){
   var f=document.getElementById('srv-form-'+b.getAttribute('data-srv-form'));
   if(f)f.style.display=(f.style.display==='none'||!f.style.display)?'block':'none';
  });
 });
 page.querySelectorAll('[data-srv-save]').forEach(function(b){
  b.addEventListener('click',function(){
   var id=b.getAttribute('data-srv-save');
   var ta=document.getElementById('srv-cfg-'+id);
   var text=ta?ta.value.trim():'';
   if(!text){msg(id+': کانفیگ خالی است؛ چیزی ذخیره نشد.');return;}
   b.disabled=true;msg('در حال ذخیره پروفایل '+id+' روی مودم…');
   fs.write('/tmp/narcic-engine.txt',text).then(function(){
    return ctl(['engine-config-save',id]);
   }).then(function(out){
    msg(String(out||'ذخیره شد').trim()+' (اتصال فعلی دست نخورد)');
    if(ta)ta.value='';
    loadSaved();
   }).catch(function(e){
    msg('ذخیره نشد: '+String((e&&e.message)||e).replace(/\s*\(exit=\d+\)\s*$/,''));
   }).then(function(){b.disabled=false;});
  });
 });
 page.querySelectorAll('[data-srv-test]').forEach(function(b){
  b.addEventListener('click',function(){
   var id=b.getAttribute('data-srv-test');b.disabled=true;msg('در حال تست واقعی '+id+'…');
   ctl(['extra-test',id]).then(function(out){msg(String(out||'').trim());})
   .catch(function(e){msg(String((e&&e.message)||e).replace(/\s*\(exit=\d+\)\s*$/,''));})
   .then(function(){b.disabled=false;loadSaved();});
  });
 });
 wireOpen(page);
 loadSaved();
})();

/* Muse Bridge page (under Settings) + live activity prototype 1 */
	(function(){
		if($('#nrc-bridge'))return;
		var nav=document.querySelector('.nav');
		if(nav&&!document.querySelector('[data-nav="bridge"]')){
			var nb=document.createElement('button');nb.className='nav-btn';nb.setAttribute('data-nav','bridge');
			nb.innerHTML='<svg class="ic"><use href="#i-activity"/></svg>Bridge';
			var sb=document.querySelector('[data-nav="settings"]');
			if(sb&&sb.nextSibling)nav.insertBefore(nb,sb.nextSibling);else nav.appendChild(nb);
			nb.addEventListener('click',function(){
				document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.toggle('on',b===nb);});
				document.querySelectorAll('.page').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-page')==='bridge');});
				var pt=$('#page-title');if(pt)pt.textContent='Bridge';
				var s2=$('#sidebar');if(s2)s2.classList.remove('open');
			});
		}
		var page=document.createElement('section');page.className='page';page.setAttribute('data-page','bridge');
		var content=document.querySelector('.content');if(!content)return;content.appendChild(page);
		var live=document.createElement('div');live.className='bridge-live';live.id='nrc-bridge-live';
		live.innerHTML='<div class="bridge-live-head"><span class="bridge-live-dot" id="bl-dot"></span>'
		+'<div><b id="bl-title">Muse از پل وصل است</b><small>Muse connected via Bridge</small></div></div>'
		+'<div class="bridge-live-bar"><i id="bl-bar"></i><em id="bl-knob"></em></div>'
		+'<div class="bridge-live-now"><b id="bl-now">الان: در حال بررسی…</b><small id="bl-now-en">Now: checking…</small></div>'
		+'<div class="bridge-live-since" id="bl-since"></div>'
		+'<div class="bridge-live-last"><span id="bl-last-en"></span><b id="bl-last"></b></div>'
		+'<div class="bridge-live-traffic" id="bl-traffic" dir="rtl" style="margin-top:8px;font-size:14px"></div>';
		page.appendChild(live);
		var card=document.createElement('div');card.className='card';card.id='nrc-bridge';
		card.innerHTML='<div class="card-h"><div><h3>پل Muse (Muse Bridge)</h3><small>Tailscale — Muse خودش به روتر وصل می‌شود و بررسی می‌کند</small></div></div>'
		+'<div class="card-b"><p class="note">پیش‌فرض خاموش است و هیچ پورت ورودی به اینترنت باز نمی‌شود؛ روتر خودش به شبکه خصوصی Tailscale وصل می‌شود. تنها کاری که تو می‌کنی: در Tailscale برو Settings → Keys → Generate auth key (نه API access token؛ Reusable روشن، Ephemeral خاموش) و کلید را اینجا بچسبان؛ از خود کلید عکس نفرست؛ کلید فقط روی روتر می‌ماند و در لاگ نوشته نمی‌شود.</p>'
		+'<div class="log-btns"><input class="input" id="nrc-bridge-key" type="password" placeholder="Tailscale Auth Key (فقط روی روتر)" autocomplete="off">'
		+'<button class="btn sm" id="nrc-bridge-eye" type="button">نمایش</button>'
		+'<button class="btn sm" id="nrc-bridge-up" type="button">فعال‌کردن پل</button></div>'
		+'<p class="note" id="nrc-bridge-keylen">کلید ذخیره‌شده روی روتر: در حال بررسی…</p><div class="log-btns">'
		+'<button class="btn sm" id="nrc-bridge-down" type="button">قطع پل</button></div>'
		+'<p class="note" id="nrc-bridge-status">وضعیت پل: در حال بررسی…</p>'
		+'<label class="note" style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" id="nrc-bridge-via-vpn"> عبور پل از VPN (روشن: پل از هر VPN فعلی مودم می‌رود؛ خاموش: حالت معمولی/مستقیم)</label>'
		+'<p class="note" id="nrc-bridge-via-vpn-note">حالت پل: در حال بررسی…</p>'
		+'<div class="log-btns"><button class="btn sm" id="nrc-bridge-qr-btn" type="button">ساخت QR اتصال Muse</button>'
		+'<button class="btn sm" id="nrc-bridge-revoke" type="button">باطل‌کردن QR</button></div>'
		+'<div id="nrc-bridge-qr"></div></div>';
		page.appendChild(card);
		var bridgeKeyStored=false;
		/* v1.0.79 no-flicker: write DOM only when value actually changed.
		   Every textContent write triggered the i18n MutationObserver to
		   re-walk the whole page 120ms later = texts jumping frame by frame. */
		function setT(el,v){if(el&&el.textContent!==v)el.textContent=v;}
		function st(){ctl(['bridge-status']).then(function(o){setT($('#nrc-bridge-status'),'وضعیت پل: '+String(o).trim());var k=/کلید پل: روی روتر ذخیره است/.test(o);if(k!==bridgeKeyStored){bridgeKeyStored=k;if(!keyIn.value)showLen();}}).catch(function(){});}
		var lastPct=-1,lastOn=null;
		function act(){ctl(['bridge-activity']).then(function(o){
			var p=String(o).trim().split('|');
			var on=p[0]==='1';
			var dot=$('#bl-dot'),bar=$('#bl-bar'),knob=$('#bl-knob');
			if(on!==lastOn){lastOn=on;if(dot)dot.className='bridge-live-dot'+(on?' on':'');}
			setT($('#bl-title'),on?'Muse از پل وصل است':'Muse از پل وصل نیست');
			setT($('#bl-now'),'الان: '+(p[1]||'—'));
			setT($('#bl-now-en'),'Now: '+(p[2]||'—'));
			setT($('#bl-since'),p[3]||'');
			setT($('#bl-last'),p[4]?'آخرین کار: '+p[4]:'');
			setT($('#bl-last-en'),p[5]?'Last: '+p[5]:'');
			var pct=parseInt(p[6],10); if(!(pct>=0)) pct=0;
			var fmtB=function(n){n=parseInt(n,10)||0; if(n>=1048576)return (n/1048576).toFixed(2)+' MB'; if(n>=1024)return (n/1024).toFixed(1)+' KB'; return n+' B';};
			setT($('#bl-traffic'),'مصرف اینترنت جلسه Bridge (جدا از LAN): دانلود '+fmtB(p[7])+' · آپلود '+fmtB(p[8])+' · جمع '+fmtB(p[9]));
			if(pct!==lastPct){lastPct=pct;if(bar)bar.style.width=pct+'%';if(knob)knob.style.insetInlineStart='calc('+pct+'% - 9px)';}
		}).catch(function(){});}
		act();setInterval(act,3000);
		var keyIn=$('#nrc-bridge-key'),keyLen=$('#nrc-bridge-keylen');
		function showLen(){var n=keyIn.value.replace(/\s+/g,'').length;setT(keyLen,n?('طول کلید تازه: '+n+' (کلید کامل حدود ۶۰ حرف است)'+(n<55?' — ناقص است، کامل کپی کن':'')):(bridgeKeyStored?'کلید پل روی روتر ذخیره است؛ این کادر خالی بماند همان کلید می‌ماند':'کلیدی روی روتر ذخیره نشده است'))}
		keyIn.addEventListener('input',showLen);keyIn.addEventListener('paste',function(){setTimeout(showLen,50);});
		st();setInterval(st,10000);
		$('#nrc-bridge-eye').onclick=function(){keyIn.type=keyIn.type==='password'?'text':'password';this.textContent=keyIn.type==='password'?'نمایش':'پنهان';};
		var viaVpn=$('#nrc-bridge-via-vpn'),viaNote=$('#nrc-bridge-via-vpn-note');
		function viaShow(on){viaVpn.checked=!!on;setT(viaNote,on?'حالت پل: عبور از VPN روشن است؛ فقط وقتی VPN مودم فعال است پل از همان VPN می‌رود':'حالت پل: معمولی/مستقیم؛ عبور از VPN خاموش است');}
		ctl(['bridge-via-vpn-get']).then(function(o){viaShow((o||'').trim()!=='0');}).catch(function(){viaShow(true);});
		viaVpn.onchange=function(){var on=viaVpn.checked;viaVpn.disabled=true;ctl(['bridge-via-vpn-set',on?'1':'0']).then(function(o){viaShow(on);Toast.show(root,o);st();}).catch(function(e){viaShow(!on);Toast.show(root,e.message,true);}).then(function(){viaVpn.disabled=false;});};
		$('#nrc-bridge-up').onclick=function(){var k=$('#nrc-bridge-key').value.replace(/\s+/g,'');
			if(!k){fs.write('/tmp/narcic-bridge-key.txt','').then(function(){return ctl(['bridge-up']);}).then(function(o){Toast.show(root,o);st();}).catch(function(e){Toast.show(root,e.message,true);st();});return;}
			if(k.indexOf('tskey-api-')===0){Toast.show(root,'این API access token است، نه Auth Key. Settings → Keys → Generate auth key',true);return;}
			if(k.indexOf('tskey-auth-')!==0||k.indexOf('CNTRL-')<0||k.length<55){Toast.show(root,'کلید ناقص است (طول '+k.length+'، کامل حدود ۶۰ حرف)؛ با دکمه کپی Tailscale کامل بچسبان',true);return;}
			fs.write('/tmp/narcic-bridge-key.txt',k).then(function(){return ctl(['bridge-up']);})
			.then(function(o){$('#nrc-bridge-key').value='';showLen();Toast.show(root,o);st();})
			.catch(function(e){Toast.show(root,e.message,true);st();});};
		$('#nrc-bridge-qr-btn').onclick=function(){var btn=this;btn.disabled=true;btn.textContent='در حال ساخت QR…';$('#nrc-bridge-qr').innerHTML='<p class="note">در حال ساخت QR…</p>';ctl(['bridge-qr']).then(function(o){btn.disabled=false;btn.textContent='ساخت QR اتصال Muse';
			var p=o.split('|');
			if(!p[3]||p[3].length<200){$('#nrc-bridge-qr').innerHTML='<p class="note">ساخت QR نشد؛ لاگ را ببین</p>';return;}
			var mime=p[0]==='png'?'image/png':'image/svg+xml';
			$('#nrc-bridge-qr').innerHTML='<div dir="ltr" style="text-align:center;max-width:100%;overflow:hidden"><img alt="QR پل Muse" style="width:220px;max-width:90%;height:auto;background:#fff;padding:8px" src="data:'+mime+';base64,'+p[3]+'"></div>'
			+'<p class="note" style="word-break:break-word;overflow-wrap:anywhere">کد جفت‌سازی (معتبر تا وقتی خودت باطلش کنی یا پل را خاموش کنی): <b dir="ltr" style="unicode-bidi:isolate">'+esc(p[1])+'</b> · وضعیت: در انتظار اتصال Muse · فقط عکس QR را در چت برای Muse بفرست</p>';st();})
			.catch(function(e){btn.disabled=false;btn.textContent='ساخت QR اتصال Muse';$('#nrc-bridge-qr').innerHTML='<p class="note">ساخت QR نشد: '+esc(e.message)+'</p>';Toast.show(root,e.message,true);});};
		$('#nrc-bridge-revoke').onclick=function(){ctl(['bridge-revoke']).then(function(o){$('#nrc-bridge-qr').innerHTML='';Toast.show(root,o);st();});};
		$('#nrc-bridge-down').onclick=function(){ctl(['bridge-down']).then(function(o){Toast.show(root,o);st();});};
	})();

	/* ---------- Import (nrc1 / nrc2) ---------- */
	function submitImport(prefix, btn) {
		var text = ($('#' + prefix + '-import') || {}).value || '';
		var name = (($('#' + prefix + '-name') || {}).value || '').trim();
		var provider = ($('#' + prefix + '-provider') || {}).value || 'auto';
		var aether = !!($('#' + prefix + '-aether') || {}).checked;
		text = text.trim();
		if (!text) {
			logPanel('ERROR', 'panel-import', 'افزودن کانفیگ با متن خالی زده شد');
			Toast.show(root, T.emptyConfig, true); return;
		}
		logPanel('INFO', 'panel-import', 'افزودن کانفیگ: provider=' + provider +
			' aether=' + (aether ? '1' : '0') + ' طول=' + text.length +
			' حرف (متن/لینک در لاگ نوشته نمی‌شود)');
		run(root, btn, function() {
			return NarcicAPI.addConfig(text, name, provider, aether);
		}, T.added, true).catch(function() {});
	}

	/* ---------- Providers ---------- */
	function submitProvider(id, btn) {
		var user = (($('#' + id + '-user') || {}).value || '').trim();
		var pass = ($('#' + id + '-pass') || {}).value || '';
		var server = ((($('#' + id + '-custom') || {}).value || '').trim()) ||
			(($('#' + id + '-server') || {}).value || '');
		var aether = !!($('#' + id + '-aether') || {}).checked;
		var conf = ((($('#' + id + '-import') || {}).value || '')).trim();
		logPanel('INFO', 'panel-provider', 'ذخیره و اتصال ' + id + ': server=' + server +
			' aether=' + (aether ? '1' : '0') + ' کانفیگ=' + (conf ? 'داده‌شد' : 'ندارد') +
			' رمز=' + (pass ? 'دارد' : 'ندارد') + ' (مقادیر ثبت نمی‌شوند)');
		if (!conf && id !== 'nordvpn') {
			logPanel('ERROR', 'panel-provider', id + ': فایل کانفیگ داده نشده بود');
			warnNote(root, id, T.needConfig); Toast.show(root, T.needConfig, true); return;
		}
		if (!conf && id === 'nordvpn' && !user) {
			logPanel('ERROR', 'panel-provider', 'nordvpn: نام کاربری و فایل کانفیگ هر دو خالی بودند');
			warnNote(root, id, T.needNord); Toast.show(root, T.needNord, true); return;
		}
		warnNote(root, id, '');
		run(root, btn, function() {
			return NarcicAPI.saveProvider(id, { user: user, pass: pass, server: server, aether: aether })
				.then(function() {
					if (conf) return NarcicAPI.addConfig(conf, '', id, aether);
					return NarcicAPI.providerConnect(id);
				});
		}, T.savedConnected, true).catch(function() {});
	}
	function ffNote(msg) {
		var n = $('#narcissus-login-note');
		if (n) n.textContent = msg || '';
	}
	/* Firefox two-step: step 1 sends the FxA code (email/TOTP),
	   step 2 verifies it and connects. Password/code never logged. */
	function submitFirefoxStart(btn) {
		var user = (($('#narcissus-user') || {}).value || '').trim();
		var passEl = $('#narcissus-pass');
		var pass = passEl ? passEl.value : '';
		var server = ($('#narcissus-server') || {}).value || 'auto';
		var aether = !!($('#narcissus-aether') || {}).checked;
		logPanel('INFO', 'panel-firefox', 'مرحلهٔ اول ورود Firefox (ارسال کد): server=' + server +
			' aether=' + (aether ? '1' : '0') + ' رمز=' + (pass ? 'دارد' : 'ندارد') +
			' (ایمیل/رمز در لاگ نوشته نمی‌شود)');
		var err = Validate.email(user);
		if (err || !pass) {
			var msg = err || 'رمز عبور Firefox را بزنید.';
			logPanel('ERROR', 'panel-firefox', 'Firefox: ' + (err ? 'ایمیل درست زده نشده بود' : 'رمز خالی بود'));
			ffNote(msg); Toast.show(root, msg, true); return;
		}
		warnNote(root, 'narcissus', '');
		ffNote('در حال ارسال کد…');
		run(root, btn, function() {
			return NarcicAPI.firefoxLoginStart(
				{ user: user, pass: pass, server: server, aether: aether });
		}, null, false).then(function(out) {
			if (passEl) passEl.value = '';
			ffNote(out);
			logPanel('INFO', 'panel-firefox', 'مرحلهٔ اول ورود Firefox انجام شد؛ منتظر کد مرحلهٔ دوم');
			var codeEl = $('#narcissus-code'); if (codeEl) codeEl.focus();
		}).catch(function(e) {
			if (passEl) passEl.value = '';
			ffNote(e.message || T.failed);
		});
	}
	function submitFirefoxVerify(btn) {
		var codeEl = $('#narcissus-code');
		var code = codeEl ? codeEl.value.trim() : '';
		logPanel('INFO', 'panel-firefox', 'مرحلهٔ دوم ورود Firefox (تأیید کد): کد=' +
			(code ? 'داده‌شد' : 'ندارد') + ' (مقدار کد در لاگ نوشته نمی‌شود)');
		if (!code) {
			ffNote('کد تأیید را بزنید.'); Toast.show(root, 'کد تأیید را بزنید.', true); return;
		}
		ffNote('در حال بررسی کد و اتصال…');
		run(root, btn, function() {
			return NarcicAPI.firefoxLoginVerify(code);
		}, null, true).then(function(out) {
			if (codeEl) codeEl.value = '';
			ffNote(out);
			logPanel('INFO', 'panel-firefox', 'کد Firefox تأیید و اتصال انجام شد');
		}).catch(function(e) {
			if (codeEl) codeEl.value = '';
			ffNote(e.message || T.failed);
		});
	}
	function submitFirefoxResend(btn) {
		logPanel('INFO', 'panel-firefox', 'ارسال دوبارهٔ کد Firefox زده شد');
		run(root, btn, function() {
			return NarcicAPI.firefoxLoginResend();
		}, null, false).then(function(out) {
			ffNote(out);
		}).catch(function(e) {
			ffNote(e.message || T.failed);
		});
	}
	/* ---------- Windscribe API fetch + captcha slider ---------- */
	var wsCap = null; /* {creds, natW, natH, pieceW, top, x, trail} */
	function wsClearSecrets() {
		['#windscribe-code', '#windscribe-authhash'].forEach(function(sel) {
			var el = $(sel); if (el) el.value = '';
		});
	}
	function doWindscribeFetch(btn, creds, solution, trail) {
		logPanel('INFO', 'panel-windscribe', 'گرفتن کانفیگ Windscribe از API: server=' +
			(creds.server || 'خودکار') + ' aether=' + (creds.aether ? '1' : '0') +
			' روش=' + (creds.authhash ? 'authHash' : (solution ? 'ورود+کپچا' : 'نشست ذخیره‌شده')) +
			' (رمز/کد/authHash در لاگ نوشته نمی‌شود)');
		return run(root, btn, function() {
			return NarcicAPI.windscribeFetch({
				user: creds.user, pass: creds.pass, code: creds.code,
				server: creds.server, aether: creds.aether,
				solution: solution || '', trail: trail || '',
				authhash: creds.authhash
			});
		}, null, true).then(function() {
			wsClearSecrets();
			var box = $('#windscribe-captcha'); if (box) box.style.display = 'none';
			wsCap = null;
		}).catch(function() { wsClearSecrets(); });
	}
	function showWindscribeCaptcha(btn, creds, cap) {
		var box = $('#windscribe-captcha'), stage = $('#windscribe-captcha-stage'),
			bg = $('#windscribe-captcha-bg'), piece = $('#windscribe-captcha-piece'),
			track = $('#windscribe-captcha-track'), handle = $('#windscribe-captcha-handle');
		if (!box || !stage || !bg || !piece || !track || !handle) return;
		wsCap = { creds: creds, btn: btn, top: +cap.top || 0, x: 0,
			trail: [], natW: 700, natH: 400, pieceW: 240, dragging: false, moved: 0 };
		box.style.display = '';
		bg.onload = function() {
			if (!wsCap) return;
			wsCap.natW = bg.naturalWidth || 700;
			wsCap.natH = bg.naturalHeight || 400;
			stage.style.aspectRatio = wsCap.natW + ' / ' + wsCap.natH;
			wsCapLayout();
		};
		piece.onload = function() {
			if (!wsCap) return;
			wsCap.pieceW = piece.naturalWidth || 240;
			wsCapLayout();
		};
		bg.src = 'data:image/png;base64,' + cap.background;
		piece.src = 'data:image/png;base64,' + cap.slider;
		wsCapLayout();
		box.scrollIntoView({ behavior: 'smooth', block: 'center' });
		logPanel('INFO', 'panel-windscribe', 'کپچای لغزنده Windscribe نشان داده شد');
	}
	function wsCapLayout() {
		if (!wsCap) return;
		var stage = $('#windscribe-captcha-stage'), piece = $('#windscribe-captcha-piece'),
			track = $('#windscribe-captcha-track'), handle = $('#windscribe-captcha-handle');
		if (!stage || !piece || !track || !handle) return;
		var scale = stage.clientWidth / wsCap.natW;
		var maxX = Math.max(0, wsCap.natW - wsCap.pieceW);
		wsCap.x = Math.max(0, Math.min(maxX, wsCap.x));
		piece.style.width = (wsCap.pieceW * scale) + 'px';
		piece.style.left = (wsCap.x * scale) + 'px';
		piece.style.top = (wsCap.top * scale) + 'px';
		var frac = maxX ? wsCap.x / maxX : 0;
		handle.style.left = (frac * (track.clientWidth - handle.offsetWidth)) + 'px';
		handle.setAttribute('aria-valuenow', String(Math.round(wsCap.x)));
	}
	function wsCapRecord(clientY) {
		if (!wsCap) return;
		var stage = $('#windscribe-captcha-stage');
		var scale = stage && stage.clientWidth ? wsCap.natW / stage.clientWidth : 1;
		var rect = stage ? stage.getBoundingClientRect() : { top: 0 };
		var y = Math.round(Math.max(0, Math.min(wsCap.natH, (clientY - rect.top) * scale)));
		var last = wsCap.trail[wsCap.trail.length - 1];
		if (!last || Math.abs(last.x - wsCap.x) >= 2 || Math.abs(last.y - y) >= 4)
			wsCap.trail.push({ x: Math.round(wsCap.x), y: y });
	}
	function wsCapSubmit() {
		if (!wsCap) return;
		var pts = wsCap.trail.slice();
		if (!pts.length || pts[pts.length - 1].x !== Math.round(wsCap.x))
			pts.push({ x: Math.round(wsCap.x), y: Math.round(wsCap.top) });
		if (pts.length > 50) { /* downsample, keep first + last */
			var slim = [];
			for (var i = 0; i < 50; i++)
				slim.push(pts[Math.round(i * (pts.length - 1) / 49)]);
			pts = slim;
		}
		var trail = JSON.stringify({
			x: pts.map(function(p) { return p.x; }),
			y: pts.map(function(p) { return p.y; })
		});
		var btn = wsCap.btn, creds = wsCap.creds, sol = String(Math.round(wsCap.x));
		logPanel('INFO', 'panel-windscribe', 'کپچا رها شد و برای گرفتن کانفیگ فرستاده شد');
		doWindscribeFetch(btn, creds, sol, trail);
	}
	(function bindCaptcha() {
		var track = $('#windscribe-captcha-track'), handle = $('#windscribe-captcha-handle');
		if (!track || !handle) return;
		function setFromClientX(clientX) {
			var rect = track.getBoundingClientRect();
			var span = Math.max(1, rect.width - handle.offsetWidth);
			var frac = Math.max(0, Math.min(1,
				(clientX - rect.left - handle.offsetWidth / 2) / span));
			wsCap.x = frac * Math.max(0, wsCap.natW - wsCap.pieceW);
			wsCapLayout();
		}
		handle.addEventListener('pointerdown', function(ev) {
			if (!wsCap) return;
			wsCap.dragging = true; wsCap.moved = 0; wsCap.trail = [];
			handle.setPointerCapture(ev.pointerId);
			wsCapRecord(ev.clientY);
			ev.preventDefault();
		});
		handle.addEventListener('pointermove', function(ev) {
			if (!wsCap || !wsCap.dragging) return;
			var before = wsCap.x;
			setFromClientX(ev.clientX);
			wsCap.moved += Math.abs(wsCap.x - before);
			wsCapRecord(ev.clientY);
		});
		function release(ev) {
			if (!wsCap || !wsCap.dragging) return;
			wsCap.dragging = false;
			wsCapRecord(ev.clientY);
			if (wsCap.moved < 3) {
				Toast.show(root, 'دستگیره را بکشید تا قطعه روی جای خالی بنشیند، بعد رها کنید', true);
				return;
			}
			wsCapSubmit();
		}
		handle.addEventListener('pointerup', release);
		handle.addEventListener('pointercancel', function() {
			if (wsCap) wsCap.dragging = false;
		});
		handle.addEventListener('keydown', function(ev) {
			if (!wsCap) return;
			if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
				wsCap.x += (ev.key === 'ArrowRight' ? 5 : -5);
				wsCapLayout();
				wsCap.trail.push({ x: Math.round(wsCap.x), y: Math.round(wsCap.top) });
				ev.preventDefault();
			} else if (ev.key === 'Enter') {
				wsCapSubmit(); ev.preventDefault();
			}
		});
		window.addEventListener('resize', wsCapLayout);
	})();
	function submitWindscribeApi(btn) {
		if (DEMO) {
			logPanel('INFO', 'panel-windscribe', 'گرفتن کانفیگ Windscribe در حالت نمایشی زده شد');
			Toast.show(root, 'حالت نمایشی است؛ گرفتن کانفیگ Windscribe فقط روی روتر کار می‌کند', true);
			return;
		}
		var creds = {
			user: (($('#windscribe-user') || {}).value || '').trim(),
			pass: ($('#windscribe-pass') || {}).value || '',
			code: (($('#windscribe-code') || {}).value || '').trim(),
			server: ((($('#windscribe-custom') || {}).value || '').trim()) ||
				(($('#windscribe-server') || {}).value || ''),
			aether: !!($('#windscribe-aether') || {}).checked,
			authhash: (($('#windscribe-authhash') || {}).value || '').trim()
		};
		warnNote(root, 'windscribe', '');
		if (creds.authhash || !(creds.user && creds.pass)) {
			/* Pasted authHash (captcha-free) or stored session on router. */
			doWindscribeFetch(btn, creds, '', '');
			return;
		}
		btn.disabled = true;
		var old = btn.innerHTML;
		btn.textContent = 'در حال گرفتن کپچا…';
		logPanel('INFO', 'panel-windscribe', 'کپچای Windscribe درخواست شد');
		NarcicAPI.windscribeCaptcha().then(function(cap) {
			btn.disabled = false; btn.innerHTML = old;
			if (!cap || !cap.background || !cap.slider) {
				doWindscribeFetch(btn, creds, '', '');
				return;
			}
			showWindscribeCaptcha(btn, creds, cap);
		}).catch(function(e) {
			btn.disabled = false; btn.innerHTML = old;
			logPanel('ERROR', 'panel-windscribe', 'گرفتن کپچا نشد: ' + (e.message || T.failed));
			Toast.show(root, e.message || T.failed, true);
		});
	}


	/* ---------- Update (Settings only) ---------- */
	var updatePoll = null;
	function setUpdateProgress(stage, pct) {
		pct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
		var box = $('#narcic-update-progress'), bar = $('#narcic-update-bar'),
			wrap = $('#narcic-update-bar-wrap'), label = $('#narcic-update-stage'),
			pctEl = $('#narcic-update-pct');
		if (!box || !bar) return pct;
		box.hidden = false;
		bar.style.width = pct + '%';
		if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
		if (label) label.textContent = stage;
		if (pctEl) pctEl.textContent = pct + '%';
		return pct;
	}
	function showUpdateStatus(st) {
		st = String(st || '');
		var m = st.match(/^(downloading|checking|installing):([^:\s]+)(?::(\d+))?/);
		if (m) {
			var pct = m[3] == null ? (m[1] === 'checking' ? 100 : 0) : Number(m[3]);
			var stage = m[1] === 'downloading' ? 'در حال دانلود آپدیت…' :
				m[1] === 'checking' ? 'دانلود کامل شد؛ در حال بررسی فایل…' :
				'در حال نصب آپدیت… روتر ری‌استارت می‌شود';
			setUpdateProgress(stage, pct);
			return true;
		}
		if (/^idle:latest/.test(st)) { setUpdateProgress('آپدیت کامل شد', 100); return true; }
		if (/^error:/.test(st)) { setUpdateProgress('خطا در آپدیت؛ لاگ را ببینید', 0); return true; }
		return false;
	}
	function pollUpdate(btn, old) {
		if (updatePoll) clearInterval(updatePoll);
		var tries = 0, last = '';
		var tick = function() {
			NarcicAPI.call('updateStatus').then(function(st) {
				st = String(st || '');
				if (st && st !== last) { last = st; showUpdateStatus(st); }
				if (++tries > 450 || /error:|idle:latest/.test(st)) {
					clearInterval(updatePoll); updatePoll = null;
					if (btn) { btn.disabled = false; btn.innerHTML = old; }
					if (/error:/.test(st)) Toast.show(root, 'خطا در آپدیت؛ لاگ را ببینید', true);
				}
			}).catch(function() {
				/* Router may be rebooting during install: keep the green
				   bar at its last value instead of clearing it. */
				if (++tries > 450) { clearInterval(updatePoll); updatePoll = null; }
			});
		};
		tick();
		updatePoll = setInterval(tick, 2000);
	}
	function doUpdate(btn) {
		logPanel('INFO', 'panel-update', 'دکمه بررسی و نصب آپدیت از GitHub در تنظیمات زده شد');
		btn.disabled = true;
		var old = btn.innerHTML;
		btn.textContent = T.updateChecking;
		setUpdateProgress('در حال بررسی آپدیت…', 0);
		NarcicAPI.call('updateCheck').then(function(out) {
			out = String(out || '');
			if (!out || out.indexOf('آخرین نسخه') >= 0) {
				setUpdateProgress(out || 'نسخه فعلی آخرین نسخه است', 100);
				Toast.show(root, out || 'نسخه فعلی آخرین نسخه است');
				btn.disabled = false; btn.innerHTML = old; return;
			}
			return confirmModal('آپدیت Narcic', out + T.updateConfirm, 'نصب آپدیت')
			.then(function(ok) {
			if (!ok) {
				logPanel('INFO', 'panel-update', 'نصب آپدیت توسط کاربر لغو شد');
				setUpdateProgress('نصب آپدیت لغو شد', 0);
				btn.disabled = false; btn.innerHTML = old; return;
			}
			logPanel('INFO', 'panel-update', 'نصب آپدیت تأیید شد: ' + out);
			btn.textContent = 'در حال دانلود آپدیت…';
			setUpdateProgress('در حال دانلود آپدیت…', 0);
			return NarcicAPI.call('updateApply').then(function(o) {
				Toast.show(root, String(o || 'دانلود آپدیت شروع شد…'));
				pollUpdate(btn, old);
			});
			});
		}).catch(function(e) {
			setUpdateProgress('خطا در آپدیت؛ لاگ را ببینید', 0);
			Toast.show(root, e.message || T.failed, true);
			btn.disabled = false; btn.innerHTML = old;
		});
	}
	/* Resume the green progress bar if the page reloads mid-update. */
	(function() {
		var btn = $('#narcic-update-btn');
		if (!btn || DEMO) return;
		NarcicAPI.call('updateStatus').then(function(st) {
			if (/^(downloading|checking|installing):/.test(String(st || ''))) {
				btn.disabled = true;
				pollUpdate(btn, btn.innerHTML);
			}
		}).catch(function() {});
	})();

	/* ---------- Upload buttons ---------- */
	$$('[data-file-for]').forEach(function(btn) {
		var target = btn.getAttribute('data-file-for');
		bindUpload(root, btn, target, function(text, fname) {
			logPanel('INFO', 'panel-provider', 'فایل کانفیگ در کادر ' + target + ' گذاشته شد');
			var prefix = target.replace(/-import$/, '');
			var nameEl = $('#' + prefix + '-name');
			if (nameEl && !nameEl.value.trim())
				nameEl.value = fname.replace(/\.[^.]+$/, '');
		});
	});

	/* ---------- Single document dispatcher ---------- */
	root.addEventListener('click', function(ev) {
		var sw = ev.target.closest('.switch[data-setting]');
		if (sw) {
			var key = sw.getAttribute('data-setting');
			var cur = sw.classList.contains('on'), next = !cur;
			logPanel('INFO', 'panel-setting',
				(T.labels[key] || key) + ' (' + key + ') ' + (next ? 'روشن' : 'خاموش') + ' شد');
			$$('.switch[data-setting="' + key + '"]').forEach(function(b) {
				b.classList.toggle('on', next);
				b.setAttribute('aria-checked', next ? 'true' : 'false');
			});
			PANEL.settings[key] = next ? '1' : '0';
			NarcicAPI.setSetting(key, next).then(function() {
				Toast.show(root, (T.labels[key] || key) + (next ? ' روشن شد' : ' خاموش شد'));
			}).catch(function(e) {
				$$('.switch[data-setting="' + key + '"]').forEach(function(b) {
					b.classList.toggle('on', cur);
				});
				Toast.show(root, e.message || T.failed, true);
			});
			return;
		}
		var tile = ev.target.closest('.eng[data-engine]');
		if (tile) {
			var eid = tile.getAttribute('data-engine');
			if (eid === 'dnstunnel' || tile.disabled) return;
			logPanel('INFO', 'panel-engine', 'کاشی موتور ' + eid + ' زده شد');
			if (eid === 'icecave') { selectEngineUI('icecave'); Toast.show(root,'IceCave + MASQUE + Auto selected - tap shield to connect'); window.scrollTo(0,0); return; } if (T.enginePage[eid]) { go(T.enginePage[eid]); return; }
			run(root, tile, function() {
				return NarcicAPI.call('engineConnect', { engine: eid });
			}, (tile.querySelector('b') || {}).textContent + ' وصل شد', true)
				.catch(function() {});
			return;
		}
		var sel = ev.target.closest('[data-select]');
		if (sel) {
			var sid = sel.getAttribute('data-select');
			logPanel('INFO', 'panel-config', 'انتخاب کانفیگ ' + sid);
			run(root, sel, function() { return NarcicAPI.selectConfig(sid); },
				T.selected, true).catch(function() {});
			return;
		}
		var del = ev.target.closest('[data-delete]');
		if (del) {
			var did = del.getAttribute('data-delete');
			confirmModal('حذف کانفیگ', T.confirmDelete, 'حذف').then(function(ok) {
				if (ok) {
					logPanel('INFO', 'panel-config', 'حذف کانفیگ ' + did + ' تأیید شد');
					run(root, del, function() { return NarcicAPI.deleteConfig(did); },
						T.deleted, true).catch(function() {});
				} else logPanel('DEBUG', 'panel-config', 'حذف کانفیگ ' + did + ' لغو شد');
			});
			return;
		}
		var b = ev.target.closest('.js-act');
		if (!b || b.hasAttribute('data-file-for')) return;
		var pageEl = b.closest('[data-page]');
		var page = pageEl ? pageEl.getAttribute('data-page') : '';
		var text = b.textContent.trim();
		logPanel('DEBUG', 'panel-action', 'دکمه زده شد: [' + page + '] ' + text);
		if (page === 'dashboard' && text.indexOf('افزودن') >= 0) return submitImport('nrc1', b);
		if (page === 'configs' && text.indexOf('افزودن') >= 0) return submitImport('nrc2', b);
		if (page === 'windscribe' && text.indexOf('API') >= 0)
			return submitWindscribeApi(b);
		if ((page === 'windscribe' || page === 'nordvpn' || page === 'openvpn') &&
				text.indexOf('ذخیره') >= 0) return submitProvider(page, b);
		if (b.id === 'narcissus-send-code') return submitFirefoxStart(b);
		if (b.id === 'narcissus-verify') return submitFirefoxVerify(b);
		if (b.id === 'narcissus-resend') return submitFirefoxResend(b);
		if (page === 'narcissus' && text.indexOf('قطع') >= 0) {
			logPanel('INFO', 'panel-connect', 'قطع اتصال Firefox زده شد');
			return run(root, b, function() { return NarcicAPI.disconnect(); },
				'اتصال قطع شد', true).catch(function() {});
		}
		if (b.id === 'narcic-update-btn') return doUpdate(b);
		if (page === 'engines' && text.indexOf('راه‌اندازی') >= 0) {
			return run(root, b, function() { return NarcicAPI.call('restart'); },
				T.restarted, true).catch(function() {});
		}
		if (page === 'subs' && text.indexOf('به‌روزرسانی') >= 0) {
			var url = subInput ? subInput.value.trim() : '';
			if (url) {
				var serr = Validate.sub(url);
				if (serr) {
					logPanel('ERROR', 'panel-subs', 'لینک اشتراک نامعتبر بود');
					warnNote(root, 'subs', serr); Toast.show(root, serr, true); return;
				}
				try { localStorage.setItem('nrc-sub-url', url); } catch (e) {}
				logPanel('INFO', 'panel-subs', 'به‌روزرسانی اشتراک با لینک جدید (لینک در لاگ نوشته نمی‌شود)');
				return run(root, b, function() {
					return NarcicAPI.addConfig(url, '', 'auto', true);
				}, T.subUpdated, true).catch(function() {});
			}
			logPanel('INFO', 'panel-subs', 'به‌روزرسانی اشتراک زده شد');
			return run(root, b, function() { return NarcicAPI.updateSubs(''); },
				T.subUpdated, true).catch(function() {});
		}
		if (page === 'subs' && text.indexOf('NordVPN') >= 0) {
			logPanel('INFO', 'panel-subs', 'گرفتن همه کانفیگ‌های NordVPN زده شد');
			b.textContent = 'در حال گرفتن کانفیگ‌های NordVPN…';
			return run(root, b, function() { return NarcicAPI.call('nordFetchAll'); },
				null, true).catch(function() {});
		}
		if (b.id === 'wifi-pass-eye') {
			var pw = $('#wifi-pass');
			if (pw) {
				var show = pw.type === 'password';
				pw.type = show ? 'text' : 'password';
				b.innerHTML = '<svg class="ic"><use href="#i-eye' + (show ? '-off' : '') + '"/></svg>';
				b.setAttribute('aria-label', show ? 'پنهان کردن رمز وای‌فای' : 'نمایش رمز وای‌فای');
				pw.focus();
			}
			return;
		}
		if (page === 'wifi' && text.indexOf('ذخیره') >= 0) {
			var ssid = (($('#wifi-ssid') || {}).value || '').trim();
			var pass = ($('#wifi-pass') || {}).value || '';
			var chan = ($('#wifi-channel') || {}).value || 'auto';
			var on = !!($('#wifi-on') || {}).checked;
			logPanel('INFO', 'panel-wifi', 'ذخیره وای‌فای دانگل: ssid=' + ssid +
				' channel=' + chan + ' روشن=' + (on ? '1' : '0') +
				' رمز=' + (pass ? 'دارد' : 'ندارد') + ' (مقدار رمز ثبت نمی‌شود)');
			var werr = Validate.wifi(ssid, pass);
			if (werr) {
				logPanel('ERROR', 'panel-wifi', 'اعتبارسنجی وای‌فای رد شد: ' + werr);
				warnNote(root, 'wifi', werr); Toast.show(root, werr, true); return;
			}
			warnNote(root, 'wifi', '');
			return run(root, b, function() {
				return NarcicAPI.saveWifi({ ssid: ssid, pass: pass, channel: chan, on: on })
					.then(function(out) {
						if (String(out || '').trim() !== 'ok')
							throw new Error(String(out || '').trim() || T.failed);
					});
			}, T.wifiSaved, true).catch(function() {});
		}
		if (page === 'log') {
			if (text.indexOf('تازه‌سازی') >= 0) {
				logPanel('DEBUG', 'panel-log', 'لاگ تازه‌سازی شد'); Log.load(); return;
			}
			if (text.indexOf('پاک کردن') >= 0) {
				logPanel('INFO', 'panel-log', 'پاک کردن لاگ زده شد');
				return run(root, b, function() { return NarcicAPI.call('logClear'); },
					T.logCleared).then(function() { Log.load(); }).catch(function() {});
			}
			if (text.indexOf('ذخیره توکن') >= 0) {
				var tokEl = $('#nrc-gh-token');
				return run(root, b, function() {
					return NarcicAPI.call('setGithubToken', { token: tokEl ? tokEl.value.trim() : '' }).then(function(out) {
						if (String(out || '').trim() !== 'SAVED') throw new Error('ذخیره توکن تأیید نشد: ' + out);
						return out;
					});
				}, T.ghTokenSaved).then(function() { if (tokEl) tokEl.value = ''; }).catch(function() {});
			}
			if (text.indexOf('GitHub') >= 0) {
				logPanel('INFO', 'panel-log', 'ارسال لاگ به GitHub زده شد');
				var sanitize = function(t) { return String(t || '')
					.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
					.replace(/(vless|vmess|trojan|ss|hysteria2|hy2):\/\/[^ ]+/gi, '$1://[redacted]')
					.replace(/(password|passwd|token|secret|key)=[^ ]+/gi, '$1=[redacted]')
					.replace(/(ghp_|github_pat_)[A-Za-z0-9_]+/g, '[token-redacted]')
					.replace(/([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}/g, '[mac-redacted]')
					.replace(/\b10\.\d+\.\d+\.\d+\b/g, '[private-ip]')
					.replace(/\b192\.168\.\d+\.\d+\b/g, '[private-ip]')
					.replace(/\b172\.(1[6-9]|2\d|3[01])\.\d+\.\d+\b/g, '[private-ip]'); };
				/* v1.0.30: NO file download from this http LAN page - Chrome
				   blocks blob downloads from insecure pages ("Insecure
				   download blocked", Reza hardware photo). Only open the
				   short GitHub Issue URL (<1900 chars, last 80 lines,
				   truncation noted). Full log: separate Copy button. */
				var cleanNow = sanitize((($('#nrc-log') || {}).textContent || ''));
				var win = window.open('', '_blank');
				return NarcicAPI.call('logGithub').then(function(out) {
					out = String(out || '').trim();
					if (out.indexOf('https://github.com/') === 0) {
						Toast.show(root, T.logGithubOk);
						if (win) win.location = out; else window.open(out, '_blank');
						return;
					}
					return NarcicAPI.call('logSanitize').then(function(clean) {
						clean = sanitize(clean || cleanNow);
						var lines = clean.split('\n').filter(function(l) { return l.length; });
						var tail = lines.slice(-80);
						var mkUrl = function() {
							var body = 'Narcic log (sanitized, last ' + tail.length + ' of ' +
								lines.length + ' lines; full log via Copy button on router log page)\n\n```\n' +
								tail.join('\n') + '\n```';
							return 'https://github.com/Samdsr0971/Kwrt/issues/new?title=' +
								encodeURIComponent('Narcic log from router') + '&body=' +
								encodeURIComponent(body);
						};
						var url = mkUrl();
						while (url.length > 1900 && tail.length > 5) { tail.shift(); url = mkUrl(); }
						if (win) win.location = url; else window.open(url, '_blank');
						var hint = out.indexOf('http=401') >= 0 ? ' توکن معتبر نیست یا باطل شده؛ توکن Fine-grained جدید برای Kwrt با Issues: Read and write بسازید و فقط روی روتر وارد کنید.' : (out.indexOf('http=403') >= 0 || out.indexOf('http=404') >= 0) ? ' دسترسی Issues: Read and write برای ریپوی Kwrt روی توکن نیست.' : '';
						Toast.show(root, out === 'NO_TOKEN' ? T.logGithubNoToken : (T.logGithubFail + ' [' + out + ']' + hint), out !== 'NO_TOKEN');
						logPanel('ERROR', 'panel-log', 'ارسال لاگ به GitHub نشد: ' + out + hint);
					});
				}).catch(function() { if (win) win.close(); Toast.show(root, T.logGithubFail, true); });
			}
			if (text.indexOf('کپی') >= 0) {
				logPanel('DEBUG', 'panel-log', 'کپی لاگ زده شد');
				var pre = $('#nrc-log');
				var txt = String(pre ? pre.textContent : '')
					.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
					.replace(/(password|passwd|token|secret|key)=[^ ]+/gi, '$1=[redacted]')
					.replace(/(ghp_|github_pat_)[A-Za-z0-9_]+/g, '[token-redacted]')
					.replace(/([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}/g, '[mac-redacted]')
					.replace(/\b(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+\.\d+\b/g, '[private-ip]');
				var done = function() {
					Toast.show(root, T.logCopied);
					var old = b.textContent; b.textContent = 'کپی شد ✓';
					setTimeout(function() { b.textContent = old; }, 1800);
				};
				var fallback = function() {
					/* http LAN is not a secure context: clipboard API is
					   unavailable, so use execCommand with a textarea. */
					var ta = document.createElement('textarea');
					ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
					document.body.appendChild(ta); ta.focus(); ta.select();
					var okCopy = false;
					try { okCopy = document.execCommand('copy'); } catch (e) {}
					ta.remove();
					if (okCopy) done(); else Toast.show(root, T.logCopyFail, true);
				};
				if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext)
					navigator.clipboard.writeText(txt).then(done).catch(fallback);
				else fallback();
				return;
			}
		}
		Toast.show(root, '«' + text + '»', true);
	});
	root.addEventListener('change', function(ev) {
		var cb = ev.target.closest('[data-aether-for]');
		if (!cb) return;
		var id = cb.getAttribute('data-aether-for');
		logPanel('INFO', 'panel-config', 'تیک Aether کانفیگ ' + id + ' ' +
			(cb.checked ? 'روشن' : 'خاموش') + ' شد');
		run(root, null, function() { return NarcicAPI.setAether(id, cb.checked); },
			T.aetherSaved).catch(function() { cb.checked = !cb.checked; });
	});
	/* ---------- Persistent navigation + floating Windscribe Connect ----------
	   Reza: refreshing anywhere in the Narcic menu must stay on the same
	   page/section instead of returning to the main dashboard. The route
	   lives in the URL hash (#/page/section) and localStorage; scroll is
	   kept per page and in the browser history entry, so Back/Forward and
	   refresh restore the same place. Invalid routes fall back to the
	   dashboard. No engine setting or connection is touched here. */
	(function() {
		var KEY = 'nrc-nav-state-v2';
		var aliases = { firefox: 'narcissus', mozilla: 'narcissus',
			tor: 'aether', psiphon: 'aether', home: 'dashboard' };
		var valid = {};
		/* Pages created lazily after this navigation block (notably
		   eng-urnetwork) must still be valid routes; otherwise opening
		   URnetwork was rewritten to dashboard and refresh lost it. */
		['dashboard','engines','aether','xray','windscribe','narcissus',
		 'nordvpn','openvpn','configs','subs','routing','radar','wifi',
		 'log','settings','bridge','clipboard','servers','eng-lantern','eng-nordvpn',
		 'eng-amneziawg','eng-anytls','eng-xhttp-reality','eng-geph',
		 'eng-proton','eng-outline','eng-openconnect','eng-openvpn',
		 'eng-ikev2','eng-urnetwork'].forEach(function(name) {
			valid[name] = true;
		});
		function refreshValid() {
			$$('.page[data-page]').forEach(function(pg) {
				valid[pg.getAttribute('data-page')] = true;
			});
		}
		refreshValid();
		function canonical(name) {
			name = String(name || '').trim().toLowerCase();
			if (aliases[name]) name = aliases[name];
			if (!valid[name]) refreshValid();
			return valid[name] ? name : null;
		}
		function activePage() {
			var pg = root.querySelector('.page.on[data-page]');
			return pg ? pg.getAttribute('data-page') : null;
		}
		function readSaved() {
			try {
				var v = JSON.parse(localStorage.getItem(KEY) || '{}');
				return (v && typeof v === 'object') ? v : {};
			} catch (e) { return {}; }
		}
		function parseHash() {
			var h = String(window.location.hash || '');
			if (!h || h === '#') return null;
			if (h.indexOf('#/') !== 0) return { invalid: true };
			var parts = h.slice(2).split('/').filter(function(x) { return x !== ''; });
			if (!parts.length) return { invalid: true };
			var page = null, section = '';
			try {
				page = canonical(decodeURIComponent(parts[0]));
				section = parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : '';
			} catch (e) { return { invalid: true }; }
			return page ? { page: page, section: section } : { invalid: true };
		}
		function hashFor(page, section) {
			return '#/' + encodeURIComponent(page) +
				(section ? '/' + encodeURIComponent(section) : '');
		}
		function slug(text) {
			return String(text || '').trim().toLowerCase()
				.replace(/[^a-z0-9\u0600-\u06ff]+/g, '-')
				.replace(/^-+|-+$/g, '').slice(0, 48) || 'section';
		}
		function sectionCandidates(pageEl) {
			if (!pageEl) return [];
			var seen = [], out = [];
			Array.prototype.slice.call(pageEl.querySelectorAll(
				':scope > .card, :scope > .bridge-live, .card, h3, h4'
			)).forEach(function(el) {
				if (seen.indexOf(el) >= 0) return;
				seen.push(el); out.push(el);
			});
			out.forEach(function(el, i) {
				if (!el.getAttribute('data-nrc-nav-section')) {
					var head = el.matches('h3,h4') ? el :
						el.querySelector('.card-h h3, .card-h h4, h3, h4');
					var label = el.id || (head ? head.textContent : '') ||
						el.className || 'section';
					el.setAttribute('data-nrc-nav-section', i + '-' + slug(label));
				}
			});
			return out;
		}
		function currentSection(page) {
			var pageEl = root.querySelector('.page[data-page="' + page + '"]');
			var best = '', bestTop = -Infinity;
			sectionCandidates(pageEl).forEach(function(el) {
				var r = el.getBoundingClientRect();
				if (r.height > 0 && r.top <= 150 && r.bottom > 70 && r.top > bestTop) {
					bestTop = r.top;
					best = el.getAttribute('data-nrc-nav-section') || '';
				}
			});
			return best;
		}
		var suppress = false, restoringUntil = 0, lastPage = activePage() || 'dashboard';
		var wsFloatBox = null;
		function syncWsFloat() {
			var box = wsFloatBox || document.getElementById('nrc-ws-connect-float');
			if (box) box.style.display =
				activePage() === 'windscribe' ? 'flex' : 'none';
		}
		setInterval(syncWsFloat, 1000);
		function writeState(page, section, scrollY, mode) {
			page = canonical(page) || 'dashboard';
			section = String(section || '');
			scrollY = Math.max(0, Math.round(Number(scrollY) || 0));
			var saved = readSaved();
			if (!saved.scrolls || typeof saved.scrolls !== 'object') saved.scrolls = {};
			if (!saved.sections || typeof saved.sections !== 'object') saved.sections = {};
			saved.page = page;
			saved.section = section;
			saved.scrollY = scrollY;
			saved.scrolls[page] = scrollY;
			saved.sections[page] = section;
			try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {}
			if (mode === 'push' || mode === 'replace') {
				try {
					var state = { nrcPage: page, nrcSection: section, nrcScroll: scrollY };
					if (mode === 'push')
						window.history.pushState(state, '', hashFor(page, section));
					else
						window.history.replaceState(state, '', hashFor(page, section));
				} catch (e) {}
			}
			lastPage = page;
			return saved;
		}
		function saveCurrent(mode) {
			var page = activePage() || lastPage || 'dashboard';
			return writeState(page, currentSection(page), window.scrollY || 0, mode);
		}
		function restoreScroll(page, section, scrollY) {
			if (!scrollY && !section) {
				restoringUntil = 0;
				window.scrollTo(0, 0);
				return;
			}
			restoringUntil = Date.now() + 1800;
			[0, 80, 250, 700, 1400].forEach(function(delay) {
				setTimeout(function() {
					if (Date.now() > restoringUntil || activePage() !== page) return;
					if (scrollY > 0) {
						window.scrollTo(0, scrollY);
					} else if (section) {
						var pageEl = root.querySelector('.page[data-page="' + page + '"]');
						var el = null;
						sectionCandidates(pageEl).forEach(function(c) {
							if (c.getAttribute('data-nrc-nav-section') === section) el = c;
						});
						if (el) {
							var y = el.getBoundingClientRect().top + (window.scrollY || 0) - 76;
							window.scrollTo(0, Math.max(0, y));
						}
					}
				}, delay);
			});
		}
		function activate(page, section, scrollY, mode) {
			page = canonical(page) || 'dashboard';
			section = String(section || '');
			scrollY = Math.max(0, Number(scrollY) || 0);
			suppress = true;
			var buttons = $$('.nav-btn[data-nav="' + page + '"]');
			if (buttons.length) {
				/* Some pages have a markup button (title) plus a dynamic
				   button (data loader). Click the loader first, then the
				   markup button, so data loads and the title stays local. */
				buttons[buttons.length - 1].click();
				if (buttons.length > 1) buttons[0].click();
			} else if (page === 'eng-urnetwork') {
				try { window.dispatchEvent(new CustomEvent('nrc-open-page',
					{ detail: { page: page } })); } catch (e) {}
			} else if (typeof go === 'function') {
				go(page);
			}
			/* Enforce the exact page even if a legacy handler disagreed. */
			$$('.page[data-page]').forEach(function(pg) {
				pg.classList.toggle('on', pg.getAttribute('data-page') === page);
			});
			$$('.nav-btn[data-nav]').forEach(function(b) {
				if (b.getAttribute('data-nav') === page) b.classList.add('on');
				else b.classList.remove('on');
			});
			currentPage = page;
			closeDrawer();
			writeState(page, section, scrollY, mode || 'replace');
			syncWsFloat();
			restoreScroll(page, section, scrollY);
			setTimeout(function() { suppress = false; }, 0);
		}
		function routeFromLocationOrSaved() {
			var fromHash = parseHash();
			if (fromHash && !fromHash.invalid) {
				var saved = readSaved();
				var same = saved.page === fromHash.page;
				return { page: fromHash.page, section: fromHash.section ||
					(same ? saved.section || '' : ''),
					scrollY: same ? Number(saved.scrollY) || 0 : 0 };
			}
			if (fromHash && fromHash.invalid)
				return { page: 'dashboard', section: '', scrollY: 0 };
			var st = window.history.state || {};
			if (canonical(st.nrcPage))
				return { page: canonical(st.nrcPage), section: st.nrcSection || '',
					scrollY: Number(st.nrcScroll) || 0 };
			var saved2 = readSaved();
			if (canonical(saved2.page))
				return { page: canonical(saved2.page), section: saved2.section || '',
					scrollY: Number(saved2.scrollY) || 0 };
			return { page: 'dashboard', section: '', scrollY: 0 };
		}
		/* Normal menu/internal navigation: push a history entry so the
		   browser Back button returns to the previous Narcic page. */
		root.addEventListener('click', function(ev) {
			if (suppress) return;
			var b = ev.target.closest ? ev.target.closest('.nav-btn[data-nav]') : null;
			if (!b) return;
			setTimeout(function() {
				var page = activePage() || canonical(b.getAttribute('data-nav'));
				if (!page) return;
				if (page !== lastPage) {
					window.scrollTo(0, 0);
					writeState(page, currentSection(page), 0, 'push');
				} else {
					saveCurrent('replace');
				}
			}, 0);
		});
		/* Catch page changes made without a nav button (gear/internal go()). */
		if (window.MutationObserver) {
			var navObsTimer = 0;
			new MutationObserver(function(records) {
				var pageChanged = records.some(function(r) {
					return r.target && r.target.classList &&
						r.target.classList.contains('page');
				});
				if (!pageChanged) return;
				syncWsFloat();
				if (suppress || navObsTimer) return;
				navObsTimer = setTimeout(function() {
					navObsTimer = 0;
					var page = activePage();
					if (page && page !== lastPage) {
						window.scrollTo(0, 0);
						writeState(page, currentSection(page), 0, 'push');
					}
				}, 0);
			}).observe(root, { subtree: true, attributes: true, attributeFilter: ['class'] });
		}
		var scrollTimer = 0;
		window.addEventListener('scroll', function() {
			if (suppress || Date.now() < restoringUntil || scrollTimer) return;
			scrollTimer = setTimeout(function() {
				scrollTimer = 0;
				if (Date.now() >= restoringUntil) saveCurrent('replace');
			}, 160);
		}, { passive: true });
		['wheel', 'touchstart', 'keydown', 'pointerdown', 'mousedown'].forEach(function(name) {
			window.addEventListener(name, function() { restoringUntil = 0; },
				{ passive: true });
		});
		window.addEventListener('pagehide', function() { saveCurrent('replace'); });
		window.addEventListener('beforeunload', function() { saveCurrent('replace'); });
		window.addEventListener('popstate', function(ev) {
			var st = ev.state || {};
			if (canonical(st.nrcPage)) {
				activate(st.nrcPage, st.nrcSection || '', Number(st.nrcScroll) || 0, 'replace');
			} else {
				var route = routeFromLocationOrSaved();
				activate(route.page, route.section, route.scrollY, 'replace');
			}
		});
		window.addEventListener('hashchange', function() {
			if (suppress) return;
			var fromHash = parseHash();
			if (!fromHash) return;
			if (fromHash.invalid) { activate('dashboard', '', 0, 'replace'); return; }
			if (fromHash.page !== activePage())
				activate(fromHash.page, fromHash.section, 0, 'replace');
		});

		/* Floating Connect Windscribe: outside every card/server list, so
		   tapping it can never select a location. It is appended to the
		   panel root (outside the scrolling/content containment) and is
		   shown only while the Windscribe page is active. Disconnect
		   stays separate in its original place. */
		var wsPage = root.querySelector('.page[data-page="windscribe"]');
		var wsBtn = $('#ws-connect');
		if (wsPage && wsBtn && !$('#nrc-ws-connect-float')) {
			if (!document.getElementById('nrc-ws-connect-float-style')) {
				var style = document.createElement('style');
				style.id = 'nrc-ws-connect-float-style';
				style.textContent =
					'.nrc-ws-connect-float{position:fixed;z-index:9999;display:flex;' +
					'bottom:max(16px,env(safe-area-inset-bottom));right:18px;' +
					'padding:7px;border-radius:999px;background:rgba(8,47,32,.88);' +
					'border:1px solid rgba(74,222,128,.65);' +
					'box-shadow:0 12px 32px rgba(0,0,0,.38);backdrop-filter:blur(10px)}' +
					'.nrc-ws-connect-float #ws-connect{min-height:46px;' +
					'padding:0 22px;border-radius:999px;background:#16a34a;color:#fff;' +
					'font-weight:800;border:0;cursor:pointer;font-family:inherit;box-shadow:0 6px 18px rgba(22,163,74,.45)}' +
					'.nrc-ws-connect-float #ws-connect:active{transform:translateY(1px)}' +
					'.nrc-ws-connect-float{touch-action:none!important;cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;overscroll-behavior:none}' +
					'.nrc-ws-connect-float.dragging{cursor:grabbing;opacity:.92}' +
					'.nrc-ws-connect-float #ws-connect{cursor:grab;touch-action:none!important;-webkit-touch-callout:none}' +
					'.nrc-ws-connect-float *{touch-action:none!important}' +
					'.nrc-ws-connect-float #ws-connect.nrc-ws-disconnect{background:#dc2626;box-shadow:0 6px 18px rgba(220,38,38,.45)}' +
					'@media (max-width:640px){.nrc-ws-connect-float{' +
					'bottom:max(12px,env(safe-area-inset-bottom));right:12px}' +
					'.nrc-ws-connect-float #ws-connect{min-height:48px;padding:0 20px}}';
				document.head.appendChild(style);
			}
			var floatBox = document.createElement('div');
			floatBox.id = 'nrc-ws-connect-float';
			floatBox.className = 'nrc-ws-connect-float';
			floatBox.setAttribute('aria-label', 'Connect Windscribe');
			document.body.appendChild(floatBox);
			wsFloatBox = floatBox;
			floatBox.appendChild(wsBtn);
			wsPage.style.paddingBottom = '96px';
			/* Draggable toggle (Reza): grab with mouse/touch and put it
			   anywhere on the Windscribe page; the chosen place is saved
			   and restored after refresh/re-entry, clamped inside the
			   viewport. A drag never connects/disconnects and never
			   selects a location; only a plain tap toggles. */
			var POS_KEY = 'nrc-ws-connect-pos-v1';
			function clampPos(x, y) {
				var w = floatBox.offsetWidth || 220, h = floatBox.offsetHeight || 60;
				return {
					x: Math.max(8, Math.min(x, Math.max(8, window.innerWidth - w - 8))),
					y: Math.max(8, Math.min(y, Math.max(8, window.innerHeight - h - 8)))
				};
			}
			function placeAt(x, y, save) {
				var c = clampPos(x, y);
				/* Physical left/top only, cleared BEFORE they are set.
				   The panel is RTL, where inset-inline-end is an alias
				   of left: assigning insetInlineEnd='auto' after left
				   erased the horizontal position, so the button moved
				   vertically but was locked left/right. */
				floatBox.style.right = 'auto';
				floatBox.style.bottom = 'auto';
				floatBox.style.insetInlineStart = 'auto';
				floatBox.style.insetInlineEnd = 'auto';
				floatBox.style.left = c.x + 'px';
				floatBox.style.top = c.y + 'px';
				if (save) {
					try {
						localStorage.setItem(POS_KEY, JSON.stringify({
							x: window.innerWidth ? c.x / window.innerWidth : 0,
							y: window.innerHeight ? c.y / window.innerHeight : 0
						}));
					} catch (e) {}
				}
				return c;
			}
			var drag = null, suppressClickUntil = 0;
			function restorePos() {
				/* A vertical touch can make the mobile browser chrome
				   resize the viewport mid-drag. Never snap back to the
				   old saved place while Reza is still dragging: that
				   made vertical movement look locked while horizontal
				   movement worked. */
				if (drag) return;
				try {
					var pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
					if (pos && isFinite(pos.x) && isFinite(pos.y))
						placeAt(pos.x * window.innerWidth, pos.y * window.innerHeight, false);
				} catch (e) {}
			}
			restorePos();
			window.addEventListener('resize', restorePos);
			window.addEventListener('orientationchange', function() {
				setTimeout(restorePos, 120);
			});
			function startDrag(ev) {
				if (drag && ev.pointerId === drag.id) return;
				if (ev.button != null && ev.button !== 0) return;
				ev.stopPropagation();
				var r = floatBox.getBoundingClientRect();
				/* Convert bottom/inline-end anchoring to explicit
				   left/top before the first move, so vertical drag
				   starts from the exact current place. */
				placeAt(r.left, r.top, false);
				r = floatBox.getBoundingClientRect();
				drag = { id: ev.pointerId, startX: ev.clientX, startY: ev.clientY,
					left: r.left, top: r.top, moved: false };
				try { ev.target.setPointerCapture(ev.pointerId); } catch (e) {
					try { floatBox.setPointerCapture(ev.pointerId); } catch (e2) {}
				}
			}
			function moveDrag(ev) {
				if (!drag || ev.pointerId !== drag.id) return;
				var dx = ev.clientX - drag.startX, dy = ev.clientY - drag.startY;
				if (!drag.moved && Math.hypot(dx, dy) < 7) return;
				drag.moved = true;
				floatBox.classList.add('dragging');
				ev.preventDefault();
				ev.stopPropagation();
				placeAt(drag.left + dx, drag.top + dy, false);
			}
			function endDrag(ev) {
				if (!drag || ev.pointerId !== drag.id) return;
				var moved = drag.moved;
				drag = null;
				floatBox.classList.remove('dragging');
				if (moved) {
					var r = floatBox.getBoundingClientRect();
					placeAt(r.left, r.top, true);
					suppressClickUntil = Date.now() + 450;
					ev.preventDefault();
					ev.stopPropagation();
				}
			}
			/* Listen on the button itself and on window: vertical
			   movement must keep tracking even if the pointer leaves
			   the small capsule or the page tries to scroll. */
			floatBox.addEventListener('pointerdown', startDrag);
			wsBtn.addEventListener('pointerdown', startDrag);
			window.addEventListener('pointermove', moveDrag, { passive: false });
			window.addEventListener('pointerup', endDrag, { passive: false });
			window.addEventListener('pointercancel', endDrag, { passive: false });
			floatBox.addEventListener('touchmove', function(ev) {
				if (drag && drag.moved) ev.preventDefault();
			}, { passive: false });
			/* Capture phase: swallow ONLY the click that follows a drag.
			   The old handler called stopPropagation() unconditionally
			   in the capture phase on the capsule, so a plain tap never
			   reached #ws-connect at all: the button looked alive but
			   Connect/Disconnect never toggled (display-only). A plain
			   tap must pass through to the button's own onclick. */
			floatBox.addEventListener('click', function(ev) {
				if (Date.now() < suppressClickUntil) {
					ev.preventDefault();
					ev.stopPropagation();
					ev.stopImmediatePropagation();
					return;
				}
				/* Tap on the capsule padding (not the button itself)
				   toggles too, exactly like tapping the button. */
				if (ev.target === floatBox && !wsBtn.disabled) wsBtn.click();
			}, true);
			wsBtn.addEventListener('click', function(ev) { ev.stopPropagation(); });
			syncWsFloat();
			paintWsToggle();
		}
		/* Restore the saved page only after every page and the floating
		   button exist, so async loaders never run against a half-built
		   DOM after refresh. */

	/* v1.0.110 Android/NordVPN buttons + bottom-sheet drawers.
	   Visual only: ripple, press feedback and sheet presentation of
	   existing drawer boxes. No backend/setting/function change. */
	(function(){
		root.addEventListener('pointerdown',function(ev){
			var el=ev.target.closest&&ev.target.closest('.btn,.nav-btn,.eng,.eng-row,.nrc-loc-row,.cfg-row,.icon-btn,.ring,.ping-live,.eng-sel');
			if(!el||el.disabled)return;
			var r=el.getBoundingClientRect(),d=Math.max(r.width,r.height)*1.6;
			var sp=document.createElement('span');sp.className='nrc-ripple';
			sp.style.width=sp.style.height=d+'px';
			sp.style.left=(ev.clientX-r.left-d/2)+'px';sp.style.top=(ev.clientY-r.top-d/2)+'px';
			el.appendChild(sp);setTimeout(function(){sp.remove();},650);
		},true);
		var scrim=document.createElement('div');scrim.className='nrc-sheet-scrim';root.appendChild(scrim);
		var openBox=null;
		function closeSheet(){
			if(openBox){openBox.classList.remove('nrc-sheet');openBox.setAttribute('data-sheet-closed','1');}
			openBox=null;scrim.classList.remove('show');root.classList.remove('nrc-sheet-open');
		}
		scrim.addEventListener('click',closeSheet);
		function maybeSheet(box){
			if(!box||box.getAttribute('data-sheet-closed')==='1')return;
			if(box.style.display==='none'||!box.offsetParent&&box.style.display==='none')return;
			if(getComputedStyle(box).display==='none')return;
			if(openBox===box)return;
			if(openBox)openBox.classList.remove('nrc-sheet');
			openBox=box;
			if(!box.querySelector('.nrc-sheet-handle')){
				var h=document.createElement('div');h.className='nrc-sheet-handle';
				h.innerHTML='<i></i><button type="button" class="nrc-sheet-close" aria-label="Close">×</button>';
				box.insertBefore(h,box.firstChild);
				h.querySelector('.nrc-sheet-close').addEventListener('click',function(ev){ev.stopPropagation();closeSheet();});
			}
			box.classList.add('nrc-sheet');scrim.classList.add('show');root.classList.add('nrc-sheet-open');
		}
		var mo=new MutationObserver(function(muts){
			muts.forEach(function(m){
				var t=m.target;
				if(t.classList&&(t.classList.contains('nrc-carrier-box')||t.id==='ae-other-box')){
					if(getComputedStyle(t).display==='none'){t.removeAttribute('data-sheet-closed');if(openBox===t)closeSheet();}
					else maybeSheet(t);
				}
			});
		});
		mo.observe(root,{subtree:true,attributes:true,attributeFilter:['style','class']});
		document.addEventListener('keydown',function(ev){if(ev.key==='Escape')closeSheet();});
	})();
		var initial = routeFromLocationOrSaved();
		activate(initial.page, initial.section, initial.scrollY, 'replace');
	})();

/* nrc-urnetwork-v211: URnetwork engine row + settings page.
   Valid NarcicGateway: BuiltInEngineKind.Urnetwork "30 GB Daily Free",
   instant account after terms acceptance, Best/Auto + per-country
   provider locations, ad/tracker blocker, recovery phrase on device. */
(function(){
var CURATED=[
 ['us','018bab1d-60e8-27a7-3757-6b11fd7e747c','United States'],['fr','018bab1d-6bf9-39cb-6503-0c129a3a29ba','France'],
 ['de','018bab1d-5b38-1698-e335-d5ad3a486f25','Germany'],['gb','018bab1d-6148-7905-b87f-0f9a95d31cac','United Kingdom'],
 ['nl','018bab1d-78d0-299a-c4d7-ea9f8610ae7e','The Netherlands'],['se','018bab1d-4ea0-4bd2-d15a-683802e0873e','Sweden'],
 ['fi','018bab1d-5338-7ce4-1756-9b0e006d5a3c','Finland'],['sg','018bab1d-72ce-3373-16b8-99bb0c4a4fea','Singapore'],
 ['ca','018bab1d-7c56-ce30-3029-b57965555c68','Canada'],['es','018bab1d-4d84-c5fa-b0e8-6930d2f6b75f','Spain'],
 ['it','018bab1d-4dac-9275-4a8e-bb6c1c1679f7','Italy'],['ch','018bab1d-7b34-eb4b-d0b8-9c0f5b5b8d4e','Switzerland'],
 ['ae','018bab1d-6551-2409-247a-0fe165f37f9b','United Arab Emirates'],['tr','018bab1d-4dc7-e509-5691-e8462f7182e0','Türkiye'],
 ['jp','018bab1d-6d7a-aa78-e7ef-960cf3d2e5bc','Japan'],['kr','018bab1d-7a47-a10d-1f45-a2b4e6459a4a','South Korea'],
 ['hk','018bab1d-7f43-4aa4-662e-fc393d0546a6','Hong Kong'],['au','018bab1d-55f4-7c77-f942-7ad368a7f17e','Australia'],
 ['nz','018bab1d-67de-3ca9-6546-40930d820382','New Zealand']];
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flag(cc){if(!cc||cc.length!==2)return'🌐';return String.fromCodePoint.apply(null,cc.toUpperCase().split('').map(function(c){return 127397+c.charCodeAt(0);}));}
function gb(b){return (Number(b||0)/1073741824).toFixed(2)+' GB';}
function msg(t){var e=document.getElementById('ur-msg');if(e)e.textContent=t||'';}
function pageHtml(){
 return '<div class="page" data-page="eng-urnetwork" id="page-eng-urnetwork">'
 +'<div class="card"><div class="card-h"><div><h3>URnetwork</h3>'
 +'<small>30 GB Daily Free · حساب فوری بدون ایمیل/رمز · ترافیک از providerهای شبکه عبور می‌کند؛ برای کار حساس HTTPS</small></div></div>'
 +'<div class="card-b">'
 +'<div class="note" id="ur-status">…</div>'
 +'<div class="note" id="ur-balance"></div>'
 +'<div id="ur-create-box">'
 +'<p class="note">• حساب رایگان است (۳۰ گیگ سهمیه روزانه) و بدون ایمیل و رمز ساخته می‌شود.<br>'
 +'<a href="https://ur.io/terms" target="_blank" rel="noopener">قوانین (ur.io/terms)</a> · '
 +'<a href="https://ur.io/privacy" target="_blank" rel="noopener">حریم خصوصی (ur.io/privacy)</a></p>'
 +'<label class="chk"><input type="checkbox" id="ur-terms"> قوانین استفاده و حریم خصوصی URnetwork را می‌پذیرم</label>'
 +'<div style="margin-top:8px"><button class="btn primary" id="ur-create" type="button">ساخت حساب رایگان روی مودم</button></div>'
 +'</div>'
 +'<div id="ur-account-box" style="display:none;margin-top:10px">'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
 +'<button class="btn sm" id="ur-seed-show" type="button">نمایش عبارت بازیابی</button>'
 +'<button class="btn sm" id="ur-balance-btn" type="button">موجودی</button></div>'
 +'<pre class="note" id="ur-seed" style="display:none;white-space:pre-wrap;word-break:break-word" dir="ltr"></pre>'
 +'</div>'
 +'<h4>کشور خروج</h4>'
 +'<label class="fld">Best / کشور<select class="input" id="ur-country" style="display:none"></select></label>'
 +'<div id="ur-country-list" role="listbox" aria-label="URnetwork countries" style="max-height:340px;overflow:auto;border:1px solid rgba(127,127,127,.35);border-radius:12px;padding:6px;margin-top:6px"></div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">'
 +'<button class="btn sm" id="ur-locations-btn" type="button">به‌روزرسانی لیست کشورها</button></div>'
 +'<label class="chk" style="margin-top:10px"><input type="checkbox" id="ur-blocker"> مسدودکنندهٔ تبلیغات و ردیاب (blocker)</label>'
 +'<h4>ورود با عبارت بازیابی قبلی</h4>'
 +'<textarea class="input" id="ur-restore-in" rows="2" dir="ltr" placeholder="recovery phrase (فقط روی مودم)"></textarea>'
 +'<div style="margin-top:6px"><button class="btn sm" id="ur-restore" type="button">ورود با عبارت بازیابی</button></div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">'
 +'<button class="btn" id="ur-save" type="button">ذخیره روی مودم</button>'
 +'<button class="btn primary" id="ur-connect" type="button">اتصال</button>'
 +'<button class="btn" id="ur-disconnect" type="button">قطع</button></div>'
 +'<div class="note" id="ur-msg"></div>'
 +'</div></div></div>';
}
function flagImg(cc){
 if(!cc||String(cc).length!==2)return '<span style="font-size:20px;line-height:1">🌐</span>';
 return '<img src="/luci-static/resources/narcic/flags/'+String(cc).toLowerCase()+'.png" alt="" loading="lazy" style="width:28px;height:20px;border-radius:6px;vertical-align:middle;flex:none;object-fit:cover;border:1px solid rgba(15,23,42,.10);box-shadow:0 2px 7px rgba(15,23,42,.15)" onerror="this.outerHTML=\'<span style=&quot;font-size:20px;line-height:1&quot;>🌐</span>\'">';
}
function syncCountryList(){
 var sel=document.getElementById('ur-country');
 var box=document.getElementById('ur-country-list');
 if(!sel||!box)return;
 box.querySelectorAll('[data-ur-value]').forEach(function(row){
  var on=row.getAttribute('data-ur-value')===sel.value;
  row.style.background=on?'rgba(22,163,74,.18)':'transparent';
  row.style.borderColor=on?'rgba(22,163,74,.65)':'transparent';
  row.setAttribute('aria-selected',on?'true':'false');
 });
}
function fillCountries(list,selected){
 var sel=document.getElementById('ur-country');if(!sel)return;
 var cur=selected||sel.value||'best';
 sel.innerHTML='<option value="best">Best (Automatic) / بهترین خودکار</option>'
  +list.map(function(c){
    var v=c.code+'|'+c.id+'|'+c.name;
    return '<option value="'+esc(v)+'">'+esc(c.name)
      +(c.providers?' · '+c.providers+' provider':'')+'</option>';}).join('');
 var opts=Array.prototype.map.call(sel.options,function(o){return o.value;});
 var match=opts.filter(function(v){return v===cur||v.split('|')[0]===cur;})[0];
 sel.value=match||'best';
 var box=document.getElementById('ur-country-list');
 if(box){
  var rowStyle='display:flex;align-items:center;gap:10px;width:100%;text-align:right;padding:8px 10px;margin:2px 0;border:1px solid transparent;border-radius:9px;background:transparent;color:inherit;cursor:pointer;font:inherit';
  box.innerHTML='<button type="button" role="option" data-ur-value="best" style="'+rowStyle+'">'
   +'<span style="font-size:22px;line-height:1;flex:none">🌐</span><span style="flex:1"><b>Best (Automatic)</b> / بهترین خودکار</span></button>'
   +list.map(function(c){
     var v=c.code+'|'+c.id+'|'+c.name;
     return '<button type="button" role="option" data-ur-value="'+esc(v)+'" style="'+rowStyle+'">'
      +flagImg(c.code)+'<span style="flex:1"><b>'+esc(c.name)+'</b>'
      +(c.providers?' <small>· '+esc(c.providers)+' provider</small>':'')+'</span>'
      +'<small dir="ltr">'+esc(String(c.code||'').toUpperCase())+'</small></button>';
    }).join('');
 }
 syncCountryList();
}
var savedCountry='best';
function refresh(){
 return ctl(['urnetwork-status']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var st=document.getElementById('ur-status');
  if(st)st.textContent=j.account
    ?('حساب روی مودم هست'+(j.account_name?' ('+j.account_name+')':'')
      +(j.running?' · هسته در حال اجرا · provider: '+(j.providers||0):'')
      +' · کشور: '+(j.country==='best'?'Best':String(j.country||'').toUpperCase()))
    :'هنوز حسابی روی مودم نیست؛ قوانین را بپذیرید و حساب رایگان بسازید.';
  var cb=document.getElementById('ur-create-box'),ab=document.getElementById('ur-account-box');
  if(cb)cb.style.display=j.account?'none':'';
  if(ab)ab.style.display=j.account?'':'none';
  var bl=document.getElementById('ur-blocker');if(bl)bl.checked=!!j.blocker;
  savedCountry=j.country||'best';
  var sel=document.getElementById('ur-country');
  if(sel&&j.country&&j.country!=='best'){
    var opts=Array.prototype.map.call(sel.options,function(o){return o.value;});
    var m=opts.filter(function(v){return v.split('|')[0]===j.country;})[0];
    if(m)sel.value=m;
  }else if(sel)sel.value='best';
  syncCountryList();
  if(j.account)balance();
  return j;
 }).catch(function(e){msg(String(e));});
}
function balance(){
 return ctl(['urnetwork-balance']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var el=document.getElementById('ur-balance');if(!el)return;
  if(j.account&&j.total!==undefined&&!j.error){
    el.textContent='موجودی: '+gb(j.remaining)+' مانده از '+gb(j.total)
      +' · مصرف‌شده '+gb(j.used)+(j.reset?' · ریست: '+j.reset:'');
  }else if(j.error){el.textContent='موجودی خوانده نشد: '+j.error;}
 }).catch(function(){});
}
function locations(){
 msg('در حال گرفتن لیست کشورها…');
 return ctl(['urnetwork-locations']).then(function(out){
  var list=[];try{list=JSON.parse(out);}catch(e){}
  if(list&&list.length){fillCountries(list,savedCountry);msg('لیست کشورها به‌روز شد ('+list.length+' کشور).');}
  else msg('لیست زنده نیامد؛ لیست داخلی نمایش داده می‌شود.');
  refresh();
 }).catch(function(){msg('لیست زنده نیامد؛ لیست داخلی نمایش داده می‌شود.');});
}
function save(){
 var sel=document.getElementById('ur-country');
 var v=sel?sel.value:'best';
 var parts=v==='best'?['best','','']:v.split('|');
 var text='country='+parts[0]+'\nlocation_id='+(parts[1]||'')
   +'\ncountry_name='+(parts[2]||'')+'\nblocker='
   +(document.getElementById('ur-blocker').checked?'1':'0')+'\n';
 return fs.write('/tmp/narcic-engine.txt',text).then(function(){
  return ctl(['engine-config-save','urnetwork']);
 }).then(function(out){msg(String(out||'ذخیره شد').trim());return true;})
 .catch(function(e){msg('ذخیره نشد: '+e);return false;});
}
function poll(tries){
 if(tries<=0){msg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='urnetwork'&&j.connect_state==='ok'){
    msg('متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));refresh();return;}
  if(j.connect_state==='error'){msg('خطا: '+(j.connect_msg||'اتصال نشد'));return;}
  msg('در حال اتصال… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){poll(tries-1);},3000);
 }).catch(function(){setTimeout(function(){poll(tries-1);},3000);});
}
function wire(){
 var c=document.getElementById('ur-create');
 if(c)c.onclick=function(){
  if(!document.getElementById('ur-terms').checked){
    msg('اول قوانین URnetwork را بپذیرید.');return;}
  msg('در حال ساخت حساب روی مودم…');
  ctl(['urnetwork-create','terms-accepted']).then(function(out){
    msg(String(out).trim());refresh();locations();
  }).catch(function(e){msg(String(e));});
 };
 var ss=document.getElementById('ur-seed-show');
 if(ss)ss.onclick=function(){
  var pre=document.getElementById('ur-seed');
  if(pre.style.display!=='none'){pre.style.display='none';pre.textContent='';return;}
  ctl(['urnetwork-seed']).then(function(out){
    pre.textContent=String(out).trim();pre.style.display='';
  }).catch(function(e){msg(String(e));});
 };
 var bb=document.getElementById('ur-balance-btn');if(bb)bb.onclick=balance;
 var lb=document.getElementById('ur-locations-btn');if(lb)lb.onclick=locations;
 var rs=document.getElementById('ur-restore');
 if(rs)rs.onclick=function(){
  var ta=document.getElementById('ur-restore-in');
  var text=ta?ta.value.trim():'';
  if(!text){msg('عبارت بازیابی خالی است.');return;}
  fs.write('/tmp/narcic-urnetwork-seed.txt',text).then(function(){
    return ctl(['urnetwork-restore']);
  }).then(function(out){msg(String(out).trim());if(ta)ta.value='';refresh();})
  .catch(function(e){msg(String(e));});
 };
 var sv=document.getElementById('ur-save');if(sv)sv.onclick=save;
 var cs=document.getElementById('ur-country');
 if(cs)cs.addEventListener('change',function(){syncCountryList();save().then(function(ok){if(ok)msg('کشور ذخیره شد ✓');});});
 var cl=document.getElementById('ur-country-list');
 if(cl)cl.addEventListener('click',function(ev){
  var row=ev.target.closest('[data-ur-value]');if(!row||!cs)return;
  cs.value=row.getAttribute('data-ur-value');
  cs.dispatchEvent(new Event('change',{bubbles:true}));
 });
 var cn=document.getElementById('ur-connect');
 if(cn)cn.onclick=function(){
  save().then(function(ok){if(!ok)return;
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='urnetwork');});
   msg('در حال اتصال URnetwork…');
   ctl(['engine-connect-bg','urnetwork']).then(function(){poll(80);})
    .catch(function(e){msg('شروع اتصال نشد: '+e);});
  });
 };
 var dc=document.getElementById('ur-disconnect');
 if(dc)dc.onclick=function(){
  ctl(['stop']).then(function(){msg('قطع شد؛ اینترنت مستقیم برگشت.');refresh();});};
}
function ensurePage(){
 if(document.getElementById('page-eng-urnetwork'))return;
 var host=document.querySelector('.nrc2 .content')||document.querySelector('.content')
   ||document.querySelector('.nrc2')||document.body;
 var wrap=document.createElement('div');wrap.innerHTML=pageHtml();
 host.appendChild(wrap.firstChild);
 fillCountries(CURATED.map(function(c){return{code:c[0],id:c[1],name:c[2]};}));
 wire();
}
function openPage(){
 ensurePage();
 document.querySelectorAll('.page').forEach(function(pg){
  pg.classList.toggle('on',pg.getAttribute('data-page')==='eng-urnetwork');});
 var pt=document.getElementById('page-title');if(pt)pt.textContent='URnetwork';
 document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.remove('on');});
 var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
 var p=document.getElementById('page-eng-urnetwork');
 if(p){p.classList.add('on');try{p.scrollIntoView();}catch(e){}}
 var sel=document.getElementById('ur-country');
 if(sel&&sel.options.length<=1)fillCountries(CURATED.map(function(c){return{code:c[0],id:c[1],name:c[2]};}));
 refresh().then(function(){locations();});
}
function injectRow(){
 var list=document.getElementById('eng-list');
 if(!list||list.querySelector('[data-eng="urnetwork"]'))return !!list;
 var d=document.createElement('div');d.className='eng-row';
 d.setAttribute('data-eng','urnetwork');d.setAttribute('draggable','true');d.title='Drag to reorder';
 d.innerHTML='<input type="radio" name="nrc-eng" value="urnetwork">'
  +'<div style="flex:1"><b>URnetwork</b> <span class="chip" style="color:#16a34a">30 GB Daily Free</span>'
  +' <span class="chip eng-conn" style="display:none;color:#16a34a">Connected</span>'
  +'<div class="note">حساب فوری رایگان · Best/Auto + کشورها · provider network</div></div>'
  +'<button class="btn sm eng-gear" type="button" title="Settings">⚙</button>';
 list.appendChild(d);
 d.addEventListener('click',function(ev){
  if(ev.target.classList.contains('eng-gear'))return;
  ctl(['set-main','dashboard_engine','urnetwork']).then(function(){
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='urnetwork');});
   var m=document.getElementById('eng-msg');if(m)m.textContent='Selected: urnetwork (shield synced)';
  });
 });
 d.querySelector('.eng-gear').addEventListener('click',function(ev){
  ev.stopPropagation();openPage();});
 return true;
}
var tries=0;
var iv=setInterval(function(){
 tries++;
 if(injectRow()||tries>60)clearInterval(iv);
},500);
var prevGear=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 if(id==='urnetwork'){openPage();return true;}
 return prevGear?prevGear(id):false;
};
/* Refresh restore: this page is built after the navigation block, so
   reopen it here when the saved route/hash says URnetwork. */
window.addEventListener('nrc-open-page',function(ev){
 if(ev&&ev.detail&&ev.detail.page==='eng-urnetwork')openPage();
});
(function(){
 var page='';
 try{
  var h=String(window.location.hash||'');
  if(h.indexOf('#/')===0)page=decodeURIComponent(h.slice(2).split('/')[0]||'');
  if(!page){
   var saved=JSON.parse(localStorage.getItem('nrc-nav-state-v2')||'{}');
   page=saved.page||'';
  }
 }catch(e){}
 if(page==='eng-urnetwork'){
  openPage();
  try{
   var st=JSON.parse(localStorage.getItem('nrc-nav-state-v2')||'{}');
   var y=Number(st.scrollY)||0;
   if(y>0)setTimeout(function(){window.scrollTo(0,y);},250);
  }catch(e){}
 }
})();
})();

/* nrc-nord-app-v218: NordVPN Access Token first; menu after save (account token,
   protocol NordLynx only, country/city/server list with
   flags+load+real ping, Kill Switch, custom DNS, auto-connect),
   Outline ss://+ssconf:// page, and a persistent URnetwork row
   (re-injected whenever the engines list is re-rendered). */
(function(){
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flagImg(cc){
 if(!cc||String(cc).length!==2)return '<span>🌐</span>';
 return '<img loading="lazy" src="/luci-static/resources/narcic/flags/'+String(cc).toLowerCase()+'.png" alt="" style="width:28px;height:20px;border-radius:6px;vertical-align:middle;flex:none;object-fit:cover;border:1px solid rgba(15,23,42,.10);box-shadow:0 2px 7px rgba(15,23,42,.15)" onerror="this.outerHTML=\'🌐\'">';
}
function nmsg(t){var e=document.getElementById('nord-msg');if(e)e.textContent=t||'';}
function omsg(t){var e=document.getElementById('outline-msg');if(e)e.textContent=t||'';}
var nordState={account:null,countries:[],servers:[],cache:{},openCid:null,showN:60,loading:false,carrier:'aether',profiles:[],carrierProfile:''};

function nordCss(){
 return '<style>'
 /* NordVPN Windows app dark theme: exact Nord palette, big desktop layout */
 +'.nordapp{position:relative;background:#1d1d27;color:#ffffff;border-radius:18px;padding:0;width:100%;max-width:none;margin:0;box-sizing:border-box;overflow:hidden;border:1px solid #34344a;font-size:17px}'
 +'.nordapp *{box-sizing:border-box}'
 +'.nord-top{cursor:move;user-select:none;display:flex;align-items:center;gap:16px;padding:22px 30px;background:#23232f;border-bottom:1px solid #34344a;flex-wrap:wrap}'
 +'.nord-logo{font-size:28px;font-weight:800;letter-spacing:.2px;color:#fff}.nord-logo span{color:#4687ff}'
 +'.nord-status{font-size:14px;color:#a9a9bd}.nord-status b{color:#fff}'
 +'.nord-sel{font-size:15px;color:#e6e6f0;margin-inline-start:auto}'
 +'.nord-grid{display:grid;grid-template-columns:440px 1fr;min-height:780px}'
 +'.nord-grid.sub-open{grid-template-columns:440px 400px 1fr}'
 +'.nord-subdrawer{background:#20202c;border-inline-end:1px solid #34344a;padding:18px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}'
 +'.nord-subdrawer h4{margin:0;font-size:16px;color:#fff;flex:1}'
 +'.nord-sub{overflow-y:auto;overflow-x:hidden;flex:1;max-height:920px;scrollbar-width:thin}'
 +'.nord-side{background:#23232f;border-inline-end:1px solid #34344a;padding:22px 18px;display:flex;flex-direction:column;gap:12px}'
 +'.nord-side h4{margin:0 4px;font-size:16px;color:#fff}'
 +'.nord-main{padding:34px 42px;background:radial-gradient(900px 480px at 50% -80px,#2b3550 0,#1d1d27 62%)}'
 +'.nord-hero{text-align:center;padding:26px 10px 8px}'
 +'.nord-shield{width:156px;height:156px;margin:0 auto 16px;border-radius:50%;background:#2a2a38;border:3px solid #4687ff;display:flex;align-items:center;justify-content:center;font-size:68px;color:#4687ff}'
 +'.nord-shield.on{border-color:#00b67a;color:#00b67a}'
 +'.nord-hero h3{margin:0;font-size:32px;color:#fff}'
 +'.nord-bigbtn{display:block;width:min(400px,100%);margin:24px auto 8px;padding:20px;border:0;border-radius:999px;background:#4687ff;color:#fff;font-size:22px;font-weight:700;cursor:pointer}'
 +'.nord-bigbtn:hover{background:#5b96ff}.nord-bigbtn.danger{background:#e5484d}'
 +'.nord-card{background:#2a2a38;border:1px solid #3a3a4d;border-radius:14px;padding:24px;margin-top:22px}'
 +'.nord-card h4{margin:0 0 12px;font-size:16px;color:#fff}'
 +'.nord-input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #3a3a4d;background:#1d1d27;color:#fff;font-size:15px}'
 +'.nord-row{display:flex;align-items:center;gap:11px;padding:15px 14px;border-radius:12px;cursor:pointer}'
 +'.nord-row:hover{background:#2e2e40}.nord-row.on{background:#2e3a5c}'
 +'.nord-row .grow{flex:1;min-width:0}.nord-row b{color:#fff;font-size:15px}'
 +'.nord-chev{color:#a9a9bd;font-size:13px;flex:none}'
  +'.nord-row.open-head{background:#2e3a5c;outline:1px solid #4687ff}'
 +'.nord-capsule{display:flex;align-items:center;gap:6px;background:#1d1d27;border:1px solid #3a3a4d;border-radius:999px;padding:4px}'
 +'.nord-capsule button{border:0;border-radius:999px;padding:8px 14px;background:#4687ff;color:#fff;cursor:pointer;font-size:13px;font-weight:700;white-space:nowrap}'
 +'.nord-capsule select{border:0;background:transparent;color:#e6e6f0;font-size:13px;outline:none;cursor:pointer}'
 +'.nord-capsule select option{background:#23232f;color:#fff}'
 +'.nord-srow{display:flex;align-items:center;gap:9px;padding:9px 10px;border-radius:8px}'
 +'.nord-srow:hover{background:#2a2a38}.nord-srow.on{background:#2e3a5c}'
 +'.nord-srow .grow{flex:1;min-width:0}.nord-srow b{color:#fff;font-size:14px}'
 +'.nord-note{color:#a9a9bd;font-size:13px;margin-top:2px}'
 +'.nord-chip{background:#3a3a4d;color:#e6e6f0;border-radius:999px;padding:2px 9px;font-size:12px;white-space:nowrap}'
 +'.nord-btn{background:#3a3a4d;color:#fff;border:0;border-radius:999px;padding:8px 16px;cursor:pointer;font-size:14px}'
 +'.nord-btn.primary{background:#4687ff}.nord-btn:hover{filter:brightness(1.15)}'
 +'.nord-scroll{overflow-y:auto;overflow-x:hidden;flex:1;min-height:300px;max-height:920px;scrollbar-width:thin}'
 +'.nord-seg{display:flex;background:#1d1d27;border:1px solid #3a3a4d;border-radius:999px;padding:4px;gap:4px}'
 +'.nord-seg button{flex:1;border:0;border-radius:999px;padding:10px;background:transparent;color:#a9a9bd;cursor:pointer;font-size:15px;font-weight:600}'
 +'.nord-seg button.on{background:#4687ff;color:#fff}'
 +'.nord-switch{position:relative;width:52px;height:30px;flex:none}'
 +'.nord-switch input{opacity:0;width:100%;height:100%;position:absolute;margin:0;cursor:pointer;z-index:2}'
 +'.nord-switch i{position:absolute;inset:0;background:#3a3a4d;border-radius:999px}'
 +'.nord-switch i:before{content:"";position:absolute;width:24px;height:24px;border-radius:50%;background:#fff;top:3px;inset-inline-start:3px}'
 +'.nord-switch input:checked+i{background:#4687ff}'
 +'.nord-switch input:checked+i:before{transform:translateX(-22px)}'
 +'[dir=ltr] .nord-switch input:checked+i:before{transform:translateX(22px)}'
 +'.nord-setrow{display:flex;align-items:center;gap:12px;padding:12px 2px;border-bottom:1px solid #34344a}'
 +'.nord-setrow:last-child{border-bottom:0}'
 +'.nord-msg{color:#a9a9bd;font-size:14px;padding:12px 24px;min-height:20px;text-align:center;background:#23232f}'
 +'.nord-rsz{position:absolute;z-index:30;touch-action:none}'
 +'.nord-rsz-e{top:0;right:0;width:14px;height:100%;cursor:ew-resize}'
 +'.nord-rsz-w{top:0;left:0;width:14px;height:100%;cursor:ew-resize}'
 +'.nord-rsz-s{bottom:0;left:0;width:100%;height:14px;cursor:ns-resize}'
 +'.nord-rsz-n{top:0;left:0;width:100%;height:14px;cursor:ns-resize}'
 +'.nord-rsz-ne{top:0;right:0;width:26px;height:26px;cursor:nesw-resize}'
 +'.nord-rsz-nw{top:0;left:0;width:26px;height:26px;cursor:nwse-resize}'
 +'.nord-rsz-se{bottom:0;right:0;width:26px;height:26px;cursor:nwse-resize}'
 +'.nord-rsz-sw{bottom:0;left:0;width:26px;height:26px;cursor:nesw-resize}'
 +'.nord-rsz-se:after,.nord-rsz-sw:after{content:"";position:absolute;bottom:4px;width:12px;height:12px;border-bottom:3px solid #4687ff}'
 +'.nord-rsz-se:after{right:4px;border-right:3px solid #4687ff}'
 +'.nord-rsz-sw:after{left:4px;border-left:3px solid #4687ff}'
 +'#page-eng-nordvpn{padding:0!important;overflow:visible!important}'
 +'.nrc2:has(.nordapp),.nrc2 .page:has(.nordapp),.nrc2 .content:has(.nordapp),#maincontent:has(.nordapp),.cbi-map:has(.nordapp){overflow:visible!important}'
 +'.nordapp{z-index:50}'
 +'@media(max-width:900px){.nord-grid{grid-template-columns:1fr}.nord-main{order:-1;padding:18px}.nord-scroll{max-height:520px}.nord-sel{margin-inline-start:0}}'
 +'.nordapp .ws-carrier-card{margin:12px 0 4px;padding:16px;border-radius:18px;background:radial-gradient(420px 180px at 85% -30px,rgba(70,135,255,.30),transparent 65%),linear-gradient(150deg,#26304a,#222634 58%,#20202c);border:1px solid rgba(70,135,255,.38);box-shadow:0 16px 34px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.07)}'
 +'.nordapp .ws-carrier-head{display:flex;align-items:center;gap:12px;margin-bottom:13px}'
 +'.nordapp .ws-carrier-icon{width:46px;height:46px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:15px;font-size:23px;background:linear-gradient(145deg,#4687ff,#2b5fd9);box-shadow:0 10px 22px rgba(70,135,255,.30)}'
 +'.nordapp .ws-carrier-title{color:#fff;font-size:17px;font-weight:800;line-height:1.35}'
 +'.nordapp .ws-carrier-sub{color:#b9c7d9;font-size:12.5px;margin-top:2px;line-height:1.6}'
 +'.nordapp #nord-carrier-box .nord-seg{background:rgba(10,14,20,.42);border-color:rgba(255,255,255,.12);padding:5px;box-shadow:inset 0 2px 8px rgba(0,0,0,.28)}'
 +'.nordapp #nord-carrier-box .nord-seg button{padding:11px 8px;transition:all .22s ease}'
 +'.nordapp #nord-carrier-box .nord-seg button.on{background:linear-gradient(135deg,#4687ff,#2b5fd9);box-shadow:0 8px 18px rgba(70,135,255,.28)}'
 +'.nordapp .ws-carrier-label{display:block;margin-top:14px;color:#d8e2f2!important;font-weight:700}'
 +'.nordapp #nord-carrier-profile{margin-top:7px!important;border-radius:13px;background:rgba(10,14,20,.46);border-color:rgba(255,255,255,.14);padding:12px 13px}'
 +'.nordapp .carrier-profile-card{align-items:center!important}'
 +'.nordapp .carrier-avatar{width:44px;height:44px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:14px;color:#fff;font-weight:900;font-size:17px;background:linear-gradient(145deg,#4687ff,#6d5df6);box-shadow:0 9px 20px rgba(70,135,255,.28)}'
 +'.nordapp .carrier-profile-card.on .carrier-avatar{background:linear-gradient(145deg,#00c985,#087f5b);box-shadow:0 9px 20px rgba(0,182,122,.32)}'
 +'.nordapp .carrier-endpoint{color:#aeb9c6;font-size:12px;margin-top:4px;word-break:break-all}'
 +'.nordapp .carrier-proto{display:inline-block;margin-top:6px;padding:2px 9px;border-radius:999px;background:rgba(70,135,255,.18);border:1px solid rgba(70,135,255,.28);color:#bcd4ff;font-size:11.5px;font-weight:700}'
 +'.nordapp .carrier-check{flex:none;display:flex;align-items:center;gap:5px;padding:7px 11px;border-radius:999px;background:rgba(0,182,122,.20);border:1px solid rgba(0,182,122,.45);color:#55e6b2;font-size:12.5px;font-weight:800}'
 +'</style>';
}
try{window.__nordCss=nordCss;}catch(e){}
function nordHtml(){
 return nordCss()+'<div class="nordapp">'
 +'<div class="nord-top"><div class="nord-logo">Nord<span>VPN</span></div>'
 +'<div class="nord-status" id="nord-account">…</div>'
 +'<div class="nord-sel" id="nord-selected"></div></div>'
 +'<div id="nord-token-box"><div class="nord-card" style="margin:22px"><h4>ورود به حساب NordVPN</h4>'
 +'<p class="nord-note">Access Token را از Nord Account ← NordVPN ← Advanced settings ← Set up NordVPN manually بگیرید و فقط همین‌جا روی روتر بزنید؛ توکن و اعتبارنامه فقط روی مودم می‌مانند.</p>'
 +'<input class="nord-input" id="nord-token" type="password" dir="ltr" placeholder="Access Token (فقط روی مودم)" autocomplete="off">'
 +'<button class="nord-bigbtn" id="nord-token-save" type="button">ذخیره Access Token و ورود</button></div></div>'
 +'<div id="nord-menu" style="display:none"><div class="nord-grid" id="nord-grid">'
 +'<aside class="nord-side"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h4 style="flex:1">کشورها</h4>'
 +'<div class="nord-capsule"><button type="button" id="nord-ping-all">⚡ تست همه سرورها</button>'
 +'<select id="nord-sort"><option value="ping">کمترین پینگ</option><option value="load">کمترین بار</option><option value="name">نام</option></select></div></div>'
 +'<input class="nord-input" id="nord-search" placeholder="جستجوی کشور…">'
 +'<div class="nord-scroll" id="nord-countries"></div>'
 +'<button class="nord-btn" id="nord-refresh" type="button">به‌روزرسانی کشورها و سرورها</button></aside>'
 +'<aside class="nord-subdrawer" id="nord-subdrawer" style="display:none">'
 +'<div style="display:flex;align-items:center;gap:8px"><h4 id="nord-sub-title">سرورها</h4>'
 +'<button class="nord-btn" type="button" id="nord-sub-close">بستن ✕</button></div>'
 +'<div class="nord-sub" id="nord-sub"></div></aside>'
 +'<main class="nord-main"><div class="nord-hero">'
 +'<div class="nord-shield" id="nord-shield">🛡</div>'
 +'<h3 id="nord-hero-title">NordVPN</h3>'
 +'<div class="nord-note" id="nord-hero-sub">کشور را از لیست انتخاب کنید؛ سرورهایش زیر همان کشور باز می‌شوند</div>'
 +'<button class="nord-bigbtn" id="nord-connect" type="button">اتصال سریع</button>'
 +'<button class="nord-bigbtn danger" id="nord-disconnect" type="button" style="display:none">قطع اتصال</button></div>'
 +'<div class="nord-card"><h4>تنظیمات</h4>'
 +'<div class="nord-setrow"><div style="flex:1"><b>پروتکل</b><div class="nord-note">NordLynx سریع‌ترین است؛ OpenVPN UDP و TCP هم واقعی کار می‌کنند</div></div>'
 +'<select class="nord-input" id="nord-protocol" style="width:210px;flex:none">'
 +'<option value="nordlynx">NordLynx (WireGuard)</option>'
 +'<option value="openvpn_udp">OpenVPN (UDP)</option>'
 +'<option value="openvpn_tcp">OpenVPN (TCP)</option>'
 +'<option value="ikev2">IKEv2/IPsec</option></select></div>'
 +'<div class="nord-note" style="padding:4px 2px">NordWhisper فقط داخل اپ رسمی Nord است و روی روتر/OpenWrt راه اجرای واقعی ندارد؛ برای همین دکمه نمایشی نگذاشتیم.</div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>زنجیره</b><div class="nord-note">Nord از داخل حامل وصل شود؛ خروجی نهایی Nord است؛ همه پروتکل‌ها زنجیره‌ای کار می‌کنند</div></div>'
 +'<label class="nord-switch"><input type="checkbox" id="nord-chain"><i></i></label></div>'
 +'<div id="nord-carrier-box" class="ws-carrier-card" style="display:none"><div class="ws-carrier-head"><div class="ws-carrier-icon">⛓</div><div><div class="ws-carrier-title">Carrier · حامل زنجیره</div><div class="ws-carrier-sub">Nord از داخل این حامل وصل می‌شود و خروجی نهایی Nord است</div></div></div>'
 +'<div class="nord-seg"><button type="button" id="nord-carrier-aether">Aether</button><button type="button" id="nord-carrier-firefox">Firefox</button></div>'
 +'<label class="nord-note ws-carrier-label">Carrier Profile — پروفایل Aether از Servers<select class="nord-input" id="nord-carrier-profile"></select></label>'
 +'<div id="nord-carrier-list" style="margin-top:11px"></div></div>'
 +'<label class="nord-note" style="display:block;margin-top:12px">DNS سفارشی<input class="nord-input" id="nord-dns" dir="ltr" placeholder="103.86.96.100" style="margin-top:6px"></label>'
 +'<div class="nord-setrow"><div style="flex:1"><b>Kill Switch</b><div class="nord-note">اگر تونل قطع شد اینترنت LAN بسته بماند</div></div>'
 +'<label class="nord-switch"><input type="checkbox" id="nord-kill"><i></i></label></div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>اتصال خودکار</b><div class="nord-note">اتصال Nord هنگام روشن شدن مودم</div></div>'
 +'<label class="nord-switch"><input type="checkbox" id="nord-auto"><i></i></label></div>'
 +'<div class="nord-note" style="padding:8px 2px">اندازه منو: از گوشه‌ها و لبه‌های منو بکش تا بزرگ/کوچک شود؛ اندازه روی مودم ثابت می‌ماند.</div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'
 +'<button class="nord-btn primary" id="nord-settings-save" type="button">ذخیره تنظیمات</button>'
 +'<button class="nord-btn" id="nord-token-change" type="button">تعویض Access Token</button></div></div>'
 +'</main></div></div>'
 +'<div class="nord-msg" id="nord-msg"></div>'
 +'<div class="nord-rsz nord-rsz-e" data-rsz="e"></div><div class="nord-rsz nord-rsz-w" data-rsz="w"></div>'
 +'<div class="nord-rsz nord-rsz-s" data-rsz="s"></div><div class="nord-rsz nord-rsz-n" data-rsz="n"></div>'
 +'<div class="nord-rsz nord-rsz-se" data-rsz="se"></div><div class="nord-rsz nord-rsz-ne" data-rsz="ne"></div>'
 +'<div class="nord-rsz nord-rsz-nw" data-rsz="nw"></div>'
 +'<div class="nord-rsz nord-rsz-sw" data-rsz="sw"></div>'
 +'</div>';
}
function nordRenderSub(){
 var cid=nordState.openCid; if(cid===null)return;
 var box=document.getElementById('nord-sub'); if(!box)return;
 var list=(nordState.servers||[]).slice();
 var sortMode=nordState.sort||'ping';
 list.sort(function(a,b){
  if(sortMode==='name')return String(a.name).localeCompare(String(b.name));
  if(sortMode==='load')return (a.load||999)-(b.load||999);
  var pa=(a.ping==null?999999:a.ping),pb=(b.ping==null?999999:b.ping);
  return pa!==pb?pa-pb:(a.load||999)-(b.load||999);
 });
 if(nordState.loading){box.innerHTML='<div class="nord-note" style="padding:10px">در حال گرفتن سرورها…</div>';return;}
 if(nordState.loadError){box.innerHTML='<div class="nord-note" style="padding:10px">'+esc(nordState.loadError)+'</div>'
  +'<div style="padding:0 10px 10px"><button class="nord-btn" type="button" data-act="retry">تلاش دوباره</button></div>';return;}
 if(!list.length){box.innerHTML='<div class="nord-note" style="padding:10px">سروری در لیست نیست.</div>';return;}
 var sel=(nordState.account||{}).hostname||'';
 var shown=list.slice(0,nordState.showN);
 box.innerHTML='<div class="nord-note" style="padding:6px 10px">'+list.length+' سرور · '+(sortMode==='ping'?'سریع‌ترین (کمترین پینگ) اول':sortMode==='load'?'کم‌بارترین اول':'به ترتیب نام')+'</div>'
  +shown.map(function(sv){
   var on=sv.hostname===sel;
   return '<div class="nord-srow'+(on?' on':'')+'">'+flagImg(sv.code)
   +'<div class="grow"><b>'+esc(sv.name)+'</b> <span class="nord-chip">load '+esc(sv.load)+'%</span>'+(sv.dedicated?' <span class="nord-chip">Dedicated IP</span>':'')
   +(on?' <span class="nord-chip" style="color:#00b67a">انتخاب‌شده</span>':'')
   +'<div class="nord-note">'+esc(sv.city)+'</div></div>'
   +'<span class="nord-chip" id="nord-ping-'+esc(sv.hostname)+'">'+(sv.ping!=null?Math.round(sv.ping)+' ms':'— ms')+'</span>'
   +'<button class="nord-btn" type="button" data-act="ping" data-host="'+esc(sv.hostname)+'">⚡</button>'
   +'<button class="nord-btn '+(on?'':'primary')+'" type="button" data-act="select" data-host="'+esc(sv.hostname)+'">انتخاب</button>'
   +'</div>';
  }).join('')
  +(list.length>nordState.showN?'<div style="padding:8px 10px"><button class="nord-btn" type="button" data-act="more">نمایش بیشتر ('+(list.length-nordState.showN)+' سرور دیگر)</button></div>':'');
}
function nordRenderServers(){nordRenderSub();}
function nordFillCountries(){
 var box=document.getElementById('nord-countries');if(!box)return;
 var cur=String((nordState.account||{}).country_id||'');
 var q=((document.getElementById('nord-search')||{}).value||'').trim().toLowerCase();
 var list=nordState.countries.filter(function(c){return !q||String(c.name).toLowerCase().indexOf(q)>=0||String(c.code).toLowerCase()===q;});
 function row(cid,flag,name,note){
  var open=String(nordState.openCid)===String(cid);
  return '<div class="nord-row'+(String(cid)===cur?' on':'')+(open?' open-head':'')+'" data-cid="'+esc(cid)+'">'+flag
   +'<div class="grow"><b>'+esc(name)+'</b><div class="nord-note">'+esc(note)+'</div></div>'
   +'<span class="nord-chev">'+(open?'◀':'▶')+'</span></div>';
 }
 if(!list.length&&!q){box.innerHTML='<div class="nord-note" style="padding:12px">در حال گرفتن لیست کشورها از کش مودم…</div>';nordSyncDrawer();return;}
 box.innerHTML=(!q?row('','<span>🌐</span>','بهترین سرور خودکار','Recommended'):'')
  +list.map(function(c){
   var cities=(c.cities||[]).map(function(x){return x.name;}).join('، ');
   return row(c.id,flagImg(c.code),c.name,c.serverCount+' سرور'+(cities?' · '+cities:''));
  }).join('');
 nordSyncDrawer();
}
function nordSyncDrawer(){
 var open=nordState.openCid!==null;
 var dr=document.getElementById('nord-subdrawer');
 var gr=document.getElementById('nord-grid');
 if(dr)dr.style.display=open?'flex':'none';
 if(gr)gr.className='nord-grid'+(open?' sub-open':'');
 if(open){var c=(nordState.countries||[]).filter(function(x){return String(x.id)===String(nordState.openCid);})[0];
  var t=document.getElementById('nord-sub-title');
  if(t)t.textContent=c?('سرورهای '+c.name):'بهترین سرور خودکار';
  nordRenderSub();}
}
function nordLoadServers(force){
 var cid=String(nordState.openCid===null?'':nordState.openCid);
 var proto=(document.getElementById('nord-protocol')||{}).value||'nordlynx';
 var key=cid+'|'+proto;
 if(!force&&nordState.cache[key]){nordState.servers=nordState.cache[key];nordState.loading=false;nordState.loadError='';nordRenderSub();return Promise.resolve();}
 nordState.loading=true;nordState.loadError='';nordRenderSub();
 var args=['nord-servers',cid]; if(force)args.push('force');
 return ctl(args).then(function(out){
  var j=[];try{j=JSON.parse(out);}catch(e){}
  nordState.loading=false;
  if(j&&j.error){nordState.loadError=j.error;nordState.servers=[];nordRenderSub();return;}
  nordState.servers=Array.isArray(j)?j:[];
  nordState.cache[key]=nordState.servers;
  var _cc=(nordState.countries||[]).filter(function(x){return String(x.id)===String(cid);})[0];if(_cc&&nordState.servers.length){_cc.serverCount=nordState.servers.length;nordFillCountries();}
  nordRenderSub();
 }).catch(function(e){
  nordState.loading=false;
  var m=String(e&&e.message||e);
  try{var j=JSON.parse(m.replace(/\s*\(exit=\d+\)\s*$/,''));if(j.error)m=j.error;}catch(_){}
  nordState.loadError=m;nordState.servers=[];nordRenderSub();
 });
}
function nordOpenCountry(cid){
 if(String(nordState.openCid)===String(cid)){nordState.openCid=null;nordFillCountries();return;}
 nordState.openCid=String(cid);nordState.showN=60;
 if(!nordState.account)nordState.account={};
 nordState.account.country_id=String(cid);
 nordFillCountries();
 nordLoadServers(false).then(function(){
  var list=nordState.servers||[];
  var cur=(nordState.account||{}).hostname||'';
  if(list.length&&!list.some(function(x){return x.hostname===cur;})){
   var best=list.slice().sort(function(a,b){
    var pa=(a.ping==null?999999:a.ping),pb=(b.ping==null?999999:b.ping);
    return pa!==pb?pa-pb:(a.load||999)-(b.load||999);})[0];
   if(best)nordSelectServer(best.hostname,true);
  }
 });
}
function nordSelectServer(h,auto){
 nmsg(auto?'سرور این کشور انتخاب شد؛ در حال ساخت کانفیگ روی مودم…':'در حال ساخت کانفیگ این سرور روی مودم…');
 return ctl(['nord-select',h]).then(function(out){ if(window.__setDashEngine)window.__setDashEngine('nordvpn');
  if(!nordState.account)nordState.account={};
  nordState.account.hostname=h;
  nordRenderSub();nordFillCountries();
  nmsg(String(out||'').trim()+' سرور انتخاب‌شده عوض شد ✓');
  var was=nordState.connected||nordState.connecting;
  return nordRefresh(false).then(function(){
   if(was){nmsg('سرور عوض شد؛ Nord با سرور تازه دوباره وصل می‌شود…');
    return ctl(['engine-connect-bg','nordvpn']).then(function(){pollNord(100);});}
  });
 }).catch(function(e){nmsg('انتخاب سرور نشد: '+e);});
}
function nordRefresh(loadLists){
 return ctl(['nord-account']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  nordState.account=j;
  var st=document.getElementById('nord-account');
  if(st)st.textContent=j.has_credentials
   ?('حساب Nord روی مودم وصل است'+(j.expiry?' · پایان اشتراک: '+j.expiry:'')
     +(j.hostname?' · سرور: '+j.server_name+' ('+j.city+'، '+j.country+')':' · هنوز سروری انتخاب نشده'))
   :'حساب Nord هنوز روی مودم وارد نشده؛ Access Token را بزنید.';
  var tb=document.getElementById('nord-token-box');var nm=document.getElementById('nord-menu');
  if(j.has_credentials&&!nm){var pg=document.getElementById('page-eng-nordvpn');if(pg){pg.innerHTML=nordHtml();nordWire();tb=document.getElementById('nord-token-box');nm=document.getElementById('nord-menu');var st2=document.getElementById('nord-account');if(st2&&st)st2.textContent=st.textContent;}}
  if(tb)tb.style.display=j.has_credentials?'none':'block';
  if(nm){if(j.has_credentials)nm.style.display='block';else nm.remove();}
  var p=document.getElementById('nord-protocol');if(p)p.value=j.protocol||'nordlynx';
  var d=document.getElementById('nord-dns');if(d)d.value=j.dns||'103.86.96.100';
  var k=document.getElementById('nord-kill');if(k)k.checked=!!j.kill_switch;
  var a=document.getElementById('nord-auto');if(a)a.checked=!!j.auto_connect;
  var ch=document.getElementById('nord-chain');if(ch)ch.checked=!!j.chain;
  nordState.carrier=(j.carrier==='firefox')?'firefox':'aether';
  if(j.carrier_profile)nordState.carrierProfile=j.carrier_profile;
  nordLoadCarrierProfiles();
  nordApplyScale(j.scale||100);nordApplyWidth(j.width||0);nordApplyPos(j.pos_x||0,j.pos_y||0);
  nordSyncChain();
  var sel2=document.getElementById('nord-selected');
  if(sel2)sel2.innerHTML=j.hostname?(flagImg(j.country_code)+' <b>'+esc(j.country)+'</b> · '+esc(j.city)+' · '+esc(j.server_name)):'';
  ctl(['status-json']).then(function(o){var sj={};try{sj=JSON.parse(o);}catch(e){}
   nordState.connected=!!(sj.enabled&&sj.engine==='nordvpn'&&sj.connect_state==='ok');
   nordState.connecting=(sj.connect_state==='connecting'&&(sj.dashboard_engine==='nordvpn'||sj.engine==='nordvpn'));
   var cn=document.getElementById('nord-connect'),dc=document.getElementById('nord-disconnect');
   if(cn)cn.style.display=(nordState.connected||nordState.connecting)?'none':'block';
   if(dc){dc.style.display=(nordState.connected||nordState.connecting)?'block':'none';dc.textContent=nordState.connecting?'انصراف و قطع اتصال':'قطع اتصال';}
   var sh=document.getElementById('nord-shield');if(sh)sh.className='nord-shield'+(nordState.connected?' on':'');
   var ht=document.getElementById('nord-hero-title');if(ht)ht.textContent=nordState.connected?'متصل است':'NordVPN';
   var hs=document.getElementById('nord-hero-sub');
   if(nordState.connected&&st)st.innerHTML='<b style="color:#00b67a">متصل</b> · خروج واقعی: '+esc(sj.exit_loc||'')+' '+esc(sj.exit_city||'');
   if(hs)hs.textContent=nordState.connected?('خروج واقعی: '+(sj.exit_loc||'')+' '+(sj.exit_city||'')):'کشور را از لیست انتخاب کنید؛ سرورهایش زیر همان کشور باز می‌شوند';
  }).catch(function(){});
  if(loadLists){
   return ctl(loadLists==='force'?['nord-countries','force']:['nord-countries']).then(function(out2){
    var c=[];try{c=JSON.parse(out2);}catch(e){}
    if(c&&c.error){nmsg(c.error);return;}
    nordState.countries=Array.isArray(c)?c:[];
    nordFillCountries();
    return Promise.resolve();
   });
  }
  nordRenderServers();
 }).catch(function(e){nmsg('وضعیت Nord خوانده نشد: '+e);});
}
function nordSaveSettings(){
 if(window.__setDashEngine)window.__setDashEngine('nordvpn');
 var proto=(document.getElementById('nord-protocol')||{}).value||'nordlynx';
 var dns=document.getElementById('nord-dns').value.trim();
 var auto=document.getElementById('nord-auto').checked?'1':'0';
 var kill=document.getElementById('nord-kill').checked?'1':'0';
 var cid=String((nordState.account||{}).country_id||'');
 var chain=document.getElementById('nord-chain').checked?'1':'0';
 var carrier=nordState.carrier==='firefox'?'firefox':'aether';
 var text='protocol='+proto+'\ndns='+dns+'\nauto='+auto+'\nkill='+kill+'\ncountry_id='+cid+'\nchain='+chain+'\ncarrier='+carrier+'\ncarrier_profile='+(nordState.carrierProfile||'')+'\n';
 return fs.write('/tmp/narcic-nord.txt',text).then(function(){
  return ctl(['nord-settings-save']);
 }).then(function(out){nmsg(String(out||'').trim()+' ✓ در حافظه اصلی مودم ذخیره شد');return nordRefresh(false);});
}
function nordApplyScale(v){
 v=Math.max(70,Math.min(160,parseInt(v,10)||100));
 var app=document.querySelector('#page-eng-nordvpn .nordapp');if(app)app.style.zoom=(v/100);
 nordState.scale=v;
}
function nordApplyWidth(w){
 w=parseInt(w,10)||0;
 var app=document.querySelector('#page-eng-nordvpn .nordapp');if(!app)return;
 if(w>220)w=220;
 if(w>=40){app.style.width=w+'%';app.style.maxWidth='none';app.style.margin='0';nordState.width=w;}
 else{app.style.width='100%';app.style.maxWidth='none';app.style.margin='0';nordState.width=100;}
}
function nordApplyPos(x,y){
 nordState.posX=parseInt(x,10)||0;nordState.posY=parseInt(y,10)||0;
 var app=document.querySelector('#page-eng-nordvpn .nordapp');if(!app)return;
 app.style.transform='translate('+nordState.posX+'px,'+nordState.posY+'px)';
}
function nordCarrierProfiles(){
 var sel=document.getElementById('nord-carrier-profile'),box=document.getElementById('nord-carrier-list'); if(!sel||!box)return;
 sel.innerHTML=(nordState.profiles||[]).map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===nordState.carrierProfile?' selected':'')+'>'+esc(p.name||p.id)+' · '+esc(p.protocol||'')+(p.server?' · '+esc(p.server+':'+(p.port||'')):' · endpoint خالی')+'</option>';}).join('');
 box.innerHTML=(nordState.profiles||[]).map(function(p){var on=p.id===nordState.carrierProfile;
  return '<div class="nord-srow carrier-profile-card'+(on?' on':'')+'"><div class="carrier-avatar">'+esc(String(p.name||p.id||'A').trim().charAt(0).toUpperCase())+'</div><div class="grow"><b>'+esc(p.name||p.id)+'</b><div class="carrier-endpoint" dir="ltr">'+(p.server?esc(p.server+':'+(p.port||'')):'endpoint خالی — در Servers اسکن کنید')+'</div>'+(p.protocol?'<span class="carrier-proto" dir="ltr">'+esc(p.protocol)+'</span>':'')+'</div>'
  +(on?'<span class="carrier-check">✓ انتخاب‌شده</span>':'<button class="nord-btn primary" type="button" data-nord-carrier-profile="'+esc(p.id)+'">انتخاب</button>')+'</div>';}).join('')
  ||'<div class="nord-note">پروفایل Aether نیست؛ از Servers → Add بسازید.</div>';
 box.querySelectorAll('[data-nord-carrier-profile]').forEach(function(b){b.onclick=function(){nordApplyCarrierProfile(b.getAttribute('data-nord-carrier-profile'));};});
}
function nordLoadCarrierProfiles(){
 return ctl(['aether-profiles-json']).then(function(o){var j={};try{j=JSON.parse(o);}catch(e){}
  nordState.profiles=j.profiles||[];
  if(!nordState.carrierProfile&&j.selected)nordState.carrierProfile=j.selected;
  nordCarrierProfiles();
 }).catch(function(){});
}
function nordApplyCarrierProfile(id){
 nordState.carrierProfile=id; nordState.carrier='aether';
 var ch=document.getElementById('nord-chain'); if(ch)ch.checked=true;
 nordSyncChain(); nordCarrierProfiles();
 return ctl(['nord-carrier-profile-apply',id]).then(function(){
  nmsg('Carrier Profile انتخاب و ذخیره شد ✓');
  return nordApplyChain();
 }).catch(function(e){nmsg('انتخاب Carrier Profile نشد: '+e);});
}
function nordSyncChain(){
 var ch=document.getElementById('nord-chain');
 var box=document.getElementById('nord-carrier-box');
 if(box)box.style.display=(ch&&ch.checked)?'block':'none';
 var ba=document.getElementById('nord-carrier-aether'),bf=document.getElementById('nord-carrier-firefox');
 if(ba)ba.className=(nordState.carrier!=='firefox')?'on':'';
 if(bf)bf.className=(nordState.carrier==='firefox')?'on':'';
}
function nordApplyChain(){
 nordSyncChain();
 nmsg('در حال ذخیره زنجیره Nord…');
 nordSaveSettings().then(function(){
  if(nordState.connected){
   nmsg('زنجیره عوض شد؛ Nord با تنظیم تازه دوباره وصل می‌شود…');
   return ctl(['engine-connect-bg','nordvpn']).then(function(){pollNord(100);});
  }
 }).catch(function(e){nmsg('ذخیره زنجیره نشد: '+e);});
}
function nordWire(){
 var ts=document.getElementById('nord-token-save');
 if(ts)ts.onclick=function(){
  var tok=document.getElementById('nord-token').value.trim();
  if(!tok){nmsg('Access Token را بزنید.');return;}
  nmsg('در حال ورود به حساب Nord از روی مودم…');
  fs.write('/tmp/narcic-nord-token.txt',tok).then(function(){
   document.getElementById('nord-token').value='';
   return ctl(['nord-token-save']);
  }).then(function(out){nmsg(String(out||'').trim());return nordRefresh(true);})
  .catch(function(e){nmsg('ورود به حساب Nord نشد: '+e);});
 };
 var rf=document.getElementById('nord-refresh');
 if(rf)rf.onclick=function(){
  nmsg('در حال گرفتن همه کشورها و همه سرورهای Nord و ذخیره در کش مودم…');
  nordState.cache={};
  ctl(['nord-countries','force']).then(function(){return ctl(['nord-fetch-all-servers']);})
   .then(function(out){var j={};try{j=JSON.parse(out);}catch(e){}
    nmsg(j.ok?('همه سرورها کش شدند: '+j.total+' سرور در '+j.countries+' کشور ✓ انتخاب فعلی حفظ شد'):'به‌روزرسانی نشد؛ کش قبلی حفظ شد');
    return nordRefresh(false);})
   .then(function(){if(nordState.openCid!==null)return nordLoadServers(false);})
   .catch(function(e){nmsg('به‌روزرسانی نشد؛ کش قبلی حفظ شد: '+e);});
 };
 var sclose=document.getElementById('nord-sub-close');
 if(sclose)sclose.onclick=function(){nordState.openCid=null;nordFillCountries();};
 var pa=document.getElementById('nord-ping-all');
 if(pa)pa.onclick=function(){
  if(nordState.openCid===null||nordState.openCid===''){nmsg('اول یک کشور را باز کن، بعد تست همه سرورهایش را بزن.');return;}
  pa.disabled=true;nmsg('در حال تست پینگ واقعی همه سرورهای این کشور…');document.querySelectorAll('[id^="nord-ping-"]').forEach(function(c){c.textContent='…';});
  ctl(['nord-ping-all',String(nordState.openCid)]).then(function(out){
   var j=[];try{j=JSON.parse(out);}catch(e){}
   pa.disabled=false;
   if(j&&j.error){nmsg(j.error);return;}
   nordState.servers=Array.isArray(j)?j:[];
   var proto=(document.getElementById('nord-protocol')||{}).value||'nordlynx';
   nordState.cache[String(nordState.openCid)+'|'+proto]=nordState.servers;
   nordState.sort='ping';var so=document.getElementById('nord-sort');if(so)so.value='ping';
   nordState.showN=60;var _pc=(nordState.countries||[]).filter(function(x){return String(x.id)===String(nordState.openCid);})[0];if(_pc&&nordState.servers.length)_pc.serverCount=nordState.servers.length;nordFillCountries();nordRenderSub();
   var ok=nordState.servers.filter(function(x){return x.ping!=null;}).length;
   nmsg('تست پینگ تمام شد: '+ok+' سرور جواب دادند؛ سریع‌ترین بالا آمد و روی مودم ذخیره شد ✓');
  }).catch(function(e){pa.disabled=false;nmsg('تست پینگ کامل نشد؛ پینگ‌های ذخیره‌شده روی مودم نشان داده می‌شوند: '+e);var _k=String(nordState.openCid)+'|'+((document.getElementById('nord-protocol')||{}).value||'nordlynx');delete nordState.cache[_k];nordLoadServers(false);});
 };
 var so2=document.getElementById('nord-sort');
 if(so2)so2.onchange=function(){nordState.sort=so2.value;nordRenderSub();};
 var sr=document.getElementById('nord-search');var srT=null;
 if(sr)sr.oninput=function(){clearTimeout(srT);srT=setTimeout(nordFillCountries,120);};
 var cbox=document.getElementById('nord-countries');
 var nordClick=function(ev){
  var btn=ev.target.closest?ev.target.closest('[data-act]'):null;
  if(btn){
   ev.stopPropagation();
   var act=btn.getAttribute('data-act'),h=btn.getAttribute('data-host');
   if(act==='more'){nordState.showN+=80;nordRenderSub();return;}
   if(act==='retry'){nordLoadServers(true);return;}
   if(act==='ping'){
    var chip=document.getElementById('nord-ping-'+h);if(chip)chip.textContent='…';
    ctl(['nord-ping',h]).then(function(out){var j={};try{j=JSON.parse(out);}catch(e){}
     if(chip)chip.textContent=j.ok?(Math.round(j.ms)+' ms'):'fail';
    }).catch(function(){if(chip)chip.textContent='fail';});
    return;
   }
   if(act==='select'){nordSelectServer(h,false);return;}
  }
  var row=ev.target.closest?ev.target.closest('[data-cid]'):null;
  if(row)nordOpenCountry(row.getAttribute('data-cid'));
 };
 if(cbox)cbox.onclick=nordClick;
 var subBox=document.getElementById('nord-subdrawer');
 if(subBox)subBox.onclick=nordClick;
 var chb=document.getElementById('nord-chain');
 if(chb)chb.onchange=function(){nordApplyChain();};
 var ca=document.getElementById('nord-carrier-aether');
 if(ca)ca.onclick=function(){nordState.carrier='aether';nordApplyChain();};
 var cf=document.getElementById('nord-carrier-firefox');
 if(cf)cf.onclick=function(){nordState.carrier='firefox';nordApplyChain();};
 var cp=document.getElementById('nord-carrier-profile');
 if(cp)cp.onchange=function(){nordApplyCarrierProfile(this.value);};
 var pr=document.getElementById('nord-protocol');
 if(pr)pr.onchange=function(){
  nordState.cache={};
  nmsg('در حال ذخیره پروتکل Nord…');
  nordSaveSettings().then(function(){
   if(nordState.openCid!==null)nordLoadServers(false);
   if(nordState.connected){nmsg('پروتکل عوض شد؛ Nord با پروتکل تازه دوباره وصل می‌شود…');
    return ctl(['engine-connect-bg','nordvpn']).then(function(){pollNord(100);});}
  }).catch(function(e){nmsg('ذخیره پروتکل نشد: '+e);});
 };
 var topBar=document.querySelector('#page-eng-nordvpn .nord-top');
 if(topBar)topBar.onpointerdown=function(ev){
  if(ev.target.closest&&ev.target.closest('button,select,input,a'))return;
  ev.preventDefault();
  var startX=ev.clientX,startY=ev.clientY;
  var baseX=nordState.posX||0,baseY=nordState.posY||0;
  function mv(e){nordApplyPos(baseX+(e.clientX-startX),baseY+(e.clientY-startY));}
  function up(){
   document.removeEventListener('pointermove',mv);
   document.removeEventListener('pointerup',up);
   ctl(['nord-pos-save',String(nordState.posX||0),String(nordState.posY||0)])
    .then(function(o){nmsg(String(o||'').trim());}).catch(function(){});
  }
  document.addEventListener('pointermove',mv);
  document.addEventListener('pointerup',up);
 };
 document.querySelectorAll('#page-eng-nordvpn .nord-rsz').forEach(function(h){
  h.onpointerdown=function(ev){
   ev.preventDefault();ev.stopPropagation();
   var app=document.querySelector('#page-eng-nordvpn .nordapp');if(!app)return;
   var dir=h.getAttribute('data-rsz');
   var startX=ev.clientX,startY=ev.clientY;
   var startScale=nordState.scale||100;
   var startW=app.getBoundingClientRect().width||1;
   var startH=app.getBoundingClientRect().height||1;
   var startWidth=nordState.width||100;var parentW=(app.parentElement?app.parentElement.getBoundingClientRect().width:startW)||startW;
   function mv(e){
    var dx=e.clientX-startX,dy=e.clientY-startY;
    if(dir==='e'||dir==='se'||dir==='ne')nordApplyWidth(Math.round(startWidth+dx/parentW*100));
    if(dir==='w'||dir==='sw'||dir==='nw')nordApplyWidth(Math.round(startWidth-dx/parentW*100));
    if(dir==='s'||dir==='se'||dir==='sw')nordApplyScale(Math.round(startScale*(startH+dy)/startH));
    if(dir==='n'||dir==='ne'||dir==='nw')nordApplyScale(Math.round(startScale*(startH-dy)/startH));
   }
   function up(){
    document.removeEventListener('pointermove',mv);
    document.removeEventListener('pointerup',up);
    ctl(['nord-scale-save',String(nordState.scale||100)]).catch(function(){});
    if(nordState.width)ctl(['nord-width-save',String(nordState.width)])
     .then(function(o){nmsg(String(o||'').trim());}).catch(function(){});
   }
   document.addEventListener('pointermove',mv);
   document.addEventListener('pointerup',up);
  };
 });
 var sv=document.getElementById('nord-settings-save');
 if(sv)sv.onclick=function(){nordSaveSettings().catch(function(e){nmsg('ذخیره نشد: '+e);});};
 var cn=document.getElementById('nord-connect');
 if(cn)cn.onclick=function(){
  var _proto=(document.getElementById('nord-protocol')||{}).value;
  var _chain=document.getElementById('nord-chain');

  nmsg('در حال اتصال NordVPN…');
  nordSaveSettings().then(function(){
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='nordvpn');});
   return ctl(['engine-connect-bg','nordvpn']);
  }).then(function(){pollNord(100);}).catch(function(e){nmsg('شروع اتصال نشد: '+e);});
 };
 var dc=document.getElementById('nord-disconnect');
 if(dc)dc.onclick=function(){ctl(['stop']).then(function(){nordState.connected=false;nmsg('قطع شد؛ اینترنت مستقیم برگشت.');nordRefresh(false);});};
 var tc=document.getElementById('nord-token-change');
 if(tc)tc.onclick=function(){
  var tb=document.getElementById('nord-token-box');if(tb)tb.style.display='block';
  var nm=document.getElementById('nord-menu');if(nm)nm.remove();
  var ti=document.getElementById('nord-token');if(ti)ti.focus();
 };
 var ms=document.getElementById('nord-manual-save');
 if(ms)ms.onclick=function(){
  var t=document.getElementById('nord-manual').value.trim();
  if(!t){nmsg('کانفیگ دستی خالی است.');return;}
  fs.write('/tmp/narcic-engine.txt',t).then(function(){
   return ctl(['engine-config-save','nordvpn']);
  }).then(function(out){
   document.getElementById('nord-manual').value='';
   nmsg(String(out||'').trim());nordRefresh(false);
  }).catch(function(e){nmsg('ذخیره کانفیگ دستی نشد: '+e);});
 };
}
function pollNord(tries){
 if(tries<=0){nmsg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='nordvpn'&&j.connect_state==='ok'){
   nmsg('NordVPN متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){nmsg('خطا: '+(j.connect_msg||'اتصال Nord نشد'));return;}
  nmsg('در حال اتصال Nord… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollNord(tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollNord(tries-1);},3000);});
}
function outlineHtml(){
 return '<div class="card"><div class="card-h"><div><h3>Outline</h3>'
 +'<small>Outline حساب کاربری ندارد؛ کلید دسترسی همان ورود است</small></div></div>'
 +'<div class="card-b">'
 +'<div class="note" id="outline-status">…</div>'
 +'<p class="note">کلید <span dir="ltr">ss://</span> یا کلید پویای <span dir="ltr">ssconf://</span> را بچسبانید. '
 +'کلید پویا تنظیماتش را از سرور خودش روی مودم می‌گیرد. کلید فقط روی روتر ذخیره می‌شود.</p>'
 +'<textarea class="input" id="outline-key" rows="4" dir="ltr" placeholder="ss://... یا ssconf://..."></textarea>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
 +'<button class="btn" id="outline-save" type="button">ذخیره و بررسی کلید</button>'
 +'<button class="btn primary" id="outline-connect" type="button">اتصال</button>'
 +'<button class="btn" id="outline-disconnect" type="button">قطع</button></div>'
 +'<div class="note" id="outline-msg"></div>'
 +'</div></div>';
}
function outlineRefresh(){
 ctl(['outline-check']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var st=document.getElementById('outline-status');
  if(st)st.textContent=j.ok
   ?('کلید روی مودم سالم است ('+j.kind+') · سرور: '+j.server+':'+j.port+' · '+j.method)
   :('کلید سالم روی مودم نیست: '+(j.error||''));
 }).catch(function(){});
}
function outlineSave(){
 var t=document.getElementById('outline-key').value.trim();
 if(!t){omsg('کلید Outline را بچسبانید.');return Promise.resolve(false);}
 return fs.write('/tmp/narcic-engine.txt',t).then(function(){
  return ctl(['engine-config-save','outline']);
 }).then(function(out){
  document.getElementById('outline-key').value='';
  omsg(String(out||'').trim());outlineRefresh();return true;
 }).catch(function(e){omsg('کلید ذخیره نشد: '+e);return false;});
}
function outlineWire(){
 var sv=document.getElementById('outline-save');
 if(sv)sv.onclick=function(){outlineSave();};
 var cn=document.getElementById('outline-connect');
 if(cn)cn.onclick=function(){
  var t=document.getElementById('outline-key').value.trim();
  var p=t?outlineSave():Promise.resolve(true);
  p.then(function(ok){
   if(!ok)return;
   omsg('در حال اتصال Outline…');
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='outline');});
   ctl(['engine-connect-bg','outline']).then(function(){pollOutline(100);})
    .catch(function(e){omsg('شروع اتصال نشد: '+e);});
  });
 };
 var dc=document.getElementById('outline-disconnect');
 if(dc)dc.onclick=function(){ctl(['stop']).then(function(){omsg('قطع شد؛ اینترنت مستقیم برگشت.');outlineRefresh();});};
}
function pollOutline(tries){
 if(tries<=0){omsg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='outline'&&j.connect_state==='ok'){
   omsg('Outline متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){omsg('خطا: '+(j.connect_msg||'اتصال Outline نشد'));return;}
  omsg('در حال اتصال Outline… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollOutline(tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollOutline(tries-1);},3000);});
}
function enhance(id){
 var page=document.getElementById('page-eng-'+id);
 if(!page)return;
 if(id==='nordvpn'&&!page.querySelector('#nord-token')){
  page.innerHTML=nordHtml();var _nm0=page.querySelector('#nord-menu');if(_nm0)_nm0.remove();nordWire();nordRefresh(true);
 }else if(id==='nordvpn'){
  nordRefresh(!(nordState.countries&&nordState.countries.length));
 }
 if(id==='outline'&&!page.querySelector('#outline-key')){
  page.innerHTML=outlineHtml();outlineWire();outlineRefresh();
 }else if(id==='outline'){
  outlineRefresh();
 }
}
/* Persistent URnetwork row: the engines list is re-rendered, so keep
   re-injecting the row whenever it is missing. */
function injectUrRow(){
 var list=document.getElementById('eng-list');
 if(!list||list.querySelector('[data-eng="urnetwork"]'))return;
 var d=document.createElement('div');d.className='eng-row';
 d.setAttribute('data-eng','urnetwork');d.setAttribute('draggable','true');d.title='Drag to reorder';
 d.innerHTML='<input type="radio" name="nrc-eng" value="urnetwork">'
  +'<div style="flex:1"><b>URnetwork</b> <span class="chip" style="color:#16a34a">30 GB Daily Free</span>'
  +' <span class="chip eng-conn" style="display:none;color:#16a34a">Connected</span>'
  +'<div class="note">حساب فوری رایگان · Best/Auto + کشورها · provider network</div></div>'
  +'<button class="btn sm eng-gear" type="button" title="Settings">⚙</button>';
 list.appendChild(d);
 d.addEventListener('click',function(ev){
  if(ev.target.classList.contains('eng-gear'))return;
  ctl(['set-main','dashboard_engine','urnetwork']).then(function(){
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='urnetwork');});
   var m=document.getElementById('eng-msg');if(m)m.textContent='Selected: urnetwork (shield synced)';
  });
 });
 d.querySelector('.eng-gear').addEventListener('click',function(ev){
  ev.stopPropagation();
  if(window.nrcExtraGear)window.nrcExtraGear('urnetwork');
 });
}
setInterval(injectUrRow,1000);
injectUrRow();
var prevGear2=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 var r=prevGear2?prevGear2(id):false;
 if(id==='nordvpn'||id==='outline'){enhance(id);return true;}
 return r;
};
/* v214: if the generic Nord page is shown (stale render), replace it
   with the Access Token page immediately. */
var navBtn=document.querySelector('[data-nav="nordvpn"]');
if(navBtn)navBtn.addEventListener('click',function(){setTimeout(function(){enhance('nordvpn');},0);});
/* Speed: do not load Nord lists until the Nord page is actually opened. */
var _nordPg0=document.getElementById('page-eng-nordvpn');
if(_nordPg0&&_nordPg0.classList.contains('on'))enhance('nordvpn');
setInterval(function(){
 var pg=document.getElementById('page-eng-nordvpn');
 if(pg&&pg.classList.contains('on')&&!pg.querySelector('#nord-token'))enhance('nordvpn');
},700);
})();

/* nrc-outline-sources-v213: Valid NarcicGateway Outline built-in
   sources (OutlineModels.kt BUILT_IN + OutlineSyncClient.kt):
   Shadowmere + public GitHub ss lists, server list, ping, select.
   Public servers are third-party; personal key stays separate. */
(function(){
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flagImg(cc){
 if(!cc||String(cc).length!==2)return '<span>🌐</span>';
 return '<img src="/luci-static/resources/narcic/flags/'+String(cc).toLowerCase()+'.png" alt="" style="width:24px;height:17px;border-radius:5px;vertical-align:middle;object-fit:cover;border:1px solid rgba(15,23,42,.10);box-shadow:0 2px 7px rgba(15,23,42,.15)" onerror="this.outerHTML=\'🌐\'">';
}
function msg(t){var e=document.getElementById('outline-src-msg');if(e)e.textContent=t||'';}
function renderServers(j){
 var box=document.getElementById('outline-servers');if(!box)return;
 var list=(j&&j.servers)||[];
 if(!list.length){box.innerHTML='<div class="note">سروری نیست؛ همگام‌سازی منابع را بزنید.</div>';return;}
 box.innerHTML='<div class="note">'+esc(j.total)+' سرور از منابع داخلی Outline (نمایش ۱۵۰ تای اول)</div>'
  +list.map(function(s){
   return '<div class="eng-row" style="align-items:center">'+flagImg(s.code)
   +'<div style="flex:1"><b>'+esc(s.name||s.server)+'</b> <span class="chip">'+esc(s.source)+'</span>'
   +'<div class="note" dir="ltr">'+esc(s.server)+':'+esc(s.port)+'</div></div>'
   +'<span class="chip" id="outline-ping-'+esc(s.id)+'"></span>'
   +'<button class="btn sm outline-ping-btn" type="button" data-id="'+esc(s.id)+'">⚡ پینگ</button>'
   +'<button class="btn sm primary outline-select-btn" type="button" data-id="'+esc(s.id)+'">انتخاب</button></div>';
  }).join('');
 box.querySelectorAll('.outline-ping-btn').forEach(function(b){
  b.onclick=function(){
   var id=b.getAttribute('data-id');var chip=document.getElementById('outline-ping-'+id);
   if(chip)chip.textContent='…';
   ctl(['outline-ping',id]).then(function(out){
    var r={};try{r=JSON.parse(out);}catch(e){}
    if(chip)chip.textContent=r.ok?(r.ms+' ms'):'fail';
   }).catch(function(){if(chip)chip.textContent='fail';});
  };
 });
 box.querySelectorAll('.outline-select-btn').forEach(function(b){
  b.onclick=function(){
   msg('در حال ذخیره این سرور روی مودم…');
   ctl(['outline-select',b.getAttribute('data-id')]).then(function(out){
    msg(String(out||'').trim()+' حالا «اتصال» را بزنید.');
   }).catch(function(e){msg('انتخاب سرور نشد: '+e);});
  };
 });
}
function loadServers(){
 return ctl(['outline-servers']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.error){msg(j.error);renderServers({servers:[]});return;}
  renderServers(j);
 }).catch(function(e){msg('لیست سرورهای Outline خوانده نشد: '+e);});
}
function enhanceOutline(){
 var page=document.getElementById('page-eng-outline');
 if(!page||page.querySelector('#outline-sync'))return;
 var card=page.querySelector('.card-b')||page;
 var div=document.createElement('div');
 div.innerHTML='<h4>سرورهای داخلی Outline</h4>'
  +'<p class="note">منابع طبق سورس NarcicGateway: Shadowmere و لیست‌های عمومی GitHub. '
  +'سرورهای عمومی را اشخاص ثالث اداره می‌کنند؛ برای کار حساس کلید شخصی بزنید.</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
  +'<button class="btn sm" id="outline-sync" type="button">همگام‌سازی منابع Outline</button></div>'
  +'<div id="outline-servers" style="margin-top:10px"></div>'
  +'<div class="note" id="outline-src-msg"></div>';
 card.appendChild(div);
 document.getElementById('outline-sync').onclick=function(){
  msg('در حال همگام‌سازی منابع Outline از Shadowmere و GitHub…');
  ctl(['outline-sync']).then(function(out){
   msg(String(out||'').trim());return loadServers();
  }).catch(function(e){msg('همگام‌سازی نشد: '+e);});
 };
 loadServers();
}
var prevGear3=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 var r=prevGear3?prevGear3(id):false;
 if(id==='outline'){setTimeout(enhanceOutline,50);return true;}
 return r;
};
})();
}

/* ============================ LuCI view ============================ */

/* ---------- Backup/Restore (Settings, Reza 2026-12-30) ----------
   Encrypted full backup: settings, network/DHCP/dongle, engines,
   accounts/token/seed/config/subscription, Bridge, Discord/route-2.
   Password is typed by Reza here only, sent to the modem tmp file,
   never logged. Restore verifies file+password first and the modem
   keeps an automatic encrypted backup of the current state. */
function initBackup(root) {
	var page = root.querySelector('[data-page="settings"]');
	if (!page || page.querySelector('#nrc-backup-card')) return;
	var card = document.createElement('div');
	card.className = 'card'; card.id = 'nrc-backup-card';
	card.innerHTML =
		'<div class="card-h"><div><h3>پشتیبان‌گیری و بازیابی (Backup / Restore)</h3>' +
		'<small>همه تنظیمات و حساب‌ها، رمزدار</small></div></div>' +
		'<div class="card-b">' +
		'<p class="note">از همه‌چیز بکاپ می‌گیرد: تنظیمات Narcic/Kwrt، شبکه/DHCP/دانگل، موتورها و انتخاب‌ها، حساب‌ها، توکن، seed، کانفیگ و اشتراک، Bridge و Discord/route-2. فایل با رمزی که خودت می‌زنی رمزگذاری می‌شود؛ رمز را نگه دار، بدون آن بازیابی نمی‌شود.</p>' +
		'<div class="form-grid" style="gap:8px">' +
		'<input id="nrc-backup-pass" type="password" autocomplete="new-password" placeholder="رمز بکاپ (دست‌کم ۸ حرف)">' +
		'<input id="nrc-backup-pass2" type="password" autocomplete="new-password" placeholder="تکرار رمز بکاپ">' +
		'<button id="nrc-backup-btn" class="btn" type="button">ساخت و دانلود بکاپ رمزدار</button>' +
		'<hr>' +
		'<input id="nrc-restore-file" type="file" accept=".narcicbak,application/octet-stream">' +
		'<input id="nrc-restore-pass" type="password" autocomplete="current-password" placeholder="رمز همان فایل بکاپ">' +
		'<button id="nrc-restore-btn" class="btn" type="button">بازیابی از فایل بکاپ</button>' +
		'<small id="nrc-backup-status"></small>' +
		'</div></div>';
	var cards = page.querySelectorAll('.card');
	page.insertBefore(card, cards.length ? cards[cards.length - 1] : null);
	function st(m) { var e = card.querySelector('#nrc-backup-status'); if (e) e.textContent = m || ''; }
	function b64ToBytes(b64) {
		var bin = atob(b64), out = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}
	card.querySelector('#nrc-backup-btn').onclick = function() {
		var btn = this, p1 = card.querySelector('#nrc-backup-pass').value,
		    p2 = card.querySelector('#nrc-backup-pass2').value;
		if (p1.length < 8) { Toast.show(root, 'رمز بکاپ باید دست‌کم ۸ حرف باشد', true); return; }
		if (p1 !== p2) { Toast.show(root, 'رمز و تکرارش یکی نیست', true); return; }
		btn.disabled = true; st('در حال ساخت بکاپ رمزدار روی مودم…');
		fs.write('/tmp/narcic-backup-pass.txt', p1).then(function() {
			return ctl(['backup-create']);
		}).then(function(out) {
			var info = JSON.parse(out), parts = [], off = 0, CH = 153600;
			function next() {
				if (off >= info.size) return Promise.resolve();
				var len = Math.min(CH, info.size - off);
				return ctl(['backup-chunk', String(off), String(len)]).then(function(b64) {
					parts.push(b64ToBytes(String(b64).trim()));
					off += len;
					st('در حال دانلود بکاپ… ' + Math.round(off * 100 / info.size) + '%');
					return next();
				});
			}
			return next().then(function() {
				var blob = new Blob(parts, { type: 'application/octet-stream' });
				var a = document.createElement('a');
				a.href = URL.createObjectURL(blob);
				a.download = info.file || 'narcic-backup.narcicbak';
				document.body.appendChild(a); a.click();
				setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
				return ctl(['backup-done']);
			});
		}).then(function() {
			st('بکاپ رمزدار دانلود شد ✓ رمز را نگه دار.');
			Toast.show(root, 'بکاپ رمزدار دانلود شد');
		}).catch(function(e) {
			st(''); Toast.show(root, e.message || T.failed, true);
		}).then(function() { btn.disabled = false; });
	};
	card.querySelector('#nrc-restore-btn').onclick = function() {
		var btn = this, f = card.querySelector('#nrc-restore-file').files[0],
		    pass = card.querySelector('#nrc-restore-pass').value;
		if (!f) { Toast.show(root, 'اول فایل بکاپ را انتخاب کن', true); return; }
		if (pass.length < 8) { Toast.show(root, 'رمز فایل بکاپ را بزن', true); return; }
		confirmModal('بازیابی بکاپ',
			'همه تنظیمات و حساب‌های فعلی با این فایل جایگزین می‌شود. قبلش بکاپ خودکار وضعیت فعلی روی مودم گرفته می‌شود و بعد مودم ری‌استارت می‌شود.',
			'بازیابی کن').then(function(ok) {
			if (!ok) return;
			btn.disabled = true; st('در حال فرستادن فایل به مودم…');
			f.arrayBuffer().then(function(buf) {
				var bytes = new Uint8Array(buf), b64 = '', CH = 49152;
				for (var i = 0; i < bytes.length; i += CH)
					b64 += btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + CH)));
				return ctl(['restore-begin']).then(function() {
					var off = 0, STEP = 200000;
					function next() {
						if (off >= b64.length) return Promise.resolve();
						var part = b64.slice(off, off + STEP); off += part.length;
						st('در حال فرستادن فایل به مودم… ' + Math.round(off * 100 / b64.length) + '%');
						return fs.write('/tmp/narcic-restore.txt', part)
							.then(function() { return ctl(['restore-append']); })
							.then(next);
					}
					return next();
				});
			}).then(function() {
				st('در حال بررسی فایل و رمز و بازیابی…');
				return fs.write('/tmp/narcic-backup-pass.txt', pass);
			}).then(function() {
				return ctl(['restore-apply']);
			}).then(function(out) {
				st(String(out || 'بازیابی انجام شد؛ مودم ری‌استارت می‌شود…'));
				Toast.show(root, 'بازیابی انجام شد؛ مودم ری‌استارت می‌شود');
			}).catch(function(e) {
				st(''); Toast.show(root, e.message || T.failed, true);
				btn.disabled = false;
			});
		});
	};
}

/* ===== v226: Windscribe Windows menu (all protocols), Lantern desktop
   menu (free, all settings), Settings core updates, Dashboard selection.
   Every control calls the real backend; no display-only buttons. ===== */
(function(){
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function el(id){return document.getElementById(id);}
function sw(id,on){return '<label class="nord-switch"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'><i></i></label>';}
function dragResize(app,top,key){
  if(!app||app._dr)return; app._dr=1;
  try{var saved=JSON.parse(localStorage.getItem(key)||'{}');
    if(saved.w)app.style.width=saved.w+'px'; if(saved.x!=null)app.style.transform='translate('+saved.x+'px,'+(saved.y||0)+'px)';
    app._x=saved.x||0; app._y=saved.y||0;}catch(e){app._x=0;app._y=0;}
  function save(){try{localStorage.setItem(key,JSON.stringify({w:app.offsetWidth,x:app._x,y:app._y}));}catch(e){}}
  if(top)top.addEventListener('pointerdown',function(ev){
    if(ev.target.closest('button,input,select,textarea,a'))return;
    ev.preventDefault(); app.style.animation='none';
    var sx=ev.clientX,sy=ev.clientY,ox=app._x,oy=app._y;
    function mv(e){app._x=ox+e.clientX-sx;app._y=oy+e.clientY-sy;app.style.transform='translate('+app._x+'px,'+app._y+'px)';}
    function up(){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',up);save();}
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);});
  app.querySelectorAll('.nord-rsz').forEach(function(h){
    h.addEventListener('pointerdown',function(ev){ev.preventDefault();
      var dir=h.getAttribute('data-rsz'),sx=ev.clientX,ow=app.offsetWidth;
      function mv(e){var d=e.clientX-sx; if(dir.indexOf('e')>=0)app.style.width=Math.max(340,ow+d)+'px';
        if(dir.indexOf('w')>=0)app.style.width=Math.max(340,ow-d)+'px';}
      function up(){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);save();}
      document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);});});
}
var rsz='<div class="nord-rsz nord-rsz-e" data-rsz="e"></div><div class="nord-rsz nord-rsz-w" data-rsz="w"></div>'
 +'<div class="nord-rsz nord-rsz-s" data-rsz="s"></div><div class="nord-rsz nord-rsz-n" data-rsz="n"></div>'
 +'<div class="nord-rsz nord-rsz-se" data-rsz="se"></div><div class="nord-rsz nord-rsz-ne" data-rsz="ne"></div>'
 +'<div class="nord-rsz nord-rsz-nw" data-rsz="nw"></div><div class="nord-rsz nord-rsz-sw" data-rsz="sw"></div>';

/* ---------- Windscribe ---------- */
try{var vs=document.createElement('style');vs.textContent='[data-nrc-version]{white-space:nowrap;font-weight:800}.foot [data-nrc-version]{font-size:20px}';document.head.appendChild(vs);}catch(e){}
var WS={st:{},servers:[],openCc:null,sort:'ping',carrier:'aether',profiles:[],carrierProfile:'saved-aether'};
var WS_PROTO=[['wireguard','WireGuard'],['ikev2','IKEv2'],['openvpn_udp','OpenVPN UDP'],['openvpn_tcp','OpenVPN TCP'],['stealth','Stealth'],['wstunnel','WStunnel']];
function wsMsg(t){var m=el('ws2-msg');if(m)m.textContent=t;}
function wsHtml(){
 return (window.__nordCss?window.__nordCss():'')+'<style>.wsapp .nord-logo span{color:#00b67a}.wsapp .nord-bigbtn{background:#00a86b}.wsapp .nord-shield{border-color:#00b67a;color:#00b67a}.wsapp{animation:nrcFadeUp .38s cubic-bezier(.22,.9,.28,1) backwards;z-index:50}[data-page="windscribe"]{overflow:visible!important}.wsapp .nord-top{cursor:move;touch-action:none;user-select:none;-webkit-user-select:none}.wsapp .nord-subdrawer{background:linear-gradient(180deg,#17251f 0,#1b1f2b 46%,#20202c 100%);padding:16px 14px;animation:wsDrawerIn .42s cubic-bezier(.22,.9,.28,1) backwards;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}@keyframes wsDrawerIn{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}.ws-drawer-head{display:flex;align-items:center;gap:10px;padding:13px 14px;border-radius:16px;background:linear-gradient(135deg,rgba(0,182,122,.24),rgba(70,135,255,.16));border:1px solid rgba(0,182,122,.35);box-shadow:0 12px 28px rgba(0,0,0,.22)}.ws-drawer-head h4{font-size:17px!important;line-height:1.35}.ws-drawer-sub{color:#b9c7c0;font-size:12px;margin-top:2px}.ws-drawer-close{flex:none;width:38px;height:38px;padding:0!important;font-size:17px!important;background:rgba(255,255,255,.10)!important;border:1px solid rgba(255,255,255,.14)!important}.wsapp .nord-sub{padding:2px 1px 8px}.wsapp .nord-srow{margin:0 0 9px;padding:12px;border-radius:15px;background:linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.025));border:1px solid rgba(255,255,255,.075);box-shadow:0 7px 18px rgba(0,0,0,.14);animation:wsRowIn .34s cubic-bezier(.22,.9,.28,1) backwards}.wsapp .nord-srow:nth-child(2){animation-delay:.03s}.wsapp .nord-srow:nth-child(3){animation-delay:.06s}.wsapp .nord-srow:nth-child(4){animation-delay:.09s}.wsapp .nord-srow:nth-child(5){animation-delay:.12s}@keyframes wsRowIn{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}.wsapp .nord-srow:hover{background:linear-gradient(145deg,rgba(0,182,122,.17),rgba(70,135,255,.10));border-color:rgba(0,182,122,.38);transform:translateY(-2px)}.wsapp .nord-srow.on{background:linear-gradient(135deg,rgba(0,182,122,.30),rgba(70,135,255,.22));border-color:#00b67a;box-shadow:0 0 0 1px rgba(0,182,122,.35),0 12px 26px rgba(0,182,122,.16)}.wsapp .nord-srow img{width:42px!important;height:30px!important;border-radius:9px!important;box-shadow:0 5px 14px rgba(0,0,0,.30)!important}.wsapp .nord-chip{background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.08)}.ws-carrier-card{margin:12px 0 4px;padding:16px;border-radius:18px;background:radial-gradient(420px 180px at 85% -30px,rgba(0,182,122,.30),transparent 65%),linear-gradient(150deg,#26332f,#222634 58%,#20202c);border:1px solid rgba(0,182,122,.38);box-shadow:0 16px 34px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.07);animation:wsRowIn .38s cubic-bezier(.22,.9,.28,1) backwards}.ws-carrier-head{display:flex;align-items:center;gap:12px;margin-bottom:13px}.ws-carrier-icon{width:46px;height:46px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:15px;font-size:23px;background:linear-gradient(145deg,#00c985,#087f5b);box-shadow:0 10px 22px rgba(0,182,122,.30)}.ws-carrier-title{color:#fff;font-size:17px;font-weight:800;line-height:1.35}.ws-carrier-sub{color:#b9c7c0;font-size:12.5px;margin-top:2px;line-height:1.6}.wsapp #ws2-carrier-box .nord-seg{background:rgba(10,14,20,.42);border-color:rgba(255,255,255,.12);padding:5px;box-shadow:inset 0 2px 8px rgba(0,0,0,.28)}.wsapp #ws2-carrier-box .nord-seg button{padding:11px 8px;transition:all .22s ease}.wsapp #ws2-carrier-box .nord-seg button.on{background:linear-gradient(135deg,#00c985,#00a86b);box-shadow:0 8px 18px rgba(0,182,122,.28)}.ws-carrier-label{display:block;margin-top:14px;color:#d8e6df!important;font-weight:700}.wsapp #ws2-carrier-profile{margin-top:7px!important;border-radius:13px;background:rgba(10,14,20,.46);border-color:rgba(255,255,255,.14);padding:12px 13px}.carrier-profile-card{align-items:center!important}.carrier-avatar{width:44px;height:44px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:14px;color:#fff;font-weight:900;font-size:17px;background:linear-gradient(145deg,#4687ff,#6d5df6);box-shadow:0 9px 20px rgba(70,135,255,.28)}.carrier-profile-card.on .carrier-avatar{background:linear-gradient(145deg,#00c985,#087f5b);box-shadow:0 9px 20px rgba(0,182,122,.32)}.carrier-endpoint{color:#aeb9c6;font-size:12px;margin-top:4px;word-break:break-all}.carrier-proto{display:inline-block;margin-top:6px;padding:2px 9px;border-radius:999px;background:rgba(70,135,255,.18);border:1px solid rgba(70,135,255,.28);color:#bcd4ff;font-size:11.5px;font-weight:700}.carrier-check{flex:none;display:flex;align-items:center;gap:5px;padding:7px 11px;border-radius:999px;background:rgba(0,182,122,.20);border:1px solid rgba(0,182,122,.45);color:#55e6b2;font-size:12.5px;font-weight:800}@media (prefers-reduced-motion:reduce){.wsapp .nord-subdrawer,.wsapp .nord-srow,.ws-carrier-card{animation:none}}</style>'
 +'<div class="nordapp wsapp" id="ws2-app"><div class="nord-top" id="ws2-top"><div class="nord-logo">Wind<span>scribe</span></div>'
 +'<div class="nord-status" id="ws2-account">…</div><div class="nord-sel" id="ws2-selected"></div></div>'
 +'<div class="nord-grid" id="ws2-grid"><aside class="nord-side"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h4 style="flex:1">کشورها</h4>'
 +'<div class="nord-capsule"><button type="button" id="ws2-ping-all">⚡ تست همه سرورها</button>'
 +'<select id="ws2-sort"><option value="ping">کمترین پینگ</option><option value="load">کمترین بار</option><option value="name">نام</option></select></div></div>'
 +'<input class="nord-input" id="ws2-search" placeholder="جستجوی کشور یا شهر…"><div class="nord-scroll" id="ws2-countries"></div>'
 +'<button class="nord-btn" id="ws2-refresh" type="button">به‌روزرسانی کشورها و سرورها</button></aside>'
 +'<aside class="nord-subdrawer" id="ws2-drawer" style="display:none"><div class="ws-drawer-head"><div style="flex:1;min-width:0"><h4 id="ws2-drawer-title">سرورها</h4><div class="ws-drawer-sub">شهر و سرور را انتخاب کنید؛ پینگ و بار هر سرور کنارش است</div></div>'
 +'<button class="nord-btn ws-drawer-close" type="button" id="ws2-drawer-close" aria-label="بستن">✕</button></div><div class="nord-sub" id="ws2-servers"></div></aside>'
 +'<main class="nord-main"><div class="nord-hero"><div class="nord-shield" id="ws2-shield">🛡</div><h3>Windscribe</h3>'
 +'<div class="nord-note" id="ws2-hero-sub">کشور را انتخاب کنید؛ سرورهایش در کشوی کناری باز می‌شوند</div>'
 +'<button class="nord-bigbtn" id="ws2-connect" type="button">اتصال</button>'
 +'<button class="nord-bigbtn danger" id="ws2-disconnect" type="button">قطع اتصال / لغو</button></div>'
 +'<div class="nord-card"><h4>تنظیمات</h4>'
 +'<div class="nord-setrow"><div style="flex:1"><b>پروتکل</b><div class="nord-note">هر شش پروتکل واقعی Windscribe</div></div>'
 +'<select class="nord-input" id="ws2-protocol" style="width:210px;flex:none">'
 +WS_PROTO.map(function(p){return '<option value="'+p[0]+'">'+p[1]+'</option>';}).join('')+'</select></div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>پورت</b><div class="nord-note">از PortMap رسمی Windscribe</div></div>'
 +'<select class="nord-input" id="ws2-port" style="width:210px;flex:none"></select></div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>زنجیره</b><div class="nord-note">Windscribe از داخل حامل؛ خروجی نهایی Windscribe</div></div>'+sw('ws2-chain')+'</div>'
 +'<div id="ws2-carrier-box" class="ws-carrier-card" style="display:none"><div class="ws-carrier-head"><div class="ws-carrier-icon">⛓</div><div><div class="ws-carrier-title">Carrier · حامل زنجیره</div><div class="ws-carrier-sub">Windscribe از داخل این حامل وصل می‌شود و خروجی نهایی Windscribe است</div></div></div>'
 +'<div class="nord-seg"><button type="button" id="ws2-carrier-aether">Aether</button><button type="button" id="ws2-carrier-firefox">Firefox</button></div>'
 +'<label class="nord-note ws-carrier-label">Carrier Profile — پروفایل Aether از Servers<select class="nord-input" id="ws2-carrier-profile"></select></label>'
 +'<div id="ws2-carrier-list" style="margin-top:11px"></div></div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>Protocol Tweaks</b><div class="nord-note">ضدسانسور؛ WireGuard junk و padding برای Stealth/WStunnel</div></div>'+sw('ws2-tweaks')+'</div>'
 +'<label class="nord-note" style="display:block;margin-top:12px">DNS سفارشی (خالی = خودکار)<input class="nord-input" id="ws2-dns" dir="ltr" placeholder="1.1.1.1" style="margin-top:6px"></label>'
 +'<div class="nord-setrow"><div style="flex:1"><b>Kill Switch</b><div class="nord-note">اگر تونل قطع شد اینترنت LAN بسته بماند</div></div>'+sw('ws2-kill')+'</div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>اتصال خودکار</b><div class="nord-note">اتصال Windscribe هنگام روشن شدن مودم</div></div>'+sw('ws2-auto')+'</div>'
 +'<label class="nord-note" style="display:block;margin-top:12px">API relay سفارشی<input class="nord-input" id="ws2-relay" dir="ltr" placeholder="https://… یا socks5://host:port" style="margin-top:6px"></label>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="nord-btn primary" id="ws2-save" type="button">ذخیره تنظیمات</button></div></div>'
 +'<div class="nord-card"><h4>حساب Windscribe</h4><div class="nord-note" id="ws2-acc-note">رمز ذخیره نمی‌شود؛ فقط نشست روی مودم می‌ماند.</div>'
 +'<input class="nord-input" id="ws2-user" dir="ltr" placeholder="Username" autocomplete="off" style="margin-top:8px">'
 +'<input class="nord-input" id="ws2-pass" type="password" dir="ltr" placeholder="Password" autocomplete="off" style="margin-top:8px">'
 +'<input class="nord-input" id="ws2-2fa" dir="ltr" placeholder="2FA (اگر فعال است)" autocomplete="off" style="margin-top:8px">'
 +'<pre id="ws2-captcha" style="display:none;white-space:pre;font-size:11px;color:#fff"></pre>'
 +'<input class="nord-input" id="ws2-captcha-in" placeholder="پاسخ CAPTCHA" style="display:none;margin-top:8px">'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="nord-btn primary" id="ws2-login" type="button">ورود / جایگزینی حساب</button>'
 +'<button class="nord-btn" id="ws2-signout" type="button" style="display:none;color:#dc2626">Sign out</button></div>'
 +'<input class="nord-input" id="ws2-email" dir="ltr" placeholder="Email (+10 GB)" style="margin-top:12px">'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="nord-btn" id="ws2-add-email" type="button">افزودن ایمیل</button>'
 +'<button class="nord-btn" id="ws2-resend" type="button">ارسال دوباره تأیید</button></div></div>'
 +'<div class="nord-card"><h4>وارد کردن WireGuard .conf / لینک</h4>'
 +'<textarea class="nord-input" id="ws2-import-text" rows="4" dir="ltr" placeholder="Paste WireGuard config or link"></textarea>'
 +'<button class="nord-btn primary" id="ws2-import" type="button" style="margin-top:10px">وارد کردن</button></div>'
 +'</main></div><div class="nord-msg" id="ws2-msg"></div>'+rsz+'</div>';
}
function wsCountries(){
  var q=(el('ws2-search')?el('ws2-search').value:'').toLowerCase(), groups={};
  WS.servers.forEach(function(s){var cc=s.cc||'??';(groups[cc]=groups[cc]||[]).push(s);});
  var box=el('ws2-countries'); if(!box)return;
  box.innerHTML=Object.keys(groups).sort().filter(function(cc){
    var s=groups[cc][0];return !q||(cc+' '+(s.country||'')+' '+groups[cc].map(function(x){return x.city;}).join(' ')).toLowerCase().indexOf(q)>=0;
  }).map(function(cc){var s=groups[cc][0];
    return '<div class="nord-row'+(WS.openCc===cc?' open-head':'')+'" data-cc="'+esc(cc)+'">'+flagImg(cc)
    +'<div class="grow"><b>'+esc(s.country||cc)+'</b><div class="nord-note">'+groups[cc].length+' سرور</div></div><span class="nord-chev">›</span></div>';
  }).join('')||'<div class="nord-note" style="padding:10px">سروری نیست؛ اول وارد حساب شوید و به‌روزرسانی را بزنید.</div>';
  box.querySelectorAll('[data-cc]').forEach(function(r){r.onclick=function(){WS.openCc=r.getAttribute('data-cc');wsCountries();wsServers();};});
}
function wsServers(){
  var grid=el('ws2-grid'),dr=el('ws2-drawer'),box=el('ws2-servers'); if(!box)return;
  if(!WS.openCc){dr.style.display='none';grid.classList.remove('sub-open');return;}
  dr.style.display='';grid.classList.add('sub-open');
  var list=WS.servers.filter(function(s){return s.cc===WS.openCc;}).slice();
  list.sort(function(a,b){if(WS.sort==='name')return String(a.city).localeCompare(String(b.city));
    if(WS.sort==='load')return (a.load||999)-(b.load||999);
    var pa=a.ping==null||a.ping<0?999999:a.ping,pb=b.ping==null||b.ping<0?999999:b.ping;return pa-pb;});
  el('ws2-drawer-title').textContent='سرورهای '+(list[0]?(list[0].country||WS.openCc):WS.openCc);
  box.innerHTML=list.map(function(s){var on=String(s.id)===String(WS.st.selected);
    return '<div class="nord-srow'+(on?' on':'')+'">'+flagImg(s.cc)
    +'<div class="grow"><b>'+esc(s.city)+' · '+esc(s.nick)+'</b> <span class="nord-chip">load '+esc(s.load==null?'—':s.load)+'%</span>'
    +(on?' <span class="nord-chip" style="color:#00b67a">انتخاب‌شده</span>':'')+'</div>'
    +'<span class="nord-chip">'+(s.ping!=null?(s.ping<0?'fail':Math.round(s.ping)+' ms'):'')+'</span>'
    +'<button class="nord-btn" type="button" data-ping="'+esc(s.id)+'">⚡</button>'
    +'<button class="nord-btn '+(on?'':'primary')+'" type="button" data-sel="'+esc(s.id)+'">انتخاب</button></div>';}).join('');
  box.querySelectorAll('[data-sel]').forEach(function(b){b.onclick=function(){
    ctl(['ws-select',b.getAttribute('data-sel')]).then(function(){if(window.__setDashEngine)window.__setDashEngine('windscribe');wsMsg('سرور انتخاب و ذخیره شد ✓');wsLoad();});};});
  box.querySelectorAll('[data-ping]').forEach(function(b){b.onclick=function(){b.textContent='…';
    ctl(['ws-ping',b.getAttribute('data-ping')]).then(function(o){wsMsg('پینگ: '+o+' ms');wsLoad();}).catch(function(e){wsMsg(String(e));});};});
}
function wsCarrierProfiles(){
  var sel=el('ws2-carrier-profile'),box=el('ws2-carrier-list'); if(!sel||!box)return;
  sel.innerHTML=WS.profiles.map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===WS.carrierProfile?' selected':'')+'>'+esc(p.name||p.id)+' · '+esc(p.protocol||'')+(p.server?' · '+esc(p.server+':'+(p.port||'')):' · endpoint خالی')+'</option>';}).join('');
  box.innerHTML=WS.profiles.map(function(p){var on=p.id===WS.carrierProfile;
    return '<div class="nord-srow carrier-profile-card'+(on?' on':'')+'"><div class="carrier-avatar">'+esc(String(p.name||p.id||'A').trim().charAt(0).toUpperCase())+'</div><div class="grow"><b>'+esc(p.name||p.id)+'</b><div class="carrier-endpoint" dir="ltr">'+(p.server?esc(p.server+':'+(p.port||'')):'endpoint خالی — در Servers اسکن کنید')+'</div>'+(p.protocol?'<span class="carrier-proto" dir="ltr">'+esc(p.protocol)+'</span>':'')+'</div>'
    +(on?'<span class="carrier-check">✓ انتخاب‌شده</span>':'<button class="nord-btn primary" type="button" data-carrier-profile="'+esc(p.id)+'">انتخاب</button>')+'</div>';}).join('')
    ||'<div class="nord-note">پروفایل Aether نیست؛ از Servers → Add بسازید.</div>';
  box.querySelectorAll('[data-carrier-profile]').forEach(function(b){b.onclick=function(){wsApplyCarrierProfile(b.getAttribute('data-carrier-profile'));};});
}
function wsApplyCarrierProfile(id){
  WS.carrierProfile=id; WS.carrier='aether';
  return ctl(['aether-profile-apply',id]).then(function(){wsMsg('Carrier Profile انتخاب و ذخیره شد ✓');return wsLoad();})
    .catch(function(e){wsMsg(String(e));});
}
function wsSave(){
  if(window.__setDashEngine)window.__setDashEngine('windscribe');
  var proto=el('ws2-protocol').value,port=el('ws2-port').value||'443';
  return fs.write('/tmp/narcic-ws-relay.txt',el('ws2-relay').value||'').then(function(){
    return ctl(['ws-settings',el('ws2-chain').checked?'1':'0',WS.carrier,el('ws2-tweaks').checked?'1':'0',
      proto==='wireguard'?port:'443',WS.carrierProfile||'saved-aether',proto,port,el('ws2-dns').value.trim(),
      el('ws2-kill').checked?'1':'0',el('ws2-auto').checked?'1':'0']);});
}
function wsPaint(){
  var st=WS.st;
  el('ws2-account').innerHTML=st.signed_in?('<b>'+esc(st.username||'')+'</b> · '+(st.premium?'Pro':'Free')):'وارد نشده';
  ['ws2-user','ws2-pass','ws2-2fa','ws2-login','ws2-email','ws2-add-email','ws2-resend'].forEach(function(id){var e=el(id);if(e)e.style.display=st.signed_in?'none':'';});
  if(st.signed_in){['ws2-captcha','ws2-captcha-in'].forEach(function(id){var e=el(id);if(e)e.style.display='none';});}
  if(st.signed_in){['ws2-user','ws2-pass','ws2-2fa','ws2-captcha-in'].forEach(function(id){var e=el(id);if(e)e.value='';});}
  var so=el('ws2-signout'); if(so)so.style.display=st.signed_in?'':'none';
  var sel=st.selected_server;
  el('ws2-selected').textContent=sel?((sel.country||sel.cc)+' · '+sel.city+' · '+(WS_PROTO.filter(function(p){return p[0]===st.protocol;})[0]||[])[1]):'';
  el('ws2-hero-sub').textContent=sel?('انتخاب‌شده: '+(sel.country||sel.cc)+' · '+sel.city+' · '+sel.nick):'کشور را انتخاب کنید';
  el('ws2-protocol').value=st.protocol||'wireguard';
  var ports=st.protocol_ports&&st.protocol_ports.length?st.protocol_ports:[st.protocol_port||443];
  el('ws2-port').innerHTML=ports.map(function(p){return '<option value="'+p+'"'+(String(p)===String(st.protocol_port)?' selected':'')+'>'+p+'</option>';}).join('');
  el('ws2-chain').checked=!!st.chain; el('ws2-tweaks').checked=!!st.tweaks;
  el('ws2-kill').checked=!!st.kill_switch; el('ws2-auto').checked=!!st.auto_connect;
  el('ws2-dns').value=st.custom_dns||''; el('ws2-relay').value=st.api_relay||'';
  WS.carrier=st.carrier==='firefox'?'firefox':'aether'; WS.carrierProfile=st.carrier_profile||WS.carrierProfile||'saved-aether'; wsCarrierProfiles();
  el('ws2-carrier-box').style.display=st.chain?'':'none';
  el('ws2-carrier-aether').className=WS.carrier==='aether'?'on':'';el('ws2-carrier-firefox').className=WS.carrier==='firefox'?'on':'';
  el('ws2-shield').className='nord-shield'+(st.connected?' on':'');
}
function wsLoad(){
  return ctl(['ws-status']).then(function(o){WS.st=JSON.parse(o);wsPaint();
    return ctl(['ws-servers']);}).then(function(o){WS.servers=JSON.parse(o)||[];
    if(!WS.openCc&&WS.st.selected_server)WS.openCc=WS.st.selected_server.cc;
    wsCountries();wsServers();
    return ctl(['aether-profiles-json']).then(function(o){var j=JSON.parse(o);WS.profiles=j.profiles||[];if(j.selected)WS.carrierProfile=j.selected;wsCarrierProfiles();});
  }).catch(function(e){wsMsg(String(e));});
}
function wsWire(){
  el('ws2-search').addEventListener('input',wsCountries);
  el('ws2-sort').onchange=function(){WS.sort=this.value;wsServers();};
  el('ws2-drawer-close').onclick=function(){WS.openCc=null;wsCountries();wsServers();};
  el('ws2-refresh').onclick=function(){wsMsg('در حال به‌روزرسانی…');
    ctl(['ws-refresh']).then(function(o){wsMsg(String(o));wsLoad();})
    .catch(function(){ctl(['ws-sync-public']).then(function(o){wsMsg(String(o));wsLoad();});});};
  el('ws2-ping-all').onclick=function(){var b=this;b.disabled=true;wsMsg('تست همه سرورها…');
    ctl(['ws-ping-all']).then(function(){var poll=function(){ctl(['ws-ping-all-status']).then(function(o){
      var st=JSON.parse(o);b.textContent='⚡ '+(st.done||0)+'/'+(st.total||0);
      if(st.running)setTimeout(poll,2000);else{b.disabled=false;b.textContent='⚡ تست همه سرورها';wsMsg('تست همه تمام شد');wsLoad();}
    });};poll();}).catch(function(e){b.disabled=false;wsMsg(String(e));});};
  el('ws2-chain').onchange=function(){el('ws2-carrier-box').style.display=this.checked?'':'none';wsSave().then(function(){wsMsg('زنجیره ذخیره شد ✓');});};
  el('ws2-carrier-aether').onclick=function(){WS.carrier='aether';wsSave().then(wsLoad);};
  el('ws2-carrier-firefox').onclick=function(){WS.carrier='firefox';wsSave().then(wsLoad);};
  el('ws2-carrier-profile').onchange=function(){wsApplyCarrierProfile(this.value);};
  el('ws2-protocol').onchange=function(){wsSave().then(function(){wsMsg('پروتکل ذخیره شد ✓');wsLoad();});};
  el('ws2-port').onchange=function(){wsSave().then(function(){wsMsg('پورت ذخیره شد ✓');});};
  el('ws2-save').onclick=function(){wsSave().then(function(){wsMsg('تنظیمات Windscribe ذخیره شد ✓');wsLoad();}).catch(function(e){wsMsg(String(e));});};
  el('ws2-connect').onclick=function(){wsSave().then(function(){return ctl(['engine-connect-bg','windscribe']);})
    .then(function(o){wsMsg(String(o)+' — وضعیت در Dashboard');}).catch(function(e){wsMsg(String(e));});};
  el('ws2-disconnect').onclick=function(){ctl(['dashboard-disconnect']).then(function(o){wsMsg(String(o));wsLoad();});};
  el('ws2-login').onclick=function(){
    var txt=[el('ws2-user').value,el('ws2-pass').value,el('ws2-2fa').value,el('ws2-captcha-in').value].join('\n');
    fs.write('/tmp/narcic-ws-login.txt',txt).then(function(){return ctl(['ws-login']);}).then(function(o){
      el('ws2-pass').value='';
      if(String(o).indexOf('CAPTCHA_REQUIRED')>=0){return ctl(['ws-captcha']).then(function(c){
        el('ws2-captcha').style.display='';el('ws2-captcha').textContent=c;
        el('ws2-captcha-in').style.display='';wsMsg('CAPTCHA را جواب بده و دوباره ورود را بزن');});}
      wsMsg(String(o));
      var tries=0;var poll=function(){tries++;ctl(['ws-login-status']).then(function(r){r=String(r);
        if(r.indexOf('CAPTCHA_REQUIRED')>=0){return ctl(['ws-captcha']).then(function(c){
          el('ws2-captcha').style.display='';el('ws2-captcha').textContent=c;
          el('ws2-captcha-in').style.display='';wsMsg('CAPTCHA را جواب بده و دوباره ورود را بزن');wsLoad();});}
        if(r.indexOf('rc=')>=0){wsMsg(r.replace(/\s*rc=\d+\s*$/,''));wsLoad();}
        else if(tries<45)setTimeout(poll,2000);
        else{wsMsg('ورود هنوز تمام نشده؛ چند ثانیه دیگر صفحه را تازه کنید');wsLoad();}
      }).catch(function(){if(tries<45)setTimeout(poll,2000);});};
      setTimeout(poll,2000);}).catch(function(e){el('ws2-pass').value='';wsMsg(String(e));});};
  el('ws2-signout').onclick=function(){ctl(['ws-signout']).then(function(o){wsMsg(String(o));wsLoad();});};
  el('ws2-add-email').onclick=function(){fs.write('/tmp/narcic-ws-email.txt',el('ws2-email').value)
    .then(function(){return ctl(['ws-add-email']);}).then(function(o){wsMsg(String(o));});};
  el('ws2-resend').onclick=function(){ctl(['ws-resend-email']).then(function(o){wsMsg(String(o));});};
  el('ws2-import').onclick=function(){fs.write('/tmp/narcic-ws-import.txt',el('ws2-import-text').value)
    .then(function(){return ctl(['ws-import']);}).then(function(o){wsMsg(String(o));wsLoad();});};
  dragResize(el('ws2-app'),el('ws2-top'),'nrc-ws2-pos');
}
function ensureWs(){
  var page=document.querySelector('[data-page="windscribe"]');
  if(!page)return false;
  if(page._ws2){var now=Date.now();
    if(page.offsetParent!==null&&(!page._ws2chk||now-page._ws2chk>15000)){page._ws2chk=now;
      ctl(['ws-status']).then(function(o){var st=JSON.parse(o);
        if(!WS.st||st.signed_in!==WS.st.signed_in||st.premium!==WS.st.premium||st.servers_count!==WS.st.servers_count)wsLoad();
      }).catch(function(){});}
    return true;}
  try{page.innerHTML=wsHtml();wsWire();wsLoad();page._ws2=1;try{logPanel('INFO','panel-v228','Windscribe new menu applied');}catch(e){}return true;}catch(e){try{logPanel('ERROR','panel-v228','Windscribe menu failed: '+e);}catch(x){}return false;}
}

/* ---------- Lantern (desktop-style, free) ---------- */
var LT={st:{},servers:[]};
function ltMsg(t){var m=el('lt-msg');if(m)m.textContent=t;}
function ltHtml(){
 return (window.__nordCss?window.__nordCss():'')+'<style>.ltapp .nord-logo span{color:#ffb020}.ltapp .nord-bigbtn{background:#f59e0b;color:#1d1d27}.ltapp .nord-shield{border-color:#ffb020;color:#ffb020}</style>'
 +'<div class="nordapp ltapp" id="lt-app"><div class="nord-top" id="lt-top"><div class="nord-logo">Lan<span>tern</span></div>'
 +'<div class="nord-status" id="lt-account">رایگان · بدون نام کاربری و رمز</div><div class="nord-sel" id="lt-selected"></div></div>'
 +'<div class="nord-grid"><aside class="nord-side"><h4>لوکیشن‌ها</h4>'
 +'<input class="nord-input" id="lt-search" placeholder="جستجوی کشور یا شهر…"><div class="nord-scroll" id="lt-servers"></div>'
 +'<button class="nord-btn" id="lt-refresh" type="button">به‌روزرسانی لوکیشن‌ها</button></aside>'
 +'<main class="nord-main"><div class="nord-hero"><div class="nord-shield" id="lt-shield">🏮</div><h3>Lantern</h3>'
 +'<div class="nord-note" id="lt-hero-sub">نسخه رایگان؛ ورود Pro اختیاری است</div>'
 +'<button class="nord-bigbtn" id="lt-connect" type="button">اتصال</button>'
 +'<button class="nord-bigbtn danger" id="lt-disconnect" type="button">قطع اتصال / لغو</button></div>'
 +'<div class="nord-card"><h4>تنظیمات</h4>'
 +[['smart-routing','Smart Routing','سایت‌های بدون فیلتر مستقیم بروند'],['proxyless','Proxyless','همراه Smart Routing بدون پروکسی'],
   ['skip-direct-rules','Skip Direct Rules','نادیده گرفتن قوانین مستقیم سرور'],['ad-block','Block Ads','بستن تبلیغات'],
   ['telemetry','Telemetry','ارسال داده تشخیصی'],['split-tunnel','Split Tunnel','فیلتر دامنه/برنامه'],
   ['fetch-config','Fetch Config','گرفتن دوره‌ای کانفیگ Lantern']]
   .map(function(r){return '<div class="nord-setrow"><div style="flex:1"><b>'+r[1]+'</b><div class="nord-note">'+r[2]+'</div></div>'+sw('lt-'+r[0])+'</div>';}).join('')
 +'<div class="nord-setrow"><div style="flex:1"><b>Split Tunnel Policy</b></div>'
 +'<select class="nord-input" id="lt-split-policy" style="width:210px;flex:none"><option value="exclude">Exclude</option><option value="include">Include</option></select></div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>Kill Switch</b></div>'+sw('lt-kill')+'</div>'
 +'<div class="nord-setrow"><div style="flex:1"><b>اتصال خودکار هنگام روشن شدن مودم</b></div>'+sw('lt-auto')+'</div>'
 +'<label class="nord-note" style="display:block;margin-top:12px">کشور (خالی = خودکار)<input class="nord-input" id="lt-country" dir="ltr" placeholder="IR" style="margin-top:6px"></label>'
 +'<label class="nord-note" style="display:block;margin-top:12px">Log Level<select class="nord-input" id="lt-log-level" style="margin-top:6px">'
 +['trace','debug','info','warn','error'].map(function(v){return '<option>'+v+'</option>';}).join('')+'</select></label>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="nord-btn primary" id="lt-save" type="button">ذخیره تنظیمات</button>'
 +'<button class="nord-btn" id="lt-features" type="button">Features</button>'
 +'<button class="nord-btn" id="lt-throughput" type="button">Throughput</button>'
 +'<button class="nord-btn" id="lt-clear-cache" type="button">Clear Tunnel Cache</button></div>'
 +'<pre id="lt-extra" style="white-space:pre-wrap;color:#a9a9bd;font-size:12px"></pre></div>'
 +'<div class="nord-card"><h4>Split Tunnel Filters</h4>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap"><select class="nord-input" id="lt-split-type" style="width:200px">'
 +['domain','domain-suffix','domain-keyword','domain-regex','process-name','process-path'].map(function(v){return '<option>'+v+'</option>';}).join('')
 +'</select><input class="nord-input" id="lt-split-value" dir="ltr" placeholder="example.com" style="flex:1;min-width:160px"></div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="nord-btn" id="lt-split-add" type="button">افزودن فیلتر</button>'
 +'<button class="nord-btn" id="lt-split-remove" type="button">حذف فیلتر</button>'
 +'<button class="nord-btn" id="lt-split-list" type="button">لیست فیلترها</button></div>'
 +'<pre id="lt-split-out" style="white-space:pre-wrap;color:#a9a9bd;font-size:12px"></pre></div>'
 +'<div class="nord-card"><h4>حساب Pro (اختیاری)</h4><div class="nord-note">استفاده رایگان بدون حساب کار می‌کند؛ ورود فقط برای Pro است.</div>'
 +'<input class="nord-input" id="lt-email" dir="ltr" placeholder="Email" autocomplete="off" style="margin-top:8px">'
 +'<input class="nord-input" id="lt-pass" type="password" dir="ltr" placeholder="Password" autocomplete="off" style="margin-top:8px">'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="nord-btn primary" id="lt-login" type="button">ورود Pro</button>'
 +'<button class="nord-btn" id="lt-signup" type="button">ساخت حساب</button>'
 +'<button class="nord-btn" id="lt-logout" type="button">خروج</button>'
 +'<button class="nord-btn" id="lt-usage" type="button">Usage</button>'
 +'<button class="nord-btn" id="lt-devices" type="button">Devices</button></div></div>'
 +'</main></div><div class="nord-msg" id="lt-msg"></div>'+rsz+'</div>';
}
function ltRender(){
  var q=(el('lt-search')?el('lt-search').value:'').toLowerCase(),box=el('lt-servers');if(!box)return;
  var list=LT.servers.slice().sort(function(a,b){
    var pa=a.selection_history&&a.selection_history.latest_success_delay_ms||999999;
    var pb=b.selection_history&&b.selection_history.latest_success_delay_ms||999999;return pa-pb;});
  box.innerHTML='<div class="nord-row'+(LT.st.selected==='auto'?' on':'')+'" data-tag="auto"><span style="font-size:22px">🌐</span>'
   +'<div class="grow"><b>خودکار (بهترین)</b><div class="nord-note">Auto</div></div></div>'
   +list.filter(function(s){var l=s.location||{};return !q||((s.tag||'')+' '+(l.city||'')+' '+(l.country||'')).toLowerCase().indexOf(q)>=0;})
   .map(function(s){var l=s.location||{},cc=(l.country_code||l.country||'').toUpperCase();
     var ping=s.selection_history&&s.selection_history.latest_success_delay_ms;
     return '<div class="nord-row'+(LT.st.selected===s.tag?' on':'')+'" data-tag="'+esc(s.tag)+'">'
     +(cc.length===2?flagImg(cc):'<span style="font-size:22px">🏮</span>')
     +'<div class="grow"><b>'+esc(l.city||s.tag)+'</b><div class="nord-note">'+esc(l.country||'')+' · '+esc(s.type||'')+' · '+esc(s.tag)+'</div></div>'
     +'<span class="nord-chip">'+(ping?Math.round(ping)+' ms':'')+'</span></div>';}).join('')
   +(list.length?'':'<div class="nord-note" style="padding:10px">لوکیشنی هنوز نیامده؛ به‌روزرسانی را بزنید.</div>');
  box.querySelectorAll('[data-tag]').forEach(function(r){r.onclick=function(){
    LT.st.selected=r.getAttribute('data-tag');ltRender();ltSave().then(function(){ltMsg('لوکیشن Lantern انتخاب و ذخیره شد ✓');});};});
  el('lt-selected').textContent='انتخاب‌شده: '+(LT.st.selected||'auto');
}
function ltSave(){
  var lines=['server='+(LT.st.selected||'auto'),
    'smart_routing='+(el('lt-smart-routing').checked?1:0),'proxyless='+(el('lt-proxyless').checked?1:0),
    'skip_direct_rules='+(el('lt-skip-direct-rules').checked?1:0),'ad_block='+(el('lt-ad-block').checked?1:0),
    'telemetry='+(el('lt-telemetry').checked?1:0),'split_tunnel='+(el('lt-split-tunnel').checked?1:0),
    'split_tunnel_policy='+el('lt-split-policy').value,'fetch_config='+(el('lt-fetch-config').checked?1:0),
    'log_level='+el('lt-log-level').value,'country='+el('lt-country').value.trim(),
    'kill='+(el('lt-kill').checked?1:0),'auto='+(el('lt-auto').checked?1:0)];
  return fs.write('/tmp/narcic-lantern.txt',lines.join('\n')).then(function(){return ctl(['lantern-settings-save']);});
}
function ltLoad(){
  return ctl(['lantern-status']).then(function(o){LT.st=JSON.parse(o);
    el('lt-smart-routing').checked=!!LT.st.smart_routing;el('lt-proxyless').checked=!!LT.st.proxyless;
    el('lt-skip-direct-rules').checked=!!LT.st.skip_direct_rules;el('lt-ad-block').checked=!!LT.st.ad_block;
    el('lt-telemetry').checked=!!LT.st.telemetry;el('lt-split-tunnel').checked=!!LT.st.split_tunnel;
    el('lt-fetch-config').checked=!!LT.st.fetch_config;el('lt-split-policy').value=LT.st.split_tunnel_policy||'exclude';
    el('lt-log-level').value=LT.st.log_level||'warn';el('lt-country').value=LT.st.country||'';
    el('lt-kill').checked=!!LT.st.kill_switch;el('lt-auto').checked=!!LT.st.auto_connect;
    return ctl(['lantern-servers']);}).then(function(o){LT.servers=JSON.parse(o)||[];ltRender();
    ltMsg(LT.servers.length?('لوکیشن‌ها: '+LT.servers.length):'لوکیشنی نیامد؛ به‌روزرسانی را بزنید');})
    .catch(function(e){ltMsg(String(e));});
}
function ltWire(){
  el('lt-search').addEventListener('input',ltRender);
  el('lt-refresh').onclick=function(){ltMsg('در حال گرفتن لوکیشن‌ها…');
    ctl(['lantern-update-config']).then(function(o){ltMsg(String(o));ltLoad();}).catch(function(e){ltMsg(String(e));});};
  el('lt-save').onclick=function(){ltSave().then(function(o){ltMsg(String(o));});};
  el('lt-connect').onclick=function(){ltSave().then(function(){return ctl(['engine-connect-bg','lantern']);})
    .then(function(o){ltMsg(String(o)+' — وضعیت در Dashboard');}).catch(function(e){ltMsg(String(e));});};
  el('lt-disconnect').onclick=function(){ctl(['dashboard-disconnect']).then(function(o){ltMsg(String(o));});};
  el('lt-features').onclick=function(){ctl(['lantern-features']).then(function(o){el('lt-extra').textContent=o;});};
  el('lt-throughput').onclick=function(){ctl(['lantern-throughput']).then(function(o){el('lt-extra').textContent=o;});};
  el('lt-clear-cache').onclick=function(){ctl(['lantern-clear-cache']).then(function(o){ltMsg(String(o));});};
  el('lt-split-list').onclick=function(){ctl(['lantern-split-list']).then(function(o){el('lt-split-out').textContent=o;});};
  el('lt-split-add').onclick=function(){ctl(['lantern-split-add',el('lt-split-type').value,el('lt-split-value').value])
    .then(function(o){ltMsg('فیلتر اضافه شد');el('lt-split-out').textContent=o;});};
  el('lt-split-remove').onclick=function(){ctl(['lantern-split-remove',el('lt-split-type').value,el('lt-split-value').value])
    .then(function(o){ltMsg('فیلتر حذف شد');el('lt-split-out').textContent=o;});};
  function acct(act){var txt=[el('lt-email').value,el('lt-pass').value,el('lt-pass').value].join('\n');
    fs.write('/tmp/narcic-lantern-account.txt',txt).then(function(){return ctl(['lantern-account',act]);})
    .then(function(o){el('lt-pass').value='';ltMsg(String(o));}).catch(function(e){el('lt-pass').value='';ltMsg(String(e));});}
  el('lt-login').onclick=function(){acct('login');};
  el('lt-signup').onclick=function(){acct('signup');};
  el('lt-logout').onclick=function(){ctl(['lantern-account','logout']).then(function(o){ltMsg(String(o));});};
  el('lt-usage').onclick=function(){ctl(['lantern-account','usage']).then(function(o){el('lt-extra').textContent=o;});};
  el('lt-devices').onclick=function(){ctl(['lantern-account','devices']).then(function(o){el('lt-extra').textContent=o;});};
  dragResize(el('lt-app'),el('lt-top'),'nrc-lt-pos');
}
function ensureLt(){
  var page=document.getElementById('page-eng-lantern');
  if(!page||page._lt)return !!page;
  try{page.innerHTML=ltHtml();ltWire();ltLoad();page._lt=1;try{logPanel('INFO','panel-v228','Lantern new menu applied');}catch(e){}return true;}catch(e){try{logPanel('ERROR','panel-v228','Lantern menu failed: '+e);}catch(x){}return false;}
}

/* ---------- Settings: core updates ---------- */
function coresCard(){
  var page=document.querySelector('[data-page="settings"]');
  if(!page||el('nrc-cores-card'))return;
  var card=document.createElement('div');card.className='card';card.id='nrc-cores-card';
  card.innerHTML='<div class="card-h">به‌روزرسانی هسته‌ها / پروتکل‌ها</div><div class="card-b">'
   +'<div class="note">فقط با دکمه خودت آپدیت می‌شود؛ آپدیت خودکار نیست. توضیحات Release رسمی کنار هر هسته هست. اگر هسته خراب شد خودکار به نسخه قبلی برمی‌گردد و تنظیمات حفظ می‌شود.</div>'
   +'<button class="btn primary" id="cores-check" type="button" style="margin:10px 0">بررسی آخرین نسخه‌ها</button>'
   +'<div id="cores-list"></div><div class="note" id="cores-msg"></div></div>';
  page.appendChild(card);
  function render(data){
    el('cores-list').innerHTML=(data.cores||[]).map(function(c){
      return '<div style="border:1px solid var(--border,#ddd);border-radius:12px;padding:12px;margin:8px 0">'
      +'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1">'+esc(c.name)+'</b>'
      +(c.has_update?'<span class="chip" style="background:#dcfce7;color:#15803d">آپدیت هست</span>':'')
      +'<span class="note">فعلی: '+esc(c.current)+(c.latest?' · آخرین: '+esc(c.latest):'')+'</span>'
      +(c.updatable?'<button class="btn sm" type="button" data-core-update="'+esc(c.id)+'">آپدیت</button>'
                    :'<span class="note">'+esc(c.reason||'')+'</span>')+'</div>'
      +(c.release_notes?'<details style="margin-top:8px"><summary style="cursor:pointer">توضیحات Release رسمی'+(c.release_date?' · '+esc(c.release_date.slice(0,10)):'')+'</summary>'
        +'<pre style="white-space:pre-wrap;font-size:12px;max-height:260px;overflow:auto">'+esc(c.release_notes)+'</pre>'
        +(c.release_url?'<a href="'+esc(c.release_url)+'" target="_blank" rel="noopener">صفحه Release</a>':'')+'</details>':'')
      +'<div class="core-prog" id="core-prog-'+esc(c.id)+'" style="display:none;margin-top:8px">'
      +'<div style="height:10px;background:#e5e7eb;border-radius:999px;overflow:hidden"><div class="core-bar" style="height:100%;width:0;background:#22c55e"></div></div>'
      +'<small class="core-pct"></small></div></div>';}).join('');
    el('cores-list').querySelectorAll('[data-core-update]').forEach(function(b){
      b.onclick=function(){var id=b.getAttribute('data-core-update');b.disabled=true;
        var prog=el('core-prog-'+id);prog.style.display='';
        var timer=setInterval(function(){ctl(['cores-status']).then(function(o){var st=JSON.parse(o);
          if(st.id!==id)return;prog.querySelector('.core-bar').style.width=(st.pct||0)+'%';
          prog.querySelector('.core-pct').textContent=(st.pct||0)+'% · '+(st.msg||'');}).catch(function(){});},1000);
        ctl(['cores-update',id]).then(function(o){el('cores-msg').textContent=String(o);})
        .catch(function(e){el('cores-msg').textContent=String(e);})
        .then(function(){clearInterval(timer);b.disabled=false;
          ctl(['cores-status']).then(function(o){var st=JSON.parse(o);
            prog.querySelector('.core-bar').style.width=(st.pct||100)+'%';
            prog.querySelector('.core-pct').textContent=(st.pct||100)+'% · '+(st.msg||'');});});};});
  }
  el('cores-check').onclick=function(){el('cores-msg').textContent='در حال بررسی Releaseهای رسمی…';
    ctl(['cores-check']).then(function(o){render(JSON.parse(o));el('cores-msg').textContent='بررسی تمام شد';})
    .catch(function(e){el('cores-msg').textContent=String(e);});};
  ctl(['cores-json']).then(function(o){render(JSON.parse(o));}).catch(function(){});
}
var tries=0;
var iv=setInterval(function(){tries++;
  var a=false,b=false;try{a=ensureWs();}catch(e){}try{b=ensureLt();}catch(e){}try{coresCard();}catch(e){}
  /* keep watching: engine pages are created on gear click */
},500);
})();
return view.extend({
	load: function() {
		logPanel('INFO', 'panel-load', 'پنل Narcic باز شد');
		return Promise.all([
			L.resolveDefault(uci.load('narcic'), null),
			ctl(['status-json']).catch(function(e) {
				var msg = T.backendCtlFail +
					((e && e.message) ? ': ' + e.message : '');
				logPanel('ERROR', 'panel-status', msg);
				return JSON.stringify({ _backend_error: msg });
			}),
			ctl(['wifi-json']).catch(function(e) {
				var msg = T.backendCtlFail +
					((e && e.message) ? ': ' + e.message : '');
				logPanel('ERROR', 'panel-wifi', msg);
				return JSON.stringify({ _backend_error: msg });
			})
		]);
	},
	render: function(data) {
		try { PANEL.status = JSON.parse(data[1] || '{}'); } catch (e) {
			PANEL.status = { _backend_error: T.backendCtlFail + ': پاسخ status-json معتبر نیست' };
		}
		try { PANEL.wifi = JSON.parse(data[2] || '{}'); } catch (e) {
			PANEL.wifi = { _backend_error: T.backendCtlFail + ': پاسخ wifi-json معتبر نیست' };
		}
		PANEL.enabled = uci.get('narcic', 'main', 'enabled') === '1';
		PANEL.active = uci.get('narcic', 'main', 'profile') || '';
		PANEL.subscription = uci.get('narcic', 'main', 'subscription') || '';
		['run_all', 'aether_default', 'lan_bypass', 'kill_switch', 'auto_best']
			.forEach(function(k) { PANEL.settings[k] = uci.get('narcic', 'main', k) || '0'; });
		PANEL.profiles = uci.sections('narcic', 'profile').map(function(p) {
			return { id: p['.name'], name: p.name, engine: p.engine, host: p.host,
				ping: p.ping, aether: p.aether, country: p.country };
		});
		['windscribe', 'nordvpn', 'openvpn', 'narcissus'].forEach(function(id) {
			PANEL.providers[id] = {
				username: uci.get('narcic', id, 'username') || '',
				server: uci.get('narcic', id, 'server') || '',
				aether: uci.get('narcic', id, 'aether')
			};
		});
		PANEL.lang = (uci.get('narcic', 'main', 'language') === 'fa') ? 'fa' : 'en';
		if (PANEL.lang === 'en') { for (var _k in T_EN) T[_k] = T_EN[_k]; }
		document.documentElement.lang = PANEL.lang;
		document.documentElement.dir = (PANEL.lang === 'fa') ? 'rtl' : 'ltr';
		var root = E('div', { 'class': 'nrc2',
			'dir': (PANEL.lang === 'fa') ? 'rtl' : 'ltr', 'lang': PANEL.lang,
			'data-theme': 'light' });
		root.innerHTML = MARKUP;
		var link = E('link', { 'rel': 'stylesheet', 'type': 'text/css',
			'href': L.resource('narcic/narcic-v210.css') + '?v=216' });
		var wrap = E('div', {}, [link, root]);
		setTimeout(function() { initPanel(root); initBackup(root); nrcApplyI18n(root); }, 0);
		return wrap;
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

