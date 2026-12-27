(function () {
  "use strict";
  var app = document.getElementById("chatApp");
  if (!app) return;

  var currentUserId = String(app.dataset.currentUser || "");
  var roomList = document.getElementById("chatRoomList");
  var messagesBox = document.getElementById("chatMessages");
  var chatTitle = document.getElementById("chatTitle");
  var chatSubtitle = document.getElementById("chatSubtitle");
  var composer = document.getElementById("chatComposer");
  var chatForm = document.getElementById("chatForm");
  var chatInput = document.getElementById("chatInput");
  var chatSend = document.getElementById("chatSend");
  var searchForm = document.getElementById("userSearchForm");
  var searchInput = document.getElementById("userSearch");
  var searchButton = document.getElementById("userSearchButton");
  var searchResults = document.getElementById("userSearchResults");

  var activeRoomId = null;
  var lastKey = "";
  var sending = false;

  function postForm(url, fields) {
    var body = new URLSearchParams();
    Object.keys(fields).forEach(function (key) { body.append(key, fields[key]); });
    return window.cbFetchJSON(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: body.toString()
    });
  }

  function showEmpty() {
    messagesBox.textContent = "";
    var wrap = document.createElement("div");
    wrap.className = "empty-state";
    var title = document.createElement("h3");
    title.textContent = "No messages yet";
    var text = document.createElement("p");
    text.textContent = "Write the first message to start the conversation.";
    wrap.append(title, text);
    messagesBox.appendChild(wrap);
  }

  function renderMessages(messages) {
    var key = messages.map(function (m) { return m.id; }).join(",") + "|" + messages.length;
    if (key === lastKey) return;
    lastKey = key;
    messagesBox.textContent = "";
    if (!messages.length) { showEmpty(); return; }
    messages.forEach(function (message) {
      var mine = String(message.sender_id) === currentUserId;
      var wrap = document.createElement("div");
      wrap.className = "chat-message" + (mine ? " is-mine" : "");
      var head = document.createElement("div");
      head.className = "chat-message-head";
      var author = document.createElement("span");
      author.className = "chat-message-author";
      author.textContent = mine ? "You" : (message.sender_name || "Campus member");
      head.appendChild(author);
      var stampText = message.created_at || message.timestamp;
      if (stampText) {
        var stamp = document.createElement("span");
        stamp.className = "chat-message-time";
        stamp.textContent = String(stampText).slice(0, 16).replace("T", " ");
        head.appendChild(stamp);
      }
      var body = document.createElement("div");
      body.className = "chat-message-body";
      body.textContent = message.message || "";
      wrap.append(head, body);
      messagesBox.appendChild(wrap);
    });
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function loadMessages() {
    if (activeRoomId === null) return;
    var roomId = activeRoomId;
    window.cbFetchJSON("/get_chat_messages/" + encodeURIComponent(roomId), { method: "GET" }).then(function (result) {
      if (roomId !== activeRoomId) return;
      if (!result.ok) {
        if (result.status === 403 || result.status === 404) {
          window.cbToast(result.data.message || "This conversation is not available.", "error");
          activeRoomId = null;
        }
        return;
      }
      renderMessages(result.data.messages || []);
    }).catch(function () { /* keep last known messages */ });
  }

  function markActive(roomId) {
    if (!roomList) return;
    roomList.querySelectorAll(".chat-room-item").forEach(function (button) {
      button.classList.toggle("is-active", String(button.dataset.roomId) === String(roomId));
      button.setAttribute("aria-current", String(button.dataset.roomId) === String(roomId) ? "true" : "false");
    });
  }

  function openRoom(roomId, name) {
    activeRoomId = String(roomId);
    lastKey = "";
    chatTitle.textContent = name || "Conversation";
    chatSubtitle.textContent = "Private conversation · messages refresh automatically";
    composer.hidden = false;
    markActive(roomId);
    messagesBox.textContent = "";
    var loading = document.createElement("p");
    loading.className = "text-sm text-muted";
    loading.textContent = "Loading messages...";
    messagesBox.appendChild(loading);
    loadMessages();
    chatInput.focus();
    if (window.matchMedia && window.matchMedia("(max-width: 900px)").matches) {
      var panel = document.querySelector(".chat-panel");
      if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  if (roomList) {
    roomList.addEventListener("click", function (event) {
      var button = event.target.closest ? event.target.closest(".chat-room-item") : null;
      if (!button) return;
      openRoom(button.dataset.roomId, button.dataset.roomName);
    });
  }

  function addRoomToList(roomId, name) {
    if (!roomList) return;
    var empty = document.getElementById("noRooms");
    if (empty) empty.remove();
    var existing = roomList.querySelector('.chat-room-item[data-room-id="' + String(roomId).replace(/[^0-9]/g, "") + '"]');
    if (existing) return;
    var li = document.createElement("li");
    var button = document.createElement("button");
    button.type = "button";
    button.className = "chat-room-item";
    button.dataset.roomId = roomId;
    button.dataset.roomName = name;
    var avatar = document.createElement("span");
    avatar.className = "avatar avatar-initials";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = (name || "?").trim().charAt(0).toUpperCase() || "?";
    var meta = document.createElement("span");
    meta.className = "chat-room-meta";
    var strong = document.createElement("strong");
    strong.textContent = name;
    var small = document.createElement("small");
    small.textContent = "Room #" + roomId;
    meta.append(strong, small);
    button.append(avatar, meta);
    li.appendChild(button);
    roomList.appendChild(li);
  }

  searchForm.addEventListener("submit", function (event) {
    event.preventDefault();
    searchResults.textContent = "";
    searchButton.disabled = true;
    postForm("/get_users", { search_term: searchInput.value.trim() }).then(function (result) {
      searchButton.disabled = false;
      if (!result.ok || !Array.isArray(result.data)) {
        var failed = document.createElement("li");
        failed.className = "text-sm text-muted";
        failed.textContent = result.data.error || "Search failed. Try again.";
        searchResults.appendChild(failed);
        return;
      }
      if (!result.data.length) {
        var none = document.createElement("li");
        none.className = "text-sm text-muted";
        none.textContent = "No matches found.";
        searchResults.appendChild(none);
        return;
      }
      result.data.forEach(function (person) {
        if (String(person.id) === currentUserId) return;
        var li = document.createElement("li");
        li.className = "chat-user-row";
        var label = document.createElement("span");
        label.textContent = person.name || "Campus member";
        var button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-secondary btn-sm";
        button.textContent = "Start chat";
        button.addEventListener("click", function () {
          button.disabled = true;
          postForm("/create_chat_room", { other_user_id: person.id }).then(function (created) {
            button.disabled = false;
            if (created.data.status !== "success") {
              window.cbToast(created.data.message || "Could not start the chat.", "error");
              return;
            }
            addRoomToList(created.data.room_id, person.name || "Campus member");
            openRoom(created.data.room_id, person.name || "Campus member");
          }).catch(function () {
            button.disabled = false;
            window.cbToast("Network error. Check your connection and try again.", "error");
          });
        });
        li.append(label, button);
        searchResults.appendChild(li);
      });
    }).catch(function () {
      searchButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  chatForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = chatInput.value.trim();
    if (!text || activeRoomId === null || sending) return;
    sending = true;
    chatSend.disabled = true;
    postForm("/send_chat_message", { room_id: activeRoomId, message: text }).then(function (result) {
      sending = false;
      chatSend.disabled = false;
      if (result.data.status !== "success") {
        window.cbToast(result.data.message || "The message could not be sent.", "error");
        return;
      }
      chatInput.value = "";
      lastKey = "";
      loadMessages();
    }).catch(function () {
      sending = false;
      chatSend.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  window.setInterval(loadMessages, 3000);
})();
