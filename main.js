// =====================================================================
// main.js - jembatan panel HTML <-> Illustrator (hostscript.jsx)
// Memakai bridge bawaan CEP: window.__adobe_cep__.evalScript()
// =====================================================================

function callHost(script, cb) {
  if (!window.__adobe_cep__) {
    setStatus("Bridge CEP tidak ditemukan. Jalankan panel ini di dalam Illustrator.", "warn");
    return;
  }
  window.__adobe_cep__.evalScript(script, function (result) {
    if (cb) cb(result);
  });
}

function setStatus(msg, type) {
  var el = document.getElementById("status");
  el.textContent = msg;
  el.className = "status" + (type ? " " + type : "");
}

// ---------- KELOLA TEMPLATE (HAPUS DARI DAFTAR PANEL) ----------
//
// "Hapus" di sini TIDAK memanggil Illustrator sama sekali - ini murni
// menyembunyikan nama preset dari daftar yang ditampilkan panel (dropdown
// & checklist), disimpan di localStorage supaya nempel walau Illustrator
// ditutup-buka lagi. Preset asli di Illustrator (bawaan maupun custom)
// tidak pernah disentuh/dihapus - panel ini cuma menyaring tampilannya.

var TRACE_HIDDEN_KEY = "panelGambarClaude_hiddenTracePresets";
var ALL_TRACE_PRESETS = []; // daftar mentah lengkap, hasil terakhir dari hostscript

