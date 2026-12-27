(function () {
  "use strict";
  var root = document.getElementById("compilerApp");
  if (!root) return;

  var editor = document.getElementById("editor");
  var language = document.getElementById("language");
  var output = document.getElementById("output");
  var runButton = document.getElementById("run-button");
  var submitButton = document.getElementById("submit-button");
  var problemId = root.dataset.problemId;
  var testResults = document.getElementById("test-results");
  var testCasesResults = document.getElementById("test-cases-results");
  var finalResult = document.getElementById("final-result");
  var customInput = document.getElementById("custom-input");

  var starters = {
    python: "# Write your code here\n",
    javascript: "// Write your code here\n",
    java: "public class Main {\n    public static void main(String[] args) {\n        \n    }\n}\n",
    c: "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n",
    cpp: "#include <iostream>\n\nint main() {\n    \n    return 0;\n}\n"
  };
  var starter = starters[language.value] || "";
  if (editor.value === starters.python) editor.value = starter;

  language.addEventListener("change", function () {
    if (!editor.value.trim() || Object.values(starters).indexOf(editor.value) !== -1) {
      editor.value = starters[language.value] || "";
    }
  });

  function setOutput(text, isError) {
    output.textContent = text;
    output.style.color = isError ? "#FECACA" : "";
  }

  function busy(state) {
    runButton.disabled = state;
    if (submitButton) submitButton.disabled = state;
  }

  function describeOutput(data) {
    var lines = [];
    lines.push(data.stdout ? data.stdout : "(no standard output)");
    if (data.stderr) lines.push("\nError output:\n" + data.stderr);
    var meta = [];
    if (data.status) meta.push(data.status);
    if (data.time) meta.push("Time: " + data.time + "s");
    if (data.memory) meta.push("Memory: " + data.memory + " KB");
    if (meta.length) lines.push("\n" + meta.join(" · "));
    return lines.join("\n");
  }

  runButton.addEventListener("click", function () {
    if (!editor.value.trim()) {
      setOutput("Write some code before running.", true);
      return;
    }
    busy(true);
    setOutput("Running...", false);
    window.cbFetchJSON("/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: editor.value,
        language: language.value,
        input: customInput ? customInput.value : ""
      })
    }).then(function (result) {
      busy(false);
      if (!result.ok) {
        setOutput(result.data.error || "The code could not be run.", true);
        return;
      }
      setOutput(describeOutput(result.data), false);
    }).catch(function () {
      busy(false);
      setOutput("Network error. Check your connection and try again.", true);
    });
  });

  function renderTestResults(data) {
    testResults.hidden = false;
    testCasesResults.textContent = "";
    data.results.forEach(function (item, index) {
      var card = document.createElement("div");
      card.className = "test-result " + (item.passed ? "is-pass" : "is-fail");
      var head = document.createElement("div");
      head.className = "test-result-head";
      var name = document.createElement("span");
      name.textContent = "Test case " + (index + 1);
      var status = document.createElement("span");
      status.textContent = (item.passed ? "Passed" : "Failed") + " · " + (item.status || "Unknown");
      head.append(name, status);
      var list = document.createElement("dl");
      [["Input", item.input], ["Expected", item.expected], ["Actual", item.actual || "(no output)"]].forEach(function (pair) {
        var dt = document.createElement("dt");
        dt.textContent = pair[0];
        var dd = document.createElement("dd");
        dd.textContent = pair[1];
        list.append(dt, dd);
      });
      card.append(head, list);
      testCasesResults.appendChild(card);
    });
    finalResult.textContent = "";
    var banner = document.createElement("div");
    banner.className = "alert " + (data.all_passed ? "alert-success" : "alert-error");
    if (data.all_passed) {
      banner.textContent = data.already_solved
        ? "All test cases passed. You solved this challenge before, so no new points were added."
        : "All test cases passed. You earned " + data.points_earned + " points.";
    } else {
      banner.textContent = "Some test cases failed. Fix the code and submit again.";
    }
    finalResult.appendChild(banner);
  }

  if (submitButton) {
    submitButton.addEventListener("click", function () {
      if (!editor.value.trim()) {
        setOutput("Write some code before submitting.", true);
        return;
      }
      busy(true);
      setOutput("Submitting solution...", false);
      window.cbFetchJSON("/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problem_id: Number(problemId),
          code: editor.value,
          language_id: { python: 71, javascript: 63, java: 62, c: 50, cpp: 54 }[language.value]
        })
      }).then(function (result) {
        busy(false);
        if (!result.ok) {
          setOutput(result.data.error || "The submission failed.", true);
          return;
        }
        setOutput("Submission processed. Review the test results below.", false);
        renderTestResults(result.data);
      }).catch(function () {
        busy(false);
        setOutput("Network error. Check your connection and try again.", true);
      });
    });
  }
})();
