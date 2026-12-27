(function () {
  "use strict";
  var root = document.getElementById("codeRoomPage");
  if (!root) return;

  var roomId = root.dataset.roomId;
  var codeEditor = document.getElementById("roomCode");
  var saveState = document.getElementById("saveState");
  var chatForm = document.getElementById("roomChatForm");
  var chatInput = document.getElementById("roomMessageInput");
  var messagesBox = document.getElementById("roomMessages");
  var leaveButton = document.getElementById("leaveRoomButton");
  var saveTimer = null;
  var lastCode = codeEditor.value;
  var lastMessageKey = "";
  var sending = false;

  function setSaveState(text, tone) {
    saveState.textContent = text;
    saveState.className = "badge " + (tone === "error" ? "badge-danger" : tone === "saving" ? "badge-warning" : "badge-neutral");
  }

  function saveCode() {
    var code = codeEditor.value;
    if (code === lastCode) return;
    setSaveState("Saving...", "saving");
    window.cbFetchJSON("/update_code/" + encodeURIComponent(roomId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code })
    }).then(function (result) {
      if (!result.ok) {
        setSaveState("Not saved", "error");
        return;
      }
      lastCode = code;
      setSaveState("Saved", "ok");
    }).catch(function () {
      setSaveState("Not saved", "error");
    });
  }

  codeEditor.addEventListener("input", function () {
    setSaveState("Unsaved changes", "saving");
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveCode, 800);
  });
  codeEditor.addEventListener("blur", function () {
    window.clearTimeout(saveTimer);
    saveCode();
  });
  window.addEventListener("beforeunload", function () {
    if (codeEditor.value !== lastCode && navigator.sendBeacon) {
      var data = new FormData();
      data.append("code", codeEditor.value);
      var tokenMeta = document.querySelector('meta[name="csrf-token"]');
      if (tokenMeta) data.append("_csrf_token", tokenMeta.content);
      navigator.sendBeacon("/update_code/" + encodeURIComponent(roomId), data);
    }
  });

  function messageNode(sender, text, time) {
    var wrap = document.createElement("div");
    wrap.className = "chat-message";
    var head = document.createElement("div");
    head.className = "chat-message-head";
    var author = document.createElement("span");
    author.className = "chat-message-author";
    author.textContent = sender || "Unknown";
    head.appendChild(author);
    if (time) {
      var stamp = document.createElement("span");
      stamp.className = "chat-message-time";
      stamp.textContent = String(time).slice(0, 16).replace("T", " ");
      head.appendChild(stamp);
    }
    var body = document.createElement("div");
    body.className = "chat-message-body";
    body.textContent = text || "";
    wrap.append(head, body);
    return wrap;
  }

  function renderMessages(messages) {
    if (!Array.isArray(messages)) return;
    var key = messages.map(function (m) { return m.id; }).join(",");
    if (key === lastMessageKey) return;
    lastMessageKey = key;
    messagesBox.textContent = "";
    if (!messages.length) {
      var empty = document.createElement("p");
      empty.className = "text-sm text-muted";
      empty.textContent = "No messages yet. Say hello to your room.";
      messagesBox.appendChild(empty);
      return;
    }
    messages.forEach(function (message) {
      var sender = message.sender_name || message.name || (message.user && message.user.name) || "Unknown";
      messagesBox.appendChild(messageNode(sender, message.message, message.created_at));
    });
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function poll() {
    window.cbFetchJSON("/get_room_messages/" + encodeURIComponent(roomId), { method: "GET" }).then(function (result) {
      if (result.ok) renderMessages(result.data.messages || []);
    }).catch(function () { /* keep last known messages */ });
  }
  poll();
  window.setInterval(poll, 3000);

  chatForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = chatInput.value.trim();
    if (!text || sending) return;
    sending = true;
    window.cbFetchJSON("/send_code_room_message/" + encodeURIComponent(roomId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text })
    }).then(function (result) {
      sending = false;
      if (!result.ok) {
        window.cbToast(result.data.error || "The message could not be sent.", "error");
        return;
      }
      chatInput.value = "";
      lastMessageKey = "";
      poll();
    }).catch(function () {
      sending = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  leaveButton.addEventListener("click", function () {
    if (!window.confirm("Leave this code room? You can rejoin while it stays active.")) return;
    leaveButton.disabled = true;
    window.cbFetchJSON("/leave_code_room/" + encodeURIComponent(roomId), { method: "POST" }).then(function (result) {
      if (!result.ok) {
        leaveButton.disabled = false;
        window.cbToast(result.data.error || "Could not leave the room.", "error");
        return;
      }
      window.location.href = "/code_room";
    }).catch(function () {
      leaveButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });
})();
