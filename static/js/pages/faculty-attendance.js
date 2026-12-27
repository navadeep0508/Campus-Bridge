(function () {
  "use strict";
  var app = document.getElementById("facultyAttendanceApp");
  if (!app) return;

  var sectionSelect = document.getElementById("sectionSelect");
  var dateInput = document.getElementById("dateInput");
  var loadButton = document.getElementById("loadRosterButton");
  var rosterPanel = document.getElementById("rosterPanel");
  var emptyRoster = document.getElementById("emptyRoster");
  var rosterBody = document.getElementById("rosterBody");
  var rosterTitle = document.getElementById("rosterTitle");
  var rosterMeta = document.getElementById("rosterMeta");
  var summary = document.getElementById("attendanceSummary");
  var saveButton = document.getElementById("saveAttendance");
  var students = [];

  function today() {
    var now = new Date();
    var month = String(now.getMonth() + 1).padStart(2, "0");
    var day = String(now.getDate()).padStart(2, "0");
    return now.getFullYear() + "-" + month + "-" + day;
  }
  dateInput.value = today();
  dateInput.max = today();

  window.cbFetchJSON("/get_sections", { method: "GET" }).then(function (result) {
    sectionSelect.textContent = "";
    if (!result.ok || !Array.isArray(result.data)) {
      var failed = document.createElement("option");
      failed.value = "";
      failed.textContent = "Sections could not be loaded";
      sectionSelect.appendChild(failed);
      return;
    }
    if (!result.data.length) {
      var none = document.createElement("option");
      none.value = "";
      none.textContent = "No sections assigned to you";
      sectionSelect.appendChild(none);
      return;
    }
    result.data.sort().forEach(function (section) {
      var option = document.createElement("option");
      option.value = section;
      option.textContent = "Section " + section;
      sectionSelect.appendChild(option);
    });
    sectionSelect.disabled = false;
  }).catch(function () {
    window.cbToast("Sections could not be loaded. Check your connection.", "error");
  });

  function updateSummary() {
    var present = rosterBody.querySelectorAll('input[type="radio"]:checked[value="present"]').length;
    var total = students.length;
    summary.textContent = total ? present + " present, " + (total - present) + " absent of " + total + " students" : "";
  }

  function renderRoster() {
    rosterBody.textContent = "";
    students.forEach(function (student) {
      var row = document.createElement("tr");
      var nameCell = document.createElement("td");
      nameCell.textContent = student.name || "Student";
      var rollCell = document.createElement("td");
      rollCell.textContent = student.roll_number || "—";
      var recordCell = document.createElement("td");
      recordCell.textContent = student.attendance || "0/0";

      var statusCell = document.createElement("td");
      var group = document.createElement("div");
      group.className = "attendance-toggle";
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", "Attendance for " + (student.name || "student"));
      [["present", "Present"], ["absent", "Absent"]].forEach(function (pair, index) {
        var label = document.createElement("label");
        label.className = "attendance-option";
        var radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "attendance-" + student.id;
        radio.value = pair[0];
        radio.checked = index === 0;
        radio.addEventListener("change", updateSummary);
        var text = document.createElement("span");
        text.textContent = pair[1];
        label.append(radio, text);
        group.appendChild(label);
      });
      statusCell.appendChild(group);
      row.append(nameCell, rollCell, recordCell, statusCell);
      rosterBody.appendChild(row);
    });
    updateSummary();
  }

  function loadRoster() {
    var section = sectionSelect.value;
    if (!section) {
      window.cbToast("Choose a section first.", "error");
      return;
    }
    loadButton.disabled = true;
    rosterPanel.hidden = true;
    emptyRoster.hidden = true;
    window.cbFetchJSON("/get_students?section=" + encodeURIComponent(section), { method: "GET" }).then(function (result) {
      loadButton.disabled = false;
      if (!result.ok || !Array.isArray(result.data)) {
        window.cbToast(result.data.error || "The roster could not be loaded.", "error");
        return;
      }
      students = result.data;
      rosterTitle.textContent = "Section " + section + " roster";
      rosterMeta.textContent = students.length + " student" + (students.length === 1 ? "" : "s") + " · " + dateInput.value;
      if (!students.length) { emptyRoster.hidden = false; return; }
      renderRoster();
      rosterPanel.hidden = false;
    }).catch(function () {
      loadButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  }

  loadButton.addEventListener("click", loadRoster);
  sectionSelect.addEventListener("change", function () {
    if (sectionSelect.value) loadRoster();
  });

  document.getElementById("allPresent").addEventListener("click", function () {
    rosterBody.querySelectorAll('input[type="radio"][value="present"]').forEach(function (r) { r.checked = true; });
    updateSummary();
  });
  document.getElementById("allAbsent").addEventListener("click", function () {
    rosterBody.querySelectorAll('input[type="radio"][value="absent"]').forEach(function (r) { r.checked = true; });
    updateSummary();
  });

  saveButton.addEventListener("click", function () {
    var section = sectionSelect.value;
    var date = dateInput.value;
    if (!section || !date) {
      window.cbToast("Choose a section and date.", "error");
      return;
    }
    if (!students.length) return;
    var attendance = students.map(function (student) {
      var checked = rosterBody.querySelector('input[name="attendance-' + student.id + '"]:checked');
      return { student_id: student.id, status: checked ? checked.value : "present" };
    });
    saveButton.disabled = true;
    window.cbFetchJSON("/mark_attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section: section, date: date, attendance: attendance })
    }).then(function (result) {
      saveButton.disabled = false;
      if (!result.ok) {
        window.cbToast(result.data.error || "Attendance could not be saved.", "error");
        return;
      }
      window.cbToast("Attendance saved for section " + section + " on " + date + ".", "success");
      loadRoster();
    }).catch(function () {
      saveButton.disabled = false;
      window.cbToast("Network error. Check your connection and try again.", "error");
    });
  });
})();
