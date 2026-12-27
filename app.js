/* ==========================================================================
   Dashboard Emisi CO₂ & Gas Rumah Kaca Global
   Vanilla JS + Chart.js 4.4.7 + Šavrič Equal Earth SVG Choropleth
   ========================================================================== */

(() => {
  "use strict";

  // Field indices matching data/co2-data.json meta.fields
  const IDX = {
    y: 0,
    co2: 1,
    pc: 2,
    cum: 3,
    sh: 4,
    gr: 5,
    coal: 6,
    oil: 7,
    gas: 8,
    cem: 9,
    flr: 10,
    oth: 11,
    pop: 12,
    ghg: 13,
    gdp: 14,
  };

  const COLORS = {
    accent: "#0f625b",
    accentSoft: "#288178",
    neutralBar: "#97a9a3",
    comparePalette: ["#0f625b", "#c45633", "#2b678e", "#a47a1f", "#6c597a", "#4e7054"],
    fuel: {
      coal: { label: "Batubara", color: "#394045" },
      oil: { label: "Minyak Bumi", color: "#c8622b" },
      gas: { label: "Gas Alam", color: "#2d7c8a" },
      cem: { label: "Semen", color: "#8a8c80" },
      flr: { label: "Flaring Gas", color: "#d59a28" },
      oth: { label: "Industri Lain", color: "#7c698d" },
    },
    continents: {
      OWID_ASI: "#b84a32",
      OWID_NAM: "#2b678e",
      OWID_EUR: "#0f625b",
      OWID_AFR: "#c9922b",
      OWID_SAM: "#557d4e",
      OWID_OCE: "#7a668a",
      BUNKER: "#9aa4a0",
    },
  };

  // Sequential / diverging color scales for the Equal Earth choropleth
  const MAP_SCALES = {
    co2: {
      label: "Total Emisi CO₂ (Mt)",
      thresholds: [1, 10, 50, 200, 500, 1500, 5000],
      colors: ["#f1ece2", "#e8d2ae", "#dfac76", "#d47c4a", "#bf5034", "#962f26", "#641a18", "#3d0f10"],
      labels: ["< 1", "1–10", "10–50", "50–200", "200–500", "500–1.500", "1.500–5.000", "> 5.000 Mt"],
    },
    pc: {
      label: "Emisi CO₂ per Kapita (t / orang)",
      thresholds: [0.5, 1.5, 3, 5, 8, 12, 18],
      colors: ["#eef2e6", "#d8e5c7", "#a9ccaf", "#6da69a", "#3d7a7f", "#d08538", "#ab432c", "#6c1f1b"],
      labels: ["< 0,5", "0,5–1,5", "1,5–3", "3–5", "5–8", "8–12", "12–18", "> 18 t"],
    },
    cum: {
      label: "Emisi Kumulatif (Gt CO₂)",
      thresholds: [0.1, 0.5, 2, 10, 30, 100, 250],
      colors: ["#f1ece2", "#e6d2b4", "#dab181", "#cc8352", "#b75637", "#8f3126", "#5e1a18", "#380f10"],
      labels: ["< 0,1", "0,1–0,5", "0,5–2", "2–10", "10–30", "30–100", "100–250", "> 250 Gt"],
    },
    gr: {
      label: "Pertumbuhan YoY (%)",
      thresholds: [-10, -4, -1, 1, 4, 8],
      colors: ["#1f6457", "#4f8f80", "#9bc4b6", "#ecefe9", "#e9be92", "#cf7347", "#9a2f26"],
      labels: ["< -10%", "-10 s.d. -4%", "-4 s.d. -1%", "-1 s.d. +1%", "+1 s.d. +4%", "+4 s.d. +8%", "> +8%"],
    },
  };

  // Global application state
  const state = {
    data: null,
    geo: null,
    rowIndex: {}, // { code: Map<year, rowArray> }
    selectedEntity: "OWID_WRL",
    year: 2025,
    mapMetric: "co2",
    barGroup: "top10",
    barMetric: "co2",
    pieMode: "fuel",
    lineMode: "compare_co2",
    lineStartYear: 1960,
    tableSearch: "",
    tableContinent: "ALL",
    tableSortKey: "co2",
    tableSortDir: "desc",
    tablePage: 1,
    pageSize: 12,
    isPlaying: false,
    playTimer: null,
  };

  // Chart.js instances
  let barChart = null;
  let pieChart = null;
  let lineChart = null;
  const mapPathElements = new Map();

  // Indonesian number formatters
  const fmtInt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
  const fmt1 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmt2 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function fmtVal(num, decimals = 1) {
    if (num === null || num === undefined || Number.isNaN(num)) return "—";
    if (decimals === 0) return fmtInt.format(num);
    if (decimals === 1) return fmt1.format(num);
    return fmt2.format(num);
  }

  function fmtSignedPct(num) {
    if (num === null || num === undefined || Number.isNaN(num)) return "—";
    const sign = num > 0 ? "+" : "";
    return `${sign}${fmt1.format(num)}%`;
  }

  function fmtCompactMt(num) {
    if (num === null || num === undefined || Number.isNaN(num)) return "—";
    if (Math.abs(num) >= 1000) return `${fmt1.format(num)}`;
    if (Math.abs(num) >= 10) return `${fmt1.format(num)}`;
    return `${fmt2.format(num)}`;
  }

  function fmtPop(pop) {
    if (!pop) return "—";
    if (pop >= 1e9) return `${fmt2.format(pop / 1e9)} miliar`;
    if (pop >= 1e6) return `${fmt1.format(pop / 1e6)} juta`;
    if (pop >= 1e3) return `${fmtInt.format(Math.round(pop / 1e3))} ribu`;
    return fmtInt.format(pop);
  }

  // Escape HTML safely for tooltips/table
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ==========================================================================
  // DATA LOOKUP HELPERS
  // ==========================================================================

  function getRow(code, year) {
    const map = state.rowIndex[code];
    return map ? map.get(year) || null : null;
  }

  function getLatestAvailable(code, fieldIdx, maxYear) {
    const ent = state.data.entities[code];
    if (!ent) return null;
    for (let i = ent.rows.length - 1; i >= 0; i--) {
      const r = ent.rows[i];
      if (r[IDX.y] <= maxYear && r[fieldIdx] !== null && r[fieldIdx] !== undefined) {
        return { year: r[IDX.y], value: r[fieldIdx], row: r };
      }
    }
    return null;
  }

  function getCountriesOnly() {
    return Object.values(state.data.entities).filter((e) => e.type === "country");
  }

  function getRankForCountry(code, year, metricIdx = IDX.co2) {
    const ranked = getCountriesOnly()
      .map((e) => {
        const r = getRow(e.code, year);
        return { code: e.code, val: r ? r[metricIdx] : null };
      })
      .filter((x) => x.val !== null && x.val > 0)
      .sort((a, b) => b.val - a.val);
    const pos = ranked.findIndex((x) => x.code === code);
    return pos >= 0 ? { rank: pos + 1, total: ranked.length } : null;
  }

  // ==========================================================================
  // EQUAL EARTH PROJECTION (Šavrič et al. 2018)
  // ==========================================================================

  const EE_A1 = 1.340264;
  const EE_A2 = -0.081106;
  const EE_A3 = 0.000893;
  const EE_A4 = 0.003796;
  const EE_M = Math.sqrt(3) / 2;
  const DEG2RAD = Math.PI / 180;

  function projectEqualEarth(lonDeg, latDeg) {
    const lam = lonDeg * DEG2RAD;
    const phi = Math.max(-85, Math.min(85, latDeg)) * DEG2RAD;
    const sinTheta = Math.max(-1, Math.min(1, EE_M * Math.sin(phi)));
    const theta = Math.asin(sinTheta);
    const t2 = theta * theta;
    const t6 = t2 * t2 * t2;
    const x =
      (2 * Math.sqrt(3) * lam * Math.cos(theta)) /
      (3 * (EE_A1 + 3 * EE_A2 * t2 + t6 * (7 * EE_A3 + 9 * EE_A4 * t2)));
    const y = theta * (EE_A1 + EE_A2 * t2 + t6 * (EE_A3 + EE_A4 * t2));
    return [x, y];
  }

  function buildSvgPath(geometry, transform) {
    const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    const parts = [];
    for (const poly of polys) {
      for (const ring of poly) {
        if (!ring.length) continue;
        for (let i = 0; i < ring.length; i++) {
          const [px, py] = transform(ring[i][0], ring[i][1]);
          parts.push(`${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
        }
        parts.push("Z");
      }
    }
    return parts.join("");
  }

  function initWorldMap() {
    const svg = document.getElementById("worldMapSvg");
    const ns = "http://www.w3.org/2000/svg";
    svg.innerHTML = "";

    // Compute exact bounding box of inhabited latitudes (-58° to +83.5°) to maximize map scale
    const [xMin] = projectEqualEarth(-180, 0);
    const [xMax] = projectEqualEarth(180, 0);
    const [, yTop] = projectEqualEarth(0, 83.5);
    const [, yBottom] = projectEqualEarth(0, -58);

    const viewW = 960;
    const viewH = 465;
    const padX = 14;
    const padY = 12;
    const scale = Math.min((viewW - padX * 2) / (xMax - xMin), (viewH - padY * 2) / (yTop - yBottom));
    const offsetX = viewW / 2;
    const offsetY = padY + yTop * scale;

    const transform = (lon, lat) => {
      const [x, y] = projectEqualEarth(lon, lat);
      return [offsetX + x * scale, offsetY - y * scale];
    };

    // Subtle graticule lines (equator & tropics / meridians)
    const gratGroup = document.createElementNS(ns, "g");
    gratGroup.setAttribute("opacity", "0.45");
    for (const lat of [-30, 0, 30, 60]) {
      const linePts = [];
      for (let lon = -180; lon <= 180; lon += 6) {
        const [px, py] = transform(lon, lat);
        linePts.push(`${lon === -180 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
      }
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", linePts.join(""));
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", lat === 0 ? "#c3cfd2" : "#d3dcde");
      p.setAttribute("stroke-width", lat === 0 ? "0.9" : "0.55");
      if (lat === 0) p.setAttribute("stroke-dasharray", "3 3");
      gratGroup.appendChild(p);
    }
    svg.appendChild(gratGroup);

    // Draw countries
    const landGroup = document.createElementNS(ns, "g");
    const tooltip = document.getElementById("mapTooltip");
    const viewport = document.getElementById("mapViewport");

    for (const feature of state.geo.features) {
      const iso = feature.properties.iso;
      const hasData = Boolean(state.data.entities[iso]);
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", buildSvgPath(feature.geometry, transform));
      path.setAttribute("class", hasData ? "country-path" : "country-path no-data");
      path.setAttribute("data-iso", iso);
      path.setAttribute("fill", "#e2e7e4");

      path.addEventListener("pointerenter", (ev) => {
        showMapTooltip(feature, ev, tooltip, viewport);
      });
      path.addEventListener("pointermove", (ev) => {
        positionTooltip(ev, tooltip, viewport);
      });
      path.addEventListener("pointerleave", () => {
        tooltip.hidden = true;
      });
      if (hasData) {
        path.addEventListener("click", () => {
          setEntity(iso === state.selectedEntity ? "OWID_WRL" : iso);
        });
      }

      landGroup.appendChild(path);
      mapPathElements.set(iso, path);
    }
    svg.appendChild(landGroup);
  }

  function colorForMapValue(val, metricKey) {
    if (val === null || val === undefined || Number.isNaN(val)) return "#e3e8e5";
    const scale = MAP_SCALES[metricKey];
    for (let i = 0; i < scale.thresholds.length; i++) {
      if (val < scale.thresholds[i]) return scale.colors[i];
    }
    return scale.colors[scale.colors.length - 1];
  }

  function showMapTooltip(feature, ev, tooltip, viewport) {
    const iso = feature.properties.iso;
    const ent = state.data.entities[iso];
    const row = ent ? getRow(iso, state.year) : null;
    const name = ent ? ent.name : feature.properties.name;
    const continent = feature.properties.continent || "";

    if (!row || (row[IDX.co2] === null && row[IDX.pc] === null)) {
      tooltip.innerHTML = `
        <div class="tt-title">${esc(name)}</div>
        <div class="tt-sub">${esc(iso)} · ${esc(continent)}</div>
        <div class="tt-row"><span>Status ${state.year}</span><strong>Tidak ada data</strong></div>
      `;
    } else {
      tooltip.innerHTML = `
        <div class="tt-title">${esc(name)}</div>
        <div class="tt-sub">${esc(iso)} · ${esc(continent)} · ${state.year}</div>
        <div class="tt-row"><span>Total CO₂</span><strong>${fmtCompactMt(row[IDX.co2])} Mt</strong></div>
        <div class="tt-row"><span>Per Kapita</span><strong>${fmtVal(row[IDX.pc], 2)} t</strong></div>
        <div class="tt-row"><span>Pangsa Dunia</span><strong>${row[IDX.sh] !== null ? fmtVal(row[IDX.sh], 2) + "%" : "—"}</strong></div>
        <div class="tt-row"><span>Kumulatif</span><strong>${row[IDX.cum] !== null ? fmtVal(row[IDX.cum] / 1000, 2) + " Gt" : "—"}</strong></div>
        <div class="tt-row"><span>Tumbuh YoY</span><strong>${fmtSignedPct(row[IDX.gr])}</strong></div>
      `;
    }
    tooltip.hidden = false;
    positionTooltip(ev, tooltip, viewport);
  }

  function positionTooltip(ev, tooltip, viewport) {
    const rect = viewport.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const tw = tooltip.offsetWidth || 200;
    const th = tooltip.offsetHeight || 120;
    const left = x + 16 + tw > rect.width ? Math.max(8, x - tw - 14) : x + 16;
    const top = y + 16 + th > rect.height ? Math.max(8, y - th - 12) : y + 14;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function updateWorldMap() {
    const metric = state.mapMetric;
    const metricIdx = IDX[metric];
    const scale = MAP_SCALES[metric];
    const isCountrySelected =
      state.data.entities[state.selectedEntity]?.type === "country" &&
      mapPathElements.has(state.selectedEntity);

    for (const [iso, el] of mapPathElements.entries()) {
      const row = getRow(iso, state.year);
      let val = row ? row[metricIdx] : null;
      if (metric === "cum" && val !== null) val = val / 1000; // Mt -> Gt
      el.setAttribute("fill", colorForMapValue(val, metric));

      el.classList.toggle("selected", iso === state.selectedEntity);
      el.classList.toggle("dimmed", isCountrySelected && iso !== state.selectedEntity);
    }

    // Update subtitle & legend
    document.getElementById("mapSubtitle").textContent =
      `Menampilkan ${scale.label} pada tahun ${state.year} (Natural Earth 1:110m, proyeksi Equal Earth). Klik negara untuk memfilter seluruh grafik.`;

    const legend = document.getElementById("mapLegend");
    const items = scale.colors
      .map(
        (c, i) => `
      <span class="legend-item">
        <span class="legend-box" style="background:${c}"></span>
        <span>${scale.labels[i]}</span>
      </span>`
      )
      .join("");
    legend.innerHTML = `<div class="legend-swatch-row">${items}<span class="legend-item"><span class="legend-box" style="background:#e3e8e5"></span><span>N/A</span></span></div>`;
  }

  // ==========================================================================
  // KPI SUMMARY STRIP
  // ==========================================================================

  function updateKpis() {
    const code = state.selectedEntity;
    const ent = state.data.entities[code];
    const row = getRow(code, state.year);
    const wrlRow = getRow("OWID_WRL", state.year);

    // 1. Total CO2
    const co2Val = row ? row[IDX.co2] : null;
    const grVal = row ? row[IDX.gr] : null;
    document.getElementById("kpiCo2Value").textContent = fmtCompactMt(co2Val);
    const deltaEl = document.getElementById("kpiCo2Delta");
    deltaEl.textContent = grVal !== null ? `${fmtSignedPct(grVal)} YoY` : "—";
    deltaEl.className = "delta-badge " + (grVal === null ? "neutral" : grVal > 0 ? "up" : grVal < 0 ? "down" : "neutral");
    document.getElementById("kpiCo2Sub").textContent = `${ent.name} · Tahun ${state.year}`;

    // 2. Per Capita
    const pcVal = row ? row[IDX.pc] : null;
    const wrlPc = wrlRow ? wrlRow[IDX.pc] : null;
    document.getElementById("kpiPcValue").textContent = pcVal !== null ? fmtVal(pcVal, 2) : "—";
    const pcBadge = document.getElementById("kpiPcBadge");
    if (code === "OWID_WRL" || pcVal === null || !wrlPc) {
      pcBadge.textContent = `Pop. ${fmtPop(row ? row[IDX.pop] : null)}`;
      pcBadge.className = "delta-badge neutral";
      document.getElementById("kpiPcSub").textContent =
        code === "OWID_WRL" ? "Rata-rata global per penduduk" : `Rata-rata dunia: ${fmtVal(wrlPc, 2)} t/orang`;
    } else {
      const ratio = ((pcVal - wrlPc) / wrlPc) * 100;
      pcBadge.textContent = `${fmtSignedPct(ratio)} vs dunia`;
      pcBadge.className = "delta-badge " + (ratio > 0 ? "up" : "down");
      document.getElementById("kpiPcSub").textContent = `Dunia: ${fmtVal(wrlPc, 2)} t · Pop. ${fmtPop(row[IDX.pop])}`;
    }

    // 3. Cumulative CO2
    const cumMt = row ? row[IDX.cum] : null;
    const shVal = row ? row[IDX.sh] : null;
    document.getElementById("kpiCumValue").textContent = cumMt !== null ? fmtVal(cumMt / 1000, 2) : "—";
    const shBadge = document.getElementById("kpiShareBadge");
    if (ent.type === "country") {
      const rk = getRankForCountry(code, state.year, IDX.co2);
      shBadge.textContent = rk ? `Peringkat #${rk.rank}` : "—";
      shBadge.className = "delta-badge neutral";
      document.getElementById("kpiCumSub").textContent =
        shVal !== null ? `Pangsa tahunan ${state.year}: ${fmtVal(shVal, 2)}% dari dunia` : `Total sejak awal pencatatan`;
    } else {
      shBadge.textContent = shVal !== null ? `${fmtVal(shVal, 1)}% dunia` : "—";
      shBadge.className = "delta-badge neutral";
      document.getElementById("kpiCumSub").textContent = `Akumulasi historis hingga ${state.year}`;
    }

    // 4. Total GHG (honestly display exact available year if slider year lacks GHG)
    const ghgLatest = getLatestAvailable(code, IDX.ghg, state.year);
    const ghgYearBadge = document.getElementById("kpiGhgYearBadge");
    if (ghgLatest) {
      document.getElementById("kpiGhgValue").textContent = fmtCompactMt(ghgLatest.value);
      ghgYearBadge.textContent =
        ghgLatest.year < state.year ? `Data ${ghgLatest.year}` : `Tahun ${ghgLatest.year}`;
      ghgYearBadge.className = "delta-badge neutral";
      document.getElementById("kpiGhgSub").textContent =
        ghgLatest.year < state.year
          ? `Termasuk CH₄, N₂O & LULUCF (rilis terbaru ${ghgLatest.year})`
          : `Mencakup CO₂, metana (CH₄), N₂O & LULUCF`;
    } else {
      document.getElementById("kpiGhgValue").textContent = "—";
      ghgYearBadge.textContent = "Tidak tersedia";
      ghgYearBadge.className = "delta-badge neutral";
      document.getElementById("kpiGhgSub").textContent = `Belum tersedia untuk ${ent.name}`;
    }
  }

  // ==========================================================================
  // CHART.JS SHARED PLUGINS
  // ==========================================================================

  // Right-side numeric value labels for Horizontal Bar Chart
  const barValueLabelsPlugin = {
    id: "barValueLabels",
    afterDatasetsDraw(chart) {
      if (chart.config.type !== "bar") return;
      const { ctx, data, scales } = chart;
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data.length) return;
      const unit = chart.options.plugins.barValueLabels?.unit || "";
      const decimals = chart.options.plugins.barValueLabels?.decimals ?? 1;

      ctx.save();
      ctx.font = '500 10.5px "IBM Plex Mono", monospace';
      ctx.textBaseline = "middle";
      const rightEdge = scales.x.right + (chart.options.layout?.padding?.right || 0) - 6;
      meta.data.forEach((bar, i) => {
        const val = data.datasets[0].data[i];
        if (val === null || val === undefined) return;
        const label = `${fmtVal(val, decimals)} ${unit}`.trim();
        const tw = ctx.measureText(label).width;
        const x = bar.x + 6;
        if (x + tw > rightEdge && bar.x - bar.base > tw + 14) {
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "right";
          ctx.fillText(label, bar.x - 6, bar.y);
        } else {
          ctx.fillStyle = "#33423d";
          ctx.textAlign = "left";
          ctx.fillText(label, x, bar.y);
        }
      });
      ctx.restore();
    },
  };

  // Vertical year indicator line on Line Chart
  const activeYearMarkerPlugin = {
    id: "activeYearMarker",
    afterDatasetsDraw(chart) {
      if (chart.config.type !== "line") return;
      const activeYear = chart.options.plugins.activeYearMarker?.year;
      if (!activeYear) return;
      const labels = chart.data.labels;
      const idx = labels.indexOf(activeYear);
      if (idx < 0) return;

      const xScale = chart.scales.x;
      const yScale = chart.scales.y;
      const x = xScale.getPixelForValue(idx);
      const { ctx } = chart;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(15, 98, 91, 0.55)";
      ctx.lineWidth = 1.25;
      ctx.moveTo(x, yScale.top);
      ctx.lineTo(x, yScale.bottom);
      ctx.stroke();

      ctx.setLineDash([]);
      const tag = String(activeYear);
      ctx.font = '600 10.5px "IBM Plex Mono", monospace';
      const w = ctx.measureText(tag).width + 10;
      const bx = Math.min(Math.max(x - w / 2, xScale.left), xScale.right - w);
      ctx.fillStyle = "#0f625b";
      ctx.beginPath();
      ctx.roundRect(bx, yScale.top - 18, w, 16, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, bx + w / 2, yScale.top - 10);
      ctx.restore();
    },
  };

  // Crisp slice percentage labels directly on Pie Chart slices >= 6%
  const piePctLabelsPlugin = {
    id: "piePctLabels",
    afterDatasetsDraw(chart) {
      if (chart.config.type !== "pie") return;
      const meta = chart.getDatasetMeta(0);
      const vals = chart.data.datasets[0].data || [];
      const total = vals.reduce((a, b) => a + (Number(b) || 0), 0);
      if (!total) return;

      const { ctx } = chart;
      ctx.save();
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      meta.data.forEach((arc, i) => {
        const pct = (vals[i] / total) * 100;
        if (pct < 5.5) return;
        const pos = arc.tooltipPosition();
        ctx.fillText(`${fmt1.format(pct)}%`, pos.x, pos.y);
      });
      ctx.restore();
    },
  };

  // ==========================================================================
  // 1. BAR CHART (Chart.js `bar`, horizontal)
  // ==========================================================================

  function updateBarChart() {
    const group = state.barGroup;
    const metric = state.barMetric;
    const year = state.year;
    const metricIdx = IDX[metric];
    const isCum = metric === "cum";
    const unit = metric === "co2" ? "Mt" : metric === "pc" ? "t" : "Gt";
    const axisLabel =
      metric === "co2"
        ? "Emisi CO₂ (Juta Ton / Mt)"
        : metric === "pc"
        ? "Emisi CO₂ per Kapita (Ton / Orang)"
        : "Emisi Kumulatif (Miliar Ton / Gt)";
    const decimals = metric === "pc" ? 2 : 1;

    let candidates = [];
    if (group === "top10") {
      candidates = getCountriesOnly();
    } else if (group === "asean") {
      candidates = state.data.meta.asean.map((c) => state.data.entities[c]).filter(Boolean);
    } else if (group === "continent") {
      candidates = state.data.meta.continents.map((c) => state.data.entities[c]).filter(Boolean);
    } else if (group === "income") {
      candidates = state.data.meta.incomeGroups.map((c) => state.data.entities[c]).filter(Boolean);
    }

    let items = candidates
      .map((ent) => {
        const r = getRow(ent.code, year);
        let val = r ? r[metricIdx] : null;
        if (isCum && val !== null) val = val / 1000;
        return { code: ent.code, label: ent.name, val };
      })
      .filter((x) => x.val !== null && x.val > 0)
      .sort((a, b) => b.val - a.val);

    let extraNote = "";
    if (group === "top10") {
      items = items.slice(0, 10);
      const sel = state.data.entities[state.selectedEntity];
      if (sel && sel.type === "country" && !items.some((x) => x.code === sel.code)) {
        const r = getRow(sel.code, year);
        let v = r ? r[metricIdx] : null;
        if (isCum && v !== null) v = v / 1000;
        if (v !== null && v > 0) {
          const rk = getRankForCountry(sel.code, year, metricIdx);
          items.push({
            code: sel.code,
            label: `${sel.name} (#${rk ? rk.rank : "?"})`,
            val: v,
          });
          extraNote = `${sel.name} ditambahkan di bawah Top 10 untuk memudahkan perbandingan langsung.`;
        }
      }
    }

    const labels = items.map((x) => x.label);
    const values = items.map((x) => x.val);
    const bgColors = items.map((x) => {
      if (x.code === state.selectedEntity) return COLORS.accent;
      if (x.code === "IDN" && state.selectedEntity === "OWID_WRL") return "#2c8279";
      return COLORS.neutralBar;
    });

    const subtitleMap = {
      top10: `10 negara tertinggi untuk metrik ${metric === "co2" ? "Total CO₂" : metric === "pc" ? "per kapita" : "kumulatif"} (${year}).`,
      asean: `Perbandingan negara-negara kawasan ASEAN tahun ${year}.`,
      continent: `Perbandingan agregat 6 benua/kawasan dunia tahun ${year}.`,
      income: `Perbandingan menurut klasifikasi pendapatan World Bank/OWID tahun ${year}.`,
    };
    document.getElementById("barSubtitle").textContent = subtitleMap[group];
    document.getElementById("barNote").textContent =
      extraNote ||
      (group === "top10" && state.selectedEntity === "OWID_WRL" && items.some((x) => x.code === "IDN")
        ? "Indonesia disorot dengan warna hijau toska. Klik batang mana pun untuk memfilter dashboard."
        : "Klik salah satu batang grafik untuk fokus ke negara atau kawasan tersebut.");

    const config = {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: axisLabel,
            data: values,
            backgroundColor: bgColors,
            hoverBackgroundColor: COLORS.accentSoft,
            borderRadius: 4,
            barThickness: items.length > 10 ? 18 : 22,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 240 },
        layout: { padding: { right: window.innerWidth < 520 ? 10 : 76 } },
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const idx = elements[0].index;
          const picked = items[idx];
          if (picked && state.data.entities[picked.code]) {
            setEntity(picked.code);
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#15201d",
            padding: 10,
            titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: "700" },
            bodyFont: { family: "'IBM Plex Mono', monospace", size: 11.5 },
            callbacks: {
              label: (ctx) => `${fmtVal(ctx.parsed.x, decimals)} ${unit} CO₂`,
            },
          },
          barValueLabels: { unit, decimals },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: "#ebefeb" },
            border: { display: false },
            ticks: {
              font: { family: "'IBM Plex Mono', monospace", size: 10.5 },
              color: "#5c6b66",
              callback: (v) => fmtInt.format(v),
            },
            title: {
              display: true,
              text: axisLabel,
              color: "#52605b",
              font: { size: 11, weight: "600" },
            },
          },
          y: {
            grid: { display: false },
            border: { color: "#dce1dc" },
            ticks: {
              color: "#1f2e29",
              font: { size: 11.5, weight: "500" },
            },
          },
        },
      },
      plugins: [barValueLabelsPlugin],
    };

    const canvas = document.getElementById("barChart");
    canvas.style.cursor = "pointer";
    if (barChart) {
      barChart.destroy();
      barChart = null;
    }
    barChart = new Chart(canvas, config);
  }

  // ==========================================================================
  // 2. PIE CHART (Chart.js `pie`)
  // ==========================================================================

  function updatePieChart() {
    const mode = state.pieMode;
    const year = state.year;
    const code = mode === "region" ? "OWID_WRL" : state.selectedEntity;
    const ent = state.data.entities[code];
    const row = getRow(code, year);

    let entries = [];
    if (mode === "fuel" && row) {
      entries = Object.entries(COLORS.fuel)
        .map(([key, info]) => ({
          label: info.label,
          color: info.color,
          value: row[IDX[key]] && row[IDX[key]] > 0 ? row[IDX[key]] : 0,
        }))
        .filter((e) => e.value > 0)
        .sort((a, b) => b.value - a.value);
      document.getElementById("pieSubtitle").textContent =
        `Bauran sumber emisi CO₂ untuk ${ent.name} pada tahun ${year}.`;
      document.getElementById("pieNote").textContent =
        "Berdasarkan emisi bahan bakar fosil dan industri (belum termasuk perubahan tata guna lahan / LULUCF).";
    } else if (mode === "region") {
      const wrlCo2 = row ? row[IDX.co2] : null;
      entries = state.data.meta.continents
        .map((c) => {
          const ce = state.data.entities[c];
          const cr = getRow(c, year);
          return {
            label: ce.name,
            color: COLORS.continents[c],
            value: cr && cr[IDX.co2] > 0 ? cr[IDX.co2] : 0,
          };
        })
        .filter((e) => e.value > 0)
        .sort((a, b) => b.value - a.value);

      const contSum = entries.reduce((acc, e) => acc + e.value, 0);
      if (wrlCo2 && wrlCo2 - contSum > 5) {
        entries.push({
          label: "Bunker Int'l / Lainnya",
          color: COLORS.continents.BUNKER,
          value: +(wrlCo2 - contSum).toFixed(2),
        });
      }
      document.getElementById("pieSubtitle").textContent =
        `Kontribusi masing-masing kawasan terhadap total emisi dunia tahun ${year}.`;
      document.getElementById("pieNote").textContent =
        "Bunker Int'l mencakup penerbangan dan pelayaran internasional yang tidak diatribusikan ke satu negara.";
    }

    const total = entries.reduce((acc, e) => acc + e.value, 0);
    const emptyEl = document.getElementById("pieEmpty");
    const legendEl = document.getElementById("pieLegend");
    const canvas = document.getElementById("pieChart");

    if (!total) {
      emptyEl.hidden = false;
      canvas.style.visibility = "hidden";
      legendEl.innerHTML = "";
      if (pieChart) {
        pieChart.destroy();
        pieChart = null;
      }
      return;
    }

    emptyEl.hidden = true;
    canvas.style.visibility = "visible";

    // Render crisp custom legend with exact Mt & % values
    legendEl.innerHTML = entries
      .map((e) => {
        const pct = (e.value / total) * 100;
        return `
          <li>
            <span class="legend-dot" style="background:${e.color}"></span>
            <span class="legend-name" title="${esc(e.label)}">${esc(e.label)}</span>
            <span class="legend-val">${fmt1.format(pct)}%</span>
          </li>`;
      })
      .join("");

    const config = {
      type: "pie",
      data: {
        labels: entries.map((e) => e.label),
        datasets: [
          {
            data: entries.map((e) => e.value),
            backgroundColor: entries.map((e) => e.color),
            borderColor: "#ffffff",
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 240 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#15201d",
            padding: 10,
            titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: "700" },
            bodyFont: { family: "'IBM Plex Mono', monospace", size: 11.5 },
            callbacks: {
              label: (ctx) => {
                const v = ctx.parsed;
                const pct = (v / total) * 100;
                return `${fmtCompactMt(v)} Mt (${fmt1.format(pct)}%)`;
              },
            },
          },
        },
      },
      plugins: [piePctLabelsPlugin],
    };

    if (pieChart) {
      pieChart.destroy();
      pieChart = null;
    }
    pieChart = new Chart(canvas, config);
  }

  // ==========================================================================
  // 3. LINE CHART (Chart.js `line`)
  // ==========================================================================

  function updateLineChart() {
    const startYear = state.lineStartYear;
    const endYear = state.data.meta.yearMax;
    const years = [];
    for (let y = startYear; y <= endYear; y++) years.push(y);

    const mode = state.lineMode;
    const selCode = state.selectedEntity;
    const selEnt = state.data.entities[selCode];

    let datasets = [];
    let isStacked = false;
    let yTitle = "";
    let unit = "Mt";
    let decimals = 1;

    if (mode === "fuel_stack") {
      isStacked = true;
      yTitle = "Emisi CO₂ per Sumber (Mt)";
      const fuelKeys = ["coal", "oil", "gas", "cem", "flr", "oth"];
      datasets = fuelKeys
        .map((key) => {
          const info = COLORS.fuel[key];
          const series = years.map((y) => {
            const r = getRow(selCode, y);
            return r && r[IDX[key]] !== null ? r[IDX[key]] : 0;
          });
          const hasAny = series.some((v) => v > 0);
          if (!hasAny) return null;
          return {
            label: info.label,
            data: series,
            borderColor: info.color,
            backgroundColor: info.color + "cc",
            borderWidth: 1,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0.15,
          };
        })
        .filter(Boolean);

      document.getElementById("lineSubtitle").textContent =
        `Evolusi bauran sumber emisi CO₂ untuk ${selEnt.name} (${startYear}–${endYear}).`;
      document.getElementById("lineNote").textContent =
        "Mode area bertumpuk (stacked) memperlihatkan perubahan dominasi bahan bakar fosil dari waktu ke waktu.";
    } else {
      const isPc = mode === "compare_pc";
      const metricIdx = isPc ? IDX.pc : IDX.co2;
      unit = isPc ? "t" : "Mt";
      decimals = isPc ? 2 : 1;
      yTitle = isPc ? "Emisi CO₂ per Kapita (t / orang)" : "Total Emisi CO₂ (Mt)";

      let compareCodes = [];
      if (selCode === "OWID_WRL") {
        compareCodes = isPc
          ? ["USA", "CHN", "OWID_EU27", "OWID_WRL", "IDN", "IND"]
          : ["CHN", "USA", "IND", "OWID_EU27", "IDN"];
      } else if (isPc) {
        compareCodes = [selCode, "OWID_WRL", "USA", "CHN", "IDN"].filter(
          (v, i, a) => a.indexOf(v) === i
        );
        // Remove duplicates and cap at 5
        compareCodes = compareCodes.slice(0, 5);
      } else {
        // When inspecting a single country on Total CO2, avoid dwarfing smaller countries under World (39,000 Mt)
        compareCodes =
          selEnt.type === "country" && selCode !== "CHN" && selCode !== "USA"
            ? [selCode, ...getPeerCountries(selCode)].slice(0, 5)
            : [selCode, "OWID_WRL", "CHN", "USA", "IDN"]
                .filter((v, i, a) => a.indexOf(v) === i)
                .slice(0, 5);
      }

      datasets = compareCodes
        .map((code, i) => {
          const ent = state.data.entities[code];
          if (!ent) return null;
          const isFocus = code === selCode;
          const color = COLORS.comparePalette[i % COLORS.comparePalette.length];
          return {
            label: ent.name,
            data: years.map((y) => {
              const r = getRow(code, y);
              return r ? r[metricIdx] : null;
            }),
            borderColor: color,
            backgroundColor: color,
            borderWidth: isFocus ? 2.8 : 1.75,
            borderDash: code === "OWID_WRL" && selCode !== "OWID_WRL" ? [5, 4] : [],
            pointRadius: 0,
            pointHoverRadius: 4.5,
            spanGaps: true,
            tension: 0.16,
          };
        })
        .filter(Boolean);

      document.getElementById("lineSubtitle").textContent = isPc
        ? `Perbandingan intensitas emisi per penduduk (${startYear}–${endYear}) dengan ${selEnt.name} disorot.`
        : selCode === "OWID_WRL"
        ? `Perbandingan lintasan total emisi CO₂ emitor utama dan Indonesia (${startYear}–${endYear}).`
        : `Perbandingan lintasan total emisi CO₂ (${startYear}–${endYear}) dengan ${selEnt.name} disorot.`;
      document.getElementById("lineNote").textContent =
        selEnt.type === "country" && !isPc && selCode !== "CHN" && selCode !== "USA"
          ? `Untuk menjaga keterbacaan skala, ${selEnt.name} dibandingkan dengan negara sejawat di kawasan yang sama.`
          : "Arahkan kursor ke grafik untuk membaca nilai pasti setiap tahun; geser slider tahun di atas untuk memindahkan garis penanda vertikal.";
    }

    const config = {
      type: "line",
      data: { labels: years, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 20 } },
        plugins: {
          legend: {
            position: "top",
            align: "start",
            labels: {
              usePointStyle: true,
              pointStyle: "line",
              boxWidth: 18,
              padding: 14,
              color: "#2c3b36",
              font: { size: 12, weight: "500" },
            },
          },
          tooltip: {
            backgroundColor: "#15201d",
            padding: 10,
            titleFont: { family: "'IBM Plex Mono', monospace", size: 12, weight: "600" },
            bodyFont: { family: "'IBM Plex Mono', monospace", size: 11.2 },
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${ctx.parsed.y !== null ? fmtVal(ctx.parsed.y, decimals) + " " + unit : "—"}`,
            },
          },
          activeYearMarker: { year: state.year },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#dce1dc" },
            ticks: {
              maxTicksLimit: 10,
              color: "#5c6b66",
              font: { family: "'IBM Plex Mono', monospace", size: 10.5 },
            },
            title: {
              display: true,
              text: "Tahun",
              color: "#52605b",
              font: { size: 11, weight: "600" },
            },
          },
          y: {
            stacked: isStacked,
            beginAtZero: true,
            grid: { color: "#ebefeb" },
            border: { display: false },
            ticks: {
              color: "#5c6b66",
              font: { family: "'IBM Plex Mono', monospace", size: 10.5 },
              callback: (v) => fmtInt.format(v),
            },
            title: {
              display: true,
              text: yTitle,
              color: "#52605b",
              font: { size: 11, weight: "600" },
            },
          },
        },
      },
      plugins: [activeYearMarkerPlugin],
    };

    const canvas = document.getElementById("lineChart");
    if (lineChart) {
      lineChart.destroy();
      lineChart = null;
    }
    lineChart = new Chart(canvas, config);
  }

  // Pick 3–4 nearest-magnitude regional peer countries so line scales stay legible
  function getPeerCountries(code) {
    const targetEnt = state.data.entities[code];
    const targetRow = getRow(code, state.year);
    const targetVal = targetRow ? targetRow[IDX.co2] || 0 : 0;

    if (state.data.meta.asean.includes(code)) {
      return ["IDN", "VNM", "THA", "MYS", "PHL"].filter((c) => c !== code).slice(0, 4);
    }

    const sameCont = getCountriesOnly()
      .filter((e) => e.code !== code && e.continent === targetEnt.continent)
      .map((e) => {
        const r = getRow(e.code, state.year);
        return { code: e.code, val: r ? r[IDX.co2] : null };
      })
      .filter((x) => x.val !== null && x.val > 0)
      .sort((a, b) => Math.abs(Math.log(a.val + 1) - Math.log(targetVal + 1)) - Math.abs(Math.log(b.val + 1) - Math.log(targetVal + 1)));

    return sameCont.slice(0, 4).map((x) => x.code);
  }

  // ==========================================================================
  // DYNAMIC DATA-DRIVEN INSIGHTS
  // ==========================================================================

  function updateInsights() {
    const year = state.year;
    const code = state.selectedEntity;
    const ent = state.data.entities[code];
    const row = getRow(code, year);

    const countriesYear = getCountriesOnly()
      .map((e) => {
        const r = getRow(e.code, year);
        return r && r[IDX.co2] > 0 ? { name: e.name, code: e.code, co2: r[IDX.co2], pc: r[IDX.pc], sh: r[IDX.sh], gr: r[IDX.gr] } : null;
      })
      .filter(Boolean);

    const topTotal = [...countriesYear].sort((a, b) => b.co2 - a.co2);
    const top3Share = topTotal.slice(0, 3).reduce((acc, x) => acc + (x.sh || 0), 0);

    // Card 1: Global concentration
    const insight1 = topTotal.length >= 3
      ? {
          kicker: `Konsentrasi Emisi · ${year}`,
          text: `Tiga negara emitor terbesar — <strong>${esc(topTotal[0].name)}</strong> (${fmt1.format(topTotal[0].sh)}%), <strong>${esc(topTotal[1].name)}</strong> (${fmt1.format(topTotal[1].sh)}%), dan <strong>${esc(topTotal[2].name)}</strong> (${fmt1.format(topTotal[2].sh)}%) — menyumbang sekitar <strong>${fmt1.format(top3Share)}%</strong> total emisi CO₂ dunia.`,
        }
      : { kicker: `Ringkasan · ${year}`, text: "Data peringkat tidak cukup untuk tahun ini." };

    // Card 2: Dominant fuel source of selected entity
    let insight2 = { kicker: "Bauran Energi", text: `Rincian sumber emisi belum tersedia untuk ${esc(ent.name)} pada ${year}.` };
    if (row && row[IDX.co2] > 0) {
      const fuels = Object.entries(COLORS.fuel)
        .map(([k, info]) => ({ label: info.label, val: row[IDX[k]] || 0 }))
        .filter((f) => f.val > 0)
        .sort((a, b) => b.val - a.val);
      if (fuels.length) {
        const dom = fuels[0];
        const pct = (dom.val / row[IDX.co2]) * 100;
        const second = fuels[1] ? `, diikuti <strong>${esc(fuels[1].label)}</strong> (${fmt1.format((fuels[1].val / row[IDX.co2]) * 100)}%)` : "";
        insight2 = {
          kicker: `Sumber Dominan · ${esc(ent.name)}`,
          text: `Pada tahun ${year}, <strong>${esc(dom.label)}</strong> menjadi penyumbang terbesar bagi ${esc(ent.name)} sebesar <strong>${fmtCompactMt(dom.val)} Mt</strong> (${fmt1.format(pct)}%)${second}.`,
        };
      }
    }

    // Card 3: Historical change vs 1990 (or Indonesia benchmark when viewing World)
    let insight3;
    const baseYear = 1990;
    const rBase = getRow(code, baseYear);
    if (code === "OWID_WRL") {
      const idnRow = getRow("IDN", year);
      const idnRank = getRankForCountry("IDN", year, IDX.co2);
      insight3 = idnRow
        ? {
            kicker: `Sorotan Indonesia · ${year}`,
            text: `Indonesia menghasilkan <strong>${fmtCompactMt(idnRow[IDX.co2])} Mt CO₂</strong> (${fmtVal(idnRow[IDX.pc], 2)} t/kapita, pangsa <strong>${fmtVal(idnRow[IDX.sh], 2)}%</strong> dunia)${idnRank ? ` dan berada di peringkat <strong>#${idnRank.rank}</strong> global` : ""}.`,
          }
        : { kicker: "Sorotan Indonesia", text: `Data Indonesia tidak tersedia untuk tahun ${year}.` };
    } else if (row && rBase && row[IDX.co2] > 0 && rBase[IDX.co2] > 0 && year > baseYear) {
      const diffPct = ((row[IDX.co2] - rBase[IDX.co2]) / rBase[IDX.co2]) * 100;
      const word = diffPct >= 0 ? "meningkat" : "menurun";
      insight3 = {
        kicker: `Perubahan Sejak ${baseYear}`,
        text: `Dibandingkan tahun ${baseYear} (${fmtCompactMt(rBase[IDX.co2])} Mt), emisi CO₂ ${esc(ent.name)} pada ${year} ${word} sebesar <strong>${fmt1.format(Math.abs(diffPct))}%</strong> menjadi <strong>${fmtCompactMt(row[IDX.co2])} Mt</strong>.`,
      };
    } else {
      const topPc = [...countriesYear].filter((x) => x.pc !== null).sort((a, b) => b.pc - a.pc)[0];
      insight3 = topPc
        ? {
            kicker: `Emisi per Kapita · ${year}`,
            text: `Emisi per kapita tertinggi tercatat di <strong>${esc(topPc.name)}</strong> sebesar <strong>${fmtVal(topPc.pc, 2)} t/orang</strong>.`,
          }
        : { kicker: "Konteks Historis", text: "Geser tahun ke atas 1990 untuk melihat perbandingan historis." };
    }

    document.getElementById("insightsGrid").innerHTML = [insight1, insight2, insight3]
      .map(
        (item) => `
      <article class="insight-card">
        <div class="insight-kicker">${item.kicker}</div>
        <p class="insight-text">${item.text}</p>
      </article>`
      )
      .join("");
  }

  // ==========================================================================
  // DATA EXPLORER TABLE
  // ==========================================================================

  function updateTable() {
    const year = state.year;
    const q = state.tableSearch.trim().toLowerCase();
    const cont = state.tableContinent;

    let rows = getCountriesOnly()
      .map((ent) => {
        const r = getRow(ent.code, year);
        if (!r || (r[IDX.co2] === null && r[IDX.pc] === null)) return null;
        return {
          code: ent.code,
          name: ent.name,
          nameEn: ent.nameEn || "",
          continent: ent.continent || "Lainnya",
          co2: r[IDX.co2],
          pc: r[IDX.pc],
          sh: r[IDX.sh],
          gr: r[IDX.gr],
          cum: r[IDX.cum] !== null ? r[IDX.cum] / 1000 : null,
        };
      })
      .filter(Boolean);

    // Filter continent & search
    if (cont !== "ALL") rows = rows.filter((x) => x.continent === cont);
    if (q) {
      rows = rows.filter(
        (x) =>
          x.name.toLowerCase().includes(q) ||
          x.nameEn.toLowerCase().includes(q) ||
          x.code.toLowerCase().includes(q)
      );
    }

    // Sort
    const key = state.tableSortKey;
    const dir = state.tableSortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === "string") return av.localeCompare(bv, "id") * dir;
      return (av - bv) * dir;
    });

    const totalRows = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / state.pageSize));
    state.tablePage = Math.min(Math.max(1, state.tablePage), totalPages);
    const startIdx = (state.tablePage - 1) * state.pageSize;
    const slice = rows.slice(startIdx, startIdx + state.pageSize);

    document.getElementById("tableCount").textContent = `${totalRows} negara · ${year}`;
    document.getElementById("pageInfo").textContent = totalRows
      ? `Menampilkan ${startIdx + 1}–${Math.min(startIdx + state.pageSize, totalRows)} dari ${totalRows} (Hal. ${state.tablePage}/${totalPages})`
      : "Tidak ada hasil yang cocok";
    document.getElementById("btnPrevPage").disabled = state.tablePage <= 1;
    document.getElementById("btnNextPage").disabled = state.tablePage >= totalPages;

    const tbody = document.getElementById("tableBody");
    if (!slice.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#5c6b66;padding:24px;">Tidak ditemukan negara untuk filter pencarian saat ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = slice
      .map((item, i) => {
        const sel = item.code === state.selectedEntity ? "selected-row" : "";
        const grClass = item.gr === null ? "" : item.gr > 0 ? "val-up" : item.gr < 0 ? "val-down" : "";
        return `
        <tr data-code="${esc(item.code)}" class="${sel}">
          <td class="col-rank">${startIdx + i + 1}</td>
          <td><span class="country-cell"><span>${esc(item.name)}</span><span class="iso-pill">${esc(item.code)}</span></span></td>
          <td>${esc(item.continent)}</td>
          <td class="num-col">${fmtCompactMt(item.co2)}</td>
          <td class="num-col">${item.pc !== null ? fmtVal(item.pc, 2) : "—"}</td>
          <td class="num-col">${item.sh !== null ? fmtVal(item.sh, 2) + "%" : "—"}</td>
          <td class="num-col ${grClass}">${fmtSignedPct(item.gr)}</td>
          <td class="num-col">${item.cum !== null ? fmtVal(item.cum, 2) : "—"}</td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("tr[data-code]").forEach((tr) => {
      tr.addEventListener("click", () => {
        setEntity(tr.getAttribute("data-code"));
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    // Update sort indicators
    document.querySelectorAll(".data-table thead th.sortable").forEach((th) => {
      const k = th.getAttribute("data-sort");
      const active = k === state.tableSortKey;
      th.classList.toggle("active-sort", active);
      th.querySelector(".sort-ind").textContent = active ? (state.tableSortDir === "asc" ? "↑" : "↓") : "";
    });
  }

  // ==========================================================================
  // STATE UPDATERS & UI SYNC
  // ==========================================================================

  function populateEntitySelect() {
    const select = document.getElementById("entitySelect");
    const entities = Object.values(state.data.entities);

    const groups = [
      { label: "Global", items: entities.filter((e) => e.type === "world") },
      { label: "Kawasan / Benua", items: entities.filter((e) => e.type === "continent" || e.type === "group").sort((a, b) => a.name.localeCompare(b.name, "id")) },
      { label: "Kelompok Pendapatan", items: entities.filter((e) => e.type === "income") },
      { label: "Negara", items: entities.filter((e) => e.type === "country").sort((a, b) => a.name.localeCompare(b.name, "id")) },
    ];

    select.innerHTML = groups
      .map(
        (g) =>
          `<optgroup label="${esc(g.label)}">${g.items
            .map((item) => `<option value="${esc(item.code)}">${esc(item.name)}${item.type === "country" ? ` (${esc(item.code)})` : ""}</option>`)
            .join("")}</optgroup>`
      )
      .join("");
    select.value = state.selectedEntity;
  }

  function setEntity(code) {
    if (!state.data.entities[code]) return;
    state.selectedEntity = code;
    document.getElementById("entitySelect").value = code;
    document.getElementById("btnIndonesia").classList.toggle("active", code === "IDN");
    const ctx = document.getElementById("contextBar");
    if (code !== "OWID_WRL") {
      const ent = state.data.entities[code];
      ctx.hidden = false;
      document.getElementById("contextLabel").innerHTML = `Fokus aktif: <strong>${esc(ent.name)}</strong> (${esc(ent.continent || ent.type)}) · Tahun ${state.year}`;
    } else {
      ctx.hidden = true;
    }
    renderAll();
  }

  function setYear(year) {
    const min = state.data.meta.yearMin;
    const max = state.data.meta.yearMax;
    state.year = Math.min(max, Math.max(min, Number(year)));
    document.getElementById("yearSlider").value = state.year;
    document.getElementById("yearReadout").textContent = state.year;
    if (state.selectedEntity !== "OWID_WRL") {
      const ent = state.data.entities[state.selectedEntity];
      document.getElementById("contextLabel").innerHTML = `Fokus aktif: <strong>${esc(ent.name)}</strong> (${esc(ent.continent || ent.type)}) · Tahun ${state.year}`;
    }
    renderAll();
  }

  function togglePlay() {
    if (state.isPlaying) {
      stopPlay();
      return;
    }
    state.isPlaying = true;
    document.getElementById("playIcon").hidden = true;
    document.getElementById("pauseIcon").hidden = false;
    document.getElementById("btnPlay").setAttribute("aria-label", "Jeda animasi tahun");

    if (state.year >= state.data.meta.yearMax) {
      setYear(1990);
    }
    state.playTimer = window.setInterval(() => {
      if (state.year >= state.data.meta.yearMax) {
        stopPlay();
        return;
      }
      setYear(state.year + 1);
    }, 320);
  }

  function stopPlay() {
    state.isPlaying = false;
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
    document.getElementById("playIcon").hidden = false;
    document.getElementById("pauseIcon").hidden = true;
    document.getElementById("btnPlay").setAttribute("aria-label", "Putar animasi tahun");
  }

  function renderAll() {
    updateKpis();
    updateWorldMap();
    updateBarChart();
    updatePieChart();
    updateLineChart();
    updateInsights();
    updateTable();
  }

  function bindTabGroup(containerId, attrName, onChange) {
    const container = document.getElementById(containerId);
    container.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        container.querySelectorAll(".seg-btn").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        onChange(btn.getAttribute(attrName));
      });
    });
  }

  function bindEvents() {
    document.getElementById("entitySelect").addEventListener("change", (e) => {
      setEntity(e.target.value);
    });
    document.getElementById("btnIndonesia").addEventListener("click", () => {
      setEntity(state.selectedEntity === "IDN" ? "OWID_WRL" : "IDN");
    });
    document.getElementById("btnBackWorld").addEventListener("click", () => setEntity("OWID_WRL"));
    document.getElementById("btnReset").addEventListener("click", () => {
      stopPlay();
      state.tableSearch = "";
      state.tableContinent = "ALL";
      state.tablePage = 1;
      document.getElementById("tableSearch").value = "";
      document.getElementById("tableContinentFilter").value = "ALL";
      state.year = state.data.meta.yearMax;
      document.getElementById("yearSlider").value = state.year;
      document.getElementById("yearReadout").textContent = state.year;
      setEntity("OWID_WRL");
    });

    document.getElementById("yearSlider").addEventListener("input", (e) => {
      stopPlay();
      setYear(e.target.value);
    });
    document.getElementById("btnPlay").addEventListener("click", togglePlay);

    bindTabGroup("mapMetricTabs", "data-metric", (val) => {
      state.mapMetric = val;
      updateWorldMap();
    });
    bindTabGroup("barGroupTabs", "data-group", (val) => {
      state.barGroup = val;
      updateBarChart();
    });
    bindTabGroup("barMetricTabs", "data-metric", (val) => {
      state.barMetric = val;
      updateBarChart();
    });
    bindTabGroup("pieModeTabs", "data-mode", (val) => {
      state.pieMode = val;
      updatePieChart();
    });
    bindTabGroup("lineModeTabs", "data-mode", (val) => {
      state.lineMode = val;
      updateLineChart();
    });
    bindTabGroup("lineRangeTabs", "data-start", (val) => {
      state.lineStartYear = Number(val);
      updateLineChart();
    });

    document.getElementById("tableSearch").addEventListener("input", (e) => {
      state.tableSearch = e.target.value;
      state.tablePage = 1;
      updateTable();
    });
    document.getElementById("tableContinentFilter").addEventListener("change", (e) => {
      state.tableContinent = e.target.value;
      state.tablePage = 1;
      updateTable();
    });
    document.getElementById("btnPrevPage").addEventListener("click", () => {
      state.tablePage -= 1;
      updateTable();
    });
    document.getElementById("btnNextPage").addEventListener("click", () => {
      state.tablePage += 1;
      updateTable();
    });

    document.querySelectorAll(".data-table thead th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.getAttribute("data-sort");
        if (state.tableSortKey === key) {
          state.tableSortDir = state.tableSortDir === "asc" ? "desc" : "asc";
        } else {
          state.tableSortKey = key;
          state.tableSortDir = key === "name" || key === "continent" ? "asc" : "desc";
        }
        state.tablePage = 1;
        updateTable();
      });
    });
  }

  // ==========================================================================
  // BOOTSTRAP
  // ==========================================================================

  async function init() {
    try {
      const [co2Res, geoRes] = await Promise.all([
        fetch("data/co2-data.json"),
        fetch("data/world-countries.geojson"),
      ]);
      if (!co2Res.ok || !geoRes.ok) {
        throw new Error(`HTTP error (${co2Res.status}/${geoRes.status})`);
      }

      state.data = await co2Res.json();
      state.geo = await geoRes.json();

      // Index rows by year for O(1) lookup
      for (const [code, ent] of Object.entries(state.data.entities)) {
        const map = new Map();
        for (const r of ent.rows) map.set(r[IDX.y], r);
        state.rowIndex[code] = map;
      }

      // Apply Chart.js global defaults
      Chart.defaults.font.family = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
      Chart.defaults.color = "#43524d";

      // Sync meta year labels & slider bounds
      const meta = state.data.meta;
      state.year = meta.yearMax;
      // Optional URL query params for shareable deep-links (e.g. ?country=IDN&year=2020)
      const qs = new URLSearchParams(window.location.search);
      const qYear = Number(qs.get("year"));
      state.year = !Number.isNaN(qYear) && qYear >= meta.yearMin && qYear <= meta.yearMax ? qYear : meta.yearMax;
      const qCountry = (qs.get("country") || "").toUpperCase();
      if (qCountry && state.data.entities[qCountry]) state.selectedEntity = qCountry;
      const qBar = qs.get("bar");
      if (qBar && ["top10", "asean", "continent", "income"].includes(qBar)) state.barGroup = qBar;
      const qPie = qs.get("pie");
      if (qPie && ["fuel", "region"].includes(qPie)) state.pieMode = qPie;
      const qLine = qs.get("line");
      if (qLine && ["compare_co2", "compare_pc", "fuel_stack"].includes(qLine)) state.lineMode = qLine;
      const qMap = qs.get("map");
      if (qMap && ["co2", "pc", "cum", "gr"].includes(qMap)) state.mapMetric = qMap;

      const slider = document.getElementById("yearSlider");
      slider.min = meta.yearMin;
      slider.max = meta.yearMax;
      slider.value = state.year;
      document.getElementById("yearReadout").textContent = state.year;
      document.getElementById("metaMaxYear").textContent = meta.yearMax;
      document.getElementById("metaGhgYear").textContent = meta.latestGhgYear;
      document.getElementById("metaGenerated").textContent = `Snapshot data: ${meta.generatedAt}`;

      // Sync tab active classes if URL query params were provided
      [
        ["mapMetricTabs", "data-metric", state.mapMetric],
        ["barGroupTabs", "data-group", state.barGroup],
        ["pieModeTabs", "data-mode", state.pieMode],
        ["lineModeTabs", "data-mode", state.lineMode],
      ].forEach(([id, attr, activeVal]) => {
        document.getElementById(id).querySelectorAll(".seg-btn").forEach((b) => {
          const on = b.getAttribute(attr) === activeVal;
          b.classList.toggle("active", on);
          b.setAttribute("aria-selected", on ? "true" : "false");
        });
      });

      populateEntitySelect();
      initWorldMap();
      bindEvents();
      setEntity(state.selectedEntity);
    } catch (err) {
      const banner = document.getElementById("errorBanner");
      banner.hidden = false;
      document.getElementById("errorText").innerHTML =
        `Tidak dapat memuat file dataset (${esc(err.message)}). Jalankan folder ini melalui HTTP server lokal (misalnya <code>python -m http.server</code>) atau buka lewat URL deployment Vercel.`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
