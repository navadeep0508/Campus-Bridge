(function () {
  "use strict";
  var dataNode = document.getElementById("assessmentData");
  var app = document.getElementById("assessmentApp");
  if (!dataNode || !app) return;

  var assessments = [];
  try { assessments = JSON.parse(dataNode.textContent) || []; } catch (_) { assessments = []; }

  var list = document.getElementById("assessmentList");
  var workspace = document.getElementById("assessmentWorkspace");
  var header = document.getElementById("assessmentHeader");
  var stats = document.getElementById("assessmentStats");
  var editor = document.getElementById("editor");
  var language = document.getElementById("language");
  var customInput = document.getElementById("customInput");
  var output = document.getElementById("output");
  var results = document.getElementById("assessmentResults");
  var runButton = document.getElementById("runButton");
  var submitButton = document.getElementById("submitButton");
  var current = null;

  var languageIds = { python: "python", javascript: "javascript", java: "java", c: "c", cpp: "cpp" };
  var starters = {
    python: "# Write your code here\n",
    javascript: "// Write your code here\n",
    java: "public class Main {\n    public static void main(String[] args) {\n        \n    }\n}\n",
    c: "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n",
    cpp: "#include <iostream>\n\nint main() {\n    \n    return 0;\n}\n"
  };

  language.addEventListener("change", function () {
    if (!editor.value.trim() || Object.values(starters).indexOf(editor.value) !== -1) {
      editor.value = starters[language.value] || "";
    }
  });

  function setOutput(text, isError) {
    output.textContent = text;
    output.style.color = isError ? "#FECACA" : "";
  }

  function openAssessment(id) {
    current = assessments.find(function (item) { return String(item.id) === String(id); });
    if (!current) return;
    document.getElementById("problemTitle").textContent = current.title || "Assessment";
    document.getElementById("problemMeta").textContent = (current.points || 0) + " points · " + (current.difficulty || "medium");
    document.getElementById("problemDescription").textContent = current.description || "";
    document.getElementById("inputFormat").textContent = current.input_format || "Standard input";
    document.getElementById("outputFormat").textContent = current.output_format || "Standard output";

    var allowed = [];
    try { allowed = JSON.parse(current.allowed_languages || "[]"); } catch (_) { allowed = []; }
    Array.prototype.forEach.call(language.options, function (option) {
      option.hidden = allowed.length > 0 && allowed.indexOf(option.value) === -1;
      option.disabled = option.hidden;
    });
    var firstAllowed = Array.prototype.find.call(language.options, function (option) { return !option.disabled; });
    if (firstAllowed) language.value = firstAllowed.value;
    editor.value = starters[language.value] || "";
    setOutput("Ready when you are.", false);
    results.textContent = "";

    header.hidden = true;
    stats.hidden = true;
    list.hidden = true;
    workspace.hidden = false;
    editor.focus();
  }

  function closeWorkspace() {
    workspace.hidden = true;
    header.hidden = false;
    stats.hidden = false;
    list.hidden = false;
    current = null;
  }

  document.querySelectorAll("[data-open-assessment]").forEach(function (button) {
    button.addEventListener("click", function () { openAssessment(button.dataset.openAssessment); });
  });
  document.getElementById("closeAssessment").addEventListener("click", closeWorkspace);

  function setBusy(state) {
    runButton.disabled = state;
    submitButton.disabled = state;
  }

  runButton.addEventListener("click", function () {
    if (!editor.value.trim()) {
      setOutput("Write some code before running.", true);
      return;
    }
    setBusy(true);
    setOutput("Running...", false);
    results.textContent = "";
    window.cbFetchJSON("/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: editor.value, language: languageIds[language.value], input: customInput.value })
    }).then(function (result) {
      setBusy(false);
      if (!result.ok) {
        setOutput(result.data.error || "The code could not be run.", true);
        return;
      }
      var lines = [result.data.stdout || "(no standard output)"];
      if (result.data.stderr) lines.push("\nError output:\n" + result.data.stderr);
      var meta = [];
      if (result.data.status) meta.push(result.data.status);
      if (result.data.time) meta.push("Time: " + result.data.time + "s");
      if (result.data.memory) meta.push("Memory: " + result.data.memory + " KB");
      if (meta.length) lines.push("\n" + meta.join(" · "));
      setOutput(lines.join("\n"), false);
    }).catch(function () {
      setBusy(false);
      setOutput("Network error. Check your connection and try again.", true);
    });
  });

  submitButton.addEventListener("click", function () {
    if (!current) return;
    if (!editor.value.trim()) {
      setOutput("Write some code before submitting.", true);
      return;
    }
    setBusy(true);
    setOutput("Submitting solution...", false);
    results.textContent = "";
    window.cbFetchJSON("/submit_assessment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assessment_id: current.id, code: editor.value, language: languageIds[language.value] })
    }).then(function (result) {
      setBusy(false);
      if (!result.ok) {
        setOutput(result.data.error || "The submission failed.", true);
        return;
      }
      setOutput("Submission processed. Review the test results below.", false);
      (result.data.results || []).forEach(function (item, index) {
        var card = document.createElement("div");
        card.className = "test-result " + (item.passed ? "is-pass" : "is-fail");
        var head = document.createElement("div");
        head.className = "test-result-head";
        var name = document.createElement("span");
        name.textContent = "Test case " + (index + 1);
        var status = document.createElement("span");
        status.textContent = (item.passed ? "Passed" : "Failed") + " · " + (item.status || "Unknown");
        head.append(name, status);
        var listEl = document.createElement("dl");
        [["Input", item.input], ["Expected", item.expected], ["Actual", item.actual || "(no output)"]].forEach(function (pair) {
          var dt = document.createElement("dt");
          dt.textContent = pair[0];
          var dd = document.createElement("dd");
          dd.textContent = pair[1];
          listEl.append(dt, dd);
        });
        card.append(head, listEl);
        results.appendChild(card);
      });
      var banner = document.createElement("div");
      banner.className = "alert mt-3 " + (result.data.all_passed ? "alert-success" : "alert-error");
      if (result.data.all_passed) {
        banner.textContent = result.data.already_solved
          ? "All test cases passed. You solved this assessment before, so no new points were added."
          : "All test cases passed. You earned " + result.data.points_earned + " points.";
      } else {
        banner.textContent = "Some test cases failed. Fix the code and submit again.";
      }
      results.appendChild(banner);
    }).catch(function () {
      setBusy(false);
      setOutput("Network error. Check your connection and try again.", true);
    });
  });
})();