function loadHiddenPresets() {
  try {
    var raw = window.localStorage.getItem(TRACE_HIDDEN_KEY);
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function saveHiddenPresets(arr) {
  try {
    window.localStorage.setItem(TRACE_HIDDEN_KEY, JSON.stringify(arr));
  } catch (e) {
    // localStorage tidak tersedia di lingkungan ini - fitur hapus tetap
    // jalan untuk sesi berjalan saja, tapi tidak tersimpan permanen.
  }
}

function isNameInList(name, list) {
  for (var i = 0; i < list.length; i++) if (list[i] === name) return true;
  return false;
}

function buildPresetCheckList(containerEl, names) {
  containerEl.innerHTML = "";
  if (!names.length) {
    var empty = document.createElement("div");
    empty.className = "preset-check-empty";
    empty.textContent = "(kosong)";
    containerEl.appendChild(empty);
    return;
  }
  names.forEach(function (name) {
    var row = document.createElement("label");
    row.className = "preset-check-row";

    var chk = document.createElement("input");
    chk.type = "checkbox";
    chk.dataset.name = name;

    var span = document.createElement("span");
    span.textContent = name;

    row.appendChild(chk);
    row.appendChild(span);
    containerEl.appendChild(row);
  });
}

function getCheckedNames(containerEl) {
  var boxes = containerEl.querySelectorAll('input[type="checkbox"]:checked');
  var names = [];
  boxes.forEach(function (b) { names.push(b.dataset.name); });
  return names;
}

function setAllChecked(containerEl, checked) {
  var boxes = containerEl.querySelectorAll('input[type="checkbox"]');
  boxes.forEach(function (b) { b.checked = checked; });
}

// Menggambar ulang dropdown "presetSelect" + checklist template aktif,
// berdasarkan ALL_TRACE_PRESETS dikurangi daftar yang sudah disembunyikan.
function renderPresetUI() {
  var hidden = loadHiddenPresets();

  var activeNames = ALL_TRACE_PRESETS.filter(function (name) {
    return !isNameInList(name, hidden);
  });

  // Dropdown untuk "Terapkan ke Seleksi" - coba pertahankan pilihan lama
  // kalau masih ada di daftar aktif.
  var select = document.getElementById("presetSelect");
  var prevValue = select.value;
  select.innerHTML = "";
  activeNames.forEach(function (name) {
    var opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  });
  if (activeNames.length) {
    select.value = isNameInList(prevValue, activeNames) ? prevValue : activeNames[0];
  }

  buildPresetCheckList(document.getElementById("activePresetList"), activeNames);
  document.getElementById("activeCountHint").textContent = activeNames.length;
}

function initTraceManagePanel() {
  var toggleBtn = document.getElementById("btnToggleManage");
  var arrow = document.getElementById("toggleManageArrow");
  var box = document.getElementById("manageBox");

  toggleBtn.addEventListener("click", function () {
    var willShow = box.hasAttribute("hidden");
    if (willShow) box.removeAttribute("hidden"); else box.setAttribute("hidden", "");
    arrow.innerHTML = willShow ? "&#9662;" : "&#9656;";
  });

  document.getElementById("btnSelectAllActive").addEventListener("click", function () {
    setAllChecked(document.getElementById("activePresetList"), true);
  });
  document.getElementById("btnClearAllActive").addEventListener("click", function () {
    setAllChecked(document.getElementById("activePresetList"), false);
  });

  document.getElementById("btnDeleteSelected").addEventListener("click", function () {
    var toDelete = getCheckedNames(document.getElementById("activePresetList"));
    if (!toDelete.length) {
      setStatus("Centang dulu template yang mau dihapus dari daftar.", "warn");
      return;
    }
    var ok = window.confirm(
      "Sembunyikan " + toDelete.length + " template terpilih dari daftar panel? " +
      "Preset asli di Illustrator tidak akan berubah, tapi di panel ini tidak akan ditampilkan lagi."
    );
    if (!ok) return;

    var hidden = loadHiddenPresets();
    toDelete.forEach(function (name) {
      if (!isNameInList(name, hidden)) hidden.push(name);
    });
    saveHiddenPresets(hidden);
    renderPresetUI();
    setStatus(toDelete.length + " template disembunyikan dari daftar.", "ok");
  });
}

function refreshPresets() {
  callHost("getTracingPresetsJSON()", function (result) {
    // Kalau evalScript gagal total (fungsi tidak ditemukan / error di
    // hostscript.jsx), CEP biasanya mengembalikan string ini persis:
    if (!result || result.indexOf("EvalScript error") !== -1) {
      setStatus("GAGAL memanggil hostscript.jsx (hasil: " + result + "). File kemungkinan belum ter-update atau ada error di dalamnya.", "warn");
      return;
    }

    var list = result.split("~~").filter(function (x) { return x && x.length > 0; });

    if (!list.length) {
      setStatus("Tidak ada preset trace ditemukan. (hasil mentah: '" + result + "')", "warn");
      return;
    }

    ALL_TRACE_PRESETS = list;
    renderPresetUI();

    var hiddenCount = loadHiddenPresets().length;
    var msg = "Daftar preset dimuat (" + list.length + " total";
    if (hiddenCount > 0) msg += ", " + hiddenCount + " disembunyikan";
    msg += ").";
    setStatus(msg);
  });
}

function initTracePanel() {
  initTraceManagePanel();
  refreshPresets();
  document.getElementById("btnRefreshPresets").addEventListener("click", refreshPresets);

  document.getElementById("btnTrace").addEventListener("click", function () {
    var select = document.getElementById("presetSelect");
    var preset = select.value;
    if (!preset) { setStatus("Pilih preset trace dulu.", "warn"); return; }
    var expand = document.getElementById("chkExpand").checked;
    var script = "doTrace(" + JSON.stringify(preset) + ", " + expand + ")";
    callHost(script, function (result) { setStatus(result, "ok"); });
  });
}

function initAlignPanel() {
  var buttons = document.querySelectorAll(".align-btn");
  buttons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var mode = btn.getAttribute("data-mode");
      callHost("doAlign(" + JSON.stringify(mode) + ")", function (result) {
        setStatus(result, "ok");
      });
    });
  });
}

// ---------- BUAT PATTERN DARI OBJEK ----------

