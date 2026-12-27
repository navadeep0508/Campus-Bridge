(function () {
  "use strict";
  var app = document.getElementById("adminPeopleApp");
  var dataNode = document.getElementById("peopleData");
  if (!app || !dataNode) return;

  var kind = app.dataset.kind === "faculty" ? "faculty" : "student";
  var isFaculty = kind === "faculty";
  var people = [];
  try { people = JSON.parse(dataNode.textContent) || []; } catch (_) { people = []; }

  var body = document.getElementById("peopleBody");
  var empty = document.getElementById("peopleEmpty");
  var search = document.getElementById("peopleSearch");
  var semesterFilter = document.getElementById("peopleSemester");
  var addButton = document.getElementById("addPersonButton");
  var modal = document.getElementById("personModal");
  var modalTitle = document.getElementById("personModalTitle");
  var form = document.getElementById("personForm");

  var fields = isFaculty
    ? [
        { name: "name", label: "Full name", type: "text", required: true },
        { name: "email", label: "Email", type: "email", required: true },
        { name: "roll_number", label: "Faculty ID", type: "text", required: true },
        { name: "branch", label: "Department", type: "text", required: true },
        { name: "subject", label: "Subject", type: "text", required: true },
        { name: "sections", label: "Sections (comma separated)", type: "text", required: true, placeholder: "A, B" }
      ]
    : [
        { name: "name", label: "Full name", type: "text", required: true },
        { name: "email", label: "Email", type: "email", required: true },
        { name: "roll_number", label: "Roll number", type: "text", required: true },
        { name: "branch", label: "Department", type: "text", required: true },
        { name: "section", label: "Section", type: "text", required: true },
        { name: "semester", label: "Semester", type: "select", required: true, options: ["1", "2", "3", "4", "5", "6", "7", "8"] }
      ];

  var editingId = null;
  var iconMap = {
    "user-plus": '<i data-lucide="user-plus" aria-hidden="true"></i> Add ' + kind,
    "save": '<i data-lucide="save" aria-hidden="true"></i> Save changes'
  };

  function cell(text, strong) {
    var td = document.createElement("td");
    if (strong) {
      var el = document.createElement("strong");
      el.textContent = text;
      td.appendChild(el);
    } else {
      td.textContent = text;
    }
    return td;
  }

  function matches(person, query) {
    if (!query) return true;
    var haystack = [person.name, person.email, person.roll_number, person.branch, person.section, person.subject].join(" ").toLowerCase();
    return haystack.indexOf(query) !== -1;
  }

  function render() {
    var query = search.value.trim().toLowerCase();
    var semester = semesterFilter ? semesterFilter.value : "";
    var filtered = people.filter(function (person) {
      if (semester && String(person.semester) !== semester) return false;
      return matches(person, query);
    });
    body.textContent = "";
    if (!filtered.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    filtered.forEach(function (person) {
      var row = document.createElement("tr");
      if (isFaculty) {
        row.append(
          cell(person.name || "—", true),
          cell(person.email || "—"),
          cell(person.roll_number || "—"),
          cell(person.branch || "—"),
          cell(person.subject || "—"),
          cell((person.sections || []).join(", ") || "—")
        );
      } else {
        var attendance = person.attendance || { attended: 0, total: 0, percentage: 0 };
        row.append(
          cell(person.name || "—", true),
          cell(person.roll_number || "—"),
          cell(person.email || "—"),
          cell(person.branch || "—"),
          cell(person.section || "—"),
          cell(String(person.semester || "—")),
          cell(attendance.total ? attendance.percentage + "% (" + attendance.attended + "/" + attendance.total + ")" : "No records")
        );
      }
      var actions = document.createElement("td");
      var wrap = document.createElement("div");
      wrap.className = "row-actions";
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-sm";
      edit.textContent = "Edit";
      edit.addEventListener("click", function () { openForm(person); });
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-danger btn-sm";
      remove.textContent = "Delete";
      remove.addEventListener("click", function () { removePerson(person); });
      wrap.append(edit, remove);
      actions.appendChild(wrap);
      row.appendChild(actions);
      body.appendChild(row);
    });
  }

  function fieldId(name) { return "person-" + name; }

  function openForm(person) {
    editingId = person ? person.id : null;
    modalTitle.textContent = person ? ("Edit " + kind) : ("Add " + kind);
    form.textContent = "";
    fields.forEach(function (field) {
      var wrap = document.createElement("div");
      wrap.className = "form-field";
      var label = document.createElement("label");
      label.setAttribute("for", fieldId(field.name));
      label.textContent = field.label;
      wrap.appendChild(label);
      var control;
      if (field.type === "select") {
        control = document.createElement("select");
        control.className = "select";
        field.options.forEach(function (optionValue) {
          var option = document.createElement("option");
          option.value = optionValue;
          option.textContent = "Semester " + optionValue;
          control.appendChild(option);
        });
        control.value = person && person.semester ? String(person.semester) : "1";
      } else {
        control = document.createElement("input");
        control.type = field.type;
        if (field.placeholder) control.placeholder = field.placeholder;
        if (person) {
          var value = person[field.name];
          control.value = Array.isArray(value) ? value.join(", ") : (value == null ? "" : String(value));
        }
      }
      control.id = fieldId(field.name);
      control.name = field.name;
      if (field.required) control.required = true;
      wrap.appendChild(control);
      form.appendChild(wrap);
    });

    if (!person) {
      var passwordWrap = document.createElement("div");
      passwordWrap.className = "form-field";
      var passwordLabel = document.createElement("label");
      passwordLabel.setAttribute("for", "person-password");
      passwordLabel.textContent = "Temporary password";
      var password = document.createElement("input");
      password.type = "password";
      password.id = "person-password";
      password.name = "password";
      password.minLength = 12;
      password.maxLength = 72;
      password.autocomplete = "new-password";
      password.required = true;
      var hint = document.createElement("small");
      hint.className = "field-hint";
      hint.textContent = "12 to 72 bytes. Share it with the account holder through a secure channel.";
      passwordWrap.append(passwordLabel, password, hint);
      form.appendChild(passwordWrap);
    }

    var actions = document.createElement("div");
    actions.className = "form-actions";
    var save = document.createElement("button");
    save.type = "submit";
    save.className = "btn btn-primary";
    save.innerHTML = person ? iconMap.save : iconMap["user-plus"];
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-ghost";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", closeForm);
    actions.append(save, cancel);
    form.appendChild(actions);

    if (window.lucide && window.lucide.createIcons) {
      try { window.lucide.createIcons(); } catch (_) { /* icons are decorative */ }
    }
    modal.hidden = false;
    modal.classList.add("is-open");
    var first = form.querySelector("input, select");
    if (first) first.focus();
  }

  function closeForm() {
    modal.classList.remove("is-open");
    modal.hidden = true;
    editingId = null;
  }

  function removePerson(person) {
    var label = person.name || (kind + " account");
    if (!window.confirm("Delete " + label + "? Related records (attendance, submissions, and rooms) are removed too. This cannot be undone.")) return;
    var url = "/delete_" + kind + "/" + encodeURIComponent(person.id);
    window.cbFetchJSON(url, { method: "DELETE" }).then(function (result) {
      if (!result.ok || result.data.success === false) {
        window.cbToast(result.data.message || "The account could not be deleted.", "error");
        return;
      }
      window.cbToast(result.data.message || "Account deleted.", "success");
      window.setTimeout(function () { window.location.reload(); }, 500);
    }).catch(function () {
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var payload = {};
    var missing = false;
    form.querySelectorAll("input, select").forEach(function (control) {
      if (!control.name) return;
      var value = control.value.trim ? control.value.trim() : control.value;
      if (control.required && !value) missing = true;
      payload[control.name] = value;
    });
    if (missing) {
      window.cbToast("Fill in every required field.", "error");
      return;
    }
    if (!editingId && payload.password && payload.password.length < 12) {
      window.cbToast("The temporary password must be at least 12 characters.", "error");
      return;
    }
    var url;
    var method;
    if (editingId) {
      delete payload.password;
      url = "/edit_" + kind + "/" + encodeURIComponent(editingId);
      method = "PUT";
    } else {
      url = "/add_" + kind;
      method = "POST";
    }
    var submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    window.cbFetchJSON(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (result) {
      if (submit) submit.disabled = false;
      if (!result.ok || result.data.success === false) {
        window.cbToast(result.data.message || "The account could not be saved.", "error");
        return;
      }
      window.cbToast(result.data.message || "Saved.", "success");
      closeForm();
      window.setTimeout(function () { window.location.reload(); }, 500);
    }).catch(function () {
      if (submit) submit.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });

  modal.querySelectorAll("[data-close-modal]").forEach(function (button) {
    button.addEventListener("click", closeForm);
  });
  modal.addEventListener("click", function (event) { if (event.target === modal) closeForm(); });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !modal.hidden) closeForm();
  });

  addButton.addEventListener("click", function () { openForm(null); });
  search.addEventListener("input", render);
  if (semesterFilter) semesterFilter.addEventListener("change", render);
  render();
})();
