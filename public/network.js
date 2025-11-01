// network.js — map-styled network with collision-free grid + drag & snap

const svg = document.getElementById('network-svg');
const holder = document.getElementById('network-holder');
const btnRelayout = document.getElementById('relayout');

const EMOJI = ['🥗', '🍞', '🥪', '🌮', '🍣', '🥖', '🥟']; // 0..6

function cssVar(name, fallback = '#2D3FAB') {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
function colorForSides(s) { return cssVar(`--sides-${s}`); }

async function fetchItems() {
    const res = await fetch('/items', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    const txt = await res.text();
    if (!ct.includes('application/json')) throw new Error(`expected JSON, got: ${ct}. body starts: ${txt.slice(0, 60)}…`);
    return JSON.parse(txt);
}

/* ---------- sizing ---------- */
function sizeCanvas() {
    const r = holder.getBoundingClientRect();
    const W = Math.max(600, Math.floor(r.width));
    const H = Math.max(500, Math.floor(r.height));
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    return { W, H };
}

/* ---------- helpers ---------- */
function rnd(min, max) { return min + Math.random() * (max - min); }
function ensureDefs(root) {
    let defs = root.querySelector('defs');
    if (!defs) { defs = document.createElementNS(root.namespaceURI, 'defs'); root.appendChild(defs); }
    return defs;
}
function svgPoint(evt) {
    const pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
}

/* ---------- districts layout (same vibe) ---------- */
function layoutDistricts(W, H) {
    const margin = 18;
    const gap = 14;

    const topH = Math.max(140, Math.min(0.34 * H, 260));
    const botH = Math.max(160, Math.min(0.38 * H, 300));
    const midH = H - topH - botH - margin * 2;

    const colsTop = 3, colsBot = 4;
    const wTop = (W - margin * 2 - gap * (colsTop - 1)) / colsTop;
    const wBot = (W - margin * 2 - gap * (colsBot - 1)) / colsBot;

    const districts = [];
    for (let i = 0; i < 3; i++) {
        districts.push({
            idx: i,
            x: Math.round(margin + i * (wTop + gap) + rnd(-8, 8)),
            y: Math.round(margin + rnd(-6, 6)),
            w: Math.round(wTop + rnd(-16, 16)),
            h: Math.round(topH + rnd(-12, 12))
        });
    }
    for (let k = 0; k < 4; k++) {
        const i = 3 + k;
        districts.push({
            idx: i,
            x: Math.round(margin + k * (wBot + gap) + rnd(-8, 8)),
            y: Math.round(H - margin - botH + rnd(-6, 6)),
            w: Math.round(wBot + rnd(-16, 16)),
            h: Math.round(botH + rnd(-12, 12))
        });
    }

    const voidRect = {
        x: margin * 1.5,
        y: districts[0].y + districts[0].h + gap + 6,
        w: W - margin * 3,
        h: midH - 10
    };

    return { districts, voidRect };
}

/* ---------- background layers ---------- */
function drawBackgroundLayers(W, H, voidRect) {
    const defs = ensureDefs(svg);

    const dotId = 'void-dots';
    if (!document.getElementById(dotId)) {
        const pat = document.createElementNS(svg.namespaceURI, 'pattern');
        pat.setAttribute('id', dotId);
        pat.setAttribute('patternUnits', 'userSpaceOnUse');
        pat.setAttribute('width', '8'); pat.setAttribute('height', '8');
        const c = document.createElementNS(svg.namespaceURI, 'circle');
        c.setAttribute('cx', '3'); c.setAttribute('cy', '3'); c.setAttribute('r', '1.2');
        c.setAttribute('fill', cssVar('--border', '#999'));
        pat.appendChild(c);
        defs.appendChild(pat);
    }

    const outline = document.createElementNS(svg.namespaceURI, 'path');
    outline.setAttribute('fill', 'none');
    outline.setAttribute('stroke', cssVar('--border'));
    outline.setAttribute('stroke-width', '2');
    outline.setAttribute('class', 'map-outline');

    const b = 26, pts = [], steps = 18;
    for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push([b + t * (W - 2 * b), b + Math.sin(t * 6.28) * 6]); }
    for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push([W - b + Math.sin(t * 5.1) * 6, b + t * (H - 2 * b)]); }
    for (let i = steps; i >= 0; i--) { const t = i / steps; pts.push([b + t * (W - 2 * b), H - b + Math.sin(t * 4.4) * 6]); }
    for (let i = steps; i >= 0; i--) { const t = i / steps; pts.push([b + Math.sin(t * 5.2) * 6, b + t * (H - 2 * b)]); }
    outline.setAttribute('d', 'M ' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L ') + ' Z');
    svg.appendChild(outline);

    const voidRectEl = document.createElementNS(svg.namespaceURI, 'rect');
    voidRectEl.setAttribute('x', voidRect.x);
    voidRectEl.setAttribute('y', voidRect.y);
    voidRectEl.setAttribute('width', voidRect.w);
    voidRectEl.setAttribute('height', voidRect.h);
    voidRectEl.setAttribute('rx', '12'); voidRectEl.setAttribute('ry', '12');
    voidRectEl.setAttribute('fill', `url(#${dotId})`);
    voidRectEl.setAttribute('opacity', '0.5');
    svg.appendChild(voidRectEl);
}

/* ---------- draw district panel ---------- */
function drawDistrictPanel(layer, d, names) {
    const patId = `shelf-${d.idx}`;
    const defs = ensureDefs(svg);
    if (!document.getElementById(patId)) {
        const pat = document.createElementNS(svg.namespaceURI, 'pattern');
        pat.setAttribute('id', patId);
        pat.setAttribute('patternUnits', 'userSpaceOnUse');
        pat.setAttribute('width', '140'); pat.setAttribute('height', '28');
        const line = document.createElementNS(svg.namespaceURI, 'rect');
        line.setAttribute('x', '0'); line.setAttribute('y', '22');
        line.setAttribute('width', '140'); line.setAttribute('height', '2');
        line.setAttribute('fill', colorForSides(d.idx) + '66');
        pat.appendChild(line);
        defs.appendChild(pat);
    }

    const rect = document.createElementNS(svg.namespaceURI, 'rect');
    rect.setAttribute('x', d.x); rect.setAttribute('y', d.y);
    rect.setAttribute('width', d.w); rect.setAttribute('height', d.h);
    rect.setAttribute('rx', '16'); rect.setAttribute('ry', '16');
    rect.setAttribute('fill', '#fff');
    rect.setAttribute('stroke', colorForSides(d.idx));
    rect.setAttribute('stroke-width', '2');
    rect.setAttribute('class', 'aisle-panel');
    layer.appendChild(rect);

    const overlay = document.createElementNS(svg.namespaceURI, 'rect');
    overlay.setAttribute('x', d.x + 6); overlay.setAttribute('y', d.y + 6);
    overlay.setAttribute('width', d.w - 12); overlay.setAttribute('height', d.h - 12);
    overlay.setAttribute('fill', `url(#${patId})`);
    overlay.setAttribute('opacity', '0.7');
    layer.appendChild(overlay);

    const label = document.createElementNS(svg.namespaceURI, 'text');
    label.setAttribute('x', d.x + 14); label.setAttribute('y', d.y + 24);
    label.setAttribute('class', 'label');
    label.textContent = `${EMOJI[d.idx] || ''} ${d.idx} — ${names[d.idx]}`;
    layer.appendChild(label);
}

/* ---------- grid pack (no overlaps) ---------- */
function makeGridConfig(d, count) {
    const padX = 18, padY = 32, gap = 6;
    const usableW = d.w - padX * 2, usableH = d.h - padY * 2;

    // choose columns so that rows fit comfortably
    let cols = Math.min(12, Math.max(3, Math.round(Math.sqrt(count * (usableW / usableH)))));
    let rows = Math.ceil(count / cols);
    let cellW = Math.floor((usableW - (cols - 1) * gap) / cols);
    let cellH = Math.floor((usableH - (rows - 1) * gap) / rows);

    // if cells too small, adjust columns downward
    while ((cellW < 22 || cellH < 16) && cols > 3) {
        cols--; rows = Math.ceil(count / cols);
        cellW = Math.floor((usableW - (cols - 1) * gap) / cols);
        cellH = Math.floor((usableH - (rows - 1) * gap) / rows);
    }

    return {
        padX, padY, gap, usableW, usableH, cols, rows, cellW, cellH,
        x0: d.x + padX, y0: d.y + padY
    };
}

function cellCenter(g, col, row) {
    const x = g.x0 + col * (g.cellW + g.gap) + g.cellW / 2;
    const y = g.y0 + row * (g.cellH + g.gap) + g.cellH / 2;
    return { x, y };
}

/* ---------- drag + snap helpers ---------- */
function findNearestFreeCell(g, occ, cx, cy) {
    // convert point to approximate cell indices
    const colEst = Math.round((cx - g.x0) / (g.cellW + g.gap));
    const rowEst = Math.round((cy - g.y0) / (g.cellH + g.gap));
    // spiral search for free cell
    const maxR = Math.max(g.cols, g.rows);
    for (let r = 0; r <= maxR; r++) {
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                const c = colEst + dx, rI = rowEst + dy;
                if (dx * dx + dy * dy !== r * r) continue; // ring only
                if (c >= 0 && c < g.cols && rI >= 0 && rI < g.rows) {
                    const k = rI * g.cols + c;
                    if (!occ.has(k)) return { col: c, row: rI };
                }
            }
        }
    }
    // fallback: first free
    for (let r = 0; r < g.rows; r++)
        for (let c = 0; c < g.cols; c++) {
            const k = r * g.cols + c;
            if (!occ.has(k)) return { col: c, row: r };
        }
    return null;
}

