// lckyones 4: scene memory, relationships, secrets, self-learning banned phrases, protection for your character and twists.
// The model leaves a hidden block (<!--lcky ... -->) at the end of each reply with only what changed.
// The extension merges these blocks (per swipe, so swipe/edit/delete undo them), strips them from the history
// and sends the AI an up-to-date summary + the banned list.

const KEY = 'lckyones';
const NAME = 'lckyones';
const ctx = () => SillyTavern.getContext();
const BLOCK = /<!--\s*lcky\b([\s\S]*?)-->/gi;
const BLOCK_OPEN = /<!--\s*lcky\b[\s\S]*$/i;

const DEFAULT_BANS = [
    'a beat', 'jaw tightened', 'jaw tightens', 'something shifted', 'the air between them', 'let out a breath he didn\'t know',
    'let out a breath she didn\'t know', 'a ghost of a smile', 'eyes darkened', 'voice low and rough', 'barely above a whisper',
    'sent a shiver down', 'electricity', 'a dangerous glint', 'predatory', 'mine', 'you\'re mine', 'look at me', 'say it',
    'something he couldn\'t name', 'something she couldn\'t name', 'the weight of', 'it wasn\'t', 'not unkindly',
];

// Random event: the AI comes up with it from the chat itself.
const TWIST = 'something unexpected happens in this reply, and you decide what it is from what is already in this chat: these people, this place, loose ends, things mentioned in passing, people offscreen. It can be big or small, funny, tense, sad or ordinary, whatever fits best right now. Make it specific to this story, never a stock plot beat, and different from any surprise that already happened earlier in the chat';

const DEFAULTS = {
    on: true,
    state: true, rel: true, truths: true, bans: true,
    banList: DEFAULT_BANS.join('\n'),
    guard: 'stop', aliases: '',
    twistEvery: 0,
    sidebar: true,
    accent: '#d79b9b',
};

/* ---------------- tema ---------------- */
const COLORS = [
    ['rose', '#d79b9b'], ['hot pink', '#f48fb8'], ['red', '#e07070'], ['orange', '#e5a778'], ['yellow', '#e8d27a'],
    ['green', '#8fc79a'], ['turquoise', '#6fc9c1'], ['blue', '#7fb3e0'], ['purple', '#b49be0'], ['lilac', '#d6a8e0'], ['white', '#f0f0f0'], ['grey', '#9a9a9a'],
];
function applyTheme() {
    const c = /^#[0-9a-f]{6}$/i.test(S().accent) ? S().accent : '#d79b9b';
    const rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const mix = (base, t) => '#' + rgb.map((v, i) => Math.round(base[i] + (v - base[i]) * t).toString(16).padStart(2, '0')).join('');
    const K = [0, 0, 0], W = [255, 255, 255], G = [160, 160, 160];
    const [r, g, b] = rgb;
    const set = { bg: '#000000', field: mix(K, .07), line: mix(K, .13), tag: mix(K, .17), track: mix(K, .2), border: mix(K, .24), text: mix(W, .08), text2: mix(W, .17), muted: mix(G, .38), accent: c,
        'on-accent': (r * 299 + g * 587 + b * 114) / 1000 > 140 ? mix(K, .18) : '#ffffff' };
    const st = document.documentElement.style;
    for (const [k, v] of Object.entries(set)) st.setProperty('--lk-' + k, v);
}

function S() {
    const all = ctx().extensionSettings;
    const s = all[KEY] && typeof all[KEY] === 'object' && 'banList' in all[KEY] ? all[KEY] : (all[KEY] = structuredClone(DEFAULTS));
    for (const k of Object.keys(DEFAULTS)) if (s[k] === undefined) s[k] = structuredClone(DEFAULTS[k]);
    return s;
}
function M() {
    const md = ctx().chatMetadata;
    if (!md) return { edits: [], dismissed: [], gone: [], twist: '', bans: '' };
    const m = md[KEY] ??= {};
    m.edits ??= []; m.dismissed ??= []; m.gone ??= []; if (m.lockAt === undefined) m.lockAt = null; m.twist ??= ''; m.sinceTwist ??= 0; m.bans ??= '';
    return m;
}
const save = () => ctx().saveSettingsDebounced();
const saveMeta = () => ctx().saveMetadata?.();
const sub = t => ctx().substituteParams(t);