// Setiap template berisi "cells" (dipakai untuk gambar preview 2x2 di
// panel saja - segitiga kecil yang di-mirror/rotate sesuai aturan
// template, biar arahnya kelihatan) - PERSIS cocok dengan logika nyata
// yang dijalankan hostscript.jsx lewat getPatternCellTransform() untuk
// pola checkerboard 2x2. Template "brick" pakai preview kustom sendiri
// (lihat buildBrickPreview) karena bentuknya beda (offset baris, bukan
// mirror/rotate).
var PATTERN_TEMPLATES = [
  {
    id: "grid",
    label: "Grid Lurus",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false }
    ]
  },
  {
    id: "mirror-h",
    label: "Cermin Horizontal",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: true, flipY: false },
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: true, flipY: false }
    ]
  },
  {
    id: "mirror-v",
    label: "Cermin Vertikal",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: true },
      { rotate: 0, flipX: false, flipY: true }
    ]
  },
  {
    id: "mirror-4",
    label: "Cermin 4 Arah",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 0, flipX: true, flipY: false },
      { rotate: 0, flipX: false, flipY: true },
      { rotate: 0, flipX: true, flipY: true }
    ]
  },
  {
    id: "rotate-90",
    label: "Rotasi 90\u00B0 Berselang",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 90, flipX: false, flipY: false },
      { rotate: 90, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false }
    ]
  },
  {
    id: "rotate-180",
    label: "Rotasi 180\u00B0 Berselang",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 180, flipX: false, flipY: false },
      { rotate: 180, flipX: false, flipY: false },
      { rotate: 0, flipX: false, flipY: false }
    ]
  },
  {
    id: "rotate-random",
    label: "Rotasi Acak",
    cells: [
      { rotate: 0, flipX: false, flipY: false },
      { rotate: 90, flipX: false, flipY: false },
      { rotate: 270, flipX: false, flipY: false },
      { rotate: 180, flipX: false, flipY: false }
    ]
  },
  {
    id: "brick",
    label: "Susun Bata (Offset)",
    custom: "brick"
  }
];

var selectedPatternTplBtn = null;
var selectedPatternMode = "grid";

function selectPatternTemplate(id, btnEl) {
  if (selectedPatternTplBtn) selectedPatternTplBtn.classList.remove("active");
  selectedPatternTplBtn = btnEl || null;
  if (selectedPatternTplBtn) selectedPatternTplBtn.classList.add("active");
  selectedPatternMode = id;
}

function buildPatternPreviewCell(cellDef) {
  var cell = document.createElement("span");
  cell.className = "pattern-tpl-cell";
  var t = [];
  if (cellDef.flipX) t.push("scaleX(-1)");
  if (cellDef.flipY) t.push("scaleY(-1)");
  if (cellDef.rotate) t.push("rotate(" + cellDef.rotate + "deg)");
  if (t.length) cell.style.transform = t.join(" ");
  return cell;
}

function buildBrickPreview() {
  var wrap = document.createElement("div");
  wrap.className = "pattern-tpl-preview-brick";
  var shiftPattern = [false, true, false];
  shiftPattern.forEach(function (shift) {
    var row = document.createElement("div");
    row.className = "pattern-brick-row" + (shift ? " shift" : "");
    for (var i = 0; i < 3; i++) {
      row.appendChild(document.createElement("span")).className = "pattern-brick";
    }
    wrap.appendChild(row);
  });
  return wrap;
}

function buildPatternTemplates() {
  var container = document.getElementById("patternTplList");
  container.innerHTML = "";

  PATTERN_TEMPLATES.forEach(function (tpl) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pattern-tpl";
    btn.dataset.id = tpl.id;

    var preview = (tpl.custom === "brick")
      ? buildBrickPreview()
      : (function () {
          var p = document.createElement("div");
          p.className = "pattern-tpl-preview";
          tpl.cells.forEach(function (cellDef) {
            p.appendChild(buildPatternPreviewCell(cellDef));
          });
          return p;
        })();

    var label = document.createElement("div");
    label.className = "pattern-tpl-label";
    label.textContent = tpl.label;

    btn.appendChild(preview);
    btn.appendChild(label);
    btn.addEventListener("click", function () {
      selectPatternTemplate(tpl.id, btn);
    });

    container.appendChild(btn);
  });
}