function makeDraggable(group, d, g, occ, state) {
    // state: { col, row } for this tile
    const rect = group.querySelector('rect');
    const label = group.querySelector('text');

    let dragging = false, offsetX = 0, offsetY = 0;

    group.addEventListener('pointerdown', (e) => {
        dragging = true;
        group.setPointerCapture(e.pointerId);
        group.classList.add('dragging');
        const p = svgPoint(e);
        const cx = parseFloat(rect.getAttribute('x')) + g.cellW / 2;
        const cy = parseFloat(rect.getAttribute('y')) + g.cellH / 2;
        offsetX = cx - p.x;
        offsetY = cy - p.y;
        // free current cell
        occ.delete(state.row * g.cols + state.col);
    });

    group.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const p = svgPoint(e);
        // center follows pointer with offset, clamped to district inner bounds
        let cx = p.x + offsetX;
        let cy = p.y + offsetY;
        const minX = g.x0 + g.cellW / 2, maxX = g.x0 + g.usableW - g.cellW / 2;
        const minY = g.y0 + g.cellH / 2, maxY = g.y0 + g.usableH - g.cellH / 2;
        cx = Math.max(minX, Math.min(maxX, cx));
        cy = Math.max(minY, Math.min(maxY, cy));

        // update rect & label
        rect.setAttribute('x', cx - g.cellW / 2);
        rect.setAttribute('y', cy - g.cellH / 2);
        label.setAttribute('x', cx);
        label.setAttribute('y', cy + 5);
    });

    function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        group.releasePointerCapture(e.pointerId);
        group.classList.remove('dragging');

        // snap to nearest free cell
        const cx = parseFloat(rect.getAttribute('x')) + g.cellW / 2;
        const cy = parseFloat(rect.getAttribute('y')) + g.cellH / 2;
        const target = findNearestFreeCell(g, occ, cx, cy) || { col: state.col, row: state.row };
        state.col = target.col; state.row = target.row;
        const { x, y } = cellCenter(g, state.col, state.row);
        rect.setAttribute('x', x - g.cellW / 2);
        rect.setAttribute('y', y - g.cellH / 2);
        label.setAttribute('x', x);
        label.setAttribute('y', y + 5);
        // re-occupy cell
        occ.add(state.row * g.cols + state.col);
    }

    group.addEventListener('pointerup', endDrag);
    group.addEventListener('pointercancel', endDrag);
}

