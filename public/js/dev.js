window.noldStream = window.noldStream || {};
(function (app) {
  'use strict';
  if (!/(?:^|[?&])mode=(?:desktop|tv)(?:&|$)/.test(location.search)) return;
  var session = String(new Date().getTime()) + '-' + String(Math.random()).slice(2);
  var events = [];
  var route = 'startup';
  var changed = false;
  var pending = false;
  var lastInput = 0;
  var started = new Date().getTime();
  function add(kind, data) {
    var now = new Date().getTime();
    events.push({ kind: kind, data: data, time: now, elapsed: now - started });
    if (events.length > 80) events.shift();
    if (kind === 'key') lastInput = now;
  }
  function request(method, path, body, done) {
    var xhr = new XMLHttpRequest();
    var timer;
    function finish(status, response) {
      if (!done) return;
      var callback = done;
      done = null;
      clearTimeout(timer);
      callback(status, response);
    }
    try {
      xhr.open(method, path, true);
      xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) finish(xhr.status, xhr.responseText);
      };
      timer = setTimeout(function () { finish(0, ''); xhr.abort(); }, 3000);
      if (body) xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(body);
    } catch (error) { finish(0, ''); }
  }
  app.dev = { event: add, build: '', route: function (page) {
    route = page;
    add('route', { page: page });
  } };
  function providerName(name) {
    return String(name || '').replace(/https?:\/\/\S+|[A-Za-z0-9_=-]{20,}/gi, '[redacted]').slice(0, 100);
  }
  function safeId(id) {
    if (!id) return '';
    return /^(tt\d{4,12}(?::\d{1,5}:\d{1,5})?|(?:tmdb|tvdb|kitsu):\d{1,12}(?::\d{1,5}:\d{1,5})?)$/.test(id) ? id : '[opaque ID]';
  }
  var fields = ['url', 'infoHash', 'fileIdx', 'sources', 'ytId', 'externalUrl', 'magnet', 'nzbUrl',
    'rarUrls', 'zipUrls', '7zipUrls', 'tgzUrls', 'tarUrls', 'servers', 'playerFrameUrl', 'subtitles',
    'name', 'title', 'description', 'behaviorHints'];
  app.dev.addon = function (context, error, data, status, elapsed, redirected) {
    context = context || {};
    var details = { addon: providerName(context.addon || (data && data.name)), resource: context.resource || 'unknown',
      type: /^(movie|series|anime|tv|channel|other)$/.test(context.type) ? context.type : '',
      id: safeId(context.id), status: status, outcome: error || 'response', elapsed: elapsed, redirected: redirected };
    if (context.resource === 'stream' && data && Array.isArray(data.streams)) {
      var counts = {};
      var seenFields = {};
      details.streams = data.streams.length;
      details.inspected = Math.min(details.streams, 200);
      data.streams.slice(0, details.inspected).forEach(function (value) {
        var source = app.addons.source(value, '');
        var key = source ? source.kind + ': ' + (source.reason || (source.caution ? 'Compatibility unknown' : 'Candidate')) : 'Invalid entry';
        counts[key] = (counts[key] || 0) + 1;
        if (!source) return;
        fields.forEach(function (field) {
          if (Object.prototype.hasOwnProperty.call(value, field)) seenFields[field] = true;
        });
      });
      details.fields = Object.keys(seenFields);
      details.classifications = counts;
    }
    add('addon-request', details);
  };
  app.dev.playbackSource = function (source) {
    add('play-attempt', { addon: providerName(source.provider), kind: source.kind || 'fixture' });
  };
  window.onerror = function (message, url, line) {
    add('error', { line: Number(line) || 0 });
  };
  add('startup', { ua: navigator.userAgent, width: window.innerWidth, height: window.innerHeight,
    mode: /mode=tv(?:&|$)/.test(location.search) ? 'tv' : 'desktop' });
  function tick() {
    request('GET', 'api/dev/version', null, function (status, response) {
      if (status === 200) {
        try {
          var build = JSON.parse(response).build;
          if (typeof build === 'string') {
            if (app.dev.build && app.dev.build !== build) changed = true;
            if (!app.dev.build) app.dev.build = build;
          }
        } catch (error) { add('version-error', {}); }
      }
      if (changed && route !== 'player' && new Date().getTime() - lastInput > 2500) {
        location.reload();
        return;
      }
      if (changed && !pending) {
        var banner = document.getElementById('update');
        if (banner) {
          pending = true;
          banner.className = 'active';
          banner.textContent = 'Update ready. Reloading when idle.';
        }
      }
      if (status !== 200) { setTimeout(tick, 4000); return; }
      add('heartbeat', { page: route, build: app.dev.build });
      var batch = events.splice(0, events.length);
      request('POST', 'api/dev/events', JSON.stringify({ session: session, events: batch }), function () {
        setTimeout(tick, 4000);
      });
    });
  }
  setTimeout(tick, 300);
}(window.noldStream));
