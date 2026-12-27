/* Campus Bridge shared browser behavior: shell navigation, CSRF handling,
   accessible feedback and small progressive enhancements. */
(function () {
  "use strict";

  function csrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  // Add the CSRF header to every same-origin state-changing fetch() call.
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var options = init ? Object.assign({}, init) : {};
      var method = (options.method || (input && input.method) || "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        var sameOrigin = !/^https?:\/\//i.test(url) || url.indexOf(window.location.origin) === 0;
        if (sameOrigin) {
          options.headers = new Headers(options.headers || (input && input.headers) || {});
          if (!options.headers.has("X-CSRF-Token")) {
            options.headers.set("X-CSRF-Token", csrfToken());
          }
        }
      }
      return nativeFetch(input, options);
    };
  }

  function initConfirmations() {
    document.addEventListener("submit", function (event) {
      var form = event.target;
      if (!form || !form.getAttribute) return;
      var message = form.getAttribute("data-confirm");
      if (message && !window.confirm(message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    document.addEventListener("click", function (event) {
      var link = event.target && event.target.closest ? event.target.closest("a[data-confirm]") : null;
      if (link && !window.confirm(link.getAttribute("data-confirm"))) {
        event.preventDefault();
      }
    });
  }

  function injectFormTokens(root) {
    var token = csrfToken();
    if (!token) return;
    (root || document).querySelectorAll('form').forEach(function (form) {
      var method = (form.getAttribute("method") || "get").toLowerCase();
      if (method === "get") return;
      if (form.querySelector('input[name="_csrf_token"]')) return;
      var field = document.createElement("input");
      field.type = "hidden";
      field.name = "_csrf_token";
      field.value = token;
      form.appendChild(field);
    });
  }

  window.csrfToken = csrfToken;

  window.cbToast = function (message, type) {
    var region = document.getElementById("toastRegion");
    if (!region) {
      region = document.createElement("div");
      region.className = "toast-region";
      region.id = "toastRegion";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
    }
    var toast = document.createElement("div");
    toast.className = "toast" + (type === "error" ? " is-error" : type === "success" ? " is-success" : "");
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(function () { toast.remove(); }, 4200);
  };

  window.cbFetchJSON = function (url, options) {
    return window.fetch(url, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        return { ok: response.ok, status: response.status, data: data };
      });
    });
  };

  function initShell() {
    var shell = document.getElementById("appShell");
    var sidebar = document.getElementById("appSidebar");
    var backdrop = document.getElementById("sidebarBackdrop");
    var menuToggle = document.getElementById("menuToggle");
    var collapseToggle = document.getElementById("sidebarCollapse");
    if (!sidebar) return;

    function setSidebarOpen(open) {
      sidebar.classList.toggle("is-open", open);
      if (backdrop) backdrop.classList.toggle("is-visible", open);
      if (menuToggle) menuToggle.setAttribute("aria-expanded", String(open));
    }

    if (menuToggle) {
      menuToggle.addEventListener("click", function () {
        setSidebarOpen(!sidebar.classList.contains("is-open"));
      });
    }
    if (backdrop) backdrop.addEventListener("click", function () { setSidebarOpen(false); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setSidebarOpen(false);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 768) setSidebarOpen(false);
    });

    if (collapseToggle && shell) {
      var stored = null;
      try { stored = window.localStorage.getItem("cb-sidebar-collapsed"); } catch (_) { stored = null; }
      function applyCollapsed(collapsed) {
        sidebar.classList.toggle("is-collapsed", collapsed);
        shell.classList.toggle("sidebar-collapsed", collapsed);
        collapseToggle.setAttribute("aria-expanded", String(!collapsed));
        collapseToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
      }
      if (stored === "true") applyCollapsed(true);
      collapseToggle.addEventListener("click", function () {
        var collapsed = !sidebar.classList.contains("is-collapsed");
        applyCollapsed(collapsed);
        try { window.localStorage.setItem("cb-sidebar-collapsed", String(collapsed)); } catch (_) { /* storage unavailable */ }
      });
    }
  }

  function initCodeEditors() {
    document.querySelectorAll("textarea.code-input").forEach(function (editor) {
      editor.addEventListener("keydown", function (event) {
        if (event.key !== "Tab" || event.shiftKey) return;
        event.preventDefault();
        var start = editor.selectionStart;
        var end = editor.selectionEnd;
        editor.value = editor.value.slice(0, start) + "    " + editor.value.slice(end);
        editor.selectionStart = editor.selectionEnd = start + 4;
      });
    });
  }

  function initIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      try { window.lucide.createIcons(); } catch (_) { /* icons are decorative */ }
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    injectFormTokens(document);
    initConfirmations();
    initShell();
    initCodeEditors();
    initIcons();
  });
})();
