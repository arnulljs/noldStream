(function (app) {
  'use strict';
  var view = document.getElementById('view');
  var nav = document.getElementById('nav');
  var stack = [{ page: 'home' }];
  var stopPlayer;
  var cancelRequest;
  var addons = app.addons;
  var movieCache;
  var movieStartup = 150;
  var demo = !!app.dev || /(?:^|[?&])demo=1(?:&|$)/.test(location.search);
  function heading(parent, title, description) {
    parent.appendChild(app.node('h1', '', title));
    if (description) parent.appendChild(app.node('p', '', description));
  }
  function go(route) {
    var old = stack[stack.length - 1];
    old.focus = document.activeElement && document.activeElement.id;
    old.scroll = window.pageYOffset || 0;
    stack.push(route);
    render();
  }
  app.back = function () {
    if (stack.length === 1) return false;
    stack.pop();
    render(true);
    return true;
  };
  function details(item) { go({ page: 'details', item: item }); }
  function card(item, index) {
    var button = app.button('', function () { details(item); }, 'card');
    button.id = 'card-' + index;
    if (item.addon) button.className += ' title-card';
    button.setAttribute('aria-label', item.name);
    var poster = app.node('span', 'poster tone' + (item.tone || 0));
    if (item.poster) {
      var image = app.node('img');
      image.alt = '';
      image.setAttribute('loading', 'lazy');
      image.setAttribute('referrerpolicy', 'no-referrer');
      image.onload = function () {
        var scale = Math.min(poster.clientWidth / image.naturalWidth, poster.clientHeight / image.naturalHeight);
        if (scale > 0) image.style.height = Math.round(image.naturalHeight * scale) + 'px';
      };
      image.onerror = function () { poster.removeChild(image); };
      poster.appendChild(image);
      image.src = addons.artworkURL(item.poster);
    }
    button.appendChild(poster);
    button.appendChild(app.node('span', 'card-title', item.name));
    if (item.addon) button.appendChild(app.node('span', 'card-info', (item.type === 'series' ? 'Series' : item.type === 'movie' ? 'Film' : item.type) +
      (item.year ? ' · ' + item.year : '')));
    return button;
  }
  function shelf(parent, items, title, preview, prefix) {
    if (title) parent.appendChild(app.node('h2', '', title));
    var row = app.node('div', preview || !items[0] || !items[0].addon ? 'row' : 'title-grid');
    items.forEach(function (item, index) {
      var button = card(item, (prefix || '') + index);
      if (preview) {
        button.onfocus = function () { preview(item); };
        button.onmouseenter = button.onfocus;
      }
      row.appendChild(button);
    });
    parent.appendChild(row);
  }
  function action(parent, label, handler, id, style) {
    var button = app.button(label, handler, style || 'line');
    button.id = id;
    parent.appendChild(button);
    return button;
  }
  function hero(item, parent) {
    var panel = app.node('section', 'hero');
    if (item.background) {
      var artwork = app.node('img', 'hero-art');
      artwork.alt = '';
      artwork.setAttribute('referrerpolicy', 'no-referrer');
      artwork.onerror = function () { artwork.hidden = true; };
      panel.appendChild(artwork);
      panel.appendChild(app.node('span', 'hero-fade'));
      artwork.src = addons.artworkURL(item.background);
    }
    if (item.poster) {
      panel.className += ' has-cover';
      var cover = app.node('img', 'detail-cover');
      cover.alt = '';
      cover.setAttribute('referrerpolicy', 'no-referrer');
      cover.onerror = function () { cover.hidden = true; panel.className = 'hero'; };
      panel.appendChild(cover);
      cover.src = addons.artworkURL(item.poster);
    }
    var type = item.type === 'movie' ? 'Film' : item.type === 'series' ? 'Series' : item.type;
    panel.appendChild(app.node('p', 'meta', type + (item.year ? ' · ' + item.year : '')));
    heading(panel, item.name, item.description);
    parent.appendChild(panel);
    return panel;
  }
  function openCatalog(addon, catalog) {
    go({ page: 'catalog', addon: addon, catalog: catalog, offset: 0, query: '' });
  }
  function rememberTitle(seen, item) {
    var id = JSON.stringify([item.type, item.id]);
    var alias = item.imdbId && JSON.stringify([item.type, item.imdbId]);
    var known = seen[id] || (alias && seen[alias]);
    if (known) {
      if (!known.imdbId) known.imdbId = item.imdbId;
      if (!known.videos && item.videos) known.videos = item.videos;
      if (known.genres && item.genres) addGenres(known.genres, item.genres);
    }
    seen[id] = known || item;
    if (alias) seen[alias] = known || item;
    return !known;
  }
  function browseJobs(type, full) {
    var addonsWithCatalogs = addons.list().map(function (addon) {
      var catalogs = addon.manifest.catalogs.filter(function (catalog) {
        return (catalog.type === 'movie' || catalog.type === 'series') &&
          (!type || catalog.type === type) && !addons.catalogNeedsFilter(catalog) &&
          !addons.catalogExtra(catalog, 'search', true);
      });
      if (!type && catalogs.length > 1) {
        for (var i = 1; i < catalogs.length; i++) {
          if (catalogs[i].type !== catalogs[0].type) {
            catalogs.splice(1, 0, catalogs.splice(i, 1)[0]);
            break;
          }
        }
      }
      return { addon: addon, catalogs: catalogs };
    });
    var jobs = [];
    var rounds = full ? 0 : 2;
    if (full) addonsWithCatalogs.forEach(function (entry) { rounds = Math.max(rounds, entry.catalogs.length); });
    for (var pass = 0; pass < rounds; pass++) {
      addonsWithCatalogs.forEach(function (entry) {
        if ((full || jobs.length < 8) && entry.catalogs[pass]) jobs.push({ addon: entry.addon, catalog: entry.catalogs[pass] });
      });
    }
    return jobs;
  }
  function addGenres(target, genres) {
    genres.forEach(function (genre) {
      if (!target.some(function (entry) { return entry.toLowerCase() === genre.toLowerCase(); })) target.push(genre);
    });
  }
  function titleCatalogs(type) {
    var installed = addons.list();
    var key = JSON.stringify(installed.map(function (addon) { return addon.url; }));
    if (!movieCache || movieCache.key !== key) movieCache = { key: key, types: {} };
    if (movieCache.types[type]) return movieCache.types[type];
    var cache = movieCache.types[type] = { genres: [], states: {}, jobs: [] };
    installed.forEach(function (addon) {
      addon.manifest.catalogs.forEach(function (catalog) {
        if (catalog.type !== type || addons.catalogExtra(catalog, 'search', true) || addons.catalogNeedsFilter(catalog, 'genre')) return;
        var genres = addons.catalogGenres(catalog);
        if (addons.catalogNeedsFilter(catalog) && !genres.length) return;
        addGenres(cache.genres, genres);
        cache.jobs.push({ addon: addon, catalog: catalog, genres: genres });
      });
    });
    return cache;
  }
  function titleIndex(type, genre) {
    var cache = titleCatalogs(type);
    var key = '$' + genre;
    if (cache.states[key]) return cache.states[key];
    var feeds = [];
    cache.jobs.forEach(function (job) {
      var value = '';
      if (genre) {
        value = job.genres.filter(function (entry) { return entry.toLowerCase() === genre; })[0];
        if (!value) return;
      } else if (addons.catalogNeedsFilter(job.catalog)) return;
      feeds.push({ job: job, genre: value, remote: addons.catalogExtra(job.catalog, 'skip'), offset: 0,
        position: 0, entries: [], done: false });
    });
    return (cache.states[key] = { items: [], seen: {}, feeds: feeds, cursor: 0, errors: 0, done: false });
  }
  function indexedTitles(type, genre) {
    var base = titleIndex(type, '');
    if (!genre) return base.items;
    var state = titleIndex(type, genre);
    var seen = {};
    return base.items.filter(function (item) {
      return item.genres.some(function (entry) { return entry.toLowerCase() === genre; }) && rememberTitle(seen, item);
    }).concat(state.items.filter(function (item) { return rememberTitle(seen, item); }));
  }
  function genreTabs(parent, prefix, type, current, select) {
    var bar = app.node('div', 'genre-tabs');
    bar.setAttribute('aria-label', (type === 'series' ? 'Series' : 'Film') + ' genres');
    parent.appendChild(bar);
    return function () {
      var options = [''].concat(titleCatalogs(type).genres);
      for (var i = bar.children.length; i < options.length; i++) {
        (function (name, index) {
          var value = name.toLowerCase();
          var button = action(bar, name || 'All genres', function () { select(value, button.id); },
            prefix + '-' + index, 'quiet genre-choice');
          button.setAttribute('aria-pressed', String(value === current));
        }(options[i], i));
      }
    };
  }
  function loadTitleIndex(state, type, limit, notify) {
    var stopped = false;
    var request;
    var timer;
    function collect() {
      var scanned = 0;
      while (state.items.length < limit && scanned < 120) {
        var feed = null;
        for (var i = 0; i < state.feeds.length; i++) {
          var next = state.feeds[state.cursor++ % state.feeds.length];
          if (next.position < next.entries.length) { feed = next; break; }
        }
        if (!feed) break;
        var item = feed.entries[feed.position++];
        if (item && rememberTitle(state.seen, item)) state.items.push(item);
        if (feed.position === feed.entries.length) { feed.entries = []; feed.position = 0; }
        scanned++;
      }
      return scanned === 120;
    }
    function pump() {
      if (stopped) return;
      var moreBuffered = collect();
      var pending = state.feeds.filter(function (feed) { return !feed.done && !feed.entries.length; });
      state.done = !pending.length && !state.feeds.some(function (feed) { return feed.entries.length; });
      var loading = state.items.length < limit && !state.done;
      notify(loading);
      if (!loading) return;
      if (moreBuffered) { timer = setTimeout(pump, 0); return; }
      var batch = pending.slice(0, 4);
      var waiting = batch.slice();
      request = addons.catalogPages(batch, function (feed, error, entries) {
        waiting.splice(waiting.indexOf(feed), 1);
        var signature = entries.length ? JSON.stringify([entries.length, entries[0] && entries[0].id,
          entries[entries.length - 1] && entries[entries.length - 1].id]) : '';
        if (error) state.errors++;
        if (error || !entries.length || signature === feed.signature) { feed.done = true; return; }
        feed.signature = signature;
        feed.offset += entries.length;
        feed.done = !feed.remote;
        feed.position = 0;
        feed.entries = entries.map(function (entry) {
          var item = addons.movieCard(entry, feed.job.addon, type);
          if (item && feed.genre) addGenres(item.genres, [feed.genre]);
          if (item) addGenres(titleCatalogs(type).genres, item.genres);
          return item;
        });
        collect();
        notify(state.items.length < limit);
      }, function (unfinished) {
        state.errors += unfinished;
        waiting.forEach(function (feed) { feed.done = true; });
        pump();
      });
    }
    pump();
    return function () {
      stopped = true;
      clearTimeout(timer);
      if (request) request();
    };
  }
  function titleShelf(parent, route, type, preview, restoreFocus) {
    var home = !!preview;
    var genreKey = type + 'Genre';
    var pageKey = type + 'Page';
    var genre = route[genreKey] || '';
    var page = route[pageKey] || 0;
    var size = home ? 24 : 24;
    var base = titleIndex(type, '');
    var filtered = genre && titleIndex(type, genre);
    var filteredLimit = (page + 1) * size + 1;
    var start = page * size;
    var tabPrefix = (home ? 'home-' : 'discover-') + (type === 'movie' ? '' : 'series-') + 'genre';
    var refreshGenres = genreTabs(parent, tabPrefix, type, genre, function (value, id) {
      route[genreKey] = value;
      route[pageKey] = 0;
      render();
      document.getElementById(id).focus();
    });
    var grid = app.node('div', home ? 'row' : 'title-grid');
    var placeholder = app.node('div', 'discover-placeholder');
    placeholder.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 5; i++) placeholder.appendChild(app.node('span'));
    var controls = app.node('div', 'discover-pages');
    var status = app.node('p', 'meta');
    status.setAttribute('role', 'status');
    controls.appendChild(status);
    function change(delta) {
      route[pageKey] = page + delta;
      route.focusMoviePage = true;
      render();
    }
    var previous = home ? null : action(controls, 'Previous page', function () { change(-1); },
      'discover-prev', 'quiet');
    var next = home ? null : action(controls, 'Next page', function () { change(1); },
      'discover-next', 'quiet');
    var more = home ? null : action(controls, 'Check more ' + (type === 'series' ? 'series' : 'films'), function () {
      route[type + 'Limit'] = Math.max(route[type + 'Limit'] || 0, base.items.length) + movieStartup;
      render();
    }, 'discover-' + type + '-more', 'quiet');
    parent.appendChild(grid);
    parent.appendChild(placeholder);
    if (!home) parent.appendChild(controls);
    function draw(loading) {
      refreshGenres();
      var items = indexedTitles(type, genre);
      var visible = items.slice(start, start + size);
      for (var index = grid.children.length; index < visible.length; index++) {
        (function (item, position) {
          var button = card(item, 'library-' + type + '-' + position);
          if (preview) {
            button.onfocus = function () { preview(item); };
            button.onmouseenter = button.onfocus;
          }
          grid.appendChild(button);
          if (restoreFocus) restoreFocus(button, item, position);
        }(visible[index], start + index));
      }
      placeholder.hidden = !!visible.length || !loading;
      if (!home) {
        previous.hidden = page === 0;
        next.hidden = !loading && items.length <= start + size;
        next.disabled = items.length <= start + size;
        more.hidden = loading || !genre || base.done || items.length > start + size;
      }
      status.textContent = visible.length ? (home ? '' : 'Page ' + (page + 1) + ' · Titles ' + (start + 1) + '–' +
        (start + visible.length)) : loading ? 'Loading ' + (type === 'series' ? 'series' : 'films') + '…' :
        'No ' + (type === 'series' ? 'series' : 'films') + ' found for this selection.';
      if (loading && visible.length) status.textContent += ' · Loading more';
      if (!loading && (base.errors || (filtered && filtered.errors))) status.textContent += ' · Some catalogs failed to load';
      if (route.focusMoviePage && (visible.length || !loading)) {
        route.focusMoviePage = false;
        var target = grid.firstChild || (page > 0 ? previous : null);
        if (target) setTimeout(function () {
          if (view.contains(target)) target.focus();
        }, 0);
      }
    }
    var desired = Math.max(movieStartup, filteredLimit, route[type + 'Limit'] || 0);
    if (genre && !filtered.feeds.length && page) desired = Math.max(desired, movieStartup * (page + 1));
    var stopFiltered;
    var stopBase = loadTitleIndex(base, type, desired, function (loading) {
      if (loading || !filtered || indexedTitles(type, genre).length >= filteredLimit || filtered.done) draw(loading);
      else if (!stopFiltered) stopFiltered = loadTitleIndex(filtered, type, filteredLimit, draw);
    });
    return function () {
      stopBase();
      if (stopFiltered) stopFiltered();
      var posters = grid.querySelectorAll('img');
      for (var index = 0; index < posters.length; index++) posters[index].removeAttribute('src');
    };
  }
  function combinedShelves(jobs, preview, restoreFocus) {
    var seen = {};
    var lanes = {};
    var count = 0;
    var status = app.node('p', 'meta', 'Loading titles…');
    status.setAttribute('role', 'status');
    view.appendChild(status);
    ['movie', 'series'].forEach(function (type) {
      var section = app.node('section', 'home-shelf');
      section.hidden = true;
      section.appendChild(app.node('h2', '', type === 'movie' ? 'Films' : 'Series'));
      var row = app.node('div', preview ? 'row' : 'title-grid');
      section.appendChild(row);
      view.appendChild(section);
      lanes[type] = { section: section, row: row };
    });
    cancelRequest = addons.catalogPreviews(jobs, function (job, entries) {
      var lane = lanes[job.catalog.type];
      entries.forEach(function (value) {
        var item = addons.item(value, job.catalog.type, job.addon);
        if (!item || !rememberTitle(seen, item) || (preview && lane.row.children.length >= 12)) return;
        var button = card(item, 'library-' + job.catalog.type + '-' + lane.row.children.length);
        if (preview) {
          button.onfocus = function () { preview(item); };
          button.onmouseenter = button.onfocus;
        }
        lane.row.appendChild(button);
        lane.section.hidden = false;
        if (!count && preview) preview(item);
        if (restoreFocus) restoreFocus(button);
        count++;
      });
      if (count) status.hidden = true;
    }, function () {
      if (!count) status.textContent = 'No titles loaded. Check your catalog addons in Addons.';
    });
  }
  function discover(route) {
    heading(view, 'Discover');
    var type = route.type || '';
    var filters = app.node('div', 'discover-filters');
    [['', 'All'], ['movie', 'Films'], ['series', 'Series']].forEach(function (option) {
      var button = action(filters, option[1], function () {
        route.type = option[0];
        render();
        document.getElementById('discover-filter-' + option[0]).focus();
      }, 'discover-filter-' + option[0], 'season-choice');
      button.setAttribute('aria-pressed', String(type === option[0]));
    });
    view.appendChild(filters);
    if ((type === 'movie' || type === 'series') && titleCatalogs(type).jobs.length) {
      cancelRequest = titleShelf(view, route, type);
      return;
    }
    var jobs = browseJobs(type, true);
    if (!jobs.length) {
      action(view, 'Add a catalog', function () { go({ page: 'addons' }); }, 'discover-add', 'primary');
      return;
    }
    var libraries = route.libraries || (route.libraries = {});
    var state = libraries[type];
    if (!state) {
      state = libraries[type] = { items: [], seen: {}, cursor: 0, page: 0, exhausted: false, errors: 0,
        feeds: jobs.map(function (job) {
          return { job: job, remote: addons.catalogExtra(job.catalog, 'skip'), offset: 0, position: 0,
            entries: [], signature: '', done: false };
        }) };
    }
    var size = 24;
    var grid = app.node('section', 'title-grid');
    var skeleton = app.node('div', 'discover-placeholder');
    skeleton.setAttribute('aria-hidden', 'true');
    for (var slot = 0; slot < 5; slot++) skeleton.appendChild(app.node('span'));
    var status = app.node('p', 'meta');
    var navigation = app.node('div', 'discover-pages');
    var previous = action(navigation, 'Previous page', function () { changePage(-1); }, 'discover-prev', 'quiet');
    var next = action(navigation, 'Next page', function () { changePage(1); }, 'discover-next', 'quiet');
    status.setAttribute('role', 'status');
    view.appendChild(grid);
    view.appendChild(skeleton);
    navigation.insertBefore(status, previous);
    view.appendChild(navigation);
    var cancel;
    var timer;
    var moved = false;
    var renderedPage = -1;
    var returnPage = state.page;
    function stop() {
      if (cancel) cancel();
      clearTimeout(timer);
      if (state.page * size >= state.items.length && state.page > returnPage) state.page = returnPage;
    }
    cancelRequest = stop;
    function draw(loading) {
      var start = state.page * size;
      var items = state.items.slice(start, start + size);
      skeleton.hidden = !!items.length || !loading;
      if (renderedPage !== state.page) {
        grid.textContent = '';
        renderedPage = state.page;
      }
      for (var index = grid.children.length; index < items.length; index++) {
        var item = items[index];
        grid.appendChild(card(item, 'library-' + item.type + '-' + (start + index)));
      }
      previous.hidden = state.page === 0;
      previous.disabled = !!loading;
      next.hidden = (loading && !items.length) || (state.exhausted && state.items.length <= start + size);
      next.disabled = !!loading;
      status.textContent = items.length ? 'Page ' + (state.page + 1) + ' · Titles ' + (start + 1) + '–' +
        (start + items.length) + (state.errors ? ' · Some catalogs failed to load' : '') :
        (loading ? 'Loading titles…' : 'No titles loaded. Check your catalog addons in Addons.');
      if (moved && (document.activeElement === document.body ||
        document.activeElement === previous || document.activeElement === next)) {
        var target = grid.querySelector('button') || previous;
        if (target && !target.hidden) target.focus();
      }
      if (items.length || !loading) moved = false;
    }
    function changePage(delta) {
      returnPage = state.page;
      state.page += delta;
      moved = true;
      var start = state.page * size;
      if (state.items.length > start && (delta < 0 || state.items.length >= start + size)) draw();
      else load();
    }
    function collect() {
      var end = (state.page + 1) * size + 1;
      var feeds = state.feeds;
      var scanned = 0;
      while (state.items.length < end && scanned < 120) {
        var feed = null;
        for (var searched = 0; searched < feeds.length; searched++) {
          var pick = feeds[state.cursor++ % feeds.length];
          if (pick.position < pick.entries.length) { feed = pick; break; }
        }
        if (!feed) break;
        var item = feed.entries[feed.position++];
        if (feed.position === feed.entries.length) {
          feed.entries = [];
          feed.position = 0;
        }
        if (item && rememberTitle(state.seen, item)) state.items.push(item);
        scanned++;
      }
      return scanned;
    }
    function load() {
      var end = (state.page + 1) * size + 1;
      var feeds = state.feeds;
      var scanned = collect();
      if (state.items.length >= end) { draw(); return; }
      if (state.items.length > state.page * size || renderedPage === -1) draw(true);
      else {
        previous.disabled = true;
        next.disabled = true;
        status.textContent = 'Loading next page…';
      }
      if (scanned === 120) { timer = setTimeout(load, 0); return; }
      var more = feeds.filter(function (feed) { return !feed.done; });
      more.sort(function (first, second) { return first.offset - second.offset; });
      if (!more.length) {
        state.exhausted = true;
        if (state.page * size >= state.items.length) state.page = returnPage;
        draw();
        return;
      }
      var batch = more.slice(0, 4);
      var waiting = batch.slice();
      cancel = addons.catalogPages(batch, function (feed, error, entries) {
        waiting.splice(waiting.indexOf(feed), 1);
        if (error) state.errors++;
        var signature = entries.length ? JSON.stringify([entries.length, entries[0] && entries[0].id,
          entries[entries.length - 1] && entries[entries.length - 1].id]) : '';
        if (error || !entries.length || (feed.offset && signature === feed.signature)) { feed.done = true; return; }
        feed.signature = signature;
        feed.entries = entries.map(function (entry) {
          return feed.job.catalog.type === 'movie' ? addons.movieCard(entry, feed.job.addon) :
            addons.item(entry, feed.job.catalog.type, feed.job.addon);
        });
        feed.position = 0;
        feed.offset += entries.length;
        feed.done = !feed.remote;
        collect();
        if (state.items.length > state.page * size) draw(true);
      }, function (unfinished) {
        if (unfinished) {
          state.errors += unfinished;
          waiting.forEach(function (feed) { feed.done = true; });
        }
        load();
      });
    }
    if (state.exhausted || state.items.length >= (state.page + 1) * size + 1) draw();
    else load();
  }
  function home(route, restore) {
    var jobs = browseJobs('');
    var hasMovies = titleCatalogs('movie').jobs.length > 0;
    var hasSeries = titleCatalogs('series').jobs.length > 0;
    var showDemo = demo && !jobs.length && !hasMovies && !hasSeries;
    var stage = app.node('section', 'feature-stage');
    var image = app.node('img', 'stage-image');
    image.alt = '';
    image.hidden = true;
    image.setAttribute('referrerpolicy', 'no-referrer');
    image.onerror = function () { image.hidden = true; };
    image.onload = function () {
      image.hidden = image.naturalWidth < 640 || image.naturalWidth < image.naturalHeight * 1.2;
    };
    var copy = app.node('div', 'stage-copy');
    var title = app.node('h1', '', 'Your library');
    var description = app.node('p', '', 'Add a catalog to start browsing films and series.');
    var metadata = app.node('p', 'stage-meta');
    var selected;
    var lastArtwork;
    var fade = 0;
    var previewTimer;
    var cancelPreview;
    stage.appendChild(image);
    stage.appendChild(app.node('span', 'stage-scrim'));
    copy.appendChild(metadata);
    copy.appendChild(title);
    copy.appendChild(description);
    var primary = action(copy, showDemo ? 'View details' : 'Manage addons', function () {
      if (selected) details(selected);
      else if (jobs.length || hasMovies || hasSeries) discoverFromHome();
      else go({ page: 'addons' });
    }, showDemo ? 'featured' : 'manage-addons', 'primary');
    stage.appendChild(copy);
    view.appendChild(stage);
    function discoverFromHome() { go({ page: 'discover' }); }
    function artwork(url) {
      if (url === lastArtwork) return;
      lastArtwork = url;
      image.hidden = true;
      if (url) image.src = addons.artworkURL(url);
      else image.removeAttribute('src');
    }
    function preview(item) {
      if (selected === item) return;
      clearTimeout(previewTimer);
      if (cancelPreview) { cancelPreview(); cancelPreview = null; }
      selected = item;
      title.textContent = item.name;
      description.textContent = item.description || '';
      metadata.textContent = (item.type === 'series' ? 'Series' : 'Film') + (item.year ? ' · ' + item.year : '');
      primary.textContent = 'View details';
      stage.setAttribute('data-tone', item.tone || 0);
      fade = 1 - fade;
      stage.setAttribute('data-fade', String(fade));
      artwork(item.background);
      if (item.genres && item.addon) {
        previewTimer = setTimeout(function () {
          cancelPreview = addons.metadata(item, function (meta) {
            if (!meta || selected !== item) return;
            description.textContent = meta.description || '';
            artwork(meta.background);
          });
        }, 140);
      }
    }
    if (showDemo) {
      preview(app.library[0]);
      var local = app.node('section', 'home-shelf');
      shelf(local, app.library, 'Offline library', preview);
      view.appendChild(local);
    } else if (jobs.length || hasMovies || hasSeries) {
      primary.textContent = 'Discover';
      description.textContent = 'Explore titles from your installed addons.';
      var stopMovies;
      var stopSeries;
      if (hasMovies) {
        var films = app.node('section', 'home-shelf');
        films.appendChild(app.node('h2', '', 'Films'));
        view.appendChild(films);
        stopMovies = titleShelf(films, route, 'movie', preview, function (button, item) {
          if (!selected) preview(item);
          if (restore && document.activeElement === primary && route.focus === button.id) button.focus();
        });
      }
      if (hasSeries) {
        var seriesShelf = app.node('section', 'home-shelf');
        seriesShelf.appendChild(app.node('h2', '', 'Series'));
        view.appendChild(seriesShelf);
        stopSeries = titleShelf(seriesShelf, route, 'series', preview, function (button, item) {
          if (!selected) preview(item);
          if (restore && document.activeElement === primary && route.focus === button.id) button.focus();
        });
      }
      cancelRequest = function () {
        clearTimeout(previewTimer);
        if (cancelPreview) cancelPreview();
        if (stopMovies) stopMovies();
        if (stopSeries) stopSeries();
      };
    }
  }
  function search(route) {
    heading(view, 'Search');
    var jobs = addons.searchCatalogs();
    if (!demo && !jobs.length) {
      view.appendChild(app.node('p', '', 'Install an addon that offers catalog search.'));
      action(view, 'Manage addons', function () { go({ page: 'addons' }); }, 'manage-addons');
      return;
    }
    var input = app.node('input', 'line');
    input.id = 'query';
    input.type = 'search';
    input.placeholder = jobs.length ? 'Search installed addons' : 'Search the offline library';
    input.setAttribute('aria-label', input.placeholder);
    input.value = route.query || '';
    view.appendChild(input);
    action(view, 'Search titles', function () { start(true); }, 'search-titles');
    var status = app.node('p');
    status.setAttribute('role', 'status');
    view.appendChild(status);
    var row = app.node('div', 'title-grid');
    view.appendChild(row);
    var feedback = app.node('section');
    view.appendChild(feedback);
    var cancel;
    var delay;
    var state;

    function stop() {
      clearTimeout(delay);
      if (cancel) cancel();
      cancel = null;
    }
    cancelRequest = stop;
    function add(item) {
      if (!item) return;
      if (!rememberTitle(state.seen, item)) return;
      if (state.items.length >= 60) { state.limited = true; return; }
      row.appendChild(card(item, state.items.length));
      state.items.push(item);
    }
    function update() {
      var count = state.items.length;
      var label = count ? count + (count === 1 ? ' result' : ' results') : '';
      if (!state.done) label = label ? label + ' so far. Searching addons…' : 'Searching addons…';
      else if (!label) label = state.errors.length ? 'No results from available catalogs.' : 'No titles match your search.';
      status.textContent = label;
    }
    function showErrors() {
      feedback.textContent = '';
      if (state.limited) feedback.appendChild(app.node('p', 'meta', 'Showing up to 60 results. Refine your search for more specific matches.'));
      if (!state.errors.length) return;
      state.errors.forEach(function (message) {
        feedback.appendChild(app.node('p', 'meta', message));
      });
      if (state.done) action(feedback, 'Retry search', function () {
        document.getElementById('search-titles').focus();
        start(true);
      }, 'retry-search');
    }
    function start(force) {
      stop();
      route.query = input.value;
      var query = input.value.replace(/^\s+|\s+$/g, '');
      row.textContent = '';
      row.scrollLeft = 0;
      feedback.textContent = '';
      if (!query) {
        route.results = null;
        status.textContent = 'Enter a title to search.';
        return;
      }
      state = route.results;
      if (!force && state && state.query === query) {
        state.items.forEach(function (item, index) { row.appendChild(card(item, index)); });
        if (state.done) { update(); showErrors(); return; }
        state.errors = [];
      } else {
        state = route.results = { query: query, items: [], seen: {}, errors: [], done: !jobs.length };
        if (demo) app.library.forEach(function (item) {
          if (item.name.toLowerCase().indexOf(query.toLowerCase()) >= 0) add(item);
        });
      }
      update();
      if (state.done) return;
      cancel = addons.search(jobs, query, function (job, error, items) {
        if (error) {
          state.errors.push(job.addon.manifest.name + ' / ' + (job.catalog.name || job.catalog.id) + ': ' + error);
          showErrors();
        }
        items.forEach(function (item) { add(addons.item(item, job.catalog.type, job.addon)); });
        update();
      }, function (unfinished) {
        state.done = true;
        if (unfinished) state.errors.push('Search deadline reached before ' + unfinished + ' catalog requests finished.');
        update();
        showErrors();
      });
    }
    input.oninput = function () {
      stop();
      route.query = input.value;
      row.textContent = '';
      feedback.textContent = '';
      status.textContent = '';
      delay = setTimeout(function () { start(false); }, 350);
    };
    input.onkeydown = function (event) {
      if ((event.keyCode || event.which) === 13) start(true);
    };
    start(false);
  }
  function showDetails(item) {
    var panel = hero(item, view);
    function showAction(resolved, notes) {
      var videos = resolved.videos || [];
      if (videos.length) {
        if (resolved.type !== 'series' && videos.length === 1) {
          action(panel, 'Choose source', function () {
            go({ page: 'sources', item: resolved, video: videos[0] });
          }, 'choose', 'primary');
          return;
        }
        action(panel, resolved.type === 'series' ? 'Browse episodes' : 'Browse videos', function () {
          go({ page: 'episodes', item: resolved });
        }, 'choose', 'primary');
      } else if (resolved.type === 'series') {
        panel.appendChild(app.node('p', '', 'Episode listings aren’t available for this title from your installed addons.'));
        var id = resolved.defaultVideoId;
        if (id && addons.streamProviders(resolved.type, id).length) {
          action(panel, 'Check default video sources', function () {
            go({ page: 'sources', item: resolved, video: { id: id, name: resolved.name } });
          }, 'choose', 'primary');
        }
        action(panel, 'Reload episodes', function () { render(); }, 'retry-episodes');
        action(panel, 'Add a metadata addon', function () {
          go({ page: 'addons', returnToEpisodes: true });
        }, 'episode-addons');
        if (notes && notes.length) notes.forEach(function (note) {
          panel.appendChild(app.node('p', 'meta', note));
        });
        else panel.appendChild(app.node('p', 'meta', 'No installed metadata addon matched this series ID.'));
      } else action(panel, 'Choose source', function () {
        go({ page: 'sources', item: resolved, video: resolved });
      }, 'choose', 'primary');
    }
    if (!item.addon) { showAction(item); return; }
    var status = app.node('p', '', item.type === 'series' ? 'Looking up episodes…' : 'Loading details…');
    status.setAttribute('role', 'status');
    panel.appendChild(status);
    cancelRequest = addons.metadata(item, function (full, notes) {
      var refocus = document.activeElement.id === 'back';
      var resolved = full || item;
      if (full) {
        resolved.description = full.description || item.description;
        resolved.year = full.year || item.year;
        resolved.poster = full.poster || item.poster;
        resolved.background = full.background || item.background;
        resolved.defaultVideoId = full.defaultVideoId || item.defaultVideoId;
        if (!full.videos || !full.videos.length) resolved.videos = item.videos;
      }
      view.removeChild(panel);
      panel = hero(resolved, view);
      view.insertBefore(panel, view.firstChild);
      showAction(resolved, notes);
      if (refocus) {
        var target = panel.querySelector('button');
        if (target) target.focus();
      }
    }, function (provider) {
      status.textContent = 'Retrying episode lookup with ' + provider + '…';
    });
  }
  function episodes(route) {
    var item = route.item;
    heading(view, item.name, item.type === 'series' ? 'Episodes' : 'Videos');
    var videos = item.videos || [];
    var groups = [];
    var bySeason = {};
    videos.forEach(function (video, index) {
      var season = typeof video.season === 'number' ? video.season : null;
      var key = String(season);
      if (!bySeason[key]) {
        bySeason[key] = { season: season, entries: [] };
        groups.push(bySeason[key]);
      }
      bySeason[key].entries.push({ video: video, index: index });
    });
    groups.sort(function (a, b) {
      return (a.season === null ? Infinity : a.season) - (b.season === null ? Infinity : b.season);
    });
    if (!groups.length) return;
    var selected = route.season || 0;
    var group = groups[selected];
    if (groups.length > 1) {
      var seasons = app.node('div', 'season-picker');
      seasons.setAttribute('role', 'group');
      seasons.setAttribute('aria-label', 'Seasons');
      groups.forEach(function (entry, index) {
        var button = action(seasons, seasonName(entry.season), function () {
          if (index === selected) return;
          route.season = index;
          route.episodePage = 0;
          render();
          document.getElementById('season-' + index).focus();
        }, 'season-' + index, 'season-choice');
        button.setAttribute('aria-pressed', String(selected === index));
      });
      view.appendChild(seasons);
    }
    function seasonName(season) {
      return season === 0 ? 'Specials' : season === null ? 'Other videos' : 'Season ' + season;
    }
    var section = app.node('section', 'episode-group');
    if (groups.length === 1 && group.season !== null) section.appendChild(app.node('h2', '', seasonName(group.season)));
    var count = 24;
    var page = route.episodePage || 0;
    group.entries.slice(page * count, (page + 1) * count).forEach(function (entry) {
      var video = entry.video;
      var label = typeof video.episode === 'number' ? video.episode + ' · ' + video.name : video.name;
      var button = action(section, label, function () {
        go({ page: 'sources', item: item, video: video });
      }, 'episode-' + entry.index, 'episode-card');
      if (video.overview) button.appendChild(app.node('span', 'episode-overview', video.overview));
    });
    if (page > 0) action(section, 'Previous episodes', function () {
      route.episodePage = page - 1;
      render();
    }, 'episodes-prev');
    if ((page + 1) * count < group.entries.length) action(section, 'More episodes', function () {
      route.episodePage = page + 1;
      render();
    }, 'episodes-next');
    view.appendChild(section);
  }
  function sources(route) {
    var video = route.video;
    var mediaKey = 'resume.' + route.item.type + '.' + route.item.id + '.' + video.id;
    var position = app.store.get(mediaKey, 0);
    var layout = app.node('div', 'source-layout');
    var context = app.node('div', 'source-context');
    if (route.item.poster) {
      var cover = app.node('img', 'source-cover');
      cover.alt = '';
      cover.setAttribute('referrerpolicy', 'no-referrer');
      cover.onerror = function () { cover.hidden = true; };
      cover.src = addons.artworkURL(route.item.poster);
      context.appendChild(cover);
    }
    context.appendChild(app.node('p', 'source-kicker', 'Sources'));
    heading(context, route.item.name, video.name !== route.item.name ? video.name : '');
    layout.appendChild(context);
    view.appendChild(layout);
    function watch(source, start) {
      go({ page: 'player', source: source, key: mediaKey, position: start, playbackResult: function (failed) {
        var failures = route.failedSources || (route.failedSources = {});
        failures['$' + source.url] = failed;
      } });
    }
    if (route.item.addon) {
      var alias = route.item.type === 'movie' && route.item.id === video.id ? route.item.imdbId : null;
      var providers = addons.streamProviders(route.item.type, video.id, alias);
      var status = app.node('p');
      status.setAttribute('role', 'status');
      context.appendChild(status);
      if (!providers.length && !video.embedded) {
        status.textContent = 'No installed addon offers streams for this title.';
        action(context, 'Manage addons', function () { go({ page: 'addons' }); }, 'manage-addons');
        return;
      }
      var results = app.node('section', 'source-results');
      results.setAttribute('aria-label', 'Playback options');
      var feedback = app.node('section', 'source-feedback');
      var outcomes = app.node('div', 'source-outcomes');
      var refresh = action(feedback, 'Refresh sources', function () { render(); }, 'refresh-sources', 'quiet');
      refresh.disabled = true;
      feedback.appendChild(outcomes);
      layout.appendChild(results);
      context.appendChild(feedback);
      var ranked = [];
      var playable = 0;
      var blocked = [];
      var inspect;
      var answered = 0;
      var failed = 0;
      var unsupported = 0;
      var torrents = 0;
      var restoreFocus = route.focus;
      var preferred = app.store.get('resolution', 1080);
      var seen = {};
      function update(done) {
        if (done) {
          if (playable) status.textContent = playable + (playable === 1 ? ' direct video source available.' : ' direct video sources available.');
          else if (failed && !answered) status.textContent = 'Couldn’t load sources from the matching addons.';
          else if (torrents && torrents === unsupported) status.textContent =
            'Only torrent sources were returned. ' + torrents + ' require an external streaming engine.';
          else if (unsupported) status.textContent = 'Addons returned sources this player cannot open.';
          else if (failed) status.textContent = 'The addons that responded returned no sources for this title.';
          else status.textContent = 'The addons returned no sources for this title.';
          refresh.disabled = false;
        } else {
          status.textContent = playable ? 'Choose a source to play. Still checking addons…' : 'Looking for sources…';
        }
      }
      function list(stream) {
        var urlKey = '$' + stream.url;
        if (seen[urlKey]) return;
        seen[urlKey] = true;
        var group = app.node('div', 'source-entry');
        var index = ranked.length;
        var rank = addons.sourceRank(stream, preferred);
        playable++;
        function begin(start) {
          if (!start) app.store.set(mediaKey, 0);
          watch(stream, start);
        }
        var title = stream.label.slice(stream.provider.length + 3).replace(/^🌐\s*/, '').replace(/\s*-\s*MPV Player\s*$/i, '');
        var option = action(group, '', function () { begin(0); }, 'source-' + index, 'line source-option');
        option.appendChild(app.node('span', 'source-index', String(index + 1)));
        option.appendChild(app.node('span', 'source-title', title.trim() || 'Video'));
        var failedBefore = route.failedSources && route.failedSources[urlKey];
        var capability = failedBefore ? 'Playback failed on the last attempt' : stream.caution || stream.risk ? 'Compatibility unknown' :
          stream.kind === 'hls' ? 'Native HLS candidate' : 'Direct link';
        option.appendChild(app.node('span', 'source-byline', stream.provider + ' · ' + capability));
        option.setAttribute('aria-label', 'Play source ' + (index + 1) + ', ' + (title.trim() || 'Video') + ', ' + stream.provider + ', ' + capability);
        if (typeof position === 'number' && isFinite(position) && position > 0) {
          action(group, 'Resume at ' + Math.floor(position) + ' s', function () {
            begin(position);
          }, 'resume-source-' + index, 'quiet source-resume');
        }
        var slot = 0;
        while (slot < ranked.length && ranked[slot].rank <= rank) slot++;
        results.insertBefore(group, slot < ranked.length ? ranked[slot].node : null);
        ranked.splice(slot, 0, { rank: rank, node: group });
      }
      function showBlocked() {
        inspect.hidden = !inspect.hidden;
        inspect.previousSibling.setAttribute('aria-expanded', String(!inspect.hidden));
        if (!inspect.hidden) {
          inspect.textContent = '';
          blocked.forEach(function (source) {
            inspect.appendChild(app.node('p', 'meta', source.label + ' · ' + source.reason));
          });
        }
      }
      function addBlocked(source) {
        blocked.push(source);
        if (!inspect) {
          var button = action(feedback, 'Inspect unsupported sources', showBlocked, 'inspect-sources', 'quiet');
          button.setAttribute('aria-expanded', 'false');
          inspect = app.node('section', 'source-outcomes');
          inspect.hidden = true;
          feedback.appendChild(inspect);
        } else if (!inspect.hidden) {
          inspect.appendChild(app.node('p', 'meta', source.label + ' · ' + source.reason));
        }
      }
      function report(name, error, streams, total) {
        if (error) {
          failed++;
          outcomes.appendChild(app.node('p', 'meta', name + ': ' + error));
          return;
        }
        answered++;
        var reasons = {};
        var summary = [];
        var direct = 0;
        streams.forEach(function (stream) {
          if (stream.url) { direct++; list(stream); return; }
          unsupported++;
          if (stream.kind === 'torrent' || stream.kind === 'magnet') torrents++;
          addBlocked(stream);
          reasons[stream.reason] = (reasons[stream.reason] || 0) + 1;
        });
        if (direct) summary.push(direct + (direct === 1 ? ' direct link' : ' direct links'));
        Object.keys(reasons).forEach(function (reason) {
          var count = reasons[reason];
          summary.push(count + ' × ' + reason);
        });
        if (total > 200) summary.push('Showing up to 200 of ' + total + ' entries');
        outcomes.appendChild(app.node('p', 'meta', name + ': ' + (summary.join(' · ') || 'No sources returned')));
      }
      function focusResults(done) {
        if (document.activeElement.id !== 'back') return;
        var target = restoreFocus && document.getElementById(restoreFocus);
        if (!target && (!restoreFocus || done)) target = results.querySelector('button');
        if (target) target.focus();
      }
      if (video.embedded) {
        report(route.item.addon.manifest.name, null, video.embedded);
        update(true);
        return;
      }
      update(false);
      cancelRequest = addons.streams(providers, route.item.type, video.id, function (addon, error, streams, total) {
        report(addon.manifest.name, error, streams, total);
        update(false);
        focusResults(false);
      }, function (unfinished) {
        failed += unfinished;
        if (unfinished) outcomes.appendChild(app.node('p', 'meta', unfinished + ' addon requests did not finish.'));
        update(true);
        focusResults(true);
      }, alias);
      return;
    }
    var source = { url: 'media/' + video.file };
    var label = 'Local fixture · H.264 / AAC · ' + (video.quality || (video.file === 'wide.mp4' ? '1280 × 544' : '1080p'));
    view.appendChild(app.node('p', 'meta', label));
    if (typeof position === 'number' && isFinite(position) && position > 0) {
      action(view, 'Resume at ' + Math.floor(position) + ' s', function () { watch(source, position); }, 'resume');
    }
    action(view, position > 0 ? 'Start over' : 'Play', function () {
      app.store.set(mediaKey, 0);
      watch(source, 0);
    }, 'play');
  }
  function addonSettings(route) {
    heading(view, 'Addons');
    if (route.returnToEpisodes) {
      view.appendChild(app.node('p', '', 'Add a metadata addon from a different host, then return to the episode lookup.'));
    }
    var input = app.node('input', 'line');
    input.type = 'password';
    input.placeholder = 'Addon manifest URL';
    input.setAttribute('aria-label', input.placeholder);
    input.setAttribute('autocomplete', 'off');
    view.appendChild(input);
    var status = app.node('p');
    status.setAttribute('role', 'status');
    var install = action(view, 'Add manifest', function () {
      var value = input.value;
      if (!value) { input.focus(); return; }
      input.value = '';
      install.disabled = true;
      status.textContent = 'Checking manifest…';
      cancelRequest = addons.install(value, function (error) {
        install.disabled = false;
        if (error) {
          status.textContent = error;
          install.focus();
          return;
        }
        var installed = addons.list();
        var index = installed.length - 1;
        var addon = installed[index];
        section(addon, index);
        if (create) create.disabled = false;
        status.textContent = 'Installed ' + addon.manifest.name + '. ' + (addon.manifest.catalogs.length ?
          'Open one of its catalogs below.' :
          'It has no catalog of its own. Open a title from another catalog to use its supported resources.');
        if (route.returnToEpisodes) document.getElementById('retry-with-addon').focus();
        else input.focus();
      });
    }, 'add-manifest');
    view.appendChild(status);
    var transfer = app.addonTransfer;
    var pairing = app.node('section', 'field');
    pairing.appendChild(app.node('h2', '', 'Transfer addons'));
    view.appendChild(pairing);
    if (transfer.available()) {
      var pairingStatus = app.node('p', 'meta', route.transferNotice || '');
      route.transferNotice = '';
      pairingStatus.setAttribute('role', 'status');
      var codeInput = app.node('input', 'line');
      codeInput.type = 'text';
      codeInput.placeholder = 'Transfer code';
      codeInput.setAttribute('aria-label', 'Transfer code');
      codeInput.setAttribute('autocomplete', 'off');
      codeInput.setAttribute('spellcheck', 'false');
      var create = action(pairing, 'Generate code', function () {
        create.disabled = true;
        pairingStatus.textContent = 'Generating code…';
        transfer.create(addons.list(), function (error, code) {
          create.disabled = false;
          pairingStatus.textContent = error || ('Enter ' + code + ' on the receiving device within 5 minutes.');
        });
      }, 'addon-transfer-create');
      create.disabled = !addons.list().length;
      pairing.appendChild(codeInput);
      var receive = action(pairing, 'Import by code', function () {
        receive.disabled = true;
        pairingStatus.textContent = 'Importing addons…';
        transfer.consume(codeInput.value, function (error, records) {
          receive.disabled = false;
          if (!view.contains(pairing)) return;
          if (error) { pairingStatus.textContent = error; return; }
          var added = addons.importRecords(records);
          if (added === null) { pairingStatus.textContent = 'Invalid addon list.'; return; }
          route.transferNotice = added ? ('Imported ' + added + ' addon(s).') : 'These addons are already installed.';
          render();
          document.getElementById('addon-transfer-import').focus();
        });
      }, 'addon-transfer-import');
      codeInput.onkeydown = function (event) {
        if ((event.keyCode || event.which) === 13 && !receive.disabled) receive.click();
      };
      pairing.appendChild(pairingStatus);
    } else {
      pairing.appendChild(app.node('p', 'meta', 'Addon transfer requires HTTPS and browser encryption support.'));
    }
    if (route.returnToEpisodes) action(view, 'Retry episode lookup', app.back, 'retry-with-addon');
    input.onkeydown = function (event) {
      if ((event.keyCode || event.which) === 13 && !install.disabled) install.click();
    };
    function section(addon, index) {
      var panel = app.node('section');
      appendCatalogs(panel, addon, index);
      action(panel, 'Remove ' + addon.manifest.name, function () {
        addons.remove(addon);
        render();
      }, 'remove-addon-' + index);
      view.insertBefore(panel, document.getElementById('back'));
    }
    addons.list().forEach(section);
  }
  function appendCatalogs(parent, addon, index) {
    if (!addon.manifest.catalogs.length && (parent === view || parent.className === 'home-directory')) return;
    var group = app.node('section', 'catalog-group');
    group.appendChild(app.node('h2', '', addon.manifest.name));
    var row = app.node('div', 'catalog-row');
    addon.manifest.catalogs.forEach(function (catalog, number) {
      var card = action(row, catalog.name || catalog.id, function () {
        openCatalog(addon, catalog);
      }, 'catalog-' + index + '-' + number, 'catalog-card');
      card.appendChild(app.node('span', 'catalog-type', catalog.type === 'series' ? 'Series' :
        catalog.type === 'movie' ? 'Films' : catalog.type));
    });
    if (addon.manifest.catalogs.length) group.appendChild(row);
    else group.appendChild(app.node('p', 'meta', 'Provides sources or metadata for titles from other addons.'));
    parent.appendChild(group);
  }
  function catalogView(route) {
    var catalog = route.catalog;
    heading(view, catalog.name || catalog.id, route.addon.manifest.name);
    function supports(name) { return addons.catalogExtra(catalog, name); }
    function required(name) { return addons.catalogExtra(catalog, name, true); }
    var searchBox;
    var query = route.query;
    if (supports('search')) {
      searchBox = app.node('input', 'line');
      searchBox.type = 'search';
      searchBox.placeholder = 'Search this catalog';
      searchBox.setAttribute('aria-label', searchBox.placeholder);
      searchBox.value = query;
      view.appendChild(searchBox);
      action(view, 'Search catalog', function () {
        route.query = searchBox.value;
        route.offset = 0;
        render();
      }, 'search-catalog');
      searchBox.onkeydown = function (event) {
        if ((event.keyCode || event.which) === 13) document.getElementById('search-catalog').click();
      };
    }
    var results = app.node('section');
    view.appendChild(results);
    var pending = app.node('p', '', 'Loading catalog…');
    results.appendChild(pending);
    if (addons.catalogNeedsFilter(catalog)) {
      pending.textContent = 'This catalog requires a filter unavailable in this build.';
      return;
    }
    if (!query && required('search')) { pending.textContent = 'Enter a search term.'; return; }
    var extras = {};
    if (query) extras.search = query;
    var remote = supports('skip');
    if (remote && (route.offset || required('skip'))) extras.skip = route.offset;
    var request = addons.addonRequest(route.addon, 'catalog', catalog.type, catalog.id, extras);
    cancelRequest = addons.request(request.url,
      function (error, data) {
        if (error || !data || !Array.isArray(data.metas)) {
          pending.textContent = error || 'Invalid catalog response';
          action(results, 'Retry', function () { render(); }, 'retry-catalog');
          return;
        }
        var count = 12;
        var start = remote ? 0 : route.offset;
        var page = data.metas.slice(start, start + count).map(function (item) {
          return addons.item(item, catalog.type, route.addon);
        }).filter(function (item) { return !!item; });
        results.textContent = '';
        if (page.length) shelf(results, page);
        else results.appendChild(app.node('p', '', 'No titles on this page.'));
        if (route.offset > 0) action(results, 'Previous page', function () {
          route.offset = Math.max(0, route.offset - count);
          render();
        }, 'prev-catalog');
        if ((remote && page.length === count) || data.metas.length > start + count) {
          action(results, 'Next page', function () {
            route.offset += count;
            render();
          }, 'next-catalog');
        }
        var focus = route.focus && document.getElementById(route.focus);
        if (focus || document.activeElement.id === 'back') {
          var target = focus || results.querySelector('button');
          if (target) target.focus();
        }
      }, request);
  }
  function settings() {
    heading(view, 'Settings');
    var field = app.node('label', 'field', 'Graphics');
    var select = app.node('select');
    select.id = 'graphics';
    var modes = ['performance', 'balanced', 'enhanced'];
    for (var i = 0; i < modes.length; i++) {
      var mode = modes[i];
      var option = app.node('option', '', mode.charAt(0).toUpperCase() + mode.slice(1));
      option.value = mode;
      select.appendChild(option);
    }
    select.value = document.body.className;
    select.onchange = function () {
      document.body.className = select.value;
      app.store.set('graphics', select.value);
    };
    field.appendChild(document.createElement('br'));
    field.appendChild(select);
    view.appendChild(field);
    var quality = app.node('label', 'field', 'Preferred source resolution');
    var resolution = app.node('select');
    [720, 1080, 2160].forEach(function (value) {
      var option = app.node('option', '', value === 2160 ? '4K' : value + 'p');
      option.value = value;
      resolution.appendChild(option);
    });
    resolution.value = app.store.get('resolution', 1080);
    resolution.onchange = function () { app.store.set('resolution', Number(resolution.value)); };
    quality.appendChild(document.createElement('br'));
    quality.appendChild(resolution);
    view.appendChild(quality);
    if (app.dev) view.appendChild(app.node('p', 'meta', 'Development build ' + (app.dev.build || 'loading')));
  }
  function render(restore) {
    if (cancelRequest) { cancelRequest(); cancelRequest = null; }
    if (stopPlayer) { stopPlayer(); stopPlayer = null; }
    var route = stack[stack.length - 1];
    var playing = route.page === 'player';
    var buttons = nav.getElementsByTagName('button');
    nav.parentNode.hidden = playing;
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-current', String(buttons[i].getAttribute('data-route') === route.page));
    }
    view.className = playing ? 'watch' : 'page-' + route.page;
    view.textContent = '';
    if (app.dev) app.dev.route(route.page);
    if (playing) {
      stopPlayer = app.player(view, route.source, route.key, route.position, route.playbackResult);
      return;
    }
    if (route.page === 'home') home(route, restore);
    if (route.page === 'discover') discover(route);
    if (route.page === 'search') search(route);
    if (route.page === 'details') showDetails(route.item);
    if (route.page === 'episodes') episodes(route);
    if (route.page === 'sources') sources(route);
    if (route.page === 'settings') settings();
    if (route.page === 'addons') addonSettings(route);
    if (route.page === 'catalog') catalogView(route);
    if (stack.length > 1) {
      var pageControls = route.page === 'discover' && view.querySelector('.discover-pages');
      action(pageControls || view, 'Back', app.back, 'back', pageControls ? 'quiet' : 'line');
    }
    var focus = restore && route.focus && document.getElementById(route.focus);
    if (!focus && restore && route.page === 'sources') focus = document.getElementById('resume');
    if (!focus && route.page === 'sources') focus = view.querySelector('.source-results button');
    focus = focus || view.querySelector('input,select,button:not([disabled])');
    window.scrollTo(0, restore ? route.scroll || 0 : 0);
    if (focus) focus.focus();
  }
  nav.onclick = function (event) {
    var page = event.target.getAttribute('data-route');
    if (!page) return;
    if (page === 'home') { stack.length = 1; render(); }
    else if (stack[stack.length - 1].page !== page) go({ page: page });
  };
  var navButtons = nav.getElementsByTagName('button');
  for (var i = 0; i < navButtons.length; i++) navButtons[i].id = 'nav-' + navButtons[i].getAttribute('data-route');
  var mode = app.store.get('graphics', 'balanced');
  if (/^(performance|balanced|enhanced)$/.test(mode)) document.body.className = mode;
  render();
}(window.noldStream));
