(function () {
  "use strict";
  var form = document.getElementById("createRoomForm");
  if (!form) return;

  var nameField = document.getElementById("roomName");
  var languageField = document.getElementById("roomLanguage");
  var button = document.getElementById("createRoomButton");

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = nameField.value.trim();
    if (!name) {
      window.cbToast("Enter a room name.", "error");
      nameField.focus();
      return;
    }
    button.disabled = true;
    window.cbFetchJSON("/create_code_room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name, language: languageField.value })
    }).then(function (result) {
      if (!result.ok) {
        button.disabled = false;
        window.cbToast(result.data.error || "The room could not be created.", "error");
        return;
      }
      var room = result.data.room || {};
      return window.cbFetchJSON("/join_code_room/" + encodeURIComponent(room.id), { method: "POST" }).then(function (joined) {
        button.disabled = false;
        if (!joined.ok) {
          window.cbToast(joined.data.error || "The room was created but could not be opened.", "error");
          return;
        }
        window.location.href = joined.data.redirect || ("/code_room_page/" + room.id);
      });
    }).catch(function () {
      button.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  document.querySelectorAll("[data-join-room]").forEach(function (buttonEl) {
    buttonEl.addEventListener("click", function () {
      buttonEl.disabled = true;
      window.cbFetchJSON("/join_code_room/" + encodeURIComponent(buttonEl.dataset.joinRoom), { method: "POST" })
        .then(function (result) {
          if (!result.ok) {
            buttonEl.disabled = false;
            window.cbToast(result.data.error || "Could not join the room.", "error");
            return;
          }
          window.location.href = result.data.redirect || ("/code_room_page/" + buttonEl.dataset.joinRoom);
        })
        .catch(function () {
          buttonEl.disabled = false;
          window.cbToast("Network error. Check your connection and try again.", "error");
        });
    });
  });
})();
