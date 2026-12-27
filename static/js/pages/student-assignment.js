(function () {
  "use strict";
  var modal = document.getElementById("submissionModal");
  var form = document.getElementById("submissionForm");
  if (!modal || !form) return;

  var title = document.getElementById("submissionModalTitle");
  var idField = document.getElementById("assignmentId");
  var linkField = document.getElementById("driveLink");
  var commentsField = document.getElementById("comments");
  var submitButton = document.getElementById("submissionSubmit");

  function open(subject, id, link, comments) {
    title.textContent = "Submit: " + (subject || "assignment");
    idField.value = id;
    linkField.value = link || "";
    commentsField.value = comments || "";
    modal.hidden = false;
    modal.classList.add("is-open");
    linkField.focus();
  }

  function close() {
    modal.classList.remove("is-open");
    modal.hidden = true;
    form.reset();
  }

  document.querySelectorAll("[data-open-submission]").forEach(function (button) {
    button.addEventListener("click", function () {
      open(button.dataset.subject, button.dataset.openSubmission, button.dataset.link, button.dataset.comments);
    });
  });
  modal.querySelectorAll("[data-close-modal]").forEach(function (button) {
    button.addEventListener("click", close);
  });
  modal.addEventListener("click", function (event) {
    if (event.target === modal) close();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !modal.hidden) close();
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var link = linkField.value.trim();
    if (!/^https?:\/\//i.test(link)) {
      window.cbToast("Enter a valid link that starts with http:// or https://", "error");
      linkField.focus();
      return;
    }
    submitButton.disabled = true;
    window.cbFetchJSON("/submit_assignment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignment_id: idField.value,
        drive_link: link,
        comments: commentsField.value.trim()
      })
    }).then(function (result) {
      submitButton.disabled = false;
      if (!result.ok) {
        window.cbToast(result.data.error || "The submission failed. Try again.", "error");
        return;
      }
      window.cbToast("Assignment submitted successfully.", "success");
      close();
      window.setTimeout(function () { window.location.reload(); }, 600);
    }).catch(function () {
      submitButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });
})();
