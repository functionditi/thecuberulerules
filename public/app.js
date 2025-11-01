// app.js — classifier + live refresh

const input = document.getElementById('food');
const out = document.getElementById('out');

if (input) {
    input.addEventListener('keydown', async (e) => {
        if (e.key !== 'Enter') return;
        const q = input.value.trim();
        if (!q) return;
        out.textContent = 'classifying…';
        try {
            const res = await fetch('/classify?q=' + encodeURIComponent(q));
            if (!res.ok) throw new Error('server error: ' + res.status);
            const data = await res.json();

            if (data.sides == null || data.category === 'unknown') {
                out.innerText = `${data.canonicalName} → unknown\n${data.rationale || ''}`;
            } else {
                const learnedNote = data.learned ? ' • learned & saved' : '';
                out.innerText = `${data.canonicalName} → ${data.category} (${data.sides}/6)${learnedNote}\n${data.rationale || ''}`;
            }

            if (window.reloadNetwork) window.reloadNetwork();
        } catch (err) {
            out.textContent = 'sorry, something broke. ' + err.message;
        }
    });
}
