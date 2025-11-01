// server.js — express v5 + static frontend + cube-rule api (esm)

import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/assets', express.static(path.join(__dirname, 'assets')));

// ---------- data utils ----------
const DATA_DIR = path.join(__dirname, 'data');
const CATALOG_PATH = path.join(DATA_DIR, 'catalog.json');
const normalize = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

function ensureData() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(CATALOG_PATH)) fs.writeFileSync(CATALOG_PATH, '{}', 'utf8');
}
function loadCatalog() {
    try {
        ensureData();
        const raw = fs.readFileSync(CATALOG_PATH, 'utf8') || '{}';
        const obj = JSON.parse(raw);
        const norm = {};
        for (const [k, v] of Object.entries(obj)) norm[normalize(k)] = v;
        return norm;
    } catch (e) {
        console.error('catalog load error:', e);
        return {};
    }
}
function saveCatalog(obj) {
    try {
        ensureData();
        fs.writeFileSync(CATALOG_PATH, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
        console.error('catalog save error:', e);
    }
}
let USER_CATALOG = loadCatalog();

// ---------- cube rule data ----------
const MAP = new Map([
    ...['bowl', 'salad', 'poke', 'chirashi', 'tartare', 'cereal', 'nachos'].map(x => [x, 0]),
    ...['toast', 'pizza', 'bruschetta', 'crostini', 'flatbread', 'naan pizza'].map(x => [x, 1]),
    ...['sandwich', 'club', 'blt', 'burger', 'panini', 'katsu sando'].map(x => [x, 2]),
    ...['taco', 'hotdog', 'sub', 'hoagie', 'po boy', 'pie slice'].map(x => [x, 3]),
    ...['wrap', 'burrito', 'temaki', 'spring roll', 'pigs in a blanket'].map(x => [x, 4]),
    ...['pita pocket', 'gyro', 'arepa', 'bread bowl', 'falafel pita'].map(x => [x, 5]),
    ...['calzone', 'dumpling', 'empanada', 'samosa', 'ravioli', 'pierogi', 'bao', 'xiao long bao', 'pasty', 'jamaican patty'].map(x => [x, 6]),
]);
const NAMES = ['structural salad', 'toast', 'sandwich', 'taco', 'sushi', 'bread bowl', 'calzone'];

function ruleBasedClassify(qRaw) {
    const q = normalize(qRaw);
    for (const [k, v] of Object.entries(USER_CATALOG)) {
        if (q === k || q.includes(k)) return { sides: v, category: NAMES[v], rationale: `catalog match: "${k}"` };
    }
    for (const [k, v] of MAP.entries()) {
        if (q === k || q.includes(k)) return { sides: v, category: NAMES[v], rationale: `matched rule: "${k}"` };
    }
    if (/\bbowl\b/.test(q)) return { sides: 0, category: NAMES[0], rationale: 'contains “bowl”' };
    if (/\btoast|pizza|flatbread\b/.test(q)) return { sides: 1, category: NAMES[1], rationale: 'flat, 1-side starch' };
    if (/\bsandwich|burger|panini\b/.test(q)) return { sides: 2, category: NAMES[2], rationale: '2 opposite sides' };
    if (/\btaco|hot\s*dog|sub|hoagie\b/.test(q)) return { sides: 3, category: NAMES[3], rationale: 'U-shaped enclosure' };
    if (/\bwrap|burrito|roll\b/.test(q)) return { sides: 4, category: NAMES[4], rationale: 'tube with open ends' };
    if (/\bpita|bread bowl|arepa|gyro\b/.test(q)) return { sides: 5, category: NAMES[5], rationale: 'open top pocket' };
    if (/\bdumpling|calzone|empanada|samosa|ravioli|bao\b/.test(q)) return { sides: 6, category: NAMES[6], rationale: 'fully sealed' };
    return null;
}

// ---------- gemini fallback ----------
const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const cache = new Map();

async function geminiClassify(food) {
    const key = normalize(food);
    if (cache.has(key)) return cache.get(key);

    const prompt = `classify the food by the cube rule (0–6 starch sides).
return strict JSON: {"sides":0-6,"category":"label","rationale":"short"}.
labels: 0 structural salad, 1 toast, 2 sandwich, 3 taco, 4 sushi, 5 bread bowl, 6 calzone.
food: "${food}"`;

    const resp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    sides: { type: Type.INTEGER, minimum: 0, maximum: 6 },
                    category: { type: Type.STRING, enum: NAMES },
                    rationale: { type: Type.STRING }
                },
                required: ['sides', 'category'],
                additionalProperties: false
            }
        }
    });

    const obj = JSON.parse(resp.text);
    const n = Math.max(0, Math.min(6, Number(obj.sides)));
    const out = { sides: n, category: NAMES[n], rationale: obj.rationale || 'llm inference' };
    cache.set(key, out);
    return out;
}

// ---------- api routes ----------
app.get('/classify', async (req, res) => {
    const q = (req.query.q || '').toString();
    if (!q) return res.status(400).json({ error: 'missing q' });

    const rb = ruleBasedClassify(q);
    if (rb) return res.json({ canonicalName: q, learned: false, ...rb });

    try {
        const aiRes = await geminiClassify(q);
        const key = normalize(q);
        if (!(key in USER_CATALOG)) {
            USER_CATALOG[key] = aiRes.sides;
            saveCatalog(USER_CATALOG);
        }
        return res.json({ canonicalName: q, learned: true, ...aiRes });
    } catch (e) {
        console.error('gemini fallback failed:', e);
        return res.json({
            canonicalName: q,
            learned: false,
            sides: null,
            category: 'unknown',
            rationale: `gemini fallback failed: ${e?.message || 'unknown error'}`
        });
    }
});

app.get('/catalog', (_req, res) => {
    res.type('application/json').json(USER_CATALOG);
});

app.get('/items', (_req, res) => {
    const groups = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set(), 5: new Set(), 6: new Set() };
    for (const [name, sides] of MAP.entries()) groups[sides].add(name);
    for (const [name, sides] of Object.entries(USER_CATALOG)) {
        if (Number.isInteger(sides) && sides >= 0 && sides <= 6) groups[sides].add(name);
    }
    const out = {};
    for (const k of Object.keys(groups)) out[k] = Array.from(groups[k]).sort((a, b) => a.localeCompare(b));
    res.type('application/json').json({ names: NAMES, groups: out });
});

// ---------- spa fallback (use middleware, not app.get('/*')) ----------
app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/classify')) return next();
    if (req.path.startsWith('/catalog')) return next();
    if (req.path.startsWith('/items')) return next();
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------- start ----------
const PORT = 5173;
app.listen(PORT, () => {
    console.log(`app running on http://localhost:${PORT}`);
});
