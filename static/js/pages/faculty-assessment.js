(function () {
  "use strict";
  var wrap = document.getElementById("testCases");
  var addButton = document.getElementById("addTestCase");
  var form = document.getElementById("assessmentForm");
  if (!wrap || !addButton || !form) return;
  var MAX_CASES = 10;
  var counter = 0;

  function addCase(inputValue, outputValue) {
    if (wrap.children.length >= MAX_CASES) {
      window.cbToast("A maximum of " + MAX_CASES + " test cases is allowed.", "error");
      return;
    }
    counter += 1;
    var number = wrap.children.length + 1;
    var card = document.createElement("div");
    card.className = "test-case-card";
    var head = document.createElement("div");
    head.className = "flex items-center justify-between gap-2";
    var label = document.createElement("strong");
    label.textContent = "Test case " + number;
    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-ghost btn-sm";
    remove.textContent = "Remove";
    remove.addEventListener("click", function () {
      if (wrap.children.length <= 1) {
        window.cbToast("Keep at least one test case.", "error");
        return;
      }
      card.remove();
      renumber();
    });
    head.append(label, remove);
    var row = document.createElement("div");
    row.className = "form-row";
    [["test_inputs[]", "Input", inputValue], ["test_outputs[]", "Expected output", outputValue]].forEach(function (spec) {
      var field = document.createElement("div");
      field.className = "form-field";
      var id = "case-" + spec[0].replace(/[^a-z]/g, "") + "-" + counter;
      var fieldLabel = document.createElement("label");
      fieldLabel.setAttribute("for", id);
      fieldLabel.textContent = spec[1];
      var textarea = document.createElement("textarea");
      textarea.id = id;
      textarea.name = spec[0];
      textarea.rows = 2;
      textarea.maxLength = 10000;
      textarea.placeholder = spec[1];
      textarea.value = spec[2] || "";
      field.append(fieldLabel, textarea);
      row.appendChild(field);
    });
    card.append(head, row);
    wrap.appendChild(card);
  }

  function renumber() {
    Array.prototype.forEach.call(wrap.children, function (card, index) {
      var strong = card.querySelector("strong");
      if (strong) strong.textContent = "Test case " + (index + 1);
    });
  }

  addButton.addEventListener("click", function () { addCase("", ""); });
  addCase("", "");

  form.addEventListener("submit", function (event) {
    if (!form.checkValidity()) {
      event.preventDefault();
      form.reportValidity();
      return;
    }
    var languages = form.querySelectorAll('input[name="languages[]"]:checked');
    if (!languages.length) {
      event.preventDefault();
      window.cbToast("Choose at least one allowed language.", "error");
      return;
    }
    var inputs = form.querySelectorAll('textarea[name="test_inputs[]"]');
    var outputs = form.querySelectorAll('textarea[name="test_outputs[]"]');
    for (var i = 0; i < inputs.length; i += 1) {
      if (!inputs[i].value.trim() || !outputs[i].value.trim()) {
        event.preventDefault();
        window.cbToast("Every test case needs both an input and an expected output.", "error");
        inputs[i].focus();
        return;
      }
    }
  });
})();
