// tree.js
const holder = document.getElementById('tree-holder');
const refreshBtn = document.getElementById('refreshTree');
const COLOR = '#1A0089';

async function fetchItems() {
    const res = await fetch('/items');
    if (!res.ok) throw new Error('items fetch failed');
    return res.json();
}

function renderTree(data) {
    holder.innerHTML = ''; // clear

    // Build hierarchy: root -> categories -> items
    const categories = data.names.map((name, idx) => ({
        label: `${idx} — ${name}`,
        idx,
        items: data.groups[String(idx)] || []
    }));

    // layout constants
    const margin = { top: 40, left: 40, right: 40, bottom: 40 };
    const colX = { root: 80, cat: 300, leaf: 560 };
    const rowGap = 80;           // spacing between categories
    const leafGap = 24;          // spacing between leaves
    const rootY = margin.top + rowGap * (categories.length - 1) / 2;

    // compute cat positions first
    const catPos = categories.map((c, i) => ({
        idx: c.idx,
        x: colX.cat,
        y: margin.top + i * rowGap,
        label: c.label,
        count: c.items.length
    }));

    // compute leaf positions, centered under each category
    const leaves = [];
    catPos.forEach(cp => {
        const items = categories[cp.idx].items;
        const blockH = (items.length - 1) * leafGap;
        const startY = cp.y - blockH / 2;
        items.forEach((name, i) => {
            leaves.push({
                parent: cp,
                name,
                x: colX.leaf,
                y: Math.round(startY + i * leafGap)
            });
        });
    });

    // SVG canvas height auto-fits to last cat/leaves
    const allYs = [
        rootY,
        ...catPos.map(d => d.y),
        ...leaves.map(d => d.y)
    ];
    const H = Math.max(...allYs) + margin.bottom;
    const W = colX.leaf + margin.right;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    holder.appendChild(svg);

    // root node
    const root = { x: colX.root, y: rootY, label: 'Cube Rule' };

    // links: root -> cats
    catPos.forEach(cat => {
        const path = document.createElementNS(svg.namespaceURI, 'path');
        const d = `M ${root.x} ${root.y} C ${(root.x + cat.x) / 2} ${root.y}, ${(root.x + cat.x) / 2} ${cat.y}, ${cat.x} ${cat.y}`;
        path.setAttribute('d', d);
        path.setAttribute('class', 'link');
        svg.appendChild(path);
    });

    // links: cats -> leaves
    leaves.forEach(leaf => {
        const path = document.createElementNS(svg.namespaceURI, 'path');
        const d = `M ${leaf.parent.x} ${leaf.parent.y} C ${(leaf.parent.x + leaf.x) / 2} ${leaf.parent.y}, ${(leaf.parent.x + leaf.x) / 2} ${leaf.y}, ${leaf.x} ${leaf.y}`;
        path.setAttribute('d', d);
        path.setAttribute('class', 'link');
        svg.appendChild(path);
    });

    // draw nodes (root)
    drawNode(svg, root.x, root.y, root.label, true);

    // draw cat nodes
    catPos.forEach(cat => {
        drawNode(svg, cat.x, cat.y, cat.label + `  `, false, `${categories[cat.idx].items.length} items`);
    });

    // draw leaves
    leaves.forEach(leaf => {
        drawNode(svg, leaf.x, leaf.y, leaf.name);
    });
}

function drawNode(svg, x, y, label, isRoot = false, chipText = null) {
    const g = document.createElementNS(svg.namespaceURI, 'g');
    g.setAttribute('class', 'node');
    svg.appendChild(g);

    const r = isRoot ? 10 : 6;
    const circle = document.createElementNS(svg.namespaceURI, 'circle');
    circle.setAttribute('cx', x);
    circle.setAttribute('cy', y);
    circle.setAttribute('r', r);
    g.appendChild(circle);

    const text = document.createElementNS(svg.namespaceURI, 'text');
    text.setAttribute('x', x + 14);
    text.setAttribute('y', y + 5);
    text.textContent = label;
    g.appendChild(text);

    if (chipText) {
        const foreign = document.createElementNS(svg.namespaceURI, 'foreignObject');
        foreign.setAttribute('x', x + 14 + (label.length * 7));
        foreign.setAttribute('y', y - 9);
        foreign.setAttribute('width', 120);
        foreign.setAttribute('height', 24);
        const div = document.createElement('div');
        div.setAttribute('class', 'cat-chip');
        div.textContent = chipText;
        foreign.appendChild(div);
        g.appendChild(foreign);
    }
}

async function loadAndRender() {
    try {
        const data = await fetchItems();
        renderTree(data);
    } catch (e) {
        holder.innerHTML = `<div class="out">failed to load tree: ${e.message}</div>`;
    }
}

async function fetchItems() {
    const res = await fetch('/items', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}...`);
    if (!ct.includes('application/json')) throw new Error(`expected JSON, got: ${ct}. body starts: ${text.slice(0, 60)}...`);
    return JSON.parse(text);
}


refreshBtn.addEventListener('click', loadAndRender);

// auto-load on first show
document.addEventListener('DOMContentLoaded', loadAndRender);
