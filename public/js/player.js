(function (app) {
  'use strict';
  // Keep this path close to the TV probe. Each checkpoint is written once
  // so it can be read after restarting a locked browser.
  function inlineHLS(view, url, sample, mediaKey, resume, result, compat) {
    var label = sample ? 'Test clip' : 'Source';
    if (compat) label += ' (MSE)';
    var seen = {};
    function mark(stage) {
      if (seen[stage]) return;
      seen[stage] = true;
      app.store.set('lastHlsStage', label + ' — ' + stage);
    }
    mark('creating video');
    var video = app.node('video');
    video.controls = true;
    video.style.cssText = 'display:block;width:640px;max-width:100%;height:360px;background:black';
    var status = app.node('p', '', 'Opening ' + label.toLowerCase() + '…');
    var back = app.button('Back to sources', app.back);
    view.appendChild(video);
    view.appendChild(status);
    view.appendChild(back);
    back.focus();
    var active = true;
    function state(event) {
      if (!active) return;
      mark(event.type);
      status.textContent = label + ' — ' + event.type;
      if (event.type === 'error' && video.error) status.textContent += ' (media error ' + video.error.code + ')';
      if (result && (event.type === 'playing' || event.type === 'error')) result(event.type === 'error');
      if (!sample && event.type === 'loadedmetadata' && resume && resume < video.duration) {
        try { video.currentTime = resume; } catch (ignored) {}
      }
      if (!sample && event.type === 'ended') app.store.set(mediaKey, 0);
    }
    var events = ['loadstart','loadedmetadata','canplay','playing','waiting','stalled','ended','error'];
    for (var i = 0; i < events.length; i++) video.addEventListener(events[i], state);
    var request;
    var stopMedia;
    function problem(message) {
      if (!active) return;
      mark(message);
      status.textContent = message;
    }
    function loadFile(path, done) {
      var script = document.createElement('script');
      script.src = path;
      script.onload = function () { if (active) done(); };
      script.onerror = function () { problem('Compatibility module unavailable'); };
      document.head.appendChild(script);
    }
    function openSegments() {
      mark('reading playlist');
      request = new XMLHttpRequest();
      request.open('GET', url, true);
      request.timeout = 15000;
      request.onerror = request.ontimeout = function () { problem('Playlist request failed'); };
      request.onprogress = function (e) {
        if (e.loaded > 1048576) { request.abort(); problem('Playlist too large'); }
      };
      request.onload = function () {
        if (!active) return;
        var body = request.responseText;
        if (request.status !== 200 || body.length > 1048576 || !/^#EXTM3U/.test(body) ||
            !/#EXT-X-ENDLIST/.test(body) || /#EXT-X-(?:KEY|MAP|BYTERANGE|STREAM-INF|DISCONTINUITY)/.test(body)) {
          problem('Requires a plain, unencrypted on-demand TS playlist'); return;
        }
        var parts = body.split(/\r?\n/).filter(function (line) { return line && line.charAt(0) !== '#'; });
        var directory = url.split('?')[0].replace(/[^/]*$/, '');
        for (var i = 0; i < parts.length; i++) {
          if (sample && /^sample[0-9]+\.ts$/.test(parts[i])) parts[i] = directory + parts[i];
          else if (parts[i].indexOf(location.protocol + '//' + location.host + '/.netlify/functions/provider-relay?kind=media&') !== 0) {
            problem('Unexpected HLS segment address'); return;
          }
        }
        if (!parts.length) { problem('Playlist contains no segments'); return; }
        mark('opening MediaSource');
        try {
          stopMedia = app.transportStream(video, url, function () {
            mark('first fragment buffered');
            try {
              var playback = video.play();
              if (playback && playback.then) playback.then(null, function () { problem('Press Play in video controls'); });
            } catch (e) { problem('Press Play in video controls'); }
          }, problem, null, null, parts, mark);
        } catch (e) { problem('MediaSource initialization failed'); }
      };
      request.send(null);
    }
    function loadTransport() {
      if (app.transportStream) openSegments();
      else loadFile('optional/transport-stream.js?v=hls2', openSegments);
    }
    if (compat) {
      if (!window.MediaSource || !window.URL || !window.URL.createObjectURL) problem('MediaSource unavailable');
      else if (window.muxjs) loadTransport();
      else loadFile('optional/mux-mp4-7.1.1.min.js', loadTransport);
    } else try {
      mark('setting src');
      video.src = url;
      mark('calling play');
      var pending = video.play();
      mark('play returned');
      if (pending && typeof pending.then === 'function') pending.then(null, function () {
        if (active) { mark('play rejected'); status.textContent = 'Play request declined'; }
      });
    } catch (error) { status.textContent = 'Unable to open native video'; mark('startup exception'); }
    return function () {
      active = false;
      if (request) request.abort();
      if (stopMedia) stopMedia();
      if (!sample && !video.ended && video.currentTime > 0) app.store.set(mediaKey, video.currentTime);
      for (var j = 0; j < events.length; j++) video.removeEventListener(events[j], state);
      video.pause();
      video.removeAttribute('src');
      view.removeChild(video);
    };
  }
  app.player = function (view, source, mediaKey, resume, playbackResult, selectedMode) {
    var relayPrefix = location.protocol + '//' + location.host + '/.netlify/functions/provider-relay?kind=media&';
    if (!selectedMode && source.url.indexOf(relayPrefix) === 0) {
      var menu = app.node('div', 'actions');
      var closePlayer;
      var closed = false;
      function choose(mode) {
        if (closed || closePlayer) return;
        view.removeChild(menu);
        if (mode === 'original') closePlayer = app.player(view, source, mediaKey, resume, playbackResult, mode);
        else {
          var sample = mode === 'sample';
          var url = sample ? 'optional/hls-check/sample.m3u8' : '/play/playlist.m3u8' + source.url.slice(source.url.indexOf('?'));
          closePlayer = inlineHLS(view, url, sample, mediaKey, resume, sample ? null : playbackResult, sample || mode === 'compat');
        }
      }
      var first = app.button('Play as HLS', function () { choose('hls'); });
      menu.appendChild(app.node('p', '', source.label || 'Choose playback mode'));
      var previous = app.store.get('lastHlsStage', '');
      if (previous) menu.appendChild(app.node('p', '', 'Last HLS step: ' + previous));
      menu.appendChild(first);
      menu.appendChild(app.button('Open standalone player', function () {
        try {
          sessionStorage.setItem('noldStream.standalone', '/play/playlist.m3u8' + source.url.slice(source.url.indexOf('?')));
          location.assign('/standalone.html');
        } catch (error) { location.assign('/standalone.html?probe'); }
      }));
      menu.appendChild(app.button('Play HLS compatibility mode', function () { choose('compat'); }));
      menu.appendChild(app.button('Test player (6 seconds)', function () { choose('sample'); }));
      menu.appendChild(app.button('Play original link', function () { choose('original'); }));
      menu.appendChild(app.button('Back to sources', function () { app.back(); }));
      view.appendChild(menu);
      first.focus();
      return function () {
        closed = true;
        if (closePlayer) closePlayer();
      };
    }
    var cinema = app.node('div', 'cinema');
    var video = app.node('video');
    video.setAttribute('playsinline', '');
    var openID = 0;
    var controls = app.node('div', 'controls actions');
    var status = app.node('p', '', 'Opening video…');
    var timeline = app.node('p', 'elapsed');
    var track = app.node('div', 'play-track');
    track.setAttribute('aria-hidden', 'true');
    var fill = app.node('span');
    track.appendChild(fill);
    var timer;
    var opening;
    var stallTimer;
    var lastPosition = 0;
    var lastSave = 0;
    var active = true;
    var failed = false;
    var hasPlayed = false;
    var loadingTransport = false;
    var usingTransport = false;
    var stopTransport;
    var restore = resume || 0;
    var toggle = app.button('Pause', function () {
      if (video.paused) play();
      else video.pause();
    });
    var retry = app.button('Retry', function () { start(explicitHLS); });
    var transport = app.button('Try MPEG-TS playback', startTransport);
    transport.hidden = true;
    var canTransport = typeof window.MediaSource === 'function' &&
      typeof MediaSource.isTypeSupported === 'function' &&
      typeof window.Uint8Array === 'function' && typeof window.DataView === 'function' && window.URL &&
      typeof window.URL.createObjectURL === 'function';
    var tryTransport = canTransport && source.kind !== 'hls' &&
      !/\.(?:m3u8|mp4|m4v|webm|mov|ogv)(?:[?#]|$)/i.test(source.url);
    var knownTransport = /\.ts(?:[?#]|$)/i.test(source.url);
    var back = app.button('Back to sources', function () { app.back(); });
    var explicitHLS = false;
    function fit() {
      if (!video.videoWidth || !video.videoHeight) return;
      var width = cinema.clientWidth;
      var height = cinema.clientHeight;
      var scale = Math.min(width / video.videoWidth, height / video.videoHeight);
      var w = Math.round(video.videoWidth * scale);
      var h = Math.round(video.videoHeight * scale);
      video.style.width = w + 'px';
      video.style.height = h + 'px';
      video.style.left = Math.round((width - w) / 2) + 'px';
      video.style.top = Math.round((height - h) / 2) + 'px';
    }
    function seek(time) {
      var ranges = usingTransport ? video.buffered : video.seekable;
      if (!ranges || !ranges.length) return false;
      try {
        for (var i = 0; i < ranges.length; i++) {
          var start = ranges.start(i);
          var end = ranges.end(i);
          if (usingTransport && (video.currentTime < start || video.currentTime > end)) continue;
          if (time <= end || i === ranges.length - 1 || usingTransport) {
            video.currentTime = Math.max(start, Math.min(time, usingTransport ? end - 0.1 : end));
            return true;
          }
        }
      } catch (error) { status.textContent = 'Seek unavailable'; }
      return false;
    }
    function save() {
      if (usingTransport || !isFinite(video.duration) || video.duration <= 0 || restore) return;
      var time = video.currentTime;
      if (time >= video.duration * 0.95 || time > 0) {
        app.store.set(mediaKey, time >= video.duration * 0.95 ? 0 : time);
      }
    }
    function fail(reason) {
      clearTimeout(stallTimer);
      clearTimeout(timer);
      var code = video.error ? video.error.code : 0;
      var transportFailure = code === 4 || (knownTransport && (code === 3 || reason === 'Video startup timed out.'));
      if (!explicitHLS && tryTransport && transportFailure && !usingTransport && !hasPlayed) {
        startTransport();
        return;
      }
      failed = true;
      if (playbackResult) playbackResult(true);
      var messages = {
        1: 'The browser stopped loading this video.',
        2: 'The browser reported a network error while loading this video.',
        3: 'The browser could not decode this video.',
        4: 'The browser could not open this source as video. The link may be unavailable or use an unsupported format.'
      };
      if (knownTransport && transportFailure && !canTransport) {
        reason = 'Native MPEG-TS playback failed and this browser lacks the MediaSource APIs needed for conversion.';
      }
      status.textContent = (reason || messages[code] || 'Playback could not start.') + ' Retry or choose another source.';
      toggle.textContent = video.paused ? 'Play' : 'Pause';
      retry.hidden = false;
      transport.hidden = !(tryTransport && code === 4 && !usingTransport);
    }
    function play() {
      var id = openID;
      function rejected(error) {
        if (!active || id !== openID || !video.paused || video.ended || failed) return;
        fail(error && error.name === 'NotAllowedError' ? 'The browser blocked the play request.' : null);
      }
      try {
        var result = video.play();
        if (result && typeof result.then === 'function') result.then(null, rejected);
      } catch (error) { rejected(error); }
    }
    function clearTransport() {
      if (stopTransport) { stopTransport(); stopTransport = null; }
      loadingTransport = false;
      usingTransport = false;
    }
    function startTransport() {
      if (!canTransport || loadingTransport) return;
      var id = ++openID;
      clearTimeout(timer);
      loadingTransport = true;
      usingTransport = true;
      failed = false;
      hasPlayed = false;
      transport.hidden = true;
      retry.hidden = true;
      back.focus();
      status.textContent = 'Preparing MPEG-TS compatibility playback…';
      video.pause();
      video.removeAttribute('src');
      video.load();
      function current() { return active && id === openID; }
      function rejected(message) {
        if (!current()) return;
        loadingTransport = false;
        fail(message);
      }
      function startModule() {
        if (!current()) return;
        try {
          stopTransport = app.transportStream(video, source.url, function () {
            if (!current()) return;
            loadingTransport = false;
            restore = 0;
            play();
          }, rejected, null, app.dev && function (entry) {
            if (entry.event !== 'readystatechange' && entry.event !== 'partial') app.dev.event('media-range', entry);
          });
        } catch (error) { rejected('MPEG-TS compatibility could not start on this browser.'); }
      }
      function loadScript(path, callback) {
        var script = document.createElement('script');
        script.onload = function () { if (current()) callback(); };
        script.onerror = function () { rejected('The MPEG-TS compatibility module could not load.'); };
        script.src = path;
        document.getElementsByTagName('head')[0].appendChild(script);
      }
      function loadModule() {
        if (app.transportStream) startModule();
        else loadScript('optional/transport-stream.js', startModule);
      }
      if (window.muxjs && window.muxjs.Transmuxer) loadModule();
      else loadScript('optional/mux-mp4-7.1.1.min.js', loadModule);
    }
    function monitorProgress() {
      if (stallTimer || !active || failed) return;
      stallTimer = setTimeout(function () {
        stallTimer = null;
        if (!active || failed || video.ended || (hasPlayed && video.paused)) return;
        fail('Video stopped advancing while buffering.');
      }, 20000);
    }
    function start(hls) {
      explicitHLS = hls === true;
      clearTimeout(stallTimer);
      stallTimer = null;
      lastPosition = 0;
      clearTransport();
      transport.hidden = true;
      if (app.dev && app.dev.playbackSource) app.dev.playbackSource(source);
      openID++;
      failed = false;
      hasPlayed = false;
      retry.hidden = true;
      if (document.activeElement === retry) back.focus();
      status.textContent = 'Opening video…';
      clearTimeout(timer);
      timer = setTimeout(function () { fail('Video startup timed out.'); }, 15000);
      if (explicitHLS) {
        status.textContent = 'Opening native HLS…';
        video.src = '/play/playlist.m3u8' + source.url.slice(source.url.indexOf('?'));
      } else {
        video.src = source.url;
      }
      play();
    }
    video.addEventListener('loadedmetadata', fit);
    video.addEventListener('canplay', function () {
      if (!usingTransport && restore && seek(restore)) restore = 0;
    });
    video.addEventListener('timeupdate', function () {
      if (video.currentTime !== lastPosition) {
        lastPosition = video.currentTime;
        clearTimeout(stallTimer);
        stallTimer = null;
        if (!video.paused && !video.ended) monitorProgress();
      }
      var time = Math.floor(video.currentTime);
      var duration = isFinite(video.duration) ? Math.floor(video.duration) + ' s' : '—';
      var text = time + ' s / ' + duration;
      if (timeline.textContent !== text) timeline.textContent = text;
      if (isFinite(video.duration) && video.duration > 0) {
        fill.style.width = Math.min(100, 100 * video.currentTime / video.duration) + '%';
      }
      var now = new Date().getTime();
      if (now - lastSave > 10000 && time > 0) {
        lastSave = now;
        save();
      }
    });
    function setState(event) {
      var type = event.type;
      if (app.dev) app.dev.event('media', { state: type, code: video.error ? video.error.code : 0,
        position: video.currentTime, duration: isFinite(video.duration) ? video.duration : null,
        width: video.videoWidth, height: video.videoHeight, ready: video.readyState,
        redirected: video.currentSrc ? video.currentSrc !== video.src : null });
      if (loadingTransport) return;
      if (type === 'error') { fail(); return; }
      if (type === 'playing' && (failed || !hasPlayed)) {
        if (playbackResult) playbackResult(false);
        hasPlayed = true;
        failed = false;
      }
      if (failed) return;
      if (type === 'playing' || type === 'waiting' || type === 'stalled') monitorProgress();
      if (type === 'pause' && !hasPlayed) return;
      if (type === 'playing' || type === 'pause' || type === 'ended') {
        clearTimeout(timer);
        retry.hidden = true;
        toggle.textContent = video.paused ? 'Play' : 'Pause';
      }
      if (type === 'ended' || type === 'pause') save();
      var labels = { playing: 'Playing', pause: 'Paused', ended: 'Finished', waiting: 'Buffering…' };
      if (labels[type]) status.textContent = labels[type];
    }
    var events = ['loadstart', 'playing', 'pause', 'ended', 'waiting', 'stalled', 'error',
      'loadedmetadata', 'seeking', 'seeked'];
    for (var i = 0; i < events.length; i++) video.addEventListener(events[i], setState);
    status.setAttribute('role', 'status');
    if (source.label) controls.appendChild(app.node('p', 'meta', source.label));
    controls.appendChild(status);
    controls.appendChild(track);
    controls.appendChild(timeline);
    controls.appendChild(back);
    controls.appendChild(app.button('−10 s', function () { seek(video.currentTime - 10); }));
    controls.appendChild(toggle);
    controls.appendChild(app.button('+10 s', function () { seek(video.currentTime + 10); }));
    controls.appendChild(retry);
    controls.appendChild(transport);
    cinema.appendChild(video);
    cinema.appendChild(controls);
    view.appendChild(cinema);
    back.focus();
    window.addEventListener('resize', fit);
    app.playToggle = toggle.onclick;
    if (selectedMode) start(selectedMode === 'hls');
    else opening = setTimeout(start, 50);
    return function () {
      save();
      active = false;
      clearTimeout(opening);
      clearTimeout(stallTimer);
      clearTransport();
      for (var i = 0; i < events.length; i++) video.removeEventListener(events[i], setState);
      app.playToggle = null;
      clearTimeout(timer);
      window.removeEventListener('resize', fit);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  };
}(window.noldStream));
