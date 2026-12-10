(function (app) {
  'use strict';
  var api = app.addons = {};
  var manifests = app.store.get('addons', []);
  if (!Array.isArray(manifests)) manifests = [];
  function string(value) { return typeof value === 'string' && value.length > 0; }
  function strings(value) { return Array.isArray(value) && value.every(string); }
  function webURL(value) {
    return string(value) && value.length <= 8192 &&
      /^https?:\/\/[^\s\\/@?#]+(?:[/?#]|$)/i.test(value) && !/[\u0000-\u0020\\]/.test(value) &&
      !(location.protocol === 'https:' && /^http:/i.test(value));
  }
  function manifestURL(value) {
    var url = value.replace(/^\s+|\s+$/g, '').replace(/^stremio:\/\//i, 'https://');
    return webURL(url) && /^[^?#]*\/manifest\.json(?:\?[^#]*)?$/.test(url) ? url : null;
  }
  function part(value) {
    return encodeURIComponent(value).replace(/[!'()*]/g, function (character) {
      return '%' + character.charCodeAt(0).toString(16).toUpperCase();
    });
  }
  api.endpoint = function (manifest, resource, type, id, extras) {
    var parsed = manifest.match(/^([^?]*\/)manifest\.json(\?[^#]*)?$/);
    var args = [];
    for (var key in extras || {}) {
      if (Object.prototype.hasOwnProperty.call(extras, key)) args.push(part(key) + '=' + part(extras[key]));
    }
    return parsed[1] + resource + '/' + part(type) + '/' + part(id) +
      (args.length ? '/' + args.join('&') : '') + '.json' + (parsed[2] || '');
  };
  api.supports = function (manifest, name, type, id) {
    return manifest.resources.some(function (resource) {
      if ((typeof resource === 'string' ? resource : resource.name) !== name) return false;
      var filter = typeof resource === 'string' ? manifest : resource;
      return filter.types.indexOf(type) !== -1 && (!filter.idPrefixes || filter.idPrefixes.some(function (prefix) {
        return id.indexOf(prefix) === 0;
      }));
    });
  };
  function hostedRelay(kind, url) {
    if (location.hostname !== 'noldstream.netlify.app' || !url) return url;
    var origin = kind === 'artwork' ? 'https://images.metahub.space' : 'https://addon.notorrent2.workers.dev';
    if (url.indexOf(origin + '/') !== 0 || /[?#]/.test(url)) return url;
    var path = url.slice(origin.length);
    if (kind === 'addon') {
      return '/.netlify/functions/provider-relay?kind=addon&path=' + encodeURIComponent(path);
    }
    if (kind === 'artwork' && !/^\/(poster|background|logo)\/(small|medium|large|original)\/tt[0-9]+\/img$/.test(path)) return url;
    return '/.netlify/functions/provider-relay?kind=' + kind + '&path=' + encodeURIComponent(path);
  }
  api.artworkURL = function (url) { return hostedRelay('artwork', url); };
  api.request = function (url, callback, context) {
    var xhr;
    var requestURL = hostedRelay('addon', url);
    var timer;
    var started = new Date().getTime();
    function finish(error, data) {
      if (!callback) return;
      var done = callback;
      callback = null;
      clearTimeout(timer);
      if (app.dev && app.dev.addon) {
        var status = 0;
        var redirected = null;
        try {
          status = xhr.status || 0;
          if (xhr.responseURL) redirected = xhr.responseURL !== url;
        } catch (ignored) { /* Legacy browsers can hide response metadata. */ }
        app.dev.addon(context, error, data, status, new Date().getTime() - started, redirected);
      }
      done(error, data);
    }
    function cancel() {
      callback = null;
      clearTimeout(timer);
      try { xhr.abort(); } catch (error) { /* Already closed. */ }
    }
    function start(target) {
      xhr = new XMLHttpRequest();
      xhr.open('GET', target, true);
      xhr.onreadystatechange = function () {
        if (!callback || xhr.readyState !== 4) return;
        if (xhr.status !== 200) {
          finish(xhr.status ? 'HTTP ' + xhr.status : 'Network or CORS failure');
          return;
        }
        var result;
        try {
          if (xhr.responseText.length > 2000000) throw Error();
          result = JSON.parse(xhr.responseText);
        } catch (error) { finish('Invalid or oversized JSON response'); return; }
        finish(null, result);
      };
      xhr.onerror = function () {
        if (this === xhr) finish('No HTTP status visible (TLS, network or CORS).');
      };
      xhr.send(null);
    }
    timer = setTimeout(function () {
      finish('Request timed out');
      cancel();
    }, 10000);
    try { start(requestURL); } catch (error) {
      setTimeout(function () { finish('Request could not be sent'); }, 0);
    }
    return cancel;
  };
  api.validate = function (value) {
    return value && string(value.id) && string(value.name) && string(value.version) &&
      strings(value.types) && value.types.length > 0 && (!value.idPrefixes || strings(value.idPrefixes)) &&
      Array.isArray(value.resources) && value.resources.length > 0 && value.resources.every(function (resource) {
        return string(resource) || (resource && string(resource.name) && strings(resource.types) &&
          (!resource.idPrefixes || strings(resource.idPrefixes)));
      }) && Array.isArray(value.catalogs) && value.catalogs.every(function (catalog) {
        return catalog && string(catalog.type) && string(catalog.id);
      });
  };
  api.list = function () { return manifests.slice(); };
  api.catalogExtra = function (catalog, name, required) {
    var extra = Array.isArray(catalog.extra) ? catalog.extra : [];
    return extra.some(function (entry) {
      return entry && entry.name === name && (!required || entry.isRequired);
    }) || (Array.isArray(catalog.extraRequired) && catalog.extraRequired.indexOf(name) >= 0) ||
      (!required && Array.isArray(catalog.extraSupported) && catalog.extraSupported.indexOf(name) >= 0);
  };
  api.genres = function (values) {
    return Array.isArray(values) ? values.filter(function (value) {
      return string(value) && value.trim();
    }).slice(0, 40).map(function (value) { return value.trim().slice(0, 60); }) : [];
  };
  api.catalogGenres = function (catalog) {
    if (!Array.isArray(catalog.extra)) return [];
    for (var i = 0; i < catalog.extra.length; i++) {
      var extra = catalog.extra[i];
      if (extra && extra.name === 'genre') return api.genres(extra.options);
    }
    return [];
  };
  api.catalogNeedsFilter = function (catalog, supplied) {
    var extras = Array.isArray(catalog.extra) ? catalog.extra : [];
    var required = Array.isArray(catalog.extraRequired) ? catalog.extraRequired.slice() : [];
    extras.forEach(function (entry) {
      if (entry && entry.isRequired) required.push(entry.name);
    });
    return required.some(function (name) { return name !== 'search' && name !== 'skip' && name !== supplied; });
  };
  api.searchCatalogs = function () {
    var jobs = [];
    manifests.forEach(function (addon) {
      addon.manifest.catalogs.forEach(function (catalog) {
        if (api.catalogExtra(catalog, 'search') && !api.catalogNeedsFilter(catalog)) {
          jobs.push({ addon: addon, catalog: catalog });
        }
      });
    });
    return jobs;
  };
  function requestBatch(jobs, requestFor, onResult, onDone, deadlineMs) {
    var active = [], cursor = 0, stopped = false;
    function cancel() {
      stopped = true;
      clearTimeout(kickoff);
      clearTimeout(deadline);
      active.forEach(function (task) { task.cancel(); });
      active = [];
    }
    function start(job) {
      var task = { job: job };
      var request;
      try { request = requestFor(job); }
      catch (error) {
        onResult(job, 'Invalid addon request URL');
        return;
      }
      active.push(task);
      task.cancel = api.request(request.url,
        function (error, data) {
          if (stopped) return;
          active.splice(active.indexOf(task), 1);
          onResult(job, error, data);
          pump();
        }, request);
    }
    function pump() {
      if (stopped) return;
      while (active.length < 4 && cursor < jobs.length) start(jobs[cursor++]);
      if (!stopped && !active.length) {
        cancel();
        onDone(0);
      }
    }
    var kickoff = setTimeout(pump, 0);
    var deadline = setTimeout(function () {
      var unfinished = active.length + jobs.length - cursor;
      cancel();
      onDone(unfinished);
    }, deadlineMs || 15000);
    return cancel;
  }
  api.addonRequest = function (addon, resource, type, id, extras, manifestURL) {
    return { url: api.endpoint(manifestURL || addon.url, resource, type, id, extras),
      addon: addon.manifest.name, resource: resource, type: type, id: id };
  };
  api.search = function (jobs, query, onResult, onDone) {
    return requestBatch(jobs, function (job) {
      var catalog = job.catalog;
      var extras = { search: query };
      if (api.catalogExtra(catalog, 'skip', true)) extras.skip = 0;
      return api.addonRequest(job.addon, 'catalog', catalog.type, catalog.id, extras);
    }, function (job, error, data) {
      if (!error && (!data || !Array.isArray(data.metas))) error = 'Invalid catalog response';
      onResult(job, error, error ? [] : data.metas.slice(0, 60));
    }, onDone);
  };
  api.catalogPreviews = function (jobs, result, done) {
    return requestBatch(jobs, function (job) {
      var catalog = job.catalog;
      var extras = api.catalogExtra(catalog, 'skip', true) ? { skip: 0 } : {};
      return api.addonRequest(job.addon, 'catalog', catalog.type, catalog.id, extras);
    }, function (job, error, data) {
      result(job, !error && data && Array.isArray(data.metas) ? data.metas.slice(0, 8) : []);
    }, done);
  };
  api.catalogPages = function (feeds, result, done) {
    return requestBatch(feeds, function (feed) {
      var job = feed.job;
      var catalog = job.catalog;
      var extras = feed.genre ? { genre: feed.genre } : {};
      if (feed.remote && (feed.offset || api.catalogExtra(catalog, 'skip', true))) extras.skip = feed.offset;
      return api.addonRequest(job.addon, 'catalog', catalog.type, catalog.id, extras);
    }, function (feed, error, data) {
      if (!error && (!data || !Array.isArray(data.metas))) error = 'Invalid catalog response';
      result(feed, error, error ? [] : data.metas);
    }, done);
  };
  api.movieCard = function (value, addon, type) {
    if (!value || !string(value.id)) return null;
    return { id: value.id, type: type || 'movie', name: string(value.name) ? value.name.slice(0, 180) : value.id,
      imdbId: typeof value.imdb_id === 'string' && /^tt[0-9]+$/.test(value.imdb_id) ? value.imdb_id : null,
      year: string(value.releaseInfo) ? value.releaseInfo.slice(0, 30) : '',
      poster: webURL(value.poster) ? value.poster : null, addon: addon, genres: api.genres(value.genres) };
  };
  api.importRecords = function (records) {
    if (!Array.isArray(records) || !records.length || records.length > 100) return null;
    var entries = [];
    for (var i = 0; i < records.length; i++) {
      var record = records[i];
      if (!record || typeof record.url !== 'string' || !manifestURL(record.url) ||
          !api.validate(record.manifest)) return null;
      entries.push({ url: manifestURL(record.url), manifest: record.manifest });
    }
    var added = 0;
    entries.forEach(function (entry) {
      if (manifests.some(function (addon) {
        return addon.url === entry.url || addon.manifest.id === entry.manifest.id;
      })) return;
      manifests.push(entry);
      added++;
    });
    if (added) app.store.set('addons', manifests);
    return added;
  };
  api.remove = function (record) {
    manifests.splice(manifests.indexOf(record), 1);
    app.store.set('addons', manifests);
  };
  api.install = function (value, callback) {
    var url = manifestURL(value);
    if (!url) {
      var timer = setTimeout(function () { callback('Enter a valid HTTP(S) manifest URL ending in /manifest.json'); }, 0);
      return function () { clearTimeout(timer); };
    }
    return api.request(url, function (error, manifest) {
      if (error) { callback(error); return; }
      if (manifest && manifest.behaviorHints && manifest.behaviorHints.configurationRequired === true) {
        callback('This addon requires setup. Open its Configure page and paste the manifest URL from Save & Install.');
        return;
      }
      if (!api.validate(manifest)) { callback('Invalid addon manifest'); return; }
      if (manifests.some(function (addon) { return addon.url === url || addon.manifest.id === manifest.id; })) {
        callback('This addon is already installed');
        return;
      }
      manifests.push({ url: url, manifest: manifest });
      app.store.set('addons', manifests);
      callback(null);
    }, { resource: 'manifest' });
  };
  function number(value) {
    return typeof value === 'number' && isFinite(value) && value >= 0 ? value : null;
  }
  api.metadata = function (item, onDone, onRetry) {
    var jobs = [];
    manifests.forEach(function (addon) {
      var id = item.id;
      if (!api.supports(addon.manifest, 'meta', item.type, id)) {
        if (item.imdbId && api.supports(addon.manifest, 'meta', item.type, item.imdbId)) id = item.imdbId;
        // TMDB's documented IMDb lookup works even when its manifest lists only the tmdb prefix.
        else if (!(addon.manifest.id === 'tmdb-addon' && /^tt[0-9]+$/.test(id) &&
          api.supports(addon.manifest, 'meta', item.type, 'tmdb:'))) return;
      }
      var job = { addon: addon, id: id, manifestURL: addon.url, retry: false };
      if (addon === item.addon) jobs.unshift(job);
      else jobs.push(job);
    });
    var overview;
    var notes = [];
    var finished = false;
    function finish(meta) {
      finished = true;
      cancel();
      onDone(meta || overview, notes);
    }
    function retry(job, error) {
      if (job.retry || item.type !== 'series' || job.addon.manifest.id !== 'tmdb-addon') return;
      var origin = /^https?:\/\/[^/?#]+/i.exec(job.manifestURL);
      if (!origin) return;
      var publicURL = origin[0] + '/manifest.json';
      if (publicURL === job.manifestURL && error !== 'Request timed out') return;
      jobs.push({ addon: job.addon, id: job.id, manifestURL: publicURL, retry: true });
      if (onRetry) onRetry(job.addon.manifest.name);
    }
    var cancel = requestBatch(jobs, function (job) {
      return api.addonRequest(job.addon, 'meta', item.type, job.id, null, job.manifestURL);
    }, function (job, error, data) {
      var addon = job.addon;
      var value = !error && data && data.meta;
      var matches = value && (value.id === job.id ||
        (/^tt[0-9]+$/.test(job.id) && value.imdb_id === job.id));
      if (!matches || (value.type && value.type !== item.type)) {
        notes.push(addon.manifest.name + (job.retry ? ' (retry): ' : ': ') + (error || 'No matching details returned'));
        retry(job, error);
        return;
      }
      var meta = api.item(value, item.type, addon);
      if (!meta) {
        notes.push(addon.manifest.name + ': Invalid metadata');
        return;
      }
      // Preserve the original identity for resume and title-level sources.
      meta.id = item.id;
      if (item.type !== 'series' || (meta.videos && meta.videos.length)) finish(meta);
      else {
        notes.push(addon.manifest.name + ': No episodes returned');
        if (!overview || addon === item.addon) overview = meta;
        retry(job);
      }
    }, function (unfinished) {
      if (unfinished) notes.push('Some metadata requests did not finish.');
      if (!finished) finish();
    }, 23000);
    return cancel;
  };
  api.item = function (value, type, addon) {
    if (!value || !string(value.id)) return null;
    return { id: value.id, type: type, name: string(value.name) ? value.name.slice(0, 180) : value.id,
      imdbId: typeof value.imdb_id === 'string' && /^tt[0-9]+$/.test(value.imdb_id) ? value.imdb_id : null,
      year: string(value.releaseInfo) ? value.releaseInfo.slice(0, 30) : '',
      description: string(value.description) ? value.description.slice(0, 2000) : '',
      poster: webURL(value.poster) ? value.poster : null,
      background: webURL(value.background) ? value.background : null, addon: addon,
      defaultVideoId: value.behaviorHints && string(value.behaviorHints.defaultVideoId) ?
        value.behaviorHints.defaultVideoId : null,
      videos: Array.isArray(value.videos) ? value.videos.filter(function (video) {
        return video && string(video.id);
      }).map(function (video) {
        return { id: video.id, name: String(video.title || video.name || video.id).slice(0, 180),
          season: number(video.season), episode: number(video.episode),
          overview: string(video.overview) ? video.overview.slice(0, 260) : '',
          embedded: Array.isArray(video.streams) ? video.streams.map(function (stream) {
            return api.source(stream, addon.manifest.name);
          }).filter(function (stream) { return !!stream; }) : null };

      }) : null };
  };
  api.source = function (value, name) {
    if (!value || typeof value !== 'object') return null;
    var title = String(value.name || value.title || value.description || 'Source').slice(0, 150);
    var hints = value.behaviorHints || {};
    var filename = typeof value.url === 'string' ? value.url.split(/[?#]/)[0].split('/').pop() : '';
    var description = [title, value.description, hints.filename, filename].join(' ').toLowerCase();
    var resolution = description.match(/\b(2160|1440|1080|720|480)p\b/);
    var quality = resolution ? Number(resolution[1]) : /\b4k\b/.test(description) ? 2160 : 0;
    var avc = /\b(?:avc|[hx][ .-]?264)\b/.test(description);
    var risk = /\b(?:av1|hdr10|dolby vision|10[ -]?bit|truehd|dts)\b/.test(description);
    var kind = 'unknown';
    var reason = 'No compatible direct URL';
    var url = value.url;
    if (webURL(url)) {
      kind = /\.m3u8(?:[?#]|$)/i.test(url) ? 'hls' : /^https:/i.test(url) ? 'https' : 'http';
      var headers = hints.proxyHeaders;
      var requiresHeaders = headers && (typeof headers !== 'object' || [headers.request, headers.response].some(function (part) {
        return part && (typeof part !== 'object' || Object.keys(part).length > 0);
      }));
      reason = requiresHeaders ? 'Requires custom request headers' : null;
    } else if (string(value.magnet) || (string(url) && /^magnet:/i.test(url))) {
      kind = 'magnet';
      reason = 'Magnet link';
    } else if (string(value.infoHash)) {
      kind = 'torrent';
      reason = 'Torrent source';
    } else if (value.externalUrl) {
      kind = 'external';
      reason = 'External webpage';
    } else if (string(value.ytId)) {
      kind = 'youtube';
      reason = 'YouTube identifier';
    } else if (value.nzbUrl || value.rarUrls || value.zipUrls || value['7zipUrls'] || value.tgzUrls || value.tarUrls) {
      kind = 'archive';
      reason = 'Usenet or archive source';
    } else if (string(url)) {
      kind = 'unsupported';
      reason = location.protocol === 'https:' && /^http:/i.test(url) ?
        'HTTP media blocked on HTTPS' : 'Unsupported media URL';
    }
    return { label: name + ' · ' + title, provider: name, kind: kind, url: reason ? null : url,
      caution: !reason && hints.notWebReady === true, reason: reason, quality: quality, avc: avc, risk: risk };
  };
  api.sourceRank = function (source, preferred) {
    var order = preferred === 2160 ? [2160, 1080, 720, 480, 1440, 0] :
      preferred === 720 ? [720, 480, 1080, 0, 1440, 2160] : [1080, 720, 480, 0, 1440, 2160];
    return order.indexOf(source.quality) + (source.risk ? 6 : 0) + (source.avc ? 0 : 0.25);
  };
  api.streamProviders = function (type, id, alias) {
    return manifests.filter(function (addon) {
      return api.supports(addon.manifest, 'stream', type, id) ||
        (alias && api.supports(addon.manifest, 'stream', type, alias));
    });
  };
  api.streams = function (providers, type, id, onResult, onDone, alias) {
    return requestBatch(providers, function (addon) {
      var videoId = alias && !api.supports(addon.manifest, 'stream', type, id) ? alias : id;
      return api.addonRequest(addon, 'stream', type, videoId);
    }, function (addon, error, data) {
      if (!error && (!data || !Array.isArray(data.streams))) error = 'Invalid stream response';
      var streams = error ? [] : data.streams.slice(0, 200).map(function (stream) {
        return api.source(stream, addon.manifest.name);
      }).filter(function (stream) { return stream !== null; });
      onResult(addon, error, streams, error ? 0 : data.streams.length);
    }, onDone);
  };
}(window.noldStream));
