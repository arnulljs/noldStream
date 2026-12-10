(function (app) {
  'use strict';
  var endpoint = '/.netlify/functions/addon-transfer';

  function hex(bytes) {
    var value = '';
    for (var i = 0; i < bytes.length; i++) value += ('0' + bytes[i].toString(16)).slice(-2);
    return value;
  }

  function bytes(value) {
    var buffer = new Uint8Array(value.length / 2);
    for (var i = 0; i < buffer.length; i++) buffer[i] = parseInt(value.substr(i * 2, 2), 16);
    return buffer;
  }

  function ascii(value) {
    var buffer = new Uint8Array(value.length);
    for (var i = 0; i < buffer.length; i++) buffer[i] = value.charCodeAt(i);
    return buffer;
  }

  function request(payload, callback) {
    var xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.timeout = 10000;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = function () {
      if (xhr.status === 404 && payload.action === 'consume' &&
          /^application\/json\b/i.test(xhr.getResponseHeader('Content-Type') || '')) {
        callback('Code expired, already used, or incorrect.');
      } else if (xhr.status !== (payload.action === 'create' ? 201 : 200)) {
        callback('Transfer service unavailable.');
      } else {
        try { var response = JSON.parse(xhr.responseText); }
        catch (error) { callback('Invalid transfer response.'); return; }
        callback(null, response);
      }
    };
    xhr.onerror = xhr.ontimeout = function () { callback('Could not reach the transfer service.'); };
    xhr.send(JSON.stringify(payload));
  }

  function localTransfer() {
    var host = location.hostname || '';
    return location.protocol === 'http:' &&
      (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host) ||
        host === 'localhost' || host === '127.0.0.1');
  }

  function prepare(code, callback, failed) {
    var subtle = window.crypto.subtle;
    subtle.digest('SHA-256', ascii('noldstream-transfer-id:' + code)).then(function (digest) {
      var id = hex(new Uint8Array(digest));
      return subtle.digest('SHA-256', ascii('noldstream-transfer-key:' + code)).then(function (secret) {
        return subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt']).then(function (key) {
          return callback(subtle, id, key);
        });
      });
    }).then(null, failed);
  }

  app.addonTransfer = {
    available: function () {
      return !!(window.crypto && window.crypto.subtle && window.crypto.getRandomValues);
    },
    create: function (records, callback) {
      if (localTransfer()) {
        request({ action: 'create-local', records: records }, function (error, response) {
          callback(error, response && response.code);
        });
        return;
      }
      var code = hex(window.crypto.getRandomValues(new Uint8Array(10)));
      var iv = window.crypto.getRandomValues(new Uint8Array(12));
      var encoded = encodeURIComponent(JSON.stringify(records));
      if (encoded.length > 30000) { callback('Too many addons for one transfer.'); return; }
      prepare(code, function (subtle, id, key) {
        return subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, ascii(encoded)).then(function (ciphertext) {
          request({ action: 'create', id: id, iv: hex(iv), data: hex(new Uint8Array(ciphertext)) }, function (error) {
            callback(error, code.match(/.{4}/g).join('-'));
          });
        });
      }, function () { callback('Could not encrypt the addon list.'); });
    },
    consume: function (entered, callback) {
      var code = entered.toLowerCase().replace(/[\s-]/g, '');
      if (!/^[a-z0-9]{20}$/.test(code)) { callback('Enter the 20 characters shown on the sending device.'); return; }
      if (localTransfer()) {
        request({ action: 'consume-local', code: code }, function (error, response) {
          if (error) { callback(error); return; }
          if (!response || !Array.isArray(response.records)) { callback('Invalid addon list.'); return; }
          callback(null, response.records);
        });
        return;
      }
      if (!/^[a-f0-9]{20}$/.test(code)) { callback('This code was created by the local transfer server and can only be redeemed on the same local server.'); return; }
      function unsupported() { callback('This browser could not prepare AES-GCM decryption. The transfer code has not been redeemed.'); }
      prepare(code, function (subtle, id, key) {
        // Test the operations on this receiver before consuming the single-use record.
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, ascii('ok')).then(function (sample) {
          return subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, sample);
        }).then(function (sample) {
          if (hex(new Uint8Array(sample)) !== '6f6b') { unsupported(); return; }
          request({ action: 'consume', id: id }, function (error, response) {
            if (error) { callback(error); return; }
            if (!response || typeof response.iv !== 'string' || !/^[a-f0-9]{24}$/.test(response.iv) ||
                typeof response.data !== 'string' || !/^(?:[a-f0-9]{2}){16,}$/.test(response.data)) {
              callback('Transfer service returned an invalid encrypted record. Generate a fresh code on the sending device.'); return;
            }
            subtle.decrypt({ name: 'AES-GCM', iv: bytes(response.iv) }, key, bytes(response.data)).then(function (plain) {
              var data = new Uint8Array(plain);
              var encoded = '';
              for (var i = 0; i < data.length; i++) encoded += String.fromCharCode(data[i]);
              var records;
              try { records = JSON.parse(decodeURIComponent(encoded)); }
              catch (invalid) { callback('Decrypted transfer contains an invalid addon list.'); return; }
              callback(null, records);
            }, function () { callback('The browser could not decrypt the received record. Generate a fresh code on the sending device.'); });
          });
        });
      }, unsupported);
    }
  };
}(window.noldStream));