/* ---------- edges (hub ring + inner wiring) ---------- */
function drawEdges(edgeLayer, hubs, districts) {
    const netColor = cssVar('--fg');
    for (let i = 0; i < hubs.length; i++) {
        const a = hubs[i], b = hubs[(i + 1) % hubs.length];
        const path = document.createElementNS(svg.namespaceURI, 'path');
        const midY = (a.y + b.y) / 2;
        const d = `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${midY + (i % 2 ? 80 : -80)} ${b.x} ${b.y}`;
        path.setAttribute('d', d);
        path.setAttribute('stroke', netColor);
        path.setAttribute('stroke-width', '2');
        path.setAttribute('fill', 'none');
        path.setAttribute('opacity', '0.7');
        path.setAttribute('class', 'link');
        edgeLayer.appendChild(path);
    }

    const panelsByIdx = Object.fromEntries(districts.map(d => [d.idx, d]));
    hubs.forEach(h => {
        const d = panelsByIdx[h.sides];
        for (let k = 0; k < 8; k++) {
            const x = rnd(d.x + 16, d.x + d.w - 16);
            const y = rnd(d.y + 30, d.y + d.h - 16);
            const line = document.createElementNS(svg.namespaceURI, 'line');
            line.setAttribute('x1', h.x); line.setAttribute('y1', h.y);
            line.setAttribute('x2', x); line.setAttribute('y2', y);
            line.setAttribute('stroke', netColor);
            line.setAttribute('stroke-width', '1.5');
            line.setAttribute('opacity', '0.35');
            edgeLayer.appendChild(line);
        }
    });
}