function initPatternPanel() {
  buildPatternTemplates();

  var defaultBtn = document.querySelector('.pattern-tpl[data-id="grid"]');
  selectPatternTemplate("grid", defaultBtn);

  // Mode ukuran: "auto" (isi artboard) atau "original" (ukuran objek asli)
  var sizeSegs = document.querySelectorAll("#patSizeMode .segment");
  var rowsInput = document.getElementById("patRows");
  var marginWrap = document.getElementById("patMarginWrap");
  var sizeHint = document.getElementById("patSizeHint");

  function applySizeModeUI() {
    var active = document.querySelector("#patSizeMode .segment.active");
    var mode = (active && active.getAttribute("data-value")) || "auto";
    var isAuto = (mode === "auto");
    rowsInput.disabled = isAuto;
    rowsInput.title = isAuto ? "Baris dihitung otomatis dari tinggi artboard" : "";
    marginWrap.style.opacity = isAuto ? "1" : "0.45";
    document.getElementById("patMargin").disabled = !isAuto;
    sizeHint.textContent = isAuto
      ? "Cukup tentukan jumlah kolom \u2013 ukuran ubin & jumlah baris dihitung otomatis supaya pas di artboard, seberapapun besar objek/grup yang dipilih."
      : "Ukuran ubin = ukuran objek asli x skala. Kolom & baris diatur manual.";
  }

  sizeSegs.forEach(function (seg) {
    seg.addEventListener("click", function () {
      sizeSegs.forEach(function (s) { s.classList.remove("active"); });
      seg.classList.add("active");
      applySizeModeUI();
    });
  });
  applySizeModeUI();

  document.getElementById("btnPatternApply").addEventListener("click", function () {
    var cols = parseInt(document.getElementById("patCols").value, 10) || 1;
    var rows = parseInt(document.getElementById("patRows").value, 10) || 1;

    var gutter = parseFloat(document.getElementById("patGutter").value);
    if (isNaN(gutter)) gutter = 0;

    var margin = parseFloat(document.getElementById("patMargin").value);
    if (isNaN(margin)) margin = 0;

    var scale = parseFloat(document.getElementById("patScale").value);
    if (isNaN(scale) || scale <= 0) scale = 100;

    var activeSize = document.querySelector("#patSizeMode .segment.active");
    var sizeMode = (activeSize && activeSize.getAttribute("data-value")) || "auto";

    var script = "doPattern(" + rows + ", " + cols + ", " + gutter + ", " + scale + ", " +
      JSON.stringify(selectedPatternMode) + ", " + JSON.stringify(sizeMode) + ", " + margin + ")";

    callHost(script, function (result) {
      setStatus(result, "ok");
    });
  });
}

// ---------- SUSUN GRID KE ARTBOARD ----------

// Daftar template grid siap pakai (kolom x baris). Ditambah lebih banyak
// pilihan dibanding contoh referensi supaya lebih fleksibel; kalau butuh
// ukuran lain, tinggal ketik manual di kotak Kolom/Baris.
var GRID_TEMPLATES = [
  { cols: 2, rows: 1 }, { cols: 1, rows: 2 },
  { cols: 3, rows: 1 }, { cols: 1, rows: 3 },
  { cols: 2, rows: 2 },
  { cols: 4, rows: 1 }, { cols: 1, rows: 4 },
  { cols: 3, rows: 2 }, { cols: 2, rows: 3 },
  { cols: 4, rows: 2 }, { cols: 2, rows: 4 },
  { cols: 3, rows: 3 },
  { cols: 4, rows: 3 }, { cols: 3, rows: 4 },
  { cols: 4, rows: 4 }
];

var selectedGridTplBtn = null;

function selectGridTemplate(cols, rows, btnEl) {
  if (selectedGridTplBtn) selectedGridTplBtn.classList.remove("active");
  selectedGridTplBtn = btnEl || null;
  if (selectedGridTplBtn) selectedGridTplBtn.classList.add("active");
  document.getElementById("gridCols").value = cols;
  document.getElementById("gridRows").value = rows;
}

