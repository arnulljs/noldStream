(function (app) {
  'use strict';
  var keys = { ArrowLeft: 37, Left: 37, ArrowUp: 38, Up: 38, ArrowRight: 39,
    Right: 39, ArrowDown: 40, Down: 40, Enter: 13, Escape: 27, Backspace: 8 };
  function move(active, code) {
    var bounds = active.getBoundingClientRect();
    var horizontal = code === 37 || code === 39;
    var direction = code === 37 || code === 38 ? -1 : 1;
    var nodes = document.querySelectorAll('button,input,select');
    var best = null;
    var score = Infinity;
    for (var i = 0; i < nodes.length; i++) {
      var next = nodes[i];
      if (next === active || next.disabled || !next.offsetWidth) continue;
      var rect = next.getBoundingClientRect();
      var x = (rect.left + rect.right - bounds.left - bounds.right) / 2;
      var y = (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2;
      var along = (horizontal ? x : y) * direction;
      var across = horizontal ?
        Math.max(0, rect.top - bounds.bottom, bounds.top - rect.bottom) :
        Math.max(0, rect.left - bounds.right, bounds.left - rect.right);
      var offset = Math.abs(horizontal ? y : x);
      var cost = along + across * 4 + offset * 0.2;
      if (along > 5 && cost < score) {
        score = cost;
        best = next;
      }
    }
    if (best) best.focus();
  }
  document.addEventListener('keydown', function (event) {
    var code = keys[event.key] || event.keyCode || event.which;
    var active = document.activeElement;
    var tag = active && active.tagName;
    var input = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (app.dev) app.dev.event('key', { code: event.keyCode || event.which || 0, input: input });
    if (code === 27 || (code === 8 && !input)) {
      if (app.back && app.back()) event.preventDefault();
      return;
    }
    if (code === 13 && tag === 'BUTTON' && typeof active.click === 'function') {
      event.preventDefault();
      if (!event.repeat) active.click();
      return;
    }
    if ((!input || (tag === 'INPUT' && (code === 38 || code === 40))) && code >= 37 && code <= 40 && active) {
      move(active, code);
      event.preventDefault();
    }
    if (!input && code === 32 && app.playToggle && tag !== 'BUTTON') {
      app.playToggle();
      event.preventDefault();
    }
  });
}(window.noldStream));
