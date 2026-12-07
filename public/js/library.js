window.noldStream = window.noldStream || {};
(function (app) {
  'use strict';
  var memory = {};
  app.store = {
    get: function (key, fallback) {
      if (Object.prototype.hasOwnProperty.call(memory, key)) return memory[key];
      try {
        var raw = localStorage.getItem('noldStream.v1.' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (error) { return fallback; }
    },
    set: function (key, value) {
      memory[key] = value;
      try { localStorage.setItem('noldStream.v1.' + key, JSON.stringify(value)); }
      catch (error) { /* Session-only when storage is unavailable. */ }
    }
  };
  app.node = function (tag, className, label) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  };
  app.button = function (label, handler, className) {
    var node = app.node('button', className, label);
    node.type = 'button';
    node.onclick = handler;
    return node;
  };
  app.library = [
    { id: 'orbit', name: 'Beyond the Signal', type: 'movie', year: '2026',
      description: 'A research crew follows an unexplained transmission beyond the last known relay.',
      background: 'artwork/signal-backdrop.jpg', poster: 'artwork/signal-poster.jpg',
      file: 'wide.mp4', quality: '1280 × 544' },
    { id: 'afterlight', name: 'Afterlight', type: 'series', year: '2026',
      description: 'A coastal observatory records two nights of strange activity.',
      videos: [{ id: 'first-light', name: '1 · First Light', file: 'standard.mp4' },
        { id: 'low-tide', name: '2 · Low Tide', file: 'wide.mp4' }], tone: 1 },
    { id: 'meridian', name: 'Meridian', type: 'movie', year: '2026',
      description: 'An expedition crosses a border that appears on only one map.',
      file: 'standard.mp4', quality: '1080p', tone: 2 },
    { id: 'still', name: 'Still Horizon', type: 'movie', year: '2026',
      description: 'A survey pilot returns to a valley that has fallen silent.',
      file: 'wide.mp4', quality: '1280 × 544', tone: 3 }
  ];
}(window.noldStream));