/* ---------------- estado ---------------- */
const empty = () => ({ place: '', date: '', time: '', present: '', wear: {}, rel: {}, truths: {} });
function applyLines(st, body) {
    for (const raw of String(body).split('\n')) {
        const l = raw.trim().replace(/^[-*•]\s*/, '');
        if (!l) continue;
        let m;
        if ((m = l.match(/^place\s*:\s*(.+)$/i))) st.place = m[1].trim();
        else if ((m = l.match(/^date\s*:\s*(.+)$/i))) st.date = m[1].trim();
        else if ((m = l.match(/^time\s*:\s*(.+)$/i))) st.time = m[1].trim();
        else if ((m = l.match(/^present\s*:\s*(.+)$/i))) st.present = m[1].trim();
        else if ((m = l.match(/^wear(?:s|ing)?\s+(.+?)\s*:\s*(.+)$/i))) { if (m[2].trim() === '-') delete st.wear[m[1].trim()]; else st.wear[m[1].trim()] = m[2].trim(); }
        else if ((m = l.match(/^rel\s+(.+?)\s*(?:>|->|→)\s*(.+?)\s*:\s*(.+)$/i))) st.rel[`${m[1].trim()} > ${m[2].trim()}`] = m[3].trim();
        else if ((m = l.match(/^secret\s+([\w-]+)\s*:\s*(.+)$/i))) { const t = st.truths[m[1]] ??= { text: '', clues: [], revealed: false }; t.text = m[2].trim(); }
        else if ((m = l.match(/^clue\s+([\w-]+)\s*:\s*(.+)$/i))) { const t = st.truths[m[1]]; if (t && !t.clues.includes(m[2].trim())) t.clues.push(m[2].trim()); }
        else if ((m = l.match(/^reveal(?:ed)?\s+([\w-]+)/i))) { if (st.truths[m[1]]) st.truths[m[1]].revealed = true; }
        else if ((m = l.match(/^drop\s+([\w-]+)/i))) delete st.truths[m[1]];
    }
}
function blocksOf(text) { const out = []; let m; BLOCK.lastIndex = 0; while ((m = BLOCK.exec(String(text || '')))) out.push(m[1]); return out; }
function stateAt(upTo) {
    const chat = ctx().chat || [];
    const byKey = new Map();
    for (const ed of M().edits) if (ed.key) byKey.set(ed.key, ed); // old edits without a key are ignored
    let st = empty();
    const end = Math.min(upTo ?? chat.length - 1, chat.length - 1);
    if (byKey.has('start')) st = structuredClone(byKey.get('start').state);
    for (let i = 0; i <= end; i++) {
        const msg = chat[i]; if (!msg) continue;
        const before = new Set(Object.keys(st.truths));
        if (!msg.is_user && !msg.is_system) for (const b of blocksOf(msg.mes)) applyLines(st, b);
        // after the user deleted secrets or reset, the AI can't add new ones until they allow it again
        if (M().lockAt != null && i >= M().lockAt) for (const id of Object.keys(st.truths)) if (!before.has(id)) delete st.truths[id];
        // edits are tied to the message's position, so swiping or regenerating that message doesn't undo them
        const ed = byKey.get('i:' + i) || byKey.get(msgKey(msg));
        if (ed) st = structuredClone(ed.state);
        dropGone(st, i);
    }
    dropGone(st, Infinity);
    return st;
}
// Secrets the user deleted stay deleted: the old blocks that created them are ignored,
// and the same secret written again later (same text) is dropped too.
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function dropGone(st, i) {
    for (const g of M().gone) {
        for (const [id, t] of Object.entries(st.truths)) {
            if ((id === g.id && i < g.at) || (g.text && norm(t.text) === g.text)) delete st.truths[id];
        }
    }
}
const msgKey = msg => msg ? `${msg.send_date || ''}|${msg.swipe_id ?? 0}` : 'start';
// The block goes at the end of the reply. If the model writes "-->" mid-text (an arrow) or forgets to close it,
// the comment closes early and the rest shows in the chat. Here everything from "<!--lcky" to the end becomes one block.
const OPEN = /<!--\s*lcky\b/i;
// Block lines that arrive without the "<!--lcky" (the start was eaten by a "-->" or by the proxy).
const KEYLINE = /^\s*(?:(?:place|date|time|present)\s*:|(?:wear|rel|secret|clue)\s+[^:\n]{1,60}:|(?:reveal|drop)\s+[\w-]+\s*$)/i;
function orphanStart(t) {
    const lines = t.split('\n'); let i = lines.length; let keys = 0;
    while (i > 0) {
        const l = lines[i - 1];
        if (!l.trim() || /^\s*-->\s*$/.test(l)) { i--; continue; }
        if (KEYLINE.test(l) && !/["“”]/.test(l) && l.length < 400) { i--; keys++; continue; }
        break;
    }
    if (!keys) return -1;
    // the leftover of a line cut in the middle, like " Jin: about to find out..."
    const prev = lines[i - 1];
    if (prev !== undefined && /^\s+\S[^"“”]{0,60}:\s/.test(prev) && prev.length < 400) i--;
    return lines.slice(0, i).join('\n').length;
}
// leftovers the model leaves in the text: a lone "-->" on a line, a "</reply>" at the end
const junk = t => t.replace(/^[ \t]*--+>[ \t]*$/gm, '').replace(/<\/?(?:reply|response|story)>\s*$/i, '').replace(/\n{3,}/g, '\n\n');
function repairBlock(text) {
    let t = String(text || ''); let i = t.search(OPEN);
    if (i >= 0) { t = junk(t.slice(0, i)) + t.slice(i); i = t.search(OPEN); }
    if (i < 0) {
        const c = junk(t); if (c !== t) { t = c.trimEnd(); }
        const o = orphanStart(t); if (o < 0) return t;
        t = `${t.slice(0, o)}\n<!--lcky\n${t.slice(o)}`; i = t.search(OPEN);
    }
    const inner = t.slice(i).replace(OPEN, '').replace(/<!--/g, '').replace(/([^\s])[ \t]*--+>[ \t]*(?=[^\s])/g, '$1 > ').replace(/--+>/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
    return `${t.slice(0, i).trimEnd()}\n\n<!--lcky\n${inner}\n-->`;
}
function fixMsg(id) {
    const c = ctx(); const msg = c.chat?.[id];
    if (!msg || msg.is_user || msg.is_system || !msg.mes) return false;
    const fixed = repairBlock(msg.mes); if (fixed === msg.mes) return false;
    msg.mes = fixed;
    if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = fixed;
    try { c.updateMessageBlock(id, msg); } catch { /* */ }
    return true;
}
async function fixAll() {
    const chat = ctx().chat || []; let n = 0;
    for (let i = 0; i < chat.length; i++) if (fixMsg(i)) n++;
    if (n) await ctx().saveChat();
}
const strip = t => String(t || '').replace(BLOCK, '').replace(BLOCK_OPEN, '').trimEnd();

/* ---------------- self-learning banned phrases ---------------- */
const STOP = new Set('the a an and or but of to in on at for with as by from his her their its he she they it i you we me him them my your our was were is are be been had has have do did not no that this then than so just into out up down over back again there here what who when where how all one some any if like would could should can will'.split(' '));
function learnedBans(names) {
    const msgs = (ctx().chat || []).filter(m => !m.is_user && !m.is_system).slice(-20);
    if (msgs.length < 4) return [];
    const nameSet = new Set(names.map(n => String(n).toLowerCase()).filter(Boolean));
    const words = msgs.map(m => strip(m.mes).replace(/<[^>]+>/g, ' ').toLowerCase().replace(/[“”"]/g, ' ').replace(/[.!?…;:\n]+/g, ' zzbrk ').match(/[a-z']+/g) || []);
    const seen = new Map();
    words.forEach((w, mi) => {
        const local = new Set();
        for (let i = 0; i + 3 <= w.length; i++) { const g = w.slice(i, i + 3); if (!g.includes('zzbrk')) local.add(g.join(' ')); }
        for (const g of local) { const x = seen.get(g) || new Set(); x.add(mi); seen.set(g, x); }
    });
    const rep = g => (seen.get(g)?.size || 0) >= 3;
    const dismissed = M().dismissed;
    const out = [];
    for (let mi = words.length - 1; mi >= 0 && out.length < 12; mi--) {
        const w = words[mi]; let i = 0;
        while (i + 3 <= w.length && out.length < 12) {
            if (!rep(w.slice(i, i + 3).join(' '))) { i++; continue; }
            let j = i + 3;
            while (j < w.length && rep(w.slice(j - 2, j + 1).join(' '))) j++;
            let run = w.slice(i, j);
            while (run.length && STOP.has(run[0])) run.shift();
            while (run.length && STOP.has(run[run.length - 1])) run.pop();
            const content = run.filter(x => !STOP.has(x) && !nameSet.has(x));
            const phrase = run.slice(0, 8).join(' ');
            if (run.length >= 2 && content.length >= 2 && !out.some(o => o.includes(phrase) || phrase.includes(o)) && !dismissed.some(d => phrase.includes(d) || d.includes(phrase))) out.push(phrase);
            i = j;
        }
    }
    return out;
}

/* ---------------- text sent to the AI ---------------- */
function userNames() {
    const c = ctx();
    const base = [c.name1, ...String(S().aliases || '').split(/[,\n]/)].map(x => String(x || '').trim()).filter(x => x && !x.includes('{{'));
    for (const n of [...base]) { const f = n.split(/\s+/)[0]; if (f.length > 1) base.push(f); }
    return [...new Set(base)].sort((a, b) => b.length - a.length);
}
function promptText() {
    const s = S(); const st = stateAt(); const parts = [];
    if (s.state) {
        const lines = [];
        if (st.place) lines.push(`Place: ${st.place}`);
        if (st.date) lines.push(`Date: ${st.date}`);
        if (st.time) lines.push(`Time: ${st.time}`);
        if (st.present) lines.push(`Present right now: ${st.present}`);
        const w = Object.entries(st.wear);
        if (w.length) lines.push('Wearing:\n' + w.map(([k, v]) => `- ${k}: ${v}`).join('\n'));
        if (lines.length) parts.push(`<scene_state>\nWhere things stood when the last reply ended. If {{user}}'s new message skips ahead in time or moves somewhere else, follow the message, not this, and update place, date and time in the block. Every day, month or season mentioned in the story has to agree with the date here.${st.date ? '' : ' No date yet: pick one that fits the story (season, holidays, weather already mentioned) and write it in the block.'}\n${lines.join('\n')}\n</scene_state>`);
    }
    if (s.rel) {
        const r = Object.entries(st.rel);
        if (r.length) parts.push(`<relationships>\nHow each character currently sees the other. Let this show in behaviour, never state it:\n${r.map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n</relationships>`);
    }
    if (s.truths) {
        const t = Object.entries(st.truths);
        const open = t.filter(([, x]) => !x.revealed), known = t.filter(([, x]) => x.revealed);
        let txt = `<hidden_truths>\nSecrets about the world and side characters, never about {{user}}'s own backstory or motives. Keep them consistent. Don't reveal one until the story has earned it; plant small clues instead, without pointing at them.`;
        if (open.length) txt += '\n' + open.map(([id, x]) => `- [${id}] ${x.text}${x.clues.length ? ` (clues already planted: ${x.clues.join('; ')})` : ''}`).join('\n');
        else if (M().lockAt != null) txt += '\nNone right now, and don\'t make any up.';
        else if (M().gone.length) txt += '\nNone right now. Only add a new one if the story clearly calls for it.';
        else txt += '\nNone yet: create two or three that fit this story.';
        if (M().gone.length) txt += '\nThe user threw these out. Never bring them back, as a secret or in the story: ' + M().gone.map(g => g.orig || g.text).join('; ');
        if (known.length) txt += '\nAlready revealed, now known on the page: ' + known.map(([, x]) => x.text).join('; ');
        parts.push(txt + '\n</hidden_truths>');
    }
    if (s.bans) {
        const learned = learnedBans(userNames().concat([ctx().name2 || '']));
        const manual = String(s.banList || '').split('\n').map(x => x.trim()).filter(Boolean);
        const all = [...new Set([...learned, ...manual])];
        if (all.length) parts.push(`<overused>\nThese phrases and images are worn out in this chat. Don't use them or close variants:\n${all.map(x => `"${x}"`).join(', ')}\n</overused>`);
        const mine = String(M().bans || '').split('\n').map(x => x.trim()).filter(Boolean);
        if (mine.length) parts.push(`<never_use>\nThe user has banned these from this story. Not in narration, dialogue, thoughts or texts, not as a variant or a synonym, not even once (a banned number stays banned in any phrase):\n${mine.map(x => `- ${x}`).join('\n')}\n</never_use>`);
    }
    const m = M();
    if (m.twist) parts.push(`<this_reply>\nWork this into this reply naturally, without announcing it, in a way that fits the characters: ${m.twist}.\n</this_reply>`);
    const fmt = [];
    if (s.state) fmt.push('place: <where>', 'date: <weekday, day month>', 'time: <clock time>', 'present: <who is physically there>', 'wear <Name>: <what they have on>');
    if (s.rel) fmt.push('rel <Name> > <Name>: <how the first sees the second now, a few words>');
    if (s.truths) fmt.push(...(M().lockAt != null ? [] : ['secret <short-id>: <new hidden truth>']), 'clue <short-id>: <clue planted in this reply>', 'reveal <short-id>');
    if (fmt.length) parts.push(`<update_block>\nAfter the story, at the very end of your reply, add this hidden block with ONLY the lines that changed in this reply (skip unchanged ones). Time almost always moves, so the block is almost always needed; leave it out only if truly nothing changed:\n<!--lcky\n${fmt.join('\n')}\n-->\nInside the block, write arrows as a single \">\" and never write \"-->\" or \"<!--\". One line per fact, nothing else.\nNever mention the block in the story.\n</update_block>`);
    return parts.length ? sub(parts.join('\n\n')) : '';
}

/* ---------------- injection ---------------- */
let waiting = false;
function onStart(type, _o, dry) { if (dry) return; waiting = type !== 'quiet' && type !== 'impersonate'; }
function onPrompt(data) {
    const chat = data.chat;
    for (const m of chat) if (typeof m.content === 'string' && m.content.includes('lcky')) m.content = strip(m.content);
    // OOC notes in <...> (like <timeskip to later>) look like an empty HTML tag to some models: turn them into [OOC: ...]
    for (const m of chat) if (m.role === 'user' && typeof m.content === 'string') m.content = m.content.replace(/<(?!\/?(?:br|i|b|u|em|strong|p|div|span|small|sup|sub|img|a|font|q|s)\b)(?![!\/])([^<>\n]{2,300})>/gi, '[OOC: $1]');
    if (data.dryRun || !waiting) return;
    waiting = false;
    const s = S(); if (!s.on) return;
    const text = promptText(); if (!text) return;
    let last = chat.findLastIndex(m => m.role === 'user');
    if (last < 0) last = chat.length;
    chat.splice(last, 0, { role: 'system', content: text });
    // the block request sits far from the end and the model forgets it: a short reminder goes at the end of your last message
    const u = chat.findLastIndex(m => m.role === 'user');
    if (text.includes('<update_block>') && u >= 0 && typeof chat[u].content === 'string') chat[u].content += `\n\n${REMIND}`;
}
const REMIND = '[OOC: write the whole reply at its full asked length first. Only after the story is finished, add the hidden <!--lcky ... --> block from <update_block> with the lines that changed. The block is not a reason to stop early.]';

/* ---------------- protection for your character ---------------- */
const SAY = 'said|says|asked|asks|replied|replies|whispered|whispers|muttered|mutters|murmured|murmurs|snapped|snaps|added|answered|shouted|laughed|sighed|breathed|hissed|teased|admitted|told|called|yelled|offered|groaned|moaned|purred|mumbled|insisted|repeated|continued|joked|lied|pleaded|begged|demanded|croaked|whimpered|gasped|stammered|stuttered|scoffed|huffed|grumbled|countered';
const BODY = 'hand|hands|fingers|finger|eyes|eye|gaze|voice|lips|lip|mouth|breath|jaw|face|cheeks|cheek|shoulders|shoulder|head|heart|chest|body|legs|leg|knees|knee|arms|arm|hips|hip|thighs|thigh|feet|foot|brows|brow|nails|palm|palms|wrist|wrists|throat|stomach|pulse|thoughts|mind|smile|grip|fist|fists|tongue|teeth|nose|skin|back|neck|hair|tail';
const ACTS = 'smiled|smirked|grinned|laughed|giggled|chuckled|snorted|nodded|shrugged|sighed|stood|sat|walked|stepped|turned|leaned|reached|grabbed|took|pulled|pushed|crossed|tilted|rolled|bit|licked|kissed|touched|ran|moved|rose|got|came|went|left|followed|opened|closed|picked|put|set|placed|held|hugged|wrapped|tugged|glanced|stared|blinked|frowned|flushed|blushed|swallowed|hesitated|paused|mouthed|texted|typed|wrote|sent|decided|thought|wondered|wanted|felt|knew|realized|realised|remembered|considered|tucked|slid|shifted|lifted|raised|lowered|dropped|handed|pressed|squeezed|waved|pointed|winced|flinched|shivered|trembled|cried|sobbed|screamed|yawned|stretched|pocketed|scrolled|tapped|kept|watched|let|made|started|stopped|tried|began|whirled|spun|knelt|climbed|jumped|drank|ate|sipped|lit|smoked|exhaled|inhaled|nudged|elbowed|slapped|punched|hit|shoved|caught';
const reEsc = t => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function guardText(text, mode) {
    const names = userNames();
    if (!names.length) return { text, cut: [] };
    const N = `(?:${names.map(reEsc).join('|')})`;
    const st = stateAt();
    const others = String(st.present || '').split(/[,&]|\band\b/).map(x => x.trim()).filter(x => x.length > 1 && !names.some(n => n.toLowerCase() === x.toLowerCase()) && x.toLowerCase() !== String(ctx().name2 || '').toLowerCase());
    const O = others.length ? new RegExp(`\\b(?:${others.map(reEsc).join('|')})\\b`, 'gi') : null;
    const U = new RegExp(`\\b${N}\\b`, 'gi');
    const lastRef = s => { let pos = -1, who = null, m; U.lastIndex = 0; while ((m = U.exec(s))) if (m.index >= pos) { pos = m.index; who = 'user'; } if (O) { O.lastIndex = 0; while ((m = O.exec(s))) if (m.index >= pos) { pos = m.index; who = 'other'; } } return who; };
    const pre = '^\\s*(?:[*_]+)?(?:(?:then|and|but|so|still|finally|slowly|quietly|instead|now),?\\s+)?';
    const reActs = new RegExp(`${pre}${N}\\s+(?!and\\b|or\\b|&|was\\b|is\\b|had\\b|has\\b|seemed\\b|looked\\s+(?!at|away|up|down))(?:[a-z]+ly\\s+)?(?:${ACTS}|${SAY})\\b`, 'i');
    const reBody = new RegExp(`${pre}${N}['’]s\\s+(?:[a-z]+\\s+)?(?:${BODY})\\b\\s+(?!was\\b|were\\b|is\\b|are\\b)[a-z]+ed\\b`, 'i');
    const reSays = new RegExp(`(?:["“”][^"“”]*["“”][,.!?]?\\s*${N}\\s+(?:${SAY})\\b)|(?:\\b${N}\\s+(?:${SAY})\\b[^"“”]*["“])|(?:["“”]\\s*(?:${SAY})\\s+${N}\\b)`, 'i');
    const reSheActs = new RegExp(`${pre}she\\s+(?:[a-z]+ly\\s+)?(?:${ACTS}|${SAY})\\b`, 'i');
    const reSheSays = new RegExp(`["“”][,.!?]?\\s*she\\s+(?:${SAY})\\b|\\bshe\\s+(?:${SAY})\\b[^"“”]*["“]`, 'i');
    const cut = [], out = []; let ref = 'user', stopped = false;
    for (const line of String(text).split('\n')) {
        if (stopped) break;
        const t = line.trim();
        if (!t || /^\[\[|^[@!♪♫]|^(::|>>|<<)/.test(t)) { out.push(line); continue; }
        const parts = t.match(/[^.!?…]+(?:[.!?…]+["”’*_)]*|$)\s*/g) || [t];
        let prevHers = false; const keep = [];
        const tagHers = reSays.test(t) || (ref === 'user' && reSheSays.test(t));
        for (const sp of parts) {
            const hers = (tagHers && /["“”]/.test(sp)) || reActs.test(sp) || reBody.test(sp) || reSays.test(sp)
                || ((ref === 'user' || prevHers) && (reSheActs.test(sp) || reSheSays.test(sp)));
            const r = lastRef(sp); if (r) ref = r;
            if (hers) { cut.push(sp.trim()); prevHers = true; if (mode === 'stop') { stopped = true; break; } continue; }
            prevHers = false; keep.push(sp);
        }
        const j = keep.join('').trim(); if (j) out.push(line.replace(t, j));
    }
    return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), cut };
}
async function onReceived(id) {
    const s = S(); const c = ctx(); const msg = c.chat?.[id];
    if (!s.on || !msg || msg.is_user || !msg.mes) return;
    if (fixMsg(id)) await c.saveChat();
    const m = M();
    if (m.twist) { m.twist = ''; m.sinceTwist = 0; saveMeta(); }
    else if (s.twistEvery > 0) { m.sinceTwist++; if (m.sinceTwist >= s.twistEvery) { m.twist = pickTwist(); m.sinceTwist = 0; } saveMeta(); }
    if (s.guard === 'off') return refresh();
    try {
        const blocks = []; let mm; BLOCK.lastIndex = 0; while ((mm = BLOCK.exec(msg.mes))) blocks.push(mm[0]);
        const prose = strip(msg.mes);
        const r = guardText(prose, s.guard === 'stop' ? 'stop' : 'cut');
        if (!r.cut.length) return refresh();
        const who = c.name1 || 'your character';
        if (s.guard !== 'warn') {
            msg.extra ??= {}; msg.extra.lcky_original = msg.mes;
            msg.mes = [r.text, ...blocks].join('\n\n');
            if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = msg.mes;
            try { c.updateMessageBlock(id, msg); } catch { /* */ }
            await c.saveChat();
        }
        toastr.info(s.guard === 'stop' ? `Cut the reply where the bot started writing for ${who}. Tap to undo.`
            : s.guard === 'cut' ? `Removed ${r.cut.length} bit(s) where the bot was writing for ${who}. Tap to undo.`
            : `O bot escreveu por ${who}: ${r.cut.slice(0, 2).map(x => `"${x.slice(0, 60)}"`).join(' · ')}`,
            NAME, { timeOut: 9000, onclick: s.guard !== 'warn' ? () => undo(id) : null });
    } catch (e) { console.error('[lckyones] guard', e); }
    refresh();
}
async function undo(id) {
    const c = ctx(); const msg = c.chat?.[id]; const o = msg?.extra?.lcky_original; if (!o) return;
    msg.mes = o; if (Array.isArray(msg.swipes) && msg.swipes[msg.swipe_id ?? 0] !== undefined) msg.swipes[msg.swipe_id ?? 0] = o;
    delete msg.extra.lcky_original;
    try { c.updateMessageBlock(id, msg); } catch { /* */ }
    await c.saveChat(); toastr.success('Undone'); refresh();
}
const pickTwist = () => TWIST;
const twistLabel = t => t === TWIST ? 'a surprise the AI picks from the chat' : sub(t);

/* ---------------- screen ---------------- */
const esc = t => String(t ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const sw = (k, label, hint) => `<button type="button" class="lk-row" data-tog="${k}"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><i class="lk-sw"></i></button>`;
let box, draft = null;
function render() {
    const opened = box.innerHTML ? [...box.querySelectorAll('details')].map(d => d.open) : null;
    const s = S(); const st = draft ?? stateAt(); const m = M();
    const learned = s.bans ? learnedBans(userNames().concat([ctx().name2 || ''])) : [];
    const truths = Object.entries(st.truths);
    box.innerHTML = `<div class="lk-in">
    <div class="lk-head"><h3>${NAME}</h3><button type="button" class="lk-row lk-power" data-tog="on" aria-label="Turn on or off"><i class="lk-sw"></i></button><button type="button" class="lk-x" aria-label="Close">&times;</button></div>
    ${!s.on ? '<p class="lk-hint">Off. Nothing from here goes to the AI.</p>' : ''}
    ${sw('sidebar', 'Sidebar', 'Small button on the edge of the screen that opens a scene summary')}
    <details ${s.state ? 'open' : ''}><summary>Scene</summary>${sw('state', 'Remember the scene', 'Place, date, time, who is there and outfits')}
      <label>Place<input class="lk-in-f" data-f="place" value="${esc(st.place)}"></label>
      <div class="lk-two"><label>Date<input class="lk-in-f" data-f="date" value="${esc(st.date || '')}" placeholder="Saturday, 20 December"></label>
      <label>Time<input class="lk-in-f" data-f="time" value="${esc(st.time)}"></label></div>
      <label>Who is there<input class="lk-in-f" data-f="present" value="${esc(st.present)}"></label>
      <label>Outfits <small>one per line, Name: outfit</small><textarea class="lk-in-f" data-f="wear" rows="3">${esc(Object.entries(st.wear).map(([k, v]) => `${k}: ${v}`).join('\n'))}</textarea></label></details>
    <details><summary>Relationships</summary>${sw('rel', 'Remember relationships', 'How each one sees the other, changing over time')}
      <label><small>one per line, Name > Name: how they see them</small><textarea class="lk-in-f" data-f="rel" rows="4">${esc(Object.entries(st.rel).map(([k, v]) => `${k}: ${v}`).join('\n'))}</textarea></label></details>
    <details><summary>Secrets (${truths.filter(([, x]) => !x.revealed).length})</summary>${sw('truths', 'Secrets notebook', 'Hidden truths with clues, never about your character')}
      ${truths.length ? truths.map(([id, x]) => `<div class="lk-card${x.revealed ? ' lk-done' : ''}"><textarea class="lk-truth" data-id="${esc(id)}" rows="2">${esc(x.text)}</textarea>${x.clues.length ? `<small>Clues: ${esc(x.clues.join(' · '))}</small>` : ''}<div class="lk-btns"><button type="button" class="lk-chip" data-reveal="${esc(id)}">${x.revealed ? 'Hide again' : 'Already revealed'}</button><button type="button" class="lk-chip" data-drop="${esc(id)}">Delete</button></div></div>`).join('') : (m.lockAt != null ? '<p class="lk-hint">None.</p>' : '<p class="lk-hint">None yet. The AI makes two or three in the next reply.</p>')}
      <button type="button" class="lk-chip" data-add>Add secret</button>
      ${m.lockAt != null ? '<p class="lk-hint">The AI can\'t add new secrets in this chat because you deleted or reset them. Only the ones you keep or add yourself count.</p><button type="button" class="lk-chip" data-unlock>Let the AI add secrets again</button>' : ''}</details>
    <details><summary>Banned phrases</summary>${sw('bans', 'Banned phrases', 'The fixed list + whatever the AI repeated in 3 or more of the last 20 replies')}
      <small>Learned in this chat (tap to allow again):</small><div class="lk-tags">${learned.length ? learned.map(g => `<button type="button" class="lk-tag" data-dismiss="${esc(g)}">${esc(g)} ×</button>`).join('') : '<span class="lk-hint">Nothing repeated yet.</span>'}</div>
      ${m.dismissed.length ? `<button type="button" class="lk-chip" data-undismiss>Ban ${m.dismissed.length} allowed again</button>` : ''}
      <label>This chat only <small>one per line: words, phrases or numbers the AI can't use in this story</small><textarea class="lk-in-f" data-f="chatBans" rows="3" placeholder="fourteen&#10;reads it twice">${esc(m.bans)}</textarea></label>
      <label>Fixed list <small>one per line, applies to every chat</small><textarea class="lk-in-f" data-f="banList" rows="5">${esc(s.banList)}</textarea></label></details>
    <details><summary>Protect your character</summary>
      <label>When the bot writes for you<select data-f="guard"><option value="stop">Cut the reply there</option><option value="cut">Remove just those lines</option><option value="warn">Just warn me</option><option value="off">Off</option></select></label>
      <label>Other names for your character <small>comma-separated</small><input class="lk-in-f" data-f="aliases" value="${esc(s.aliases)}"></label></details>
    <details><summary>Twist</summary>
      <p class="lk-hint">${m.twist ? `Next reply: <b>${esc(twistLabel(m.twist))}</b>` : 'None queued.'}</p>
      <div class="lk-btns"><button type="button" class="lk-chip" data-twist>Surprise in the next reply</button>${m.twist ? '<button type="button" class="lk-chip" data-untwist>Remove</button>' : ''}</div>
      <label>Add one automatically every <select data-f="twistEvery"><option value="0">never</option><option value="5">5 replies</option><option value="10">10 replies</option><option value="20">20 replies</option></select></label></details>
    <button type="button" class="lk-save">Save</button>
    <button type="button" class="lk-chip lk-reset">Reset this chat's memory</button>
    <button type="button" class="lk-chip lk-see">See what goes to the AI</button><pre class="lk-pre" hidden></pre>
    <small class="lk-cor">Colour</small>
    <div class="lk-colors" role="radiogroup" aria-label="Colour">${COLORS.map(([n, c]) => `<button type="button" class="lk-dot" role="radio" aria-checked="${s.accent === c}" aria-label="${n}" title="${n}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>
    </div>`;
    box.querySelectorAll('[data-tog]').forEach(b => b.setAttribute('aria-pressed', String(!!s[b.dataset.tog])));
    if (opened) box.querySelectorAll('details').forEach((d, i) => { d.open = !!opened[i]; });
    box.querySelector('[data-f=guard]').value = s.guard;
    box.querySelector('[data-f=twistEvery]').value = String(s.twistEvery);
}
function readForm() {
    const s = S(); const st = draft ?? stateAt();
    const v = f => box.querySelector(`[data-f="${f}"]`)?.value ?? '';
    st.place = v('place').trim(); st.date = v('date').trim(); st.time = v('time').trim(); st.present = v('present').trim();
    st.wear = {}; for (const l of v('wear').split('\n')) { const i = l.indexOf(':'); if (i > 0) st.wear[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
    st.rel = {}; for (const l of v('rel').split('\n')) { const i = l.lastIndexOf(':'); if (i > 0 && l.slice(0, i).includes('>')) st.rel[l.slice(0, i).replace(/\s*>\s*/, ' > ').trim()] = l.slice(i + 1).trim(); }
    box.querySelectorAll('.lk-truth').forEach(t => { if (st.truths[t.dataset.id]) st.truths[t.dataset.id].text = t.value.trim(); });
    M().bans = v('chatBans'); s.banList = v('banList'); s.aliases = v('aliases'); s.guard = v('guard'); s.twistEvery = Number(v('twistEvery')) || 0;
    return st;
}
async function onClick(e) {
    if (e.target === box || e.target.closest('.lk-x')) { draft = null; return box.close(); }
    const s = S(); const m = M(); const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tog) { draft = readForm(); s[b.dataset.tog] = !s[b.dataset.tog]; save(); render(); return renderBar(); }
    if (b.matches('.lk-see')) { draft = readForm(); const pre = box.querySelector('.lk-pre'); const open = pre.hidden; render(); const p2 = box.querySelector('.lk-pre'); p2.hidden = !open; if (open) p2.textContent = promptText() || '(nothing)'; return; }
    if (b.dataset.color) { draft = readForm(); s.accent = b.dataset.color; save(); applyTheme(); return render(); }
    if (b.dataset.dismiss) { draft = readForm(); m.dismissed.push(b.dataset.dismiss); saveMeta(); return render(); }
    if (b.hasAttribute('data-undismiss')) { draft = readForm(); m.dismissed = []; saveMeta(); return render(); }
    if (b.hasAttribute('data-twist')) { draft = readForm(); m.twist = pickTwist(); saveMeta(); return render(); }
    if (b.hasAttribute('data-untwist')) { draft = readForm(); m.twist = ''; saveMeta(); return render(); }
    if (b.dataset.reveal) { draft = readForm(); const t = draft.truths[b.dataset.reveal]; if (t) t.revealed = !t.revealed; return render(); }
    if (b.dataset.drop) {
        draft = readForm(); const id = b.dataset.drop; const t = draft.truths[id];
        if (t) {
            m.gone = m.gone.filter(g => g.id !== id);
            m.gone.push({ id, text: norm(t.text), orig: t.text, at: (ctx().chat || []).length });
            m.lockAt = (ctx().chat || []).length;
            saveMeta();
        }
        delete draft.truths[id]; return render();
    }
    if (b.hasAttribute('data-unlock')) { draft = readForm(); m.lockAt = null; saveMeta(); return render(); }
    if (b.hasAttribute('data-add')) { draft = readForm(); let n = 1; while (draft.truths['s' + n] || m.gone.some(g => g.id === 's' + n)) n++; draft.truths['s' + n] = { text: '', clues: [], revealed: false }; return render(); }
    if (b.matches('.lk-reset')) {
        if (!confirm('Reset the scene, relationships, secrets and edits for this chat? Whatever the AI notes from now on still counts.')) return;
        const chat = ctx().chat || [];
        const last = chat.length - 1;
        for (const [id, t] of Object.entries(stateAt().truths)) if (t.text) { m.gone = m.gone.filter(g => g.id !== id); m.gone.push({ id, text: norm(t.text), orig: t.text, at: chat.length }); }
        m.edits = [{ key: 'i:' + last, state: empty() }]; m.dismissed = []; m.twist = ''; m.lockAt = chat.length; saveMeta();
        draft = null; toastr.success('Memory reset'); render(); return renderBar();
    }
    if (b.matches('.lk-save')) {
        const st = readForm(); save();
        const chat = ctx().chat || [];
        const key = 'i:' + (chat.length - 1);
        m.edits = m.edits.filter(x => x.key && x.key !== key); m.edits.push({ key, state: st }); saveMeta();
        draft = null; toastr.success('Saved'); render(); renderBar();
    }
}
/* ---------------- sidebar ---------------- */
let bar, tab;
const lines = (o, sep) => Object.entries(o).map(([k, v]) => `<li><b>${esc(k).replace(' &gt; ', ' → ')}</b>${sep}${esc(v)}</li>`).join('');
function renderBar() {
    if (!bar) return;
    const s = S();
    const show = s.on && s.sidebar && !!ctx().chatId;
    tab.hidden = !show;
    if (!show) { bar.classList.remove('lkb-open'); return; }
    if (!bar.classList.contains('lkb-open')) return;
    const st = stateAt(); const m = M();
    const hidden = Object.values(st.truths).filter(t => !t.revealed);
    const where = [st.place, st.date, st.time].filter(Boolean).join(' · ');
    const sec = (icon, title, body) => body ? `<section><h4>${icon} ${title}</h4>${body}</section>` : '';
    const body = [
        sec('📍', 'where', where && `<p>${esc(where)}</p>`),
        sec('👥', 'here', st.present && `<p>${esc(st.present)}</p>`),
        sec('👕', 'outfits', Object.keys(st.wear).length && `<ul>${lines(st.wear, ': ')}</ul>`),
        sec('💞', 'relationships', Object.keys(st.rel).length && `<ul>${lines(st.rel, '<br>')}</ul>`),
        sec('🤫', 'secrets', hidden.length && `<details><summary>${hidden.length} kept · tap to see</summary><ul>${hidden.map(t => `<li>${esc(t.text)}</li>`).join('')}</ul></details>`),
        sec('🎲', 'queued twist', m.twist && `<p>${esc(twistLabel(m.twist))}</p>`),
    ].join('');
    bar.querySelector('.lkb-body').innerHTML = body || '<p class="lkb-empty">Nothing noted yet. It shows up after the bot\'s next reply.</p>';
}
function toggleBar(open) { bar.classList.toggle('lkb-open', open); bar.setAttribute('aria-hidden', String(!open)); tab.setAttribute('aria-expanded', String(open)); renderBar(); }
const refreshAll = () => { refresh(); renderBar(); };

function open() { draft = null; render(); if (!box.open) box.showModal(); }
function refresh() { if (box?.open && !draft) render(); }

function start() {
    box = document.createElement('dialog'); box.id = 'lk_box'; document.body.append(box);
    box.addEventListener('click', onClick);
    applyTheme();
    const wand = document.createElement('div');
    wand.id = 'lk_wand'; wand.className = 'list-group-item flex-container flexGap5 interactable'; wand.tabIndex = 0;
    wand.innerHTML = `<div class="fa-solid fa-book-open extensionsMenuExtensionButton"></div><span>${NAME}</span>`;
    wand.addEventListener('click', open);
    document.getElementById('extensionsMenu')?.append(wand);
    const panel = document.createElement('div');
    panel.className = 'inline-drawer';
    panel.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header"><b>${NAME}</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content"><div class="menu_button menu_button_icon" style="width:100%"><i class="fa-solid fa-book-open"></i><span>Abrir ${NAME}</span></div></div>`;
    panel.querySelector('.menu_button').addEventListener('click', open);
    document.getElementById('extensions_settings2')?.append(panel);
    tab = document.createElement('button');
    tab.id = 'lkb_tab'; tab.type = 'button'; tab.setAttribute('aria-label', 'Open scene summary'); tab.setAttribute('aria-expanded', 'false');
    tab.textContent = '♡'; tab.hidden = true;
    bar = document.createElement('aside');
    bar.id = 'lkb_bar'; bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = `<div class="lkb-shade"></div><div class="lkb-panel"><div class="lkb-head"><span>˚₊‧ scene ‧₊˚</span><button type="button" class="lkb-x" aria-label="Close">&times;</button></div><div class="lkb-body"></div><button type="button" class="lkb-edit">edit</button></div>`;
    tab.addEventListener('click', () => toggleBar(!bar.classList.contains('lkb-open')));
    bar.querySelector('.lkb-shade').addEventListener('click', () => toggleBar(false));
    bar.querySelector('.lkb-x').addEventListener('click', () => toggleBar(false));
    bar.querySelector('.lkb-edit').addEventListener('click', () => { toggleBar(false); open(); });
    document.body.append(tab, bar);
    const { eventSource: ev, eventTypes: T } = ctx();
    ev.on(T.GENERATION_STARTED, onStart);
    ev.on(T.CHAT_COMPLETION_PROMPT_READY, onPrompt);
    ev.on(T.GENERATION_STOPPED, () => { waiting = false; });
    ev.on(T.MESSAGE_RECEIVED, async id => { await onReceived(id); renderBar(); });
    ev.on(T.CHAT_CHANGED, async () => { await fixAll(); refreshAll(); });
    for (const t of [T.MESSAGE_DELETED, T.MESSAGE_SWIPED, T.MESSAGE_EDITED]) ev.on(t, refreshAll);
    renderBar();
}
start();
