(function (app) {
  'use strict';

  var chunkSize = 188 * 4096;
  var maxPending = 8 * 1024 * 1024;
  app.mediaRangeChunkSize = chunkSize;

  function header(request, name) {
    try {
      var lines = (request.getAllResponseHeaders() || '').split(/\r?\n/);
      var prefix = name.toLowerCase() + ':';
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().indexOf(prefix) === 0) return lines[i].slice(prefix.length).trim();
      }
    } catch (error) { return null; }
    return null;
  }

  function tsBytes(bytes) {
    return bytes.length >= 377 && bytes[0] === 71 && bytes[188] === 71 && bytes[376] === 71;
  }

  app.readMediaRange = function (request, url, offset, count, duration, complete, trace) {
    var ended = false;
    var started = Date.now();
    var range = 'bytes=' + offset + '-' + (offset + count - 1);
    var target = document.createElement('a');
    target.href = url;
    function report(event, size) {
      if (!trace) return;
      var type = (header(request, 'Content-Type') || '').split(';')[0].toLowerCase();
      var receivedRange = header(request, 'Content-Range');
      trace({
        event: event, state: request.readyState, status: request.status, range: range, elapsedMs: Date.now() - started,
        bytes: size || 0, mime: /^(video\/(mp2t|mp4|webm|x-matroska)|application\/(octet-stream|vnd.apple.mpegurl|json)|text\/(html|plain))$/.test(type) ? type : type ? 'other' : '',
        contentRange: /^bytes (?:\d{1,20}-\d{1,20}|\*)\/(?:\d{1,20}|\*)$/i.test(receivedRange || '') ? receivedRange :
          receivedRange ? 'invalid' : '',
        allowOriginVisible: !!header(request, 'Access-Control-Allow-Origin'),
        allowHeadersVisible: !!header(request, 'Access-Control-Allow-Headers'),
        exposeHeadersVisible: !!header(request, 'Access-Control-Expose-Headers'),
        redirected: request.responseURL ? request.responseURL !== target.href.split('#')[0] : null
      });
    }
    function finish(code, status, bytes, cancel) {
      if (ended) return;
      ended = true;
      var receivedRange = header(request, 'Content-Range');
      report(code, bytes && bytes.length);
      if (cancel) request.abort();
      complete(code, status, bytes, receivedRange);
    }
    try {
      if (location.protocol === 'https:' && target.protocol === 'http:') {
        finish('mixed-content', 0);
        return;
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        finish('invalid-url', 0);
        return;
      }
      request.onreadystatechange = function () {
        if (ended) return;
        report('readystatechange');
        if (request.readyState !== 2) return;
        if (request.status === 200) finish('range-unsupported', 200, null, true);
        else if (request.status && request.status !== 206) finish('http-error', request.status, null, true);
        else if (Number(header(request, 'Content-Length')) > count) finish('range-too-large', request.status, null, true);
      };
      request.onload = function () {
        if (request.status !== 206) {
          finish(request.status === 200 ? 'range-unsupported' : 'http-error', request.status);
          return;
        }
        var bytes = new Uint8Array(request.response || 0);
        finish(bytes.length && bytes.length <= count ? 'partial' : 'invalid-length', 206, bytes);
      };
      request.onerror = function () { finish('access-failed', request.status); };
      request.ontimeout = function () { finish('timeout', request.status); };
      request.onabort = function () { if (ended) report('abort'); else finish('aborted', request.status); };
      request.onprogress = function (event) {
        if (event.loaded > count) finish('range-too-large', request.status, null, true);
      };
      request.open('GET', url, true);
      request.responseType = 'arraybuffer';
      request.timeout = duration;
      request.setRequestHeader('Range', range);
      request.send();
    } catch (error) { finish('setup-failed', 0); }
  };

  app.mediaRangeMessage = function (code, status) {
    if (code === 'http-error') {
      if (status === 401 || status === 403 || status === 410) {
        return 'Media access refused (HTTP ' + status + '). The URL may have expired or require authorization.';
      }
      return 'The video host refused byte-range playback (HTTP ' + status + ').';
    }
    return {
      'access-failed': 'JavaScript media access failed (XHR status 0). This browser cannot distinguish CORS, TLS, connectivity or a blocked redirect.',
      'mixed-content': 'The HTTPS app cannot read this HTTP media URL for conversion.',
      'invalid-url': 'The media URL does not use HTTP or HTTPS.',
      'range-unsupported': 'The video host ignored the byte range (HTTP 200). Download aborted.',
      'range-too-large': 'The video host exceeded the requested byte range. Download aborted.',
      'invalid-length': 'Invalid media response. The partial body was empty or too large.',
      'timeout': 'The video host timed out during a byte-range request.',
      'aborted': 'The byte-range request was aborted.',
      'setup-failed': 'The browser could not set up a binary byte-range request.'
    }[code] || 'Invalid media response.';
  };

  function isVideoBoundary(bytes, index) {
    // Payload start with an MPEG-TS random-access indicator and a video PES header.
    if (bytes[index] !== 71 || !(bytes[index + 1] & 64) ||
        (bytes[index + 3] & 48) !== 48 || !bytes[index + 4] || !(bytes[index + 5] & 64)) return false;
    var payload = index + 5 + bytes[index + 4];
    return payload + 3 < index + 188 && bytes[payload] === 0 && bytes[payload + 1] === 0 &&
      bytes[payload + 2] === 1 && (bytes[payload + 3] & 240) === 224;
  }

  function avcMime(segment) {
    var bytes = segment.initSegment;
    for (var i = 0; i + 7 < bytes.length; i++) {
      if (bytes[i] === 97 && bytes[i + 1] === 118 && bytes[i + 2] === 99 && bytes[i + 3] === 67) {
        var codec = [bytes[i + 5], bytes[i + 6], bytes[i + 7]].map(function (byte) {
          return ('0' + byte.toString(16)).slice(-2);
        }).join('');
        return 'video/mp4; codecs="avc1.' + codec + (segment.type === 'combined' ? ',mp4a.40.2' : '') + '"';
      }
    }
    return '';
  }

  app.transportStream = function (video, url, ready, error, stats, trace, segments, stage) {
    function note(value) { if (stage) stage(value); }
    note('constructing MediaSource');
    var media = new MediaSource();
    note('creating MediaSource URL');
    var objectURL = window.URL.createObjectURL(media);
    var remux = new window.muxjs.Transmuxer();
    var buffer;
    var xhr;
    var timeout;
    var part = 0;
    var offset = 0;
    var finished = false;
    var closed = false;
    var started = false;
    var queue = [];
    var blocks = [];
    var pendingBytes = 0;
    var heldStart = 0;
    if (stats) {
      stats.bytes = stats.requests = stats.processingMs = stats.peakPending = stats.evictions = 0;
    }

    function stop() {
      if (closed) return;
      closed = true;
      clearTimeout(timeout);
      if (xhr) {
        xhr.onreadystatechange = null;
        xhr.abort();
        xhr = null;
      }
      if (buffer) {
        buffer.removeEventListener('updateend', updated);
        buffer.removeEventListener('error', bufferError);
      }
      media.removeEventListener('sourceopen', pump);
      video.removeEventListener('timeupdate', pump);
      if (typeof remux.dispose === 'function') remux.dispose();
      window.URL.revokeObjectURL(objectURL);
      queue = [];
      blocks = [];
    }
    function fail(message) {
      if (closed) return;
      stop();
      video.removeAttribute('src');
      if (!segments) video.load();
      error(message);
    }
    function bufferError() { fail('Conversion failed while generating or appending fragmented MP4.'); }
    function updated() {
      if (!started && buffer.buffered.length) {
        started = true;
        clearTimeout(timeout);
        if (video.currentTime < buffer.buffered.start(0)) video.currentTime = buffer.buffered.start(0);
        ready();
      }
      pump();
    }

    remux.on('data', function (segment) {
      if (closed) return;
      if (!buffer) {
        var mime = avcMime(segment);
        if (segment.type !== 'combined' || !mime || !MediaSource.isTypeSupported(mime)) {
          fail('MPEG-TS conversion requires H.264 and AAC that this browser can play through MSE.');
          return;
        }
        try {
          note('creating SourceBuffer');
          buffer = media.addSourceBuffer(mime);
          buffer.addEventListener('updateend', updated);
          buffer.addEventListener('error', bufferError);
        } catch (exception) {
          fail('The browser rejected the MPEG-TS fallback SourceBuffer configuration.');
          return;
        }
      }
      var fragment = new Uint8Array(segment.initSegment.length + segment.data.length);
      fragment.set(segment.initSegment);
      fragment.set(segment.data, segment.initSegment.length);
      queue.push(fragment);
    });

    function flushBytes(length) {
      while (length && !closed) {
        var block = blocks[0];
        var size = Math.min(block.length, length);
        remux.push(block.subarray(0, size));
        if (size === block.length) blocks.shift();
        else blocks[0] = block.subarray(size);
        length -= size;
        pendingBytes -= size;
        heldStart += size;
      }
      if (!closed) remux.flush();
    }
    function consume(bytes, firstByte) {
      var boundary = 0;
      for (var i = 0; i + 188 <= bytes.length; i += 188) {
        var absolute = firstByte + i;
        if (absolute - heldStart >= 188 && isVideoBoundary(bytes, i)) boundary = absolute - heldStart;
      }
      blocks.push(bytes);
      pendingBytes += bytes.length;
      if (stats) stats.peakPending = Math.max(stats.peakPending, pendingBytes);
      if (finished) boundary = pendingBytes;
      if (boundary) flushBytes(boundary);
      if (pendingBytes > maxPending) fail('No usable MPEG-TS keyframe boundary was found within the buffer limit.');
    }
    function read() {
      note('requesting media bytes');
      var request = new XMLHttpRequest();
      xhr = request;
      if (stats) stats.requests++;
      app.readMediaRange(request, segments ? segments[part] : url, offset, chunkSize, 12000, function (code, status, bytes, contentRange) {
        if (closed || xhr !== request) return;
        xhr = null;
        if (!segments && status === 416 && offset) {
          if (contentRange && contentRange !== 'bytes */' + offset) {
            fail('The video host reported an invalid end of the byte range.');
            return;
          }
          finished = true;
          try { if (pendingBytes) flushBytes(pendingBytes); } catch (exception) { bufferError(); }
          pump();
          return;
        }
        if (code !== 'partial') {
          fail(app.mediaRangeMessage(code, status));
          return;
        }
        var range = contentRange && /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange);
        if (contentRange && (!range || Number(range[1]) !== offset ||
            Number(range[2]) + 1 !== offset + bytes.length ||
            (range[3] !== '*' && Number(range[3]) <= Number(range[2])))) {
          fail('The video host returned an unexpected byte range.');
          return;
        }
        if (!offset && !tsBytes(bytes)) {
          fail('Invalid media response. The first bytes are not standalone MPEG-TS.');
          return;
        }
        var firstByte = offset;
        offset += bytes.length;
        if (stats) stats.bytes = offset;
        finished = !!(range && range[3] !== '*' && offset === Number(range[3]));
        if (!finished && bytes.length % 188) {
          fail('The server returned MPEG-TS ranges that cannot be aligned to transport packets.');
          return;
        }
        try {
          var began = stats && Date.now();
          if (segments) {
            if (bytes.length % 188 || !range || range[3] === '*' || Number(range[3]) > maxPending) {
              fail('HLS compatibility needs packet-aligned segments up to 8 MiB with a known length.');
              return;
            }
            remux.push(bytes);
            if (finished) {
              remux.flush();
              part++;
              offset = 0;
              finished = part === segments.length;
            }
          } else consume(bytes, firstByte);
          if (stats) stats.processingMs += Date.now() - began;
        } catch (exception) { bufferError(); return; }
        pump();
      }, trace);
    }

    function pump() {
      if (closed || media.readyState !== 'open' || xhr || (buffer && buffer.updating)) return;
      try {
        if (queue.length) {
          note('appending fragment');
          buffer.appendBuffer(queue.shift());
          return;
        }
        if (finished) {
          if (buffer) media.endOfStream();
          else fail('No compatible video was found in this transport stream.');
          return;
        }
        if (buffer && buffer.buffered.length) {
          var end = buffer.buffered.end(buffer.buffered.length - 1);
          var cutoff = video.currentTime - 20;
          if (cutoff > buffer.buffered.start(0) + 10) {
            buffer.remove(0, cutoff);
            if (stats) stats.evictions++;
            return;
          }
          if (end - video.currentTime > 16) return;
        }
      } catch (exception) { bufferError(); return; }
      read();
    }

    media.addEventListener('sourceopen', pump);
    video.addEventListener('timeupdate', pump);
    timeout = setTimeout(function () { fail('The transport-stream fallback did not start in time.'); }, 25000);
    note('attaching MediaSource URL');
    video.src = objectURL;
    note('MediaSource URL attached');
    return stop;
  };
}(window.noldStream));
