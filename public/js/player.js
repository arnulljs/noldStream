(function (app) {
  'use strict';
  app.player = function (view, source, mediaKey, resume, playbackResult) {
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
    var retry = app.button('Retry', function () { start(); });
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
      clearTimeout(timer);
      var code = video.error ? video.error.code : 0;
      var transportFailure = code === 4 || (knownTransport && (code === 3 || reason === 'Video startup timed out.'));
      if (tryTransport && transportFailure && !usingTransport && !hasPlayed) {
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
    function start() {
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
      video.src = source.url;
      video.load();
      play();
    }
    video.addEventListener('loadedmetadata', fit);
    video.addEventListener('canplay', function () {
      if (!usingTransport && restore && seek(restore)) restore = 0;
    });
    video.addEventListener('timeupdate', function () {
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
    start();
    return function () {
      save();
      active = false;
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
