'use strict';
'require view';
'require fs';
return view.extend({
	render: function() {
		var log = E('pre', { 'style': 'white-space:pre-wrap' }, 'Karun (کارون) by Samdsr0971\n');
		function run(args) {
			log.textContent = '...';
			return fs.exec('/usr/bin/karun', args).then(function(r) {
				log.textContent = (r.stdout || '') + (r.stderr || '');
			}).catch(function(e) { log.textContent = '' + e; });
		}
		return E('div', {}, [
			E('h2', {}, 'Karun — کارون'),
			E('p', {}, 'Carrier engine: TUN + SOCKS5 (TCP+UDP), MTU 1200, no silent drops. Transports are set in /etc/karun.json (tls://, ws://, socks5://, http://, direct).'),
			E('div', {}, [
				E('button', { 'class': 'btn cbi-button-action', 'click': function() { run(['status']); } }, 'Status'),
				' ',
				E('button', { 'class': 'btn cbi-button-action', 'click': function() { run(['probe']); } }, 'Probe transports')
			]),
			log
		]);
	}
});
