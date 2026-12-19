// =====================================================================
// hostscript.jsx - logic Illustrator untuk Panel Gambar Claude (CEP)
// Semua fungsi di sini dipanggil dari index.html/main.js lewat evalScript()
// =====================================================================

// ---------- UTIL ----------

function getOverallBounds(items) {
    var b = items[0].geometricBounds.slice();
    for (var i = 1; i < items.length; i++) {
        var gb = items[i].geometricBounds;
        if (gb[0] < b[0]) b[0] = gb[0]; // left
        if (gb[1] > b[1]) b[1] = gb[1]; // top
        if (gb[2] > b[2]) b[2] = gb[2]; // right
        if (gb[3] < b[3]) b[3] = gb[3]; // bottom
    }
    return b;
}

function findArtboardForItem(doc, item) {
    var gb = item.geometricBounds;
    var cx = (gb[0] + gb[2]) / 2;
    var cy = (gb[1] + gb[3]) / 2;

    var bestIndex = -1;
    var bestDist = Infinity;

    for (var i = 0; i < doc.artboards.length; i++) {
        var r = doc.artboards[i].artboardRect; // left, top, right, bottom

        // Kalau titik tengah gambar persis di dalam artboard ini, langsung
        // pakai artboard ini - ini kasus paling akurat.
        if (cx >= r[0] && cx <= r[2] && cy <= r[1] && cy >= r[3]) {
            return doc.artboards[i];
        }

        // Kalau tidak persis di dalam artboard manapun (misalnya gambar
        // cuma "dekat" tapi belum tepat menimpa artboard), hitung jarak
        // titik tengah gambar ke tepi terdekat artboard ini.
        var dx = 0, dy = 0;
        if (cx < r[0]) dx = r[0] - cx;
        else if (cx > r[2]) dx = cx - r[2];
        if (cy > r[1]) dy = cy - r[1];
        else if (cy < r[3]) dy = r[3] - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < bestDist) {
            bestDist = dist;
            bestIndex = i;
        }
    }

    // Tidak ada artboard yang persis memuat titik tengahnya - pakai yang
    // paling dekat jaraknya (bukan langsung artboard aktif).
    if (bestIndex >= 0) return doc.artboards[bestIndex];

    return doc.artboards[doc.artboards.getActiveArtboardIndex()];
}

// Faktor ukuran untuk mode "Susut" (segmen tengah, di antara "Jaga Proporsi"
// dan "Isi Penuh"): 0.8 artinya hasil akhirnya 80% dari ukuran "Jaga Proporsi"
// penuh - jadi selalu ada jarak/napas kira-kira 20% di sekeliling gambar
// terhadap sel grid / artboard, mirip contoh referensi (kartu-kartu dengan
// ruang kosong rapi di sekitar tiap gambar). Kalau mau lebih lega atau lebih
// rapat, tinggal ubah angka ini (antara 0 dan 1, makin kecil makin lega).
var SHRINK_SCALE_FACTOR = 0.8;

// fitMode: "fit" (jaga proporsi, penuh) | "shrink" (jaga proporsi, disusutkan
// sedikit biar ada jarak) | "stretch" (isi penuh, bisa gepeng)
function resolveFitParams(fitMode) {
    return {
        stretch: fitMode === "stretch",
        shrinkFactor: fitMode === "shrink" ? SHRINK_SCALE_FACTOR : 1
    };
}

// Cocokkan satu item ke dalam sebuah rect [left, top, right, bottom] apapun -
// bisa artboard, bisa juga "sel" grid buatan (lihat fitur grid di bawah).
function fitItemToRect(item, rect, stretch, shrinkFactor) {
    var rw = rect[2] - rect[0];
    var rh = rect[1] - rect[3];
    var gb = item.geometricBounds;
    var w = gb[2] - gb[0];
    var h = gb[1] - gb[3];
    if (w === 0 || h === 0 || rw <= 0 || rh <= 0) return;

    if (stretch) {
        item.resize((rw / w) * 100, (rh / h) * 100);
    } else {
        var scale = Math.min(rw / w, rh / h) * 100;
        if (shrinkFactor && shrinkFactor > 0 && shrinkFactor < 1) {
            scale = scale * shrinkFactor;
        }
        item.resize(scale, scale);
    }

    var newGb = item.geometricBounds;
    var newW = newGb[2] - newGb[0];
    var newH = newGb[1] - newGb[3];
    var cx = (rect[0] + rect[2]) / 2;
    var cy = (rect[1] + rect[3]) / 2;
    item.position = [cx - newW / 2, cy + newH / 2];
}

