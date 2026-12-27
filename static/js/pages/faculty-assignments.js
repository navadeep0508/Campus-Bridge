(function () {
  "use strict";
  var app = document.getElementById("facultyAssignmentsApp");
  if (!app) return;
  var facultyBranch = app.dataset.branch || "";

  var searchInput = document.getElementById("assignmentSearch");
  var semesterFilter = document.getElementById("semesterFilter");
  var listEl = document.getElementById("assignmentsList");
  var loadingEl = document.getElementById("assignmentsLoading");
  var emptyEl = document.getElementById("assignmentsEmpty");
  var emptyText = document.getElementById("assignmentsEmptyText");
  var newButton = document.getElementById("newAssignmentButton");
  var emptyCreate = document.getElementById("emptyCreateButton");

  var assignmentModal = document.getElementById("assignmentModal");
  var assignmentForm = document.getElementById("assignmentForm");
  var modalTitle = document.getElementById("assignmentModalTitle");
  var idField = document.getElementById("assignmentId");
  var subjectField = document.getElementById("assignmentSubject");
  var yearField = document.getElementById("assignmentYear");
  var branchField = document.getElementById("assignmentBranch");
  var deadlineField = document.getElementById("assignmentDeadline");
  var descriptionField = document.getElementById("assignmentDescription");
  var saveButton = document.getElementById("assignmentSave");

  var submissionsModal = document.getElementById("submissionsModal");
  var submissionsTitle = document.getElementById("submissionsModalTitle");
  var submissionsSummary = document.getElementById("submissionsSummary");
  var submissionsList = document.getElementById("submissionsList");

  var assignments = [];

  function openModal(modal) {
    modal.hidden = false;
    modal.classList.add("is-open");
  }
  function closeModal(modal) {
    modal.classList.remove("is-open");
    modal.hidden = true;
  }
  document.querySelectorAll(".modal-backdrop").forEach(function (modal) {
    modal.querySelectorAll("[data-close-modal]").forEach(function (button) {
      button.addEventListener("click", function () { closeModal(modal); });
    });
    modal.addEventListener("click", function (event) { if (event.target === modal) closeModal(modal); });
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    document.querySelectorAll(".modal-backdrop.is-open").forEach(closeModal);
  });

  function toInputValue(deadline) {
    if (!deadline) return "";
    var value = String(deadline).replace(" ", "T");
    return value.slice(0, 16);
  }

  function formatDeadline(deadline) {
    return deadline ? String(deadline).replace("T", " ").slice(0, 16) : "No deadline";
  }

  function openCreate() {
    idField.value = "";
    modalTitle.textContent = "New assignment";
    subjectField.value = "";
    yearField.value = "1";
    branchField.value = facultyBranch;
    deadlineField.value = "";
    descriptionField.value = "";
    openModal(assignmentModal);
    subjectField.focus();
  }

  function openEdit(assignment) {
    idField.value = assignment.id;
    modalTitle.textContent = "Edit assignment";
    subjectField.value = assignment.subject || "";
    yearField.value = String(assignment.year || "1");
    branchField.value = assignment.branch || facultyBranch;
    deadlineField.value = toInputValue(assignment.deadline);
    descriptionField.value = assignment.description || "";
    openModal(assignmentModal);
    subjectField.focus();
  }

  function openSubmissions(assignment) {
    submissionsTitle.textContent = "Submissions: " + (assignment.subject || "Assignment");
    submissionsSummary.textContent = "Loading submissions...";
    submissionsList.textContent = "";
    openModal(submissionsModal);
    window.cbFetchJSON("/get_assignment_submissions/" + encodeURIComponent(assignment.id), { method: "GET" }).then(function (result) {
      if (!result.ok) {
        submissionsSummary.textContent = result.data.error || "Submissions could not be loaded.";
        return;
      }
      var submissions = result.data.submissions || [];
      var total = Number(result.data.cohort_total || 0);
      var uniqueStudents = {};
      submissions.forEach(function (item) { uniqueStudents[String(item.roll_number)] = true; });
      var submittedCount = Object.keys(uniqueStudents).length;
      submissionsSummary.textContent = submittedCount + " of " + total + " students in this cohort submitted · " + submissions.length + " total submission" + (submissions.length === 1 ? "" : "s");
      if (!submissions.length) {
        var empty = document.createElement("p");
        empty.className = "text-muted";
        empty.textContent = "No student has submitted this assignment yet.";
        submissionsList.appendChild(empty);
        return;
      }
      submissions.forEach(function (item) {
        var card = document.createElement("article");
        card.className = "submission-card";
        var head = document.createElement("div");
        head.className = "flex items-center justify-between gap-2 flex-wrap";
        var who = document.createElement("strong");
        who.textContent = (item.name || "Student") + (item.roll_number ? " · " + item.roll_number : "");
        var when = document.createElement("span");
        when.className = "text-sm text-muted";
        when.textContent = item.created_at ? String(item.created_at).slice(0, 16).replace("T", " ") : "";
        head.append(who, when);
        var link = document.createElement("a");
        link.href = item.link;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "submission-link";
        link.textContent = item.link;
        card.append(head, link);
        if (item.comments) {
          var note = document.createElement("p");
          note.className = "text-sm text-muted";
          note.style.margin = ".35rem 0 0";
          note.textContent = "Note: " + item.comments;
          card.appendChild(note);
        }
        submissionsList.appendChild(card);
      });
    }).catch(function () {
      submissionsSummary.textContent = "Network error while loading submissions.";
    });
  }

  function card(assignment) {
    var panel = document.createElement("article");
    panel.className = "panel";
    var body = document.createElement("div");
    body.className = "panel-body";
    var row = document.createElement("div");
    row.className = "flex items-start justify-between gap-3 flex-wrap";
    var main = document.createElement("div");
    main.className = "item-main";
    var heading = document.createElement("h2");
    heading.style.fontSize = "1.15rem";
    heading.textContent = assignment.subject || "Assignment";
    main.appendChild(heading);
    var meta = document.createElement("div");
    meta.className = "meta-row";
    ["Semester " + assignment.year, assignment.branch, "Due " + formatDeadline(assignment.deadline)].forEach(function (text) {
      var span = document.createElement("span");
      span.textContent = text;
      meta.appendChild(span);
    });
    main.appendChild(meta);
    var desc = document.createElement("p");
    desc.className = "item-text";
    desc.textContent = assignment.description || "";
    main.appendChild(desc);
    var actions = document.createElement("div");
    actions.className = "item-actions";
    [
      ["Submit", "btn btn-primary", function () { openSubmissions(assignment); }],
      ["Edit", "btn btn-secondary", function () { openEdit(assignment); }],
      ["Delete", "btn btn-danger", function () { removeAssignment(assignment); }]
    ].forEach(function (spec) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = spec[1];
      button.textContent = spec[0];
      button.addEventListener("click", spec[2]);
      actions.appendChild(button);
    });
    row.append(main, actions);
    body.appendChild(row);
    panel.appendChild(body);
    return panel;
  }

  function removeAssignment(assignment) {
    if (!window.confirm("Delete \"" + (assignment.subject || "this assignment") + "\" and its submissions? This cannot be undone.")) return;
    window.cbFetchJSON("/faculty/assignments/" + encodeURIComponent(assignment.id), { method: "DELETE" }).then(function (result) {
      if (!result.ok) {
        window.cbToast(result.data.error || "The assignment could not be deleted.", "error");
        return;
      }
      window.cbToast("Assignment deleted.", "success");
      assignments = assignments.filter(function (item) { return String(item.id) !== String(assignment.id); });
      render();
    }).catch(function () {
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  }

  function render() {
    var query = searchInput.value.trim().toLowerCase();
    var semester = semesterFilter.value;
    var filtered = assignments.filter(function (item) {
      if (semester && String(item.year) !== semester) return false;
      if (!query) return true;
      return (item.subject || "").toLowerCase().indexOf(query) !== -1 || (item.description || "").toLowerCase().indexOf(query) !== -1 || (item.branch || "").toLowerCase().indexOf(query) !== -1;
    });
    listEl.textContent = "";
    loadingEl.hidden = true;
    if (!filtered.length) {
      emptyEl.hidden = false;
      listEl.hidden = true;
      emptyText.textContent = assignments.length
        ? "No assignments match your search or semester filter."
        : "Create your first assignment for your students.";
      emptyCreate.hidden = assignments.length > 0;
      return;
    }
    emptyEl.hidden = true;
    listEl.hidden = false;
    filtered.forEach(function (item) { listEl.appendChild(card(item)); });
  }

  function loadAssignments() {
    window.cbFetchJSON("/get_faculty_assignments", { method: "GET" }).then(function (result) {
      if (!result.ok) {
        loadingEl.hidden = true;
        emptyEl.hidden = false;
        emptyText.textContent = result.data.error || "Assignments could not be loaded.";
        emptyCreate.hidden = true;
        return;
      }
      assignments = result.data.assignments || [];
      render();
    }).catch(function () {
      loadingEl.hidden = true;
      emptyEl.hidden = false;
      emptyText.textContent = "Network error while loading assignments.";
      emptyCreate.hidden = true;
    });
  }

  newButton.addEventListener("click", openCreate);
  emptyCreate.addEventListener("click", openCreate);
  searchInput.addEventListener("input", render);
  semesterFilter.addEventListener("change", render);

  assignmentForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var subject = subjectField.value.trim();
    var branch = branchField.value.trim();
    var deadline = deadlineField.value;
    var description = descriptionField.value.trim();
    if (!subject || !branch || !deadline || !description) {
      window.cbToast("Fill in every field before saving.", "error");
      return;
    }
    var formData = new FormData();
    formData.append("subject", subject);
    formData.append("year", yearField.value);
    formData.append("branch", branch);
    formData.append("deadline", deadline);
    formData.append("description", description);
    var editing = idField.value;
    saveButton.disabled = true;
    window.cbFetchJSON(editing ? "/faculty/assignments/" + encodeURIComponent(editing) : "/faculty/assignments", {
      method: editing ? "PUT" : "POST",
      body: formData
    }).then(function (result) {
      saveButton.disabled = false;
      if (!result.ok) {
        window.cbToast(result.data.error || "The assignment could not be saved.", "error");
        return;
      }
      window.cbToast(editing ? "Assignment updated." : "Assignment created.", "success");
      closeModal(assignmentModal);
      loadAssignments();
    }).catch(function () {
      saveButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  loadAssignments();
})();
