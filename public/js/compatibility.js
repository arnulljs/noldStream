(function () {
  'use strict';
  function get(id) { return document.getElementById(id); }
  var video = get('video');
  function log(message) {
    var output = get('log');
    output.textContent = (message + ' | ' + output.textContent).slice(0, 800);
  }
  function external(id) {
    var url = get(id).value.replace(/^\s+|\s+$/g, '');
    if (/^https?:\/\/[^\s/]+/i.test(url)) return url;
    log('Enter an HTTP(S) URL');
    return null;
  }
  function json(url) {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      var timer = setTimeout(function () { xhr.abort(); log('JSON request timed out'); }, 10000);
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        clearTimeout(timer);
        if (xhr.status !== 200) { log('JSON request status ' + xhr.status); return; }
        try {
          JSON.parse(xhr.responseText);
          log('JSON response parsed');
        } catch (error) { log('Invalid JSON'); }
      };
      xhr.send(null);
    } catch (error) { log('JSON request failed'); }
  }
  get('local').onclick = function () {
    try {
      var previous = localStorage.getItem('noldStream.compatibility');
      localStorage.setItem('noldStream.compatibility', 'visited');
      log(previous ? 'Storage persisted from a previous test' : 'Storage written. Reopen the page to check persistence.');
    } catch (error) { log('Storage unavailable'); }
    json('compatibility.json');
  };
  get('remote').onclick = function () {
    var url = external('json-url');
    if (url) json(url);
  };
  get('play').onclick = function () {
    var url = external('media-url');
    if (!url) return;
    try {
      video.src = url;
      video.load();
      var play = video.play();
      if (play && typeof play.then === 'function') play.then(null, function () { log('Play request rejected'); });
    } catch (error) { log('Play request failed'); }
  };
  var events = ['playing', 'seeked', 'waiting', 'ended', 'error'];
  for (var i = 0; i < events.length; i++) {
    video.addEventListener(events[i], function (event) {
      log(event.type + ' at ' + Math.floor(video.currentTime) + ' s' +
        (video.error ? ' · media error ' + video.error.code : ''));
    });
  }
  log(location.protocol === 'https:' ? 'HTTPS page loaded' : 'HTTP page loaded');
}());