function fitOneItem(item, ab, fitMode) {
    var p = resolveFitParams(fitMode);
    fitItemToRect(item, ab.artboardRect, p.stretch, p.shrinkFactor);
}

// ---------- API DIPANGGIL DARI PANEL ----------

function getTracingPresetsJSON() {
    // Preset bawaan Illustrator (nama harus persis seperti di panel Image Trace)
    var builtInPresets = [
        "Default",
        "High Fidelity Photo",
        "Low Fidelity Photo",
        "3 Colors",
        "6 Colors",
        "16 Colors",
        "Shades of Gray",
        "Black and White Logo",
        "Sketched Art",
        "Silhouettes",
        "Line Art",
        "Technical Drawing"
    ];

    // Preset CUSTOM milik Anda sendiri. Illustrator TIDAK BISA membaca nama
    // preset custom secara otomatis lewat script (ini keterbatasan Adobe,
    // bukan bug di panel ini) - makanya harus didaftar manual di sini,
    // sama seperti di TRACE_1.jsx.
    //
    // PENTING: kalau nanti Anda menambah/mengubah/menghapus preset custom
    // di panel Image Trace Illustrator, update juga daftar di bawah ini
    // (nama harus PERSIS sama, termasuk huruf besar/kecil dan spasi),
    // lalu simpan file ini dan restart Illustrator.
    var customPresets = [
        "flat",
        "40 (18) path",
        "super detail",
        "flat design",
        "15 color",
        "Detail color",
        "80",
        "100",
        "12",
        "Terbaru bersih rapi",
        "25"
    ];

    var combined = builtInPresets.concat(customPresets);

    // Tetap coba baca app.tracingPresetsList - kalau versi Illustrator Anda
    // kebetulan bisa mengembalikan sesuatu (atau preset baru terbaca),
    // hasilnya akan ditambahkan juga, tanpa duplikat dengan daftar di atas.
    try {
        var dynamic = app.tracingPresetsList;
        for (var i = 0; i < dynamic.length; i++) {
            var name = dynamic[i];
            var already = false;
            for (var j = 0; j < combined.length; j++) {
                if (combined[j] === name) { already = true; break; }
            }
            if (!already) combined.push(name);
        }
    } catch (e) {
        // app.tracingPresetsList tidak tersedia/error - abaikan saja,
        // daftar manual di atas tetap dipakai.
    }

    // PENTING: sengaja TIDAK pakai JSON.stringify di sini. Di beberapa versi
    // ExtendScript / jembatan CEP, JSON.stringify/parse antara Illustrator
    // dan panel HTML tidak selalu reliable (bisa membuat hasil jadi kosong
    // tanpa pesan error yang jelas). Sebagai gantinya kita kirim string
    // sederhana dipisah "~~", lalu di main.js dipecah pakai split("~~").
    return combined.join("~~");
}

function doTrace(presetName, expand) {
    if (app.documents.length === 0) return "Tidak ada dokumen terbuka.";
    var doc = app.activeDocument;
    if (doc.selection.length === 0) return "Pilih minimal satu gambar (raster/placed) dulu.";

    var sel = [];
    for (var i = 0; i < doc.selection.length; i++) sel.push(doc.selection[i]);

    var results = [];
    var skipped = 0;

    for (var j = 0; j < sel.length; j++) {
        var item = sel[j];
        var t = item.typename;
        if (t !== "RasterItem" && t !== "PlacedItem") { skipped++; continue; }
        try {
            var plugin = item.trace();
            var ok = plugin.tracing.tracingOptions.loadFromPreset(presetName);
            if (!ok) { skipped++; continue; }
            results.push(plugin);
        } catch (e) { skipped++; }
    }

    app.redraw();

    if (expand) {
        for (var k = 0; k < results.length; k++) {
            try { results[k].tracing.expandTracing(); } catch (e2) {}
        }
    }

    var msg = results.length + " objek berhasil di-trace";
    if (skipped > 0) msg += ", " + skipped + " dilewati (bukan gambar, atau preset gagal)";
    return msg;
}