/* ---------- main draw ---------- */
async function draw() {
    const data = await fetchItems();
    window.CUBE_NAMES = data.names;

    const { W, H } = sizeCanvas();
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const { districts, voidRect } = layoutDistricts(W, H);
    drawBackgroundLayers(W, H, voidRect);

    const panelsLayer = document.createElementNS(svg.namespaceURI, 'g'); svg.appendChild(panelsLayer);
    const edgesLayer = document.createElementNS(svg.namespaceURI, 'g'); svg.appendChild(edgesLayer);
    const tilesLayer = document.createElementNS(svg.namespaceURI, 'g'); svg.appendChild(tilesLayer);
    const hubsLayer = document.createElementNS(svg.namespaceURI, 'g'); svg.appendChild(hubsLayer);

    districts.forEach(d => drawDistrictPanel(panelsLayer, d, data.names));

    const hubs = districts.map(d => ({
        sides: d.idx, x: d.x + d.w / 2, y: d.y + d.h / 2
    }));
    hubs.forEach(h => {
        const c = document.createElementNS(svg.namespaceURI, 'circle');
        c.setAttribute('cx', h.x); c.setAttribute('cy', h.y); c.setAttribute('r', '8');
        c.setAttribute('fill', '#fff'); c.setAttribute('stroke', colorForSides(h.sides)); c.setAttribute('stroke-width', '3');
        hubsLayer.appendChild(c);
    });

    drawEdges(edgesLayer, hubs, districts);

    // ----- build non-overlapping grid tiles + make them draggable -----
    for (let i = 0; i < data.names.length; i++) {
        const items = (data.groups[String(i)] || []).slice().sort((a, b) => a.localeCompare(b));
        const d = districts.find(dd => dd.idx === i);
        const g = makeGridConfig(d, items.length);
        const occ = new Set(); // occupied cells (key = row*cols + col)

        items.forEach((name, idx) => {
            const row = Math.floor(idx / g.cols);
            const col = idx % g.cols;
            const { x, y } = cellCenter(g, Math.min(col, g.cols - 1), Math.min(row, g.rows - 1));

            const group = document.createElementNS(svg.namespaceURI, 'g');
            group.setAttribute('class', 'node item draggable');
            tilesLayer.appendChild(group);

            const rect = document.createElementNS(svg.namespaceURI, 'rect');
            rect.setAttribute('x', x - g.cellW / 2);
            rect.setAttribute('y', y - g.cellH / 2);
            rect.setAttribute('rx', '9'); rect.setAttribute('ry', '9');
            rect.setAttribute('width', g.cellW);
            rect.setAttribute('height', g.cellH);
            rect.setAttribute('fill', '#fff');
            rect.setAttribute('stroke', colorForSides(i));
            rect.setAttribute('stroke-width', '2');
            group.appendChild(rect);

            const text = document.createElementNS(svg.namespaceURI, 'text');
            text.setAttribute('x', x);
            text.setAttribute('y', y + 5);
            text.setAttribute('text-anchor', 'middle');
            text.setAttribute('class', 'label small');
            text.textContent = name;
            group.appendChild(text);

            const state = { col: Math.min(col, g.cols - 1), row: Math.min(row, g.rows - 1) };
            occ.add(state.row * g.cols + state.col);
            makeDraggable(group, d, g, occ, state);
        });
    }
}

/* ---------- boot, resize, hooks ---------- */
let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(draw, 120);
});
document.addEventListener('DOMContentLoaded', draw);
btnRelayout?.addEventListener('click', draw);
window.reloadNetwork = draw; // called by the classifier after learning
