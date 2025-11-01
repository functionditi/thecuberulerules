// aisles.js — linear shelves fed by /items

const aislesHolder = document.getElementById('aisles-holder');
const refreshAislesBtn = document.getElementById('refreshAisles');
const EMOJI = ['🥗', '🍞', '🥪', '🌮', '🍣', '🥖', '🥟']; // 0..6

async function fetchItems() {
    const res = await fetch('/items', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}…`);
    if (!ct.includes('application/json')) throw new Error(`expected JSON, got: ${ct}. body starts: ${text.slice(0, 60)}…`);
    return JSON.parse(text);
}

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

function renderAisles(data) {
    aislesHolder.innerHTML = '';
    for (let i = 0; i < data.names.length; i++) {
        const aisle = el('div', 'aisle');

        const label = el('div', 'aisle-label');
        label.innerHTML = `<div class="aisle-title"><span>${EMOJI[i] || ''}</span><span>${i} — ${data.names[i]}</span></div>`;
        aisle.appendChild(label);

        const shelf = el('div', 'shelf sides-' + i);
        shelf.setAttribute('role', 'list');

        const items = data.groups[String(i)] || [];
        if (!items.length) shelf.appendChild(el('div', 'tile empty', '— empty —'));
        else items.forEach(name => {
            const t = el('button', 'tile', `<span class="tile-name">${name}</span>`);
            t.addEventListener('click', async () => {
                t.disabled = true; t.classList.add('loading');
                try { const res = await fetch('/classify?q=' + encodeURIComponent(name)); const j = await res.json(); t.title = `${j.category} (${j.sides}/6)`; } catch { }
                t.disabled = false; t.classList.remove('loading');
            });
            shelf.appendChild(t);
        });

        aisle.appendChild(shelf);
        aislesHolder.appendChild(aisle);
    }
}

async function loadAndRenderAisles() {
    try { renderAisles(await fetchItems()); }
    catch (e) { aislesHolder.innerHTML = `<div class="out">failed to load aisles: ${e.message}</div>`; }
}
refreshAislesBtn.addEventListener('click', loadAndRenderAisles);
document.addEventListener('DOMContentLoaded', loadAndRenderAisles);

// expose global so the classifier can trigger live refresh
window.reloadAisles = loadAndRenderAisles;