function doAlign(mode) {
    if (app.documents.length === 0) return "Tidak ada dokumen terbuka.";
    var doc = app.activeDocument;
    var sel = [];
    for (var i = 0; i < doc.selection.length; i++) sel.push(doc.selection[i]);
    if (sel.length < 2) return "Pilih minimal 2 objek untuk align.";

    var bbox = getOverallBounds(sel);
    var left = bbox[0], top = bbox[1], right = bbox[2], bottom = bbox[3];
    var centerX = (left + right) / 2;
    var centerY = (top + bottom) / 2;

    for (var i = 0; i < sel.length; i++) {
        var it = sel[i];
        var gb = it.geometricBounds;
        var w = gb[2] - gb[0];
        var h = gb[1] - gb[3];
        var pos = it.position;
        var newX = pos[0], newY = pos[1];

        switch (mode) {
            case "left": newX = left; break;
            case "hcenter": newX = centerX - w / 2; break;
            case "right": newX = right - w; break;
            case "top": newY = top; break;
            case "vcenter": newY = centerY + h / 2; break;
            case "bottom": newY = bottom + h; break;
        }
        it.position = [newX, newY];
    }
    app.redraw();
    return sel.length + " objek diratakan (" + mode + ").";
}

// Mencocokkan setiap gambar ke SATU artboard yang unik (1 gambar = 1 artboard),
// berdasarkan pasangan (gambar, artboard) dengan jarak paling dekat lebih dulu.
// Ini mencegah 2 gambar rebutan artboard yang sama sehingga ada artboard lain
// yang jadi kosong.
function assignItemsToArtboards(doc, items) {
    var n = items.length;
    var m = doc.artboards.length;

    // Hitung jarak tiap gambar ke tiap artboard (0 kalau titik tengah gambar
    // ada di dalam artboard tsb, atau jarak ke tepi terdekat kalau di luar -
    // tidak ada batas maksimal, sejauh apapun tetap dihitung).
    var dist = [];
    for (var i = 0; i < n; i++) {
        var gb = items[i].geometricBounds;
        var cx = (gb[0] + gb[2]) / 2;
        var cy = (gb[1] + gb[3]) / 2;
        dist.push([]);
        for (var k = 0; k < m; k++) {
            var r = doc.artboards[k].artboardRect; // left, top, right, bottom
            if (cx >= r[0] && cx <= r[2] && cy <= r[1] && cy >= r[3]) {
                dist[i].push(0);
            } else {
                var dx = 0, dy = 0;
                if (cx < r[0]) dx = r[0] - cx;
                else if (cx > r[2]) dx = cx - r[2];
                if (cy > r[1]) dy = cy - r[1];
                else if (cy < r[3]) dy = r[3] - cy;
                dist[i].push(Math.sqrt(dx * dx + dy * dy));
            }
        }
    }

    // Urutkan semua pasangan (gambar, artboard) dari yang paling dekat.
    var triples = [];
    for (var i2 = 0; i2 < n; i2++) {
        for (var k2 = 0; k2 < m; k2++) {
            triples.push([dist[i2][k2], i2, k2]);
        }
    }
    triples.sort(function (a, b) { return a[0] - b[0]; });

    var itemAssigned = [];
    var artboardTaken = [];
    for (var a1 = 0; a1 < n; a1++) itemAssigned.push(false);
    for (var a2 = 0; a2 < m; a2++) artboardTaken.push(false);

    var assignment = [];
    for (var a3 = 0; a3 < n; a3++) assignment.push(-1);

    // Ambil pasangan terdekat satu-satu, lewati kalau gambar atau artboard-nya
    // sudah kepakai duluan oleh pasangan yang lebih dekat.
    for (var t = 0; t < triples.length; t++) {
        var d = triples[t][0], ii = triples[t][1], kk = triples[t][2];
        if (!itemAssigned[ii] && !artboardTaken[kk]) {
            assignment[ii] = kk;
            itemAssigned[ii] = true;
            artboardTaken[kk] = true;
        }
    }

    // Kalau gambar lebih banyak dari artboard, sisanya (yang belum kebagian
    // artboard unik) tetap diarahkan ke artboard terdekat walau sudah dipakai.
    for (var i3 = 0; i3 < n; i3++) {
        if (!itemAssigned[i3]) {
            var bestK = 0, bestD = Infinity;
            for (var k3 = 0; k3 < m; k3++) {
                if (dist[i3][k3] < bestD) { bestD = dist[i3][k3]; bestK = k3; }
            }
            assignment[i3] = bestK;
        }
    }

    var result = [];
    for (var i4 = 0; i4 < n; i4++) {
        result.push(doc.artboards[assignment[i4]]);
    }
    return result;
}

