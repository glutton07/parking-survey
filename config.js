/**
 * ============================================================
 * GitHub Pages 前台／後台 共用設定檔 (config.js)
 * ============================================================
 * 【安裝必改】請將下方 GAS_API_URL 改為您的 Google Apps Script
 * 部署完成後取得的「網頁應用程式網址」（結尾為 /exec）。
 *
 * 注意：
 * 1. 本檔案只存放 API 連線網址，不含任何教職員個資或管理密碼。
 * 2. 所有連線均採 credentials: 'omit'（不攜帶 Google 帳號 Cookie），
 *    可 100% 解決手機 Chrome 登入多個 Google 帳號時無法開啟的問題。
 * ============================================================
 */

window.PARKING_CONFIG = {
  GAS_API_URL: 'https://script.google.com/macros/s/AKfycbyRUOpcaQ-4LlPaIHwmnhlGk4HIoeEhpJqVRowaRkPdxRm4WsGx6_ahLKmpOS82ROTPZg/exec'
};

/**
 * 統一呼叫 Google Apps Script doPost JSON API
 * 針對 150 人集會同時填寫：內建遇瞬時擁塞自動隨機退避重試（最多重試 3 次），
 * 避免多人同秒點擊時跳出錯誤，確保送出穩定成功。
 */
window.callGasApi = function(action, params) {
  var url = (window.PARKING_CONFIG && window.PARKING_CONFIG.GAS_API_URL)
    ? String(window.PARKING_CONFIG.GAS_API_URL).trim()
    : '';

  if (!url || url.indexOf('請貼上') !== -1 || url.indexOf('script.google.com') === -1) {
    return Promise.reject(new Error('尚未設定 config.js 中的 GAS_API_URL，請填入您的 Google Apps Script 部署網址（結尾 /exec）。'));
  }

  var maxRetries = 3;

  function attempt(tryNum) {
    return fetch(url, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        action: action,
        params: params || {}
      })
    })
      .then(function(resp) {
        if (resp.status === 429 || resp.status >= 500) {
          var retryErr = new Error('目前同時連線人數較多（HTTP ' + resp.status + '），請稍後再試。');
          retryErr.retryable = true;
          throw retryErr;
        }
        if (!resp.ok) {
          throw new Error('伺服器回應異常（HTTP ' + resp.status + '），請確認 GAS 部署權限設為「所有人」。');
        }
        return resp.text();
      })
      .then(function(text) {
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          // 瞬時超過 GAS 併發上限時 Google 可能回傳 HTML 擁塞頁，列為可自動重試
          var parseErr = new Error('目前填寫人數較多，伺服器忙碌中，請稍候再試。');
          parseErr.retryable = true;
          throw parseErr;
        }
        if (data && data.__busy) {
          var busyErr = new Error(data.message || '目前同時送出人數較多，請稍候再試。');
          busyErr.retryable = true;
          throw busyErr;
        }
        if (data && data.__error) {
          throw new Error(data.__error);
        }
        return data;
      })
      .catch(function(err) {
        var isNetworkErr = err && (err.name === 'TypeError' || err.retryable === true);
        if (isNetworkErr && tryNum < maxRetries) {
          var baseMs = 1200 * Math.pow(2, tryNum); // 1.2s, 2.4s, 4.8s
          var jitterMs = Math.floor(Math.random() * 1200);
          return new Promise(function(resolve) {
            setTimeout(resolve, baseMs + jitterMs);
          }).then(function() {
            return attempt(tryNum + 1);
          });
        }
        throw err;
      });
  }

  return attempt(0);
};

/**
 * 靜態網頁專用 google.script.run 轉接層（不可變鏈式呼叫）
 * 讓 index.html 與 admin.html 可與 Google Apps Script 維持 100% 相同呼叫介面。
 */
(function() {
  if (typeof window.google !== 'undefined' && window.google.script && window.google.script.run) {
    return;
  }

  var METHOD_PARAM_KEYS = {
    getPublicConfig: [],
    lookupPreviousYearRecord: ['name', 'phone'],
    submitSurvey: ['payload'],
    adminLogin: ['password'],
    adminLogout: ['token'],
    adminChangePassword: ['token', 'oldPassword', 'newPassword'],
    adminGetDashboardData: ['token', 'requestedTerm'],
    adminSaveRecord: ['token', 'targetTerm', 'originalPhone', 'payload'],
    adminArchiveRecord: ['token', 'targetTerm', 'phone', 'reason'],
    adminRestoreArchived: ['token', 'targetTerm', 'phone', 'archivedAt'],
    adminIgnoreDupName: ['token', 'targetTerm', 'name'],
    adminSaveCurrentTargets: ['token', 'targets'],
    adminStartNewTerm: ['token', 'newTermName', 'targets']
  };

  function makeRunner(onSuccess, onFailure) {
    var runner = {
      withSuccessHandler: function(fn) {
        return makeRunner(fn, onFailure);
      },
      withFailureHandler: function(fn) {
        return makeRunner(onSuccess, fn);
      }
    };

    Object.keys(METHOD_PARAM_KEYS).forEach(function(methodName) {
      var keys = METHOD_PARAM_KEYS[methodName];
      runner[methodName] = function() {
        var params = {};
        for (var i = 0; i < keys.length; i++) {
          params[keys[i]] = arguments[i];
        }
        window.callGasApi(methodName, params)
          .then(function(res) {
            if (typeof onSuccess === 'function') onSuccess(res);
          })
          .catch(function(err) {
            if (typeof onFailure === 'function') onFailure(err);
          });
      };
    });

    return runner;
  }

  window.google = {
    script: {
      run: makeRunner(null, null)
    }
  };
})();
