(function () {
  "use strict";
  var button = document.getElementById("reviewButton");
  if (!button) return;
  var code = document.getElementById("reviewCode");
  var language = document.getElementById("reviewLanguage");
  var result = document.getElementById("reviewResult");
  var status = document.getElementById("reviewStatus");

  button.addEventListener("click", function () {
    var source = code.value.trim();
    if (!source) {
      window.cbToast("Paste some code before requesting a review.", "error");
      code.focus();
      return;
    }
    button.disabled = true;
    result.textContent = "Reviewing your code...";
    status.textContent = "Waiting for the AI provider";
    var body = new URLSearchParams();
    body.append("code", source);
    body.append("language", language.value);
    window.cbFetchJSON("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: body.toString()
    }).then(function (response) {
      button.disabled = false;
      if (!response.ok) {
        result.textContent = response.data.error || "The review could not be completed.";
        status.textContent = "Review unavailable";
        return;
      }
      result.textContent = response.data.feedback || "The provider returned an empty review.";
      status.textContent = "Review complete";
    }).catch(function () {
      button.disabled = false;
      result.textContent = "Network error. Check your connection and try again.";
      status.textContent = "Review unavailable";
    });
  });
})();