// fitMode: "fit" | "shrink" | "stretch" (lihat resolveFitParams di atas)
function doFit(fitMode, useOwnArtboard) {
    if (app.documents.length === 0) return "Tidak ada dokumen terbuka.";
    var doc = app.activeDocument;
    var sel = [];
    for (var i = 0; i < doc.selection.length; i++) sel.push(doc.selection[i]);
    if (sel.length === 0) return "Pilih minimal satu objek dulu.";

    var activeAB = doc.artboards[doc.artboards.getActiveArtboardIndex()];
    var count = 0;

    // Kalau "pakai artboard masing-masing" aktif, cocokkan SEMUA gambar
    // terseleksi ke artboard-nya SEKALIGUS (1 gambar = 1 artboard, unik),
    // bukan dicari satu-satu terpisah seperti sebelumnya.
    var targetArtboards = null;
    if (useOwnArtboard) {
        targetArtboards = assignItemsToArtboards(doc, sel);
    }

    for (var j = 0; j < sel.length; j++) {
        var ab = useOwnArtboard ? targetArtboards[j] : activeAB;
        try { fitOneItem(sel[j], ab, fitMode); count++; } catch (e) {}
    }
    app.redraw();
    return count + " objek disesuaikan ke artboard.";
}

// =====================================================================
// FITUR "SUSUN GRID KE ARTBOARD"
// Beberapa gambar (misalnya 8 gambar) diseleksi sekaligus, lalu dibagi
// per kelompok sesuai setting grid (mis. 4 kolom x 2 baris = 8 gambar
// per artboard). Kelompok pertama dirapikan jadi grid di 1 artboard,
// kelompok kedua di artboard berikutnya, dst - otomatis, tidak perlu
// menjalankan Fit to Artboard satu-satu.
// =====================================================================

// Urutkan item berdasarkan "urutan baca": baris paling atas dulu, di
// dalam satu baris diurutkan kiri ke kanan. Item dianggap satu baris
// kalau titik tengah vertikalnya berdekatan (relatif terhadap tinggi
// item itu sendiri) - jadi tidak butuh sudah sejajar sempurna.
function readingOrderSort(items) {
    var arr = items.slice();
    arr.sort(function (a, b) {
        var ga = a.geometricBounds, gb = b.geometricBounds;
        var cyA = (ga[1] + ga[3]) / 2;
        var cyB = (gb[1] + gb[3]) / 2;
        return cyB - cyA; // dari atas ke bawah
    });

    var used = [];
    for (var i = 0; i < arr.length; i++) used.push(false);

    var rows = [];
    for (var i2 = 0; i2 < arr.length; i2++) {
        if (used[i2]) continue;
        var gi = arr[i2].geometricBounds;
        var cyi = (gi[1] + gi[3]) / 2;
        var hi = gi[1] - gi[3];
        var row = [arr[i2]];
        used[i2] = true;

        for (var j2 = i2 + 1; j2 < arr.length; j2++) {
            if (used[j2]) continue;
            var gj = arr[j2].geometricBounds;
            var cyj = (gj[1] + gj[3]) / 2;
            var hj = gj[1] - gj[3];
            var thresh = Math.max(hi, hj) * 0.6;
            if (Math.abs(cyj - cyi) <= thresh) {
                row.push(arr[j2]);
                used[j2] = true;
            }
        }

        row.sort(function (a, b) {
            return a.geometricBounds[0] - b.geometricBounds[0]; // kiri ke kanan
        });
        rows.push(row);
    }

    var result = [];
    for (var r = 0; r < rows.length; r++) {
        for (var c = 0; c < rows[r].length; c++) result.push(rows[r][c]);
    }
    return result;
}

function chunkArray(arr, size) {
    var chunks = [];
    for (var i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
    return chunks;
}

function centroidOfItems(items) {
    var b = getOverallBounds(items);
    return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 };
}

function distPointToRect(px, py, r) {
    var dx = 0, dy = 0;
    if (px < r[0]) dx = r[0] - px;
    else if (px > r[2]) dx = px - r[2];
    if (py > r[1]) dy = py - r[1];
    else if (py < r[3]) dy = r[3] - py;
    return Math.sqrt(dx * dx + dy * dy);
}

