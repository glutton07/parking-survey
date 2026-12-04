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
 */
window.callGasApi = function(action, params) {
  var url = (window.PARKING_CONFIG && window.PARKING_CONFIG.GAS_API_URL)
    ? String(window.PARKING_CONFIG.GAS_API_URL).trim()
    : '';

  if (!url || url.indexOf('請貼上') !== -1 || url.indexOf('script.google.com') === -1) {
    return Promise.reject(new Error('尚未設定 config.js 中的 GAS_API_URL，請填入您的 Google Apps Script 部署網址（結尾 /exec）。'));
  }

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
        throw new Error('後端未回傳有效資料，請確認 Code.gs 已更新至 v1.1.0 並建立新版本部署，且「誰可以存取」設為「所有人」。');
      }
      if (data && data.__error) {
        throw new Error(data.__error);
      }
      return data;
    });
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