function buildGridTemplates() {
  var container = document.getElementById("gridTplList");
  container.innerHTML = "";

  GRID_TEMPLATES.forEach(function (tpl) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "grid-tpl";
    btn.dataset.cols = tpl.cols;
    btn.dataset.rows = tpl.rows;

    var preview = document.createElement("div");
    preview.className = "grid-tpl-preview";
    preview.style.gridTemplateColumns = "repeat(" + tpl.cols + ", 1fr)";
    preview.style.gridTemplateRows = "repeat(" + tpl.rows + ", 1fr)";
    for (var c = 0; c < tpl.cols * tpl.rows; c++) {
      preview.appendChild(document.createElement("span"));
    }

    var label = document.createElement("div");
    label.className = "grid-tpl-label";
    label.textContent = tpl.cols + "\u00D7" + tpl.rows + " (" + (tpl.cols * tpl.rows) + ")";

    btn.appendChild(preview);
    btn.appendChild(label);
    btn.addEventListener("click", function () {
      selectGridTemplate(tpl.cols, tpl.rows, btn);
    });

    container.appendChild(btn);
  });
}

function initGridPanel() {
  buildGridTemplates();

  var defaultBtn = document.querySelector('.grid-tpl[data-cols="2"][data-rows="2"]');
  selectGridTemplate(2, 2, defaultBtn);

  ["gridCols", "gridRows"].forEach(function (id) {
    document.getElementById(id).addEventListener("input", function () {
      if (selectedGridTplBtn) {
        selectedGridTplBtn.classList.remove("active");
        selectedGridTplBtn = null;
      }
    });
  });

  var segments = document.querySelectorAll("#gridFitMode .segment");
  segments.forEach(function (seg) {
    seg.addEventListener("click", function () {
      segments.forEach(function (s) { s.classList.remove("active"); });
      seg.classList.add("active");
    });
  });

  document.getElementById("btnGridApply").addEventListener("click", function () {
    var cols = parseInt(document.getElementById("gridCols").value, 10) || 1;
    var rows = parseInt(document.getElementById("gridRows").value, 10) || 1;

    var gutter = parseFloat(document.getElementById("gridGutter").value);
    if (isNaN(gutter)) gutter = 0;

    var margin = parseFloat(document.getElementById("gridMargin").value);
    if (isNaN(margin)) margin = 0;

    var activeFit = document.querySelector("#gridFitMode .segment.active");
    var fitMode = (activeFit && activeFit.getAttribute("data-value")) || "fit";

    var orderMode = document.getElementById("gridOrder").value;
    var autoCreate = document.getElementById("chkAutoCreateArtboard").checked;

    var script = "doGridArrange(" + rows + ", " + cols + ", " + gutter + ", " + margin + ", " +
      JSON.stringify(fitMode) + ", " + JSON.stringify(orderMode) + ", " + autoCreate + ")";

    callHost(script, function (result) { setStatus(result, "ok"); });
  });
}

function initFitPanel() {
  var segments = document.querySelectorAll("#fitMode .segment");
  segments.forEach(function (seg) {
    seg.addEventListener("click", function () {
      segments.forEach(function (s) { s.classList.remove("active"); });
      seg.classList.add("active");
    });
  });

  document.getElementById("btnFit").addEventListener("click", function () {
    var active = document.querySelector("#fitMode .segment.active");
    var fitMode = (active && active.getAttribute("data-value")) || "fit";
    var useOwn = document.getElementById("chkOwnArtboard").checked;
    var script = "doFit(" + JSON.stringify(fitMode) + ", " + useOwn + ")";
    callHost(script, function (result) { setStatus(result, "ok"); });
  });
}

document.addEventListener("DOMContentLoaded", function () {
  initTracePanel();
  initAlignPanel();
  initPatternPanel();
  initGridPanel();
  initFitPanel();
});