// Buat artboard baru sebanyak "count", ukurannya sama seperti artboard
// aktif, ditata rapi di bawah semua artboard yang sudah ada supaya tidak
// menimpa apapun.
function createArtboardsLikeActive(doc, count) {
    var minLeft = Infinity, maxRight = -Infinity, minBottom = Infinity, maxTop = -Infinity;
    for (var i = 0; i < doc.artboards.length; i++) {
        var r = doc.artboards[i].artboardRect;
        if (r[0] < minLeft) minLeft = r[0];
        if (r[2] > maxRight) maxRight = r[2];
        if (r[3] < minBottom) minBottom = r[3];
        if (r[1] > maxTop) maxTop = r[1];
    }

    var active = doc.artboards[doc.artboards.getActiveArtboardIndex()];
    var ar = active.artboardRect;
    var w = ar[2] - ar[0];
    var h = ar[1] - ar[3];
    var gap = 40;

    var perRow = Math.max(1, Math.round(Math.sqrt(count)));
    var x = minLeft;
    var rowTop = minBottom - gap;
    var colIdx = 0;
    var created = [];

    for (var k = 0; k < count; k++) {
        if (colIdx > 0 && colIdx % perRow === 0) {
            rowTop = rowTop - h - gap;
            x = minLeft;
        }
        var rect = [x, rowTop, x + w, rowTop - h];
        created.push(doc.artboards.add(rect));
        x += w + gap;
        colIdx++;
    }
    return created;
}

// Pasangkan tiap KELOMPOK gambar ke SATU artboard yang unik, berdasarkan
// jarak kelompok (titik tengah gabungan) ke artboard - mirip logika Fit
// to Artboard, tapi satuannya kelompok, bukan gambar satuan.
// Kalau kelompok lebih banyak dari artboard yang ada dan autoCreate aktif,
// artboard baru dibuat otomatis dulu.
function assignGroupsToArtboards(doc, groups, autoCreate) {
    var n = groups.length;

    if (autoCreate && n > doc.artboards.length) {
        createArtboardsLikeActive(doc, n - doc.artboards.length);
    }

    var m = doc.artboards.length;
    var centroids = [];
    for (var i = 0; i < n; i++) centroids.push(centroidOfItems(groups[i]));

    var dist = [];
    for (var i2 = 0; i2 < n; i2++) {
        dist.push([]);
        for (var k = 0; k < m; k++) {
            dist[i2].push(distPointToRect(centroids[i2].x, centroids[i2].y, doc.artboards[k].artboardRect));
        }
    }

    var triples = [];
    for (var i3 = 0; i3 < n; i3++)
        for (var k3 = 0; k3 < m; k3++)
            triples.push([dist[i3][k3], i3, k3]);
    triples.sort(function (a, b) { return a[0] - b[0]; });

    var groupAssigned = []; for (var a1 = 0; a1 < n; a1++) groupAssigned.push(false);
    var artboardTaken = []; for (var a2 = 0; a2 < m; a2++) artboardTaken.push(false);
    var assignment = []; for (var a3 = 0; a3 < n; a3++) assignment.push(-1);

    for (var t = 0; t < triples.length; t++) {
        var d = triples[t][0], gi = triples[t][1], ki = triples[t][2];
        if (!groupAssigned[gi] && !artboardTaken[ki]) {
            assignment[gi] = ki;
            groupAssigned[gi] = true;
            artboardTaken[ki] = true;
        }
    }

    // Kalau kelompok masih lebih banyak dari artboard (autoCreate mati),
    // sisanya dipaksa ke artboard terdekat walau sudah dipakai kelompok lain.
    for (var g = 0; g < n; g++) {
        if (!groupAssigned[g]) {
            var bestK = 0, bestD = Infinity;
            for (var k4 = 0; k4 < m; k4++) {
                if (dist[g][k4] < bestD) { bestD = dist[g][k4]; bestK = k4; }
            }
            assignment[g] = bestK;
        }
    }

    return assignment; // array of artboard index per group
}

// Susun satu kelompok gambar menjadi grid rows x cols di dalam SATU
// artboard, dengan jarak antar gambar (gutter) dan margin dari tepi
// artboard. Urutan pengisian: baris demi baris, kiri ke kanan.
// Return: { placed: n, cellTooSmall: true/false }
function arrangeGroupInArtboard(group, ab, rows, cols, gutter, margin, fitMode) {
    var r = ab.artboardRect;
    var left = r[0] + margin;
    var top = r[1] - margin;
    var right = r[2] - margin;
    var bottom = r[3] + margin;
    var availW = right - left;
    var availH = top - bottom;

    var cellW = (availW - gutter * (cols - 1)) / cols;
    var cellH = (availH - gutter * (rows - 1)) / rows;
    if (cellW <= 0 || cellH <= 0) return { placed: 0, cellTooSmall: true };

    var p = resolveFitParams(fitMode);

    var placed = 0;
    var maxCount = Math.min(group.length, rows * cols);
    for (var idx = 0; idx < maxCount; idx++) {
        var rIdx = Math.floor(idx / cols);
        var cIdx = idx % cols;
        var cellLeft = left + cIdx * (cellW + gutter);
        var cellTop = top - rIdx * (cellH + gutter);
        var cellRect = [cellLeft, cellTop, cellLeft + cellW, cellTop - cellH];
        try { fitItemToRect(group[idx], cellRect, p.stretch, p.shrinkFactor); placed++; } catch (e) {}
    }
    return { placed: placed, cellTooSmall: false };
}

// Fungsi utama yang dipanggil dari panel.
// rows, cols     : ukuran grid per artboard (mis. 2x4 = 8 gambar/artboard)
// gutter, margin : jarak antar gambar & jarak ke tepi artboard (dalam pt)
// fitMode        : "fit" (jaga proporsi, penuh sel) | "shrink" (jaga proporsi,
//                  disusutkan sedikit biar ada jarak dari tepi sel) |
//                  "stretch" (isi penuh sel, bisa gepeng)
// orderMode      : "position" (urut posisi kiri-atas ke kanan-bawah) atau
//                  "selection" (urutan seleksi apa adanya)
// autoCreate     : true = buat artboard baru otomatis kalau kurang
function doGridArrange(rows, cols, gutter, margin, fitMode, orderMode, autoCreate) {
    if (app.documents.length === 0) return "Tidak ada dokumen terbuka.";
    var doc = app.activeDocument;
    var sel = [];
    for (var i = 0; i < doc.selection.length; i++) sel.push(doc.selection[i]);
    if (sel.length === 0) return "Pilih minimal satu gambar dulu.";

    rows = Math.max(1, Math.round(rows) || 1);
    cols = Math.max(1, Math.round(cols) || 1);
    gutter = isNaN(gutter) ? 0 : Math.max(0, gutter);
    margin = isNaN(margin) ? 0 : Math.max(0, margin);

    var ordered = (orderMode === "selection") ? sel : readingOrderSort(sel);
    var perArtboard = rows * cols;
    var groups = chunkArray(ordered, perArtboard);

    var targetIndices = assignGroupsToArtboards(doc, groups, !!autoCreate);

    var totalPlaced = 0;
    var anyTooSmall = false;

    for (var g = 0; g < groups.length; g++) {
        var ab = doc.artboards[targetIndices[g]];
        var res = arrangeGroupInArtboard(groups[g], ab, rows, cols, gutter, margin, fitMode);
        totalPlaced += res.placed;
        if (res.cellTooSmall) anyTooSmall = true;
    }

    // Deteksi apakah ada artboard (index) yang dipakai lebih dari satu
    // kelompok - bisa terjadi kalau autoCreate mati dan artboard tidak cukup.
    var reused = false;
    var seenIdx = [];
    for (var s1 = 0; s1 < targetIndices.length; s1++) {
        var already = false;
        for (var s2 = 0; s2 < seenIdx.length; s2++) {
            if (seenIdx[s2] === targetIndices[s1]) { already = true; break; }
        }
        if (already) { reused = true; break; }
        seenIdx.push(targetIndices[s1]);
    }

    app.redraw();

    var msg = totalPlaced + " gambar disusun ke dalam " + groups.length + " artboard (" + cols + "x" + rows + " per artboard).";
    if (anyTooSmall) msg += " Peringatan: sel grid terlalu kecil di sebagian artboard - kurangi jarak/margin atau perbesar artboard.";
    if (reused && !autoCreate) msg += " Peringatan: artboard tidak cukup, sebagian grup berbagi artboard yang sama - aktifkan 'buat artboard otomatis' untuk menghindari ini.";
    return msg;
}

// =====================================================================
// FITUR "BUAT PATTERN DARI OBJEK"
// =====================================================================
// REVISI: sempat ada versi doPatternToSwatch() yang mendaftarkan hasil
// ubinnya sebagai pattern swatch beneran lewat perintah bawaan
// Object > Pattern > Make. Versi itu sudah DIHAPUS lagi dari file ini,
// karena perintah tersebut membuka "Pattern Editing Mode" Illustrator
// (panel "Pattern Options" di sisi kiri, seperti pada New Pattern) yang
// TIDAK BISA ditutup secara otomatis lewat script - Illustrator tidak
// punya command resmi untuk itu. Jadi setiap kali dipakai, pengguna
// selalu harus keluar manual (Esc / klik "Done"), yang dianggap
// mengganggu dan tidak dibutuhkan.
//
// Sekarang tombol "Buat Pattern dari Seleksi" di panel kembali memanggil
// doPattern() di bawah ini - TEPAT 1 objek diseleksi, lalu digandakan
// jadi rows x cols ubin langsung di canvas (gambar ubin biasa, bukan
// pattern swatch). Tidak ada lagi panel/dialog Illustrator yang terbuka
// sama sekali.
// =====================================================================

// Tentukan transformasi 1 ubin (rotate dalam derajat, flipX/flipY, dan
// offsetXFactor untuk pola susun-bata) berdasarkan posisi baris/kolomnya
// di dalam grid. checker = pola papan catur (selang-seling berdasarkan
// jumlah baris+kolom) - dipakai untuk mode rotasi berselang.
function getPatternCellTransform(patternMode, rowIdx, colIdx) {
    var t = { rotate: 0, flipX: false, flipY: false, offsetXFactor: 0 };
    var checker = ((rowIdx + colIdx) % 2 === 1);

    switch (patternMode) {
        case "mirror-h":
            t.flipX = (colIdx % 2 === 1);
            break;
        case "mirror-v":
            t.flipY = (rowIdx % 2 === 1);
            break;
        case "mirror-4":
            t.flipX = (colIdx % 2 === 1);
            t.flipY = (rowIdx % 2 === 1);
            break;
        case "rotate-90":
            t.rotate = checker ? 90 : 0;
            break;
        case "rotate-180":
            t.rotate = checker ? 180 : 0;
            break;
        case "rotate-random":
            var opts = [0, 90, 180, 270];
            t.rotate = opts[Math.floor(Math.random() * opts.length)];
            break;
        case "brick":
            t.offsetXFactor = (rowIdx % 2 === 1) ? 0.5 : 0;
            break;
        case "grid":
        default:
            break;
    }
    return t;
}

// ---------------------------------------------------------------------
// doPattern - versi "ukuran ikut artboard"
//
// rows, cols    : jumlah kolom (dipakai di kedua mode). rows hanya dipakai
//                 di mode "original"; di mode "auto" baris dihitung otomatis.
// gutter        : jarak antar ubin (pt)
// scalePercent  : pengecil/pembesar ubin DI DALAM selnya (100 = penuh sel).
//                 80 berarti ada ruang kosong di sekeliling tiap ubin.
// patternMode   : "grid" | "mirror-h" | "mirror-v" | "mirror-4" |
//                 "rotate-90" | "rotate-180" | "rotate-random" | "brick"
// sizeMode      : "auto"     -> lebar sel dihitung dari lebar artboard dan
//                              jumlah kolom; objek/grup diskalakan agar pas,
//                              jumlah baris menyesuaikan tinggi artboard.
//                 "original" -> pakai ukuran objek asli x scalePercent
//                              (perilaku lama; baris sesuai input).
// margin        : jarak dari tepi artboard (pt), hanya mode "auto".
// ---------------------------------------------------------------------
function resizeUniform(item, pct) {
    if (Math.abs(pct - 100) < 0.0001) return;
    try {
        // argumen ke-7 = skala ketebalan stroke ikut berubah
        item.resize(pct, pct, true, true, true, true, pct, Transformation.CENTER);
    } catch (e) {
        try { item.resize(pct, pct); } catch (e2) {}
    }
}

function doPattern(rows, cols, gutter, scalePercent, patternMode, sizeMode, margin) {
    if (app.documents.length === 0) return "Tidak ada dokumen terbuka.";
    var doc = app.activeDocument;
    if (doc.selection.length !== 1) return "Pilih TEPAT 1 objek dulu (boleh berupa group dari beberapa objek).";

    var master = doc.selection[0];

    rows = Math.max(1, Math.round(rows) || 1);
    cols = Math.max(1, Math.round(cols) || 1);
    gutter = isNaN(gutter) ? 0 : Math.max(0, gutter);
    margin = isNaN(margin) ? 0 : Math.max(0, margin);
    scalePercent = (isNaN(scalePercent) || scalePercent <= 0) ? 100 : scalePercent;
    var isAuto = (sizeMode !== "original");

    var ab = findArtboardForItem(doc, master);
    var arRect = ab.artboardRect;
    var abCx = (arRect[0] + arRect[2]) / 2;
    var abCy = (arRect[1] + arRect[3]) / 2;

    var gb0 = master.geometricBounds;
    var w0 = gb0[2] - gb0[0];
    var h0 = gb0[1] - gb0[3];
    if (w0 <= 0 || h0 <= 0) return "Ukuran objek tidak valid.";

    var isBrick = (patternMode === "brick");
    var swapsWH = (patternMode === "rotate-90" || patternMode === "rotate-random");

    var cellW, cellH, tileScalePct;

    if (isAuto) {
        var availW = (arRect[2] - arRect[0]) - 2 * margin;
        var availH = (arRect[1] - arRect[3]) - 2 * margin;
        if (availW <= 0 || availH <= 0) return "Margin terlalu besar untuk artboard ini.";

        // 1) lebar sel dari lebar artboard & jumlah kolom
        if (isBrick && cols >= 1) {
            // baris ganjil digeser setengah sel -> lebar total = (cols+0.5) sel
            cellW = (availW - (cols - 0.5) * gutter) / (cols + 0.5);
        } else {
            cellW = (availW - (cols - 1) * gutter) / cols;
        }
        if (cellW <= 0) return "Jarak antar ubin terlalu besar untuk jumlah kolom ini.";

        // 2) tinggi sel mengikuti proporsi objek. Untuk mode yang memutar
        //    90 derajat, sel dibuat persegi supaya tidak saling menimpa.
        var fullScale;
        if (swapsWH) {
            fullScale = cellW / Math.max(w0, h0);
            cellH = cellW;
        } else {
            fullScale = cellW / w0;
            cellH = h0 * fullScale;
        }

        // 3) kalau 1 baris saja sudah lebih tinggi dari artboard, kecilkan
        //    semuanya supaya muat tinggi artboard.
        if (cellH > availH) {
            var f = availH / cellH;
            cellW = cellW * f;
            cellH = cellH * f;
            fullScale = fullScale * f;
        }

        // 4) jumlah baris otomatis (dibulatkan ke bawah, hasil ditengahkan)
        rows = Math.max(1, Math.floor((availH + gutter) / (cellH + gutter)));

        tileScalePct = (fullScale * (scalePercent / 100)) * 100;
        // skala dihitung terhadap ukuran master SAAT INI (w0,h0)
        resizeUniform(master, tileScalePct);
    } else {
        resizeUniform(master, scalePercent);
        var gbm = master.geometricBounds;
        cellW = gbm[2] - gbm[0];
        cellH = gbm[1] - gbm[3];
        tileScalePct = scalePercent;
    }

    var pitchX = cellW + gutter;
    var pitchY = cellH + gutter;

    var totalW = cols * cellW + (cols - 1) * gutter;
    if (isBrick && rows > 1) totalW += 0.5 * pitchX;
    var totalH = rows * cellH + (rows - 1) * gutter;
    var startLeft = abCx - totalW / 2;
    var startTop = abCy + totalH / 2;

    var created = [];
    var originalUsed = false;

    for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
            var tile;
            if (!originalUsed) {
                tile = master;
                originalUsed = true;
            } else {
                tile = master.duplicate();
            }

            var trans = getPatternCellTransform(patternMode, r, c);

            if (trans.flipX || trans.flipY) {
                var sx = trans.flipX ? -100 : 100;
                var sy = trans.flipY ? -100 : 100;
                try { tile.resize(sx, sy); } catch (eFlip) {}
            }
            if (trans.rotate) {
                try { tile.rotate(trans.rotate); } catch (eRot) {}
            }

            var cellLeft = startLeft + c * pitchX + (trans.offsetXFactor || 0) * pitchX;
            var cellTop = startTop - r * pitchY;

            var curGb = tile.geometricBounds;
            var curW = curGb[2] - curGb[0];
            var curH = curGb[1] - curGb[3];
            var cx = cellLeft + cellW / 2;
            var cy = cellTop - cellH / 2;
            tile.position = [cx - curW / 2, cy + curH / 2];

            created.push(tile);
        }
    }

    doc.selection = null;
    doc.selection = created;
    var tileGroup;
    if (created.length > 1) {
        try { app.executeMenuCommand("group"); } catch (eGrp) {}
        tileGroup = doc.selection[0];
    } else {
        tileGroup = created[0];
    }

    app.redraw();

    var info = created.length + " ubin dibuat & digrup jadi 1 objek (" + cols + " kolom x " + rows + " baris, mode: " + patternMode;
    info += isAuto ? ", ukuran otomatis mengikuti artboard)." : ", ukuran asli x " + scalePercent + "%).";
    return info;
}
